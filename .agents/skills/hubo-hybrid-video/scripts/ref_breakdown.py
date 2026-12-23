#!/usr/bin/env python3
"""Windows 原生参考视频工程拆解工具（画面切镜 + 联系表 + 色板取样 + 声学能量/停顿/重击分析 + 拆解骨架）。

融合 xiaopu-motion-generator 的帧级视觉拆解方法与本工作区的 Windows + 声学量化 + Remotion 组件沉淀体系：
  1) 机械可量化部分由脚本一次跑完（元数据、切镜、代表帧、2fps 全片联系表、色板 Hex、声学 RMS/频段/停顿谷/瞬态重击、可视化波形图）；
  2) 视觉分层、文字 7 维质感、动效词条（references/motion-vocab.md）与 Remotion 复现映射，由 Agent 逐张看图后填入 .breakdown.md 骨架。

常用命令：
  # 全片标准拆解
  py -3.12 .agents/skills/hubo-hybrid-video/scripts/ref_breakdown.py "path/to/ref.mp4"

  # 附带已有转录（支持 .srt / subtitles_words.json / volcengine_v3_result.json / Whisper / Scribe JSON）
  py -3.12 .agents/skills/hubo-hybrid-video/scripts/ref_breakdown.py "path/to/ref.mp4" --transcript "path/to/subtitles.srt"

  # 针对某段复杂动效单独输出 10fps 慢动作精拆联系表（数帧/反推缓动曲线）
  py -3.12 .agents/skills/hubo-hybrid-video/scripts/ref_breakdown.py "path/to/ref.mp4" --detail 12.5 18

  # 一镜到底或无缝转场漏切时，调低场景检测阈值
  py -3.12 .agents/skills/hubo-hybrid-video/scripts/ref_breakdown.py "path/to/ref.mp4" --scene 0.15
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
from fractions import Fraction
import json
import math
import os
from pathlib import Path
import re
from statistics import median
import subprocess
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from contact_sheet import paged_sheets, load_label_font
from frame_clock import Clock, decode, read_clock, rgb, digest, relative, save_json, target_frame
import reference_index  # noqa: E402

FFMPEG = os.environ.get("FFMPEG") or "ffmpeg"
FFPROBE = os.environ.get("FFPROBE") or "ffprobe"


# ---------------------------------------------------------------------------
# 1. 元数据探测（ffprobe 优先，ffmpeg -i 兜底）
# ---------------------------------------------------------------------------

def _parse_frac(raw: Optional[str]) -> Optional[float]:
    if not raw or raw == "0/0":
        return None
    try:
        if "/" in raw:
            a, b = raw.split("/", 1)
            val = float(a) / float(b)
        else:
            val = float(raw)
        return val if math.isfinite(val) and val > 0 else None
    except Exception:
        return None


def probe_media(video_path: Path) -> Dict[str, Any]:
    info: Dict[str, Any] = {
        "file": str(video_path),
        "file_name": video_path.name,
        "size_mb": round(video_path.stat().st_size / (1024 * 1024), 2),
        "duration": None,
        "width": None,
        "height": None,
        "fps": None,
        "video_codec": None,
        "has_audio": False,
        "audio_codec": None,
        "audio_sample_rate": None,
        "audio_channels": None,
    }
    try:
        r = subprocess.run(
            [FFPROBE, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(video_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        )
        data = json.loads(r.stdout)
        fmt = data.get("format") or {}
        if fmt.get("duration"):
            info["duration"] = round(float(fmt["duration"]), 3)
        for st in data.get("streams") or []:
            ctype = st.get("codec_type")
            if ctype == "video" and info["width"] is None:
                info["width"] = int(st.get("width") or 0) or None
                info["height"] = int(st.get("height") or 0) or None
                fps = _parse_frac(st.get("avg_frame_rate")) or _parse_frac(st.get("r_frame_rate"))
                info["fps"] = round(fps, 3) if fps else None
                info["video_codec"] = st.get("codec_name")
                if info["duration"] is None and st.get("duration"):
                    info["duration"] = round(float(st["duration"]), 3)
            elif ctype == "audio" and not info["has_audio"]:
                info["has_audio"] = True
                info["audio_codec"] = st.get("codec_name")
                info["audio_sample_rate"] = int(st.get("sample_rate") or 0) or None
                info["audio_channels"] = int(st.get("channels") or 0) or None
        return info
    except Exception:
        pass

    # Fallback: ffmpeg -i
    err = subprocess.run(
        [FFMPEG, "-hide_banner", "-i", str(video_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    ).stderr
    v = re.search(r"Stream .*Video: ([^,]+).*?, (\d{2,5})x(\d{2,5})", err)
    d = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err)
    fps = re.search(r"([\d.]+) (?:fps|tbr)", err)
    a = re.search(r"Stream .*Audio: ([^,]+)", err)
    if d:
        info["duration"] = round(int(d.group(1)) * 3600 + int(d.group(2)) * 60 + float(d.group(3)), 3)
    if v:
        info["video_codec"] = v.group(1).split()[0]
        info["width"] = int(v.group(2))
        info["height"] = int(v.group(3))
    if fps:
        info["fps"] = round(float(fps.group(1)), 3)
    if a:
        info["has_audio"] = True
        info["audio_codec"] = a.group(1).split()[0]
    return info


# ---------------------------------------------------------------------------
# 2. 切镜检测与代表帧抽取（支持 settle 落定帧，避免截到甩镜糊帧）
# ---------------------------------------------------------------------------

def detect_scene_cuts(
    video_path: Path,
    threshold: float,
    min_shot_s: float,
    duration_s: float,
) -> List[float]:
    """用 ffmpeg gt(scene, thr) 探测切点时间戳（秒），并合并过短闪帧。"""
    r = subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-i",
            str(video_path),
            "-vf",
            f"setpts=PTS-STARTPTS,select='eq(n,0)+gt(scene,{threshold})',showinfo=checksum=0",
            "-an",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if r.returncode:
        raise ValueError(f"切镜失败 {r.stderr[-600:]}")
    raw_times = [float(t) for t in re.findall(r"pts_time:\s*([-+.\deE]+)", r.stderr)]
    if not raw_times:
        raise ValueError("没有读到视频显示时间戳")

    deduped: List[float] = [0.0]
    for t in sorted(raw_times):
        if t < 0:
            continue
        if duration_s > 0 and t >= duration_s - 0.05:
            continue
        if t - deduped[-1] >= min_shot_s:
            deduped.append(t)
    return deduped


def extract_shot_thumbnails(
    video_path: Path,
    cut_times: Sequence[float],
    duration_s: float,
    shots_dir: Path,
    capture_mode: str = "settle",
    thumb_width: int = 640,
    clock: Clock | None = None,
) -> List[Dict[str, Any]]:
    """Select one real source frame per shot, even for VFR or a one-frame ending."""
    clock = clock or read_clock(video_path)
    shots_dir.mkdir(parents=True, exist_ok=True)
    boundaries = sorted({0, clock.count, *(clock.nearest(t) for t in cut_times)})
    requested = {}
    for idx,(a,b) in enumerate(zip(boundaries,boundaries[1:]),1):
        t0,t1=clock.times[a],clock.times[b]
        pos = a if capture_mode == "start" else min(b-1, clock.nearest(t0+min(.32,(t1-t0)*.35)))
        fn=shots_dir / f"s{idx:03d}_{t0:06.2f}s.jpg"
        requested[pos]=dict(shot=idx,start_s=t0,end_s=t1,len_s=t1-t0,start_frame=a,
                            end_frame=b,thumb_s=clock.times[pos],thumb_frame=pos,
                            frame_file=f"shots/{fn.name}",path=fn)
    for stamp, frame in decode(video_path):
        if stamp.frame0 in requested:
            rgb(frame,thumb_width).save(requested[stamp.frame0]["path"],quality=93,subsampling=0)
    if any(not shot["path"].is_file() for shot in requested.values()):
        raise ValueError("代表帧提取不完整")
    return list(requested.values())


def _rgb_to_hex(rgb: Tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(int(rgb[0]), int(rgb[1]), int(rgb[2]))


def _extract_palette_from_pixels(pixels: np.ndarray, top_k: int = 6, merge_dist: float = 40.0) -> List[Dict[str, Any]]:
    if pixels.size == 0:
        return []
    # 5-bit 量化（32 级）做快速直方图聚类
    q = (pixels >> 3).astype(np.int32)
    keys = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
    uniq, counts = np.unique(keys, return_counts=True)
    order = np.argsort(-counts)
    total = float(pixels.shape[0])

    clusters: List[Dict[str, Any]] = []
    for k, cnt in zip(uniq[order[:80]], counts[order[:80]]):
        r = int(((k >> 10) & 31) * 8 + 4)
        g = int(((k >> 5) & 31) * 8 + 4)
        b = int((k & 31) * 8 + 4)
        rgb = np.array([r, g, b], dtype=np.float32)

        merged = False
        for c in clusters:
            dist = float(np.linalg.norm(rgb - c["rgb"]))
            if dist < merge_dist:
                new_cnt = c["count"] + int(cnt)
                c["rgb"] = (c["rgb"] * c["count"] + rgb * int(cnt)) / new_cnt
                c["count"] = new_cnt
                merged = True
                break
        if not merged:
            clusters.append({"rgb": rgb, "count": int(cnt)})

    clusters.sort(key=lambda x: -x["count"])
    result: List[Dict[str, Any]] = []
    for c in clusters[:top_k]:
        r, g, b = [int(round(v)) for v in c["rgb"]]
        result.append(
            {
                "hex": _rgb_to_hex((r, g, b)),
                "ratio": round(c["count"] / total, 3),
            }
        )
    return result


def analyze_shot_colors(shots: Sequence[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], Dict[int, Dict[str, Any]]]:
    """统计全片主色调与每镜底色明暗极性（浅底/暗底/中调）。"""
    all_samples: List[np.ndarray] = []
    per_shot: Dict[int, Dict[str, Any]] = {}
    sample_step = max(1, len(shots) // 36)

    for i, s in enumerate(shots):
        p = s["path"]
        if not p.is_file():
            continue
        with Image.open(p) as im:
            small = im.convert("RGB").resize((120, 68), Image.Resampling.BILINEAR)
            arr = np.asarray(small, dtype=np.uint8).reshape(-1, 3)

        luma = 0.299 * arr[:, 0] + 0.587 * arr[:, 1] + 0.114 * arr[:, 2]
        mean_luma = float(luma.mean())
        if mean_luma >= 155:
            tone = "浅底/纸感"
        elif mean_luma <= 82:
            tone = "暗底/暗房"
        else:
            tone = "中调/实拍"

        shot_pal = _extract_palette_from_pixels(arr, top_k=3, merge_dist=42.0)
        per_shot[s["shot"]] = {
            "tone": tone,
            "mean_luma": round(mean_luma, 1),
            "dominant_hex": shot_pal[0]["hex"] if shot_pal else "",
            "palette": shot_pal,
        }
        if i % sample_step == 0:
            all_samples.append(arr)

    global_palette = (
        _extract_palette_from_pixels(np.vstack(all_samples), top_k=6, merge_dist=38.0)
        if all_samples
        else []
    )
    return global_palette, per_shot


# ---------------------------------------------------------------------------
# 4. 声学与节奏量化分析（RMS / 多频段 / hf_ratio / 停顿谷 / 瞬态重击）
# ---------------------------------------------------------------------------

def _fmt_mmss(sec: float) -> str:
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:05.2f}"


def _spectral_bands(x, sr, n_fft, hop, *, chunk_size=1024):
    """Keep FFT memory bounded, including spectral flux across chunk boundaries."""
    windows = np.lib.stride_tricks.sliding_window_view(x, n_fft)[::hop]
    energy = np.empty((7, len(windows)), dtype=np.float64)
    win = np.hanning(n_fft).astype(np.float32)
    sub, low, voice, high = np.searchsorted(np.fft.rfftfreq(n_fft, 1/sr), [20,90,250,3000])
    previous = None
    for start in range(0, len(windows), chunk_size):
        group = windows[start:start+chunk_size]
        powers = np.abs(np.fft.rfft(group * win, axis=1))**2
        log = np.log1p(powers)
        delta = np.diff(log, axis=0, prepend=log[:1] if previous is None else previous)
        previous = log[-1:].copy()
        energy[:,start:start+len(group)] = (
            np.sqrt(np.mean(group**2, axis=1) + 1e-12),
            np.maximum(0., delta).mean(axis=1),
            powers.sum(axis=1), powers[:,sub:low].sum(axis=1), powers[:,low:voice].sum(axis=1),
            powers[:,voice:high].sum(axis=1), powers[:,high:].sum(axis=1),
        )
    return energy


def analyze_audio(video_path: Path, fps: float, out_dir: Path, cut_times: Sequence[float],
                  *, clock: Clock | None = None, target_fps=30) -> Optional[Dict[str, Any]]:
    """提取 16kHz 单声道 PCM，计算全局/分秒频段能量、hf_ratio、静音停顿谷与瞬态重击候选。"""
    sr = 16000
    clock = clock or read_clock(video_path)
    origin = float(clock.pts0*Fraction(clock.time_base))
    # Align first audible samples to the first displayed frame even with different stream offsets.
    proc = subprocess.run(
        [FFMPEG, "-hide_banner", "-v", "error", "-copyts", "-i", str(video_path),
         "-map", "0:a:0", "-vn", "-af", f"asetpts=PTS-({origin:.12f})/TB,aresample={sr}:async=1:first_pts=0",
         "-ac", "1", "-ar", str(sr), "-t", str(clock.times[-1]), "-f", "f32le", "-"],
        capture_output=True, check=True,
    )
    x = np.frombuffer(proc.stdout, dtype=np.float32)
    def source_frame(sec):
        return min(clock.count - 1, clock.nearest(sec))

    if x.size < sr // 4:
        return None

    dur = x.size / sr
    eps = 1e-12
    global_rms_db = float(20.0 * np.log10(np.sqrt(np.mean(x ** 2)) + eps))
    global_peak_db = float(20.0 * np.log10(np.max(np.abs(x)) + eps))

    # STFT：512 点窗口（32ms），256 点步进（16ms）
    n_fft = 512
    hop = 256
    n_frames = 1 + (x.size - n_fft) // hop
    if n_frames < 4:
        return None
    frame_rms, flux, total_pow, sub_pow, low_pow, voice_pow, high_pow = _spectral_bands(x, sr, n_fft, hop)
    times = (np.arange(n_frames) * hop + n_fft / 2.0) / sr
    frame_rms_db = 20.0 * np.log10(frame_rms + eps)
    total_pow += eps
    global_hf_ratio = float(high_pow.sum() / total_pow.sum())
    active_mask = frame_rms_db > -45.0
    active_median_db = float(np.median(frame_rms_db[active_mask])) if active_mask.any() else global_rms_db
    p95_db = float(np.percentile(frame_rms_db[active_mask], 95)) if active_mask.any() else global_peak_db
    p20_db = float(np.percentile(frame_rms_db[active_mask], 20)) if active_mask.any() else global_rms_db

    # 1) 静音 / 换气停顿谷检测（低于活跃人声中位 14dB 或 <-42dBFS，且持续 >= 0.28s）
    pause_thresh = min(-34.0, active_median_db - 14.0)
    is_low = frame_rms_db < pause_thresh
    pauses: List[Dict[str, Any]] = []
    i = 0
    while i < n_frames:
        if is_low[i]:
            j = i
            while j < n_frames and is_low[j]:
                j += 1
            t0 = float(times[i])
            t1 = float(times[min(j - 1, n_frames - 1)])
            if t1 - t0 >= 0.28 and t0 > 0.15 and t1 < dur - 0.15:
                pauses.append(
                    {
                        "start_s": round(t0, 6),
                        "end_s": round(t1, 6),
                        "dur_s": round(t1 - t0, 2),
                        "start_frame": source_frame(t0),
                        "project_frame": target_frame(t0, target_fps),
                        "min_db": round(float(frame_rms_db[i:j].min()), 1),
                    }
                )
            i = j
        else:
            i += 1

    # 2) 瞬态重击 / 转场 Whoosh / 强调音效候选检测
    # 比较当前 32ms 帧相对前 0.55s 滑动均值的能量突升 + 谱通量（spectral flux）
    baseline_win = max(5, int(round(0.55 / (hop / sr))))
    pad_db = np.pad(frame_rms_db, (baseline_win, 0), mode="edge")
    csum = np.cumsum(np.r_[0.,pad_db], dtype=np.float64)
    prev_mean = (csum[baseline_win:-1] - csum[:-baseline_win-1]) / baseline_win
    jump_db = frame_rms_db - prev_mean

    flux_thresh = float(np.percentile(flux, 95))

    cand_indices = np.where((jump_db >= 7.5) & (frame_rms_db >= active_median_db - 4.0) & (flux >= flux_thresh))[0]
    transients: List[Dict[str, Any]] = []
    min_gap_frames = int(round(0.60 / (hop / sr)))
    # 按突升幅度从大到小做非极大值抑制
    for idx_peak in sorted(cand_indices, key=lambda k: float(jump_db[k] + flux[k] * 4.0), reverse=True):
        if any(abs(idx_peak - t["_idx"]) < min_gap_frames for t in transients):
            continue
        t_s = float(times[idx_peak])
        w0 = max(0, idx_peak - 2)
        w1 = min(n_frames, idx_peak + 4)
        local_hf = float(high_pow[w0:w1].sum() / total_pow[w0:w1].sum())
        if local_hf < 0.08:
            hint = "3kHz 以上占比低，复听声源与起音"
        elif local_hf < 0.22:
            hint = "中等高频占比，复听声源与起音"
        else:
            hint = "3kHz 以上占比较高，复听声源与起音"
        transients.append(
            {
                "_idx": int(idx_peak),
                "t_s": round(t_s, 6),
                "frame": source_frame(t_s),
                "project_frame": target_frame(t_s, target_fps),
                "rms_db": round(float(frame_rms_db[idx_peak]), 1),
                "jump_db": round(float(jump_db[idx_peak]), 1),
                "hf_ratio": round(local_hf, 3),
                "hint": hint,
            }
        )
    transients.sort(key=lambda item: item["t_s"])
    for item in transients:
        item.pop("_idx", None)

    # 3) 分秒（1.0s 步长）多频段能量表 → audio_timeline.csv
    timeline_rows: List[Dict[str, Any]] = []
    sec_step = 1.0
    n_secs = int(math.ceil(dur / sec_step))
    for s_i in range(n_secs):
        a = s_i * sec_step
        b = min(dur, (s_i + 1) * sec_step)
        mask = slice(*np.searchsorted(times, (a,b)))
        if mask.start == mask.stop:
            continue
        tot = float(total_pow[mask].sum())
        sub_db = float(10.0 * np.log10(sub_pow[mask].mean() + eps))
        low_db = float(10.0 * np.log10(low_pow[mask].mean() + eps))
        voice_db = float(10.0 * np.log10(voice_pow[mask].mean() + eps))
        high_db = float(10.0 * np.log10(high_pow[mask].mean() + eps))
        hf_r = float(high_pow[mask].sum() / tot)
        rms_s = float(frame_rms_db[mask].mean())
        timeline_rows.append(
            {
                "sec": round(a, 1),
                "rms_db": round(rms_s, 1),
                "sub_db": round(sub_db, 1),
                "low_db": round(low_db, 1),
                "voice_db": round(voice_db, 1),
                "high_db": round(high_db, 1),
                "hf_ratio": round(hf_r, 3),
            }
        )

    csv_path = out_dir / "audio_timeline.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["sec", "rms_db", "sub_db", "low_db", "voice_db", "high_db", "hf_ratio"])
        w.writeheader()
        w.writerows(timeline_rows)

    # 4) 绘制声学节奏总览图 audio_energy.png（纯 Pillow，方便 AI 与人眼一眼看出剪辑/音乐/停顿关系）
    chart_path = out_dir / "audio_energy.png"
    _render_audio_chart(
        out_path=chart_path,
        times=times,
        rms_db=frame_rms_db,
        hf_series=(high_pow / total_pow),
        duration_s=dur,
        pauses=pauses,
        transients=transients,
        cut_times=cut_times,
        title=f"{video_path.name} | RMS={global_rms_db:.1f}dBFS | Active={active_median_db:.1f}dBFS | hf_ratio={global_hf_ratio:.3f}",
    )

    result = {
        "duration_s": round(dur, 3),
        "frame_origin": "first displayed video frame = 0",
        "source_fps": fps, "project_fps": target_fps,
        "window_ms": 32, "hop_ms": 16,
        "global_rms_db": round(global_rms_db, 1),
        "global_peak_db": round(global_peak_db, 1),
        "active_median_db": round(active_median_db, 1),
        "dynamic_range_db": round(p95_db - p20_db, 1),
        "global_hf_ratio": round(global_hf_ratio, 3),
        "hf_softness_note": "16kHz 单声道分析，3kHz 以上能量占比，需结合原声判断",
        "pause_count": len(pauses),
        "pauses": pauses,
        "transient_count": len(transients),
        "transients_per_min": round(len(transients) / max(dur / 60.0, 1e-6), 1),
        "transients": transients,
        "timeline_csv": csv_path.name,
        "energy_chart": chart_path.name,
    }
    (out_dir / "audio_analysis.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    return result


def _render_audio_chart(
    out_path: Path,
    times: np.ndarray,
    rms_db: np.ndarray,
    hf_series: np.ndarray,
    duration_s: float,
    pauses: Sequence[Dict[str, Any]],
    transients: Sequence[Dict[str, Any]],
    cut_times: Sequence[float],
    title: str,
) -> None:
    w, h = 1480, 460
    ml, mr, mt, mb = 74, 28, 52, 54
    pw = w - ml - mr
    ph = h - mt - mb

    img = Image.new("RGB", (w, h), (16, 18, 24))
    draw = ImageDraw.Draw(img, "RGBA")
    font_sm = load_label_font(13, prefer_cjk=True)
    font_md = load_label_font(16, prefer_cjk=True)

    def x_of(t: float) -> int:
        return int(round(ml + (max(0.0, min(duration_s, t)) / max(duration_s, 1e-6)) * pw))

    db_min, db_max = -55.0, 0.0

    def y_of(db: float) -> int:
        clamped = max(db_min, min(db_max, db))
        return int(round(mt + (db_max - clamped) / (db_max - db_min) * ph))

    # 标题 & 图例
    draw.text((ml, 14), title, fill=(235, 238, 245, 255), font=font_md)
    legend = "蓝线: RMS包络(dBFS) | 红紫底带: 停顿谷 | 灰虚线: 切镜 | 橙点: 瞬态重击候选 | 青线: 高频占比(>3kHz)"
    draw.text((ml, 34), legend, fill=(165, 174, 192, 255), font=font_sm)

    # 网格与 dB 刻度
    draw.rectangle([ml, mt, ml + pw, mt + ph], fill=(22, 25, 33, 255), outline=(58, 65, 82, 255), width=1)
    for db in (-50, -40, -30, -20, -10, 0):
        y = y_of(db)
        draw.line([(ml, y), (ml + pw, y)], fill=(42, 47, 60, 255), width=1)
        draw.text((12, y - 7), f"{db:>3d} dB", fill=(140, 150, 170, 255), font=font_sm)

    # 时间刻度
    tick_step = 5 if duration_s <= 90 else (10 if duration_s <= 240 else 20)
    t_tick = 0.0
    while t_tick <= duration_s + 0.01:
        x = x_of(t_tick)
        draw.line([(x, mt), (x, mt + ph)], fill=(36, 40, 52, 255), width=1)
        draw.text((x - 16, mt + ph + 10), f"{int(t_tick)}s", fill=(165, 175, 195, 255), font=font_sm)
        t_tick += tick_step

    # 停顿谷阴影带
    for p in pauses:
        x0, x1 = x_of(p["start_s"]), max(x_of(p["start_s"]) + 2, x_of(p["end_s"]))
        draw.rectangle([x0, mt + 1, x1, mt + ph - 1], fill=(185, 58, 92, 48))

    # 切镜竖线
    for ct in cut_times:
        x = x_of(ct)
        draw.line([(x, mt), (x, mt + ph)], fill=(125, 136, 160, 95), width=1)

    # 下采样绘制 RMS 曲线与 hf_ratio 曲线（每像素取一槽，清晰利落）
    n_bins = min(pw, len(times))
    edges = np.linspace(0, len(times), n_bins + 1, dtype=int)
    rms_pts: List[Tuple[int, int]] = []
    hf_pts: List[Tuple[int, int]] = []
    for b in range(n_bins):
        i0, i1 = edges[b], max(edges[b] + 1, edges[b + 1])
        t_mid = float(times[min(len(times) - 1, (i0 + i1) // 2)])
        x = x_of(t_mid)
        rms_pts.append((x, y_of(float(rms_db[i0:i1].mean()))))
        hf_val = float(np.clip(hf_series[i0:i1].mean(), 0.0, 0.5))
        hf_y = int(round(mt + ph - (hf_val / 0.5) * (ph * 0.45)))
        hf_pts.append((x, hf_y))

    if len(hf_pts) >= 2:
        draw.line(hf_pts, fill=(48, 212, 196, 150), width=1)
    if len(rms_pts) >= 2:
        draw.line(rms_pts, fill=(72, 152, 255, 240), width=2)

    # 瞬态重击候选橙点
    for tr in transients:
        x = x_of(tr["t_s"])
        y = y_of(tr["rms_db"])
        draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 164, 52, 245), outline=(20, 14, 6, 255), width=1)

    img.save(out_path, optimize=True)


# ---------------------------------------------------------------------------
# 5. 可选转录载入与按镜头自动对齐（支持 SRT / 火山引擎 / ai-jian-koubo / Whisper / Scribe）
# ---------------------------------------------------------------------------

def _parse_srt_ts(ts: str) -> float:
    h, m, s, ms = re.split(r"[:,.]", ts.strip())
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def load_transcript_items(path: Path, unit="auto", video_seconds=None) -> List[Dict[str, Any]]:
    """读取常见时间码转录格式，返回统一的 [{start, end, text}] 列表。"""
    if not path.is_file():
        raise FileNotFoundError(f"找不到转录文件：{path}")
    text = path.read_text(encoding="utf-8-sig")

    if path.suffix.lower() == ".srt":
        items: List[Dict[str, Any]] = []
        blocks = re.split(r"\r?\n\s*\r?\n", text.strip())
        for blk in blocks:
            lines = [ln.strip() for ln in blk.splitlines() if ln.strip()]
            ts_line = next((ln for ln in lines if "-->" in ln), None)
            if not ts_line:
                continue
            m = re.search(r"(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})", ts_line)
            if not m:
                continue
            ts_idx = lines.index(ts_line)
            body = " ".join(lines[ts_idx + 1 :]).strip()
            if body:
                items.append({"start": _parse_srt_ts(m.group(1)), "end": _parse_srt_ts(m.group(2)), "text": body})
        return items

    if path.suffix.lower() == ".json":
        data = json.loads(text)
        # Case A: ai-jian-koubo subtitles_words.json (list of {text, start, end, isGap})
        if isinstance(data, list):
            numeric_ends = [
                float(w["end"])
                for w in data
                if isinstance(w, dict) and isinstance(w.get("end"), (int, float))
            ]
            # 统一按全表最大值判断单位是否为毫秒（避免前 10 秒毫秒值被误判成秒）
            ends = max(numeric_ends, default=0)
            limit = (video_seconds + 1) if video_seconds else 10000
            scale = 0.001 if unit == "ms" or (unit == "auto" and ends > limit and ends / 1000 <= limit) else 1.0
            out = []
            for w in data:
                if not isinstance(w, dict) or w.get("isGap"):
                    continue
                t = str(w.get("text") or "").strip()
                if t and "start" in w and "end" in w:
                    out.append({"start": float(w["start"]) * scale, "end": float(w["end"]) * scale, "text": t})
            return out

        if isinstance(data, dict):
            # Case B: Volcengine v3 result
            utts = (data.get("result") or {}).get("utterances") or data.get("utterances")
            if isinstance(utts, list) and utts:
                out = []
                for u in utts:
                    if not isinstance(u, dict):
                        continue
                    words = u.get("words")
                    if isinstance(words, list) and words:
                        for w in words:
                            t = str(w.get("text") or "").strip()
                            if t:
                                out.append(
                                    {
                                        "start": float(w.get("start_time", 0)) / 1000.0,
                                        "end": float(w.get("end_time", 0)) / 1000.0,
                                        "text": t,
                                    }
                                )
                    else:
                        t = str(u.get("text") or "").strip()
                        if t:
                            out.append(
                                {
                                    "start": float(u.get("start_time", 0)) / 1000.0,
                                    "end": float(u.get("end_time", 0)) / 1000.0,
                                    "text": t,
                                }
                            )
                return out

            # Case C: Whisper segments
            segs = data.get("segments")
            if isinstance(segs, list) and segs:
                return [
                    {"start": float(s["start"]), "end": float(s["end"]), "text": str(s.get("text") or "").strip()}
                    for s in segs
                    if isinstance(s, dict) and str(s.get("text") or "").strip()
                ]

            # Case D: ElevenLabs Scribe words
            words = data.get("words")
            if isinstance(words, list) and words:
                return [
                    {"start": float(w["start"]), "end": float(w["end"]), "text": str(w.get("text") or "")}
                    for w in words
                    if isinstance(w, dict) and w.get("type", "word") in ("word", "spacing") and "start" in w
                ]
    return []


def speech_in_window(items: Sequence[Dict[str, Any]], start_s: float, end_s: float) -> str:
    if not items:
        return ""
    matched: List[str] = []
    for it in items:
        mid = (it["start"] + it["end"]) / 2.0
        if start_s <= mid < end_s or (it["start"] < end_s and it["end"] > start_s and (min(it["end"], end_s) - max(it["start"], start_s)) >= 0.45 * max(0.01, it["end"] - it["start"])):
            matched.append(it["text"])
    joined = "".join(matched) if all(len(t) <= 4 for t in matched) else " ".join(matched)
    joined = re.sub(r"\s+", " ", joined).strip()
    return joined.replace("|", "｜")


# ---------------------------------------------------------------------------
# 6. Markdown 拆解骨架生成
# ---------------------------------------------------------------------------

def register_source(sources_md: Path, video_name: str, url: str, note: str) -> None:
    if not sources_md.exists():
        sources_md.write_text(
            "# 参考视频来源登记（仅作视听与动效拆解学习，不剪入成片、不再分发）\n\n"
            "| 日期 | 文件 | 来源链接 | 用途 |\n|---|---|---|---|\n",
            encoding="utf-8",
        )
    with sources_md.open("a", encoding="utf-8") as f:
        f.write(f"| {dt.date.today()} | {video_name} | {url} | {note} |\n")


SKELETON_TEMPLATE = """# 视听与动效拆解 · {name}

