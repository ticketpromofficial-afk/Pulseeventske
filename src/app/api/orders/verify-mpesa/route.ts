import { NextRequest, NextResponse } from "next/server";
import { formatDarajaFailureMessage, querySTKPush, orderStore } from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  createOrderAccessToken,
  createTicketAccessToken,
  generateTicketId,
  hashTicket,
} from "@/lib/tickets";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logAudit } from "@/lib/auth";
import { issueTicketsForPaidOrder } from "@/lib/order-settlement";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`stk_query:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many verification checks. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { checkoutRequestId } = await req.json();
    if (!checkoutRequestId) {
      return NextResponse.json(
        { error: "checkoutRequestId is required" },
        { status: 400 }
      );
    }

    // 1. Check if already settled in Supabase
    if (supabaseAdmin) {
      const { data: existing } = await supabaseAdmin
        .from("orders")
        .select("id, order_type, status, amount_kes, mpesa_receipt, event_id, tier_id, quantity, phone, promo_code, affiliate_code")
        .eq("checkout_request_id", checkoutRequestId)
        .maybeSingle();

      if (existing?.status === "paid") {
        const { data: tks } = await supabaseAdmin
          .from("tickets")
          .select("code")
          .eq("order_id", existing.id);
        return NextResponse.json({
          success: true,
          status: "paid",
          orderType: existing.order_type,
          orderId: existing.id,
          orderUrl: `/orders/${existing.id}?token=${encodeURIComponent(createOrderAccessToken(existing.id))}`,
          mpesaReceipt: existing.mpesa_receipt,
          tickets: (tks || []).map((t) => ({
            code: t.code,
            accessToken: createTicketAccessToken(t.code),
          })),
        });
      }

      // 2. Query Safaricom Daraja STK Push Query API
      const qRes = await querySTKPush(checkoutRequestId);
      if (qRes.status === "paid" && existing) {
        // Check if callback metadata already logged the real Safaricom MpesaReceiptNumber
        let resolvedReceipt = qRes.MpesaReceiptNumber || "";
        if (!resolvedReceipt) {
          const { data: peRows } = await supabaseAdmin
            .from("payment_events")
            .select("payload")
            .eq("checkout_request_id", checkoutRequestId)
            .order("received_at", { ascending: false })
            .limit(3);
          for (const row of peRows || []) {
            const p = row.payload as {
              Body?: { stkCallback?: { CallbackMetadata?: { Item?: Array<{ Name?: string; Value?: unknown }> } } };
            } | null;
            const items = p?.Body?.stkCallback?.CallbackMetadata?.Item || [];
            const recItem = items.find((i) => i.Name === "MpesaReceiptNumber")?.Value;
            if (recItem) {
              resolvedReceipt = String(recItem).trim();
              break;
            }
          }
        }
        const fallbackReceipt = resolvedReceipt || `MPQ${Date.now().toString().slice(-7)}`;
        const { data: confirmRes } = await supabaseAdmin.rpc(
          "confirm_reservation",
          {
            p_checkout_request_id: checkoutRequestId,
            p_receipt_number: fallbackReceipt,
            p_paid_amount: existing.amount_kes,
          }
        );

        let tickets: { code: string; accessToken: string }[] = [];
        if (confirmRes?.overbooked) {
          return NextResponse.json(
            {
              success: false,
              status: "failed",
              message: "Order expired before payment cleared and seats sold out. Contact support for refund.",
            },
            { status: 409 }
          );
        }

        if (confirmRes?.success && !confirmRes.already_paid) {
          if (confirmRes.order_type === "resale") {
            const newCode = generateTicketId();
            const { data: settled } = await supabaseAdmin.rpc(
              "confirm_resale_purchase",
              {
                p_checkout_request_id: checkoutRequestId,
                p_receipt_number: fallbackReceipt,
                p_paid_amount: existing.amount_kes,
                p_new_code: newCode,
                p_new_hash: hashTicket(newCode),
              }
            );
            if (settled?.success && settled.new_code) {
              tickets = [
                {
                  code: settled.new_code,
                  accessToken: createTicketAccessToken(settled.new_code),
                },
              ];
            }
          } else if (
            confirmRes.order_type !== "promotion" &&
            confirmRes.order_type !== "sponsorship"
          ) {
            tickets = await issueTicketsForPaidOrder({
              orderId: existing.id,
              receiptNumber: fallbackReceipt,
              paidAmountKes: existing.amount_kes,
            });
          }

          await logAudit({
            actorEmail: existing.phone,
            action: "order.verified_via_stkquery",
            entityType: "order",
            entityId: existing.id,
            metadata: { checkoutRequestId, fallbackReceipt },
            req,
          });
        } else {
          const { data: tks } = await supabaseAdmin
            .from("tickets")
            .select("code")
            .eq("order_id", existing.id);
          tickets = (tks || []).map((t) => ({
            code: t.code,
            accessToken: createTicketAccessToken(t.code),
          }));
        }

        return NextResponse.json({
          success: true,
          status: "paid",
          orderType: existing.order_type,
          orderId: existing.id,
          orderUrl: `/orders/${existing.id}?token=${encodeURIComponent(createOrderAccessToken(existing.id))}`,
          mpesaReceipt: fallbackReceipt,
          tickets,
        });
      }

      if (
        qRes.status === "failed" &&
        existing &&
        qRes.ResultCode &&
        qRes.ResultCode !== "PENDING" &&
        qRes.ResultCode !== "4999"
      ) {
        const failureReason = formatDarajaFailureMessage(
          qRes.ResultCode,
          qRes.ResultDesc
        );
        await supabaseAdmin.rpc("release_reservation", {
          p_checkout_request_id: checkoutRequestId,
        });
        await supabaseAdmin
          .from("promotions")
          .update({ status: "failed" })
          .eq("checkout_request_id", checkoutRequestId)
          .eq("status", "pending");
        await supabaseAdmin
          .from("sponsorship_applications")
          .update({ payment_status: "failed" })
          .eq("checkout_request_id", checkoutRequestId)
          .eq("payment_status", "pending");
        const memOrder = orderStore.get(checkoutRequestId);
        if (memOrder) {
          orderStore.set(checkoutRequestId, {
            ...memOrder,
            status: "failed",
            resultCode: qRes.ResultCode,
            failureReason,
          });
        }
        await logAudit({
          actorEmail: existing.phone,
          action: "order.payment_failed",
          entityType: "checkout_request",
          entityId: checkoutRequestId,
          metadata: {
            resultCode: qRes.ResultCode,
            resultDesc: qRes.ResultDesc,
            failureReason,
          },
          req,
        });
        return NextResponse.json({
          success: true,
          status: "failed",
          resultCode: qRes.ResultCode,
          message: failureReason,
        });
      }

      return NextResponse.json({
        success: true,
        status: qRes.status,
        resultCode: qRes.ResultCode,
        message: qRes.ResultDesc,
      });
    }

    // Memory fallback
    const mem = orderStore.get(checkoutRequestId);
    return NextResponse.json({
      success: true,
      status: mem?.status || "pending",
      resultCode: mem?.resultCode,
      message: mem?.failureReason,
      mpesaReceipt: mem?.mpesaReceipt,
      tickets: (mem?.tickets || []).map((t) => ({
        code: t.code,
        accessToken: createTicketAccessToken(t.code),
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Verification failed" },
      { status: 500 }
    );
  }
}
