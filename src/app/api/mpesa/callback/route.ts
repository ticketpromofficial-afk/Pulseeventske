import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { formatDarajaFailureMessage, orderStore } from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { generateTicketId, hashTicket } from "@/lib/tickets";
import {
  sendResaleStatusEmail,
  sendSponsorshipConfirmationEmail,
  sendTicketSMS,
} from "@/lib/notifications";
import { logAudit } from "@/lib/auth";
import { getTrustedProxyIp } from "@/lib/rate-limit";
import { issueTicketsForPaidOrder } from "@/lib/order-settlement";
import { memorySponsorships } from "@/lib/sponsorships";

interface DarajaCallbackItem {
  Name: string;
  Value?: string | number;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  try {
    const allowedIps = (process.env.MPESA_ALLOWED_IPS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowedIps.length > 0) {
      const clientIp = getTrustedProxyIp(req);
      if (!allowedIps.includes(clientIp)) {
        return NextResponse.json(
          { ResultCode: 1, ResultDesc: "Forbidden IP" },
          { status: 403 }
        );
      }
    }

    const expectedToken = process.env.MPESA_CALLBACK_SECRET?.trim();
    if (expectedToken) {
      const provided = req.nextUrl.searchParams.get("token") || "";
      if (!provided || !safeEqual(provided, expectedToken)) {
        return NextResponse.json(
          { ResultCode: 1, ResultDesc: "Forbidden" },
          { status: 403 }
        );
      }
    } else if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_UNAUTHENTICATED_MPESA_CALLBACK !== "true"
    ) {
      console.error("MPESA_CALLBACK_SECRET is missing in production.");
      return NextResponse.json(
        { ResultCode: 1, ResultDesc: "Callback authentication not configured" },
        { status: 403 }
      );
    }

    const rawBody = await req.json();
    const stk = rawBody?.Body?.stkCallback || rawBody;
    const checkoutRequestId = stk?.CheckoutRequestID;
    const resultCode = Number(stk?.ResultCode);
    const resultDesc = stk?.ResultDesc || "No description provided";

