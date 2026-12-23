#!/usr/bin/env python3
r"""
生成盲审素材和覆盖计划，不负责启动模型或代签通过。输入为 30fps CFR。
  --mode prototype      片头 / 原型全段 + 0.5s 联系表 + 未签核的 review_evidence.json
  --mode blocks         全片分区和接缝（默认），--mode acts 为逐幕清单
  --mode full           单路全片，显式 --slice-mode smart 仅做分层抽样
  --recheck-frames 1658-1720,1740-1755 --context-frames 90
                        按全局闭区间复查，默认前后各 3 秒，合并重叠，另附相邻接缝
  --only-acts 3,7       复查整幕及其相邻接缝
  --approved-ranges review_evidence.json
                        核验签核记录与解码指纹。只有双确认并且视音频原样的区间可复用。
"""
from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import tempfile

import review_ranges as rr
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
REVIEWER_DIR = SCRIPT_DIR.parent
ANCHOR_DIR = REVIEWER_DIR / "anchors"
HYBRID_SKILL_DIR = REVIEWER_DIR.parent / "hubo-hybrid-video"


def get_font(size: int = 15) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for p in (r"C:\Windows\Fonts\consola.ttf", r"C:\Windows\Fonts\arial.ttf"):
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def fmt_mmss(sec: float) -> str:
    sec = max(0.0, sec)
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:05.2f}"


def discover_acts(
    project_dir: Path | None,
    duration_s: float,
    out_dir: Path,
    explicit_acts_json: Path | None = None,
) -> list[dict[str, Any]]:
    """Single-source-of-truth Act discovery (shared with render_incremental.mjs, with clean fallback)."""
    # 1) Explicit --acts-json
    if explicit_acts_json:
        data = json.loads(explicit_acts_json.read_text(encoding="utf-8-sig"))
        return data.get("acts", [])

    # 2) Query render_incremental.mjs --dry-run --dump-acts when project exists
    inc_script = HYBRID_SKILL_DIR / "scripts" / "render_incremental.mjs"
    if project_dir and project_dir.is_dir() and inc_script.exists():
        dump_p = out_dir / "_discovered_acts.json"
        dump_p.unlink(missing_ok=True)
        res = subprocess.run(
            [
                "node",
                str(inc_script),
                "--project",
                str(project_dir),
                "--dry-run",
                "--dump-acts",
                str(dump_p),
            ],
            capture_output=True,
            text=True, encoding="utf-8", errors="replace",
            check=False,
        )
        if res.returncode == 0 and dump_p.exists():
            data = json.loads(dump_p.read_text(encoding="utf-8"))
            acts = data.get("acts", [])
            if acts:
                # If classic 15+ micro-scenes, group them cleanly into ~6-8 review acts (~40-50s each)
                if len(acts) > 12:
                    grouped: list[dict[str, Any]] = []
                    target_n = max(5, min(8, round(duration_s / 45.0)))
                    chunk_size = math.ceil(len(acts) / target_n)
                    for gi in range(0, len(acts), chunk_size):
                        grp = acts[gi : gi + chunk_size]
                        g_idx = len(grouped) + 1
                        grouped.append(
                            {
                                "index": g_idx,
                                "id": f"Part{g_idx:02d}_{grp[0]['id']}_to_{grp[-1]['id']}",
                                "startFrame": grp[0]["startFrame"],
                                "endFrame": grp[-1]["endFrame"],
                                "frameCount": grp[-1]["endFrame"] - grp[0]["startFrame"] + 1,
                                "startSec": grp[0]["startSec"],
                                "endSec": grp[-1]["endSec"],
                                "files": sorted({f for a in grp for f in a.get("files", [])}),
                            }
                        )
                    return grouped
                return acts

        raise ValueError(f"未能可靠读取项目分幕，请核查工程或传 --acts-json。{res.stderr[-500:]}")

    # 3) Fallback: split evenly into 6-8 ~45s acts
    n_acts = max(1, min(8, round(duration_s / 45.0))) if duration_s > 45.0 else 1
    fps = 30
    total_f = max(1, int(round(duration_s * fps)))
    acts = []
    for i in range(n_acts):
        sf = int(round(i * total_f / n_acts))
        ef = int(round((i + 1) * total_f / n_acts)) - 1
        acts.append(
            {
                "index": i + 1,
                "id": f"Act{i+1:02d}",
                "startFrame": sf,
                "endFrame": max(sf, ef),
                "frameCount": max(1, ef - sf + 1),
                "startSec": round(sf / fps, 3),
                "endSec": round((ef + 1) / fps, 3),
                "files": [],
            }
        )
    return acts


def scan_30fps_flashes(
    video_path: Path,
    out_dir: Path,
    time_windows: list[tuple[float, float]] | None = None,
) -> dict[str, Any]:
    """Streaming 30fps scan (<2MB RAM) catching 1-18f black/white/grey flash anomalies."""
    w, h = 160, 90
    fb = w * h * 3
    black_flashes: list[dict[str, Any]] = []
    white_flashes: list[dict[str, Any]] = []
    total_frames = 0

    scan_ranges = time_windows if time_windows else [(0.0, -1.0)]
    for st_s, dur_s in scan_ranges:
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
        if st_s > 0.0:
            cmd.extend(["-ss", f"{st_s:.9f}"])
        if dur_s > 0.0:
            cmd.extend(["-t", f"{dur_s:.9f}"])
        cmd.extend(
            [
                "-i",
                str(video_path),
                "-vf",
                f"scale={w}:{h}",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-",
            ]
        )
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
        assert proc.stdout is not None
        lumas: list[float] = []
        stds: list[float] = []
        while True:
            buf = proc.stdout.read(fb)
            if len(buf) < fb:
                break
            arr = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3)
            g = 0.299 * arr[:76, :, 0] + 0.587 * arr[:76, :, 1] + 0.114 * arr[:76, :, 2]
            lumas.append(float(g.mean()))
            stds.append(float(g.std()))
        proc.stdout.close()
        if proc.wait() or not lumas:
            raise RuntimeError("闪帧扫描未成功解码")

        arr_l = np.array(lumas, dtype=np.float32)
        arr_s = np.array(stds, dtype=np.float32)
        n = len(arr_l)
        total_frames += n

        i = 2
        while i < n - 3:
            prev_l = float(arr_l[i - 1])
            if (arr_l[i] > 185.0 and arr_l[i] - prev_l > 48.0) or (
                arr_s[i] < 13.0 and abs(arr_l[i] - prev_l) > 35.0 and arr_l[i] > 65.0
            ):
                j = i + 1
                while j < min(n, i + 10) and (
                    arr_l[j] > 170.0 or (arr_s[j] < 15.0 and arr_l[j] > 60.0)
                ):
                    j += 1
                if j < n - 1 and (j - i) <= 8 and arr_l[j] < arr_l[i] - 32.0:
                    white_flashes.append(
                        {
                            "start_s": round(st_s + i / 30.0, 2),
                            "end_s": round(st_s + j / 30.0, 2),
                            "frames": j - i,
                            "luma": round(float(arr_l[i:j].mean()), 1),
                            "std": round(float(arr_s[i:j].mean()), 1),
                        }
                    )
                i = j + 1
                continue

            if arr_l[i] < 24.0 and arr_s[i] < 18.0 and prev_l > 40.0:
                j = i + 1
                while j < min(n, i + 25) and arr_l[j] < 28.0 and arr_s[j] < 20.0:
                    j += 1
                if j < n - 1 and 1 <= (j - i) <= 18 and arr_l[j] > 38.0:
                    black_flashes.append(
                        {
                            "start_s": round(st_s + i / 30.0, 2),
                            "end_s": round(st_s + j / 30.0, 2),
                            "frames": j - i,
                            "luma": round(float(arr_l[i:j].mean()), 1),
                        }
                    )
                i = j + 1
                continue

            i += 1

    all_flashes = [("WHITE_FLASH", f) for f in white_flashes] + [
        ("BLACK_FLASH", f) for f in black_flashes
    ]
    proof_path = None
    if all_flashes:
        samples = all_flashes[:6]
        tw, th, bar_h = 420, 236, 28
        canvas = Image.new("RGB", (tw * 3, len(samples) * (th + bar_h)), (14, 14, 18))
        draw = ImageDraw.Draw(canvas)
        font = get_font(15)
        for ri, (kind, fl) in enumerate(samples):
            y_off = ri * (th + bar_h)
            draw.rectangle([0, y_off, tw * 3, y_off + bar_h], fill=(48, 16, 16))
            draw.text(
                (10, y_off + 6),
                f"{kind} @ {fl['start_s']:.2f}s ({fl['frames']}f, luma={fl['luma']})",
                fill=(255, 210, 140),
                font=font,
            )
            t_mid = fl["start_s"] + (fl["frames"] / 60.0)
            ts = [max(0.0, fl["start_s"] - 0.06), t_mid, fl["end_s"] + 0.06]
            lbls = ["BEFORE", kind, "AFTER"]
            for ci, t in enumerate(ts):
                cmd_f = [
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-ss",
                    f"{t:.3f}",
                    "-i",
                    str(video_path),
                    "-frames:v",
                    "1",
                    "-vf",
                    f"scale={tw}:{th}",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "-",
                ]
                raw = subprocess.check_output(cmd_f)
                if len(raw) >= tw * th * 3:
                    im = Image.fromarray(
                        np.frombuffer(raw[: tw * th * 3], dtype=np.uint8).reshape(th, tw, 3)
                    )
                    canvas.paste(im, (ci * tw, y_off + bar_h))
                    draw.rectangle(
                        [ci * tw + 4, y_off + bar_h + 4, ci * tw + 140, y_off + bar_h + 24],
                        fill=(0, 0, 0),
                    )
                    draw.text(
                        (ci * tw + 8, y_off + bar_h + 6),
                        lbls[ci],
                        fill=(255, 110, 110) if ci == 1 else (230, 230, 230),
                        font=font,
                    )
        p = out_dir / "flash_proof_sheet.jpg"
        canvas.save(p, "JPEG", quality=86)
        proof_path = str(p)

    return {
        "total_frames": total_frames,
        "black_flashes": black_flashes,
        "white_flashes": white_flashes,
        "proof_sheet": proof_path,
    }


