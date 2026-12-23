import React from "react";
import { Easing } from "remotion";

// 共用颜色、曲线与文字样式。来自已归档的编辑部场景。
export const ED_COLORS = {
  // 亮调画廊 & 档案纸主轴
  studioPaper: "#ECECE8",
  paperCold: "#E6E7E9",
  paperWarm: "#F3EFE6",
  paperIvory: "#F7F5EE",
  paperCard: "#FAF9F5",
  manila: "#DDD3BC",
  inkBlack: "#111216",
  inkCharcoal: "#262932",
  inkMuted: "#626774",
  inkHairline: "rgba(17, 18, 22, 0.14)",

  // 克制高级情绪主色（每镜至多 1 个强调色）
  kleinBlue: "#1836F0",
  markerYellow: "#F4E821",
  editorialRed: "#C9241E",
  forestGreen: "#16844C",
  brassGold: "#C5983B",
  terracotta: "#C85A32",

  // 克制摄影棚深灰 & 真实代码语法高亮（非死黑）
  studioCharcoal: "#151820",
  filmBlack: "#090A0E",
  filmCharcoal: "#14171F",
  filmIvory: "#F3F1EA",
  filmMuted: "#8F96A6",
  filmHairline: "rgba(243, 241, 234, 0.14)",

  // 真实代码语法高亮（支持暗调微距与清透亮色模式）
  ideBg: "#121620",
  ideSidebar: "#0D1018",
  ideBorder: "rgba(255, 255, 255, 0.12)",
  ideKw: "#C792EA",
  ideFn: "#7AA8FF",
  ideStr: "#AEE282",
  ideNum: "#F78C6C",
  ideType: "#FFCB6B",
  ideComment: "#667085",
  ideText: "#E2E8F0",
  ideErr: "#F0444D",
  ideErrBg: "rgba(240, 68, 77, 0.14)",
  ideOk: "#24C97B",
  ideOkBg: "rgba(36, 201, 123, 0.13)",
} as const;

export const ED_FONTS = {
  serif: '"Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", Georgia, serif',
  sans: '"Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif',
  mono: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
  editorialEn: '"Bodoni MT Poster Compressed", Georgia, "Times New Roman", serif',
  impactEn: 'Impact, "Arial Narrow", "Noto Sans SC", sans-serif',
} as const;

export const ED_EASE = {
  /** 极速切入 + 长尾丝滑刹停（Apple / 影视 Speed Ramp） */
  snapOut: Easing.bezier(0.12, 1, 0.22, 1),
  /** 电影镜头沉稳推进（先轻启再丝滑落定） */
  cinemaGlide: Easing.bezier(0.22, 0.04, 0.18, 1),
  /** 重物砸落 / 冲击变形 */
  heavyOut: Easing.bezier(0.19, 1, 0.22, 1),
  /** 急加速甩镜 / 横摇 */
  whipInOut: Easing.bezier(0.74, 0, 0.24, 1),
  /** 柔和光学拉焦 */
  rackFocus: Easing.bezier(0.25, 0.85, 0.3, 1),
  smooth: Easing.bezier(0.37, 0, 0.63, 1),
  /** 荧光笔急扫 */
  marker: Easing.bezier(0.16, 0.94, 0.24, 1),
} as const;

export const ED_SPRING = {
  paperSlide: { damping: 20, stiffness: 155, mass: 0.95 },
  stampDrop: { damping: 14, stiffness: 220, mass: 0.9 },
  cardSnap: { damping: 18, stiffness: 195, mass: 0.85 },
  crisp: { damping: 22, stiffness: 245, mass: 0.72 },
  heavyClunk: { damping: 14, stiffness: 185, mass: 1.25 },
  gentle: { damping: 24, stiffness: 120, mass: 1.0 },
} as const;

/** 低频胶片定格步进量化器（约 3.75Hz，沉稳手工呼吸感不晃眼） */
export const quantizeBoil = (frame: number): number => Math.floor(frame / 8);

/** 12fps 机械走纸量化器 */
export const quantize12fps = (frame: number): number => Math.floor(frame / 2.5);

/** 确定性伪随机（0~1） */
export const seededRand = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

/** 优雅低频手工纸媒轻呼吸 */
export const posterBoil = (frame: number, seed = 1, ampPx = 0.85, ampDeg = 0.18) => {
  const step = quantizeBoil(frame);
  const rx = (seededRand(step * 17 + seed * 101) - 0.5) * 2 * ampPx;
  const ry = (seededRand(step * 31 + seed * 211) - 0.5) * 2 * ampPx;
  const rr = (seededRand(step * 47 + seed * 307) - 0.5) * 2 * ampDeg;
  return { x: rx, y: ry, rot: rr };
};

export const tallEditorialTitle = (
  size: number,
  color: string = ED_COLORS.inkBlack,
  scaleY = 1.24,
  scaleX = 0.84
): React.CSSProperties => ({
  fontFamily: ED_FONTS.serif,
  fontSize: size,
  fontWeight: 900,
  color,
  letterSpacing: "-0.02em",
  lineHeight: 1.0,
  display: "inline-block",
  transform: `scale(${scaleX}, ${scaleY})`,
  transformOrigin: "center center",
});


export const CINEMA_PALETTE = {
  obsidian: "#070709",
  charcoal: "#121216",
  slateDark: "#1B1B20",
  galleryPaper: "#EBE8E1",
  galleryPaperEdge: "#C5BFB4",
  ivory: "#F4F0E8",
  ivoryMuted: "rgba(244, 240, 232, 0.62)",
  ivoryFaint: "rgba(244, 240, 232, 0.20)",
  ink: "#141417",
  inkMuted: "#5B5955",
  inkFaint: "rgba(20, 20, 23, 0.16)",
  gold: "#D4A843",
  goldSoft: "#E6C77A",
  vermilion: "#B02E26",
  vermilionBright: "#D44034",
  pine: "#245C3A",
  porcelainBlue: "#264882",
} as const;
