import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, staticFile, useCurrentFrame } from "remotion";
import { EASE, FONTS, PALETTE, phaseProgress } from "./motion";
import { WarmPaperStage } from "./OpticalStage";

export interface ArchivalBeatNote {
  startFrame: number;
  label: string;
  emphasis?: string;
}

/**
 * Core-Kit: Museum Archival Screening Box for Real Viral Clips / Authentic Demos
 * Implements the "Real Footage > Fake AI Animation" rule in ~20 lines of JSX:
 *  - Left: wide archival aperture playing authentic MP4 clip (or high-res still) with subtle optical push & timecode
 *  - Right: synchronized beat-by-beat editorial callouts + optional vermilion stamp on climax
 *  - Full warm-paper stage over-bleed + bottom subtitle safety clearance (>=150px)
 */
export const ArchivalScreenBox: React.FC<{
  /** Path inside public/, e.g. "footage/v09_willsmith_spaghetti_2023.mp4" */
  mediaSrc: string;
  mediaType?: "video" | "image";
  videoStartFrom?: number;
  /** Top archival header badge, e.g. "ARCHIVE · 2023.03" */
  archiveTag: string;
  /** Main concise headline on right panel (2-8 chars) */
  headline: string;
  /** Progressive beat notes unlocked along local frames */
  beats: ArchivalBeatNote[];
  /** Optional climax vermilion stamp appearing at stampFrame */
  stampText?: string;
  stampFrame?: number;
  accentColor?: string;
}> = ({
  mediaSrc,
  mediaType = "video",
  videoStartFrom = 0,
  archiveTag,
  headline,
  beats,
  stampText,
  stampFrame = 99999,
  accentColor = PALETTE.accentCrimson,
}) => {
  const frame = useCurrentFrame();
  const enterP = phaseProgress(frame, 0, 12, EASE.expoOut);
  const pushScale = 1.02 + Math.min(0.08, frame * 0.00018);

  const stampP = phaseProgress(frame, stampFrame, 10, EASE.backSoft);

  const secs = frame / 30;
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(Math.floor(secs % 60)).padStart(2, "0");
  const ff = String(frame % 30).padStart(2, "0");

  return (
    <WarmPaperStage cameraScale={1.06} cameraX={-frame * 0.08}>
      <AbsoluteFill
        style={{
          padding: "76px 84px 168px 84px",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 52,
          opacity: enterP,
          transform: `translate3d(0, ${(1 - enterP) * 18}px, 0)`,
        }}
      >
        {/* Left: Wide Museum Screening Frame (1140x680) */}
        <div
          style={{
            position: "relative",
            width: 1140,
            height: 680,
            flexShrink: 0,
            backgroundColor: "#FAF7F0",
            padding: 18,
            border: "1.5px solid rgba(40,34,26,0.26)",
            boxShadow: "0 30px 76px rgba(24,18,12,0.26), 0 6px 18px rgba(24,18,12,0.14)",
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              overflow: "hidden",
              backgroundColor: "#141414",
            }}
          >
            {mediaType === "video" ? (
              <OffthreadVideo
                src={staticFile(mediaSrc)}
                startFrom={videoStartFrom}
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `scale(${pushScale.toFixed(3)})`,
                }}
              />
            ) : (
              <Img
                src={staticFile(mediaSrc)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `scale(${pushScale.toFixed(3)})`,
                }}
              />
            )}

            {/* Subtle archival timecode */}
            <div
              style={{
                position: "absolute",
                top: 16,
                right: 18,
                padding: "4px 10px",
                backgroundColor: "rgba(16,15,14,0.68)",
                color: "#EFECE4",
                fontFamily: FONTS.mono,
                fontSize: 18,
                fontVariantNumeric: "tabular-nums",
                letterSpacing: "0.08em",
              }}
            >
              {mm}:{ss}:{ff}
            </div>

            {stampText && stampP > 0.01 && (
              <div
                style={{
                  position: "absolute",
                  right: 26,
                  bottom: 24,
                  padding: "10px 22px",
                  border: `4px solid ${accentColor}`,
                  backgroundColor: "rgba(245,241,232,0.92)",
                  color: accentColor,
                  fontFamily: FONTS.serif,
                  fontSize: 40,
                  fontWeight: 900,
                  letterSpacing: "0.1em",
                  opacity: Math.min(1, stampP),
                  transform: `rotate(-5deg) scale(${(1.24 - 0.24 * Math.min(1, stampP)).toFixed(3)})`,
                  boxShadow: "0 10px 26px rgba(18,12,10,0.28)",
                }}
              >
                {stampText}
              </div>
            )}
          </div>
        </div>

        {/* Right: Synchronized Editorial Archival Notes */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 24,
          }}
        >
          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.18em",
              color: accentColor,
            }}
          >
            {archiveTag}
          </div>

          <div
            style={{
              fontFamily: FONTS.serif,
              fontSize: 54,
              fontWeight: 900,
              color: PALETTE.inkPrimary,
              lineHeight: 1.18,
              borderBottom: "2px solid rgba(30,26,22,0.22)",
              paddingBottom: 20,
            }}
          >
            {headline}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {beats.map((b, idx) => {
              const p = phaseProgress(frame, b.startFrame, 12, EASE.expoOut);
              if (p <= 0.01) return null;
              const isLatest =
                idx === beats.length - 1 || frame < beats[idx + 1].startFrame;
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 14,
                    opacity: p * (isLatest ? 1 : 0.48),
                    transform: `translate3d(${(1 - p) * 20}px, 0, 0)`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 22,
                      fontWeight: 800,
                      color: isLatest ? accentColor : "rgba(32,28,24,0.45)",
                    }}
                  >
                    0{idx + 1}
                  </span>
                  <span
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize: 32,
                      fontWeight: isLatest ? 800 : 600,
                      color: PALETTE.inkPrimary,
                      lineHeight: 1.3,
                    }}
                  >
                    {b.label}
                    {b.emphasis && (
                      <span style={{ color: accentColor, marginLeft: 8 }}>
                        {b.emphasis}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    </WarmPaperStage>
  );
};
