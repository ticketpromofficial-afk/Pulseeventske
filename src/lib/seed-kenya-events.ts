import { supabaseAdmin } from "@/lib/supabase/admin";
import { KENYA_30_EVENTS, LEGACY_DEMO_SLUGS } from "@/lib/kenya-30-events";
import { DEFAULT_PARTNERS } from "@/lib/cms";

export async function seedKenya30Events(): Promise<{
  archivedDemoCount: number;
  seededEventsCount: number;
  insertedTiersCount: number;
  partnersUpdated: boolean;
}> {
  if (!supabaseAdmin) {
    throw new Error("Supabase service role not configured.");
  }

  // 1. Archive legacy demo events cleanly without breaking foreign keys on test orders
  const { data: archivedRows } = await supabaseAdmin
    .from("events")
    .update({ status: "draft", updated_at: new Date().toISOString() })
    .in("slug", LEGACY_DEMO_SLUGS)
    .select("id");

  const archivedDemoCount = archivedRows?.length ?? 0;

  let seededEventsCount = 0;
  let insertedTiersCount = 0;

  for (const ev of KENYA_30_EVENTS) {
    const rowPayload = {
      id: ev.id,
      slug: ev.slug,
      title: ev.title.slice(0, 80),
      category: ev.category,
      description: ev.description,
      venue: ev.venue,
      county: ev.county,
      starts_at: ev.starts_at,
      ends_at: ev.ends_at,
      theme_hue: ev.theme_hue,
      status: "published",
      promo_level: ev.promo_level,
      featured_override: ev.featured_override,
      event_format: ev.event_format,
      fee_mode: ev.fee_mode,
      organizer_verified: ev.organizer_verified,
      gate_instructions: ev.gate_instructions,
      highlights: ev.highlights,
      faqs: ev.faqs,
    };

    const { data: upserted, error: evErr } = await supabaseAdmin
      .from("events")
      .upsert(rowPayload, { onConflict: "slug" })
      .select("id")
      .single();

    if (evErr || !upserted) {
      throw new Error(
        `Failed seeding event "${ev.title}": ${evErr?.message || "unknown error"}`
      );
    }

    seededEventsCount += 1;

    const { data: existingTiers } = await supabaseAdmin
      .from("ticket_tiers")
      .select("id")
      .eq("event_id", upserted.id)
      .limit(1);

    if (!existingTiers || existingTiers.length === 0) {
      const tierRows = ev.tiers.map((t) => ({
        event_id: upserted.id,
        name: t.name,
        price_kes: t.price_kes,
        compare_at_price_kes: t.compare_at_price_kes,
        badge_text: t.badge_text,
        capacity: t.capacity,
        sold: 0,
        reserved: 0,
        tier_type: t.tier_type,
        tickets_per_unit: t.tickets_per_unit ?? 1,
        max_scans: t.max_scans ?? 1,
        group_discount_min_qty: t.group_discount_min_qty ?? null,
        group_discount_pct: t.group_discount_pct ?? 0,
        perks: t.perks,
      }));

      const { error: tErr } = await supabaseAdmin
        .from("ticket_tiers")
        .insert(tierRows);
      if (tErr) {
        throw new Error(
          `Failed seeding tiers for "${ev.title}": ${tErr.message}`
        );
      }
      insertedTiersCount += tierRows.length;
    }
  }

  // 2. Ensure site_settings.partners includes all 16 brand sponsors
  const { data: partnerRow } = await supabaseAdmin
    .from("site_settings")
    .select("value")
    .eq("key", "partners")
    .maybeSingle();

  let partnersUpdated = false;
  if (!partnerRow) {
    await supabaseAdmin.from("site_settings").upsert({
      key: "partners",
      value: DEFAULT_PARTNERS,
      updated_at: new Date().toISOString(),
    });
    partnersUpdated = true;
  } else if (Array.isArray(partnerRow.value)) {
    const existing = partnerRow.value as Array<{ id: string }>;
    const existingIds = new Set(existing.map((p) => p.id));
    const additions = DEFAULT_PARTNERS.filter((p) => !existingIds.has(p.id));
    if (additions.length > 0) {
      await supabaseAdmin.from("site_settings").upsert({
        key: "partners",
        value: [...existing, ...additions],
        updated_at: new Date().toISOString(),
      });
      partnersUpdated = true;
    }
  }

  return {
    archivedDemoCount,
    seededEventsCount,
    insertedTiersCount,
    partnersUpdated,
  };
}
