import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { preload } from "react-dom";
import { MapPin, Calendar, Share2 } from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import EventCheckoutClient from "@/components/events/EventCheckoutClient";
import CinematicEventBackdrop from "@/components/events/CinematicEventBackdrop";
import PromoVideoModalButton from "@/components/events/PromoVideoModalButton";
import { getPublishedEventByIdOrSlug, isEventEnded } from "@/lib/events-data";
import { parsePromoVideoUrl } from "@/lib/promo-video";
import { getSiteCms } from "@/lib/cms";
import { formatKES } from "@/lib/format";
import { sanitizeUrl, formatKenyanDateTime } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = await getPublishedEventByIdOrSlug(id);
  if (!event) return { title: "Event Not Found" };

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/+$/, "");

  const canonicalUrl = `${baseUrl}/events/${event.slug || event.id}`;
  const ogImageUrl =
    sanitizeUrl(event.posterUrl) ||
    `${baseUrl}/events/${encodeURIComponent(event.slug || event.id)}/opengraph-image`;

  const minPrice =
    event.tiers.length > 0 ? Math.min(...event.tiers.map((t) => t.p)) : 0;
  const priceTag = event.externalRegistrationUrl
    ? "External registration"
    : minPrice > 0
    ? `From ${formatKES(minPrice)}`
    : "Free Entry";
  const locationPart = event.county ? `${event.date}, ${event.county}` : event.date;
  const seoTitle = `${event.title} • ${locationPart} • ${priceTag}`;
  const seoDescription = `${event.date} at ${event.venue}. ${
    event.externalRegistrationUrl
      ? "Register with the event organizer."
      : `Passes ${minPrice > 0 ? `from ${formatKES(minPrice)}` : "free RSVP"} via M-Pesa with instant QR entry.`
  } ${event.desc}`.slice(0, 158);

  return {
    title: seoTitle,
    description: seoDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${seoTitle} | TicketProm`,
      description: seoDescription,
      type: "website",
      locale: "en_KE",
      url: canonicalUrl,
      siteName: "TicketProm",
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: event.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${seoTitle} | TicketProm`,
      description: seoDescription,
      images: [ogImageUrl],
    },
  };
}

