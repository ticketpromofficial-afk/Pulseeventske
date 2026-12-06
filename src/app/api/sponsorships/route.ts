import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthContext, logAudit } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSiteCms } from "@/lib/cms";
import {
  initiateSTKPush,
  isDarajaConfigured,
  normalizeKenyanPhone,
  orderStore,
  resolveMpesaCallbackUrl,
} from "@/lib/mpesa";
import {
  memorySponsorships,
  SPONSORSHIP_FEE_KES,
  validateSponsorshipPayload,
  type SponsorshipApplicationRecord,
} from "@/lib/sponsorships";
import { sendSponsorshipConfirmationEmail } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  if (supabaseAdmin) {
    let query = supabaseAdmin
      .from("sponsorship_applications")
      .select("*")
      .order("created_at", { ascending: false });

    if (auth.profile.role !== "admin") {
      query = query.eq("organizer_id", auth.user.id);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, applications: data || [] });
  }

  const mine =
    auth.profile.role === "admin"
      ? memorySponsorships
      : memorySponsorships.filter((s) => s.organizer_id === auth.user.id);

  return NextResponse.json({ success: true, applications: mine });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`sponsorships_post:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const auth = await getAuthContext();
    const check = validateSponsorshipPayload(body, auth?.user.id || null);

    if (!check.valid || !check.data) {
      return NextResponse.json(
        { error: check.error || "Invalid sponsorship application." },
        { status: 400 }
      );
    }

    const norm = normalizeKenyanPhone(check.data.contact_phone);
    if (!norm.isValid) {
      return NextResponse.json(
        {
          error:
            norm.error ||
            "Please enter a valid Kenyan M-Pesa phone number (e.g. 07XX XXX XXX).",
        },
        { status: 400 }
      );
    }
    check.data.contact_phone = norm.phone;

    const cms = await getSiteCms();
    const isLiveDaraja = isDarajaConfigured();

    if (!isLiveDaraja && !cms.platform.allowDemoCheckout) {
      return NextResponse.json(
        { error: "Payment service is not configured." },
        { status: 503 }
      );
    }

    const callbackUrl = resolveMpesaCallbackUrl(req.nextUrl.origin);
    const stkRes = await initiateSTKPush({
      phone: norm.phone,
      amount: SPONSORSHIP_FEE_KES,
      accountRef: "SPONSOR",
      callbackUrl,
      description: "TicketProm Sponsorship",
    });

    const checkoutRequestId = stkRes.CheckoutRequestID;
    let dbOrderId = `SPN-${Date.now().toString(36).toUpperCase()}`;

    if (supabaseAdmin) {
      const baseRecord = {
        organizer_id: check.data.organizer_id,
        event_id: check.data.event_id,
        event_title: check.data.event_title,
        category: check.data.category,
        county: check.data.county,
        venue: check.data.venue,
        event_date: check.data.event_date,
        expected_attendance: check.data.expected_attendance,
        target_amount_kes: check.data.target_amount_kes,
        preferred_categories: check.data.preferred_categories,
        contact_name: check.data.contact_name,
        contact_phone: norm.phone,
        contact_email: check.data.contact_email,
        pitch: check.data.pitch,
        deck_url: check.data.deck_url,
      };

      let insertedRes = await supabaseAdmin
        .from("sponsorship_applications")
        .insert({
          ...baseRecord,
          fee_kes: SPONSORSHIP_FEE_KES,
          payment_status: "pending",
          checkout_request_id: checkoutRequestId,
          status: "pending_payment",
        })
        .select()
        .single();

      let migration012Applied = true;
      if (
        insertedRes.error &&
        (insertedRes.error.message.includes("fee_kes") ||
          insertedRes.error.message.includes("sponsorship_applications_status_check") ||
          insertedRes.error.code === "42703")
      ) {
        migration012Applied = false;
        insertedRes = await supabaseAdmin
          .from("sponsorship_applications")
          .insert({
            ...baseRecord,
            status: "pending",
          })
          .select()
          .single();
      }

      const inserted = insertedRes.data;
      const error = insertedRes.error;

      if (error || !inserted) {
        return NextResponse.json(
          { error: error?.message || "Failed to submit sponsorship application." },
          { status: 500 }
        );
      }

      if (migration012Applied) {
        const { data: orderRow, error: orderErr } = await supabaseAdmin
          .from("orders")
          .insert({
            buyer_id: auth?.user.id || null,
            event_id: check.data.event_id,
            tier_id: null,
            order_type: "sponsorship",
            sponsorship_id: inserted.id,
            quantity: 1,
            amount_kes: SPONSORSHIP_FEE_KES,
            phone: norm.phone,
            status: "pending",
            checkout_request_id: checkoutRequestId,
            expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          })
          .select("id")
          .single();

        if (orderErr) {
          console.error("Sponsorship order insert error:", orderErr);
        }
        if (orderRow?.id) {
          dbOrderId = orderRow.id;
        }
      }

      orderStore.set(checkoutRequestId, {
        orderId: dbOrderId,
        checkoutRequestId,
        orderType: "sponsorship",
        sponsorshipId: inserted.id,
        phone: norm.phone,
        amount: SPONSORSHIP_FEE_KES,
        eventId: check.data.event_id || undefined,
        eventTitle: check.data.event_title,
        status: "pending",
        createdAt: Date.now(),
      });

      if (!isLiveDaraja && cms.platform.allowDemoCheckout) {
        setTimeout(async () => {
          const ord = orderStore.get(checkoutRequestId);
          if (!ord || ord.status !== "pending") return;
          const receipt = `SIMS${Math.floor(100000 + Math.random() * 900000)}KE`;

          if (supabaseAdmin) {
            await supabaseAdmin.rpc("confirm_reservation", {
              p_checkout_request_id: checkoutRequestId,
              p_receipt_number: receipt,
              p_paid_amount: SPONSORSHIP_FEE_KES,
            });
          }

          orderStore.set(checkoutRequestId, {
            ...ord,
            status: "paid",
            mpesaReceipt: receipt,
          });
        }, 3000);
      }

      await logAudit({
        actorId: auth?.user.id || null,
        actorEmail: check.data.contact_email,
        action: "sponsorship.submitted",
        entityType: "sponsorship_application",
        entityId: inserted.id,
        metadata: {
          eventTitle: check.data.event_title,
          targetAmountKes: check.data.target_amount_kes,
          feeKes: SPONSORSHIP_FEE_KES,
          checkoutRequestId,
        },
        req,
      });

      sendSponsorshipConfirmationEmail({
        toEmail: check.data.contact_email,
        companyName: check.data.contact_name,
        contactName: check.data.contact_name,
        packageTier: check.data.category || "Sponsorship",
        eventTitle: check.data.event_title,
        amountKes: SPONSORSHIP_FEE_KES,
        status: "pending",
      }).catch(() => {});

      return NextResponse.json(
        {
          success: true,
          source: "supabase",
          application: inserted,
          checkoutRequestId,
          orderId: dbOrderId,
          phone: norm.phone,
          amount: SPONSORSHIP_FEE_KES,
        },
        { status: 201 }
      );
    }

    const memRecord: SponsorshipApplicationRecord = {
      id: `sp_${Date.now().toString(36)}`,
      ...check.data,
      fee_kes: SPONSORSHIP_FEE_KES,
      payment_status: "pending",
      checkout_request_id: checkoutRequestId,
      mpesa_receipt: null,
      status: "pending_payment",
      created_at: new Date().toISOString(),
    };
    memorySponsorships.unshift(memRecord);

    orderStore.set(checkoutRequestId, {
      orderId: dbOrderId,
      checkoutRequestId,
      orderType: "sponsorship",
      sponsorshipId: memRecord.id,
      phone: norm.phone,
      amount: SPONSORSHIP_FEE_KES,
      eventId: check.data.event_id || undefined,
      eventTitle: check.data.event_title,
      status: "pending",
      createdAt: Date.now(),
    });

    if (!isLiveDaraja && cms.platform.allowDemoCheckout) {
      setTimeout(() => {
        const ord = orderStore.get(checkoutRequestId);
        if (!ord || ord.status !== "pending") return;
        const receipt = `SIMS${Math.floor(100000 + Math.random() * 900000)}KE`;
        orderStore.set(checkoutRequestId, {
          ...ord,
          status: "paid",
          mpesaReceipt: receipt,
        });
        const idx = memorySponsorships.findIndex((s) => s.id === memRecord.id);
        if (idx >= 0) {
          memorySponsorships[idx] = {
            ...memorySponsorships[idx],
            payment_status: "paid",
            mpesa_receipt: receipt,
            status: "pending",
          };
        }
      }, 3000);
    }

    sendSponsorshipConfirmationEmail({
      toEmail: check.data.contact_email,
      companyName: check.data.contact_name,
      contactName: check.data.contact_name,
      packageTier: check.data.category || "Sponsorship",
      eventTitle: check.data.event_title,
      amountKes: SPONSORSHIP_FEE_KES,
      status: "pending",
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        source: "memory",
        application: memRecord,
        checkoutRequestId,
        orderId: dbOrderId,
        phone: norm.phone,
        amount: SPONSORSHIP_FEE_KES,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/sponsorships error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
