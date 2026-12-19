"""大肥鱼引擎 · 引擎模块 CLI（入口：tools/bfe_engine.py）。

    python tools/bfe_engine.py list            # 有哪些引擎模块
    python tools/bfe_engine.py status          # 8083 现在是谁在跑
    python tools/bfe_engine.py use seppia     # 一条命令切换：停旧的 → 起新的 → 等 /health → smoke
    python tools/bfe_engine.py use strata
    python tools/bfe_engine.py stop
    python tools/bfe_engine.py smoke
"""
from __future__ import annotations

import argparse
import json
import sys
import time

from . import registry
from .base import kill_pid_tree, listener_pid, process_name


def _setup_stdout() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def describe_model(adapter) -> str:
    info = adapter.model_info()
    if not info:
        return "（/v1/models 无响应）"
    bits = [str(info.get("id", "?"))]
    if info.get("max_model_len"):
        bits.append(f"max_model_len={info['max_model_len']}")
    if info.get("input_modalities"):
        bits.append("modalities=" + "+".join(info["input_modalities"]))
    if info.get("owned_by"):
        bits.append(f"owned_by={info['owned_by']}")
    return "  ".join(bits)


def _smoke_text(r: dict) -> str:
    if not r.get("ok"):
        return f"FAIL {r.get('error') or r.get('content')!r}"
    bits = [f"ok {r.get('content', '')!r}"]
    if r.get("completion_tokens") is not None:
        bits.append(f"{r['completion_tokens']} tok")
    if r.get("tok_per_s"):
        bits.append(f"{r['tok_per_s']} tok/s")
    return " · ".join(bits)


def _resolve_running(args):
    """(name, adapter) —— 用 .active，没有就看进程名猜（seppia.exe / python.exe）。"""
    active = registry.read_active(args.config_dir)
    if active:
        try:
            return active, registry.load_adapter(active, args.config_dir)
        except Exception:
            pass
    pid = listener_pid(args.port)
    if not pid:
        return None, None
    guess = "seppia" if "seppia" in process_name(pid).lower() else "strata"
    try:
        return guess, registry.load_adapter(guess, args.config_dir)
    except Exception:
        return None, None


def _wait_port_free(port: int, timeout: float = 60.0) -> bool:
    end = time.time() + timeout
    while time.time() < end:
        if listener_pid(port) is None:
            return True
        time.sleep(0.5)
    return listener_pid(port) is None


def cmd_list(args) -> int:
    paths = registry.discover(args.config_dir)
    active = registry.read_active(args.config_dir)
    print(f"引擎模块 · {args.config_dir}")
    for name, path in paths.items():
        cfg = registry.read_config(path)
        star = "*" if name == active else " "
        print(f" {star} {name:<8} {cfg.get('label', '')}   [port {cfg.get('port', 8083)}]")
    print("   * = 最近一次 `use` 的引擎（状态文件 .active）")
    print("   切换: python tools/bfe_engine.py use <name>")
    return 0


def cmd_status(args) -> int:
    pid = listener_pid(args.port)
    if not pid:
        print(f"端口 {args.port}: 空闲 — 没有引擎在跑")
        return 0
    name, adapter = _resolve_running(args)
    print(f"端口 {args.port}: pid {pid} ({process_name(pid)})")
    if adapter is None:
        print("  （没有匹配的引擎模块配置）")
        return 0
    h = adapter.health()
    print(f"  /health: {json.dumps(h, ensure_ascii=False) if h else '无响应'}")
    print(f"  /v1/models: {describe_model(adapter)}")
    print(f"  引擎模块: {name} — {adapter.label}")
    return 0


def cmd_use(args) -> int:
    t0 = time.time()
    paths = registry.discover(args.config_dir)
    if args.name not in paths:
        print(f"未知引擎 '{args.name}'；可选: {', '.join(paths) or '（空）'}")
        return 2
    target = registry.load_adapter(args.name, args.config_dir)
    active = registry.read_active(args.config_dir)
    pid = listener_pid(target.port)

    if pid and active == args.name and target.alive():
        print(f"已经在用 {args.name}（pid {pid}）— 无需切换")
        print(f"  {describe_model(target)}")
        return 0

    if pid:
        print(f"[1/3] 停掉当前引擎 pid {pid} ({process_name(pid)}) ...")
        try:
            target.stop()
        except Exception as exc:  # noqa: BLE001
            print(f"  ❌ 停止失败: {exc}")
            return 1
        print(f"      端口 {target.port} 已释放（{time.time() - t0:.1f}s）")
    else:
        print("[1/3] 端口空闲，无需停止")

    print(f"[2/3] 启动 {args.name}: {target.label}")
    ok = target.start(wait=args.wait)
    if not ok:
        print(f"❌ {args.name} 启动失败（等 /health 超时，或进程提前退出）")
        print(f"   日志: {getattr(target, 'last_log', '?')}")
        return 1
    registry.write_active(args.name, args.config_dir)
    print(f"      /health ok（{time.time() - t0:.1f}s）")
    print(f"[3/3] {describe_model(target)}")

    if args.no_smoke:
        print("      (跳过 smoke)")
    else:
        r = target.smoke()
        print("      smoke: " + _smoke_text(r))
        if not r.get("ok"):
            return 1
    print(f"READY engine={args.name} port={target.port}  total {time.time() - t0:.1f}s")
    return 0


def cmd_stop(args) -> int:
    pid = listener_pid(args.port)
    if not pid:
        print(f"端口 {args.port} 本来就空闲")
        registry.clear_active(args.config_dir)
        return 0
    print(f"停掉 pid {pid} ({process_name(pid)}) ...")
    kill_pid_tree(pid)
    if not _wait_port_free(args.port):
        print(f"❌ 端口 {args.port} 还被占着")
        return 1
    registry.clear_active(args.config_dir)
    print(f"端口 {args.port} 已释放")
    return 0


def cmd_smoke(args) -> int:
    if not listener_pid(args.port):
        print("没引擎在跑（先 use <name>）")
        return 1
    name, adapter = _resolve_running(args)
    if adapter is None:
        print("找不到引擎模块配置")
        return 1
    r = adapter.smoke()
    print(f"smoke [{name}]: " + _smoke_text(r))
    return 0 if r.get("ok") else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="bfe_engine", description="大肥鱼引擎 · 引擎模块 CLI")
    p.add_argument("--config-dir", default=str(registry.DEFAULT_CONFIG_DIR),
                   help="引擎配置目录（默认 configs/rtx4090-24gb）")
    p.add_argument("--port", type=int, default=8083)
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("list", help="列出引擎模块")
    sub.add_parser("status", help="8083 现在是谁在跑")
    up = sub.add_parser("use", help="切换引擎（停旧的 → 起新的 → 等 /health → smoke）")
    up.add_argument("name", help="引擎模块名：seppia | strata")
    up.add_argument("--wait", type=float, default=None, help="等 /health 的秒数（默认取配置）")
    up.add_argument("--no-smoke", action="store_true", help="跳过冒烟")
    sub.add_parser("stop", help="停掉 8083 上的引擎")
    sub.add_parser("smoke", help="对当前引擎发一条 chat 冒烟")
    return p


def main(argv: list[str] | None = None) -> int:
    _setup_stdout()
    args = build_parser().parse_args(argv)
    if args.cmd == "list":
        return cmd_list(args)
    if args.cmd == "status":
        return cmd_status(args)
    if args.cmd == "use":
        return cmd_use(args)
    if args.cmd == "stop":
        return cmd_stop(args)
    if args.cmd == "smoke":
        return cmd_smoke(args)
    build_parser().print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
