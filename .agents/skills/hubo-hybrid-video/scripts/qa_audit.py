#!/usr/bin/env python3
r"""
Stage 4 自动化成片客观硬伤体检脚本 v3.1（Objective Technical Gate — 彻底解耦美学打分）

用途：
  专责 100% 客观可量化技术硬伤体检 + 3 套高清审片大图（严禁用 CSS/SVG 代码正则数 `perspective`/`Math.cos`/`translate3d` 给“电影感/高级感”刷假分！所有审美、导演思维与动效手感均交由 `hubo-video-reviewer` 独立盲审子 Agent 看动态视频切片并对照胡泊锚点库裁决）：
    1. 死屏 / 准静态停滞扫描（非字幕区 1fps 相邻帧 MAD，揪出 >=6s 僵死段）
    2. 动态视频 B-roll vs 纯静图审计 + 缺失引用 + 跨幕复用 + Canvas 涂鸦预警
    3. 全量可见 A-roll 像素级自动定位 + 占比 & 断档 & 黄金前 3s 校验
    4. 全量可见 A-roll 30fps 抽搐 / 裸露粗剪跳切 & 倒退帧硬拦截（自动产出 aroll_twitch_proof.jpg）
    5. 真人口播亮墙浓黑丑暗角体检（像素四角/墙面亮度比 + 源码 radial-gradient 审计）
    6. 源码 1 帧硬跳假动效（无缓动布尔三元切换 scale/blur/translateZ/liftY）硬拦截
    7. 主视觉画框屏占比体检（拦截 50% 缩水小框留四周大片脏边）
    8. 字幕区对比度、暗底黑字/浅底白字、50/50 黑白分屏跨界 & SRT 零逗号校验
    9. 题材影调暗沉度 & 纯色 CSS 死白 PPT 体检
   + 自动产出 3 套肉眼审片大图：
       - qa_sheet_2s_pXX.jpg（全片每 2s 1 帧分页联系表）
       - broll_audit_sheet.jpg（每条实拍 B-roll 640px 大图 + 对应中文台词语义对照）
       - aroll_audit_sheet.jpg（每段露脸 640px 全幅核查边缘暗角/肤色/跳切）

用法示例（PowerShell）：
  py ".agents/skills/hubo-hybrid-video/scripts/qa_audit.py" `
    ".\本期目录\01_成片与封面\xxx_无音效审片版.mp4" `
    --project ".\本期目录\remotion工程" `
    --genre food `
    --out "C:\...\qa_audit_out"
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from production_data import FPS, expects_subtitles, host_plan, load_subtitles
from detect_aroll_cuts import detect_splice_cuts

VIDEO_EXTS = {".mp4", ".mov", ".webm", ".mkv"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def get_font(size: int = 16, cjk: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        (
            r"C:\Windows\Fonts\msyhbd.ttc",
            r"C:\Windows\Fonts\msyh.ttc",
            r"C:\Windows\Fonts\simhei.ttf",
            r"C:\Windows\Fonts\arial.ttf",
        )
        if cjk
        else (
            r"C:\Windows\Fonts\consola.ttf",
            r"C:\Windows\Fonts\arial.ttf",
            r"C:\Windows\Fonts\msyh.ttc",
        )
    )
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def ffprobe_duration(video_path: Path) -> float:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(video_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return float(out)


def extract_1fps(video_path: Path, frames_dir: Path) -> list[Path]:
    frames_dir.mkdir(parents=True, exist_ok=True)
    for old in frames_dir.glob("sec_*.jpg"):
        old.unlink()
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(video_path),
        "-vf",
        "fps=1",
        "-q:v",
        "3",
        str(frames_dir / "sec_%04d.jpg"),
    ]
    subprocess.run(cmd, check=True)
    return sorted(frames_dir.glob("sec_*.jpg"))


def rgb_to_sat_mean(arr_rgb: np.ndarray) -> float:
    mx = arr_rgb.max(axis=2)
    mn = arr_rgb.min(axis=2)
    sat = np.where(mx > 1e-3, (mx - mn) / np.maximum(mx, 1e-3), 0.0)
    return float(sat.mean())


def find_rough_cut(project_dir: Path | None, video_path: Path) -> Path | None:
    cands: list[Path] = []
    if project_dir:
        tl = project_dir / "src" / "data" / "timeline.ts"
        if tl.exists():
            txt = tl.read_text(encoding="utf-8", errors="ignore")
            m = re.search(r'roughCutVideo:\s*["\']([^"\']+)["\']', txt)
            if m:
                cands.append(project_dir / "public" / m.group(1))
        cands.extend(
            [
                project_dir / "public" / "media" / "rough_cut.mp4",
                project_dir / "public" / "rough_cut.mp4",
                project_dir.parent / "02_原始素材与粗剪" / "rough_cut.mp4",
            ]
        )
    cands.append(video_path.parent.parent / "02_原始素材与粗剪" / "rough_cut.mp4")
    for p in cands:
        if p.exists() and p.is_file():
            return p.resolve()
    return None


def parse_timeline_scenes(project_dir: Path | None) -> dict[str, tuple[float, float]]:
    if not project_dir:
        return {}
    tl_path = project_dir / "src" / "data" / "timeline.ts"
    if not tl_path.exists():
        return {}
    txt = tl_path.read_text(encoding="utf-8", errors="ignore")
    out: dict[str, tuple[float, float]] = {}
    for m in re.finditer(
        r"(s\d+_\w+):\s*\{[^{}]*startSec:\s*([\d.]+)[^{}]*endSec:\s*([\d.]+)",
        txt,
    ):
        out[m.group(1)] = (float(m.group(2)), float(m.group(3)))
    acts_path = tl_path.with_name("acts.json")
    if acts_path.is_file():
        for act in json.loads(acts_path.read_text(encoding="utf-8-sig")).get("acts", []):
            if "startFrame" in act and "endFrame" in act:
                out[act["id"]] = (act["startFrame"]/FPS, (act["endFrame"]+1)/FPS)
    return out


def parse_timeline_subtitles(project_dir: Path | None) -> list[dict[str, Any]]:
    return load_subtitles(project_dir) if project_dir else []


def read_1fps_small(video_path: Path, w: int = 160, h: int = 90) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(video_path),
        "-vf",
        f"fps=1,scale={w}:{h}",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
    ]
    raw = subprocess.check_output(cmd)
    n = len(raw) // (w * h * 3)
    return np.frombuffer(raw[: n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3).astype(np.float32)


def detect_rough_cut_splices(rough_cut_path: Path) -> list[dict[str, Any]]:
    return detect_splice_cuts(rough_cut_path)["cuts"]


def detect_visible_aroll_and_vignette(
    video_path: Path, rough_cut_path: Path | None, duration_s: float,
    windows: list[tuple[int, int]] | None = None,
) -> dict[str, Any]:
    """Auto-locate every full-screen visible A-roll interval via 1fps structural correlation + measure corner vignette."""
    res: dict[str, Any] = {
        "rough_cut_found": bool(rough_cut_path),
        "segments": [],
        "aroll_ratio": None,
        "aroll_max_gap_s": None,
        "opening_is_aroll": False,
        "vignette_avg_ratio": None,
        "raw_vignette_avg_ratio": None,
        "vignette_wall_luma": None,
        "vignette_corner_luma": None,
        "ugly_vignette": False,
    }
    if not rough_cut_path or not rough_cut_path.exists():
        return res

    rc = read_1fps_small(rough_cut_path, 160, 90)
    rv = read_1fps_small(video_path, 160, 90)
    n = min(len(rc), len(rv))
    if n < 2:
        return res

    def best_corr(a: np.ndarray, b: np.ndarray) -> float:
        ag = 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]
        bg = 0.299 * b[:, :, 0] + 0.587 * b[:, :, 1] + 0.114 * b[:, :, 2]
        bp = bg[20:70, 45:115]
        b_std = float(bp.std())
        if b_std < 3.0:
            return 0.0
        bp = (bp - bp.mean()) / (b_std + 1e-5)
        best = -1.0
        for sc in (1.0, 1.12, 1.24):
            nw, nh = int(round(160 * sc)), int(round(90 * sc))
            im = Image.fromarray(ag.astype(np.uint8)).resize((nw, nh), Image.Resampling.BILINEAR)
            arr = np.asarray(im, dtype=np.float32)
            cy, cx = nh // 2, nw // 2
            for dy in (-3, 0, 3):
                for dx in (-8, -4, 0, 4, 8):
                    y0, x0 = cy - 25 + dy, cx - 35 + dx
                    if y0 < 0 or x0 < 0 or y0 + 50 > nh or x0 + 70 > nw:
                        continue
                    ap = arr[y0 : y0 + 50, x0 : x0 + 70]
                    ap = (ap - ap.mean()) / (ap.std() + 1e-5)
                    c = float((ap * bp).mean())
                    if c > best:
                        best = c
        return best

    corrs = [best_corr(rc[i], rv[i]) for i in range(n)]
    aroll_secs = [i for i, c in enumerate(corrs) if c > 0.62]
    segs_raw: list[list[int]] = []
    for s in aroll_secs:
        if segs_raw and s <= segs_raw[-1][1] + 1:
            segs_raw[-1][1] = s
        else:
            segs_raw.append([s, s])

    segs: list[dict[str, Any]] = []
    v_ratios: list[float] = []
    r_ratios: list[float] = []
    walls: list[float] = []
    corners_list: list[float] = []

    # Trusted 30fps declaration first. Pixel search can recover additional intervals, but
    # must not expand precise boundaries past a scene cut due to 1fps sampling.
    ranges = [(a/FPS, b/FPS, "timeline") for a,b in (windows or [])]
    for x, y in segs_raw:
        if y <= x or any(x < end and y + 1 > start for start, end, _ in ranges):
            continue
        ranges.append((float(x), float(y+1), "pixels"))
    for start, end, origin in sorted(ranges):
        a = max(0, math.ceil(start - .5))
        b = min(n-1, max(a, math.ceil(end - .5) - 1))
        if a > b:
            continue
        dur = end - start
        sf = rv[a : b + 1]
        g = 0.299 * sf[:, :, :, 0] + 0.587 * sf[:, :, :, 1] + 0.114 * sf[:, :, :, 2]
        wall = float(0.5 * (g[:, 20:52, 24:50].mean() + g[:, 20:52, 110:136].mean()))
        corn = float(
            0.25
            * (
                g[:, :12, :20].mean()
                + g[:, :12, -20:].mean()
                + g[:, -12:, :20].mean()
                + g[:, -12:, -20:].mean()
            )
        )
        vr = corn / max(wall, 1.0)

        rsf = rc[a : b + 1]
        rg = 0.299 * rsf[:, :, :, 0] + 0.587 * rsf[:, :, :, 1] + 0.114 * rsf[:, :, :, 2]
        rwall = float(0.5 * (rg[:, 20:52, 24:50].mean() + rg[:, 20:52, 110:136].mean()))
        rcorn = float(
            0.25
            * (
                rg[:, :12, :20].mean()
                + rg[:, :12, -20:].mean()
                + rg[:, -12:, :20].mean()
                + rg[:, -12:, -20:].mean()
            )
        )
        rr = rcorn / max(rwall, 1.0)

        v_ratios.append(vr)
        r_ratios.append(rr)
        walls.append(wall)
        corners_list.append(corn)
        segs.append(
            {
                "start_s": start,
                "end_s": end,
                "source": origin,
                "dur_s": dur,
                "max_corr": round(max(corrs[a : b + 1]), 2),
                "wall_luma": round(wall, 1),
                "corner_luma": round(corn, 1),
                "corner_wall_ratio": round(vr, 2),
                "raw_corner_wall_ratio": round(rr, 2),
                "exposed_twitches": 0,
            }
        )

    res["segments"] = segs
    if segs:
        total_aroll = sum(s["dur_s"] for s in segs)
        gaps = (
            [float(segs[0]["start_s"])]
            + [float(segs[i + 1]["start_s"] - segs[i]["end_s"]) for i in range(len(segs) - 1)]
            + [max(0.0, duration_s - segs[-1]["end_s"])]
        )
        res["aroll_ratio"] = round(total_aroll / max(duration_s, 1.0), 3)
        res["aroll_max_gap_s"] = round(max(gaps), 2)
        res["opening_is_aroll"] = any(s["start_s"] <= 0 and s["end_s"] >= 3 for s in segs)
        avg_vr = float(np.mean(v_ratios))
        avg_rr = float(np.mean(r_ratios))
        avg_wall = float(np.mean(walls))
        avg_corn = float(np.mean(corners_list))
        res["vignette_avg_ratio"] = round(avg_vr, 2)
        res["raw_vignette_avg_ratio"] = round(avg_rr, 2)
        res["vignette_wall_luma"] = round(avg_wall, 1)
        res["vignette_corner_luma"] = round(avg_corn, 1)
        if avg_wall > 75.0 and (avg_vr < 0.48 or (avg_rr > 0.55 and avg_vr < avg_rr * 0.68)):
            res["ugly_vignette"] = True

    return res


def is_intentional_punchin(f_prev: np.ndarray, f_cur: np.ndarray) -> bool:
    """Distinguish intentional >=10% camera focal-length zoom cut from a naked same-framing face twitch."""
    h, w = f_prev.shape[:2]
    g0 = (0.299 * f_prev[:, :, 0] + 0.587 * f_prev[:, :, 1] + 0.114 * f_prev[:, :, 2]).astype(np.uint8)
    g1 = 0.299 * f_cur[:, :, 0] + 0.587 * f_cur[:, :, 1] + 0.114 * f_cur[:, :, 2]
    cy0, cy1 = int(h * 0.12), int(h * 0.88)
    cx0, cx1 = int(w * 0.12), int(w * 0.88)
    base_err = float(np.abs(g0[cy0:cy1, cx0:cx1].astype(np.float32) - g1[cy0:cy1, cx0:cx1]).mean())
    if base_err < 1.0:
        return False
    best_zoom_err = base_err
    im0 = Image.fromarray(g0)
    for sc in (0.86, 0.90, 1.11, 1.16):
        nw, nh = int(round(w * sc)), int(round(h * sc))
        resz = np.asarray(im0.resize((nw, nh), Image.Resampling.BILINEAR), dtype=np.float32)
        canvas = np.full((h, w), float(g0.mean()), dtype=np.float32)
        if sc > 1.0:
            sy, sx = (nh - h) // 2, (nw - w) // 2
            canvas = resz[sy : sy + h, sx : sx + w]
        else:
            py, px = (h - nh) // 2, (w - nw) // 2
            canvas[py : py + nh, px : px + nw] = resz
        err = float(np.abs(canvas[cy0:cy1, cx0:cx1] - g1[cy0:cy1, cx0:cx1]).mean())
        if err < best_zoom_err:
            best_zoom_err = err
    return best_zoom_err < base_err * 0.78


def center_and_side_delta(prev: np.ndarray, curr: np.ndarray) -> tuple[float, float]:
    """Separate a centered speaker from shoulder overlays, compensating for global dimming."""
    h, w = prev.shape[:2]
    delta = curr[int(h*.22):int(h*.70)].astype(np.float32) - prev[int(h*.22):int(h*.70)]
    delta = np.abs(delta - np.median(delta, axis=(0, 1)))
    center = delta[:, int(.40*w):int(.60*w)]
    return float(center.mean()), max(float(delta[:, :int(.35*w)].mean()), float(delta[:, int(.65*w):].mean()))


def audit_aroll_twitches_30fps(
    video_path: Path,
    rough_cut_path: Path | None,
    aroll_info: dict[str, Any],
    out_dir: Path,
) -> dict[str, Any]:
    """Scan EVERY visible A-roll window at 30fps to catch naked splice jump-cuts & backwards frame stutter."""
    res: dict[str, Any] = {
        "scanned": False,
        "scanned_windows": 0,
        "lateral_motion": [],
        "rough_cut_total_splices": 0,
        "exposed_jump_cuts": [],
        "stutter_frames": [],
        "proof_sheet": None,
    }
    segs = aroll_info.get("segments", [])
    if not segs:
        return res
    rc_splices = detect_rough_cut_splices(rough_cut_path) if rough_cut_path else []
    res["rough_cut_total_splices"] = len(rc_splices)
    rc_times = [c["sec"] for c in rc_splices]

    w, h = 240, 135
    fbytes = w * h * 3
    y0, y1 = int(h * 0.13), int(h * 0.87)
    x0, x1 = int(w * 0.23), int(w * 0.77)

    jumps: list[dict[str, Any]] = []
    stutters: list[dict[str, Any]] = []

    for seg in segs:
        a, b = float(seg["start_s"]), float(seg["end_s"])
        dur = b - a
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{a:.6f}",
            "-t",
            f"{dur:.6f}",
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
        nf = len(raw) // fbytes
        if nf < 3 or abs(nf - round(dur * FPS)) > 1:
            continue
        res["scanned_windows"] += 1
        arr = np.frombuffer(raw[: nf * fbytes], dtype=np.uint8).reshape(nf, h, w, 3)
        roi = arr[:, y0:y1, x0:x1, :].astype(np.int16)
        d_roi = np.abs(roi[1:] - roi[:-1]).mean(axis=(1, 2, 3))
        d_full = np.abs(arr[1:].astype(np.int16) - arr[:-1].astype(np.int16)).mean(axis=(1, 2, 3))

        seg_hits = 0
        for k in range(1, nf - 1):
            t_abs = a + k / 30.0
            # Trim 0.30s margin from segment boundaries so scene entry/exit transitions aren't false positives
            if seg.get("source") == "pixels" and (t_abs < a + 0.30 or t_abs > b - 0.30):
                continue
            d_cur = float(d_roi[k - 1])
            df_cur = float(d_full[k - 1])
            # Full-frame scene cut to completely different B-roll has df_cur > 24
            if df_cur > 24.0 and seg.get("source") != "timeline":
                continue

            # Backwards oscillation / stutter check
            if k >= 2 and d_cur > 4.0:
                d_back = float(np.abs(roi[k] - roi[k - 2]).mean())
                if d_back < d_cur * 0.58:
                    stutters.append(
                        {"sec": round(t_abs, 2), "diff": round(d_cur, 2), "back_diff": round(d_back, 2)}
                    )

            lo, hi = max(0, k - 13), min(len(d_roi), k + 12)
            med = float(np.median(d_roi[lo:hi]))
            near_rc = any(abs(t_abs - rt) <= 0.14 for rt in rc_times)
            thresh = max(4.8, med * 3.0) if near_rc else max(5.6, med * 3.6)
            if d_cur > thresh:
                if jumps and abs(t_abs - jumps[-1]["sec"]) < 0.25:
                    continue
                if not near_rc:
                    center_diff, side_diff = center_and_side_delta(arr[k - 1], arr[k])
                    if center_diff < 4.8 and side_diff > 3.0 * center_diff:
                        res["lateral_motion"].append({"sec": round(t_abs, 2),
                            "center": round(center_diff, 2), "side": round(side_diff, 2)})
                        continue
                if is_intentional_punchin(arr[k - 1], arr[k]):
                    continue
                seg_hits += 1
                jumps.append(
                    {
                        "sec": round(t_abs, 2),
                        "seg": f"{int(a)}s-{int(b)}s",
                        "roi_diff": round(d_cur, 2),
                        "local_med": round(med, 2),
                        "confirmed_rough_cut": near_rc,
                    }
                )
        seg["exposed_twitches"] = seg_hits

    res["scanned"] = res["scanned_windows"] == len(segs)
    res["exposed_jump_cuts"] = jumps
    res["stutter_frames"] = stutters

    # Generate visual proof strip for top 6 worst exposed twitches
    if jumps:
        top_jumps = sorted(jumps, key=lambda x: -x["roi_diff"])[:6]
        tw, th = 420, 236
        pad_h = 30
        canvas = Image.new("RGB", (tw * 3, len(top_jumps) * (th + pad_h)), (14, 14, 18))
        draw = ImageDraw.Draw(canvas)
        font = get_font(15, cjk=False)
        for row_i, jp in enumerate(top_jumps):
            t0 = max(0.0, jp["sec"] - 0.12)
            cmd = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-ss",
                f"{t0:.3f}",
                "-t",
                "0.30",
                "-i",
                str(video_path),
                "-vf",
                "scale=640:360",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-",
            ]
            raw = subprocess.check_output(cmd)
            nf = len(raw) // (640 * 360 * 3)
            if nf < 4:
                continue
            frs = np.frombuffer(raw[: nf * 640 * 360 * 3], dtype=np.uint8).reshape(nf, 360, 640, 3)
            ds = np.abs(frs[1:, 40:320, 140:500].astype(np.int16) - frs[:-1, 40:320, 140:500].astype(np.int16)).mean(
                axis=(1, 2, 3)
            )
            pk = int(np.argmax(ds)) + 1
            idxs = [max(0, pk - 1), pk, min(nf - 1, pk + 1)]
            y_off = row_i * (th + pad_h)
            draw.rectangle([0, y_off, tw * 3, y_off + pad_h], fill=(32, 16, 16))
            tag = "ROUGH_CUT SPLICE" if jp["confirmed_rough_cut"] else "JUMP CUT"
            draw.text(
                (10, y_off + 6),
                f"TWITCH #{row_i+1} @ {jp['sec']:.2f}s (seg {jp['seg']}) | roi_diff={jp['roi_diff']} | {tag}",
                fill=(255, 190, 140),
                font=font,
            )
            labels = ["BEFORE (-1f)", "JUMP FRAME (0f)", "AFTER (+1f)"]
            for ci, fi in enumerate(idxs):
                im = Image.fromarray(frs[fi]).resize((tw, th), Image.Resampling.BILINEAR)
                canvas.paste(im, (ci * tw, y_off + pad_h))
                draw.rectangle([ci * tw + 4, y_off + pad_h + 4, ci * tw + 165, y_off + pad_h + 24], fill=(0, 0, 0))
                draw.text(
                    (ci * tw + 8, y_off + pad_h + 6),
                    labels[ci],
                    fill=(255, 90, 90) if ci == 1 else (230, 230, 230),
                    font=font,
                )
        proof_p = out_dir / "aroll_twitch_proof.jpg"
        canvas.save(proof_p, "JPEG", quality=88)
        res["proof_sheet"] = str(proof_p)

    return res


def audit_footage_and_code(project_dir: Path | None, duration_s: float) -> dict[str, Any]:
    res: dict[str, Any] = {
        "scanned": False,
        "video_broll_count": 0,
        "image_broll_count": 0,
        "video_files": [],
        "image_files": [],
        "asset_to_scenes": {},
        "reused_assets": {},
        "missing_asset_refs": [],
        "canvas_warnings": [],
        "ugly_vignette_code": [],
        "hard_jump_animations": [],
        "undersized_hero_frames": [],
        "total_scene_count": 0,
        "opening_is_aroll": False,
        "aroll_ratio": None,
        "aroll_max_gap_s": None,
        "aroll_windows_s": [],
        "srt_commas": [],
    }
    if not project_dir or not project_dir.exists():
        return res
    res["scanned"] = True

    pub = project_dir / "public"
    if pub.exists():
        for p in pub.rglob("*"):
            if not p.is_file():
                continue
            rel = str(p.relative_to(pub)).replace("\\", "/")
            low = rel.lower()
            if any(
                skip in low
                for skip in (
                    "rough_cut",
                    "aroll_frames",
                    "aroll_",
                    "film_grain",
                    "paper_fiber",
                    "paper_dark",
                    "ink_crack",
                    "sfx/",
                    "bgm/",
                    "audio/",
                    "master",
                )
            ):
                continue
            ext = p.suffix.lower()
            if ext in VIDEO_EXTS:
                res["video_files"].append(rel)
            elif ext in IMAGE_EXTS:
                res["image_files"].append(rel)
    res["video_broll_count"] = len(res["video_files"])
    res["image_broll_count"] = len(res["image_files"])

    src_dir = project_dir / "src"
    pub_names = {p.name.lower() for p in pub.rglob("*") if p.is_file()} if pub.exists() else set()
    if src_dir.exists():
        asset_scenes: dict[str, set[str]] = {}
        missing_refs: set[str] = set()
        scene_files = sorted((src_dir / "scenes").glob("*.tsx")) if (src_dir / "scenes").exists() else []
        res["total_scene_count"] = len(scene_files)

        # 1) Check assets, hard jumps, undersized hero frames per scene (NEVER score aesthetics via CSS regex!)
        hard_jump_re = re.compile(
            r"const\s+(\w*(?:blur|scale|zDepth|liftY|translate[XYZ]|rot(?:ate)?[XYZ]|cardOpacity|offset[XY])\w*)\s*=\s*"
            r"([^?\n;]+)\?\s*([-\d.]+)\s*:\s*([^;\n]+);",
            re.I,
        )
        non_anim_names = re.compile(
            r"(?:duration|start|end|width|height|size|font|margin|padding|gap|delay|fps|count|max|min|base|step|amp)",
            re.I,
        )

        all_tsx = list(src_dir.rglob("*.tsx"))
        for tf in all_tsx:
            ttxt = tf.read_text(encoding="utf-8", errors="ignore")
            rel_tf = str(tf.relative_to(src_dir)).replace("\\", "/")

            # Oversized hand-drawn Canvas warning
            draw_calls = len(re.findall(r"ctx\.(?:arc|lineTo|fillRect|strokeRect|bezierCurveTo)\(", ttxt))
            if draw_calls >= 25:
                res["canvas_warnings"].append(
                    {"file": rel_tf, "lines": len(ttxt.splitlines()), "draw_calls": draw_calls}
                )

            # Heavy dark vignette overlay ONLY on dedicated A-roll host components (never flag dark scenes that merely import LiveHost!)
            is_scene_file = rel_tf.startswith("scenes/") or rel_tf.startswith("prototypes/")
            is_aroll_comp = (
                not is_scene_file
                and "broll" not in tf.name.lower()
                and (
                    any(k in tf.name.lower() for k in ("livehost", "aroll"))
                    or ("roughCutVideo" in ttxt or "rough_cut" in ttxt)
                )
            )
            if is_aroll_comp:
                # Focus on main host component section before HostPipFrame if present
                host_part = ttxt.split("export const HostPipFrame")[0]
                for vm in re.finditer(r"radial-gradient\([^\"'`]*rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*(0?\.\d+|1(?:\.0)?)\s*\)", host_part):
                    alpha = float(vm.group(1))
                    if alpha >= 0.35:
                        res["ugly_vignette_code"].append(
                            {"file": rel_tf, "alpha": alpha, "snippet": vm.group(0)[:110]}
                        )
                        break

            # 1-frame hard-jump ternary animation detection
            for m in hard_jump_re.finditer(ttxt):
                var_name, cond, v1, v2 = m.group(1), m.group(2), m.group(3), m.group(4)
                if non_anim_names.search(var_name):
                    continue
                if any(fn in (cond + v2) for fn in ("interpolate(", "progress(", "spring(", "Math.")):
                    continue
                # Must look like a dynamic frame/state condition, not a static prop default
                if any(
                    kw in cond
                    for kw in ("isLit", "isBlurred", "isActive", "isFocus", "isBurst", "active", "focus", "frame", "f >=", "f <", "phase")
                ):
                    line_no = ttxt[: m.start()].count("\n") + 1
                    res["hard_jump_animations"].append(
                        {"file": rel_tf, "line": line_no, "var": var_name, "expr": m.group(0).strip()}
                    )

        hard_jump_files = {h["file"] for h in res["hard_jump_animations"]}

        for sf in scene_files:
            stxt = sf.read_text(encoding="utf-8", errors="ignore")
            rel_sf = str(sf.relative_to(src_dir)).replace("\\", "/")

            # Asset references
            for m in re.finditer(r'["\']([^"\']+\.(?:jpg|jpeg|png|webp|mp4|mov|webm))["\']', stxt, re.I):
                raw_ref = m.group(1)
                fn = Path(raw_ref).name
                low_fn = fn.lower()
                if any(x in low_fn for x in ("film_grain", "paper_fiber", "paper_dark", "ink_crack", "rough_cut")) or fn.startswith("f_0") or "$" in raw_ref:
                    continue
                asset_scenes.setdefault(raw_ref, set()).add(sf.name)
                if low_fn not in pub_names:
                    missing_refs.add(f"{sf.name}: {raw_ref}")

            # Undersized hero showcase frame detection (e.g. width: 1520, height: 690 = 50.6%)
            lines = stxt.splitlines()
            for idx, ln in enumerate(lines):
                mw = re.search(r"\bwidth:\s*(\d{3,4})\b", ln)
                if not mw:
                    continue
                w_val = int(mw.group(1))
                if not (950 <= w_val <= 1650):
                    continue
                win_block = "\n".join(lines[idx : min(len(lines), idx + 8)])
                mh = re.search(r"\bheight:\s*(\d{3,4})\b", win_block)
                if not mh:
                    continue
                h_val = int(mh.group(1))
                if not (460 <= h_val <= 780):
                    continue
                area_ratio = (w_val * h_val) / (1920.0 * 1080.0)
                if area_ratio < 0.68:
                    after_block = "\n".join(lines[idx : min(len(lines), idx + 32)])
                    before_block = "\n".join(lines[max(0, idx - 18) : idx])
                    # Exclude shoulder/loupe zoomed inner images inside a smaller clipped aperture
                    is_clipped_crop = (
                        'transformOrigin: "0 0"' in after_block
                        or "transformOrigin: '0 0'" in after_block
                        or "overflow: \"hidden\"" in before_block
                        or "ArchivalShoulderCard" in before_block
                        or "ArchivalScreenBox" in before_block
                    )
                    if (
                        not is_clipped_crop
                        and ("<BrollVideo" in after_block or "<Img" in after_block or "<OffthreadVideo" in after_block)
                        and ('display: "grid"' not in before_block and "HostPip" not in before_block)
                    ):
                        res["undersized_hero_frames"].append(
                            {
                                "file": rel_sf,
                                "line": idx + 1,
                                "width": w_val,
                                "height": h_val,
                                "area_ratio": round(area_ratio, 3),
                            }
                        )

            # Note: Aesthetic craft & directorial complexity are intentionally NOT scored by CSS/SVG regex here.
            # They are judged exclusively by the blind dynamic AB reviewer (hubo-video-reviewer).

        res["asset_to_scenes"] = {k: sorted(v) for k, v in sorted(asset_scenes.items())}
        res["reused_assets"] = {
            Path(k).name: sorted(v) for k, v in asset_scenes.items() if len(v) > 1
        }
        res["missing_asset_refs"] = sorted(missing_refs)

        # Fallback code-based A-roll estimation (used only if rough_cut.mp4 is unavailable)
        windows_s: list[tuple[float, float]] = []
        for tf in all_tsx:
            ttxt = tf.read_text(encoding="utf-8", errors="ignore")
            for m in re.finditer(r"dir:\s*[\"']w\d+[\"'],\s*start:\s*(\d+),\s*end:\s*(\d+)", ttxt):
                windows_s.append((int(m.group(1)) / 30.0, int(m.group(2)) / 30.0))
        if windows_s:
            windows_s.sort()
            merged: list[list[float]] = []
            for a, b in windows_s:
                if merged and a <= merged[-1][1] + 0.5:
                    merged[-1][1] = max(merged[-1][1], b)
                else:
                    merged.append([a, b])
            total_aroll = sum(b - a for a, b in merged)
            gaps = (
                [merged[0][0]]
                + [merged[i + 1][0] - merged[i][1] for i in range(len(merged) - 1)]
                + [max(0.0, duration_s - merged[-1][1])]
            )
            res["aroll_windows_s"] = [(round(a, 2), round(b, 2)) for a, b in merged]
            res["aroll_ratio"] = round(total_aroll / max(duration_s, 1.0), 3)
            res["aroll_max_gap_s"] = round(max(gaps), 2)
            res["opening_is_aroll"] = any(a <= 0.8 and b >= 2.8 for a, b in merged)

    ep_root = project_dir.parent
    for srt_p in (ep_root / "01_成片与封面").glob("*.srt") if (ep_root / "01_成片与封面").exists() else []:
        for idx, line in enumerate(srt_p.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
            if "-->" not in line and ("," in line or "，" in line):
                res["srt_commas"].append({"file": srt_p.name, "line": idx, "text": line})

    return res


def build_contact_sheets(frames: list[Path], out_dir: Path, step_s: int = 2) -> list[str]:
    selected = frames[::step_s]
    if frames and selected[-1] != frames[-1]:
        selected.append(frames[-1])
    font = get_font(15)
    cols, rows_per_page = 6, 10
    per_page = cols * rows_per_page
    tw, th = 320, 180
    saved = []
    for p_idx in range(math.ceil(len(selected) / per_page)):
        chunk = selected[p_idx * per_page : (p_idx + 1) * per_page]
        rows = math.ceil(len(chunk) / cols)
        canvas = Image.new("RGB", (cols * tw, rows * th), (12, 12, 14))
        draw = ImageDraw.Draw(canvas)
        for i, fp in enumerate(chunk):
            r, c = divmod(i, cols)
            x, y = c * tw, r * th
            with Image.open(fp) as im:
                canvas.paste(im.resize((tw, th), Image.Resampling.BILINEAR), (x, y))
            sec = int(fp.stem.split("_")[1]) - 1
            mm, ss = divmod(sec, 60)
            lbl = f"{mm:02d}:{ss:02d} ({sec}s)"
            draw.rectangle([x + 3, y + 3, x + 132, y + 23], fill=(0, 0, 0))
            draw.text((x + 6, y + 5), lbl, fill=(255, 240, 120), font=font)
        out_p = out_dir / f"qa_sheet_{step_s}s_p{p_idx+1:02d}.jpg"
        canvas.save(out_p, "JPEG", quality=85)
        saved.append(str(out_p))
    return saved


def build_broll_audit_sheet(
    project_dir: Path | None,
    asset_to_scenes: dict[str, list[str]],
    scene_windows: dict[str, tuple[float, float]],
    subtitles: list[dict[str, Any]],
    out_dir: Path,
) -> str | None:
    """Export 640x360 audit sheet of EVERY referenced B-roll clip alongside its Chinese spoken lines."""
    if not project_dir or not asset_to_scenes:
        return None
    pub = project_dir / "public"
    items: list[tuple[str, Path, str, str]] = []
    for rel, scs in asset_to_scenes.items():
        p = pub / rel
        if not p.exists():
            continue
        # Match scene key to timeline window to grab spoken lines
        matched_subs: list[str] = []
        for sc in scs:
            m = re.match(r"(?:Scene|Act)(\d+)", sc, re.I)
            if m:
                prefix = f"s{int(m.group(1)):02d}_"
                for sk, (a, b) in scene_windows.items():
                    if sk.startswith(prefix) or sk.lower().startswith(f"act{int(m[1]):02d}"):
                        s_texts = [s["text"] for s in subtitles if s["startSec"] >= a - 0.2 and s["endSec"] <= b + 0.5]
                        if s_texts:
                            matched_subs.append(" / ".join(s_texts[:3]))
        sub_preview = " | ".join(matched_subs)[:44]
        sc_lbl = ",".join(re.sub(r"_.*\.tsx$", "", s) for s in scs)
        items.append((Path(rel).name, p, sc_lbl, sub_preview))

    if not items:
        return None

    cols = 3
    tw, th = 640, 360
    bar_h = 54
    rows = math.ceil(len(items) / cols)
    canvas = Image.new("RGB", (cols * tw, rows * (th + bar_h)), (16, 16, 20))
    draw = ImageDraw.Draw(canvas)
    font_en = get_font(16, cjk=False)
    font_zh = get_font(16, cjk=True)

    for idx, (fname, fpath, sc_lbl, sub_txt) in enumerate(items):
        r, c = divmod(idx, cols)
        x, y = c * tw, r * (th + bar_h)
        im_tile = None
        try:
            if fpath.suffix.lower() in VIDEO_EXTS:
                dur = ffprobe_duration(fpath)
                ss = max(0.2, min(dur * 0.35, dur - 0.2))
                cmd = [
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-ss",
                    f"{ss:.2f}",
                    "-i",
                    str(fpath),
                    "-frames:v",
                    "1",
                    "-vf",
                    f"scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th}",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "-",
                ]
                raw = subprocess.check_output(cmd)
                if len(raw) >= tw * th * 3:
                    arr = np.frombuffer(raw[: tw * th * 3], dtype=np.uint8).reshape(th, tw, 3)
                    im_tile = Image.fromarray(arr)
            else:
                with Image.open(fpath) as im:
                    im_tile = im.convert("RGB").resize((tw, th), Image.Resampling.BILINEAR)
        except Exception:
            im_tile = None

        draw.rectangle([x, y, x + tw, y + bar_h], fill=(24, 24, 30))
        draw.text((x + 10, y + 6), f"{fname}  [{sc_lbl}]", fill=(255, 224, 130), font=font_en)
        draw.text((x + 10, y + 28), f"台词: {sub_txt}" if sub_txt else "台词: (见对应场景)", fill=(230, 235, 240), font=font_zh)
        if im_tile is not None:
            canvas.paste(im_tile, (x, y + bar_h))
        else:
            draw.rectangle([x, y + bar_h, x + tw, y + bar_h + th], fill=(40, 20, 20))
            draw.text((x + 20, y + bar_h + 160), f"[DECODE ERROR] {fname}", fill=(255, 100, 100), font=font_en)

    out_p = out_dir / "broll_audit_sheet.jpg"
    canvas.save(out_p, "JPEG", quality=86)
    return str(out_p)


def build_aroll_audit_sheet(
    frames: list[Path], aroll_info: dict[str, Any], out_dir: Path
) -> str | None:
    """Export 640x360 full-frame closeup sheet for every visible A-roll window to inspect vignette & skin tone."""
    segs = aroll_info.get("segments", [])
    if not segs or not frames:
        return None
    cols = 3
    tw, th = 640, 360
    bar_h = 36
    rows = math.ceil(len(segs) / cols)
    canvas = Image.new("RGB", (cols * tw, rows * (th + bar_h)), (14, 14, 18))
    draw = ImageDraw.Draw(canvas)
    font = get_font(15, cjk=False)
    for idx, seg in enumerate(segs):
        r, c = divmod(idx, cols)
        x, y = c * tw, r * (th + bar_h)
        mid_s = min(len(frames) - 1, max(0, int((seg["start_s"] + seg["end_s"]) // 2)))
        bad_vig = seg["wall_luma"] > 75 and seg["corner_wall_ratio"] < 0.48
        bad_tw = seg.get("exposed_twitches", 0) > 0
        bar_col = (55, 18, 18) if (bad_vig or bad_tw) else (22, 34, 26)
        draw.rectangle([x, y, x + tw, y + bar_h], fill=bar_col)
        lbl = (
            f"Seg {idx+1:02d} [{seg['start_s']:.2f}s-{seg['end_s']:.2f}s] "
            f"wall={seg['wall_luma']:.0f} corn={seg['corner_luma']:.0f} ratio={seg['corner_wall_ratio']:.2f} "
            f"twitches={seg.get('exposed_twitches', 0)}"
        )
        draw.text((x + 10, y + 9), lbl, fill=(255, 220, 180) if (bad_vig or bad_tw) else (190, 245, 200), font=font)
        with Image.open(frames[mid_s]) as im:
            canvas.paste(im.resize((tw, th), Image.Resampling.BILINEAR), (x, y + bar_h))
    out_p = out_dir / "aroll_audit_sheet.jpg"
    canvas.save(out_p, "JPEG", quality=88)
    return str(out_p)


def inspect_caption(arr, sec, active_sub, sub_issues, flagged_secs):
    # Test contrast at the actual caption, not a hero image ending above the caption.
    # A single Chinese glyph has far fewer than 1% bright pixels across a full-width strip.
    half = min(170, max(12, 7 * len(active_sub["text"]))) if active_sub else 170
    sub_band = arr[235:258, 240-half:240+half, :]
    bg_above = sub_band if active_sub else arr[212:228, 70:410, :]
    bg_luma = 0.299 * bg_above[:, :, 0] + 0.587 * bg_above[:, :, 1] + 0.114 * bg_above[:, :, 2]
    measure = np.median if active_sub else np.mean
    bg_mean = float(measure(bg_luma))
    left_bg = float(measure(bg_luma[:, : bg_luma.shape[1] // 2]))
    right_bg = float(measure(bg_luma[:, bg_luma.shape[1] // 2 :]))
    split_diff = abs(left_bg - right_bg)

    if active_sub:
        surf = active_sub["surface"]
        if split_diff > 75.0:
            sub_issues.append(
                {
                    "sec": sec,
                    "type": "SPLIT_SCREEN_SUBTITLE",
                    "detail": f"50/50 黑白分屏底部裸字幕跨界（左底亮={left_bg:.0f}, 右底亮={right_bg:.0f}, 差={split_diff:.0f}）",
                    "text": active_sub["text"],
                }
            )
            flagged_secs.add(sec)
        elif surf == "light" and bg_mean < 105.0:
            sub_issues.append(
                {
                    "sec": sec,
                    "type": "DARK_BG_LIGHT_SURFACE_MISMATCH",
                    "detail": f"暗底错标 surface='light' 导致深色字隐身（底亮={bg_mean:.0f}）",
                    "text": active_sub["text"],
                }
            )
            flagged_secs.add(sec)
        elif surf == "dark" and bg_mean > 185.0:
            sub_issues.append(
                {
                    "sec": sec,
                    "type": "LIGHT_BG_DARK_SURFACE_MISMATCH",
                    "detail": f"强白底错标 surface='dark' 导致白字发虚（底亮={bg_mean:.0f}）",
                    "text": active_sub["text"],
                }
            )
            flagged_secs.add(sec)
        elif surf == "dark" and bg_mean < 65.0:
            sub_luma = 0.299 * sub_band[:, :, 0] + 0.587 * sub_band[:, :, 1] + 0.114 * sub_band[:, :, 2]
            p99 = float(np.percentile(sub_luma, 99))
            if p99 < 115.0:
                sub_issues.append(
                    {
                        "sec": sec,
                        "type": "LOW_VISIBILITY_DARK_SUBTITLE",
                        "detail": f"暗底稳态字幕亮度过低疑似发黑/隐身（底亮={bg_mean:.0f}, 字幕区P99={p99:.0f}）",
                        "text": active_sub["text"],
                    }
                )
                flagged_secs.add(sec)
    elif split_diff > 85.0:
        sub_issues.append(
            {
                "sec": sec,
                "type": "SPLIT_SCREEN_BOTTOM",
                "detail": f"底部出现强左右明暗分裂（左={left_bg:.0f}, 右={right_bg:.0f}）",
                "text": "",
            }
        )
        flagged_secs.add(sec)


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 4 自动化成片质量硬体检门禁 v3.0")
    parser.add_argument("video", help="待审片视频路径（MP4）")
    parser.add_argument("--project", default=None, help="Remotion 工程根目录（可选但强烈建议提供）")
    parser.add_argument(
        "--genre",
        default="general",
        choices=["general", "tech", "finance", "food", "life", "culture"],
        help="视频题材，用于影调压抑度校验（美食/生活/人文题材将严检过度压暗）",
    )
    parser.add_argument("--out", default=None, help="体检报告与联系表输出目录")
    parser.add_argument("--excerpt", action="store_true", help="Self-contained excerpt matched to its own timeline. Report duration ratios without imposing full-film pacing.")
    parser.add_argument("--sheet-step", type=int, default=2, help="审片联系表抽帧间隔秒数（默认 2s）")
    args = parser.parse_args()

    video_path = Path(args.video).resolve()
    if not video_path.exists():
        print(f"[ERROR] Video not found: {video_path}", file=sys.stderr)
        sys.exit(2)

    project_dir = Path(args.project).resolve() if args.project else None
    if project_dir is None:
        cand = video_path.parent.parent / "remotion工程"
        if cand.is_dir():
            project_dir = cand

    out_dir = Path(args.out).resolve() if args.out else (video_path.parent / "_qa_audit")
    out_dir.mkdir(parents=True, exist_ok=True)
    frames_dir = out_dir / "frames_1fps"

    duration_s = ffprobe_duration(video_path)
    frames = extract_1fps(video_path, frames_dir)
    subtitles = parse_timeline_subtitles(project_dir)
    scene_windows = parse_timeline_scenes(project_dir)
    rough_cut_path = find_rough_cut(project_dir, video_path)

    # 1) Code & footage static audit
    code_audit = audit_footage_and_code(project_dir, duration_s)

    # 2) Pixel-accurate visible A-roll detection + corner vignette audit
    windows, mounts = host_plan(project_dir) if project_dir else ([], 0)
    aroll_pixel = detect_visible_aroll_and_vignette(video_path, rough_cut_path, duration_s, windows)
    if aroll_pixel["segments"]:
        aroll_wins = [(float(s["start_s"]), float(s["end_s"])) for s in aroll_pixel["segments"]]
        aroll_ratio = aroll_pixel["aroll_ratio"]
        aroll_max_gap = aroll_pixel["aroll_max_gap_s"]
        opening_is_aroll = aroll_pixel["opening_is_aroll"]
    else:
        aroll_wins = code_audit.get("aroll_windows_s", [])
        aroll_ratio = code_audit.get("aroll_ratio")
        aroll_max_gap = code_audit.get("aroll_max_gap_s")
        opening_is_aroll = code_audit.get("opening_is_aroll", False)

    # 3) Full 30fps visible A-roll twitch / splice jump-cut audit
    twitch_audit = audit_aroll_twitches_30fps(video_path, rough_cut_path, aroll_pixel, out_dir)

    def is_in_aroll(t_s: float) -> bool:
        return any(a <= t_s <= b for a, b in aroll_wins)

    # 4) Frame-by-frame 1fps metrics (dead screens, tone, flat white PPT, subtitles)
    prev_body = None
    mads: list[float] = []
    lumas: list[float] = []
    sats: list[float] = []
    flat_white_secs: list[int] = []
    sub_issues: list[dict[str, Any]] = []
    flagged_secs: set[int | float] = set()

    sampled = set()

    for idx, fp in enumerate(frames):
        sec = idx
        t_sample = idx + 0.5
        with Image.open(fp) as im:
            im_s = im.resize((480, 270), Image.Resampling.BILINEAR)
            arr = np.asarray(im_s, dtype=np.float32)

        body = arr[:230, :, :]
        body_gray = 0.299 * body[:, :, 0] + 0.587 * body[:, :, 1] + 0.114 * body[:, :, 2]
        body_luma = float(body_gray.mean())
        lumas.append(body_luma)
        sats.append(rgb_to_sat_mean(body))

        if body_luma > 208.0:
            tl_patch = body_gray[18:80, 18:110]
            tr_patch = body_gray[18:80, 370:462]
            tex_std = 0.5 * (float(tl_patch.std()) + float(tr_patch.std()))
            if tex_std < 2.2:
                flat_white_secs.append(sec)

        if prev_body is not None:
            mads.append(float(np.abs(body - prev_body).mean()))
        else:
            mads.append(99.0)
        prev_body = body

        active_sub = next(
            (cue for cue in subtitles if cue["startSec"] + .22 <= t_sample <= cue["endSec"] - .15),
            None,
        )
        if active_sub is not None:
            sampled.add(id(active_sub))
        inspect_caption(arr, sec, active_sub, sub_issues, flagged_secs)

    # A short cue can fit between two whole-second samples. Seek into its middle without
    # disturbing the 1fps dead-screen statistics or relying on an unrelated frame.
    supplemental = []
    missing = []
    for idx, cue in enumerate(subtitles, 1):
        if id(cue) in sampled:
            continue
        frame = (cue["startFrame"] + cue["endFrame"] - 1) // 2
        raw = subprocess.check_output([
            "ffmpeg", "-v", "error", "-ss", f"{frame/FPS:.6f}", "-i", str(video_path),
            "-frames:v", "1", "-vf", "scale=480:270", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"
        ])
        if len(raw) != 480 * 270 * 3:
            missing.append(idx)
            continue
        sampled.add(id(cue))
        supplemental.append(frame)
        inspect_caption(np.frombuffer(raw, dtype=np.uint8).reshape(270,480,3), round(frame/FPS, 3), cue, sub_issues, flagged_secs)

    # Dead-screen segments (MAD < 1.8 for >= 4 consecutive non-A-roll seconds)
    dead_segments: list[dict[str, Any]] = []
    cur_start: int | None = None
    for sec in range(1, len(mads)):
        if mads[sec] < 1.8 and not is_in_aroll(sec + 0.5):
            if cur_start is None:
                cur_start = sec - 1
        else:
            if cur_start is not None:
                dur = sec - cur_start
                if dur >= 4:
                    avg_m = float(np.mean(mads[cur_start + 1 : sec]))
                    dead_segments.append(
                        {
                            "start_s": cur_start,
                            "end_s": sec,
                            "dur_s": dur,
                            "avg_mad": round(avg_m, 2),
                            "severity": "CRITICAL" if dur >= 6 else "WARN",
                        }
                    )
                    flagged_secs.add(cur_start + dur // 2)
                cur_start = None
    if cur_start is not None:
        dur = len(mads) - cur_start
        if dur >= 4:
            avg_m = float(np.mean(mads[cur_start + 1 :]))
            dead_segments.append(
                {
                    "start_s": cur_start,
                    "end_s": len(mads),
                    "dur_s": dur,
                    "avg_mad": round(avg_m, 2),
                    "severity": "CRITICAL" if dur >= 6 else "WARN",
                }
            )
            flagged_secs.add(cur_start + dur // 2)

    dark_ratio = float(np.mean([1.0 if l < 55.0 else 0.0 for l in lumas]))
    avg_luma = float(np.mean(lumas))
    avg_sat = float(np.mean(sats))
    max_dark_run = 0
    cur_dark = 0
    for l in lumas:
        if l < 60.0:
            cur_dark += 1
            max_dark_run = max(max_dark_run, cur_dark)
        else:
            cur_dark = 0

    # 5) Build all 3 review sheets
    sheets = build_contact_sheets(frames, out_dir, step_s=args.sheet_step)
    broll_sheet = build_broll_audit_sheet(
        project_dir, code_audit.get("asset_to_scenes", {}), scene_windows, subtitles, out_dir
    )
    aroll_sheet = build_aroll_audit_sheet(frames, aroll_pixel, out_dir)

    # 6) Evaluate ALL 10 hard quality gates
    criticals: list[str] = []
    warnings: list[str] = []

    missing_checks = []
    if not frames:
        missing_checks.append("no 1fps samples")
    if project_dir and expects_subtitles(project_dir) and not subtitles:
        missing_checks.append("subtitle input declared but no cues parsed")
    if missing:
        missing_checks.append(f"no samples for subtitles {missing}")
    if any(c["endSec"] > duration_s + 1/FPS for c in subtitles):
        missing_checks.append("subtitle timeline extends beyond video duration")
    segments = aroll_pixel["segments"]
    known = sum(seg["source"] == "timeline" for seg in segments)
    if known < len(windows) or (mounts and len(segments) < mounts):
        missing_checks.append(f"LiveHost: {len(segments)} windows detected for {mounts} declarations")
    if (segments or code_audit.get("aroll_windows_s")) and not twitch_audit["scanned"]:
        missing_checks.append("one or more LiveHost windows were not scanned")
    coverage = {
        "status": "INCOMPLETE" if missing_checks else "COMPLETE",
        "missing": missing_checks,
        "subtitle_count": len(subtitles), "sampled_subtitles": len(sampled),
        "extra_subtitle_frames": supplemental, "missing_subtitles": missing,
        "host_mounts": mounts, "declared_windows": len(windows),
        "pixel_only_windows": len(segments) - known,
        "scanned_windows": twitch_audit["scanned_windows"],
        "host_status": ("SCANNED" if twitch_audit["scanned"] and len(segments) >= mounts else
                        "NOT_COVERED" if mounts or segments else "NOT_APPLICABLE"),
    }
    if missing_checks:
        criticals.append("[QA_INCOMPLETE] " + " | ".join(missing_checks))
    if twitch_audit["lateral_motion"]:
        warnings.append(f"[AROLL_LATERAL_MOTION] 侧方运动候选，核对肩卡与人物分区 "
                        f"{[x['sec'] for x in twitch_audit['lateral_motion'][:12]]}")

    for d in dead_segments:
        if d["severity"] == "CRITICAL":
            criticals.append(
                f"[DEAD_SCREEN] {d['start_s']:03d}s–{d['end_s']:03d}s 连续 {d['dur_s']}s 准静态死屏（avg MAD={d['avg_mad']}）"
            )
        else:
            warnings.append(
                f"[SLOW_STATIC] {d['start_s']:03d}s–{d['end_s']:03d}s 连续 {d['dur_s']}s 画面极弱变化（avg MAD={d['avg_mad']}）"
            )

    # Gate: Exposed A-roll splice twitches & backwards stutter
    exp_jumps = twitch_audit.get("exposed_jump_cuts", [])
    stutters = twitch_audit.get("stutter_frames", [])
    if stutters:
        criticals.append(
            f"[AROLL_FRAME_STUTTER] 检测到 {len(stutters)} 处露脸帧序倒退/回跳闪烁: {stutters[:5]}"
        )
    if len(exp_jumps) >= 2 or any(j["roi_diff"] >= 8.5 for j in exp_jumps):
        sample_ts = [f"{j['sec']}s(d={j['roi_diff']})" for j in exp_jumps[:10]]
        criticals.append(
            f"[AROLL_TWITCH_JUMPCUT] 全片可见露脸段暴露 {len(exp_jumps)} 处裸露粗剪跳切/人脸抽搐（样例: {', '.join(sample_ts)}）！"
            "必须先跑 detect_aroll_cuts.py 只取连续单镜露脸，或用全屏 B-roll / >=12% 景别跳切遮盖全部切点！（见 aroll_twitch_proof.jpg）"
        )
    elif len(exp_jumps) == 1:
        warnings.append(
            f"[AROLL_SINGLE_JUMPCUT] 可见露脸段发现 1 处疑似跳切 @{exp_jumps[0]['sec']}s（diff={exp_jumps[0]['roi_diff']}），请核验 aroll_twitch_proof.jpg"
        )

    # Gate: Ugly heavy dark vignette on bright A-roll wall
    if aroll_pixel.get("ugly_vignette"):
        criticals.append(
            f"[UGLY_AROLL_VIGNETTE] 真人口播亮墙被强压出极丑浓黑暗角（墙亮={aroll_pixel['vignette_wall_luma']}, "
            f"四角仅={aroll_pixel['vignette_corner_luma']}, 四角/墙比={aroll_pixel['vignette_avg_ratio']} vs 原始 {aroll_pixel['raw_vignette_avg_ratio']}）！"
            "亮墙口播暗角边缘透明度禁 >0.16（推荐 0 暗角保持自然通透）"
        )

    # Editorial pacing is evaluated across the full film. Detect and check all actual host windows in either scope.
    if not args.excerpt and aroll_ratio is not None:
        if aroll_ratio < 0.25:
            warnings.append(
                f"[LOW_AROLL_RATIO] 真人口播占比 {aroll_ratio*100:.1f}%（P26 长片建议 25%–35%，按题材和叙事需要复核）"
            )
        if aroll_max_gap and aroll_max_gap > 45.0:
            warnings.append(
                f"[LONG_AROLL_DROUGHT] 最长连续 {aroll_max_gap:.1f}s 完全不见主播（复核该段是否需要真人承接）"
            )
    if opening_is_aroll and not args.excerpt:
        warnings.append(
            "[VERIFY_OPENING] 开头出现真人。复核前五秒的主体、动作和问题是否能吸引人继续观看。"
        )

    if code_audit["scanned"]:
        if not args.excerpt and code_audit["video_broll_count"] == 0 and code_audit["image_broll_count"] >= 4:
            criticals.append(
                f"[ZERO_VIDEO_BROLL] public/ 仅有 {code_audit['image_broll_count']} 张静态图、0 条动态实拍 .mp4 视频！严禁全静图幻灯片式成片"
            )
        if code_audit["missing_asset_refs"]:
            criticals.append(
                f"[MISSING_ASSET_REF] 源码引用了 public/ 中不存在的素材文件: {code_audit['missing_asset_refs']}"
            )
        if code_audit["ugly_vignette_code"]:
            criticals.append(
                f"[UGLY_AROLL_VIGNETTE_CODE] 真人口播组件源码叠加了浓黑 radial-gradient 暗角（alpha>=0.35）: {code_audit['ugly_vignette_code']}"
            )
        if code_audit["hard_jump_animations"]:
            sample_hj = [f"{h['file']}:L{h['line']}({h['var']})" for h in code_audit["hard_jump_animations"][:6]]
            criticals.append(
                f"[HARD_JUMP_ANIMATION] 检测到 {len(code_audit['hard_jump_animations'])} 处无缓动 1 帧硬跳假动效（布尔三元直切 scale/blur/zDepth/liftY）: {', '.join(sample_hj)}！"
                "必须改用 progress()/spring() 做 10–16f 平滑光学过渡（P22）"
            )
        if code_audit["undersized_hero_frames"]:
            for uf in code_audit["undersized_hero_frames"]:
                criticals.append(
                    f"[UNDERSIZED_HERO_FRAME] {uf['file']}:L{uf['line']} 主视觉画框仅 {uf['width']}×{uf['height']}（面积占比 {uf['area_ratio']*100:.1f}% < 68%），四周浪费大片脏空边！"
                    "须放大至占屏 ≥75%（如 1760×880）或满屏宽银幕裁切（P23）"
                )
        if code_audit["reused_assets"]:
            warnings.append(
                f"[ASSET_REUSE] 跨幕重复使用素材（核查是否属正当首尾复盘）: {list(code_audit['reused_assets'].keys())}"
            )
        if code_audit["canvas_warnings"]:
            warnings.append(
                f"[HEAVY_CANVAS_DRAW] 检测到高密度手绘 Canvas 代码（警惕简陋程序涂鸦替代实拍！）: {code_audit['canvas_warnings']}"
            )
        if code_audit["srt_commas"]:
            criticals.append(f"[SRT_COMMA] 发现 {len(code_audit['srt_commas'])} 处违规逗号")

    seen_sub = set()
    for si in sub_issues:
        key = (si["type"], si["text"])
        if key in seen_sub:
            continue
        seen_sub.add(key)
        criticals.append(f"[{si['type']}] @{si['sec']}s: {si['detail']} | 字幕:「{si['text']}」")

    if args.genre in ("food", "life", "culture"):
        if dark_ratio > 0.55 or max_dark_run >= 45:
            criticals.append(
                f"[GENRE_TONE_MISMATCH] 题材为 {args.genre}，但全片 {dark_ratio*100:.1f}% 帧过暗（luma<55）、连续暗沉长达 {max_dark_run}s，疑似误套暗黑科技压暗参数！"
            )

    if len(flat_white_secs) >= 5:
        warnings.append(
            f"[FLAT_WHITE_PPT] 检测到 {len(flat_white_secs)} 秒极平纯色白/米白板（四角纹理标准差<2.2，样例 @{flat_white_secs[:8]}s），请叠加 assets/paper_fiber_warm_1920x1080.jpg 物理纸纹贴图！"
        )

    verdict = "FAIL" if criticals else ("PASS_WITH_WARNINGS" if warnings else "PASS")
    report = {
        "verdict": verdict,
        "scope": "EXCERPT" if args.excerpt else "FULL_FILM",
        "coverage": coverage,
        "video": str(video_path),
        "duration_s": round(duration_s, 2),
        "genre": args.genre,
        "global_visual": {
            "avg_luma": round(avg_luma, 1),
            "avg_saturation": round(avg_sat, 3),
            "dark_frame_ratio": round(dark_ratio, 3),
            "max_consecutive_dark_s": max_dark_run,
        },
        "aroll_visual_audit": aroll_pixel,
        "aroll_twitch_audit": twitch_audit,
        "critical_count": len(criticals),
        "warning_count": len(warnings),
        "criticals": criticals,
        "warnings": warnings,
        "dead_segments": dead_segments,
        "code_and_footage": code_audit,
        "contact_sheets": sheets,
        "broll_audit_sheet": broll_sheet,
        "aroll_audit_sheet": aroll_sheet,
        "subtitle_findings": sub_issues,
        "flagged_frame_files": [
            str(frames_dir / f"sec_{s+1:04d}.jpg") for s in sorted(flagged_secs) if isinstance(s, int) and 0 <= s < len(frames)
        ],
    }

    report_path = out_dir / "qa_audit_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=" * 78)
    print(f"QA AUDIT v3.1 (OBJECTIVE TECH GATE) : {verdict}  |  CRITICAL: {len(criticals)}  |  WARNINGS: {len(warnings)}")
    print(f"Video: {video_path.name} ({duration_s:.1f}s) | Genre: {args.genre}")
    print(f"Visual: avg_luma={avg_luma:.1f}, dark_ratio={dark_ratio*100:.1f}%, max_dark_run={max_dark_run}s, avg_sat={avg_sat:.3f}")
    print(
        f"A-roll: ratio={f'{aroll_ratio*100:.1f}%' if aroll_ratio is not None else 'N/A'}, "
        f"max_gap={aroll_max_gap}s, wall/corner_ratio={aroll_pixel['vignette_avg_ratio']} "
        f"(raw={aroll_pixel['raw_vignette_avg_ratio']}), exposed_twitches={len(exp_jumps)}"
    )
    if code_audit["scanned"]:
        print(
            f"Tech  : video_broll={code_audit['video_broll_count']}, image_broll={code_audit['image_broll_count']}, "
            f"scenes={code_audit['total_scene_count']}, hard_jumps={len(code_audit['hard_jump_animations'])}, "
            f"undersized_hero={len(code_audit['undersized_hero_frames'])}  (Aesthetics -> blind dynamic AB review)"
        )
    print("-" * 78)
    if criticals:
        print("CRITICAL FAILURES (MUST FIX BEFORE DELIVERY):")
        for c in criticals:
            print(f"  [X] {c}")
    if warnings:
        print("WARNINGS (REVIEW CAREFULLY):")
        for w in warnings:
            print(f"  [!] {w}")
    print("-" * 78)
    print(f"Report            : {report_path}")
    print(f"Contact sheets    : {sheets}")
    print(f"B-roll audit sheet: {broll_sheet}")
    print(f"Coverage: {coverage['status']} | subtitles {len(sampled)}/{len(subtitles)} | LiveHost {twitch_audit['scanned_windows']}/{len(segments)} ({coverage['host_status']})")
    print(f"A-roll audit sheet: {aroll_sheet}")
    if twitch_audit.get("proof_sheet"):
        print(f"Twitch proof sheet: {twitch_audit['proof_sheet']}")
    print("=" * 78)

    sys.exit(1 if criticals else 0)


if __name__ == "__main__":
    main()
