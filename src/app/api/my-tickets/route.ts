import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { formatKenyanDateTime } from "@/lib/sanitize";
import {
  createOrderAccessToken,
  createTicketAccessToken,
} from "@/lib/tickets";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`my_tickets:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many lookups. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { phone, receipt, email, orderId } = await req.json();

    const cleanReceipt = receipt ? String(receipt).trim().toUpperCase() : "";
    const cleanEmail = email ? String(email).trim().toLowerCase() : "";
    const cleanOrderId = orderId ? String(orderId).trim() : "";

    const byPhoneReceipt = Boolean(phone && cleanReceipt);
    const byEmailOrder = Boolean(cleanEmail && cleanOrderId);

    if (!byPhoneReceipt && !byEmailOrder) {
      return NextResponse.json(
        {
          error:
            "Provide your M-Pesa phone & receipt code, OR your email & order ID.",
        },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ success: true, tickets: [] });
    }

    let order: {
      id: string;
      phone: string;
      mpesa_receipt: string | null;
      status: string;
      created_at: string;
    } | null = null;

    if (byPhoneReceipt) {
      const norm = normalizeKenyanPhone(String(phone));
      if (!norm.isValid) {
        return NextResponse.json(
          { error: norm.error || "Invalid Kenyan phone number" },
          { status: 400 }
        );
      }
      if (cleanReceipt.length < 4) {
        return NextResponse.json(
          { error: "Enter a valid receipt or FREE code." },
          { status: 400 }
        );
      }
      const { data } = await supabaseAdmin
        .from("orders")
        .select("id, phone, mpesa_receipt, status, created_at")
        .eq("phone", norm.phone)
        .ilike("mpesa_receipt", cleanReceipt)
        .eq("status", "paid")
        .maybeSingle();
      order = data;
    } else if (byEmailOrder) {
      const { data } = await supabaseAdmin
        .from("orders")
        .select("id, phone, mpesa_receipt, status, created_at")
        .eq("id", cleanOrderId)
        .ilike("buyer_email", cleanEmail)
        .eq("status", "paid")
        .maybeSingle();
      order = data;
    }

    if (!order) {
      return NextResponse.json(
        {
          error:
            "No paid order matched those details. Double-check your M-Pesa SMS or confirmation email.",
        },
        { status: 404 }
      );
    }

    const { data: tickets } = await supabaseAdmin
      .from("tickets")
      .select(
        "code, status, used_at, events(title, venue, starts_at), ticket_tiers(name, price_kes)"
      )
      .eq("order_id", order.id);

    const results = (tickets || []).map((t) => {
      const ev = (Array.isArray(t.events) ? t.events[0] : t.events) as {
        title?: string;
        venue?: string;
        starts_at?: string;
      } | null;
      const tier = (
        Array.isArray(t.ticket_tiers) ? t.ticket_tiers[0] : t.ticket_tiers
      ) as {
        name?: string;
        price_kes?: number;
      } | null;

      return {
        code: t.code,
        accessToken: createTicketAccessToken(t.code),
        status: t.status,
        usedAt: t.used_at,
        eventTitle: ev?.title || "TicketProm Event",
        venue: ev?.venue || "Kenya",
        startsAt: ev?.starts_at
          ? formatKenyanDateTime(ev.starts_at)
          : "Upcoming",
        tierName: tier?.name || "General Pass",
        priceKes: tier?.price_kes || 0,
        receipt: order!.mpesa_receipt || "CONFIRMED",
      };
    });

    const orderToken = createOrderAccessToken(order.id);
    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderUrl: `/orders/${order.id}?token=${encodeURIComponent(orderToken)}`,
      tickets: results,
    });
  } catch {
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}
