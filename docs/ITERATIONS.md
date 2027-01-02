# 版本迭代说明（大肥鱼引擎）

> 一个表看清：每个版本改了什么、哪次实测触发的、实测结果如何。
> 最新版本看 `VERSION`；细节在 `CHANGELOG.md` 与 `docs/benchmarks.md`。

## 版本时间线

| 版本 | 日期 | 一句话 | 主要内容 | 实测依据 |
|---|---|---|---|---|
| **v1.1.0** | 2026-12-19 | 更正 1M 说法 + 上下文长度可选 | README/QUICKSTART 改正「1M 上下文」；面板预设新增 上下文 128K / 256K / 512K / 1M；新增 `docs/VERIFICATION.md`、`docs/benchmarks.md` §27 | 6GB 默认 133K 上限；`--vram-reserve-mib 512` → 150K；+`--kv-resident 32768` → 333K |
| **v1.2.0** | 2026-12-19 | ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB）专项配置 | `configs/thinkbook-16-g6-plus-4060-8gb/`（128K、`--vram-physical`、`--prompt-batch 2048`、`--threads 12`、无 `--expert-profile`）；README「机型配置」表 | **未实机验证**；外部实机 4060 Laptop ≈ 50 tok/s（§28）|
| **v1.3.0** | 2026-12-19 | 一键优化 | `tools/optimize.mjs`、`tools/m400.mjs`、`docs/OPTIMIZE.md`（含给 AI 的提示词）；面板「⚡ 一键优化」+ `/api/optimize` | 分析/建议跑通；应用→复测→回滚流程见 OPTIMIZE.md |
| **v1.4.0** | 2026-12-20 | RTX 4090 24GB 适配 | `configs/rtx4090-24gb/`、`modules/engines/`、`tools/bfe_engine.py`（seppia ↔ strata 命令切换）、`docs/ENGINES.md`、`docs/BENCH-4090.md`；README 机型配置补 4090；optimize.mjs 认 4090 | 4090：seppia v0.7.0 379.3 tok/s（prefill 17,420）/ strata 283.8（7,853）|
| **v1.5.0** | 2026-12-20 | **1M 上下文首次端到端通过** | README/benchmarks §27 更新 | 1,044,507 token HTTP 200：prefill 12,095.7 s（86.4 tok/s 平均），8 token 421 ms（19.0 tok/s），总 12,097 s = 3h21m（`--vram-reserve-mib 512 --kv-resident 32768`）|
| **v1.5.1** | 2026-12-20 | 冲 100 第 1 轮（v1–v8） | benchmarks §29 | 8 个变体没有一个超过基线 81.94；最高 82.80 在噪声内 → 目标 100 未达成 |
| **v1.5.2** | 2026-12-20 | 冲 88 第 2 轮（v9–v20）+ Agentic387 思路 | `docs/research/AGENTIC387-IDEAS.md`、benchmarks §30 | `--cache-bias 1.2` → 87.79 但 28 题 16/28（否）；`--cold-q2-lut` 84.95 但 24/28（否）；cold-lut 更慢 → 88 未达成 |
| **v1.5.3** | 2026-12-20 | 版本迭代说明（本文件） | `docs/ITERATIONS.md` + README 索引 | — |
| **v1.5.4** | 2026-12-20 | README 主页面「版本迭代说明」入口 | README 顶部导航加「版本迭代」链接 + 「📋 版本迭代说明」区块（版本时间线表）| — |
| **v1.6.0** | 2026-12-20 | 评测升级 + prefill 基准 | `tools/bench_v2.mjs`（100 题）、`bench_v2_cases.jsonl`、`prefill_bench.mjs`、`docs/BENCH-V2.md`、`docs/PREFILL.md` | bench_v2（thinking off）基线 64/100；prefill 1K 491 / 4K 742 / 16K 860 tok/s |
| **v1.6.1** | 2026-12-20 | 过夜调研 | `docs/research/NIGHT-RESEARCH.md`（GitHub/B站/外网，47KB）| 最优先未试项：STRATA_SM75_PERF=1、Niko sm75 env、AVX2 prefetch PR#686 |
| **v1.6.2** | 2026-12-20 | Niko1221/Strata 实测 | `docs/research/STRATA-NIKO.md` | 官方 UD-IQ4_XS 8090：16K prefill **1107.65**（全 env）；decode 仅 36.27；28 题 28/28 |
| **v1.6.3** | 2026-12-20 | 带宽 roofline | `docs/ROOFLINE.md` | 2.66 GB/token；CPU 36.8 GB/s = 46.9 理论 78%；**理论上限 104 / 现实 85–90** → 80–84 已贴顶 |
| **v1.6.4** | 2026-12-20 | 夜班总结 + prefill round 2 | `docs/research/NIGHT-SUMMARY.md`、`docs/PREFILL.md` §5 | 夜班全否：PR686 更慢、SM75_PERF 噪声、cache-bias 0.6–0.8 质量门 27/25/27 → 掉题 |
| **v1.6.5** | 2026-12-20 | bench_v2 全量基线 | `docs/data/bench-v2-baseline-8083-off.json`（complete）| **64/100**（macro 63.5%，hard 27/55）；修 IFEval NLTK 判分 bug |
| **v1.6.6** | 2026-12-20 | 量化对照 UD-Q4_K_XL | `docs/QUANT-CONTROL.md` + 结果 JSON | Q4_K_XL：bench_v2 65/100、28 题 28/28、mixed89 65/89 → **±1 题**；m400 66.70 vs 80.79（更慢）→ 没测出 IQ4_XS 掉精度 |
| **v1.6.7** | 2026-12-20 | 4090 retune check + 1M full-load pass（协作者）| `docs/BENCH-4090.md`、`docs/CHANGES.md` | 1M 全载：973,562 prompt → 3,551 prefill tok/s、decode 86.8 tok/s；4090 draft-tokens / min-confidence 再调无增益 |
| **v1.6.8** | 2026-12-20 | 版本迭代说明补更新 | README 表补 1.6.0–1.6.6 行；ITERATIONS 加 v1.5.4→v1.6.6 时间线 +「夜班第 3 轮」表 | — |
| **v1.6.9** | 2026-12-20 | **发版自动化：tag → GitHub Release** | 新增 `.github/workflows/release.yml`：push `v*` tag 时从 `CHANGELOG.md` 取该版本段落做 notes，用 `gh release create` 建 GitHub Release（GITHUB_TOKEN，contents: write）；`workflow_dispatch` 填 tag（空格分隔可多个）可补建旧版本（如 `v1.6.7 v1.6.8`）；docs 发版约定加第 5 步 | 推 v1.6.9 tag 后 Releases 页自动出现 v1.6.9（releases feed 确认，notes 576 字符）|
| **v1.6.10** | 2026-12-20 | **给 AI 的版本迭代规则** | 根目录 `AGENTS.md`（四件套 / 实测纪律 / commit→tag→Release / checklist）；README 加「AI 更新规则」链接 | — |
| **v1.6.11** | 2026-12-20 | v1.6.9 简介补齐 | README 表 / ITERATIONS 时间线的 v1.6.9 行写全（发版自动化的做法、用法、验证）| — |
| **v1.6.12** | 2026-12-20 | 4090 v0.8.1 对比 + 带宽 roofline | docs/BENCH-4090.md 新增：0.8.1 五配置（b43–b47）、0.7.0 四杠杆（b49/b51/b52/b41-42）、roofline 表 | 1M：0.7.0 387.5 vs 0.8.1 313.9；accept 2.09 → 388 tok/s；roofline 上限 1,275（accept=7）/ 同 accept 492 → 79% |
| **v1.6.13** | 2026-12-20 | engine-tuning-kit 技术落地对照 + 外部复查 | 新增 docs/research/KIT-APPLIED-4090.md：6 个 skill 逐条状态、12-20 下午 GitHub/B站搜索、draft=bf16 b53 | draft=bf16 chat 369.2（−4.7%）不采纳；seppia 0.8.1 后无新 decode 提交 |
| **v1.6.14** | 2026-12-20 | host KV parking 启用 + 4090 sm89 自建 | `--kv-host-budget 2gb` 进 start.ps1 默认（b54 噪声带；探针 54K 重放 3.4s→0.2–0.4s）；CUDA 13.0.2 自编 sm89 b56 382.2（−1.4%）、fast b57 385.4 → 与官方持平不替换 | parking 生效（banner 2.0 GB，reuse=parked）；sm89 无 4090 专属分支 |
| **v1.6.15** | 2026-12-20 | **ThinkBook 16 G6+（RTX 4060 Laptop 8GB）实机验证：85–86 tok/s** | `configs/thinkbook-16-g6-plus-4060-8gb/` 实测；benchmarks §31（含 §31.5/31.6 appergb 两测）；GPU-SUPPORT 已验证 + ROOFLINE 补 ThinkBook；preflight EXPECT_CTX；tools/ms_download.py；**4060 调优模块 modules/tuning/rtx4060.py + tools/bfe_tune.py** | 实机 m400 84.98 / 85.49 / 86.31；启动 59.9 s；3276 专家在 VRAM；hit_rate 0.985；threads 扫描/交叉 A/B → 12 保留 |
| **v1.6.16** | 2026-12-20 | 版本迭代顺序整理 | README 表 v1.6.13/1.6.14 归位（倒序）；补 CHANGELOG v1.6.7；v1.4.0 日期 12-19→12-20；补 tag v1.5.2（8f6c84d）；CHANGELOG 标题前空行规范化（12 处）；AGENTS.md 加「版本顺序约定」| — |
| **v1.6.17** | 2026-12-20 | **仓库自带便携面板 + 桌面快捷方式** | `dashboard/panel.mjs`（便携面板：状态/模型/上下文/m400 按钮/网关参数）；`一键打开面板.cmd` + `open-dashboard.ps1`；`创建桌面快捷方式.cmd` → 桌面「大肥鱼面板」；README「🖥 面板（一键打开）」节 | 8096 端口：/api/status OK、页面 OK、POST /api/bench 81.7 tok/s；桌面 lnk 已建 |
| **v1.6.18** | 2026-12-20 | **ThinkBook 第二轮调优：warm 94–99 tok/s** | 读 engine-tuning-kit；AC + 高性能电源方案 + High priority + 连续运行 5–10 min 不重启；benchmarks §32、ROOFLINE §7；modules/tuning/rtx4060.py 更新 | m400 warm 95.0 / 93.32 / 94.8 / 94.35 / 98.93（单次 107.64）；重启后冷态 83.7 → 热后 94–99 |
| **v1.6.19** | 2026-12-20 | **RTX 3080 Laptop 16GB · Seppia v0.6.4 非均匀 MoE 缓存：+29.2%** | 新增 `configs/rtx3080-laptop-16gb/`（40 层权重 90–228 槽、profile、start-seppia-optimized.cmd）；benchmarks §33 + `docs/data/3080-seppia-moe-bench.json`；GPU-SUPPORT 记录 sm_86 Seppia 验证；README 机型表/文档索引 | 同二进制 fdm/code 各 2 次：104.5→116.6、49.1→127.4 基线 → 116.8→121.6、133.0→142.4 tok/s；四项均值 99.4→128.45（+29.2%）；hit 97.8/96.7→99.5/98.4 首轮 |
| **v1.6.20** | 2026-12-20 | **ThinkBook 第三轮：poly.16 / env 无增益** | 重下 poly16（121,854,879 B）实测≈poly15；`WARM_SWAP_HALF=512`+`PLE_THREADS=8` 更差；GitHub/B站复查；benchmarks §34 | poly16 warm 92.29/95.87/94.24/90.17 vs poly15 94–99；env ~91.5 → 均回退 |
| **v1.6.21** | 2026-12-20 | **2060 warm 稳态复测** | 按 §32 连续跑 16 次 m400：中位的中位 **85.87**（最高 88.02，单次 92.35）vs 冷态 80–82 → +5–8%；§33 seppia(3080) 不适用 sm75；v1.6.17 面板可用 | benchmarks §35 |
| **v1.6.22** | 2026-12-20 | **引擎模块对齐生产 + kernel 迭代全否决** | seppia.json 补 `--kv-host-budget 2gb`（`bfe_engine use seppia` 后 parking 2.0 GB 生效，54K 前缀 P1-after-P2 0.40 s）；kit kernel-iteration：up k_warps 22 / down split / draft=int4 / dense=int4 全否决；hybrid 386.5 vs dflash2 381.4 噪声 | bfe_engine 起 seppia 23.5 s、smoke 370.4 tok/s；prefix 0.40 s reuse=parked |
| **v1.6.23** | 2026-12-20 | **`--prefill-chunk 4096`** | 4090 preset 2048 → 4096：16K prefill +3.5%（**v1.6.25 更正；4K 无增益**），chat/agent 不变；start.ps1 + seppia.json 已写入 | 2048×8 vs 4096×4 交错 A/B（bench/strata/pc*）|
| **v1.6.24** | 2026-12-20 | **Seppia v0.6.4 续扫：draft-tokens / min-confidence 无可采纳增益（负结果）** | benchmarks §36 + `docs/data/3080-seppia-moe-sweep-2.json`；不新增配置、不改默认；保留 `--draft-tokens 3`、不设 min-confidence | K1–K7 单轮均值 129.3/133.1/132.7/126.7/132.0/124.1/125.3；K2/K3 各 3 轮中位组合 133.1/132.3；K2 上 min-confidence 0/0.2/0.4/0.6/0.8 均值 127.5/132.3/128.9/129.0/131.7 vs 默认 133.1 |
| **v1.6.25** | 2026-12-20 | **更正 v1.6.23 的 A/B** | 干净对照（都带 --kv-host-budget 2gb）：4096 vs 2048 → 16K **+3.5%**、4K +0.8% 无增益；撤回「4K +3.2%」；kv=int8 被 0.7.0 静默忽略 | b61-base-a/b、b61-final-a/b（n=2 交错）；k1a–c n=3 |
| **v1.6.26** | 2026-12-20 | **ThinkBook 1M 上下文实跑通过** | max-context 1048576 + vram-reserve 512 + kv-resident 32768；benchmarks §37 | 1,013,805 token，prefill 1361 s / 744.8 tok/s，needle 命中；2093 专家（3.3 GiB）；**v1.6.28 已回退默认 128K，1M 另存 native-8083-1m.json** |
| **v1.6.27** | 2026-12-20 | **RTX 3080 Laptop 16GB · Seppia v0.6.4 run40 便携包（DFlash2）：208.36 tok/s（+62.2%）** | benchmarks §38 + `docs/data/3080-seppia-run40-16g.json`；输入 run40 便携包，16G 均匀档 DFlash2；旧权重套用与 12G 对照，文档新增 §38 | fdm/code 两题×480 token 各 2 轮：16G 均匀 208.36（fdm 159.38 / code 257.35）；旧非均匀权重 183.54（不采纳）；12G 均匀 204.81；未做质量门 |
| **v1.6.28** | 2026-12-20 | **审核修正：负向提升回退 + 目录整理** | ThinkBook 默认回退 128K 产线（1M 另存 `native-8083-1m.json`）；v1.6.23 旧数字标注；ITERATIONS 顺序归位；docs/data/（10 JSON）+ docs/research/（8 md）+ docs/README.md 索引；docs/AUDIT-20261220.md | 37 版本审计见 AUDIT；128K 产线专家 3276 / warm 94–99；1M 可选（1,013,805 tok / 744.8 tok/s） |

