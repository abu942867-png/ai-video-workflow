#!/usr/bin/env python3
r"""
从工作区 `参考视频拆解/` 内的 4 部胡泊标杆原片中，一键提取轻量级视觉锚点库（anchors/）：
  - 7 段 540p 低体积动态标杆 MP4（每段 5–13s，约 0.4–1.2MB），供审片子 Agent 用 read_file 直接动态 AB 对比
  - 2 张 1920×1080 六宫格高定静帧锚点总览图（hubo_anchor_grid_01_craft.jpg / hubo_anchor_grid_02_staging.jpg）

用法（PowerShell）：
  py ".agents/skills/hubo-video-reviewer/scripts/build_anchors.py"
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
REVIEWER_DIR = SCRIPT_DIR.parent
WORKSPACE_ROOT = REVIEWER_DIR.parents[2]
REF_ROOT = WORKSPACE_ROOT / "参考视频拆解"
ANCHOR_DIR = REVIEWER_DIR / "anchors"


def find_ref_video(pattern_keywords: list[str]) -> Path:
    candidates = list(REF_ROOT.glob("*.mp4"))
    for d in REF_ROOT.iterdir():
        vdir = d / "videos"
        if vdir.is_dir():
            candidates.extend(vdir.glob("*.mp4"))
    for p in candidates:
        name = p.name
        if all(k in name for k in pattern_keywords):
            return p
    raise FileNotFoundError(f"Reference video not found for keywords={pattern_keywords} under {REF_ROOT}")


def get_font(size: int = 20) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for fp in (
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\consola.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if Path(fp).exists():
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def cut_clip(src: Path, start_s: float, dur_s: float, dst: Path) -> None:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        f"{start_s:.2f}",
        "-t",
        f"{dur_s:.2f}",
        "-i",
        str(src),
        "-vf",
        "scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2",
        "-c:v",
        "libx264",
        "-crf",
        "26",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        str(dst),
    ]
    subprocess.run(cmd, check=True)


def extract_frame(src: Path, t_s: float, w: int = 640, h: int = 360) -> Image.Image:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        f"{t_s:.2f}",
        "-i",
        str(src),
        "-frames:v",
        "1",
        "-vf",
        f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
    ]
    raw = subprocess.check_output(cmd)
    return Image.frombytes("RGB", (w, h), raw[: w * h * 3])


def build_grid(panels: list[tuple[Path, float, str]], out_path: Path, title_banner: str) -> None:
    pw, ph = 640, 360
    cols, rows = 3, 2
    header_h = 56
    bar_h = 36
    canvas = Image.new("RGB", (cols * pw, header_h + rows * (ph + bar_h)), (14, 14, 18))
    draw = ImageDraw.Draw(canvas)
    f_title = get_font(24)
    f_lbl = get_font(18)

    draw.rectangle([0, 0, canvas.width, header_h], fill=(24, 22, 28))
    draw.text((22, 14), title_banner, fill=(245, 224, 172), font=f_title)

    for idx, (src, ts, label) in enumerate(panels):
        r, c = divmod(idx, cols)
        x = c * pw
        y = header_h + r * (ph + bar_h)
        im = extract_frame(src, ts, pw, ph)
        canvas.paste(im, (x, y + bar_h))
        draw.rectangle([x, y, x + pw, y + bar_h], fill=(32, 30, 36))
        draw.text((x + 12, y + 7), label, fill=(240, 240, 244), font=f_lbl)
        # Subtle divider border
        draw.rectangle([x, y, x + pw - 1, y + bar_h + ph - 1], outline=(58, 54, 64), width=1)

    canvas.save(out_path, "JPEG", quality=88)


def main() -> None:
    ANCHOR_DIR.mkdir(parents=True, exist_ok=True)

    v_anth = find_ref_video(["Anthropic", "招股书"])
    v_brain = find_ref_video(["脑子越不好"])
    v_learn = find_ref_video(["跨领域学习"])
    v_rsi = find_ref_video(["RSI"])

    clips = [
        ("anchor_01_opening_hook.mp4", v_anth, 0.0, 10.5, "开场棉纸巨数+散景飘钞+追拍 (Anthropic s001)"),
        ("anchor_02_paper_metaphor.mp4", v_brain, 334.3, 12.0, "同灰纸一镜到底拟物工作流/风琴夹 (Brain s045)"),
        ("anchor_03_3d_pillars_focus.mp4", v_anth, 33.4, 12.4, "暗黑3D阶梯三柱台180°翻转+移焦 (Anthropic s010)"),
        ("anchor_04_data_dof_focus.mp4", v_brain, 178.2, 12.8, "MIT三组对比+左倾推镜极浅景深甩虚 (Brain s028)"),
        ("anchor_05_host_tactile_props.mp4", v_brain, 311.0, 12.5, "沉稳真人口播+草稿堆vs精装书砖隐喻 (Brain s039)"),
        ("anchor_06_matchcut_climax.mp4", v_anth, 380.5, 6.4, "discover 10重材质Match-Cut+1f硬切日出 (Anthropic s055-059)"),
        ("anchor_07_rhythm_parallel.mp4", v_rsi, 200.2, 5.5, "三联亮度阶梯排比+12f散焦退入静音谷 (RSI s039-041)"),
    ]

    print("Building Hu Bo dynamic MP4 anchors...")
    for fname, src, st, dur, desc in clips:
        dst = ANCHOR_DIR / fname
        cut_clip(src, st, dur, dst)
        kb = dst.stat().st_size / 1024
        print(f"  [OK] {fname:34s} ({dur:4.1f}s, {kb:6.1f} KB) <- {desc}")

    grid1_panels = [
        (v_learn, 3.6, "A1 穿窗景深开场 · 6层物理空间 (Learn s001)"),
        (v_anth, 4.2, "A2 棉纸油墨巨数 · 真实散景飘钞 (Anthropic s001)"),
        (v_anth, 38.5, "A3 3D三柱目录 · 立体阶梯与光学虚实 (Anthropic s010)"),
        (v_anth, 195.8, "A4 真实纸扇物理吞没 · 非扁平白框 (Anthropic s029)"),
        (v_brain, 340.5, "A5 拟物牛皮纸风琴夹 · 真实材质隐喻 (Brain s045)"),
        (v_brain, 441.5, "A6 石膏脑圆盘膨胀+39% · 优雅物理隐喻 (Brain s049)"),
    ]
    g1 = ANCHOR_DIR / "hubo_anchor_grid_01_craft.jpg"
    build_grid(grid1_panels, g1, "HU BO VISUAL ANCHORS 01 — 材质质感 / 3D景深 / 导演物理隐喻标杆（AB盲审对照）")
    print(f"  [OK] {g1.name}")

    grid2_panels = [
        (v_brain, 185.5, "B1 数据对比 · 1.45x左倾推镜极浅景深甩虚 (Brain s028)"),
        (v_anth, 250.5, "B2 研报/证据 · 真实网页+屏摄扫线+反白锁句 (Anthropic s034)"),
        (v_rsi, 114.0, "B3 线索板 · 实体拍立得+图钉+细线呼吸 (RSI s018)"),
        (v_brain, 317.0, "B4 口播双肩 · 拟物草稿堆vs厚书砖 (Brain s039)"),
        (v_learn, 241.5, "B5 口播贴片 · 复古扫线方卡+高精黑白静物 (Learn s047)"),
        (v_anth, 382.1, "B6 节奏转场 · discover 10重材质Match-Cut (Anthropic s057)"),
    ]
    g2 = ANCHOR_DIR / "hubo_anchor_grid_02_staging.jpg"
    build_grid(grid2_panels, g2, "HU BO VISUAL ANCHORS 02 — 数据证据 / 口播拟物贴片 / 剪辑节奏标杆（AB盲审对照）")
    print(f"  [OK] {g2.name}")

    print("\nHu Bo visual anchor kit built successfully at:", ANCHOR_DIR)


if __name__ == "__main__":
    main()
