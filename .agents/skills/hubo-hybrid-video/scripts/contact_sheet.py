#!/usr/bin/env python3
"""Windows 原生联系表工具：把静帧目录或按帧率从视频抽出的帧，拼成带高对比标签的大图。

支持两种用法：
  1) 从视频抽帧（全片 2fps 概览 / 局部 10fps 慢动作精拆）：
     py scripts/contact_sheet.py --video path/to/ref.mp4 --fps 2 --out path/to/sheet.jpg
     py scripts/contact_sheet.py --video path/to/ref.mp4 --fps 10 --from 12.5 --to 18 --cols 6 --width 360 --out path/to/detail.jpg

  2) 从现有静帧目录拼图（如 Remotion Stage 4 抽检静帧或切镜 shots/）：
     py scripts/contact_sheet.py path/to/stills_dir --cols 4 --width 480 --out path/to/qa_sheet.jpg

特性：
  - 100% 原生兼容 Windows / macOS / Linux，无 bash 队列依赖，完整支持中文路径。
  - 标签自带半透明黑底胶囊，在白纸底与暗底画面上均清晰可读。
  - 支持 --max-rows 自动分页（长视频自动输出 sheet_p01.jpg, sheet_p02.jpg...），防止单图过高导致 AI 视觉模型压缩糊掉。
"""

from __future__ import annotations

import argparse
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import csv
import io

from frame_clock import FIELDS, samples, rgb, save_text
from typing import Iterable, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw, ImageFont

