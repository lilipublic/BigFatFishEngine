# patches/

本目录将存放相对上游的补丁（发布前整理）：

- `kvmem-session-hydration.patch` —— KVMem 仓库改动（session_hydration + store/graph/lrfu + CMake）
- `polystrata-rk4v4.patch` —— engine 的 rk4v4（codebook + kernels + qwen4 + kvmem + main）
- `polystrata-mmvq-tune.patch` —— `native_mmvq.cu` 参数化 + `STRATA_POLY_MMVQ_TUNE` + strata_poly.cmake
- `launcher-hydration.patch` —— `tools/polystrata/server.py`、`scripts/windows/start-backend.ps1`、`start-polystrata.ps1`

当前的本地工作副本（未导出补丁）：
- KVMem 源：`D:\HarnessWork\kvmem\poly11\kvmem`（含未提交改动）
- PolyStrata 源：`D:\HarnessWork\kvmem\poly11\kvmem\backends\polystrata`
- 构建产物：`poly11\out-mmvqtune\strata-poly.exe`（sha 11D0227A…）；`poly11\out-master`（hydration 版 85BEF1…）
- 上游取用：`git clone https://github.com/kvmem/kvmem` + `git clone https://github.com/simplexai-labs/PolyStrata`（放 `backends/polystrata`）

变更明细见 `docs/CHANGES.md`。