def scan_act_seams_30fps(
    video_path: Path,
    seams: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Inspect ±0.5s at 30fps around every Act seam for 1f dark/bright drops or stitch glitches."""
    w, h = 160, 90
    fb = w * h * 3
    issues: list[dict[str, Any]] = []
    for sm in seams:
        cut_s = sm["cut_s"]
        st = max(0.0, cut_s - 0.5)
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{st:.3f}",
            "-t",
            "1.000",
            "-i",
            str(video_path),
            "-vf",
            f"scale={w}:{h}",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ]
        raw = subprocess.check_output(cmd)
        n = len(raw) // fb
        if n < 6:
            continue
        frames = np.frombuffer(raw[: n * fb], dtype=np.uint8).reshape(n, h, w, 3)
        lumas = (
            0.299 * frames[:, :76, :, 0]
            + 0.587 * frames[:, :76, :, 1]
            + 0.114 * frames[:, :76, :, 2]
        ).mean(axis=(1, 2))
        stds = (
            0.299 * frames[:, :76, :, 0]
            + 0.587 * frames[:, :76, :, 1]
            + 0.114 * frames[:, :76, :, 2]
        ).std(axis=(1, 2))
        for k in range(1, n - 1):
            # Single-frame black drop right at boundary
            if lumas[k] < 16.0 and stds[k] < 12.0 and lumas[k - 1] > 35.0 and lumas[k + 1] > 35.0:
                issues.append(
                    {
                        "seam": sm["seam_id"],
                        "cut_s": cut_s,
                        "type": "SEAM_1F_BLACK_DROP",
                        "at_s": round(st + k / 30.0, 2),
                        "detail": f"交界处出现 1 帧纯黑掉帧（luma={lumas[k]:.1f}）",
                    }
                )
                break
            # Single-frame white/flash spike right at boundary
            if lumas[k] > 205.0 and lumas[k] - lumas[k - 1] > 55.0 and lumas[k] - lumas[k + 1] > 55.0:
                issues.append(
                    {
                        "seam": sm["seam_id"],
                        "cut_s": cut_s,
                        "type": "SEAM_1F_WHITE_SPIKE",
                        "at_s": round(st + k / 30.0, 2),
                        "detail": f"交界处出现 1 帧亮白闪帧（luma={lumas[k]:.1f}）",
                    }
                )
                break
    return issues


_NVENC_AVAILABLE: bool | None = None


def has_nvenc() -> bool:
    global _NVENC_AVAILABLE
    if _NVENC_AVAILABLE is None:
        try:
            probe = subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                    "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.1",
                    "-c:v", "h264_nvenc", "-pix_fmt", "yuv420p", "-f", "null", "-",
                ],
                capture_output=True,
                check=False,
            )
            _NVENC_AVAILABLE = probe.returncode == 0
        except Exception:
            _NVENC_AVAILABLE = False
    return _NVENC_AVAILABLE


def encode_540p_clip(
    video_path: Path,
    start_s: float,
    dur_s: float,
    dst: Path,
    overlay_text: str | None = None,
) -> float:
    vf_parts = [
        "scale=960:540:force_original_aspect_ratio=decrease",
        "pad=960:540:(ow-iw)/2:(oh-ih)/2",
    ]
    if overlay_text:
        safe_txt = overlay_text.replace("\\", "/").replace(":", r"\:").replace("'", "")
        font_opt = "fontfile='C\\:/Windows/Fonts/consola.ttf':" if Path(r"C:\Windows\Fonts\consola.ttf").exists() else ""
        vf_parts.append(
            f"drawtext={font_opt}text='{safe_txt}':x=16:y=14:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.72:boxborderw=8"
        )
    vcodec_args = (
        ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "28"]
        if has_nvenc()
        else ["-c:v", "libx264", "-crf", "28", "-preset", "veryfast"]
    )
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        f"{start_s:.9f}",
        "-t",
        f"{dur_s:.9f}",
        "-i",
        str(video_path),
        "-vf",
        ",".join(vf_parts),
        *vcodec_args,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        str(dst),
    ]
    res = subprocess.run(cmd, check=False)
    if res.returncode != 0 and has_nvenc():
        # Graceful CPU fallback if NVENC rejects odd dimensions or session limit
        cmd_cpu = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{start_s:.9f}", "-t", f"{dur_s:.9f}", "-i", str(video_path),
            "-vf", ",".join(vf_parts),
            "-c:v", "libx264", "-crf", "28", "-preset", "veryfast",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", str(dst),
        ]
        res = subprocess.run(cmd_cpu, check=False)
    if res.returncode != 0 and overlay_text:
        # Graceful fallback without drawtext if FFmpeg lacks libfreetype
        return encode_540p_clip(video_path, start_s, dur_s, dst, overlay_text=None)
    if res.returncode != 0:
        raise subprocess.CalledProcessError(res.returncode, cmd)
    expected = round(dur_s * rr.FPS)
    actual = rr.probe(dst)["frames"]
    if actual != expected:
        raise RuntimeError(f"审片切片帧数不符 {dst.name} 实际 {actual}，预期 {expected}")
    return round(dst.stat().st_size / 1024.0, 1)


def export_act_and_seam_clips(
    video_path: Path,
    duration_s: float,
    acts: list[dict[str, Any]],
    out_dir: Path,
    pending: list[rr.Span],
    only_acts: set[int] | None = None,
    seam_scope: list[rr.Span] | None = None,
) -> tuple[dict[int, list[dict[str, Any]]], list[dict[str, Any]], str | None]:
    """Cut pending frame ranges with 0.5s overlap for long parts. Seams are independent."""
    act_clips_dir = out_dir / "act_clips"
    seam_clips_dir = out_dir / "seam_clips"
    act_clips_dir.mkdir(parents=True, exist_ok=True)
    seam_clips_dir.mkdir(parents=True, exist_ok=True)
    act_clips_map: dict[int, list[dict[str, Any]]] = {}
    for a in acts:
        idx = int(a["index"])
        for lo, hi in rr.intersect(pending, a["startFrame"], a["endFrame"]):
            length = hi - lo + 1
            parts = 1 if length <= 42 * rr.FPS else math.ceil(length / (32 * rr.FPS))
            for part in range(parts):
                sf = max(lo, lo + part * length // parts - 15)
                ef = min(hi, lo + (part + 1) * length // parts + 14)
                st, dur = sf / rr.FPS, (ef - sf + 1) / rr.FPS
                dst = act_clips_dir / f"act_{idx:02d}_f{sf}-{ef}.mp4"
                kb = encode_540p_clip(video_path, st, dur, dst)
                act_clips_map.setdefault(idx, []).append({
                    "clip": str(dst), "startFrame": sf, "endFrame": ef,
                    "start_s": round(st, 6), "end_s": round(st+dur, 6), "dur_s": round(dur, 6),
                    "size_kb": kb, "label": f"Act{idx:02d} f{sf}–{ef} ({fmt_mmss(st)}–{fmt_mmss(st+dur)})",
                })

    # Export ±3s seam clips around every boundary between Act i and Act i+1
    seams: list[dict[str, Any]] = []
    for i in range(len(acts) - 1):
        a_prev = acts[i]
        a_next = acts[i + 1]
        i1, i2 = int(a_prev["index"]), int(a_next["index"])
        if only_acts and (i1 not in only_acts and i2 not in only_acts):
            continue
        cut_s = float(a_next["startSec"])
        cut_f = int(a_next["startFrame"])
        # Frame-level edits only affect nearby seams. Whole-act rechecks keep both ends.
        if seam_scope is not None and not rr.intersect(seam_scope, cut_f - 1, cut_f):
            continue
        st = max(0.0, cut_s - 3.0)
        en = min(duration_s, cut_s + 3.0)
        dur = en - st
        seam_id = f"seam_{i1:02d}_to_{i2:02d}"
        dst = seam_clips_dir / f"{seam_id}.mp4"
        badge = f"SEAM Act{i1:02d}->Act{i2:02d} | CUT @ {fmt_mmss(cut_s)} (f{cut_f})"
        kb = encode_540p_clip(video_path, st, dur, dst, overlay_text=badge)
        seams.append(
            {
                "seam_id": seam_id,
                "from_act": i1,
                "to_act": i2,
                "from_id": a_prev["id"],
                "to_id": a_next["id"],
                "cut_s": round(cut_s, 3),
                "cut_frame": cut_f,
                "startFrame": round(st * rr.FPS), "endFrame": round(en * rr.FPS) - 1,
                "window_start_s": round(st, 2),
                "window_end_s": round(en, 2),
                "clip": str(dst),
                "size_kb": kb,
            }
        )

    # Concatenate all seam clips into ONE continuous seams_reel.mp4 for the +1 Seam Reviewer
    seams_reel_path: str | None = None
    if seams:
        concat_txt = seam_clips_dir / "seams_concat.txt"
        concat_txt.write_text(
            "\n".join(f"file '{Path(s['clip']).name}'" for s in seams) + "\n",
            encoding="utf-8",
        )
        reel = out_dir / "seams_reel.mp4"
        cmd_concat = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-movflags",
            "+faststart",
            str(reel),
        ]
        subprocess.run(cmd_concat, check=True)
        seams_reel_path = str(reel)

    return act_clips_map, seams, seams_reel_path


def export_dynamic_review_clips(
    video_path: Path,
    duration_s: float,
    out_dir: Path,
    mode: str,
    slice_mode: str,
) -> list[dict[str, Any]]:
    """Export lightweight 540p MP4 clips for prototype or classic full mode."""
    clips_dir = out_dir / "review_clips"
    clips_dir.mkdir(parents=True, exist_ok=True)
    exported: list[dict[str, Any]] = []

    windows: list[tuple[float, float, str]] = []
    if mode == "prototype" or duration_s <= 45.0:
        if duration_s <= 25.0:
            windows.append((0.0, duration_s, "prototype_full"))
        else:
            step = 18.0
            t = 0.0
            idx = 1
            while t < duration_s - 1e-6:
                end = min(duration_s, t + step)
                windows.append((t, end - t, f"proto_part{idx:02d}"))
                t += step
                idx += 1
    elif slice_mode == "all":
        step = 20.0
        t = 0.0
        idx = 1
        while t < duration_s - 1e-6:
            dur = min(step, duration_s - t)
            windows.append((t, dur, f"seg{idx:02d}_{int(t):03d}s"))
            t += step
            idx += 1
    else:
        clip_len = 18.0
        windows.append((0.0, min(22.0, duration_s), "01_opening_hook"))
        mid_start = 24.0
        mid_end = max(mid_start + 1.0, duration_s - 24.0)
        n_mid = 6 if duration_s >= 180.0 else (4 if duration_s >= 90.0 else 2)
        if mid_end > mid_start + 10.0:
            span = mid_end - mid_start
            for k in range(n_mid):
                frac = (k + 0.5) / n_mid
                t0 = max(
                    mid_start,
                    min(mid_end - clip_len, mid_start + frac * span - clip_len * 0.5),
                )
                windows.append(
                    (round(t0, 1), min(clip_len, duration_s - t0), f"{k+2:02d}_mid_{int(t0):03d}s")
                )
        if duration_s > 26.0:
            t_fin = max(0.0, duration_s - 22.0)
            windows.append(
                (round(t_fin, 1), round(duration_s - t_fin, 1), f"{len(windows)+1:02d}_finale")
            )
        windows.sort(key=lambda x: x[0])
        deduped: list[tuple[float, float, str]] = []
        for w_item in windows:
            if not deduped or w_item[0] >= deduped[-1][0] + deduped[-1][1] - 3.0:
                deduped.append(w_item)
        windows = deduped

    for idx, (st, dur, tag) in enumerate(windows, 1):
        fname = f"clip_{tag}.mp4" if re.match(r"^\d{2}_", tag) else f"clip_{idx:02d}_{tag}.mp4"
        dst = clips_dir / fname
        sf = round(st * rr.FPS)
        ef = min(round(duration_s * rr.FPS), round((st + dur) * rr.FPS)) - 1
        st, dur = sf / rr.FPS, (ef - sf + 1) / rr.FPS
        size_kb = encode_540p_clip(video_path, st, dur, dst)
        exported.append(
            {
                "clip": str(dst), "startFrame": sf, "endFrame": ef,
                "start_s": round(st, 2),
                "end_s": round(min(duration_s, st + dur), 2),
                "dur_s": round(dur, 2),
                "size_kb": size_kb,
                "label": tag,
            }
        )

    return exported


def export_prototype_05s_sheet(
    video_path: Path, duration_s: float, out_dir: Path
) -> str | None:
    """Export a high-density 0.5s contact sheet for Gate 2 prototypes to expose 0.3s transition glitches."""
    with tempfile.TemporaryDirectory(prefix="prototype_", dir=out_dir) as tmp:
        return _make_prototype_sheet(video_path, out_dir, Path(tmp))


def _make_prototype_sheet(video_path: Path, out_dir: Path, tmp_dir: Path) -> str | None:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(video_path),
        "-vf",
        "fps=2,scale=480:270",
        str(tmp_dir / "f_%04d.png"),
    ]
    subprocess.run(cmd, check=True)
    frames = sorted(tmp_dir.glob("f_*.png"))
    if not frames:
        return None
    # Cap at 48 cells (24s) so the sheet stays razor-readable
    frames = frames[:48]
    cols = 4
    rows = (len(frames) + cols - 1) // cols
    tw, th, gutter = 480, 270, 8
    sheet = Image.new(
        "RGB",
        (cols * tw + (cols + 1) * gutter, rows * th + (rows + 1) * gutter),
        (76, 76, 80),
    )
    dr = ImageDraw.Draw(sheet)
    for idx, fp in enumerate(frames):
        r, c = divmod(idx, cols)
        x = gutter + c * (tw + gutter)
        y = gutter + r * (th + gutter)
        im = Image.open(fp).convert("RGB")
        sheet.paste(im, (x, y))
        t_s = idx * 0.5
        f_num = int(round(t_s * 30))
        dr.rectangle([x + 6, y + 6, x + 162, y + 28], fill=(0, 0, 0))
        dr.text((x + 12, y + 10), f"{t_s:04.1f}s (f{f_num:03d})", fill=(255, 224, 140))
    out_sheet = out_dir / "prototype_sheet_05s.jpg"
    sheet.save(out_sheet, "JPEG", quality=90)
    return str(out_sheet)


def audit_source_objective_defects(
    project_dir: Path | None,
    duration_s: float,
    acts: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Source patterns provide leads, never a verdict about motion quality."""
    res: dict[str, Any] = {
        "scanned": False,
        "code_white_flashes": [],
        "code_black_bridges": [],
        "lazy_host_bullets": [],
        "raw_media_sec": 0.0,
        "bespoke_stage_sec": 0.0,
        "aroll_code_sec": 0.0,
        "raw_media_ratio": 0.0,
        "bespoke_stage_ratio": 0.0,
        "long_stage_count": 0,
        "scene_breakdown": [],
    }
    if not project_dir or not (project_dir / "src" / "scenes").exists():
        return res
    res["scanned"] = True

    act_dur_by_stem: dict[str, float] = {}
    if acts:
        for a in acts:
            dur = float(a["endSec"]) - float(a["startSec"])
            act_dur_by_stem[str(a["id"])] = dur
            for f in a.get("files", []):
                act_dur_by_stem[Path(f).stem] = dur

    tl_path = project_dir / "src" / "data" / "timeline.ts"
    scene_durs: dict[str, float] = {}
    if tl_path.exists():
        t_txt = tl_path.read_text(encoding="utf-8", errors="ignore")
        for m in re.finditer(
            r"(s\d+_\w+):\s*\{[^{}]*startSec:\s*([\d.]+)[^{}]*endSec:\s*([\d.]+)", t_txt
        ):
            scene_durs[m.group(1)] = float(m.group(3)) - float(m.group(2))

    scenes_dir = project_dir / "src" / "scenes"
    for sf in sorted(scenes_dir.glob("*.tsx")):
        txt = sf.read_text(encoding="utf-8", errors="ignore")
        name = sf.name

        if re.search(
            r"(?:whiteFlash|whiteHit|flashOpacity)[\s\S]{0,240}mixBlendMode:\s*[\"']difference[\"']",
            txt,
        ) or re.search(
            r"backgroundColor:\s*[\"']#(?:FFFFFF|FFF|F6EAD4)[\"'][\s\S]{0,120}mixBlendMode:\s*[\"']difference[\"']",
            txt,
            re.I,
        ):
            res["code_white_flashes"].append(f"{name}: 全屏白/反色闪屏层")
        if re.search(
            r"backgroundColor:\s*[\"']#000000[\"'][\s\S]{0,120}(?:blackBeat|blackHit)", txt
        ) or re.search(
            r"(?:blackBeat|blackHit)[\s\S]{0,140}backgroundColor:\s*[\"']#000000[\"']", txt
        ):
            res["code_black_bridges"].append(f"{name}: 1-2f 纯黑顿挫闪屏层")

        for bm in re.finditer(
            r"/\*[^*]*\b([2-9]|1[0-5])f[^*]*(?:过渡|桥|掩护)[^*]*\*/[\s\S]{0,260}<(?:DarkLacquerStage|AbsoluteFill)",
            txt,
        ):
            res["code_black_bridges"].append(f"{name}: {bm.group(1)}f 空暗黑过渡桥")

        for comp_blk in re.split(r"\n(?:export\s+)?const\s+[A-Z]\w+\s*:", txt):
            if (
                "<LiveHost" in comp_blk
                and "<Img" not in comp_blk
                and "<svg" not in comp_blk
                and "perspective" not in comp_blk
            ):
                if ".map(" in comp_blk and (
                    "WipeReveal" in comp_blk or "OpticalReveal" in comp_blk
                ):
                    res["lazy_host_bullets"].append(
                        f"{name}: 真人口播旁仅用纯文字列表（无物理拟物/视觉巧思）"
                    )
                    break

        # Count duration only for explicit, non-overlapping frame intervals.
        # No fabricated 18s fallback or weighting by the number of elements.
        sc_dur = act_dur_by_stem.get(sf.stem, 0.0)
        if sc_dur <= 0:
            m = re.match(r"Scene(\d+)", name, re.I)
            if m:
                sc_dur = next((d for k, d in scene_durs.items() if k.startswith(f"s{int(m[1]):02d}_")), 0.0)
        if sc_dur <= 0:
            continue
        spans = {"host": [], "raw": [], "custom": []}
        seqs = re.findall(r"<Sequence\b([^>]*)>([\s\S]*?)</Sequence>", txt)
        for attrs, body in seqs:
            start = re.search(r"\bfrom=\{(\d+)\}", attrs)
            length = re.search(r"\bdurationInFrames=\{(\d+)\}", attrs)
            if not start or not length or int(length[1]) == 0:
                continue
            sf0 = int(start[1])
            ef0 = min(round(sc_dur * rr.FPS), sf0 + int(length[1])) - 1
            if sf0 > ef0:
                continue
            if "<LiveHost" in body:
                kind = "host"
            elif re.search(r"<(?:PaperStage|DarkLacquerStage|WarmPaperStage|DarkCreaseStage|svg|canvas)\b", body):
                kind = "custom"
            elif "<BrollVideo" in body or "<DocumentaryStill" in body:
                kind = "raw"
            else:
                continue
            spans[kind].append((sf0, ef0))
        ar_s = rr.count(spans["host"]) / rr.FPS
        custom = rr.subtract(spans["custom"], spans["host"])
        bt_s = rr.count(custom) / rr.FPS
        rm_s = rr.count(rr.subtract(spans["raw"], custom + spans["host"])) / rr.FPS
        res["long_stage_count"] += sum(hi-lo+1 >= 10*rr.FPS for lo, hi in custom)
        res["aroll_code_sec"] += ar_s
        res["raw_media_sec"] += rm_s
        res["bespoke_stage_sec"] += bt_s
        res["scene_breakdown"].append(
            {
                "scene": name,
                "dur_s": round(sc_dur, 1),
                "aroll_s": round(ar_s, 1),
                "raw_media_s": round(rm_s, 1),
                "custom_stage_s": round(bt_s, 1),
            }
        )

    tot = max(duration_s, 1.0)
    res["advisory_only"] = True
    res["unclassified_sec"] = round(max(0, duration_s - sum(
        res[k] for k in ("raw_media_sec", "aroll_code_sec", "bespoke_stage_sec"))), 2)
    res["raw_media_sec"] = round(res["raw_media_sec"], 1)
    res["bespoke_stage_sec"] = round(res["bespoke_stage_sec"], 1)
    res["aroll_code_sec"] = round(res["aroll_code_sec"], 1)
    res["raw_media_ratio"] = round(res["raw_media_sec"] / tot, 3)
    res["bespoke_stage_ratio"] = round(res["bespoke_stage_sec"] / tot, 3)
    return res


def audit_aroll_fragmentation(aroll_segments: list[dict[str, Any]], duration_s: float) -> dict[str, Any]:
    n_segs = len(aroll_segments)
    short_segs = [s for s in aroll_segments if s.get("dur_s", 0) <= 4]
    avg_dur = (
        round(sum(s.get("dur_s", 0) for s in aroll_segments) / max(1, n_segs), 2)
        if n_segs
        else 0.0
    )

    clusters: list[str] = []
    for i in range(n_segs):
        t0 = aroll_segments[i]["start_s"]
        win = [s for s in aroll_segments[i:] if s["start_s"] <= t0 + 18]
        if len(win) >= 3:
            lbl = f"{t0}s–{win[-1]['end_s']}s ({len(win)}次来回切人)"
            if not clusters or t0 > float(clusters[-1].split("s")[0]) + 15:
                clusters.append(lbl)

    outro_segs = [s for s in aroll_segments if s["end_s"] >= duration_s - 18]
    outro_chopped = len(outro_segs) >= 2 and sum(s["dur_s"] for s in outro_segs) < 12

    return {
        "segment_count": n_segs,
        "short_segment_count_le4s": len(short_segs),
        "avg_segment_dur_s": avg_dur,
        "strobe_clusters": clusters,
        "outro_aroll_segs": len(outro_segs),
        "outro_chopped": outro_chopped,
    }


def collect_anchor_paths() -> dict[str, Any]:
    grids = [
        str(p)
        for p in sorted(ANCHOR_DIR.glob("hubo_anchor_grid_*.jpg"))
        if p.exists()
    ]
    clips = [
        str(p)
        for p in sorted(ANCHOR_DIR.glob("anchor_*.mp4"))
        if p.exists()
    ]
    manifest_md = ANCHOR_DIR / "ANCHOR_MANIFEST.md"
    return {
        "anchor_dir": str(ANCHOR_DIR),
        "manifest": str(manifest_md) if manifest_md.exists() else None,
        "grids": grids,
        "dynamic_clips": clips,
    }


def filter_defects_for_window(criticals: list[str], st: float, en: float) -> list[str]:
    """Extract objective critical lines whose timestamps overlap [st-1, en+1]."""
    matched = []
    for c in criticals:
        ts_hits = [float(x) for x in re.findall(r"(?:@|start_s':\s*|样例:\s*|\s)(\d+(?:\.\d+)?)s", c)]
        if any(st - 1.5 <= t <= en + 1.5 for t in ts_hits):
            matched.append(c.split("| 源码检出")[0].strip())
    return matched


def group_acts_into_blocks(
    acts: list[dict[str, Any]],
    act_clips_map: dict[int, list[dict[str, Any]]],
    max_blocks: int = 3,
) -> list[list[dict[str, Any]]]:
    """Group active acts by pending duration, preserving timeline order."""
    active = [a for a in acts if int(a["index"]) in act_clips_map]
    if not active:
        return []
    k = max(1, min(max_blocks, len(active)))
    def weight(a: dict) -> float:
        return sum(c["dur_s"] for c in act_clips_map[a["index"]])
    total_dur = sum(weight(a) for a in active)
    target = total_dur / k
    blocks: list[list[dict[str, Any]]] = []
    cur: list[dict[str, Any]] = []
    cur_dur = 0.0
    for i, a in enumerate(active):
        d = weight(a)
        remaining_acts = len(active) - i
        remaining_slots = k - len(blocks) - 1
        if cur and remaining_slots > 0 and (cur_dur + d * 0.5 > target or remaining_acts <= remaining_slots):
            blocks.append(cur)
            cur = [a]
            cur_dur = d
        else:
            cur.append(a)
            cur_dur += d
    if cur:
        blocks.append(cur)
    return blocks


def run_base_audit(video: Path, project: Path | None, genre: str, out: Path) -> dict:
    """Exit 1 is a valid report only if it contains hard defects for this run."""
    target = out / "qa_audit_report.json"
    target.unlink(missing_ok=True)
    command = [sys.executable, "-B", str(HYBRID_SKILL_DIR / "scripts" / "qa_audit.py"),
               str(video), "--genre", genre, "--out", str(out)]
    if project:
        command.extend(["--project", str(project)])
    result = subprocess.run(command, check=False)
    if result.returncode not in (0, 1) or not target.is_file():
        raise RuntimeError(f"基础质检未完成，退出码 {result.returncode}，不可放行")
    report = json.loads(target.read_text(encoding="utf-8"))
    errors = report.get("criticals")
    if (not isinstance(errors, list) or report.get("critical_count") != len(errors)
            or report.get("video") != str(video) or report.get("genre") != genre
            or int(bool(errors)) != result.returncode
            or report.get("verdict") not in (("FAIL",) if errors else ("PASS", "PASS_WITH_WARNINGS"))
            or (not errors and report.get("coverage", {}).get("status") != "COMPLETE")):
        raise RuntimeError("基础质检报告字段、覆盖或退出状态异常，禁止放行")
    return report


R1_NOTICE = (
    "先看分配的所有动态片段和一个匹配的参考锚点，先裁决再由制作方定位源码。"
    "命中开场时按正常速度检查前五秒的吸引力、视线落点和信息差。"
    "比较变化应一眼可辨，不能要求观众暂停找微小差异。"
    "按幕返回裁决、时间码、事实和通过条件。只将确证的 BLOCKER 编入缺陷清单，POLISH 不单独打回。"
    "素材未看全时标注未覆盖，不得签通过。"
)
R2_NOTICE = (
    "先看改动区间和相关接缝，按首轮缺陷编号核对修复与新引入的硬伤。"
    "仅对本次分配范围裁决，不新增主观要求。动态缺陷需动态复核。先裁决再由制作方定位源码。"
)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="独立盲审素材、分帧覆盖计划与接缝核验生成器。只生成任务，不自动启动审片人。"
    )
    parser.add_argument("video", help="待审片视频路径（MP4）")
    parser.add_argument("--project", default=None, help="Remotion 工程目录")
    parser.add_argument(
        "--mode",
        default="blocks",
        choices=["blocks", "acts", "full", "prototype"],
        help="blocks=分区与接缝，acts=逐幕，full=单路全片，prototype=原型",
    )
    parser.add_argument(
        "--only-acts",
        default=None,
        help="blocks/acts 复查整幕及相邻接缝，例如 3,7",
    )
    parser.add_argument(
        "--skip-acts",
        default=None,
        help="兼容旧命令，幕号不能单独免检，请传 --approved-ranges",
    )
    parser.add_argument("--approved-ranges", type=Path, help="已签核的 review_evidence.json，只复用指纹一致的全局帧段")
    parser.add_argument("--recheck-frames", help="复查缺陷的全局帧闭区间，如 1658-1720,1740-1755")
    parser.add_argument("--context-frames", type=int, default=90, help="复审缺陷前后各留帧数，默认 90")
    parser.add_argument(
        "--max-blocks",
        type=int,
        default=3,
        help="区块数量上限，默认 3，接缝另列。按运行环境安排顺序。",
    )
    parser.add_argument("--acts-json", default=None, help="可选：显式传入大幕清单 JSON")
    parser.add_argument(
        "--slice-mode",
        default="all",
        choices=["smart", "all"],
        help="仅用于 --mode full：smart=分层抽段; all=按20s全切",
    )
    parser.add_argument(
        "--genre",
        default="general",
        choices=["general", "tech", "finance", "food", "life", "culture"],
    )
    parser.add_argument("--out", default=None, help="审片输出目录")
    args = parser.parse_args()

    video_path = Path(args.video).resolve()
    if not video_path.exists():
        print(f"[ERROR] Video not found: {video_path}", file=sys.stderr)
        sys.exit(2)

    is_act_family = args.mode in ("blocks", "acts")
    project_dir = Path(args.project).resolve() if args.project else None
    if project_dir is None and args.mode in ("full", "acts", "blocks"):
        cand = video_path.parent.parent / "remotion工程"
        if cand.is_dir():
            project_dir = cand

    out_dir = Path(args.out).resolve() if args.out else (video_path.parent / "_deep_review")
    out_dir.mkdir(parents=True, exist_ok=True)

    if (args.only_acts or args.recheck_frames or args.approved_ranges or args.skip_acts) and not is_act_family:
        parser.error("分幕与区间参数只适用于 blocks/acts")
    if sum(bool(x) for x in [args.recheck_frames, args.only_acts, args.approved_ranges]) > 1:
        parser.error("--only-acts、--recheck-frames 与 --approved-ranges 不能组合使用")
    if args.max_blocks < 1 or args.context_frames < 0:
        parser.error("max-blocks 必须为正，context-frames 不能为负")
    if project_dir is not None and not project_dir.is_dir():
        parser.error("工程目录不存在")
    # Invalidate any prior success before running probes or writing a new pack.
    rep_p = out_dir / "deep_review_report.json"
    rep_p.write_text(json.dumps({"machine_status": "INCOMPLETE", "video": str(video_path)}), encoding="utf-8")
    for old in ("coverage_plan.json", "blind_review_manifest.json", "blocks_dispatch_plan.json", "acts_dispatch_plan.json",
                "seam_manifest.json"):
        (out_dir / old).unlink(missing_ok=True)
    media = rr.probe(video_path)
    total = media["frames"]
    duration_s = total / rr.FPS
    acts: list[dict[str, Any]] = []
    if args.mode in ("blocks", "acts", "full"):
        acts = discover_acts(project_dir, duration_s, out_dir, Path(args.acts_json).resolve() if args.acts_json else None)
        rr.normalize_acts(acts, total)
    notes: list[str] = []
    if args.skip_acts:
        notes.append("--skip-acts 已停止按幕免审。忽略幕号，只有证据匹配的帧区间可以复用。")
    partial = bool(args.recheck_frames or args.only_acts)
    only_acts: set[int] | None = None
    target: list[rr.Span] = [(0, total - 1)]
    if args.recheck_frames:
        target = rr.parse_recheck(args.recheck_frames, total, args.context_frames)
        only_acts = {a["index"] for a in acts if rr.intersect(target, a["startFrame"], a["endFrame"])}
    elif args.only_acts:
        if not re.fullmatch(r"\s*\d+(?:\s*,\s*\d+)*\s*", args.only_acts):
            parser.error("请用逗号分隔有效幕号")
        only_acts = {int(num) for num in args.only_acts.split(",")}
        if only_acts - {a["index"] for a in acts}:
            parser.error("幕号不在实际时间轴内")
        target = rr.merge([(a["startFrame"], a["endFrame"]) for a in acts if a["index"] in only_acts])
    reused = rr.approved_ranges(args.approved_ranges, video_path, media, notes) if args.approved_ranges else []
    pending = rr.subtract(target, reused)
    review_notice = R2_NOTICE if partial else R1_NOTICE

    # Full first pass uses fresh QA only. Local checks are explicitly marked partial.
    run_base_qa = args.mode == "full" or (is_act_family and not partial)
    base_report = run_base_audit(video_path, project_dir, args.genre, out_dir) if run_base_qa else {}
    flash_ranges = rr.pad(target, 30, total) if partial else target
    flash_windows = [(lo / rr.FPS, (hi-lo+1) / rr.FPS) for lo, hi in flash_ranges] if partial else None
    flashes = scan_30fps_flashes(video_path, out_dir, time_windows=flash_windows)
    if flashes["total_frames"] != rr.count(flash_ranges):
        raise RuntimeError(f"闪帧扫描覆盖不完整 {flashes['total_frames']}/{rr.count(flash_ranges)} 帧")

    # Step 3: Objective source defects + A-roll fragmentation
    craft = (
        audit_source_objective_defects(project_dir, duration_s, acts=acts)
        if args.mode in ("full", "acts", "blocks")
        else {
            "scanned": False,
            "code_white_flashes": [],
            "code_black_bridges": [],
            "lazy_host_bullets": [],
            "raw_media_ratio": 0.0,
            "bespoke_stage_ratio": 0.0,
            "long_stage_count": 0,
        }
    )
    aroll_segs = base_report.get("aroll_visual_audit", {}).get("segments", [])
    frag = audit_aroll_fragmentation(aroll_segs, duration_s)

    # Step 4: Export dynamic clips (+ seams_reel.mp4 in blocks/acts mode, + 0.5s dense sheet in prototype mode!)
    anchors = collect_anchor_paths()
    review_clips: list[dict[str, Any]] = []
    act_clips_map: dict[int, list[dict[str, Any]]] = {}
    seams: list[dict[str, Any]] = []
    seams_reel_path: str | None = None
    seam_glitches: list[dict[str, Any]] = []
    proto_05s_sheet: str | None = None

    if is_act_family:
        act_clips_map, seams, seams_reel_path = export_act_and_seam_clips(
            video_path, duration_s, acts, out_dir, pending, only_acts=only_acts,
            seam_scope=rr.pad(target, 3 * rr.FPS, total) if args.recheck_frames else None,
        )
        seam_glitches = scan_act_seams_30fps(video_path, seams)
        for idx in sorted(act_clips_map):
            review_clips.extend(act_clips_map[idx])
    else:
        review_clips = export_dynamic_review_clips(
            video_path, duration_s, out_dir, args.mode, args.slice_mode
        )
        if args.mode == "prototype":
            proto_05s_sheet = export_prototype_05s_sheet(video_path, duration_s, out_dir)

    coverage = rr.plan(total, target, review_clips, reused, partial, notes)
    coverage_path = out_dir / "coverage_plan.json"
    coverage_path.write_text(json.dumps(coverage, ensure_ascii=False, indent=2), encoding="utf-8")
    sampled = args.mode == "full" and args.slice_mode == "smart"
    if coverage["unassigned_frames"] and not sampled:
        raise RuntimeError(f"审片包有 {coverage['unassigned_frames']} 帧未覆盖，检查覆盖计划")

    # Step 5: Aggregate objective CRITICALs
    criticals = list(base_report.get("criticals", []))
    warnings = list(base_report.get("warnings", [])) + notes

    if flashes["black_flashes"]:
        criticals.append(
            f"[FORBIDDEN_BLACK_FLASH] 严禁空黑过渡桥/纯黑闪屏！30fps 检出 {len(flashes['black_flashes'])} 处黑闪 {flashes['black_flashes'][:5]} | "
            f"源码检出 {len(craft['code_black_bridges'])} 处: {craft['code_black_bridges'][:5]}（胡泊 85-92% 直接 0f 干脆硬切）"
        )
    if flashes["white_flashes"]:
        criticals.append(
            f"[FORBIDDEN_WHITE_FLASH] 严禁刺眼全屏亮白闪屏/灰泥 difference 爆闪！30fps 检出 {len(flashes['white_flashes'])} 处白闪 {flashes['white_flashes'][:5]} | "
            f"源码检出 {len(craft['code_white_flashes'])} 处: {craft['code_white_flashes'][:5]}"
        )
    if seam_glitches:
        criticals.append(
            f"[ACT_SEAM_GLITCH] 大幕交界接缝 30fps 检出 {len(seam_glitches)} 处闪帧/掉帧: {seam_glitches[:5]}"
        )

    if run_base_qa:
        max_allowed_segs = max(10, int(duration_s / 22.0))
        if (
            frag["segment_count"] > max_allowed_segs
            or frag["short_segment_count_le4s"] >= 6
            or len(frag["strobe_clusters"]) >= 2
        ):
            warnings.append(
                f"[FRAGMENTED_AROLL_CHOPPING] 人物口播被切得过碎像“闪帧打地鼠”！全片切成 {frag['segment_count']} 段（建议 ≤{max_allowed_segs} 沉稳长段）、"
                f"平均仅 {frag['avg_segment_dur_s']}s、其中 ≤4s 碎片高达 {frag['short_segment_count_le4s']} 段、高频来回切人簇: {frag['strobe_clusters']}！"
            )
        for key in ("lazy_host_bullets", "code_black_bridges", "code_white_flashes"):
            if craft[key]:
                warnings.append(f"[VERIFY_IN_MOTION] {key} 仅为源码提示，需看动态画面再判断。{craft[key][:4]}")

    if criticals:
        machine_status = "MACHINE_REJECTED_HARD_DEFECTS"
    elif partial:
        machine_status = "PARTIAL_CHECK_AWAITING_REVIEW"
    elif coverage["unassigned_frames"]:
        machine_status = "SAMPLE_ONLY_INCOMPLETE_COVERAGE"
    elif args.mode == "prototype":
        machine_status = "PROTOTYPE_CHECK_AWAITING_REVIEW"
    else:
        machine_status = "MACHINE_PASS_AWAITING_BLIND_DYNAMIC_AB_REVIEW"
    if args.mode == "prototype":
        evidence = rr.prototype_evidence(video_path, media, not criticals)
        (out_dir / "review_evidence.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")

    # Step 6: Write Block-Level 3+1 OR Act-Level N+1 Blind Manifests
    dispatch_plan_path: str | None = None
    act_manifest_paths: list[dict[str, Any]] = []
    block_manifest_paths: list[dict[str, Any]] = []
    seam_manifest_path: str | None = None

    if is_act_family:
        manifests_dir = out_dir / "act_manifests"
        manifests_dir.mkdir(parents=True, exist_ok=True)
        for a in acts:
            idx = int(a["index"])
            if idx not in act_clips_map:
                continue
            st, en = float(a["startSec"]), float(a["endSec"])
            local_crit = filter_defects_for_window(criticals, st, en)
            m_obj = {
                "blind_review_notice": review_notice,
                "pending_frame_ranges": rr.intersect(pending, a["startFrame"], a["endFrame"]),
                "role": f"Act {idx:02d} Blind Reviewer",
                "act_index": idx,
                "act_window": {
                    "start_s": round(st, 2),
                    "end_s": round(en, 2),
                    "dur_s": round(en - st, 2),
                    "mmss": f"{fmt_mmss(st)} – {fmt_mmss(en)}",
                },
                "genre": args.genre,
                "local_machine_criticals_in_this_act": local_crit,
                "watch_these_act_clips_with_read_file": act_clips_map[idx],
                "compare_side_by_side_against_hubo_anchors": anchors,
            }
            mp = manifests_dir / f"act_{idx:02d}.json"
            mp.write_text(json.dumps(m_obj, ensure_ascii=False, indent=2), encoding="utf-8")
            act_manifest_paths.append(
                {
                    "act_index": idx,
                    "act_id": a["id"],
                    "mmss": m_obj["act_window"]["mmss"],
                    "manifest": str(mp),
                    "clips": [c["clip"] for c in act_clips_map[idx]],
                    "local_criticals": len(local_crit),
                }
            )

        if args.mode == "blocks":
            b_dir = out_dir / "block_manifests"
            b_dir.mkdir(parents=True, exist_ok=True)
            blocks = group_acts_into_blocks(acts, act_clips_map, max_blocks=args.max_blocks)
            for b_idx, blk_acts in enumerate(blocks, 1):
                b_indices = [int(x["index"]) for x in blk_acts]
                b_st = float(blk_acts[0]["startSec"])
                b_en = float(blk_acts[-1]["endSec"])
                b_clips = [c for x in blk_acts for c in act_clips_map.get(int(x["index"]), [])]
                b_crit = filter_defects_for_window(criticals, b_st, b_en)
                b_obj = {
                    "blind_review_notice": review_notice,
                    "pending_frame_ranges": rr.merge([(c["startFrame"], c["endFrame"]) for c in b_clips]),
                    "role": f"Block 0{b_idx} Blind Reviewer (Acts {','.join(map(str, b_indices))})",
                    "block_index": b_idx,
                    "covered_acts": [
                        {
                            "act_index": int(x["index"]),
                            "act_id": x["id"],
                            "mmss": f"{fmt_mmss(float(x['startSec']))} – {fmt_mmss(float(x['endSec']))}",
                        }
                        for x in blk_acts
                    ],
                    "block_window": {
                        "start_s": round(b_st, 2),
                        "end_s": round(b_en, 2),
                        "dur_s": round(b_en - b_st, 2),
                        "mmss": f"{fmt_mmss(b_st)} – {fmt_mmss(b_en)}",
                    },
                    "genre": args.genre,
                    "local_machine_criticals_in_this_block": b_crit,
                    "watch_these_block_clips_with_read_file": b_clips,
                    "compare_side_by_side_against_hubo_anchors": anchors,
                }
                bp = b_dir / f"block_{b_idx:02d}.json"
                bp.write_text(json.dumps(b_obj, ensure_ascii=False, indent=2), encoding="utf-8")
                block_manifest_paths.append(
                    {
                        "block_index": b_idx,
                        "act_indices": b_indices,
                        "mmss": b_obj["block_window"]["mmss"],
                        "manifest": str(bp),
                        "clips": [c["clip"] for c in b_clips],
                        "local_criticals": len(b_crit),
                    }
                )

        seam_obj = {
            "blind_review_notice": (R2_NOTICE if partial else
                "先看接缝和全片连贯性，检查动态衔接、遮挡、口播截断、重复疲劳和整体节奏。"
                "按时间码列出硬伤和通过条件，先做裁决再由制作方定位源码。"),
            "role": "Seam & Continuity Reviewer",
            "genre": args.genre,
            "is_partial_recheck": bool(only_acts),
            "rechecked_acts": sorted(only_acts) if only_acts else None,
            "reused_approved_ranges": reused,
            "machine_hard_gate_status": machine_status,
            "machine_criticals_objective_only": [
                c.split("| 源码检出")[0].strip() for c in criticals
            ],
            "seam_glitches_30fps": seam_glitches,
            "aroll_pacing_stats": frag if run_base_qa else None,
            "cross_act_asset_reuse": list(
                base_report.get("code_and_footage", {}).get("reused_assets", {}).keys()
            ),
            "watch_seams_reel_with_read_file": seams_reel_path,
            "individual_seam_clips": seams,
            "inspect_global_sheets_with_read_file": {
                "contact_2s": base_report.get("contact_sheets", []),
                "broll_640px": base_report.get("broll_audit_sheet"),
                "aroll_640px": base_report.get("aroll_audit_sheet"),
                "flash_proof": flashes.get("proof_sheet"),
                "twitch_proof": base_report.get("aroll_twitch_audit", {}).get("proof_sheet"),
            },
            "compare_side_by_side_against_hubo_anchors": anchors,
        }
        sm_p = out_dir / "seam_manifest.json"
        sm_p.write_text(json.dumps(seam_obj, ensure_ascii=False, indent=2), encoding="utf-8")
        seam_manifest_path = str(sm_p)

        block_mode = args.mode == "blocks"
        tasks = block_manifest_paths if block_mode else act_manifest_paths
        dispatch_plan = {
            "strategy": "BLOCKS_AND_SEAMS" if block_mode else "ACTS_AND_SEAMS",
            "task_count": len(tasks) + int(bool(seams or run_base_qa)),
            "dispatch_status": "PLAN_ONLY",
            "coverage_plan": str(coverage_path),
            "reused_approved_ranges": reused,
            ("block_reviewers" if block_mode else "act_reviewers"): tasks,
            "seam_and_continuity_reviewer": {
                "manifest": seam_manifest_path, "seams_reel": seams_reel_path, "seam_count": len(seams)
            } if seams or run_base_qa else None,
            "r2_convergence_rule": (
                "只有已证实的硬伤可要求返修，记录时间、现象及验收条件。"
                "传 --recheck-frames 起帧-止帧 生成局部复审包，原评审按编号核验修复和相关接缝。"
                "两轮后仍有硬伤要回退或简化实现，再验证原问题，不得自动放行。"
            ),
        }
        dp_p = out_dir / ("blocks_dispatch_plan.json" if block_mode else "acts_dispatch_plan.json")
        data = json.dumps(dispatch_plan, ensure_ascii=False, indent=2)
        dp_p.write_text(data, encoding="utf-8")
        if block_mode:
            (out_dir / "acts_dispatch_plan.json").write_text(data, encoding="utf-8")
        dispatch_plan_path = str(dp_p)

    # Step 7: Write classic blind_review_manifest.json & deep_review_report.json
    deep_report = {
        "video": str(video_path), "coverage_plan": str(coverage_path),
        "review_status": coverage["review_status"],
        "base_qa_run": run_base_qa,
        "base_qa_coverage": base_report.get("coverage"),
        "mode": args.mode,
        "only_acts": sorted(only_acts) if only_acts else None,
        "machine_status": machine_status,
        "critical_count": len(criticals),
        "warning_count": len(warnings),
        "criticals": criticals,
        "warnings": warnings,
        "duration_s": round(duration_s, 2),
        "acts": acts,
        "flash_audit_30fps": flashes,
        "seam_glitches_30fps": seam_glitches,
        "aroll_fragmentation": frag if run_base_qa else None,
        "structure_telemetry": craft,
        "base_qa_summary": {
            "aroll_ratio": base_report.get("aroll_visual_audit", {}).get("aroll_ratio"),
            "wall_corner_ratio": base_report.get("aroll_visual_audit", {}).get("vignette_avg_ratio"),
            "exposed_twitches": len(
                base_report.get("aroll_twitch_audit", {}).get("exposed_jump_cuts", [])
            ),
            "hard_jumps": len(
                base_report.get("code_and_footage", {}).get("hard_jump_animations", [])
            ),
        } if run_base_qa else None,
        "dynamic_review_clips": review_clips,
        "seams_reel": seams_reel_path,
        "seams": seams,
        "acts_dispatch_plan": dispatch_plan_path,
        "review_sheets": {
            "prototype_05s": proto_05s_sheet,
            "contact_2s": base_report.get("contact_sheets", []),
            "broll_640px": base_report.get("broll_audit_sheet"),
            "aroll_640px": base_report.get("aroll_audit_sheet"),
            "flash_proof": flashes.get("proof_sheet"),
            "twitch_proof": base_report.get("aroll_twitch_audit", {}).get("proof_sheet"),
        },
        "hubo_anchors": anchors,
    }

    blind_manifest = {
        "blind_review_notice": review_notice,
        "coverage_plan": str(coverage_path),
        "review_status": coverage["review_status"],
        "mode": args.mode,
        "genre": args.genre,
        "duration_s": round(duration_s, 2),
        "machine_hard_gate_status": machine_status,
        "machine_critical_count": len(criticals),
        "machine_criticals_objective_only": [
            c.split("| 源码检出")[0].strip() for c in criticals
        ],
        "aroll_pacing_stats": frag if run_base_qa else None,
        "acts_dispatch_plan": dispatch_plan_path,
        "seams_reel": seams_reel_path,
        "watch_these_dynamic_clips_with_read_file": review_clips,
        "inspect_these_sheets_with_read_file": {
            "prototype_05s": proto_05s_sheet,
            "contact_2s": base_report.get("contact_sheets", []),
            "broll_640px": base_report.get("broll_audit_sheet"),
            "aroll_640px": base_report.get("aroll_audit_sheet"),
            "flash_proof": flashes.get("proof_sheet"),
            "twitch_proof": base_report.get("aroll_twitch_audit", {}).get("proof_sheet"),
        },
        "compare_side_by_side_against_hubo_anchors": anchors,
    }
    blind_p = out_dir / "blind_review_manifest.json"
    blind_p.write_text(json.dumps(blind_manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    rep_p.write_text(json.dumps(deep_report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n" + "=" * 80)
    tag_mode = f"{args.mode.upper()} {coverage['scope']}"
    print(f"HU BO AUDIT [{tag_mode}] : {machine_status}")
    print(f"Plan only : {coverage['pending_view_frames']} pending, {rr.count(reused)} approved unchanged, "
          f"{coverage['unassigned_frames']} unassigned / {rr.count(target)} target frames")
    print(
        f"Duration  : {duration_s:.1f}s  |  CRITICAL: {len(criticals)}  |  WARNINGS: {len(warnings)}"
    )
    if run_base_qa:
        print(
            f"Pacing    : A-roll {frag['segment_count']} segs (avg {frag['avg_segment_dur_s']}s, <=4s bursts={frag['short_segment_count_le4s']}), "
            f"source estimate only, unclassified_seconds={craft.get('unclassified_sec', 'unknown')}"
        )
    print(
        f"Flashes   : black_30fps={len(flashes['black_flashes'])}, white_30fps={len(flashes['white_flashes'])}, "
        f"seam_glitches={len(seam_glitches)}"
    )
    if args.mode == "blocks":
        print(
            f"3+1 Pack  : {len(block_manifest_paths)} Block reviewers ({len(review_clips)} x 540p clips) "
            f"and {len(seams)} seam clips (plan only)"
        )
        print(f"Dispatch  : {dispatch_plan_path}")
    elif args.mode == "acts":
        print(
            f"N+1 Pack  : {len(act_manifest_paths)} Act reviewers ({len(review_clips)} x 540p clips) "
            f"and {len(seams)} seam clips (plan only)"
        )
        print(f"Dispatch  : {dispatch_plan_path}")
    else:
        print(f"Dyn Clips : {len(review_clips)} x 540p MP4 slices ready -> {out_dir / 'review_clips'}")
        if proto_05s_sheet:
            print(f"0.5s Sheet: {proto_05s_sheet}")
    print(f"Anchors   : {len(anchors['grids'])} grids + {len(anchors['dynamic_clips'])} dynamic MP4s -> {ANCHOR_DIR}")
    print("-" * 80)
    if criticals:
        print("OBJECTIVE BLOCKING CRITICALS:")
        for c in criticals:
            print(f"  [X] {c}")
    if warnings:
        print("WARNINGS:")
        for w in warnings:
            print(f"  [!] {w}")
    print("-" * 80)
    print(f"Blind Review Manifest : {blind_p}")
    print(f"Full Debug Report     : {rep_p}")
    print("=" * 80)

    sys.exit(1 if criticals else 2 if coverage["unassigned_frames"] else 0)


if __name__ == "__main__":
    main()
