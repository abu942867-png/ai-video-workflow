/** Inspect JSX syntax only. No loading or executing project scenes or tsconfig plugins. */
import { createRequire } from 'node:module';
import { readdirSync, existsSync, statSync, readFileSync } from 'node:fs';
import { resolve, relative, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
const skill = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(skill, '../../..');
const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const catalog = JSON.parse(read(join(skill, 'templates/gallery/catalog.json')));
const projects = readdirSync(root)
  .map((p) => join(root, p, 'remotion工程'))
  .filter((p) => existsSync(join(p, 'src/scenes')));
const tsRoot = process.argv[2]
  ? resolve(process.argv[2])
  : projects.find((p) => existsSync(join(p, 'node_modules/typescript')));
if (!tsRoot) throw new Error('请在 scan 后传入安装了 typescript 的 Remotion 工程目录');
const ts = createRequire(join(tsRoot, 'package.json'))('typescript');
const posix = (file) => relative(root, file).replaceAll('\\', '/');
const names = new Set(
  catalog
    .flatMap((c) => c.components)
    .concat([
      'LiveHost',
      'SubtitleOverlay',
      'FilmGrainOverlay',
      'ArchivalScreenBox',
      'ArchivalShoulderCard',
      'ThreeStepPillars3D',
      'ThreePillarsStage',
      'CrossFocusSwap',
    ]),
);
const approvedProps = new Set([
  'mode',
  'variant',
  'theme',
  'tone',
  'direction',
  'focusIndex',
  'fromIndex',
  'durationInFrames',
  'delay',
  'duration',
  'fromBlur',
  'fromScale',
  'slices',
  'sampleEvery',
  'fruit',
  'transitionFrames',
  'switchFrame',
  'turnTenths',
]);
function walk(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((d) => {
      const file = join(folder, d.name);
      return d.isDirectory() ? walk(file) : d.isFile() && /\.tsx$/.test(d.name) ? [file] : [];
    })
    .sort();
}
function view(file) {
  const src = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  if (src.parseDiagnostics.length) throw new Error('有语法错误 ' + posix(file));
  const aliases = new Map(),
    hits = new Map();
  for (const node of src.statements) {
    if (!ts.isImportDeclaration(node)) continue;
    const bindings = node.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings))
      for (const n of bindings.elements) {
        aliases.set(n.name.text, n.propertyName?.text ?? n.name.text);
      }
  }
  function visit(node) {
    const jsx = ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
    const call =
      ts.isCallExpression(node) &&
      (ts.isIdentifier(node.expression) ||
        (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)));
    if (jsx || call) {
      const tag = (jsx ? node.tagName : node.expression).getText(src).split('.').at(-1);
      const name = aliases.get(tag) ?? tag;
      if (names.has(name) || (jsx && catalog.some((c) => c.id + 'Example' === name))) {
        const props = {};
        for (const attr of jsx ? node.attributes.properties : []) {
          if (!ts.isJsxAttribute(attr) || !approvedProps.has(attr.name.text)) continue;
          const value = attr.initializer;
          const v = value && ts.isJsxExpression(value) ? value.expression : value;
          if (v && (ts.isStringLiteral(v) || ts.isNumericLiteral(v)) && v.text.length <= 32)
            props[attr.name.text] = v.text;
        }
        const key = name + ' ' + JSON.stringify(props);
        const h = hits.get(key) ?? {
          component: name,
          props,
          count: 0,
          line: src.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        };
        h.count++;
        hits.set(key, h);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(src);
  return { path: posix(file), hits: [...hits.values()] };
}
const result = [];
for (const project of projects) {
  const files = walk(join(project, 'src/scenes'));
  if (!files.length) continue;
  const modified = Math.max(...files.map((p) => statSync(p).mtimeMs));
  result.push({
    name: basename(dirname(project)),
    lastSceneEdit: new Date(modified).toISOString().slice(0, 10),
    sceneEditUTC: new Date(modified).toISOString(),
    scenes: files.map(view),
  });
}
result.sort(
  (a, b) => b.sceneEditUTC.localeCompare(a.sceneEditUTC, 'en') || a.name.localeCompare(b.name, 'en'),
);
process.stdout.write(
  JSON.stringify({ version: 1, scope: '*/remotion工程/src/scenes/**/*.tsx', projects: result }),
);
