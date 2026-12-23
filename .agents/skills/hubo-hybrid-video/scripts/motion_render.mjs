/** Render the standalone gallery entry in a Remotion project. No project config or account required. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    project: { type: 'string' },
    'browser-executable': { type: 'string' },
    entry: { type: 'string', default: 'src/gallery/preview.tsx' },
    out: { type: 'string', default: 'out/motion-preview' },
    scale: { type: 'string', default: '0.4' },
    concurrency: { type: 'string', default: '1' },
    stills: { type: 'boolean' },
    overwrite: { type: 'boolean' },
  },
});
process.chdir(path.resolve(args.project ?? '.'));
const require = createRequire(path.resolve('package.json'));
const { bundle } = require('@remotion/bundler');
const { openBrowser, getCompositions, renderMedia, renderStill } = require('@remotion/renderer');
const entryPoint = path.resolve(args.entry);
const out = path.resolve(args.out);
const scale = Number(args.scale),
  concurrency = Number(args.concurrency);
const cards = JSON.parse(readFileSync(path.join(path.dirname(entryPoint), 'catalog.json'), 'utf8'));
const ids = positionals.length ? positionals : cards.map((c) => c.id);
if (!ids.length || ids.some((id) => !cards.some((c) => c.id === id)))
  throw new Error('未收录的示例 ID，检查安装目录中的 catalog.json');
if (!(scale > 0 && scale <= 1) || !Number.isInteger(concurrency) || concurrency < 1)
  throw new Error('请检查 scale 与 concurrency');
mkdirSync(out, { recursive: true });
const inputList = path.join(path.dirname(entryPoint), 'render-inputs.json');
const inputMap = existsSync(inputList) ? JSON.parse(readFileSync(inputList, 'utf8')) : null;
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
function inputs(id) {
  if (!inputMap) return null;
  if (!inputMap[id]) throw new Error('渲染依赖清单缺少 ' + id);
  const entryRel = path
    .relative(path.dirname(path.dirname(entryPoint)), entryPoint)
    .split(path.sep)
    .join('/');
  const files = { [entryRel]: sha(entryPoint) };
  for (const rel of inputMap[id]) {
    if (
      !/^(?:assets|gallery|motion-kit|core-kit|gold-archetypes|data)\/[\w./-]+$/.test(rel) ||
      rel.split('/').includes('..')
    )
      throw new Error('无法解析依赖 ' + rel);
    const base = rel.startsWith('assets/') ? path.resolve('public') : path.dirname(path.dirname(entryPoint));
    files[rel] = sha(path.resolve(base, rel));
  }
  return files;
}
const before = new Map(ids.map((id) => [id, inputs(id)]));
const temp = mkdtempSync(path.join(tmpdir(), 'motion-preview-'));
let browser;
try {
  const serveUrl = await bundle({
    entryPoint,
    publicDir: path.resolve('public'),
    outDir: temp,
    enableCaching: true,
  });
  browser = await openBrowser('chrome', { browserExecutable: args['browser-executable'] ?? null });
  const shared = { serveUrl, puppeteerInstance: browser, logLevel: 'warn' };
  const comps = await getCompositions(serveUrl, { puppeteerInstance: browser, logLevel: 'warn' });
  for (const id of ids) {
    const composition = comps.find((c) => c.id === id);
    const { frames, poster } = cards.find((c) => c.id === id);
    if (!composition || composition.durationInFrames !== frames || composition.fps !== 30)
      throw new Error('示例时钟不一致 ' + id);
    const start = Date.now();
    if (args.stills) {
      for (const frame of new Set([
        0,
        Math.floor(frames * 0.22),
        poster,
        Math.floor(frames * 0.8),
        frames - 1,
      ])) {
        const output = path.join(out, id + '-' + String(frame).padStart(4, '0') + '.png');
        if (args.overwrite || !existsSync(output))
          await renderStill({ ...shared, composition, scale, frame, imageFormat: 'png', output });
      }
    } else {
      const outputLocation = path.join(out, id + '.mp4');
      const receipt = path.join(out, id + '.render.json');
      if (!args.overwrite && existsSync(outputLocation)) {
        const saved = existsSync(receipt) && JSON.parse(readFileSync(receipt, 'utf8'));
        if (
          !before.get(id) ||
          !saved ||
          saved.scale !== scale ||
          saved.video !== sha(outputLocation) ||
          JSON.stringify(saved.inputs) !== JSON.stringify(before.get(id))
        ) {
          throw new Error(id + ' 旧预览无法与当前源码对应，请核实后用 --overwrite 重渲染');
        }
        console.log('verified', id);
        continue;
      }
      await renderMedia({
        ...shared,
        composition,
        scale,
        concurrency,
        outputLocation,
        codec: 'h264',
        crf: 17,
        imageFormat: 'jpeg',
        jpegQuality: 92,
        x264Preset: 'veryfast',
        muted: true,
        overwrite: !!args.overwrite,
        isProduction: false,
      });
      if (before.get(id)) {
        if (JSON.stringify(inputs(id)) !== JSON.stringify(before.get(id)))
          throw new Error(id + ' 渲染期间源码变化，请重试');
        writeFileSync(
          receipt,
          JSON.stringify(
            { id, frames, fps: composition.fps, scale, inputs: before.get(id), video: sha(outputLocation) },
            null,
            2,
          ) + '\n',
        );
      }
    }
    console.log(id, frames + 'f', ((Date.now() - start) / 1000).toFixed(1) + 's');
  }
} finally {
  try {
    await browser?.close({ silent: true });
  } finally {
    if (
      path.dirname(path.resolve(temp)) === path.resolve(tmpdir()) &&
      /^motion-preview-[A-Za-z0-9]+$/.test(path.basename(temp))
    ) {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}