| **v1.6.29** | 2026-12-20 | **用户选定 4090 配置：seppia-run40 20GB 档（引擎模块 seppia_run40）** | `modules/engines/seppia_run40.py`、`configs/rtx4090-24gb/seppia-run40.json`、seppia.py env/prepend_path、docs/ENGINES.md、BENCH-4090 | b63 复测 chat 386.0 / 4K 11,216 / 16K 11,776 / agent 417.5（b62 381.9 / 11,145 / 12,031 / 400.4）；ctx 524,288；无 vision |
| **v1.6.30** | 2026-12-20 | **run40 prefill 调优：`SEPPIA_PREFILL_CHUNK=8192`** | `configs/rtx4090-24gb/seppia-run40.json` env `SEPPIA_PREFILL_CHUNK: "8192"` | b69/b70：4K 11,947 / 11,968、16K 13,036 / 13,099（基线 11,216 / 11,776 → +6.5% / +10%）；b71 16384 不再涨；b64 Q4_TREE_ADAPT=0 chat 352.8（−8.6%） |
| **v1.6.31** | 2026-12-20 | **2060 复现单次最高 92.35** | 只发 sea prompt（tools/sea400.mjs）：第 10 条 **92.58 tok/s**（accepted 198/247 → 1.98 token/步）；26×m400 max 91.96；属 warm 分布尾部 | benchmarks §39 |
| **v1.6.32** | 2026-12-20 | **400 冲刺三轮负结果（封顶 385–387）** | `docs/BENCH-4090.md` 新段：0.7.0-tree / 0.8.1 树验证条件 / embed-host off | 0.7.0-tree 385.3；强制树宽 384.7/384.8；embed-host off 276.4；roofline 494 → 78% |
| **v1.6.33** | 2026-12-20 | **sm75 seppia run40 首次跑通** | run40 source.patch + sm75 兼容层 → 编译通过；2060 6GB 6G 档加载成功、生成连贯；无 drafter **49.6 tok/s**（80 tok/1.591s）；MTP drafter → slots overcommit 500 | benchmarks §40 |
| **v1.6.34** | 2026-12-20 | **sm75 seppia + DFlash2 drafter** | 装 DFlash2（790MB）；embed-host on + kv=seal2 → 16 slots；draft-tokens 1 → rejected=0 有效输出 **53.8 tok/s**（accept 0.62）；draft 7 → 165 tok/s 但 max_active 41>16 invalid | benchmarks §41 |
| **v1.6.35** | 2026-12-20 | **sm75 seppia 30 slots + draft 3** | 压 margin/reserve → 30 slots；draft-tokens 3 rejected=0 → **69.2 tok/s**（accept 1.28，+40% vs 49.6）；draft 4/7 invalid | benchmarks §42 |
| **v1.6.36** | 2026-12-20 | **「上80」真伪测试** | PolyStrata 81.35/82.85/84.91 真的 80+；sm75 seppia 复测 71.3（accept1.42），扫 int4 62.8 / aggro invalid / dt2 **71.9** / width6 54.6 → 最高有效 71.9 没到 80 | benchmarks §43 |
| **v1.6.37** | 2026-12-20 | **上库可复现性规则 + 3080 配置纠偏** | AGENTS §3.1；3080 配置标死 Laptop 16GB+64GB RAM（32GB 照搬内存满→~95 tok/s）；run40 208.36 无库内脚本=不可复现；README/benchmarks §38 同步 | — |
| **v1.6.38** | 2026-12-20 | **验收标准升级：多类速度套件 + qwen-local-eval 质量门** | docs/ACCEPTANCE.md + AGENTS §3.2；tools/acceptance.mjs + 8 题；2060 基线 predictable 104.71 / general 78.63 / complex_code 90.46（worst=general → 不能说 80+）；qwen-local-eval none 3 / low 11 / xhigh 8 严格通过、API errors 0 | benchmarks §44 |
| **v1.6.39** | 2026-12-20 | **基线瓶颈分析：general 慢在接受率** | 引擎日志：ms/步 ~23–25ms 各题相同；general 1.66–2.09 token/步 vs predictable 2.07–3.33；下一步 reasoning_effort=low A/B、seppia sm75、(未做) repeat3+max-tokens 1200–2000；修 无法判定 公式 | benchmarks §45 |
| **v1.6.40** | 2026-12-20 | **修 1M 陷阱：生产 8083 max-context 1048576→131072** | DSH 按 /v1/models 1M 把会话堆到 487,919 token → no VRAM for a prompt's buffers (2 MiB more)。改 watchdog/start 脚本/template/native-8083.json 默认 Ctx=131072 → /health /v1/models 都报 131072 | benchmarks §46 |
| **v1.6.41** | 2026-12-21 | **正式多类基线 repeat3@1200 + low A/B** | predictable 101.65 / general 81.72 / complex_code 88.40（worst general 81.72，valid 24/24）；「复杂代码 30+」没复现；low 档 110.99/71.77/84.36 → 不提速 | benchmarks §47 |
| **v1.6.42** | 2026-12-21 | **双路并发复测** | 16K ctx + --batch 2 --batch-mtp on：single 70.95；dual 80.11/92.13 tok/s（+13–30%）；默认单槽并发被序列化（85.8≈单路） | benchmarks §48 |
| **v1.6.43** | 2026-12-21 | **02:00：expert-swaps 384 非法 + vram-physical 无增益 + MFlashKV 复核** | swaps 上限 256；vram-physical 87.65 vs 基线 87.73（无增益）；MFlashKV 要 Linux+sm80+ 内核模块+独占 NVMe、PureLRU Hopper → 2060/Windows 不可用；剩硬件加内存 | benchmarks §49、research/MINIMAX-MFLASHKV.md |
| **v1.6.44** | 2026-12-21 | **400 达成（4090 / UD-IQ4_XS）** | run40 env `SEPPIA_Q4_TREE_TEMP=1.5` + `SEPPIA_Q4_TREE_DECAY=0.98` | chat_quick 4/4 401.6–405.8（基线 385）；全量 b72 chat 411.3 / 4K 11,928 / 16K 13,212 / agent 404.4 |
| **v1.6.45** | 2026-12-21 | Basalt-Ada / STQ 4.000bpw 4090 试跑 → 不采用 | `Basalt-Ada v0.9.0-ada.2`（sm89 fork）+ `Qwen4-35B-A3B-STQ-4.000bpw-24GB.basalt`，8084 | chat 275.3（最好 290.9）/ 4K 7,058 / 16K 8,269 / agent 335 vs run40 411.3 → 不采用；已恢复 8083 |
| **v1.6.46** | 2026-12-21 | **换引擎：8083 → sm75 seppia（seal2/1M ctx）** | ctx 1048576 + seal2 + DFlash2 + draft-tokens 2（30 slots）：decode 37.8 tok/s（ctx 524288 时 71.9）；draft 3 overcommit invalid；watchdog/start 支持 seppia；.engine-mode=seppia | benchmarks §50 |
| **v1.6.47** | 2026-12-21 | **上库门禁（AGENTS §3.3）+ 撤回 README 旧 headline** | 先跑后写：可复现五件套、口径写清、invalid 不进 headline、「1M 上下文」= 真 ≥1M prompt 实测、「1M 不掉速」= 短 vs 1M 对比；上传前跑 tools/upload_gate.mjs；README 顶改为现状（seppia 1M：37.8 tok/s，真 1M 未验） | AGENTS §3.3 |
| **v1.6.48** | 2026-12-21 | **seppia 1M 生产补齐：model id + vision + 28 题质量门** | 28 题 400→27/28（lo3 截断）·1200→28/28；vision 开回（图片 42 对）input_modalities text+image；id→qwen4-35b-a3b-abliterated-ud-iq4_xs；30 slots 不变 | benchmarks §51 |
| **v1.6.49** | 2026-12-21 | **真 ≥1M token prompt 实测（seppia）→ 1M 跑通但掉速 60%** | prompt 1,029,081 tok，HTTP 200，needle 命中；prefill 65.07 min @263.58 tok/s；decode 14.86 tok/s vs 短上下文 35.9–37.8 → 掉 ~60%，未达 ≤10% 线 | benchmarks §52 |
| **v1.6.50** | 2026-12-21 | **1M 掉速实验：SEPPIA_KV_PREFETCH_MB=0 无效** | 34.8 vs 35.9 tok/s（ctx1M 短 prompt）→ 回滚；ctx1M 掉速不是 prefetch | benchmarks §53 |
| **v1.6.51** | 2026-12-21 | **suffix-draft 阈值实验：SEPPIA_SUFFIX_MIN_LEN=4 无效** | 35.7 vs 35.9 tok/s（accept 0.95 vs 0.96）→ 回滚；Basalt 8GB 那份 1M 也仅 29.3 tok/s、照抄不了 | benchmarks §54 |
| **v1.6.52** | 2026-12-21 | **回退到 PolyStrata 128K** | `.engine-mode=native` → loaded 60s；max_context 131072、images true；m400 79.23（冷）/87.71 → 82–88 复现；seppia 可切回 | benchmarks §55 |
| **v1.6.53** | 2026-12-21 | **ThinkBook 结项归档** | ~99 方案=128K warm；配置/脚本/数据进 `configs/thinkbook-16-g6-plus-4060-8gb/`；§56 | m400 warm 94–99（峰值 107.64）；BasinKV 512K 126K 94.8 / 500K 65.2；seppia 27.69 |
| **v1.6.54** | 2026-12-21 | **KVMem 真 1M 实测：47.3 tok/s，掉速 18.9%** | 1,029,081 tok HTTP 200 needle 命中；prefill 48.6 min @352.9；decode 47.3（draft 40/48）→ 比 seppia 14.86 快 3.18×；同口径短 58.3 → −18.9% 仍未达线；短 m400 64.5 | benchmarks §57 |
| **v1.6.55** | 2026-12-21 | **界面按真实速度更新**：dashboard-v3 进 GitHub；无样本不再显示旧 87.3；最近请求只列本次启动；README hero 改 KVMem 64.5/1M 47.3 | benchmarks §58 |
| **v1.6.56** | 2026-12-21 | **状态订正：16:23 切回 PolyStrata 原版 native** | .engine-mode=native、ctx 131072、images true；子代理 poly-autotune 在 8085 调优中；README hero 订正 | benchmarks §59 |
| **v1.6.57** | 2026-12-21 | **项目定义更新：每台机器定制的「最优内核+最优引擎」合集（引擎库）** | README 定义段 + AGENTS §0 项目定义 + benchmarks §59；别人能照着型号套上 | — |
| **v1.6.58** | 2026-12-21 | **128K 自主调优：无赢家** | route-top 6 速度/acceptance 全快但 bench_v2 67→57 FAIL；30+ 臂无 ≥+3%；8083 还原 native；转 512K/1M ≥60 目标 | benchmarks §60 |
| **v1.6.59** | 2026-12-21 | **长上下文掉速归因评估报告** | 不是权重带宽墙；= 随 L 的 indexer/draft 工作量 + 实现差距（同机 1M 三家 14.86/19.0/47.3，3.18×；seppia 只改 ctx 71.9→37.8） | docs/LONGCTX-DIAGNOSIS.md |
| **v1.6.60** | 2026-12-21 | **上游更新检查 + 今晚目标** | 无新底座可捡（poly.16 已测；main 全 Metal/HIP；KVMem poly2 底座更旧；seppia 0.8.2 无 sm75）；今晚冲 2060 512K ≥60 / 1M，精度必须 Q4 | benchmarks §61 |
| **v1.6.61** | 2026-12-21 | **定义再补：引擎选择器（能缝就缝；缝不了直给最优解）** | README 定义段 + AGENTS §0：每台机器比较各引擎长处 → 能缝则合成最优解，否则直给这台机器的最优解 | — |
| **v1.6.62** | 2026-12-22 00:08 | **BasinKV 512K 达标 63.0 tok/s** + 版规带时间 | 真 532,501 prompt：HTTP 200/needle ok；prefill 2873.4 s @185.3；decode 63.0；短 m400p 83.6/85.51；KVMem 最好 57.2 | benchmarks §62 |
| **v1.6.63** | 2026-12-22 00:17 | **更正：Qwen4-8G-Turbo Phase 8 无新 patch（已测）** | patch sha 未变（d0716fbb）；12-18/19 已测默认 80.3；复测取消；删 07:30 一次性任务 | kvmem/reports/qwen4-8g-turbo-sm75-20261218.md |
| **v1.6.64** | 2026-12-22 00:41 | **BasinKV 1M 跑通：52.0 tok/s** | 真 1,029,081 prompt；prefill 10049.7 s @102.4；decode 52.0（drafts 63/78）；比 KVMem 47.3 高 9.9% 仍 <60；掉速 −38.5% 未达标 | benchmarks §63 / docs/data/basinkv-2060-1m-needle-20261222.json |
| **v1.6.65** | 2026-12-22 00:56 | **BasinKV 256K：60.3 tok/s（<80 未达）** | 真 263,283 prompt；prefill 822.1 s @320.3；decode 60.3；与 512K 63.0 近似 → depth 效应弱 | benchmarks §64 / docs/data/basinkv-2060-256k-needle-20261222.json |
| **v1.6.66** | 2026-12-22 01:02 | **seppia v0.8.2→sm75 编译+冒烟通过** | exe 311.6MB；无 drafter；ctx 65536；decode 34.24/34.29；上游 6GB 装不下 drafter/512K | benchmarks §65 |
| **v1.6.67** | 2026-12-22 01:36 | **BasinKV 256K cap 扫描：cap8 甜点 60.3** | cap4 39.6 / cap16 45.2；cap8 60.3 最好；下一步 threads+绑物理核 | benchmarks §66 |
| **v1.6.68** | 2026-12-22 01:44 | **threads 快筛无收益**（CPU 44.9–55.5% 没吃满；t10 79.08 / t8 79.52 / t14 80.16 / t16 78.48）| 绑 8 物理核待做；内存 2933 顶；host 带宽 ~3.9 GB/s | benchmarks §67 |
| **v1.6.69** | 2026-12-22 01:57 | **seppia v0.8.2 sm75 第二轮：drafter+512K 可行跑通 33–35 tok/s** | host-KV tier + planner 放宽；sea 32.24 / m400 33.47/35.07；仍慢于旧 71.9；真 512K prompt 未跑 | benchmarks §68 |
| **v1.6.70** | 2026-12-22 02:01 | **prefill 基线 + prompt-batch 2048** | 16K: 853.4 → 902.5（+5.8%），未到 1000；4K: 763.0→844.5 | benchmarks §69 |
| **v1.6.71** | 2026-12-22 02:36 | **prefill 扫描 16 臂：最好 908.8 @16K** | pb2048 886–902.5 / stage-ring 908.8 / vram-physical 906；差 1000 ~10% | benchmarks §70 |
| **v1.6.72** | 2026-12-22 02:37 | **更正：v1.6.71 gate FAIL 后仍 push（通配符路径）** | 改具体文件路径，gate PASS；教训写进 CHANGELOG | — |
| **v1.6.73** | 2026-12-22 03:50 | **BasinKV host KV int8：256K 69.7 tok/s** | +15.6% vs wht_int4 60.3；真 263,283 prompt；hit 89.9%；下一步 512K/1M | benchmarks §71 |
| **v1.6.74** | 2026-12-22 05:11 | **seppia v0.8.2 sm75 真 512K prompt 通过（host-KV 实测）** | 508,561 prompt；prefill 229.98 tok/s；decode 20.41 tok/s；accept 1.16/rnd | benchmarks §72 |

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
（夜班补测了质量门：`--cache-bias 0.6`→**27/28**、`0.7`→25/28、`0.8`→27/28 → 都掉题，这条路关闭。）

