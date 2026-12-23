"""Pair native presentation frames. Keep the legacy overview and add gap-free event sheets."""

from __future__ import annotations

import argparse
from bisect import bisect_left
from dataclasses import dataclass
from html import escape
import json
import math
from pathlib import Path
import sys
import tempfile
from urllib.parse import quote

from PIL import Image, ImageDraw, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "hubo-hybrid-video/scripts"))
from frame_clock import Clock, decode, digest, read_clock, relative, rgb, save_json, save_text


@dataclass(frozen=True)
class Span:
    clock: Clock
    start: float
    end: float
    first: int
    stop: int

    @property
    def length(self):
        return self.end - self.start

    def at(self, t):
        return min(self.stop - 1, max(self.first, self.clock.nearest(self.start + t)))

    def progress(self):
        return [(self.clock.times[i] - self.start) / self.length for i in range(self.first, self.stop)]


def span(clock, spec=None):
    a, b = map(float, spec.split(":")) if spec else (0.0, clock.times[-1])
    if not 0 <= a < b <= clock.times[-1] + 1e-7:
        raise ValueError(f"区间越界 {spec}，片长 {clock.times[-1]:.9f} 秒")
    first = bisect_left(clock.times, a - 1e-9)
    stop = min(clock.count, bisect_left(clock.times, b - 1e-9))
    if first >= stop:
        raise ValueError(f"{spec} 内无可用显示帧")
    return Span(clock, a, b, first, stop)


def event_pairs(left, right):
    """Union of both sets of native timestamps, paired by relative event progress."""
    times = sorted(set(left.progress() + right.progress()))
    pairs = list(dict.fromkeys((left.at(f * left.length), right.at(f * right.length)) for f in times))
    for side, window in enumerate((left, right)):
        if {p[side] for p in pairs} != set(range(window.first, window.stop)):
            raise ValueError("动作帧漏采")
    return pairs


def extract(video, ids, dest, key):
    last = max(ids)
    files = {}
    for stamp, frame in decode(video):
        if stamp.frame0 in ids:
            path = dest / f"{key}{stamp.frame0:08d}.png"
            rgb(frame, 640).save(path, compress_level=1)
            files[stamp.frame0] = path
        if stamp.frame0 >= last:
            break
    if set(files) != ids:
        raise ValueError(f"{video.name} 缺帧")
    return files


