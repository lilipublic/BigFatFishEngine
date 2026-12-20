"""seppia-run40 v0.6.4 改版 引擎模块（RTX 4090 · 20GB 档 · 端口 8083）。

用户 2026-12-20 选定的配置（b62-run40-20gb）：chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4。
run40 = seppia v0.6.4 + 非均匀 MoE + expert profile + Q4 自适应树宽（SEPPIA_Q4_TREE_ADAPT）。
环境变量与参数原样来自 tools/run40_test_20gb.cmd（b62 实测），配置在
configs/rtx4090-24gb/seppia-run40.json。
"""
from __future__ import annotations

from .seppia import SeppiaAdapter


class SeppiaRun40Adapter(SeppiaAdapter):
    name = "seppia_run40"
    label = "seppia-run40 v0.6.4 改版 — 4090 20GB 档 (非均匀 MoE + Q4 自适应树, ctx 524288)"


ADAPTER = SeppiaRun40Adapter
