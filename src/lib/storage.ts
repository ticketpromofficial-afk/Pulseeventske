import { supabaseAdmin } from "@/lib/supabase/admin";

export const EVENT_MEDIA_BUCKET = "event-posters";

/**
 * Ensures the public Supabase Storage bucket for event posters and background videos exists.
 */
export async function ensureEventPostersBucket(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!supabaseAdmin) {
    return { ok: false, error: "Supabase storage is not configured." };
  }

  try {
    const { data, error } = await supabaseAdmin.storage.getBucket(
      EVENT_MEDIA_BUCKET
    );
    if (data && !error) {
      return { ok: true };
    }

    const { error: createErr } = await supabaseAdmin.storage.createBucket(
      EVENT_MEDIA_BUCKET,
      {
        public: true,
        fileSizeLimit: 25 * 1024 * 1024,
      }
    );

    if (
      createErr &&
      !/already exists|duplicate/i.test(createErr.message || "")
    ) {
      return { ok: false, error: createErr.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to verify storage bucket.",
    };
  }
}
