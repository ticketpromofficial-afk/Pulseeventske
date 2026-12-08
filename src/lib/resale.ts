export const RESALE_MAX_PRICE_MULTIPLIER = 1.2;
export const RESALE_SELLER_FEE_PCT = 5;
export const RESALE_BUYER_FEE_PCT = 5;

export const EXTERNAL_TICKET_PLATFORMS = [
  "Mookh",
  "HustleSasa",
  "Madfun",
  "Tikiti",
  "Eventbrite",
  "Physical Pass",
  "Other",
] as const;

export type ResaleListingStatus =
  | "pending_review"
  | "approved_buyback"
  | "active"
  | "reserved"
  | "sold"
  | "rejected"
  | "cancelled";

export interface ResaleQuote {
  valid: boolean;
  error?: string;
  originalPriceKes: number;
  maxAllowedKes: number;
  askingPriceKes: number;
  sellerFeeKes: number;
  buyerFeeKes: number;
  sellerNetKes: number;
  buyerTotalKes: number;
}

export interface ResaleListingRecord {
  id: string;
  ticket_source: "ticketprom" | "external";
  ticket_id?: string | null;
  event_id?: string | null;
  tier_id?: string | null;
  external_platform?: string | null;
  external_event_title?: string | null;
  external_event_date?: string | null;
  external_venue?: string | null;
  external_tier_name?: string | null;
  external_ticket_ref?: string | null;
  proof_url?: string | null;
  seller_name?: string | null;
  seller_phone: string;
  seller_payout_phone: string;
  seller_email?: string | null;
  original_price_kes: number;
  asking_price_kes: number;
  seller_fee_kes: number;
  buyer_fee_kes: number;
  seller_net_kes: number;
  buyer_total_kes: number;
  status: ResaleListingStatus;
  admin_notes?: string | null;
  payout_status: "pending" | "processing" | "paid";
  payout_reference?: string | null;
  paid_at?: string | null;
  buyer_phone?: string | null;
  buyer_email?: string | null;
  sold_at?: string | null;
  created_at: string;
}

/**
 * Computes transparent 120% resale cap + 5% seller fee / 5% buyer fee breakdown.
 */
export function computeResaleQuote(
  originalPriceKes: number,
  askingPriceKes: number
): ResaleQuote {
  const original = Math.round(Number(originalPriceKes) || 0);
  const asking = Math.round(Number(askingPriceKes) || 0);

  if (!Number.isFinite(original) || original <= 0) {
    return {
      valid: false,
      error: "Original ticket price must be greater than KES 0.",
      originalPriceKes: original,
      maxAllowedKes: 0,
      askingPriceKes: asking,
      sellerFeeKes: 0,
      buyerFeeKes: 0,
      sellerNetKes: 0,
      buyerTotalKes: 0,
    };
  }

  const maxAllowedKes = Math.ceil(original * RESALE_MAX_PRICE_MULTIPLIER);

  if (!Number.isFinite(asking) || asking < 1 || asking > maxAllowedKes) {
    return {
      valid: false,
      error: `Asking price must be between KES 1 and KES ${maxAllowedKes.toLocaleString()} (120% max of original price).`,
      originalPriceKes: original,
      maxAllowedKes,
      askingPriceKes: asking,
      sellerFeeKes: 0,
      buyerFeeKes: 0,
      sellerNetKes: 0,
      buyerTotalKes: 0,
    };
  }

  const sellerFeeKes = Math.round(asking * (RESALE_SELLER_FEE_PCT / 100));
  const buyerFeeKes = Math.round(asking * (RESALE_BUYER_FEE_PCT / 100));
  const sellerNetKes = Math.max(0, asking - sellerFeeKes);
  const buyerTotalKes = asking + buyerFeeKes;

  return {
    valid: true,
    originalPriceKes: original,
    maxAllowedKes,
    askingPriceKes: asking,
    sellerFeeKes,
    buyerFeeKes,
    sellerNetKes,
    buyerTotalKes,
  };
}

// In-memory store fallback when Supabase service role isn't configured in local/demo mode
export const memoryResaleListings: ResaleListingRecord[] = [];
