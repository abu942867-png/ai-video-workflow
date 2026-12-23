"""Decode in presentation order. A source frame, a PTS and a project frame are distinct."""

from __future__ import annotations

import bisect
import hashlib
import json
import math
import os
import tempfile
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path


def digest(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def save_text(path: Path, content: str) -> None:
    """Replace only an owned, generated file. Interrupted runs keep the previous copy."""
    data = content.encode("utf-8")
    if path.is_file() and path.read_bytes() == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, suffix=".tmp") as f:
        tmp = Path(f.name)
        f.write(data)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def save_json(path: Path, data) -> None:
    save_text(path, json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n")


def relative(path: Path, base: Path) -> str:
    try:
        return Path(os.path.relpath(path.resolve(), base.resolve())).as_posix()
    except ValueError:  # Windows, different drives
        return path.resolve().as_posix()


def target_frame(seconds: float, fps: float = 30) -> int:
    if not math.isfinite(fps) or fps <= 0:
        raise ValueError("项目帧率必须为正数")
    return math.floor(seconds * fps + 0.5 + 1e-9)


@dataclass(frozen=True)
class Stamp:
    frame0: int
    pts: int
    time_base: Fraction
    seconds: float
    duration: float

    def row(self, fps=30):
        return (
            self.frame0,
            self.pts,
            str(self.time_base),
            f"{self.seconds:.9f}",
            target_frame(self.seconds, fps),
        )


FIELDS = ("source_frame0", "pts", "time_base", "source_s", "target_frame0")


def decode(path: Path):
    """First displayed frame = 0. Preserve raw PTS including non-zero stream origins."""
    try:
        import av
    except ImportError as e:
        raise RuntimeError("视频帧核验需要 PyAV，运行 py -3.12 -m pip install av") from e
    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        stream.thread_count = 2
        first = previous = None
        for index, frame in enumerate(container.decode(stream)):
            if frame.pts is None or frame.time_base is None:
                raise ValueError(f"{path.name} f{index} 缺少显示时间戳，无法精确编号")
            t = frame.pts * frame.time_base
            if previous is not None and t <= previous:
                raise ValueError(f"{path.name} f{index} 时间戳未递增")
            if first is None:
                first = t
            length = float(getattr(frame, "duration", 0) * frame.time_base)
            if not length and previous is not None:
                length = float(t - previous)
            if not length and stream.average_rate:
                length = float(1 / stream.average_rate)
            previous = t
            yield Stamp(index, frame.pts, frame.time_base, float(t - first), length), frame


def samples(path: Path, fps: float | None, start=0.0, end=None):
    """First native frame on or after each grid time, once. None = every source frame."""
    if (fps is not None and (not math.isfinite(fps) or fps <= 0)) or not math.isfinite(start) or start < 0:
        raise ValueError("无效采样频率或起点")
    if end is not None and (not math.isfinite(end) or end <= start):
        raise ValueError("区间须为 [起点, 终点)")
    step = 0
    for stamp, frame in decode(path):
        sec = stamp.seconds
        if sec + 1e-9 < start:
            continue
        if end is not None and sec + 1e-9 >= end:
            break
        if fps is not None:
            if sec + 1e-9 < start + step / fps:
                continue
            step = math.floor((sec - start + 1e-9) * fps) + 1
        yield stamp, frame


def rgb(frame, width: int = 0):
    if not width or frame.width == width:
        return frame.to_image()
    height = max(2, round(width * frame.height / frame.width / 2) * 2)
    return frame.reformat(width=width, height=height, format="rgb24", interpolation="LANCZOS").to_image()


@dataclass
class Clock:
    times: list[float]  # includes exclusive stream end
    pts0: int
    time_base: str

    @property
    def count(self):
        return len(self.times) - 1

    def nearest(self, sec):
        j = bisect.bisect_left(self.times, sec)
        return (
            min(max(j - 1, 0), self.count)
            if j > self.count or (j and sec - self.times[j - 1] <= self.times[j] - sec)
            else j
        )

    def pts(self, frame):
        return self.pts0 + round(self.times[frame] / float(Fraction(self.time_base)))


def read_clock(path: Path, *, through: float | None = None) -> Clock:
    times = []
    first = last = None
    for stamp, _ in decode(path):
        if first is None:
            first = stamp
        last = stamp
        times.append(stamp.seconds)
        # The first frame after a requested half-open range supplies the exclusive boundary.
        if through is not None and stamp.frame0 and stamp.seconds >= through - 1e-9:
            return Clock(times, first.pts, str(first.time_base))
    if not first or not last or last.duration <= 0:
        raise ValueError(f"无法确定视频结束帧 {path}")
    return Clock(times + [last.seconds + last.duration], first.pts, str(first.time_base))
