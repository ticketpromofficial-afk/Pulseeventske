"use client";

import { useState, useEffect, useMemo } from "react";
import EventCard, {
  readSavedEventIds,
  toggleSavedEventId,
} from "./EventCard";
import {
  EVENT_CATEGORIES,
  FALLBACK_SEED_EVENTS,
  KENYAN_COUNTIES,
  matchesDateWindow,
  type DateWindow,
  type PublicEvent,
} from "@/lib/events-data";

const CATEGORIES = ["All", ...Object.keys(EVENT_CATEGORIES)];
const DATE_WINDOWS: { id: DateWindow; label: string }[] = [
  { id: "all", label: "Any Date" },
  { id: "today", label: "Today" },
  { id: "weekend", label: "This Weekend" },
  { id: "month", label: "This Month" },
];

type SortMode = "featured" | "soonest" | "lowest_price" | "selling_fast";

const getMinPrice = (ev: PublicEvent) =>
  ev.tiers && ev.tiers.length > 0 ? Math.min(...ev.tiers.map((t) => t.p)) : 0;

export default function EventsSection({
  initialEvents,
}: {
  initialEvents?: PublicEvent[];
}) {
  const [activeCat, setActiveCat] = useState("All");
  const [county, setCounty] = useState<string>("All Counties");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [quickFilter, setQuickFilter] = useState<"none" | "under1500" | "free" | "saved">("none");
  const [search, setSearch] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [events, setEvents] = useState<PublicEvent[]>(
    initialEvents && initialEvents.length > 0
      ? initialEvents
      : FALLBACK_SEED_EVENTS
  );
  const [loading, setLoading] = useState(
    !(initialEvents && initialEvents.length > 0)
  );

  useEffect(() => {
    setSavedIds(readSavedEventIds());
    if (initialEvents && initialEvents.length > 0) return;
    fetch("/api/events")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.events)) {
          setEvents(data.events);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [initialEvents]);

  const handleToggleSave = (eventId: string) => {
    setSavedIds(toggleSavedEventId(eventId));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events
      .filter((e) => {
        const matchCat =
          activeCat === "All" || e.cat.toLowerCase() === activeCat.toLowerCase();
        const matchCounty =
          county === "All Counties" ||
          (e.county || "").toLowerCase().includes(county.toLowerCase()) ||
          e.venue.toLowerCase().includes(county.toLowerCase());
        const matchDate = matchesDateWindow(e.startsAt, dateWindow);
        const matchSearch =
          !q ||
          e.title.toLowerCase().includes(q) ||
          e.venue.toLowerCase().includes(q) ||
          e.desc.toLowerCase().includes(q);
        const minP = getMinPrice(e);
        const matchQuick =
          quickFilter === "none"
            ? true
            : quickFilter === "under1500"
            ? minP > 0 && minP <= 1500
            : quickFilter === "free"
            ? minP === 0
            : savedIds.includes(e.id);
        return matchCat && matchCounty && matchDate && matchSearch && matchQuick;
      })
      .sort((a, b) => {
        if (sortMode === "lowest_price") {
          return getMinPrice(a) - getMinPrice(b);
        }
        if (sortMode === "soonest") {
          return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
        }
        if (sortMode === "selling_fast") {
          const scoreA = (a.recentBookingsCount || 0) + a.promo * 10;
          const scoreB = (b.recentBookingsCount || 0) + b.promo * 10;
          return scoreB - scoreA;
        }
        return b.promo - a.promo;
      });
  }, [events, activeCat, county, dateWindow, search, sortMode, quickFilter, savedIds]);

  return (
    <section id="events" className="section">
      <h2
        className="text-3xl md:text-4xl font-extrabold text-center mb-2"
        style={{ fontFamily: "'JetBrains Mono', monospace" }}
      >
        What’s popping across Kenya
      </h2>
      <p className="text-center text-[var(--mute)] mb-6 max-w-lg mx-auto text-sm sm:text-base">
        Find gigs, tech summits, comedy nights, and coastal raves across Kenya and reserve your place in seconds.
      </p>

      {/* Search + County + Date + Sort Filters */}
      <div className="max-w-4xl mx-auto mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="search"
          placeholder="Search artists, venues, or towns…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={county} onChange={(e) => setCounty(e.target.value)}>
          {KENYAN_COUNTIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={dateWindow}
          onChange={(e) => setDateWindow(e.target.value as DateWindow)}
        >
          {DATE_WINDOWS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          aria-label="Sort events"
        >
          <option value="featured">Sort: Featured</option>
          <option value="selling_fast">Sort: Selling Fast</option>
          <option value="soonest">Sort: Soonest Date</option>
          <option value="lowest_price">Sort: Lowest Price</option>
        </select>
      </div>

      {/* High-Intent Quick Chips */}
      <div className="flex flex-wrap justify-center gap-2 mb-5 px-2">
        {(
          [
            { id: "none", label: "All Passes" },
            { id: "under1500", label: "Under KES 1,500" },
            { id: "free", label: "Free Entry" },
            { id: "saved", label: `Saved (${savedIds.length})` },
          ] as const
        ).map((qf) => (
          <button
            key={qf.id}
            type="button"
            onClick={() => setQuickFilter(qf.id)}
            className={`chip !text-xs !py-1 !px-3 ${
              quickFilter === qf.id ? "on" : ""
            }`}
          >
            {qf.label}
          </button>
        ))}
      </div>

      <div
        className="flex flex-wrap justify-center gap-2 sm:gap-3 mb-8 sm:mb-10 px-2"
        role="group"
        aria-label="Filter events by category"
      >
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            className={`chip ${activeCat === cat ? "on" : ""}`}
            onClick={() => setActiveCat(cat)}
            aria-pressed={activeCat === cat}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="panel p-8 text-center text-sm text-[var(--mute)]">
          Loading live events…
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
          {filtered.map((ev) => (
            <EventCard
              key={ev.id}
              event={ev}
              savedIds={savedIds}
              onToggleSave={handleToggleSave}
            />
          ))}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="card p-8 text-center text-[var(--mute)] mt-10 max-w-md mx-auto">
          Nothing under this filter right now. Try another county, date, or category.
        </div>
      )}
    </section>
  );
}
