/// <reference lib="dom" />
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { durationOf, frameSpan, shotClock, type CueSpan } from "../core-kit/cueTiming";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { EASE, FONTS, HEIGHT, WIDTH, clamp01, phaseProgress, seededRand } from "../core-kit/motion";
import { FilmGrainOverlay } from "../core-kit/FilmGrainOverlay";

type CaptionCue = { from: number; until: number; text: string };

export interface TiltedNewsScanHighlightProps {
  breadcrumb?: string;
  headlinePrefix?: string;
  headlineHighlight?: string;
  headlineSuffix?: string;
  metaDate?: string;
  bodyLead?: string;
  bodyHighlight?: string;
  bodyTail?: string;
  bodySecondParagraph?: string;
  accentGlowHex?: string;
  /** @deprecated Use accentGlowHex. */
  accentMosaicHex?: string;
  captions?: readonly CaptionCue[];
  photoStrip?: string;
  durationInFrames?: number;
  /** Cue spans use local sequence frames. End is exclusive. */
  whip?: CueSpan;
  highlightSweep?: CueSpan;
  pan?: CueSpan;
}

type ArticleCopy = Required<Omit<TiltedNewsScanHighlightProps, "accentGlowHex" | "accentMosaicHex" | "captions" | "durationInFrames" | "whip" | "highlightSweep" | "pan">>;
const PAGE_W = 1472;
const PAGE_H = 1248;
const PAD_X = 112;
const BODY_SIZE = 31;
const BODY_LEADING = 52;
const GLOW = "#E86828";
const CELL = 32;
const BLEED = 64;
const PLATE_W = PAGE_W + 2 * BLEED;
const PLATE_H = PAGE_H + 2 * BLEED;
const fill: React.CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
const linear = (t: number) => t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Precompute the cell order once. Only the travelling front changes from frame to frame.
const irisCells = Array.from({ length: Math.ceil(PLATE_W / CELL) * Math.ceil(PLATE_H / CELL) }, (_, i) => {
  const columns = Math.ceil(PLATE_W / CELL);
  const x = (i % columns) * CELL;
  const y = Math.floor(i / columns) * CELL;
  const dx = x + CELL / 2 - BLEED - PAGE_W / 2;
  const dy = y + CELL / 2 - BLEED - 22;
  const distance = Math.hypot(dx / 850, dy / 570)
    + 0.018 * Math.sin(dx / 150 + dy / 180) + (seededRand(i + 17) - 0.5) * 0.075;
  return {
    distance,
    path: `M${x} ${y}h${CELL}v${CELL}h-${CELL}z`,
    onPaper: x >= BLEED && x < PAGE_W + BLEED && y >= BLEED && y < PAGE_H + BLEED,
    tone: Math.floor(seededRand(i + 233) * 3),
  };
});
const irisSoftness = 0.34;
const irisExtent = Math.max(...irisCells.map((cell) => cell.distance)) + irisSoftness;

const BurnIris: React.FC<{ frame: number; maskId: string }> = ({ frame, maskId }) => {
  const progress = phaseProgress(frame, 2, 22, linear);
  // The wide top burns in first. The last cells cleared are below the visible fold.
  const radius = 1.62 * Math.pow(progress, 0.74) + (irisExtent - 1.62) * Math.pow(progress, 9);
  const maskBands = Array.from({ length: 12 }, () => "");
  const emberBands = Array.from({ length: 24 }, () => "");
  for (const cell of irisCells) {
    const exposure = clamp01((radius - cell.distance) / irisSoftness);
    const level = Math.round(smooth(exposure) * 12);
    if (level > 0) maskBands[level - 1] += cell.path;
    if (cell.onPaper && exposure > 0 && exposure < 1) {
      const heat = Math.round(Math.sin(Math.PI * exposure) * 8);
      if (heat > 0) emberBands[cell.tone * 8 + heat - 1] += cell.path;
    }
  }
  return (
    <svg aria-hidden width={PLATE_W} height={PLATE_H} style={{ ...fill, mixBlendMode: "screen" }}>
      <defs>
        <filter id={maskId + "-soften"} filterUnits="userSpaceOnUse" x={0} y={0} width={PLATE_W} height={PLATE_H}>
          <feGaussianBlur stdDeviation="4.5" />
        </filter>
        <mask id={maskId} x={0} y={0} width={PLATE_W} height={PLATE_H}
          maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" style={{ maskType: "alpha" }}>
          <g fill="white" filter={`url(#${maskId}-soften)`}>
            {maskBands.map((d, i) => d && <path key={i} d={d} opacity={(i + 1) / 12} />)}
          </g>
        </mask>
        <g id={maskId + "-front"} shapeRendering="crispEdges">
          {emberBands.map((d, i) => d && <path key={i} d={d}
            fill={["#E01C10", "#FF480C", "#FF821C"][Math.floor(i / 8)]} opacity={((i % 8) + 1) / 8} />)}
        </g>
      </defs>
      <g opacity={0.85 * (1 - phaseProgress(frame, 16, 7, smooth))}>
        <use href={`#${maskId}-front`} style={{ filter: "blur(10px)" }} />
        <use href={`#${maskId}-front`} opacity={0.75} style={{ filter: "blur(4.5px)" }} />
      </g>
    </svg>
  );
};

