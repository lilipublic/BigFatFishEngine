# 更新日志

## v1.6.118 — 2026-12-23 08:50

### 08:50 收尾：夜间（12-22 18:00 → 12-23 08:50）新实验全部无新最好；补 raw JSON；目标「逼近 2060 现实上界」
- 夜间 batch79–87：threads14/window6/lookup0/lookup2/cb07/dcb40/beta/cap/defer-rank2/vram-reserve/expert-swaps/L3_PF/ADAPT_LAG/STAGE_PIN 全输；
  block_size 16→32 重编 65.4 < 69.7（已还原）；UD-Q4_K_XL 混合精度 15.9 tok/s（更慢）→ 不采用。
- 最终最好没变：128K 87.7 · 256K 69.7 · 512K 64.3 · 1M 52.0 · prefill 16K 922.4（benchmarks §104）。
- 新增 docs/data/night-20261222-23-ledger-entries.json（58 条原始记录）。
- 版本表/CHANGELOG 仍严格 5 条（v1.6.114–v1.6.118）；v1.6.113 原文入归档。

## v1.6.117 — 2026-12-23 03:45

### 修正：版本表严格 5 条（v1.6.113–v1.6.117）；v1.6.111 移入归档
- README 版本表删 v1.6.111 行、加 v1.6.117 行 → 只剩 5 条；注里数字 119→120。
- CHANGELOG：v1.6.111 原文移入 docs/CHANGELOG-ARCHIVE.md → CHANGELOG 只剩 5 节。

## v1.6.116 — 2026-12-23 03:44

### 文档瘦身 + 数字刷新：README 版本表只留最新 5 版；CHANGELOG 只留 5 节（其余进 docs/CHANGELOG-ARCHIVE.md）；AGENTS §3.4「不上传垃圾」
- README 版本表：只留 v1.6.111–v1.6.115 五行，其余 → [docs/ITERATIONS.md](docs/ITERATIONS.md) 完整名单。
- CHANGELOG：顶部 5 节留，其余原文 → docs/CHANGELOG-ARCHIVE.md。
- 数字刷新：徽章 128K-87.7、两种运行模式表 87.7、我们做了什么 87.7、本机现状 v1.6.115；28 题加注 256K BasinKV int8 亦 28/28；上下文一节加 2026-12-23 最新注（256K 69.7 / 512K 64.3 / 1M 52.0）。
- docs/VERIFICATION.md、docs/PREFILL.md、docs/ROOFLINE.md 顶部加最新实测注（prefill 16K 922.4）。
- AGENTS §3.4：日志/缓存/大二进制/草稿不上传；版本表瘦身规则。

## v1.6.115 — 2026-12-23 03:43

### UD-Q4_K_XL 混合精度（Q6/Q4）真 256K 实测：15.9 tok/s（远慢于 IQ4_XS 69.7）→ 不采用
- 自己补下载 UD-Q4_K_XL（shard1 sha a61b6957… 通过；shard2 复用）；batch87 同 256K int8 配置只换模型。
- load 191.3s（load timeout 180→600）；1208 experts in VRAM；decode 15.9（96 tok/6056ms；drafts 58/50）prefill 309.1。
- → 不采用。benchmarks §103。

## v1.6.114 — 2026-12-23 00:59

### QAQ(TRIP) 思路的本地实测：路由前瞻/专家预取 4 个开关（L3_PF / L3_PF_TOP / ADAPT_LAG / STAGE_PIN）256K int8 短屏全部不涨（<84.0）→ 不采用
- l3pf 80.42 / l3pf8 79.2 / adaptlag 79.47 / stagepin 82.81 vs base 84.0；docs DETAILS 里这些开关本来就是 B/A <1。
- 混合精度权重要 UD-Q4_K_XL（目录空）→ 本机没有；UD-IQ4_XS 唯一可用。benchmarks §102。

---

> 更早的版本变更（122 个：v1.6.113 及以前）→ **[docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md)**（原文照录）
