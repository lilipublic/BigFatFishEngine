# 更新日志

## v1.6.142 — 2026-12-24 01:39

### 更正 v1.6.141 的 § 编号（并发正文补进 §111）+ 记上游巡查 §112
- v1.6.141 写「benchmarks §110」有误（§110 是 ThinkBook 那节）→ 多路并发正文写进 **§111**；README/ITERATIONS 引用已改。
- **§112 上游更新检查 2026-12-24 01:35**：poly.17 已发；poly.16 已 build，256K 短屏 84.0 vs 84.3 持平 → 真 256K needle A/B 在跑；basalt v1.1.0 拆解；seppia v0.8.3 等。
## v1.6.141 — 2026-12-24 00:52

### 多路并发 `--batch 2` 采纳（gate28 28/28 ✅）：aggregate 86→107 tok/s（+25%）
- 新指标 多路并发（concbench.mjs）：N=1/2/4/8/16。默认串行 ~85–88；`--batch 2` 单流 86 不掉、aggregate 107 到 N=16（+25%）；batch4/8 可到 115/127.5 但 single-stream −5~8%；batch12 无优势。
- 生产 native 模板加 `--batch 2` → 8083 loaded 131072 确认；gate28 28/28（genTps 94.03）。
- 原始 docs/data/concurrency-2060-20261224.json；benchmarks §110。
## v1.6.140 — 2026-12-24 00:22

### 用户 00:20 改：**能同时开工的就同时开工**（并行原则）
- docs/SELF-UPGRADE.md §2：Qwen4 24h 都可以干（免费）→ 谷时主控在干活的同时也同时给 Qwen4 派可独立做的活（调研/草稿/算账/写脚本）；峰时 Qwen4 单独值班。不是二选一。
## v1.6.139 — 2026-12-23 22:31

### 用户 22:30 上传纪律：**只上传「提升」的部分**；负结果不上传（留本地）
- AGENTS §3.4 加：没提升的不上传（不写 benchmarks §、不写四件套、不 commit/push）；上传只保留「哪个配置提升了多少 + 可复现数据」。
- docs/SELF-UPGRADE.md §6 同步。
- 已装社区插件 @mrweicodes/dsh-loop-guard 1.0.13（Qwen4 思考循环守护，缓解用；模型问题非插件 bug）。

## v1.6.138 — 2026-12-23 22:24

### 用户 22:25 改硬门：三套题 100% → **28 题全对**；三套题基线 fresh 留参考
- 硬门：tools/bench28_effort.mjs（thinking on, maxtok 1200）→ 28/28。22:14 fresh 生产 8083：**28/28 ✅**。
- 三套题 100% 以后再做暴力测试（参考 fresh：bench_v2 62/100 thinking off macro 62.3%; qwen-local-eval none/low/xhigh 见 docs/data/*2215.json）。
- docs/SELF-UPGRADE.md §3/§4 改写。
