import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { FONTS } from "./motion";

export interface SubtitleCue {
  startFrame: number;
  endFrame: number;
  text: string;
  surface: "dark" | "light";
}

/**
 * Core-Kit: Zero-Comma, Zero-WebkitTextStroke SubtitleOverlay (P15 compliant)
 * - Automatically strips any stray Chinese/English commas at runtime
 * - Uses crisp multi-directional outer textShadow + drop-shadow (never spiderweb WebkitTextStroke!)
 * - Syncs with global ending fade-out opacity
 */
export const SubtitleOverlay: React.FC<{
  cues: SubtitleCue[];
  globalOpacity?: number;
}> = ({ cues, globalOpacity = 1 }) => {
  const frame = useCurrentFrame();
  const active = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!active || globalOpacity <= 0.005) return null;

  const cleanText = active.text.replace(/[,，]/g, " ");
  const isLight = active.surface === "light";

  const color = isLight ? "#1B1917" : "#F7F4EC";
  const halo = isLight
    ? "0 0 2px rgba(240,234,222,0.95), 0 0 6px rgba(240,234,222,0.85), 0 2px 10px rgba(240,234,222,0.70)"
    : "0 2px 4px rgba(0,0,0,0.92), 0 -1px 3px rgba(0,0,0,0.75), 2px 0 4px rgba(0,0,0,0.80), -2px 0 4px rgba(0,0,0,0.80)";

  return (
    <AbsoluteFill
      style={{
        zIndex: 100,
        isolation: "isolate",
        pointerEvents: "none",
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: 46,
        opacity: globalOpacity,
      }}
    >
      {/* Subtle automatic surface-matched legibility guard (never dims 3D canvas above zIndex 100) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 150,
          pointerEvents: "none",
          background: isLight
            ? "linear-gradient(to top, rgba(242,237,226,0.58) 0%, rgba(242,237,226,0) 100%)"
            : "linear-gradient(to top, rgba(8,10,13,0.42) 0%, rgba(8,10,13,0) 100%)",
        }}
      />
      <div
        style={{
          position: "relative",
          zIndex: 1,
          maxWidth: 1620,
          padding: "0 40px",
          textAlign: "center",
          fontFamily: FONTS.sans,
          fontSize: 50,
          fontWeight: 700,
          lineHeight: 1.24,
          letterSpacing: "0.02em",
          color,
          textShadow: halo,
          filter: isLight
            ? "drop-shadow(0 1px 2px rgba(255,252,245,0.72))"
            : "drop-shadow(0 4px 12px rgba(0,0,0,0.68))",
        }}
      >
        {cleanText}
      </div>
    </AbsoluteFill>
  );
};
