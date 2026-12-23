// Run with node --test render_incremental.test.mjs. The tiny renderer fixture
// creates real H.264 segments without a browser. FFmpeg/ffprobe are required.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { buildInputs, fileHash } from "./incremental_dependencies.mjs";

const cli = fileURLToPath(new URL("render_incremental.mjs", import.meta.url));
function fixture(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "hubo-inc-"));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), parent);
    assert.match(path.basename(resolved), /^hubo-inc-[a-zA-Z0-9]+$/);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  const put = (name, value) => {
    const dest = path.join(root, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, value);
  };
  const cfg = { fps: 30, totalFrames: 45, masterAudio: "voice.wav",
    acts: [1, 2, 3].map((index) => ({
      index, id: "A" + index, startFrame: (index - 1) * 15, endFrame: index * 15 - 1,
      files: ["src/scenes/Act" + index + ".tsx", "src/data/subtitles.ts"],
    })),
  };
  put("src/data/acts.json", JSON.stringify(cfg));
  put("src/data/subtitles.ts", 'export const SUBTITLES = [{startFrame: 0, endFrame: 15, text: "甲"}, {startFrame: 15, endFrame: 30, text: "乙"}];');
  put("src/MainVideo.tsx", 'import "./scenes/Act1"; import "./scenes/Act2"; import "./scenes/Act3"; import "./shared";');
  put("src/shared.ts", "export const color = 'purple';");
  put("src/scenes/Act1.tsx", 'import {Item} from "../components";');
  put("src/components/index.ts", 'export {Item} from "./inner/Item";');
  put("src/components/inner/Item.tsx", 'export const Item = staticFile("props/one.png");');
  put("src/scenes/Act2.tsx", 'const prop = "props/two.png";');
  put("src/scenes/Act3.tsx", 'const title = "丙";');
  put("public/props/one.png", "0001");
  put("public/props/two.png", "0002");
  return { root, put, cfg };
}

test("subtitle formats, cross-act overlap, imported assets and common components", (t) => {
  const { root, put, cfg } = fixture(t);
  const timeline = { ...cfg, scenes: cfg.acts.map((a) => ({
    ...a, files: a.files.map((f) => path.join(root, f)),
  })) };
  timeline.scenes[2].files.push(path.join(root, "public", "props", "manual.jpg"));
  put("public/props/manual.jpg", "original");
  const hash = () => buildInputs(root, timeline, {}).inputs.map((a) => a.hash);
  let base = hash();
  const changed = (want) => {
    const next = hash();
    assert.deepEqual(next.flatMap((h, i) => h !== base[i] ? [i + 1] : []), want);
    base = next;
  };
  put("public/props/one.png", "0003");
  changed([1]);
  put("public/props/manual.jpg", "edited");
  changed([3]);
  put("src/components/inner/Item.tsx", 'export const Item = staticFile("props/one.png") + "!";');
  changed([1]);
  put("src/shared.ts", "export const color = 'orange';");
  changed([1, 2, 3]);
  put("src/data/subtitles.ts", 'export const SUBTITLES = [{startFrame: 0, endFrame: 15, text: "甲"}, {startFrame: 15, endFrame: 30, text: "改"}];');
  changed([2]);
  for (const format of [
    (x) => 'export const RAW_SUB_LINES: [number, number, string][] = [[0, 10, "a"], [14, 17, "' + x + '"]];',
    (x) => 'export const SUBTITLES = [{startSec: 0.3, endSec: 0.6, text: "a", surface: "' + x + '"}];',
    (x) => 'export const TIMELINE = {subtitles: [{startSec: 0.3, endSec: 0.6, text: "' + x + '"}]};',
  ]) {
    put("src/data/subtitles.ts", format("a"));
    base = hash();
    put("src/data/subtitles.ts", format("b"));
    changed([1, 2]);
  }
});

test("CLI unions manual and invalidated acts, verifies the temporary export and preserves prior output", (t) => {
  const { root, put } = fixture(t);
  const target = path.join(root, "output.mp4");
  const run = (args = [], ok = true, env = {}) => {
    const r = spawnSync(process.execPath, [cli, "--project", root, "--out", target, ...args], {
      encoding: "utf8", env: { ...process.env, ...env },
    });
    assert.equal(r.status === 0, ok, r.stdout + r.stderr);
    return [...r.stdout.matchAll(/\[重渲\] Act(\d+)/g)].map((m) => +m[1]);
  };
  put("node_modules/@remotion/cli/remotion-cli.js", `
    const fs = require("node:fs");
    const path = require("node:path");
    const {execFileSync} = require("node:child_process");
    if (process.argv[2] === "bundle") {
      const dir = process.argv.at(-1);
      fs.mkdirSync(dir, {recursive: true});
      fs.writeFileSync(path.join(dir, "index.html"), "ok");
    } else {
      const [a,b] = process.argv.find(v => v.startsWith("--frames=")).slice(9).split("-").map(Number);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:s=160x90:r=30",
        "-frames:v", String(b - a + 1 - Number(process.env.SHORT_SEGMENT || 0)), "-c:v", "libx264", "-pix_fmt", "yuv420p", process.argv[5]]);
    }
  `);
  const audio = (duration) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
    "sine=frequency=440:sample_rate=48000:duration=" + duration, path.join(root, "public/voice.wav")]);
  audio(1.5);
  assert.deepEqual(run(["--dry-run"]), [1, 2, 3]);
  assert.equal(fs.existsSync(path.join(root, "work")), false);
  assert.deepEqual(run(), [1, 2, 3]);
  assert.deepEqual(run(["--dry-run"]), []);
  put("public/props/one.png", "0004");
  assert.deepEqual(run(["--dry-run", "--acts", "3"]), [1, 3]);
  assert.deepEqual(run(["--skip-bundle", "--acts", "3"]), [1, 3]);
  const before = fileHash(target);
  audio(1.0);
  assert.deepEqual(run([], false), []);
  assert.equal(fileHash(target), before);
  audio(1.5);
  run(["--acts", "1"], false, { SHORT_SEGMENT: "1" });
  assert.equal(fileHash(target), before);
  assert.equal(fs.readdirSync(root).some((f) => f.startsWith(".render-")), false);
  assert.deepEqual(run(), []);
});
