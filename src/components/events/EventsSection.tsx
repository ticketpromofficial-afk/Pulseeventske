"use client";

import { useState, useEffect, useMemo } from "react";
import EventCard from "./EventCard";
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

export default function EventsSection({
  initialEvents,
}: {
  initialEvents?: PublicEvent[];
}) {
  const [activeCat, setActiveCat] = useState("All");
  const [county, setCounty] = useState<string>("All Counties");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [search, setSearch] = useState("");
  const [events, setEvents] = useState<PublicEvent[]>(
    initialEvents && initialEvents.length > 0
      ? initialEvents
      : FALLBACK_SEED_EVENTS
  );
  const [loading, setLoading] = useState(
    !(initialEvents && initialEvents.length > 0)
  );

  useEffect(() => {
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
        return matchCat && matchCounty && matchDate && matchSearch;
      })
      .sort((a, b) => b.promo - a.promo);
  }, [events, activeCat, county, dateWindow, search]);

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

      {/* Search + County + Date Filters */}
      <div className="max-w-3xl mx-auto mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <EventCard key={ev.id} event={ev} />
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
