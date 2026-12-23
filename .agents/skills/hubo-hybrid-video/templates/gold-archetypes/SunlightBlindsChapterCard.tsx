/**
 * 日光百叶章节卡 · 复制后按镜头改编（1920×1080，30 fps，135 帧）。
 * 三不改：光影层次、Multiply 压字、中英文逐字入焦错峰。
 * 三必改：章节文案、强调色、随下一镜转场调整的边缘像素节奏。
 */
import React from "react";
import { durationOf, frameSpan, type CueSpan } from "../core-kit/cueTiming";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { FilmGrainOverlay } from "../core-kit/FilmGrainOverlay";
import { clamp01, EASE, FONTS, phaseProgress, seededRand } from "../core-kit/motion";

export interface SunlightBlindsChapterCardProps {
  kicker?: string;
  title?: string;
  underlayEn?: string;
  accentColor?: string;
  showEdgeMosaic?: boolean;
  durationInFrames?: number;
  /** 局部帧。可直接传 cue.range()。 */
  reveal?: CueSpan;
  /** 每个元素为 [起笔帧, SVG 路径]，坐标系 612×496。 */
  kickerStrokes?: ReadonlyArray<readonly [number, string]>;
  paperSrc?: string;
  /** @deprecated Use kicker. */ stepBadge?: string;
  /** @deprecated Use title. */ mainTitle?: string;
  /** @deprecated Use underlayEn. */ subTitle?: string;
}

const WIDTH = 1920;
const HEIGHT = 1080;
const TILE = 46;
const LAST_FRAME = 134;

// Onsets belong to fixed cells. A new noise sample can change ink density only.
const columns = Math.ceil(WIDTH / TILE);
const edgeTiles = Array.from({ length: Math.ceil(HEIGHT / TILE) }, (_, row) => {
  const tiles = [];
  const y = row * TILE;
  const outsideCenter = (x: number, width: number) =>
    x + width <= 340 || x > 1580 || y + TILE <= 140 || y > 900;

  for (let col = 0; col < columns; col++) {
    const x = col * TILE;
    if (!outsideCenter(x, TILE)) continue;
    const id = row * columns + col;
    const depth = clamp01(Math.min(
      (x + TILE / 2) / 340, (WIDTH - x - TILE / 2) / 340,
      (y + TILE / 2) / 140, (HEIGHT - y - TILE / 2) / 180,
    ));
    if (seededRand(id * 7 + 1) > 0.035 + 0.24 * (1 - depth) ** 2) continue;
    const paired = x + 2 * TILE <= WIDTH && outsideCenter(x, 2 * TILE) && seededRand(id * 7 + 4) < 0.15;
    tiles.push({
      id, x, y, width: paired ? 2 * TILE : TILE,
      start: 26 + 5 * Math.floor(19 * seededRand(id * 7 + 2) ** 1.2),
      strength: 0.08 + 0.46 * seededRand(id * 7 + 3) ** 1.65,
    });
    if (paired) col++;
  }
  return tiles;
}).flat();

const EdgeMosaic: React.FC<{frame: number}> = ({frame}) => {
  if (frame <= 26) return null;
  const tick = Math.floor(frame / 5);
  const crossfade = phaseProgress(frame, tick * 5, 2, EASE.cubicInOut);
  return (
    <svg width={WIDTH} height={HEIGHT} aria-hidden
      style={{ position: "absolute", mixBlendMode: "multiply", filter: "blur(0.6px)" }}>
      {edgeTiles.map(({ id, x, y, width, start, strength }) => {
        const seed = id * 113 + tick;
        const a = seededRand(seed - 1);
        const flicker = a + (seededRand(seed) - a) * crossfade;
        const alpha = strength * phaseProgress(frame, start, 12, EASE.cubicInOut) * (0.87 + flicker * 0.13);
        return <rect key={id} x={x} y={y} width={width} height={TILE} fill={`rgba(52,47,43,${alpha})`} />;
      })}
    </svg>
  );
};

