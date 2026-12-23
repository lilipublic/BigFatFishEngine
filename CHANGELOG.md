# 更新日志

## v1.6.129 — 2026-12-23 20:11

### 用户 20:10 新指令入档（docs/CANDIDATES.md §E）：往理论极限逼 · 无损需过 gate · 多路并发指标 · 大胆试
- 只要没到理论上限（decode ~104 tok/s）就是优化有问题 → 256K/512K/1M 离 104 还远（dr1 256K 75.6 = 73%）；128K 87.7 已贴近现实 85–90。
- 「理论上无损」不能假设：任何提速要过 28/28 + bench_v2 + acceptance。
- 新增多路并发指标（N=1/2/4/8 并发 → aggregate tok/s、per-stream、p95）—— tools 只有单流 m400，需新写并发测速脚本。
- 大胆试；一次一变、同口径对比。
- 顺手把版本表/CHANGELOG 恢复严格 5 条（v1.6.124/123 移入归档）。

## v1.6.128 — 2026-12-23 19:50

### 4090 面板「终止引擎」跟着 BFE_API 的端口走：8080 迁移后 CLI `stop` 默认 --port 8083 空转

- 12-23 引擎迁到 8080 后，面板 `/api/engine/stop` 仍调 `bfe_engine.py stop`（CLI `--port` 默认 8083）→ 点了没反应（只去停了已空的 8083）。`/api/engine/start` 走 `use <active>`，用配置里的 port，没这条问题。
- 修：`const okSpawn = bfe(['--port', (new URL(API).port || '80'), 'stop']);` — 跟随 `BFE_API` 的端口（默认 8080）。
- 文件：`dashboard/dashboard-v3.mjs`。本会话在 DSH 沙箱里 python 子进程 taskkill 受限（停完仍被占），端口参数已确认传到（返回「停 8080 的 4090 引擎」）；真实环境待终验。

## v1.6.127 — 2026-12-23 16:46

### 候选后选项 docs/CANDIDATES.md：2060 未试旋钮 A1–A11 + 同标准引擎对比表（给 395 Qwen4 执行代理的排队清单）
- A1 defer-rank 1 · A2 stage-ahead 512 · A3 DFlash2 窗口 6 · A4 dense-requant q4_k+head · A5 READ_MIB 2048 · A6 关思考+采样 · A7 128K --kv q4_0（新）· A8 128K kv int8/int8k · A9 1M 深上下文旋钮 · A10 basinkv-cap 7/9/10 · A11 若 A7 好再上。
- 用户 16:50：这些想法全保留作后选项，让 395 的 Qwen4 直接去干；**24h 不用停（免费）**；主控只验收。
- B 引擎同标准对比表（native / BasinKV int8 / wht4 / KVMem / seppia sm75 / appergb prefill 变体）；C 质量门；D 已否清单。

## v1.6.126 — 2026-12-23 16:17

### 统一上架规则：catalog/engines.json；一键部署 = 扫描设备 → 列本机实测引擎/速度 → 用户选择 → 下载启动
- 新增 catalog/engines.json（schema 1）：machines（gpu_match）+ engines（rtx2060 三档：native 128K 87.7 / BasinKV int8 589824 69.7–64.3 / wht_int4 1M 52.0，均带 evidence=实测 + source）+ other_machines（4090/ThinkBook 参照）。
- deploy/oneclick-2060.ps1：nvidia-smi 扫描→匹配机型→打印候选表（含 ctx/decode 中位/evidence）→ 输入编号（或 -Engine <id> 跳过交互）→ 用该条目的 config/expert_profile/arg_override 生成 8083 配置。
- 新增 configs/rtx2060-6gb/expert-profile-work.bin（1M 档用，148,141 B sha C2DF5845…）+ docs/CATALOG.md；AGENTS §3.5「引擎/档位统一登记」。
- 验证：-Engine rtx2060-poly15-basinkv-int8 → 配置含 --basinkv、max-context 589824；-Engine …-1m-wht4 → wht_int4、1048576、expert-profile-work.bin；native→131072。

## v1.6.125 — 2026-12-23 16:14

### 一键部署：`一键部署.cmd`（下引擎+模型 32GB → 写配置 → 启动 8083）；`一键启动.cmd`；版本表恢复严格 5 条
- 新增 deploy/oneclick-2060.ps1 + deploy/start-2060.ps1 + 根 一键部署.cmd / 一键启动.cmd + docs/ONECLICK.md + configs/rtx2060-6gb/expert-profile-trained.bin。
- 下载：PolyStrata v0.2.20-poly.15 Windows zip (121,144,848 B) + 源码 zip → terminal；模型 UD-IQ4_XS 两片（20,516,282,464 / 11,520,258,240 B，sha256 7cfc30e5… / 419b9385…）；curl -C - 断点续传 + sha 校验。
- 修：启动缺 cublas64_13.dll → pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96 + PATH 加 nvidia\cu13\bin\x86_64。
- 验证：测试安装目录（hardlink exe + 复制 terminal + 真模型）跑 start-2060.ps1 → 8083 loaded max_context 131072（109 s 含 pip 401.9MB 下载）。全新从零下载链路未在干净机器端到端验证。
- 版本表恢复严格 5 条（v1.6.121–v1.6.125）：把 v1.6.120 / 119 / 118 / 117 的 README 行删掉、CHANGELOG 段落原文搬到 docs/CHANGELOG-ARCHIVE.md。benchmarks §108。
