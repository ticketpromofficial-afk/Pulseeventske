import { generateTicketId, hashTicket } from "@/lib/tickets";

export type EventFormat = "in_person" | "online" | "hybrid";
export type FeeMode = "pass_to_buyer" | "absorb";
export type TierType =
  | "general"
  | "vip"
  | "early_bird"
  | "group"
  | "reserved_seat"
  | "multi_day"
  | "transport"
  | "online";

export interface EngineTierRecord {
  id: string;
  event_id: string;
  name: string;
  price_kes: number;
  compare_at_price_kes?: number | null;
  badge_text?: string | null;
  capacity: number;
  sold: number;
  reserved: number;
  sales_start?: string | null;
  sales_end?: string | null;
  tier_type?: TierType | string | null;
  tickets_per_unit?: number | null;
  min_quantity?: number | null;
  max_quantity?: number | null;
  max_scans?: number | null;
  valid_days?: string[] | null;
  seating_zone?: string | null;
  group_discount_min_qty?: number | null;
  group_discount_pct?: number | null;
}

export interface RequestedCartItem {
  tierId: string;
  quantity: number;
  seatLabels?: string[];
  attendees?: Array<{ name?: string; email?: string; phone?: string }>;
}

export interface PricedOrderItem {
  tierId: string;
  tierName: string;
  tierType: string;
  unitQuantity: number;
  ticketsPerUnit: number;
  totalTickets: number;
  unitPriceKes: number;
  rawSubtotalKes: number;
  groupDiscountKes: number;
  netSubtotalKes: number;
  maxScans: number;
  validDays: string[];
  seatingZone: string | null;
  seatLabels: string[];
  attendees: Array<{ name?: string; email?: string; phone?: string }>;
}

export interface TicketEntitlementInput {
  orderId: string;
  eventId: string;
  tierId: string;
  phone: string;
  buyerName?: string | null;
  buyerEmail?: string | null;
  pricedItems: PricedOrderItem[];
}

export interface GeneratedTicketRow {
  order_id: string;
  event_id: string;
  tier_id: string;
  code: string;
  hash: string;
  phone: string;
  status: "valid";
  max_scans: number;
  scans_used: number;
  attendee_name: string | null;
  attendee_email: string | null;
  seat_label: string | null;
  metadata: Record<string, unknown>;
}

/**
 * Checks whether a tier is currently inside its configured sales window.
 */
export function isTierOnSale(
  tier: Pick<EngineTierRecord, "sales_start" | "sales_end">,
  nowMs = Date.now()
): { onSale: boolean; reason?: string } {
  if (tier.sales_start) {
    const startMs = new Date(tier.sales_start).getTime();
    if (!isNaN(startMs) && startMs > nowMs) {
      return { onSale: false, reason: "Sales for this tier have not started yet." };
    }
  }
  if (tier.sales_end) {
    const endMs = new Date(tier.sales_end).getTime();
    if (!isNaN(endMs) && endMs < nowMs) {
      return { onSale: false, reason: "Sales for this tier have ended." };
    }
  }
  return { onSale: true };
}

/**
 * Prices a multi-tier cart using configurable tier rules (early-bird windows,
 * group quantity discounts, bundle multipliers like Table of 5, and seat limits).
 */
