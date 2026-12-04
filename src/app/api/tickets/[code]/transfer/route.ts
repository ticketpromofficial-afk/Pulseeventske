import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { generateTicketId, hashTicket, createTicketAccessToken } from "@/lib/tickets";
import { sendTicketSMS } from "@/lib/notifications";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logAudit } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`transfer:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many transfer attempts. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { code } = await params;
    const cleanCode = decodeURIComponent(code || "").trim().toUpperCase();
    const { fromPhone, toPhone } = await req.json();

    if (!cleanCode || !fromPhone || !toPhone) {
      return NextResponse.json(
        { error: "Current holder phone and recipient phone are required." },
        { status: 400 }
      );
    }

    const fromNorm = normalizeKenyanPhone(String(fromPhone));
    const toNorm = normalizeKenyanPhone(String(toPhone));
    if (!fromNorm.isValid || !toNorm.isValid) {
      return NextResponse.json(
        { error: "Enter valid Kenyan phone numbers for both sender and recipient." },
        { status: 400 }
      );
    }

    if (fromNorm.phone === toNorm.phone) {
      return NextResponse.json(
        { error: "Recipient phone number must be different from current holder." },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Ticket transfers require database connection." },
        { status: 503 }
      );
    }

    const newCode = generateTicketId();
    const newHash = hashTicket(newCode);

    const { data: res, error } = await supabaseAdmin.rpc("transfer_ticket", {
      p_old_code: cleanCode,
      p_from_phone: fromNorm.phone,
      p_to_phone: toNorm.phone,
      p_new_code: newCode,
      p_new_hash: newHash,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!res?.success) {
      return NextResponse.json(
        { error: res?.error || "Transfer could not be completed." },
        { status: 400 }
      );
    }

    sendTicketSMS({
      phone: toNorm.phone,
      eventTitle: res.event_title || "TicketProm Event",
      tierName: res.tier_name || "Pass",
      ticketCode: newCode,
      receiptNumber: `TRANSFER-${cleanCode}`,
    }).catch(() => {});

    await logAudit({
      actorEmail: fromNorm.phone,
      action: "ticket.transferred",
      entityType: "ticket",
      entityId: cleanCode,
      metadata: { newCode, toPhone: toNorm.phone },
      req,
    });

    return NextResponse.json({
      success: true,
      newCode,
      newAccessToken: createTicketAccessToken(newCode),
      message: `Pass transferred! New code ${newCode} sent to ${toNorm.phone}.`,
    });
  } catch {
    return NextResponse.json({ error: "Transfer failed" }, { status: 500 });
  }
}
