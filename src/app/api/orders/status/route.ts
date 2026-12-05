import { NextRequest, NextResponse } from "next/server";
import { formatDarajaFailureMessage, orderStore } from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createOrderAccessToken, createTicketAccessToken } from "@/lib/tickets";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const checkoutRequestId = searchParams.get("checkoutRequestId");
    const orderId = searchParams.get("orderId");

    const lookupKey = checkoutRequestId || orderId;
    if (!lookupKey) {
      return NextResponse.json(
        { error: "checkoutRequestId or orderId query parameter is required" },
        { status: 400 }
      );
    }

    // 1. Check Supabase if connected
    if (supabaseAdmin) {
      const query = supabaseAdmin.from("orders").select(`
        id,
        event_id,
        tier_id,
        quantity,
        amount_kes,
        phone,
        status,
        checkout_request_id,
        mpesa_receipt,
        expires_at,
        created_at
      `);

      const { data: dbOrder, error: dbErr } = checkoutRequestId
        ? await query.eq("checkout_request_id", checkoutRequestId).maybeSingle()
        : await query.eq("id", orderId).maybeSingle();

      if (!dbErr && dbOrder) {
        let tickets: { code: string; accessToken: string }[] = [];
        let failureReason: string | undefined;
        let resultCode: string | undefined;

        if (dbOrder.status === "paid") {
          const { data: dbTickets } = await supabaseAdmin
            .from("tickets")
            .select("code")
            .eq("order_id", dbOrder.id);
          if (dbTickets) {
            tickets = dbTickets.map((t) => ({
              code: t.code,
              accessToken: createTicketAccessToken(t.code),
            }));
          }
        } else if (dbOrder.status === "failed" || dbOrder.status === "expired") {
          const mem = dbOrder.checkout_request_id
            ? orderStore.get(dbOrder.checkout_request_id)
            : undefined;
          if (mem?.failureReason) {
            failureReason = mem.failureReason;
            resultCode = mem.resultCode;
          } else if (dbOrder.status === "expired") {
            resultCode = "1037";
            failureReason =
              "M-Pesa payment window timed out after 5 minutes. Please retry again.";
          } else if (dbOrder.checkout_request_id) {
            const { data: pe } = await supabaseAdmin
              .from("payment_events")
              .select("payload")
              .eq("checkout_request_id", dbOrder.checkout_request_id)
              .order("received_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const stk = (pe?.payload as { Body?: { stkCallback?: { ResultCode?: unknown; ResultDesc?: string } }; ResultCode?: unknown; ResultDesc?: string } | null)?.Body?.stkCallback || (pe?.payload as { ResultCode?: unknown; ResultDesc?: string } | null);
            if (stk && stk.ResultCode !== undefined && Number(stk.ResultCode) !== 0) {
              resultCode = String(stk.ResultCode);
              failureReason = formatDarajaFailureMessage(resultCode, stk.ResultDesc);
            }
          }
        }

        return NextResponse.json({
          success: true,
          status: dbOrder.status,
          orderId: dbOrder.id,
          orderUrl: `/orders/${dbOrder.id}?token=${encodeURIComponent(createOrderAccessToken(dbOrder.id))}`,
          checkoutRequestId: dbOrder.checkout_request_id,
          mpesaReceipt: dbOrder.mpesa_receipt,
          amount: dbOrder.amount_kes,
          phone: dbOrder.phone,
          tickets,
          expiresAt: dbOrder.expires_at,
          resultCode,
          failureReason,
        });
      }
    }

    // 2. Check in-memory order store
    const memOrder =
      orderStore.get(lookupKey) ||
      Array.from(orderStore.values()).find(
        (o) => o.orderId === lookupKey || o.checkoutRequestId === lookupKey
      );

    if (memOrder) {
      return NextResponse.json({
        success: true,
        status: memOrder.status,
        orderId: memOrder.orderId,
        checkoutRequestId: memOrder.checkoutRequestId,
        mpesaReceipt: memOrder.mpesaReceipt,
        amount: memOrder.amount,
        phone: memOrder.phone,
        resultCode: memOrder.resultCode,
        failureReason: memOrder.failureReason,
        tickets: (memOrder.tickets || []).map((t) => ({
          code: t.code,
          accessToken: createTicketAccessToken(t.code),
        })),
      });
    }

    return NextResponse.json(
      { error: "Order not found" },
      { status: 404 }
    );
  } catch (error) {
    console.error("Order status check error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
