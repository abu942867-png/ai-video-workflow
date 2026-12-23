"""Fetch selected optional Skills from their pinned GitHub revisions. No package manager required."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import tempfile
from pathlib import Path, PurePosixPath
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parent
DEST = ROOT / ".agents" / "skills"


def groups():
    result = {
        "speech": ("lcbuaaliu/ai-jian-koubo", "e223b91ed82446182e52dc2806ee69d8bcab0485",
                   {"ai-jian-koubo": "."}),
        "audio": ("Charlo-O/sound", "11f673bfda422b27a4d467e38f72fc72d24724e8",
                  {n: n for n in ("sfx-sources", "procedural-audio", "audio-mixing")}),
    }
    lock = json.loads((ROOT / "skills-lock.json").read_text(encoding="utf-8-sig"))["skills"]
    for group, repo in (("motion", "vibe-motion/skills"), ("remotion", "remotion-dev/skills")):
        entries = {k: v for k, v in lock.items() if v["source"] == repo}
        commit, = {v["commit"] for v in entries.values()}
        paths = {k: str(PurePosixPath(v["skillPath"]).parent) for k, v in entries.items()}
        result[group] = (repo, commit, paths)
    return result


def install(repo, commit, paths, dest):
    if not re.fullmatch("[0-9a-f]{40}", commit):
        raise ValueError("无效的版本号")
    todo = {}
    for name, folder in paths.items():
        if not re.fullmatch("[a-z0-9-]+", name):
            raise ValueError(f"无效目录名 {name}")
        target = dest / name
        if target.exists() or target.is_symlink():
            if not (target / "SKILL.md").is_file():
                raise ValueError(f"{target} 已存在且缺少 SKILL.md，请先检查并移走不完整的目录")
            print("已存在，保留本地版本", name)
        else:
            todo[name] = folder
    if not todo:
        return
    url = f"https://codeload.github.com/{repo}/zip/{commit}"
    print("下载", url, flush=True)
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        archive = stage / "src.zip"
        with urlopen(Request(url, headers={"User-Agent": "ai-video-workflow"}), timeout=90) as src:
            with archive.open("wb") as out:
                shutil.copyfileobj(src, out)
        with ZipFile(archive) as z:
            for item in z.infolist():
                if item.is_dir():
                    continue
                parts = PurePosixPath(item.filename).parts
                if (len(parts) < 2 or parts[0] != repo.split("/")[1] + "-" + commit
                        or ".." in parts or "\\" in item.filename or ":" in item.filename
                        or (item.external_attr >> 16) & 0o170000 == 0o120000):
                    raise ValueError("上游包包含意外路径 " + item.filename)
                rel = PurePosixPath(*parts[1:])
                for name, folder in todo.items():
                    if not rel.is_relative_to(folder):
                        continue
                    path = stage / name / rel.relative_to(folder)
                    if not path.resolve().is_relative_to((stage / name).resolve()):
                        raise ValueError("目标路径越界")
                    path.parent.mkdir(parents=True, exist_ok=True)
                    with z.open(item) as src, path.open("xb") as out:
                        shutil.copyfileobj(src, out)
                    if item.external_attr >> 16 & 0o111:
                        path.chmod(0o755)
        for name in todo:
            if not (stage / name / "SKILL.md").is_file():
                raise ValueError(f"上游缺少 {name}/SKILL.md")
        for name in todo:
            target = dest / name
            if target.exists() or target.is_symlink():
                raise ValueError(f"目录已被占用 {target}")
            (stage / name).rename(target)
            print("已安装", name)


def main():
    options = groups()
    parser = argparse.ArgumentParser(description="按组从 GitHub 下载第三方技能，不执行其脚本，不覆盖已有目录")
    parser.add_argument("group", nargs="*", choices=[*options, "all"])
    parser.add_argument("--list", action="store_true", help="仅显示来源和本地安装数量")
    args = parser.parse_args()
    if args.list or not args.group:
        for name, (repo, commit, paths) in options.items():
            count = sum((DEST / n / "SKILL.md").is_file() for n in paths)
            print(f"{name:10} {count:2}/{len(paths)}  {repo} @ {commit[:12]}")
        return
    for key in (options if "all" in args.group else dict.fromkeys(args.group)):
        try:
            install(*options[key], DEST)
        except (ValueError, OSError, BadZipFile) as exc:
            parser.exit(1, f"{key} 安装中止。{exc}\n检查网络或按 docs/extensions.md 手动安装，再重试。\n")


if __name__ == "__main__":
    main()
