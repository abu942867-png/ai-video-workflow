/**
 * Remotion 逐字到帧精准对齐工具（与 scripts/word_align.mjs 生成的 words.ts 配套）
 *
 * 核心能力：
 * 1. wordAt("某个词")               → 返回该词在全片中的精确起始帧号（全局帧）
 * 2. wordRange("某个词")            → 返回该词的起止帧号与持续帧数（适合逐字扫光/下划线）
 * 3. createSceneCue(sceneWindow)   → 自动限定在当前幕时间窗内找词，并自动换算成 <Sequence> 内的局部帧号！
 *
 * 匹配规则：
 * - 自动忽略空格、标点与英文字母大小写；
 * - 支持中英文混排、数字与部分常见阿拉伯数字/中文数字互认（如 "300" ↔ "三百"）；
 * - 同一词在全片多次出现时，可通过 afterSec/beforeSec（或直接用 createSceneCue）与 occurrence 精准定位。
 */

import { findMatchesInTokens } from "./wordMatch.mjs";
import { WORDS_FPS, WORD_GAPS, WORD_TOKENS } from "./words";

export interface WordToken {
  /** 序号（从 0 开始） */
  i: number;
  /** 单字或英文/数字词 */
  t: string;
  /** 起始秒数 */
  s: number;
  /** 结束秒数 */
  e: number;
  /** 起始帧号（全局） */
  sf: number;
  /** 结束帧号（全局） */
  ef: number;
}

export interface WordGap {
  /** 停顿起始秒 */
  s: number;
  /** 停顿结束秒 */
  e: number;
  /** 停顿时长（秒） */
  d: number;
  /** 停顿起始帧（全局） */
  sf: number;
  /** 停顿结束帧（全局） */
  ef: number;
}

export interface WordMatchOptions {
  /** 仅匹配起始时间 >= afterSec（秒）的词（含 0.25s 边界容差可在内部微调，此处默认严格窗口） */
  afterSec?: number;
  /** 仅匹配起始时间 <= beforeSec（秒）的词 */
  beforeSec?: number;
  /** 仅匹配起始帧 >= afterFrame 的词 */
  afterFrame?: number;
  /** 仅匹配起始帧 <= beforeFrame 的词 */
  beforeFrame?: number;
  /** 命中多次时取第几次（从 0 开始，默认 0 即首次命中） */
  occurrence?: number;
  /** 帧数微调偏移（如 -2 表示提前 2 帧做蓄力动画，+3 表示延后 3 帧） */
  offsetFrames?: number;
  /** 对齐该词的起始帧 / 结束帧 / 中点帧（默认 "start"） */
  edge?: "start" | "end" | "mid";
  /** 找不到时的兜底秒数（全局秒；在 createSceneCue 里为相对本幕起点的秒数）。不传则直接抛错提示，避免静默错位 */
  fallbackSec?: number;
}

export interface WordSpan {
  /** 匹配到的文本 */
  text: string;
  /** 起始帧号（全局；在 createSceneCue.range 中为局部帧） */
  startFrame: number;
  /** 结束帧号（全局；在 createSceneCue.range 中为局部帧） */
  endFrame: number;
  /** 持续帧数（至少 1 帧） */
  durationFrames: number;
  /** 起始秒数（全局；在 createSceneCue.range 中为局部秒） */
  startSec: number;
  /** 结束秒数（全局；在 createSceneCue.range 中为局部秒） */
  endSec: number;
}

export interface SceneTimeWindow {
  startSec: number;
  endSec: number;
}

function filterTokensByWindow(
  tokens: WordToken[],
  opts?: WordMatchOptions
): WordToken[] {
  if (!opts) return tokens;
  const minSec =
    opts.afterSec !== undefined
      ? opts.afterSec
      : opts.afterFrame !== undefined
        ? opts.afterFrame / WORDS_FPS
        : -Infinity;
  const maxSec =
    opts.beforeSec !== undefined
      ? opts.beforeSec
      : opts.beforeFrame !== undefined
        ? opts.beforeFrame / WORDS_FPS
        : Infinity;

  if (minSec === -Infinity && maxSec === Infinity) return tokens;
  const first = Math.round(minSec * WORDS_FPS);
  const stop = Math.round(maxSec * WORDS_FPS);
  return tokens.filter((w) => Math.max(w.sf+1,w.ef) > first && w.sf < stop);
}

/**
 * 查询某个词/短语在全片中的精确帧区间（全局帧）
 */
export function wordRange(
  phrase: string,
  options: WordMatchOptions = {}
): WordSpan {
  const { occurrence = 0, offsetFrames = 0, fallbackSec } = options;
  if (!Number.isInteger(offsetFrames)) throw new Error("offsetFrames 必须是整数帧");
  if (!Number.isInteger(occurrence) || occurrence < 0) throw new Error("occurrence 必须是非负整数");
  const scoped = filterTokensByWindow(WORD_TOKENS, options);
  const hits = findMatchesInTokens(scoped, phrase);

  if (hits.length > occurrence) {
    const { first, last } = hits[occurrence];
    const startFrame = Math.max(0, first.sf + offsetFrames);
    const endFrame = Math.max(startFrame + 1, last.ef + offsetFrames);
    return {
      text: phrase,
      startFrame,
      endFrame,
      durationFrames: Math.max(1, endFrame - startFrame),
      startSec: startFrame / WORDS_FPS,
      endSec: endFrame / WORDS_FPS,
    };
  }

  if (fallbackSec !== undefined) {
    const sf = Math.max(0, Math.round(fallbackSec * WORDS_FPS) + offsetFrames);
    const ef = sf + Math.max(4, Math.round(phrase.length * 0.14 * WORDS_FPS));
    if (typeof console !== "undefined") {
      console.warn(
        `[wordAt] 未在逐字表中找到 "${phrase}"（窗口 ${options.afterSec ?? 0}s~${options.beforeSec ?? "end"}s），回退到 fallbackSec=${fallbackSec}s (frame ${sf})`
      );
    }
    return {
      text: phrase,
      startFrame: sf,
      endFrame: ef,
      durationFrames: Math.max(1, ef - sf),
      startSec: sf / WORDS_FPS,
      endSec: ef / WORDS_FPS,
    };
  }

  const preview = scoped
    .slice(0, 40)
    .map((w) => w.t)
    .join("");
  throw new Error(
    `[wordAt] 未在逐字表中找到 "${phrase}"（occurrence=${occurrence}, window=${options.afterSec ?? 0}s~${options.beforeSec ?? "end"}s）。该窗口文本片段预览：${preview}...`
  );
}

