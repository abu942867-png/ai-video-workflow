import React from "react";
import { AbsoluteFill, OffthreadVideo, staticFile } from "remotion";

/**
 * Core-Kit: Zero-Vignette, Auto-Overscan, 1:1 Global-Timeline-Locked LiveHost
 * Hardened against past Remotion QA failures:
 *  - NO double-offset bug! When mounted directly on global timeline, startFrom={0} natively seeks
 *    to the exact global frame (0.000ms lip-sync!). Only pass sequenceOffsetFrame > 0 if inside <Sequence from={N}>.
 *  - Auto-crops black monitor/frame bezels (default scale >= 1.12)
 *  - ZERO dark vignette on bright studio walls (P10 compliant)
 *  - Gentle bottom-only subtitle readability guard (height <= 16%, opacity <= 0.30)
 */
export const LiveHost: React.FC<{
  videoSrc?: string;
  /** Only set >0 if mounted inside a <Sequence from={N}>; default 0 for direct global timeline mount! */
  sequenceOffsetFrame?: number;
  scale?: number;
  shiftX?: number;
  shiftY?: number;
  dimForCard?: number;
}> = ({
  videoSrc = "media/rough_cut.mp4",
  sequenceOffsetFrame = 0,
  scale = 1.14,
  shiftX = 0,
  shiftY = 0,
  dimForCard = 0,
}) => {
  const safeScale = Math.max(1.12, scale);
  return (
    <AbsoluteFill style={{ backgroundColor: "#141618", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform: `translate3d(${shiftX}px, ${shiftY}px, 0) scale(${safeScale})`,
          transformOrigin: "54% 48%",
        }}
      >
        <OffthreadVideo
          src={staticFile(videoSrc)}
          startFrom={Math.max(0, sequenceOffsetFrame)}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "contrast(1.03) saturate(1.04) brightness(1.02)",
          }}
        />
      </AbsoluteFill>
      {dimForCard > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            backgroundColor: `rgba(10,12,15,${Math.min(0.22, dimForCard)})`,
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "16%",
          pointerEvents: "none",
          background: "linear-gradient(to top, rgba(10,12,15,0.30) 0%, rgba(10,12,15,0) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