const ShareMarks: React.FC = () => (
  <span aria-hidden style={{ display: "inline-flex", gap: 9 }}>
    <svg width="62" height="38" viewBox="0 0 62 38">
      <rect width="62" height="38" rx="7" fill="#83bb4c" />
      <g fill="#f6faef">
        <path d="M20 24l-3 5 7-3c14 2 21-12 11-17C21 2 9 16 20 24Z" />
        <path d="M43 26l2 4-6-2c-10 2-17-6-12-12 7-8 23-1 16 10Z" stroke="#83bb4c" />
      </g>
      <path d="M21 14h2m5 0h2m1 5h2m5 0h2" stroke="#83bb4c" strokeWidth="2" />
    </svg>
    <svg width="62" height="38" viewBox="0 0 62 38">
      <rect width="62" height="38" rx="7" fill="#d34e49" />
      <g transform="rotate(-16 31 19)">
        <ellipse cx="30" cy="21" rx="13" ry="8" fill="#fcf6ef" />
        <ellipse cx="30" cy="21" rx="6" ry="4" fill="#c85047" />
        <circle cx="28" cy="20" r="1.8" fill="white" />
      </g>
      <path d="M34 7q10-2 11 8m-10-4q6-1 6 4" fill="none" stroke="#fff7ed" strokeWidth="2" strokeLinecap="round" />
    </svg>
  </span>
);

const inkCell: React.CSSProperties = {
  gridArea: "1 / 1", lineHeight: 1.14, padding: "2px 5px", margin: "-2px -5px",
};

const Article: React.FC<{ copy: ArticleCopy; sweep: number; accent: string; bodyFocus: number }> = ({ copy, sweep, accent, bodyFocus }) => (
  <article style={{
    position: "absolute", inset: BLEED, boxSizing: "border-box", overflow: "hidden",
    padding: `36px ${PAD_X}px 0`, borderRadius: 4, backgroundColor: "#DFE1E4",
    backgroundImage: "radial-gradient(ellipse at 50% 42%, #EAECEF 20%, #D5D8DD 66%, #B8BCC2 100%)",
    boxShadow: `inset 0 0 18px rgba(0,0,0,0.16), 0 0 18px 3px color-mix(in srgb, ${accent} 58%, transparent), 0 0 40px 9px rgba(185,60,20,0.48), 0 0 76px 16px rgba(128,34,12,0.32)`,
  }}>
    <div style={{ fontSize: 21, lineHeight: "27px", color: "#878b91", whiteSpace: "pre-wrap" }}>{copy.breadcrumb}</div>
    <h1 style={{ margin: "49px 0 0", minHeight: 148, fontFamily: `Arial, ${FONTS.sans}`,
      fontSize: Math.min(50, 1170 / Math.max(1, Array.from(copy.headlineHighlight).length)), lineHeight: "74px", fontWeight: 700, color: "#17181b", overflowWrap: "anywhere" }}>
      {copy.headlinePrefix}{copy.headlineHighlight && (
        <span data-focus="headline" style={{ display: "inline-grid", verticalAlign: "baseline", maxWidth: "100%" }}>
          <span style={inkCell}>{copy.headlineHighlight}</span>
          <span aria-hidden style={{ ...inkCell, color: "#F7F8FA", backgroundColor: "#0A0B0D",
            clipPath: `inset(0 ${(1 - sweep) * 100}% 0 0)` }}>{copy.headlineHighlight}</span>
        </span>
      )}{copy.headlineSuffix}
    </h1>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24,
      marginTop: 48, paddingBottom: 18, borderBottom: "1px solid #dadce0",
      fontFamily: `Arial, ${FONTS.sans}`, fontSize: 19, lineHeight: "38px", color: "#696d73" }}>
      <span>{copy.metaDate}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
        <svg aria-hidden width="24" height="22" viewBox="0 0 24 22">
          <path d="M19 15l2 5-6-3C7 19 2 15 2 10a9 7.5 0 1 1 17 5Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        </svg>
        评论 <span style={{ color: "#a84e56" }}>(0)</span>
      </span>
      <span>分享</span><ShareMarks />
    </div>
    <div style={{ marginTop: 54, fontSize: BODY_SIZE, lineHeight: `${BODY_LEADING}px`, color: "#36383b", overflowWrap: "anywhere" }}>
      <p data-focus="body" style={{ margin: 0, textIndent: "2em", minHeight: 5 * BODY_LEADING }}>
        {copy.bodyLead}{copy.bodyHighlight && <span data-focus="phrase" style={{
          display: "inline-block", textIndent: 0, maxWidth: "100%", fontWeight: 700,
          backgroundImage: "linear-gradient(0deg, color-mix(in srgb, " + accent + " 45%, transparent) 0 42%, transparent 42%)",
          backgroundRepeat: "no-repeat", backgroundSize: (bodyFocus*100)+"% 100%",
        }}>{copy.bodyHighlight}</span>}{copy.bodyTail}
      </p>
      {copy.photoStrip && <Img src={staticFile(copy.photoStrip)} alt="" style={{
        width: "84%", height: 110, objectFit: "cover", display:"block", margin:"38px auto 0",
        filter: "blur(1.5px)" }} />}
      <p style={{ margin: "28px 0 0", textIndent: "2em" }}>{copy.bodySecondParagraph}</p>
    </div>
  </article>
);

