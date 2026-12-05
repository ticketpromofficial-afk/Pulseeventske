"use client";

import { useEffect, useState } from "react";
import { Video, X, ExternalLink } from "lucide-react";
import type { PromoVideoSource } from "@/lib/promo-video";

export default function PromoVideoModalButton({
  eventTitle,
  promoVideo,
  label = "Prom Video",
}: {
  eventTitle: string;
  promoVideo: PromoVideoSource;
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (promoVideo.kind === "link") {
    return (
      <a
        href={promoVideo.href}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-gradient !py-2 !px-4 !min-h-0 text-xs"
      >
        <Video className="w-3.5 h-3.5" />
        <span>{label}</span>
        <ExternalLink className="w-3 h-3" />
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-gradient !py-2 !px-4 !min-h-0 text-xs"
      >
        <Video className="w-3.5 h-3.5" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${eventTitle} ${label}`}
          onClick={() => setOpen(false)}
        >
          <div
            className="panel !p-4 sm:!p-6 max-w-3xl w-full space-y-3 bg-[var(--card)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Video className="w-4 h-4 text-[var(--a)] shrink-0" />
                <h3
                  className="text-base font-bold truncate m-0"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {eventTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-transparent text-[var(--ink)] flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close video"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {promoVideo.kind === "iframe" ? (
              <div className="aspect-video w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-black">
                <iframe
                  src={promoVideo.embedUrl}
                  title={`${eventTitle} promotional video`}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <video
                controls
                autoPlay
                playsInline
                preload="metadata"
                src={promoVideo.srcUrl}
                className="w-full aspect-video rounded-2xl border border-[var(--line)] bg-black"
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
