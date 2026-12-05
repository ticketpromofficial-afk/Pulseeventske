"use client";

/**
 * Uploads an event poster image or background video (MP4/WebM/OGG/MOV) directly
 * to Supabase Storage via a signed upload URL, avoiding serverless payload limits.
 * Falls back to `/api/admin/upload` for posters if needed.
 */
export async function uploadEventMedia(
  file: File,
  kind: "poster" | "video"
): Promise<string> {
  const signRes = await fetch("/api/media/signed-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind,
      contentType: file.type,
      sizeBytes: file.size,
    }),
  });

  if (signRes.ok) {
    const signData = await signRes.json();
    if (signData.signedUrl && signData.publicUrl) {
      const putRes = await fetch(signData.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "x-upsert": "false",
        },
        body: file,
      });
      if (putRes.ok) {
        return signData.publicUrl as string;
      }
    }
  } else if (kind === "video") {
    const errData = await signRes.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to upload background video.");
  }

  if (kind === "poster") {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok || !data.url) {
      throw new Error(data.error || "Poster upload failed.");
    }
    return data.url as string;
  }

  throw new Error("Video upload failed.");
}