// offset* stays in unprojected page coordinates. A new headline or a longer breadcrumb
// can reflow the page without moving the camera's landing point off the selected text.
const useArticleAnchors = (copy: ArticleCopy) => {
  const plateRef = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState({ headlineX: PAD_X, headlineWidth: 884, headlineY: 149, bodyX: PAD_X + 2 * BODY_SIZE, bodyY: 446, bodyWidth: 0 });
  useLayoutEffect(() => {
    const ink = plateRef.current?.querySelector<HTMLElement>('[data-focus="headline"]');
    const body = plateRef.current?.querySelector<HTMLElement>('[data-focus="body"]');
    const phrase = plateRef.current?.querySelector<HTMLElement>('[data-focus="phrase"]');
    if (!body) return;
    const headline = ink ?? plateRef.current!.querySelector("h1")!;
    const next = {
      headlineX: headline.offsetLeft,
      headlineWidth: headline.offsetWidth,
      headlineY: headline.offsetTop + (ink ? headline.offsetHeight / 2 : 37),
      bodyX: phrase ? phrase.offsetLeft : body.offsetLeft + 2 * BODY_SIZE,
      bodyY: (phrase ?? body).offsetTop + BODY_LEADING / 2,
      bodyWidth: phrase?.offsetWidth ?? 0,
    };
    setAnchors((old) => old.headlineWidth === next.headlineWidth && old.headlineX === next.headlineX && old.headlineY === next.headlineY
      && old.bodyX === next.bodyX && old.bodyY === next.bodyY && old.bodyWidth === next.bodyWidth ? old : next);
  }, [copy.breadcrumb, copy.headlinePrefix, copy.headlineHighlight, copy.headlineSuffix, copy.metaDate, copy.bodyLead, copy.bodyHighlight, copy.bodyTail]);
  return { plateRef, anchors };
};

const sampleSweep = (frame: number) => {
  // Select the Latin word by f62, then slow the sweep into the final character at f140.
  const attack = phaseProgress(frame, 55, 7, linear);
  const travel = phaseProgress(frame, 62, 78, linear);
  const word = 0.314;
  const rest = 1 - Math.pow(1 - travel, 2.4);
  return word * attack + (1 - word) * rest;
};

// Offset red and cyan in opposite directions along the same lens axis.
// Both samples come from the same projected paper and ink, including the moving selection.
const FringeFilter: React.FC<{ id: string }> = ({ id }) => (
  <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
    <defs>
      <filter id={id} x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="2.8" result="soft" />
        <feOffset in="soft" dx="3.4" dy="0.5" result="redSample" />
        <feColorMatrix in="redSample" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
        <feOffset in="soft" dx="-3.4" dy="-0.5" />
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="cyan" />
        <feComposite in="red" in2="cyan" operator="arithmetic" k2="1" k3="1" />
      </filter>
    </defs>
  </svg>
);