// The line box fixes the baseline while the ink inside each glyph comes into focus.
const FocusLine: React.FC<{ copy: string; ink: string; english?: boolean; frame: number; row?: 0 | 1 }> = ({ copy, ink, english = false, frame, row }) => {
  const glyphs = Array.from(copy);
  const focusWindow = english ? 24 : 28;
  const gaps = Math.max(0, glyphs.length - 1);
  const spread = Math.min(english ? 2.5 : 3, (focusWindow - 6) / Math.max(1, gaps));
  const focusTime = focusWindow - spread * gaps;
  const stacked=row!==undefined;
  const fit = Math.min(1, (english ? 13 : stacked ? 13 : 8) / Math.max(1, glyphs.length));
  return (
    <div lang={english ? "en" : "zh-CN"} style={{
      position: "absolute", top: stacked ? (english ? 700 : row === 0 ? 445 : 571) : english ? 570 : 460, left: english ? -4 : 0, width: "100%",
      textAlign: "center", whiteSpace: "pre", lineHeight: 1,
      fontFamily: english ? '"Bodoni MT Black", "Elephant", Georgia, serif' : FONTS.serif,
      fontSize: stacked ? (english ? 135 : 111) : english ? 184 : 162, fontWeight: 900, fontStyle: english ? "italic" : "normal",
      letterSpacing: english ? "-0.015em" : 0,
      transform: `scaleX(${(english ? 0.85 : 0.80) * fit}) scaleY(${stacked ? 1.04 : english ? 1.12 : 1.26})`,
    }}>
      {glyphs.map((glyph, i) => {
        const start = 4 + i * spread;
        const focus = phaseProgress(frame, start, focusTime, EASE.cubicInOut);
        const defocus = 1 - focus;
        return (
          <span key={i} style={{
            display: "inline-block",
            color: `color-mix(in srgb, ${english ? "#7A6A98" : "#6B648E"} ${defocus * 100}%, ${ink})`,
            opacity: phaseProgress(frame, start, Math.min(5, focusTime), EASE.cubicOut),
            filter: `blur(${16 * defocus}px)`,
            transform: `scale(${1 + (english ? 0.08 : 0.10) * defocus})`,
          }}>{glyph}</span>
        );
      })}
    </div>
  );
};

// Pen lifts in the reference lettering. Each entry is one continuous gesture.
const firstStepStrokes: ReadonlyArray<readonly [number, string]> = [
  [0, "M121 153 Q112 174 104 188 Q121 172 143 172 M125 177 L137 195"],
  [0.5, "M186 156 Q179 169 178 180 Q198 168 218 168 M195 174 Q200 186 210 193"],
  [1, "M127 224 Q160 215 190 217 Q190 232 171 246 L130 254 L110 284 Q159 272 202 271 Q232 268 244 282 Q240 310 212 330 Q200 333 185 312"],
  [1.5, "M160 221 Q157 294 149 402"],
  [2, "M156 283 Q123 313 71 353"],
  [2.5, "M229 276 C259 293 324 255 359 264"],
  [3, "M420 204 L417 248 M379 263 Q442 245 499 237"],
  [3.25, "M459 161 Q451 194 451 232 M455 209 Q471 196 493 198"],
  [3.5, "M449 242 L442 308 M415 281 Q408 293 408 303"],
  [4, "M490 276 Q440 338 363 406"],
];

