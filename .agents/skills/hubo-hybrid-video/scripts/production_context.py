"""Build local per-act context, a handoff and a small usage ledger. No API calls."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import json
import re
import hashlib
import os
import tempfile
from production_data import load_words, load_subtitles, load_host_windows


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if path.is_file() and path.read_text(encoding="utf-8-sig") == content:
        return
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False, newline="\n") as stream:
        stream.write(content)
    try:
        os.replace(stream.name, path)
    finally:
        Path(stream.name).unlink(missing_ok=True)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def pack(words, frames):
    keys = ["i", "t", "sf", "ef"] if frames else ["i", "t", "s", "e", "sf", "ef"]
    return "\t".join(keys) + "\n" + "".join(
        "\t".join(json.dumps(w[k], ensure_ascii=False) for k in keys) + "\n" for w in words)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--project", type=Path, required=True)
    ap.add_argument("--out", type=Path, help="Override 03_分镜规范与参考 for state and derived files")
    ap.add_argument("--acts-json", type=Path, help="Same inclusive endFrame convention as render_incremental")
    ap.add_argument("--acts", help="Comma-separated act numbers, default all")
    ap.add_argument("--pad", type=int, default=30)
    ap.add_argument("--frames-only", action="store_true")
    ap.add_argument("--stage")
    ap.add_argument("--next", dest="next_step")
    ap.add_argument("--require", action="append", default=[], help="Verify a corrected spoken phrase, repeatable")
    ap.add_argument("--log", help='JSON object of observed usage, or @path. Missing metrics stay unknown.')
    ap.add_argument("--emit-corrected", action="store_true", help="Generate src/data/words.corrected.ts for wordAt")
    a = ap.parse_args()
    p = a.project.resolve()
    folder = p / "src/data"
    if not folder.is_dir() or a.pad < 0:
        ap.error("Expected a project with src/data and a nonnegative pad")
    root = (a.out or p.parent / "03_分镜规范与参考").resolve()
    words, subs, host = load_words(p), load_subtitles(p), load_host_windows(p)
    cfg = a.acts_json or next((q for q in (p/"acts.json", folder/"acts.json") if q.is_file()), None)
    end = max([w["ef"] for w in words] + [s["endFrame"] for s in subs] + [e for _, e in host] + [0])
    doc = read(cfg) if cfg else {"acts": [{"index": 1, "startFrame": 0, "endFrame": end-1}]}
    if doc.get("fps", 30) != 30 or not doc.get("acts"):
        ap.error("Provide nonempty 30 fps acts.json")
    chosen = {int(n) for n in a.acts.split(",")} if a.acts else None
    acts = {}
    prev = 0
    for seq, act in enumerate(doc["acts"], 1):
        idx = int(act.get("index", seq))
        start, stop = int(act["startFrame"]), int(act["endFrame"])+1
        if idx in acts or idx < 1 or start != prev or stop <= start:
            ap.error(f"Non-contiguous or duplicate act {idx}")
        acts[idx] = (start, stop)
        prev = stop
    if doc.get("totalFrames", prev) != prev or (chosen and chosen - set(acts)):
        ap.error("Invalid totalFrames or act selection")
    if end > prev + 1:
        ap.error("Words, cues or host range outlast acts.json. Check source alignment.")
    windows = [ab for i,ab in acts.items() if i in chosen] if chosen else [(0,prev)]
    phrases = ["".join(w["t"] for w in words if w["sf"] < b and w["ef"] > start) for start,b in windows]
    missing = [q for q in a.require if not any(q in text for text in phrases)]
    if missing:
        ap.error("Corrected phrases not found: " + ", ".join(missing))
    state_file = root / "production_state.json"
    state = read(state_file) if state_file.exists() else {
        "project":p.parent.name,"stage":"planning","confirmed":[],"open_issues":[],
        "protected_ranges":[],"affected_ranges":[],"next_step":"","sources":{}}
    if a.stage:
        state["stage"] = a.stage
    if a.next_step:
        state["next_step"] = a.next_step
    key = hashlib.sha256(json.dumps([words, subs, host, acts], ensure_ascii=False).encode()).hexdigest()[:16]
    before = state.get("timeline_id")
    if before and before != key:
        state["verify_previous_decisions"] = True
        state["previous_timeline_id"] = before
    state.update(fps=30, total_frames=prev, timeline_id=key,
                 counts=dict(words=len(words), subtitles=len(subs), host_windows=len(host)))
    project_ref = p.as_posix() if p.drive.lower() != root.drive.lower() else Path(os.path.relpath(p, root)).as_posix()
    state["sources"].update(project=project_ref, context=f"context/{key}/")
    dest = root / "context" / key
    if a.emit_corrected:
        wordfile = folder / "words.ts"
        if not wordfile.is_file() or not words:
            ap.error("Cannot derive corrected token view without words.ts")
        ts = wordfile.read_text(encoding="utf-8-sig")
        found = re.search(r"export const WORD_TOKENS[^=]*=\s*\[.*?\]\s*;", ts, re.S)
        if not found:
            ap.error("Expected generated WORD_TOKENS declaration")
        normalized = "export const WORD_TOKENS: WordTokenItem[] = " + json.dumps(words,ensure_ascii=False) + ";"
        target = folder/"words.corrected.ts"
        if target.exists() and not target.read_text(encoding="utf-8-sig").startswith("// GENERATED by production_context"):
            ap.error("Refusing to overwrite a hand-edited file")
        save(target,"// GENERATED by production_context.py. Do not edit.\n"+ts[:found.start()]+normalized+ts[found.end():])
        helper = folder/"wordAt.ts"
        current = helper.read_text(encoding="utf-8-sig") if helper.is_file() else ""
        raw_helper = current.replace('from "./words.corrected";','from "./words";')
        templates = Path(__file__).resolve().parent.parent/"templates"
        template = (templates/"wordAt.ts").read_text(encoding="utf-8-sig")
        stock = hashlib.sha256(raw_helper.encode()).hexdigest() == "10426491cd29888eb1b5c385552831725ec0293e6772543f9a58b8e7cd7cac29"
        if not current or raw_helper == template or stock:
            source_files = {folder/name:(templates/name).read_text(encoding="utf-8-sig")
                            for name in ("wordMatch.mjs","wordMatch.d.mts")}
            for path, source in source_files.items():
                if path.exists() and path.read_text(encoding="utf-8-sig") != source:
                    ap.error(f"Preserved customized dependency, merge before updating wordAt: {path}")
            for path, source in source_files.items():
                save(path,source)
            save(helper,template.replace('from "./words";','from "./words.corrected";'))
        elif "./words.corrected" not in current:
            print("wordAt.ts 为自定义版本，已保留。请核实其导入指向 ./words.corrected。")
    for idx,(start,stop) in acts.items():
        if chosen and idx not in chosen:
            continue
        window = (max(0, start-a.pad), min(prev, stop+a.pad))
        section = [w for w in words if w["ef"]>=window[0] and w["sf"]<window[1]]
        path = dest/f"Act{idx:02}"
        filename = "frames.tsv" if a.frames_only else "words.tsv"
        save(path/filename, pack(section,a.frames_only))
        save(path/"brief.json",dict(act=idx, frames_half_open=[start,stop], context_half_open=window,
            words=filename, subtitles=[s for s in subs if s["endFrame"]>window[0] and s["startFrame"]<window[1]],
            host_windows=[[s,e] for s,e in host if e>window[0] and s<window[1]]))
    if a.log:
        stats = read(Path(a.log[1:])) if a.log.startswith("@") else json.loads(a.log)
        if not isinstance(stats,dict):
            ap.error("Expected a usage object")
        entry = dict(input_tokens=None,cached_input_tokens=None,output_tokens=None,model=None,
                     generation_calls=None,review_seconds=None,render_seconds=None,missed_defects=None,rework=None)
        entry.update(stats)
        entry.update(time=datetime.now(timezone.utc).isoformat(),stage=state["stage"],timeline_id=key)
        with (root/"usage.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry,ensure_ascii=False)+"\n")
    save(state_file,state)
    print(json.dumps(dict(state=str(state_file), context=str(dest), **state["counts"],
                          timeline_changed=bool(before and before!=key)),ensure_ascii=False))


if __name__ == "__main__":
    main()
