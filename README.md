<div align="center">

# 大肥鱼引擎 · BigFatFish Engine

**一张 6 GB 老显卡，在本地跑 Qwen4-35B-A3B。** 生产 8083 = **PolyStrata 原版 native**（ctx 131072 · images true）。**按上下文点一下选最优（2060 面板 4 个档位按钮）：128K native 87.7 · 256K BasinKV int8 69.7 · 512K BasinKV int8 64.3 · 1M wht_int4 52.0**；prefill 16K 最好 **922.4**（`STRATA_POLY_READ_MIB=512` + `--stage-ring 1 --stage-next 1`）。3 个引擎可选：native poly.15 / KVMem v0.20.poly1 / sm75 seppia v0.6.4（面板「引擎 N/3 ▾」，各带优/劣）。

[![License](https://img.shields.io/badge/License-Apache--2.0-16a34a)](LICENSE)
![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20Linux-475569)
![GPU](https://img.shields.io/badge/GPU-RTX%202060%206GB%20tested-0f766e)
![Speed](https://img.shields.io/badge/m400-75--84%20tok%2Fs-2563eb)

[小白三步走](docs/QUICKSTART.md) · [实测数据](docs/benchmarks.md) · [**版本迭代**](docs/ITERATIONS.md) · [**AI 更新规则**](AGENTS.md) · [GPU 支持](docs/GPU-SUPPORT.md) · [模型下载](#模型下载)

</div>

> **版本：v1.6.115** · **版本迭代说明 → [docs/ITERATIONS.md](docs/ITERATIONS.md)** · 更新点见 [CHANGELOG.md](CHANGELOG.md) · 声明核对见 [docs/VERIFICATION.md](docs/VERIFICATION.md)

---

> [!TIP]
> **第一次折腾本地大模型？** 直接看 **[docs/QUICKSTART.md](docs/QUICKSTART.md)**（小白三步走）：从下载引擎、下载模型、改配置到聊天，全流程带截图级说明 + 常见问题。本文是给折腾党看的数据和细节。

## 📋 版本迭代说明

**完整版本时间线 + 每次性能迭代的实测 → [docs/ITERATIONS.md](docs/ITERATIONS.md)** · 逐版本变更 → [CHANGELOG.md](CHANGELOG.md)

| 版本 | 日期 | 一句话 |
|---|---|---|
| **v1.6.115** | 2026-12-23 03:43 | **UD-Q4_K_XL 混合精度真 256K：15.9 tok/s < IQ4_XS 69.7 → 不采用** | benchmarks §103 |
| **v1.6.114** | 2026-12-23 00:59 | **QAQ(TRIP) 思路本地实测：L3_PF/L3_PF_TOP/ADAPT_LAG/STAGE_PIN 全部不涨** | benchmarks §102 |
| **v1.6.113** | 2026-12-23 00:47 | **超 MFlashKV 尝试1：BasinKV block_size 16→32 重编 → 256K 65.4 < 69.7 回滚** | benchmarks §101 |
| **v1.6.112** | 2026-12-23 00:01 | **目标改为「逼近 2060 现实上界」**（不再硬追 ≥80 / 1000 / 1 亿）| benchmarks §100 |
| **v1.6.111** | 2026-12-22 23:58 | **256K 真 prompt dr2 60.3 / lookup2 60.9 < 69.7** | benchmarks §99 |
| **v1.6.110** | 2026-12-22 23:25 | **256K int8 短屏 batch83：只 defer-rank 2 名义 +0.4%** | benchmarks §98 |
| **v1.6.109** | 2026-12-22 23:06 | **256K int8 最后 4 个 BasinKV 旋钮全 < 69.7** | benchmarks §97 |
| **v1.6.108** | 2026-12-22 21:56 | **真 256K 验证 cb07/dcb40 = 66.8/61.5（<69.7）→ 短屏赢家不成立** | benchmarks §96 |
| **v1.6.107** | 2026-12-22 21:24 | **256K int8 短屏 7 臂：只 cb07/dcb40 微超 → 上真 256K** | benchmarks §95 |
| **v1.6.106** | 2026-12-22 21:05 | **256K int8 再扫 4 旋钮全部 ≤69.7** | benchmarks §94 |
| **v1.6.105** | 2026-12-22 20:06 | **口径更正：「≥80」= decode 中位数，不是平均** | benchmarks §93 |
| **v1.6.104** | 2026-12-22 20:06 | **256K BasinKV int8 质量门 28/28** | benchmarks §92 |
| **v1.6.103** | 2026-12-22 19:59 | **prefill 组合 5 变体：无新最好（vphys 922.4 追平）** | benchmarks §91 |
| **v1.6.102** | 2026-12-22 19:48 | **`--basinkv-qsa` 256K 62.1（baseline int8 69.7）→ 不采用** | benchmarks §90 |
| **v1.6.101** | 2026-12-22 19:31 | **kv-block-cache 256K plain 187.5/54.2 远不如 BasinKV int8** → main 新默认值 2060 全部无收益 | benchmarks §89 |
| **v1.6.100** | 2026-12-22 19:06 | **appergb main 新默认值 2060 短屏：m400/prefill 全部无收益** | benchmarks §88 |
| **v1.6.99** | 2026-12-22 16:25 | **1M 满上下文 1,038,434 token 过 needle；官方 4090 262K benchmark 复现 80–81%；视频 BV1GuU6zuEKD** | — |
| **v1.6.98** | 2026-12-22 15:26 | **4090 面板按 DASHBOARD-STANDARD 统一标准**：引擎 5 选 1 列表（优/劣 数字 · ← 当前 · ★ seppia070 最优解 · 编号切换）+ 补回 loadEngMode | benchmarks §87 |
| **v1.6.97** | 2026-12-22 15:06 | **GitHub 基础信息（README 首屏/实测/面板）更新到当前状态** | — |
| **v1.6.96** | 2026-12-22 15:04 | **2060 dashboard 同样存在 ≥150 阈值 bug → 改 ≥50** | benchmarks §86 |
| **v1.6.95** | 2026-12-22 14:53 | **修「打开聊天」**：chat.html 进仓库 + 相对路径，仓库版 /chat 200 | benchmarks §85 |
| **v1.6.94** | 2026-12-22 15:25 | **4090 唯一最优引擎**：best:true → 面板只认 seppia070；速度门槛 ≥150→≥50（修 200 显示 bug） | 重启后 quick bench 中位 412.8（此前 259.7） |
| **v1.6.92** | 2026-12-22 14:49 | **删掉旧参数预设下拉 + 保存预设**（native-only，已被 4 档按钮取代）| benchmarks §84 |
| **v1.6.91** | 2026-12-22 14:48 | **大肥鱼工作台侧栏改为可选**：默认隐藏，`BFE_DAYU=1` 才显示 | benchmarks §83 |
| **v1.6.90** | 2026-12-22 14:45 | **2060：按上下文档位一键切最优配置**（128K native / 256K·512K BasinKV int8 / 1M wht4）→ 见 dashboard-v3-2060.mjs | benchmarks §82 |
| **v1.6.89** | 2026-12-22 15:05 | **4090 特供版**：引擎选择器/启停/跑分全接 4090 引擎模块（seppia070 当前最优 · 1M · DFlash2-only），隐藏 2060 专用按钮 | — |
| **v1.6.88** | 2026-12-22 14:55 | **dashboard-v3 4090 适配版**：无 /metrics 时自动回退 /v1/stats + /v1/logs，MODEL_ROOTS 加 D:\seppia\models | — |
| **v1.6.87** | 2026-12-22 14:35 | **dashboard 引擎选择：列表选择器**（共 3 个 + 每个优/劣）| benchmarks §81 |
| **v1.6.86** | 2026-12-22 14:15 | **澄清两个面板**：8095 是 dashboard-v3（3 引擎可选）；`dashboard/panel.mjs` v1.6.17 是旧极简便携版（别混）| — |
| **v1.6.85** | 2026-12-22 14:06 | **watchdog 文案修正**：读 .engine-mode，不再硬编码 KVMem | benchmarks §80 |
| **v1.6.84** | 2026-12-22 14:20 | **4090 回 0.7.0 定版 + vision 开**；0.8.2 追加 3 组仍不敌；面板从 GitHub 拉新 | benchmarks §79 |
| **v1.6.83** | 2026-12-22 13:22 | **午间收官（2060）：appergb 新 exe 512K 60.2（旧 64.3）无收益**；8083 还原 native | benchmarks §78 |
| **v1.6.82** | 2026-12-22 | **公平对决：0.7.0 @1M 比 0.8.2 快 6–11%** → 生产切回 0.7.0（新模块 `seppia070`，DFlash2-only，中位 429.8 / 平均 546.9）；0.8.2 的 37/40 层无 CLI 可修 |
| **v1.6.81** | 2026-12-22 | **4090 seppia 0.8.2 @1M 修好**：`--kv-host-budget 2gb` + `--embed-host off --draft-tokens 15` → **377.3 中位 / 487.0 平均**；新模块 `seppia082` |
| **v1.6.53** | 2026-12-21 | **ThinkBook 结项归档**：~99 方案 = 128K warm；配置/脚本/数据全进库（`configs/thinkbook-16-g6-plus-4060-8gb/`）|
| **v1.6.80** | 2026-12-22 12:30 | **appergb 新 patch prefill 922.4（新最好）；月下雪包 512K 65.7（prefill 504.6）**；256K 无损 −17.7% 未达 | benchmarks §76 |
| **v1.6.79** | 2026-12-22 12:24 | **dashboard-v3：引擎选择 2→3**（native poly.15 / KVMem / sm75 seppia），界面验证通过 | — |
| **v1.6.78** | 2026-12-22 09:06 | **夜班收官：1M int8 47.8 tok/s**（<52.0 wht_int4）；今晚最好 512K 64.3 / 256K 69.7 / prefill 908.8 — **≥80 未达成** | benchmarks §75 |
| **v1.6.77** | 2026-12-22 06:08 | **BasinKV 512K int8 = 64.3 tok/s**（+2% 噪声，没到 80）；1M int8 已开跑（ETA ~08:55–09:00）| benchmarks §74 |
| **v1.6.76** | 2026-12-22 05:17 | **seppia v0.8.2 sm75：s8tc OFF 更慢（回 ON）；质量门 27/28@400（co3 真错）** | benchmarks §73 |
| **v1.6.75** | 2026-12-22 05:11 | **更正 v1.6.74 半套**（NameError 导致 VERSION/README/ITERATIONS 未更新）；补行，gate 加「第一节=当前版本」检查 | — |
| **v1.6.74** | 2026-12-22 05:11 | **seppia v0.8.2 sm75 真 512K prompt 通过**（host-KV 实测）：decode 20.41 / prefill 229.98 tok/s | benchmarks §72 |
| **v1.6.73** | 2026-12-22 03:50 | **BasinKV host KV int8 → 256K 69.7 tok/s**（+15.6% vs wht_int4 60.3）| benchmarks §71 |
| **v1.6.72** | 2026-12-22 02:37 | **更正**：v1.6.71 gate FAIL 后仍 push（通配符路径）→ 改具体文件，gate PASS | — |
| **v1.6.71** | 2026-12-22 02:36 | **prefill 扫描 16 臂：最好 908.8 @16K**（pb2048 886–902.5；stage-ring 908.8）；离 1000 差 ~10% | benchmarks §70 |
| **v1.6.70** | 2026-12-22 02:01 | **prefill 基线 + prompt-batch 2048**：16K 853.4 → 902.5（+5.8%），未到 1000 | benchmarks §69 |
| **v1.6.69** | 2026-12-22 01:57 | **seppia v0.8.2 sm75 第二轮**：host-KV tier+planner → drafter+ctx 524288 可行（33–35 tok/s，仍慢于旧 71.9）| benchmarks §68 |
| **v1.6.68** | 2026-12-22 01:44 | **threads 快筛无收益**：CPU 44.9–55.5% 没吃满；t10 79.08 / t8 79.52 / t14 80.16 / t16 78.48 | benchmarks §67 |
| **v1.6.67** | 2026-12-22 01:36 | **BasinKV 256K cap 扫描**：cap8 甜点 60.3；cap4 39.6 / cap16 45.2 → 调 cap 不是到 80 的路 | benchmarks §66 |
| **v1.6.66** | 2026-12-22 01:02 | **seppia v0.8.2 sm75 编译+冒烟通过**：无 drafter、ctx 65536、decode 34.3 tok/s；6GB 装不下 drafter/512K（上游限制）| benchmarks §65 |
| **v1.6.65** | 2026-12-22 00:56 | **BasinKV 256K = 60.3 tok/s（<80 未达）**：真 263,283 prompt、prefill 822.1 s @320.3、decode 60.3 | benchmarks §64 |
| **v1.6.64** | 2026-12-22 00:41 | **BasinKV 1M 跑通：52.0 tok/s**（真 1,029,081 prompt、needle ok）；仍 <60；掉速 −38.5% 未达标 | benchmarks §63 |
| **v1.6.63** | 2026-12-22 00:17 | **更正**：Qwen4-8G-Turbo「Phase 8」无新 native patch（sha 未变，已测）→ 复测取消 | kvmem/reports/qwen4-8g-turbo-sm75-20261218.md |
| **v1.6.62** | 2026-12-22 00:08 | **BasinKV 512K 达标 63.0 tok/s**（2060 6GB，Q4 不变）：真 532,501 prompt、HTTP 200、needle ok；短 m400p 83.6/85.51；以后版本带时间 | benchmarks §62 |
| **v1.6.61** | 2026-12-21 | **定义再补：引擎选择器**——能缝就缝（优点合成最优解）；缝不了直给这台机器的最优解 | AGENTS §0 |
| **v1.6.60** | 2026-12-21 | **上游更新检查**：无新底座（poly.16 已测；main 全 Metal/HIP；KVMem poly2 更旧）；今晚冲 512K ≥60 / 1M，精度必须 Q4 | benchmarks §61 |
| **v1.6.59** | 2026-12-21 | **长上下文掉速归因评估报告**：不是权重带宽墙；是 indexer/draft 工作量 + 实现差距（同机 1M 三家 3.18×）| docs/LONGCTX-DIAGNOSIS.md |
| **v1.6.58** | 2026-12-21 | **128K 自主调优无赢家**：route-top 6 过 28 题但 bench_v2 跌 FAIL；30+ 臂无 ≥+3%；8083 还原 native | benchmarks §60 |
| **v1.6.57** | 2026-12-21 | **项目定义更新**：每台机器定制「最优内核 + 最优引擎」的合集（引擎库），别人能照着型号套上 | AGENTS §0 |
| **v1.6.56** | 2026-12-21 | **状态订正**：16:23 切回 PolyStrata 原版 native（ctx 131072）；子代理 poly-autotune 在 8085 调优中 | benchmarks §59 |
| **v1.6.55** | 2026-12-21 | **界面按真实速度更新**：dashboard-v3 进仓库；无样本不显示旧 87.3；README hero=KVMem 64.5/1M 47.3 | benchmarks §58 |
| **v1.6.54** | 2026-12-21 | **KVMem 真 1M 实测**：1,029,081 tok → decode **47.3 tok/s**（掉 18.9%）；比 seppia 14.86 快 3.18×；短上下文 64.5 | benchmarks §57 |
| **v1.6.52** | 2026-12-21 | **回退到 PolyStrata 128K**：`.engine-mode=native`、loaded 60s、ctx 131072、images true、m400 87.71 | benchmarks §55 |
| **v1.6.51** | 2026-12-21 | **suffix-draft 阈值实验**：SEPPIA_SUFFIX_MIN_LEN=4 → 35.7 vs 35.9，无效回滚 | benchmarks §54 |
| **v1.6.50** | 2026-12-21 | **1M 掉速实验**：SEPPIA_KV_PREFETCH_MB=0 → 34.8 vs 35.9，无效已回滚 | benchmarks §53 |
| **v1.6.49** | 2026-12-21 | **真 1M token prompt 实测**：1,029,081 tok HTTP 200 needle 命中（prefill 65.1 min @263.6）；decode 14.86 → 比短上下文 35.9–37.8 **掉 ~60%** → **未达 ≤10% 线** | benchmarks §52 |
| **v1.6.48** | 2026-12-21 | **seppia 1M 生产补齐**：model id 还原 + vision 开回 + 28 题质量门 28/28（maxtok 1200；400 时 27/28 是截断）| benchmarks §51 |
| **v1.6.47** | 2026-12-21 | **上库门禁（AGENTS §3.3）**：先跑后写、可复现五件套、invalid 不进 headline、1M 必须真 prompt 实测；README 旧 headline 撤回 | AGENTS §3.3 |
| **v1.6.46** | 2026-12-21 | **换引擎：8083 → sm75 seppia v0.6.4（seal2 / ctx 1048576 / DFlash2 / draft 2 / 30 slots）**：decode 37.8 tok/s；ctx 524288 时 71.9 | benchmarks §50 |
| **v1.6.45** | 2026-12-21 | **Basalt-Ada STQ 4.000bpw 试跑**：chat 275.3（最好 290.9）/ 4K 7,058 / 16K 8,269 / agent 335 → 不如 run40 411.3，不采用；已恢复 8083 |
| **v1.6.44** | 2026-12-21 | **400 达成**：run40 env `SEPPIA_Q4_TREE_TEMP=1.5` + `SEPPIA_Q4_TREE_DECAY=0.98` → chat 411.3（b72）；4K 11,928 / 16K 13,212 / agent 404.4 |
| **v1.6.43** | 2026-12-21 | **02:00**：expert-swaps 384 非法（上限 256）；vram-physical 无增益；MFlashKV 复核→2060/Windows 不兼容 | benchmarks §49 |
| **v1.6.42** | 2026-12-21 | **双路并发复测**：16K + --batch 2 --batch-mtp on → 双路合计 80–92 vs 单路 71（+13–30%）；默认单槽并发会被序列化 | benchmarks §48 |
| **v1.6.41** | 2026-12-21 | **正式多类基线 repeat3@1200**：predictable 101.65 / general 81.72 / complex_code 88.40（worst 81.72）；「复杂代码 30+」没复现；low 不是提速项 | benchmarks §47 |
| **v1.6.40** | 2026-12-20 | **生产 8083 max-context 1048576→131072**：修 `/v1/models` 报 1M 让 DSH 堆到 487,919 token 爆显存（`no VRAM for a prompt's buffers (2 MiB more)`）；`/health` `/v1/models` 现报 131072 | benchmarks §46 |
| **v1.6.39** | 2026-12-20 | **基线瓶颈**：general 78.63 慢在每步接受 token 少（1.66–2.09 vs predictable 2.07–3.33）；ms/步 ~23–25ms 都一样 → 下一步 low 档 A/B、seppia sm75 | benchmarks §45 |
| **v1.6.38** | 2026-12-20 | **验收标准升级**：多类速度套件（worst=general 78.63，不能说 80+）+ qwen-local-eval 质量门（low 11/16 最好）| docs/ACCEPTANCE.md / benchmarks §44 |
| **v1.6.37** | 2026-12-20 | **上库可复现性规则（AGENTS 3.1）**：3080 配置非「3080 通用」，32GB RAM 照搬→内存满 ~95 tok/s；run40 208.36 无库内脚本→不可复现；3080 README 加警告 |
| **v1.6.36** | 2026-12-20 | **「上80」真伪**：PolyStrata 81–85 真的 80+；sm75 seppia 最高有效 71.9（draft 2），没到 80 |
| **v1.6.35** | 2026-12-20 | **sm75 seppia 30 slots**（压 VRAM reserve）：draft-tokens 3 有效 **69.2 tok/s**（accept 1.28）；draft 4/7 invalid |
| **v1.6.34** | 2026-12-20 | **sm75 seppia + DFlash2**：embed-host on + kv=seal2 → 16 slots；draft-tokens 1 有效输出 **53.8 tok/s**（accept 0.62）|
| **v1.6.33** | 2026-12-20 | **sm75 seppia run40 首次跑通**：2060 6GB 加载成功、无 drafter 49.6 tok/s；MTP drafter 撞 slots overcommit |
| **v1.6.32** | 2026-12-20 | **400 冲刺三轮负结果**：0.7.0-tree 385.3、0.8.1 强制树宽 384.7/384.8、embed-host off 276.4 → 封顶 385–387；换 GSQ-RCO 3-bit 路线 |
| **v1.6.31** | 2026-12-20 | **2060 复现单次 92.35**：只发 sea prompt → 第 10 条 92.58 tok/s（1.98 token/步）；warm 分布尾部，中位仍 ~85 |
| **v1.6.30** | 2026-12-20 | **seppia_run40 prefill 调优**：env `SEPPIA_PREFILL_CHUNK=8192` → 4K 11,947 / 16K 13,036（+6.6% / +9.9%） |
| **v1.6.29** | 2026-12-20 | **用户选定：seppia-run40 20GB 档 → 新引擎模块 `seppia_run40`**（chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4；复测 386.0 / 11,216 / 11,776 / 417.5；ctx 524,288，无 vision） |
| **v1.6.28** | 2026-12-20 | **审核修正**：ThinkBook 默认配置回退 128K 产线（1M 另存 `native-8083-1m.json`）；v1.6.23 旧数字标注已更正；ITERATIONS 顺序归位；docs 分 data/ research/ + 索引 |
| **v1.6.27** | 2026-12-20 | **RTX 3080 Laptop 16GB · Seppia v0.6.4 run40 便携包（DFlash2）：16G 均匀档 208.36 tok/s（+62.2% vs v1.6.19 的 128.45）；旧非均匀套用变慢、12G 档 204.81** |
| **v1.6.26** | 2026-12-20 | **ThinkBook 1M 上下文实跑通过**（1M 是可选配方，v1.6.28 默认回退 128K 产线，1M 存 `native-8083-1m.json`）：1,013,805 token，prefill 744.8 tok/s，needle 命中 |
| **v1.6.25** | 2026-12-20 | **更正 A/B**：`--prefill-chunk 4096` 仅 16K prefill +3.5%（4K 无增益）；v1.6.23 的 4K +3.2% 混入了 parking 状态差 |
| **v1.6.24** | 2026-12-20 | **Seppia v0.6.4 续扫负结果：`--draft-tokens 2/3` 差异仅 0.6%，`--min-confidence` 无优于默认 → 保留原默认（K=3、不设 min-confidence）** |
| **v1.6.23** | 2026-12-20 | **`--prefill-chunk 4096`**：16K prefill +3.5%（**v1.6.25 更正：4K 无增益，原 4K +3.2% 撤回**）；chat/agent 不变 |
| **v1.6.22** | 2026-12-20 | **seppia 引擎模块对齐生产**：seppia.json 补 `--kv-host-budget 2gb`（经模块 parking 2.0 GB 生效）；kernel-iteration 全否决 |
| **v1.6.21** | 2026-12-20 | **2060 warm 稳态复测**：连续 16 次 m400 → 中位 85.87（冷态 80–82，+5–8%）；§33 seppia 3080 不适用 sm75 |
| **v1.6.20** | 2026-12-20 | **ThinkBook 第三轮：poly.16/env 旋钮无增益**（warm 仍是 94–99）；GitHub/B站复查 |
| **v1.6.19** | 2026-12-20 | **RTX 3080 Laptop 16GB · Seppia v0.6.4 非均匀 MoE 缓存：四项 decode 均值 99.4→128.45（+29.2%），fdm/code 热 121.6 / 142.4 tok/s** |
| **v1.6.18** | 2026-12-20 | **ThinkBook 第二轮调优：warm 稳态 94–99 tok/s**（AC + 高性能电源方案 + High priority + 连续运行）|
| **v1.6.17** | 2026-12-20 | **面板一键打开**：仓库自带 `dashboard/panel.mjs` 便携面板 + `一键打开面板.cmd` + `创建桌面快捷方式.cmd`（桌面「大肥鱼面板」）；实测 81.7 tok/s |
| **v1.6.16** | 2026-12-20 | **版本迭代顺序整理**：README 表 v1.6.13/1.6.14 归位 · 补 CHANGELOG v1.6.7 条目 · v1.4.0 日期改 12-20 · 补 tag v1.5.2 · CHANGELOG 空行规范化 · AGENTS.md 加顺序约定 |
| **v1.6.15** | 2026-12-20 | **ThinkBook 16 G6+（RTX 4060 Laptop 8GB）实机验证：85–86 tok/s，不是 50** |
| **v1.6.14** | 2026-12-20 | **host KV parking 启用 + 4090 sm89 自编**（parking 2GB：54K 重放 3.4s→0.2s；sm89 自编与官方持平）|
| **v1.6.13** | 2026-12-20 | **engine-tuning-kit 落地对照 + 下午外部复查**（6 个 skill 逐条；新测 draft=bf16 不采纳）|
| **v1.6.12** | 2026-12-20 | 4090：**v0.8.1 对比 + 带宽 roofline**（1M 下仍 0.7.0 最优）|
| **v1.6.11** | 2026-12-20 | 给 **v1.6.9** 补详细简介（README 表 + ITERATIONS 时间线）|
| **v1.6.10** | 2026-12-20 | **给 AI 的版本迭代规则**：[AGENTS.md](AGENTS.md)（AI 改库必读）|
| **v1.6.9** | 2026-12-20 | **发版自动化**：push `v*` tag → GitHub Actions 用 `CHANGELOG.md` 对应段做 notes 自动建 GitHub Release（`.github/workflows/release.yml`，GITHUB_TOKEN）；`workflow_dispatch` 填 tag 可补建旧版本（如 v1.6.7 v1.6.8）|
| **v1.6.8** | 2026-12-20 | 版本迭代说明补更新（ITERATIONS/README 补到 v1.6.6）|
| **v1.6.7** | 2026-12-20 | 4090 retune check + 1M full-load pass（协作者：973,562 prompt → 3,551 prefill / 86.8 decode）|
| **v1.6.6** | 2026-12-20 | 量化对照 **UD-Q4_K_XL**：bench_v2 65/100 vs 64/100、28 题 28/28、mixed89 65 vs 66 → ±1 题；m400 66.70 vs 80.79 → 没测出 IQ4_XS 掉精度，对照还更慢 |
| **v1.6.5** | 2026-12-20 | **bench_v2 全量基线 64/100**（macro 63.5%，hard 27/55）；修 IFEval NLTK 判分 bug |
| **v1.6.4** | 2026-12-20 | 夜班总结 `docs/research/NIGHT-SUMMARY.md` + prefill round 2 |
| **v1.6.3** | 2026-12-20 | **`docs/ROOFLINE.md`**：带宽上限（理论 104 / 现实 85–90 tok/s） |
| **v1.6.2** | 2026-12-20 | **Niko1221/Strata 实测**（16K prefill 1107.65，decode 36.27）|
| **v1.6.1** | 2026-12-20 | `docs/research/NIGHT-RESEARCH.md`：GitHub/B站/外网调研 |
| **v1.6.0** | 2026-12-20 | **bench_v2 100 题** + `prefill_bench.mjs` + BENCH-V2.md / PREFILL.md |
| **v1.5.4** | 2026-12-20 | README 主页面加「版本迭代说明」入口 + 版本时间线摘要 |
| **v1.5.3** | 2026-12-20 | 新增 docs/ITERATIONS.md：版本时间线 + 性能迭代 v1–v20 全记录 |
| **v1.5.2** | 2026-12-20 | 冲 88 第 2 轮（v9–v20）+ Agentic387 思路文档：cache-bias 1.2→87.79 但 28 题 16/28（否）；cold-q2-lut 84.95 但 24/28（否）|
| **v1.5.1** | 2026-12-20 | 冲 100 第 1 轮（v1–v8）：无一超过基线 81.94（最高 82.80，噪声内）|
| **v1.5.0** | 2026-12-20 | **1M 上下文首次端到端通过**：1,044,507 token，prefill 12,095.7 s，3h21m |
| **v1.4.0** | 2026-12-20 | RTX 4090 24GB 适配：seppia / strata 双引擎、bfe_engine、BENCH-4090 |
| **v1.3.0** | 2026-12-19 | 一键优化：tools/optimize.mjs + m400.mjs + OPTIMIZE.md |
| **v1.2.0** | 2026-12-19 | ThinkBook 16 G6+（RTX 4060 Laptop 8GB）专项配置 |
| **v1.1.0** | 2026-12-19 | 1M 说法更正 + 上下文 128K/256K/512K/1M 可选 |

**性能迭代一览（m400 中位，生产基线 81.94）**：第 1 轮 v1–v8 全无提升；第 2 轮 v9–v20 里 `--cache-bias 0.6` 84.64 / `0.7` 85.66 / `0.9` 86.46（质量门待测）、`--cache-bias 1.2` **87.79** 但 28 题 16/28 → 否。**目前生产配置不变（默认（视频配方））。**

**大肥鱼引擎（BigFatFish Engine）= 这台机器的「引擎选择器」+ 每台机器的最优解。** 对每台机器（RTX 2060 6GB / ThinkBook 4060 8GB / RTX 4090 24GB / 3080 Laptop 16GB …）先比较各家引擎/内核的长处（PolyStrata 原版 / sm75 seppia / KVMem / …）：**能缝到一起就缝——把各家的优点合成一个最优解（最好）；缝不了，就直接给出这台机器的最优解**（最快的引擎 + 最优配置 + 实测）。别人能照着型号套上。所以它可以叫「引擎」，也可以叫「引擎库」/「引擎选择器」。

> **这个引擎库是由什么组成的？**
>
> - **内核 + 引擎（按机器定，取最优）**：[PolyStrata](https://github.com/simplexai-labs/PolyStrata) **v0.2.20-poly.15**（MIT；原版，没改上游源码，自编译多架构 exe）· **sm75 seppia v0.6.4**（2060 sm75 兼容层）· **KVMem v0.20** · Basalt（4090 试过，不采用）… 每台机器选它最快的那套。
> - **参数配方来源**：B 站 UP 主 **月下雪之奶** 的 6G 跑 Qwen4 poly15 配方（[BV1JzUhzoEsU](https://www.bilibili.com/video/BV1JzUhzoEsU/)：关 KVMem 走原生 poly.15、`--snap-dtype fp16`、`--draft-cache-boost 2.0` 等）。
> - **我们改了什么**：每台机器的适配配置与启动脚本、看门狗加载宽限、更新前冒烟 + 自动回滚、15 项预检、命名预设、多架构 exe、全部实测（[docs/benchmarks.md](docs/benchmarks.md)）。
> - **改造者（B 站号）**：**冥河老师145** · uid 498677379 · https://space.bilibili.com/498677379

**[B站视频 · 6G显存跑Qwen4：换引擎+两个开关，从60干到80+](https://www.bilibili.com/video/BV1sEUVzEEA4)**

## 🖥 面板（一键打开 · 部署/克隆后就有）

> ⚠️ **两个面板别搞混**：本机 8095 跑的是 **dashboard-v3**（完整版，v1.6.79 起「引擎 N/3」可选引擎，数据来自 8083 /metrics）。仓库里的 **`dashboard/panel.mjs`（便携面板 v1.6.17，12-20 的极简旧版）** 是另一份页面（单文件、只看状态/跑 m400，**不是**本机 8095 那个）——看到「便携面板 v1.6.17」就说明开的是旧版。两者默认端口都是 8095，别同时开。
>
> 🧭 **2060 的本机版是 `dashboard/dashboard-v3-2060.mjs`**（线上 `D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs`）：3 引擎列表+优/劣、4 个档位按钮、大肥鱼工作台 `BFE_DAYU=1` 才显示。`dashboard-v3.mjs` 现在是 **4090 特供**。修改前先读 [docs/DASHBOARD-STANDARD.md](docs/DASHBOARD-STANDARD.md)（按机型定制版统一标准：归属 / 规则 / 自检表 / 发版）。

> 🟢 **4090 特供版（v1.6.98 · 按 docs/DASHBOARD-STANDARD.md 统一标准）**：本面板专给 4090 —— 引擎 5 选 1 列表（`引擎 N/5 ▾：label`；点开每项写 优 / 劣 实测数字 + `← 当前`，输入编号才切；★ = `best: true` 的 **seppia070 = 4090 最优解**：seppia v0.7.0 · 1M ctx · DFlash2-only · fp8 KV · vision，公平对决 n=15 中位 429.8 / mean 546.9）。其它 4 个：seppia、seppia_run40、seppia082、strata（优/劣 见列表 + docs/DASHBOARD-STANDARD.md §4）。切换/启停走 `bfe_engine.py use|stop`，跑分走 `tools/bench_fair.py`；2060 的引擎与「一键优化·极速稳准档·预设」已隐藏。无 /metrics 时回退 `/v1/stats` + `/v1/logs`；`MODEL_ROOTS` 加 `D:\seppia\models`；`BFE_API` / `BFE_WLOG` / `BFE_MODEL_ROOTS` 可覆盖。启动：`cd /d D:\BigFatFishEngine\dashboard && set "BFE_WLOG=D:\seppia070\run.log" && node dashboard-v3.mjs`（8095）。※ 速度大数字门槛 ≥50 token（bench 的 100-token 回答计入）；1M needle 压测后 0.7.0 会掉速（~430→~260），重启引擎即恢复（实测 412.8）。

**部署完看不到页面？** 现在仓库自带一个便携面板，一键就能打开：

1. 双击 `dashboard\创建桌面快捷方式.cmd` → 桌面出现 **大肥鱼面板** 图标
2. 双击桌面「大肥鱼面板」→ 自动在后台起面板（没有黑窗口）→ 打开浏览器 `http://127.0.0.1:8095/`
3. 不想建快捷方式也行：直接双击 `dashboard\一键打开面板.cmd`

面板显示：**引擎状态 / 模型 / 上下文上限 / m400 解码速度（点按钮跑 3×400）/ 网关接入参数**。
- **完整版面板**（`dashboard/dashboard-v3.mjs`，就是本机 8095 在跑的那个，吃 8083 的 `/metrics`；**4090 适配版**：无 /metrics 时自动回退 `/v1/stats` + `/v1/logs`）：解码速度曲线 / 专家缓存命中 / 显存 / 上下文 / 最近请求 / 引擎参数 / 看门狗日志（路径按作者机器写的，需要 `D:\HarnessWork\kvmem\...`）
- 仓库自带的**便携版**（`dashboard/panel.mjs`，单文件 node，无外部依赖），**不依赖** `D:\HarnessWork\kvmem` 作者路径
- 改端口/API：环境变量 `BFE_PORT`（默认 8095）、`BFE_API`（默认 `http://127.0.0.1:8083`）、`BFE_NODE`（node 路径）
- 前提：引擎已按 docs/QUICKSTART.md 起在 8083（面板本身不启动引擎）
- 本机现状（v1.6.96）：8083 = native 128K loaded（87.7）；其它档：256K 69.7 / 512K 64.3 / 1M 52.0。
- 面板修正（v1.6.55）：没有「本次启动样本」时**不再显示「上次 87.3」**（那是 PolyStrata 旧会话的数，会误导）；「最近请求」只列本次启动的。v1.6.96 起门槛 ≥50 token（100-token 跑分也计入）。

## 实测（RTX 2060 6GB · i7-10700 · 48 GB DDR4-2933 · Windows 11 · CUDA 13.5）

| 项 | 结果 |
|---|---|
| **decode 速度**（m400，3×400 token） | 当前生产 native 128K：**87.7**（m400 中位 87.15–87.68）；按档最优：256K **69.7** · 512K **64.3**（BasinKV int8）· 1M **52.0**（wht_int4）· 1M int8 47.8。空载 ~87，CPU 被别的程序占用时会掉到 75–82 |
| 上下文 | `--max-context` 可设 **1,048,576**；默认配方 6GB 实测 133K 就满显存。加压 `--vram-reserve-mib 512` → 150K；再加 `--kv-resident 32768` → 333K；**1,044,507 token 于 2026-12-20 00:58 端到端通过（HTTP 200，prefill 12,095.7 s = 86.4 tok/s，3h21m）** → §27｜v1.6.40 起生产 8083 默认 `--max-context 131072`（`/v1/models` 也报 131072）|
| 28 题（thinking-on） | **28/28**（genTps 86–92） |
| 89 题混编（MMLU-Pro/CMMLU/GSM8K/HumanEval/IFEval） | **66/89 = 74.2%**（与 UP 的 IQ4_XS 成绩一致） |
| GSM8K-20（thinking-on） | **19/20** |
| needle | 通过 16.8K 与 **119.7K** token（prefill ~830 tok/s） |
| 显存 | ~5.8–6.2 / 6.1 GiB（约 1600/10496 专家在 VRAM，其余 ~15 GiB 在 pinned RAM） |
| 启动 | 30–90 秒（看系统负载） |
| 模型 | Qwen4-35B-A3B-abliterated **UD-IQ4_XS**（GGUF，2 分片，29.84 GB） |

> **智力开关（想更聪明）**：默认 `reasoning_effort=high`（思考开）→ 28 题 28/28、知识选择题（MMLU-Pro+CMMLU）**34/40**；`low` 仍 28/28 但生成 token 少 35%（更快的折中）；**`off` 会掉**：28 题 23/28、知识选择题 23/40。解码速度与思考模式无关（思考只增加生成 token 数），所以要“又聪明又快”就用 high，日常聊天/机器人用 low 或 off。

> 数据会随系统 CPU 占用波动：引擎解码是 **CPU 密集型**（6 GB 显存放不下全部专家）。想让速度稳定上 80，请关掉占 CPU 的程序（浏览器视频、任务管理器、其它 agent 等），并让引擎保持 **High 优先级**（启动脚本已自动设置）。

## 上下文到底能开多大（2026-12-19 实测，6GB / IQ4_XS）

- `--max-context 1048576` **只是上限参数，不等于 6GB 能真的走到**。
- 默认配方：提示 **133,378 token 通过**（prefill 836 tok/s）；**133,450 → HTTP 400 `no VRAM for a prompt's buffers (2 MiB more)`**。
- 把 `--vram-reserve-mib` 从 256 提到 **512**：150,057 token 通过（833.7 tok/s）；再大（~333K）→ `no VRAM for the attention cache`。
- 再加 **`--kv-resident 32768`**（KV 放主机内存，只驻留 32768 格）：**333,397 token 通过**（prefill 701.8 tok/s，decode 29.6 tok/s）。
- **1M：`--kv-resident 32768 --vram-reserve-mib 512` → 1,044,507 token 通过（HTTP 200，2026-12-20 00:58）**：prefill 12,095.7 s（**86.4 tok/s 平均**），8 token 421 ms（19.0 tok/s），**总 12,097 s ≈ 3h21m**；前期 ~830 tok/s，450K 后 50–100 tok/s。→ 6GB 上「能跑通但很慢」；日常用 128K 档。
- **现在怎么选上下文**：2060 面板顶部 4 个档位按钮 `128K / 256K / 512K / 1M` → 点一下切该档**最优配置**（128K→native；256K/512K→BasinKV int8；1M→wht_int4）。旧「预设」下拉已删（v1.6.92）。实测：256K 69.7 · 512K 64.3 · 1M 52.0。详见 [docs/DASHBOARD-STANDARD.md](docs/DASHBOARD-STANDARD.md)

## 最低启动要求（本套 8083 生产配置，实测）

| 项 | 最低（能启动） | 本机实测 / 推荐 |
|---|---|---|
| 显卡 | NVIDIA **6 GB 显存**（sm_75 实测；多架构 exe 含 sm_75–121，其它架构未实测） | RTX 2060 6GB |
| CPU | x86-64，**AVX2**，4 核 8 线程起 | i7-10700（8C16T）`--threads 12` |
| 内存 | **32 GB**（引擎工作集 27.4 GB、系统 commit 37.2 GB） | **48 GB** 更稳 |
| 硬盘 | **≥40 GB 空闲、SSD**（UD-IQ4_XS 模型 29.8 GB + mmproj 0.8 GB + 引擎/运行库） | C: SSD；HDD 慢（QUASAR IQ3_XXS 的 HDD 实测 5.12 tok/s，IQ4_XS 未测 HDD） |
| 系统 | Windows 10/11 x64（PowerShell 5.1） | Windows 11 实测 |
| 驱动 | NVIDIA 驱动 **580+**（CUDA 运行库随包，不用装 CUDA） | — |
| 其它 | 启动时可用显存 ≥5.5 GB；关掉浏览器视频/游戏等占显存和 CPU 的程序 | 页面文件 20 GB（系统托管） |

> 注：表里「32GB 内存」已在 ThinkBook（31.6GB）实机跑通（§31）；4核8线程 / 40GB SSD 仍是推断。

> 也就是说：**6GB 显存 + 32GB 内存 + 40GB 空闲 SSD + AVX2 的 x86-64 CPU + Win10/11** 就能启动这套配置。
> 内存低于 32GB、显存低于 6GB、或模型放机械盘 → 不保证能启动 / 速度会很难看（HDD 实测 ~5 tok/s）。
> 显存 8GB+ / 内存 48GB 会更宽裕；8GB 的 RTX 4060 Laptop 已实测（85–86 tok/s，§31）；其它超过 6GB 的卡没实测（只看编译通过）。

## 一键优化

- 面板顶栏 **⚡ 一键优化** 按钮：跑 m400 → 按显卡匹配机型档/推荐预设 → 应用 → 复测（变慢 >3% 自动回滚）。
- 命令行：`node tools/m400.mjs 8083`（测速）、`node tools/optimize.mjs --port 8083`（分析 + 建议）。
- **4060 专属调优模块**：`python tools/bfe_tune.py show`（看 8GB+32GB 档 + 已测 knob 黑名单）/ `check <config.json>` / `apply <config.json> --write`（参数档在 `modules/tuning/rtx4060.py`）。
- 想把调优交给 AI：把 [docs/OPTIMIZE.md](docs/OPTIMIZE.md) 里那段提示词发给它就行（里面附了「实测过能调/不能调」的表）。

## 机型配置

| 机型 | 配置 |
|---|---|
| RTX 2060 6GB（作者实测） | [configs/rtx2060-6gb/](configs/rtx2060-6gb/README.md) |
| **联想 ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + Core Ultra 5 125H + 32GB）** | **[configs/thinkbook-16-g6-plus-4060-8gb/](configs/thinkbook-16-g6-plus-4060-8gb/README.md)** — 128K ctx、`--vram-physical`、`--prompt-batch 2048`（**已实机验证 2026-12-20：m400 84.98 / 85.49 / 86.31；启动 59.9 s；3276/10496 专家在 VRAM；hit_rate 0.985** → benchmarks §31） |
| **RTX 4090 24GB**（i9-13900KF / 63.8 GiB RAM / Windows 11，**实测**） | **[configs/rtx4090-24gb/](configs/rtx4090-24gb/README.md)** — 两条路一条命令切：`python tools\bfe_engine.py use seppia` / `use strata`（[docs/ENGINES.md](docs/ENGINES.md)）· seppia v0.7.0 **379.3** tok/s / 4K prefill 17,420 · strata 283.8 / 7,853 · 1M 上下文 · 数据 [docs/BENCH-4090.md](docs/BENCH-4090.md) |
| **RTX 3080 Laptop 16GB**（i7-12700H / 64GB RAM / Windows，**实测**） | **[configs/rtx3080-laptop-16gb/](configs/rtx3080-laptop-16gb/README.md)** — Seppia v0.6.4 nonuniform（不是 PolyStrata）：40 层非均匀 90–228 槽/层、总槽 6880；ctx 131072 / kv seal2 / MTP / 纯文本；fdm 116.8→121.6、code 133.0→142.4 tok/s，四项均值 99.4→128.45（**+29.2%**，口径见 benchmarks §33） ⚠️**只限 64GB RAM**（32GB 会内存满→~95 tok/s）；run40 208.36 无库内脚本不可复现 |

## 模型下载

| 模型 | 下载 | 说明 |
|---|---|---|
| 官方原版 Qwen4-35B-A3B | [unsloth/Qwen4-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) | PolyStrata 安装器自动下载的版本 |
| **abliterated（本仓库实测）** | [SC117/Qwen4-35B-A3B-abliterated-UD-GGUF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF) | 实测用的 `UD-IQ4_XS`（2 分片 29.84 GB）+ 可选 `mmproj-BF16.gguf` |
| 国内镜像 | 把上面链接里的 `huggingface.co` 换成 **`hf-mirror.com`** 即可 | 另可用 `tools/hf_download.py` 断点续传 |

具体文件名、大小、直链和 `--custom-gguf` 用法见 [docs/QUICKSTART.md](docs/QUICKSTART.md) 第 2 节。

## 三步开始

1. **装引擎**：下载 [PolyStrata](https://github.com/simplexai-labs/PolyStrata) 解压 → 双击 `START-HERE.bat`（或 `START-HERE.bat --family qwen4 --model UD-IQ4_XS`）→ 它会自动装 Python、引擎、模型。
2. **等它启动**：API 在 `http://127.0.0.1:8080/v1`，用 [Linger](https://github.com/simplexai-labs/linger) 或任何 OpenAI 兼容软件连上就能聊。
3. **（可选）套上本仓库的 2060 调优参数**：`configs/rtx2060-6gb/native-8083.json` 里的 `args`（详见下文与 QUICKSTART 第 3 步）。

详细图文步骤 → [docs/QUICKSTART.md](docs/QUICKSTART.md)

## 我们做了什么

1. **原生 PolyStrata v0.2.20-poly.15 模式**（8083 生产，无 KVMem）：`--window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen`
   - 来源：复现 B 站 UP 主 **月下雪之奶** 的 [BV1JzUhzoEsU](https://www.bilibili.com/video/BV1JzUhzoEsU/)（6G 显存跑 Qwen4 均速 92）的配方；我们 stock poly.15 实测 75–84。
2. **KVMem 回退模式**保留（`.engine-mode` 写 `kvmem` 即切回）：会话水合（hydration）、rk4v4 4-bit KV、MMVQ 调优补丁都在那边（见下方“继承自 KVMem”）。
3. **多架构 exe**：自己编译了内嵌 12 个 CUDA 架构（sm_75/80/86/87/88/89/90/100/103/110/120/121）的 `strata-poly.exe`（1.08 GB），2060 回归通过；其它架构未实测（见 [docs/GPU-SUPPORT.md](docs/GPU-SUPPORT.md)）。
4. **避免看门狗误杀**：`watchdog-8083.ps1` 对“启动后 <150 秒”的引擎进程不计失败（加载要 60–90 秒，原来 32 秒就杀）。
5. **更新流程**：`configs/rtx2060-6gb/update-native-exe.ps1` —— 新 exe 先在 8086 做启动测试 + 一条 chat 冒烟，通过才部署；失败保留旧 exe 自动重启。
6. **命名参数预设**：`configs/rtx2060-6gb/presets.example.json`（`默认（视频配方）` / `稳准（关近似）` / **`上下文 128K` / `256K` / `512K` / `1M（默认）`**）。
7. **评测**：preflight 15/15、错误输入 400、并发、abort 恢复、89 题混编、GSM8K、needle 120K、有损开关对照、Q4_K_M 对照 —— 全部数据在 [docs/benchmarks.md](docs/benchmarks.md)。
8. **修复面板**（作者本地环境，面板本身不在本仓库）：重启后空的统计不再一片 `–`；会话级中位数；TTFT 用 `first_engine_token_s`。

## 已知局限（如实）

- 仅验证：**单卡 sm_75**、Windows 11、这一个模型/量化；其它显卡只保证编译通过，未实测。
- 有损项：`--tail-skip 4`、`--cache-bias 0.5`、`--dense-requant q4_k`、`--snap-dtype fp16`（加上模型本身的 IQ4_XS 量化）—— 不宣称逐位无损；89 题对照里没看出明显掉分，但样本小。
- 速度受 CPU 占用影响大（解码在 CPU 上算专家）。
- UP 的 92 tok/s 是**短上下文峰值**口径。2026-12-19 按他的整套配方复测（QUASAR IQ3_XXS + Q8 engram + 256K + 全部参数，官方 poly16 exe）：m400 78.79；曲线 ctx0 90.44 / 8K 78.95 / 32K 74.53；我们 IQ4_XS 同口径 87.49–89.18 / 86.48 / 79.72 → **整包没有超过 IQ4_XS**（8K/32K 更慢）。他的私改 exe 已被删，未再测。
- KVMem 回退模式与原生模式互斥（单卡 6 GB 只能跑一个引擎）。
- 面板/看门狗/自动拉起等脚本是按作者机器路径写的（`D:\HarnessWork\kvmem`、`C:\kvmem-models`），不是一键通用脚本（小白请走官方安装器）。

## 文档索引

| 文档 | 内容 |
|---|---|
| [docs/QUICKSTART.md](docs/QUICKSTART.md) | **小白三步走**：安装、模型下载、使用、FAQ |
| [AGENTS.md](AGENTS.md) | **AI 改库必读**：版本迭代规则（四件套 / 实测纪律 / commit→tag→Release / checklist）|
| [docs/ITERATIONS.md](docs/ITERATIONS.md) | **版本迭代说明**：版本时间线 + 性能迭代 v1–v20 全记录 |
| [dashboard/](dashboard/) | **一键面板**：`panel.mjs` 便携面板 + `一键打开面板.cmd` + `创建桌面快捷方式.cmd` |
| [docs/BENCH-V2.md](docs/BENCH-V2.md) | **升级评测 bench_v2（100 题）**：AIME/GPQA-D/MMLU-Pro/CMMLU/HumanEval/IFEval + 自写逻辑 · 基线 · 用法 |
| [docs/PREFILL.md](docs/PREFILL.md) | **prefill 基准**：1K/4K/16K 的 TTFT / prompt tok/s，已测旋钮与候选 |
| [docs/OPTIMIZE.md](docs/OPTIMIZE.md) | **⚡ 一键优化**：面板按钮 / `tools/optimize.mjs` / 给 AI 的提示词 / 实测过的旋钮表 |
| [docs/benchmarks.md](docs/benchmarks.md) | 所有实测数据（速度、质量、预检、更新/回滚、89 题、Q4_K_M 对照） |
| [docs/GPU-SUPPORT.md](docs/GPU-SUPPORT.md) | 多架构编译、各显存档建议、12 架构说明 |
| [docs/CHANGES.md](docs/CHANGES.md) | 改动日志（水合、rk4v4、MMVQ 调优、预设、更新脚本…） |
| [docs/research/FEATURES-FROM-PLINTH.md](docs/research/FEATURES-FROM-PLINTH.md) | 从 Plinth 抄的功能（下载器、跑分、引擎切换、估算） |
| [docs/ENGINES.md](docs/ENGINES.md) | **引擎模块**：`seppia070` / `seppia082` / `seppia_run40` / `seppia` / `strata` 一条命令切换（`tools/bfe_engine.py`）|
| [docs/BENCH-4090.md](docs/BENCH-4090.md) | RTX 4090 公开数据汇总 + 本机实测（seppia 0.7.0 / PolyStrata 调优）|
| [configs/rtx4090-24gb/](configs/rtx4090-24gb/README.md) | 4090 引擎配置（seppia070.json / seppia082.json / seppia-run40.json / seppia.json / strata.json）|
| [configs/rtx3080-laptop-16gb/](configs/rtx3080-laptop-16gb/README.md) | **3080 Laptop 16GB**：Seppia v0.6.4 非均匀 MoE 缓存权重 + profile + 启动脚本（benchmarks §33）|
| [configs/rtx2060-6gb/](configs/rtx2060-6gb/README.md) | 生产配置与启动脚本 |
| [patches/README.md](patches/README.md) | 补丁说明 |
| [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md) | 第三方许可（PolyStrata MIT / KVMem Apache-2.0 / llama.cpp MIT） |

## 两种运行模式（2026-12-18 起 8083 生产 = 原生 poly.15）

| | KVMem 模式（回退，`.engine-mode=kvmem`） | 原生 PolyStrata poly.15（**现行**） |
|---|---|---|
| 引擎 | KVMem v0.20.poly1 + PolyStrata poly.11（+ 本仓库补丁） | PolyStrata v0.2.20-poly.15 原版 + `serve.server` |
| 关键参数 | `--kvmem-budget 32768 --kvmem-mtp --window 2 …` | 上面 26 个参数（无任何 `--kvmem-*`） |
| m400 解码 | 63.8–65 tok/s | **75–84 tok/s** |
| 28 题 thinking-on | 24–27/28 | **28/28** |
| 上下文 / 水合 | 1M（KV 在主机内存）/ 有 | 1M（q8_0 KV ~570 MB）/ 无 |
| 备注 | 水合 + rk4v4 是强项 | 速度最快 + 质量最好 |

- 原生模式配置：`configs/rtx2060-6gb/native-8083.json`；切换：写 `.engine-mode` 为 `native` / `kvmem` 后重启（`start-8083.ps1` 分发）。
- DFlash2 在原生路径也可加载（6G 上 80.14 vs MTP 80.15，无增益）。

## 引擎模块（2026-12-19 起，4090：一条命令在 seppia070 / seppia082 / seppia_run40 / seppia / strata 间切换）

4090 这台 8083 上有五条路，同一份权重、同一个端口，用 `tools/bfe_engine.py` 选：

| 名字 | 引擎 | ctx | chat decode | 4K prefill |
|---|---|---:|---:|---:|
| `seppia070`（**现用**，12-22）| seppia v0.7.0，DFlash2-only，fp8 KV，dense fp8，vision | 1M + vision | 429.8 tok/s（平均 546.9）| — |
| `seppia082` | seppia v0.8.2，DFlash2 树验证，int8 KV，embed-host off，T15 | 1M | 377.3 tok/s（平均 487.0）| 14,618 tok/s |
| `seppia_run40` | seppia v0.6.4 改版 run40（非均匀 MoE + Q4 自适应树）· 20GB 档 | 524,288 | 411.3 tok/s | 11,928 tok/s |
| `seppia` | seppia v0.7.0，Hybrid DFlash2+Suffix，fp8 KV | 1M + vision | 386.5 tok/s | 15,873 tok/s |
| `strata` | 大肥鱼 PolyStrata 原生（DFlash2、q8_0 KV、hc-fp8）| 1M | 283.8 tok/s | 7,853 tok/s |

```powershell
.\.venv\Scripts\python.exe tools\bfe_engine.py list
.\.venv\Scripts\python.exe tools\bfe_engine.py status
.\.venv\Scripts\python.exe tools\bfe_engine.py use seppia070   # 或 use seppia082 / use seppia_run40 / use seppia / use strata（~28 秒）
```

- 模块在 `modules/engines/`（base / registry / seppia / seppia070 / seppia082 / strata / cli），配置在 `configs/rtx4090-24gb/`；**加引擎 = 加一个适配器 + 一份 JSON**，见 [docs/ENGINES.md](docs/ENGINES.md)。
- 4090 公开数据与本机实测：[docs/BENCH-4090.md](docs/BENCH-4090.md)。

## 继承自上游 / 上游改动（KVMem 模式）

1. **Session Hydration**：空闲 KV 落盘 `.kvhyd`，重启/重开续写直接复用前缀（4,202 token 存档 → 重启后 followup prefill 10.58 s → 0.917 s；needle 5K 水合后召回正确）。
2. **rk4v4 4-bit KV**（`--kv rk4v4`，opt-in）：4.375 bits/值；prefill −12~14%、decode 持平、KV −42%；28 题 26/28；needle 14.4K/42.6K/255K 全中。
3. **MMVQ 调优**（`STRATA_POLY_MMVQ_TUNE`，默认 OFF）：Q5_K 2048-in 4 warps/2 rows；Q6_K 256-in 1 warp/4 rows。
4. **QSA 索引器 / 会话水合 / 专家分层等** —— 上游 KVMem 继承。

## 许可

- 本项目（大肥鱼引擎）：**Apache-2.0**（见 [LICENSE](LICENSE)）
- PolyStrata（含上游 Strata 代码）：**MIT**（见 [docs/LICENSE-PolyStrata-MIT.txt](docs/LICENSE-PolyStrata-MIT.txt)）
- KVMem：**Apache-2.0**
- llama.cpp / ggml 内核：MIT

## 反馈

- 问题 / 报错：开 issue → https://github.com/lilipublic/BigFatFishEngine/issues
- 想自己复现某组数据：看 `docs/benchmarks.md` 里对应小节的命令与脚本（`tools/`）。
- 改造者 B 站号：**冥河老师145**（https://space.bilibili.com/498677379）
