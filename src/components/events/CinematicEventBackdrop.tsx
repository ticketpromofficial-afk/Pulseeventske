"use client";

import { useEffect, useRef } from "react";
import type { Cinematic3DAPI } from "@/components/cinematic3d";
import { sanitizeUrl } from "@/lib/sanitize";

interface CinematicEventBackdropProps {
  category?: string;
  backgroundVideoUrl?: string | null;
}

export default function CinematicEventBackdrop({
  backgroundVideoUrl,
}: CinematicEventBackdropProps) {
  const bgwRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const safeVideoUrl = sanitizeUrl(backgroundVideoUrl);

  useEffect(() => {
    if (safeVideoUrl) return;
    const bgw = bgwRef.current;
    const canvas = canvasRef.current;
    if (!bgw || !canvas) return;

    let cancelled = false;
    let api: Cinematic3DAPI | null = null;
    const timer = setTimeout(() => {
      import("@/components/cinematic3d")
        .then(({ createCinematic3D }) => {
          if (cancelled) return;
          api = createCinematic3D(bgw, canvas, null, null);
          // Uniform default event page backdrop (Savanna Dev & AI Summit / Conference 3D scene)
          api.on({ cat: "Conference" });
        })
        .catch(() => {});
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      api?.destroy();
    };
  }, [safeVideoUrl]);

  return (
    <div
      ref={bgwRef}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[var(--bg)]"
      aria-hidden="true"
    >
      {safeVideoUrl ? (
        <video
          src={safeVideoUrl}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="w-full h-full object-cover opacity-85"
        />
      ) : (
        <canvas ref={canvasRef} className="w-full h-full block" />
      )}
      <div className="g2" />
      <div className="v2 event-v2" />
    </div>
  );
}
