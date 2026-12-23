#!/usr/bin/env node
/**
 * hubo-hybrid-video 通用大幕/分幕增量缓存 + FFmpeg 0 漂移无损合片渲染器 v3.1
 *
 * 核心特性：
 * 1. 自动兼容 3 种工程结构（彻底告别改写 timeline.ts 格式导致缓存失效！）：
 *    - 优先 1：显式 `acts.json` / `src/data/acts.json`
 *    - 优先 2：新版大幕架构 `src/scenes/Act*.tsx` + `export const SCENES = { ... w("id", from, to) }`
 *              （自动扫描每个 Act 引用的子幕与 Prototype 文件，精准按 Act 做 SHA-256 局部缓存！）
 *    - 优先 3：经典分幕架构 `src/scenes/Scene*.tsx` + `export const TIMELINE = { scenes: { ... startSec, endSec } }`
 * 2. 改哪几幕只重渲哪几幕（支持 `--acts 3,7` 或 `--only 3,7`），手选幕号与依赖变动的幕号取并集。
 * 3. 单幕缓存 `--muted`，FFmpeg 以 `-f concat -c:v copy` 拼接并封装连续母带音轨。
 *    输出前核验视频帧数、音视频首尾时间，再原子替换同盘目标文件。
 * 4. 支持 `--dump-acts <out.json>` 导出大幕帧区间清单，与 `deep_review_audit.py --mode acts` 无缝对接。
 *
 * 常用示例（在 remotion工程 目录下或配合 --project 运行）：
 *   node "<skill>/scripts/render_incremental.mjs" --mode review --out "../01_成片与封面/审片版.mp4"
 *   node "<skill>/scripts/render_incremental.mjs" --mode review --acts 3,7 --out "../01_成片与封面/审片版.mp4"
 *   node "<skill>/scripts/render_incremental.mjs" --mode draft540 --acts 1,5 --skip-stitch
 *   node "<skill>/scripts/render_incremental.mjs" --mode review --clip 3
 *   node "<skill>/scripts/render_incremental.mjs" --mode final --audio "../02_原始素材与粗剪/master_sfx_bgm.wav" --out "../01_成片与封面/终版.mp4"
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { spawnSync } from "child_process";
import { buildInputs, fileHash } from "./incremental_dependencies.mjs";

// ---------------------------------------------------------------------------
// 1. CLI 参数解析
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = {
    project: process.cwd(),
    comp: "",
    mode: "review", // review | draft720 | draft540 | final
    only: null, // number[] | null (--only / --acts)
    clip: null, // number | null
    frames: "", // optional "A-B"
    stills: "", // optional "12,188,415,492" (Gate 1.5 / 5s still_self_check sheet!)
    out: "",
    audio: "",
    dumpActs: "",
    concurrency: 4,
    gl: "angle",
    force: false,
    skipBundle: false,
    skipStitch: false,
    dryRun: false,
    pngFinal: false,
    browser: "",
    props: "",
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--project") opts.project = path.resolve(next());
    else if (a === "--comp") opts.comp = next();
    else if (a === "--mode") opts.mode = next();
    else if (a === "--only" || a === "--acts") {
      opts.only = next()
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else if (a === "--clip") opts.clip = Number(next());
    else if (a === "--frames") opts.frames = next();
    else if (a === "--stills") opts.stills = next();
    else if (a === "--out" || a === "-o") opts.out = next();
    else if (a === "--audio") opts.audio = next();
    else if (a === "--dump-acts") opts.dumpActs = next();
    else if (a === "--concurrency") opts.concurrency = Number(next());
    else if (a === "--gl") opts.gl = next();
    else if (a === "--browser") opts.browser = next();
    else if (a === "--props") opts.props = next();
    else if (a === "--force") opts.force = true;
    else if (a === "--skip-bundle") opts.skipBundle = true;
    else if (a === "--skip-stitch") opts.skipStitch = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--png") opts.pngFinal = true;
  }
  return opts;
}

function findLocalChrome(explicit) {
  if (explicit && fs.existsSync(explicit)) return explicit;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "";
}


// ---------------------------------------------------------------------------
// 2. 自动发现 Composition / FPS / Master Audio / 大幕边界（兼容全架构）
// ---------------------------------------------------------------------------
function detectCompositionId(projectDir) {
  const rootFile = path.join(projectDir, "src", "Root.tsx");
  if (!fs.existsSync(rootFile)) return "MainVideo";
  const txt = fs.readFileSync(rootFile, "utf8");
  const mainM = txt.match(/id\s*=\s*["'](MainVideo[^"']*)["']/);
  if (mainM) return mainM[1];
  const m = txt.match(/id\s*=\s*["']([^"']+)["']/);
  return m ? m[1] : "MainVideo";
}

function detectFps(projectDir, tlSrc) {
  const m1 = tlSrc.match(/(?:export\s+const\s+FPS|fps)\s*[:=]\s*(\d+)/);
  if (m1) return Number(m1[1]);
  const motionP = path.join(projectDir, "src", "data", "motion.ts");
  if (fs.existsSync(motionP)) {
    const m2 = fs.readFileSync(motionP, "utf8").match(/export\s+const\s+FPS\s*=\s*(\d+)/);
    if (m2) return Number(m2[1]);
  }
  const rootP = path.join(projectDir, "src", "Root.tsx");
  if (fs.existsSync(rootP)) {
    const m3 = fs.readFileSync(rootP, "utf8").match(/fps\s*=\s*\{(\d+)\}/);
    if (m3) return Number(m3[1]);
  }
  return 30;
}

function detectMasterAudio(projectDir, tlSrc) {
  const audioM = tlSrc.match(/masterAudio:\s*["']([^"']+)["']/);
  if (audioM) return audioM[1];
  const mainP = path.join(projectDir, "src", "MainVideo.tsx");
  if (fs.existsSync(mainP)) {
    const mv = fs.readFileSync(mainP, "utf8");
    const m = mv.match(/<Audio[^>]*staticFile\(\s*["']([^"']+)["']\s*\)/);
    if (m) return m[1];
  }
  const videoM = tlSrc.match(/roughCutVideo:\s*["']([^"']+)["']/);
  if (videoM) return videoM[1];
  for (const cand of [
    "media/master_voice.wav",
    "media/rough_cut.mp4",
    "audio/master_voice.wav",
  ]) {
    if (fs.existsSync(path.join(projectDir, "public", cand))) return cand;
  }
  return "";
}

function resolveImportedLocalFiles(projectDir, filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const txt = fs.readFileSync(filePath, "utf8");
  const dir = path.dirname(filePath);
  const extras = [];
  const impRe = /from\s+["'](\.[^"']+)["']/g;
  let m;
  while ((m = impRe.exec(txt)) !== null) {
    const rel = m[1];
    // Keep the legacy --dump-acts format. The cache also resolves transitive imports.
    if (rel.includes("/components/") || rel.includes("/data/") || rel.includes("/theme/")) continue;
    for (const ext of ["", ".tsx", ".ts"]) {
      const cand = path.resolve(dir, rel + ext);
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        extras.push(cand);
        break;
      }
    }
  }
  return extras;
}

function extractBraceBlock(src, startRe) {
  const km = src.match(startRe);
  if (!km || km.index === undefined) return "";
  const openBrace = km.index + km[0].length - 1;
  let depth = 0;
  for (let i = openBrace; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(openBrace + 1, i);
    }
  }
  return "";
}


function parseProjectActs(projectDir) {
  const tlPath = path.join(projectDir, "src", "data", "timeline.ts");
  const tlSrc = fs.existsSync(tlPath) ? fs.readFileSync(tlPath, "utf8") : "";
  const fps = detectFps(projectDir, tlSrc);
  const masterAudioRel = detectMasterAudio(projectDir, tlSrc);

  // -------------------------------------------------------------------------
  // Priority 1: Explicit acts.json (or src/data/acts.json)
  // -------------------------------------------------------------------------
  for (const cand of [
    path.join(projectDir, "acts.json"),
    path.join(projectDir, "src", "data", "acts.json"),
  ]) {
    if (fs.existsSync(cand)) {
      const cfg = JSON.parse(fs.readFileSync(cand, "utf8"));
      const actFps = cfg.fps || fps;
      const totalFrames = cfg.totalFrames || Math.max(...cfg.acts.map((a) => a.endFrame + 1));
      const acts = cfg.acts.map((a, idx) => {
        const sf = Number(a.startFrame);
        const ef = Number(a.endFrame);
        const files = [...(a.files || []), ...(a.assets || []).map((f) => "public/" + f)].map((f) => path.resolve(projectDir, f));
        return {
          index: a.index || idx + 1,
          key: a.id || a.key || `act_${String(idx + 1).padStart(2, "0")}`,
          startFrame: sf,
          endFrame: ef,
          frameCount: ef - sf + 1,
          startSec: Number((sf / actFps).toFixed(3)),
          endSec: Number(((ef + 1) / actFps).toFixed(3)),
          files,
        };
      });
      return {
        schema: "acts.json",
        fps: actFps,
        totalFrames,
        durationSec: totalFrames / actFps,
        masterAudioRel: cfg.masterAudio || masterAudioRel,
        scenes: acts,
        tlPath,
      };
    }
  }

  // -------------------------------------------------------------------------
  // Priority 2: Modern Act-grouped architecture (SCENES + src/scenes/Act*.tsx)
  // -------------------------------------------------------------------------
  const scenesDir = path.join(projectDir, "src", "scenes");
  const actFiles = fs.existsSync(scenesDir)
    ? fs
        .readdirSync(scenesDir)
        .filter((f) => /^Act\d+.*\.tsx$/i.test(f))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : [];

  if (actFiles.length > 0 && /export\s+const\s+SCENES\s*=/.test(tlSrc)) {
    const scenesBlock = extractBraceBlock(tlSrc, /export\s+const\s+SCENES\s*=\s*\{/);
    const subSceneMap = new Map();
    // Pattern 2A: key: w("1A", 0, 99, "dark")
    const wRe = /(\w+)\s*:\s*\w+\(\s*["'][^"']*["']\s*,\s*(\d+)\s*,\s*(\d+)/g;
    let wm;
    while ((wm = wRe.exec(scenesBlock)) !== null) {
      subSceneMap.set(wm[1], { from: Number(wm[2]), to: Number(wm[3]) });
    }
    // Pattern 2B: key: { from: 0, to: 99 } or { startFrame: 0, endFrame: 99 }
    const objRe = /(\w+)\s*:\s*\{[^{}]*?(?:from|startFrame)\s*:\s*(\d+)[^{}]*?(?:to|endFrame)\s*:\s*(\d+)/g;
    let om;
    while ((om = objRe.exec(scenesBlock)) !== null) {
      if (!subSceneMap.has(om[1])) {
        subSceneMap.set(om[1], { from: Number(om[2]), to: Number(om[3]) });
      }
    }

    const totM = tlSrc.match(/export\s+const\s+TOTAL_FRAMES\s*=\s*(\d+)/);
    const maxTo = subSceneMap.size
      ? Math.max(...[...subSceneMap.values()].map((v) => v.to))
      : 0;
    const totalFrames = totM ? Number(totM[1]) : maxTo;

    const rawActs = [];
    for (const af of actFiles) {
      const fullPath = path.join(scenesDir, af);
      const actSrc = fs.readFileSync(fullPath, "utf8");
      const extras = resolveImportedLocalFiles(projectDir, fullPath);
      let minF = Infinity;
      let maxT = -1;
      for (const m of actSrc.matchAll(/SCENES\.(\w+)/g)) {
        const win = subSceneMap.get(m[1]);
        if (win) {
          if (win.from < minF) minF = win.from;
          if (win.to > maxT) maxT = win.to;
        }
      }
      if (Number.isFinite(minF) && maxT > minF) {
        rawActs.push({
          key: path.basename(af, ".tsx"),
          from: minF,
          to: maxT,
          files: [fullPath, ...extras],
        });
      }
    }

    if (rawActs.length > 0) {
      rawActs.sort((a, b) => a.from - b.from);
      const acts = rawActs.map((a, idx) => {
        const startFrame = idx === 0 ? 0 : a.from;
        const nextFrom = idx + 1 < rawActs.length ? rawActs[idx + 1].from : totalFrames;
        const endFrame = Math.max(startFrame, nextFrom - 1);
        const startSec = Number((startFrame / fps).toFixed(3));
        const endSec = Number(((endFrame + 1) / fps).toFixed(3));
        return {
          index: idx + 1,
          key: a.key,
          startFrame,
          endFrame,
          frameCount: endFrame - startFrame + 1,
          startSec,
          endSec,
          files: a.files,
        };
      });
      return {
        schema: "SCENES+Act*.tsx",
        fps,
        totalFrames,
        durationSec: totalFrames / fps,
        masterAudioRel,
        scenes: acts,
        tlPath,
      };
    }
  }

  // -------------------------------------------------------------------------
  // Priority 3: Classic TIMELINE.scenes + Scene01_*.tsx
  // -------------------------------------------------------------------------
  if (!tlSrc) {
    throw new Error(`找不到时间轴文件: ${tlPath}（且未提供 acts.json）`);
  }
  const durM = tlSrc.match(/durationSec:\s*([\d.]+)/);
  const durationSec = durM ? Number(durM[1]) : 0;
  const totalFrames = Math.round(durationSec * fps);

  const constIdx = tlSrc.indexOf("export const TIMELINE");
  const searchSrc = constIdx >= 0 ? tlSrc.slice(constIdx) : tlSrc;
  const block = extractBraceBlock(searchSrc, /scenes:\s*\{/);
  if (!block) {
    throw new Error("无法从 timeline.ts 解析 TIMELINE.scenes 或 SCENES 大幕定义（可提供 acts.json）");
  }

  const sceneRe = /(\w+):\s*\{[^{}]*?startSec:\s*([\d.]+)\s*,[^{}]*?endSec:\s*([\d.]+)/g;
  const rawScenes = [];
  let m;
  while ((m = sceneRe.exec(block)) !== null) {
    rawScenes.push({
      key: m[1],
      startSec: Number(m[2]),
      endSec: Number(m[3]),
    });
  }
  if (rawScenes.length === 0) {
    throw new Error("未在 timeline.ts 中找到任何幕次定义");
  }

  const scenes = rawScenes.map((sc, idx) => {
    const startFrame = Math.max(0, Math.round(sc.startSec * fps));
    const nextStart =
      idx + 1 < rawScenes.length
        ? Math.round(rawScenes[idx + 1].startSec * fps)
        : totalFrames;
    const endFrame = Math.max(startFrame, nextStart - 1);
    const pad2 = String(idx + 1).padStart(2, "0");
    let sceneFile = "";
    if (fs.existsSync(scenesDir)) {
      const found = fs
        .readdirSync(scenesDir)
        .find((f) => new RegExp(`^Scene${pad2}\\b|^Scene${pad2}_`, "i").test(f));
      if (found) sceneFile = path.join(scenesDir, found);
    }
    const extras = sceneFile ? resolveImportedLocalFiles(projectDir, sceneFile) : [];
    return {
      index: idx + 1,
      key: sc.key,
      startSec: sc.startSec,
      endSec: sc.endSec,
      startFrame,
      endFrame,
      frameCount: endFrame - startFrame + 1,
      files: sceneFile ? [sceneFile, ...extras] : [],
    };
  });

  return {
    schema: "TIMELINE.scenes+Scene*.tsx",
    fps,
    totalFrames,
    durationSec,
    masterAudioRel,
    scenes,
    tlPath,
  };
}

function validateOutput(file, expectedFrames, fps, requireAudio) {
  const probe = spawnSync("ffprobe", [
    "-v", "error", "-show_entries",
    "stream=codec_type,start_time,duration,nb_frames,sample_rate",
    "-of", "json", file,
  ], { encoding: "utf8" });
  if (probe.status !== 0) throw new Error(`ffprobe 读取失败: ${probe.stderr || probe.error}`);
  const { streams } = JSON.parse(probe.stdout);
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const expected = expectedFrames / fps;
  const duration = Number(video?.duration);
  if (Number(video?.nb_frames) !== expectedFrames || !Number.isFinite(duration) ||
      Math.abs(duration - expected) > 0.5 / fps) {
    throw new Error(`视频帧数或时长不符: ${video?.nb_frames} 帧 / ${duration}s，预期 ${expectedFrames} 帧 / ${expected}s`);
  }
  if (requireAudio && !audio) throw new Error("合片缺少母带音轨");
  if (audio) {
    const tolerance = Math.min(0.9 / fps, 1024 / Number(audio.sample_rate) + 0.002);
    const startDelta = Number(audio.start_time) - Number(video.start_time);
    const endDelta = startDelta + Number(audio.duration) - duration;
    if (![tolerance, startDelta, endDelta].every(Number.isFinite) ||
        Math.max(Math.abs(startDelta), Math.abs(endDelta)) > tolerance) {
      throw new Error(`音视频首尾时间差超限: ${startDelta.toFixed(4)}s / ${endDelta.toFixed(4)}s，限 ${tolerance.toFixed(4)}s`);
    }
  }
}

// Generate on the destination volume and validate before exposing a new file.
// An error (including a Windows sharing violation) leaves the previous output intact.
function publish(target, expectedFrames, fps, requireAudio, write) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.render-${crypto.randomUUID()}.mp4`);
  try {
    const elapsed = write(tmp);
    validateOutput(tmp, expectedFrames, fps, requireAudio);
    fs.renameSync(tmp, target);
    return elapsed;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function ensureBundle(projectDir, bundleDir, allowReuse, hash) {
  const stamp = path.join(bundleDir, ".inc_inputs");
  if (allowReuse && hash && fs.existsSync(path.join(bundleDir, "index.html")) &&
      fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === hash) return;
  if (allowReuse) console.log("工程依赖已变化或无法验证，重新打包。");
  fs.rmSync(stamp, { force: true });
  const bt = runRemotion(["bundle", "src/index.ts", "--out-dir", bundleDir], projectDir, "Bundle");
  if (hash) fs.writeFileSync(stamp, hash);
  console.log(`  ✓ Bundle 完成 (${bt}s)`);
}

function runCmd(cmd, args, cwd, label) {
  const t0 = Date.now();
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: false,
  });
  if (res.status !== 0) {
    throw new Error(`[失败] ${label} (exit ${res.status})`);
  }
  return ((Date.now() - t0) / 1000).toFixed(1);
}

function runRemotion(remotionArgs, projectDir, label) {
  const cliJs = path.join(projectDir, "node_modules", "@remotion", "cli", "remotion-cli.js");
  if (!fs.existsSync(cliJs)) {
    throw new Error(`找不到 Remotion CLI: ${cliJs}，请先执行 npm install`);
  }
  return runCmd(process.execPath, [cliJs, ...remotionArgs], projectDir, label);
}

// ---------------------------------------------------------------------------
// 3. 主流程
// ---------------------------------------------------------------------------
function main() {
  const tAll = Date.now();
  const opts = parseArgs(process.argv);
  const projectDir = opts.project;
  const compId = opts.comp || detectCompositionId(projectDir);
  const chrome = findLocalChrome(opts.browser);
  const workDir = path.join(projectDir, "work");
  const bundleDir = path.join(workDir, "inc_bundle");

  // -------------------------------------------------------------------------
  // 模式 S：Gate 1.5 静帧定调 / 渲染前 5 秒剧照自检（--stills 12,188,415,492）
  // -------------------------------------------------------------------------
  if (opts.stills) {
    const frameNums = opts.stills
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (frameNums.length === 0) {
      throw new Error(`--stills 参数无效: ${opts.stills}（示例: --stills 12,188,415,492）`);
    }
    const outSheet = opts.out
      ? path.resolve(projectDir, opts.out)
      : path.join(projectDir, "out", `${compId}_still_self_check.jpg`);
    const stillsDir = path.join(path.dirname(outSheet), "_stills_" + path.basename(outSheet, path.extname(outSheet)));
    console.log(`\n▶ Gate 1.5 / 5 秒剧照自检模式：Comp=${compId} | 帧=${frameNums.join(",")} -> ${outSheet}\n`);
    if (opts.dryRun) return;

    fs.mkdirSync(stillsDir, { recursive: true });
    // A prototype may not have an acts manifest yet. Only reuse a verified bundle.
    let stillHash;
    if (opts.skipBundle) {
      try {
        stillHash = buildInputs(projectDir, parseProjectActs(projectDir), {}).bundleHash;
      } catch {
        // Fall through to a fresh bundle when no timeline has been authored yet.
      }
    }
    ensureBundle(projectDir, bundleDir, opts.skipBundle, stillHash);

    const rendered = [];
    for (const f of frameNums) {
      const jpgPath = path.join(stillsDir, `still_f${String(f).padStart(4, "0")}.jpg`);
      const sArgs = [
        "still", bundleDir, compId, jpgPath,
        `--frame=${f}`, "--image-format=jpeg", "--jpeg-quality=92",
        `--gl=${opts.gl}`,
      ];
      if (chrome) sArgs.push(`--browser-executable=${chrome}`);
      if (opts.props) sArgs.push(`--props=${opts.props}`);
      runRemotion(sArgs, projectDir, `Still f${f}`);
      rendered.push({ frame: f, path: jpgPath });
    }

    const pyStitch = `
import json, math, sys
from PIL import Image, ImageDraw
items = json.loads(sys.argv[1])
out_p = sys.argv[2]
cols = 2 if len(items) <= 4 else 3
rows = math.ceil(len(items) / cols)
tw, th, g = 640, 360, 8
canvas = Image.new("RGB", (cols*tw + (cols+1)*g, rows*th + (rows+1)*g), (76, 76, 80))
dr = ImageDraw.Draw(canvas)
for i, it in enumerate(items):
    r, c = divmod(i, cols)
    x, y = g + c*(tw+g), g + r*(th+g)
    im = Image.open(it["path"]).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y))
    f = it["frame"]
    dr.rectangle([x+6, y+6, x+195, y+30], fill=(0, 0, 0))
    dr.text((x+12, y+10), f"f{f:04d} ({f/30.0:05.2f}s)", fill=(255, 224, 140))
canvas.save(out_p, "JPEG", quality=92)
`;
    const pyBin = process.platform === "win32" ? "py" : "python3";
    runCmd(pyBin, ["-c", pyStitch, JSON.stringify(rendered), outSheet], projectDir, "拼合 8px 隔离槽剧照自检表");
    const elapsed = ((Date.now() - tAll) / 1000).toFixed(1);
    console.log(`\n✓ 剧照自检表已生成 (${elapsed}s): ${outSheet}\n  单帧目录: ${stillsDir}\n`);
    return;
  }

  const tl = parseProjectActs(projectDir);

  if (opts.dumpActs) {
    const dumpPath = path.resolve(opts.dumpActs);
    fs.mkdirSync(path.dirname(dumpPath), { recursive: true });
    fs.writeFileSync(
      dumpPath,
      JSON.stringify(
        {
          schema: tl.schema,
          fps: tl.fps,
          totalFrames: tl.totalFrames,
          durationSec: Number(tl.durationSec.toFixed(3)),
          masterAudio: tl.masterAudioRel,
          acts: tl.scenes.map((s) => ({
            index: s.index,
            id: s.key,
            startFrame: s.startFrame,
            endFrame: s.endFrame,
            frameCount: s.frameCount,
            startSec: s.startSec,
            endSec: s.endSec,
            files: s.files.map((f) => path.relative(projectDir, f).replace(/\\/g, "/")),
          })),
        },
        null,
        2
      ),
      "utf8"
    );
    console.log(`✓ 已导出大幕时间轴清单 -> ${dumpPath}`);
    if (opts.dryRun) return; // Schema discovery for review should not hash every media file.
  }

  const profileMap = {
    review: {
      scale: 1,
      crf: 18,
      x264Preset: "fast",
      imageFormat: "png",
      jpegQuality: 100,
      label: "1080p 真实色彩审片 (1920x1080 · 无损 PNG + BT.709 + CRF18)",
    },
    draft720: {
      scale: 0.75,
      crf: 20,
      x264Preset: "veryfast",
      imageFormat: "jpeg",
      jpegQuality: 86,
      label: "810p 极速盲审草稿 (1440x810 · JPEG86 + CRF20 veryfast)",
    },
    draft540: {
      scale: 0.5,
      crf: 21,
      x264Preset: "veryfast",
      imageFormat: "jpeg",
      jpegQuality: 82,
      label: "540p 闪电草稿 (960x540 · JPEG82 + CRF21 veryfast)",
    },
    final: {
      scale: 1,
      crf: 17,
      x264Preset: "medium",
      imageFormat: "png",
      jpegQuality: 100,
      label: "1080p 无损 PNG + BT.709 终版 (PNG + BT.709 + CRF17 medium)",
    },
  };
  const prof = profileMap[opts.mode];
  if (!prof) {
    throw new Error(`未知模式 --mode ${opts.mode}，可选: review | draft720 | draft540 | final`);
  }

  console.log(`\n=============================================================`);
  console.log(`  通用大幕增量渲染器 v3.1 | Schema: ${tl.schema} | Comp: ${compId}`);
  console.log(`  规格: ${prof.label}`);
  console.log(`  总时长: ${tl.durationSec.toFixed(3)}s (${tl.totalFrames} 帧 @ ${tl.fps}fps) | 共 ${tl.scenes.length} 个大幕/幕次`);
  console.log(`  母带声: ${tl.masterAudioRel || "(未指定)"} | GL: ${opts.gl} | 并发: ${opts.concurrency}x`);
  console.log(`=============================================================\n`);

  const cacheDir = path.join(workDir, "inc_cache", opts.mode);
  if (!opts.dryRun) {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(path.join(projectDir, "out"), { recursive: true });
  }

  // -------------------------------------------------------------------------
  // 模式 A：单幕 / 指定帧区间 闪电带声小样（--clip N 或 --frames A-B）
  // -------------------------------------------------------------------------
  if (opts.clip || opts.frames) {
    let sf = 0;
    let ef = 0;
    let tag = "";
    if (opts.clip) {
      const sc = tl.scenes.find((s) => s.index === opts.clip);
      if (!sc) throw new Error(`找不到第 ${opts.clip} 幕（共 ${tl.scenes.length} 幕）`);
      sf = sc.startFrame;
      ef = sc.endFrame;
      tag = `clip_act${String(sc.index).padStart(2, "0")}_${sc.key}`;
    } else {
      const [a, b] = opts.frames.split("-").map(Number);
      sf = a;
      ef = b;
      tag = `clip_${sf}_${ef}`;
    }
    const outClip = opts.out
      ? path.resolve(projectDir, opts.out)
      : path.join(projectDir, "out", `${tag}_${opts.mode}.mp4`);

    console.log(`▶ 闪电单段模式：帧 ${sf}..${ef} (${ef - sf + 1} 帧 / ${((ef - sf + 1) / tl.fps).toFixed(2)}s) -> ${outClip}`);
    if (opts.dryRun) return;

    const clipHash = opts.skipBundle ? buildInputs(projectDir, tl, { includeAudio: true }).bundleHash : undefined;
    ensureBundle(projectDir, bundleDir, opts.skipBundle, clipHash);

    const rArgs = [
      `--frames=${sf}-${ef}`,
      "--codec=h264",
      `--crf=${prof.crf}`,
      `--x264-preset=${prof.x264Preset}`,
      "--pixel-format=yuv420p",
      "--audio-codec=aac",
      "--audio-bitrate=256k",
      `--image-format=${prof.imageFormat}`,
      `--concurrency=${opts.concurrency}`,
      `--gl=${opts.gl}`,
    ];
    if (prof.imageFormat === "jpeg") rArgs.push(`--jpeg-quality=${prof.jpegQuality}`);
    if (prof.scale !== 1) rArgs.push(`--scale=${prof.scale}`);
    if (chrome) rArgs.push(`--browser-executable=${chrome}`);
    if (opts.props) rArgs.push(`--props=${opts.props}`);

    const rt = publish(outClip, ef - sf + 1, tl.fps, false, (tmp) =>
      runRemotion(["render", bundleDir, compId, tmp, ...rArgs], projectDir, `单段渲染 ${tag}`));
    console.log(`\n✓ 单段闪电小样已导出 (${rt}s): ${outClip}\n`);
    return;
  }

  // -------------------------------------------------------------------------
  // 模式 B：全片大幕智能增量缓存 + FFmpeg 0 漂移无损合片
  // -------------------------------------------------------------------------
  const manifestPath = path.join(cacheDir, "manifest.json");
  const prevManifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    : { segments: {} };

  if (!tl.scenes.length || tl.scenes.some((s, i) => s.frameCount <= 0 ||
        s.startFrame !== (i ? tl.scenes[i - 1].endFrame + 1 : 0)) ||
      tl.scenes.at(-1).endFrame + 1 !== tl.totalFrames) {
    throw new Error("幕次时间轴不连续，请检查重叠、缺帧和总时长");
  }
  for (const index of opts.only ?? []) {
    if (!tl.scenes.some((sc) => sc.index === index)) throw new Error(`找不到第 ${index} 幕`);
  }
  const propsPath = opts.props && !/^\s*[\[{]/.test(opts.props) && path.resolve(projectDir, opts.props);
  const props = propsPath && fs.statSync(propsPath, { throwIfNoEntry: false })?.isFile()
    ? fileHash(propsPath) : opts.props;
  const { inputs, bundleHash } = buildInputs(projectDir, tl, {
    prof, props, compId, gl: opts.gl, chrome,
  });
  const plan = tl.scenes.map((sc, i) => {
    const pad = String(sc.index).padStart(2, "0");
    const segPath = path.join(cacheDir, `seg_${pad}_${sc.startFrame}-${sc.endFrame}.mp4`);
    const sceneHash = inputs[i].hash;
    const cached = prevManifest.segments?.[sc.key];
    const cacheValid = Boolean(
      cached && cached.hash === sceneHash && fs.existsSync(segPath) && cached.size === fs.statSync(segPath).size
    );

    let needRender = false;
    let reason = "命中缓存";
    if (opts.only?.includes(sc.index)) {
      needRender = true;
      reason = "--acts/--only 指定重渲";
    } else if (opts.force) {
      needRender = true;
      reason = "--force 强制全量";
    } else if (!cacheValid) {
      needRender = true;
      reason = fs.existsSync(segPath) ? "大幕源码/原型/字幕/参数已变更" : "首次渲染";
    }

    return { sc, pad, segPath, needRender, reason, inputs: inputs[i] };
  });

  // 跨幕重叠联动防闪跳（仅当 MainVideo.tsx 声明了非 none 跨幕重叠时生效）
  const mainVideoPath = path.join(projectDir, "src", "MainVideo.tsx");
  if (fs.existsSync(mainVideoPath)) {
    const mvSrc = fs.readFileSync(mainVideoPath, "utf8");
    const overlapKeys = new Set();
    const entryRe = /win:\s*timeline\.scenes\.(\w+)[^}]*?inKind:\s*["']([^"']+)["'][^}]*?inDur:\s*(\d+)/g;
    let em;
    while ((em = entryRe.exec(mvSrc)) !== null) {
      if (em[2] !== "none" && Number(em[3]) > 0) overlapKeys.add(em[1]);
    }
    for (let i = 0; i < plan.length - 1; i++) {
      if (plan[i].needRender && !plan[i + 1].needRender && overlapKeys.has(plan[i + 1].sc.key)) {
        plan[i + 1].needRender = true;
        plan[i + 1].reason = `承接幕${plan[i].pad}跨幕重叠尾帧自动联动重渲`;
      }
    }
  }

  const dirtyList = plan.filter((p) => p.needRender);
  const dirtyFrames = dirtyList.reduce((acc, p) => acc + p.sc.frameCount, 0);

  console.log("大幕/幕次缓存命中计划：");
  for (const p of plan) {
    const mark = p.needRender ? "[重渲]" : "[复用]";
    const durS = (p.sc.frameCount / tl.fps).toFixed(1);
    console.log(
      `  ${mark} Act${p.pad} (${String(p.sc.startFrame).padStart(4)}..${String(p.sc.endFrame).padStart(4)}, ${durS.padStart(5)}s) ${p.sc.key.padEnd(26)} — ${p.reason}`
    );
  }
  console.log(
    `\n▶ 本次仅需渲染 ${dirtyList.length}/${plan.length} 幕（${dirtyFrames}/${tl.totalFrames} 帧，节省 ${((1 - dirtyFrames / Math.max(1, tl.totalFrames)) * 100).toFixed(1)}% 渲染量！）\n`
  );

  if (opts.dryRun) return;

  // 1) 若有脏大幕，执行一次 Bundle + 逐幕渲染纯视频缓存（--muted 避免 AAC 拼接漂移）
  if (dirtyList.length > 0) {
    ensureBundle(projectDir, bundleDir, opts.skipBundle, bundleHash);
    for (const p of dirtyList) {
      const rArgs = [
        `--frames=${p.sc.startFrame}-${p.sc.endFrame}`,
        "--muted",
        "--codec=h264",
        `--crf=${prof.crf}`,
        `--x264-preset=${prof.x264Preset}`,
        "--pixel-format=yuv420p",
        "--color-space=bt709",
        `--image-format=${prof.imageFormat}`,
        `--concurrency=${opts.concurrency}`,
        `--gl=${opts.gl}`,
      ];
      if (prof.imageFormat === "jpeg") rArgs.push(`--jpeg-quality=${prof.jpegQuality}`);
      if (prof.scale !== 1) rArgs.push(`--scale=${prof.scale}`);
      if (chrome) rArgs.push(`--browser-executable=${chrome}`);
      if (opts.props) rArgs.push(`--props=${opts.props}`);

      const rt = publish(p.segPath, p.sc.frameCount, tl.fps, false, (tmp) =>
        runRemotion(["render", bundleDir, compId, tmp, ...rArgs], projectDir, `渲染 Act${p.pad} (${p.sc.key})`));
      prevManifest.segments[p.sc.key] = {
        ...p.inputs,
        size: fs.statSync(p.segPath).size,
        startFrame: p.sc.startFrame,
        endFrame: p.sc.endFrame,
        updatedAt: new Date().toISOString(),
      };
      const nextManifest = manifestPath + ".tmp";
      fs.writeFileSync(nextManifest, JSON.stringify(prevManifest, null, 2), "utf8");
      fs.renameSync(nextManifest, manifestPath);
      console.log(`  ✓ Act${p.pad} 缓存已更新 (${rt}s)\n`);
    }
  } else {
    console.log("✓ 全部大幕均命中缓存，直接复用视频流。\n");
  }

  if (opts.skipStitch) {
    console.log("✓ 已按 --skip-stitch 仅更新大幕缓存，暂未合片。\n");
    return;
  }

  // 2) FFmpeg -f concat -c:v copy 无损拼接 + 唯一未切过的连续母带音轨封装（0.000ms 零漂移）
  const concatListPath = path.join(cacheDir, "concat_list.txt");
  const concatBody = plan
    .map((p) => `file '${path.basename(p.segPath).replace(/'/g, "'\\''")}'`)
    .join("\n");
  fs.writeFileSync(concatListPath, concatBody + "\n", "utf8");

  const audioInput = opts.audio
    ? path.resolve(projectDir, opts.audio)
    : path.join(projectDir, "public", tl.masterAudioRel);
  if (!fs.existsSync(audioInput)) {
    throw new Error(`找不到连续母带音轨: ${audioInput}（可通过 --audio 指定）`);
  }

  const outMp4 = opts.out
    ? path.resolve(projectDir, opts.out)
    : path.join(projectDir, "out", `${compId}_${opts.mode}_inc.mp4`);
  const st = publish(outMp4, tl.totalFrames, tl.fps, true, (tmpOut) => runCmd(
    "ffmpeg",
    [
      "-y", "-v", "error",
      "-f", "concat", "-safe", "0", "-i", concatListPath,
      "-i", audioInput,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy",
      "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0",
      "-c:a", "aac", "-b:a", "256k",
      "-movflags", "+faststart",
      tmpOut,
    ],
    projectDir,
    "FFmpeg 无损合片 + 连续音轨封装"
  ));

  console.log(`\n=============================================================`);
  console.log(`  ✓ 大幕增量合片完成！总耗时: ${((Date.now() - tAll) / 1000).toFixed(1)}s（FFmpeg 无损封装仅 ${st}s）`);
  console.log(`  输出文件: ${outMp4}`);
  console.log(`  已核验 ${tl.totalFrames} 帧及音视频首尾时间`);
  console.log(`=============================================================\n`);
}

main();
