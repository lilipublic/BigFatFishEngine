"""seppia v0.8.2 引擎模块（1M 上下文，Q4 UD-IQ4_XS，端口 8083）.

0.8.2 默认在 24GB 上 1M 只有 119 tok/s —— auto host KV parking 的 cudaHostRegister
(5676 MiB) 失败导致 parking off。加 --kv-host-budget 2gb 修好后 371.6；
再 --embed-host off + --draft-tokens 15 → 中位 377.3 / 平均 487.0（b103，见 docs/BENCH-4090.md）。
"""
from __future__ import annotations

from .seppia import SeppiaAdapter


class Seppia082Adapter(SeppiaAdapter):
    name = "seppia082"
    label = "seppia v0.8.2 — 1M ctx Q4 (DFlash2 tree, int8 KV, embed-host off, T15)"


ADAPTER = Seppia082Adapter
