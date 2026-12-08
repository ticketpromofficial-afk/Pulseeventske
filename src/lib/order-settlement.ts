import { supabaseAdmin } from "@/lib/supabase/admin";
import { buildTicketEntitlements, type PricedOrderItem } from "@/lib/ticket-engine";
import {
  buildTicketPassPath,
  createOrderAccessToken,
  createTicketAccessToken,
} from "@/lib/tickets";
import {
  recordNotificationLog,
  sendGiftPassEmail,
  sendGiftPassSMS,
  sendOrderConfirmationEmail,
  sendTicketSMS,
} from "@/lib/notifications";
import { formatKenyanDateTime } from "@/lib/sanitize";

export interface IssuedTicketSummary {
  code: string;
  accessToken: string;
}

/**
 * Idempotently issues all tickets for a paid order (supporting both multi-tier `order_items`
 * and legacy single-tier `orders`), increments promo/affiliate attribution, and sends notifications.
 */
export async function issueTicketsForPaidOrder(params: {
  orderId: string;
  receiptNumber: string;
  paidAmountKes: number;
  pricedItemsOverride?: PricedOrderItem[];
}): Promise<IssuedTicketSummary[]> {
  if (!supabaseAdmin) return [];

  let { data: order, error: orderFetchErr } = await supabaseAdmin
    .from("orders")
    .select(
      "id, event_id, tier_id, quantity, amount_kes, phone, buyer_name, buyer_email, order_type, promo_code, affiliate_code, is_gift, gift_recipient_name, gift_recipient_phone, gift_recipient_email, gift_message, events(title, venue, starts_at, event_format, stream_url)"
    )
    .eq("id", params.orderId)
    .maybeSingle();

  if (orderFetchErr && /column|does not exist/i.test(orderFetchErr.message || "")) {
    const legacy = await supabaseAdmin
      .from("orders")
      .select(
        "id, event_id, tier_id, quantity, amount_kes, phone, buyer_name, buyer_email, order_type, promo_code, affiliate_code, events(title, venue, starts_at, event_format, stream_url)"
      )
      .eq("id", params.orderId)
      .maybeSingle();
    order = legacy.data as typeof order;
  }

  if (!order || order.order_type === "promotion") {
    return [];
  }

  // Idempotency guard: if tickets already exist for this order, return them without duplicating
  const { data: existingTickets } = await supabaseAdmin
    .from("tickets")
    .select("code")
    .eq("order_id", order.id);

  if (existingTickets && existingTickets.length > 0) {
    return existingTickets.map((t) => ({
      code: t.code,
      accessToken: createTicketAccessToken(t.code),
    }));
  }

  let pricedItems: PricedOrderItem[] = params.pricedItemsOverride || [];

  if (pricedItems.length === 0) {
    const { data: items } = await supabaseAdmin
      .from("order_items")
      .select(
        "tier_id, quantity, unit_price_kes, discount_kes, line_total_kes, ticket_tiers(name, tier_type, tickets_per_unit, max_scans, valid_days, seating_zone)"
      )
      .eq("order_id", order.id);

    if (items && items.length > 0) {
      pricedItems = items.map((it) => {
        const tierObj = (Array.isArray(it.ticket_tiers)
          ? it.ticket_tiers[0]
          : it.ticket_tiers) as {
          name?: string;
          tier_type?: string;
          tickets_per_unit?: number;
          max_scans?: number;
          valid_days?: string[];
          seating_zone?: string | null;
        } | null;
        const perUnit = Math.max(1, Number(tierObj?.tickets_per_unit || 1));
        const unitQty = Math.max(1, Number(it.quantity || 1));
        return {
          tierId: it.tier_id,
          tierName: tierObj?.name || "General Admission",
          tierType: tierObj?.tier_type || "general",
          unitQuantity: unitQty,
          ticketsPerUnit: perUnit,
          totalTickets: unitQty * perUnit,
          unitPriceKes: Number(it.unit_price_kes || 0),
          rawSubtotalKes: Number(it.unit_price_kes || 0) * unitQty,
          groupDiscountKes: Number(it.discount_kes || 0),
          netSubtotalKes: Number(it.line_total_kes || 0),
          maxScans: Math.max(1, Number(tierObj?.max_scans || 1)),
          validDays: Array.isArray(tierObj?.valid_days) ? tierObj!.valid_days! : [],
          seatingZone: tierObj?.seating_zone || null,
          seatLabels: [],
          attendees: [],
        };
      });
    } else if (order.tier_id) {
      const { data: tierObj } = await supabaseAdmin
        .from("ticket_tiers")
        .select("name, tier_type, tickets_per_unit, max_scans, valid_days, seating_zone, price_kes")
        .eq("id", order.tier_id)
        .maybeSingle();

      const perUnit = Math.max(1, Number(tierObj?.tickets_per_unit || 1));
      const unitQty = Math.max(1, Number(order.quantity || 1));
      pricedItems = [
        {
          tierId: order.tier_id,
          tierName: tierObj?.name || "General Admission",
          tierType: tierObj?.tier_type || "general",
          unitQuantity: unitQty,
          ticketsPerUnit: perUnit,
          totalTickets: unitQty * perUnit,
          unitPriceKes: Number(tierObj?.price_kes || 0),
          rawSubtotalKes: Number(order.amount_kes || 0),
          groupDiscountKes: 0,
          netSubtotalKes: Number(order.amount_kes || 0),
          maxScans: Math.max(1, Number(tierObj?.max_scans || 1)),
          validDays: Array.isArray(tierObj?.valid_days) ? tierObj!.valid_days! : [],
          seatingZone: tierObj?.seating_zone || null,
          seatLabels: [],
          attendees: [],
        },
      ];
    }
  }

  const isGift = Boolean(order.is_gift && order.gift_recipient_phone);
  const holderPhone = isGift ? order.gift_recipient_phone! : order.phone;
  const holderName = isGift
    ? order.gift_recipient_name || "Guest"
    : order.buyer_name;
  const holderEmail = isGift
    ? order.gift_recipient_email || null
    : order.buyer_email;

  const baseRows = buildTicketEntitlements({
    orderId: order.id,
    eventId: order.event_id,
    tierId: order.tier_id || pricedItems[0]?.tierId,
    phone: holderPhone,
    buyerName: holderName,
    buyerEmail: holderEmail,
    pricedItems,
  });

  if (baseRows.length === 0) return [];

  const rowsToInsert = isGift
    ? baseRows.map((r) => ({
        ...r,
        is_gift: true,
        gifted_by_name: order.buyer_name || "A friend",
        gift_message: order.gift_message || null,
      }))
    : baseRows;

  let { error: insertErr } = await supabaseAdmin
    .from("tickets")
    .insert(rowsToInsert);
  if (insertErr && /column|does not exist/i.test(insertErr.message || "")) {
    const retry = await supabaseAdmin.from("tickets").insert(baseRows);
    insertErr = retry.error;
  }
  if (insertErr) {
    console.error("Failed to insert tickets for order:", order.id, insertErr);
    return [];
  }
  const rows = baseRows;

  if (order.promo_code || order.affiliate_code) {
    await supabaseAdmin.rpc("increment_promo_and_affiliate", {
      p_promo_code: order.promo_code || null,
      p_affiliate_code: order.affiliate_code || null,
      p_amount_kes: Math.max(0, Math.round(params.paidAmountKes)),
    });
  }

  const evObj = (Array.isArray(order.events) ? order.events[0] : order.events) as {
    title?: string;
    venue?: string;
    starts_at?: string;
    event_format?: string;
    stream_url?: string | null;
  } | null;
  const eventTitle = evObj?.title || "TicketProm Event";
  const venue = evObj?.venue || "Kenya";
  const dateLabel = evObj?.starts_at ? formatKenyanDateTime(evObj.starts_at) : "Upcoming";
  const tierSummary =
    pricedItems.length > 1
      ? `${pricedItems.length} Tiers (${rows.length} Passes)`
      : pricedItems[0]?.tierName || "General Admission";

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/$/, "");
  const orderToken = createOrderAccessToken(order.id);
  const orderUrl = `${baseUrl}/orders/${order.id}?token=${encodeURIComponent(orderToken)}`;

  const smsPayload = {
    phone: order.phone,
    eventTitle,
    tierName: tierSummary,
    ticketCode:
      rows.length > 1 ? `${rows[0].code} (+${rows.length - 1} more)` : rows[0].code,
    receiptNumber: params.receiptNumber,
    passUrl: rows.length > 1 ? orderUrl : undefined,
  };

  if (isGift && order.gift_recipient_phone) {
    const firstPassUrl = `${baseUrl}${buildTicketPassPath(rows[0].code)}`;
    sendGiftPassSMS({
      phone: order.gift_recipient_phone,
      recipientName: order.gift_recipient_name,
      giftedByName: order.buyer_name,
      eventTitle,
      tierName: tierSummary,
      ticketCode: rows[0].code,
      giftMessage: order.gift_message,
      passUrl: rows.length > 1 ? orderUrl : firstPassUrl,
    }).catch(() => {});

    if (order.gift_recipient_email) {
      sendGiftPassEmail({
        toEmail: order.gift_recipient_email,
        recipientName: order.gift_recipient_name,
        giftedByName: order.buyer_name,
        eventTitle,
        venue,
        dateLabel,
        tierName: tierSummary,
        ticketCode: rows[0].code,
        giftMessage: order.gift_message,
        passUrl: firstPassUrl,
      }).catch(() => {});
    }
  } else {
    sendTicketSMS(smsPayload)
      .then((res) =>
        recordNotificationLog({
          orderId: order.id,
          channel: "sms",
          recipient: order.phone,
          payload: smsPayload,
          result: res,
        })
      )
      .catch(() => {});
  }

  if (order.buyer_email) {
    const tierNameById = new Map(pricedItems.map((p) => [p.tierId, p.tierName]));
    const emailPayload = {
      orderId: order.id,
      toEmail: order.buyer_email,
      buyerName: order.buyer_name,
      eventTitle,
      venue,
      dateLabel,
      receiptNumber: params.receiptNumber,
      amountKes: params.paidAmountKes,
      orderUrl,
      streamUrl: evObj?.stream_url || null,
      tickets: rows.map((r) => ({
        code: r.code,
        tierName: tierNameById.get(r.tier_id) || tierSummary,
        passUrl: `${baseUrl}${buildTicketPassPath(r.code)}`,
        seatLabel: r.seat_label,
      })),
    };

    sendOrderConfirmationEmail(emailPayload)
      .then((res) =>
        recordNotificationLog({
          orderId: order.id,
          channel: "email",
          recipient: order.buyer_email!,
          subject: `Your Tickets for ${eventTitle}`,
          payload: emailPayload as unknown as Record<string, unknown>,
          result: res,
        })
      )
      .catch(() => {});
  }

  return rows.map((r) => ({
    code: r.code,
    accessToken: createTicketAccessToken(r.code),
  }));
}
