import { preload } from "react-dom";
import PulseExactApp from "@/components/PulseExactApp";
import { getSiteCms } from "@/lib/cms";
import { getPublishedEvents } from "@/lib/events-data";
import { sanitizeUrl } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [cms, { events, source }] = await Promise.all([
    getSiteCms(),
    getPublishedEvents().catch(() => ({ events: [], source: "memory" as const })),
  ]);

  // Preload top above-the-fold posters in the initial HTML head for instant display
  const topPosterUrls = [...events]
    .sort((a, b) => b.promo - a.promo)
    .map((ev) => sanitizeUrl(ev.posterUrl))
    .filter((u): u is string => Boolean(u))
    .filter((u, idx, arr) => arr.indexOf(u) === idx)
    .slice(0, 4);

  for (const posterHref of topPosterUrls) {
    preload(posterHref, { as: "image", fetchPriority: "high" });
  }

  return <PulseExactApp cms={cms} initialEvents={events} dataSource={source} />;
}
