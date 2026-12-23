#!/usr/bin/env python3
r"""
Stage 1/2 粗剪拼接切点扫描器（Anti-Twitch A-roll Planner）

用途：
  用低内存流式 30fps 帧差（<2MB RAM，~4 秒扫完全片）精准标出 rough_cut.mp4 中的
  每一处粗剪拼接跳切点，并自动汇总所有「100% 连续无切点的安全单镜露脸区间」。
  在 Stage 2 写分镜前运行本脚本，可从根源杜绝成片露脸段人物头部/表情抽搐！

用法示例（PowerShell）：
  py ".agents/skills/hubo-hybrid-video/scripts/detect_aroll_cuts.py" `
    ".\本期目录\remotion工程\public\media\rough_cut.mp4" `
    --min-clean 3.0 `
    --out ".\本期目录\03_分镜规范与参考\aroll_cut_map.json"
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np

from production_data import CUT_MARGIN_SEC


def ffprobe_fps(video_path: Path) -> float:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=r_frame_rate",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(video_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    if "/" in out:
        num, den = out.split("/", 1)
        return float(num) / max(float(den), 1.0)
    return float(out)


def detect_splice_cuts(
    video_path: Path,
    min_abs_diff: float = 4.2,
    min_ratio: float = 3.0,
    min_clean_sec: float = 3.0,
) -> dict[str, Any]:
    fps = ffprobe_fps(video_path)
    w, h = 240, 135
    fbytes = w * h * 3
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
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
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    assert proc.stdout is not None
    prev = None
    diffs: list[float] = []
    # Center person ROI: y 13%..87%, x 23%..77%
    y0, y1 = int(h * 0.13), int(h * 0.87)
    x0, x1 = int(w * 0.23), int(w * 0.77)

    while True:
        buf = proc.stdout.read(fbytes)
        if len(buf) < fbytes:
            break
        cur = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3)[y0:y1, x0:x1, :].astype(np.int16)
        if prev is not None:
            diffs.append(float(np.abs(cur - prev).mean()))
        prev = cur
    if proc.wait():
        raise subprocess.CalledProcessError(proc.returncode, cmd)
    if not diffs:
        raise ValueError("Need at least two decoded frames for splice detection")

    arr_d = np.array(diffs, dtype=np.float32)
    n_frames = len(arr_d) + 1
    duration_s = n_frames / max(fps, 1.0)

    cuts: list[dict[str, Any]] = []
    for i in range(len(arr_d)):
        lo, hi = max(0, i - 12), min(len(arr_d), i + 13)
        med = float(np.median(arr_d[lo:hi]))
        if arr_d[i] > max(min_abs_diff, med * min_ratio):
            frame_idx = i + 1
            if not cuts or frame_idx - cuts[-1]["frame"] > 4:
                cuts.append(
                    {
                        "frame": frame_idx,
                        "sec": round(frame_idx / fps, 3),
                        "diff": round(float(arr_d[i]), 2),
                        "local_med": round(med, 2),
                    }
                )

    # Build clean 100% uncut single-take intervals
    boundaries = [0.0] + [c["sec"] for c in cuts] + [round(duration_s, 3)]
    clean_takes: list[dict[str, Any]] = []
    for i in range(len(boundaries) - 1):
        a, b = boundaries[i], boundaries[i + 1]
        # Safe usable inner span leaves 0.10s pad from adjacent splice cut
        safe_a = round(a + (CUT_MARGIN_SEC if i > 0 else 0.0), 2)
        safe_b = round(b - (CUT_MARGIN_SEC if i < len(boundaries) - 2 else 0.0), 2)
        dur = round(safe_b - safe_a, 2)
        if dur >= min_clean_sec:
            clean_takes.append(
                {
                    "start_sec": safe_a,
                    "end_sec": safe_b,
                    "duration_sec": dur,
                    "start_frame": int(round(safe_a * fps)),
                    "end_frame": int(round(safe_b * fps)),
                }
            )

    return {
        "video": str(video_path),
        "fps": round(fps, 3),
        "total_frames": n_frames,
        "duration_sec": round(duration_s, 3),
        "cut_count": len(cuts),
        "cuts": cuts,
        "clean_single_takes": clean_takes,
        "clean_takes_total_sec": round(sum(t["duration_sec"] for t in clean_takes), 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="扫描 rough_cut.mp4 全部粗剪拼接切点与安全单镜露脸区间")
    parser.add_argument("video", help="rough_cut.mp4 路径")
    parser.add_argument("--min-clean", type=float, default=3.0, help="安全连续单镜最小时长秒数（默认 3.0s）")
    parser.add_argument("--out", default=None, help="可选输出 JSON 路径")
    args = parser.parse_args()

    vp = Path(args.video).resolve()
    if not vp.exists():
        print(f"[ERROR] Video not found: {vp}", file=sys.stderr)
        sys.exit(2)

    data = detect_splice_cuts(vp, min_clean_sec=args.min_clean)
    if args.out:
        out_p = Path(args.out).resolve()
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=" * 72)
    print(f"A-ROLL SPLICE CUT MAP: {vp.name} ({data['duration_sec']:.2f}s @ {data['fps']:.0f}fps)")
    print(f"Detected rough-cut splice cuts: {data['cut_count']}")
    print(
        f"Clean 100% uncut single-take windows (>= {args.min_clean:.1f}s): "
        f"{len(data['clean_single_takes'])} windows, total {data['clean_takes_total_sec']:.1f}s "
        f"({data['clean_takes_total_sec']/max(data['duration_sec'],1)*100:.1f}%)"
    )
    print("-" * 72)
    print("SAFE UNCUT SINGLE-TAKE WINDOWS (Prefer these for full-screen LiveHost!):")
    for t in data["clean_single_takes"]:
        print(
            f"  [{t['start_sec']:6.2f}s - {t['end_sec']:6.2f}s]  "
            f"dur={t['duration_sec']:5.2f}s  (f{t['start_frame']:4d} - f{t['end_frame']:4d})"
        )
    print("-" * 72)
    print("ALL SPLICE CUT TIMESTAMPS (MUST cover with B-roll OR >=12% intentional focal punch-in!):")
    row = []
    for c in data["cuts"]:
        row.append(f"{c['sec']:6.2f}s")
        if len(row) == 8:
            print("  " + " | ".join(row))
            row = []
    if row:
        print("  " + " | ".join(row))
    if args.out:
        print("-" * 72)
        print(f"Saved JSON: {Path(args.out).resolve()}")
    print("=" * 72)


if __name__ == "__main__":
    main()
