"use client";

import { useState } from "react";
import Link from "next/link";
import { EVENT_CATEGORIES } from "@/lib/events-data";
import { formatKES } from "@/lib/format";
import { uploadEventMedia } from "@/lib/media-upload";
import {
  fromKenyanDateTimeLocal,
  toKenyanDateTimeLocal,
} from "@/lib/sanitize";

export interface AdminTier {
  id?: string;
  name: string;
  price_kes: number;
  compare_at_price_kes?: number | null;
  badge_text?: string | null;
  capacity: number;
  sold?: number;
  reserved?: number;
  perks?: string[];
  sales_start?: string | null;
  sales_end?: string | null;
  tier_type?: string;
  tickets_per_unit?: number;
  max_scans?: number;
  seating_zone?: string | null;
  group_discount_min_qty?: number | null;
  group_discount_pct?: number;
}

export interface AdminEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  description?: string | null;
  venue: string;
  county?: string | null;
  starts_at: string;
  ends_at?: string | null;
  poster_url?: string | null;
  theme_hue?: number | null;
  status: "draft" | "pending_review" | "published" | "paused" | "cancelled";
  promo_level: number;
  featured_override?: boolean;
  organizer_verified?: boolean;
  event_format?: "in_person" | "online" | "hybrid";
  fee_mode?: "pass_to_buyer" | "absorb";
  stream_url?: string | null;
  promo_video_url?: string | null;
  background_video_url?: string | null;
  event_config?: { promoVideoUrl?: string | null; backgroundVideoUrl?: string | null } | null;
  submitted_by_email?: string | null;
  gate_instructions?: string | null;
  highlights?: string[] | null;
  faqs?: Array<{ question: string; answer: string }> | null;
  ticket_tiers?: AdminTier[];
}

const EMPTY_EVENT = (): Partial<AdminEvent> & { tiers: AdminTier[] } => ({
  title: "",
  slug: "",
  category: "Music",
  venue: "",
  county: "Nairobi",
  starts_at: toKenyanDateTimeLocal(new Date(Date.now() + 7 * 86400000)),
  ends_at: "",
  description: "",
  poster_url: "",
  promo_video_url: "",
  background_video_url: "",
  theme_hue: 0,
  status: "published",
  promo_level: 0,
  featured_override: false,
  organizer_verified: false,
  fee_mode: "pass_to_buyer",
  gate_instructions: "",
  highlights: [],
  faqs: [],
  tiers: [{ name: "Regular", price_kes: 1500, capacity: 200, perks: ["General admission"] }],
});

