import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          background: "#0b0d0c",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ width: "100%", height: "24px", background: "#c8102e", borderBottom: "4px solid #ffffff" }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "5px solid #ffffff",
            borderRadius: "20px",
            padding: "16px 26px",
            fontSize: "68px",
            fontWeight: 900,
            letterSpacing: "-0.04em",
          }}
        >
          TP
        </div>
        <div style={{ width: "100%", height: "24px", background: "#006b3f", borderTop: "4px solid #ffffff" }} />
      </div>
    ),
    { ...size }
  );
}
