import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  initiateSTKPush,
  isDarajaConfigured,
  normalizeKenyanPhone,
  orderStore,
  resolveMpesaCallbackUrl,
} from "@/lib/mpesa";
import { getSiteCms } from "@/lib/cms";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createOrderAccessToken, createTicketAccessToken, generateTicketId, hashTicket } from "@/lib/tickets";
import { sendResaleStatusEmail, sendTicketSMS } from "@/lib/notifications";
import { logAudit } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`resale_buy:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many checkout attempts. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const listingId = String(body.listingId || "").trim();
    const buyerName = body.buyerName ? String(body.buyerName).trim().slice(0, 120) : null;
    const buyerEmail = body.buyerEmail
      ? String(body.buyerEmail).trim().toLowerCase().slice(0, 160)
      : null;

    if (!listingId) {
      return NextResponse.json({ error: "listingId is required." }, { status: 400 });
    }

    const norm = normalizeKenyanPhone(String(body.phone || ""));
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Invalid Kenyan phone number." },
        { status: 400 }
      );
    }

    if (buyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      return NextResponse.json({ error: "Invalid email address." }, { status: 400 });
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Verified resale checkout requires active database storage." },
        { status: 503 }
      );
    }

    const { data: listing } = await supabaseAdmin
      .from("ticket_resale_listings")
      .select(
        "id, ticket_source, event_id, tier_id, external_event_title, external_tier_name, buyer_total_kes, seller_net_kes, seller_payout_phone, seller_email, status, events(title)"
      )
      .eq("id", listingId)
      .maybeSingle();

    if (!listing || listing.status !== "active") {
      return NextResponse.json(
        { error: "This verified resale pass is no longer available." },
        { status: 409 }
      );
    }

    const evObj = (Array.isArray(listing.events) ? listing.events[0] : listing.events) as {
      title?: string;
    } | null;
    const eventTitle =
      evObj?.title || listing.external_event_title || "Verified Resale Pass";

    const cms = await getSiteCms();
    const isLiveDaraja = isDarajaConfigured();
    if (!isLiveDaraja && !cms.platform.allowDemoCheckout) {
      return NextResponse.json(
        { error: "M-Pesa payment gateway is not configured." },
        { status: 503 }
      );
    }

    const callbackUrl = resolveMpesaCallbackUrl(req.nextUrl.origin);
    const stkRes = await initiateSTKPush({
      phone: norm.phone,
      amount: listing.buyer_total_kes,
      accountRef: "RESALE",
      callbackUrl,
      description: `Resale ${eventTitle.slice(0, 18)}`,
    });

    const checkoutRequestId = stkRes.CheckoutRequestID;
    const expiresAtIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const { data: insertedOrder, error: orderErr } = await supabaseAdmin
      .from("orders")
      .insert({
        buyer_name: buyerName,
        buyer_email: buyerEmail,
        event_id: listing.event_id || null,
        tier_id: listing.tier_id || null,
        resale_listing_id: listing.id,
        order_type: "resale",
        quantity: 1,
        amount_kes: listing.buyer_total_kes,
        service_fee_kes: 0,
        phone: norm.phone,
        status: "pending",
        checkout_request_id: checkoutRequestId,
        expires_at: expiresAtIso,
      })
      .select("id")
      .single();

    if (orderErr || !insertedOrder?.id) {
      return NextResponse.json(
        { error: orderErr?.message || "Could not create resale checkout order." },
        { status: 500 }
      );
    }

    orderStore.set(checkoutRequestId, {
      orderId: insertedOrder.id,
      checkoutRequestId,
      orderType: "resale",
      resaleListingId: listing.id,
      phone: norm.phone,
      amount: listing.buyer_total_kes,
      quantity: 1,
      eventId: listing.event_id || undefined,
      eventTitle,
      tierId: listing.tier_id || undefined,
      tierName: listing.external_tier_name || "Verified Resale",
      status: "pending",
      createdAt: Date.now(),
    });

    if (!isLiveDaraja && cms.platform.allowDemoCheckout) {
      setTimeout(async () => {
        if (!supabaseAdmin) return;
        const receipt = `SIM${Math.floor(100000 + Math.random() * 900000)}KE`;
        const newCode = generateTicketId();
        const { data: settled } = await supabaseAdmin.rpc(
          "confirm_resale_purchase",
          {
            p_checkout_request_id: checkoutRequestId,
            p_receipt_number: receipt,
            p_paid_amount: listing.buyer_total_kes,
            p_new_code: newCode,
            p_new_hash: hashTicket(newCode),
          }
        );

        if (settled?.success && !settled.already_paid) {
          if (settled.new_code) {
            sendTicketSMS({
              phone: norm.phone,
              eventTitle: settled.event_title || eventTitle,
              tierName: settled.tier_name || "Verified Resale",
              ticketCode: settled.new_code,
              receiptNumber: receipt,
            }).catch(() => {});
          }
          if (settled.seller_email) {
            sendResaleStatusEmail({
              toEmail: settled.seller_email,
              eventTitle: settled.event_title || eventTitle,
              askingPriceKes: listing.buyer_total_kes,
              sellerNetKes: Number(settled.seller_net_kes || 0),
              status: "approved_buyback",
            }).catch(() => {});
          }
          await logAudit({
            actorEmail: norm.phone,
            action: "resale.demo_settled",
            entityType: "resale_listing",
            entityId: listing.id,
            metadata: { receipt, newCode: settled.new_code || null },
          });
        }
      }, 3000);
    }

    const orderToken = createOrderAccessToken(insertedOrder.id);
    return NextResponse.json({
      success: true,
      checkoutRequestId,
      orderId: insertedOrder.id,
      orderUrl: `/orders/${insertedOrder.id}?token=${encodeURIComponent(orderToken)}`,
      amount: listing.buyer_total_kes,
      customerMessage:
        stkRes.CustomerMessage ||
        `Check your phone (${norm.phone}) and enter your M-Pesa PIN.`,
      previewTokenHint: createTicketAccessToken(listing.id),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Resale checkout failed." },
      { status: 500 }
    );
  }
}