export function priceCartItems(
  requestedItems: RequestedCartItem[],
  tierMap: Map<string, EngineTierRecord>,
  nowMs = Date.now()
):
  | {
      valid: true;
      items: PricedOrderItem[];
      rawSubtotalKes: number;
      groupDiscountKes: number;
      subtotalAfterGroupKes: number;
      totalUnits: number;
      totalTickets: number;
    }
  | { valid: false; error: string } {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    return { valid: false, error: "Select at least one ticket tier." };
  }

  const priced: PricedOrderItem[] = [];
  let rawSubtotalKes = 0;
  let groupDiscountKes = 0;
  let totalUnits = 0;
  let totalTickets = 0;

  for (const req of requestedItems) {
    const tier = tierMap.get(req.tierId);
    if (!tier) {
      return { valid: false, error: "Selected ticket tier not found." };
    }

    const saleCheck = isTierOnSale(tier, nowMs);
    if (!saleCheck.onSale) {
      return { valid: false, error: `${tier.name}: ${saleCheck.reason}` };
    }

    const qty = Math.round(Number(req.quantity) || 0);
    const minQ = Math.max(1, Number(tier.min_quantity) || 1);
    const maxQ = Math.max(minQ, Number(tier.max_quantity) || 20);
    if (qty < minQ || qty > maxQ) {
      return {
        valid: false,
        error: `${tier.name} allows between ${minQ} and ${maxQ} units per order.`,
      };
    }

    const available = Math.max(
      0,
      Number(tier.capacity) - Number(tier.sold || 0) - Number(tier.reserved || 0)
    );
    if (available < qty) {
      return {
        valid: false,
        error: `Not enough ${tier.name} passes remaining (${available} available).`,
      };
    }

    const unitPrice = Math.max(0, Math.round(Number(tier.price_kes) || 0));
    const ticketsPerUnit = Math.max(1, Number(tier.tickets_per_unit) || 1);
    const lineRaw = unitPrice * qty;

    let lineGroupDiscount = 0;
    const minGroupQty = Number(tier.group_discount_min_qty || 0);
    const groupPct = Number(tier.group_discount_pct || 0);
    if (minGroupQty > 0 && groupPct > 0 && qty >= minGroupQty) {
      lineGroupDiscount = Math.round((lineRaw * Math.min(90, groupPct)) / 100);
    }

    const lineNet = Math.max(0, lineRaw - lineGroupDiscount);
    const itemTickets = qty * ticketsPerUnit;

    priced.push({
      tierId: tier.id,
      tierName: tier.name,
      tierType: String(tier.tier_type || "general"),
      unitQuantity: qty,
      ticketsPerUnit,
      totalTickets: itemTickets,
      unitPriceKes: unitPrice,
      rawSubtotalKes: lineRaw,
      groupDiscountKes: lineGroupDiscount,
      netSubtotalKes: lineNet,
      maxScans: Math.max(1, Number(tier.max_scans) || 1),
      validDays: Array.isArray(tier.valid_days) ? tier.valid_days : [],
      seatingZone: tier.seating_zone || null,
      seatLabels: Array.isArray(req.seatLabels) ? req.seatLabels : [],
      attendees: Array.isArray(req.attendees) ? req.attendees : [],
    });

    rawSubtotalKes += lineRaw;
    groupDiscountKes += lineGroupDiscount;
    totalUnits += qty;
    totalTickets += itemTickets;
  }

  return {
    valid: true,
    items: priced,
    rawSubtotalKes,
    groupDiscountKes,
    subtotalAfterGroupKes: Math.max(0, rawSubtotalKes - groupDiscountKes),
    totalUnits,
    totalTickets,
  };
}

/**
 * Generates individual cryptographically signed ticket rows for every admission entitlement
 * across single-tier, group bundle, reserved seating, multi-day, transport, or online passes.
 */
export function buildTicketEntitlements(
  input: TicketEntitlementInput
): GeneratedTicketRow[] {
  const rows: GeneratedTicketRow[] = [];

  for (const item of input.pricedItems) {
    for (let i = 0; i < item.totalTickets; i++) {
      const code = generateTicketId();
      const hash = hashTicket(code);
      const attendee = item.attendees[i] || {};
      const seat =
        item.seatLabels[i] ||
        (item.seatingZone ? `${item.seatingZone}-${i + 1}` : null);

      rows.push({
        order_id: input.orderId,
        event_id: input.eventId,
        tier_id: item.tierId,
        code,
        hash,
        phone: attendee.phone || input.phone,
        status: "valid",
        max_scans: item.maxScans,
        scans_used: 0,
        attendee_name: attendee.name?.trim() || input.buyerName || null,
        attendee_email: attendee.email?.trim() || input.buyerEmail || null,
        seat_label: seat,
        metadata: {
          tierType: item.tierType,
          validDays: item.validDays,
          seatingZone: item.seatingZone,
          ticketsPerUnit: item.ticketsPerUnit,
        },
      });
    }
  }

  return rows;
}

