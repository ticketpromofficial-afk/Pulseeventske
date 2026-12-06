import { ImageResponse } from "next/og";

export const size = {
  width: 48,
  height: 48,
};
export const contentType = "image/png";

export default function Icon() {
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
          borderRadius: "12px",
          overflow: "hidden",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ width: "100%", height: "7px", background: "#c8102e", borderBottom: "1.5px solid #ffffff" }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "22px",
            fontWeight: 900,
            letterSpacing: "-0.04em",
          }}
        >
          TP
        </div>
        <div style={{ width: "100%", height: "7px", background: "#006b3f", borderTop: "1.5px solid #ffffff" }} />
      </div>
    ),
    { ...size }
  );
}
