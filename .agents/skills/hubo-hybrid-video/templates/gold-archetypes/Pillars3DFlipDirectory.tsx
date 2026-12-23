/**
 * 三柱议题目录 · 1920×1080 / 30fps / 240 帧。复制本镜头时遵循「三不改，三必改」。
 * 三不改：3D 阶梯体量光影、相机焦段虚实、粒子景深。
 * 三必改：三卡议题文案、三组强调色、运镜与移焦的帧点。
 */
import React from "react";
import { durationOf, frameList, shotClock } from "../core-kit/cueTiming";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { FilmGrainOverlay } from "../core-kit/FilmGrainOverlay";
import { clamp01, EASE, FONTS, phaseProgress, seededRand } from "../core-kit/motion";

export interface PillarCardItem {
  kicker: string;
  kickerAccentChar?: string;
  keyword: string;
  themeHex: string;
  glowHex: string;
  /** 柱顶相对舞台中心的纵向位置，向下为正。 */
  heightOffsetPx: number;
}

export type PillarInput = PillarCardItem | {
  title: string; color?: string; kicker?: string; glowHex?: string;
  heightOffsetPx?: number; kickerAccentChar?: string;
};

export interface Pillars3DFlipDirectoryProps {
  items?: readonly PillarInput[];
  durationInFrames?: number;
  /** overview 依次点题，debut 总览后落到指定项，callback 回访时不再翻牌。 */
  mode?: "overview" | "debut" | "callback" | "intro_step1" | "callback_step3" | "card2" | "card3";
  /** 镜头局部帧，按此处启动移焦。与 focusOrder 一一对应。 */
  focusFrames?: readonly number[];
  focusOrder?: readonly number[];
  /** 均从 0 计数。 */
  focusIndex?: number;
  fromIndex?: number;
  transitionFrames?: number;
  theme?: "cinema" | "paper" | "slate";
}

const DEFAULT_PILLARS: readonly PillarCardItem[] = [
  { kicker: "亏的是什么", kickerAccentChar: "亏", keyword: "钱", themeHex: "#E83B3B", glowHex: "#FFAAAD", heightOffsetPx: 238 },
  { kicker: "从哪儿赚到", keyword: "钱", themeHex: "#42E876", glowHex: "#CEFF9E", heightOffsetPx: 118 },
  { kicker: "怎么算出来", keyword: "估值", themeHex: "#F0C65B", glowHex: "#FFF0B3", heightOffsetPx: 238 },
];

type FocusWeights = [number, number, number];
type CameraPose = {
  camX: number;
  camY: number;
  camScale: number;
  camRotY: number;
  crane: number;
};

const CAMERA_STOPS: (CameraPose & { frame: number })[] = [
  { frame:   0, camX:  395, camY:    0, camScale: 1.20, camRotY:   9,   crane: 0 },
  { frame:  24, camX:  410, camY:   10, camScale: 1.24, camRotY:   7,   crane: 0 },
  { frame:  41, camX:  420, camY:    6, camScale: 1.26, camRotY:   5.5, crane: 0 },
  { frame:  55, camX:   52, camY:   32, camScale: 1.24, camRotY:   2,   crane: 0 },
  { frame:  66, camX:   12, camY:   36, camScale: 1.27, camRotY:   1.5, crane: 0 },
  { frame: 108, camX:  -14, camY:   40, camScale: 1.31, camRotY:  -1.5, crane: 0 },
  { frame: 124, camX: -365, camY:   12, camScale: 1.25, camRotY: -10,   crane: 0 },
  { frame: 154, camX: -385, camY:   14, camScale: 1.30, camRotY: -12,   crane: 0 },
  { frame: 168, camX:    0, camY:  -22, camScale: 1.03, camRotY:   0,   crane: 0 },
  { frame: 210, camX:    0, camY:  -16, camScale: 1.08, camRotY:   0,   crane: 0 },
  { frame: 240, camX:  390, camY:    4, camScale: 1.26, camRotY:   9,   crane: 0 },
];