export interface CheckoutTotals {
  discountedSubtotalKes: number;
  serviceFeeKes: number;
  buyerTotalKes: number;
  organizerEstimatedFeeKes: number;
  feeMode: FeeMode;
}

/**
 * Computes exact buyer total and service fee with zero-surprise consistency
 * between frontend checkout preview and backend M-Pesa STK Push amount.
 */
export function computeCheckoutTotals(params: {
  subtotalAfterGroupKes: number;
  promoDiscountKes: number;
  serviceFeePct: number;
  feeMode?: FeeMode | string | null;
}): CheckoutTotals {
  const mode: FeeMode =
    params.feeMode === "absorb" ? "absorb" : "pass_to_buyer";
  const discountedSubtotalKes = Math.max(
    0,
    Math.round(params.subtotalAfterGroupKes) -
      Math.max(0, Math.round(params.promoDiscountKes))
  );
  const pct = Math.max(0, Number(params.serviceFeePct) || 0);
  const computedFee =
    discountedSubtotalKes > 0 && pct > 0
      ? Math.round((discountedSubtotalKes * pct) / 100)
      : 0;

  if (mode === "absorb") {
    return {
      discountedSubtotalKes,
      serviceFeeKes: 0,
      buyerTotalKes: discountedSubtotalKes,
      organizerEstimatedFeeKes: computedFee,
      feeMode: "absorb",
    };
  }

  return {
    discountedSubtotalKes,
    serviceFeeKes: computedFee,
    buyerTotalKes: discountedSubtotalKes + computedFee,
    organizerEstimatedFeeKes: computedFee,
    feeMode: "pass_to_buyer",
  };
}

export interface GroupDiscountNudge {
  minQty: number;
  discountPct: number;
  remainingToUnlock: number;
  estimatedSavingsKes: number;
}

/**
 * Computes a loss-aversion upsell nudge when a buyer is close to unlocking a group discount.
 */
export function getGroupDiscountNudge(params: {
  unitPriceKes: number;
  currentQty: number;
  groupDiscountMinQty?: number | null;
  groupDiscountPct?: number | null;
  availableStock?: number;
}): GroupDiscountNudge | null {
  const minQty = Math.round(Number(params.groupDiscountMinQty) || 0);
  const discountPct = Math.min(90, Math.round(Number(params.groupDiscountPct) || 0));
  const qty = Math.max(0, Math.round(Number(params.currentQty) || 0));
  const price = Math.max(0, Math.round(Number(params.unitPriceKes) || 0));

  if (minQty < 2 || discountPct <= 0 || price <= 0 || qty >= minQty) {
    return null;
  }

  if (typeof params.availableStock === "number" && params.availableStock < minQty) {
    return null;
  }

  const remainingToUnlock = minQty - qty;
  const estimatedSavingsKes = Math.round((price * minQty * discountPct) / 100);
  return {
    minQty,
    discountPct,
    remainingToUnlock,
    estimatedSavingsKes,
  };
}

export interface TierUrgencyMetrics {
  remaining: number;
  capacity: number;
  soldPct: number;
  isSoldOut: boolean;
  isLowStock: boolean;
  isFillingFast: boolean;
}

/**
 * Computes normalized scarcity and social-proof fill metrics for a tier.
 */
export function computeTierUrgency(params: {
  remaining: number;
  capacity?: number;
  sold?: number;
}): TierUrgencyMetrics {
  const remaining = Math.max(0, Math.round(Number(params.remaining) || 0));
  const sold = Math.max(0, Math.round(Number(params.sold) || 0));
  const capacity = Math.max(remaining + sold, Math.round(Number(params.capacity) || 0));
  const soldPct =
    capacity > 0
      ? Math.min(100, Math.max(0, Math.round(((capacity - remaining) / capacity) * 100)))
      : 0;

  return {
    remaining,
    capacity,
    soldPct,
    isSoldOut: remaining <= 0,
    isLowStock: remaining > 0 && remaining <= 15,
    isFillingFast: remaining > 0 && (soldPct >= 65 || remaining <= 20),
  };
}
