// Read-only dependency discovery for the incremental renderer. Paths are project-relative
// in signatures, so moving an intact project does not invalidate its media cache.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export function digest(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

const slash = (p) => p.split(path.sep).join("/");
const textFile = /\.(?:[cm]?[jt]sx?|css|scss|json)$/i;
const sourceExt = ["", ".tsx", ".ts", ".jsx", ".js", ".css", ".json", ".mjs", ".cjs"];
const sound = /\.(wav|mp3|aac|flac|m4a|ogg|opus)$/i;
const buffer = Buffer.allocUnsafe(1024 * 1024);

export function fileHash(file) {
  // Read bytes even on coarse-mtime file systems and for equal-size replacements.
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null))) hash.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const file = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(file) : e.isFile() ? [file] : [];
  });
}

function importsOf(file, src) {
  const dependencies = new Set();
  // Include re-exports, side-effect imports, require() and literal dynamic imports.
  const local = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["'](\.[^"']+)["']/g;
  for (const [, rel] of src.matchAll(local)) {
    const base = path.resolve(path.dirname(file), rel);
    const paths = [base, path.join(base, "index")];
    if (/\.[cm]?jsx?$/.test(base)) paths.push(base.replace(/\.[cm]?jsx?$/, ""));
    const resolved = paths.flatMap((p) => sourceExt.map((ext) => p + ext))
      .find((p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile());
    if (resolved) dependencies.add(resolved);
  }
  return dependencies;
}

// Supported cue intervals are half-open, as in SubtitleOverlay. Unknown forms
// remain in the common source signature, so a schema change cannot hide an edit.
function splitCues(src, fps) {
  const cues = [];
  const skeleton = src.replace(
    /((?:\b(?:RAW_SUB_LINES|(?:FULL_)?SUBTITLES)\b[^=;]*=|\bsubtitles\s*:)\s*\[)((?:\[[^\[\]]*\]|[^\[\]])*)(\])/g,
    (_, head, body, tail) => {
      const rest = body.replace(/\{\s*[^{}]+\}|\[\s*\d+\s*,\s*\d+\s*,\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*\]/g, (entry) => {
        const tuple = entry.match(/^\[\s*(\d+)\s*,\s*(\d+)/);
        const frame = (name) => {
          const f = entry.match(new RegExp("\\b" + name + "Frame\\s*:\\s*(\\d+)\\s*[,}]"));
          const s = entry.match(new RegExp("\\b" + name + "Sec\\s*:\\s*([\\d.]+)\\s*[,}]"));
          return f ? Number(f[1]) : s ? Number(s[1]) * fps : NaN;
        };
        const start = tuple ? +tuple[1] : frame("start");
        const end = tuple ? +tuple[2] : frame("end");
        if (!(end > start) || (!tuple && !/\btext\s*:/.test(entry))) return entry;
        cues.push({ start, end, entry });
        return "";
      });
      return head + (/^[,\s]*$/.test(rest) ? "" : rest) + tail;
    }
  );
  return { skeleton, cues };
}

export function buildInputs(projectDir, tl, renderOptions) {
  const srcDir = path.join(projectDir, "src");
  const publicDir = path.join(projectDir, "public");
  const rel = (file) => slash(path.relative(projectDir, file));
  const graphs = new Map();
  const aggregate = (roots, excluded = new Set()) => {
    const tree = new Set();
    const queue = [...roots];
    while (queue.length) {
      const file = queue.pop();
      if (excluded.has(file) || tree.has(file)) continue;
      tree.add(file);
      if (!graphs.has(file)) {
        const text = textFile.test(file) && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
        graphs.set(file, { text, imports: importsOf(file, text) });
      }
      for (const dep of graphs.get(file).imports) queue.push(dep);
    }
    return tree;
  };

  const source = filesUnder(srcDir);
  const local = tl.scenes.map((sc) => aggregate(sc.files));
  const assigned = new Set(local.flatMap((tree) => [...tree]));
  const entries = new Set(tl.scenes.flatMap((sc) =>
    sc.files.filter((f, i) => /^src\/scenes\//.test(rel(f)) ||
      (i === 0 && !/^src\/(?:components|data|theme)\//.test(rel(f)) && /\.[jt]sx?$/.test(f)))));
  // All unassigned source is conservatively shared. The app imports scene
  // components to schedule them, but those imports must not turn every scene global.
  const global = aggregate(source.filter((f) => !assigned.has(f) || /^src\/(?:MainVideo|Root|index)\.[jt]sx?$/.test(rel(f))), entries);
  for (const cfg of ["package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "tsconfig.json", "remotion.config.ts", "remotion.config.js"]) {
    const p = path.join(projectDir, cfg);
    if (fs.existsSync(p)) global.add(p);
  }
  const sets = local.map((s, i) => new Set([...(tl.scenes[i].files.length ? s : source), ...global]));
  const names = new Map();
  const bytes = new Map();
  const slices = new Map();
  const dynamic = new Set();
  const matches = new Map();
  for (const sc of tl.scenes) {
    for (const f of sc.files) {
      if (rel(f).startsWith("public/")) names.set(slash(path.relative(publicDir, f)), new Set([f]));
    }
  }
  const visualAudio = [...graphs.values()].some(({ text }) => /\b(?:useAudioData|visualizeAudio|getAudioData|visualizeAudioWaveform)\b/.test(text));
  for (const [file, { text }] of graphs) {
    if (!text) continue;
    if (/(?:^|[\\/])(?:subtitles|timeline)\.[jt]sx?$/i.test(file)) {
      const { skeleton, cues } = splitCues(text, tl.fps);
      if (cues.length) {
        bytes.set(file, digest(skeleton));
        slices.set(file, cues);
      }
    }
    // Literal props, arrays, staticFile() and CSS URLs. Retain ownership
    // through imports instead of hashing every image for every scene.
    for (const [, asset] of text.matchAll(/["'`(]\s*\/?([^"'`()\r\n]*?\.[a-zA-Z0-9]{2,6})(?:[?#][^"'`()\r\n]*)?["'`)]/g)) {
      const normalized = asset.replace(/^public\//, "");
      if (!names.has(normalized)) names.set(normalized, new Set());
      names.get(normalized).add(file);
    }
    if (/staticFile\s*\(\s*(?!\s*["'][^"']+["']\s*\))\S/.test(text)) dynamic.add(file);
    for (const [, prefix] of text.matchAll(/`\/?([^`\r\n$]*)\$\{/g)) {
      if (!prefix || !prefix.includes("/")) continue;
      if (!matches.has(prefix)) matches.set(prefix, new Set());
      matches.get(prefix).add(file);
    }
  }
  for (const file of filesUnder(publicDir)) {
    if (sound.test(file) && !visualAudio && !renderOptions.includeAudio) continue;
    const name = slash(path.relative(publicDir, file));
    const owners = new Set(names.get(name));
    for (const [prefix, refs] of matches) {
      if (name.startsWith(prefix)) for (const ref of refs) owners.add(ref);
    }
    // Unresolved paths may be computed by helpers or provided via runtime props.
    // Include them conservatively, never trust an mtime-only cache.
    if (!owners.size && !renderOptions.props) for (const ref of dynamic) owners.add(ref);
    for (const tree of sets) {
      if (!owners.size || [...owners].some((f) => tree.has(f))) tree.add(file);
    }
  }

  const inputs = tl.scenes.map((sc, i) => {
    const cueRows = [];
    const dependencies = [...sets[i]].sort().map((file) => {
      if (!bytes.has(file)) bytes.set(file, fs.existsSync(file) ? fileHash(file) : null);
      for (const c of slices.get(file) ?? []) {
        if (c.start < sc.endFrame + 1 && c.end > sc.startFrame) cueRows.push(c.entry);
      }
      return [rel(file), bytes.get(file)];
    });
    const hash = digest(["inc-v3", renderOptions, tl.schema, tl.fps, tl.totalFrames, sc.index,
      sc.key, sc.startFrame, sc.endFrame, dependencies, cueRows]);
    return { hash, dependencyCount: dependencies.length, cueCount: cueRows.length };
  });
  return { inputs, bundleHash: digest(inputs.map((it) => it.hash)) };
}