// 同向帧点共享切线，横移接入慢推时保留速度。反向时切线归零，避免越过目标。
const cameraVelocity = (index: number, key: keyof CameraPose): number => {
  const prev = CAMERA_STOPS[index - 1];
  const here = CAMERA_STOPS[index];
  const next = CAMERA_STOPS[index + 1];
  if (!prev || !next) return 0;
  const incoming = (here[key] - prev[key]) / (here.frame - prev.frame);
  const outgoing = (next[key] - here[key]) / (next.frame - here.frame);
  return incoming * outgoing > 0 ? 2 * incoming * outgoing / (incoming + outgoing) : 0;
};

const evaluateCamera = (frame: number): CameraPose => {
  const end = CAMERA_STOPS.findIndex((stop, i) => i > 0 && frame <= stop.frame);
  if (end < 0) return CAMERA_STOPS[CAMERA_STOPS.length - 1];
  const from = CAMERA_STOPS[end - 1];
  const to = CAMERA_STOPS[end];
  const duration = to.frame - from.frame;
  const t = clamp01((frame - from.frame) / duration);
  const sample = (key: keyof CameraPose) =>
    from[key] + (to[key] - from[key]) * t * t * (3 - 2 * t)
    + duration * (cameraVelocity(end - 1, key) * t * (1 - t) ** 2
      - cameraVelocity(end, key) * (1 - t) * t ** 2);
  return {
    camX: sample("camX"), camY: sample("camY"), camScale: sample("camScale"),
    camRotY: sample("camRotY"), crane: sample("crane"),
  };
};

const FOCUS_PULLS: { start: number; end: number; weights: FocusWeights }[] = [
  { start: 16, end: 21, weights: [1, 0, 0] },
  { start: 45, end: 55, weights: [0, 1, 0] },
  { start: 108, end: 124, weights: [0, 0, 1] },
  { start: 154, end: 168, weights: [1, 1, 1] },
  { start: 210, end: 240, weights: [1, 0, 0] },
];

const OPENING_FOCUS: FocusWeights = [1, 0.48, 0.14];

const focusAt = (frame: number, column: number) => {
  let focus = OPENING_FOCUS[column];
  for (const pull of FOCUS_PULLS) {
    if (frame <= pull.start) break;
    const target = pull.weights[column];
    if (frame < pull.end) {
      return focus + (target - focus) * phaseProgress(frame, pull.start, pull.end - pull.start, EASE.cubicInOut);
    }
    focus = target;
  }
  return focus;
};

const CARD_WIDTH = 348;
const CARD_HEIGHT = 452;
const PEDESTAL_WIDTH = 274;
const PEDESTAL_DEPTH = 210;
const PEDESTAL_HEIGHT = 580;
const GAP = 16;
const COLUMN_SPACING = 378;
const CARD_EDGE = 3;
const ENTRANCE_END = 24;
// 上升先提速再收稳，三柱在同一镜头内追上同一个落点。
const liftClock = (frame: number) => clamp01(frame / ENTRANCE_END) ** 2.3;
const plane: React.CSSProperties = { position: "absolute", boxSizing: "border-box", backfaceVisibility: "hidden" };
const space: React.CSSProperties = { position: "absolute", transformStyle: "preserve-3d" };
const tint = (hex: string, amount: number) =>
  `color-mix(in srgb, ${hex} ${amount * 100}%, transparent)`;

