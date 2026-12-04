import { normalizeKenyanPhone } from "@/lib/mpesa";
import { sanitizeUrl } from "@/lib/sanitize";

export const SPONSORSHIP_CATEGORIES = [
  "Beverage & Hospitality",
  "Telecom & Mobile Money",
  "Banking & Fintech",
  "Energy & Lifestyle",
  "Media & Radio",
  "Tech & Cloud",
] as const;

export const SPONSORSHIP_FEE_KES = 1000;

export const SPONSORSHIP_STATUSES = [
  "pending_payment",
  "pending",
  "under_review",
  "matched",
  "approved",
  "declined",
] as const;

export type SponsorshipStatus = (typeof SPONSORSHIP_STATUSES)[number];

export interface SponsorshipApplicationRecord {
  id: string;
  organizer_id?: string | null;
  event_id?: string | null;
  event_title: string;
  category: string;
  county: string;
  venue: string;
  event_date?: string | null;
  expected_attendance: number;
  target_amount_kes: number;
  preferred_categories: string[];
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  pitch: string;
  deck_url?: string | null;
  status: SponsorshipStatus;
  fee_kes?: number;
  payment_status?: "pending" | "paid" | "failed" | "waived";
  checkout_request_id?: string | null;
  mpesa_receipt?: string | null;
  matched_sponsor?: string | null;
  admin_notes?: string | null;
  created_at: string;
}

declare global {
  var __ticketPromoSponsorships: SponsorshipApplicationRecord[] | undefined;
}

export const memorySponsorships: SponsorshipApplicationRecord[] =
  globalThis.__ticketPromoSponsorships ??
  (globalThis.__ticketPromoSponsorships = []);

export interface ValidatedSponsorshipInput {
  valid: boolean;
  error?: string;
  data?: Omit<SponsorshipApplicationRecord, "id" | "status" | "created_at">;
}

/**
 * Validates and sanitizes an incoming sponsorship application payload.
 */
export function validateSponsorshipPayload(
  raw: Record<string, unknown>,
  organizerId?: string | null
): ValidatedSponsorshipInput {
  const eventTitle = String(raw.eventTitle || "").trim().slice(0, 120);
  const category = String(raw.category || "Music").trim().slice(0, 40);
  const county = String(raw.county || "Nairobi").trim().slice(0, 40);
  const venue = String(raw.venue || "").trim().slice(0, 120);
  const eventDate = raw.eventDate ? String(raw.eventDate).trim().slice(0, 20) : null;
  const expectedAttendance = Math.round(Number(raw.expectedAttendance) || 0);
  const targetAmountKes = Math.max(0, Math.round(Number(raw.targetAmountKes) || 0));
  const contactName = String(raw.contactName || "").trim().slice(0, 80);
  const contactEmail = String(raw.contactEmail || "").trim().slice(0, 120);
  const pitch = String(raw.pitch || "").trim().slice(0, 2000);
  const deckUrl = raw.deckUrl ? sanitizeUrl(String(raw.deckUrl)) : null;

  if (!eventTitle || !venue || !contactName || !contactEmail || !pitch) {
    return {
      valid: false,
      error: "Event name, venue, contact details, and sponsorship pitch are required.",
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return { valid: false, error: "Please enter a valid contact email address." };
  }

  const normPhone = normalizeKenyanPhone(String(raw.contactPhone || ""));
  if (!normPhone.isValid) {
    return {
      valid: false,
      error: normPhone.error || "Please provide a valid Kenyan phone number.",
    };
  }

  if (expectedAttendance < 20) {
    return {
      valid: false,
      error: "Expected attendance must be at least 20 guests.",
    };
  }

  if (raw.deckUrl && !deckUrl) {
    return {
      valid: false,
      error: "Proposal deck URL must start with https:// or http://.",
    };
  }

  const preferredCategories = Array.isArray(raw.preferredCategories)
    ? raw.preferredCategories
        .map((c) => String(c).trim().slice(0, 50))
        .filter(Boolean)
        .slice(0, 6)
    : [];

  return {
    valid: true,
    data: {
      organizer_id: organizerId || null,
      event_id: raw.eventId ? String(raw.eventId).trim() : null,
      event_title: eventTitle,
      category,
      county,
      venue,
      event_date: eventDate || null,
      expected_attendance: expectedAttendance,
      target_amount_kes: targetAmountKes,
      preferred_categories: preferredCategories,
      contact_name: contactName,
      contact_phone: normPhone.phone,
      contact_email: contactEmail.toLowerCase(),
      pitch,
      deck_url: deckUrl,
    },
  };
}
