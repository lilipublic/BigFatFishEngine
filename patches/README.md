# patches/ — 对上游引擎的源码补丁（公开、可复刻）

**生产（当前）**: `polystrata-poly18-mod-stage-lend-default.patch` — 基于 PolyStrata v0.2.20-poly.18，改 `engine/src/poly/engine.cpp` + `engine.hpp` 两处：`STRATA_POLY_STAGE_LEND_DECODE` 默认 → ON（`=0` 可回退）→ poly18-mod。

**试验（未采纳）**: `polystrata-poly19-mod-stage-lend-default.patch` — 同上改法贴到 main b11dcc2（512K 61.3 vs 66.4 → 否）。

复刻步骤 / 编译命令 / 验证口径见 `docs/SOURCE.md`。

（更早的 KVMem 时期补丁：kvmem-session-hydration / polystrata-rk4v4 / polystrata-mmvq-tune / launcher-hydration —— 历史，未随仓库发布文件。）