### 夜班第 3 轮（v1.6.x，2026-12-20 03:00–06:30）：全部否决

| 项 | 结果 | 结论 |
|---|---|---:|
| PolyStrata prefill 最好 `--prompt-batch 2048` | 16K 885 → **915.5**（同条件 919–924）；4K 783→817；1K 561→502 | 唯一有效（prefill，本次采纳到「建议」）|
| `STRATA_SM75_PERF=1` | 16K 923.4 vs 919.3；m400 82.62 vs 82.16–82.68 | 噪声，否 |
| `STRATA_QUANT_IQ4XS_X4_V2=1` | m400 84.13 vs 83.77（+0.4%）| 噪声，否 |
| `--cpu-share 0.25` / `--threads 16` / `--stage-next 1` / `--stage-read-mib 4096` | 无变化 / 更差 | 否 |
| **PR#686 AVX2 prefetch**（自编 sm75 成功）| mean 80.91 vs base 83.77 → **更慢** | 否 |
| cache-bias 0.6 / 0.7 / 0.8 质量门 | 28 题 **27 / 25 / 27**（基线 28/28）→ 掉题 | 否 |
| `--cold-lut` / `--cold-q2-lut`（§30 补测）| 77.17 / 84.95；q2 28 题 24/28 | 否 |
| Niko1221/Strata（8090，官方 UD-IQ4_XS）| 16K prefill **1107.65**（全 env）/ 1013（BF16_TC）；decode 31.6→36.27；28 题 28/28 | 只赢 prefill；decode 太慢，否 |
| Agentic387 模型（同架构后训练）| m400 79.57；28 题 27/28（要改 GGUF 头才能加载）| 不如现模型，否 |

