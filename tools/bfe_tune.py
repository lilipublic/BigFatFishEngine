#!/usr/bin/env python3
"""bfe_tune — 大肥鱼引擎调优模块 CLI（RTX 4060 Laptop 8GB + 32GB DDR5 专项）.

用法:
  python tools/bfe_tune.py show                 # 看 4060 档 + 已测 knob 黑名单
  python tools/bfe_tune.py check  <config.json> # 检查这份 config 是否已是 4060 档
  python tools/bfe_tune.py apply  <config.json> # 应用（默认只打印 diff；加 --write 才写回）
  python tools/bfe_tune.py detect               # 用 nvidia-smi / psutil 猜本机该用哪一档

读取的模块: modules/tuning/rtx4060.py
实测来源: docs/benchmarks.md §31（2026-12-20 ThinkBook 16 G6+ IMH 实机）
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from modules.tuning import rtx4060  # noqa: E402


def _load(path: str) -> dict:
    with open(path, "r", encoding="utf-8-sig") as f:
        return json.load(f)


def _diff_args(cfg: dict) -> list[str]:
    args = list(cfg.get("args") or [])
    diffs = []
    for k, v in rtx4060.ARGS_SET.items():
        cur = args[args.index(k) + 1] if k in args and args.index(k) + 1 < len(args) else None
        if cur != str(v):
            diffs.append(f"  {k}: {cur!r} -> {v!r}")
    for k in rtx4060.ARGS_ADD:
        if k not in args:
            diffs.append(f"  + {k}")
    if "--expert-profile" in args:
        diffs.append("  - --expert-profile <path>")
    return diffs


def cmd_show() -> int:
    p = rtx4060.profile()
    print(f"{p['id']} — {p['name']}")
    m = p["measured"]
    print("实测: m400", "/".join(str(x) for x in m["m400_median_after_warmup"]),
          "冷启动", m["m400_median_cold"], "| load", m["load_s"], "s |",
          f"{m['experts_in_vram']}/{m['vr_experts_total']} experts in VRAM",
          "| hit_rate", m["hit_rate"], "| roofline", m["roofline_tok_s"], "tok/s")
    print("已测但更慢 / 不采用 (KNOBS_TRIED):")
    for k in rtx4060.KNOBS_TRIED:
        print(f"  - {k['knob']}  -> m400 {k['m400']}  [{k['verdict']}]")
    return 0


def cmd_check(path: str) -> int:
    cfg = _load(path)
    d = _diff_args(cfg)
    if not d:
        print(f"OK: {path} 已是 {rtx4060.PROFILE_ID}")
        return 0
    print(f"DIFF ({len(d)}) — {path} 不是 4060 档：")
    print("\n".join(d))
    return 1


def cmd_apply(path: str, write: bool) -> int:
    cfg = _load(path)
    new = rtx4060.apply_to_config(cfg)
    d = _diff_args(cfg)
    print(f"{path}: {len(d)} 处将改")
    print("\n".join(d) if d else "(无改动)")
    if write and d:
        shutil.copyfile(path, path + ".bak")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(new, f, ensure_ascii=False, indent=1)
        print("已写回（原文件备份 .bak）")
    elif d:
        print("(dry-run; 加 --write 才写回)")
    return 0


def cmd_detect() -> int:
    gpu, ram = "", None
    try:
        gpu = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
                             capture_output=True, text=True, timeout=10).stdout.strip()
    except Exception:
        pass
    try:
        import psutil
        ram = psutil.virtual_memory().total / 1024 ** 3
    except Exception:
        pass
    print("GPU:", gpu or "(unknown)", "| RAM GiB:", round(ram, 1) if ram else "?")
    if rtx4060.matches(gpu, ram_gib=ram):
        print("-> 匹配:", rtx4060.PROFILE_ID)
    else:
        print("-> 无匹配的调优模块（只有 RTX 4060 Laptop 8GB + 32GB 这一档）")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="大肥鱼引擎调优模块 (4060 8GB+32GB)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("show")
    sub.add_parser("detect")
    for name in ("check", "apply"):
        p = sub.add_parser(name)
        p.add_argument("config")
        if name == "apply":
            p.add_argument("--write", action="store_true")
    a = ap.parse_args()
    if a.cmd == "show":
        return cmd_show()
    if a.cmd == "detect":
        return cmd_detect()
    if a.cmd == "check":
        return cmd_check(a.config)
    return cmd_apply(a.config, a.write)


if __name__ == "__main__":
    raise SystemExit(main())
