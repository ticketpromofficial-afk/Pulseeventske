import Image from "next/image";
import type { CmsPartnerBrand } from "@/lib/cms";
import { DEFAULT_PARTNERS } from "@/lib/cms";
import { sanitizeUrl } from "@/lib/sanitize";

interface BrandArtConfig {
  accentHex: string;
  svgPath: string;
}

const BRAND_LOGOS: Record<string, BrandArtConfig> = {
  mpesa: { accentHex: "#39B54A", svgPath: "/brands/mpesa.svg" },
  safaricom: { accentHex: "#3AA335", svgPath: "/brands/safaricom.svg" },
  tusker: { accentHex: "#F07C00", svgPath: "/brands/tusker.svg" },
  cocacola: { accentHex: "#E61D2B", svgPath: "/brands/cocacola.svg" },
  redbull: { accentHex: "#D2003C", svgPath: "/brands/redbull.svg" },
  mastercard: { accentHex: "#EB001B", svgPath: "/brands/mastercard.svg" },
  visa: { accentHex: "#1434CB", svgPath: "/brands/visa.svg" },
  absa: { accentHex: "#BE0028", svgPath: "/brands/absa.svg" },
  jameson: { accentHex: "#004027", svgPath: "/brands/jameson.svg" },
  kcb: { accentHex: "#80BC00", svgPath: "/brands/kcb.svg" },
  equity: { accentHex: "#9E2A2B", svgPath: "/brands/equity.png" },
  kenyaairways: { accentHex: "#C8102E", svgPath: "/brands/kenyaairways.svg" },
  eabl: { accentHex: "#D4880F", svgPath: "/brands/eabl.png" },
  chickeninn: { accentHex: "#E31E24", svgPath: "/brands/chickeninn.png" },
  bolt: { accentHex: "#34D186", svgPath: "/brands/bolt.svg" },
  ncba: { accentHex: "#42332E", svgPath: "/brands/ncba.png" },
};

function renderFallbackLogo(name: string) {
  const letters = name.slice(0, 2).toUpperCase();
  return (
    <span
      className="partner-logo-frame font-mono font-extrabold text-xs text-white"
      style={{ background: "#C8102E", borderColor: "transparent" }}
      aria-hidden="true"
    >
      {letters}
    </span>
  );
}

export default function PartnersMarquee({
  partners,
}: {
  partners?: CmsPartnerBrand[];
}) {
  const activePartners = (
    partners && partners.length > 0 ? partners : DEFAULT_PARTNERS
  ).filter((p) => p.active !== false);

  if (activePartners.length === 0) return null;

  const looped = [...activePartners, ...activePartners];

  return (
    <section
      id="partners"
      style={{ paddingTop: "12px", paddingBottom: "40px" }}
      aria-label="Official Brand Partners"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "14px",
        }}
      >
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "12px",
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "var(--mute)",
          }}
        >
          Trusted Ecosystem &amp; Sponsor Partners
        </span>
        <a
          href="#sponsors"
          style={{
            fontSize: "12px",
            fontWeight: 600,
            color: "var(--a)",
            textDecoration: "none",
          }}
        >
          Apply to partner / get sponsors →
        </a>
      </div>

      <div className="marquee-wrap">
        <div className="marquee-track marquee-track--slow">
          {looped.map((partner, idx) => {
            const art = BRAND_LOGOS[partner.id.toLowerCase()];
            const customUrl = sanitizeUrl(partner.logoUrl);
            const logoSrc = customUrl || art?.svgPath || "";

            return (
              <div
                key={`${partner.id}-${idx}`}
                className="partner-pill"
                style={{
                  borderLeft: `3px solid ${art?.accentHex || "var(--a)"}`,
                }}
              >
                {logoSrc ? (
                  <span className="partner-logo-frame">
                    <Image
                      src={logoSrc}
                      alt={`${partner.name} logo`}
                      width={48}
                      height={28}
                      loading="eager"
                      decoding="async"
                      unoptimized
                      className="max-w-full max-h-full w-auto h-auto object-contain"
                    />
                  </span>
                ) : (
                  renderFallbackLogo(partner.name)
                )}
                <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontWeight: 800,
                      fontSize: "13px",
                      color: "var(--ink)",
                    }}
                  >
                    {partner.name}
                  </span>
                  <span style={{ fontSize: "11px", color: "var(--mute)" }}>
                    {partner.category}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
