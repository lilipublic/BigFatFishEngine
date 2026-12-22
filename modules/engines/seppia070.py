"""seppia v0.7.0 引擎模块（1M 上下文 · DFlash2-only · fp8 KV · vision · 端口 8083）.

2026-12-22 公平对决（bench_fair，n=15，3 题×5 轮）：
  0.7.0 1M dflash2-only      中位 429.8 / mean 546.9 / 峰值 883.8 / TTFT 27.8ms
  0.8.2 1M best（b103）     中位 404.5 / mean 493.5 / 峰值 783.7 / TTFT 74.7ms
0.7.0 快 6–11%（三题都赢）。0.8.2 的 planner 在 1M 下只有 37/40 层 slot cache
（host 15.03 GiB），没有 CLI 能调回 0.7.0 的 40 层布局。
见 bench/fair/FAIR-082-vs-070.md。
"""
from __future__ import annotations

from .seppia import SeppiaAdapter


class Seppia070Adapter(SeppiaAdapter):
    name = "seppia070"
    label = "seppia v0.7.0 · 1M ctx · DFlash2-only (fp8 KV, vision)"


ADAPTER = Seppia070Adapter
