import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { generateEventDraftWithAI } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  const ip = getClientIp(req);
  const rl = checkRateLimit(
    `ai_copilot:${guard.auth.user.id}:${ip}`,
    15,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many AI requests. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      title?: string;
      category?: string;
      county?: string;
      venue?: string;
      startsAt?: string;
      eventFormat?: "in_person" | "online" | "hybrid";
      notes?: string;
      priceHintKes?: number;
    };

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (title.length < 3) {
      return NextResponse.json(
        { error: "Enter an event title first so AI can draft copy and tiers." },
        { status: 400 }
      );
    }

    const draft = await generateEventDraftWithAI({
      title,
      category: body.category,
      county: body.county,
      venue: body.venue,
      startsAt: body.startsAt,
      eventFormat: body.eventFormat,
      notes: body.notes,
      priceHintKes:
        typeof body.priceHintKes === "number" ? body.priceHintKes : undefined,
    });

    return NextResponse.json({ success: true, draft });
  } catch (err) {
    console.error("POST /api/ai/event-copilot error:", err);
    return NextResponse.json(
      { error: "AI copilot could not generate event details." },
      { status: 500 }
    );
  }
}
