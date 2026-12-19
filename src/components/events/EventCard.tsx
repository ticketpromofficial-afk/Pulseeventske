"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { MapPin, Calendar, ArrowUpRight, Bookmark, Flame } from "lucide-react";
import type { PublicEvent } from "@/lib/events-data";
import { formatKES } from "@/lib/format";
import { sanitizeUrl } from "@/lib/sanitize";
import { computeTierUrgency } from "@/lib/ticket-engine";

interface EventCardProps {
  event: PublicEvent;
  savedIds?: string[];
  onToggleSave?: (eventId: string) => void;
}

const SAVED_STORAGE_KEY = "pulse_saved_events";

export function readSavedEventIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleSavedEventId(eventId: string): string[] {
  const current = readSavedEventIds();
  const next = current.includes(eventId)
    ? current.filter((id) => id !== eventId)
    : [...current, eventId];
  try {
    localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export default function EventCard({ event, savedIds, onToggleSave }: EventCardProps) {
  const [localSaved, setLocalSaved] = useState(false);

  useEffect(() => {
    if (savedIds) {
      setLocalSaved(savedIds.includes(event.id));
    } else {
      setLocalSaved(readSavedEventIds().includes(event.id));
    }
  }, [savedIds, event.id]);

  const safePoster = sanitizeUrl(event.posterUrl);
  const tiers = event.tiers || [];
  const minTier =
    tiers.length > 0
      ? tiers.reduce((best, t) => (t.p < best.p ? t : best), tiers[0])
      : null;
  const minPrice = minTier ? minTier.p : 0;
  const isExternalRegistration = Boolean(event.externalRegistrationUrl);
  const totalRemaining = tiers.reduce((s, t) => s + Math.max(0, t.l || 0), 0);
  const totalCapacity = tiers.reduce((s, t) => s + Math.max(0, t.capacity || 0), 0);
  const totalSold = tiers.reduce((s, t) => s + Math.max(0, t.sold || 0), 0);
  const overallUrgency = computeTierUrgency({
    remaining: totalRemaining,
    capacity: totalCapacity,
    sold: totalSold,
  });
  const hasGroupDeal = tiers.some(
    (t) => (t.groupDiscountMinQty || 0) >= 2 && (t.groupDiscountPct || 0) > 0
  );

  const urgencyTag = isExternalRegistration
    ? null
    : overallUrgency.isSoldOut
    ? "Waitlist Open"
    : overallUrgency.isLowStock
    ? `Only ${overallUrgency.remaining} left`
    : overallUrgency.isFillingFast
    ? "Selling Fast"
    : hasGroupDeal
    ? "Squad Deals"
    : null;

  const handleSaveClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onToggleSave) {
      onToggleSave(event.id);
    } else {
      const next = toggleSavedEventId(event.id);
      setLocalSaved(next.includes(event.id));
    }
  };

  return (
    <article className="card group relative flex flex-col h-full overflow-hidden hover:border-[var(--ink)]/40 transition-all duration-200">
      <div className="kenya-ribbon" />
      {safePoster ? (
        <div className="relative overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={safePoster}
            alt={event.title}
            loading="lazy"
            decoding="async"
            className="w-full h-auto block"
          />
          <button
            type="button"
            onClick={handleSaveClick}
            aria-pressed={localSaved}
            aria-label={localSaved ? "Remove saved event" : "Save event"}
            className={`absolute top-3 right-3 z-[4] w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-sm cursor-pointer transition ${
              localSaved
                ? "kenya-flag-selected border-white/40 text-white"
                : "bg-black/55 border-white/25 text-white hover:bg-black/80"
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${localSaved ? "fill-current" : ""}`} />
          </button>

          <span className="absolute bottom-3 left-3 z-[3] px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/65 backdrop-blur-sm border border-white/20 text-white">
            {event.cat}
          </span>
          <div className="absolute bottom-3 right-3 z-[3] flex items-center gap-1.5">
            {urgencyTag && (
              <span className="inline-flex items-center gap-1 bg-[#c8102e] text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm">
                <Flame className="w-3 h-3" />
                {urgencyTag}
              </span>
            )}
            {event.promo > 0 && (
              <span className="bg-white text-[#0b0d0c] text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm">
                {event.promo >= 2 ? "Featured" : "Boosted"}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="h-56 sm:h-60 relative overflow-hidden flex items-end justify-between p-4 kenya-flag-cover">
          <button
            type="button"
            onClick={handleSaveClick}
            aria-pressed={localSaved}
            aria-label={localSaved ? "Remove saved event" : "Save event"}
            className={`absolute top-3 right-3 z-[4] w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-sm cursor-pointer transition ${
              localSaved
                ? "kenya-flag-selected border-white/40 text-white"
                : "bg-black/55 border-white/25 text-white hover:bg-black/80"
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${localSaved ? "fill-current" : ""}`} />
          </button>

          <span className="relative z-[3] px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/65 backdrop-blur-sm border border-white/20 text-white">
            {event.cat}
          </span>
          <div className="relative z-[3] flex items-center gap-1.5">
            {urgencyTag && (
              <span className="inline-flex items-center gap-1 bg-[#c8102e] text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm">
                <Flame className="w-3 h-3" />
                {urgencyTag}
              </span>
            )}
            {event.promo > 0 && (
              <span className="bg-white text-[#0b0d0c] text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm">
                {event.promo >= 2 ? "Featured" : "Boosted"}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="p-5 flex flex-col flex-grow gap-2.5">
        <h3
          className="text-lg font-bold text-[var(--ink)] leading-snug group-hover:text-[var(--a)] transition-colors"
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
        >
          {event.title}
        </h3>
        <p className="text-sm text-[var(--mute)] line-clamp-2 leading-relaxed">
          {event.desc}
        </p>

        {(event.recentBookingsCount || 0) > 0 && (
          <div className="text-[11px] font-semibold text-[var(--b)] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" />
            {event.recentBookingsCount} passes booked in last 48h
          </div>
        )}

        <div className="flex items-end justify-between mt-auto pt-3 border-t border-[var(--line)]">
          <div className="text-xs text-[var(--mute)] space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 truncate max-w-[180px]">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--a)]" />
              <span className="truncate">{event.venue}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 shrink-0 text-[var(--b)]" />
              <span>{event.date}</span>
            </div>
          </div>
          <div className="text-right">
            <span className="text-sm font-extrabold text-[var(--ink)] whitespace-nowrap">
              {isExternalRegistration
                ? "External registration"
                : minPrice > 0
                ? `From ${formatKES(minPrice)}`
                : "Free"}
            </span>
          </div>
        </div>

        <Link
          href={`/events/${event.slug || event.id}`}
          className="btn-primary text-xs mt-2 w-full justify-center"
        >
          <span>
            {isExternalRegistration
              ? "Register"
              : overallUrgency.isSoldOut
              ? "Join Waitlist"
              : "Get Tickets"}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </article>
  );
}
