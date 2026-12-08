import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logAudit } from "@/lib/auth";
import { sanitizeUrl } from "@/lib/sanitize";
import { formatKenyanDateTime } from "@/lib/sanitize";
import {
  computeResaleQuote,
  memoryResaleListings,
  type ResaleListingRecord,
} from "@/lib/resale";
import { sendResaleStatusEmail } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const eventId = sp.get("eventId")?.trim() || "";
  const sellerPhoneRaw = sp.get("sellerPhone")?.trim() || "";

  // Seller personal submission status lookup (by phone)
  if (sellerPhoneRaw) {
    const norm = normalizeKenyanPhone(sellerPhoneRaw);
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Enter a valid Kenyan phone number." },
        { status: 400 }
      );
    }

    if (supabaseAdmin) {
      const last9 = norm.phone.slice(-9);
      const { data, error } = await supabaseAdmin
        .from("ticket_resale_listings")
        .select(
          `id, ticket_source, event_id, tier_id, external_platform, external_event_title,
           external_event_date, external_venue, external_tier_name, external_ticket_ref,
           original_price_kes, asking_price_kes, seller_fee_kes, buyer_fee_kes,
           seller_net_kes, buyer_total_kes, status, payout_status, payout_reference,
           admin_notes, created_at,
           events (title, venue, starts_at, slug),
           ticket_tiers (name)`
        )
        .ilike("seller_phone", `%${last9}`)
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        return NextResponse.json({ success: true, listings: [] });
      }
      return NextResponse.json({ success: true, listings: data || [] });
    }

    const last9 = norm.phone.slice(-9);
    const mine = memoryResaleListings.filter((l) =>
      l.seller_phone.endsWith(last9)
    );
    return NextResponse.json({ success: true, listings: mine });
  }

  // Public verified TicketProm resale catalog (active inventory only; zero seller PII)
  if (supabaseAdmin) {
    let query = supabaseAdmin
      .from("ticket_resale_listings")
      .select(
        `id, ticket_source, event_id, tier_id, external_platform, external_event_title,
         external_event_date, external_venue, external_tier_name,
         original_price_kes, asking_price_kes, buyer_fee_kes, buyer_total_kes,
         status, created_at,
         events (id, slug, title, venue, county, starts_at, poster_url),
         ticket_tiers (id, name)`
      )
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(50);

    if (eventId) {
      query = query.eq("event_id", eventId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ success: true, listings: [] });
    }

    const items = (data || []).map((row) => {
      const ev = (Array.isArray(row.events) ? row.events[0] : row.events) as {
        id?: string;
        slug?: string;
        title?: string;
        venue?: string;
        county?: string;
        starts_at?: string;
        poster_url?: string | null;
      } | null;
      const tier = (
        Array.isArray(row.ticket_tiers) ? row.ticket_tiers[0] : row.ticket_tiers
      ) as { id?: string; name?: string } | null;

      return {
        id: row.id,
        ticketSource: row.ticket_source,
        eventId: row.event_id,
        eventSlug: ev?.slug || row.event_id || null,
        eventTitle: ev?.title || row.external_event_title || "Verified Event Pass",
        venue: ev?.venue || row.external_venue || "Kenya",
        county: ev?.county || "Nairobi",
        dateLabel: ev?.starts_at
          ? formatKenyanDateTime(ev.starts_at)
          : row.external_event_date || "Upcoming",
        posterUrl: sanitizeUrl(ev?.poster_url || null),
        tierName: tier?.name || row.external_tier_name || "General Pass",
        platform: row.external_platform || "TicketProm",
        originalPriceKes: row.original_price_kes,
        askingPriceKes: row.asking_price_kes,
        buyerFeeKes: row.buyer_fee_kes,
        buyerTotalKes: row.buyer_total_kes,
        createdAt: row.created_at,
      };
    });

    return NextResponse.json({ success: true, listings: items });
  }

  const activeMem = memoryResaleListings
    .filter((l) => l.status === "active")
    .map((l) => ({
      id: l.id,
      ticketSource: l.ticket_source,
      eventId: l.event_id || null,
      eventSlug: l.event_id || null,
      eventTitle: l.external_event_title || "Verified Resale Pass",
      venue: l.external_venue || "Nairobi",
      county: "Nairobi",
      dateLabel: l.external_event_date || "Upcoming",
      posterUrl: null,
      tierName: l.external_tier_name || "General Pass",
      platform: l.external_platform || "TicketProm",
      originalPriceKes: l.original_price_kes,
      askingPriceKes: l.asking_price_kes,
      buyerFeeKes: l.buyer_fee_kes,
      buyerTotalKes: l.buyer_total_kes,
      createdAt: l.created_at,
    }));
  return NextResponse.json({ success: true, listings: activeMem });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`resale_submit:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many submissions. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const ticketSource = body.ticketSource === "external" ? "external" : "ticketprom";
    const sellerName = body.sellerName ? String(body.sellerName).trim().slice(0, 120) : null;
    const sellerEmail = body.sellerEmail
      ? String(body.sellerEmail).trim().toLowerCase().slice(0, 160)
      : null;

    if (sellerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sellerEmail)) {
      return NextResponse.json(
        { error: "Enter a valid seller email address." },
        { status: 400 }
      );
    }

    const holderNorm = normalizeKenyanPhone(
      String(body.holderPhone || body.payoutPhone || "")
    );
    const payoutNorm = normalizeKenyanPhone(
      String(body.payoutPhone || body.holderPhone || "")
    );
    if (!holderNorm.isValid || !payoutNorm.isValid) {
      return NextResponse.json(
        { error: "Provide valid Kenyan M-Pesa phone numbers." },
        { status: 400 }
      );
    }

    const askingPriceKes = Math.round(Number(body.askingPriceKes) || 0);

    // 1. Internal TicketProm Ticket Submission
    if (ticketSource === "ticketprom") {
      const cleanCode = String(body.ticketCode || "").trim().toUpperCase();
      if (!cleanCode) {
        return NextResponse.json(
          { error: "Enter your TicketProm ticket code." },
          { status: 400 }
        );
      }

      if (supabaseAdmin) {
        const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc(
          "submit_internal_resale",
          {
            p_ticket_code: cleanCode,
            p_holder_phone: holderNorm.phone,
            p_payout_phone: payoutNorm.phone,
            p_asking_price_kes: askingPriceKes,
            p_seller_name: sellerName,
            p_seller_email: sellerEmail,
          }
        );

        if (rpcErr) {
          return NextResponse.json({ error: rpcErr.message }, { status: 500 });
        }
        if (!rpcRes?.success) {
          return NextResponse.json(
            { error: rpcRes?.error || "Could not submit ticket for resale." },
            { status: 400 }
          );
        }

        await logAudit({
          actorEmail: sellerEmail || holderNorm.phone,
          action: "resale.submitted_internal",
          entityType: "ticket",
          entityId: cleanCode,
          metadata: {
            listingId: rpcRes.listing_id,
            askingPriceKes,
            sellerNetKes: rpcRes.seller_net_kes,
            payoutPhone: payoutNorm.phone,
          },
          req,
        });

        if (sellerEmail) {
          sendResaleStatusEmail({
            toEmail: sellerEmail,
            sellerName,
            eventTitle: rpcRes.event_title || "TicketProm Event",
            askingPriceKes: rpcRes.asking_price_kes,
            sellerNetKes: rpcRes.seller_net_kes,
            status: "submitted",
          }).catch(() => {});
        }

        return NextResponse.json(
          {
            success: true,
            listingId: rpcRes.listing_id,
            quote: {
              originalPriceKes: rpcRes.original_price_kes,
              askingPriceKes: rpcRes.asking_price_kes,
              sellerFeeKes: rpcRes.seller_fee_kes,
              buyerFeeKes: rpcRes.buyer_fee_kes,
              sellerNetKes: rpcRes.seller_net_kes,
              buyerTotalKes: rpcRes.buyer_total_kes,
            },
            message: `Ticket submitted! Our team will verify and approve payout (KES ${Number(
              rpcRes.seller_net_kes
            ).toLocaleString()} net) to ${payoutNorm.phone}.`,
          },
          { status: 201 }
        );
      }

      // Memory fallback when Supabase unconfigured
      const origKes = Math.max(1, Math.round(Number(body.originalPriceKes) || askingPriceKes));
      const quote = computeResaleQuote(origKes, askingPriceKes);
      if (!quote.valid) {
        return NextResponse.json({ error: quote.error }, { status: 400 });
      }
      const record: ResaleListingRecord = {
        id: `res_${Date.now()}`,
        ticket_source: "ticketprom",
        external_ticket_ref: cleanCode,
        seller_name: sellerName,
        seller_phone: holderNorm.phone,
        seller_payout_phone: payoutNorm.phone,
        seller_email: sellerEmail,
        original_price_kes: quote.originalPriceKes,
        asking_price_kes: quote.askingPriceKes,
        seller_fee_kes: quote.sellerFeeKes,
        buyer_fee_kes: quote.buyerFeeKes,
        seller_net_kes: quote.sellerNetKes,
        buyer_total_kes: quote.buyerTotalKes,
        status: "pending_review",
        payout_status: "pending",
        created_at: new Date().toISOString(),
      };
      memoryResaleListings.unshift(record);
      return NextResponse.json(
        { success: true, listingId: record.id, quote, message: "Ticket submitted for buyback verification." },
        { status: 201 }
      );
    }

    // 2. External / Other Platform Ticket Submission
    const externalPlatform = String(body.externalPlatform || "").trim().slice(0, 80);
    const externalEventTitle = String(body.externalEventTitle || "").trim().slice(0, 140);
    const externalEventDate = String(body.externalEventDate || "").trim().slice(0, 80);
    const externalVenue = String(body.externalVenue || "").trim().slice(0, 140);
    const externalTierName = String(body.externalTierName || "General Admission").trim().slice(0, 80);
    const externalTicketRef = String(body.externalTicketRef || "").trim().slice(0, 120);
    const originalPriceKes = Math.round(Number(body.originalPriceKes) || 0);
    const proofUrl = sanitizeUrl(body.proofUrl);

    if (!externalPlatform || !externalEventTitle || !externalTicketRef) {
      return NextResponse.json(
        {
          error:
            "Provide platform name, event title, and your ticket reference/code.",
        },
        { status: 400 }
      );
    }

    if (!proofUrl) {
      return NextResponse.json(
        { error: "Upload ticket proof (PDF, JPG, or PNG screenshot) so we can verify authenticity." },
        { status: 400 }
      );
    }

    const quote = computeResaleQuote(originalPriceKes, askingPriceKes);
    if (!quote.valid) {
      return NextResponse.json({ error: quote.error }, { status: 400 });
    }

    if (supabaseAdmin) {
      const { data: inserted, error: insertErr } = await supabaseAdmin
        .from("ticket_resale_listings")
        .insert({
          ticket_source: "external",
          external_platform: externalPlatform,
          external_event_title: externalEventTitle,
          external_event_date: externalEventDate || null,
          external_venue: externalVenue || null,
          external_tier_name: externalTierName,
          external_ticket_ref: externalTicketRef,
          proof_url: proofUrl,
          seller_name: sellerName,
          seller_phone: holderNorm.phone,
          seller_payout_phone: payoutNorm.phone,
          seller_email: sellerEmail,
          original_price_kes: quote.originalPriceKes,
          asking_price_kes: quote.askingPriceKes,
          seller_fee_kes: quote.sellerFeeKes,
          buyer_fee_kes: quote.buyerFeeKes,
          seller_net_kes: quote.sellerNetKes,
          buyer_total_kes: quote.buyerTotalKes,
          status: "pending_review",
        })
        .select("id")
        .single();

      if (insertErr || !inserted?.id) {
        return NextResponse.json(
          { error: insertErr?.message || "Failed to save resale submission." },
          { status: 500 }
        );
      }

      await logAudit({
        actorEmail: sellerEmail || holderNorm.phone,
        action: "resale.submitted_external",
        entityType: "resale_listing",
        entityId: inserted.id,
        metadata: {
          externalPlatform,
          externalEventTitle,
          askingPriceKes: quote.askingPriceKes,
          sellerNetKes: quote.sellerNetKes,
        },
        req,
      });

      if (sellerEmail) {
        sendResaleStatusEmail({
          toEmail: sellerEmail,
          sellerName,
          eventTitle: externalEventTitle,
          askingPriceKes: quote.askingPriceKes,
          sellerNetKes: quote.sellerNetKes,
          status: "submitted",
        }).catch(() => {});
      }

      return NextResponse.json(
        {
          success: true,
          listingId: inserted.id,
          quote,
          message: `External ticket submitted for verification! Net payout once approved: KES ${quote.sellerNetKes.toLocaleString()} to ${payoutNorm.phone}.`,
        },
        { status: 201 }
      );
    }

    const record: ResaleListingRecord = {
      id: `res_${Date.now()}`,
      ticket_source: "external",
      external_platform: externalPlatform,
      external_event_title: externalEventTitle,
      external_event_date: externalEventDate || null,
      external_venue: externalVenue || null,
      external_tier_name: externalTierName,
      external_ticket_ref: externalTicketRef,
      proof_url: proofUrl,
      seller_name: sellerName,
      seller_phone: holderNorm.phone,
      seller_payout_phone: payoutNorm.phone,
      seller_email: sellerEmail,
      original_price_kes: quote.originalPriceKes,
      asking_price_kes: quote.askingPriceKes,
      seller_fee_kes: quote.sellerFeeKes,
      buyer_fee_kes: quote.buyerFeeKes,
      seller_net_kes: quote.sellerNetKes,
      buyer_total_kes: quote.buyerTotalKes,
      status: "pending_review",
      payout_status: "pending",
      created_at: new Date().toISOString(),
    };
    memoryResaleListings.unshift(record);
    return NextResponse.json(
      {
        success: true,
        listingId: record.id,
        quote,
        message: `Submitted! Expected net M-Pesa payout: KES ${quote.sellerNetKes.toLocaleString()}.`,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid resale submission request." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const listingId = String(body.listingId || "").trim();
    const norm = normalizeKenyanPhone(String(body.holderPhone || ""));

    if (!listingId || !norm.isValid) {
      return NextResponse.json(
        { error: "Listing ID and seller phone number are required." },
        { status: 400 }
      );
    }

    if (supabaseAdmin) {
      const { data: rpcRes, error } = await supabaseAdmin.rpc(
        "cancel_ticket_resale",
        {
          p_listing_id: listingId,
          p_holder_phone: norm.phone,
        }
      );
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!rpcRes?.success) {
        return NextResponse.json(
          { error: rpcRes?.error || "Could not cancel listing." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: "Listing cancelled and TicketProm pass restored.",
      });
    }

    const idx = memoryResaleListings.findIndex((l) => l.id === listingId);
    if (idx === -1) {
      return NextResponse.json({ error: "Listing not found." }, { status: 404 });
    }
    memoryResaleListings[idx] = {
      ...memoryResaleListings[idx],
      status: "cancelled",
    };
    return NextResponse.json({ success: true, message: "Listing cancelled." });
  } catch {
    return NextResponse.json({ error: "Cancel failed." }, { status: 400 });
  }
}
