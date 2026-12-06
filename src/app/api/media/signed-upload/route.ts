import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { ensureEventPostersBucket, EVENT_MEDIA_BUCKET } from "@/lib/storage";

const POSTER_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
]);

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
};

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Supabase storage is not configured." },
      { status: 500 }
    );
  }

  try {
    const body = await req.json();
    const kind = body.kind === "video" ? "video" : "poster";
    const contentType = String(body.contentType || "").toLowerCase().trim();
    const sizeBytes = Number(body.sizeBytes || 0);

    if (kind === "video") {
      if (!VIDEO_TYPES.has(contentType)) {
        return NextResponse.json(
          { error: "Only MP4, WebM, OGG, or MOV background videos are allowed." },
          { status: 400 }
        );
      }
      if (sizeBytes > 25 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Background video must be 25MB or smaller." },
          { status: 400 }
        );
      }
    } else {
      if (!POSTER_TYPES.has(contentType)) {
        return NextResponse.json(
          { error: "Only JPG, PNG, WebP, or GIF poster images are allowed." },
          { status: 400 }
        );
      }
      if (sizeBytes > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Poster image must be 5MB or smaller." },
          { status: 400 }
        );
      }
    }

    const ext = EXT_BY_MIME[contentType] || (kind === "video" ? "mp4" : "jpg");
    const folder = kind === "video" ? "backgrounds" : "posters";
    const filePath = `${folder}/${guard.auth.user.id.slice(0, 8)}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const bucketReady = await ensureEventPostersBucket();
    if (!bucketReady.ok) {
      return NextResponse.json(
        { error: bucketReady.error || "Storage bucket unavailable." },
        { status: 500 }
      );
    }

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(EVENT_MEDIA_BUCKET)
      .createSignedUploadUrl(filePath);

    if (signErr || !signed) {
      return NextResponse.json(
        { error: signErr?.message || "Could not prepare upload URL." },
        { status: 500 }
      );
    }

    const { data: pub } = supabaseAdmin.storage
      .from(EVENT_MEDIA_BUCKET)
      .getPublicUrl(filePath);

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: `media.signed_upload_${kind}`,
      entityType: "storage",
      entityId: filePath,
      req,
    });

    return NextResponse.json({
      success: true,
      signedUrl: signed.signedUrl,
      token: signed.token,
      path: filePath,
      publicUrl: pub.publicUrl,
    });
  } catch (err) {
    console.error("Signed upload error:", err);
    return NextResponse.json({ error: "Failed to create upload URL." }, { status: 500 });
  }
}
