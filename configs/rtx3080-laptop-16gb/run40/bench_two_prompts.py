#!/usr/bin/env python3
"""Two-prompt decode benchmark used for the RTX 3080 Laptop 16GB run40 report.

Each round sends fdm x2 + code x2, 480 completion tokens each, temperature 0.8,
top_p 0.95, seed 42, thinking off.  tps is engine decode tokens / decode_s from
the seppia perf line, not client wall time.  Save --out and cite it as raw data.
"""
import argparse
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path


CASES = {
    "fdm": "用中文分点说明3D打印FDM工艺的主要步骤、常见问题与解决办法，约500字。",
    "code": "用Python写一个快速排序，并简要解释。",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8003)
    ap.add_argument("--model", default="qwen4-35b-a3b")
    ap.add_argument("--log", required=True)
    ap.add_argument("--key-file", default=os.environ.get("SEPPIA_API_KEY_FILE", r"D:\ai\seppia\api-key.txt"))
    ap.add_argument("--tag", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    key = Path(args.key_file).read_text(encoding="utf-8").strip()
    log_path = Path(args.log)

    def get_log():
        try:
            return log_path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return ""

    before = get_log()
    rows = []
    for name, prompt in CASES.items():
        for run in (1, 2):
            payload = {
                "model": args.model,
                "messages": [{"role": "user", "content": prompt}],
                "max_tokens": 480,
                "temperature": 0.8,
                "top_p": 0.95,
                "seed": 42,
                "stream": False,
                "chat_template_kwargs": {"enable_thinking": False},
            }
            data = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                f"http://127.0.0.1:{args.port}/v1/chat/completions",
                data=data,
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
                method="POST",
            )
            t0 = time.time()
            try:
                with urllib.request.urlopen(req, timeout=300) as r:
                    raw = r.read().decode("utf-8")
                    obj = json.loads(raw)
                wall = time.time() - t0
                ch = obj["choices"][0]
                txt = ch["message"].get("content") or ""
                finish = ch.get("finish_reason")
                use = obj.get("usage", {})
                time.sleep(0.4)
                after = get_log()
                new = after[len(before):] if after.startswith(before) else after[-20000:]
                before = after
                perfs = re.findall(r"^\[seppia:perf\].*$", new, re.M)
                p = perfs[-1] if perfs else ""
                hits = re.findall(r"^.*moe-cache hit rate.*$", new, re.M)
                h = hits[-1] if hits else ""
                m = re.search(r"decode=([0-9.]+)s", p)
                dec = float(m.group(1)) if m else 0.0
                ct = use.get("completion_tokens") or 0
                tps = ct / dec if dec else 0.0
                print(
                    f"RESULT {args.tag} {name} run{run} wall={wall:.2f}s usage={ct} "
                    f"decode_s={dec:.3f} tps_usage={tps:.1f} finish={finish} chars={len(txt)}",
                    flush=True,
                )
                print("PERF", p, flush=True)
                if h:
                    print("HIT", h, flush=True)
                print("TEXT", txt[:90].replace("\n", " "), flush=True)
                rows.append({"tag": args.tag, "case": name, "run": run, "wall_s": wall,
                             "usage": use, "decode_s": dec, "tps": tps,
                             "finish": finish, "chars": len(txt), "perf": p,
                             "moe_hit": h, "text_preview": txt[:180]})
            except Exception as exc:
                print(f"ERROR {args.tag} {name} run{run}: {exc}", flush=True)
                rows.append({"tag": args.tag, "case": name, "run": run, "error": str(exc)})
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {out} ({len(rows)} rows)", flush=True)


if __name__ == "__main__":
    main()