def sheet(pairs, path, sources, clocks):
    w, h, g, label = 640, 360, 10, 25
    page = Image.new("RGB", (2 * w + 3 * g, (h + g + label) * len(pairs) + g), "#161a1c")
    draw = ImageDraw.Draw(page)
    evidence = []
    for row, pair in enumerate(pairs):
        entry = []
        for i, k in enumerate(pair):
            x, y = g + i * (w + g), g + row * (h + label + g)
            t = clocks[i].times[k]
            key = ("REF", "CANDIDATE")[i]
            draw.text(
                (x + 4, y + 4), f"{key}    frame {k}    {t:.6f} s    PTS {clocks[i].pts(k)}", fill="#ffd589"
            )
            with Image.open(sources[i][k]) as im:
                image = ImageOps.contain(im, (w, h), Image.Resampling.LANCZOS)
                page.paste(image, (x + (w - image.width) // 2, y + label + (h - image.height) // 2))
            entry.append({"frame0": k, "pts": clocks[i].pts(k), "seconds": round(t, 9)})
        evidence.append(entry)
    page.save(path, quality=92)
    return {"file": path.name, "pairs": evidence}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", type=Path, required=True)
    parser.add_argument("--cand", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--open-max", type=float, default=2.0)
    parser.add_argument("--open-steps", type=int, default=10)
    parser.add_argument("--match-time", action="store_true", help="按相同秒数采全景，其余情况按进度")
    parser.add_argument("--ref-range", help="参考片绝对秒范围，例 33.35:45.8")
    parser.add_argument("--cand-range", help="候选片绝对秒范围，例 0:5.9")
    parser.add_argument(
        "--event",
        action="append",
        default=[],
        metavar="A:B=C:D",
        help="动作区间按两侧原生帧并集比较。两侧均用各自视频的绝对秒，可重复传入",
    )
    parser.add_argument("--page-rows", type=int, default=6)
    args = parser.parse_args()
    if not args.name.strip() or any(c in args.name for c in '/\\:*?"<>|'):
        parser.error("--name 只填文件名前缀，不含路径")
    if (
        not 1 <= args.page_rows <= 12
        or not 1 <= args.open_steps <= 80
        or not math.isfinite(args.open_max)
        or args.open_max <= 0
    ):
        parser.error("检查分页行数（1–12）、开场采样数（1–80）与开场秒数")
    files = [args.ref.resolve(), args.cand.resolve()]
    if any(spec.count("=") != 1 for spec in args.event):
        parser.error("--event 形如 0.2:1.5=0.4:1.6")
    clocks = []
    for side, (video, bounds) in enumerate(zip(files, (args.ref_range, args.cand_range), strict=True)):
        through = None
        if bounds:
            windows = [bounds] + [e.split("=")[side] for e in args.event]
            through = max(float(w.split(":")[-1]) for w in windows)
        clocks.append(read_clock(video, through=through))
    left, right = [span(c, spec) for c, spec in zip(clocks, [args.ref_range, args.cand_range], strict=True)]
    pages = {}
    manifest = {
        "schema": 1,
        "name": args.name,
        "interval": "[start,end)",
        "overview": "time" if args.match_time else "progress",
        "events": [],
        "sources": [],
    }
    out = args.out.resolve()
    for v, window in zip(files, (left, right), strict=True):
        manifest["sources"].append(
            {
                "file": relative(v, out),
                "sha256": digest(v),
                "time_base": window.clock.time_base,
                "pts0": window.clock.pts0,
                "range": [window.start, window.end],
                "frame_range": [window.first, window.stop],
            }
        )
    shortest = min(left.length, right.length)
    opening = [min(shortest, args.open_max) * i / max(1, args.open_steps - 1) for i in range(args.open_steps)]
    pages["open_dense"] = [(left.at(t), right.at(t)) for t in opening]
    lengths = (shortest, shortest) if args.match_time else (left.length, right.length)
    overview = [(left.at(i * lengths[0] / 13), right.at(i * lengths[1] / 13)) for i in range(14)]
    pages.update(part1=overview[:7], part2=overview[7:])
    for number, spec in enumerate(args.event, 1):
        a, b = [span(clock, part) for clock, part in zip(clocks, spec.split("="), strict=True)]
        pairs = event_pairs(a, b)
        event = {
            "seconds": [[a.start, a.end], [b.start, b.end]],
            "mode": "native-progress-union",
            "frame_ranges": [[a.first, a.stop], [b.first, b.stop]],
            "rows": len(pairs),
            "pages": [],
        }
        for j in range(0, len(pairs), args.page_rows):
            name = f"event{number:02d}_p{j // args.page_rows + 1:03d}"
            event["pages"].append(name)
            pages[name] = pairs[j : j + args.page_rows]
        manifest["events"].append(event)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        sources = [
            extract(v, {p[i] for group in pages.values() for p in group}, Path(tmp), str(i))
            for i, v in enumerate(files)
        ]
        manifest["sheets"] = {
            k: sheet(p, out / f"{args.name}_AB_{k}.jpg", sources, clocks) for k, p in pages.items()
        }
    base = out / f"{args.name}_AB"
    record = base.with_name(base.name + "_frames.json")
    html = base.with_name(base.name + ".html")
    save_json(record, manifest)
    links = []
    for i, source in enumerate(manifest["sources"]):
        url = quote(source["file"], safe="/:")
        links.append(
            f'<a href="{url}#t={source["range"][0]},{source["range"][1]}">{("参考片", "候选片")[i]}</a>'
        )
    figures = "".join(
        f'<h3>{k}</h3><img loading="lazy" src="{quote(page["file"])}" alt="{k}">'
        for k, page in manifest["sheets"].items()
    )
    save_text(
        html,
        '<!doctype html><meta charset="utf-8"><title>AB · ' + escape(args.name) + "</title>"
        "<style>body{background:#161a1c;color:#fff;max-width:1310px;margin:auto;font:17px sans-serif}img{width:100%}a{color:#ffd589}</style>"
        "<h1>"
        + escape(args.name)
        + "</h1><p>左为"
        + links[0]
        + "，右为"
        + links[1]
        + "。帧号从 0 开始。开场和全程均为抽样，只有 event 页覆盖指定动作的全部原生帧。</p>"
        + figures,
    )
    print(
        json.dumps(
            {
                "name": args.name,
                "ref_dur_s": round(left.length, 6),
                "cand_dur_s": round(right.length, 6),
                **{
                    f"ab_{key}": str(out / manifest["sheets"][key]["file"])
                    for key in ("open_dense", "part1", "part2")
                },
                "html": str(html),
                "manifest": str(record),
                "event_count": len(args.event),
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as e:
        sys.exit(str(e))
