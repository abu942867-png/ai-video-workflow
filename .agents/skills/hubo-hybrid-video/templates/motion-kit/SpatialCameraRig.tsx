import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export interface CameraKeyframe {
  frame: number;
  x?: number;
  y?: number;
  scale?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  blur?: number;
}

/**
 * 1. 连续多关键帧 3D 空间运镜机位（自带永动呼吸漂移，绝不在停顿段僵死！）
 */
export const SpatialCameraRig: React.FC<{
  keyframes: CameraKeyframe[];
  perspective?: number;
  breathAmp?: number;
  children: React.ReactNode;
}> = ({ keyframes, perspective = 1400, breathAmp = 1.0, children }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const sorted = keyframes.length > 0 ? [...keyframes].sort((a, b) => a.frame - b.frame) : [{ frame: 0 }];
  if (sorted.some((k, i) => !Number.isFinite(k.frame) || (i > 0 && k.frame === sorted[i - 1].frame))) {
    throw new Error("SpatialCameraRig 的关键帧必须是互不相同的有效帧号");
  }
  const times = sorted.map((k) => k.frame);

  const sample = (key: keyof Omit<CameraKeyframe, "frame">, fallback: number): number => {
    if (sorted.length === 1) return sorted[0][key] ?? fallback;
    const vals = sorted.map((k) => k[key] ?? fallback);
    return interpolate(frame, times, vals, {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
  };

  // 永动微呼吸与极轻顺滑推镜（即便在长句停顿期间画面也在微微流动）
  const tNorm = frame / Math.max(1, durationInFrames);
  const bx = Math.sin(frame * 0.032) * 5.5 * breathAmp;
  const by = Math.cos(frame * 0.025) * 4.0 * breathAmp;
  const brotY = Math.sin(frame * 0.022) * 1.15 * breathAmp;
  const brotX = Math.cos(frame * 0.019) * 0.75 * breathAmp;
  const bScale = 1 + tNorm * 0.025 * breathAmp;

  const x = sample("x", 0) + bx;
  const y = sample("y", 0) + by;
  const scale = sample("scale", 1) * bScale;
  const rx = sample("rotateX", 0) + brotX;
  const ry = sample("rotateY", 0) + brotY;
  const rz = sample("rotateZ", 0);
  const blur = sample("blur", 0);

  return (
    <AbsoluteFill style={{ perspective, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px) scale(${scale.toFixed(4)}) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`,
          transformStyle: "preserve-3d",
          filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
