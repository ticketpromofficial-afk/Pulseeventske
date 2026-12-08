import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { orderStore } from "@/lib/mpesa";
import { formatDate, formatDateRange } from "@/lib/format";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTicketAccessToken } from "@/lib/tickets";
import { getAuthContext } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";

export const dynamic = "force-dynamic";

function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone;
  return `${phone.slice(0, 6)}***${phone.slice(-3)}`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ticket_get:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429 }
    );
  }
  const { code } = await params;
  const cleanCode = decodeURIComponent(code || "").trim().toUpperCase();
  const token = req.nextUrl.searchParams.get("t");

  if (!cleanCode) {
    return NextResponse.json({ error: "Ticket code required" }, { status: 400 });
  }

  const hasToken = verifyTicketAccessToken(cleanCode, token);
  const auth = hasToken ? null : await getAuthContext();

  if (supabaseAdmin) {
    let { data: ticket, error } = await supabaseAdmin
      .from("tickets")
      .select(
        `id, code, hash, phone, status, used_at, created_at, event_id,
         is_gift, gifted_by_name, gift_message,
         events (id, slug, title, venue, county, starts_at, ends_at, gate_instructions),
         ticket_tiers (id, name, price_kes),
         orders (id, buyer_id, mpesa_receipt, amount_kes, buyer_name)`
      )
      .eq("code", cleanCode)
      .maybeSingle();

    if (error && /column|does not exist/i.test(error.message || "")) {
      const legacy = await supabaseAdmin
        .from("tickets")
        .select(
          `id, code, hash, phone, status, used_at, created_at, event_id,
           events (id, slug, title, venue, county, starts_at, ends_at, gate_instructions),
           ticket_tiers (id, name, price_kes),
           orders (id, buyer_id, mpesa_receipt, amount_kes, buyer_name)`
        )
        .eq("code", cleanCode)
        .maybeSingle();
      ticket = legacy.data as typeof ticket;
      error = legacy.error;
    }

    if (!error && ticket) {
      const ev = (Array.isArray(ticket.events) ? ticket.events[0] : ticket.events) as {
        id: string;
        slug: string;
        title: string;
        venue: string;
        county?: string;
        starts_at: string;
        ends_at?: string | null;
        gate_instructions?: string | null;
      } | null;

      const tier = (Array.isArray(ticket.ticket_tiers)
        ? ticket.ticket_tiers[0]
        : ticket.ticket_tiers) as { id: string; name: string; price_kes: number } | null;

      const order = (Array.isArray(ticket.orders) ? ticket.orders[0] : ticket.orders) as {
        id: string;
        buyer_id?: string | null;
        mpesa_receipt?: string | null;
        amount_kes: number;
        buyer_name?: string | null;
      } | null;

      const isOwnerOrStaff = Boolean(
        auth &&
          ((order?.buyer_id && order.buyer_id === auth.user.id) ||
            (await canUserAccessEvent(auth, ticket.event_id)))
      );

      if (!hasToken && !isOwnerOrStaff) {
        return NextResponse.json(
          {
            error:
              "Pass access token required. Use the link from your SMS/checkout or recover your pass in My Tickets.",
            requiresToken: true,
            code: ticket.code,
            status: ticket.status,
            eventTitle: ev?.title || "TicketProm Event",
          },
          { status: 403 }
        );
      }

      const dateLabel = ev?.starts_at
        ? ev.ends_at && new Date(ev.starts_at).toDateString() !== new Date(ev.ends_at).toDateString()
          ? formatDateRange(ev.starts_at, ev.ends_at)
          : formatDate(ev.starts_at)
        : "Upcoming";

      return NextResponse.json({
        success: true,
        ticket: {
          code: ticket.code,
          hash: ticket.hash,
          status: ticket.status,
          usedAt: ticket.used_at,
          createdAt: ticket.created_at,
          phoneMasked: maskPhone(ticket.phone),
          mpesaReceipt: order?.mpesa_receipt || "VERIFIED",
          tierName: tier?.name || "General Admission",
          priceKes: tier?.price_kes ?? order?.amount_kes ?? 0,
          isGift: Boolean((ticket as { is_gift?: boolean }).is_gift),
          giftedByName: (ticket as { gifted_by_name?: string | null }).gifted_by_name || null,
          giftMessage: (ticket as { gift_message?: string | null }).gift_message || null,
          event: ev
            ? {
                id: ev.id,
                slug: ev.slug,
                title: ev.title,
                venue: ev.venue,
                dateLabel,
                gateInstructions: ev.gate_instructions || null,
              }
            : null,
        },
      });
    }
  }

  // Fallback check in-memory orders (for demo mode without DB)
  for (const order of orderStore.values()) {
    const match = order.tickets?.find((t) => t.code === cleanCode);
    if (match) {
      if (!hasToken && !auth) {
        return NextResponse.json(
          {
            error: "Pass access token required.",
            requiresToken: true,
            code: match.code,
            eventTitle: order.eventTitle || "TicketProm Event",
          },
          { status: 403 }
        );
      }
      return NextResponse.json({
        success: true,
        ticket: {
          code: match.code,
          hash: match.hash,
          status: "valid",
          usedAt: null,
          phoneMasked: maskPhone(order.phone),
          mpesaReceipt: order.mpesaReceipt || "SIMULATED",
          tierName: order.tierName || "General Admission",
          priceKes: order.amount,
          event: {
            id: order.eventId || "",
            slug: order.eventId || "",
            title: order.eventTitle || "TicketProm Event",
            venue: "Kenya",
            dateLabel: "Upcoming",
            gateInstructions: null,
          },
        },
      });
    }
  }

  return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
}
