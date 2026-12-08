import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { sendResaleStatusEmail } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ success: true, listings: [] });
  }

  const { data, error } = await supabaseAdmin
    .from("ticket_resale_listings")
    .select(
      `*, events (id, title, venue, starts_at), ticket_tiers (id, name, price_kes)`
    )
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    return NextResponse.json({ success: true, listings: [], note: error.message });
  }

  return NextResponse.json({ success: true, listings: data || [] });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Supabase service role required." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || "").trim();
    const action = String(body.action || "").trim();
    const notes = body.notes ? String(body.notes).trim().slice(0, 300) : null;
    const payoutReference = body.payoutReference
      ? String(body.payoutReference).trim().slice(0, 80)
      : null;

    if (!id || !action) {
      return NextResponse.json(
        { error: "Listing id and action are required." },
        { status: 400 }
      );
    }

    const { data: listing, error: fetchErr } = await supabaseAdmin
      .from("ticket_resale_listings")
      .select("*, events(title)")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !listing) {
      return NextResponse.json(
        { error: "Resale submission not found." },
        { status: 404 }
      );
    }

    const evObj = (Array.isArray(listing.events) ? listing.events[0] : listing.events) as {
      title?: string;
    } | null;
    const eventTitle =
      evObj?.title || listing.external_event_title || "TicketProm Event";

    if (action === "approve_buyback") {
      if (listing.ticket_source === "ticketprom" && listing.ticket_id) {
        await supabaseAdmin
          .from("tickets")
          .update({ status: "void" })
          .eq("id", listing.ticket_id);
      }

      const { error: upErr } = await supabaseAdmin
        .from("ticket_resale_listings")
        .update({
          status: "approved_buyback",
          admin_notes: notes || "Approved for platform buyback.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (listing.seller_email) {
        sendResaleStatusEmail({
          toEmail: listing.seller_email,
          sellerName: listing.seller_name,
          eventTitle,
          askingPriceKes: listing.asking_price_kes,
          sellerNetKes: listing.seller_net_kes,
          status: "approved_buyback",
        }).catch(() => {});
      }
    } else if (action === "publish_inventory") {
      const { error: upErr } = await supabaseAdmin
        .from("ticket_resale_listings")
        .update({
          status: "active",
          admin_notes: notes || "Verified & listed on TicketProm Resale.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (listing.seller_email) {
        sendResaleStatusEmail({
          toEmail: listing.seller_email,
          sellerName: listing.seller_name,
          eventTitle,
          askingPriceKes: listing.asking_price_kes,
          sellerNetKes: listing.seller_net_kes,
          status: "published",
        }).catch(() => {});
      }
    } else if (action === "mark_payout_paid") {
      if (!payoutReference) {
        return NextResponse.json(
          { error: "Provide an M-Pesa transaction reference." },
          { status: 400 }
        );
      }

      const { error: upErr } = await supabaseAdmin
        .from("ticket_resale_listings")
        .update({
          payout_status: "paid",
          payout_reference: payoutReference,
          paid_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (listing.seller_email) {
        sendResaleStatusEmail({
          toEmail: listing.seller_email,
          sellerName: listing.seller_name,
          eventTitle,
          askingPriceKes: listing.asking_price_kes,
          sellerNetKes: listing.seller_net_kes,
          status: "paid",
          payoutReference,
        }).catch(() => {});
      }
    } else if (action === "reject") {
      if (listing.ticket_source === "ticketprom" && listing.ticket_id) {
        await supabaseAdmin
          .from("tickets")
          .update({ status: "valid" })
          .eq("id", listing.ticket_id)
          .eq("status", "listed_resale");
      }

      const { error: upErr } = await supabaseAdmin
        .from("ticket_resale_listings")
        .update({
          status: "rejected",
          admin_notes: notes || "Could not verify ticket proof or eligibility.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }

      if (listing.seller_email) {
        sendResaleStatusEmail({
          toEmail: listing.seller_email,
          sellerName: listing.seller_name,
          eventTitle,
          askingPriceKes: listing.asking_price_kes,
          sellerNetKes: listing.seller_net_kes,
          status: "rejected",
          notes,
        }).catch(() => {});
      }
    } else {
      return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: `resale.${action}`,
      entityType: "resale_listing",
      entityId: id,
      metadata: { notes, payoutReference },
      req,
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Action failed." }, { status: 400 });
  }
}
