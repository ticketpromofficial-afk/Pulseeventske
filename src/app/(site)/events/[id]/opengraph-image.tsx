import { ImageResponse } from "next/og";
import { getPublishedEventByIdOrSlug } from "@/lib/events-data";
import { formatKES } from "@/lib/format";

export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function EventOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const event = await getPublishedEventByIdOrSlug(id).catch(() => null);

  const title = event?.title || "Live Event in Kenya";
  const metaLine = event
    ? `${event.date} • ${event.venue}`
    : "Discover & book Kenyan events";
  const minPrice =
    event && event.tiers.length > 0
      ? Math.min(...event.tiers.map((t) => t.p))
      : null;
  const priceLabel =
    minPrice === null
      ? "M-Pesa QR Tickets"
      : minPrice > 0
      ? `From ${formatKES(minPrice)} • M-Pesa Instant Pass`
      : "Free RSVP • Instant QR Pass";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #0b0d0c 0%, #24090e 50%, #062114 100%)",
          color: "#ffffff",
          padding: "56px 64px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "10px",
            background: "linear-gradient(90deg, #0b0d0c 0%, #ffffff 30%, #c8102e 32%, #ffffff 66%, #006b3f 68%)",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: "24px", fontWeight: 800, color: "#e5e7eb" }}>
            TICKETPROM KENYA
          </div>
          {event?.cat && (
            <div
              style={{
                padding: "8px 20px",
                borderRadius: "999px",
                background: "#c8102e",
                fontSize: "20px",
                fontWeight: 800,
              }}
            >
              {event.cat}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "1000px" }}>
          <div style={{ fontSize: "58px", fontWeight: 900, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            {title}
          </div>
          <div style={{ fontSize: "28px", color: "#d1d5db" }}>{metaLine}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              padding: "12px 26px",
              borderRadius: "999px",
              background: "#006b3f",
              fontSize: "24px",
              fontWeight: 800,
            }}
          >
            {priceLabel}
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
