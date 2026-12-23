#!/usr/bin/env node
/**
 * 逐字到帧对齐工具（Windows / macOS / Linux 跨平台，零外部 npm 依赖，需 Node >= 18）
 *
 * 功能：
 *   1. 输入粗剪视频/音频（.mp4/.mov/.mp3/.wav/.m4a）→ 自动 ffmpeg 抽轻量音轨 → 调用火山引擎极速版获取逐字时间戳并缓存；
 *   2. 或直接输入已有的逐字 JSON（兼容：火山引擎 v3/v1、ai-jian-koubo subtitles_words.json、Whisper/WhisperX、ElevenLabs Scribe）；
 *   3. 输出 Remotion 工程可直接使用的：
 *        - <proj>/src/data/words.ts     （逐字帧号表 + 停顿表）
 *        - <proj>/src/data/wordAt.ts    （wordAt / wordRange / createSceneCue 工具，若不存在自动复制）
 *        - <proj>/work/word_align/word_timeline_preview.md （逐段+逐字帧号速查表）
 *   4. 支持命令行快速查词：--query "某个词" --words <words.ts>
 *
 * 用法示例：
 *   node word_align.mjs rough_cut.mp4 --proj ./remotion工程 --fps 30
 *   node word_align.mjs subtitles_words.json --proj ./remotion工程 --fps 30
 *   node word_align.mjs --query "大表格" --words ./remotion工程/src/data/words.ts
 */

import crypto from "node:crypto";
import { findMatchesInTokens } from "../templates/wordMatch.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_DIR = path.resolve(__dirname, "..");

const MEDIA_EXTS = new Set([
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".avi",
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".flac",
  ".ogg",
  ".opus",
]);

function printHelp() {
  console.log(`
逐字到帧对齐工具 (hubo-hybrid-video / word_align.mjs)

用法：
  1) 从粗剪音视频一键生成（调用火山引擎极速版 + 自动缓存）：
     node word_align.mjs <rough_cut.mp4|audio.mp3> --proj <remotion工程目录> [选项]

  2) 从已有逐字 JSON 离线生成（零网络、零费用）：
     node word_align.mjs <subtitles_words.json|volcengine_v3_result.json|whisper.json|scribe.json> --proj <remotion工程目录> [选项]

  3) 命令行速查某个词落在第几帧：
     node word_align.mjs --query "<关键词>" --words <words.ts 路径> [--after <秒>] [--before <秒>]

常用选项：
  --proj <目录>         Remotion 工程根目录（默认写入 <proj>/src/data/words.ts 与 wordAt.ts）
  --out <文件>          自定义 words.ts 输出路径（覆盖 --proj 默认路径）
  --fps <数字>          帧率，默认 30
  --gap-sec <秒>        记录为停顿的最小静音阈值（秒），默认 0.25
  --cache <文件>        指定火山引擎原始 JSON 缓存路径
  --preview <文件>      指定逐字帧号速查 Markdown 路径（传 "none" 可关闭）
  --env-file <文件>     显式指定含 VOLCENGINE_API_KEY 的 .env 文件
  --force               忽略已有缓存，强制重新调用火山引擎转录
  --overwrite-helper    若目标工程已有 wordAt.ts，也强制用模板覆盖
  --no-helper           不自动复制 wordAt.ts
  -h, --help            查看帮助
`.trim());
}

function parseArgs(argv) {
  const args = {
    input: null,
    proj: null,
    out: null,
    fps: 30,
    gapSec: 0.25,
    cache: null,
    preview: null,
    envFile: null,
    force: false,
    overwriteHelper: false,
    noHelper: false,
    query: null,
    words: null,
    after: undefined,
    before: undefined,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur === "-h" || cur === "--help") {
      args.help = true;
    } else if (cur === "--proj") {
      args.proj = argv[++i];
    } else if (cur === "--out") {
      args.out = argv[++i];
    } else if (cur === "--fps") {
      args.fps = Number(argv[++i]);
    } else if (cur === "--gap-sec") {
      args.gapSec = Number(argv[++i]);
    } else if (cur === "--cache") {
      args.cache = argv[++i];
    } else if (cur === "--preview") {
      args.preview = argv[++i];
    } else if (cur === "--env-file") {
      args.envFile = argv[++i];
    } else if (cur === "--force") {
      args.force = true;
    } else if (cur === "--overwrite-helper") {
      args.overwriteHelper = true;
    } else if (cur === "--no-helper") {
      args.noHelper = true;
    } else if (cur === "--query") {
      args.query = argv[++i];
    } else if (cur === "--words") {
      args.words = argv[++i];
    } else if (cur === "--after") {
      args.after = Number(argv[++i]);
    } else if (cur === "--before") {
      args.before = Number(argv[++i]);
    } else if (!cur.startsWith("-") && !args.input) {
      args.input = cur;
    } else {
      throw new Error(`未知参数：${cur}`);
    }
  }
  return args;
}

function readTextUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
}

function readJsonUtf8(filePath) {
  return JSON.parse(readTextUtf8(filePath));
}

function readEnvValue(envPath, key) {
  if (!envPath || !fs.existsSync(envPath)) return "";
  const lines = readTextUtf8(envPath).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (k !== key) continue;
    let v = line.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (v) return v;
  }
  return "";
}

function resolveVolcApiKey(args) {
  if (process.env.VOLCENGINE_API_KEY) {
    return process.env.VOLCENGINE_API_KEY.trim();
  }
  const skillsRoot = path.dirname(SKILL_DIR);
  const workspaceRoot = path.resolve(SKILL_DIR, "..", "..", "..");
  const candidates = [
    args.envFile ? path.resolve(args.envFile) : null,
    process.env.VOLCENGINE_ENV_FILE || null,
    path.join(SKILL_DIR, ".env"),
    path.join(skillsRoot, "ai-jian-koubo", ".env"),
    path.join(skillsRoot, ".env"),
    path.join(workspaceRoot, ".env"),
    args.proj ? path.join(path.resolve(args.proj), ".env") : null,
    args.proj ? path.join(path.dirname(path.resolve(args.proj)), ".env") : null,
    path.join(process.cwd(), ".env"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    const val = readEnvValue(candidate, "VOLCENGINE_API_KEY");
    if (val) return val;
  }
  return "";
}

function extractCompactMp3(mediaPath) {
  const ffmpegBin = process.env.FFMPEG || "ffmpeg";
  const tmpFile = path.join(
    os.tmpdir(),
    `word_align_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.mp3`
  );
  const res = spawnSync(
    ffmpegBin,
    [
      "-y",
      "-i",
      mediaPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-b:a",
      "64k",
      tmpFile,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  if (res.error) {
    throw new Error(
      `无法启动 ffmpeg（${ffmpegBin}）：${res.error.message}。请确认已安装 ffmpeg 并在 PATH 中。`
    );
  }
  if (res.status !== 0 || !fs.existsSync(tmpFile)) {
    throw new Error(
      `ffmpeg 抽离音频失败（退出码 ${res.status}）：\n${(res.stderr || "").slice(-600)}`
    );
  }
  return tmpFile;
}

async function transcribeWithVolcengineFlash(mediaPath, cachePath, args) {
  const apiKey = resolveVolcApiKey(args);
  if (!apiKey) {
    throw new Error(
      [
        "未找到 VOLCENGINE_API_KEY，无法调用火山引擎逐字转录。",
        "可选方案：",
        "  1) 设置环境变量 VOLCENGINE_API_KEY，或在 .agents/skills/ai-jian-koubo/.env 或 .agents/skills/hubo-hybrid-video/.env 中写入 VOLCENGINE_API_KEY=你的key",
        "  2) 或者直接把已有的逐字 JSON（subtitles_words.json / volcengine_v3_result.json / whisper.json / scribe.json）作为输入传给本脚本，完全离线转换。",
      ].join("\n")
    );
  }

  let audioToSend = mediaPath;
  let tempFile = null;
  const ext = path.extname(mediaPath).toLowerCase();
  const rawSize = fs.statSync(mediaPath).size;

  // 视频文件、非 mp3/wav 文件，或体积大于 20MB 时自动用 ffmpeg 抽成轻量化单声道 mp3
  if (ext !== ".mp3" || rawSize > 20 * 1024 * 1024) {
    console.log(`🎧 正在抽离轻量化 16kHz 单声道音轨：${path.basename(mediaPath)}`);
    tempFile = extractCompactMp3(mediaPath);
    audioToSend = tempFile;
  }

  try {
    const audioBuf = fs.readFileSync(audioToSend);
    if (audioBuf.length > 100 * 1024 * 1024) {
      throw new Error("抽取后的音频仍超过 100MB（火山引擎极速版上限），请缩短或分段处理。");
    }

    const reqBody = {
      user: { uid: "hubo_word_align" },
      audio: {
        data: audioBuf.toString("base64"),
        format: path.extname(audioToSend).slice(1).toLowerCase() || "mp3",
      },
      request: {
        model_name: "bigmodel",
        enable_itn: true,
        enable_punc: false,
        enable_ddc: false,
        show_utterances: true,
        enable_speaker_info: false,
      },
    };

    console.log(
      `🎤 正在调用火山引擎极速版提取逐字时间码（${(audioBuf.length / 1024 / 1024).toFixed(2)} MB）...`
    );

    const response = await fetch(
      "https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash",
      {
        method: "POST",
        headers: {
          "X-Api-Key": apiKey,
          "X-Api-Resource-Id": "volc.bigasr.auc_turbo",
          "X-Api-Request-Id": crypto.randomUUID(),
          "X-Api-Sequence": "-1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(reqBody),
      }
    );

    const statusCode = response.headers.get("x-api-status-code") || "";
    const statusMsg = response.headers.get("x-api-message") || "";
    const bodyText = await response.text();

    if (statusCode !== "20000000") {
      throw new Error(
        `火山引擎极速版转录失败：HTTP ${response.status}，状态码=${statusCode || "未知"}，消息=${statusMsg || bodyText.slice(0, 300)}`
      );
    }

    const parsed = JSON.parse(bodyText);
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(parsed, null, 2), "utf8");
    console.log(`✅ 火山引擎逐字转录完成并缓存：${cachePath}`);
    return parsed;
  } finally {
    if (tempFile && fs.existsSync(tempFile)) {
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // 忽略清理临时文件失败
      }
    }
  }
}

/**
 * 统一解析多种逐字 JSON 格式为 [{ t, s, e }]（单位：秒）
 */
function parseTranscriptToWords(data) {
  const raw = [];

  // 格式 1：ai-jian-koubo subtitles_words.json 或通用数组 [{ text|word|t, start|s, end|e, isGap? }]
  if (Array.isArray(data)) {
    for (const item of data) {
      if (!item || item.isGap) continue;
      const text = String(item.text ?? item.word ?? item.t ?? "").trim();
      const s = Number(item.start ?? item.s);
      const e = Number(item.end ?? item.e);
      if (!text || !Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e < 0) continue;
      raw.push({ t: text, s, e: Math.max(s, e) });
    }
    return { format: "word-array (subtitles_words.json)", words: raw };
  }

  // 格式 2：火山引擎 v3 / v1 原始响应（result.utterances 或顶层 utterances）
  const utterances = data?.result?.utterances || data?.utterances;
  if (Array.isArray(utterances) && utterances.length > 0) {
    for (const utt of utterances) {
      if (!Array.isArray(utt.words)) continue;
      for (const w of utt.words) {
        const st = Number(w.start_time);
        const et = Number(w.end_time);
        const text = String(w.text ?? "").trim();
        // 火山 flash 引擎会在中英边界插 start_time=-1 的空白分隔符，必须过滤
        if (!text || !Number.isFinite(st) || !Number.isFinite(et) || st < 0 || et < 0) {
          continue;
        }
        raw.push({
          t: text,
          s: st / 1000,
          e: Math.max(st, et) / 1000,
        });
      }
    }
    return { format: "volcengine (utterances.words)", words: raw };
  }

  // 格式 3：ElevenLabs Scribe JSON ({ words: [{ text, type: "word", start, end }] })
  if (Array.isArray(data?.words)) {
    for (const w of data.words) {
      if (w.type && w.type !== "word") continue;
      const text = String(w.text ?? w.word ?? "").trim();
      const s = Number(w.start);
      const e = Number(w.end);
      if (!text || !Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e < 0) continue;
      raw.push({ t: text, s, e: Math.max(s, e) });
    }
    return { format: "elevenlabs-scribe (words)", words: raw };
  }

  // 格式 4：Whisper / WhisperX / faster-whisper JSON ({ segments: [{ words: [...] }] })
  if (Array.isArray(data?.segments)) {
    for (const seg of data.segments) {
      if (!Array.isArray(seg.words)) continue;
      for (const w of seg.words) {
        const text = String(w.word ?? w.text ?? "").trim();
        const s = Number(w.start);
        const e = Number(w.end);
        if (!text || !Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e < 0) continue;
        raw.push({ t: text, s, e: Math.max(s, e) });
      }
    }
    if (raw.length > 0) {
      return { format: "whisper (segments.words)", words: raw };
    }
  }

  throw new Error(
    `无法识别的逐字 JSON 格式。顶层字段：${Object.keys(data || {}).join(", ") || "(空)"}`
  );
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function buildTokensAndGaps(rawWords, fps, gapSec) {
  // 按起始时间稳定排序，防止极个别 ASR 返回轻微倒序
  const sorted = rawWords
    .map((w, idx) => ({ ...w, _idx: idx }))
    .sort((a, b) => (a.s !== b.s ? a.s - b.s : a._idx - b._idx));

  const tokens = [];
  const gaps = [];
  let lastEnd = 0;

  for (let i = 0; i < sorted.length; i++) {
    const w = sorted[i];
    const s = round3(w.s);
    const e = round3(Math.max(w.s, w.e));
    const sf = Math.max(0, Math.round(s * fps));
    const ef = Math.max(sf + 1, Math.round(e * fps));

    if (i > 0 && s - lastEnd >= gapSec) {
      const gsf = Math.max(0, Math.round(lastEnd * fps));
      const gef = Math.max(gsf + 1, sf);
      gaps.push({
        s: round3(lastEnd),
        e: s,
        d: round3(s - lastEnd),
        sf: gsf,
        ef: gef,
      });
    }

    tokens.push({ i, t: w.t, s, e, sf, ef });
    if (e > lastEnd) lastEnd = e;
  }

  return { tokens, gaps, durationSec: round3(lastEnd) };
}

function renderWordsTs({ tokens, gaps, fps, durationSec, sourceLabel, formatLabel }) {
  const totalFrames = Math.ceil(durationSec * fps);
  const tokenLines = tokens.map(
    (w) =>
      `  { i: ${w.i}, t: ${JSON.stringify(w.t)}, s: ${w.s}, e: ${w.e}, sf: ${w.sf}, ef: ${w.ef} },`
  );
  const gapLines = gaps.map(
    (g) => `  { s: ${g.s}, e: ${g.e}, d: ${g.d}, sf: ${g.sf}, ef: ${g.ef} },`
  );

  return `/**
 * 自动生成的逐字帧号表 — 请勿手改！
 * 如粗剪音频有变动，请重新运行 scripts/word_align.mjs 刷新本文件。
 *
 * 来源：${sourceLabel}
 * 解析格式：${formatLabel}
 * 帧率：${fps} fps | 总字/词数：${tokens.length} | 末字时间：${durationSec}s (${totalFrames}f)
 */

export interface WordTokenItem {
  i: number;
  t: string;
  s: number;
  e: number;
  sf: number;
  ef: number;
}

export interface WordGapItem {
  s: number;
  e: number;
  d: number;
  sf: number;
  ef: number;
}

export const WORDS_FPS = ${fps} as const;
export const WORDS_DURATION_SEC = ${durationSec};
export const WORDS_TOTAL_FRAMES = ${totalFrames};

export const WORD_TOKENS: WordTokenItem[] = [
${tokenLines.join("\n")}
];

export const WORD_GAPS: WordGapItem[] = [
${gapLines.join("\n")}
];
`;
}

function fmtSec(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(2).padStart(5, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
}

function renderPreviewMd({ tokens, fps, gapSec, sourceLabel }) {
  const lines = [
    `# 逐字时间与帧号速查表`,
    ``,
    `- 来源：\`${sourceLabel}\``,
    `- 帧率：\`${fps} fps\` | 识别词/字数：\`${tokens.length}\` | 断行静音阈值：\`${gapSec}s\``,
    ``,
    `> 用于写分镜与复核 \`createSceneCue(scene).at("某个词")\` 卡点；方括号内为 \`[起止时间 | 起止帧号]\`。`,
    ``,
  ];

  // 按 >= gapSec 停顿或超过 28 字自动分段显示，便于阅读
  let group = [];
  const flush = (pauseAfterSec = 0) => {
    if (group.length === 0) return;
    const first = group[0];
    const last = group[group.length - 1];
    const text = group.map((w) => w.t).join("");
    const pauseTag = pauseAfterSec >= gapSec ? `  ⏸ 停 ${pauseAfterSec.toFixed(2)}s` : "";
    lines.push(
      `- \`[${fmtSec(first.s)}–${fmtSec(last.e)} | ${first.sf}f–${last.ef}f]\` ${text}${pauseTag}`
    );
    group = [];
  };

  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    if (prev) {
      const gap = cur.s - prev.e;
      if (gap >= gapSec) {
        flush(gap);
      } else if (group.length >= 28) {
        flush(0);
      }
    }
    group.push(cur);
  }
  flush(0);

  return lines.join("\n") + "\n";
}

function runQueryMode(args) {
  let wordsPath = args.words ? path.resolve(args.words) : null;
  if (!wordsPath && args.proj) {
    const folder = path.join(path.resolve(args.proj), "src", "data");
    const helper = path.join(folder, "wordAt.ts");
    const corrected = fs.existsSync(helper) && /from\s+["']\.\/words\.corrected["']/.test(readTextUtf8(helper));
    wordsPath = path.join(folder, corrected ? "words.corrected.ts" : "words.ts");
  }
  if (!wordsPath || !fs.existsSync(wordsPath)) {
    throw new Error(`找不到 words.ts 文件：${wordsPath || "(请传入 --words 或 --proj)"}`);
  }

  const content = readTextUtf8(wordsPath);
  const fpsMatch = content.match(/export const WORDS_FPS\s*=\s*(\d+(?:\.\d+)?)/);
  const fps = fpsMatch ? Number(fpsMatch[1]) : 30;

  // Raw helper output uses TS identifiers, corrected views use JSON property names.
  const tokens = [];
  const lineRe =
    /\{\s*"?i"?\s*:\s*(\d+),\s*"?t"?\s*:\s*("(?:[^"\\]|\\.)*"),\s*"?s"?\s*:\s*([\d.]+),\s*"?e"?\s*:\s*([\d.]+),\s*"?sf"?\s*:\s*(\d+),\s*"?ef"?\s*:\s*(\d+)\s*\}/g;
  for (const m of content.matchAll(lineRe)) {
    tokens.push({ i:Number(m[1]),t:JSON.parse(m[2]),s:Number(m[3]),e:Number(m[4]),sf:Number(m[5]),ef:Number(m[6]) });
  }
  if (!tokens.length) throw new Error("没有可读的 WORD_TOKENS，请核对逐字表格式");
  const start = Math.round((args.after ?? 0)*fps);
  const end = Math.round((args.before ?? Infinity)*fps);
  const scoped = tokens.filter((w)=>Math.max(w.sf+1,w.ef)>start && w.sf<end);
  const hits = findMatchesInTokens(scoped,args.query).map(({first,last})=>{
    const ctx = scoped.slice(Math.max(0,scoped.indexOf(first)-6),scoped.indexOf(last)+7).map((t)=>t.t).join("");
    return {first,last,ctx};
  });
  console.log(`🔍 查词："${args.query}"（fps=${fps}，文件=${wordsPath}）`);
  if (hits.length === 0) {
    console.log("❌ 未命中。可以换更短的词或检查是否有同音错字。");
    process.exitCode = 1;
    return;
  }

  console.log(`✅ 共命中 ${hits.length} 处：`);
  hits.forEach((h, idx) => {
    console.log(
      `  [${idx}] ${h.first.s.toFixed(2)}s–${h.last.e.toFixed(2)}s | 帧 ${h.first.sf}f–${h.last.ef}f（持续 ${h.last.ef - h.first.sf}f） | 上下文：...${h.ctx}...`
    );
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (args.query) {
    runQueryMode(args);
    return;
  }

  if (!args.input) {
    printHelp();
    throw new Error("请提供输入文件（粗剪音视频或逐字 JSON）。");
  }
  if (!Number.isFinite(args.fps) || args.fps <= 0) {
    throw new Error(`--fps 必须大于 0，当前为 ${args.fps}`);
  }
  if (!args.proj && !args.out) {
    throw new Error("请至少指定 --proj <remotion工程目录> 或 --out <words.ts路径>。");
  }

  const inputPath = path.resolve(args.input);
  if (!fs.existsSync(inputPath)) {
    throw new Error(`输入文件不存在：${inputPath}`);
  }

  const projDir = args.proj ? path.resolve(args.proj) : null;
  const outWordsTs = args.out
    ? path.resolve(args.out)
    : path.join(projDir, "src", "data", "words.ts");
  const outHelperTs = path.join(path.dirname(outWordsTs), "wordAt.ts");
  const defaultWorkDir = projDir
    ? path.join(projDir, "work", "word_align")
    : path.join(path.dirname(outWordsTs), "_word_align");

  const ext = path.extname(inputPath).toLowerCase();
  let jsonData;
  let sourceLabel = path.basename(inputPath);

  if (MEDIA_EXTS.has(ext)) {
    const cachePath = args.cache
      ? path.resolve(args.cache)
      : path.join(defaultWorkDir, `${path.parse(inputPath).name}.volcengine.json`);

    const cacheValid =
      !args.force &&
      fs.existsSync(cachePath) &&
      fs.statSync(cachePath).mtimeMs >= fs.statSync(inputPath).mtimeMs;

    if (cacheValid) {
      console.log(`♻️ 复用已有逐字转录缓存：${cachePath}（如需重跑请加 --force）`);
      jsonData = readJsonUtf8(cachePath);
    } else {
      jsonData = await transcribeWithVolcengineFlash(inputPath, cachePath, args);
    }
  } else {
    jsonData = readJsonUtf8(inputPath);
  }

  const { format, words } = parseTranscriptToWords(jsonData);
  if (words.length === 0) {
    throw new Error("未能从转录结果中提取到任何带时间戳的字/词。");
  }

  const { tokens, gaps, durationSec } = buildTokensAndGaps(words, args.fps, args.gapSec);

  fs.mkdirSync(path.dirname(outWordsTs), { recursive: true });
  const tsCode = renderWordsTs({
    tokens,
    gaps,
    fps: args.fps,
    durationSec,
    sourceLabel,
    formatLabel: format,
  });
  fs.writeFileSync(outWordsTs, tsCode, "utf8");
  console.log(
    `✅ 已生成逐字帧号表：${outWordsTs}（${tokens.length} 个字/词，${gaps.length} 处停顿，末字 ${durationSec}s @ ${args.fps}fps）`
  );

  // 自动部署 wordAt.ts 辅助函数
  if (!args.noHelper) {
    const folder = path.dirname(outHelperTs);
    const need = !fs.existsSync(outHelperTs) || args.overwriteHelper;
    const files = ["wordMatch.mjs","wordMatch.d.mts","wordAt.ts"];
    if (need) {
      for (const name of files) {
        const dest = path.join(folder,name);
        const template = path.join(SKILL_DIR,"templates",name);
        if (!args.overwriteHelper && fs.existsSync(dest) && readTextUtf8(dest)!==readTextUtf8(template))
          throw new Error("保留工程自定义辅助文件，请先合并 "+dest);
      }
      for (const name of files) {
        fs.copyFileSync(path.join(SKILL_DIR,"templates",name),path.join(folder,name));
      }
      console.log("已部署逐字查询与对齐工具 "+outHelperTs);
    } else {
      console.log("保留已有对齐工具 "+outHelperTs);
    }
  }

  // 生成逐字时间速查 Markdown
  if (args.preview !== "none") {
    const previewPath = args.preview
      ? path.resolve(args.preview)
      : path.join(defaultWorkDir, "word_timeline_preview.md");
    fs.mkdirSync(path.dirname(previewPath), { recursive: true });
    fs.writeFileSync(
      previewPath,
      renderPreviewMd({ tokens, fps: args.fps, gapSec: args.gapSec, sourceLabel }),
      "utf8"
    );
    console.log(`📄 已生成逐字帧号速查表：${previewPath}`);
  }
}

main().catch((err) => {
  console.error(`\n❌ ${err.message}`);
  process.exit(1);
});
