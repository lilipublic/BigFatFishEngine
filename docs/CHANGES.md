# 大肥鱼引擎相对上游的改动（变更清单）

基线：
- KVMem `kvmem/kvmem` v0.20（HEAD `2ee4d16`，Apache-2.0）
- PolyStrata `simplexai-labs/PolyStrata` v0.2.20-poly.11（子模块 HEAD `7cef952`，MIT）

## 1. Session Hydration（会话水合）

新增（kvmem 仓库）：
- `kvmem/include/kvmem/session_hydration.hpp`、`kvmem/src/host/session_hydration.cpp`、`kvmem/tests/session_hydration_test.cpp`
- `kvmem_store.{hpp,cpp}`、`graph_recall.{hpp,cpp}`、`lrfu.hpp`、`kvmem/CMakeLists.txt`：存档/加载所需的最小改动

新增（engine）：
- `src/poly/kvmem_hydration.{hpp,cpp}`：`.kvhyd` 读写、manifest 指纹、quota/ttl、异步 save worker
- `main.cpp`：`--kvmem-hydrate-dir/-mib/-ttl-hours/-min-tokens/-mmproj/-save/-verify` 参数与 shutdown 存档
- `kvmem_sessions.cpp`：`hydrate_publish/hydrate_load` 挂钩（无进程内历史可用时才查盘）

修复：
- `KvmemHydrationStore::load()` 原来按「全部请求 token 的 sha」过滤文件名，而文件名是「存档前缀 token 的 sha」→ 永远不命中；改为不按文件名过滤，交给 manifest 前缀校验。

已知限制：首次水合输出与冷启动非逐位一致；多存档取最新可能 query_begin 越过 checkpoint → miss 回退全量。

## 2. rk4v4 4-bit KV（`--kv rk4v4`，opt-in）

- 新文件 `src/poly/rk4v4_codebook.hpp`（16 级 Lloyd-Max 码表 / WHT256 兼容 host+device）
- `engine.hpp`：`KvFmt::kRk4v4 = 6`；`engine.cpp` 校验（必须 qwen4exp + KVMem + head_dim 256）
- `main.cpp`：`--kv rk4v4` 解析/打印
- `kvmem.cpp`：rk4 描述符/layout/rebind
- `kernels.hpp`/`kernels.cu`：`store_rk4v4_kernel`、`wht256_kernel`、`store_rk4v4(_at)`、`wht256_inplace`；`load_k8`/`kvmem_q4_at` 的 LUT 分支
- `qwen4.{hpp,cpp,cu}`：K 旋转/编码/解码接线（head_dim==256 要求）
- launcher choices（server.py 等，8085/生产包）

已知限制：prefill −12~14%（decode 持平）；不启用 disk tiering；仅 sm_75 构建验证。

## 3. MMVQ launch 调优（`STRATA_POLY_MMVQ_TUNE`，默认 OFF）

- `engine/src/kernels/cuda/native_mmvq.cu`：`native_q5_k_mmvq_kernel` / `native_q6_k_mmvq_kernel` 模板参数化（`NW`, `ROWS`），并加 `#ifdef STRATA_POLY_MMVQ_TUNE` 形状特化 launch：
  - Q5_K `n_in==2048 && n_out` 偶数 → `<true,4,2>`，grid `(n_out+1)/2`
  - Q6_K `n_in==256` → `<true,1,4>`，grid `(n_out+3)/4`
- `engine/cmake/strata_poly.cmake`：option `STRATA_POLY_MMVQ_TUNE` → `strata_kernels` 编译定义
- 证据：`reports/kernel-iter-result.md`（396 臂探针：q6_256 ratio 0.6217、wqkv 0.9240，逐位一致）

## 4. 启动器/运维补丁（非引擎内核）

- `scripts/windows/start-backend.ps1`：新增 `-HydrateDir/-HydrateMiB/-HydrateTtlHours/-HydrateMinTokens/-HydrateMmproj/-NoHydrateSave/-HydrateVerify/-HydrateLog`
- `scripts/windows/start-polystrata.ps1`：把 hydrate 参数转发给 `tools/polystrata/server.py`
- `tools/polystrata/server.py`：`--hydrate-*` argparse + 追加 `--kvmem-hydrate-*` worker 参数
- 生产启动（`start-kvmem-8083.ps1`）：1M ctx、HostMiB 16384、hydration 目录、defer-rank/tail-skip 等（见 `configs/rtx2060-6gb/`）