export default async function EventDetailPage({ params }: Props) {
  const { id } = await params;
  const [event, cms] = await Promise.all([
    getPublishedEventByIdOrSlug(id),
    getSiteCms(),
  ]);

  if (!event) {
    notFound();
  }

  const safePoster = sanitizeUrl(event.posterUrl);
  if (safePoster) {
    preload(safePoster, { as: "image", fetchPriority: "high" });
  }
  const prices = event.tiers.map((t) => t.p);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/+$/, "");
  const eventPageUrl = `${baseUrl}/events/${event.slug || event.id}`;
  const eventImageUrl =
    safePoster ||
    `${baseUrl}/events/${encodeURIComponent(event.slug || event.id)}/opengraph-image`;

  const attendanceMode =
    event.eventFormat === "online"
      ? "https://schema.org/OnlineEventAttendanceMode"
      : event.eventFormat === "hybrid"
      ? "https://schema.org/MixedEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode";

  const eventLocation =
    event.eventFormat === "online"
      ? {
          "@type": "VirtualLocation",
          url: eventPageUrl,
        }
      : event.eventFormat === "hybrid"
      ? [
          {
            "@type": "Place",
            name: event.venue,
            address: {
              "@type": "PostalAddress",
              addressLocality: event.county || "Nairobi",
              addressCountry: "KE",
            },
          },
          {
            "@type": "VirtualLocation",
            url: eventPageUrl,
          },
        ]
      : {
          "@type": "Place",
          name: event.venue,
          address: {
            "@type": "PostalAddress",
            addressLocality: event.county || "Nairobi",
            addressCountry: "KE",
          },
        };

  const shareText = encodeURIComponent(
    `Check out ${event.title} (${event.date} at ${event.venue}) on TicketProm: ${eventPageUrl}`
  );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${event.venue}, ${event.county || "Kenya"}`
  )}`;

  const faqs =
    event.faqs && event.faqs.length > 0 ? event.faqs : cms.faqs;
  const promoVideo =
    parsePromoVideoUrl(event.promoVideoUrl) ||
    parsePromoVideoUrl(event.backgroundVideoUrl);
  const ended = isEventEnded(event);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.desc,
    image: [eventImageUrl],
    startDate: event.startsAt,
    endDate: event.endsAt || event.startsAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: attendanceMode,
    location: eventLocation,
    offers: event.externalRegistrationUrl
      ? {
          "@type": "Offer",
          url: event.externalRegistrationUrl,
          availability: ended
            ? "https://schema.org/SoldOut"
            : "https://schema.org/InStock",
        }
      : event.tiers.length > 1
        ? {
            "@type": "AggregateOffer",
            url: eventPageUrl,
            lowPrice: minPrice,
            highPrice: maxPrice,
            offerCount: event.tiers.length,
            priceCurrency: "KES",
            availability: ended
              ? "https://schema.org/SoldOut"
              : "https://schema.org/InStock",
          }
        : {
            "@type": "Offer",
            url: eventPageUrl,
            price: minPrice,
            priceCurrency: "KES",
            availability: ended
              ? "https://schema.org/SoldOut"
              : "https://schema.org/InStock",
          },
    organizer: {
      "@type": "Organization",
      name: "TicketProm",
      url: baseUrl,
    },
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: baseUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Events",
        item: `${baseUrl}/events`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: event.title,
        item: `${baseUrl}/events/${event.slug || event.id}`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <CinematicEventBackdrop
        category="Conference"
        backgroundVideoUrl={event.backgroundVideoUrl}
      />
      <Navbar />
      <main className="relative z-10 cinematic-event-stage pt-24 pb-16 min-h-screen px-4 sm:px-6 bg-transparent text-[var(--ink)]">
        <div className="max-w-[1040px] mx-auto">
          <div className="mb-6">
            <BackButton
              fallbackHref="/events"
              label="Back to events"
              className="!bg-[var(--surface)]/90 backdrop-blur-md shadow-sm"
            />
          </div>

          {/* Editorial Hero Banner */}
          <div
            className="rounded-2xl sm:rounded-3xl p-6 sm:p-10 md:p-12 mb-10 relative overflow-hidden border border-[var(--line)] shadow-md text-white"
            style={{
              background:
                "linear-gradient(135deg, #1b090c 0%, #0b0d0c 52%, #072214 100%)",
            }}
          >
            <div className="kenya-ribbon absolute top-0 left-0 right-0" />
            <div
              className={
                safePoster
                  ? "grid grid-cols-1 md:grid-cols-[minmax(0,300px)_1fr] gap-6 md:gap-8 items-center"
                  : ""
              }
            >
              {safePoster && (
                <div className="rounded-2xl overflow-hidden border border-white/20 shadow-xl bg-black/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safePoster}
                    alt={event.title}
                    decoding="async"
                    fetchPriority="high"
                    className="w-full h-auto block"
                  />
                </div>
              )}
              <div>
                <div className="flex flex-wrap gap-2 mb-4">
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-black/55 backdrop-blur-sm border border-white/20 text-white">
                    {event.cat}
                  </span>
                  {event.promo > 0 && (
                    <span className="bg-white text-[#0b0d0c] text-xs font-bold px-3 py-1 rounded-full">
                      {event.promo >= 2 ? "Featured" : "Boosted"}
                    </span>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold mb-4 leading-tight text-white">
                  {event.title}
                </h1>

                <div className="flex flex-wrap gap-y-2 gap-x-6 text-sm text-white/85 mb-6">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#e11d38]" />
                    {event.venue}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#16a34a]" />
                    {formatKenyanDateTime(event.startsAt)}
                  </span>
                            <span className="text-white font-semibold">
                              {event.externalRegistrationUrl
                                ? "Register with organizer"
                                : minPrice > 0
                                ? `From ${formatKES(minPrice)}`
                                : "Free Entry"}
                            </span>
                </div>

                <p className="text-sm sm:text-base text-white/85 max-w-2xl leading-relaxed mb-6">
                  {event.desc}
                </p>

                <div className="pt-4 border-t border-white/15 flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <a
                    href={`https://wa.me/?text=${shareText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white no-underline transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share on WhatsApp
                  </a>
                  <a
                    href={`/api/events/${event.slug || event.id}/ics`}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white no-underline transition"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Add to Calendar
                  </a>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white text-[#0b0d0c] hover:bg-white/90 text-xs font-bold no-underline transition shadow-sm"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#c8102e]" />
                    View Venue
                  </a>
                  <PromoVideoModalButton
                    eventTitle={event.title}
                    promoVideo={promoVideo}
                    posterUrl={safePoster}
                    label="Prom Video"
                  />
                </div>
              </div>
            </div>
          </div>

          {event.externalRegistrationUrl ? (
            <section className="card p-6 md:p-8 max-w-lg mx-auto w-full text-center space-y-3">
              <h2 className="text-xl font-bold">Tickets & registration</h2>
              <p className="text-sm text-[var(--mute)]">
                TicketProm lists this event; registration is handled by the organizer.
              </p>
              <a
                href={event.externalRegistrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="kenya-flag-btn inline-flex"
              >
                Check details &amp; register
              </a>
            </section>
          ) : (
            <EventCheckoutClient event={event} salesClosed={ended} />
          )}

          {/* FAQs */}
          <section className="card p-6 sm:p-8 mt-10 mb-10">
            <h2 className="text-xl font-bold mb-4">
              Frequently Asked Questions
            </h2>
            <div className="space-y-4 text-sm text-[var(--mute)]">
              {faqs.map((faq, i) => (
                <div
                  key={faq.question}
                  className={i > 0 ? "pt-3 border-t border-[var(--line)]" : ""}
                >
                  <h3 className="font-semibold text-[var(--ink)] mb-1">
                    {faq.question}
                  </h3>
                  <p>{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
      <Footer initialCms={cms} />
    </>
  );
}
