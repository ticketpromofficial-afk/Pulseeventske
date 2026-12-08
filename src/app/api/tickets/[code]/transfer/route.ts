import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { generateTicketId, hashTicket, createTicketAccessToken, buildTicketPassPath } from "@/lib/tickets";
import { sendGiftPassEmail, sendGiftPassSMS, sendTicketSMS } from "@/lib/notifications";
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
    const body = await req.json();
    const {
      fromPhone,
      toPhone,
      isGift = false,
      giftedByName,
      recipientName,
      recipientEmail,
      giftMessage,
    } = body;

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
    const cleanRecEmail = recipientEmail
      ? String(recipientEmail).trim().toLowerCase().slice(0, 160)
      : null;

    if (cleanRecEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanRecEmail)) {
      return NextResponse.json(
        { error: "Enter a valid recipient email address." },
        { status: 400 }
      );
    }

    let { data: res, error } = await supabaseAdmin.rpc("transfer_ticket", {
      p_old_code: cleanCode,
      p_from_phone: fromNorm.phone,
      p_to_phone: toNorm.phone,
      p_new_code: newCode,
      p_new_hash: newHash,
      p_is_gift: Boolean(isGift),
      p_gifted_by_name: giftedByName ? String(giftedByName).trim().slice(0, 120) : null,
      p_recipient_name: recipientName ? String(recipientName).trim().slice(0, 120) : null,
      p_recipient_email: cleanRecEmail,
      p_gift_message: giftMessage ? String(giftMessage).trim().slice(0, 320) : null,
    });

    if (error && /function transfer_ticket/i.test(error.message || "")) {
      const legacy = await supabaseAdmin.rpc("transfer_ticket", {
        p_old_code: cleanCode,
        p_from_phone: fromNorm.phone,
        p_to_phone: toNorm.phone,
        p_new_code: newCode,
        p_new_hash: newHash,
      });
      res = legacy.data;
      error = legacy.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!res?.success) {
      return NextResponse.json(
        { error: res?.error || "Transfer could not be completed." },
        { status: 400 }
      );
    }

    const baseUrl = (
      process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
    ).replace(/\/$/, "");
    const passUrl = `${baseUrl}${buildTicketPassPath(newCode)}`;

    if (isGift) {
      sendGiftPassSMS({
        phone: toNorm.phone,
        recipientName: recipientName ? String(recipientName) : null,
        giftedByName: giftedByName ? String(giftedByName) : null,
        eventTitle: res.event_title || "TicketProm Event",
        tierName: res.tier_name || "Pass",
        ticketCode: newCode,
        giftMessage: giftMessage ? String(giftMessage) : null,
        passUrl,
      }).catch(() => {});

      if (cleanRecEmail) {
        sendGiftPassEmail({
          toEmail: cleanRecEmail,
          recipientName: recipientName ? String(recipientName) : null,
          giftedByName: giftedByName ? String(giftedByName) : null,
          eventTitle: res.event_title || "TicketProm Event",
          venue: "Kenya",
          dateLabel: "Upcoming",
          tierName: res.tier_name || "Pass",
          ticketCode: newCode,
          giftMessage: giftMessage ? String(giftMessage) : null,
          passUrl,
        }).catch(() => {});
      }
    } else {
      sendTicketSMS({
        phone: toNorm.phone,
        eventTitle: res.event_title || "TicketProm Event",
        tierName: res.tier_name || "Pass",
        ticketCode: newCode,
        receiptNumber: `TRANSFER-${cleanCode}`,
      }).catch(() => {});
    }

    await logAudit({
      actorEmail: fromNorm.phone,
      action: isGift ? "ticket.gifted" : "ticket.transferred",
      entityType: "ticket",
      entityId: cleanCode,
      metadata: {
        newCode,
        toPhone: toNorm.phone,
        isGift: Boolean(isGift),
      },
      req,
    });

    return NextResponse.json({
      success: true,
      newCode,
      newAccessToken: createTicketAccessToken(newCode),
      message: isGift
        ? `Gift pass ${newCode} sent to ${recipientName || toNorm.phone}!`
        : `Pass transferred! New code ${newCode} sent to ${toNorm.phone}.`,
    });
  } catch {
    return NextResponse.json({ error: "Transfer failed" }, { status: 500 });
  }
}