> **定位**：本拆解专攻「画面分层、文本质感、动效词汇与帧率、声学节奏、Remotion 组件映射」。
> 自动切点是候选。先看 [镜头索引](./shot_index.json)，用画面和声音核实每个关键动作。全文沿用首张显示帧为 0、右端不含的源帧区间。源片原始 PTS、对应工程帧见索引。
> 按“看见或听见的事 → 推断及依据 → 本期重新设计”分开写。混合音轨只能提示重音，缓动曲线和音效归因需另行验证。

---

## 一、总体量化画像（脚本自动提取）

| 维度 | 量化结果 |
|---|---|
| 原片文件 | `{file_name}`（{size_mb} MB） |
| 时长 / 画幅 / 帧率 | {dur_str} / `{w}×{h}` / `{fps} fps`（{vcodec}） |
| 切镜统计（阈值 `{thr}`，最小镜长 `{min_shot}s`） | 共 **{shot_count} 镜**；中位镜长 **{med_len}s**；最长 **{max_len}s**；平均 **{avg_len}s** |
| 全片自动取样主色调（Hex） | {palette_line} |
| 音轨与响度 | {audio_summary} |
| 停顿与瞬态节奏 | {rhythm_summary} |
| 全片联系表 | {sheet_links} |
| 声学节奏图 | {audio_chart_link} |
| 叙事与情绪结构（人工/AI 看完补充） | （开场钩子几秒落下？全片分几幕？换曲/换章在几秒？） |

