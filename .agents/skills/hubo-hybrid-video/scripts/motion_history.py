"""Separate actual scene call sites from explicit editorial feedback and deliberate callbacks."""

from __future__ import annotations

from collections import Counter
from pathlib import Path
import json
import subprocess

from frame_clock import save_json
from motion_catalog import GALLERY, ROOT, SKILL, cards, data, read

HISTORY = GALLERY / "usage.json"
CALLBACK = {"callback", "callback_step3", "card2", "card3"}
PILLARS = {"ThreePillars", "Pillars3DFlipDirectory", "ThreeStepPillars3D", "ThreePillarsStage"}
LOG_DIR = "03_分镜规范与参考"


def validate_decision(motion, row):
    if (
        not isinstance(motion, dict)
        or not isinstance(motion.get("motif"), str)
        or not motion["motif"].strip()
    ):
        raise ValueError("动效记录需要填写具体的 motif")
    if motion.get("role") not in ("primary", "callback", "support"):
        raise ValueError("role 取 primary、callback 或 support")
    if motion.get("verdict") not in ("selected", "rejected", "issue", "revision", "unconfirmed"):
        raise ValueError("verdict 无效")
    if motion.get("verdict") in ("selected", "rejected"):
        quote = motion.get("quote")
        if (
            "用户" not in row["source"]
            or not isinstance(quote, str)
            or not quote.strip()
            or quote not in "\n".join(row[k] for k in ("issue", "change", "result"))
        ):
            raise ValueError("用户选用或否决须有对应的用户来源和记录中可回查的原话")
    if "card" in motion and motion["card"] not in {c["id"] for c in cards()}:
        raise ValueError("未知的动效库 ID")
    if not isinstance(motion.get("scope"), str) or not motion["scope"].strip():
        raise ValueError("请指出此次反馈适用的场景或范围")


def decisions():
    linked = {(v["project"], v["revision"]): v for v in data(GALLERY / "history-links.json")}
    result = []
    for file in sorted(ROOT.glob(f"*/{LOG_DIR}/迭代记录.jsonl")):
        project = file.parents[1].name
        for n, line in enumerate(read(file).splitlines(), 1):
            if not line.strip():
                continue
            row = json.loads(line)
            key = (project, row["id"])
            old = linked.pop(key, None)
            motion = row.get("motion", old)
            if not motion:
                continue
            validate_decision(motion, row)
            fields = {
                k: motion[k] for k in ("card", "motif", "scope", "role", "verdict", "quote") if k in motion
            }
            result.append(
                {
                    **fields,
                    "project": project,
                    "revision": row["id"],
                    "line": n,
                    "file": file.relative_to(ROOT).as_posix(),
                    **{k: row[k] for k in ("source", "at", "date", "issue", "change", "result")},
                }
            )
    # On a fresh copy the historical snapshot may be present without its local project logs.
    for p, key in linked:
        if (ROOT / p / LOG_DIR / "迭代记录.jsonl").exists():
            raise ValueError(f"无法定位历史记录 {p} {key}")
    return sorted(result, key=lambda e: e["date"], reverse=True)


def snapshot(ts_project=None):
    command = ["node", str(SKILL / "scripts/motion_usage.mjs")]
    if ts_project:
        command.append(str(Path(ts_project).resolve()))
    result = json.loads(subprocess.check_output(command))
    result["decisions"] = decisions()
    return result


def write_snapshot(ts_project=None):
    result = snapshot(ts_project)
    if not result["projects"]:
        raise ValueError("没有可扫描的工程，保留已有使用记录")
    save_json(HISTORY, result)
    return result


def matches(card, hit):
    if hit["component"] == card["id"] + "Example":
        return True
    if card["id"] in ("Pillars", "Revisit"):
        return hit["component"] in PILLARS and (
            (hit["props"].get("mode") in CALLBACK) == (card["id"] == "Revisit")
        )
    return hit["component"] in card["components"]


def usage(card, history):
    examples = []
    patterns = Counter()
    for p in history["projects"]:
        for scene in p["scenes"]:
            related = [h for h in scene["hits"] if matches(card, h)]
            if not related:
                continue
            for h in related:
                opts = " ".join(f"{k}={v}" for k, v in h["props"].items())
                patterns[(h["component"] + " " + opts).strip()] += h["count"]
            examples.append(
                dict(
                    project=p["name"],
                    date=p["lastSceneEdit"],
                    path=scene["path"],
                    count=sum(h["count"] for h in related),
                    line=related[0]["line"],
                    withOthers=sorted({h["component"] for h in scene["hits"] if h not in related}),
                )
            )
    projects = list(dict.fromkeys(e["project"] for e in examples))
    return dict(
        calls=sum(e["count"] for e in examples),
        scenes=len(examples),
        projects=projects,
        examples=examples,
        patterns=patterns.most_common(8),
        feedback=[d for d in history["decisions"] if d.get("card") == card["id"]],
    )


def recent_motifs(items, history, count=3, current=None):
    """Last scene edit is a fallback signal only. Count primary visual families once per project."""
    names = [
        p["name"]
        for p in history["projects"]
        if p["name"] != current and not any(tag in p["name"].lower() for tag in ("demo", "小样", "草稿"))
    ][:count]
    result = {}
    for item in items:
        if item["layer"] != "组合镜头":
            continue
        hits = [n for n in names if n in item["usage"]["projects"]]
        if hits:
            result.setdefault(item["motif"], set()).update(hits)
    for decision in history["decisions"]:
        if (
            decision["role"] == "primary"
            and decision["verdict"] == "selected"
            and decision["project"] in names
        ):
            result.setdefault(decision["motif"], set()).add(decision["project"])
    return {key: sorted(value) for key, value in result.items()}
