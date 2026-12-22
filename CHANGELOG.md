# 更新日志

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

## v1.6.113 — 2026-12-23 00:47

### 「超 MFlashKV」尝试 1：BasinKV block_size 16→32 源码改动+sm75 重编，256K 65.4 < 69.7 → 回滚
- MFlashKV 本体（Linux/SM80+/NVMe 内核模块）2060 Windows 跑不了；借其 block-sparse 思路改 BasinKV 的 block_size 16→32。
- 重编成功（82,388,992 B）；真 263,283 prompt：decode 65.4（drafts 103/77）、prefill 318.3 → 比 69.7 差 → 还原 block16 源码+exe，8083 还原 native。
- benchmarks §101。

## v1.6.112 — 2026-12-23 00:01

### 目标改为「逼近 2060 现实上界」（用户 00:20 定；不再硬追 ≥80 / 1000 / 1 亿 token/s）
- 依据 docs/ROOFLINE.md：decode 理论 104 tok/s（现实 85–90）；1e8 prefill 需 ~760 PFLOPS（2060 的 1.5 万倍）→ 物理不可达。
- 现有最好：128K 87.7 / 256K 69.7 / 512K 64.3 / 1M 52.0 / prefill 16K 922.4；继续逼近上界。
- AGENTS §3.2 加注。benchmarks §100。

## v1.6.111 — 2026-12-22 23:58

### 256K 真 prompt：defer-rank 2 = 60.3、lookup 2 = 60.9（都 < 69.7）→ 不采用
- batch84：dr2 60.3；lookup2 60.9；baseline 69.7。
- 256K 最好仍 BasinKV int8 + sphere 69.7；batch83/84 无提升。benchmarks §99。

---

> 更早的版本变更（119 个：v1.6.110 及以前）→ **[docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md)**（原文照录）