const BrushKicker: React.FC<{
  copy: string; ink: string; frame: number; paths?: SunlightBlindsChapterCardProps["kickerStrokes"];
}> = ({ copy, ink, frame, paths }) => {
  const numerals: Record<string, typeof firstStepStrokes> = {
    "二": [[2.2,"M252 231 Q296 218 338 220"], [2.7,"M234 320 Q303 300 363 304"]],
    "三": [[2.1,"M254 217 Q298 207 340 205"], [2.4,"M261 263 Q292 256 333 252"], [2.8,"M228 328 Q307 310 359 310"]],
  };
  const strokes = paths ?? (copy === "第一步" ? firstStepStrokes :
    /^第[二三]步$/.test(copy) ? [...firstStepStrokes.slice(0,5), ...numerals[copy[1]], ...firstStepStrokes.slice(6)] : null);
  const clipId = React.useId().replace(/:/g, "");
  const glyphs = Array.from(copy);
  const customAdvance = Math.min(150, 450 / Math.max(1, glyphs.length));
  const sparks = [
    "M480 120 Q474 126 467 118 L436 92 Q427 83 433 77 Q440 72 447 80 L478 108 Q485 114 480 120Z",
    "M512 106 Q504 111 501 102 L496 34 Q496 24 504 23 Q511 23 512 32 L517 97 Q517 103 512 106Z",
    "M539 117 Q532 114 537 105 L566 69 Q575 58 582 66 Q587 70 581 78 L549 115 Q545 121 539 117Z",
  ];
  return (
    <svg aria-label={copy} width={327} height={265} viewBox="0 0 612 496"
      style={{ position: "absolute", left: 811, top: 214, overflow: "visible", color: ink }}>
      <defs>
        {[8, 10].map((start, i) => (
          <clipPath key={i} id={`${clipId}-line-${i}`}>
            <rect x="27" y="392" width={520 * phaseProgress(frame, start, 5, EASE.cubicOut)} height="102" />
          </clipPath>
        ))}
        {sparks.map((_, i) => {
          const p = phaseProgress(frame, 11 + i * 2, 5, EASE.cubicOut);
          return <clipPath key={i} id={`${clipId}-spark-${i}`}><rect x="425" y={127 - 112 * p} width="168" height={112 * p} /></clipPath>;
        })}
      </defs>
      <g transform="rotate(-4 300 282)" fill="none" stroke="currentColor" strokeWidth="22"
        strokeLinecap="round" strokeLinejoin="round" fontFamily={FONTS.handwriting}>
        {strokes ? strokes.map(([start, d], i) => {
          const p = phaseProgress(frame, start, 4, EASE.cubicOut);
          return <path key={i} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} opacity={clamp01(p * 6)} />;
        }) : glyphs.map((glyph, i) => {
          const p = phaseProgress(frame, (i / Math.max(1, glyphs.length - 1)) * 4, 4, EASE.cubicOut);
          const x = 282 + (i - (glyphs.length - 1) / 2) * customAdvance;
          return (
            <svg key={i} x={x - customAdvance / 2} y={135} width={customAdvance * p}
              height={278} overflow="hidden">
              <text textAnchor="middle" fontSize={112} fill="currentColor" stroke="none"
                transform={`translate(${customAdvance / 2} 239) scale(${customAdvance / 112} 2)`}>
                {glyph}
              </text>
            </svg>
          );
        })}
      </g>
      <g fill="currentColor">
        <path clipPath={`url(#${clipId}-line-0)`} d="M41 424 Q270 393 529 411 C545 412 550 436 531 437 Q282 418 44 450 C29 452 26 427 41 424Z" />
        <path clipPath={`url(#${clipId}-line-1)`} d="M110 471 Q295 444 491 463 C505 465 503 480 490 479 Q295 462 114 487 C102 489 98 475 110 471Z" />
        {sparks.map((d, i) => <path key={i} clipPath={`url(#${clipId}-spark-${i})`} d={d}
          stroke="currentColor" strokeWidth={3.5} strokeLinejoin="round" />)}
      </g>
    </svg>
  );
};

// Preserve an author's line break. For long titles prefer a nearby punctuation or phrase boundary.
function titleLines(text: string) {
  const explicit = text.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
  if (explicit.length>2 || !explicit.length) throw new Error("章节标题需为一到两行非空文字");
  const glyphs = Array.from(explicit[0]);
  if (explicit.length===2 || glyphs.length<=10) return explicit;
  const mid = Math.ceil(glyphs.length/2);
  const candidates = glyphs.map((ch,i)=>({at:i+1,
    score:Math.abs(i+1-mid) - (/[\s，、。！？：]/u.test(ch) ? 3.5 :
      /^(为什么|怎么|如何|需要|才能|能否|可以|到底|却|还是|以及)/.test(glyphs.slice(i+1).join("")) ? 3 : 0)
  })).filter(v=>Math.abs(v.at-mid)<=3 && !/[，。！？：、]/u.test(glyphs[v.at]??""));
  const cut = candidates.sort((a,b)=>a.score-b.score)[0]?.at ?? mid;
  return [glyphs.slice(0,cut).join("").trim(),glyphs.slice(cut).join("").trim()];
}