- **decode 仍是 80–84（没有 ≥+3% 的无损增益）；prefill ≥1000 只在 Niko Strata 上达成。**
- 带宽账（`ROOFLINE.md`）：每 token 2.66 GB（CPU 内存 ~449 MB）→ 36.8 GB/s ≈ DDR4-2933 理论 78%（Flex 有效 94%）。**理论上限 104 / 现实 85–90** → 80–84 已到 90–98%。要 90–100 得动硬件（第 4 条内存 / 24GB 显卡）。

## 发版怎么做（本仓库约定）

1. 改 `VERSION`（如 1.5.3）、`CHANGELOG.md` 顶部加一节（日期 + 改了什么）。
2. README 顶部 `> **版本：v1.5.3**` 同步。
3. `git commit` → `git push origin main` → `git tag -a v1.5.3 -m …` → `git push origin v1.5.3`。
4. 实测数据写 `docs/benchmarks.md`（新 §），不要只写在 commit message 里。
5. 推 tag 后 GitHub Actions（`.github/workflows/release.yml`）会自动用 `CHANGELOG.md` 的对应段做 notes 建 **GitHub Release**（`GITHUB_TOKEN`，`contents: write`）。要补建旧 tag：Actions → **Release on tag** → Run workflow → 填 `v1.6.7 v1.6.8`（可空格分隔多个）。
| **v1.6.75** | 2026-12-22 05:11 | **更正 v1.6.74 半套（NameError）**：补 README/ITERATIONS 行、VERSION 1.6.75；gate 加「第一节=当前版本」检查 | 内容同 v1.6.74 | — |
| **v1.6.76** | 2026-12-22 05:17 | **seppia v0.8.2 sm75：s8tc OFF 更慢（回 ON）+ 质量门 27/28@400** | OFF 35.49/38.22 vs ON 37.09/39.28；co3 真错 | benchmarks §73 |
| **v1.6.77** | 2026-12-22 06:08 | **BasinKV 512K int8 = 64.3 tok/s（+2% 噪声，没到 80）**；1M int8 开跑 | 真 532,501；prefill 2906.8 @183.2；drafts 63/86 | benchmarks §74 |
| **v1.6.78** | 2026-12-22 09:06 | **夜班收官：1M int8 47.8（<52.0）；512K/1M ≥80 未达成** | 整夜最好 512K 64.3 / 1M 52.0 / 256K 69.7 / prefill 908.8；8083 native 还原 | benchmarks §75 |
| **v1.6.79** | 2026-12-22 12:24 | **dashboard-v3 引擎选择 2→3**（+sm75 seppia）；界面验证 200 | 8095 重启 pid 21716；api/engine-mode 接受 seppia | — |
| **v1.6.80** | 2026-12-22 12:30 | **午间窗口：appergb 新 patch prefill 922.4（新最好）；月下雪包 512K 65.7 / prefill 504.6** | 256K 无损 int8 −17.7% 未达；短基线 84.65 | benchmarks §76 |
| **v1.6.81** | 2026-12-22 | **4090 seppia 0.8.2 @1M 修好 + 新模块 seppia082** | `--kv-host-budget 2gb` 修 parking 失败（119→371.6）；+`--embed-host off --draft-tokens 15` → 377.3 中位 / **487.0 平均** | b103 chat 377.3 / mean 487.0 / max 759.7；4K 14618 / 16K 15985 / agent 386.8；用户确认「平均」口径 → ≥400 达成 |
| **v1.6.82** | 2026-12-22 | **公平对决 0.7.0 vs 0.8.2 @1M：0.7.0 快 6–11% → 切回 seppia070（DFlash2-only）** | bench_fair n=15：0.7.0 中位 429.8 / 平均 546.9 / 峰值 883.8 / TTFT 27.8ms；0.8.2 404.5 / 493.5 / 74.7ms；0.8.2 37/40 host-backed 无 CLI 可修 | bench/fair/FAIR-082-vs-070.md；`--moe-host-budget off` INFEASIBLE；新模块 seppia070，`.active=seppia070` |
| **v1.6.83** | 2026-12-22 13:22 | **午间收官（2060）：appergb 新 exe 512K 60.2（旧 64.3）无收益；8083 还原 native** | prefill 2912.4 @182.8；月下雪包 512K 65.7 / prefill 504.6 | benchmarks §78 |
| **v1.6.84** | 2026-12-22 14:20 | **4090 回 0.7.0 定版（vision 开）；0.8.2 追加 3 组仍不敌；面板拉新** | b112 331.0 / b113 362.5 / b115 338.7 全 < b103 377.3；切 seppia070（1M，DFlash2-only）；dashboard-v3 + panel.mjs 更新 | 8083 /v1/models 1048576, text+image；8095 /api/status 200 |
| **v1.6.85** | 2026-12-22 14:06 | **watchdog 文案修正（读 .engine-mode，不再硬编码 KVMem）** | 新 watchdog PID 19480；8083 native loaded 131072 | benchmarks §80 |
| **v1.6.86** | 2026-12-22 14:15 | **澄清两个面板**：8095=dashboard-v3；panel.mjs v1.6.17=旧极简便携版 | — | — |
| **v1.6.87** | 2026-12-22 14:35 | **dashboard 引擎选择改成列表选择器（共 3 个，列优/劣）** | 8095 重启 PID 5132；页面 35670 B | benchmarks §81 |
| **v1.6.89** | 2026-12-22 15:05 | **4090 特供版** | 引擎选择/启停/跑分接 4090 引擎模块（bfe_engine.py），5 个 4090 引擎中选；隐藏 2060 专用按钮 | /api/engine-mode active=seppia070 engines 5; up=true ctx 1048576 |
| **v1.6.90** | 2026-12-22 14:45 | **2060：按上下文档位一键切最优配置**（128K native / 256K·512K BasinKV int8 / 1M wht4）| 验证 589824→131072 | benchmarks §82 |
| **v1.6.91** | 2026-12-22 14:48 | **大肥鱼工作台侧栏改可选：默认隐藏，BFE_DAYU=1 才显示** | 8097 默认 disabled；8095 PID 20484 正常 | benchmarks §83 |
| **v1.6.94** | 2026-12-22 15:25 | 4090 唯一最优引擎 + 速度显示修复 | config `best:true` → engineList 只返回 seppia070（engines 5→1）；速度门槛 ≥150→≥50（bench 100-token 计入）；1M 压测后要重启引擎 | engines 1; 重启后 quick bench 中位 412.8（此前 259.7） |
| **v1.6.95** | 2026-12-22 14:53 | **修打开聊天**：chat.html 进仓库 + 相对路径（不再写死作者机）| /chat 200 len 23391；PID 7976 | benchmarks §85 |
| **v1.6.96** | 2026-12-22 15:04 | **2060 dashboard 同样存在 ≥150 阈值 bug → 改 ≥50**（学 4090 v1.6.94）| 8095 PID 6540；page ≥50 | benchmarks §86 |
| **v1.6.97** | 2026-12-22 15:06 | **GitHub 基础信息（README 首屏/实测/面板）更新到当前状态** | 文档 | — |
| **v1.6.92** | 2026-12-22 14:49 | **删掉旧参数预设下拉+保存预设**（native-only，已被 4 档按钮取代）| 8095 PID 22568；页面无 presetSel | benchmarks §84 |
| **v1.6.88** | 2026-12-22 14:55 | **dashboard-v3 4090 适配版** | /metrics 404 → 回退 /v1/stats + /v1/logs；MODEL_ROOTS 加 D:\seppia\models；BFE_API/BFE_WLOG/BFE_MODEL_ROOTS | 4090 /api/status up=true models 2 requests 2 watchdog 4 |
| **v1.6.98** | 2026-12-22 15:26 | **4090 面板按 DASHBOARD-STANDARD 统一标准**：引擎 5 选 1 列表（优/劣 数字 · ← 当前 · ★ seppia070 最优解 · 编号切换）；补回 loadEngMode；配置加 pro/con；§4 4090 档案 | node --check PASS；8095 PID 12268；engines 5；/chat 200；gate PASS | benchmarks §87 |
| **v1.6.99** | 2026-12-22 16:25 | **1M 满上下文 1,038,434 token 过 needle；官方 4090 262K benchmark 复现 80–81%（464.4/470.8 vs 579.4）；视频 BV1GuU6zuEKD** | 1M needle：prefill 5,319.7 / decode 36.65 tok/s；0.8.2 262K：464.4 → 470.8；官方 579.4 | docs/BENCH-4090.md |
| **v1.6.100** | 2026-12-22 19:06 | **appergb main 新默认值 2060 短屏：m400/prefill 全部无收益** | batch72 8 臂 / batch73 6 臂 | benchmarks §88 |
| **v1.6.101** | 2026-12-22 19:31 | **kv-block-cache 256K plain 187.5/54.2 远不如 BasinKV int8 (316.9/69.7) → main 新默认值全部无收益** | batch75 | benchmarks §89 |
| **v1.6.102** | 2026-12-22 19:48 | **`--basinkv-qsa` 256K 62.1（baseline int8 69.7）→ 不采用** | batch76 | benchmarks §90 |
| **v1.6.103** | 2026-12-22 19:59 | **prefill 组合 5 变体：无新最好（vphys 922.4 追平）** | batch77 | benchmarks §91 |
| **v1.6.104** | 2026-12-22 20:06 | **256K BasinKV int8 质量门 28/28**（genTps 87.17 avgTok 96.9）| batch78 | benchmarks §92 |
| **v1.6.105** | 2026-12-22 20:06 | **口径更正：「≥80」= decode 中位数（非平均）** | 用户 20:10 | benchmarks §93 |
| **v1.6.106** | 2026-12-22 21:05 | **256K int8 再扫 4 旋钮（t14/w12/w6/lookup0）全部 ≤69.7** | batch79 | benchmarks §94 |
| **v1.6.107** | 2026-12-22 21:24 | **256K int8 短屏 7 臂：只 cb07/dcb40 微超（噪声级）→ 上真 256K** | batch80 | benchmarks §95 |
| **v1.6.108** | 2026-12-22 21:56 | **真 256K 验证 cb07/dcb40 = 66.8/61.5（<69.7）→ 短屏赢家不成立** | batch81 | benchmarks §96 |
| **v1.6.109** | 2026-12-22 23:06 | **256K int8 最后 4 个 BasinKV 旋钮（beta0.05/0.20 cap6/12）全 < 69.7** | batch82 | benchmarks §97 |
| **v1.6.110** | 2026-12-22 23:25 | **256K int8 短屏 batch83：只 defer-rank 2 名义 +0.4%（噪声）→ 真 256K 复测** | batch83 | benchmarks §98 |
| **v1.6.111** | 2026-12-22 23:58 | **256K 真 prompt dr2 60.3 / lookup2 60.9 < 69.7 → 不采用** | batch84 | benchmarks §99 |
| **v1.6.112** | 2026-12-23 00:01 | **目标改为「逼近 2060 现实上界」**（不再硬追 ≥80 / 1000 / 1 亿）| benchmarks §100 | — |
| **v1.6.113** | 2026-12-23 00:47 | **超 MFlashKV 尝试1：BasinKV block_size 16→32 重编 → 256K 65.4 < 69.7，回滚** | batch85 | benchmarks §101 |
| **v1.6.114** | 2026-12-23 00:59 | **QAQ(TRIP) 思路本地实测：L3_PF/L3_PF_TOP/ADAPT_LAG/STAGE_PIN 短屏全部不涨 → 不采用** | batch86 | benchmarks §102 |
| **v1.6.115** | 2026-12-23 03:43 | **UD-Q4_K_XL 混合精度真 256K：15.9 tok/s < IQ4_XS 69.7 → 不采用** | batch87 | benchmarks §103 |
| **v1.6.116** | 2026-12-23 03:44 | **文档瘦身：README 版本表只留最新 5 版（其余→ITERATIONS 完整名单）；CHANGELOG 5 节+归档；AGENTS §3.4** | — |
| **v1.6.117** | 2026-12-23 03:45 | **修正：版本表严格 5 条（v1.6.113–v1.6.117）；v1.6.111 移入归档** | — |
| **v1.6.118** | 2026-12-23 08:50 | **08:50 收尾：夜间 batch79–87 全部无新最好；补 raw JSON；目标「逼近 2060 现实上界」** | benchmarks §104 |
| **v1.6.119** | 2026-12-23 10:22 | **RTX 3080 Laptop 16GB Seppia run40 1M+vision 档案：真 1,008,073 token 检索通过，但 decode 41.82 vs 短基线 180.874（掉 76.88% > 10% 未达 1M 可用线）；官方 0.8.2 隔离对照 118.90–128.96 未超基线不升级** | 库内 `configs/rtx3080-laptop-16gb/run40/` + README/SHA256；不称推荐/headline；未跑质量门 | benchmarks §105 |
| **v1.6.120** | 2026-12-23 11:59 | **「KV 全驻显存」搬 2060 实测：native 256K + q4_0 KV → 135,168 行 OOM，不采用** | benchmarks §106 |
| **v1.6.121** | 2026-12-23 12:10 | **ThinkBook 4060 8GB · BasinKV 512K cap 8→4：真 513,503-token needle decode 68.2→91.6 tok/s（hit✓），prefill 162.5→198.6 tok/s；28题 27/28 → 实测档案（未达推荐门槛）** | benchmarks §107 |
| **v1.6.123** | 2026-12-23 15:30 | **4090 面板：无 ≥50 token 样本时回退显示「最新单条」并标 <50 不计中位** | dashboard/dashboard-v3.mjs | 重启后 1 条 10-token 请求 → 大数字恢复显示 175 tok/s |
| **v1.6.122** | 2026-12-23 12:55 | **4090 面板修数：前缀缓存命中率 7448% → 98.7%；旧请求记录归一；停引擎时 LIVE 徽标「未连接」** | prompt=reused+prefilled；hit=reused/prompt；dashboard/dashboard-v3.mjs |
| **v1.6.124** | 2026-12-23 15:35 | **4090 面板「跑分」修 8083 残留：/api/bench 的 spawn 加 --url API（8080）→ 中位 402.5 / 平均 529.8 / 峰 874.3，n=15** | dashboard/dashboard-v3.mjs | /api/bench median 402.5（分题 831.6 / 402.5 / 350.6），TTFT 31.3 ms |
| **v1.6.125** | 2026-12-23 16:14 | **一键部署：一键部署.cmd 下引擎+模型 32GB → 写配置 → 启动 8083；一键启动.cmd（脚本实测 loaded）；版本表恢复严格 5 条** | docs/ONECLICK.md · benchmarks §108 |
| **v1.6.126** | 2026-12-23 16:17 | **统一上架规则：catalog/engines.json；一键部署扫描设备→列本机实测引擎速度→用户选→下载启动** | docs/CATALOG.md · benchmarks §109 |
| **v1.6.127** | 2026-12-23 16:46 | **候选后选项 docs/CANDIDATES.md：未试旋钮 A1–A11 + 同标准引擎对比表（395 Qwen4 排队清单；24h 不停）** | docs/CANDIDATES.md |
| **v1.6.128** | 2026-12-23 19:50 | **4090 面板「终止引擎」跟 BFE_API 端口走：/api/engine/stop 传 --port 8080** | dashboard/dashboard-v3.mjs | 端口参数随 BFE_API（沙箱内带参消息确认） |
| **v1.6.129** | 2026-12-23 20:11 | **CANDIDATES §E 用户新指令：往理论极限逼 + 无损过 gate + 多路并发指标 + 大胆试** | docs/CANDIDATES.md |
| **v1.6.130** | 2026-12-23 20:12 | **CANDIDATES §F：Hexue3/qwen4-basalt-optimized 思路 → F1 tail-skip 5/6/8 · F2 swap-adaptive · F3 prompt-cache 排队** | docs/CANDIDATES.md |
| **v1.6.131** | 2026-12-23 20:32 | **ThinkBook 4060 8GB depth curve：128K acceptance 60.92 / 256K m400 39.62 / A 组旋钮 256K/512K 全 OOM** | benchmarks §110 | 128K acceptance overall median 60.92；256K m400 39.62；defer-rank1/stage-ahead512/q4_k+head/int8 256K 全 OOM |
| **v1.6.132** | 2026-12-23 21:33 | **CANDIDATES §G：视频 BV1f6CnzmEwW → GSQ-RCO 量化 IQ3_XXS/IQ3_S + ngram Q8_0 排队试** | docs/CANDIDATES.md |
| **v1.6.133** | 2026-12-23 21:47 | **CANDIDATES §H：256K 无损 → 512K → 1M（真 prompt 实测）+ 实验后台化** | docs/CANDIDATES.md |
| **v1.6.134** | 2026-12-23 21:49 | **用户更正：几乎无损=掉速<5% → §H 线 256K 79.8 / 512K 79.8 / 1M 80.3** | docs/CANDIDATES.md |
| **v1.6.135** | 2026-12-23 21:54 | **用户 21:56：不采用 Q3 权重；GSQ-RCO 只借方法造「自己的 Q4」→ G4** | docs/CANDIDATES.md |
| **v1.6.136** | 2026-12-23 21:59 | **CANDIDATES §I：视频 BV1Z2UgzhEM6 → engine-tuning-kit 方法评估** | docs/CANDIDATES.md |
| **v1.6.137** | 2026-12-23 22:03 | **24h 自升级流程 docs/SELF-UPGRADE.md（目标模式：Q4·256→512→1M·三套题 100%·实测）** | docs/SELF-UPGRADE.md |
| **v1.6.138** | 2026-12-23 22:24 | **用户 22:25 改硬门：三套题 100% → 28 题全对（28/28✅）；三套题 fresh 基线（bench_v2 62/100）留参考** | docs/SELF-UPGRADE.md |
| **v1.6.139** | 2026-12-23 22:31 | **上传纪律：只上传「提升」的部分（AGENTS §3.4）；已装 dsh-loop-guard 1.0.13** | AGENTS.md · docs/SELF-UPGRADE.md |
| **v1.6.140** | 2026-12-24 00:22 | **用户 00:20：能同时开工的就同时开工（Qwen4 24h 可并行 → SELF-UPGRADE §2 并行原则）** | docs/SELF-UPGRADE.md |
| **v1.6.141** | 2026-12-24 00:52 | **多路并发 --batch 2 采纳：aggregate 86→107（+25%），单流 86 不掉；gate28 28/28 ✅** | docs/benchmarks.md §111 |
| **v1.6.142** | 2026-12-24 01:39 | **更正 §号：多路并发正文 → §111；新增 §112 上游更新检查** | docs/benchmarks.md §111–§112 |
| **v1.6.143** | 2026-12-24 12:52 | **上下文卫生（context rot 对策）→ docs/CONTEXT-HYGIENE.md + tune2\STATE.md 冷启动看板** | docs/CONTEXT-HYGIENE.md |
| **v1.6.144** | 2026-12-24 14:29 | **生产引擎升级 poly15→poly17（上游最新；gate28 28/28 ✅；缺 cublas64_13.dll 修复）** | docs/benchmarks.md §113 |
| **v1.6.145** | 2026-12-26 05:50 | **生产引擎 poly18→poly18-mod（stage-lend decode 默认 ON fork）：512K +4.4% / 256K +5.8–8.7%；gate28 生产配置 28/28 ✅；preflight 15/15** | docs/benchmarks.md §114 |
| **v1.6.146** | 2026-12-26 05:53 | **catalog/engines.json 反映 poly18-mod 生产：128K 79.65 default + 256K/512K stage-lend 69.7/66.4；poly15 128K/256K 去掉、1M 标 legacy；config 模板 exe 同步 poly18-mod** | catalog/engines.json · docs/benchmarks.md §114 |
| **v1.6.147** | 2026-12-26 15:40 | **许可：原创部分改 AGPL-3.0（+ 商业授权）+ 商标声明；NOTICES 更新到 poly18-mod** | LICENSE · COMMERCIAL-LICENSE.md · TRADEMARK.md · docs/THIRD-PARTY-NOTICES.md |
| **v1.6.148** | 2026-12-26 16:10 | **文档：过时数字更新到 poly18-mod（README/CATALOG/DASHBOARD-STANDARD）** | README · docs/CATALOG.md · docs/DASHBOARD-STANDARD.md |
| **v1.6.149** | 2026-12-26 17:06 | **一键部署 EXE 安装器 BigFatFish2060-Setup.exe（双击自动检查+拉引擎/模型+写配置+启动 8083，以后再双击即启动）；引擎源 poly15→poly18 官方 release + stage-lend env（=poly18-mod 行为，无需自托管二进制）；无性能改动** | deploy/BfeSetup.cs · deploy/oneclick-2060.ps1 · docs/ONECLICK.md |
| **v1.6.150** | 2026-12-26 18:20 | **公开源码补丁 + 复刻步骤 docs/SOURCE.md（poly18-mod stage-lend default patch、poly19-mod patch）** | docs/SOURCE.md · patches/*.patch |
| **v1.6.151** | 2026-12-26 22:55 | **128K 生产回巅峰：exe poly18-mod→poly15 + 去掉 --batch 2（专家槽 1441→1643）· m400 中位 87.14 ≈ 87.7；bk148 同批 A/B poly15 86.68 vs poly18-mod 85.82 平手；catalog 默认档切 poly15；旧「87.7 vs 79.65」= 槽数/显存条件差，非回退** | catalog/engines.json · docs/benchmarks.md §115 · native-8083.json · README/CATALOG/DASHBOARD/ONECLICK（实测：tune2 ledger bk148-* + 生产 m400） |
| **v1.6.152** | 2026-12-27 00:26 | **修正 v1.6.151 遗漏：repo 模板 native-8083.json 去 --batch 2（一键 128K 才真 1643 槽）+ display_name 回 poly15；benchmarks §115 槽位口径修正（生产=1643槽→87.14，非~1420）** | configs/rtx2060-6gb/native-8083.json · docs/benchmarks.md §115（实测：主控生产 m400 + bk148） |
| **v1.6.153** | 2026-12-27 01:15 | **128K 真长上下文实测（native 54.5–61.3 vs BasinKV 68.6）；更正 m400 口径** | docs/benchmarks.md §116 |
| **v1.6.154** | 2026-12-27 14:50 | **128K 默认档切 BasinKV int8（poly18-mod）→ 真 128K 68.6 tok/s；poly15 native 标 legacy** | docs/benchmarks.md §116 · catalog/engines.json |
| **v1.6.155** | 2026-12-27 15:00 | **开源协议合规自查 docs/LICENSE-AUDIT.md + README 明写「基于 PolyStrata (MIT) 修改」** | docs/LICENSE-AUDIT.md |
| **v1.6.156** | 2026-12-27 16:55 | **128K 专用档 BasinKV int8 + ctx 131072 → 74.4 tok/s（+21%）；gate28 28/28** | docs/benchmarks.md §117 |
| **v1.6.157** | 2026-12-27 23:58 | **一键部署：已有本地 Qwen4 GGUF 就直接用（扫描/编号/`-ModelPath`，不下 32GB；arch≠qwen4exp 拒绝）；EXE 每次刷新小文件、透传参数、补 128K 默认档 config** | deploy/oneclick-2060.ps1 · deploy/BfeSetup.cs · docs/ONECLICK.md |
| **v1.6.158** | 2026-12-29 18:41 | **2060 面板遥测/控件真值修正：显存改 Windows WDDM 真值（5,408 MiB，不再用引擎 5,677）；内存/CPU 系统直采；128K 档改 BasinKV ctx131072、256/512K→ctx589824 真切换；极速/稳准仅 KVMem 显示；诊断不自动套预设；聊天页上下文动态** | dashboard/dashboard-v3-2060.mjs · dashboard/chat.html · docs/DASHBOARD-STANDARD.md |
| **v1.6.159** | 2026-12-30 12:47 | **一键部署小白化：桌面「大肥鱼面板」快捷方式；启动链路自动拉起 8083 + 8095 监控面板 + 浏览器（部署包补齐 dashboard 与 open-panel/create-shortcut 脚本）** | deploy/open-panel-2060.ps1 · deploy/create-shortcut-2060.ps1 · deploy/oneclick-2060.ps1 · deploy/BfeSetup.cs（实测：.lnk 正确 + open-panel exit 0；Parser 0 errors；csc OK） |
| **v1.6.160** | 2026-12-30 13:03 | **启动动画「大肥鱼开饭」：按人设卡做鲸鱼娘启动画面（端白米饭 → GPU 电饭煲蒸饭 → 开饭）；真实 /api/status 驱动，可跳过可静音；快捷方式先播 /splash** | dashboard/splash.html · dashboard/dashboard-v3-2060.mjs · deploy/open-panel-2060.ps1 · deploy/open-dashboard.ps1 · deploy/BfeSetup.cs | —（启动画面：8095 /splash 200、headless Edge 截图 scene=1/cook/ready、Parser 0 errors） |
| **v1.6.161** | 2026-12-30 13:14 | **识图放 CPU：一键部署保留 vision（gpu=false，CPU 视觉头）+ 自动下 mmproj-BF16.gguf（sha256）+ -NoVision 开关** | deploy/oneclick-2060.ps1 · docs/ONECLICK.md | —（dry-run 生成 config 含 vision gpu=false；-NoVision 无 vision；Parser 0 errors；未在 2060 发起识图请求） |
| **v1.6.162** | 2026-12-30 13:29 | **数据口径更新（用户 2026-12-30 更正）：128K 中位 84 / 最高 93 tokens/s · 256K 69.7 · 512K 67 · 1M 57 legacy；README/catalog/benchmarks §118 同步** | README · catalog/engines.json · docs/benchmarks.md §118 · docs/ONECLICK.md · docs/DASHBOARD-STANDARD.md · docs/CATALOG.md | —（口径更正；原始 JSON 待补录） |
| **v1.6.163** | 2026-12-30 14:15 | **桌面图标换新：Q 版大肥鱼抱碗白米饭（PH3 光影重塑 V5.1，透明底 512 PNG + 多尺寸 .ico）；快捷方式指向 bfe.ico；安装包内置图标并重编 Setup.exe** | dashboard/bfe.ico · dashboard/bfe-icon-512.png · deploy/create-shortcut-2060.ps1 · deploy/BfeSetup.cs | —（临时目录建 .lnk 验证 IconLocation=...\dashboard\bfe.ico,0；Parser 0 errors） |
| **v1.6.164** | 2026-12-30 14:21 | **GitHub 首页顶部展示大肥鱼图标（README 顶部居中 + docs/assets/bfe-icon-512.png）；本机桌面快捷方式图标刷新为 bfe.ico** | README · docs/assets/bfe-icon-512.png | —（README 渲染；本机两快捷方式 IconLocation=...\dashboard\bfe.ico,0） |
| **v1.6.165** | 2026-12-30 18:00 | **一键部署修下载：curl 加 `--ssl-no-revoke`（修 Windows CRYPT_E_NO_REVOCATION_CHECK / exit 60：吊销服务器连不上导致引擎 zip 下载失败）；重编 Setup.exe** | deploy/oneclick-2060.ps1 · deploy/BfeSetup.cs | —（他机报错复现：curl exit 60 0x80092012；修复参数待他机复跑确认） |
| **v1.6.166** | 2026-12-30 21:01 | **面板加「⬇ 一键更新」：从 GitHub 仓库拉取最新版本（git pull origin main）+ 同步面板文件 + 自动重启 8095** | dashboard/dashboard-v3-2060.mjs · kvmem/monitor/dashboard-v3.mjs | —（node --check 通过；/api/update 实测返回 ok；面板 8095 实测页面含按钮） |
| **v1.6.167** | 2026-12-30 21:02 | **修「一键更新」自动重启：cmd /c start 脱离 PowerShell（+update.log）** | dashboard/dashboard-v3-2060.mjs · kvmem/monitor/dashboard-v3.mjs | —（改脏部署副本→POST /api/update→synced+restart→8095 新 PID 正常、页面含 updateBtn） |
| **v1.6.168** | 2026-12-31 23:24 | **修面板「启动引擎」在部署版 ENOENT（部署机无 D:\HarnessWork\kvmem）** | dashboard/dashboard-v3-2060.mjs · deploy/open-panel-2060.ps1 | 本机 node --check 通过；PORT=8097（开发）/ 8098（模拟部署）GET /api/status 200；未在真部署机实测 |
| **v1.6.169** | 2026-12-31 23:59 | **清掉面板剩余写死开发机路径（/api/update、optimize、presets 模板、bench、model、engine-mode、dayu）；部署版接口改明确提示** | dashboard/dashboard-v3-2060.mjs | 本机：node --check；模拟部署（8098）各接口 ok:false 明确提示；开发（8097）正常 |
| **v1.6.170** | 2027-01-01 00:00 | **部署版 native 预设模板优先部署机 config\native-8083.json（仓库模板含作者机路径仅兜底）** | dashboard/dashboard-v3-2060.mjs | 本机 node --check；开发 8097 预设正常；upload_gate PASS |
| **v1.6.171** | 2027-01-01 01:51 | **新增 docs/2060-ENGINE-FEATURES.md（2060 定制引擎功能来源表 + 可借鉴未实装清单 + 换机复现）** | docs/2060-ENGINE-FEATURES.md | —（文档） |
| **v1.6.172** | 2027-01-01 13:23 | **修重跑一键部署仍是旧面板代码：open-panel 总是重启旧面板** | deploy/open-panel-2060.ps1 | 临时 InstallDir + PanelPort 8099 实测第二次运行换新 PID、status 200 |
| **v1.6.173** | 2027-01-01 14:00 | **4090 256K 最快仍是 seppia v0.7.0 (c4) 393.7 tok/s；查清 0.8.6/0.9.0 更慢原因；seppia070.json → 512K c4** | configs/rtx4090-24gb/seppia070.json · docs/BENCH-4090.md | 256K 套件 c4 393.7；upload_gate PASS |
| **v1.6.174** | 2027-01-01 22:01 | **2060 引擎选型原则：KVMem+X 最优（MoE→KVMem+PolyStrata、dense→KVMem+ninfer）；量化类实验均未超基线** | docs/2060-ENGINE-FEATURES.md | —（文档） |
| **v1.6.175** | 2027-01-02 17:46 | **4090 面板换新：dashboard-v3-4090.mjs（2060 v1.6.174 面板基线 + 4090 模块）；旧 dashboard-v3.mjs 删除** | dashboard/dashboard-v3-4090.mjs · dashboard/open-dashboard-4090.ps1 · docs/DASHBOARD-STANDARD.md | 8097 实例 API smoke 200；无头 Edge 截图 524,288 / 5 引擎 / 467 tok/s；upload_gate PASS |
| **v1.6.176** | 2027-01-02 17:55 | **4090 面板清 2060 残留（/splash 302 → /、页脚 /v1/stats 口径、删 2060 旧 handler 死代码）** | dashboard/dashboard-v3-4090.mjs · docs/DASHBOARD-STANDARD.md | 8097 smoke；upload_gate PASS |
| **v1.6.177** | 2027-01-02 20:35 | **安装器支持自定义安装/下载目录**：Setup 先问你要装/下到哪（回车=默认用户目录，或输入 D:\...；-InstallDir 可跳过），引擎/模型/缓存全放所选目录 | deploy/BfeSetup.cs · BigFatFish2060-Setup.exe · README | csc 编译通过；未完整下载实测 |
