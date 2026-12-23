#!/usr/bin/env python3
"""Cross-platform environment & package integrity checker for the Horizontal Video Workflow Kit v3.2."""
from __future__ import annotations

import argparse
import importlib.util
from importlib.metadata import PackageNotFoundError, version
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SKILLS_DIR = ROOT / ".agents" / "skills"
GLOBAL_DOCS = ROOT / "00_全局制作规范与Skill库"
SYNC_SCRIPT = SKILLS_DIR / "hubo-hybrid-video" / "scripts" / "sync_global_docs.py"

REQUIRED_SKILLS = ("hubo-hybrid-video", "hubo-video-reviewer", "preference-distiller")

CORE_PY_MODULES = [
    ("PIL", "pillow", "图像裁切、抠图与审片拼图"),
    ("numpy", "numpy", "数值计算与声学/图像分析"),
    ("scipy", "scipy", "信号处理与边缘滤波"),
    ("av", "av", "PyAV 精确视频帧解码与时间戳核验"),
]

OPTIONAL_PY_MODULES = [
    ("soundfile", "soundfile", "Stage 5 离线程序化音效 WAV 导出"),
    ("mido", "mido", "Stage 5 程序化 MIDI 编曲"),
    ("pedalboard", "pedalboard", "Stage 5 音频效果器/限幅器渲染"),
    ("matplotlib", "matplotlib", "Stage 5 程序化音效波形/频谱图绘制"),
    ("curl_cffi", "curl-cffi", "Stage 5 Mixkit 等音效站点抓取"),
    ("playwright", "playwright", "动效浏览器自动化冒烟测试"),
]

OPTIONAL_ENV_KEYS = [
    ("VOLCENGINE_API_KEY", "仅供云端转录。本地 JSON 对齐不需要，未向服务商验证"),
]


def installed_core(module, package):
    lines = (ROOT / "requirements.txt").read_text(encoding="utf-8-sig").splitlines()
    minimum = next(line.split(">=")[1].strip() for line in lines if line.startswith(package + ">="))
    try:
        actual = version(package)
        numbers = tuple(map(int, re.match(r"\d+(?:\.\d+)*", actual).group().split(".")))
        ok = importlib.util.find_spec(module) is not None and numbers >= tuple(map(int, minimum.split(".")))
        return ok, f"{actual} (需要 >= {minimum})"
    except PackageNotFoundError:
        return False, f"未安装 (需要 >= {minimum})"


def run_version(cmd: list[str]) -> tuple[bool, str]:
    exe = shutil.which(cmd[0])
    if not exe:
        return False, "未安装或未加入 PATH"
    try:
        proc = subprocess.run([exe, *cmd[1:]], capture_output=True, text=True, errors="replace", timeout=8, check=False)
        out = (proc.stdout or proc.stderr or "").strip().splitlines()
        first = out[0].strip() if out else "已安装"
        return proc.returncode == 0, first
    except Exception as exc:
        return False, f"执行失败: {exc}"


def parse_major(version_text: str) -> int | None:
    m = re.search(r"(\d+)\.\d+", version_text)
    return int(m.group(1)) if m else None


def load_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and v:
            values[k] = v
    return values


