#!/usr/bin/env python3
"""
Plan B Tool #1: Zero-Drift Sample-Locked Rough-Cut Extractor (rough_cut_zero_drift.py)
Enforces exact 1600 audio samples per video frame @ 30fps / 48kHz (0.000ms cumulative A/V drift),
zero B-frames CFR video (-bf 0 -g 15), clean tail fade-to-silence, and automated ffprobe verification.

Usage:
  # Full rough cut normalization to 0.000ms drift + 0.9s silent fade tail:
  py ".agents/skills/hubo-hybrid-video/scripts/rough_cut_zero_drift.py" \
    --src "raw_rough.mp4" --out-mp4 "public/media/rough_cut.mp4" --out-wav "public/media/master_voice.wav"

  # Exact slice extraction (e.g. Gate 2 demo):
  py ".agents/skills/hubo-hybrid-video/scripts/rough_cut_zero_drift.py" \
    --src "raw_rough.mp4" --start-sec 0 --speech-frames 506 --tail-frames 27 \
    --out-mp4 "public/media/rough_cut.mp4" --out-wav "public/media/master_voice.wav"
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path


def probe_stream(path: Path) -> dict:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-print_format", "json",
            "-show_format", "-show_streams", str(path),
        ],
        text=True,
    )
    return json.loads(out)


def main() -> None:
    t0 = time.perf_counter()
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="Source rough-cut video")
    ap.add_argument("--start-sec", type=float, default=0.0, help="Trim start offset in seconds")
    ap.add_argument(
        "--speech-frames",
        type=int,
        default=0,
        help="Exact frames of active speech @30fps (0 = auto-detect full source duration)",
    )
    ap.add_argument("--tail-frames", type=int, default=27, help="Silent fade-out tail frames @30fps (default 27 = 0.9s)")
    ap.add_argument("--out-mp4", required=True, help="Output zero-B-frame CFR rough_cut.mp4")
    ap.add_argument("--out-wav", required=True, help="Output sample-exact 48kHz stereo master_voice.wav")
    args = ap.parse_args()

    fps = 30
    sr = 48000
    samples_per_frame = sr // fps  # exact 1600 samples/frame

    src = Path(args.src)
    if args.speech_frames > 0:
        speech_frames = args.speech_frames
    else:
        info = probe_stream(src)
        dur = float(info["format"]["duration"]) - args.start_sec
        speech_frames = max(1, int(round(dur * fps)))

    total_frames = speech_frames + max(0, args.tail_frames)
    speech_sec = speech_frames / fps
    total_samples = total_frames * samples_per_frame

    out_mp4 = Path(args.out_mp4)
    out_wav = Path(args.out_wav)
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    out_wav.parent.mkdir(parents=True, exist_ok=True)

    # 1. Sample-exact 48kHz stereo WAV with 45ms micro-fade out + exact silence padding
    fade_st = max(0.0, speech_sec - 0.045)
    af = (
        f"aresample={sr}:async=0,"
        f"atrim=start={args.start_sec:.6f}:end={args.start_sec + speech_sec:.6f},"
        f"asetpts=PTS-STARTPTS,"
        f"afade=t=out:st={fade_st:.6f}:d=0.045,"
        f"apad=whole_len={total_samples},"
        f"atrim=start_sample=0:end_sample={total_samples}"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", str(src),
            "-vn", "-af", af, "-c:a", "pcm_s16le", "-ar", str(sr), "-ac", "2",
            str(out_wav),
        ],
        check=True,
    )

    # 2. Zero-B-frame 30fps CFR MP4 (fps=30 MUST precede tpad so frame count is exact!)
    vf_parts = [
        f"trim=start={args.start_sec:.6f}:end={args.start_sec + speech_sec:.6f}",
        "setpts=PTS-STARTPTS",
        f"fps={fps}",
    ]
    if args.tail_frames > 0:
        vf_parts.append(f"tpad=stop_mode=clone:stop={args.tail_frames}")
    vf = ",".join(vf_parts)

    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", str(src), "-i", str(out_wav),
            "-filter_complex", f"[0:v]{vf}[v]",
            "-map", "[v]", "-map", "1:a:0",
            "-frames:v", str(total_frames),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "16",
            "-bf", "0", "-g", "15", "-keyint_min", "15", "-sc_threshold", "0",
            "-pix_fmt", "yuv420p", "-fps_mode", "cfr",
            "-c:a", "aac", "-b:a", "256k",
            str(out_mp4),
        ],
        check=True,
    )

    # 3. Hard zero-drift verification
    pm = probe_stream(out_mp4)
    pw = probe_stream(out_wav)
    v_stream = [s for s in pm["streams"] if s["codec_type"] == "video"][0]
    w_stream = [s for s in pw["streams"] if s["codec_type"] == "audio"][0]
    v_frames = int(v_stream["nb_frames"])
    v_dur = float(v_stream["duration"])
    w_dur = float(w_stream["duration"])
    has_b = int(v_stream.get("has_b_frames", -1))
    drift_ms = abs(v_dur - w_dur) * 1000.0

    report = {
        "speech_frames": speech_frames,
        "tail_frames": args.tail_frames,
        "expected_frames": total_frames,
        "actual_video_frames": v_frames,
        "video_dur_s": round(v_dur, 6),
        "wav_dur_s": round(w_dur, 6),
        "drift_ms": round(drift_ms, 3),
        "has_b_frames": has_b,
        "elapsed_s": round(time.perf_counter() - t0, 2),
        "status": "PASS" if (v_frames == total_frames and has_b == 0 and drift_ms < 2.0) else "FAIL",
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if report["status"] != "PASS":
        sys.exit(1)


if __name__ == "__main__":
    main()
