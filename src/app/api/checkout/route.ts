import { NextRequest, NextResponse } from "next/server";
import {
  initiateSTKPush,
  isDarajaConfigured,
  normalizeKenyanPhone,
  orderStore,
  resolveMpesaCallbackUrl,
} from "@/lib/mpesa";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { generateTicketId, hashTicket, createOrderAccessToken, createTicketAccessToken } from "@/lib/tickets";
import { sendTicketSMS } from "@/lib/notifications";
import { getSiteCms } from "@/lib/cms";
import { getAuthContext, logAudit } from "@/lib/auth";
import { evaluatePromoCode } from "@/lib/promos";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  computeCheckoutTotals,
  priceCartItems,
  type EngineTierRecord,
  type RequestedCartItem,
} from "@/lib/ticket-engine";
import { issueTicketsForPaidOrder } from "@/lib/order-settlement";

const isUuid = (val: unknown): val is string =>
  typeof val === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val
  );

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipRl = checkRateLimit(`checkout_ip:${ip}`, 15, 60_000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many checkout attempts. Try again in ${ipRl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const {
      phone,
      amount: clientAmount,
      eventId,
      tierId,
      tierName,
      quantity = 1,
      items: rawItems,
      buyerName,
      buyerEmail,
      isGift = false,
      giftRecipientName,
      giftRecipientPhone,
      giftRecipientEmail,
      giftMessage,
      promoCode,
      affiliateCode,
      accountRef = "TICKETPROM",
      idempotencyKey: bodyIdemKey,
    } = body;

    const idempotencyKey = (
      req.headers.get("idempotency-key") ||
      bodyIdemKey ||
      ""
    )
      .toString()
      .trim()
      .slice(0, 120);

    if (!phone) {
      return NextResponse.json(
        { error: "Phone number is required" },
        { status: 400 }
      );
    }

    const norm = normalizeKenyanPhone(String(phone));
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Invalid Kenyan phone number" },
        { status: 400 }
      );
    }

    const cleanEmail = buyerEmail ? String(buyerEmail).trim().toLowerCase().slice(0, 160) : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const giftActive = Boolean(isGift);
    let cleanGiftPhone: string | null = null;
    const cleanGiftName = giftRecipientName
      ? String(giftRecipientName).trim().slice(0, 120)
      : null;
    const cleanGiftEmail = giftRecipientEmail
      ? String(giftRecipientEmail).trim().toLowerCase().slice(0, 160)
      : null;
    const cleanGiftMessage = giftMessage
      ? String(giftMessage).trim().slice(0, 320)
      : null;

    if (giftActive) {
      const gNorm = normalizeKenyanPhone(String(giftRecipientPhone || ""));
      if (!gNorm.isValid) {
        return NextResponse.json(
          { error: gNorm.error || "Enter a valid recipient Kenyan phone number for the gift." },
          { status: 400 }
        );
      }
      cleanGiftPhone = gNorm.phone;
      if (cleanGiftEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanGiftEmail)) {
        return NextResponse.json(
          { error: "Enter a valid gift recipient email address." },
          { status: 400 }
        );
      }
    }

    // Idempotency replay protection for existing orders
    if (supabaseAdmin && idempotencyKey) {
      const { data: existingOrder } = await supabaseAdmin
        .from("orders")
        .select("id, status, checkout_request_id, amount_kes, discount_kes, service_fee_kes, phone, mpesa_receipt")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (existingOrder) {
        const orderToken = createOrderAccessToken(existingOrder.id);
        let existingTickets: Array<{ code: string; accessToken: string }> = [];
        if (existingOrder.status === "paid") {
          const { data: tks } = await supabaseAdmin
            .from("tickets")
            .select("code")
            .eq("order_id", existingOrder.id);
          existingTickets = (tks || []).map((t) => ({
            code: t.code,
            accessToken: createTicketAccessToken(t.code),
          }));
        }
        return NextResponse.json({
          success: true,
          idempotentReplay: true,
          status: existingOrder.status,
          checkoutRequestId: existingOrder.checkout_request_id,
          orderId: existingOrder.id,
          orderUrl: `/orders/${existingOrder.id}?token=${encodeURIComponent(orderToken)}`,
          phone: existingOrder.phone,
          amount: existingOrder.amount_kes,
          discountKes: existingOrder.discount_kes,
          serviceFeeKes: existingOrder.service_fee_kes,
          mpesaReceipt: existingOrder.mpesa_receipt,
          tickets: existingTickets,
        });
      }
    }

    const requestedItems: RequestedCartItem[] =
      Array.isArray(rawItems) && rawItems.length > 0
        ? rawItems
        : tierId
        ? [{ tierId: String(tierId), quantity: Math.max(1, Math.round(Number(quantity) || 1)) }]
        : [];

    const auth = await getAuthContext();
    const cms = await getSiteCms();

    let resolvedAmount = Math.max(0, Math.round(Number(clientAmount) || 0));
    let discountKes = 0;
    let serviceFeeKes = 0;
    let appliedPromoCode: string | undefined;
    const cleanAffiliateCode = affiliateCode
      ? String(affiliateCode).trim().toUpperCase().slice(0, 32)
      : undefined;

    let resolvedEventId = eventId as string | undefined;
    let resolvedPrimaryTierId = tierId as string | undefined;
    let resolvedEventTitle = "TicketProm Event";
    let resolvedTierName = String(tierName || "Ticket Pass");
    let totalUnits = Math.max(1, Math.round(Number(quantity) || 1));
    let pricedItems: ReturnType<typeof priceCartItems> extends infer R
      ? R extends { valid: true; items: infer I }
        ? I
        : never
      : never = [];
    let reservationMade = false;

    const allUuidTiers =
      requestedItems.length > 0 && requestedItems.every((it) => isUuid(it.tierId));

    if (supabaseAdmin && allUuidTiers) {
      const tierIds = Array.from(new Set(requestedItems.map((i) => i.tierId)));
      let { data: tierRows, error: tierFetchErr } = await supabaseAdmin
        .from("ticket_tiers")
        .select(
          `id, event_id, name, price_kes, capacity, sold, reserved,
           sales_start, sales_end, tier_type, tickets_per_unit,
           min_quantity, max_quantity, max_scans, valid_days, seating_zone,
           group_discount_min_qty, group_discount_pct,
           events (id, title, status, fee_mode)`
        )
        .in("id", tierIds);

      if (tierFetchErr && /column|does not exist/i.test(tierFetchErr.message || "")) {
        const legacyRes = await supabaseAdmin
          .from("ticket_tiers")
          .select(
            `id, event_id, name, price_kes, capacity, sold, reserved,
             sales_start, sales_end, tier_type, tickets_per_unit,
             min_quantity, max_quantity, max_scans, valid_days, seating_zone,
             group_discount_min_qty, group_discount_pct,
             events (id, title, status)`
          )
          .in("id", tierIds);
        tierRows = legacyRes.data as typeof tierRows;
        tierFetchErr = legacyRes.error;
      }

      if (tierFetchErr || !tierRows || tierRows.length === 0) {
        return NextResponse.json(
          { error: "Selected ticket tier not found." },
          { status: 404 }
        );
      }

      const tierMap = new Map<string, EngineTierRecord>();
      let targetEvent: {
        id: string;
        title: string;
        status: string;
        fee_mode?: string | null;
      } | null = null;

      for (const row of tierRows) {
        const evData = (Array.isArray(row.events) ? row.events[0] : row.events) as {
          id: string;
          title: string;
          status: string;
          fee_mode?: string | null;
        } | null;

        if (!evData || evData.status !== "published") {
          return NextResponse.json(
            { error: "Ticket sales are closed for this event." },
            { status: 400 }
          );
        }
        if (targetEvent && targetEvent.id !== evData.id) {
          return NextResponse.json(
            { error: "All tiers in a single checkout must belong to the same event." },
            { status: 400 }
          );
        }
        targetEvent = evData;
        tierMap.set(row.id, row as unknown as EngineTierRecord);
      }

      const pricing = priceCartItems(requestedItems, tierMap);
      if (!pricing.valid) {
        return NextResponse.json({ error: pricing.error }, { status: 400 });
      }

      pricedItems = pricing.items;
      totalUnits = pricing.totalUnits;
      resolvedEventId = targetEvent!.id;
      resolvedPrimaryTierId = pricedItems[0].tierId;
      resolvedEventTitle = targetEvent!.title;
      resolvedTierName =
        pricedItems.length > 1
          ? `${pricedItems.length} Tiers`
          : pricedItems[0].tierName;

      const promoEval = await evaluatePromoCode(
        promoCode,
        resolvedEventId,
        pricing.subtotalAfterGroupKes
      );
      if (!promoEval.valid) {
        return NextResponse.json(
          { error: promoEval.reason || "Invalid promo code." },
          { status: 400 }
        );
      }

      discountKes = pricing.groupDiscountKes + promoEval.discountKes;
      appliedPromoCode = promoEval.code;
      const totals = computeCheckoutTotals({
        subtotalAfterGroupKes: pricing.subtotalAfterGroupKes,
        promoDiscountKes: promoEval.discountKes,
        serviceFeePct: Number(cms.platform.serviceFeePct) || 0,
        feeMode: targetEvent?.fee_mode,
      });
      serviceFeeKes = totals.serviceFeeKes;
      resolvedAmount = totals.buyerTotalKes;

      const reservePayload = pricedItems.map((p) => ({
        tier_id: p.tierId,
        quantity: p.unitQuantity,
      }));
      const { data: reserved, error: rpcErr } = await supabaseAdmin.rpc(
        "reserve_order_items",
        { p_items: reservePayload }
      );

      if (rpcErr) {
        if (pricedItems.length === 1) {
          const { data: singleRes, error: singleErr } = await supabaseAdmin.rpc(
            "reserve_tickets",
            { p_tier_id: pricedItems[0].tierId, p_quantity: pricedItems[0].unitQuantity }
          );
          if (singleErr || !singleRes) {
            return NextResponse.json(
              { error: "Sorry, not enough tickets remain in this tier right now." },
              { status: 409 }
            );
          }
        } else {
          return NextResponse.json(
            { error: "Could not reserve tickets. Please try again." },
            { status: 500 }
          );
        }
      } else if (!reserved) {
        return NextResponse.json(
          { error: "Sorry, not enough tickets remain in one or more selected tiers." },
          { status: 409 }
        );
      }
      reservationMade = true;
    }

    // Handle Free (0 KES) / 100%-Discount Orders Directly Without M-Pesa STK Push
    if (resolvedAmount === 0) {
      const freeReceipt = `FREE-${Date.now().toString(36).toUpperCase()}`;
      const freeCheckoutId = `FREE_CHK_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
      let dbOrderId = `ORD-${Date.now().toString(36).toUpperCase()}`;
      let tickets: Array<{ code: string; accessToken: string }> = [];

      if (supabaseAdmin && isUuid(resolvedEventId) && isUuid(resolvedPrimaryTierId)) {
        const freePayload = {
          buyer_id: auth?.user.id || null,
          buyer_name: buyerName ? String(buyerName).slice(0, 120) : null,
          buyer_email: cleanEmail,
          event_id: resolvedEventId,
          tier_id: resolvedPrimaryTierId,
          order_type: "ticket",
          quantity: totalUnits,
          amount_kes: 0,
          discount_kes: discountKes,
          service_fee_kes: 0,
          promo_code: appliedPromoCode || null,
          affiliate_code: cleanAffiliateCode || null,
          idempotency_key: idempotencyKey || null,
          phone: norm.phone,
          status: "pending",
          checkout_request_id: freeCheckoutId,
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          ...(giftActive
            ? {
                is_gift: true,
                gift_recipient_name: cleanGiftName,
                gift_recipient_phone: cleanGiftPhone,
                gift_recipient_email: cleanGiftEmail,
                gift_message: cleanGiftMessage,
              }
            : {}),
        };

        let { data: insertedOrder, error: orderErr } = await supabaseAdmin
          .from("orders")
          .insert(freePayload)
          .select("id")
          .single();

        if (orderErr && /column|does not exist/i.test(orderErr.message || "")) {
          const fallbackPayload = { ...freePayload } as Record<string, unknown>;
          delete fallbackPayload.is_gift;
          delete fallbackPayload.gift_recipient_name;
          delete fallbackPayload.gift_recipient_phone;
          delete fallbackPayload.gift_recipient_email;
          delete fallbackPayload.gift_message;
          const retry = await supabaseAdmin
            .from("orders")
            .insert(fallbackPayload)
            .select("id")
            .single();
          insertedOrder = retry.data;
          orderErr = retry.error;
        }

        if (orderErr || !insertedOrder?.id) {
          if (reservationMade) {
            for (const p of pricedItems) {
              await supabaseAdmin.rpc("release_tier_reservation", {
                p_tier_id: p.tierId,
                p_quantity: p.unitQuantity,
              });
            }
          }
          return NextResponse.json(
            { error: "Could not complete free registration." },
            { status: 500 }
          );
        }

        dbOrderId = insertedOrder.id;

        if (pricedItems.length > 0) {
          await supabaseAdmin.from("order_items").insert(
            pricedItems.map((p) => ({
              order_id: dbOrderId,
              tier_id: p.tierId,
              quantity: p.unitQuantity,
              unit_price_kes: p.unitPriceKes,
              discount_kes: p.groupDiscountKes,
              line_total_kes: p.netSubtotalKes,
            }))
          );
        }

        await supabaseAdmin.rpc("confirm_reservation", {
          p_checkout_request_id: freeCheckoutId,
          p_receipt_number: freeReceipt,
          p_paid_amount: 0,
        });

        tickets = await issueTicketsForPaidOrder({
          orderId: dbOrderId,
          receiptNumber: freeReceipt,
          paidAmountKes: 0,
          pricedItemsOverride: pricedItems,
        });
      } else {
        const memTickets = Array.from({ length: totalUnits }).map(() => {
          const code = generateTicketId();
          return { code, hash: hashTicket(code) };
        });
        orderStore.set(freeCheckoutId, {
          orderId: dbOrderId,
          checkoutRequestId: freeCheckoutId,
          orderType: "ticket",
          phone: norm.phone,
          amount: 0,
          quantity: totalUnits,
          eventId: resolvedEventId,
          eventTitle: resolvedEventTitle,
          tierId: resolvedPrimaryTierId,
          tierName: resolvedTierName,
          status: "paid",
          mpesaReceipt: freeReceipt,
          createdAt: Date.now(),
          tickets: memTickets,
        });
        tickets = memTickets.map((t) => ({
          code: t.code,
          accessToken: createTicketAccessToken(t.code),
        }));
      }

      await logAudit({
        actorId: auth?.user.id || null,
        actorEmail: cleanEmail || norm.phone,
        action: "order.free_issued",
        entityType: "order",
        entityId: dbOrderId,
        metadata: { receipt: freeReceipt, totalUnits, promoCode: appliedPromoCode },
        req,
      });

      const orderToken = createOrderAccessToken(dbOrderId);
      return NextResponse.json({
        success: true,
        freeOrder: true,
        status: "paid",
        checkoutRequestId: freeCheckoutId,
        orderId: dbOrderId,
        orderUrl: `/orders/${dbOrderId}?token=${encodeURIComponent(orderToken)}`,
        mpesaReceipt: freeReceipt,
        phone: norm.phone,
        amount: 0,
        discountKes,
        serviceFeeKes: 0,
        tickets,
        customerMessage: "Pass confirmed! No payment required.",
      });
    }

    const isLiveDaraja = isDarajaConfigured();

    if (!isLiveDaraja && !cms.platform.allowDemoCheckout) {
      if (reservationMade && supabaseAdmin) {
        for (const p of pricedItems) {
          await supabaseAdmin.rpc("release_tier_reservation", {
            p_tier_id: p.tierId,
            p_quantity: p.unitQuantity,
          });
        }
      }
      return NextResponse.json(
        { error: "M-Pesa payment gateway is not configured." },
        { status: 503 }
      );
    }

    const callbackUrl = resolveMpesaCallbackUrl(req.nextUrl.origin);

    let stkRes;
    try {
      stkRes = await initiateSTKPush({
        phone: norm.phone,
        amount: resolvedAmount,
        accountRef: String(accountRef).slice(0, 12),
        callbackUrl,
        description: `Ticket ${resolvedTierName}`,
      });
    } catch (stkErr) {
      if (reservationMade && supabaseAdmin) {
        for (const p of pricedItems) {
          await supabaseAdmin.rpc("release_tier_reservation", {
            p_tier_id: p.tierId,
            p_quantity: p.unitQuantity,
          });
        }
      }
      return NextResponse.json(
        {
          error:
            stkErr instanceof Error
              ? stkErr.message
              : "Failed to initiate M-Pesa payment prompt.",
        },
        { status: 502 }
      );
    }

    const checkoutRequestId = stkRes.CheckoutRequestID;
    const expiresAtIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    let dbOrderId = `ORD-${Date.now().toString(36).toUpperCase()}`;

    if (supabaseAdmin && isUuid(resolvedEventId) && isUuid(resolvedPrimaryTierId)) {
      const orderPayload = {
        buyer_id: auth?.user.id || null,
        buyer_name: buyerName ? String(buyerName).slice(0, 120) : null,
        buyer_email: cleanEmail,
        event_id: resolvedEventId,
        tier_id: resolvedPrimaryTierId,
        order_type: "ticket",
        quantity: totalUnits,
        amount_kes: resolvedAmount,
        discount_kes: discountKes,
        service_fee_kes: serviceFeeKes,
        promo_code: appliedPromoCode || null,
        affiliate_code: cleanAffiliateCode || null,
        idempotency_key: idempotencyKey || null,
        phone: norm.phone,
        status: "pending",
        checkout_request_id: checkoutRequestId,
        expires_at: expiresAtIso,
        ...(giftActive
          ? {
              is_gift: true,
              gift_recipient_name: cleanGiftName,
              gift_recipient_phone: cleanGiftPhone,
              gift_recipient_email: cleanGiftEmail,
              gift_message: cleanGiftMessage,
            }
          : {}),
      };

      let { data: insertedOrder, error: orderErr } = await supabaseAdmin
        .from("orders")
        .insert(orderPayload)
        .select("id")
        .single();

      if (orderErr && /column|does not exist/i.test(orderErr.message || "")) {
        const fallbackPayload = { ...orderPayload } as Record<string, unknown>;
        delete fallbackPayload.is_gift;
        delete fallbackPayload.gift_recipient_name;
        delete fallbackPayload.gift_recipient_phone;
        delete fallbackPayload.gift_recipient_email;
        delete fallbackPayload.gift_message;
        const retry = await supabaseAdmin
          .from("orders")
          .insert(fallbackPayload)
          .select("id")
          .single();
        insertedOrder = retry.data;
        orderErr = retry.error;
      }

      if (!orderErr && insertedOrder?.id) {
        dbOrderId = insertedOrder.id;
        if (pricedItems.length > 0) {
          await supabaseAdmin.from("order_items").insert(
            pricedItems.map((p) => ({
              order_id: dbOrderId,
              tier_id: p.tierId,
              quantity: p.unitQuantity,
              unit_price_kes: p.unitPriceKes,
              discount_kes: p.groupDiscountKes,
              line_total_kes: p.netSubtotalKes,
            }))
          );
        }
      }
    }

    orderStore.set(checkoutRequestId, {
      orderId: dbOrderId,
      checkoutRequestId,
      orderType: "ticket",
      phone: norm.phone,
      amount: resolvedAmount,
      quantity: totalUnits,
      eventId: resolvedEventId,
      eventTitle: resolvedEventTitle,
      tierId: resolvedPrimaryTierId,
      tierName: resolvedTierName,
      promoCode: appliedPromoCode,
      discountKes,
      affiliateCode: cleanAffiliateCode,
      status: "pending",
      createdAt: Date.now(),
    });

    if (!isLiveDaraja && cms.platform.allowDemoCheckout) {
      setTimeout(async () => {
        const order = orderStore.get(checkoutRequestId);
        if (!order || order.status !== "pending") return;

        const receipt = `SIM${Math.floor(100000 + Math.random() * 900000)}KE`;

        if (supabaseAdmin && isUuid(resolvedPrimaryTierId)) {
          const { data: confirmRes } = await supabaseAdmin.rpc(
            "confirm_reservation",
            {
              p_checkout_request_id: checkoutRequestId,
              p_receipt_number: receipt,
              p_paid_amount: resolvedAmount,
            }
          );

          if (confirmRes?.success && !confirmRes.already_paid) {
            const issued = await issueTicketsForPaidOrder({
              orderId: confirmRes.order_id,
              receiptNumber: receipt,
              paidAmountKes: resolvedAmount,
              pricedItemsOverride: pricedItems,
            });
            orderStore.set(checkoutRequestId, {
              ...order,
              status: "paid",
              mpesaReceipt: receipt,
              tickets: issued.map((t) => ({ code: t.code, hash: hashTicket(t.code) })),
            });
          }
        } else {
          const memTickets = Array.from({ length: totalUnits }).map(() => {
            const code = generateTicketId();
            return { code, hash: hashTicket(code) };
          });
          orderStore.set(checkoutRequestId, {
            ...order,
            status: "paid",
            mpesaReceipt: receipt,
            tickets: memTickets,
          });
          sendTicketSMS({
            phone: order.phone,
            eventTitle: resolvedEventTitle,
            tierName: resolvedTierName,
            ticketCode: memTickets[0].code,
            receiptNumber: receipt,
          }).catch(() => {});
        }

        await logAudit({
          actorEmail: norm.phone,
          action: "order.demo_settled",
          entityType: "order",
          entityId: dbOrderId,
          metadata: {
            receipt,
            amount: resolvedAmount,
            discountKes,
            promoCode: appliedPromoCode,
            affiliateCode: cleanAffiliateCode,
          },
        });
      }, 3000);
    }

    const orderToken = createOrderAccessToken(dbOrderId);
    return NextResponse.json({
      success: true,
      checkoutRequestId,
      orderId: dbOrderId,
      orderUrl: `/orders/${dbOrderId}?token=${encodeURIComponent(orderToken)}`,
      phone: norm.phone,
      amount: resolvedAmount,
      discountKes,
      serviceFeeKes,
      expiresAt: expiresAtIso,
      customerMessage:
        stkRes.CustomerMessage ||
        `Check your phone (${norm.phone}) and enter your M-Pesa PIN.`,
    });
  } catch (error) {
    console.error("Checkout route error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
