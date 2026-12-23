"""Decode each source once to check all PTS maps and capture one frame inside every resolved shot."""

from __future__ import annotations

import csv
import math
from pathlib import Path

from frame_clock import Clock, decode, relative, rgb, target_frame


def validate_sheet(path: Path, clock: Clock, rate: float | None):
    page = 0
    cell = 0
    previous = -1
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for lineno, row in enumerate(csv.DictReader(handle), 2):
            i = int(row["source_frame0"])
            if rate is None:
                rate = float(row["target_fps"])
            if path.name.endswith("_native.frames.csv"):
                stem = path.name.removesuffix(".frames.csv")
                expected = f"f_{i + 1:05d}.jpg"
                if (
                    (previous >= 0 and previous + 1 != i)
                    or row["image"] != expected
                    or not (path.parent / f"frames_{stem}" / expected).is_file()
                ):
                    raise ValueError(f"{path}:{lineno} 原生帧缺失或编号错误")
            if (
                not previous < i < clock.count
                or int(row["pts"]) != clock.pts(i)
                or row["time_base"] != clock.time_base
                or not math.isclose(float(row["source_s"]), clock.times[i], abs_tol=1e-9, rel_tol=0)
                or float(row["target_fps"]) != rate
                or int(row["target_frame0"]) != target_frame(clock.times[i], rate)
            ):
                raise ValueError(f"{path}:{lineno} 帧时钟与片源不符")
            if int(row["page"]) == page + 1:
                page += 1
                cell = 0
            cell += 1
            if int(row["cell"]) != cell or int(row["page"]) != page:
                raise ValueError(f"{path}:{lineno} 格号或页码不连续")
            previous = i
    if not page:
        raise ValueError(f"{path} 空联系表")
    stem = path.name.removesuffix(".frames.csv")
    for n in range(1, page + 1):
        image = path.with_name(stem + ("" if page == 1 else f"_p{n:02d}") + ".jpg")
        if not image.is_file() or image.stat().st_size < 100:
            raise ValueError(f"联系表页面不存在 {image}")


def evidence(folder: Path, idx: dict, check=False):
    targets = {(s["source_frames"][0] + s["source_frames"][1] - 1) // 2: s for s in idx["shots"]}
    if len(targets) != len(idx["shots"]):
        raise ValueError("镜头缩略图的源帧重复")
    times = []
    previous = None
    dest = folder / "frames_verified" / "shots"
    if not check:
        dest.mkdir(parents=True, exist_ok=True)
    for stamp, frame in decode(folder / idx["file"]):
        times.append(stamp.seconds)
        if stamp.frame0 == 0 and (stamp.pts != idx["pts0"] or str(stamp.time_base) != idx["time_base"]):
            raise ValueError("起始时间戳或时间基已改变")
        shot = targets.get(stamp.frame0)
        if shot:
            target = dest / f"f{stamp.frame0:07d}.jpg"
            fields = {
                "thumb": relative(target, folder),
                "thumb_frame0": stamp.frame0,
                "thumb_s": round(stamp.seconds, 9),
            }
            if check:
                if not target.is_file() or any(shot.get(k) != v for k, v in fields.items()):
                    raise ValueError(f"{target} 缩略图缺失或标注不正确")
            else:
                rgb(frame, 384).save(target, quality=91)
                shot.update(fields)
        previous = stamp
    if len(times) != idx["frames"] or previous is None:
        raise ValueError("实解码帧总数不匹配")
    times.append(previous.seconds + previous.duration)
    clock = Clock(times, idx["pts0"], idx["time_base"])
    for shot in idx["shots"]:
        frames = shot["source_frames"]
        if (
            shot["pts"] != [clock.pts(i) for i in frames]
            or shot["source_s"] != [round(times[i], 9) for i in frames]
            or shot["project_frames"] != [target_frame(times[i], idx["project_fps"]) for i in frames]
        ):
            raise ValueError(f"{folder.name} 第 {shot['shot']} 镜时间轴不匹配")
    if idx.get("sheet_map"):
        base = folder / idx["sheet_map"]
        validate_sheet(base, clock, idx["project_fps"])
    # Local details may explicitly use another target rate, but must match the same PTS.
    for directory in (folder, folder / "frames_verified"):
        for path in sorted(directory.glob("detail_*.frames.csv")):
            validate_sheet(path, clock, None)
    return idx
