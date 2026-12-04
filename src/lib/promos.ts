import { supabaseAdmin } from "@/lib/supabase/admin";

export interface PromoEvaluation {
  valid: boolean;
  code?: string;
  discountKes: number;
  finalSubtotalKes: number;
  reason?: string;
}

/**
 * Evaluates a promo/discount code strictly on the server.
 */
export async function evaluatePromoCode(
  rawCode: string | undefined | null,
  eventId: string | undefined,
  subtotalKes: number
): Promise<PromoEvaluation> {
  const code = (rawCode || "").trim().toUpperCase();
  if (!code) {
    return { valid: true, discountKes: 0, finalSubtotalKes: subtotalKes };
  }

  if (!supabaseAdmin) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: "Promo codes require database connection.",
    };
  }

  const { data: promo, error } = await supabaseAdmin
    .from("promo_codes")
    .select("*")
    .eq("code", code)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !promo) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: "Invalid or inactive promo code.",
    };
  }

  if (promo.event_id && eventId && promo.event_id !== eventId) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: "This promo code does not apply to this event.",
    };
  }

  if (promo.expires_at && new Date(promo.expires_at).getTime() < Date.now()) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: "This promo code has expired.",
    };
  }

  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: "This promo code has reached its usage limit.",
    };
  }

  if (subtotalKes < Number(promo.min_amount_kes || 0)) {
    return {
      valid: false,
      discountKes: 0,
      finalSubtotalKes: subtotalKes,
      reason: `Minimum order of KES ${Number(promo.min_amount_kes).toLocaleString()} required.`,
    };
  }

  let discountKes =
    promo.discount_type === "percent"
      ? Math.round((subtotalKes * Number(promo.discount_value)) / 100)
      : Math.round(Number(promo.discount_value));

  discountKes = Math.max(0, Math.min(subtotalKes, discountKes));

  return {
    valid: true,
    code,
    discountKes,
    finalSubtotalKes: Math.max(0, subtotalKes - discountKes),
  };
}
