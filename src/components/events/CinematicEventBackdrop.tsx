"use client";

import { useEffect, useRef } from "react";
import type { Cinematic3DAPI } from "@/components/cinematic3d";

interface CinematicEventBackdropProps {
  category: string;
}

export default function CinematicEventBackdrop({
  category,
}: CinematicEventBackdropProps) {
  const bgwRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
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
          api.on({ cat: category });
        })
        .catch(() => {});
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      api?.destroy();
    };
  }, [category]);

  return (
    <div
      ref={bgwRef}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[var(--bg)]"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="g2" />
      <div className="v2 event-v2" />
    </div>
  );
}
