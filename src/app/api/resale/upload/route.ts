import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { ensureEventPostersBucket, EVENT_MEDIA_BUCKET } from "@/lib/storage";

const ALLOWED_PROOF_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const EXT_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`resale_upload:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many uploads. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Storage bucket is not configured." },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Upload a valid ticket PDF or screenshot image." },
        { status: 400 }
      );
    }

    if (!ALLOWED_PROOF_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WebP images or PDF tickets are accepted." },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Ticket proof must be 10MB or smaller." },
        { status: 400 }
      );
    }

    await ensureEventPostersBucket();

    const ext = EXT_MAP[file.type] || "bin";
    const filePath = `resale-proofs/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(EVENT_MEDIA_BUCKET)
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: uploadErr.message || "Upload failed." },
        { status: 500 }
      );
    }

    const { data: pubData } = supabaseAdmin.storage
      .from(EVENT_MEDIA_BUCKET)
      .getPublicUrl(filePath);

    return NextResponse.json({
      success: true,
      url: pubData.publicUrl,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not process ticket upload." },
      { status: 400 }
    );
  }
}
