import React from "react";
import { AbsoluteFill, staticFile, useCurrentFrame } from "remotion";

/** Deterministic 15fps 16mm silver-halide grain (zero per-frame SVG feTurbulence overhead) */
export const FilmGrainOverlay: React.FC<{ opacity?: number }> = ({ opacity = 0.055 }) => {
  const frame = useCurrentFrame();
  const step = Math.floor(frame / 2);
  const ox = (step * 73) % 256;
  const oy = (step * 139) % 256;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        opacity,
        backgroundImage: `url(${staticFile("assets/film_grain_256.png")})`,
        backgroundRepeat: "repeat",
        backgroundPosition: `${ox}px ${oy}px`,
        mixBlendMode: "overlay",
      }}
    />
  );
};