    if (!checkoutRequestId) {
      return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    // 1. Audit raw callback payload in Supabase payment_events table
    if (supabaseAdmin) {
      await supabaseAdmin.from("payment_events").insert({
        checkout_request_id: checkoutRequestId,
        payload: rawBody,
      });
    }

    // 2. Handle Payment Success (ResultCode === 0)
    if (resultCode === 0) {
      const items: DarajaCallbackItem[] =
        stk?.CallbackMetadata?.Item || [];
      const getVal = (name: string) =>
        items.find((i) => i.Name === name)?.Value;

      const amount = Number(getVal("Amount") || 0);
      const receiptNumber = String(
        getVal("MpesaReceiptNumber") || `MP-${Date.now()}`
      );
      const phone = String(getVal("PhoneNumber") || "");

      let eventTitle = "TicketProm Event";
      let tierName = "Ticket Pass";
      let firstTicketCode = "";
      let recipientPhone = phone;

      if (supabaseAdmin) {
        const { data: confirmRes, error: confirmErr } =
          await supabaseAdmin.rpc("confirm_reservation", {
            p_checkout_request_id: checkoutRequestId,
            p_receipt_number: receiptNumber,
            p_paid_amount: Math.round(amount),
          });

        if (confirmErr) {
          console.error("Supabase confirm_reservation error:", confirmErr);
        } else if (confirmRes?.overbooked) {
          await logAudit({
            actorEmail: phone || "daraja",
            action: "order.overbooked_refund_due",
            entityType: "order",
            entityId: confirmRes.order_id || checkoutRequestId,
            metadata: { checkoutRequestId, receiptNumber, amount },
            req,
          });
        } else if (confirmRes?.success && !confirmRes.already_paid) {
          recipientPhone = confirmRes.phone || phone;

          if (confirmRes.order_type === "resale") {
            const newCode = generateTicketId();
            const { data: settled } = await supabaseAdmin.rpc(
              "confirm_resale_purchase",
              {
                p_checkout_request_id: checkoutRequestId,
                p_receipt_number: receiptNumber,
                p_paid_amount: Math.round(amount),
                p_new_code: newCode,
                p_new_hash: hashTicket(newCode),
              }
            );
            if (settled?.success && settled.new_code) {
              firstTicketCode = settled.new_code;
              eventTitle = settled.event_title || eventTitle;
              tierName = settled.tier_name || tierName;
              sendTicketSMS({
                phone: recipientPhone,
                eventTitle,
                tierName,
                ticketCode: firstTicketCode,
                receiptNumber,
              }).catch(() => {});
            }
            if (settled?.seller_email) {
              sendResaleStatusEmail({
                toEmail: settled.seller_email,
                eventTitle: settled.event_title || eventTitle,
                askingPriceKes: Math.round(amount),
                sellerNetKes: Number(settled.seller_net_kes || 0),
                status: "approved_buyback",
              }).catch(() => {});
            }
          } else if (
            confirmRes.order_type !== "promotion" &&
            confirmRes.order_type !== "sponsorship"
          ) {
            const issued = await issueTicketsForPaidOrder({
              orderId: confirmRes.order_id,
              receiptNumber,
              paidAmountKes: Math.round(amount),
            });
            firstTicketCode = issued[0]?.code || "";
          } else if (confirmRes.order_type === "sponsorship") {
            const { data: spApp } = await supabaseAdmin
              .from("sponsorship_applications")
              .select("contact_email, contact_name, category, event_title, fee_kes")
              .eq("checkout_request_id", checkoutRequestId)
              .maybeSingle();
            if (spApp?.contact_email) {
              sendSponsorshipConfirmationEmail({
                toEmail: spApp.contact_email,
                companyName: spApp.contact_name || "Partner",
                contactName: spApp.contact_name || "Partner",
                packageTier: spApp.category || "Sponsorship",
                eventTitle: spApp.event_title,
                amountKes: Number(spApp.fee_kes || amount),
                status: "paid",
                receiptNumber,
              }).catch(() => {});
            }
          }

          await logAudit({
            actorEmail: recipientPhone,
            action:
              confirmRes.order_type === "promotion"
                ? "promotion.paid"
                : confirmRes.order_type === "sponsorship"
                ? "sponsorship.paid"
                : "order.paid",
            entityType: "order",
            entityId: confirmRes.order_id,
            metadata: {
              checkoutRequestId,
              receiptNumber,
              amount,
              eventId: confirmRes.event_id,
            },
            req,
          });
        }
      }

      const memOrder = orderStore.get(checkoutRequestId);
      if (memOrder) {
        let tickets = memOrder.tickets || [];
        if (
          memOrder.orderType !== "promotion" &&
          memOrder.orderType !== "sponsorship" &&
          tickets.length === 0
        ) {
          const qty = memOrder.quantity || 1;
          tickets = Array.from({ length: qty }).map(() => {
            const code = generateTicketId();
            return { code, hash: hashTicket(code) };
          });
        }
        orderStore.set(checkoutRequestId, {
          ...memOrder,
          status: "paid",
          mpesaReceipt: receiptNumber,
          tickets,
        });
        if (memOrder.orderType === "sponsorship" && memOrder.sponsorshipId) {
          const spIdx = memorySponsorships.findIndex((s) => s.id === memOrder.sponsorshipId);
          if (spIdx >= 0) {
            memorySponsorships[spIdx] = {
              ...memorySponsorships[spIdx],
              payment_status: "paid",
              mpesa_receipt: receiptNumber,
              status: "pending",
            };
          }
        }
        if (!firstTicketCode && tickets[0]?.code) {
          firstTicketCode = tickets[0].code;
        }
        if (memOrder.eventTitle) eventTitle = memOrder.eventTitle;
        if (memOrder.tierName) tierName = memOrder.tierName;
        recipientPhone = recipientPhone || memOrder.phone;
      }

      if (memOrder && !supabaseAdmin && firstTicketCode && recipientPhone) {
        sendTicketSMS({
          phone: recipientPhone,
          eventTitle,
          tierName,
          ticketCode: firstTicketCode,
          receiptNumber,
        }).catch((err) => console.error("Ticket SMS notification error:", err));
      }
    } else {
      // 3. Payment Failed / Cancelled
      const failureReason = formatDarajaFailureMessage(resultCode, resultDesc);

      if (supabaseAdmin) {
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
      }

      const memOrder = orderStore.get(checkoutRequestId);
      if (memOrder) {
        orderStore.set(checkoutRequestId, {
          ...memOrder,
          status: "failed",
          resultCode: String(resultCode),
          failureReason,
        });
      }

      await logAudit({
        action: "order.payment_failed",
        entityType: "checkout_request",
        entityId: checkoutRequestId,
        metadata: { resultCode, resultDesc, failureReason },
        req,
      });
    }

    return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (error) {
    console.error("Error in M-Pesa callback handler:", error);
    return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
}
