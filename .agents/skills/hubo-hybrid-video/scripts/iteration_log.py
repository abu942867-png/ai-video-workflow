"""Single-writer, project-local video revision log. No network or model calls."""
from pathlib import Path
from datetime import date
import argparse
import base64
import json
import math
import os
import re
import subprocess
import tempfile
from urllib.parse import quote

FIELDS = ("id","date","round","act","at","source","issue","change","result")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def load_rows(path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def validate(rows):
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or any(not str(row.get(k) or "").strip() for k in FIELDS):
            raise ValueError("Required fields: " + ", ".join(FIELDS))
        if not all(isinstance(row[k],str) for k in FIELDS):
            raise ValueError("Use strings for the revision fields")
        key = row["id"]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+",key) or key in seen:
            raise ValueError("Duplicate or invalid revision id: "+key)
        seen.add(key)
        date.fromisoformat(row["date"])
        if "motion" in row:
            from motion_history import validate_decision
            validate_decision(row["motion"], row)
        for side in ("before","after"):
            if side in row:
                filename, seconds = row[side]
                if not isinstance(filename,str) or not math.isfinite(float(seconds)) or float(seconds)<0:
                    raise ValueError("Invalid media reference for "+key)


def replace_text(path, text):
    with tempfile.NamedTemporaryFile("w",encoding="utf-8",dir=path.parent,delete=False) as fp:
        fp.write(text)
    tmp = Path(fp.name)
    try:
        os.replace(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)


def link(root, filename):
    target=(root/filename).resolve()
    # Local project or sibling project only. No protocol or remote input.
    if not target.is_relative_to(root.parents[1]) or not target.is_file():
        raise ValueError("Missing or non-local evidence: "+filename)
    return quote(os.path.relpath(target,root).replace("\\","/"),safe="/")


def build(root, rows):
    template=Path(__file__).with_name("iteration_view.html").read_text(encoding="utf8")
    previews={}
    warnings=[]
    def preview(ref):
        filename,seconds=ref
        uri=link(root,filename)
        tag=uri+"#t="+str(seconds)
        if tag not in previews:
            # ffmpeg seeks to the next presentation time. Target the nearest 30 fps frame
            # even when a timestamp is a rounded decimal or just inside that frame.
            seek=max(0,(round(float(seconds)*30)-0.25)/30)
            cmd=["ffmpeg","-v","error","-ss",str(seek),"-i",str((root/filename).resolve()),
                 "-map","0:v:0","-frames:v","1","-vf","scale=768:-2:flags=lanczos",
                 "-c:v","mjpeg","-q:v","3","-f","image2pipe","pipe:1"]
            jpeg=subprocess.check_output(cmd,timeout=45)
            if not jpeg.startswith(b"\xff\xd8"):
                raise ValueError("Missing video frame: "+tag)
            previews[tag]="data:image/jpeg;base64,"+base64.b64encode(jpeg).decode()
        return tag
    groups={}
    for r in rows:
        k=(r["date"],r["round"])
        groups.setdefault(k,[]).append(r)
    arranged=[e.copy() for g in reversed(list(groups.values())) for e in g]
    md=["# "+root.parent.name+" · 迭代记录","",
        "[打开画面对照](迭代复盘.html)　·　按轮次倒序，正文由本期迭代记录.jsonl 生成。",
        "","标注“画面对照”的历史项来自留存文件抽帧。它们能证明画面差异，无法还原当时的主观评价。原型时间从各自片头算起，正片时间按当轮时间轴。",""]
    current=None
    for i,r in enumerate(arranged):
        key=(r["date"],r["round"])
        if key!=current:
            md.extend(["## "+r["round"]+"　"+r["date"],"",
                "| 幕与位置 | 来源 | 观察或要求 | 处理 | 结果与证据 |",
                "| --- | --- | --- | --- | --- |"])
            current=key
        def cell(s):
            return str(s).replace("\n"," ").replace("|","\\|")
        label=cell(r["act"])+" · "+cell(r["at"])
        md.append("| ["+label+"](迭代复盘.html#"+r["id"]+") | "+" | ".join(
            cell(r[k]) for k in ("source","issue","change","result"))+" |")
        if i==len(arranged)-1 or (arranged[i+1]["date"],arranged[i+1]["round"])!=current:
            md.append("")
        for side in ("before","after"):
            if side not in r:
                continue
            ref=r.pop(side)
            try:
                r[side]=preview(ref)
            except (ValueError,OSError,subprocess.SubprocessError) as e:
                warnings.append([r["id"],str(e)])
        if r.get("proof"):
            try:
                r["proof"]=link(root,r["proof"])
            except ValueError as e:
                warnings.append([r["id"],str(e)])
                r.pop("proof")
    data=json.dumps(dict(title=root.parent.name,rows=arranged,previews=previews),ensure_ascii=False).replace("<","\\u003c")
    html=template.replace("/*LOCAL_DATA*/null",data)
    replace_text(root/"迭代复盘.html",html)
    replace_text(root/"迭代记录.md","\n".join(md))
    print(json.dumps(dict(records=len(rows),images=len(previews),errors=warnings),ensure_ascii=False))
    return 1 if warnings else 0


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--project",type=Path,required=True,help="Remotion project directory")
    p.add_argument("--add",help="JSON object, array or @file. Only the lead editor writes.")
    p.add_argument("--build",action="store_true",help="Publish local review views, only when requested or at handoff")
    p.add_argument("--brief",action="store_true",help="Read current decisions only, without opening the history")
    p.add_argument("--act",help="Match the act label exactly")
    p.add_argument("--find",help="Match a word, round, id or time marker")
    p.add_argument("--limit",type=int,default=3)
    a=p.parse_args()
    proj=a.project.resolve()
    if not (proj/"src").is_dir() or a.limit<1:
        p.error("Expected a Remotion project and a positive limit")
    root=proj.parent/"03_分镜规范与参考"
    if a.brief:
        if a.add or a.build or a.act or a.find:
            p.error("Use --brief alone")
        if not (root/"production_state.json").exists():
            print("本期尚无状态文件。请先核对最新交付和用户意见。")
            return 0
        state=read_json(root/"production_state.json")
        for k in ("stage","confirmed","protected_ranges","affected_ranges","open_issues","next_step"):
            if state.get(k):
                print(k,json.dumps(state[k],ensure_ascii=False,separators=(",",":")))
        if state.get("verify_previous_decisions"):
            print("时间轴已变化，先复核旧决定。")
        return 0
    logfile=root/"迭代记录.jsonl"
    rows=load_rows(logfile)
    validate(rows)
    if a.add:
        extra=read_json(Path(a.add[1:])) if a.add.startswith("@") else json.loads(a.add)
        batch=extra if isinstance(extra,list) else [extra]
        validate(rows+batch)
        root.mkdir(exist_ok=True)
        original=logfile.read_text(encoding="utf-8") if logfile.exists() else ""
        body="".join(json.dumps(row,ensure_ascii=False,separators=(",",":"))+"\n" for row in batch)
        replace_text(logfile,original+("\n" if original and not original.endswith("\n") else "")+body)
        rows.extend(batch)
        print("新增",len(batch),"条，累计",len(rows),"条。")
    if a.build:
        if not rows:
            p.error("No records to publish")
        return build(root,rows)
    if not a.add:
        found=[]
        def normalized(text):
            return "".join(text.split()).casefold()
        if a.act and a.act.isdigit():
            a.act="第"+str(int(a.act))+"幕"
        for row in reversed(rows):
            if a.act and row["act"]!=a.act:
                continue
            line=" · ".join(str(row[k]) for k in FIELDS)
            if a.find and normalized(a.find) not in normalized(line+" "+row.get("title","")):
                continue
            found.append(line)
            if len(found)==a.limit:
                break
        print("\n".join(found) or "无匹配记录。")
    return 0


if __name__=="__main__":
    raise SystemExit(main())