export const TiltedNewsScanHighlight: React.FC<TiltedNewsScanHighlightProps> = ({
  breadcrumb = "方法笔记  >  参考片研究  >  示例",
  headlinePrefix = "",
  headlineHighlight = "先核对原始帧，再设计镜头",
  headlineSuffix = "（示意稿）",
  metaDate = "演示文稿",
  bodyLead = "画面取样的第一步，",
  bodyHighlight = "是核对每张图对应的原始帧号。",
  bodyTail = "一张缩略图可以帮助定位段落，只有连贯的动作才能解释视线是如何从主体移动到下一处的。",
  bodySecondParagraph = "换一段口播，重新标出观众应该看到变化的瞬间。",
  accentMosaicHex, accentGlowHex = accentMosaicHex ?? GLOW, captions = [],
  durationInFrames = 204, photoStrip = "", whip: whipCue, pan: panCue, highlightSweep,
}) => {
  const localFrame = useCurrentFrame();
  const duration = durationOf(durationInFrames,"TiltedNewsScanHighlight");
  const frame = shotClock(localFrame,duration,204);
  const factor = (duration-1)/203;
  const [w0,w1] = frameSpan(whipCue,[50*factor,62*factor],duration,"whip");
  const [s0,s1] = frameSpan(highlightSweep,[55*factor,140*factor],duration,"highlightSweep");
  const [p0,p1] = frameSpan(panCue,[176*factor,203*factor],duration,"pan");
  if (w0 > s0 || s1 > p0 || w1 >= p0) throw new Error("新闻镜头要求推镜起点 ≤ 反白起点、反白完成后再下摇");
  const id = useId().replace(/:/g, "");
  const maskId = `news-iris-${id}`;
  const fringeId = `news-fringe-${id}`;
  const copy = { breadcrumb, headlinePrefix, headlineHighlight, headlineSuffix, metaDate, bodyLead, bodyHighlight, bodyTail, bodySecondParagraph, photoStrip };
  const { plateRef, anchors } = useArticleAnchors(copy);
  const accent = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(accentGlowHex) ? accentGlowHex : GLOW;
  const sweep = sampleSweep(55+85*phaseProgress(localFrame,s0,s1-s0,linear));
  const settle = phaseProgress(frame, 2, 20, smooth);
  const float = phaseProgress(frame, 21, 33, linear);
  const whipLinear = phaseProgress(localFrame, w0, w1-w0, linear);
  const whip = 1 - Math.pow(1 - whipLinear, 2.5);
  const track = phaseProgress(localFrame, w1+factor, Math.max(1,p0-w1-3*factor), linear);
  const travel = 0.87 * (1 - Math.pow(1 - track, 5)) + 0.13 * track;
  const tiltDown = phaseProgress(frame, 126, 82, smooth);
  const panLinear = phaseProgress(localFrame,p0,p1-p0,linear);
  const pan = Math.pow(smooth(panLinear), 0.82);
  const drift = 1 - Math.exp(-Math.pow(Math.max(0, localFrame - p0) / (p1-p0), 2));
  const macro = whip > 0;
  const burning = frame > 2 && frame < 24;

  const opticalScale = mix(1.48, 0.84, settle) + 0.04 * float + 1.28 * whip + 0.04 * track + 0.78 * pan + 0.018 * drift;
  const headlineScale = mix(opticalScale, Math.min(opticalScale, 1530 / Math.max(1,anchors.headlineWidth)), whip);
  const scale = mix(headlineScale, Math.min(opticalScale, 1530 / Math.max(1,anchors.bodyWidth)), pan);
  const roll = 13 * (1 - settle) + 0.25 * whip;
  const yaw = -8 * (1 - settle) + (2.0 - 3.2 * travel) * whip * (1 - pan);
  const wideX = WIDTH / 2 + 113 * (1 - settle) + 5 * Math.sin(Math.PI * float);
  const wideY = 264 - 158 * (1 - settle) + 90 * float;
  const anchorX = mix(PAGE_W / 2, anchors.headlineX, whip);
  const anchorY = mix(0, anchors.headlineY, whip);
  const startX = Math.max(198, (WIDTH - anchors.headlineWidth * scale)/2);
  const trackedX = mix(startX, Math.min(startX, WIDTH - 190 - anchors.headlineWidth * scale), travel);
  const bodyLandX = anchors.bodyWidth ? (WIDTH - anchors.bodyWidth * scale) / 2 : 248;
  const bodyDeltaX = (anchors.bodyX - anchors.headlineX) * scale;
  const bodyDeltaY = (anchors.bodyY - anchors.headlineY) * scale;
  const screenX = mix(wideX, mix(trackedX, bodyLandX - bodyDeltaX, pan) + 10 * drift, whip);
  const screenY = mix(wideY, mix(HEIGHT * 0.484 - 172 * tiltDown, HEIGHT * 0.455 - bodyDeltaY, pan) - 24 * drift, whip);
  const pose: React.CSSProperties = {
    position: "absolute", width: PLATE_W, height: PLATE_H, left: screenX, top: screenY, transformOrigin: "0 0",
    transform: `perspective(4600px) rotateZ(${roll}deg) rotateY(${yaw}deg) rotateX(${14 * (1 - settle)}deg) scale(${scale}) translate(${-anchorX - BLEED}px, ${-anchorY - BLEED}px)`,
  };
  const article = <Article copy={copy} accent={accent} sweep={sweep} bodyFocus={phaseProgress(localFrame, p0+.6*(p1-p0), .4*(p1-p0), smooth)} />;
  const projected = <div style={pose}>{article}</div>;
  const motionBlurPx =
    (whipLinear > 0.01 && whipLinear < 0.99 ? 6.2 * Math.sin(Math.PI * whipLinear) : 0) +
    (panLinear > 0.01 && panLinear < 0.99 ? 3.4 * Math.sin(Math.PI * panLinear) : 0) +
    0.45 * whip;
  const whipBlur = motionBlurPx > 0.05 ? ` blur(${motionBlurPx.toFixed(2)}px)` : "";
  const focusY = mix(48 - 16 * tiltDown, 43, pan);
  const aberration = whip * (.17 + .83 * clamp01(motionBlurPx / 3));
  const cue = captions.find(({ from, until }) => localFrame >= from && localFrame < until);

  return (
    <AbsoluteFill lang="zh-CN" style={{ overflow: "hidden", isolation: "isolate", backgroundColor: "#0B0A0C", fontFamily: FONTS.sans }}>
      <div aria-hidden style={{ ...fill, background: "radial-gradient(ellipse at 48% 34%, #1c191e 0%, #111012 57%, #0b0a0c 92%)" }} />
      <div aria-hidden style={{ ...fill, backgroundImage: `url("${staticFile("assets/paper_dark_crease_1920x1080.jpg")}")`,
        backgroundSize: "cover", opacity: 0.24 }} />
      <div aria-hidden style={{ position: "absolute", inset: "128px 192px -90px", borderRadius: 10,
        border: "3px solid #842734", filter: "blur(5px)", opacity: 0.19 }} />

      <div style={{ ...fill, filter: `brightness(0.94) contrast(1.04) saturate(0.94)${whipBlur}` }}>
        <div style={{ ...pose, visibility: frame <= 2 ? "hidden" : "visible" }}>
          <div ref={plateRef} style={{ ...fill, maskImage: burning ? `url(#${maskId})` : undefined }}>{article}</div>
          {burning && <BurnIris frame={frame} maskId={maskId} />}
        </div>
        {macro && <>
          <FringeFilter id={fringeId} />
          {[
            { filter: "blur(5.5px)", mask: `ellipse 21% 17% at 50% ${focusY}%, transparent 22%, black 66%` },
            { filter: "blur(12px)", mask: `ellipse 30% 24% at 50% ${focusY}%, transparent 36%, black 85%` },
            { filter: `url(#${fringeId})`, mask: `ellipse 25% 22% at 50% ${focusY}%, transparent 32%, rgba(0,0,0,0.92) 84%` },
          ].map(({ filter, mask }) => (
            <div key={filter} aria-hidden style={{ ...fill, opacity: aberration, maskImage: `radial-gradient(${mask})` }}>
              <div style={{ ...fill, filter }}>{projected}</div>
            </div>
          ))}
        </>}
      </div>
      <div aria-hidden style={{ ...fill, background: "radial-gradient(ellipse 68% 66% at 50% 48%, transparent 35%, rgba(6,7,10,0.28) 72%, rgba(4,4,6,0.80) 100%)" }} />
      <FilmGrainOverlay opacity={0.045} />
      {cue && <div style={{ position: "absolute", left: 0, right: 0, bottom: 59, textAlign: "center", color: "#f1efec",
        fontSize: 61, lineHeight: 1.12, fontWeight: 300, transform: "scaleX(.81)", textShadow: "0 2px 6px #171518, 0 0 2px #171518" }}>
        {cue.text}
      </div>}
    </AbsoluteFill>
  );
};
