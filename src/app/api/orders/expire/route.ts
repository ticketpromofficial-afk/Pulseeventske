import { NextRequest, NextResponse } from "next/server";
import { orderStore, querySTKPush } from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { issueTicketsForPaidOrder } from "@/lib/order-settlement";
import {
  retryFailedNotifications,
  sendAbandonedRecoveryEmail,
  sendTicketSMS,
} from "@/lib/notifications";
import { dispatchWaitlistAlerts } from "@/lib/waitlist";
import { getSiteCms } from "@/lib/cms";

export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.get("authorization");

    if (cronSecret) {
      if (authHeader !== `Bearer ${cronSecret}`) {
        const guard = await requireRole(["admin"]);
        if (guard.errorResponse) {
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
      }
    } else if (process.env.NODE_ENV === "production") {
      const guard = await requireRole(["admin"]);
      if (guard.errorResponse) {
        return NextResponse.json(
          { error: "CRON_SECRET is not configured" },
          { status: 500 }
        );
      }
    }

    let reconciledCount = 0;
    let expiredCount = 0;

    const isLiveDaraja = Boolean(
      process.env.MPESA_CONSUMER_KEY &&
        process.env.MPESA_CONSUMER_SECRET &&
        process.env.MPESA_PASSKEY &&
        !process.env.MPESA_CONSUMER_KEY.includes("your_")
    );

    if (supabaseAdmin) {
      // 1. Reconcile pending orders older than 2 minutes via Daraja STK Query before expiring
      if (isLiveDaraja) {
        const twoMinutesAgoIso = new Date(Date.now() - 2 * 60_000).toISOString();
        const { data: pendingCheck } = await supabaseAdmin
          .from("orders")
          .select("id, checkout_request_id, amount_kes, order_type")
          .eq("status", "pending")
          .lt("created_at", twoMinutesAgoIso)
          .not("checkout_request_id", "is", null)
          .limit(20);

        for (const ord of pendingCheck || []) {
          if (!ord.checkout_request_id) continue;
          try {
            const qRes = await querySTKPush(ord.checkout_request_id);
            if (qRes.status === "paid") {
              const fallbackReceipt = `MPQ${Date.now().toString().slice(-7)}`;
              const { data: confirmRes } = await supabaseAdmin.rpc(
                "confirm_reservation",
                {
                  p_checkout_request_id: ord.checkout_request_id,
                  p_receipt_number: fallbackReceipt,
                  p_paid_amount: ord.amount_kes,
                }
              );
              if (confirmRes?.success && !confirmRes.already_paid) {
                if (
                  ord.order_type !== "promotion" &&
                  ord.order_type !== "sponsorship"
                ) {
                  await issueTicketsForPaidOrder({
                    orderId: ord.id,
                    receiptNumber: fallbackReceipt,
                    paidAmountKes: ord.amount_kes,
                  });
                }
                reconciledCount += 1;
              }
            }
          } catch {
            // Skip transient Daraja query error; expiry sweep handles true stale orders
          }
        }
      }

      // 2. Expire remaining stale pending orders past expires_at
      const { data, error } = await supabaseAdmin.rpc("expire_stale_orders");
      if (error) {
        console.error("Supabase expire_stale_orders error:", error);
      } else if (typeof data === "number") {
        expiredCount += data;
      }
    }

    const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
    for (const [key, order] of orderStore.entries()) {
      if (order.status === "pending" && order.createdAt < fiveMinutesAgo) {
        orderStore.set(key, { ...order, status: "expired" });
        expiredCount += 1;
      }
    }

    const notificationsRetried = await retryFailedNotifications();

    // 2b. Notify waitlisted fans whenever stale pending orders release tickets back to inventory
    let waitlistNotified = 0;
    if (supabaseAdmin && expiredCount > 0) {
      const wlRes = await dispatchWaitlistAlerts({ limitPerRun: 20 });
      waitlistNotified = wlRes.notifiedCount;
    }

    // 3. Abandoned Checkout Recovery Nudges (at most 1 message per expired order)
    let recoverySent = 0;
    if (supabaseAdmin) {
      const cms = await getSiteCms();
      if (cms.platform.enableAbandonedRecovery !== false) {
        const baseUrl = (
          process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
        ).replace(/\/$/, "");
        const { data: expiredOrders } = await supabaseAdmin
          .from("orders")
          .select("id, event_id, phone, buyer_email, buyer_name, amount_kes, events(slug, title)")
          .eq("status", "expired")
          .eq("order_type", "ticket")
          .is("recovery_sent_at", null)
          .limit(10);

        for (const ord of expiredOrders || []) {
          // Skip if buyer already completed a paid order for the same event
          const { data: paidDup } = await supabaseAdmin
            .from("orders")
            .select("id")
            .eq("event_id", ord.event_id)
            .eq("phone", ord.phone)
            .eq("status", "paid")
            .limit(1)
            .maybeSingle();

          await supabaseAdmin
            .from("orders")
            .update({ recovery_sent_at: new Date().toISOString() })
            .eq("id", ord.id);

          if (!paidDup) {
            const evObj = (Array.isArray(ord.events)
              ? ord.events[0]
              : ord.events) as { slug?: string; title?: string } | null;
            const resumeUrl = `${baseUrl}/events/${evObj?.slug || ord.event_id}`;
            await sendTicketSMS({
              phone: ord.phone,
              eventTitle: evObj?.title || "Your Event",
              tierName: "Complete Checkout",
              ticketCode: "RESUME",
              receiptNumber: "UNPAID",
              passUrl: resumeUrl,
            }).catch(() => {});
            if (ord.buyer_email) {
              await sendAbandonedRecoveryEmail({
                toEmail: ord.buyer_email,
                buyerName: ord.buyer_name,
                eventTitle: evObj?.title || "Your Event",
                amountKes: Number(ord.amount_kes || 0),
                checkoutUrl: resumeUrl,
              }).catch(() => {});
            }
            recoverySent += 1;
          }
        }
      }
    }

    if (
      expiredCount > 0 ||
      reconciledCount > 0 ||
      notificationsRetried > 0 ||
      recoverySent > 0 ||
      waitlistNotified > 0
    ) {
      await logAudit({
        actorEmail: "system_cron",
        action: "orders.maintenance_sweep",
        entityType: "order",
        metadata: {
          expiredCount,
          reconciledCount,
          notificationsRetried,
          recoverySent,
          waitlistNotified,
        },
        req,
      });
    }

    return NextResponse.json({
      success: true,
      message: `Reconciled ${reconciledCount}, expired ${expiredCount} stale orders, retried ${notificationsRetried} notifications, sent ${recoverySent} recovery nudges, alerted ${waitlistNotified} waitlist leads.`,
      reconciledCount,
      expiredCount,
      notificationsRetried,
      recoverySent,
      waitlistNotified,
    });
  } catch (error) {
    console.error("Stale order expiration error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
