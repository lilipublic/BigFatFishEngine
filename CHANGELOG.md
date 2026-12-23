# 更新日志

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

## v1.6.137 — 2026-12-23 22:03

### 新增 docs/SELF-UPGRADE.md：24 小时自升级流程（目标模式）
- 约束：Q4 不换 · 1M（256K→512K→1M）· 三套题 100% 全对（28题 28/28 ✅；bench_v2 64/100 ❌；qwen-local-eval low 11/16 ❌）· 所有上下文速度实测。
- 24h 循环：谷时主控（00-09/12-14/18-24）· 峰时 Qwen4 值班（09-12/14-18）；后台 job 不 poll；每班：看板→选一缺口→设计→后台跑→判读（slots/draft/A-B）→gate→入库。
- 带宽到顶（≥现实上限 95% 且连续 3 方向无收益）→ 交给 395 Qwen4 它搞、向主控汇报。
- 先拿现在这一套（三套题）跑基线确认。
