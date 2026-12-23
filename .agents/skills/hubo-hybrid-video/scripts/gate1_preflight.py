#!/usr/bin/env python3
"""
Deterministic Preflight & Craft Linter (gate1_preflight.py)
Catches objective Stage 1/2/3 defects BEFORE spending render or blind-reviewer tokens:
  1. Required public physical textures (film_grain, warm cotton paper, dark crease paper)
  2. rough_cut.mp4 & master_voice.wav zero-B-frame CFR & <2.0ms A/V drift
  3. Hidden rough-cut splices inside planned LiveHost windows (--cuts-json + --host-windows)
  4. Subtitle zero-comma check + >=0.35s mid-cue pause spoiler detector (via words.ts)
     + Light-stage vs dark-subtitle surface mismatch detector (WarmPaperStage without surface:"light")
  5. Full Static Source Gate (shifted left from post-render qa_audit.py!):
     - Missing asset references in public/ (MISSING_ASSET_REF)
     - Duplicate prop/image reuse inside a single array literal (DUPLICATE_PROP_ARRAY)
     - Forbidden WebkitTextStroke on subtitles (FORBIDDEN_SUBTITLE_STROKE, P15)
     - 1-frame boolean hard-jump animations on blur/scale/zDepth/liftY (HARD_JUMP_ANIMATION, P22)
     - Heavy dark radial-gradient vignette inside LiveHost component itself (UGLY_AROLL_VIGNETTE_CODE, P10)
     - Narrow div linear-gradient + skewX hard-edge light ray trap (P30)
     - Tiny illegible body/caption fontSize (<18px)
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from production_data import (
    CUT_MARGIN_SEC, FPS, expects_subtitles, host_plan, load_cut_frames, load_subtitles, load_words, parse_subtitles
)


def find_media(proj: Path, explicit: str, candidates: list[str]) -> Path | None:
    if explicit:
        p = Path(explicit)
        return p if p.exists() else None
    for rel in candidates:
        p = proj / "public" / rel
        if p.exists():
            return p
    return None


def check_subtitle_pauses(proj: Path, sub_txt: str, warnings: list[str], cues=None) -> dict:
    words = load_words(proj)
    pauses = []
    for left, right in zip(words, words[1:]):
        gap = right["s"] - left["e"]
        if gap >= 0.35 - 1e-8:
            pauses.append((left["e"], right["s"], gap, left["t"], right["t"]))
    cues = parse_subtitles(sub_txt) if cues is None else cues
    flagged = set()
    for no, cue in enumerate(cues, 1):
        cs, ce = cue["startSec"], cue["endSec"]
        for ps, pe, gap, w1, w2 in pauses:
            if cs + 0.08 < ps and pe < ce - 0.08:
                flagged.add(no)
                warnings.append(
                    f"SUBTITLE_SPOILER_PAUSE: cue #{no} '{cue['text']}' ({cs:.2f}s-{ce:.2f}s) "
                    f"spans a {gap:.2f}s pause between '{w1}' and '{w2}' — verify against audio"
                )
    return {"word_count": len(words), "pause_count": len(pauses), "subtitle_count": len(cues),
            "pause_review_cues": sorted(flagged), "pause_check": "CHECKED" if words and cues else "NO_INPUT"}


def check_splices(windows, cuts, errors, warnings):
    margin = round(CUT_MARGIN_SEC * FPS)
    for a, b in windows:
        if not 0 <= a < b:
            raise ValueError(f"Invalid host window [{a},{b})")
        # A cut at a starts a new take exactly at entry; only a cut strictly inside is visible.
        hits = [f for f in cuts if a < f < b]
        near = [f for f in cuts if 0 <= a - f < margin or 0 <= f - b < margin]
        if hits:
            errors.append(f"HOST_HIDDEN_CUT: window [{a},{b}) contains cuts at frames {hits}")
        if near:
            warnings.append(f"HOST_CUT_MARGIN: window [{a},{b}) within {margin}f of cuts {near}")


def lint_scene_craft(proj: Path, sub_txt: str, errors: list[str], warnings: list[str]) -> None:
    targets: list[Path] = []
    for sub in ["scenes", "archetypes", "gold-archetypes", "prototypes", "components", "core-kit", "motion-kit"]:
        d = proj / "src" / sub
        if d.is_dir():
            targets.extend(sorted(d.rglob("*.tsx")))

    pub = proj / "public"

    hard_jump_re = re.compile(
        r"const\s+(\w*(?:blur|scale|zDepth|liftY|translate[XYZ]|rot(?:ate)?[XYZ]|cardOpacity|offset[XY])\w*)\s*=\s*"
        r"([^?\n;]+)\?\s*([-\d.]+)\s*:\s*([^;\n]+);",
        re.I,
    )
    non_anim_names = re.compile(
        r"(?:duration|start|end|width|height|size|font|margin|padding|gap|delay|fps|count|max|min|base|step|amp)",
        re.I,
    )

    has_light_stage = False

    for fp in targets:
        rel = fp.relative_to(proj).as_posix()
        txt = fp.read_text(encoding="utf-8", errors="ignore")

        if any(k in txt for k in ("WarmPaperStage", "ArchivalScreenBox", "SunlightBlindsChapterCard", "WarmCottonPaper")):
            if "/scenes/" in rel or "/prototypes/" in rel:
                has_light_stage = True

        # 1. Missing staticFile / media asset references (shifted left from qa_audit.py!)
        if pub.exists() and ("/scenes/" in rel or "/prototypes/" in rel):
            for m in re.finditer(
                r'staticFile\(\s*["\']([^"\']+\.(?:jpg|jpeg|png|webp|mp4|mov|webm|wav|mp3))["\']\s*\)',
                txt,
                re.I,
            ):
                raw_ref = m.group(1)
                if "$" in raw_ref or "{" in raw_ref:
                    continue
                if not (pub / raw_ref).exists():
                    errors.append(f"MISSING_ASSET_REF ({rel}): public/{raw_ref} does not exist!")

        # 2. Duplicate prop/image inside a single array literal (e.g. ABABA polaroid reuse)
        for arr_m in re.finditer(r"=\s*\[([\s\S]{10,1800}?)\];", txt):
            imgs = re.findall(r"[\"']((?:props|footage|assets|images)/[^\"']+\.(?:png|jpg|jpeg|webp))[\"']", arr_m.group(1))
            if len(imgs) >= 3 and len(set(imgs)) < len(imgs):
                dups = sorted({x for x in imgs if imgs.count(x) > 1})
                errors.append(f"DUPLICATE_PROP_ARRAY ({rel}): repeated asset(s) {dups} inside single visual group!")

        # 3. Forbidden WebkitTextStroke on subtitles (P15)
        if "subtitle" in rel.lower() and re.search(
            r"\bWebkitTextStroke\s*[:=]", re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", txt)
        ):
            errors.append(f"FORBIDDEN_SUBTITLE_STROKE ({rel}): WebkitTextStroke forbidden by P15 (use layered textShadow)")

        # 4. 1-frame boolean hard-jump on blur/scale/zDepth/liftY (P22, shifted left!)
        for m in hard_jump_re.finditer(txt):
            var_name, cond, _, v2 = m.group(1), m.group(2), m.group(3), m.group(4)
            if non_anim_names.search(var_name):
                continue
            if any(fn in (cond + v2) for fn in ("interpolate(", "progress(", "phaseProgress(", "spring(", "Math.")):
                continue
            if any(
                kw in cond
                for kw in ("isLit", "isBlurred", "isActive", "isFocus", "isBurst", "active", "focus", "frame", "f >=", "f <", "phase")
            ):
                line_no = txt[: m.start()].count("\n") + 1
                errors.append(
                    f"HARD_JUMP_ANIMATION ({rel}:L{line_no}): 1f boolean jump on {var_name} — use progress()/spring() (P22)"
                )

        for m in re.finditer(r"blur\(\$\{[^}]*\?[^}]*:[^}]*\}px\)", txt):
            warnings.append(f"POSSIBLE_1F_BLUR_JUMP ({rel}): {m.group(0)[:80]} — ensure continuous eased transition (P22)")

        # 5. Heavy dark radial-gradient vignette ONLY inside actual LiveHost component (zero false positives on dark scenes!)
        is_livehost_def = (
            "/scenes/" not in rel
            and "/prototypes/" not in rel
            and "broll" not in fp.name.lower()
            and ("livehost" in fp.name.lower() or "aroll" in fp.name.lower())
        )
        if is_livehost_def:
            host_part = txt.split("export const HostPipFrame")[0]
            for vm in re.finditer(
                r"radial-gradient\([^\"'`]*rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*(0?\.\d+|1(?:\.0)?)\s*\)",
                host_part,
            ):
                alpha = float(vm.group(1))
                if alpha >= 0.35:
                    errors.append(
                        f"UGLY_AROLL_VIGNETTE_CODE ({rel}): dark radial-gradient alpha={alpha} >= 0.35 on LiveHost (P10)"
                    )
                    break

        # 6. Narrow div linear-gradient + skewX hard-edge light ray trap (P30)
        if "skewX" in txt and "linear-gradient" in txt and "feGaussianBlur" not in txt:
            warnings.append(f"LIGHT_RAY_HARD_EDGE_RISK ({rel}): linear-gradient + skewX without SVG blur may clip hard beam edges (P30)")

        # 7. Suspiciously tiny text size warning (<18px outside SVG/Subtitle)
        if "Subtitle" not in rel:
            tiny = [int(m.group(1)) for m in re.finditer(r"fontSize\s*:\s*(\d+)", txt) if int(m.group(1)) < 18]
            if tiny:
                warnings.append(f"TINY_FONT_SIZE ({rel}): found fontSize {sorted(set(tiny))} < 18px (illegible at 540p)")

    # 8. Light-paper stage vs subtitle surface:"light" sanity check
    if has_light_stage and sub_txt:
        has_light_sub = bool(re.search(r'surface\s*:\s*["\']light["\']|"light"\s*\)|\'light\'\s*\)', sub_txt))
        if not has_light_sub:
            warnings.append(
                "SUBTITLE_SURFACE_MISMATCH: scenes use WarmPaperStage/ArchivalScreenBox/SunlightBlinds but subtitles have ZERO surface:'light' entries — verify bright-background subtitle legibility!"
            )


def main() -> None:
    t0 = time.perf_counter()
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True, help="Remotion project directory")
    ap.add_argument("--cuts-json", default="", help="Optional detect_aroll_cuts.py JSON output")
    ap.add_argument("--host-windows", default="", help="Optional comma-separated startFrame-endFrame LiveHost windows")
    ap.add_argument("--rough-cut", default="", help="Optional explicit rough_cut.mp4 path")
    ap.add_argument("--master-wav", default="", help="Optional explicit master_voice.wav path")
    ap.add_argument("--excerpt", action="store_true", help="Excerpt ending before the film finale. Keep timing and media checks.")
    ap.add_argument("--skip-media", action="store_true", help="Skip rough_cut/master_voice check (e.g. pure motion prototype)")
    args = ap.parse_args()

    proj = Path(args.project)
    errors: list[str] = []
    warnings: list[str] = []
    coverage = {}
    media_frames = None

    # 1. Required physical textures (no flat HTML backgrounds!)
    for tex in ["film_grain_256.png", "paper_fiber_warm_1920x1080.jpg", "paper_dark_crease_1920x1080.jpg"]:
        if not (proj / "public" / "assets" / tex).exists():
            errors.append(f"MISSING_TEXTURE: public/assets/{tex}")

    # 2. rough_cut.mp4 & master_voice.wav zero-drift check
    if not args.skip_media:
        mp4 = find_media(proj, args.rough_cut, ["media/rough_cut.mp4", "media/demo_rough_cut.mp4", "rough_cut.mp4"])
        wav = find_media(proj, args.master_wav, ["media/master_voice.wav", "audio/master_voice.wav", "master_voice.wav"])
        if not mp4 or not wav:
            errors.append("MISSING_MEDIA: rough_cut.mp4 or master_voice.wav not found in public/media/")
        else:
            pm = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", str(mp4)], text=True))
            pw = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", str(wav)], text=True))
            vs = [s for s in pm["streams"] if s["codec_type"] == "video"][0]
            ws = [s for s in pw["streams"] if s["codec_type"] == "audio"][0]
            media_frames = int(vs["nb_frames"]) if vs.get("nb_frames", "").isdigit() else None
            drift_ms = abs(float(vs["duration"]) - float(ws["duration"])) * 1000.0
            if int(vs.get("has_b_frames", 1)) != 0:
                errors.append(f"B_FRAMES_DETECTED: {mp4.name} must be -bf 0 CFR")
            if drift_ms >= 2.0:
                errors.append(f"AV_DRIFT: {drift_ms:.2f}ms >= 2.0ms ({mp4.name} vs {wav.name})")

    # 3. Only trust map/host pairs for the current cut and frame rate.
    try:
        windows, mounts = host_plan(proj)
        if args.host_windows:
            windows = []
            for item in args.host_windows.split(","):
                m = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*", item)
                if not m or int(m[1]) >= int(m[2]):
                    raise ValueError(f"Invalid host window {item!r}")
                windows.append((int(m[1]), int(m[2])))
        coverage.update(host_windows=len(windows), host_mounts=mounts, cut_count=None,
                        host_check="NOT_APPLICABLE" if not windows and not mounts else "NOT_CHECKED")
        maps_dir = proj.resolve().parent / "03_分镜规范与参考"
        map_file = Path(args.cuts_json) if args.cuts_json else next(
            (f for f in (maps_dir / "aroll_true_cuts.json", maps_dir / "aroll_cut_map.json")
             if f.is_file() and windows), None)
        if map_file:
            data = json.loads(map_file.read_text(encoding="utf-8-sig"))
            cuts = load_cut_frames(data)
            total = int(data.get("total_frames", 0))
            if media_frames and total and media_frames != total:
                raise ValueError(f"Stale cut map ({total} frames, expected {media_frames})")
            if (media_frames or total) and any(b > (media_frames or total) for a,b in windows):
                raise ValueError("LiveHost window exceeds available media")
            check_splices(windows, cuts, errors, warnings)
            coverage.update(cut_count=len(cuts), cut_map=str(map_file))
            if windows and (args.host_windows or len(windows) == mounts):
                coverage["host_check"] = "CHECKED"
        if coverage["host_check"] == "NOT_CHECKED":
            msg = "HOST_NOT_COVERED: provide current --cuts-json and explicit --host-windows for dynamic LiveHost"
            (warnings if args.skip_media else errors).append(msg)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        errors.append(f"INVALID_HOST_DATA: {exc}")

    # 4. Subtitles (support both timeline.ts and standalone subtitles.ts): zero commas, pause-spoiler, ending fade-out
    sub_sources: list[str] = []
    for rel_sub in ["src/data/timeline.ts", "src/data/subtitles.ts"]:
        sp = proj / rel_sub
        if sp.exists():
            sub_sources.append(sp.read_text(encoding="utf-8", errors="ignore"))
    combined_sub_txt = "\n".join(sub_sources)

    try:
        cues = load_subtitles(proj)
        if not cues and expects_subtitles(proj):
            errors.append("SUBTITLES_NOT_COVERED: no cues parsed from declared subtitle data")
        for i, cue in enumerate(cues, 1):
            if "," in cue["text"] or "，" in cue["text"]:
                errors.append(f"SUBTITLE_COMMA: #{i} '{cue['text']}'")
        from production_data import check_word_view
        coverage["word_view"] = check_word_view(proj)
        coverage.update(check_subtitle_pauses(proj, combined_sub_txt, warnings, cues))
        if cues and coverage["pause_check"] != "CHECKED":
            (warnings if args.skip_media else errors).append("WORDS_NOT_COVERED: check src/data/words.ts")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        errors.append(f"INVALID_TIMELINE_DATA: {exc}")

    coverage["ending"] = "EXCERPT" if args.excerpt else "FULL_FILM"
    if combined_sub_txt and not args.excerpt:
        tl_p = proj / "src" / "data" / "timeline.ts"
        mv_p = proj / "src" / "MainVideo.tsx"
        fade_pool = (tl_p.read_text(encoding="utf-8", errors="ignore") if tl_p.exists() else "") + (
            mv_p.read_text(encoding="utf-8", errors="ignore") if mv_p.exists() else ""
        )
        if fade_pool and not re.search(r"FADE_OUT|fadeOut|endingFade", fade_pool, re.I):
            warnings.append("NO_EXPLICIT_FADE_OUT_CONST in timeline.ts/MainVideo.tsx (verify 0.8-1.2s ending fade-out)")

    # 5. Full Static Source & Craft Linter
    lint_scene_craft(proj, combined_sub_txt, errors, warnings)

    res = {
        "tool": "v3_gate1_preflight",
        "elapsed_s": round(time.perf_counter() - t0, 3),
        "status": "PASS" if not errors else "FAIL",
        "coverage": coverage,
        "errors": errors,
        "warnings": warnings,
    }
    print(json.dumps(res, ensure_ascii=False, indent=2))
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