const Pedestal: React.FC<{ face: React.CSSProperties; pedestalLag: number }> = ({ face, pedestalLag }) => {
  const side: React.CSSProperties = {
    ...face, top: 0, left: (PEDESTAL_WIDTH - PEDESTAL_DEPTH) / 2, width: PEDESTAL_DEPTH, height: PEDESTAL_HEIGHT,
    background: "linear-gradient(180deg, #34383E 0%, #1D1F24 34%, #0A0B0D 68%, #040406 92%)",
  };
  return (
    <div style={{
      ...space, left: (CARD_WIDTH - PEDESTAL_WIDTH) / 2, width: PEDESTAL_WIDTH, height: PEDESTAL_HEIGHT,
      transform: `translateY(${pedestalLag}px)`,
    }}>
      <div style={{ ...side, transform: `translateX(${-PEDESTAL_WIDTH / 2}px) rotateY(-90deg)` }} />
      <div style={{ ...side, transform: `translateX(${PEDESTAL_WIDTH / 2}px) rotateY(90deg)` }} />
      <div style={{
        ...face, inset: 0, transform: `translateZ(${PEDESTAL_DEPTH / 2}px)`,
        background: "linear-gradient(180deg, #4C5057 0%, #2C2F34 30%, #111316 62%, #040406 88%)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.10)",
      }} />
      <div style={{
        ...face, top: 0, width: PEDESTAL_WIDTH, height: PEDESTAL_DEPTH,
        transformOrigin: "50% 0", transform: `translateZ(${-PEDESTAL_DEPTH / 2}px) rotateX(90deg)`,
        background: "linear-gradient(160deg, #747980 0%, #555A61 100%)",
      }} />
    </div>
  );
};

// 前景纸片沿卡边掠过，字后的细纸片可以穿过中轴。所有轨道可按帧复现。
const makeShards = (lanes: number[], foreground: boolean) =>
  Array.from({ length: 4 }, (_, column) => lanes.map((lane, i) => {
    const seed = 177 + column * 463 + i * 31 + (foreground ? 2309 : 0);
    return {
      x: CARD_WIDTH * (lane + (seededRand(seed) - 0.5) * 0.045),
      width: foreground ? 28 + 22 * seededRand(seed + 1) : 16 + 15 * seededRand(seed + 1),
      height: foreground ? 15 + 11 * seededRand(seed + 2) : 9 + 9 * seededRand(seed + 2),
      phase: ((i + seededRand(seed + 3) * 0.7) / lanes.length + column * 0.19) % 1,
      period: (foreground ? 112 : 160) + 84 * seededRand(seed + 4),
      depth: foreground ? 18 + 26 * seededRand(seed + 5) : -30 + 18 * seededRand(seed + 5),
      tilt: -54 + 108 * seededRand(seed + 6),
      blur: foreground ? 0.15 + 0.35 * seededRand(seed + 7) : 0,
    };
  }));

const BACKGROUND_SHARDS = makeShards([0.06, 0.71, 0.25, 0.89, 0.39, 0.14, 0.81, 0.53, 0.94, 0.32, 0.65, 0.46, 0.77], false);
const FOREGROUND_SHARDS = makeShards([-0.06, 0.09, 0.21, 0.38, 0.64, 0.82, 0.94, 1.06, 0.14], true);
const DUST = Array.from({ length: 4 }, (_, column) => Array.from({ length: 14 }, (_, i) => {
  const seed = 607 + column * 379 + i * 19;
  return {
    x: seededRand(seed) * CARD_WIDTH, phase: seededRand(seed + 1),
    size: 0.8 + 1.4 * seededRand(seed + 2), period: 205 + 95 * seededRand(seed + 3),
  };
}));

