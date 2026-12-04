"use client";

import { useEffect, useRef } from "react";
import { createCinematic3D } from "@/components/cinematic3d";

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

    const api = createCinematic3D(bgw, canvas, null, null);
    api.on({ cat: category });

    return () => {
      api.destroy();
    };
  }, [category]);

  return (
    <div
      ref={bgwRef}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{
        background:
          "radial-gradient(circle at 50% 32%, #13251b 0%, #090b0a 72%, #050606 100%)",
      }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="g2" />
      <div
        className="v2"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(6,8,7,0.12) 30%, rgba(6,8,7,0.68) 100%)",
        }}
      />
    </div>
  );
}
