"""Shared, read-only adapters for 30 fps Remotion data. All ranges are [start, end)."""
from __future__ import annotations

import ast
import json
import math
import re
from pathlib import Path

FPS = 30
CUT_MARGIN_SEC = 0.10
STR = r'''(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')'''
LITERAL = re.compile(r'''["']?(\w+)["']?\s*:\s*(''' + STR + r'''|-?\d+(?:\.\d+)?)(?=\s*[,}])''')


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig") if path.is_file() else ""


def _objects(text: str):
    # Restrict parsing to literal values. Never run user TS/JS or evaluate expressions.
    clean = re.sub(STR + r"|//[^\n]*|/\*[\s\S]*?\*/",
                   lambda m: "" if m[0].startswith("/") else m[0], text)
    for m in re.finditer(r"\{(?:" + STR + r"""|[^{}"'])*\}""", clean):
        yield {k: ast.literal_eval(v) for k, v in LITERAL.findall(m[0])}


def load_words(project: Path) -> list[dict]:
    """Correct text by word id only; keep the unmodified timing and underlying words.ts."""
    folder = Path(project) / "src/data"
    text = _read(folder / "words.ts")
    corrections_file = folder / "word_corrections.json"
    corrections = json.loads(_read(corrections_file)) if corrections_file.exists() else {}
    if not isinstance(corrections, dict):
        raise ValueError('word_corrections.json expects {"279":"柱"} or {"279":{"from":"肚","to":"柱"}}')
    words = []
    ids = set()
    for row in _objects(text):
        token = row.get("t", row.get("word", row.get("w")))
        if token is None:
            continue
        i = row.get("i", len(words))
        s, e = row.get("s", row.get("start")), row.get("e", row.get("end"))
        if not isinstance(i, int) or i in ids or s is None or e is None or not 0 <= s <= e:
            raise ValueError(f"Invalid word or duplicate id {i!r}")
        ids.add(i)
        if str(i) in corrections:
            patch = corrections.pop(str(i))
            if isinstance(patch, dict):
                if patch.get("from") != token:
                    raise ValueError(f"Stale correction at word {i}")
                patch = patch.get("to")
            if not isinstance(patch, str):
                raise ValueError(f"Correction at word {i} must be text")
            token = patch
        words.append(dict(i=i, t=token, s=s, e=e, sf=row.get("sf", round(s * FPS)),
                          ef=row.get("ef", round(e * FPS))))
    if corrections:
        raise ValueError(f"Unknown word ids: {list(corrections)[:8]}")
    if "WORD_TOKENS" in text and not words:
        raise ValueError("words.ts contains no readable WORD_TOKENS")
    return words


def parse_subtitles(text: str) -> list[dict]:
    cues = []
    for row in _objects(text):
        if "text" not in row:
            continue
        if "startFrame" in row and "endFrame" in row:
            a, b = row["startFrame"], row["endFrame"]
            s, e = a / FPS, b / FPS
        elif "startSec" in row and "endSec" in row:
            s, e = row["startSec"], row["endSec"]
            a, b = math.ceil(s * FPS - 1e-8), math.ceil(e * FPS - 1e-8)
        else:
            continue
        if not 0 <= a < b:
            raise ValueError(f"Invalid subtitle span [{a}, {b})")
        cues.append(dict(startFrame=a, endFrame=b, startSec=s, endSec=e,
                         text=row["text"], surface=row.get("surface", "dark")))
    if not cues:
        for m in re.finditer(r"\[\s*(\d+)\s*,\s*(\d+)\s*,\s*(" + STR + r")\s*\]", text):
            a, b = int(m[1]), int(m[2])
            if not 0 <= a < b:
                raise ValueError(f"Invalid subtitle span [{a}, {b})")
            cues.append(dict(startFrame=a, endFrame=b, startSec=a/FPS, endSec=b/FPS,
                             text=ast.literal_eval(m[3]), surface="dark"))
    return cues


def load_subtitles(project: Path) -> list[dict]:
    folder = Path(project) / "src/data"
    for name in ("subtitles.ts", "timeline.ts"):
        text = _read(folder / name)
        cues = parse_subtitles(text)
        if cues:
            return cues
    return []


