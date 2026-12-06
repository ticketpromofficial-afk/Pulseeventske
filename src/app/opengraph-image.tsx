import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const alt = "TicketProm — Live Events, M-Pesa Ticketing & Sponsors in Kenya";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #0b0d0c 0%, #1c1013 50%, #092014 100%)",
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
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "64px",
              height: "64px",
              borderRadius: "16px",
              background: "#0b0d0c",
              border: "2px solid rgba(255,255,255,0.28)",
              fontSize: "28px",
              fontWeight: 900,
            }}
          >
            TP
          </div>
          <div style={{ fontSize: "28px", fontWeight: 800, letterSpacing: "0.04em" }}>
            TICKETPROM KENYA
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <div style={{ fontSize: "62px", fontWeight: 900, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            Live Concerts, Festivals &amp; Tech Summits Across Kenya
          </div>
          <div style={{ fontSize: "26px", color: "#d1d5db", lineHeight: 1.35 }}>
            Instant M-Pesa checkout • Mobile QR entry • 30+ verified Kenyan events
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: "22px", fontWeight: 700 }}>
          <div style={{ padding: "10px 22px", borderRadius: "999px", background: "#006b3f", color: "#ffffff" }}>
            Nairobi • Mombasa • Diani • Kisumu • Nakuru
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