### 关键声学候选点（供核对换曲与 SFX 卡点）
{audio_highlights}

---

## 二、逐镜视听拆解表

> `cuts.csv` 留存自动切点和抽样图。复核后以 `shot_index.json` 为准，按片源指纹和帧范围追溯，勿按变化后的镜号套旧笔记。
> 慢动作或无缝镜头先用 `--detail 起点 终点` 看节拍，需量帧时加 `--native` 并指向原拆解目录。10fps 抽样不能证明逐帧变化。
> 已有词条可引用名称与实际参数。新做法直接写出主体、受力、遮挡、揭示与落定过程，避免强套现有模板。

| # | 起止时间 / 帧号 | 镜长 | 代表帧 | 底色调性 / 声学提示 | 口播内容 | 画面层级（后/主/前/镜） | 动效词条与参数（推断标明） | 作用 |
|---|---|---|---|---|---|---|---|---|
{shot_rows}

---

## 三、画面系统拆解（对照 `sheet*.jpg` 与 `shots/` 填写）

- **4 层纵深结构**（后景 / 中景主体 / 前景遮挡 / 全局镜头层）：
- **画面类型图谱**（例如：开场海报巨字、真人口播+轻贴片、报刊拼贴桌面、3D 真终端微距、数据视觉锤、章节卡… 标注每类出现时机与代表镜号）：
- **色彩与情绪语义**（参考上方自动取样 Hex，明确底色有几套、每镜唯一强调色给了谁、红/绿/黄/蓝分别代表什么情绪）：
- **反“卡片病”与手机可读性**（矩形 UI 卡片占比是否 ≤15%？单屏主体占画高比例？缩到手机横屏 640×360 主字能否 0.5 秒读清？）：

