import { NextRequest, NextResponse } from "next/server";
import {
  initiateSTKPush,
  normalizeKenyanPhone,
  orderStore,
  resolveMpesaCallbackUrl,
} from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSiteCms } from "@/lib/cms";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;
  const auth = guard.auth;

  try {
    const body = await req.json();
    const { phone, eventId, packageId } = body;

    if (!phone || !eventId || !packageId) {
      return NextResponse.json(
        { error: "Phone, eventId, and packageId are required." },
        { status: 400 }
      );
    }

    const norm = normalizeKenyanPhone(String(phone));
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Invalid Kenyan phone number" },
        { status: 400 }
      );
    }

    const cms = await getSiteCms();
    const pkgKey = String(packageId).toLowerCase();
    const pkg = cms.promo_packages.find((p) => p.id === pkgKey && p.active);
    if (!pkg) {
      return NextResponse.json(
        { error: "Promotion package not found or inactive." },
        { status: 400 }
      );
    }

    let eventTitle = "TicketProm Event";

    if (supabaseAdmin) {
      const { data: ev } = await supabaseAdmin
        .from("events")
        .select("id, title, organizer_id")
        .eq("id", eventId)
        .maybeSingle();
      if (!ev) {
        return NextResponse.json(
          { error: "Target event not found." },
          { status: 404 }
        );
      }

      const allowed = await canUserAccessEvent(auth, ev.id);
      if (!allowed) {
        return NextResponse.json(
          { error: "Forbidden: you can only promote your own events." },
          { status: 403 }
        );
      }
      eventTitle = ev.title;
    }

    const isLiveDaraja = Boolean(
      process.env.MPESA_CONSUMER_KEY &&
        process.env.MPESA_CONSUMER_SECRET &&
        process.env.MPESA_PASSKEY &&
        !process.env.MPESA_CONSUMER_KEY.includes("your_")
    );

    if (!isLiveDaraja && !cms.platform.allowDemoCheckout) {
      return NextResponse.json(
        { error: "M-Pesa payment gateway is not configured." },
        { status: 503 }
      );
    }

    const callbackUrl = resolveMpesaCallbackUrl(req.nextUrl.origin);

    const stkRes = await initiateSTKPush({
      phone: norm.phone,
      amount: pkg.price_kes,
      accountRef: `PROMO-${pkg.name.toUpperCase()}`.slice(0, 12),
      callbackUrl,
      description: `${pkg.name} Promo`,
    });

    const checkoutRequestId = stkRes.CheckoutRequestID;
    let dbOrderId = `PRM-${Date.now().toString(36).toUpperCase()}`;

    if (supabaseAdmin) {
      const { data: promoRow } = await supabaseAdmin
        .from("promotions")
        .insert({
          event_id: eventId,
          package: pkg.id,
          amount_kes: pkg.price_kes,
          paid: false,
          status: "pending",
          checkout_request_id: checkoutRequestId,
        })
        .select("id")
        .single();

      const { data: orderRow } = await supabaseAdmin
        .from("orders")
        .insert({
          buyer_id: auth?.user.id || null,
          event_id: eventId,
          tier_id: null,
          order_type: "promotion",
          promotion_id: promoRow?.id || null,
          quantity: 1,
          amount_kes: pkg.price_kes,
          phone: norm.phone,
          status: "pending",
          checkout_request_id: checkoutRequestId,
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single();

      if (orderRow?.id) {
        dbOrderId = orderRow.id;
        if (promoRow?.id) {
          await supabaseAdmin
            .from("promotions")
            .update({ order_id: orderRow.id })
            .eq("id", promoRow.id);
        }
      }
    }

    orderStore.set(checkoutRequestId, {
      orderId: dbOrderId,
      checkoutRequestId,
      orderType: "promotion",
      phone: norm.phone,
      amount: pkg.price_kes,
      eventId,
      eventTitle,
      promoPackage: pkg.id,
      status: "pending",
      createdAt: Date.now(),
    });

    if (!isLiveDaraja && cms.platform.allowDemoCheckout) {
      setTimeout(async () => {
        const order = orderStore.get(checkoutRequestId);
        if (!order || order.status !== "pending") return;

        const receipt = `SIMP${Math.floor(100000 + Math.random() * 900000)}KE`;

        if (supabaseAdmin) {
          await supabaseAdmin.rpc("confirm_reservation", {
            p_checkout_request_id: checkoutRequestId,
            p_receipt_number: receipt,
            p_paid_amount: pkg.price_kes,
          });
        }

        orderStore.set(checkoutRequestId, {
          ...order,
          status: "paid",
          mpesaReceipt: receipt,
        });

        await logAudit({
          actorEmail: norm.phone,
          action: "promotion.demo_settled",
          entityType: "event",
          entityId: eventId,
          metadata: { package: pkg.id, receipt, amount: pkg.price_kes },
        });
      }, 3000);
    }

    return NextResponse.json({
      success: true,
      checkoutRequestId,
      orderId: dbOrderId,
      phone: norm.phone,
      amount: pkg.price_kes,
      customerMessage:
        stkRes.CustomerMessage ||
        `M-Pesa prompt sent to ${norm.phone} to activate ${pkg.name}.`,
    });
  } catch (error) {
    console.error("Promotion checkout error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to initiate promotion checkout",
      },
      { status: 500 }
    );
  }
}
