import { supabaseAdmin } from "@/lib/supabase/admin";
import { LEGACY_DEMO_SLUGS, VERIFIED_KENYA_EVENTS } from "@/lib/verified-kenya-events";
import { DEFAULT_PARTNERS } from "@/lib/cms";

export async function seedVerifiedKenyaEvents(): Promise<{
  retiredDemoCount: number;
  seededEventsCount: number;
  insertedTiersCount: number;
  partnersUpdated: boolean;
}> {
  if (!supabaseAdmin) {
    throw new Error("Supabase service role not configured.");
  }

  // Retire only rows created by the synthetic seed catalog; preserve organizer drafts.
  const legacySet = new Set(LEGACY_DEMO_SLUGS);
  const { data: allRows, error: rowsError } = await supabaseAdmin
    .from("events")
    .select("id, slug, status");
  if (rowsError) throw new Error(`Failed loading seeded events: ${rowsError.message}`);

  let retiredDemoCount = 0;
  for (const row of allRows || []) {
    const isSeedOrLegacy =
      String(row.id).startsWith("e1000001-") || legacySet.has(String(row.slug || ""));
    if (isSeedOrLegacy && row.status !== "cancelled") {
      const { error } = await supabaseAdmin
        .from("events")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) {
        throw new Error(`Failed retiring seeded event "${row.slug}": ${error.message}`);
      }
      retiredDemoCount += 1;
    }
  }

  let seededEventsCount = 0;
  let insertedTiersCount = 0;

  for (const ev of VERIFIED_KENYA_EVENTS) {
    const baseFields = {
      slug: ev.slug,
      title: ev.title.slice(0, 80),
      category: ev.category,
      description: ev.description,
      venue: ev.venue,
      county: ev.county,
      starts_at: ev.starts_at,
      ends_at: ev.ends_at,
      poster_url: ev.poster_url || null,
      theme_hue: ev.theme_hue,
      status: "published" as const,
      promo_level: ev.promo_level,
      featured_override: ev.featured_override,
      event_format: ev.event_format,
      fee_mode: ev.fee_mode,
      organizer_verified: ev.organizer_verified,
      gate_instructions: ev.gate_instructions,
      highlights: ev.highlights,
      faqs: ev.faqs,
      ...(ev.external_registration_url
        ? { event_config: { externalRegistrationUrl: ev.external_registration_url } }
        : {}),
    };

    const { data: existingBySlug } = await supabaseAdmin
      .from("events")
      .select("id")
      .eq("slug", ev.slug)
      .maybeSingle();

    const { data: upserted, error: evErr } = existingBySlug
      ? await supabaseAdmin
          .from("events")
          .update({ ...baseFields, updated_at: new Date().toISOString() })
          .eq("id", existingBySlug.id)
          .select("id")
          .single()
      : await supabaseAdmin
          .from("events")
          .upsert(baseFields, { onConflict: "slug" })
          .select("id")
          .single();

    if (evErr || !upserted) {
      throw new Error(
        `Failed seeding event "${ev.title}": ${evErr?.message || "unknown error"}`
      );
    }

    seededEventsCount += 1;
    if (ev.tiers.length === 0) continue;

    const { data: existingTiers } = await supabaseAdmin
      .from("ticket_tiers")
      .select("id, sold")
      .eq("event_id", upserted.id);

    const totalSoldOnExisting = (existingTiers || []).reduce(
      (sum, row) => sum + Number(row.sold || 0),
      0
    );

    if (!existingTiers || existingTiers.length === 0 || totalSoldOnExisting === 0) {
      if (existingTiers && existingTiers.length > 0 && totalSoldOnExisting === 0) {
        await supabaseAdmin.from("ticket_tiers").delete().eq("event_id", upserted.id);
      }
      const tierRows = ev.tiers.map((t) => ({
        event_id: upserted.id,
        name: t.name,
        price_kes: t.price_kes,
        compare_at_price_kes: null,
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
    } else {
      // Remove any "was" discount anchor from live sold tiers safely
      await supabaseAdmin
        .from("ticket_tiers")
        .update({ compare_at_price_kes: null })
        .eq("event_id", upserted.id);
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
    retiredDemoCount,
    seededEventsCount,
    insertedTiersCount,
    partnersUpdated,
  };
}
