import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin, Calendar, Share2, Video } from "lucide-react";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import EventCheckoutClient from "@/components/events/EventCheckoutClient";
import CinematicEventBackdrop from "@/components/events/CinematicEventBackdrop";
import { getPublishedEventByIdOrSlug } from "@/lib/events-data";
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
  if (!event) return { title: "Event Not Found | TicketProm" };

  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke";

  const canonicalUrl = `${baseUrl}/events/${event.slug || event.id}`;
  const ogImages = event.posterUrl
    ? [{ url: event.posterUrl, alt: event.title }]
    : undefined;

  return {
    title: `${event.title} Tickets & Info | TicketProm`,
    description: event.desc,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${event.title} | TicketProm`,
      description: event.desc,
      type: "website",
      locale: "en_KE",
      url: canonicalUrl,
      siteName: "TicketProm",
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: `${event.title} | TicketProm`,
      description: event.desc,
      images: event.posterUrl ? [event.posterUrl] : undefined,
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
  const minPrice =
    event.tiers.length > 0 ? Math.min(...event.tiers.map((t) => t.p)) : 0;
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke";

  const shareText = encodeURIComponent(
    `Check out ${event.title} (${event.date} at ${event.venue}) on TicketProm: ${baseUrl}/events/${event.slug || event.id}`
  );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${event.venue}, ${event.county || "Kenya"}`
  )}`;

  const faqs =
    event.faqs && event.faqs.length > 0 ? event.faqs : cms.faqs;
  const promoVideo = parsePromoVideoUrl(event.promoVideoUrl);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.desc,
    startDate: event.startsAt,
    endDate: event.endsAt || event.startsAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: event.venue,
      address: {
        "@type": "PostalAddress",
        addressLocality: event.county || "Nairobi",
        addressCountry: "KE",
      },
    },
    offers: {
      "@type": "Offer",
      url: `${baseUrl}/events/${event.slug || event.id}`,
      price: minPrice,
      priceCurrency: "KES",
      availability: "https://schema.org/InStock",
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
      <CinematicEventBackdrop category={event.cat} />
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
            style={
              safePoster
                ? {
                    backgroundImage: `linear-gradient(to top, rgba(11,13,12,0.92), rgba(11,13,12,0.42)), url(${safePoster})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : {
                    background:
                      "linear-gradient(135deg, #1b090c 0%, #0b0d0c 52%, #072214 100%)",
                  }
            }
          >
            <div className="kenya-ribbon absolute top-0 left-0 right-0" />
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
                {minPrice > 0 ? `From ${formatKES(minPrice)}` : "Free Entry"}
              </span>
            </div>

            <p className="text-sm sm:text-base text-white/85 max-w-2xl leading-relaxed mb-6">
              {event.desc}
            </p>

            <div className="pt-4 border-t border-white/15 flex flex-wrap gap-3">
              <a
                href={`https://wa.me/?text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white no-underline transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share on WhatsApp
              </a>
              <a
                href={`/api/events/${event.slug || event.id}/ics`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white no-underline transition"
              >
                <Calendar className="w-3.5 h-3.5" />
                Add to Calendar
              </a>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-white/25 bg-white text-[#0b0d0c] hover:bg-white/90 text-xs font-bold no-underline transition shadow-sm"
              >
                <MapPin className="w-3.5 h-3.5 text-[#c8102e]" />
                View Venue
              </a>
            </div>
          </div>

          <EventCheckoutClient event={event} />

          {/* FAQs */}
          <section className="card p-6 sm:p-8 mt-10">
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

          {/* Organizer Promotional Video */}
          <section id="promo-video" className="card p-6 sm:p-8 mt-8 mb-10">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-[var(--a)]" />
                <h2 className="text-xl font-bold m-0">Prom Video</h2>
              </div>
              <a
                href="/dashboard?tab=events"
                className="btn ghost text-xs !min-h-0 !py-1.5 !px-3.5"
              >
                {promoVideo ? "Manage in Organizer Hub" : "Add Promo Video"}
              </a>
            </div>
            {promoVideo ? (
              promoVideo.kind === "iframe" ? (
                <div className="aspect-video w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-black">
                  <iframe
                    src={promoVideo.embedUrl}
                    title={`${event.title} promotional video`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : promoVideo.kind === "video" ? (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={promoVideo.srcUrl}
                  className="w-full aspect-video rounded-2xl border border-[var(--line)] bg-black"
                />
              ) : (
                <a
                  href={promoVideo.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-gradient text-xs"
                >
                  Watch Promotional Video
                </a>
              )
            ) : (
              <p className="text-sm text-[var(--mute)] m-0">
                No promotional video uploaded yet. Event organizers can attach a YouTube, Vimeo, or MP4 teaser video from the Organizer Dashboard.
              </p>
            )}
          </section>
        </div>
      </main>
      <Footer initialCms={cms} />
    </>
  );
}
