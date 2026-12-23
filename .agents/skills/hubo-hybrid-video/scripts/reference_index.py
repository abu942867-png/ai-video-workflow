"""Portable source, shot and timecode index. Source cuts are evidence, never editorial overrides."""

from __future__ import annotations

import argparse
import csv
import hashlib
from fractions import Fraction
import io
import json
import re
from pathlib import Path

from frame_clock import Clock, digest, read_clock, relative, save_json, save_text, target_frame

ROOT = Path(__file__).resolve().parents[4]
LIBRARY = ROOT / "参考视频拆解"


def data(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def table_digest(path):
    # Git can change line endings across checkouts. Fingerprint the UTF-8 table content.
    return hashlib.sha256(path.read_text(encoding="utf-8-sig").encode("utf-8")).hexdigest()


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def source_path(folder, meta):
    given = Path(meta["file"])
    local = folder / given
    if local.is_file():
        return local.resolve()
    # Legacy Windows absolute paths survive a workspace rename.
    candidates = [folder / "videos" / meta["file_name"], folder.parent / meta["file_name"]]
    if "横屏，参考胡波视频" in given.parts:
        candidates.insert(0, ROOT.joinpath(*given.parts[given.parts.index("横屏，参考胡波视频") + 1 :]))
    found = {path.resolve() for path in candidates if path.is_file()}
    if len(found) != 1:
        raise ValueError(f"{folder.name} 片源不存在或有多个同名文件，请核实 meta.json")
    return found.pop()


def verified_boundaries(review, count, sha):
    result = []
    end = 0
    for i, row in enumerate(review, 1):
        if row.get("source_sha256") != sha:
            raise ValueError("复核表的片源指纹不匹配，需重新核实")
        start, stop = int(row["start_frame0"]), int(row["end_frame0_exclusive"])
        if start != end or stop <= start or stop > count:
            raise ValueError(f"复核表第 {i} 镜存在重叠、缺帧或越界")
        result.append((start, stop, row.get("boundary_kind") or "reviewed", row.get("note", "")))
        end = stop
    if end != count:
        raise ValueError(f"复核范围 [0,{end}) 没有覆盖全部 {count} 帧")
    return result


def review_text(review, sha):
    text = io.StringIO(newline="")
    w = csv.writer(text, lineterminator="\n")
    w.writerow(("source_sha256", "start_frame0", "end_frame0_exclusive", "boundary_kind", "note"))
    for start, stop, kind, note in review:
        w.writerow((sha, start, stop, kind, note))
    return text.getvalue()


def read_review(folder, sha, count, override=None):
    if override is not None:
        return verified_boundaries(rows(override), count, sha)
    reviewed = folder / "reviewed_cuts.csv"
    if reviewed.exists():
        return verified_boundaries(rows(reviewed), count, sha)
    legacy = folder / "frames_all_by_shot"
    if (legacy / "shots_index.csv").exists() and (legacy / "verification.json").exists():
        check = data(legacy / "verification.json")
        if not check.get("passed") or check.get("source_sha256") != sha:
            raise ValueError("旧逐帧复核表与片源不一致，不能自动沿用")
        return verified_boundaries(
            [{**r, "source_sha256": sha} for r in rows(legacy / "shots_index.csv")], count, sha
        )
    return []


def build(
    folder: Path,
    *,
    clock: Clock | None = None,
    target_fps=30,
    review=None,
    verified_sheets=False,
    cuts=None,
    source=None,
):
    folder = folder.resolve()
    meta_path = folder / "meta.json"
    meta = data(meta_path)
    video = source.resolve() if source else source_path(folder, meta)
    sha = digest(video)
    if meta.get("source_sha256") not in (None, sha):
        raise ValueError(f"{folder.name} 源视频已变更，请为新片源单独拆解")
    clock = clock or read_clock(video)
    cut_file = cuts or folder / "cuts.csv"
    auto = rows(cut_file)
    if not auto:
        raise ValueError("自动切镜表为空")
    starts = [int(row["start_frame"]) for row in auto]
    if starts[0] or sorted(set(starts)) != starts or starts[-1] >= clock.count:
        raise ValueError(f"{folder.name} 自动切点越界或不递增")
    ends = starts[1:] + [clock.count]
    if any(int(row["end_frame"]) != stop for row, stop in zip(auto[:-1], ends[:-1], strict=True)):
        raise ValueError("自动切镜表不连续")
    if abs(int(auto[-1]["end_frame"]) - clock.count) > 1:
        raise ValueError(f"{folder.name} 末帧偏差超过 1 帧，请确认片源")
    reviewed = read_review(folder, sha, clock.count, review)
    resolved = reviewed or [(a, b, "automatic", "") for a, b in zip(starts, ends, strict=True)]
    entries = []
    for num, (a, b, kind, note) in enumerate(resolved, 1):
        hits = [j for j, (aa, bb) in enumerate(zip(starts, ends, strict=True)) if aa < b and bb > a]
        raw = auto[hits[0]]
        speech = " ".join(auto[j].get("spoken_text", "").strip() for j in hits).strip()
        ta, tb = clock.times[a], clock.times[b]
        f = raw.get("frame_file", "")
        frame = cut_file.parent / f
        exact = len(hits) == 1 and a == starts[hits[0]] and b == ends[hits[0]]
        in_range = f and ta <= float(raw.get("thumb_s") or 0) < tb
        entries.append(
            {
                "shot": num,
                "id": f"{sha[:12]}@{a}-{b}",
                "source_frames": [a, b],
                "source_s": [round(ta, 9), round(tb, 9)],
                "pts": [clock.pts(a), clock.pts(b)],
                "project_frames": [target_frame(ta, target_fps), target_frame(tb, target_fps)],
                "kind": kind,
                "original_shots": [int(auto[j]["shot"]) for j in hits],
                "note": note,
                "speech": speech if exact else "",
                "context": speech if not exact else "",
                "thumb": relative(frame, folder) if in_range and frame.is_file() else "",
                "tone": raw.get("tone", "") if in_range else "",
                "color": raw.get("dominant_hex", "") if in_range else "",
            }
        )
    meta.update(
        file=relative(video, folder),
        file_base="meta.json",
        source_sha256=sha,
        video_frames=clock.count,
        video_duration=round(clock.times[-1], 9),
    )
    index = {
        "schema": 2,
        "interval": "[start,end)",
        "source_sha256": sha,
        "file": meta["file"],
        "fps": meta["fps"],
        "project_fps": target_fps,
        "time_base": clock.time_base,
        "pts0": clock.pts0,
        "frames": clock.count,
        "source_seconds": meta["video_duration"],
        "auto_count": len(auto),
        "auto_file": relative(cut_file, folder),
        "auto_sha256": table_digest(cut_file),
        "terminal_adjustment": clock.count - int(auto[-1]["end_frame"]),
        "status": "reviewed" if reviewed else "automatic",
        "shots": entries,
    }
    for entry in entries:
        first, stop = entry["source_frames"]
        i = (first + stop - 1) // 2
        path = folder / "frames_verified" / "shots" / f"f{i:07d}.jpg"
        if path.is_file():
            entry.update(thumb=relative(path, folder), thumb_frame0=i, thumb_s=round(clock.times[i], 9))
    if verified_sheets:
        refresh_sheets(folder, video, target_fps)
    sheet_map = folder / "frames_verified/sheet.frames.csv"
    if not sheet_map.exists():
        sheet_map = cut_file.parent / "sheet.frames.csv"
    if sheet_map.exists():
        index["sheet_map"] = relative(sheet_map, folder)
    if reviewed:
        reviewed_path = folder / "reviewed_cuts.csv"
        if review or not reviewed_path.exists():
            new_review = review_text(reviewed, sha)
            if reviewed_path.exists():
                previous = reviewed_path.read_text(encoding="utf-8-sig")
                if previous != new_review:
                    backup = folder / "review_history" / f"{table_digest(reviewed_path)}.csv"
                    save_text(backup, previous)
            save_text(reviewed_path, new_review)
        index["review_sha256"] = table_digest(reviewed_path)
    save_json(meta_path, meta)
    save_json(folder / "shot_index.json", index)
    return index


def refresh_sheets(folder, video, fps):
    """Rebuild old machine contact sheets alongside their predecessors, without touching hand work."""
    from contact_sheet import paged_sheets

    output = folder / "frames_verified"
    paged_sheets(video, output / "sheet.jpg", target_fps=fps)
    jobs = set()
    for path in folder.glob("detail_*.jpg"):
        m = re.fullmatch(r"detail_(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)s_(\d+(?:\.\d+)?)fps(?:_p\d+)?", path.stem)
        if m:
            jobs.add(m.groups())
    for start, end, rate in sorted(jobs):
        paged_sheets(
            video,
            output / f"detail_{start}-{end}s_{rate}fps.jpg",
            float(rate),
            float(start),
            float(end),
            target_fps=fps,
        )


def check_index(folder, idx, *, verify_video=True):
    if verify_video and digest(folder / idx["file"]) != idx["source_sha256"]:
        raise ValueError(f"{folder.name} 视频已变化")
    meta = data(folder / "meta.json")
    if (
        meta.get("source_sha256") != idx["source_sha256"]
        or meta["file"] != idx["file"]
        or meta.get("video_frames") != idx["frames"]
    ):
        raise ValueError(f"{folder.name} 片源元数据与镜头索引不一致")
    if idx["auto_sha256"] not in (table_digest(folder / idx["auto_file"]), digest(folder / idx["auto_file"])):
        raise ValueError(f"{folder.name} 自动切点已变化")
    rev = folder / "reviewed_cuts.csv"
    review_hashes = {table_digest(rev), digest(rev)} if rev.exists() else {None}
    if idx.get("review_sha256") not in review_hashes or rev.exists() != (idx["status"] == "reviewed"):
        raise ValueError(f"{folder.name} 复核切点已变化，须重建索引")
    if rev.exists():
        reviewed = verified_boundaries(rows(rev), idx["frames"], idx["source_sha256"])
        if [(s["source_frames"], s["kind"], s["note"]) for s in idx["shots"]] != [
            ([a, b], k, n) for a, b, k, n in reviewed
        ]:
            raise ValueError(f"{folder.name} 复核表内容与索引不一致")
    end = 0
    last_s = 0
    for pos, shot in enumerate(idx["shots"], 1):
        a, b = shot["source_frames"]
        start_s, end_s = shot["source_s"]
        times = [(pts - idx["pts0"]) * float(Fraction(idx["time_base"])) for pts in shot["pts"]]
        if (
            shot["shot"] != pos
            or shot["id"] != f"{idx['source_sha256'][:12]}@{a}-{b}"
            or start_s != last_s
            or end_s <= start_s
            or any(abs(x - y) > 1e-8 for x, y in zip(times, [start_s, end_s], strict=True))
            or shot["project_frames"] != [target_frame(t, idx["project_fps"]) for t in times]
            or not a <= shot.get("thumb_frame0", a) < b
        ):
            raise ValueError(f"{folder.name} 第 {pos} 镜时间、编号或缩略图不匹配")
        last_s = end_s
        if a != end or b <= a:
            raise ValueError(f"{folder.name} 镜头区间不连续")
        end = b
    if end != idx["frames"] or last_s != idx["source_seconds"]:
        raise ValueError("镜头索引没有覆盖视频末尾")


def catalog(library):
    sources = []
    for file in sorted(library.glob("*_breakdown/shot_index.json")):
        idx = data(file)
        sources.append(
            dict(
                source=idx["source_sha256"][:12],
                name=file.parent.name.removesuffix("_breakdown"),
                index=relative(file, library),
                fps=idx["fps"],
                frames=idx["frames"],
                status=idx["status"],
                auto=idx["auto_count"],
                shots=len(idx["shots"]),
            )
        )
    return {"schema": 2, "sources": sources}


def draft_cuts(folder, current, candidate=None, output=None):
    """Export a new draft. Editing a draft never changes the active index or an older draft."""
    source = folder
    if candidate:
        source = candidate.resolve()
        if source.parent != (folder / "auto_runs").resolve():
            raise ValueError("--candidate 需指定本片 auto_runs 内的一个批次目录")
        proposed = data(source / "shot_index.json")
        check_index(source, proposed)
        if any(proposed[k] != current[k] for k in ("source_sha256", "frames", "time_base", "pts0")):
            raise ValueError("候选切镜与当前片源不同")
    else:
        proposed = current
    cuts = [(*shot["source_frames"], shot["kind"], shot["note"]) for shot in proposed["shots"]]
    text = review_text(cuts, proposed["source_sha256"])
    dest = output or source / "cuts.suggested.csv"
    if output is None:
        seq = 1
        while dest.exists():
            if dest.read_text(encoding="utf-8-sig") == text:
                return dest
            seq += 1
            dest = source / f"cuts.suggested-{seq}.csv"
    if dest.name.lower() in ("cuts.csv", "reviewed_cuts.csv") or dest.suffix.lower() != ".csv":
        raise ValueError("请使用独立的草稿 CSV 文件名")
    with dest.open("x", encoding="utf-8", newline="") as handle:
        handle.write(text)
    return dest


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path, nargs="?")
    p.add_argument("--library", type=Path, default=LIBRARY)
    p.add_argument("--all", action="store_true")
    p.add_argument("--check", action="store_true")
    p.add_argument(
        "--evidence",
        action="store_true",
        help="实解码校验全部时钟和联系表，并提取每镜独立缩略图。与 --check 合用只验不写",
    )
    p.add_argument("--draft", action="store_true", help="生成可编辑的切点建议表")
    p.add_argument("--candidate", type=Path, help="使用 auto_runs 内指定批次生成草稿，必须配合 --draft")
    p.add_argument("--review", type=Path, help="校验后导入人工复核 CSV")
    p.add_argument("--sheets", action="store_true", help="为旧片生成 PTS 联系表")
    p.add_argument("--target-fps", type=float, help="默认沿用该片的工程帧率，新建默认 30")
    p.add_argument("--shot", type=int, help="指定有效镜号，按复核表优先输出原片逐帧证据")
    p.add_argument("--output", type=Path)
    a = p.parse_args()
    extracting = a.shot is not None or a.draft
    if a.all == bool(a.folder) or (a.all and (a.review or extracting)):
        p.error("指定单个拆解目录或 --all，导入、导出与取镜仅限单个目录")
    if a.candidate and not a.draft:
        p.error("--candidate 仅与 --draft 合用")
    if a.output and not extracting:
        p.error("--output 需搭配 --shot 或 --draft")
    if sum([a.check, a.draft, a.shot is not None]) > 1 or (extracting and a.evidence):
        p.error("取镜、导出复核草稿、检查分开执行")
    if (extracting or a.check) and (a.review or a.sheets or a.target_fps is not None):
        p.error("只读取证或检查不能同时改动切点、帧率或联系表")
    library = a.library.resolve() if a.all else a.folder.resolve().parent
    dirs = sorted(f.parent for f in library.glob("*_breakdown/meta.json")) if a.all else [a.folder.resolve()]
    if not dirs:
        p.error("没有找到拆解数据")
    for folder in dirs:
        index_path = folder / "shot_index.json"
        previous = data(index_path) if index_path.exists() else {}
        fps = a.target_fps if a.target_fps is not None else previous.get("project_fps", 30)
        if previous.get("sheet_map") and previous["project_fps"] != fps and not a.sheets:
            p.error("工程帧率变化需加 --sheets 同步更新帧映射")
        if (
            a.check
            or extracting
            or (a.evidence and not (a.review or a.sheets) and a.target_fps is None and previous)
        ):
            idx = previous or data(index_path)
            check_index(folder, idx)
            if a.draft:
                print("切点草稿", draft_cuts(folder, idx, a.candidate, a.output))
                return
        else:
            idx = build(folder, target_fps=fps, review=a.review, verified_sheets=a.sheets)
        if a.evidence:
            from reference_evidence import evidence

            evidence(folder, idx, check=a.check)
            if not a.check:
                idx["auto_sha256"] = table_digest(folder / idx["auto_file"])
                if idx.get("review_sha256"):
                    idx["review_sha256"] = table_digest(folder / "reviewed_cuts.csv")
                save_json(index_path, idx)
        print(
            f"{folder.name[:22]}  {idx['fps']}fps  {idx['frames']}f  {idx['auto_count']} -> {len(idx['shots'])}  {idx['status']}",
            flush=True,
        )
        if a.shot is not None:
            from contact_sheet import paged_sheets

            if not 1 <= a.shot <= len(idx["shots"]):
                p.error("镜号超出范围")
            shot = idx["shots"][a.shot - 1]
            dest = a.output or folder / "frames_verified" / shot["id"]
            start, end = shot["source_s"]
            _, n = paged_sheets(
                folder / idx["file"],
                dest / "sheet.jpg",
                None,
                start,
                end,
                target_fps=idx["project_fps"],
                originals=dest / "originals",
            )
            if n != shot["source_frames"][1] - shot["source_frames"][0]:
                raise ValueError("逐帧取镜数量不一致")
            print(shot, dest)
    if a.all and a.check and data(library / "reference_index.json") != catalog(library):
        raise ValueError("总索引过期")
    if not a.check and a.shot is None and (a.all or library == LIBRARY):
        save_json(library / "reference_index.json", catalog(library))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError) as exc:
        raise SystemExit(f"[reference_index] {exc}") from exc
