"""Closed, absolute frame ranges for 30 fps editorial review. No inference of approval."""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
from fractions import Fraction
from pathlib import Path

FPS = 30
Span = tuple[int, int]


def merge(spans: list[Span]) -> list[Span]:
    result: list[Span] = []
    for lo, hi in sorted(spans):
        if lo < 0 or hi < lo:
            raise ValueError(f"Invalid frame interval {lo}-{hi}")
        if result and lo <= result[-1][1] + 1:
            result[-1] = result[-1][0], max(result[-1][1], hi)
        else:
            result.append((lo, hi))
    return result


def subtract(spans: list[Span], exclude: list[Span]) -> list[Span]:
    result = merge(spans)
    for start, end in merge(exclude):
        next_spans = []
        for lo, hi in result:
            if hi < start or lo > end:
                next_spans.append((lo, hi))
                continue
            if lo < start:
                next_spans.append((lo, start - 1))
            if hi > end:
                next_spans.append((end + 1, hi))
        result = next_spans
    return result


def intersect(spans: list[Span], start: int, end: int) -> list[Span]:
    return [(max(lo, start), min(hi, end)) for lo, hi in spans if lo <= end and hi >= start]


def pad(spans: list[Span], margin: int, total: int) -> list[Span]:
    return merge([(max(0, lo - margin), min(total - 1, hi + margin)) for lo, hi in spans])


def count(spans: list[Span]) -> int:
    return sum(hi - lo + 1 for lo, hi in merge(spans))


def parse_recheck(raw: str, total: int, margin: int) -> list[Span]:
    if margin < 0:
        raise ValueError("context-frames must be nonnegative")
    spans = []
    for part in raw.split(","):
        m = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*", part)
        if not m:
            raise ValueError("Use global, inclusive frame ranges such as 1658-1720,1740-1755")
        start, end = map(int, m.groups())
        if not 0 <= start <= end < total:
            raise ValueError(f"Frame range {part} outside 0-{total-1}")
        spans.append((start, end))
    return pad(spans, margin, total)


def probe(video: Path) -> dict:
    data = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries",
        "stream=codec_type,avg_frame_rate,r_frame_rate,nb_frames,width,height,pix_fmt,color_space,"
        "color_transfer,color_primaries,color_range,channel_layout,sample_rate,channels,start_time",
        "-of", "json", str(video)
    ]))["streams"]
    v = next(stream for stream in data if stream["codec_type"] == "video")
    if Fraction(v["avg_frame_rate"]) != FPS or Fraction(v["r_frame_rate"]) != FPS:
        raise ValueError("审片包用 30fps CFR 全局帧号，请先导出相符视频。")
    frames = int(v.get("nb_frames", 0))
    if frames <= 0:
        frames = int(subprocess.check_output([
            "ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0",
            "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(video)
        ]))
    if frames <= 0:
        raise ValueError("视频没有可供审片的帧")
    return {"frames": frames, "format": [
        {k: value for k, value in stream.items() if k != "nb_frames"}
        for stream in data if stream["codec_type"] in ("video", "audio")
    ]}


def normalize_acts(acts: list[dict], total: int) -> None:
    cursor = 0
    seen = set()
    for i, act in enumerate(acts, 1):
        index = int(act.get("index", i))
        lo, hi = int(act["startFrame"]), int(act["endFrame"])
        if index < 1 or index in seen or lo != cursor or hi < lo or hi >= total:
            raise ValueError(f"幕清单不连续或编号重复，检查 Act {index} 的 {lo}-{hi} 帧")
        act.update(index=index, startFrame=lo, endFrame=hi, frameCount=hi-lo+1,
                   startSec=lo/FPS, endSec=(hi+1)/FPS)
        act.setdefault("id", f"Act{index:02d}")
        cursor = hi + 1
        seen.add(index)
    if cursor != total:
        raise ValueError(f"幕清单仅有 {cursor} 帧，实际视频为 {total} 帧")


