import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { EASE, FONTS, PALETTE, phaseProgress } from "./motion";

/**
 * Core-Kit: Hu Bo B4/B5 Standardized Tactile Archival Shoulder Card (P16 / P30 compliant)
 * Eliminates SaaS/HTML tooltip look & repeated first-pass QA rejections on host shoulder cards:
 *  - Warm archival cotton paper mat border (ZERO fake browser topbars, ZERO flat grey tooltip pills)
 *  - Respects >=64px safe margin & keeps center 42% host face 100% clear
 *  - Crisp physical entry/exit easing with zero 1-frame boolean hard-jumps
 */
export const ArchivalShoulderCard: React.FC<{
  side: "left" | "right";
  enterFrame: number;
  exitFrame: number;
  /** Optional relative path inside public/, e.g. "props/p05_object.jpg" */
  imageSrc?: string;
  /** Render monochrome archival film treatment (Hu Bo B4/B5 signature) */
  monochrome?: boolean;
  /** Short 2-6 char focal headline (never repeat full subtitle sentences!) */
  title: string;
  /** Optional compact secondary stamp/tag */
  subLabel?: string;
  /** Optional vermilion seal stamp (e.g. "实测", "对比", "×") */
  stamp?: string;
  /** Accent bar / text tone */
  accentColor?: string;
  top?: number;
  width?: number;
  imageHeight?: number;
  /** Optional custom visual slot replacing imageSrc */
  children?: React.ReactNode;
}> = ({
  side,
  enterFrame,
  exitFrame,
  imageSrc,
  monochrome = true,
  title,
  subLabel,
  stamp,
  accentColor = PALETTE.accentCrimson,
  top = 172,
  width = 436,
  imageHeight = 278,
  children,
}) => {
  const frame = useCurrentFrame();
  if (frame < enterFrame - 2 || frame > exitFrame + 2) return null;

  const inP = phaseProgress(frame, enterFrame, 12, EASE.expoOut);
  const outP = phaseProgress(frame, exitFrame - 10, 10, EASE.cubicOut);
  const vis = inP * (1 - outP);
  if (vis <= 0.005) return null;

  const dir = side === "left" ? -1 : 1;
  const tx = dir * ((1 - inP) * 44 + outP * 32);
  const rot = dir * ((1 - inP) * 2.2 - 0.6);
  const imgScale = 1.04 + Math.min(0.06, Math.max(0, (frame - enterFrame) * 0.00055));

  return (
    <div
      style={{
        position: "absolute",
        top,
        ...(side === "left" ? { left: 74 } : { right: 74 }),
        width,
        backgroundColor: "#EFECE4",
        border: "1px solid rgba(40,34,28,0.28)",
        boxShadow: "0 24px 58px rgba(14,12,10,0.42), 0 4px 14px rgba(14,12,10,0.22)",
        opacity: vis,
        transform: `translate3d(${tx.toFixed(1)}px, 0, 0) rotate(${rot.toFixed(2)}deg) scale(${(0.96 + 0.04 * vis).toFixed(3)})`,
        transformOrigin: side === "left" ? "left center" : "right center",
        pointerEvents: "none",
      }}
    >
      {/* Subtle paper fiber overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `url(${staticFile("assets/paper_fiber_warm_1920x1080.jpg")})`,
          backgroundSize: "cover",
          opacity: 0.28,
          mixBlendMode: "multiply",
          pointerEvents: "none",
        }}
      />

      {/* Archival matte aperture */}
      <div style={{ position: "relative", padding: "14px 14px 12px" }}>
        <div
          style={{
            position: "relative",
            width: "100%",
            height: imageHeight,
            overflow: "hidden",
            backgroundColor: "#1A1918",
            border: "1px solid rgba(36,30,24,0.18)",
          }}
        >
          {children ? (
            children
          ) : imageSrc ? (
            <Img
              src={staticFile(imageSrc)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${imgScale.toFixed(3)})`,
                filter: monochrome
                  ? "grayscale(0.92) contrast(1.12) brightness(0.98)"
                  : "contrast(1.04) saturate(0.92)",
              }}
            />
          ) : null}

          {stamp && (
            <div
              style={{
                position: "absolute",
                right: 12,
                bottom: 12,
                padding: "4px 11px",
                border: `2px solid ${accentColor}`,
                backgroundColor: "rgba(239,236,228,0.92)",
                color: accentColor,
                fontFamily: FONTS.serif,
                fontSize: 20,
                fontWeight: 900,
                letterSpacing: "0.08em",
                transform: "rotate(-4deg)",
              }}
            >
              {stamp}
            </div>
          )}
        </div>

        {/* Crisp museum caption block */}
        <div
          style={{
            marginTop: 12,
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 10,
            padding: "0 4px",
          }}
        >
          <div
            style={{
              fontFamily: FONTS.serif,
              fontSize: 30,
              fontWeight: 900,
              color: PALETTE.inkPrimary,
              letterSpacing: "0.04em",
              lineHeight: 1.15,
            }}
          >
            {title}
          </div>
          {subLabel && (
            <div
              style={{
                fontFamily: FONTS.sans,
                fontSize: 18,
                fontWeight: 700,
                color: "rgba(38,32,26,0.68)",
                whiteSpace: "nowrap",
              }}
            >
              {subLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
