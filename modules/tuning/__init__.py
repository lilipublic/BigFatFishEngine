"""大肥鱼引擎 · 调优模块（tuning modules）.

每个模块 = 某一类硬件的「参数档 + 已实测的取舍名单」，由 tools/bfe_tune.py 应用 / 校验。
目前只有 rtx4060（ThinkBook 16 G6+ IMH / RTX 4060 Laptop 8GB / 32GB DDR5-5600）。
"""

from .rtx4060 import PROFILE_ID, profile, matches, apply_to_config, KNOBS_TRIED, MEASURED  # noqa: F401

__all__ = ["PROFILE_ID", "profile", "matches", "apply_to_config", "KNOBS_TRIED", "MEASURED"]
