"""Resolve self-contained Remotion examples from the live Skill, including local dependencies."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
from collections.abc import Iterable

SKILL = Path(__file__).resolve().parents[1]
ROOT = SKILL.parents[2]
TEMPLATES = SKILL / "templates"
GALLERY = TEMPLATES / "gallery"
SITE = ROOT / "00_全局制作规范与Skill库" / "06_动效浏览器"
SOURCES = ROOT / "参考视频拆解"
VIDEO_RATE = 30
SHEET_COLUMNS = 10
IMPORT = re.compile(r"""\bfrom\s+['"](\.[^'"]+)['"]""")
ASSET = re.compile(r"""['"](assets/[\w./-]+)['"]""")
EXPORT = re.compile(r"\bexport\s+(?:const|function|class|interface|type)\s+(\w+)")
LAYER = ("基础能力", "单项动效", "组合镜头", "导演用法")


def read(file: Path) -> str:
    return file.read_text(encoding="utf-8-sig")


def data(file: Path):
    return json.loads(read(file))


def encode(value, indent=2):
    return json.dumps(value, ensure_ascii=False, indent=indent, allow_nan=False) + "\n"


def stable_bytes(file):
    if file.suffix in (".ts", ".tsx", ".svg", ".json", ".md", ".csv", ".mjs", ".mts"):
        return read(file).encode("utf-8")
    return file.read_bytes()


def digest(file):
    return hashlib.sha256(stable_bytes(file)).hexdigest()


def cards():
    result = data(GALLERY / "catalog.json")
    names = set()
    for c in result:
        ident = c["id"]
        if not re.fullmatch("[A-Z][A-Za-z0-9]+", ident) or ident.casefold() in names:
            raise ValueError(f"示例 ID 重复或无效 {ident}")
        names.add(ident.casefold())
        if not (0 <= c["poster"] < c["frames"]) or c["layer"] not in LAYER:
            raise ValueError(f"{ident} 分类或海报帧无效")
        if not all(
            c.get(k)
            for k in ("components", "title", "need", "tags", "motif", "why", "avoid", "twist", "status")
        ):
            raise ValueError(f"{ident} 条目不完整")
    return result


def choose(ids: Iterable[str]):
    by_id = {c["id"]: c for c in cards()}
    ids = list(dict.fromkeys(ids))
    for key in ids:
        if key not in by_id:
            raise ValueError(f"没有名为 {key} 的示例")
    return [by_id[key] for key in ids] if ids else list(by_id.values())


def source_file(rel: str):
    """The gallery cue fixture is intentionally outside the real project's data directory."""
    if rel in ("data/wordAt.ts", "data/wordMatch.mjs", "data/wordMatch.d.mts"):
        return TEMPLATES / Path(rel).name
    if rel == "data/words.ts":
        return GALLERY / "sample-words.ts"
    return (SKILL if rel.startswith("assets/") else TEMPLATES) / rel


def dependencies(card: dict):
    """Return virtual paths. Only project-local TS modules and literal bundled assets are copied."""
    result = {}

    def visit(rel):
        if rel in result:
            return
        file = source_file(rel).resolve()
        if not file.is_relative_to(SKILL) or not file.is_file():
            raise ValueError(f"{card['id']} 缺少随附文件 {rel}")
        result[rel] = file
        if rel.startswith("assets/"):
            return
        content = read(file)
        for imp in IMPORT.findall(content):
            module = (TEMPLATES / Path(rel).parent / imp).resolve().relative_to(TEMPLATES)
            if module.suffix == ".mjs":
                visit(module.as_posix())
                visit(module.with_suffix(".d.mts").as_posix())
                continue
            options = [module.with_suffix(ext).as_posix() for ext in (".ts", ".tsx")]
            name = next((item for item in options if source_file(item).is_file()), None)
            if name is None:
                raise ValueError(f"{file.name} 无法解析 {imp}")
            visit(name)
        for item in ASSET.findall(content):
            if ".." in Path(item).parts:
                raise ValueError("资产路径越界")
            visit(item)

    visit("gallery/" + card["id"] + ".tsx")
    exported = {
        name
        for rel, src in result.items()
        if rel.endswith((".ts", ".tsx"))
        for name in EXPORT.findall(read(src))
    }
    missing = set(card["components"]) - exported
    if missing or card["id"] + "Example" not in exported:
        raise ValueError(f"{card['id']} 的组件未导出 {sorted(missing)}")
    return dict(sorted(result.items()))


