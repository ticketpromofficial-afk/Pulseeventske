"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Sparkles, X, ChevronLeft, ChevronRight } from "lucide-react";
import EventCard, {
  readSavedEventIds,
  toggleSavedEventId,
} from "./EventCard";
import {
  EVENT_CATEGORIES,
  FALLBACK_SEED_EVENTS,
  filterEndedEvents,
  KENYAN_COUNTIES,
  matchesDateWindow,
  type DateWindow,
  type PublicEvent,
} from "@/lib/events-data";

const CATEGORIES = ["All", ...Object.keys(EVENT_CATEGORIES)];
const EVENTS_PER_PAGE = 10;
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
  dataSource,
}: {
  initialEvents?: PublicEvent[];
  dataSource?: "supabase" | "memory";
}) {
  const [activeCat, setActiveCat] = useState("All");
  const [county, setCounty] = useState<string>("All Counties");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [quickFilter, setQuickFilter] = useState<"none" | "under1500" | "free" | "saved">("none");
  const [search, setSearch] = useState("");
  const [aiSearching, setAiSearching] = useState(false);
  const [aiMatchOrder, setAiMatchOrder] = useState<string[] | null>(null);
  const [aiMatchReasons, setAiMatchReasons] = useState<Record<string, string>>({});
  const [aiSummary, setAiSummary] = useState<string>("");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const sectionRef = useRef<HTMLElement>(null);
  const [events, setEvents] = useState<PublicEvent[]>(
    dataSource === "supabase"
      ? initialEvents ?? []
      : initialEvents && initialEvents.length > 0
      ? initialEvents
      : filterEndedEvents(FALLBACK_SEED_EVENTS)
  );
  const [loading, setLoading] = useState(
    dataSource !== "supabase" && !(initialEvents && initialEvents.length > 0)
  );

  useEffect(() => {
    setSavedIds(readSavedEventIds());
    if (typeof window !== "undefined") {
      const p = Number(new URLSearchParams(window.location.search).get("page") || 1);
      if (Number.isFinite(p) && p >= 1) {
        setPage(Math.floor(p));
      }
    }
    if (dataSource === "supabase" || (initialEvents && initialEvents.length > 0)) return;
    fetch("/api/events")
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.events)) {
          setEvents(data.events);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [initialEvents, dataSource]);

  const handleToggleSave = (eventId: string) => {
    setSavedIds(toggleSavedEventId(eventId));
  };

  const clearAiSearch = () => {
    setAiMatchOrder(null);
    setAiMatchReasons({});
    setAiSummary("");
  };

  const runAiDiscover = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? search).trim();
    if (q.length < 2) {
      clearAiSearch();
      return;
    }
    setAiSearching(true);
    try {
      const payloadEvents = events.map((e) => {
        const prices = (e.tiers || []).map((t) => Number(t.p || 0));
        return {
          id: e.id,
          slug: e.slug,
          title: e.title,
          category: e.cat,
          description: e.desc,
          venue: e.venue,
          county: e.county,
          starts_at: e.startsAt,
          event_format: e.eventFormat,
          min_price_kes: prices.length > 0 ? Math.min(...prices) : 0,
          remaining_tickets: (e.tiers || []).reduce((s, t) => s + Number(t.l || 0), 0),
          featured: Boolean(e.featuredOverride || e.promo > 0),
        };
      });
      const res = await fetch("/api/ai/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, events: payloadEvents }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const matches = Array.isArray(data.matches) ? data.matches : [];
        setAiMatchOrder(matches.map((m: { eventId: string }) => m.eventId));
        const reasonMap: Record<string, string> = {};
        for (const m of matches) {
          if (m.eventId && m.reason) reasonMap[m.eventId] = m.reason;
        }
        setAiMatchReasons(reasonMap);
        setAiSummary(data.summary || "");
      }
    } catch {
      // Fallback smoothly to keyword filter
    } finally {
      setAiSearching(false);
    }
  };

  const filtered = useMemo(() => {
    if (aiMatchOrder !== null) {
      const rank = new Map(aiMatchOrder.map((id, idx) => [id, idx]));
      return events
        .filter((e) => rank.has(e.id))
        .sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
    }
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
  }, [events, activeCat, county, dateWindow, search, sortMode, quickFilter, savedIds, aiMatchOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / EVENTS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginatedEvents = useMemo(() => {
    const start = (safePage - 1) * EVENTS_PER_PAGE;
    return filtered.slice(start, start + EVENTS_PER_PAGE);
  }, [filtered, safePage]);

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (clamped <= 1) {
        url.searchParams.delete("page");
      } else {
        url.searchParams.set("page", String(clamped));
      }
      window.history.replaceState({}, "", url.toString());
    }
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setPage(1);
  }, [activeCat, county, dateWindow, search, sortMode, quickFilter, aiMatchOrder]);

  return (
    <section ref={sectionRef} id="events" className="section">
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
        <div className="relative flex items-center gap-1.5">
          <input
            type="search"
            placeholder="Try: Westlands party under 2000…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (aiMatchOrder !== null) clearAiSearch();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                runAiDiscover();
              }
            }}
            className="flex-1 !pr-20"
          />
          <button
            type="button"
            onClick={() => runAiDiscover()}
            disabled={aiSearching || search.trim().length < 2}
            className="absolute right-1.5 kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[11px]"
            title="Search naturally with AI (city, vibe, budget, weekend)"
          >
            <Sparkles className="w-3 h-3" />
            {aiSearching ? "…" : "AI"}
          </button>
        </div>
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
            aria-pressed={quickFilter === qf.id}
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

      {aiSummary && (
        <div className="max-w-4xl mx-auto mb-6 px-4 py-2.5 rounded-xl bg-[var(--card)] border border-[var(--line)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--ink)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--b)] shrink-0" />
            <span>{aiSummary}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearAiSearch();
              setSearch("");
            }}
            className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[11px] shrink-0"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="panel p-8 text-center text-sm text-[var(--mute)]">
          Loading live events…
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6 items-start">
          {paginatedEvents.map((ev) => (
            <div key={ev.id} className="space-y-1.5">
              {aiMatchReasons[ev.id] && (
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--b)] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                  <Sparkles className="w-3 h-3" /> {aiMatchReasons[ev.id]}
                </div>
              )}
              <EventCard
                event={ev}
                savedIds={savedIds}
                onToggleSave={handleToggleSave}
              />
            </div>
          ))}
        </div>
      )}

      {!loading && filtered.length > EVENTS_PER_PAGE && (
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-[var(--line)]">
          <div className="text-xs font-medium text-[var(--mute)]">
            Showing {(safePage - 1) * EVENTS_PER_PAGE + 1}–
            {Math.min(safePage * EVENTS_PER_PAGE, filtered.length)} of{" "}
            {filtered.length} events
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => goToPage(safePage - 1)}
              className="btn-secondary pulse-pagination-btn !min-h-[38px] !py-1.5 !px-3.5 text-xs"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
              <button
                key={pNum}
                type="button"
                aria-current={pNum === safePage ? "page" : undefined}
                onClick={() => goToPage(pNum)}
                className={`btn pulse-pagination-btn !min-h-[38px] !min-w-[38px] !py-1.5 !px-3 text-xs ${
                  pNum === safePage ? "kenya-flag-selected ring-2 ring-white/40" : "opacity-85"
                }`}
              >
                {pNum}
              </button>
            ))}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(safePage + 1)}
              className="btn-primary pulse-pagination-btn !min-h-[38px] !py-1.5 !px-3.5 text-xs"
            >
              Next Page
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="card p-8 text-center text-[var(--mute)] mt-10 max-w-md mx-auto">
          {events.length === 0
            ? "No upcoming events published yet. Check back soon or list your event."
            : "Nothing under this filter right now. Try another county, date, or category."}
        </div>
      )}
    </section>
  );
}
