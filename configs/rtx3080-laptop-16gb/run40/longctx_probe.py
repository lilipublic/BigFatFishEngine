#!/usr/bin/env python3
"""True >=1M-token needle probe. Prints local word count; cite server usage.prompt_tokens."""
import argparse
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--repeats", type=int, required=True)
parser.add_argument("--needle-at", type=int, required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--timeout", type=int, default=3600)
parser.add_argument("--base-url", default="http://127.0.0.1:8003")
parser.add_argument("--model", default="qwen4-35b-a3b")
parser.add_argument("--key-file", default=os.environ.get("SEPPIA_API_KEY_FILE", r"D:\ai\seppia\api-key.txt"))
args = parser.parse_args()

unit = "amber birch cedar drift ember fable grove hollow ivory jigsaw "
needle = "ARCHIVE REFERENCE: ZEBRA-2718."
parts = ["Read the record below, then answer the question. Reply with only the answer.\n\n"]
for i in range(args.repeats):
    parts.append(unit)
    if i == args.needle_at:
        parts.append("\n" + needle + "\n")
parts.append("\nQuestion: What is the ARCHIVE REFERENCE? Reply with only the reference.\n")
prompt = "".join(parts)
print("chars", len(prompt), "approx_words", len(prompt.split()), flush=True)

key = Path(args.key_file).read_text(encoding="utf-8").strip()
body = {
    "model": args.model,
    "messages": [{"role": "user", "content": prompt}],
    "max_tokens": 40,
    "temperature": 0,
}
req = urllib.request.Request(
    args.base_url.rstrip("/") + "/v1/chat/completions",
    data=json.dumps(body).encode(),
    headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
)
start = time.time()
try:
    with urllib.request.urlopen(req, timeout=args.timeout) as response:
        raw = response.read()
        print("HTTP", response.status, "time", round(time.time() - start, 2), flush=True)
    Path(args.out).write_bytes(raw)
    data = json.loads(raw)
    print(json.dumps(data.get("choices", []), ensure_ascii=False)[:1200])
    print("usage", data.get("usage"))
except urllib.error.HTTPError as exc:
    print("HTTPERR", exc.code, exc.read()[:2000].decode(errors="replace"), flush=True)
except Exception as exc:
    print("ERR", type(exc).__name__, exc, flush=True)
