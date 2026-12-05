import { sanitizeUrl } from "./sanitize";

export type PromoVideoSource =
  | { kind: "iframe"; embedUrl: string; provider: "youtube" | "vimeo" }
  | { kind: "video"; srcUrl: string }
  | { kind: "link"; href: string };

export function parsePromoVideoUrl(
  rawUrl: string | null | undefined
): PromoVideoSource | null {
  const safe = sanitizeUrl(rawUrl);
  if (!safe || safe.startsWith("/")) {
    if (safe && /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(safe)) {
      return { kind: "video", srcUrl: safe };
    }
    return null;
  }

  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const vid = parsed.pathname.split("/").filter(Boolean)[0];
      if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
        return {
          kind: "iframe",
          provider: "youtube",
          embedUrl: `https://www.youtube.com/embed/${vid}?rel=0`,
        };
      }
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const vParam = parsed.searchParams.get("v");
      const parts = parsed.pathname.split("/").filter(Boolean);
      const vid =
        vParam ||
        (parts[0] === "embed" || parts[0] === "shorts" ? parts[1] : undefined);
      if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
        return {
          kind: "iframe",
          provider: "youtube",
          embedUrl: `https://www.youtube.com/embed/${vid}?rel=0`,
        };
      }
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const parts = parsed.pathname.split("/").filter(Boolean);
      const vid = parts[parts.length - 1];
      if (vid && /^\d{5,15}$/.test(vid)) {
        return {
          kind: "iframe",
          provider: "vimeo",
          embedUrl: `https://player.vimeo.com/video/${vid}`,
        };
      }
    }

    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(parsed.pathname)) {
      return { kind: "video", srcUrl: safe };
    }

    return { kind: "link", href: safe };
  } catch {
    return null;
  }
}
