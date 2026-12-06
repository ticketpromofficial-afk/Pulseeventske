import type { Metadata } from "next";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import EventsSection from "@/components/events/EventsSection";
import { getPublishedEvents } from "@/lib/events-data";
import { getSiteBaseUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const baseUrl = getSiteBaseUrl();

export const metadata: Metadata = {
  title: "Upcoming Events in Kenya — Concerts, Festivals & Tech",
  description:
    "Browse 30+ live concerts, festivals, comedy, sports & tech events in Nairobi, Mombasa, Kisumu & Nakuru. Instant M-Pesa QR passes.",
  alternates: {
    canonical: "/events",
  },
  openGraph: {
    title: "Upcoming Events in Kenya — Concerts, Festivals & Tech | TicketProm",
    description:
      "Explore upcoming concerts, festivals, conferences, and nightlife across Kenya with instant M-Pesa QR passes.",
    url: `${baseUrl}/events`,
    type: "website",
    locale: "en_KE",
    siteName: "TicketProm",
    images: [`${baseUrl}/opengraph-image`],
  },
};

export default async function EventsPage() {
  const { events, source } = await getPublishedEvents().catch(() => ({
    events: [],
    source: "memory" as const,
  }));

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Upcoming Events in Kenya | TicketProm",
    url: `${baseUrl}/events`,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: events.slice(0, 30).map((ev, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${baseUrl}/events/${ev.slug || ev.id}`,
        name: ev.title,
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }}
      />
      <Navbar />
      <main className="pt-24 bg-[var(--bg)] text-[var(--ink)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-2">
          <BackButton fallbackHref="/" label="Back to home" />
        </div>
        <EventsSection initialEvents={events} dataSource={source} />
      </main>
      <Footer />
    </>
  );
}
