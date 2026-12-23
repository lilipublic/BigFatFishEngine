# 更新日志

## v1.6.132 — 2026-12-23 21:33

### CANDIDATES §G：视频 BV1f6CnzmEwW → Qwen4-35B-A3B GSQ-RCO 量化（ISTA-DASLab）
- 视频自报：GSQ-RCO 综合 100.2% BF16；IQ2_S≈13GB / IQ3_S≈16GB；LocMod(llama.cpp) + IQ3_XXS + ngram Q8_0；16GB 卡 90+ tok/s。
- 旁证 Strata issue #10531：RTX A2000 4GB + GSQ-RCO-IQ2_S → tuned 35 tok/s（Strata 0.2.35）。→ GSQ-RCO GGUF 在 Strata 系引擎能跑，poly15 要实测。
- 排队 G1 IQ3_XXS · G2 IQ3_S · G3 IQ2_S；3.25–3.5bpw vs UD-IQ4_XS ~4.25bpw → 权重流量 −20%（理论上限抬高）。
- 注意：换权重 →「Q4 UD-IQ4_XS 必须」暂时放宽；该 repo 是 BF16 base（非 abliterated）；采纳前过 gate28。

## v1.6.131 — 2026-12-23 20:32

### ThinkBook 4060 8GB depth curve + A 组旋钮 OOM 记录：128K acceptance overall 60.92，256K/512K A 组全 OOM
- 128K 基线（native q8_0 KV）：acceptance predictable 76.41 / general 56.20 / complex_code 62.00 / overall 60.92 median；needle 128K prefill 682.4 tok/s；prefill_bench 1K/4K/16K = 311.05 / 541.2 / 777.2 tok/s（log_read）；m400 client-side 54.43 median。
- 256K BasinKV cap4：m400 39.62 median；defer-rank=1 OOM。
- 512K cap4：defer-rank=1 / stage-ahead=512 / dense-requant q4_k+head 全 OOM（§107 已记录 91.6 engine needle）。
- 结论：4060 8GB 上 512K BasinKV cap4 已显存饱和，A 组旋钮（2060 6GB 清单）在 256K/512K 不成立。
- benchmarks §110。

## v1.6.130 — 2026-12-23 20:12

### CANDIDATES §F：Hexue3/qwen4-basalt-optimized（用户转来，暖雪的思路）→ 只借思路，安排 3 项测试
- 他们：RTX 5060 Ti 8GB / i5-14600K；自编译 exe 只编 sm_120（50 系）→ 2060 sm75 跑不了；模型 Swift-Heretic Basalt NVFP4。数字不当自己的。
- 新排队：**F1 --tail-skip 5/6/8**（他们的 route-tail-skip 6：+18~23% 但质量 −2 题、有损 → 必过 gate）· **F2 --swap-adaptive** · **F3 --prompt-cache-every/--prompt-cache**。
- 不可借：gu8 AVX-VNNI（i7-10700 无）、pool-affinity/pool-workers、adapt-*、suffix-draft（poly15 无此开关）、conv-cache 磁盘水合（无）。
- dflash2 已否（256K 真 63.4）。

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