export default function AdminEventsTab({
  events,
  onRefresh,
  notify,
}: {
  events: AdminEvent[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [editing, setEditing] = useState<(Partial<AdminEvent> & { tiers: AdminTier[] }) | null>(null);
  const [deleteTierIds, setDeleteTierIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingBgVideo, setUploadingBgVideo] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiPromoCaption, setAiPromoCaption] = useState("");

  const handleAiCopilot = async () => {
    const promptVal = aiPrompt.trim();
    const titleVal = (editing?.title || "").trim();
    if (!editing || (promptVal.length < 3 && titleVal.length < 3)) {
      notify("Describe your event in the AI prompt box or enter an Event Title first.");
      return;
    }
    setAiDrafting(true);
    try {
      const res = await fetch("/api/ai/event-copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptVal || undefined,
          title: titleVal || undefined,
          category: editing.id ? editing.category : undefined,
          county: editing.id ? editing.county : undefined,
          venue: editing.venue || undefined,
          startsAt: editing.id ? editing.starts_at : undefined,
          eventFormat: editing.event_format,
          notes: editing.description || undefined,
          priceHintKes: editing.id ? editing.tiers?.[0]?.price_kes : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.draft) {
        notify(json?.error || "AI copilot could not generate draft.");
        return;
      }
      const d = json.draft;
      const hasSoldTickets = (editing.tiers || []).some((t) => Number(t.sold || 0) > 0);
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              title: prev.title?.trim() ? prev.title : d.title || prev.title,
              slug: prev.slug?.trim() ? prev.slug : d.slug || prev.slug,
              category: d.category || prev.category,
              theme_hue: EVENT_CATEGORIES[d.category] ?? prev.theme_hue ?? 0,
              county: prev.county && prev.id ? prev.county : d.county || prev.county,
              venue: prev.venue?.trim() ? prev.venue : d.venue || prev.venue,
              event_format: d.eventFormat || prev.event_format,
              starts_at: prev.id && prev.starts_at ? prev.starts_at : d.startsAt || prev.starts_at,
              ends_at: prev.id && prev.ends_at ? prev.ends_at : d.endsAt || prev.ends_at,
              description: d.description || prev.description,
              gate_instructions: d.gateInstructions || prev.gate_instructions,
              highlights: Array.isArray(d.highlights) ? d.highlights : prev.highlights,
              faqs: Array.isArray(d.faqs) ? d.faqs : prev.faqs,
              tiers:
                !hasSoldTickets && Array.isArray(d.suggestedTiers) && d.suggestedTiers.length > 0
                  ? d.suggestedTiers.map((t: { name: string; price_kes: number; compare_at_price_kes: number | null; badge_text: string; capacity: number }) => ({
                      name: t.name,
                      price_kes: t.price_kes,
                      compare_at_price_kes: t.compare_at_price_kes,
                      badge_text: t.badge_text,
                      capacity: t.capacity,
                      perks: [],
                    }))
                  : prev.tiers,
            }
          : prev
      );
      setAiPromoCaption(d.promoCaption || "");
      notify("AI populated event details, schedule, FAQs, gate notes & KES tiers.");
    } catch {
      notify("Network error calling AI Event Generator.");
    } finally {
      setAiDrafting(false);
    }
  };

  const filtered =
    filterStatus === "all"
      ? events
      : events.filter((e) => e.status === filterStatus);

  const openEdit = (ev: AdminEvent) => {
    setDeleteTierIds([]);
    setEditing({
      ...ev,
      fee_mode: ev.fee_mode === "absorb" ? "absorb" : "pass_to_buyer",
      organizer_verified: Boolean(ev.organizer_verified),
      highlights: Array.isArray(ev.highlights) ? ev.highlights : [],
      faqs: Array.isArray(ev.faqs) ? ev.faqs : [],
      promo_video_url: ev.promo_video_url || ev.event_config?.promoVideoUrl || "",
      background_video_url:
        ev.background_video_url || ev.event_config?.backgroundVideoUrl || "",
      starts_at: toKenyanDateTimeLocal(ev.starts_at),
      ends_at: ev.ends_at ? toKenyanDateTimeLocal(ev.ends_at) : "",
      tiers:
        ev.ticket_tiers && ev.ticket_tiers.length > 0
          ? ev.ticket_tiers.map((t) => ({ ...t, perks: t.perks || [] }))
          : [{ name: "General Admission", price_kes: 1000, capacity: 100, perks: [] }],
    });
  };

  const openDuplicate = (ev: AdminEvent) => {
    setDeleteTierIds([]);
    setEditing({
      ...ev,
      id: undefined,
      title: `${ev.title} (Copy)`.slice(0, 80),
      slug: "",
      status: "draft",
      fee_mode: ev.fee_mode === "absorb" ? "absorb" : "pass_to_buyer",
      organizer_verified: Boolean(ev.organizer_verified),
      highlights: Array.isArray(ev.highlights) ? ev.highlights : [],
      faqs: Array.isArray(ev.faqs) ? ev.faqs : [],
      promo_video_url: ev.promo_video_url || ev.event_config?.promoVideoUrl || "",
      background_video_url:
        ev.background_video_url || ev.event_config?.backgroundVideoUrl || "",
      starts_at: toKenyanDateTimeLocal(new Date(Date.now() + 7 * 86400000)),
      ends_at: "",
      tiers:
        ev.ticket_tiers && ev.ticket_tiers.length > 0
          ? ev.ticket_tiers.map((t) => ({
              ...t,
              id: undefined,
              sold: 0,
              reserved: 0,
              perks: t.perks || [],
            }))
          : [{ name: "General Admission", price_kes: 1000, capacity: 100, perks: [] }],
    });
  };

  const handlePosterUpload = async (file: File) => {
    setUploading(true);
    try {
      const url = await uploadEventMedia(file, "poster");
      setEditing((prev) => (prev ? { ...prev, poster_url: url } : prev));
      notify("Poster uploaded to Supabase Storage.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleBgVideoUpload = async (file: File) => {
    setUploadingBgVideo(true);
    try {
      const url = await uploadEventMedia(file, "video");
      setEditing((prev) => (prev ? { ...prev, background_video_url: url } : prev));
      notify("Background video uploaded to Supabase Storage.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Video upload failed");
    } finally {
      setUploadingBgVideo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        ...editing,
        starts_at: editing.starts_at
          ? fromKenyanDateTimeLocal(editing.starts_at)
          : new Date().toISOString(),
        ends_at: editing.ends_at
          ? fromKenyanDateTimeLocal(editing.ends_at)
          : null,
        deleteTierIds,
      };
      const isNew = !editing.id;
      const res = await fetch(
        isNew ? "/api/admin/events" : `/api/admin/events/${editing.id}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save event");
      notify(isNew ? "Event created!" : "Event updated!");
      setEditing(null);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Error saving event");
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (id: string, status: AdminEvent["status"]) => {
    try {
      const res = await fetch(`/api/admin/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || `Failed to mark event as ${status}.`);
        return;
      }
      notify(`Event marked as ${status}.`);
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Network error updating event.");
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Delete "${title}" permanently? This also removes its tiers and orders.`)) {
      return;
    }
    const res = await fetch(`/api/admin/events/${id}`, { method: "DELETE" });
    if (res.ok) {
      notify("Event deleted.");
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["all", "pending_review", "published", "paused", "draft", "cancelled"].map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={filterStatus === st}
              onClick={() => setFilterStatus(st)}
              className={`chip !text-xs !py-1.5 !px-3.5 ${
                filterStatus === st ? "on" : ""
              }`}
            >
              {st.replace("_", " ")} (
              {st === "all" ? events.length : events.filter((e) => e.status === st).length})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDeleteTierIds([]);
              setAiPrompt("");
              setAiPromoCaption("");
              setEditing(EMPTY_EVENT());
            }}
            className="kenya-flag-btn text-sm font-bold !min-h-0 !py-2 !px-4"
          >
            + AI / Create Event
          </button>
        </div>
      </div>

      {/* Event List */}
      <div className="space-y-3">
        {filtered.map((ev) => {
          const tiers = ev.ticket_tiers || [];
          const minPrice = tiers.length ? Math.min(...tiers.map((t) => t.price_kes)) : 0;
          const totalSold = tiers.reduce((s, t) => s + (t.sold || 0), 0);
          const totalCap = tiers.reduce((s, t) => s + t.capacity, 0);

          return (
            <div
              key={ev.id}
              className="panel !p-4 sm:!p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      ev.status === "published"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : ev.status === "pending_review"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : ev.status === "paused"
                        ? "bg-orange-500/20 text-orange-300 border border-orange-500/40"
                        : ev.status === "cancelled"
                        ? "bg-red-500/20 text-red-300 border border-red-500/40"
                        : "bg-white/10 text-[var(--mute)] border border-[var(--line)]"
                    }`}
                  >
                    {ev.status.replace("_", " ")}
                  </span>
                  {ev.promo_level > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--a)] text-black">
                      PROMO L{ev.promo_level}
                    </span>
                  )}
                  <span className="text-xs text-[var(--mute)]">{ev.category}</span>
                </div>
                <h4 className="text-base font-bold truncate" style={{ fontFamily: "Syne" }}>
                  {ev.title}
                </h4>
                <div className="text-xs text-[var(--mute)] flex flex-wrap gap-x-4 gap-y-1">
                  <span>📍 {ev.venue}</span>
                  <span>📅 {new Date(ev.starts_at).toLocaleDateString("en-KE")}</span>
                  <span>🎟️ {totalSold}/{totalCap} sold</span>
                  <span>💰 From {formatKES(minPrice)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ev.status === "pending_review" && (
                  <button
                    type="button"
                    onClick={() => quickStatus(ev.id, "published")}
                    className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  >
                    ✓ Approve
                  </button>
                )}
                {ev.status !== "published" && ev.status !== "pending_review" && (
                  <button
                    type="button"
                    onClick={() => quickStatus(ev.id, "published")}
                    className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  >
                    Republish
                  </button>
                )}
                {ev.status === "published" && (
                  <Link
                    href={`/events/${ev.slug || ev.id}`}
                    target="_blank"
                    className="btn ghost text-xs !min-h-0 !py-1.5 !px-3"
                  >
                    View Live ↗
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(ev)}
                  className="btn ghost text-xs !min-h-0 !py-1.5 !px-3"
                >
                  Edit &amp; Tiers
                </button>
                <button
                  type="button"
                  onClick={() => openDuplicate(ev)}
                  className="btn ghost text-xs !min-h-0 !py-1.5 !px-3"
                >
                  Duplicate
                </button>
                {ev.status === "published" && (
                  <>
                    <button
                      type="button"
                      onClick={() => quickStatus(ev.id, "draft")}
                      className="btn ghost text-xs !min-h-0 !py-1.5 !px-3"
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={() => quickStatus(ev.id, "paused")}
                      className="btn ghost text-xs !min-h-0 !py-1.5 !px-3"
                    >
                      Pause
                    </button>
                  </>
                )}
                {ev.status !== "cancelled" && (
                  <button
                    type="button"
                    onClick={() => quickStatus(ev.id, "cancelled")}
                    className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(ev.id, ev.title)}
                  className="kenya-flag-btn !min-h-0 !py-1.5 !px-3 !text-xs"
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="panel p-8 text-center text-sm text-[var(--mute)]">
            No events match this filter.
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm overflow-y-auto p-4 flex items-start justify-center">
          <form
            onSubmit={handleSave}
            className="panel !p-6 max-w-3xl w-full my-8 space-y-5 bg-[var(--card)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xl font-bold" style={{ fontFamily: "Syne" }}>
                {editing.id ? "Edit Event & Tiers" : "Create New Event"}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="btn ghost text-xs !py-1 !px-3"
              >
                ✕ Close
              </button>
            </div>

            {/* AI Prompt-to-Full-Event Generator */}
            <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-2">
              <div className="text-xs font-bold text-[var(--ink)]">
                AI Event Generator
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe event concept, venue, city, date, and starting ticket price"
                  className="flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAiCopilot}
                  disabled={aiDrafting}
                  className="kenya-flag-btn !min-h-0 !py-2 !px-4 !text-xs whitespace-nowrap"
                >
                  {aiDrafting ? "✨ Generating…" : "✨ AI Generate Event"}
                </button>
              </div>
            </div>
            {aiPromoCaption && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-emerald-200">{aiPromoCaption}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(aiPromoCaption);
                    notify("Promo caption copied!");
                  }}
                  className="px-2 py-1 rounded bg-white/10 text-[var(--ink)] text-[10px] border-0 cursor-pointer"
                >
                  Copy Promo
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Event Title</label>
                <input
                  required
                  maxLength={80}
                  value={editing.title || ""}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  URL Slug (optional)
                </label>
                <input
                  maxLength={72}
                  value={editing.slug || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
                    })
                  }
                  placeholder="URL Slug (optional)"
                  className="font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Category</label>
                <select
                  value={editing.category || "Music"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      category: e.target.value,
                      theme_hue: EVENT_CATEGORIES[e.target.value] ?? 0,
                    })
                  }
                >
                  {Object.keys(EVENT_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Status</label>
                <select
                  value={editing.status || "published"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      status: e.target.value as AdminEvent["status"],
                    })
                  }
                >
                  <option value="published">Published</option>
                  <option value="paused">Paused</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="draft">Draft</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Venue</label>
                <input
                  required
                  value={editing.venue || ""}
                  onChange={(e) => setEditing({ ...editing, venue: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">County</label>
                <input
                  value={editing.county || "Nairobi"}
                  onChange={(e) => setEditing({ ...editing, county: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Start Date &amp; Time</label>
                <input
                  type="datetime-local"
                  required
                  value={editing.starts_at || ""}
                  onChange={(e) => setEditing({ ...editing, starts_at: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">End Date &amp; Time (optional)</label>
                <input
                  type="datetime-local"
                  value={editing.ends_at || ""}
                  onChange={(e) => setEditing({ ...editing, ends_at: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Promo Level (0=None, 1=Boost, 2=Spotlight, 3=Takeover)
                </label>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={editing.promo_level ?? 0}
                  onChange={(e) =>
                    setEditing({ ...editing, promo_level: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Poster Image URL or Upload
                </label>
                <div className="flex gap-2">
                  <input
                    value={editing.poster_url || ""}
                    onChange={(e) => setEditing({ ...editing, poster_url: e.target.value })}
                    placeholder="https://..."
                  />
                  <label className="btn ghost text-xs whitespace-nowrap cursor-pointer">
                    {uploading ? "…" : "Upload"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePosterUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Promotional Video URL (optional)
                </label>
                <input
                  type="url"
                  value={editing.promo_video_url || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, promo_video_url: e.target.value })
                  }
                  placeholder="Promotional Video URL (optional)"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Custom Event Background Video (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={editing.background_video_url || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, background_video_url: e.target.value })
                    }
                    placeholder="Video URL (optional)"
                  />
                  <label className="btn ghost text-xs whitespace-nowrap cursor-pointer">
                    {uploadingBgVideo ? "…" : "Upload Video"}
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleBgVideoUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-[var(--mute)] mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editing.description || ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Gate Instructions (shown on digital pass)
                </label>
                <input
                  value={editing.gate_instructions || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, gate_instructions: e.target.value })
                  }
                  placeholder="e.g. Gates open 2 PM • Present QR + National ID"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Event Format</label>
                <select
                  value={editing.event_format || "in_person"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      event_format: e.target.value as "in_person" | "online" | "hybrid",
                    })
                  }
                >
                  <option value="in_person">In-Person Venue</option>
                  <option value="online">Online / Virtual</option>
                  <option value="hybrid">Hybrid (Venue + Stream)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Private Stream URL (online/hybrid passes only)
                </label>
                <input
                  value={editing.stream_url || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, stream_url: e.target.value })
                  }
                  placeholder="https://meet.google.com/... or stream URL"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--mute)] mb-1">Platform Fee Mode</label>
                <select
                  value={editing.fee_mode || "pass_to_buyer"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      fee_mode: e.target.value as "pass_to_buyer" | "absorb",
                    })
                  }
                >
                  <option value="pass_to_buyer">Buyer Pays Service Fee</option>
                  <option value="absorb">Organizer Absorbs Fee (0% Buyer Fee)</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="admin-org-verified"
                  type="checkbox"
                  checked={Boolean(editing.organizer_verified)}
                  onChange={(e) =>
                    setEditing({ ...editing, organizer_verified: e.target.checked })
                  }
                  className="!w-4 !h-4"
                />
                <label htmlFor="admin-org-verified" className="text-xs text-[var(--ink)] cursor-pointer">
                  Verified Organizer Badge
                </label>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-[var(--mute)] mb-1">
                  Event Highlights (comma-separated)
                </label>
                <input
                  value={(editing.highlights || []).join(", ")}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      highlights: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="e.g. Live Band, Food Court, Free Parking, Cashless Bar"
                />
              </div>
              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-[var(--mute)]">
                    Event-Specific FAQs (optional)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        faqs: [...(editing.faqs || []), { question: "", answer: "" }],
                      })
                    }
                    className="btn ghost text-[11px] !py-1 !px-2.5"
                  >
                    + Add FAQ
                  </button>
                </div>
                {(editing.faqs || []).map((faq, fIdx) => (
                  <div key={fIdx} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center">
                    <input
                      placeholder="Question"
                      value={faq.question}
                      onChange={(e) => {
                        const next = [...(editing.faqs || [])];
                        next[fIdx] = { ...faq, question: e.target.value };
                        setEditing({ ...editing, faqs: next });
                      }}
                      className="sm:col-span-2 !py-1.5 !text-xs"
                    />
                    <input
                      placeholder="Answer"
                      value={faq.answer}
                      onChange={(e) => {
                        const next = [...(editing.faqs || [])];
                        next[fIdx] = { ...faq, answer: e.target.value };
                        setEditing({ ...editing, faqs: next });
                      }}
                      className="sm:col-span-2 !py-1.5 !text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          faqs: (editing.faqs || []).filter((_, i) => i !== fIdx),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-red-950/60 text-red-300 border border-red-500/30 text-xs cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Ticket Tiers Editor */}
            <div className="pt-4 border-t border-[var(--line)] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold">Ticket Tiers</h4>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      tiers: [
                        ...editing.tiers,
                        { name: "VIP", price_kes: 5000, capacity: 100, perks: [] },
                      ],
                    })
                  }
                  className="btn ghost text-xs !py-1 !px-3"
                >
                  + Add Tier
                </button>
              </div>
              {editing.tiers.map((tier, idx) => (
                <div
                  key={tier.id || idx}
                  className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
                >
                  <div>
                    <label className="block text-[10px] text-[var(--mute)] mb-1">Tier Name</label>
                    <input
                      required
                      value={tier.name}
                      onChange={(e) => {
                        const next = [...editing.tiers];
                        next[idx] = { ...tier, name: e.target.value };
                        setEditing({ ...editing, tiers: next });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--mute)] mb-1">Price (KES)</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={tier.price_kes}
                      onChange={(e) => {
                        const next = [...editing.tiers];
                        next[idx] = { ...tier, price_kes: Number(e.target.value) || 0 };
                        setEditing({ ...editing, tiers: next });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--mute)] mb-1">
                      Capacity {tier.sold ? `(${tier.sold} sold)` : ""}
                    </label>
                    <input
                      type="number"
                      min={Math.max(1, tier.sold || 0)}
                      required
                      value={tier.capacity}
                      onChange={(e) => {
                        const next = [...editing.tiers];
                        next[idx] = { ...tier, capacity: Number(e.target.value) || 1 };
                        setEditing({ ...editing, tiers: next });
                      }}
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      placeholder="Perks (comma-separated)"
                      value={(tier.perks || []).join(", ")}
                      onChange={(e) => {
                        const next = [...editing.tiers];
                        next[idx] = {
                          ...tier,
                          perks: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        setEditing({ ...editing, tiers: next });
                      }}
                    />
                    {editing.tiers.length > 1 && !(tier.sold && tier.sold > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (tier.id) setDeleteTierIds((d) => [...d, tier.id!]);
                          setEditing({
                            ...editing,
                            tiers: editing.tiers.filter((_, i) => i !== idx),
                          });
                        }}
                        className="px-2.5 rounded-lg bg-red-950/60 text-red-300 border border-red-500/30 text-xs cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="sm:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--line)]/50">
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">Tier Type</label>
                      <select
                        value={tier.tier_type || "general"}
                        onChange={(e) => {
                          const next = [...editing.tiers];
                          next[idx] = { ...tier, tier_type: e.target.value };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      >
                        <option value="general">General</option>
                        <option value="vip">VIP</option>
                        <option value="early_bird">Early Bird</option>
                        <option value="group">Group Bundle</option>
                        <option value="multi_day">Multi-Day</option>
                        <option value="reserved_seat">Reserved Seat</option>
                        <option value="transport">Transport</option>
                        <option value="online">Online</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">Max Scans / Day</label>
                      <input
                        type="number"
                        min={1}
                        value={tier.max_scans || 1}
                        onChange={(e) => {
                          const next = [...editing.tiers];
                          next[idx] = { ...tier, max_scans: Number(e.target.value) || 1 };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">Early-Bird Ends</label>
                      <input
                        type="datetime-local"
                        value={
                          tier.sales_end
                            ? toKenyanDateTimeLocal(tier.sales_end)
                            : ""
                        }
                        onChange={(e) => {
                          const next = [...editing.tiers];
                          next[idx] = {
                            ...tier,
                            sales_end: e.target.value
                              ? fromKenyanDateTimeLocal(e.target.value)
                              : null,
                          };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">Group % (5+ qty)</label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        placeholder="0"
                        value={tier.group_discount_pct || 0}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(80, Number(e.target.value) || 0));
                          const next = [...editing.tiers];
                          next[idx] = {
                            ...tier,
                            group_discount_pct: val,
                            group_discount_min_qty: val > 0 ? tier.group_discount_min_qty || 5 : null,
                          };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">
                        Anchor / Gate Price (optional)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="Anchor Price (optional)"
                        value={tier.compare_at_price_kes || ""}
                        onChange={(e) => {
                          const next = [...editing.tiers];
                          next[idx] = {
                            ...tier,
                            compare_at_price_kes: e.target.value ? Number(e.target.value) : null,
                          };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--mute)] mb-1">
                        Tier Badge (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        placeholder="Tier Badge (optional)"
                        value={tier.badge_text || ""}
                        onChange={(e) => {
                          const next = [...editing.tiers];
                          next[idx] = { ...tier, badge_text: e.target.value };
                          setEditing({ ...editing, tiers: next });
                        }}
                        className="!py-1.5 !text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="btn ghost text-sm"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn text-sm font-bold">
                {saving ? "Saving…" : "Save Event"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