---

## 四、文本与字体拆解

- **字体角色体系**（标题字 / 标签字 / 数字英文 / 代码等宽，及 Windows 本地可商用替代字体）：
- **7 维字效拆解**（字体、叠色/渐变、投影、内发光、外发光、材质纹理、装饰元素——哪些用得克制、哪些是点睛之笔）：
- **字号阶梯与画面字 vs 字幕分工**（画面字是浓缩结论还是补充信息？是否杜绝了与字幕重复复读？）：
- **字幕呈现**（字号、位置、高亮策略、有无底框/描边）：

---

## 五、声音与节奏拆解（结合 `audio_energy.png` 与 `audio_analysis.json`）

- **三层主次（人声 / 配乐 / 音效）**：
- **配乐切换规律**（几首/几种情绪？大约每隔多少秒换一次？换在哪些语义或画面转折？用什么接法：重击盖缝 / 停顿起新曲 / 低通闷住？）：
- **音效材质与疏密**（参考 `audio_analysis.json` 里的瞬态候选点：哪些动作配声、哪些故意不配？材质属于纸/墨/木/机械/电子？高频是否收敛温润 `hf_ratio < 0.08`？）：
- **人声停顿与留白**（对照停顿谷列表：停顿时配乐是否上托、画面是否做定格读字？）：

