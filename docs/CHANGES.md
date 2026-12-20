# 大肥鱼引擎相对上游的改动（变更清单）

## 10. 2026-12-20 晚：v0.8.1 对比 + RTX 4090 带宽上限

- `docs/BENCH-4090.md` 新增「v0.8.1 对比 + roofline」：0.8.1 在 1M+vision 下慢 12–19%（b43–b47），0.7.0 仍是 1M 最优。
- v0.7.0 再试 4 个杠杆全在噪声带：dense=int8 (b52)、kv=int8 (b51)、suffix-corpus (b49)、dflash2/mtp drafter (b41,b42)。
- 4090 roofline：w=8 每轮 5,744 MiB @ 959.6 GB/s → 6.28 ms → 理论 1,275 tok/s（accept=7）；实测 accept 2.09 → 388 tok/s，是同 accept 上限 492 的 79%（带宽效率 79%）。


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

## 6. 命名参数预设（2026-12-18 晚）

- 面板新增“预设”下拉 + “保存预设”：`GET /api/presets`、`POST /api/presets/save?name=…`（把当前模板参数存成预设）、`POST /api/presets/apply?name=…`（改模板 → 写 `.engine-mode=native` → 杀引擎 → `schtasks /Run KVMem-Engine` 重启）。
- `presets.json` 目前两个：`默认（视频配方）`（完整 args 快照）、`稳准（关近似）`（overrides：snap-dtype f32 / tail-skip 0 / cache-bias 0 / prefill-cache-bias 0 / 去掉 dense-requant q4_k）。实测应用耗时 31 s / 30 s / 74 s，参数回读正确；GSM8K 同分（19/20），m400 36.26 vs 75–80。
- 注意：overrides 型预设是在当前模板上改，想完全恢复请用 `默认` 这类带完整 `args` 的快照预设。

## 7. 更新前启动测试 + 失败自动回滚

- 脚本 `configs/rtx2060-6gb/update-native-exe.ps1 -NewExe <候选 exe>`：暂停 watchdog → 停 8083 → 候选 exe 拷到 `_upstream\poly15\cand\strata-poly.exe`（连同 DLL，服务端按文件名识别 PolyStrata）→ 在 8086 启测试配置 → 等 `/health.loaded=true` → 发一条 chat 冒烟 → 通过则备份旧 exe、部署、启动 8083 并等 loaded；失败则保留旧 exe 重启 8083。
- 实测通过路径：候选=当前 exe 副本 → 测试 `Hello there, friend.` → 部署 → 8083 loaded（日志 `update-native.log`）。
- 坑记录：候选必须与 DLL 同目录、且文件名必须是 `strata-poly.exe`（否则 server 认为不是 PolyStrata 引擎、会追加 `--vision` 参数而引擎不认）；启动生产用异步 Start-Process（同步调用会因服务器进程继承管道而卡住）。

## 8. 引擎模块：seppia 缝进大肥鱼（2026-12-19）

- 新增 `modules/engines/`：`base.py`（EngineAdapter：health/models/start/stop/chat/smoke + Windows netstat/tasklist 工具）、`registry.py`（扫描 `configs\rtx4090-24gb\*.json` 的 `engine` 字段，动态 import 适配器；`.active` 记当前引擎）、`strata.py`、`seppia.py`、`cli.py`；入口 `tools/bfe_engine.py`（`list | status | use <name> | stop | smoke`）。
- 新增 `configs/rtx4090-24gb/`：`seppia.json`（v0.7.0，hybrid DFlash2+Suffix、kv=fp8、dense=fp8、embed-host on、ctx 1M、thinking-answer-reserve 512、thinking-loop-guard on、带 vision mmproj）、`strata.json`（`serve.server --engine strata --config strata-native-8083.json`）+ `strata-native-8083.json`（= 根目录 `native-8083.json` 的拷贝）+ README。
- 行为：`use` = 按 8083 监听 PID 杀进程树 → 起新引擎 → 等 `/health` → 发一条 chat 冒烟；实测 seppia→strata 28.1 s、strata→seppia 28.2 s。`status` 显示 PID/health/模型名。
- seppia 用 v0.7.0：**v0.8.0 在 24GB 上开不了 1M**（planner 只给 262K/seal2 或 114K/int8；硬开 seal2+1M 会 spill 掉到 104–121 tok/s）。0.7.0 fp8 1M + vision = chat 379.3 tok/s、4K prefill 17,420。v0.8.0 的 262K 是 330.4。
- 新增 `docs/ENGINES.md`（模块设计 / 加引擎三步）、`docs/BENCH-4090.md`（4090 公开数据 + 本机实测；含 seppia README、PolyStrata qwen4.md、PR #7778、lainyzine 六引擎对比、ninfer 等出处）。
- README：文档索引加 3 行 + 新节「引擎模块」。
- .gitignore：加 `.venv/`、`PolyStrata/`、`engine/`、`downloads/`、`logs/`、`.active`、`tmp/`（4090 大件不进 git）。

## 9. 4090 复核 + 1M 满载（2026-12-20）

- docs/BENCH-4090.md 新增「2026-12-20 复核」：--draft-tokens 4/5/6/7 与 --min-confidence 0.3/0.5/0.7 全部在噪声带内；日志 accept/rnd 默认 5.50 = --draft-tokens 7 的 5.50（默认已是 block_size-1=7 的上限）→ 不加参数，保持默认。
- 测量坑：闲置 13 h 后 GPU 从 360 MHz 起频、约 9 s 才到 2.1–2.7 GHz，冷机 bench 读低 15–25%（b26 339）→ 每次测前先 warm-up bench（warm 后 b29/b30/b40 = 370–385）。
- 1M 满载：973,562 prompt tokens（92.8% ctx）→ prefill 274.1 s / 3,551 tok/s、decode 86.8 tok/s，needle 答对；649K → 6,964 tok/s / 64.7 tok/s 也答对。
