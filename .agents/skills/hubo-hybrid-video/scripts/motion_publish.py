"""Publish muted, compact, local loops only after checking source, dimensions and frame count."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from frame_clock import save_text, digest as file_hash
from motion_catalog import (
    SITE,
    SHEET_COLUMNS,
    VIDEO_RATE,
    choose,
    data,
    dependencies,
    digest,
    encode,
    fingerprint,
    gallery_entry,
    read,
)


def probe(video, frames, *, web_mp4=False):
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_frames",
            "-show_entries",
            "stream=nb_read_frames,width,height,r_frame_rate,codec_name,pix_fmt",
            "-of",
            "json",
            str(video),
        ],
        check=True,
        capture_output=True,
    )
    v = json.loads(result.stdout)["streams"][0]
    if (
        int(v["nb_read_frames"]) != frames
        or v["r_frame_rate"] != f"{VIDEO_RATE}/1"
        or v["height"] * 16 != v["width"] * 9
    ):
        raise ValueError(f"预览时钟或画幅不一致 {video} {v}")
    if web_mp4 and (v["codec_name"], v["pix_fmt"]) != ("h264", "yuv420p"):
        raise ValueError(f"需要 H.264 4:2:0 预览 {video}")
    return [v["width"], v["height"]]


def encode_mp4(movie, target):
    """Use a seekable, SDR 4:2:0 H.264 track even for full-range Remotion JPEG renders."""
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-xerror",
            "-i",
            str(movie),
            "-map",
            "0:v:0",
            "-an",
            "-vf",
            "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p",
            "-c:v",
            "libx264",
            "-profile:v",
            "main",
            "-preset",
            "medium",
            "-crf",
            "16",
            "-color_range",
            "tv",
            "-colorspace",
            "bt709",
            "-threads",
            "3",
            "-g",
            str(VIDEO_RATE),
            "-bf",
            "0",
            "-movflags",
            "+faststart",
            str(target),
        ],
        check=True,
    )


def sheet_size(frames):
    rows = (frames + SHEET_COLUMNS - 1) // SHEET_COLUMNS
    size = (SHEET_COLUMNS * 512, rows * 288)
    if max(size) > 16383:
        raise ValueError(f"示例过长，请分段预览（当前 {frames} 帧）")
    return size


def verify_sheet(file, frames):
    meta = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,codec_name",
            "-of",
            "json",
            str(file),
        ]
    )
    stream = json.loads(meta)["streams"][0]
    if stream["codec_name"] != "webp" or (stream["width"], stream["height"]) != sheet_size(frames):
        raise ValueError(f"兼容播放帧图不完整 {file}")


def encode_sheet(movie, target, frames):
    # One ordinary image, read only if both video paths fail or the viewer opts in.
    rows = sheet_size(frames)[1] // 288
    filters = f"scale=512:288:flags=lanczos:out_range=tv,format=yuv420p,tile={SHEET_COLUMNS}x{rows}"
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-xerror",
            "-i",
            str(movie),
            "-an",
            "-filter_threads",
            "2",
            "-vf",
            filters,
            "-c:v",
            "libwebp",
            "-quality",
            "74",
            "-compression_level",
            "4",
            "-frames:v",
            "1",
            str(target),
        ],
        check=True,
    )
    verify_sheet(target, frames)


def verify_render(project, card, movie):
    key = card["id"]
    directory = project / "src/gallery"
    entry = directory / "preview.tsx"
    if read(entry) != gallery_entry(data(directory / "catalog.json")):
        raise ValueError("发布需要独立的标准示例入口")
    inputs = {"gallery/preview.tsx": file_hash(entry)}
    for rel, file in dependencies(card).items():
        installed = project / ("public" if rel.startswith("assets/") else "src") / rel
        if digest(file) != digest(installed):
            raise ValueError(f"{key} 预览项目源码与库不同步 {rel}")
        inputs[rel] = file_hash(installed)
    receipt = movie.with_suffix(".render.json")
    if not receipt.is_file():
        raise ValueError(f"{key} 缺渲染记录，请使用 --entry 重新安装，并用 motion_render.mjs 渲染")
    record = data(receipt)
    if (
        record.get("inputs") != inputs
        or record.get("video") != file_hash(movie)
        or record.get("id") != key
        or record.get("frames") != card["frames"]
        or record.get("fps") != VIDEO_RATE
    ):
        raise ValueError(f"{key} 渲染记录不匹配，请重渲染")


def publish(project, selected, input_dir=None, site=SITE):
    project = project.resolve()
    input_dir = input_dir or project / "out/motion-preview"
    media = site / "media"
    media.mkdir(parents=True, exist_ok=True)
    info = site / "previews.json"
    manifest = data(info) if info.exists() else {}
    for card in selected:
        key = card["id"]
        movie = input_dir / (key + ".mp4")
        verify_render(project, card, movie)
        size = probe(movie, card["frames"])
        with tempfile.TemporaryDirectory(dir=site) as work:
            mp4 = Path(work) / (key + ".mp4")
            sheet = Path(work) / (key + ".webp")
            encode_mp4(movie, mp4)
            if probe(mp4, card["frames"], web_mp4=True) != size:
                raise ValueError(f"{key} MP4 尺寸变化")
            encode_sheet(movie, sheet, card["frames"])
            preview = Path(work) / (key + ".webm")
            still = Path(work) / (key + ".jpg")
            subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-loglevel",
                    "error",
                    "-xerror",
                    "-i",
                    str(movie),
                    "-an",
                    "-c:v",
                    "libvpx-vp9",
                    "-crf",
                    "28",
                    "-b:v",
                    "0",
                    "-row-mt",
                    "1",
                    "-threads",
                    "3",
                    "-speed",
                    "4",
                    "-pix_fmt",
                    "yuv420p",
                    "-g",
                    "30",
                    str(preview),
                ],
                check=True,
            )
            if probe(preview, card["frames"]) != size:
                raise ValueError(f"{key} 转码后尺寸变化")
            subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-loglevel",
                    "error",
                    "-i",
                    str(movie),
                    "-vf",
                    f"select=eq(n\\,{card['poster']})",
                    "-frames:v",
                    "1",
                    "-q:v",
                    "3",
                    str(still),
                ],
                check=True,
            )
            manifest[key] = {
                "source": fingerprint(card),
                "size": size,
                "frames": card["frames"],
                "mp4": digest(mp4),
                "webp": digest(sheet),
                "webm": digest(preview),
                "jpg": digest(still),
            }
            for file in (mp4, preview, sheet, still):
                file.replace(media / file.name)
        save_text(info, encode(dict(sorted(manifest.items()))))
        print(key, card["frames"], "frames", flush=True)


def verify(selected, site=SITE, deep=False):
    manifest = data(site / "previews.json")
    if set(manifest) != {c["id"] for c in selected}:
        raise ValueError("预览清单与示例目录的 ID 不同")
    for card in selected:
        key = card["id"]
        item = manifest[key]
        if item["source"] != fingerprint(card) or item["frames"] != card["frames"]:
            raise ValueError(f"{key} 源码已变动，请更新预览")
        for ext in ("mp4", "webm", "webp", "jpg"):
            file = site / "media" / f"{key}.{ext}"
            if not file.is_file() or digest(file) != item.get(ext):
                raise ValueError(f"{file} 文件校验不通过")
        if deep:
            for ext in ("mp4", "webm"):
                movie = site / "media" / f"{key}.{ext}"
                if probe(movie, item["frames"], web_mp4=ext == "mp4") != item["size"]:
                    raise ValueError(f"{key} {ext} 画幅与清单不一致")
            verify_sheet(site / "media" / f"{key}.webp", item["frames"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, required=True)
    parser.add_argument("--input", type=Path)
    parser.add_argument("ids", nargs="*")
    args = parser.parse_args()
    publish(args.project, choose(args.ids), args.input)