FFMPEG = os.environ.get("FFMPEG") or "ffmpeg"
FFPROBE = os.environ.get("FFPROBE") or "ffprobe"

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def load_label_font(
    size: int = 20,
    font_path: Optional[str] = None,
    prefer_cjk: bool = False,
) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates: List[str] = []
    if font_path:
        candidates.append(font_path)
    if os.name == "nt":
        win_fonts = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
        order = (
            ("msyhbd.ttc", "msyh.ttc", "simhei.ttf", "consolab.ttf", "arialbd.ttf")
            if prefer_cjk
            else ("consolab.ttf", "consola.ttf", "arialbd.ttf", "arial.ttf", "msyhbd.ttc", "msyh.ttc")
        )
        candidates.extend(str(win_fonts / name) for name in order)
    else:
        order = (
            [
                "/System/Library/Fonts/PingFang.ttc",
                "/System/Library/Fonts/STHeiti Medium.ttc",
                "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
                "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
                "/System/Library/Fonts/Menlo.ttc",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            ]
            if prefer_cjk
            else [
                "/System/Library/Fonts/Menlo.ttc",
                "/System/Library/Fonts/Helvetica.ttc",
                "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            ]
        )
        candidates.extend(order)
    for cand in candidates:
        if cand and Path(cand).is_file():
            try:
                return ImageFont.truetype(cand, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def probe_fps(video_path: Path) -> float:
    """获取视频源帧率，用于把时间戳换算成参考帧号。"""
    try:
        r = subprocess.run(
            [
                FFPROBE,
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=avg_frame_rate,r_frame_rate",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(video_path),
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        for line in r.stdout.splitlines():
            line = line.strip()
            if not line or line == "0/0":
                continue
            if "/" in line:
                num, den = line.split("/", 1)
                val = float(num) / float(den)
            else:
                val = float(line)
            if math.isfinite(val) and 1.0 <= val <= 240.0:
                return val
    except Exception:
        pass
    return 30.0


def extract_video_frames(
    video_path: Path,
    fps: float,
    width: int,
    start_s: float = 0.0,
    end_s: Optional[float] = None,
    src_fps: Optional[float] = None,
) -> Tuple[List[Image.Image], List[str]]:
    """Compatibility API. src_fps is only a legacy hint, never the frame identity."""
    images, labels = [], []
    for stamp, frame in samples(video_path, fps, start_s, end_s):
        images.append(rgb(frame, width))
        labels.append(_label(stamp))
    return images, labels


def _label(stamp):
    return f"{stamp.seconds:.3f}s | f{stamp.frame0}"


def _natural_sort_key(path: Path) -> List[object]:
    parts = re.split(r"(\d+)", path.name)
    return [int(p) if p.isdigit() else p.lower() for p in parts]


def load_dir_frames(stills_dir: Path, pattern: Optional[str] = None) -> Tuple[List[Image.Image], List[str]]:
    if not stills_dir.is_dir():
        raise FileNotFoundError(f"找不到静帧目录：{stills_dir}")
    if pattern:
        files = sorted(stills_dir.glob(pattern), key=_natural_sort_key)
    else:
        files = sorted(
            (p for p in stills_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS),
            key=_natural_sort_key,
        )
    images: List[Image.Image] = []
    labels: List[str] = []
    for f in files:
        with Image.open(f) as im:
            images.append(im.convert("RGB"))
        labels.append(f.stem)
    return images, labels


def render_contact_sheets(
    images: Sequence[Image.Image],
    labels: Sequence[str],
    out_path: Path,
    cols: int = 6,
    cell_width: int = 360,
    max_rows: int = 12,
    header_text: Optional[str] = None,
    font_path: Optional[str] = None,
    quality: int = 88,
) -> List[Path]:
    """将图像与标签渲染为一张或多张联系表 JPG，返回所有生成文件路径。"""
    if not images:
        raise ValueError("没有可拼接的帧，请检查输入路径或时间区间")
    if len(images) != len(labels):
        raise ValueError("图像数量与标签数量不一致")

    aspect = images[0].height / max(1, images[0].width)
    tw = max(64, int(cell_width))
    th = max(36, int(round(tw * aspect)))
    gap = 6
    pad = 8
    header_h = 38 if header_text else 0

    label_font_size = max(13, min(22, int(round(tw * 0.052))))
    has_cjk_labels = any(any("\u4e00" <= ch <= "\u9fff" for ch in lb) for lb in labels)
    font = load_label_font(label_font_size, font_path, prefer_cjk=has_cjk_labels)
    header_font = load_label_font(max(16, label_font_size + 1), font_path, prefer_cjk=True)

    per_page = cols * max_rows if max_rows > 0 else len(images)
    total_pages = max(1, math.ceil(len(images) / per_page))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    written: List[Path] = []
    resample = Image.Resampling.LANCZOS if hasattr(Image, "Resampling") else Image.LANCZOS

    for page_idx in range(total_pages):
        start_i = page_idx * per_page
        end_i = min(len(images), start_i + per_page)
        page_imgs = images[start_i:end_i]
        page_labels = labels[start_i:end_i]
        rows = math.ceil(len(page_imgs) / cols)

        sheet_w = pad * 2 + cols * tw + (cols - 1) * gap
        sheet_h = pad * 2 + header_h + rows * th + (rows - 1) * gap
        canvas = Image.new("RGB", (sheet_w, sheet_h), (24, 25, 29))
        draw = ImageDraw.Draw(canvas, "RGBA")

        if header_text:
            page_tag = f"  [{page_idx + 1}/{total_pages}]" if total_pages > 1 else ""
            title = f"{header_text}{page_tag}  ({len(page_imgs)} 帧)"
            draw.text((pad + 2, pad + 6), title, fill=(235, 236, 240, 255), font=header_font)

        for idx, (im, label) in enumerate(zip(page_imgs, page_labels)):
            r = idx // cols
            c = idx % cols
            x = pad + c * (tw + gap)
            y = pad + header_h + r * (th + gap)
            resized = im if (im.width == tw and im.height == th) else im.resize((tw, th), resample)
            canvas.paste(resized, (x, y))

            # 半透明黑底胶囊 + 亮黄标签，保证白纸底/暗底均清晰
            bbox = draw.textbbox((0, 0), label, font=font)
            text_w = bbox[2] - bbox[0]
            text_h = bbox[3] - bbox[1]
            pill_x0, pill_y0 = x + 6, y + 6
            pill_x1 = min(x + tw - 4, pill_x0 + text_w + 12)
            pill_y1 = min(y + th - 4, pill_y0 + text_h + 8)
            draw.rounded_rectangle(
                [pill_x0, pill_y0, pill_x1, pill_y1],
                radius=4,
                fill=(12, 13, 18, 205),
            )
            draw.text((pill_x0 + 6, pill_y0 + 3 - bbox[1]), label, fill=(246, 234, 62, 255), font=font)

        if total_pages == 1:
            target = out_path
        else:
            target = out_path.with_name(f"{out_path.stem}_p{page_idx + 1:02d}{out_path.suffix}")

        canvas.save(target, quality=quality, optimize=True)
        written.append(target)

    return written


def build_contact_sheet_from_video(
    video_path: Path,
    out_path: Path,
    fps: float = 2.0,
    start_s: float = 0.0,
    end_s: Optional[float] = None,
    cols: int = 6,
    width: int = 360,
    max_rows: int = 12,
    src_fps: Optional[float] = None,
    font_path: Optional[str] = None,
) -> Tuple[List[Path], int]:
    return paged_sheets(video_path, out_path, fps, start_s, end_s, cols, width, max_rows, font_path)


def paged_sheets(video_path: Path, out_path: Path, fps: float | None = 2, start_s=0.,
                 end_s=None, cols=6, width=360, max_rows=12, font_path=None,
                 target_fps=30, originals: Path | None = None):
    """Bound memory to one sheet and persist exact source / project crosswalk."""
    if cols < 1 or width < 64 or max_rows < 0:
        raise ValueError('无效的联系表尺寸')
    if originals:
        originals.mkdir(parents=True, exist_ok=True)
    span = f"{start_s:g}s-" + (f"{end_s:g}s" if end_s is not None else "end")
    rate = f"{fps:g}fps" if fps is not None else "native"
    header = f"{video_path.name} | {rate} | {span} | source f0"
    rows = io.StringIO(newline="")
    writer = csv.writer(rows, lineterminator="\n")
    writer.writerow((*FIELDS, "target_fps", "page", "cell", "image"))
    written, images, labels = [], [], []
    limit = cols * max_rows
    count = 0

    def flush(last=False):
        dest = out_path if last and not written else out_path.with_name(
            f"{out_path.stem}_p{len(written)+1:02d}{out_path.suffix}")
        written.extend(render_contact_sheets(images, labels, dest, cols=cols,
                       cell_width=width, max_rows=0, header_text=header, font_path=font_path))
        images.clear()
        labels.clear()

    for stamp, frame in samples(video_path, fps, start_s, end_s):
        if limit and len(images) == limit:
            flush()
        images.append(rgb(frame, width))
        labels.append(_label(stamp))
        name = ""
        if originals:
            name = f"f_{stamp.frame0 + 1:05d}.jpg"
            rgb(frame).save(originals / name, quality=96, subsampling=0)
        writer.writerow((*stamp.row(target_fps), target_fps, len(written)+1, len(images), name))
        count += 1
    if not images:
        raise ValueError("指定区间没有视频帧")
    flush(last=True)
    save_text(out_path.with_suffix('.frames.csv'), rows.getvalue())
    return written, count


def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", nargs="?", help="静帧目录（与 --video 二选一）")
    ap.add_argument("--video", help="待抽帧视频路径")
    ap.add_argument("--pattern", help="静帧目录通配符过滤，例如 'f*.png'")
    ap.add_argument("--fps", type=float, default=2.0, help="视频抽帧频率，默认 2fps；动作精拆建议 10fps")
    ap.add_argument("--from", dest="start_s", type=float, default=0.0, help="抽帧起始秒数，默认 0")
    ap.add_argument("--to", dest="end_s", type=float, help="抽帧结束秒数（不含）")
    ap.add_argument("--native", action="store_true", help="按原片 PTS 逐帧输出，不改帧率")
    ap.add_argument("--target-fps", type=float, default=30)
    ap.add_argument("--originals", type=Path, help="另存原尺寸单帧，文件编号为源帧号加 1")
    ap.add_argument("--cols", type=int, default=6, help="每行列数，默认 6")
    ap.add_argument("--width", type=int, default=360, help="每格宽度（像素），默认 360")
    ap.add_argument("--max-rows", type=int, default=12, help="每页最大行数（0=不分页），默认 12")
    ap.add_argument("--font", help="可选自定义字体文件路径")
    ap.add_argument("--out", help="输出路径，默认输出到输入同目录 sheet.jpg")
    args = ap.parse_args(argv)

    if bool(args.video) == bool(args.dir):
        ap.error("必须指定静帧目录或 --video，且不能同时指定")
    if args.fps <= 0 or args.cols < 1 or args.width < 64 or args.start_s < 0:
        ap.error("参数范围非法：fps>0, cols>=1, width>=64, from>=0")
    if args.end_s is not None and args.end_s <= args.start_s:
        ap.error("--to 必须大于 --from")

    if args.video:
        video = Path(args.video).resolve()
        out = Path(args.out).resolve() if args.out else video.parent / "sheet.jpg"
        written, count = paged_sheets(
            video_path=video, target_fps=args.target_fps, originals=args.originals,
            out_path=out,
            fps=None if args.native else args.fps,
            start_s=args.start_s,
            end_s=args.end_s,
            cols=args.cols,
            width=args.width,
            max_rows=args.max_rows,
            font_path=args.font,
        )
    else:
        stills_dir = Path(args.dir).resolve()
        out = Path(args.out).resolve() if args.out else stills_dir / "sheet.jpg"
        images, labels = load_dir_frames(stills_dir, pattern=args.pattern)
        count = len(images)
        written = render_contact_sheets(
            images=images,
            labels=labels,
            out_path=out,
            cols=args.cols,
            cell_width=args.width,
            max_rows=args.max_rows,
            header_text=f"{stills_dir.name} | Stills QA",
            font_path=args.font,
        )

    for p in written:
        with Image.open(p) as im:
            print(f"[contact_sheet] OK {p} ({im.width}x{im.height})")
    print(f"[contact_sheet] 共 {count} 帧 -> {len(written)} 页")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f"[contact_sheet] ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
