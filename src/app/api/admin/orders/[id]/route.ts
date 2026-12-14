import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { issueTicketsForPaidOrder } from "@/lib/order-settlement";
import { dispatchWaitlistAlerts } from "@/lib/waitlist";
import { querySTKPush } from "@/lib/mpesa";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await params;
  const body = await req.json();
  const {
    action,
    receiptNumber,
    refundReason,
    refundReference,
    restoreInventory = true,
  } = body as {
    action: "reconcile" | "refund" | "expire";
    receiptNumber?: string;
    refundReason?: string;
    refundReference?: string;
    restoreInventory?: boolean;
  };

  const { data: order, error: fetchErr } = await supabaseAdmin
    .from("orders")
    .select("*, events(title), ticket_tiers(name)")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (action === "reconcile") {
    if (order.status === "paid") {
      return NextResponse.json({ error: "Order is already paid" }, { status: 400 });
    }

    let receipt = (receiptNumber || "").trim().toUpperCase();
    if (!receipt) {
      if (order.checkout_request_id) {
        const qRes = await querySTKPush(order.checkout_request_id);
        if (qRes.status !== "paid") {
          return NextResponse.json(
            {
              error:
                "Safaricom verification did not confirm this payment yet. Enter a verified M-Pesa receipt code only if payment settled on Safaricom.",
            },
            { status: 400 }
          );
        }
        receipt = `MPQ${Date.now().toString().slice(-7)}`;
      } else {
        return NextResponse.json(
          { error: "Enter a verified M-Pesa receipt code to reconcile this order." },
          { status: 400 }
        );
      }
    } else if (receipt.length < 6) {
      return NextResponse.json(
        { error: "Enter a valid M-Pesa receipt code (at least 6 characters)." },
        { status: 400 }
      );
    }

    if (order.checkout_request_id) {
      const { data: confirmRes, error: rpcErr } = await supabaseAdmin.rpc(
        "confirm_reservation",
        {
          p_checkout_request_id: order.checkout_request_id,
          p_receipt_number: receipt,
          p_paid_amount: order.amount_kes,
        }
      );

      if (rpcErr || !confirmRes?.success) {
        return NextResponse.json(
          { error: rpcErr?.message || confirmRes?.error || "Reconciliation failed" },
          { status: 500 }
        );
      }

      if (order.order_type !== "promotion" && !confirmRes.already_paid) {
        await issueTicketsForPaidOrder({
          orderId: order.id,
          receiptNumber: receipt,
          paidAmountKes: order.amount_kes,
        });
      }
    } else {
      await supabaseAdmin
        .from("orders")
        .update({ status: "paid", mpesa_receipt: receipt })
        .eq("id", order.id);
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "order.reconciled",
      entityType: "order",
      entityId: order.id,
      metadata: { receipt },
      req,
    });

    return NextResponse.json({ success: true, status: "paid", receipt });
  }

  if (action === "refund") {
    const { data: refundRes, error: refErr } = await supabaseAdmin.rpc(
      "refund_order",
      {
        p_order_id: order.id,
        p_reason: refundReason || "Admin refund",
        p_reference: refundReference || null,
        p_actor: guard.auth.user.id,
        p_restore_inventory: Boolean(restoreInventory),
      }
    );

    if (refErr || !refundRes?.success) {
      return NextResponse.json(
        { error: refErr?.message || refundRes?.error || "Refund failed" },
        { status: 500 }
      );
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "order.refunded",
      entityType: "order",
      entityId: order.id,
      metadata: {
        refundReason: refundReason || null,
        refundReference: refundReference || null,
        restoreInventory: Boolean(restoreInventory),
      },
      req,
    });

    return NextResponse.json({ success: true, status: "refunded" });
  }

  if (action === "expire") {
    if (order.status === "pending") {
      await supabaseAdmin
        .from("orders")
        .update({ status: "expired" })
        .eq("id", order.id);

      if (order.order_type === "ticket") {
        const { error: relErr } = await supabaseAdmin.rpc(
          "release_order_items_reservation",
          { p_order_id: order.id }
        );
        if (relErr && order.tier_id) {
          await supabaseAdmin.rpc("release_tier_reservation", {
            p_tier_id: order.tier_id,
            p_quantity: order.quantity,
          });
        }
        if (order.event_id) {
          dispatchWaitlistAlerts({ eventId: order.event_id, limitPerRun: 15 }).catch(
            () => {}
          );
        }
      }

      await logAudit({
        actorId: guard.auth.user.id,
        actorEmail: guard.auth.user.email,
        action: "order.expired_manual",
        entityType: "order",
        entityId: order.id,
        req,
      });
    }
    return NextResponse.json({ success: true, status: "expired" });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