/**
 * 查询某个词/短语在全片中的精确帧号（全局帧）
 */
export function wordAt(
  phrase: string,
  options: WordMatchOptions = {}
): number {
  const span = wordRange(phrase, options);
  const edge = options.edge ?? "start";
  if (edge === "end") return span.endFrame;
  if (edge === "mid") return Math.floor((span.startFrame + span.endFrame) / 2);
  return span.startFrame;
}

/**
 * 获取指定时间窗内的所有停顿（适合找呼吸点、转场留白）
 */
export function gapsInWindow(startSec: number, endSec: number): WordGap[] {
  return WORD_GAPS.filter((g) => g.s >= startSec && g.e <= endSec);
}

/**
 * 为单个场景 <Sequence> 创建“局部帧”查词器（推荐在每个 Scene 组件顶部调用）
 *
 * 示例：
 *   const cue = createSceneCue(TIMELINE.scenes.s01_hook);
 *   const fVideo = cue.at("视频");                   // 返回相对本幕起点的局部帧号
 *   const fBlind = cue.at("连看都没看过一眼", { offsetFrames: -2 });
 *   const tableSpan = cue.range("大表格");            // { startFrame, endFrame, durationFrames } 均为局部帧
 */
export function createSceneCue(
  windowOrStartSec: SceneTimeWindow | number,
  endSecArg?: number
) {
  const sceneStartSec =
    typeof windowOrStartSec === "number"
      ? windowOrStartSec
      : windowOrStartSec.startSec;
  const sceneEndSec =
    typeof windowOrStartSec === "number"
      ? endSecArg ?? Infinity
      : windowOrStartSec.endSec;
  if (!(sceneStartSec >= 0 && sceneEndSec > sceneStartSec)) throw new Error("无效的局部时间窗");
  const sceneStartFrame = Math.round(sceneStartSec * WORDS_FPS);
  const sceneFrames = Math.round(sceneEndSec * WORDS_FPS) - sceneStartFrame;

  const range = (
    phrase: string,
    options: Omit<WordMatchOptions, "afterSec" | "beforeSec"> = {}
  ): WordSpan => {
    const globalFallback =
      options.fallbackSec !== undefined
        ? sceneStartSec + options.fallbackSec
        : undefined;
    const globalSpan = wordRange(phrase, {
      ...options,
      afterSec: sceneStartSec,
      beforeSec: sceneEndSec,
      fallbackSec: globalFallback,
    });
    const localStart = Math.max(0, globalSpan.startFrame - sceneStartFrame);
    if (localStart >= sceneFrames || globalSpan.endFrame <= sceneStartFrame) {
      throw new Error("[wordAt] 所选词或偏移在本镜之外 " + phrase);
    }
    const localEnd = Math.min(sceneFrames, Math.max(localStart+1,globalSpan.endFrame-sceneStartFrame));
    return {
      text: globalSpan.text,
      startFrame: localStart,
      endFrame: localEnd,
      durationFrames: Math.max(1, localEnd - localStart),
      startSec: localStart / WORDS_FPS,
      endSec: localEnd / WORDS_FPS,
    };
  };

  const at = (
    phrase: string,
    options: Omit<WordMatchOptions, "afterSec" | "beforeSec"> = {}
  ): number => {
    const span = range(phrase, options);
    const edge = options.edge ?? "start";
    if (edge === "end") return span.endFrame;
    if (edge === "mid") return Math.floor((span.startFrame + span.endFrame) / 2);
    return span.startFrame;
  };

  /** 把“相对本幕起点的秒数”换算成局部帧号（用于和少量纯视觉节拍并存） */
  const sec = (localSec: number): number => Math.round(localSec * WORDS_FPS);

  /** 本幕内的静音停顿列表（已转为相对本幕起点的局部帧） */
  const gaps = (): Array<WordGap & { localStartFrame: number; localEndFrame: number }> =>
    gapsInWindow(sceneStartSec, sceneEndSec).map((g) => ({
      ...g,
      localStartFrame: Math.max(0, g.sf - sceneStartFrame),
      localEndFrame: Math.min(sceneFrames, Math.max(0, g.ef - sceneStartFrame)),
    }));

  return {
    fps: WORDS_FPS,
    sceneStartSec,
    sceneEndSec,
    sceneStartFrame,
    at,
    range,
    sec,
    gaps,
  };
}

/** Use exact [start,end) project frames if the shot is nested inside an act. */
export function cueForFrames(start: number, endExclusive: number) {
  if (!Number.isInteger(start) || !Number.isInteger(endExclusive)) throw new Error("镜头边界必须是整数帧");
  return createSceneCue(start / WORDS_FPS, endExclusive / WORDS_FPS);
}
