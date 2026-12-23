import { Easing } from "remotion";

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export const EASE = {
  expoOut: Easing.bezier(0.16, 1, 0.3, 1),
  expoInOut: Easing.bezier(0.83, 0, 0.17, 1),
  cubicOut: Easing.bezier(0.22, 1, 0.36, 1),
  cubicInOut: Easing.bezier(0.65, 0, 0.35, 1),
  quartOut: Easing.bezier(0.25, 1, 0.5, 1),
  backSoft: Easing.bezier(0.34, 1.24, 0.64, 1),
};

export const phaseProgress = (
  frame: number,
  startFrame: number,
  durationFrames: number,
  easing: (t: number) => number = EASE.expoOut
): number => {
  if (durationFrames <= 0) return frame >= startFrame ? 1 : 0;
  return easing(clamp01((frame - startFrame) / durationFrames));
};

export const seededRand = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
};

export const PALETTE = {
  darkBg: "#111216",
  warmPaperBg: "#EFECE4",
  inkPrimary: "#1B1917",
  inkSecondary: "#5A534B",
  accentCrimson: "#B83B32",
  accentAmber: "#C76B2A",
  accentGold: "#D4A84E",
};

export const FONTS = {
  sans: '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif',
  serif: '"Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", Georgia, serif',
  displaySerif: 'Georgia, "Times New Roman", "Noto Serif SC", serif',
  handwriting: '"KaiTi", "STKaiti", "FangSong", "Noto Serif SC", cursive',
  mono: '"JetBrains Mono", "Consolas", monospace',
};
