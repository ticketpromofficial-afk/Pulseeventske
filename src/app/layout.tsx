import type { Metadata, Viewport } from "next";
import "./globals.css";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";
import { getSiteBaseUrl } from "@/lib/seo";

const siteUrl = getSiteBaseUrl();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d0c" },
  ],
  colorScheme: "light dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "TicketProm: Live Events, Ticketing & Event Sponsors in Kenya",
    template: "%s | TicketProm",
  },
  description:
    "Discover concerts, festivals, tech summits, and nightlife across Kenya. Reserve event tickets in seconds or connect your event with sponsors.",
  keywords: [
    "Kenya events",
    "Nairobi concerts",
    "Mombasa festivals",
    "M-Pesa event tickets",
    "TicketProm",
    "event ticketing Kenya",
    "Kenya event sponsorship",
  ],
  applicationName: "TicketProm",
  authors: [{ name: "TicketProm" }],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_KE",
    url: siteUrl,
    siteName: "TicketProm",
    title: "TicketProm: Live Events, Ticketing & Event Sponsors in Kenya",
    description:
      "Discover concerts, festivals, tech summits, and nightlife across Kenya and reserve your passes in seconds.",
  },
  twitter: {
    card: "summary_large_image",
    title: "TicketProm: Live Events & Ticketing in Kenya",
    description:
      "Discover concerts, festivals, tech summits, and nightlife across Kenya with instant digital gate passes.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
  manifest: "/manifest.json",
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='16' fill='%230b0d0c'/><rect x='0' y='0' width='64' height='7' fill='%23c8102e'/><rect x='0' y='57' width='64' height='7' fill='%23006b3f'/><path d='M12 22h40v6a4 4 0 0 0 0 8v6H12v-6a4 4 0 0 0 0-8z' fill='none' stroke='%23ffffff' stroke-width='2.5'/><text x='32' y='39' text-anchor='middle' font-family='monospace' font-weight='800' font-size='20' fill='%23ffffff'>TP</text></svg>",
    apple: "/icons/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TicketProm",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('pulse_theme');if(t!=='dark'&&t!=='light'){t='light';}document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "TicketProm",
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-192.png`,
      areaServed: "KE",
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      name: "TicketProm",
      url: siteUrl,
      publisher: { "@id": `${siteUrl}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${siteUrl}/events?search={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700;800&family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }}
        />
      </head>
      <body className="antialiased overflow-x-hidden min-h-screen bg-[var(--bg)] text-[var(--ink)] transition-colors duration-200">
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
