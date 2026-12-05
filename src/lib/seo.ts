export function getSiteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost && !prodHost.endsWith(".vercel.app")) {
    return `https://${prodHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL?.trim()) {
    const previewHost = process.env.VERCEL_URL.trim();
    return `https://${previewHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "https://www.ticketprom.co.ke";
}
