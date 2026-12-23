# 更新日志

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

## v1.6.136 — 2026-12-23 21:59

### CANDIDATES §I：视频 BV1Z2UgzhEM6（沈三殊 · 1394t/s）→ engine-tuning-kit 方法评估
- kernel-iteration 可试（有源码/编过 sm75；GPU util 91–93%、UP 自说 ~10%）；rk4v4 4.375bit KV 低优先（我们 128K 是权重带宽墙）；session-hydration可借；1394 数字是别人机器不可搬。
- UP 原话：strata/basalt 已非常极限，收益大约 10%。

## v1.6.135 — 2026-12-23 21:54

### 用户 21:56：**不采用 Q3 权重** —「不要不能 Q3，除非你用它制造我自己的 Q4」
- §G：G1/G2/G3（直接下 GSQ-RCO Q3 权重）取消。
- 改为 G4：借 GSQ-RCO 方法（GSQ + RCO 每张量预算分配）对我们自己的 abliterated 权重量化出「自己的 Q4」（~4.25bpw）→ 先只读调研可行性。
- 附 GSQ-RCO 官方评测数字（xhigh）：IQ3_XXS 五题均 76.08 vs BF16 75.91（100.2%，噪声内）；IQ3_S 98.4%；Q2_K_XL 96.0%；IQ2_S 95.3%。

## v1.6.134 — 2026-12-23 21:49

### 用户更正：**「几乎无损」= 掉速 <5%**（D≥0.95·B）→ §H 线重算
- 256K 线 ≥79.8（B84.0；drqhead 74.3 差 5.5）· 512K ≥79.8（现64.3）· 1M ≥80.3（B84.55；现52.0）。
- 标准仍要：真 prompt 实测 + 质量门（28/28、bench_v2、acceptance）。
