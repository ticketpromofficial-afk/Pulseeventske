import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthContext, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";
import {
  buildTicketPassPath,
  createOrderAccessToken,
  verifyOrderAccessToken,
} from "@/lib/tickets";
import {
  recordNotificationLog,
  sendOrderConfirmationEmail,
} from "@/lib/notifications";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { formatKenyanDateTime } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(req);
  const { id } = await params;

  const rl = checkRateLimit(`order_resend_email:${id}:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many email attempts. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let body: { email?: string; token?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const token =
    req.nextUrl.searchParams.get("token") ||
    req.nextUrl.searchParams.get("t") ||
    body.token ||
    null;

  const hasToken = verifyOrderAccessToken(id, token);
  const auth = hasToken ? null : await getAuthContext();

  if (!hasToken && !auth) {
    return NextResponse.json(
      { error: "Valid order access token or authenticated session required." },
      { status: 401 }
    );
  }

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Order email service unavailable." },
      { status: 503 }
    );
  }

  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select(
      `id, buyer_id, buyer_name, buyer_email, event_id, quantity, amount_kes,
       phone, status, mpesa_receipt,
       events (id, slug, title, venue, starts_at, stream_url)`
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const isAuthorized =
    hasToken ||
    Boolean(
      auth &&
        ((order.buyer_id && order.buyer_id === auth.user.id) ||
          (await canUserAccessEvent(auth, order.event_id)))
    );

  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  if (order.status !== "paid") {
    return NextResponse.json(
      { error: "Confirmation emails can only be sent for paid orders." },
      { status: 409 }
    );
  }

  const requestedEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (requestedEmail && !isValidEmail(requestedEmail)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const targetEmail = requestedEmail || order.buyer_email?.trim() || "";
  if (!targetEmail) {
    return NextResponse.json(
      { error: "No email address on file. Enter an email address to send confirmation." },
      { status: 400 }
    );
  }

  if (requestedEmail && requestedEmail !== order.buyer_email) {
    await supabaseAdmin
      .from("orders")
      .update({ buyer_email: requestedEmail })
      .eq("id", order.id);
  }

  const { data: tickets } = await supabaseAdmin
    .from("tickets")
    .select("code, seat_label, ticket_tiers(name)")
    .eq("order_id", order.id)
    .order("created_at", { ascending: true });

  const ev = (Array.isArray(order.events) ? order.events[0] : order.events) as {
    id: string;
    slug?: string | null;
    title: string;
    venue: string;
    starts_at?: string | null;
    stream_url?: string | null;
  } | null;

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL ||
    req.nextUrl.origin ||
    "https://ticketprom.co.ke"
  ).replace(/\/$/, "");

  const orderUrl = `${baseUrl}/orders/${order.id}?token=${encodeURIComponent(
    createOrderAccessToken(order.id)
  )}`;

  const payload = {
    orderId: order.id,
    toEmail: targetEmail,
    buyerName: order.buyer_name,
    eventTitle: ev?.title || "TicketProm Event",
    venue: ev?.venue || "Kenya",
    dateLabel: ev?.starts_at ? formatKenyanDateTime(ev.starts_at) : "Upcoming",
    receiptNumber: order.mpesa_receipt || "CONFIRMED",
    amountKes: Number(order.amount_kes || 0),
    orderUrl,
    streamUrl: ev?.stream_url || null,
    tickets: (tickets || []).map((t) => {
      const tier = Array.isArray(t.ticket_tiers)
        ? t.ticket_tiers[0]
        : t.ticket_tiers;
      return {
        code: t.code,
        tierName: (tier as { name?: string } | null)?.name || "Ticket Pass",
        passUrl: `${baseUrl}${buildTicketPassPath(t.code)}`,
        seatLabel: t.seat_label || null,
      };
    }),
  };

  const result = await sendOrderConfirmationEmail(payload);

  await recordNotificationLog({
    orderId: order.id,
    channel: "email",
    recipient: targetEmail,
    subject: `Your Tickets for ${payload.eventTitle}`,
    payload: payload as unknown as Record<string, unknown>,
    result,
  });

  await logAudit({
    actorId: auth?.user.id || null,
    actorEmail: auth?.user.email || targetEmail,
    action: "order.confirmation_email_resent",
    entityType: "order",
    entityId: order.id,
    metadata: {
      toEmail: targetEmail,
      success: result.success,
      simulated: Boolean(result.simulated),
      messageId: result.messageId || null,
    },
    req,
  });

  if (!result.success) {
    return NextResponse.json(
      { error: result.error || "Email dispatch failed." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    success: true,
    recipient: targetEmail,
    messageId: result.messageId || null,
    simulated: Boolean(result.simulated),
  });
}
