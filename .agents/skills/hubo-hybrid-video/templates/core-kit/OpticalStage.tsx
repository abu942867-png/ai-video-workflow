import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { EASE, PALETTE, phaseProgress } from "./motion";
import { FilmGrainOverlay } from "./FilmGrainOverlay";

/**
 * Core-Kit: Zero-Seam, Zero-Hard-Edge-Ray Optical Physical Stages + CrossFocusSwap
 * Uses pre-built physical textures (never slow feTurbulence, never flat CSS boards, P30 compliant).
 */

export const WarmPaperStage: React.FC<{
  cameraScale?: number;
  cameraX?: number;
  cameraY?: number;
  windowLightShift?: number;
  /** Subtle warm bottom mist so light-surface dark subtitles stay razor-legible over busy props */
  bottomSubGuard?: boolean;
  children: React.ReactNode;
}> = ({
  cameraScale = 1.06,
  cameraX = 0,
  cameraY = 0,
  windowLightShift = 0,
  bottomSubGuard = true,
  children,
}) => {
  const frame = useCurrentFrame();
  const safeScale = Math.max(1.06, cameraScale);
  const lightX = 28 + Math.sin(frame * 0.015) * 4 + windowLightShift;

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.warmPaperBg, overflow: "hidden" }}>
      {/* Full -120px over-bleed prevents any white/blank edge reveal during camera pans */}
      <div
        style={{
          position: "absolute",
          top: -120,
          right: -120,
          bottom: -120,
          left: -120,
          transform: `translate3d(${cameraX}px, ${cameraY}px, 0) scale(${safeScale})`,
          transformOrigin: "center center",
        }}
      >
        <Img
          src={staticFile("assets/paper_fiber_warm_1920x1080.jpg")}
          style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.96 }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: "linear-gradient(to bottom, rgba(35,30,24,0.035) 1px, transparent 1px)",
            backgroundSize: "100% 72px",
            mixBlendMode: "multiply",
          }}
        />
      </div>

      <AbsoluteFill>{children}</AbsoluteFill>

      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: `radial-gradient(ellipse 85% 85% at ${lightX}% 22%, rgba(255,252,244,0.16) 0%, rgba(190,176,154,0.06) 58%, rgba(65,54,42,0.18) 100%)`,
          mixBlendMode: "multiply",
        }}
      />
      {bottomSubGuard && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "15%",
            pointerEvents: "none",
            background: "linear-gradient(to top, rgba(242,237,226,0.72) 0%, rgba(242,237,226,0) 100%)",
          }}
        />
      )}
      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

export const DarkroomStage: React.FC<{
  cameraScale?: number;
  cameraX?: number;
  cameraY?: number;
  lampX?: number;
  lampY?: number;
  lampIntensity?: number;
  children: React.ReactNode;
}> = ({
  cameraScale = 1.06,
  cameraX = 0,
  cameraY = 0,
  lampX = 50,
  lampY = 44,
  lampIntensity = 0.22,
  children,
}) => {
  const safeScale = Math.max(1.06, cameraScale);

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.darkBg, overflow: "hidden" }}>
      {/* Full -120px over-bleed prevents any seam reveal during camera pans */}
      <div
        style={{
          position: "absolute",
          top: -120,
          right: -120,
          bottom: -120,
          left: -120,
          transform: `translate3d(${cameraX}px, ${cameraY}px, 0) scale(${safeScale})`,
          transformOrigin: "center center",
        }}
      >
        <Img
          src={staticFile("assets/paper_dark_crease_1920x1080.jpg")}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.78,
            filter: "contrast(1.06) brightness(0.76)",
          }}
        />
      </div>

      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: `radial-gradient(ellipse 56% 52% at ${lampX}% ${lampY}%, rgba(236,204,154,${lampIntensity}) 0%, rgba(180,145,100,${lampIntensity * 0.3}) 45%, rgba(8,9,12,0.52) 100%)`,
        }}
      />

      <AbsoluteFill>{children}</AbsoluteFill>

      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background: "radial-gradient(ellipse 78% 76% at 50% 48%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.44) 100%)",
        }}
      />
      <FilmGrainOverlay opacity={0.075} />
    </AbsoluteFill>
  );
};

/**
 * Zero-Gap Optical CrossFocusSwap: forces 6-frame rack-focus overlap between two titles/beats
 * so intra-scene handoffs can NEVER create a dead empty gap or leave lingering ghost overlap.
 */
export const CrossFocusSwap: React.FC<{
  swapFrame: number;
  overlapFrames?: number;
  outgoing: React.ReactNode;
  incoming: React.ReactNode;
}> = ({ swapFrame, overlapFrames = 6, outgoing, incoming }) => {
  const frame = useCurrentFrame();
  const outP = phaseProgress(frame, swapFrame - Math.floor(overlapFrames / 2), overlapFrames, EASE.cubicOut);
  const inP = phaseProgress(frame, swapFrame - Math.floor(overlapFrames / 2) + 1, overlapFrames, EASE.cubicOut);

  return (
    <AbsoluteFill>
      {outP < 0.995 && (
        <AbsoluteFill
          style={{
            opacity: 1 - outP,
            filter: outP > 0.01 ? `blur(${(outP * 8).toFixed(1)}px)` : undefined,
            transform: `scale(${1 + outP * 0.04})`,
          }}
        >
          {outgoing}
        </AbsoluteFill>
      )}
      {inP > 0.005 && (
        <AbsoluteFill
          style={{
            opacity: inP,
            filter: inP < 0.99 ? `blur(${((1 - inP) * 9).toFixed(1)}px)` : undefined,
            transform: `scale(${1.05 - inP * 0.05})`,
          }}
        >
          {incoming}
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