type ParticlesProps = { item: PillarCardItem; index: number; frame: number; foreground?: boolean };
const PaperShards: React.FC<ParticlesProps> = ({ item, index, frame, foreground = false }) => {
  const shards = foreground ? FOREGROUND_SHARDS[index] : BACKGROUND_SHARDS[index];
  return (
    <div aria-hidden="true" style={{
      position: "absolute", inset: 0, perspective: 650, pointerEvents: "none",
      overflow: foreground ? "visible" : "hidden",
    }}>
      {!foreground && DUST[index].map((dust, i) => {
        const drift = (dust.phase + frame / dust.period) % 1;
        return <div key={`dust-${i}`} style={{
          position: "absolute", left: dust.x + 7 * Math.sin(2 * Math.PI * drift + i),
          top: (1 - drift) * CARD_HEIGHT, width: dust.size, height: dust.size, borderRadius: "50%",
          background: item.glowHex, opacity: 0.27 * Math.sin(Math.PI * drift) ** 2,
          boxShadow: `0 0 3px ${item.themeHex}`,
        }} />;
      })}
      {shards.map((shard, i) => {
        const drift = (shard.phase + frame / shard.period) % 1;
        const angle = 2 * Math.PI * drift;
        const sway = Math.sin(angle + i);
        const z = shard.depth + 12 * Math.cos(angle + i);
        const glint = 0.68 + 0.32 * Math.cos(angle + i) ** 2;
        return <div key={i} style={{
          position: "absolute", width: shard.width, height: shard.height,
          left: shard.x - shard.width / 2, top: (1 - drift) * (CARD_HEIGHT + 44) - 22 - shard.height / 2,
          transform: `translate3d(${(foreground ? 20 : 16) * sway}px, 0, ${z}px) rotateZ(${shard.tilt + 25 * sway}deg) rotateY(${53 * Math.cos(angle + i)}deg) rotateX(${46 * sway}deg)`,
          opacity: Math.sin(Math.PI * drift) * glint * (foreground ? 0.96 : 0.92),
          filter: `blur(${shard.blur}px)`,
          background: `linear-gradient(118deg, ${item.themeHex} 0%, ${item.glowHex} 22%, #FFFFFF 40% 60%, ${item.glowHex} 78%, ${item.themeHex} 100%)`,
          boxShadow: foreground
            ? `0 0 6px #FFFFFF, 0 0 16px ${tint(item.glowHex, 0.88)}, 0 0 28px ${tint(item.themeHex, 0.58)}`
            : `0 0 4px #FFFFFF, 0 0 12px ${tint(item.themeHex, 0.82)}`,
        }} />;
      })}
    </div>
  );
};

const CARD_PALETTES: Record<string, { body: string; ink: string }> = {
  "#E83B3B": { body: "#18080A", ink: "linear-gradient(110deg, #B81D24 8%, #FF4B55 52%, #FFE5E7 96%)" },
  "#42E876": { body: "#08160C", ink: "linear-gradient(122deg, #1ED454 5%, #72FF89 40%, #F7FFE6 64%, #4AF27A 96%)" },
  "#F0C65B": { body: "#161207", ink: "linear-gradient(132deg, #C7922E 0%, #F7D472 24%, #FFFDF5 44%, #FFF6D0 52%, #E2B03E 74%, #FFEB9E 100%)" },
};

const CardType: React.FC<{ item: PillarCardItem; ink: string }> = ({ item, ink }) => {
  const { kicker, kickerAccentChar = "", keyword, themeHex, glowHex } = item;
  const accentAt = kickerAccentChar ? kicker.indexOf(kickerAccentChar) : -1;
  const letters = Array.from(keyword).length;
  const single = letters === 1;
  return (
    <div style={{ position: "absolute", inset: 0, textAlign: "center" }}>
      <div style={{
        position: "absolute", top: 52, width: "100%", fontFamily: FONTS.sans,
        fontSize: Math.min(34, (CARD_WIDTH - 34) / Math.max(1, Array.from(kicker).length)),
        fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15, color: "#F2F0EB", whiteSpace: "nowrap",
      }}>
        {accentAt < 0 ? kicker : <>
          {kicker.slice(0, accentAt)}
          <span style={{
            background: "#D91E26", borderRadius: 2, padding: "1px 5px", fontWeight: 800,
            display: "inline-block", lineHeight: 1.02,
          }}>{kickerAccentChar}</span>
          {kicker.slice(accentAt + kickerAccentChar.length)}
        </>}
      </div>
      <div style={{ position: "absolute", inset: "112px 0 18px", display: "grid", placeItems: "center" }}>
        <div style={{
          display: "grid", whiteSpace: "nowrap",
          fontFamily: single ? `"STXingkai", "华文行楷", ${FONTS.handwriting}` : `"Source Han Sans SC", "Noto Sans SC", "Microsoft YaHei", "SimHei", sans-serif`,
          fontSize: single ? 216 : Math.min(148, (CARD_WIDTH - 28) / Math.max(1, letters)),
          fontWeight: 900, lineHeight: 1.12, letterSpacing: single ? 0 : "-0.04em",
          transform: single ? "rotate(-5deg) scale(1.0, 1.04)" : "scale(0.92, 1.24)",
        }}>
          <span aria-hidden="true" style={{
            gridArea: "1 / 1", color: themeHex, opacity: 0.72, filter: "blur(10px)",
            textShadow: `0 0 18px ${glowHex}, 0 0 40px ${themeHex}`,
          }}>{keyword}</span>
          <span style={{
            gridArea: "1 / 1", position: "relative", backgroundImage: ink,
            backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent",
            filter: `drop-shadow(0 0 8px ${tint(glowHex, 0.75)})`,
          }}>{keyword}</span>
        </div>
      </div>
    </div>
  );
};

