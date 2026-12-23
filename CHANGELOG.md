# 更新日志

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

## v1.6.133 — 2026-12-23 21:47

### 用户 21:50 新目标入档（§H）：256K 无损 → 512K → 1M（真 prompt 实测）+ 后台化
- 无损 = 同配置短上下文 decode 的 ≥90%（掉速 ≤10%）且质量门过（28/28 + bench_v2 + acceptance）。
- 差距：256K B84.0→线 75.6（现 69.7；drqhead 74.3 差 1.3）· 512K 线 75.6（现 64.3）· 1M 线 76.1（现 52.0）。
- 后台化：实验全部 run_in_background；不再频繁 pwsh 轮询（每次 pwsh 起 powershell+conhost 闪终端）。

## v1.6.132 — 2026-12-23 21:33

### CANDIDATES §G：视频 BV1f6CnzmEwW → Qwen4-35B-A3B GSQ-RCO 量化（ISTA-DASLab）
- 视频自报：GSQ-RCO 综合 100.2% BF16；IQ2_S≈13GB / IQ3_S≈16GB；LocMod(llama.cpp) + IQ3_XXS + ngram Q8_0；16GB 卡 90+ tok/s。
- 旁证 Strata issue #10531：RTX A2000 4GB + GSQ-RCO-IQ2_S → tuned 35 tok/s（Strata 0.2.35）。→ GSQ-RCO GGUF 在 Strata 系引擎能跑，poly15 要实测。
- 排队 G1 IQ3_XXS · G2 IQ3_S · G3 IQ2_S；3.25–3.5bpw vs UD-IQ4_XS ~4.25bpw → 权重流量 −20%（理论上限抬高）。
- 注意：换权重 →「Q4 UD-IQ4_XS 必须」暂时放宽；该 repo 是 BF16 base（非 abliterated）；采纳前过 gate28。