def expects_subtitles(project: Path) -> bool:
    data = Path(project)/"src/data"
    return ((data/"subtitles.ts").exists() or (data/"words.ts").exists()
            or bool(re.search(r"\b(?:FULL_SUBTITLES|SUBTITLES|RAW_SUB_LINES|subtitles)\b", _read(data/"timeline.ts")))
            or bool(re.search(r"<Subtitle\w*\b", _read(data.parent/"MainVideo.tsx"))))


def host_plan(project: Path) -> tuple[list[tuple[int, int]], int]:
    """Return known global windows and total mounts. Do not guess unresolved dynamic props."""
    src = Path(project) / "src"
    manifest = src / "data/host_windows.json"
    if manifest.is_file():
        rows = json.loads(_read(manifest))
        ranges = [(r["startFrame"], r["endFrame"]) for r in rows]
        if any(not (isinstance(a, int) and isinstance(b, int) and 0 <= a < b) for a,b in ranges):
            raise ValueError("host_windows.json expects nonempty [startFrame,endFrame) ranges")
        return sorted(set(ranges)), len(ranges)
    windows = set()
    total = 0
    for path in [src/"MainVideo.tsx", *(src/"scenes").rglob("*.tsx")]:
        text = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", _read(path))
        for tag in re.finditer(r"<LiveHost\b[^>]*>", text):
            total += 1
            props = dict(re.findall(r"(\w+)\s*=\s*\{\s*(\d+)\s*\}", tag[0]))
            start = next((props[k] for k in ("globalStartFrame", "videoStartFromFrame",
                                             "sequenceOffsetFrame", "startFrame") if k in props), None)
            dur = props.get("durationFrames", props.get("durationInFrames"))
            if start is not None and dur and int(dur) > 0:
                windows.add((int(start), int(start) + int(dur)))
    return sorted(windows), total


def load_host_windows(project: Path) -> list[tuple[int, int]]:
    return host_plan(project)[0]


def load_cut_frames(data: dict) -> list[int]:
    fps = float(data.get("fps", FPS))
    if abs(fps - FPS) > 0.001:
        raise ValueError(f"cut map fps={fps} does not match project {FPS}")
    cuts = next((data[k] for k in ("true_cuts", "cuts", "cut_timestamps_s", "cuts_sec") if k in data), None)
    if not isinstance(cuts, list) or int(data.get("cut_count", len(cuts))) != len(cuts):
        raise ValueError("Missing or inconsistent cut list")
    result = []
    for cut in cuts:
        if isinstance(cut, dict) and "frame" in cut:
            frame = int(cut["frame"])
            if "sec" in cut and abs(frame - float(cut["sec"]) * fps) > 0.51:
                raise ValueError(f"Inconsistent cut time at f{frame}")
        else:
            frame = round(float(cut["sec"] if isinstance(cut, dict) else cut) * fps)
        if frame < 0:
            raise ValueError("Negative cut frame")
        result.append(frame)
    return sorted(set(result))

def check_word_view(project: Path):
    """Detect an old build still wired to a different set of cues."""
    folder = Path(project) / "src/data"
    helper = _read(folder / "wordAt.ts")
    if not helper:
        return "NOT_USED"
    if "./wordMatch.mjs" in helper and not all((folder/p).is_file() for p in ("wordMatch.mjs","wordMatch.d.mts")):
        raise ValueError("Missing wordMatch helpers. Refresh --emit-corrected")
    corrected = _read(folder / "words.corrected.ts")
    if "./words.corrected" in helper:
        if not corrected:
            raise ValueError("Missing words.corrected.ts. Refresh --emit-corrected")
        actual = [row for row in _objects(corrected) if "t" in row and "i" in row]
        if actual != load_words(project):
            raise ValueError("Stale words.corrected.ts. Refresh --emit-corrected")
        return "CORRECTED"
    if (_read(folder/"word_corrections.json").strip() not in ("","{}")
            and re.search(r"""from\s+["']\./words["']""", helper)):
        raise ValueError("wordAt still uses raw words. Refresh --emit-corrected")
    return "RAW_OR_CUSTOM"
