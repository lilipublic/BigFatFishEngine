"""大肥鱼引擎 · 引擎模块 CLI 入口（薄壳）.

    python tools/bfe_engine.py list
    python tools/bfe_engine.py status
    python tools/bfe_engine.py use seppia
    python tools/bfe_engine.py use strata
    python tools/bfe_engine.py stop
    python tools/bfe_engine.py smoke
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from modules.engines.cli import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