def fingerprint(video: Path, media: dict, lo: int, hi: int) -> str:
    """Conservative reuse. Any encode or sample difference requires fresh review."""
    digest = subprocess.check_output([
        "ffmpeg", "-v", "error", "-xerror", "-ss", f"{lo/FPS:.9f}", "-i", str(video),
        "-t", f"{(hi-lo+1)/FPS:.9f}", "-map", "0:v:0", "-map", "0:a:0?",
        "-c:v", "rawvideo", "-fps_mode", "passthrough", "-c:a", "pcm_f32le",
        "-f", "streamhash", "-hash", "sha256", "-"
    ])
    if b",v,SHA256=" not in digest or (any(s["codec_type"] == "audio" for s in media["format"])
                                       and b",a,SHA256=" not in digest):
        raise ValueError("未能读取完整的视音频指纹")
    header = json.dumps([media["format"], hi-lo+1], sort_keys=True).encode()
    return hashlib.sha256(header + digest).hexdigest()


def prototype_evidence(video: Path, media: dict, passed: bool) -> dict:
    last = media["frames"] - 1
    return {
        "fps": FPS,
        "note": "看完原型且用户明确认可后，另存签核副本并填写 reviewer、decision=APPROVED、userApproved=true。"
                "嵌入时仅平移 startFrame/endFrame 到正片全局帧，保留原始指纹。多个区间可合并进 ranges。",
        "ranges": [{
            "startFrame": 0, "endFrame": last, "source": str(video), "machineClear": passed,
            "av_sha256": fingerprint(video, media, 0, last), "reviewer": "",
            "decision": "PENDING", "userApproved": False,
        }]
    }


def approved_ranges(path: Path, video: Path, media: dict, notes: list[str]) -> list[Span]:
    """A template, a stale hash or a bare act number must never grant immunity."""
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict) or data.get("fps") != FPS or not isinstance(data.get("ranges"), list):
            raise ValueError("需要含 fps=30、ranges 数组的 JSON")
    except (ValueError, OSError) as exc:
        notes.append(f"未能读取原型签核，转全审。{exc}")
        return []
    result = []
    for i, item in enumerate(data["ranges"], 1):
        try:
            lo, hi = item["startFrame"], item["endFrame"]
            if (type(lo) is not int or type(hi) is not int or not 0 <= lo <= hi < media["frames"]
                    or item.get("decision") != "APPROVED" or item.get("userApproved") is not True
                    or not isinstance(item.get("reviewer"), str) or not item["reviewer"].strip()
                    or item.get("machineClear") is not True):
                raise ValueError("未签核、机检未完成或帧区间无效")
            if item.get("av_sha256") != fingerprint(video, media, lo, hi):
                raise ValueError("视音频内容或时序不一致")
            result.append((lo, hi))
        except (KeyError, TypeError, ValueError, OSError, subprocess.CalledProcessError) as exc:
            notes.append(f"第 {i} 条签核重新送审。{exc}")
    return merge(result)


def plan(total: int, target: list[Span], clips: list[dict], reused: list[Span],
         partial: bool, notes: list[str]) -> dict:
    queued = merge([(c["startFrame"], c["endFrame"]) for c in clips])
    gaps = subtract(target, queued + reused)
    return {
        "fps": FPS, "frame_convention": "zero-based inclusive [startFrame,endFrame]",
        "scope": "PARTIAL_RECHECK" if partial else "FULL_SOURCE",
        "source_frames": total, "target_ranges": target,
        "outside_scope": subtract([(0, total-1)], target),
        "reused_approved_ranges": reused, "reused_approved_frames": count(reused),
        "pending_view_ranges": queued, "pending_view_frames": count(queued),
        "unassigned_ranges": gaps, "unassigned_frames": count(gaps),
        "planned_union_frames": count(queued + reused),
        "review_status": "PENDING_INDEPENDENT_REVIEW",
        "note": "计划并集只统计主审区间。接缝另审。送审不等于已看或通过，局部结果不代表全片。",
        "notes": notes
    }
