import { supabaseAdmin } from "@/lib/supabase/admin";
import { getMpesaConfigStatus } from "@/lib/mpesa";
import { EVENT_MEDIA_BUCKET } from "@/lib/storage";
import { getAiProviderStatus, type AiProviderStatus } from "@/lib/ai";
import { getEmailConfigDiagnostics } from "@/lib/notifications";

export interface PlatformReadiness {
  database: "ok" | "unconfigured" | "error";
  storageBucketReady: boolean;
  publishedEventsCount: number;
  mpesa: ReturnType<typeof getMpesaConfigStatus>;
  smsConfigured: boolean;
  emailConfigured: boolean;
  emailProvider: "resend" | "smtp" | "none";
  emailWarning: string | null;
  cronSecretConfigured: boolean;
  ai: AiProviderStatus;
}

/**
 * Evaluates non-sensitive infrastructure and live-event readiness across DB, Storage, M-Pesa, SMS, Email, and Cron.
 */
export async function getPlatformReadiness(options?: {
  publishedEventsCountOverride?: number;
}): Promise<PlatformReadiness> {
  let database: "ok" | "unconfigured" | "error" = "unconfigured";
  let storageBucketReady = false;
  let publishedEventsCount = options?.publishedEventsCountOverride ?? 0;

  if (supabaseAdmin) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const pingPromise = supabaseAdmin
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("status", "published");
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Health ping timeout")), 2500);
      });
      const { count, error } = await Promise.race([pingPromise, timeoutPromise]);
      database = error ? "error" : "ok";
      if (!error && options?.publishedEventsCountOverride === undefined) {
        publishedEventsCount = count ?? 0;
      }
    } catch {
      database = "error";
    } finally {
      if (timer) clearTimeout(timer);
    }

    try {
      const { data, error } = await supabaseAdmin.storage.getBucket(
        EVENT_MEDIA_BUCKET
      );
      storageBucketReady = Boolean(data && !error);
    } catch {
      storageBucketReady = false;
    }
  }

  const smsConfigured = Boolean(
    (process.env.AFRICASTALKING_API_KEY || process.env.AT_API_KEY)?.trim() &&
      (process.env.AFRICASTALKING_USERNAME || process.env.AT_USERNAME) &&
      (process.env.AFRICASTALKING_USERNAME || process.env.AT_USERNAME) !== "sandbox"
  );

  const emailDiag = getEmailConfigDiagnostics();

  const cronSecretConfigured = Boolean(process.env.CRON_SECRET?.trim());

  return {
    database,
    storageBucketReady,
    publishedEventsCount,
    mpesa: getMpesaConfigStatus(),
    smsConfigured,
    emailConfigured: emailDiag.configured,
    emailProvider: emailDiag.provider,
    emailWarning: emailDiag.warning,
    cronSecretConfigured,
    ai: getAiProviderStatus(),
  };
}
