"""大肥鱼引擎 · 引擎模块（engine adapters）.

一个引擎模块 = modules/engines/<name>.py 里的 EngineAdapter 子类（模块级 `ADAPTER`）
            + configs/<卡型>/<name>.json 一份配置（`"engine": "<name>"`）。

CLI:  python tools/bfe_engine.py list|status|use <name>|stop|smoke
"""
from .base import EngineAdapter, REPO_ROOT

__all__ = ["EngineAdapter", "REPO_ROOT"]
