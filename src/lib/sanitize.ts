/**
 * Security sanitization and Kenyan localization helpers.
 */

/**
 * Validates that a URL is safe for <img> src or CSS url() —
 * allows only https://, http://, or relative / paths without quote/CSS injection chars.
 */
export function sanitizeUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Reject characters that can break out of CSS url('...') or HTML attributes
  if (/[\r\n"'()<>\\]/.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function formatKenyanDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (isNaN(d.getTime())) return "Upcoming";
  return (
    d.toLocaleString("en-KE", {
      timeZone: "Africa/Nairobi",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) + " EAT"
  );
}
