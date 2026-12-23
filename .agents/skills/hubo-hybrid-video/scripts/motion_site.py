"""Build a double-clickable viewer. Embedded data, relative media URLs, no web server or remote requests."""

from __future__ import annotations

import json
import re
from urllib.parse import quote

from frame_clock import relative, save_text
from motion_catalog import GALLERY, ROOT, SITE, SKILL, SOURCES, data, read, source_file
from motion_publish import verify
from reference_index import catalog, check_index

DESIGN = SKILL / "templates/motion-viewer"


def source_catalog():
    index_file = SOURCES / "reference_index.json"
    if not index_file.is_file():
        return []
    current = catalog(SOURCES)
    if current != data(index_file):
        raise ValueError("拆解总索引过期，请先运行 reference_index.py --all")
    result = []
    for source in current["sources"]:
        index = SOURCES / source["index"]
        obj = data(index)
        check_index(index.parent, obj, verify_video=False)
        video = (index.parent / obj["file"]).resolve()
        if not video.is_relative_to(ROOT):
            # Do not write absolute personal file paths or out-of-workspace URLs to the viewer.
            continue
        short = re.sub(r"_\d{15,}$", "", source["name"]).replace("_", " · ")
        result.append(
            {
                **source,
                "label": short,
                "video": quote(relative(video, SITE), safe="/"),
                "folder": relative(index.parent, ROOT),
                "indexPath": quote(relative(index, SITE), safe="/"),
                "duration": obj["source_seconds"],
                "targetFps": obj["project_fps"],
                "thumbDir": quote(relative(index.parent / "frames_verified/shots", SITE), safe="/"),
                "cuts": [
                    {
                        k: s[k]
                        for k in (
                            "id",
                            "shot",
                            "source_frames",
                            "source_s",
                            "project_frames",
                            "kind",
                            "note",
                            "speech",
                            "context",
                            "tone",
                        )
                    }
                    for s in obj["shots"]
                ],
            }
        )
    return result


def attach(db, sources):
    files = {}
    for c in db["items"]:
        c["code"] = read(GALLERY / (c["id"] + ".tsx"))
        for path in c["modules"]:
            files[path] = read(source_file(path))
        resolved_refs = []
        for ref in c["refs"]:
            src = next((s for s in sources if s["source"] == ref["source"]), None)
            if not src:
                # In shared/lightweight workspaces without local source videos, skip offline ref links cleanly.
                continue
            if not 0 <= ref["start"] < ref["end"] <= src["duration"] + 0.000001:
                raise ValueError(f"{c['id']} 参考区间缺失或越界")
            hits = [
                s for s in src["cuts"] if s["source_s"][0] < ref["end"] and s["source_s"][1] > ref["start"]
            ]
            if not hits:
                raise ValueError(f"{c['id']} 参考区间没有镜头")
            ref["shots"] = [s["shot"] for s in hits]
            ref["ids"] = [s["id"] for s in hits]
            ref["label"] = src["label"]
            resolved_refs.append(ref)
        c["refs"] = resolved_refs
    return files


def build(db, vocabulary, *, check=False, deep=False):
    verify(db["items"], deep=deep)
    sources = source_catalog()
    files = attach(db, sources)
    db["vocabulary"] = vocabulary
    db["sources"] = [{k: v for k, v in s.items() if k != "cuts"} for s in sources]
    # Code is loaded from disk by AI and embedded for offline copy/paste by the human reader.
    compact = {**db, "items": [{k: v for k, v in c.items() if k != "code"} for c in db["items"]]}
    output = {
        "index.json": json.dumps(compact, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    }
    payload = json.dumps(
        {**db, "sources": sources, "files": files}, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )
    template = read(DESIGN / "viewer.html")
    for slot, value in [
        ("STYLE", read(DESIGN / "viewer.css")),
        ("SEARCH", read(SKILL / "scripts/motion_search.cjs")),
        ("SCRIPT", read(DESIGN / "viewer.js")),
        ("DATA", payload.replace("<", "\\u003c")),
    ]:
        marker = "<!--" + slot + "-->"
        if template.count(marker) != 1:
            raise ValueError("页面模板缺少唯一插槽 " + marker)
        template = template.replace(marker, value)
    output["index.html"] = template
    for name, content in output.items():
        path = SITE / name
        if check:
            if not path.is_file() or read(path) != content:
                raise ValueError(f"动效浏览器已过期 {name}，运行 motion_library.py build")
        else:
            save_text(path, content)
    print(
        f"{len(db['items'])} 个可播放示例，{len(vocabulary)} 条代码映射，{len(sources)} 条参考片，"
        f"{sum(len(s['cuts']) for s in sources)} 镜"
    )
