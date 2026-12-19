# 版本迭代说明（大肥鱼引擎）

> 一个表看清：每个版本改了什么、哪次实测触发的、实测结果如何。
> 最新版本看 `VERSION`；细节在 `CHANGELOG.md` 与 `docs/benchmarks.md`。

## 版本时间线

| 版本 | 日期 | 一句话 | 主要内容 | 实测依据 |
|---|---|---|---|---|
| **v1.1.0** | 2026-12-19 | 更正 1M 说法 + 上下文长度可选 | README/QUICKSTART 改正「1M 上下文」；面板预设新增 上下文 128K / 256K / 512K / 1M；新增 `docs/VERIFICATION.md`、`docs/benchmarks.md` §27 | 6GB 默认 133K 上限；`--vram-reserve-mib 512` → 150K；+`--kv-resident 32768` → 333K |
| **v1.2.0** | 2026-12-19 | ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB）专项配置 | `configs/thinkbook-16-g6-plus-4060-8gb/`（128K、`--vram-physical`、`--prompt-batch 2048`、`--threads 12`、无 `--expert-profile`）；README「机型配置」表 | **未实机验证**；外部实机 4060 Laptop ≈ 50 tok/s（§28）|
| **v1.3.0** | 2026-12-19 | 一键优化 | `tools/optimize.mjs`、`tools/m400.mjs`、`docs/OPTIMIZE.md`（含给 AI 的提示词）；面板「⚡ 一键优化」+ `/api/optimize` | 分析/建议跑通；应用→复测→回滚流程见 OPTIMIZE.md |
| **v1.4.0** | 2026-12-19 | RTX 4090 24GB 适配 | `configs/rtx4090-24gb/`、`modules/engines/`、`tools/bfe_engine.py`（seppia ↔ strata 命令切换）、`docs/ENGINES.md`、`docs/BENCH-4090.md`；README 机型配置补 4090；optimize.mjs 认 4090 | 4090：seppia v0.7.0 379.3 tok/s（prefill 17,420）/ strata 283.8（7,853）|
| **v1.5.0** | 2026-12-20 | **1M 上下文首次端到端通过** | README/benchmarks §27 更新 | 1,044,507 token HTTP 200：prefill 12,095.7 s（86.4 tok/s 平均），8 token 421 ms（19.0 tok/s），总 12,097 s = 3h21m（`--vram-reserve-mib 512 --kv-resident 32768`）|
| **v1.5.1** | 2026-12-20 | 冲 100 第 1 轮（v1–v8） | benchmarks §29 | 8 个变体没有一个超过基线 81.94；最高 82.80 在噪声内 → 目标 100 未达成 |
| **v1.5.2** | 2026-12-20 | 冲 88 第 2 轮（v9–v20）+ Agentic387 思路 | `docs/AGENTIC387-IDEAS.md`、benchmarks §30 | `--cache-bias 1.2` → 87.79 但 28 题 16/28（否）；`--cold-q2-lut` 84.95 但 24/28（否）；cold-lut 更慢 → 88 未达成 |
| **v1.5.3** | 2026-12-20 | 版本迭代说明（本文件） | `docs/ITERATIONS.md` + README 索引 | — |

## 性能迭代全记录（m400 中位，8085 临时实例，IQ4_XS）

基线（生产配置）：**81.94**（§29 v1）／另一轮 81.13（§30 基线），日常 80–84。

### 第 1 轮：目标 100（§29，v1–v8）

| 编号 | 改动（相对生产） | m400 中位 | 结论 |
|---|---|---:|---|
| v1 | 基线复测 | 81.94 | — |
| v2 | `--prompt-batch 2048` | 82.80 | 噪声内（prefill +4.2%）|
| v3 | v2 + `--stage-ring 1` | 81.58 | 无 |
| v4 | v3 + `--stage-next 1` | 80.21 | 无 |
| v5 | v2 + `--lookup 2` | 80.43 | 无 |
| v6 | v2 + `--ple-direct` | 72.03 | 慢 |
| v7 | v2 + `--draft-vocab-file …draft_vocab.bin` | 79.59 | 无 |
| v8 | v2 + `--stochastic-mtp --leviathan` | 76.20 | 慢 |

### 第 2 轮：目标 88（§30，v9–v20；都带 `--prompt-batch 2048`）

| 编号 | 改动 | m400 中位 | 质量门 |
|---|---|---:|---|
| v9 / v10 | `--tail-skip 5` / `6` | 78.19 / 80.15 | — |
| v11 | `--cache-bias 0.6` | 84.64 | 未测 |
| v12 | `--cache-bias 0.7` | 85.66 | 未测 |
| v13 | `--draft-cache-boost 2.5` | 78.47 | — |
| v14 | `--expert-swaps 192` | 80.16 | — |
| v15 / v16 | `--threads 11` / `13` | 79.55 / 79.97 | — |
| v17 | `--cache-bias 0.8` | 85.17 | 未测 |
| v18 | `--cache-bias 0.9` | 86.46 | 未测 |
| v19 | `--cache-bias 1.0` | 85.18 | 未测 |
| v20 | `--cache-bias 1.2` | **87.79** | **28 题 16/28 → 否** |

另（§30 同轮）：`--cold-lut`（同档 T-MAC）77.17（更慢，否）；`--cold-q2-lut` 三批中位 84.65/84.95/87.79 → **28 题 24/28 → 否**（基线 28/28）。

**至今为止：还没有一个「不掉智力」的配置超过 ~84。** 生产保持「默认（视频配方）」，不采纳任何这些实验值。
（`--cache-bias 0.6–0.9` 的 28 题质量还没跑，是下一步。）

## 发版怎么做（本仓库约定）

1. 改 `VERSION`（如 1.5.3）、`CHANGELOG.md` 顶部加一节（日期 + 改了什么）。
2. README 顶部 `> **版本：v1.5.3**` 同步。
3. `git commit` → `git push origin main` → `git tag -a v1.5.3 -m …` → `git push origin v1.5.3`。
4. 实测数据写 `docs/benchmarks.md`（新 §），不要只写在 commit message 里。
