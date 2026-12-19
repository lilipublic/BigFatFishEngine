"""引擎模块注册表：扫描 configs/<卡型>/*.json 的 `"engine"` 字段 → 模块."""
from __future__ import annotations

import json
from importlib import import_module
from pathlib import Path

from .base import REPO_ROOT, EngineAdapter

DEFAULT_CONFIG_DIR = REPO_ROOT / "configs" / "rtx4090-24gb"


def read_config(path: str | Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def discover(config_dir: str | Path = DEFAULT_CONFIG_DIR) -> dict[str, Path]:
    """{engine 名: 配置文件路径}（只认有 "engine" 字段的 json）。"""
    out: dict[str, Path] = {}
    for p in sorted(Path(config_dir).glob("*.json")):
        try:
            cfg = read_config(p)
        except Exception:
            continue
        if isinstance(cfg, dict) and cfg.get("engine"):
            out[str(cfg["engine"])] = p
    return out


def load_adapter(engine: str, config_dir: str | Path = DEFAULT_CONFIG_DIR) -> EngineAdapter:
    paths = discover(config_dir)
    if engine not in paths:
        names = ", ".join(paths) or "（空）"
        raise KeyError(f"没有引擎模块 '{engine}'；可选: {names}")
    cfg = read_config(paths[engine])
    mod = import_module(f"modules.engines.{engine}")
    adapter_cls = getattr(mod, "ADAPTER")
    return adapter_cls(cfg)


def _state_file(config_dir: str | Path) -> Path:
    return Path(config_dir) / ".active"


def read_active(config_dir: str | Path = DEFAULT_CONFIG_DIR) -> str | None:
    p = _state_file(config_dir)
    return p.read_text(encoding="utf-8").strip() if p.exists() else None


def write_active(name: str, config_dir: str | Path = DEFAULT_CONFIG_DIR) -> None:
    _state_file(config_dir).write_text(name, encoding="utf-8")


def clear_active(config_dir: str | Path = DEFAULT_CONFIG_DIR) -> None:
    p = _state_file(config_dir)
    if p.exists():
        p.unlink()
