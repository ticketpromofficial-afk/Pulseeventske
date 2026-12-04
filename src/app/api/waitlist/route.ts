import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`waitlist:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { eventId, tierId, phone, email, fullName } = await req.json();
    if (!eventId || !phone) {
      return NextResponse.json(
        { error: "Event and Kenyan mobile number are required." },
        { status: 400 }
      );
    }

    const norm = normalizeKenyanPhone(String(phone));
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Invalid Kenyan phone number." },
        { status: 400 }
      );
    }

    if (supabaseAdmin) {
      const { error } = await supabaseAdmin.from("event_waitlist").insert({
        event_id: eventId,
        tier_id: tierId || null,
        phone: norm.phone,
        email: email ? String(email).trim().slice(0, 160) : null,
        full_name: fullName ? String(fullName).trim().slice(0, 120) : null,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      message: "You are on the waitlist. We will SMS you if passes open up.",
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
