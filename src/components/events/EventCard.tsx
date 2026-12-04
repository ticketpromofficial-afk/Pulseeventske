import Link from "next/link";
import { MapPin, Calendar, ArrowUpRight } from "lucide-react";
import type { PublicEvent } from "@/lib/events-data";
import { formatKES } from "@/lib/format";
import { sanitizeUrl } from "@/lib/sanitize";

interface EventCardProps {
  event: PublicEvent;
}

export default function EventCard({ event }: EventCardProps) {
  const safePoster = sanitizeUrl(event.posterUrl);
  const minPrice =
    event.tiers && event.tiers.length > 0
      ? Math.min(...event.tiers.map((t) => t.p))
      : 0;

  return (
    <article className="card group relative flex flex-col h-full overflow-hidden hover:border-[var(--ink)]/40 transition-all duration-200">
      <div className="kenya-ribbon" />
      <div
        className={`h-44 sm:h-48 relative overflow-hidden flex items-end justify-between p-4${
          safePoster ? "" : " kenya-flag-cover"
        }`}
        style={
          safePoster
            ? {
                backgroundImage: `linear-gradient(to top, rgba(11,13,12,0.86) 0%, rgba(11,13,12,0.25) 60%, transparent 100%), linear-gradient(135deg, rgba(11,13,12,0.52) 0%, rgba(200,16,46,0.28) 50%, rgba(0,107,63,0.34) 100%), url(${safePoster})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/60 backdrop-blur-sm border border-white/20 text-white">
          {event.cat}
        </span>
        {event.promo > 0 && (
          <span className="bg-white text-[#0b0d0c] text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm">
            {event.promo >= 2 ? "Featured" : "Boosted"}
          </span>
        )}
      </div>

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
          <span className="text-sm font-extrabold text-[var(--ink)] whitespace-nowrap">
            {minPrice > 0 ? `From ${formatKES(minPrice)}` : "Free"}
          </span>
        </div>

        <Link
          href={`/events/${event.slug || event.id}`}
          className="btn-primary text-xs mt-2 w-full justify-center"
        >
          <span>Get Tickets</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </article>
  );
}