def main() -> int:
    parser = argparse.ArgumentParser(description="检查 Python >= 3.11、Node >= 20、FFmpeg、核心依赖和工作流文件")
    parser.add_argument("--json", action="store_true", help="输出 JSON 格式报告（便于 AI 解析）")
    parser.add_argument("--skip-docs", action="store_true", help="跳过 sync_global_docs.py --check 文档链接校验")
    args = parser.parse_args()

    system = platform.system()
    report: dict[str, object] = {
        "platform": system,
        "workspace": str(ROOT),
        "cli": {},
        "python_core": {},
        "python_optional": {},
        "env_keys": {},
        "package_integrity": {},
        "ready_for_core": True,
    }

    # 1. CLI tools
    py_ver = f"Python {sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    py_ok = sys.version_info >= (3, 11)
    node_ok, node_ver = run_version(["node", "-v"])
    node_major = parse_major(node_ver) if node_ok else None
    npm_cmd = "npm.cmd" if system == "Windows" else "npm"
    npm_ok, npm_ver = run_version([npm_cmd, "-v"])
    ffmpeg_ok, ffmpeg_ver = run_version(["ffmpeg", "-version"])
    ffprobe_ok, ffprobe_ver = run_version(["ffprobe", "-version"])

    cli_items = {
        "python": {"ok": py_ok, "detail": py_ver, "required": True},
        "node": {
            "ok": node_ok and (node_major is not None and node_major >= 20),
            "detail": node_ver,
            "required": True,
        },
        "npm": {"ok": npm_ok, "detail": npm_ver, "required": True},
        "ffmpeg": {"ok": ffmpeg_ok, "detail": ffmpeg_ver, "required": True},
        "ffprobe": {"ok": ffprobe_ok, "detail": ffprobe_ver, "required": True},
    }
    report["cli"] = cli_items

    # 2. Python packages
    core_missing = []
    for mod, pkg, desc in CORE_PY_MODULES:
        ok, detail = installed_core(mod, pkg)
        report["python_core"][pkg] = {"ok": ok, "desc": f"{detail} · {desc}"}
        if not ok:
            core_missing.append(pkg)

    opt_missing = []
    for mod, pkg, desc in OPTIONAL_PY_MODULES:
        ok = importlib.util.find_spec(mod) is not None
        report["python_optional"][pkg] = {"ok": ok, "desc": desc}
        if not ok:
            opt_missing.append(pkg)

    # 3. Optional API keys (env + root .env + ai-jian-koubo/.env)
    merged_env = {}
    merged_env.update(load_dotenv(SKILLS_DIR / "ai-jian-koubo" / ".env"))
    merged_env.update(load_dotenv(SKILLS_DIR / "hubo-hybrid-video" / ".env"))
    merged_env.update(load_dotenv(ROOT / ".env"))
    for key, desc in OPTIONAL_ENV_KEYS:
        present = bool(os.environ.get(key) or merged_env.get(key))
        report["env_keys"][key] = {"configured": present, "desc": desc}

    # 4. Package integrity
    skill_dirs = sorted(p.name for p in SKILLS_DIR.iterdir() if (p / "SKILL.md").is_file()) if SKILLS_DIR.is_dir() else []
    viewer_html = GLOBAL_DOCS / "06_动效浏览器" / "index.html"
    anchors_dir = SKILLS_DIR / "hubo-video-reviewer" / "anchors"
    anchor_mp4s = list(anchors_dir.glob("anchor_*.mp4")) if anchors_dir.is_dir() else []

    missing = [name for name in REQUIRED_SKILLS if name not in skill_dirs]
    docs_ok = args.skip_docs
    docs_detail = "已跳过" if args.skip_docs else "缺少 sync_global_docs.py"
    if not args.skip_docs and SYNC_SCRIPT.is_file():
        proc = subprocess.run(
            [sys.executable, "-B", str(SYNC_SCRIPT), "--check"],
            cwd=str(ROOT),
            capture_output=True,
            text=True, encoding="utf-8", errors="replace", env={**os.environ, "PYTHONUTF8":"1"},
            check=False,
        )
        docs_ok = proc.returncode == 0
        summary_lines = [ln.strip() for ln in (proc.stdout + "\n" + proc.stderr).splitlines() if ln.strip()]
        docs_detail = " ".join(summary_lines[-2:] if docs_ok else summary_lines[-6:]) or "无检查输出"

    integrity = {
        "skills_count": len(skill_dirs),
        "skills_ok": not missing,
        "missing_core_skills": missing,
        "docs_checked": not args.skip_docs,
        "viewer_html": viewer_html.is_file(),
        "review_anchors_mp4": len(anchor_mp4s),
        "docs_sync_ok": docs_ok,
        "docs_sync_detail": docs_detail,
    }
    report["package_integrity"] = integrity

    ready = (
        all(v["ok"] for v in cli_items.values())
        and not core_missing
        and integrity["skills_ok"]
        and integrity["viewer_html"]
        and docs_ok
    )
    report["ready_for_core"] = ready

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if ready else 1

    print("=" * 64)
    print(" 横屏视频制作工作流分享包 v3.2 · 环境与完整性自检")
    print("=" * 64)
    print(f"当前目录: {ROOT}")
    print(f"操作系统: {system}\n")

    print("[1/4] 制作工具（Python >= 3.11，Node >= 20）")
    for name, info in cli_items.items():
        tag = "OK  " if info["ok"] else "MISS"
        print(f"  [{tag}] {name:<8} {info['detail']}")

    print("\n[2/4] 核心 Python 依赖（必装）")
    for pkg, info in report["python_core"].items():
        tag = "OK  " if info["ok"] else "MISS"
        print(f"  [{tag}] {pkg:<12} {info['desc']}")

    print("\n[3/4] 进阶可选依赖与 API Key（不装也能跑核心制作）")
    for pkg, info in report["python_optional"].items():
        tag = "OK  " if info["ok"] else "OPT "
        print(f"  [{tag}] {pkg:<12} {info['desc']}")
    for key, info in report["env_keys"].items():
        tag = "SET " if info["configured"] else "OPT "
        print(f"  [{tag}] {key:<18} {info['desc']}")

    print("\n[4/4] 分享包完整性")
    print(f"  [{'OK  ' if integrity['skills_ok'] else 'MISS'}] 本地技能 {integrity['skills_count']} 个，缺少核心技能 {missing or '无'}")
    print(f"  [{'OK  ' if integrity['viewer_html'] else 'MISS'}] 动效浏览器: 00_全局制作规范与Skill库/06_动效浏览器/index.html")
    print(f"  [OPT ] 自备审片参考 {len(anchor_mp4s)} 段。扩展安装情况见 python install_skills.py --list")
    print(f"  [{'SKIP' if args.skip_docs else 'OK  ' if docs_ok else 'MISS'}] 规范镜像与断链校验: {docs_detail}")

    print("\n" + "-" * 64)
    if ready:
        print("结论：所选基础检查通过。工程级 npm 依赖、实际渲染、转录服务和审片能力需单独验证。")
        print("提示：双击 00_全局制作规范与Skill库/06_动效浏览器/index.html 可立即试播 31 个内置动效。")
    else:
        print("结论：检测到必装项缺失，请按下方指引补齐后再重新运行 python check_env.py：")
        if not all(v["ok"] for v in cli_items.values()):
            if system == "Darwin":
                print("  macOS 安装基础工具: brew install node python@3.12 ffmpeg")
            elif system == "Windows":
                print("  Windows 安装基础工具: winget install OpenJS.NodeJS.LTS Python.Python.3.12 Gyan.FFmpeg")
            else:
                print("  Linux 请使用系统包管理器安装 nodejs (>=20)、python3 (>=3.11) 和 ffmpeg")
        if core_missing:
            print(f"  安装缺失 Python 核心包: {sys.executable} -m pip install -r requirements.txt")
        if missing or not SYNC_SCRIPT.is_file() or not viewer_html.is_file():
            print("  请完整解压，包括隐藏的 .agents 目录和动效浏览器媒体。")
        elif not docs_ok:
            print(f"  核对来源文件后重新同步: {sys.executable} .agents/skills/hubo-hybrid-video/scripts/sync_global_docs.py")
    print("=" * 64)
    return 0 if ready else 1


if __name__ == "__main__":
    raise SystemExit(main())
