# 候选后选项 · CANDIDATES（2060 / 大肥鱼引擎）

> 用户 2026-12-23：「把刚刚那些想法全部都保留一下，做后选项，让他直接去干」。
> 给执行代理（**395 的 Qwen4**：DSH 会话 `session-f60a798c-afba-4e4b-a08a-f587147c30df`，provider `local` → 网关 395 auto）的排队清单。
> **24h 都可以干（免费），晚上不用停。** 主控（DeepSeek 账号）只负责验收。
> 规则：一次只改一个变量 → 先短屏 m400（3×400 中位）→ 有苗头再真 prompt（256K ~15 min；1M prefill ~2.8h）。
> 新结果写 docs/benchmarks.md 新 § + 四件套 + `node tools/upload_gate.mjs` PASS + push/tag。已测过的数在 docs/benchmarks.md §1–§109。

## A. 2060 — 还没试过的旋钮（来自 Qwen4-8G-Turbo v1.2.0 / 4090 配方；poly15 `--help` 证实存在）

| # | 候选 | 说明 | 状态 |
|---|---|---|---|
| A1 | `--defer-rank 1` | 我们只试过 2（60.3）/4（77.95） | 未试 |
| A2 | `--stage-ahead 512`（默认 1024；配 `--stage-ring 1 --stage-next 1`） | prefill 级别实验，~15 min | 未试 |
| A3 | **DFlash2 窗口 6** | 之前 DFlash2 只测了默认窗口 | 未试 |
| A4 | `--dense-requant q4_k+head` | 现在用的 `q4_k` 不带 head | 未试 |
| A5 | `STRATA_POLY_READ_MIB=2048` | prefill 最好用的是 512 | 未试 |
| A6 | 默认关思考；采样 temp 0.7 / top_p 0.8 / top_k 20（开思考 1.0 / 0.95 / 20）；`--draw-temp 0.7` 草稿温度 | 对齐 4090 配方（采样是正确性/口径，不是速度）| 未试 |
| A7 | **128K 原生 `--kv q4_0`**（不用 BasinKV） | 256K q4_0 KV 试过 OOM（135,168 行）；128K 可能装得下且 KV 带宽减半 → 冲 128K ≥90 | 未试（新想法）|
| A8 | 128K `--kv int8` / `int8k` | 同上 | 未试 |
| A9 | **1M 深上下文旋钮**：`--basinkv-beta / cap / resident / index` 在 1M 从未扫过 | 1M ~2.8h/次 | 未试 |
| A10 | `--basinkv-cap` 7 / 9 / 10（256K 只测了 6/8/12） | 细扫 | 未试 |
| A11 | q4_0 KV + 32K/64K 小 ctx 的 128K 原生？ | 若 A7 好再上 | 未试 |

## B. 把各引擎拉到同一标准 → 再决定选谁（用户 12-23 原则：别被选定的引擎框死）

| 引擎/档位 | 现状（m400 中位 decode）| 还缺 |
|---|---:|---|
| PolyStrata poly.15 native 128K | 87.7 | 冲 90；bench_v2 / acceptance |
| BasinKV int8 256K / 512K | 69.7 / 64.3 | gate28 28/28 已有；bench_v2 / acceptance |
| BasinKV wht_int4 1M | 52.0 | 同上 |
| KVMem v0.20.poly1 | 回退模式 | 统一口径重测 |
| seppia sm75 v0.6.4 | 34.3（无 drafter）| 统一口径重测 |
| appergb sm75 exe | prefill 922.4 | 只当 prefill 变体 |

**同一口径** = m400 3×400 中位（+ 真 prompt 数值）+ 28 题质量门 + bench_v2。

## C. 流程 / 质量候选
- depth curve（128K → 256K → 512K → 1M）掉速台阶
- acceptance / bench_v2 质量门（还没跑过）
- 任何有望的配置先过 28/28 + bench_v2 才动生产 8083

## D. 已否（别重复）
- 256K int8：threads14 63.5 / window6 59.0 / lookup0 61.2 / lookup2 60.9 / cache-bias0.7 66.8 / draft-cache-boost4.0 61.5 / defer-rank2 60.3 / beta0.05 68.6 / beta0.20 65.4 / cap6 57.1 / cap12 62.1
- block32 65.4（源码重编，已还原）· L3_PF 80.42 / L3_PF_TOP 8 79.2 / ADAPT_LAG 79.47 / STAGE_PIN 82.81（短屏）
- UD-Q4_K_XL 15.9 tok/s · native 256K `--kv q4_0` OOM 于 135,168 行 · `--basinkv-qsa` 62.1 · kv-block-cache · qsa
- prefill 组合（threads16/pb2560/ahead2048/vphys）无超 922.4
- 其它见 docs/benchmarks.md §94–§109

## E. 用户 2026-12-23 20:10 新指令：往理论极限逼 + 多路并发 + 大胆试

1. **「只要没到理论上限，就是优化有问题」→ 往 roofline 逼**
   - decode 理论上限 ~104 tok/s（CPU DDR4-2933 46.9 GB/s ÷ 0.449 GB/token；现实 85–90；GPU 336÷2.2=153）
   - 128K 87.7 已贴近现实墙；**256K / 512K / 1M 离 104 还远**（dr1 真 256K 75.6 = 73% 理论 → 还有空间）
   - prefill 16K 922.4 → 看 docs/PREFILL.md 的 roofline，往 1000 逼
2. **「理论上无损」不能假设** —— 任何提速都要过 gate（28/28 + bench_v2 + acceptance）；有损的（defer-rank / q4_0 KV / 低比特专家）必须证明不掉质量。
3. **多路并发（新指标）**：N 个并发请求（1 / 2 / 4 / 8 …）下的**总吞吐 aggregate tok/s**、per-stream tok/s、p95 延迟 —— 能提越高越好。现在 tools 只有单流 m400，要先写并发测速脚本。
4. **大胆试**：候选不设限（A 表 + 新想法），但一次一变、同口径对比、有苗头就真 prompt + gate。