---

## 六、动效与帧率语义拆解（按可见动作命名）

- **高频入场 / 出场配方**（几帧完成、曲线类型、位移行程 px、落定后定格几帧，标明是否来自原生帧测量、抽样估计或推断）：
- **运镜与视差**（是否全局相机驱动而非图层各自乱漂？缓推/急推/甩镜各用几次？）：
- **帧率语义对比**（是否存在 3.75Hz 低频定格 / 12fps 手工机械 / 30fps 精密丝滑的节奏区分？）：
- **转场动机**（遮挡擦除 / 形状匹配 / 亮度匹配 / 硬切 / 甩镜，各自触发原因）：
- **踩字节奏**（视觉锤落点相对重音字首帧偏移约几帧？）：

---

## 七、从参考动作到本期讲法

| 原片 ID 与实测动作区间 | 观众看到的变化和因果 | 可复用的底层能力或示例 ID | 本期对象能带来的新动作 | 缩小首遍看懂的标准 |
|---|---|---|---|---|
| | | | | |

## 八、留给下一次使用

- [ ] 检查切点、动机与对应原声，标明未核实的区间。
- [ ] 记录最有用的讲法与失效场景。能复用时附示例入口、依赖、替换参数与一次变体试播。
- [ ] 新构思、可播放实验、已审原型分开记录。只有改变通用判断时才更新制作规范。
"""


def build_breakdown_markdown(
    name: str,
    meta: Dict[str, Any],
    shots: Sequence[Dict[str, Any]],
    shot_colors: Dict[int, Dict[str, Any]],
    global_palette: Sequence[Dict[str, Any]],
    audio_info: Optional[Dict[str, Any]],
    sheet_paths: Sequence[Path],
    out_dir: Path,
    threshold: float,
    min_shot_s: float,
    transcript_items: Sequence[Dict[str, Any]],
) -> str:
    fps = meta.get("fps") or 30.0
    dur = meta.get("video_duration") or meta.get("duration") or (shots[-1]["end_s"] if shots else 0.0)
    lens = [s["len_s"] for s in shots]
    med_len = f"{median(lens):.2f}" if lens else "?"
    max_len = f"{max(lens):.2f}" if lens else "?"
    avg_len = f"{(sum(lens) / len(lens)):.2f}" if lens else "?"

    palette_line = (
        " ".join(f"`{c['hex']}` ({int(round(c['ratio'] * 100))}%)" for c in global_palette)
        if global_palette
        else "（未取样）"
    )

    if audio_info:
        audio_summary = (
            f"有（{meta.get('audio_codec') or 'audio'}，{meta.get('audio_sample_rate') or '?'}Hz）｜"
            f"均值 `{audio_info['global_rms_db']} dBFS`｜峰值 `{audio_info['global_peak_db']} dBFS`｜"
            f"动态范围 `{audio_info['dynamic_range_db']} dB`｜高频占比 `hf_ratio = {audio_info['global_hf_ratio']}`（{audio_info['hf_softness_note']}）"
        )
        rhythm_summary = (
            f"检测停顿谷 **{audio_info['pause_count']} 处**（≥0.28s）｜"
            f"瞬态重击候选 **{audio_info['transient_count']} 处**（约 {audio_info['transients_per_min']} 次/分钟）"
        )
        audio_chart_link = f"![声学节奏图]({audio_info['energy_chart']})（详表：`audio_timeline.csv` / `audio_analysis.json`）"

        top_tr = sorted(audio_info["transients"], key=lambda x: -x["jump_db"])[:12]
        top_tr.sort(key=lambda x: x["t_s"])
        tr_lines = (
            "\n".join(
                f"- `{_fmt_mmss(t['t_s'])}` (f{t['frame']}): 能量突升 `+{t['jump_db']} dB`，`hf_ratio={t['hf_ratio']}` → {t['hint']}"
                for t in top_tr
            )
            if top_tr
            else "- （未检出显著瞬态重击）"
        )
        top_pauses = sorted(audio_info["pauses"], key=lambda x: -x["dur_s"])[:8]
        top_pauses.sort(key=lambda x: x["start_s"])
        pause_lines = (
            "\n".join(
                f"- `{_fmt_mmss(p['start_s'])} ~ {_fmt_mmss(p['end_s'])}`（停顿 `{p['dur_s']}s`，谷底 `{p['min_db']} dBFS`）"
                for p in top_pauses
            )
            if top_pauses
            else "- （未检出明显 ≥0.28s 静音停顿谷，可能配乐持续铺底或口播极紧凑）"
        )
        audio_highlights = f"**主要瞬态/重击候选（按突升幅度 Top 12）**：\n{tr_lines}\n\n**主要静音/换气停顿谷（Top 8）**：\n{pause_lines}"
    else:
        audio_summary = "无音轨或已跳过声学分析（拆声音需要有完整音轨的原片/录屏）"
        rhythm_summary = "—"
        audio_chart_link = "—"
        audio_highlights = "- （无音频分析数据）"

    sheet_links = " / ".join(f"[{p.name}]({p.name})" for p in sheet_paths) if sheet_paths else "—"

    transients_list = audio_info["transients"] if audio_info else []
    row_lines: List[str] = []
    for s in shots:
        s_num = s["shot"]
        t0, t1, ln = s["start_s"], s["end_s"], s["len_s"]
        f0, f1 = s["start_frame"], s["end_frame"]
        cinfo = shot_colors.get(s_num, {})
        tone_str = f"{cinfo.get('tone', '?')} `{cinfo.get('dominant_hex', '')}`" if cinfo else "?"
        hit_tr = [t for t in transients_list if t0 <= t["t_s"] < t1]
        if hit_tr:
            tr_note = "；重击 " + ", ".join(f"{t['t_s']:.2f}s" for t in hit_tr[:3])
        else:
            tr_note = ""
        spoken = speech_in_window(transcript_items, t0, t1) if transcript_items else ""
        if len(spoken) > 54:
            spoken = spoken[:53] + "…"
        row_lines.append(
            f"| {s_num:02d} | `{_fmt_mmss(t0)}–{_fmt_mmss(t1)}`<br>`[f{f0}, f{f1})` | {ln:.2f}s | ![]({s['frame_file']}) | {tone_str}{tr_note} | {spoken} | | | |"
        )

    return SKELETON_TEMPLATE.format(
        name=name,
        file_name=meta.get("file_name") or name,
        size_mb=meta.get("size_mb") or "?",
        dur_str=f"{dur:.2f} 秒（{_fmt_mmss(dur)}）" if dur else "?",
        w=meta.get("width") or "?",
        h=meta.get("height") or "?",
        fps=fps,
        vcodec=meta.get("video_codec") or "?",
        thr=threshold,
        min_shot=min_shot_s,
        shot_count=len(shots),
        med_len=med_len,
        max_len=max_len,
        avg_len=avg_len,
        palette_line=palette_line,
        audio_summary=audio_summary,
        rhythm_summary=rhythm_summary,
        sheet_links=sheet_links,
        audio_chart_link=audio_chart_link,
        audio_highlights=audio_highlights,
        shot_rows="\n".join(row_lines) if row_lines else "| 01 | | | | | | | | |",
    )


# ---------------------------------------------------------------------------
# 7. 主入口
# ---------------------------------------------------------------------------

def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video", help="参考视频文件路径（支持中文路径）")
    ap.add_argument("--out", help="输出目录，默认在视频旁建 <视频名>_breakdown/")
    ap.add_argument("--scene", type=float, default=0.25, help="场景切镜阈值，默认 0.25（一镜到底/无缝转场漏切可调低至 0.15）")
    ap.add_argument("--min-shot", type=float, default=0.35, help="最短有效镜长（秒），过滤甩镜连闪误切，默认 0.35")
    ap.add_argument("--capture-mode", choices=("settle", "start"), default="settle", help="每镜代表帧取样模式：settle=开镜短暂落定帧（默认），start=首帧")
    ap.add_argument("--sheet-fps", type=float, default=2.0, help="全片联系表抽帧率，默认 2fps")
    ap.add_argument("--max-rows", type=int, default=12, help="联系表每页最大行数（防止超长图糊掉），默认 12")
    ap.add_argument("--detail", nargs=2, type=float, metavar=("FROM", "TO"), help="仅对指定区间生成高帧率慢动作精拆联系表")
    ap.add_argument("--detail-fps", type=float, default=10.0, help="--detail 模式抽帧率，默认 10fps")
    ap.add_argument("--transcript", help="可选已有转录文件（.srt / subtitles_words.json / volcengine_v3_result.json / Whisper / Scribe JSON）")
    ap.add_argument("--no-audio", action="store_true", help="跳过声学能量与瞬态分析")
    ap.add_argument("--register-source", help="可选来源链接，登记到输出目录上级的 SOURCES.md")
    ap.add_argument("--note", default="视听与动效拆解学习，不剪入成片、不再分发", help="配合 --register-source 写入的用途说明")
    ap.add_argument("--force", action="store_true", help="兼容旧命令，重跑始终写新批次，不覆盖人工稿")
    ap.add_argument("--native", action="store_true", help="配合 --detail 导出每张源帧和索引")
    ap.add_argument("--target-fps",type=float,help="工程帧率，沿用已有索引，首次默认 30")
    ap.add_argument("--transcript-unit",choices=("auto","s","ms"),default="auto")
    args = ap.parse_args(argv)

    if args.target_fps is None:
        origin = Path(args.video).resolve()
        existing = (Path(args.out) if args.out else origin.parent / f"{origin.stem}_breakdown") / "shot_index.json"
        args.target_fps = reference_index.data(existing)["project_fps"] if existing.exists() else 30
    if (not all(map(math.isfinite,(args.scene,args.min_shot,args.target_fps,args.sheet_fps,args.detail_fps)))
            or not 0 <= args.scene <= 1 or args.min_shot < 0 or args.target_fps <= 0
            or args.sheet_fps <= 0 or args.detail_fps <= 0 or args.max_rows < 0):
        ap.error("阈值、镜长或帧率超出允许范围")
    if args.native and not args.detail:
        ap.error("--native 须指定 --detail FROM TO")
    video = Path(args.video).resolve()
    if not video.is_file():
        ap.error(f"找不到参考视频：{video}")

    out_dir = Path(args.out).resolve() if args.out else video.parent / f"{video.stem}_breakdown"
    out_dir.mkdir(parents=True, exist_ok=True)

    meta = probe_media(video)
    fps = float(meta.get("fps") or 30.0)

    # 局部 10fps 慢动作精拆快速通道
    if args.detail:
        f0, f1 = args.detail
        if f0 < 0 or f1 <= f0:
            ap.error("--detail 参数须满足 0 <= FROM < TO")
        label = "native" if args.native else f"{args.detail_fps:g}fps"
        stem = f"detail_{f0:g}-{f1:g}s_{label}"
        detail_out = out_dir / f"{stem}.jpg"
        if (out_dir / "meta.json").exists():
            prior = reference_index.data(out_dir / "meta.json")
            previous = prior.get("source_sha256") or digest(reference_index.source_path(out_dir,prior))
            if previous!=digest(video):
                ap.error("同一拆解目录不能混入另一个片源的精拆图")
        written, count = paged_sheets(
            video_path=video,
            out_path=detail_out,
            fps=None if args.native else args.detail_fps,
            target_fps=args.target_fps,
            originals=out_dir / f"frames_{stem}" if args.native else None,
            start_s=f0,
            end_s=f1,
            cols=6,
            width=360,
            max_rows=args.max_rows,
        )
        print(f"[ref_breakdown] OK 局部 {label} 精拆图（{count} 帧）：" + ", ".join(str(p) for p in written))
        return 0

    # A rerun may change every shot number. Keep the published data and all hand work together.
    published = out_dir
    sha = digest(video)
    prior = out_dir / "meta.json"
    if prior.exists():
        old = reference_index.data(prior)
        previous = old.get('source_sha256') or digest(reference_index.source_path(published,old))
        if sha != previous:
            ap.error("片源内容变化，请指定新的 --out 目录")
    clock = read_clock(video)
    dur = clock.times[-1]
    print(f"[ref_breakdown] 视频: {video.name} | {meta['width']}x{meta['height']} "
          f"标称 {fps}fps | 画面 {dur:.3f}s / {clock.count} 帧 | "
          f"{meta['size_mb']} MB | 音轨={meta['has_audio']}")
    if args.register_source:
        register_source(out_dir.parent / "SOURCES.md", video.name, args.register_source, args.note)
        print(f"[ref_breakdown] 已登记来源 -> {out_dir.parent / 'SOURCES.md'}")
    rerun = (prior.exists() or any((published/n).exists() for n in
             ("cuts.csv","shots","reviewed_cuts.csv","shot_index.json")) or any(published.glob("*.breakdown.md")))
    if rerun:
        out_dir = published / "auto_runs" / dt.datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        out_dir.mkdir(parents=True,exist_ok=False)
        print(f"[ref_breakdown] 旧报告、复核表、原切镜及缩略图已保留。新自动分析目录 {out_dir}")
    meta.update(file=relative(video,out_dir),file_base="meta.json",source_sha256=sha,
                video_duration=dur,video_frames=clock.count)
    # 1) 切镜 + 代表帧
    cut_times = detect_scene_cuts(video, threshold=args.scene, min_shot_s=args.min_shot, duration_s=dur)
    shots = extract_shot_thumbnails(
        video_path=video,
        cut_times=cut_times,
        duration_s=dur or (cut_times[-1] + 1.0),
        shots_dir=out_dir / "shots",
        capture_mode=args.capture_mode, clock=clock,
    )
    print(f"[ref_breakdown] {len(shots)} 镜，{len(shots)-1} 处候选切点（mode={args.capture_mode}）-> {out_dir / 'shots'}")
    if dur >= 12 and len(shots) < max(3, int(dur / 18)):
        print("[ref_breakdown] 提示：切点偏少（可能含大量无缝转场/一镜到底），建议对照 sheet*.jpg 按动作分拍，或用 --scene 0.15 重跑")

    cut_times = [s["start_s"] for s in shots]
    # 2) 色板与明暗极性
    global_palette, shot_colors = analyze_shot_colors(shots)
    meta["global_palette"] = global_palette
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3) 可选转录加载
    transcript_items: List[Dict[str, Any]] = []
    if args.transcript:
        transcript_items = load_transcript_items(Path(args.transcript).resolve(),args.transcript_unit,dur)
        print(f"[ref_breakdown] 已加载转录条数：{len(transcript_items)}")

    # 4) 写入 cuts.csv
    cuts_csv = out_dir / "cuts.csv"
    with cuts_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["shot", "start_s", "end_s", "len_s", "start_frame", "end_frame", "thumb_s", "tone", "dominant_hex", "frame_file", "spoken_text","thumb_frame0","source_start_pts","source_end_pts_exclusive","target_start_frame","target_end_frame_exclusive"])
        for s in shots:
            cinfo = shot_colors.get(s["shot"], {})
            spoken = speech_in_window(transcript_items, s["start_s"], s["end_s"]) if transcript_items else ""
            w.writerow(
                [
                    s["shot"],
                    f"{s['start_s']:.3f}",
                    f"{s['end_s']:.3f}",
                    f"{s['len_s']:.3f}",
                    s["start_frame"],
                    s["end_frame"],
                    f"{s['thumb_s']:.3f}",
                    cinfo.get("tone", ""),
                    cinfo.get("dominant_hex", ""),
                    s["frame_file"],
                    spoken, s["thumb_frame"], clock.pts(s["start_frame"]),clock.pts(s["end_frame"]),
                    target_frame(s["start_s"],args.target_fps),target_frame(s["end_s"],args.target_fps),
                ]
            )

    # 5) 全片联系表
    sheet_paths, frame_count = paged_sheets(
        video_path=video,
        out_path=out_dir / "sheet.jpg",
        fps=args.sheet_fps,
        start_s=0.0,
        end_s=None,
        cols=6,
        width=360,
        max_rows=args.max_rows,
        target_fps=args.target_fps,
    )
    print(f"[ref_breakdown] 全片 {args.sheet_fps:g}fps 联系表（{frame_count} 帧 -> {len(sheet_paths)} 页）：" + ", ".join(p.name for p in sheet_paths))

    # 6) 声学量化与节奏图
    audio_info: Optional[Dict[str, Any]] = None
    if meta["has_audio"] and not args.no_audio:
        audio_info = analyze_audio(video, fps=fps, out_dir=out_dir, cut_times=cut_times,
                                   clock=clock, target_fps=args.target_fps)
        if audio_info:
            print(
                f"[ref_breakdown] 声学分析完成：RMS={audio_info['global_rms_db']}dBFS, "
                f"hf_ratio={audio_info['global_hf_ratio']}, 停顿谷={audio_info['pause_count']}, "
                f"瞬态重击候选={audio_info['transient_count']} -> audio_energy.png"
            )

    # 7) 生成 .breakdown.md 骨架
    reference_index.build(out_dir, clock=clock, target_fps=args.target_fps,source=video)
    if not rerun and out_dir.parent == reference_index.LIBRARY and out_dir.name.endswith("_breakdown"):
        save_json(out_dir.parent/"reference_index.json", reference_index.catalog(out_dir.parent))
    md_path = out_dir / ("automatic.md" if rerun else f"{video.stem}.breakdown.md")
    if md_path.exists():
        print(f"[ref_breakdown] 跳过覆盖已有报告：{md_path.name}")
    else:
        md_text = build_breakdown_markdown(
            name=video.stem,
            meta=meta,
            shots=shots,
            shot_colors=shot_colors,
            global_palette=global_palette,
            audio_info=audio_info,
            sheet_paths=sheet_paths,
            out_dir=out_dir,
            threshold=args.scene,
            min_shot_s=args.min_shot,
            transcript_items=transcript_items,
        )
        with md_path.open("x", encoding="utf-8") as fp:
            fp.write(md_text)
        print(f"[ref_breakdown] OK 拆解骨架 -> {md_path}")

    print("[ref_breakdown] 先复核 shot_index.json 的切点，再按参考拆解指南检索同机制组件。")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f"[ref_breakdown] ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
