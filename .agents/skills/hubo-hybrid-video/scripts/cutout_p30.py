#!/usr/bin/env python3
r"""
P30 实体道具 / 真人摄影公用抠图、去溢色与三底 200% 查边总表脚本（跨期复用）
==========================================================================
解决三大高频翻车点：
  1. 绿幕去底（--mode green）：专为 AGY 生成的纯平绿幕（#00D830）浅色/白米/瓷器/纸张/木器道具打造；
     执行「四角自适应绿幕采样 + 主连通前景 + binary_fill_holes 防釉面穿孔 + 亚像素收边 + 广域 Despill +
     边缘半透明像素最近内色替换」，确保白米粒与瓷边 0 绿边、0 啃边、0 破洞！
  2. 人像/已有 RGBA 抠图精修去亮边（--mode defringe）：对 RMBG/GrabCut 导出的真人新闻照 PNG
     清理卷发梢残留的白墙微灰反光丝、微收硬毛刺并做边缘内色替换。
  3. 强制 P30 三底 200% 查边总表（--mode audit）：为任意目录或一组 PNG 自动生成
     「紫红 #FF00FF / 深炭 #161412 / 暖棉纸 #EFECE4」三底拼接 + 自动定位顶部/高曲率边缘的
     200% 真实轮廓特写查边表，供 read_file 肉眼终审！

用法示例：
  # 1) 绿幕道具一键精抠
  py cutout_p30.py --mode green input.jpg -o public/props/prop_ricejar.png --erode 1.2 --despill-px 14

  # 2) 人像发丝微去亮边
  py cutout_p30.py --mode defringe person_raw.png -o public/props/person_clean.png --erode 0.7

  # 3) 生成整库 P30 三底 200% 查边拼图（支持传目录或多个 PNG）
  py cutout_p30.py --mode audit public/props/ -o all_props_cutout_audit.png
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi


def _nearest_interior_rgb(rgb: np.ndarray, solid_mask: np.ndarray) -> np.ndarray:
    """Replace RGB of edge/semi-transparent pixels with nearest solid interior pixel RGB."""
    if not np.any(solid_mask) or np.all(solid_mask):
        return rgb
    _, indices = ndi.distance_transform_edt(~solid_mask, return_indices=True)
    return rgb[indices[0], indices[1]]


def matte_green_screen(
    src_path: Path,
    dst_path: Path,
    erode_px: float = 1.2,
    despill_px: int = 14,
    keep_multi: bool = False,
    pad: int = 16,
) -> Path:
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Auto-sample green backdrop color from 4 corners (handles slight AGY shade drift)
    cs = max(8, min(32, min(h, w) // 20))
    corners = np.concatenate(
        [
            arr[:cs, :cs].reshape(-1, 3),
            arr[:cs, -cs:].reshape(-1, 3),
            arr[-cs:, :cs].reshape(-1, 3),
            arr[-cs:, -cs:].reshape(-1, 3),
        ],
        axis=0,
    )
    bg_med = np.median(corners, axis=0)
    bg_r, bg_g, bg_b = float(bg_med[0]), float(bg_med[1]), float(bg_med[2])

    # Green dominance & Euclidean color distance from sampled green screen
    green_excess = g - np.maximum(r, b)
    dist_bg = np.sqrt((r - bg_r) ** 2 + (g - bg_g) ** 2 + (b - bg_b) ** 2)

    # Background seeds: clearly green-dominant pixels connected to image borders
    raw_bg = (green_excess > 22.0) & (g > 85.0) & (dist_bg < 155.0)
    # Flood-fill from outer border so any green object details INSIDE the subject stay safe
    border_seed = np.zeros((h, w), dtype=bool)
    border_seed[0, :] = True
    border_seed[-1, :] = True
    border_seed[:, 0] = True
    border_seed[:, -1] = True

    labeled_bg, _ = ndi.label(raw_bg)
    border_labels = np.unique(labeled_bg[border_seed & raw_bg])
    outer_bg = np.isin(labeled_bg, border_labels)

    fg_mask = ~outer_bg
    # Keep largest connected component(s) to eliminate floating green-screen specks
    labeled_fg, n_fg = ndi.label(fg_mask)
    if n_fg > 1:
        sizes = ndi.sum(fg_mask, labeled_fg, range(1, n_fg + 1))
        max_sz = float(np.max(sizes))
        if keep_multi:
            keep_ids = [i + 1 for i, sz in enumerate(sizes) if sz >= max(64, max_sz * 0.02)]
        else:
            keep_ids = [int(np.argmax(sizes)) + 1]
        fg_mask = np.isin(labeled_fg, keep_ids)

    # Critical P30 safeguard: fill internal holes (prevents white rice / shiny porcelain punch-through)
    fg_mask = ndi.binary_fill_holes(fg_mask)

    # Compute smooth subpixel alpha with controlled erosion + soft 1.4px anti-aliased edge
    dist_in = ndi.distance_transform_edt(fg_mask)
    soft_band = 1.4
    alpha = np.clip((dist_in - erode_px) / soft_band, 0.0, 1.0)

    # Suppress subtle residual green fringe right on the outer contour
    outer_edge_band = (dist_in > 0) & (dist_in <= max(4.0, erode_px + 3.0))
    fringe_green = np.clip((green_excess - 8.0) / 38.0, 0.0, 1.0)
    alpha = np.where(outer_edge_band & (green_excess > 18.0), alpha * (1.0 - fringe_green * 0.75), alpha)

    # Multi-pass wide Despill in border zone (critical for bright white rice / porcelain!)
    despill_band = (dist_in > 0) & (dist_in <= float(despill_px))
    out_rgb = arr.copy()
    rb_max = np.maximum(r, b)
    rb_avg = 0.5 * (r + b)
    # Stronger despill closer to edge, softer further inside
    edge_weight = np.clip(1.0 - (dist_in / max(1.0, float(despill_px))), 0.0, 1.0)
    g_despilled = np.minimum(g, rb_max + (1.0 - edge_weight) * 6.0)
    # Neutralize green tint on bright white pixels (high R & B)
    bright_neutral = (r > 155) & (b > 140) & (g > rb_max)
    g_despilled = np.where(bright_neutral, np.minimum(g_despilled, rb_avg + 3.0), g_despilled)
    out_rgb[:, :, 1] = np.where(despill_band, g_despilled, g)

    # Replace semi-transparent edge RGB with nearest opaque interior color to banish any halo
    solid_core = (alpha > 0.96) & (dist_in >= erode_px + 2.0)
    if np.any(solid_core):
        nearest_rgb = _nearest_interior_rgb(out_rgb, solid_core)
        semi = (alpha > 0.0) & (alpha < 0.92)
        blend = np.clip(1.0 - alpha, 0.0, 1.0)[..., None] * 0.85
        out_rgb = np.where(semi[..., None], out_rgb * (1.0 - blend) + nearest_rgb * blend, out_rgb)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    # Tight crop with clean transparent margin
    ys, xs = np.where(rgba[:, :, 3] > 6)
    if len(xs) > 0:
        x0 = max(0, int(xs.min()) - pad)
        y0 = max(0, int(ys.min()) - pad)
        x1 = min(w, int(xs.max()) + 1 + pad)
        y1 = min(h, int(ys.max()) + 1 + pad)
        rgba = rgba[y0:y1, x0:x1]

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(dst_path, "PNG")
    print(f"[GREEN MATTE] {src_path.name} -> {dst_path} ({rgba.shape[1]}x{rgba.shape[0]})")
    return dst_path


def defringe_rgba(
    src_path: Path,
    dst_path: Path,
    erode_px: float = 0.7,
    trim_bright_halo: bool = True,
) -> Path:
    """Clean white/gray wall speckles and bright edge halos on portrait / RMBG RGBA cutouts."""
    im = Image.open(src_path).convert("RGBA")
    arr = np.asarray(im, dtype=np.float32)
    rgb = arr[:, :, :3]
    a = arr[:, :, 3] / 255.0

    # Morphological opening on weak stray alpha wisps (< 0.45) to remove floating hair dust
    weak = a > 0.12
    cleaned_weak = ndi.binary_opening(weak, iterations=1)
    a = np.where(cleaned_weak | (a > 0.65), a, 0.0)

    # Subpixel edge erosion
    if erode_px > 0:
        dist_in = ndi.distance_transform_edt(a > 0.15)
        edge_trim = np.clip((dist_in - erode_px) / 1.2, 0.0, 1.0)
        a = np.minimum(a, edge_trim)

    # Trim bright white-wall edge halo pixels around dark hair / dark clothing
    luma = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
    solid_core = a > 0.94
    if np.any(solid_core):
        nearest_rgb = _nearest_interior_rgb(rgb, solid_core)
        nearest_luma = (
            0.2126 * nearest_rgb[:, :, 0]
            + 0.7152 * nearest_rgb[:, :, 1]
            + 0.0722 * nearest_rgb[:, :, 2]
        )
        edge_zone = (a > 0.02) & (a < 0.92)
        if trim_bright_halo:
            bright_halo = edge_zone & (luma > nearest_luma + 35.0) & (luma > 135.0)
            rgb = np.where(bright_halo[..., None], nearest_rgb, rgb)
            a = np.where(bright_halo & (a < 0.55), a * 0.45, a)
        # Mild nearest-interior RGB pull on all semi-transparent edge pixels
        rgb = np.where(edge_zone[..., None], rgb * 0.45 + nearest_rgb * 0.55, rgb)

    out = np.zeros_like(arr, dtype=np.uint8)
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(a * 255.0, 0, 255).astype(np.uint8)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out, mode="RGBA").save(dst_path, "PNG")
    print(f"[DEFRINGE] {src_path.name} -> {dst_path} ({out.shape[1]}x{out.shape[0]})")
    return dst_path


def _find_best_contour_anchor(alpha: np.ndarray) -> tuple[int, int]:
    """Pick an informative upper/outer rim contour point (hair / white rice / porcelain top)."""
    h, w = alpha.shape
    mask = alpha > 40
    eroded = ndi.binary_erosion(mask, iterations=2)
    contour = mask & (~eroded)
    ys, xs = np.where(contour)
    if len(xs) == 0:
        return w // 2, h // 4
    # Favor upper 35% of the subject where hair / rice / top rim defects most commonly hide
    y_min, y_max = int(ys.min()), int(ys.max())
    top_band = ys <= (y_min + (y_max - y_min) * 0.32)
    if np.any(top_band):
        c_xs = xs[top_band]
        c_ys = ys[top_band]
        # Pick the point near upper-right or upper-left contour shoulder
        idx = int(np.argmax(c_xs))
        return int(c_xs[idx]), int(c_ys[idx])
    return int(xs[0]), int(ys[0])


def _make_three_bg_canvas(w: int, h: int) -> Image.Image:
    """Left: Pure Magenta (#FF00FF), Center: Deep Charcoal (#161412), Right: Warm Cotton Paper (#EFECE4)."""
    bg = Image.new("RGB", (w, h), (22, 20, 18))
    dr = ImageDraw.Draw(bg)
    w1 = w // 3
    w2 = (2 * w) // 3
    dr.rectangle([0, 0, w1, h], fill=(255, 0, 255))
    dr.rectangle([w1, 0, w2, h], fill=(22, 20, 18))
    dr.rectangle([w2, 0, w, h], fill=(239, 236, 228))
    return bg


def build_p30_audit_sheet(inputs: list[Path], out_path: Path) -> Path:
    """Generate mandatory P30 3-background + 200% true-contour zoom visual audit sheet."""
    pngs: list[Path] = []
    for p in inputs:
        if p.is_dir():
            pngs.extend(sorted(p.glob("*.png")))
        elif p.exists() and p.suffix.lower() == ".png":
            pngs.append(p)
    # Exclude previous audit sheets if scanning a directory
    pngs = [p for p in pngs if "cutout_audit" not in p.name.lower()]
    if not pngs:
        raise FileNotFoundError("No PNG files found for P30 cutout audit!")

    tile_w, tile_h = 960, 560
    hdr_h = 34
    main_w = 600
    zoom_w = tile_w - main_w - 16
    zoom_h = (tile_h - hdr_h - 18) // 2

    cols = 2 if len(pngs) > 1 else 1
    rows = (len(pngs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile_w, rows * tile_h), (18, 18, 20))
    dr = ImageDraw.Draw(sheet)

    for idx, p in enumerate(pngs):
        r, c = divmod(idx, cols)
        ox, oy = c * tile_w, r * tile_h

        im = Image.open(p).convert("RGBA")
        iw, ih = im.size
        alpha = np.asarray(im)[:, :, 3]
        cx, cy = _find_best_contour_anchor(alpha)

        # Header
        dr.rectangle([ox, oy, ox + tile_w, oy + hdr_h], fill=(26, 26, 30))
        dr.text(
            (ox + 12, oy + 9),
            f"{p.name}  ({iw}x{ih})  |  3-BG + 200% Contour @ ({cx},{cy})",
            fill=(242, 226, 160),
        )

        # Left main panel: 3-background full preview
        m_h = tile_h - hdr_h - 10
        bg_main = _make_three_bg_canvas(main_w, m_h)
        scale = min((main_w - 28) / max(1, iw), (m_h - 24) / max(1, ih))
        nw, nh = max(1, int(iw * scale)), max(1, int(ih * scale))
        resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
        px = (main_w - nw) // 2
        py = (m_h - nh) // 2
        bg_main.paste(resized, (px, py), resized)
        sheet.paste(bg_main, (ox + 6, oy + hdr_h + 4))

        # Right 2 panels: 200% True-Pixel Contour Zoom (Top: Magenta+Charcoal, Bottom: Charcoal+Warm Paper)
        crop_w = max(24, zoom_w // 2)
        crop_h = max(24, zoom_h // 2)
        x0 = max(0, min(iw - crop_w, cx - crop_w // 2))
        y0 = max(0, min(ih - crop_h, cy - crop_h // 2))
        crop = im.crop((x0, y0, min(iw, x0 + crop_w), min(ih, y0 + crop_h)))
        zoom_im = crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.NEAREST)

        # Top zoom: Magenta / Charcoal split
        z1 = Image.new("RGB", (zoom_w, zoom_h), (22, 20, 18))
        ImageDraw.Draw(z1).rectangle([0, 0, zoom_w // 2, zoom_h], fill=(255, 0, 255))
        z1.paste(zoom_im, (0, 0), zoom_im)
        sheet.paste(z1, (ox + main_w + 12, oy + hdr_h + 4))

        # Bottom zoom: Charcoal / Warm Cotton Paper split
        z2 = Image.new("RGB", (zoom_w, zoom_h), (239, 236, 228))
        ImageDraw.Draw(z2).rectangle([0, 0, zoom_w // 2, zoom_h], fill=(22, 20, 18))
        z2.paste(zoom_im, (0, 0), zoom_im)
        sheet.paste(z2, (ox + main_w + 12, oy + hdr_h + 10 + zoom_h))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, "PNG")
    print(f"[P30 AUDIT SHEET] {len(pngs)} PNG(s) -> {out_path} ({sheet.width}x{sheet.height})")
    return out_path


def main() -> None:
    ap = argparse.ArgumentParser(description="P30 绿幕精抠 / 人像去边 / 三底 200% 查边表工具")
    ap.add_argument("--mode", required=True, choices=["green", "defringe", "audit"])
    ap.add_argument("inputs", nargs="+", help="输入图片或目录（audit 模式支持多个 PNG 或目录）")
    ap.add_argument("-o", "--out", required=True, help="输出 PNG 路径")
    ap.add_argument("--erode", type=float, default=None, help="边缘亚像素收边（green 默认 1.2，defringe 默认 0.7）")
    ap.add_argument("--despill-px", type=int, default=14, help="绿幕广域去溢色带宽度（像素）")
    ap.add_argument("--multi", action="store_true", help="green 模式下保留多个大连通前景岛")
    args = ap.parse_args()

    out_path = Path(args.out).resolve()
    if args.mode == "green":
        matte_green_screen(
            Path(args.inputs[0]).resolve(),
            out_path,
            erode_px=1.2 if args.erode is None else args.erode,
            despill_px=args.despill_px,
            keep_multi=args.multi,
        )
    elif args.mode == "defringe":
        defringe_rgba(
            Path(args.inputs[0]).resolve(),
            out_path,
            erode_px=0.7 if args.erode is None else args.erode,
        )
    else:
        build_p30_audit_sheet([Path(x).resolve() for x in args.inputs], out_path)


if __name__ == "__main__":
    main()
