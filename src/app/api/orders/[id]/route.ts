import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";
import {
  createTicketAccessToken,
  verifyOrderAccessToken,
} from "@/lib/tickets";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { formatKenyanDateTime } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone;
  return `${phone.slice(0, 6)}***${phone.slice(-3)}`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`order_get:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await params;
  const token =
    req.nextUrl.searchParams.get("token") || req.nextUrl.searchParams.get("t");
  const hasToken = verifyOrderAccessToken(id, token);
  const auth = hasToken ? null : await getAuthContext();

  if (!hasToken && !auth) {
    return NextResponse.json(
      { error: "Valid order access token required." },
      { status: 401 }
    );
  }

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Order lookup unavailable" }, { status: 503 });
  }

  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select(
      `id, buyer_id, buyer_name, buyer_email, event_id, quantity, amount_kes,
       discount_kes, service_fee_kes, promo_code, phone, status, mpesa_receipt, created_at,
       events (id, slug, title, venue, county, starts_at, ends_at, event_format, stream_url, gate_instructions)`
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const isAuthorized =
    hasToken ||
    Boolean(
      auth &&
        ((order.buyer_id && order.buyer_id === auth.user.id) ||
          (await canUserAccessEvent(auth, order.event_id)))
    );

  if (!isAuthorized) {
    return NextResponse.json(
      { error: "Valid order access token required." },
      { status: 403 }
    );
  }

  const { data: tickets } = await supabaseAdmin
    .from("tickets")
    .select(
      "id, code, hash, status, used_at, scans_used, max_scans, attendee_name, seat_label, ticket_tiers(name, price_kes)"
    )
    .eq("order_id", order.id)
    .order("created_at", { ascending: true });

  const ev = (Array.isArray(order.events) ? order.events[0] : order.events) as {
    id: string;
    slug: string;
    title: string;
    venue: string;
    county?: string;
    starts_at: string;
    ends_at?: string | null;
    event_format?: string | null;
    stream_url?: string | null;
    gate_instructions?: string | null;
  } | null;

  return NextResponse.json({
    success: true,
    order: {
      id: order.id,
      status: order.status,
      quantity: order.quantity,
      amountKes: order.amount_kes,
      discountKes: order.discount_kes,
      serviceFeeKes: order.service_fee_kes,
      promoCode: order.promo_code,
      mpesaReceipt: order.mpesa_receipt,
      phoneMasked: maskPhone(order.phone),
      buyerName: order.buyer_name,
      buyerEmail: order.buyer_email,
      createdAt: order.created_at,
      event: ev
        ? {
            id: ev.id,
            slug: ev.slug,
            title: ev.title,
            venue: ev.venue,
            county: ev.county || "Kenya",
            startsAtFormatted: formatKenyanDateTime(ev.starts_at),
            eventFormat: ev.event_format || "in_person",
            streamUrl: order.status === "paid" ? ev.stream_url || null : null,
            gateInstructions: ev.gate_instructions || null,
          }
        : null,
      tickets: (tickets || []).map((t) => {
        const tier = (Array.isArray(t.ticket_tiers)
          ? t.ticket_tiers[0]
          : t.ticket_tiers) as { name?: string; price_kes?: number } | null;
        return {
          code: t.code,
          hash: t.hash,
          accessToken: createTicketAccessToken(t.code),
          status: t.status,
          usedAt: t.used_at,
          scansUsed: t.scans_used || 0,
          maxScans: t.max_scans || 1,
          attendeeName: t.attendee_name,
          seatLabel: t.seat_label,
          tierName: tier?.name || "General Admission",
          priceKes: tier?.price_kes || 0,
        };
      }),
    },
  });
}