const openingFlip = (frame: number, index: number) => {
  const start = 3 * index;
  const edge = 9 + 2 * index;
  const end = 22 + index;
  const windup = clamp01((frame - start) / (edge - start));
  const settle = clamp01((frame - edge) / (end - edge));
  // 背字先停留几帧。侧边经过镜头后保留转速，再缓缓收正。
  const toEdge = windup ** 4 * (4 - 3 * windup);
  const toFront = 0.3 * EASE.cubicOut(settle) + 0.7 * settle * settle * (3 - 2 * settle);
  return -175 + 79 * toEdge + 96 * toFront;
};

const FloatingCard: React.FC<{ item: PillarCardItem; index: number; frame: number; face: React.CSSProperties }> =
  ({ item, index, frame, face }) => {
    const flip = openingFlip(frame, index);
    const hover = Math.sin(frame * 0.06 + index * 1.9) * 4;
    const edge: React.CSSProperties = {
      ...face, background: "linear-gradient(90deg, #15171A, #45494C 48%, #1C1E21)",
    };
    const side = { ...edge, top: 0, left: (CARD_WIDTH - CARD_EDGE) / 2, width: CARD_EDGE, height: CARD_HEIGHT };
    const cap = { ...edge, left: 0, top: (CARD_HEIGHT - CARD_EDGE) / 2, width: CARD_WIDTH, height: CARD_EDGE };
    const palette = CARD_PALETTES[item.themeHex.toUpperCase()] ?? {
      body: `color-mix(in srgb, ${item.themeHex} 9%, #08090B)`,
      ink: `linear-gradient(110deg, ${item.themeHex} 8%, ${item.glowHex} 72%, #FFFDF2 98%)`,
    };
    const glass = `radial-gradient(ellipse 76% 71% at 51% 59%, ${tint(item.themeHex, 0.33)}, transparent 96%), ${tint(palette.body, 0.87)}`;
    return (
      <div style={{
        ...space, top: -CARD_HEIGHT - GAP, width: CARD_WIDTH, height: CARD_HEIGHT,
        transform: `translateY(${hover}px) rotateY(${flip}deg)`,
      }}>
        <div style={{ ...side, transform: `translateX(${-CARD_WIDTH / 2}px) rotateY(-90deg)` }} />
        <div style={{ ...side, transform: `translateX(${CARD_WIDTH / 2}px) rotateY(90deg)` }} />
        <div style={{ ...cap, transform: `translateY(${-CARD_HEIGHT / 2}px) rotateX(90deg)` }} />
        <div style={{ ...cap, transform: `translateY(${CARD_HEIGHT / 2}px) rotateX(-90deg)` }} />
        {(["back", "front"] as const).map((sideName) => {
          const back = sideName === "back";
          return (
            <div key={sideName} aria-hidden={back || undefined} style={{
              ...face, inset: 0,
              transform: `rotateY(${back ? 180 : 0}deg) translateZ(${CARD_EDGE / 2}px)`,
              filter: back ? `${face.filter} brightness(0.56) contrast(0.95) saturate(0.86)` : face.filter,
            }}>
              <div style={{ position: "absolute", inset: 0, transform: back ? "scaleX(-1)" : undefined }}>
                <div style={{
                  position: "absolute", inset: 0, overflow: "hidden", borderRadius: 3,
                  border: "1px solid rgba(255,255,255,0.035)", background: glass,
                  boxShadow: "inset 0 0 32px rgba(0,0,0,0.62)",
                }}>
                  <PaperShards item={item} index={index} frame={frame} />
                  <CardType item={item} ink={palette.ink} />
                </div>
                <PaperShards item={item} index={index} frame={frame} foreground />
                {back && <div style={{
                  position: "absolute", inset: 0, borderRadius: 3,
                  background: "linear-gradient(125deg, #04060A52, #04060A24 45%, #04060A44)",
                }} />}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

const palette = ["#E83B3B", "#42E876", "#F0C65B", "#77B6F9"];
const toCard = (item: PillarInput, i: number, items: readonly PillarInput[]): PillarCardItem => {
  const card = "keyword" in item ? item : {
    keyword: item.title, kicker: item.kicker ?? String(i + 1).padStart(2, "0"),
    themeHex: item.color ?? palette[i], glowHex: item.glowHex ?? "#FFF3D2",
    kickerAccentChar: item.kickerAccentChar,
    heightOffsetPx: item.heightOffsetPx ?? (Math.abs(i - (items.length - 1) / 2) < .8 ? 156 : 238),
  };
  if (!card.keyword.trim() || !Number.isFinite(card.heightOffsetPx)) throw new Error("柱台缺少标题或高度无效");
  return card;
};

function director(local: number, n: number, props: Pillars3DFlipDirectoryProps, duration: number) {
  const { mode = "overview", transitionFrames = 16, focusFrames } = props;
  const callback = ["callback", "callback_step3", "card2", "card3"].includes(mode);
  const target = props.focusIndex ?? (mode === "card2" ? 1 : mode === "card3" || mode === "callback_step3" ? 2 : 0);
  const order = props.focusOrder ?? (mode === "overview" ? Array.from({length:n}, (_, i)=>i) : [target]);
  const from = callback ? props.fromIndex ?? (target > 0 ? target-1 : Math.min(1,n-1)) : -1;
  if (!order.length || [...order,...(callback ? [from] : [])].some(i=>!Number.isInteger(i)||i<0||i>=n)) {
    throw new Error("柱台索引越界，请使用 0 到 items.length - 1");
  }
  if (!Number.isInteger(transitionFrames) || transitionFrames < 1) throw new Error("移焦时长必须是正整数");
  const starts = focusFrames ?? order.map((_,i) => Math.floor(duration * (
    callback ? .04 : mode === "overview" ? .19 + .72*i/order.length : .47)));
  frameList(starts,duration,"focusFrames");
  if (starts.length !== order.length) throw new Error("focusFrames 与 focusOrder 数量不一致");
  const middle = (n-1)/2;
  let x = from < 0 ? 0 : (middle - from) * COLUMN_SPACING * .88;
  let zoom = from < 0 ? Math.min(1.12, 3.3/n) : 1.03;
  const weights = Array.from({length:n},(_,i) => from < 0 || i===from ? 1 : .15);
  for (let i=0;i<order.length;i++) {
    const stop = starts[i], next = starts[i+1] ?? duration - 1;
    const p = phaseProgress(local, stop, Math.min(transitionFrames, next-stop), EASE.cubicInOut);
    x += ((middle-order[i]) * COLUMN_SPACING * 1.04 - x)*p;
    zoom += (1.22-zoom)*p;
    for (let k=0;k<n;k++) weights[k] += ((k===order[i] ? 1 : .06) - weights[k])*p;
  }
  const camera = {camX:x, camY:10, camScale:zoom+.038*local/duration, camRotY:x/54, crane:0};
  return {camera, weights, callback};
}

export const Pillars3DFlipDirectory: React.FC<Pillars3DFlipDirectoryProps> = (props) => {
  const local = useCurrentFrame();
  const duration = durationOf(props.durationInFrames ?? 240, "Pillars3DFlipDirectory");
  const items = (props.items ?? DEFAULT_PILLARS).map(toCard);
  if (items.length < 2 || items.length > 4) throw new Error("柱台仅支持 2 至 4 项");
  // Preserve the original three-card camera path for existing shots.
  const custom = props.mode != null || props.focusOrder != null || props.focusFrames != null ||
    props.focusIndex != null || items.length !== 3;
  const rig = custom ? director(local,items.length,props,duration) : null;
  const frame = shotClock(local,duration,240) + (rig?.callback ? 48 : 0);
  const camera = rig?.camera ?? evaluateCamera(frame);
  const bg = props.theme === "paper" ? "#958878 0%, #504236 45%, #181411 100%" :
    props.theme === "slate" ? "#515F75 0%, #2D3544 40%, #0B0E14 100%" :
    "#343538 0%, #242528 38%, #141517 72%, #09090B 100%";
  const liftTime = liftClock(frame);
  // 镜头随柱子上升一小段，使首帧的红卡背字已经越过画底。
  const cameraY = camera.camY - 140 * (1 - EASE.cubicOut(liftTime));
  const horizon = 54 - 16 * phaseProgress(frame, 41, 14, EASE.cubicInOut);
  return (
    <AbsoluteFill style={{
      overflow: "hidden", background: `radial-gradient(ellipse 96% 88% at 50% 8%, ${bg})`,
    }}>
      <AbsoluteFill style={{ perspective: 1180, perspectiveOrigin: `50% ${horizon}%` }}>
        <AbsoluteFill style={{
          transformStyle: "preserve-3d",
          transform: `translate3d(${camera.camX}px, ${cameraY}px, ${-40 * camera.crane}px) scale3d(${camera.camScale}, ${camera.camScale}, ${camera.camScale}) rotateX(${-2 * camera.crane}deg) rotateY(${camera.camRotY}deg)`,
        }}>
          {items.map((item, index) => {
            const focus = rig?.weights[index] ?? focusAt(frame, index);
            const start = index * 3;
            const startTime = liftClock(start);
            const rise = 570 * (1 - EASE.cubicOut(clamp01((liftTime - startTime) / (1 - startTime))));
            const pedT = clamp01((frame - (start + 9)) / 18);
            const pedestalLag = 460 * (1 - EASE.cubicInOut(pedT));
            // 在各个面上处理景深，保留父节点的三维透视和背面剔除。
            const face: React.CSSProperties = {
              ...plane,
              filter: `blur(${3.2 * (1 - focus)}px) brightness(${0.33 + 0.67 * focus})`,
              opacity: index === 0 ? 1 : phaseProgress(frame, start - 1, 2, EASE.cubicInOut),
            };
            return (
              <div key={index} style={{
                ...space, left: `calc(50% - ${CARD_WIDTH / 2}px)`, top: "50%", width: CARD_WIDTH,
                transform: `translate3d(${(index - (items.length - 1) / 2) * COLUMN_SPACING}px, ${item.heightOffsetPx + rise}px, 0)`,
              }}>
                <Pedestal face={face} pedestalLag={pedestalLag} />
                <FloatingCard item={item} index={index} frame={frame} face={face} />
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 84% 84% at 50% 38%, transparent 56%, #0202034A 100%)" }} />
      <FilmGrainOverlay opacity={0.065} />
    </AbsoluteFill>
  );
};

export const ThreePillars = Pillars3DFlipDirectory;
