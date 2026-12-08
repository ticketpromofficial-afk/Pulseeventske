"use client";

export interface SocialLinkItem {
  label: string;
  url: string;
}

function detectNetwork(item: SocialLinkItem): string {
  const combined = `${item.label} ${item.url}`.toLowerCase();
  if (combined.includes("instagram") || combined.trim().startsWith("ig")) return "instagram";
  if (combined.includes("tiktok") || combined.trim().startsWith("tk")) return "tiktok";
  if (combined.includes("whatsapp") || combined.includes("wa.me")) return "whatsapp";
  if (combined.includes("youtube") || combined.includes("youtu.be") || combined.trim().startsWith("yt")) {
    return "youtube";
  }
  if (combined.includes("facebook") || combined.includes("fb.com") || combined.trim().startsWith("fb")) {
    return "facebook";
  }
  if (combined.includes("x.com") || combined.includes("twitter") || combined.trim() === "x") {
    return "x";
  }
  return "x";
}

function BrandSocialGlyph({ network, size }: { network: string; size: number }) {
  if (network === "instagram") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <radialGradient id="tp-ig-grad" cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="#fdf497" />
            <stop offset="5%" stopColor="#fdf497" />
            <stop offset="45%" stopColor="#fd5949" />
            <stop offset="60%" stopColor="#d6249f" />
            <stop offset="90%" stopColor="#285AEB" />
          </radialGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill="url(#tp-ig-grad)" />
        <rect
          x="7.2"
          y="7.2"
          width="17.6"
          height="17.6"
          rx="5.2"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.1"
        />
        <circle cx="16" cy="16" r="4.1" fill="none" stroke="#ffffff" strokeWidth="2.1" />
        <circle cx="21.4" cy="10.6" r="1.35" fill="#ffffff" />
      </svg>
    );
  }

  if (network === "tiktok") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#0b0d0c" />
        <path
          d="M21.2 12.1a5.4 5.4 0 0 1-3.2-1.1v6.2a4.6 4.6 0 1 1-4.6-4.6c.35 0 .68.04 1 .11v2.45a2.25 2.25 0 1 0 1.35 2.05V7h2.3a3.6 3.6 0 0 0 3.15 3.1v2z"
          fill="#25F4EE"
          transform="translate(-0.7, -0.5)"
        />
        <path
          d="M21.2 12.1a5.4 5.4 0 0 1-3.2-1.1v6.2a4.6 4.6 0 1 1-4.6-4.6c.35 0 .68.04 1 .11v2.45a2.25 2.25 0 1 0 1.35 2.05V7h2.3a3.6 3.6 0 0 0 3.15 3.1v2z"
          fill="#FE2C55"
          transform="translate(0.7, 0.5)"
        />
        <path
          d="M21.2 12.1a5.4 5.4 0 0 1-3.2-1.1v6.2a4.6 4.6 0 1 1-4.6-4.6c.35 0 .68.04 1 .11v2.45a2.25 2.25 0 1 0 1.35 2.05V7h2.3a3.6 3.6 0 0 0 3.15 3.1v2z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  if (network === "whatsapp") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#25D366" />
        <path
          fill="#ffffff"
          d="M16.1 7.2a8.6 8.6 0 0 0-7.5 12.8l-1 3.7 3.8-1A8.6 8.6 0 1 0 16.1 7.2zm4.8 12.2c-.2.56-1.16 1.07-1.6 1.13-.42.06-.95.09-1.53-.1-.36-.11-.82-.26-1.41-.51-2.48-1.07-4.1-3.57-4.22-3.74-.12-.17-1-1.33-1-2.54 0-1.2.63-1.8.86-2.05.23-.24.5-.3.67-.3h.48c.15 0 .36-.06.56.43.21.5.7 1.72.76 1.85.06.12.1.27.02.44-.08.16-.12.27-.24.42-.12.15-.26.33-.37.44-.12.12-.25.25-.11.5.14.24.63 1.04 1.36 1.69.93.83 1.72 1.09 1.97 1.21.24.12.39.1.53-.06.15-.16.62-.72.79-.97.16-.24.33-.2.56-.12.23.08 1.46.69 1.71.82.25.12.42.19.48.29.06.1.06.58-.14 1.14z"
        />
      </svg>
    );
  }

  if (network === "youtube") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#FF0000" />
        <path fill="#ffffff" d="M13 11.2 21.4 16 13 20.8z" />
      </svg>
    );
  }

  if (network === "facebook") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#1877F2" />
        <path
          fill="#ffffff"
          d="M17.6 25v-8.1h2.7l.4-3.1h-3.1v-2c0-.9.25-1.5 1.54-1.5h1.66V7.5c-.29-.04-1.27-.12-2.4-.12-2.38 0-4 1.45-4 4.12v2.3H11.7v3.1h2.7V25h3.2z"
        />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#0b0d0c" />
      <path
        fill="#ffffff"
        d="M17.7 14.5 23.6 7.7h-1.4l-5.1 5.9-4.1-5.9H8.3l6.2 9-6.2 7.2h1.4l5.4-6.3 4.3 6.3H24l-6.3-9.4zm-1.9 2.2-.6-.9-5-7.1h2.1l4 5.7.6.9 5.2 7.4h-2.1l-4.2-6z"
      />
    </svg>
  );
}

const FRIENDLY_NAMES: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
  youtube: "YouTube",
  facebook: "Facebook",
  x: "X",
};

function buildWhatsAppHref(phone?: string): string {
  const raw = (phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits || digits === "254700000000" || digits === "0700000000") {
    return "https://wa.me/13252024009";
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `https://wa.me/254${digits.slice(1)}`;
  }
  if (digits.length >= 10) {
    return `https://wa.me/${digits}`;
  }
  if (digits.length === 9 && (digits.startsWith("7") || digits.startsWith("1"))) {
    return `https://wa.me/254${digits}`;
  }
  return "https://wa.me/13252024009";
}

export default function SocialIcons({
  socials,
  whatsappPhone,
  size = 34,
}: {
  socials: SocialLinkItem[];
  whatsappPhone?: string;
  size?: number;
}) {
  const baseList =
    socials && socials.length > 0
      ? [...socials]
      : [
          { label: "X", url: "https://x.com" },
          { label: "IG", url: "https://instagram.com" },
          { label: "TK", url: "https://tiktok.com" },
        ];

  const hasWhatsApp = baseList.some((item) => detectNetwork(item) === "whatsapp");
  const list = hasWhatsApp
    ? baseList
    : [...baseList, { label: "WA", url: buildWhatsAppHref(whatsappPhone) }];

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
      {list.map((s) => {
        const net = detectNetwork(s);
        const name = FRIENDLY_NAMES[net] || s.label;
        return (
          <a
            key={`${s.label}-${s.url}`}
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Follow TicketProm on ${name}`}
            title={name}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "10px",
              overflow: "hidden",
              boxShadow: "0 4px 12px -4px rgba(0,0,0,0.28)",
              transition: "transform 0.16s ease",
              textDecoration: "none",
            }}
          >
            <BrandSocialGlyph network={net} size={size} />
          </a>
        );
      })}
    </div>
  );
}
