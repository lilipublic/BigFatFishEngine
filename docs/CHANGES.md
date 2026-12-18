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

## 5. 生产启动方式（2026-12-18 13:00 起：8083 = 原生 poly.15）

- `.engine-mode`（`D:\HarnessWork\kvmem\.engine-mode`）：`native` / `kvmem`（默认 kvmem）。调度器 `start-8083.ps1` 按它调用 `start-native-8083.ps1`（poly.15 原版 + `serve.server --engine strata`）或 `start-kvmem-8083.ps1`（KVMem 11D）。
- watchdog-8083.ps1 与计划任务 `KVMem-Engine` 都改为调用调度器；换脚本后要重启 watchdog 进程才会装新脚本（内存里的旧路径不会自己更新）。
- 8083 原生配置：`native-8083.json`（1M ctx、视频参数、`vision` 段用 CPU strata-vision）。
- 验证：`/health` ok + 1M + images true；`/v1/chat/completions` 流式 200；带图请求 200；`/metrics` 字段同形；面板 8095 正常；m400 75.55（有其它 CPU 负载时）、28 题 thinking-on 28/28（genTps 86.32）、needle 16,798 通过；杀引擎+server 后 watchdog 180 s 内自动回到 native（日志 `health failed (2/2)` → 起引擎 → loaded）。
- 回退：`.engine-mode` 写 `kvmem`，再 `schtasks /Run /TN KVMem-Engine`。
- 原生模式没有 hydration / rk4v4（留在 KVMem 回退模式）；`.kvhyd` 存档保留在 D:\HarnessWork\kvmem\hydrate-8083。
- 面板：新增“启动中”状态（strata-poly 在但 /health 未 ready）；速度中位只统计本次引擎启动（totals.since）；native 模式下 KVMem 专属字段（预算/host/会话）显示 –。