def fingerprint(card: dict):
    hash_ = hashlib.sha256(encode([card["id"], card["frames"], card["poster"], VIDEO_RATE]).encode())
    for rel, src in dependencies(card).items():
        hash_.update((rel + "\0" + digest(src)).encode())
    return hash_.hexdigest()


def gallery_entry(selected):
    lines = ['import React from "react";', 'import { Composition, registerRoot } from "remotion";']
    for c in selected:
        ident = c["id"]
        lines.append(f'import {{ {ident}Example }} from "./{ident}";')
    lines.append("const Gallery: React.FC = () => <>")
    for c in selected:
        ident = c["id"]
        lines.append(
            f'  <Composition id="{ident}" component={{{ident}Example}} width={{1920}} height={{1080}} durationInFrames={{{c["frames"]}}} fps={{{VIDEO_RATE}}} />'
        )
    lines.extend(["</>;", "registerRoot(Gallery);"])
    return "\n".join(lines) + "\n"


def gallery_inputs(selected):
    return {c["id"]: list(dependencies(c)) for c in selected}


def install(project: Path, selected, *, entry=False, demo_words=False, prefix="", dry_run=False):
    """Never overwrite episode edits or import example timings over a real word table."""
    root = project.resolve()
    if not (root / "package.json").exists() and (root / "remotion工程/package.json").exists():
        root = root / "remotion工程"
    if not (root / "package.json").is_file():
        raise ValueError("请指定有 package.json 的 Remotion 工程或对应单期目录")
    if prefix and not re.fullmatch(r"[A-Za-z][\w-]*", prefix):
        raise ValueError("--prefix 只支持 src 下一个独立子目录名")
    if demo_words and not entry:
        raise ValueError("--demo-words 需要 --entry 独立预览入口")
    base = root / "src" / prefix
    pending = {}
    for card in selected:
        for rel, path in dependencies(card).items():
            if rel == "data/words.ts" and not demo_words:
                if not (base / rel).is_file():
                    raise ValueError("逐词示例需要真实 data/words.ts。独立样例工程可显式指定 --demo-words")
                continue
            if rel == "data/wordAt.ts" and not demo_words and (base / rel).is_file():
                corrected = read(path).replace('from "./words";', 'from "./words.corrected";')
                if read(base / rel) == corrected:
                    if not (base / "data/words.corrected.ts").is_file():
                        raise ValueError(
                            "wordAt 已指向校订表，请先运行 production_context.py --emit-corrected"
                        )
                    continue
            dest = (root / "public" if rel.startswith("assets/") else base) / rel
            pending[dest] = stable_bytes(path)
    if entry:
        pending[base / "gallery/preview.tsx"] = gallery_entry(selected).encode()
        pending[base / "gallery/catalog.json"] = encode(selected).encode()
        pending[base / "gallery/render-inputs.json"] = encode(gallery_inputs(selected)).encode()
    conflicts, to_write = [], []
    for dest, content in pending.items():
        if not dest.resolve().is_relative_to(root) or (
            dest.exists() and (not dest.is_file() or stable_bytes(dest) != content)
        ):
            conflicts.append(dest.relative_to(root).as_posix())
        elif not dest.exists():
            to_write.append((dest, content))
    if conflicts:
        raise ValueError(
            "以下文件存在差异或超出工程，未写入。请选择 --prefix 或手工合并\n" + "\n".join(conflicts)
        )
    if not dry_run:
        for dest, content in to_write:
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open("xb") as handle:
                handle.write(content)
    return dict(
        project=str(root),
        dryRun=dry_run,
        created=[p.relative_to(root).as_posix() for p, _ in to_write],
        unchanged=len(pending) - len(to_write),
        entry=(base / "gallery/preview.tsx").relative_to(root).as_posix() if entry else None,
    )