export const SunlightBlindsChapterCard: React.FC<SunlightBlindsChapterCardProps> = ({
  stepBadge, mainTitle, subTitle,
  kicker = stepBadge ?? "第一步", title = mainTitle ?? "明确学习目标", underlayEn = subTitle ?? "Step one",
  accentColor = "#D66B14", showEdgeMosaic = true, durationInFrames = 135, reveal, kickerStrokes,
  paperSrc = "assets/paper_fiber_warm_1920x1080.jpg",
}) => {
  const local = useCurrentFrame();
  const lines = titleLines(title);
  const duration = durationOf(durationInFrames, "SunlightBlindsChapterCard");
  const [a,b] = frameSpan(reveal,[0,32*(duration-1)/LAST_FRAME],duration,"reveal");
  // The entrance and the reading hold can be stretched independently.
  const frame = local <= b ? 32 * (local-a) / (b-a)
    : 32 + (LAST_FRAME-32) * (local-b) / Math.max(1,duration-1-b);
  const shot = clamp01(frame / LAST_FRAME);
  const hold = phaseProgress(frame, 34, LAST_FRAME - 34, EASE.cubicInOut);
  return (
    <AbsoluteFill style={{ overflow: "hidden", isolation: "isolate", backgroundColor: "#E8E2D7" }}>
      <Img src={staticFile(paperSrc)} style={{
        width: "100%", height: "100%", objectFit: "cover", opacity: 0.94,
        filter: "sepia(0.03) saturate(0.86) contrast(1.08) brightness(0.98)",
        transform: `scale(${1.06 + 0.035 * shot})`,
      }} />
      <FilmGrainOverlay opacity={0.14} />
      {showEdgeMosaic && <EdgeMosaic frame={frame} />}
      <AbsoluteFill style={{ transform: `translate(${2 * hold}px, ${-2 * hold}px) scale(${1.17 - 0.092 * hold})` }}>
        <FocusLine frame={frame} row={lines.length>1 ? 1 : undefined} copy={underlayEn} ink={accentColor} english />
        {kicker && <BrushKicker frame={frame} paths={kickerStrokes} copy={kicker} ink={`color-mix(in srgb, ${accentColor} 76%, #F6A419)`} />}
        {lines.map((line,i) => <FocusLine key={i} frame={frame} copy={line} ink="#11100E"
          row={lines.length===1 ? undefined : i===0 ? 0 : 1} />)}
      </AbsoluteFill>
      <AbsoluteFill style={{
        pointerEvents: "none", mixBlendMode: "multiply",
        // The shallow upper penumbra and steeper lower penumbra open into a wedge of sunlight.
        backgroundImage: [
          "linear-gradient(132deg, rgba(255,250,242,0) 51%, rgba(117,103,91,0.06) 54.5%, rgba(108,96,86,0.34) 58.5%, rgba(82,72,66,0.70) 63%, rgba(66,59,54,0.82) 68%, rgba(54,48,44,0.88) 100%)",
          "linear-gradient(154deg, rgba(58,53,50,0.82) 0%, rgba(72,65,60,0.78) 22%, rgba(108,99,91,0.62) 32%, rgba(132,120,110,0.28) 41%, rgba(255,250,242,0) 50%)",
        ].join(", "),
        backgroundSize: "calc(100% + 64px) 100%", backgroundRepeat: "no-repeat",
        backgroundPosition: `${-32 + 28 * shot}px center`,
      }} />
    </AbsoluteFill>
  );
};
