"""Select by intent, copy a working example with its dependencies, or inspect source footage."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from frame_clock import relative
import motion_catalog as lib
import motion_history as history
from motion_catalog import GALLERY, ROOT, SKILL, SITE, SOURCES, TEMPLATES, data, read, encode


def vocabulary():
    doc = read(SKILL / "references/motion-vocab.md").split("## 二、")[0]
    files = {f.name: f for f in TEMPLATES.rglob("*.ts*") if f.is_file()}
    mapped = []
    for row in doc.splitlines():
        if not row.startswith("| **"):
            continue
        name, _, source, *_ = row.split("|")[1:]
        fields = re.findall(r"`([^`]+)`", source)
        current = None
        exports = []
        for value in fields:
            if value.endswith((".ts", ".tsx")):
                current = files.get(Path(value).name)
                if not current:
                    raise ValueError("词汇表指向不存在的模块 " + value)
                continue
            symbol = value.split("(")[0]
            if not current or symbol not in lib.EXPORT.findall(read(current)):
                raise ValueError(f"{current} 没有导出 {symbol}")
            exports.append([current.relative_to(TEMPLATES).as_posix(), symbol])
        if not exports:
            raise ValueError("未绑定词条 " + name)
        mapped.append({"name": name.strip().replace("**", ""), "exports": exports})
    if not mapped:
        raise ValueError("词汇表为空")
    return mapped


def manifest(current=None):
    records = data(history.HISTORY)
    items = []
    for c in lib.cards():
        paths = lib.dependencies(c)
        example = "gallery/" + c["id"] + ".tsx"
        files = [rel for rel in paths if rel != example and not rel.startswith("assets/")]
        asset = [rel for rel in paths if rel.startswith("assets/")]
        intro = read(paths[example])
        fields = list(dict.fromkeys(re.findall(r'\b([A-Za-z]\w*)=(?=[{"])', intro)))
        fields = [x for x in fields if x not in ("style", "key", "src", "width", "height")]
        demo = " --entry --demo-words" if c["id"] == "Cues" else " --entry"
        install = (
            "py -3.12 .agents/skills/hubo-hybrid-video/scripts/motion_library.py install --id "
            + c["id"]
            + ' --project ".\\本期\\remotion工程"'
        )
        items.append(
            {
                **c,
                "example": example,
                "modules": files,
                "assets": asset,
                "params": fields,
                "install": install,
                "demoFlags": demo,
                "usage": history.usage(c, records),
                "movie": f"media/{c['id']}.webm",
                "mp4File": f"media/{c['id']}.mp4",
                "frameSheet": f"media/{c['id']}.webp",
                "posterFile": f"media/{c['id']}.jpg",
            }
        )
    ids = {i["id"] for i in items}
    routes = data(GALLERY / "routes.json")
    for route in routes:
        if (
            set(
                route["first"]
                + route.get("substitutes", [])
                + [route["classic"], route.get("experiment", route["classic"])]
            )
            - ids
        ):
            raise ValueError("检索表使用了未收录的条目")
    projects = [p["name"] for p in records["projects"]]
    return dict(
        schema=1,
        fps=lib.VIDEO_RATE,
        sheetColumns=lib.SHEET_COLUMNS,
        base=relative(TEMPLATES, SITE),
        items=items,
        routes=routes,
        recent=history.recent_motifs(items, records, current=current),
        history=dict(
            projects=projects,
            scenes=sum(len(p["scenes"]) for p in records["projects"]),
            scope=records["scope"],
            decisions=records["decisions"],
        ),
    )


def suggest(db, query, callback=False, recent=(), limit=4):
    payload = dict(db=db, query=query, options=dict(callback=callback, recent=recent))
    raw = subprocess.check_output(
        ["node", str(SKILL / "scripts/motion_search.cjs")], input=encode(payload).encode()
    )
    result = json.loads(raw)
    by_id = {c["id"]: c for c in db["items"]}
    selected = []
    for rank in result.pop("ranked")[:limit]:
        item = by_id[rank["id"]]
        selected.append(
            dict(
                **rank,
                **{k: item[k] for k in ("title", "layer", "status", "why", "avoid", "example", "install")},
            )
        )
    return dict(query=query, results=selected, **result)


def display(plan):
    print("本片有意呼应" if plan["callback"] else "按叙事用途匹配，近期主视觉适当后移")
    for i, c in enumerate(plan["results"], 1):
        flag = " · 近期用过" if c["repeated"] else ""
        print(
            f"{i}. {c['id']}　{c['title']}　{c['layer']} / {c['status']}{flag}\n   {c['why']}\n   不适用　{c['avoid']}"
        )
    if plan["results"]:
        print("按需安装　" + plan["results"][0]["install"])
    print("已知做法　" + (plan["familiar"] or "没有直接匹配"))
    if plan["alternate"]:
        print("可试播的新机制　" + plan["alternate"])
    print("另一个构思（尚未制作）　" + plan["proposal"] + "\n看样标准　" + plan["test"])


def find_shots(query, source="", limit=10):
    listing = data(SOURCES / "reference_index.json")["sources"]
    hits = []
    for item in listing:
        if source and source not in (item["source"],) and source.lower() not in item["name"].lower():
            continue
        folder = (SOURCES / item["index"]).parent
        idx = data(folder / "shot_index.json")
        for s in idx["shots"]:
            text = " ".join((item["name"], s["id"], s["speech"], s["context"], s["tone"], s["note"]))
            if query.lower() not in text.lower():
                continue
            hits.append(
                {
                    **s,
                    "source": item["name"],
                    "status": item["status"],
                    "extract": f'py -3.12 .agents/skills/hubo-hybrid-video/scripts/reference_index.py "{relative(folder, ROOT)}" --shot {s["shot"]}',
                }
            )
            if len(hits) >= limit:
                return hits
    return hits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="cmd", required=True)
    match = commands.add_parser("suggest", help="按表达目的检索，给出已有做法和新提案")
    match.add_argument("query")
    match.add_argument("--callback", action="store_true")
    match.add_argument("--recent", action="append", default=[], help="近期主视觉的示例 ID 或 motif，可重复")
    match.add_argument("--current", help="排除本期目录名，避免把本片用法计作跨片重复")
    match.add_argument("--limit", type=int, default=4)
    match.add_argument("--json", action="store_true")
    commands.add_parser("show", help="显示依赖、参数、历史与完整调用").add_argument("id")
    copy = commands.add_parser("install", help="只装所需文件，已修改文件不覆盖")
    copy.add_argument("--project", type=Path, required=True)
    group = copy.add_mutually_exclusive_group(required=True)
    group.add_argument("--id", action="append")
    group.add_argument("--all", action="store_true")
    copy.add_argument("--dry-run", action="store_true")
    copy.add_argument("--prefix", default="")
    copy.add_argument("--entry", action="store_true", help="创建独立预览入口，不更改项目主入口")
    copy.add_argument("--demo-words", action="store_true", help="只在独立样例工程安装演示词表")
    lookup = commands.add_parser("shots")
    lookup.add_argument("query", nargs="?", default="")
    lookup.add_argument("--source", default="")
    lookup.add_argument("--limit", type=int, default=8)
    commands.add_parser("scan", help="从场景 JSX、直接函数调用和迭代记录更新复用统计").add_argument(
        "--typescript-project"
    )
    commands.add_parser("build", help="更新静态页面和机器索引")
    check = commands.add_parser("check", help="检查映射、来源、索引、资源与预览")
    check.add_argument("--deep", action="store_true", help="解码全部预览并核对帧数")
    check.add_argument(
        "--browser-executable",
        type=Path,
        help="用指定的无头浏览器加测离线选镜和同步播放，需要 Python playwright",
    )
    a = parser.parse_args()
    if getattr(a, "limit", 1) < 1:
        parser.error("limit 必须为正数")
    if a.cmd == "install":
        print(
            encode(
                lib.install(
                    a.project,
                    lib.choose(a.id or []),
                    entry=a.entry,
                    demo_words=a.demo_words,
                    prefix=a.prefix,
                    dry_run=a.dry_run,
                )
            )
        )
    elif a.cmd == "suggest":
        plan = suggest(manifest(a.current), a.query, a.callback, a.recent, a.limit)
        print(encode(plan)) if a.json else display(plan)
    elif a.cmd == "show":
        card = lib.choose([a.id])[0]
        print(encode(next(c for c in manifest()["items"] if c["id"] == card["id"])))
        print(read(GALLERY / (a.id + ".tsx")))
    elif a.cmd == "shots":
        print(encode(find_shots(a.query, a.source, a.limit)))
    elif a.cmd == "scan":
        log = history.write_snapshot(a.typescript_project)
        print(
            f"{len(log['projects'])} 个工程，{sum(len(p['scenes']) for p in log['projects'])} 个场景文件，{len(log['decisions'])} 条有来源的记录"
        )
    else:
        from motion_site import build

        build(manifest(), vocabulary(), check=a.cmd == "check", deep=getattr(a, "deep", False))
        if a.cmd == "check" and a.browser_executable:
            from motion_viewer_smoke import verify_viewer

            verify_viewer(SITE / "index.html", a.browser_executable)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as e:
        sys.exit(str(e))
