### v1.6.139 — 2026-12-23 22:31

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

 更新日志 · 历史归档（v1.6.139 及更早）

> 从 CHANGELOG.md 拆出的旧版本原文（不删改）。当前 → [CHANGELOG.md](../CHANGELOG.md) · 完整版本名单 → [ITERATIONS.md](ITERATIONS.md)

## v1.6.132 — 2026-12-23 21:33

### CANDIDATES §G：视频 BV1f6CnzmEwW → Qwen4-35B-A3B GSQ-RCO 量化（ISTA-DASLab）
- 视频自报：GSQ-RCO 综合 100.2% BF16；IQ2_S≈13GB / IQ3_S≈16GB；LocMod(llama.cpp) + IQ3_XXS + ngram Q8_0；16GB 卡 90+ tok/s。
- 旁证 Strata issue #10531：RTX A2000 4GB + GSQ-RCO-IQ2_S → tuned 35 tok/s（Strata 0.2.35）。→ GSQ-RCO GGUF 在 Strata 系引擎能跑，poly15 要实测。
- 排队 G1 IQ3_XXS · G2 IQ3_S · G3 IQ2_S；3.25–3.5bpw vs UD-IQ4_XS ~4.25bpw → 权重流量 −20%（理论上限抬高）。
- 注意：换权重 →「Q4 UD-IQ4_XS 必须」暂时放宽；该 repo 是 BF16 base（非 abliterated）；采纳前过 gate28。

## v1.6.131 — 2026-12-23 20:32

### ThinkBook 4060 8GB depth curve + A 组旋钮 OOM 记录：128K acceptance overall 60.92，256K/512K A 组全 OOM
- 128K 基线（native q8_0 KV）：acceptance predictable 76.41 / general 56.20 / complex_code 62.00 / overall 60.92 median；needle 128K prefill 682.4 tok/s；prefill_bench 1K/4K/16K = 311.05 / 541.2 / 777.2 tok/s（log_read）；m400 client-side 54.43 median。
- 256K BasinKV cap4：m400 39.62 median；defer-rank=1 OOM。
- 512K cap4：defer-rank=1 / stage-ahead=512 / dense-requant q4_k+head 全 OOM（§107 已记录 91.6 engine needle）。
- 结论：4060 8GB 上 512K BasinKV cap4 已显存饱和，A 组旋钮（2060 6GB 清单）在 256K/512K 不成立。
- benchmarks §110。

## v1.6.130 — 2026-12-23 20:12

### CANDIDATES §F：Hexue3/qwen4-basalt-optimized（用户转来，暖雪的思路）→ 只借思路，安排 3 项测试
- 他们：RTX 5060 Ti 8GB / i5-14600K；自编译 exe 只编 sm_120（50 系）→ 2060 sm75 跑不了；模型 Swift-Heretic Basalt NVFP4。数字不当自己的。
- 新排队：**F1 --tail-skip 5/6/8**（他们的 route-tail-skip 6：+18~23% 但质量 −2 题、有损 → 必过 gate）· **F2 --swap-adaptive** · **F3 --prompt-cache-every/--prompt-cache**。
- 不可借：gu8 AVX-VNNI（i7-10700 无）、pool-affinity/pool-workers、adapt-*、suffix-draft（poly15 无此开关）、conv-cache 磁盘水合（无）。
- dflash2 已否（256K 真 63.4）。

## v1.6.129 — 2026-12-23 20:11

### 用户 20:10 新指令入档（docs/CANDIDATES.md §E）：往理论极限逼 · 无损需过 gate · 多路并发指标 · 大胆试
- 只要没到理论上限（decode ~104 tok/s）就是优化有问题 → 256K/512K/1M 离 104 还远（dr1 256K 75.6 = 73%）；128K 87.7 已贴近现实 85–90。
- 「理论上无损」不能假设：任何提速要过 28/28 + bench_v2 + acceptance。
- 新增多路并发指标（N=1/2/4/8 并发 → aggregate tok/s、per-stream、p95）—— tools 只有单流 m400，需新写并发测速脚本。
- 大胆试；一次一变、同口径对比。
- 顺手把版本表/CHANGELOG 恢复严格 5 条（v1.6.124/123 移入归档）。

## v1.6.128 — 2026-12-23 19:50

### 4090 面板「终止引擎」跟着 BFE_API 的端口走：8080 迁移后 CLI `stop` 默认 --port 8083 空转

- 12-23 引擎迁到 8080 后，面板 `/api/engine/stop` 仍调 `bfe_engine.py stop`（CLI `--port` 默认 8083）→ 点了没反应（只去停了已空的 8083）。`/api/engine/start` 走 `use <active>`，用配置里的 port，没这条问题。
- 修：`const okSpawn = bfe(['--port', (new URL(API).port || '80'), 'stop']);` — 跟随 `BFE_API` 的端口（默认 8080）。
- 文件：`dashboard/dashboard-v3.mjs`。本会话在 DSH 沙箱里 python 子进程 taskkill 受限（停完仍被占），端口参数已确认传到（返回「停 8080 的 4090 引擎」）；真实环境待终验。

## v1.6.127 — 2026-12-23 16:46

### 候选后选项 docs/CANDIDATES.md：2060 未试旋钮 A1–A11 + 同标准引擎对比表（给 395 Qwen4 执行代理的排队清单）
- A1 defer-rank 1 · A2 stage-ahead 512 · A3 DFlash2 窗口 6 · A4 dense-requant q4_k+head · A5 READ_MIB 2048 · A6 关思考+采样 · A7 128K --kv q4_0（新）· A8 128K kv int8/int8k · A9 1M 深上下文旋钮 · A10 basinkv-cap 7/9/10 · A11 若 A7 好再上。
- 用户 16:50：这些想法全保留作后选项，让 395 的 Qwen4 直接去干；**24h 不用停（免费）**；主控只验收。
- B 引擎同标准对比表（native / BasinKV int8 / wht4 / KVMem / seppia sm75 / appergb prefill 变体）；C 质量门；D 已否清单。

## v1.6.126 — 2026-12-23 16:17

### 统一上架规则：catalog/engines.json；一键部署 = 扫描设备 → 列本机实测引擎/速度 → 用户选择 → 下载启动
- 新增 catalog/engines.json（schema 1）：machines（gpu_match）+ engines（rtx2060 三档：native 128K 87.7 / BasinKV int8 589824 69.7–64.3 / wht_int4 1M 52.0，均带 evidence=实测 + source）+ other_machines（4090/ThinkBook 参照）。
- deploy/oneclick-2060.ps1：nvidia-smi 扫描→匹配机型→打印候选表（含 ctx/decode 中位/evidence）→ 输入编号（或 -Engine <id> 跳过交互）→ 用该条目的 config/expert_profile/arg_override 生成 8083 配置。
- 新增 configs/rtx2060-6gb/expert-profile-work.bin（1M 档用，148,141 B sha C2DF5845…）+ docs/CATALOG.md；AGENTS §3.5「引擎/档位统一登记」。
- 验证：-Engine rtx2060-poly15-basinkv-int8 → 配置含 --basinkv、max-context 589824；-Engine …-1m-wht4 → wht_int4、1048576、expert-profile-work.bin；native→131072。

## v1.6.125 — 2026-12-23 16:14

### 一键部署：`一键部署.cmd`（下引擎+模型 32GB → 写配置 → 启动 8083）；`一键启动.cmd`；版本表恢复严格 5 条
- 新增 deploy/oneclick-2060.ps1 + deploy/start-2060.ps1 + 根 一键部署.cmd / 一键启动.cmd + docs/ONECLICK.md + configs/rtx2060-6gb/expert-profile-trained.bin。
- 下载：PolyStrata v0.2.20-poly.15 Windows zip (121,144,848 B) + 源码 zip → terminal；模型 UD-IQ4_XS 两片（20,516,282,464 / 11,520,258,240 B，sha256 7cfc30e5… / 419b9385…）；curl -C - 断点续传 + sha 校验。
- 修：启动缺 cublas64_13.dll → pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96 + PATH 加 nvidia\cu13\bin\x86_64。
- 验证：测试安装目录（hardlink exe + 复制 terminal + 真模型）跑 start-2060.ps1 → 8083 loaded max_context 131072（109 s 含 pip 401.9MB 下载）。全新从零下载链路未在干净机器端到端验证。
- 版本表恢复严格 5 条（v1.6.121–v1.6.125）：把 v1.6.120 / 119 / 118 / 117 的 README 行删掉、CHANGELOG 段落原文搬到 docs/CHANGELOG-ARCHIVE.md。benchmarks §108。

## v1.6.124 — 2026-12-23 15:35

### 4090 面板「跑分」修 8083 残留：`/api/bench` 的 spawn 加 `--url API`（默认 8080）→ 跑分恢复（中位 402.5 / 平均 529.8 / 峰 874.3，n=15）

- 12-23 引擎迁到 8080 后，`/api/bench` 的 spawn 没传 `--url`，而 `bench_fair.py` 的 `--url` 默认仍是 `http://127.0.0.1:8083` → 15 条全 ConnectionRefused（`summary n=0`、median 空 → 页面「跑分：中位」）。
- 修：`spawn(BFE_PY, [BFE_BENCH, '--url', API, '--tag', 'dashboard-4090', ...])`；与面板 `BFE_API` 同一地址。
- 文件：`dashboard/dashboard-v3.mjs`；实测 `/api/bench` → median 402.5 / mean 529.8 / n 15；分题中位 831.6 / 402.5 / 350.6；TTFT 中位 31.3 ms。

## v1.6.123 — 2026-12-23 15:30

### 4090 面板：没有 ≥50 token 样本时大数字回退显示「最新单条」，并标注 <50 不参与中位（不再显示「–」）

- 重启后只有 1 条 10-token 短请求 → v1.6.122 改成 cur=null 后大数字是「–」，用户问「为啥不显示速度」。现在 `cur = curLive>0 ? curLive : (med8!=null ? med8 : latestV)`，文案写清「最新单条 10 token · <50 不参与中位 · 点「跑分」测」；有 ≥50 样本时照旧显示近 8 次中位。
- 文件：`dashboard/dashboard-v3.mjs`。

## v1.6.122 — 2026-12-23 12:55

### 4090 面板修数：前缀缓存命中率 7448% → 98.7%；旧记录归一；停引擎时 LIVE 徽标改「未连接」

- **根因**：`statsAsMetrics()` 把 seppia 0.7.0 日志的 `prefilled` 当 prompt_tokens，`hit_rate = reused / prefilled` → 1M 上下文 reused 105,842 ÷ prefilled 1,421 = **7448%**。seppia 日志里 `reused + prefilled = prompt`（109,372 + 59 = 109,431），正确分母 = reused + prefilled。
- **修**：`prompt_tokens = prefilled + reused`；`hit_rate = reused / (prefilled + reused)`；`loadReqLog()` / `pushReqs()` 对旧 `requests.jsonl` 行归一（hit_rate>1 → prompt_tokens += reused 后重算）；卡片标题「专家缓存命中」→「前缀缓存命中」（这是 KV 前缀复用，不是专家缓存）。
- **顺带**：无 ≥50 token 样本时 `cur=null` 显示「–」（不再把 latestV 当「近 8 次中位」）；`up=false` 时 LIVE 徽标显示「未连接」。
- 文件：`dashboard/dashboard-v3.mjs`（4090 特供版）。无需重测速度。
- **12-23 部署到 `D:\seppia` 后（8080）**：面板默认 API `8083→8080`、默认 WLOG → `D:\seppia\logs\serve.err`、标题/接口 chip 的 8083→8080；`configs/rtx4090-24gb/seppia070.json` port→8080 / exe→`D:\seppia\bin\bin\seppia.exe` / cwd→`D:\seppia` / log→`D:\seppia\logs\serve.err`；`dashboard/open-dashboard-4090.ps1` 默认 `BFE_API=http://127.0.0.1:8080`。引擎没动；395 网关节点已指 8080。

## v1.6.121 — 2026-12-23 12:10

### ThinkBook 4060 8GB · BasinKV 512K `--basinkv-cap` 8→4：真 513,503-token needle decode 68.2→91.6 tok/s（hit ✓），prefill 162.5→198.6 tok/s；28 题 27/28 → 机型实测档案（未达推荐门槛）

- 机器：LENOVO 21LE / Core Ultra 5 125H (14C/18T) / 31.6GB DDR5 / **RTX 4060 Laptop 8GB (sm_89)** / Windows 10 Pro 19045 / NVIDIA 610.82（原 566.24 最高 CUDA 12.7，CUDA13 的 poly.15 报 `cudaStreamCreate: unknown error` → 升级到 610.82；CUDA13 运行库走 NVIDIA redist：cudart 13.0.48 + libcublas 13.0.0.19）
- 引擎：PolyStrata v0.2.20-poly.15（官方 Windows zip，strata-poly.exe 287,815,168 B）+ 源码 zip 的 `terminal` serve.server（python 3.12 venv）；模型 `unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（hf-mirror 下载，非 abliterated）
- 相对归档 BasinKV 512K 档（`native-8083-basinkv-512k.json`）的改动：**`--basinkv-cap` 8→4**；`--vram-reserve-mib` 512→256（610.82 下 512 载入后 `cudaMemGetInfo: out of memory`，256 可 loaded）；顶层 `engine_silence_s: 0`（不设时首跑 513K prefill 到 404,405 tok 后静默 897 s 被 serve.server 按 engine_silence_s 结束引擎 → `done: 0 tokens`，不算成功）；其余同归档（resident 2048 / sphere / wht_int4 / window 8 / threads 12 / expert-swaps 256 / prompt-batch 2048 …）
- 配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-basinkv-512k-cap4.json`；启动 = `python -m serve.server --engine strata --config <该配置> --port 8083 --host 127.0.0.1`（cwd=terminal）

**真 512K 实测**（`node tools/needle.mjs 8083 390000 300`，needle 埋 ~50% 深度；prompt usage 实计 **513,503 tokens**，ctx 524,288 的 97.9%）

| 配置 | prompt tokens | hit | prefill（client） | decode（engine `generated in`） | drafts | expert cache |
|---|---:|---|---:|---:|---:|---:|
| **cap=4** | 513,503 | ✓ | 2585.1 s / 198.6 tok/s | **91.6 tok/s**（60 tok / 655 ms） | 43/57 | 94.8% |
| cap=8 | 513,503 | ✓ | 3160.6 s / 162.5 tok/s | 68.2 tok/s（40 tok / 587 ms） | 28/33 | 94.0% |

- 短上下文同配置（server 口径，m400 的 3 个 prompt，400 tok）：75.8 / 83.7 / 77.0 tok/s（中位 77.0）→ 513K 的 91.6 不低于短上下文（未掉速）；client m400 口径中位 76.94（流式块数口径，不与 engine 口径混比）
- **28 题**（`bench28_effort.mjs --port 8083 --maxtok 400`）：**27/28**（数学 9/9 · 逻辑 4/4 · 代码 5/6 · 知识 6/6 · 指令 3/3），genTps 93.01，avgTok 105.1；错题 co4（代码）。**未达 AGENTS §3.2 的 28/28 硬门槛 → 只作机型实测档案，不称「推荐配置」/headline；bench_v2 / acceptance 三类 / qwen-local-eval 未跑。**
- 原始证据：`docs/data/thinkbook-4060-basinkv512k-cap4-needle-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap8-needle-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap4-28q-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap4-m400-20261222.json`；详见 `docs/benchmarks.md §107`
- 同机其它引擎（真 513K needle）：**Qwen4-8G-Turbo v1.1.1** 基线（Heretic-v3 Q4_K_Pure；threads 8 / expert-swaps 128 / reasoning off）：prompt 513,504 → prefill 1988.8 s（258.2 tok/s），decode **29.6 tok/s**（13 tok / 439 ms，drafts 7/11），hit ✓ → 慢于 PolyStrata，不采用。Turbo 自身调优：128K 短 prompt threads 24→8 47.5→59.3、swaps 256→128 →62.2；ctx 512K 短 prompt 21.5→59.0；swaps 上限 256（512/1024 被引擎拒绝）；原样 1M ctx 7.8 → 高性能电源 10.6 → 128K 11.1
- 未动其它机型（2060 / 4090 / 3080 Laptop）的推荐与生产默认。

## v1.6.120 — 2026-12-23 11:59

### 「KV 全驻显存」搬 2060 实测：native 256K + q4_0 KV → prefill 到 135,168 行 OOM（6GB 装不下）→ 不采用
- batch88：--kv q4_0 load OK（1591 experts）；但 ctx 262144 装不下 263,283 prompt（400）。
- batch89（ctx 294912）：prefill 到 135,168 行时 OOM «not enough VRAM to grow the attention cache to 135168 rows（1232 MiB more）»；reserve512 同样 OOM。
- 256K 最好仍 BasinKV int8 host KV 69.7。bandwidth 104 上限不变；benchmarks §106。

## v1.6.119 — 2026-12-23 10:22

### RTX 3080 Laptop 16GB · Seppia run40 1M+vision 机型档案：真 1,008,073 token 检索通过，但 decode 掉 76.88% 未达 1M ≤10% 线；官方 0.8.2 未超基线不升级

- 库内可复现入口 `configs/rtx3080-laptop-16gb/run40/`：1M+视觉启动脚本、DFlash2 双路与采样脚本、`source.patch`、expert profile、README（模型/二进制 SHA256、库外来源、host-KV/内存限制）。**只作机型实测档案，不称推荐/通用配置。**
- 同配置（ctx 1M + vision on，fp8 KV + DFlash2 hybrid int8）短文本基线三轮均值 **180.874 tok/s**（12 点中位 179.453，min 134.64 / max 230.99；原始数据 `docs/data/3080-seppia-run40-1m-vision-baseline.json`；不是质量门）。
- 真 ≥1M prompt：**1,008,073 tokens → HTTP 200 / `ZEBRA-2718` / finish stop**；prefill **2,783.671 s @ 362.14 tok/s**，decode **0.550 s / 23 tokens = 41.82 tok/s**，总 **2,784.221 s**（客户端 2,784.31 s）。同口径相对短基线 **掉速 76.88% > 10%**，所以只能写「真 1M 能检索但未达 1M 可用/不掉速线」，不进 headline/推荐表；未跑 28 题、bench_v2 或 acceptance 质量门。
- 视觉 smoke 通过：同一实例发黄底蓝字 `VISION 1M` PNG → HTTP 200，内容 `VISION 1M`（1.79 s，prompt 339 / completion 51 / reasoning 45）；证据 `docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json`。
- 失败记录：首轮超时 3600 s（客户端无响应/0 completion；服务端后来 43509.493 s prefill 被 `client_disconnected` 取消）保留为证据，不计成功；第二次 86400 s 超时参数下完成。
- 官方 Seppia v0.8.2 隔离对照（同 UD-IQ4_XS、1M+vision、端口 8004）：官方用 kv=seal2 而生产用 fp8+host spill（KV 精度不同，需明示）；同口径官方各轮均值 **118.90–128.96 tok/s**，全部低于 180.874（最好单轮仍低约 28.7%），且 doctor 把本机 sm86 标 untested → **不升级，生产继续社区 v0.6.4 run40**。官方隔离测试原始日志未进仓。
- 详见 `docs/benchmarks.md §105` 与 `configs/rtx3080-laptop-16gb/run40/README.md`；证据 JSON `docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json`、原始响应 `docs/data/3080-seppia-run40-1m-vision-1m-needle-response.json`。没有改其它机型推荐/生产默认（2060/4090 原配置不动）。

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

> 更早的版本变更（123 个：v1.6.115 及以前）→ **[docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md)**（原文照录）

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

## v1.6.110 — 2026-12-22 23:25

### 256K int8 短屏 batch83：vram-reserve/expert-swaps/defer-rank/draft 开关 8 臂 → 只 defer-rank 2 名义 +0.4%（噪声级）
- vr384 82.95 / vr768 80.41 / swaps128 81.65 / swaps512 invalid / dr2 84.32 / dr4 77.95 / 去draft-head-q4 81.32 / 去draft-screen 80.1（base 84.0）→ 真 256K 复测 dr2 + lookup2（batch84 跑中）。
- 附：drafts accepted 短 ~73–76% vs 256K 80.9% → 深度掉速不是 acceptance 变差。benchmarks §98。

## v1.6.109 — 2026-12-22 23:06

### 256K int8 最后 4 个 BasinKV 旋钮（beta 0.05/0.20、cap6/12）→ 全部 < 69.7
- beta0.05 68.6；beta0.20 65.4；cap6 57.1；cap12 62.1；baseline 69.7。
- 256K 最好仍 BasinKV int8 + sphere cap8 beta0.10 69.7。benchmarks §97。

## v1.6.108 — 2026-12-22 21:56

### 256K 真 prompt 验证 cb07 / dcb40：66.8 / 61.5（都 < 69.7）→ 短屏赢家不成立
- cache-bias 0.7 → 66.8；draft-cache-boost 4.0 → 61.5；baseline int8 69.7。
- 晚间 batch72–81 汇总：无新最好；256K 仍 BasinKV int8 + sphere 69.7。benchmarks §96。

## v1.6.107 — 2026-12-22 21:24

### 256K int8 配置短 m400 屏 7 臂：只 cache-bias 0.7 / draft-cache-boost 4.0 微超（+1.4/+1.7%，噪声级）→ 上真 256K
- base 84.0；cb0.3 77.85；cb0.7 85.14；dcb1.0 82.54；dcb4.0 85.4；tail-skip0 76.36；tail-skip8 73.86。
- batch81 真 263K prompt 测 cb07 与 dcb40（跑中）。benchmarks §95。

## v1.6.106 — 2026-12-22 21:05

### 256K int8 再扫 4 个旋钮（threads14 / window12 / window6 / lookup0）：全部 ≤ 69.7
- threads14 63.5；window6 59.0；lookup0 61.2；window12 invalid（window 1–8）。
- 256K 最好仍 BasinKV int8 + sphere 69.7。benchmarks §94。

## v1.6.105 — 2026-12-22 20:06

### 口径更正：「≥80」= decode 中位数（median），不是平均值（用户 20:10 更正）
- AGENTS §3.2 加一句：≥80 指 decode 中位数（m400：3×400 token 每次取中位，多轮中位）。
- 现有 headline 数字本来就是中位（87.7 / 69.7 / 64.3 / 52.0 / 922.4）。benchmarks §93。

## v1.6.104 — 2026-12-22 20:06

### 256K BasinKV int8 质量门 28/28（genTps 87.17, avgTok 96.9）
- batch78 gate28：数学 9/9 · 逻辑 4/4 · 代码 6/6 · 知识 6/6 · 指令 3/3 → 28/28。
- 补上此前「质量门未做」的 256K int8 项。benchmarks §92。

## v1.6.103 — 2026-12-22 19:59

### prefill 组合 5 变体在 922.4 最佳上：无新最好（vphys 922.4 追平）；threads16/pb2560 更差
- batch77：threads16 881.2 / pb2560 862.7 / ahead2048 898.1 / vphys 922.4 / pb2560-t16 885（16K）。
- prefill ≥1000 仍未达。benchmarks §91。

## v1.6.102 — 2026-12-22 19:48

### `--basinkv-qsa` 256K 真 prompt = 62.1 tok/s（baseline int8 sphere 69.7）→ 不采用
- batch76：prefill 827.8 s @318.1；decode 62.1（111 tok/1787.4 ms；drafts 75/56 accepted）；needle ok。
- 256K 最好仍 BasinKV int8 + sphere 69.7。benchmarks §90。

## v1.6.101 — 2026-12-22 19:31

### kv-block-cache 真 256K plain 实测：187.5 tok/s prefill / 54.2 decode — 远不如 BasinKV int8（316.9 / 69.7）→ appergb main 新默认值在 2060 全部无收益
- batch75：plain + --kv-block-cache 4096 --kv-block-stage-above 0，263,283 prompt，needle ok；prefill 1403.9 s @187.5；decode 54.2。
- 结论：不改 2060 现配置（BasinKV int8 256K 69.7）；appergb main 候选全部无提升。benchmarks §89。

## v1.6.100 — 2026-12-22 19:06

### appergb main (b33bfd73) 新默认值在 2060 的短屏：m400 / prefill 全部无收益
- 前提：native patch 未变（6f197371…）→ 不重编；新增只是 runtime/docs。
- m400 短屏（batch72，8 臂）：base 85.84；snap bf16 83.09 / HC_NATIVE 80.82 / KV_INDEX_BF16 85.7 / PLE_CACHE_ROWS 82.99 / DF2_SCREEN_VOCAB 82.67 / kv-block-cache 84.91 / STAGED_TILES 84.6 → 全 ≤ 基线。
- prefill 4K/16K 屏（batch73，6 臂）：base 880.3/899.8；各 knob 895~909 都在噪声内。
- `--kv-block-cache` 不能和 `--basinkv` 同用（LOAD FAIL）→ 改测 plain 256K (batch75 正在跑)。benchmarks §88。

## v1.6.99 — 2026-12-22 16:25

### 1M 满上下文 1,038,434 token 过 needle · 官方 4090 262K benchmark 复现 80–81% · 成绩单视频上 B 站

- 1M needle：1,038,434 prompt tokens → 答对 ZX9Q-7F3K；elapsed 196.23 s，prefill 195.2 s（5,319.7 tok/s），decode 845.79 ms / 32 tok（36.65 tok/s），spec 10 轮 accepted 21。
- 官方 4090 262K benchmark（seppia 0.8.2 · kv int8 · vision off · prefill 2048 · drafter hybrid）：--short-only → 464.4（draft auto int4）；再加 --quant draft=int8 → 470.8；官方 579.4 → 81.3%，code 917.6。
- 差距线索：0.8.2 262K 日志 moe-host 10/40 层 pinned host（4.06 GiB），auto KV parking 16337→12253 MiB（cudaHostRegister OOM）；0.8.0 用官方配置起不来（requested context 2800 MiB > 1245 MiB）。
- 视频：《一张4090跑Qwen4：1M上下文，峰值883.8 tok/s，平均546.9，中位429.8》 BV1GuU6zuEKD（2026-12-22 16:20，233 s，科技数码，含AI生成内容）。
- 完整数据：docs/BENCH-4090.md 末节「2026-12-22 16:20」。

## v1.6.98 — 2026-12-22 15:26

### 4090 面板按 docs/DASHBOARD-STANDARD.md 统一标准（rebase 到 v1.6.97；v1.6.96 被 2060 会话占用）
- v1.6.94 的「best:true 只留 seppia070，engines 5→1」不符合 §3.1。改回：引擎 5 选 1 列表 —— 按钮 `引擎 N/5 ▾：<label>`；prompt 每项写「优：…」「劣：…」+ 实测数字 + `★ 4090 最优解`（best:true 的 seppia070）+ `← 当前`；输入编号才切。
- **修 v1.6.94 回归**：合并时丢了 `async function loadEngMode(){…}` 的函数头 → 浏览器 ReferenceError（E/ei 未定义）。已补回。
- 5 个 4090 配置加 `pro` / `con` 字段（seppia070 429.8/546.9，seppia082 404.5/493.5，seppia 388.5/523.8，seppia_run40 411.3/492.2，strata 283.8）。
- docs/DASHBOARD-STANDARD.md §4 补 RTX 4090 24GB 机型档案（5 引擎 优/劣、无档位按钮、当前 seppia070、env）。
- 自检：node --check PASS；8095 重启 PID 12268；GET / 200 len 35921 含「优：」「★ 4090 最优解」「← 当前」；/api/engine-mode mode=seppia070 engines=5；/api/status up=true ctx 1048576；/chat 200 len 23391；/api/models 200；/api/dayu 无 env → disabled:true（BFE_DAYU=1 的 8097 正常）；/api/mode 200；8083 未动（max_model_len 1048576）；upload_gate PASS。benchmarks §87。

## v1.6.97 — 2026-12-22 15:06

### GitHub 基础信息（README 首屏/实测/面板）更新到当前状态
- 首屏 hero：去掉过期的「2026-12-21 16:23 PolyStrata native、子代理在 8085 调优」→ 现在：8083 native 128K；逐档最优 128K 87.7 / 256K 69.7 / 512K 64.3 / 1M 52.0；prefill 16K 922.4；3 引擎 + 优/劣。
- 实测 decode 行：改为当前数字（原写 KVMem 64.5 / 1M 47.3）。
- 上下文一节「预设下拉」→ 4 档位按钮（旧预设 v1.6.92 删了）。
- 面板一节加：2060 版是 dashboard/dashboard-v3-2060.mjs，dashboard-v3.mjs 是 4090 特供；读 DASHBOARD-STANDARD.md。
- 修掉「现在 8083 = KVMem」等旧现状行；≥150 措辞 → ≥50。

## v1.6.96 — 2026-12-22 15:04

### 2060 dashboard 同样存在「≥150 token 阈值」bug → 改 ≥50（学 4090 v1.6.94 的修法）
- 2060 的 qual / curLive / 文案把 ≥150 token 的回答才计入 → 100-token bench 被过滤。改为 ≥50。
- 验证：node --check；8095 重启 PID 6540（BFE_DAYU=1）；page 含 ≥50 无 ≥150。
- 4090 的「1M 后掉速 430→260」在 2060 未见证据（1M int8 后次日 m400 87.15 ≈ 基线）→ 未复现，记待办「1M 压测后先重启再测」。benchmarks §86。

## v1.6.95 — 2026-12-22 14:53

### 修「打开聊天」在仓库版用不了：chat.html 补进仓库 + CHAT_HTML 改相对路径（原写死作者机 D:\HarnessWork\kvmem\monitor\chat.html）
- dashboard/chat.html（23,391 B）进仓库；两份 dashboard 改 `BFE_CHAT_HTML || fileURLToPath(new URL('./chat.html', import.meta.url))`。
- 验证：repo 起 8098 → /chat 200 len 23391；8095 重启 PID 7976 → /chat 200；/api/models 200。
- DASHBOARD-STANDARD §3 加规则 8 + 自检表加 /chat。benchmarks §85。v1.6.94 已被 4090 会话占用。

## v1.6.94 — 2026-12-22 15:25

### 4090 唯一最优引擎（best:true）+ 修速度大数字 200 的显示 bug（重放于 v1.6.92 之上）
- 用户确认「4090 只有一个最优解，那就用 4090 最优解」：`configs/rtx4090-24gb/seppia070.json` 加 `"best": true` (+ best_note)。`engineList()` 有 best 时只返回 best → `/api/engine-mode` engines 5 → 1；引擎按钮文案「4090 最优引擎 ▾：seppia v0.7.0 · 1M ctx · DFlash2-only (fp8 KV, vision)」；点击弹「4090 唯一最优引擎」说明。其它引擎配置留档，但面板不列、接口不认（POST 400）。
- **速度显示 200 是 bug**：大数字 = 本次启动「最近 8 条 ≥150 token 回答」的中位；bench_fair 的 15 条回答都是 100 token → 全被过滤 → 只剩一条 46.7K prompt 的长上下文请求 246.6 → 显示 246.6。修：门槛 ≥150 → ≥50（qual / curLive / 文案 共 4 处 ≥150 + 2 处 >=150）。
- 修后 `/api/status` qual n=7 值 406.5/657.9/565.0/390.6/427.4/900.9/377.4 → 中位 427.4。
- 另发现：0.7.0 跑过 1M needle 后速度从 ~430 掉到 ~260（同一配置重启后 quick bench 中位 412.8，mean 522.7；此前 259.7）→ 长上下文压测后请重启引擎再跑分。
- 实测：/api/engine-mode → engines 1（seppia070, best:true）active seppia070；/api/status up=true；页面含「最优引擎」「≥50」。

## v1.6.92 — 2026-12-22 14:49

### 2060 dashboard：删掉旧「参数预设」下拉 + 保存预设（已被 4 个档位按钮取代）
- 旧预设是 native-only（默认（视频配方）、稳准、上下文 128K..1M，只改 native 的 --max-context）→ 与「128K/256K/512K/1M 最优」按钮冲突（如 256K 选到 native 而非 BasinKV int8 69.7）→ 删 HTML 两个元素（presetSel / presetSave）。
- JS 有 if(!sel) return 守卫；/api/presets 接口保留无害。
- 验证：node --check；8095 PID 22568（BFE_DAYU=1）；页面无这两个元素，ctxBar 4 档在；8083 loaded 131072。

## v1.6.91 — 2026-12-22 14:48

### dashboard：大肥鱼工作台侧栏改为可选（默认隐藏；BFE_DAYU=1 才显示）
- 开源版别人不养大肥鱼 → 右侧工作台卡（大脑/桥接/直播台/语音/弹幕/QQ/群白名单/一键修复）默认不显示。
- 前端 dySide 默认 display:none；服务端 /api/dayu* 在 BFE_DAYU!=1 时返回 {disabled:true}。
- 本机：BFE_DAYU=1 重启 8095（PID 20484）→ 工作台仍正常（/api/dayu ok, ports.core true）。默认实例（8097 测试）→ disabled。
- 两份 dashboard（dashboard-v3.mjs 4090 + dashboard-v3-2060.mjs）都改。benchmarks §83。

## v1.6.90 — 2026-12-22 14:45

### 2060：按上下文档位一键切「该档最优配置」（退而求其次方案）
- dashboard 4 个档位按钮：128K→native (87.7)；256K/512K→basinkv-int8 (69.7/64.3)；1M→basinkv-1m (52.0)。
- 新配置 configs/rtx2060-6gb/preset-basinkv-int8.json、preset-basinkv-1m.json、start-basinkv-8083.ps1；start-8083.ps1 加 basinkv-int8/basinkv-1m 分支。
- 端到端验证：POST basinkv-int8 → 8083 loaded 589824；POST native → 131072 images true。
- 4090 会话已把 dashboard-v3.mjs 改为 4090 特供（v1.6.88/89）→ 2060 版另存 dashboard/dashboard-v3-2060.mjs（含 3 引擎列表+优/劣+4 档按钮）。benchmarks §82。

## v1.6.89 — 2026-12-22 15:05

### 4090 特供版：面板引擎 = 4090 引擎模块（当前最优 seppia070）
- 引擎选择器换成 **4090 的 5 个引擎模块**（configs/rtx4090-24gb）：seppia070（当前最优：seppia v0.7.0 1M ctx · DFlash2-only · fp8 KV · vision）、seppia、seppia082、seppia_run40、strata。读 `engine` / `label` / `context` / `vision` + `.active`；POST /api/engine-mode?m=<name> → `bfe_engine.py use <name>`（停旧→起新→/health）。
- `/api/engine/start` / `/api/engine/stop` → `bfe_engine.py use <active>` / `bfe_engine.py stop`（不再写 2060 的 .paused/.start-request、不再杀 kvmem server.py）。
- `/api/bench` → `tools/bench_fair.py`（5 轮×3 题 + 2 预热，读 summary 的 median/mean），不再跑 2060 的 m400.mjs。
- 2060 专用 UI 隐藏：一键优化、极速/稳准档、预设下拉、大肥鱼工作台侧栏；`/api/optimize` 直接返回「4090 特供版已停用」。
- 页面标题/副标题加「**4090 特供版**」。
- 实测（8095 重启后）：/api/engine-mode → active=seppia070；engines 5；/api/status up=true、engine.context 1048576、kv fp8、mode hybrid、has_vision true、requests 3、watchdog 4；首页含「4090 特供版」。

## v1.6.88 — 2026-12-22 14:55

### dashboard-v3 4090 适配版（RTX 4090 + seppia 0.7.0）
- `dashboard/dashboard-v3.mjs`：`/metrics` 404 时自动回退 8083 的 `/v1/stats` + `/v1/logs` → 引擎/硬件/live/请求列表/totals 都有数据（4090 的 seppia 0.7.0 没有 /metrics，只有 /v1/stats、/v1/logs）。
- `MODEL_ROOTS` 增加 `D:\seppia\models`（列出 4090 的 Qwen4-35B-A3B UD-IQ4_XS）；`BFE_API` / `BFE_WLOG` / `BFE_MODEL_ROOTS` 环境变量可覆盖 API / 看门狗日志 / 模型根。
- `activeModel()` 接受非 .gguf 的 /v1/models id（4090 seppia 报 `qwen4`）。
- 4090 实测：/api/status up=true、model=qwen4、ctx 1,048,576、kv fp8、hybrid、vision true、GPU 23.5/24 GiB；models 2 条、requests 2 条、watchdog 4 行（BFE_WLOG=D:\seppia070\run.log）。
- 启动：`cd /d D:\BigFatFishEngine\dashboard && set "BFE_WLOG=D:\seppia070\run.log" && node dashboard-v3.mjs`（8095）。

## v1.6.87 — 2026-12-22 14:35

### dashboard-v3：引擎按钮改成「列表选择器」——显示共 3 个 + 每个优/劣
- 点击 engMode → prompt「可选引擎：共 3 个」：1 native poly.15 / 2 KVMem v0.20.poly1 / 3 sm75 seppia v0.6.4，各自列出优/劣（含实测数字）；当前标 ←；输入 1-3 选；取消返回。
- 不再点一次就盲轮换；按钮加 ▾。8095 重启新 PID 5132；页面 35670 B 含新文案；api/engine-mode=native。
- benchmarks §81。

## v1.6.86 — 2026-12-22 14:15

### 澄清两个面板（用户截图「便携面板 v1.6.17」不是本机 8095 的 dashboard-v3）
- README 面板一节加 ⚠️：本机 8095 = dashboard-v3（v1.6.79 起 引擎 N/3）；`dashboard/panel.mjs` = 12-20 的 v1.6.17 旧极简便携版（默认端口也 8095，别同时开）。
- panel.mjs 的 H1 加「旧版极简（完整版 dashboard-v3）」。QUICKSTART 同步一句。
- 实测：panel.mjs 对着我们 8083 跑（8096 临时）→ /api/status 正确返回 model qwen4-35b-a3b-abliterated-ud-iq4_xs、max_context 131072。截图里的 qwen4/— 说明它的 API 不是我们 8083。

## v1.6.85 — 2026-12-22 14:06

### 2060 dashboard / watchdog 文案修正：看门狗日志不再硬编码 KVMem（改用 .engine-mode）
- watchdog-8083.ps1：starting engine on 8083 (mode=…) / engine is serving again (mode=…) / engine did not become ready…；watchdog started (engine follows .engine-mode)
- 重启 watchdog（新 PID 19480，14:05:55）；8083 loaded 131072 native 正常。
- 说明：dashboard 引擎 N/3（v1.6.79）已在 GitHub；截图是旧页面缓存 → Ctrl+F5 刷新。benchmarks §80。v1.6.84 已被 4090 会话占用。

## v1.6.84 — 2026-12-22 14:20

### 4090 回 0.7.0 定版（vision 开）；0.8.2 追加三组仍不敌；dashboard 面板从 GitHub 拉新
- 用户在「新引擎基础上继续优化」的要求下追加 3 组（基线 b103 = 0.8.2 1M，377.3 中位 / 487.0 平均）：b112 `--quant dense=fp8` → 331.0；b113 `--draft-tokens 16` → 362.5；b115 0.7.0 全套参数跑 0.8.2 → 338.7 → 均低于 b103。`--moe-host-budget` 100mb/1g/3g/8g 全 INFEASIBLE（1M KV 要 11328 MiB）。
- 用户定调「没超过老版就继续用老版」→ 8083 切回 **seppia 0.7.0** (`D:\seppia070\start.ps1 -Drafter dflash2`)：1M、kv fp8、dense fp8、embed-host on、prefill-chunk 4096、**vision 开**（`--vision …\mmproj-BF16.gguf`）；`/v1/models` max_model_len 1048576、input_modalities text+image；`.active=seppia070`。
- dashboard 从 GitHub main 拉新：新增 `dashboard/dashboard-v3.mjs`（64281 B），`panel.mjs` / `open-dashboard.ps1` / `create-shortcut.ps1` / 两个 cmd 更新 → 拷入 `D:\BigFatFishEngine\dashboard` → 重启 8095（node panel.mjs）→ `/api/status` 200。
- 备注：本地 git HEAD 仍 e0a001a（v1.6.81–83 走 API 直推），本地文件已对齐 main（36ead2b）。

## v1.6.83 — 2026-12-22 13:22

### 午间窗口收官（2060）：appergb 新 exe 512K 60.2（旧 64.3）→ 新 patch 无实际收益；8083 已还原 native
- 新 patch exe + BasinKV int8 + READ_MIB512 + ring → 真 532,501：prefill 2912.4 s @182.8（不快）；decode 60.2（95 tok/1578 ms；drafts 54/79）→ 不如旧 exe 64.3。
- 16K prefill 922.4 是它唯一亮点；512K 没复制。月下雪包 512K 65.7 / prefill 504.6（2.75× 快）是其价值。
- 8083 还原 native（loaded 131072 images true，PID 16336）；8111/8086 down。benchmarks §78。
- 注：v1.6.81/82 是 4090 会话的；本条接在其后为 v1.6.83。

## v1.6.82 — 2026-12-22 14:05

### 公平对决 0.7.0 vs 0.8.2 @1M：0.7.0 更快 → 生产切回 0.7.0（DFlash2-only，新模块 seppia070）
- `bench_fair`（n=15，3 题×5 轮，warmup 2，max_tokens 100，1M ctx）：0.7.0 dflash2 **中位 429.8 / 平均 546.9 / 峰值 883.8 / TTFT 27.8ms**；0.8.2 best 中位 404.5 / 平均 493.5 / 峰值 783.7 / TTFT 74.7ms → 0.7.0 快 6–11%，三题都赢（q0 +14%、q1 +3%、q2 +6% 边缘），接受数几乎相同（70.6 vs 69.9）。
- 0.8.2 的 37/40 host-backed MoE 层没有 CLI 可调回：`--gpu-plan` 显示 host expert_pinned 15.03 GiB；`--moe-host-budget off` → INFEASIBLE；`--vram-reserve 512M` / `--lm-head-q6 on` / `--kv-host-budget 4gb|off` / `--spill-mode gpu` / `--prefill-chunk 2048` 都不变；`--kv-grow off` 更差（spilled 13/40）。
- 新模块 `modules/engines/seppia070.py` + `configs/rtx4090-24gb/seppia070.json` = seppia v0.7.0 + `--drafter dflash2` + fp8 KV + dense fp8 + embed-host on + vision + 1M + kv-host-budget 2gb + prefill-chunk 4096；`.active=seppia070`；8083 已切（pid 37532）。
- 测速方法与正式对决记录在工作区 docs/LLM-speed-measurement.md §7、bench/fair/FAIR-082-vs-070.md 及 fair082-b110.json / fair070-b92.json。
- 遗留：`bfe_engine.py use` 起引擎成功，但写 `.active` 仍 PermissionError（用 PowerShell Set-Content）；`stop()` 常报 port 8083 still held（手动 Stop-Process 后再 use）。

## v1.6.81 — 2026-12-22 13:30

### 4090 seppia 0.8.2 @1M 修好：中位 377.3 / 平均 487.0（「平均 ≥400」达成）
- 官方 0.8.2 默认 @1M 只有 119：`cudaHostRegister(5676 MiB)` 失败 → parking off（host KV 没挂上）。
- 修法 `--kv-host-budget 2gb` → b93 中位 371.6 / 平均 474.9；再加 `--embed-host off --draft-tokens 15` → **b103 中位 377.3 / 平均 487.0 / max 759.7**；4K 14,618 / 16K 15,985 / agent 386.8。
- 新模块 `modules/engines/seppia082.py` + `configs/rtx4090-24gb/seppia082.json`；`.active=seppia082`；`/v1/models` max_model_len=1048576。
- 扫参（都 ≤375）：kv fp8 350.1；MIN_CONFIDENCE 0.7 374.9；T7 353.4；chunk8192 369.0；hb 4gb 366.3；dflash2-only 342.6；vision on 361.1；auto 331.2；T15 360.1；VOCAB 65536 373.3；LM_HEAD_Q6 362.0；embed off T8 357.6；dense=int8 362.2（无效果）；profile 4090 346.6。
- 数据 docs/BENCH-4090.md「2026-12-22」节。

## v1.6.80 — 2026-12-22 12:30

### 午间窗口：appergb 新 patch prefill 922.4（新最好）；月下雪 poly16+KVMem 512K 65.7 / prefill 504.6；256K 无损 −17.7% 未达
- appergb 新 exe 默认 m400 87.15（无增益）；+READ_MIB=512+pb2048+ring → prefill 16K 922.4（4K 861.8）。
- 月下雪包（iq4-256k no-engram）: 256K decode 53.1 / 512K 65.7（prefill 514/505 tok/s，快 2.7×）；短 m400p 61–63。
- 256K 无损：int8 short m400p 84.65 → 256K 69.7 = −17.7% 未达（wht4 −27.9%）。
- benchmarks §76；数据 docs/data/yanxia-poly16kv-2060-512k-iq4-20261222.json。

## v1.6.79 — 2026-12-22 12:24

### dashboard-v3 界面更新：引擎选择从 2 个改成 3 个（native poly.15 / KVMem v0.20.poly1 / sm75 seppia v0.6.4）
- 引擎按钮：原来只认 native/KVMem（显示「引擎 –」）；现在显示「引擎 N/3：<名字>」并按 native → kvmem → seppia 轮换；confirm 列出三档。
- `/api/engine-mode` POST 接受 `seppia`（原来 400 m must be native|kvmem）→ 写 .engine-mode 后 start-8083.ps1 已有 seppia 分支。
- 已验证：node --check 通过；8095 重启（pid 21716）后 GET / =200（含新 title）、/api/engine-mode=native、api/status/mode/presets 都 200。
- 未改引擎/配置；8083 状态不变。

## v1.6.78 — 2026-12-22 09:06

### 夜班收官：1M int8 = 47.8 tok/s（<52.0 wht_int4）；今晚目标 512K/1M ≥80 未达成（照实）
- 1M int8 真 1,029,081：HTTP 200 needle ok；prefill 10165.8 s @101.2；decode 47.8（99 tok / 2072.5 ms；drafts 47/69）；1718 experts。
- 整夜最好：512K 64.3（int8）· 1M 52.0（wht_int4）· 256K 69.7（int8）· prefill 908.8 @16K；质量门未跑。
- 512K≥60 配置已进库 `configs/rtx2060-6gb/native-basinkv-512k-int8.json`；benchmarks §75。
- 8083 已还原 native loaded（131072 / images true）；.paused 删、8086 down。

## v1.6.77 — 2026-12-22 06:08

### BasinKV 512K int8 = 64.3 tok/s（vs wht_int4 63.0，+2% 噪声）→ 256K 的 int8 收益没重现；1M int8 已开跑
- 真 532,501 prompt：119 tok / 1851.3 ms；drafts 63/86；needle ok；prefill 2906.8 s @183.2；experts 1524。
- 没到 80。已开 1M int8（06:07，1,029,081）——prefill ~2.8h → ETA ~08:55–09:00（略晚于 08:50 硬停）。
- 证据 docs/data/basinkv-2060-512k-int8-20261222.json；benchmarks §74。

## v1.6.76 — 2026-12-22 05:17

### seppia v0.8.2 sm75：s8tc OFF 更慢（回 ON）+ 质量门 27/28@400
- moe_mma OFF：m400 35.49/38.22（accept 0.97） vs ON 37.09/39.28（1.12–1.19）→ OFF 慢 ~5%，回 ON。剩余 57ms vs 30ms 原因不是 s8tc。
- 质量门 maxtok400：27/28；co3 真错（sorted → 答 [3,1,2]，应 [3,2,1]）。旧 run40 也 27/28@400。
- 最终 exe sha256 4F75A428…C80FEB（311,619,584 B）。benchmarks §73。

## v1.6.75 — 2026-12-22 05:11

### 更正：v1.6.74 是半套（脚本在 ITERATIONS 处 NameError，VERSION/README/ITERATIONS 没更新就 push 了）
- 原因：v1.6.74 脚本 `import re` 漏了 → ITERATIONS 步骤 NameError；VERSION 仍 1.6.73 → upload_gate 拿旧号检查“碰巧”PASS → commit/tag v1.6.74 只含 CHANGELOG/benchmarks/data。
- 现在：补齐 v1.6.74 的 README 行 + ITERATIONS 行；VERSION=1.6.75；四件套完整 → gate PASS。
- 门禁加固：upload_gate 新增「CHANGELOG 第一节必须就是当前 VERSION」检查（防再拿旧版本号混过）。
- v1.6.74 的实测内容不变：seppia v0.8.2 sm75 真 512K prompt 通过（508,561 prompt；prefill 229.98 tok/s；decode 20.41 tok/s）。

## v1.6.74 — 2026-12-22 05:11

### seppia v0.8.2 sm75 真 512K prompt 通过（host-KV 实测）：decode 20.41 / prefill 229.98 tok/s
- 真 508,561-token prompt：HTTP 200、needle ok、81 tok；prefill 2211.3 s；decode 20.41 tok/s；accept 1.16/rnd；vram 5.86/6.00 GiB。
- 修复：grouped-u8 sparse prefill 要 82048 B smem > 64 KiB → gate 掉，走 non-u8 kernel（32832 B）。
- 下一步：关 s8tc MoE repack（moe_mma OFF）查慢 → 质量门。证据 docs/data/seppia-v082-sm75-512k-needle-20261222.json；benchmarks §72。

## v1.6.73 — 2026-12-22 03:50

### BasinKV host KV int8 → 256K 69.7 tok/s（+15.6% vs wht_int4 60.3）
- 真 263,283 prompt：decode 69.7（129 tok / 1849.8 ms；drafts 76/94=80.9%；hit 89.9%；prefill 830.8 s @316.9；experts 1235）；needle ok。
- quest index 62.2（噪声级）。下一步 int8+quest / hotq8 / qsa → 512K 532,501 真 prompt（目标 80）。
- 证据 docs/data/basinkv-2060-256k-int8-20261222.json；benchmarks §71。

## v1.6.72 — 2026-12-22 02:37

### 更正：v1.6.71 的 upload_gate 没过就 push 了（CHANGELOG 里写了通配符路径）
- 原因：v1.6.71 的 CHANGELOG 用了通配符路径（16 个 prefill JSON 的那条）→ upload_gate 把通配符前面那段当文件路径 → FAIL (1)。推送脚本没在 gate FAIL 时停下 → 先 push/tag 了。
- 修正：把通配符改成具体文件 `docs/data/prefill-2060-pf3-ring-20261222.json`；gate 现在 PASS。教训：`node tools/upload_gate.mjs` 必须 PASS 才 commit/push——FAIL 就停。

## v1.6.71 — 2026-12-22 02:36

### prefill 扫描 16 臂：最好 908.8 tok/s @16K（差 1000 约 10%）
- pb2048 886–902.5；stage-ring 908.8；vram-physical 906.0；pb2560 905.0；stage-ahead2048 905.4；pb4096 735.6 / threads16 741 / prefetch 791 更差。
- 组合臂 + poly.16 prefill 快测是下一步；然后 256K resident/index/quant 扫描 + 512K 质量门。
- 证据 docs/data/prefill-2060-pf3-ring-20261222.json（同目录 prefill-2060-pf*.json 16 个）；benchmarks §70。

## v1.6.70 — 2026-12-22 02:01

### prefill 基线 + prompt-batch 2048：853.4 → 902.5 tok/s @16K（未到 1000）
- pb1024: 4,909→763.0 / 16,920→853.4（TTFT 19.87s）；pb2048: 4,887→844.5 / 16,948→902.5（TTFT 18.83s，+5.8%）。
- 后续臂：prompt-batch 4096 / +prefill-prefetch / +threads16 / +stage-read-mib 4096。
- 证据 docs/data/prefill-2060-pb1024-20261222.json / prefill-2060-pb2048-20261222.json；benchmarks §69。

## v1.6.69 — 2026-12-22 01:57

### seppia v0.8.2 sm75 本土化第二轮：drafter + ctx 524288 可行并跑通 → 33–35 tok/s
- host-KV tier（--kv-vram-tokens 8192 → 8192 VRAM + 516096 host-pinned）+ planner 放宽（max_decode_m 1+draft-tokens）→ plan FEASIBLE；ready 44.8 s。
- 冒烟：sea 32.24 tok/s；m400 400 tok 33.47 / 35.07；draft-tokens 1 → 34.88。
- ⚠️ 比旧 run40 71.9 慢（per round 57ms vs 30ms；accept 0.92 vs 1.15；slots 27 vs 30）原因未查；**真实 512K prompt 未跑**（host tail 没验）。benchmarks §68。

## v1.6.68 — 2026-12-22 01:44

### threads 快筛：降 CPU 线程无收益（CPU 44.9–55.5%，没吃满；GPU 100%/170W 满）
- BasinKV cap8/256K：t10 79.08 / t8 79.52 / t14 80.16 / t16 78.48（vs 早先 t12 83.6/85.51，机器漂移，本轮全 78–80）→ 无收益。
- i7-10700 8核16线程全同构（无小核）；负载频率 145%≈4.2GHz；内存 2933 顶（DDR4-2933 max，B460 无 XMP）；PCIe gen3 x16。
- host 带宽估算 ~3.9 GB/s（46.9 的 8%）→ 没吃满。详见 benchmarks §67。

## v1.6.67 — 2026-12-22 01:36

### BasinKV 256K cap 扫描：cap8 甜点 60.3 / cap4 39.6 / cap16 45.2
- 真 263,283 prompt，needle ok；cap8 60.3（87.8% hit）最好；cap4 39.6（88.3%）；cap16 45.2（88.8%）。
- → 调 cap 不是到 80 的路；下一步按用户指示做 threads 10/8/14/16 + 绑 8 物理核（i7-10700 无小核）+ 频率/PCIe 采样。
- docs/data/basinkv-2060-256k-cap-scan-20261222.json；benchmarks §66。

## v1.6.66 — 2026-12-22 01:02

### seppia v0.8.2 → sm75：编译成功 + 冒烟通过（无 drafter，ctx 65536，decode 34.3 tok/s）
- exe 311,630,848 B sha256 2856221D…C70F3；ninja -j6 4.5 分钟 exit 0；patch 135 文件。
- ⚠️ 上游 v0.8.2 在 6GB 装不下旧 run40 配置：drafter 需 4320 MiB（available 1268）；ctx 524288 需 1835.5 MiB > 892.4。
- 冒烟：--drafter none --quant kv=seal2 --ctx 65536 --vram-budget 6gb --vram-reserve 128M → 34.24 / 34.29 tok/s（短 prompt，engine timings）。
- 找回 DFlash2/512K 需再移植：fork 的 --kv-vram-tokens host-KV split、放宽 max_decode_m=8 planner、gguf CPU-miss compute。详见 benchmarks §65。

## v1.6.65 — 2026-12-22 00:56

### BasinKV 256K：真 263,283-token prompt decode 60.3 tok/s（目标 ≥80 未达）
- prefill 822.1 s @320.3 tok/s；decode 60.3（84 tok / 1392.0 ms；drafts 42/52）；HTTP 200 needle ok；experts 1198 in VRAM。
- 与 512K 63.0 几乎一样 → depth 效应弱，短 prompt 83.6 → ~25% 代价来自 BasinKV 自身。
- 下一步：调 cap 8→4→2 / resident / index / quant；证据 docs/data/basinkv-2060-256k-needle-20261222.json；benchmarks §64。

## v1.6.64 — 2026-12-22 00:41

### BasinKV 1M 跑通：真 1,029,081-token prompt decode 52.0 tok/s（2060 6GB，Q4）
- prefill 10049.7 s @102.4 tok/s（2h47m），decode 52.0（116 tok / 2232.7 ms；drafts 63/78），HTTP 200、needle ok。
- 比 KVMem 1M 47.3 高 9.9%，但仍 <60；同配置短 m400p 83.6/85.51 → 1M **−38.5%** → 未过 ≤10% 掉速线。
- 配置同 512K 那条仅 `--max-context 1048576`；证据 `docs/data/basinkv-2060-1m-needle-20261222.json`；benchmarks §63。
- 下一步：BasinKV 256K（~263,259 tok）看是否 ≥80。

## v1.6.63 — 2026-12-22 00:17

### 更正：Qwen4-8G-Turbo「Phase 8」没有新 native patch（已测过同一个 patch）
- 核对 sha：`native/qwen4-sm89.patch` 自 v1.1.1-turbo 起没变（blob d0716fbb，sha256 c4686a3f…，285,348 B = 279 KiB）。12-19 的 Phase 8 只改 build-info / README / python 网关。
- 该 patch 12-18/19 已测：m400 默认 80.3（≈ stock poly.15 80.15）；带它 env → 28.96 更慢（`kvmem/reports/qwen4-8g-turbo-sm75-20261218.md`）。→ **Phase 8 复测取消**，队列改为：1M → 256K ≥80 → 质量门 → poly.16 BasinKV → rk4v4 → seppia v0.8.2 sm75。
- 另：用户 00:16 说 07:30 一次性任务「不要了」→ 已删除；「能同时做到就同时做」→ 夜班多条线并行（poly-autotune 吃 GPU；seppia-sm75-port 等 GPU 空）。

## v1.6.62 — 2026-12-22 00:08

### 🎯 BasinKV 512K 达标：真 532,501-token prompt decode **63.0 tok/s**（2060 6GB，Q4 不变）
- MiniMax MSA2/MFlashKV 思路的 2060 适配 → PolyStrata 自带 BasinKV（稀疏 KV offload + lookahead prefetch）；配置见 `docs/data/basinkv-2060-512k-config-20261221.json`。
- 真 532,501-token prompt：HTTP 200、needle ok、prefill 2873.4 s @185.3 tok/s、**decode 63.0**（125 tok / 1985.6 ms，drafts 66/87）；同配置短 prompt m400p 83.6 / 85.51。
- `--max-context 589824`（524288 放不下 532,501 prompt + 生成）、去掉 `--kv q8_0`、`--basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant wht_int4`。
- 对比 KVMem 512K 最好 57.2（reserve256+BlockTokens64+QueryMaxTokens256）；KVMem 默认 53.6。
- ⚠️ prefill 很慢（48 分钟，从 ~437 掉到 ~70 tok/s）；只证明 decode 63.0。详见 benchmarks §62。

### 版规：以后版本更新带时间（用户 2026-12-22 要求）
- CHANGELOG 标题 `## vX.Y.Z — YYYY-MM-DD HH:MM`（Asia/Shanghai 24h）；README/ITERATIONS 同版本日期同样带 HH:MM；`tools/upload_gate.mjs` 强制时间；AGENTS §2 / §2.1 / checklist 已改。
- 同时记录 GitHub issue 查因（#728 已修→排除；#818 sm75 MTP 回归 poly.16 修；#920 QSA prefill 16–18%；#573 BasinKV 长 prefill Xid 13）。

## v1.6.61 — 2026-12-21

### 定义再补：大肥鱼引擎 = 引擎选择器（能缝就缝；缝不了直给最优解）
- 用户原话：当时我纠正我们这引擎是个引擎选择器嘛，如果能把它优点缝到一起是最好的；如果不能，就咱们就直接给最优解。
- README 定义段 + AGENTS §0 加「引擎选择器」：对每台机器比较各引擎/内核长处 → **能缝就缝**（把优点合成一个最优解）→ 缝不了就**直接给这台机器的最优解**。
- 今晚（12-21 夜）：2060 目标 512K ≥60 / 最好 80、1M 更好；精度必须 Q4。夜班先试 BasinKV（MiniMax 稀疏选块+lookahead 的现成实现），次选 rk4v4 长上下文。

## v1.6.60 — 2026-12-21

### 上游更新检查 + 今晚目标（benchmarks §61）
- PolyStrata: latest release 仍 poly.16（之前测过无提升）；main 自 poly.16 后 94 commits 大多 Metal/HIP，QSA 256K 优化是 Metal-only，CUDA 无新长上下文优化。
- KVMem v0.20.poly2 底座 poly.13（比我们的 poly.15 底座旧）→ 不换。seppia v0.8.2 无 sm75 build → 不主线。
- 今晚目标（用户 20:40）：2060 ≥512K（最好 1M）· decode ≥60（最好 80）· **精度必须 Q4（UD-IQ4_XS）**。

## v1.6.59 — 2026-12-21

### 长上下文掉速归因评估报告（docs/LONGCTX-DIAGNOSIS.md）
- 结论：不是「短上下文的权重带宽墙」（roofline 85–90 practical vs 1M 实测 14.9–47.3）；掉速 = 随 L 增长的 attention/indexer/draft 工作量 + 引擎实现差距。
- 证据：同机同 1M seppia 14.86 / PolyStrata 19.0 / KVMem 47.3（3.18×）；KVMem 调参 53.6→57.2（+6.7%）；seppia 只改 ctx 524288→1048576、同 37-token 短 prompt → 71.9→37.8（−47%，注意力没变长 → 纯实现开销）。
- 拆账：KVMem 1M 比短 +3.99 ms/token（~3.9µs/1K tok）；seppia +40.8 ms/token（10×）；PolyStrata 的 333K/1M 混了 kv-resident 挤专家的效应。
- 候选：QSA indexer 扫全长（10 层）、KV 从 host 读、MTP draft full-context（Windowed-MTP 论文）、按 ctx 容量的固定开销；附 5 条验证建议。

## v1.6.58 — 2026-12-21

### PolyStrata 原版 128K 自主调优（poly-autotune）：无赢家，不采纳（benchmarks §60）
- route-top 6 速度看着好（m400 86.55→88.62，acceptance 三档全快、28题 28/28）但 **bench_v2 thinking off 67→57（−10 题，FAIL）**；+tail-renorm 64/100 仍 FAIL；route-top 5 28题 27/28 → 不采纳。
- 其余 30+ 臂（skip-weight、cache-bias-from-rank、draft-vocab、mtp-window 7、window 7、tail-renorm 等）全 ≤ 基线/噪声 → 无 ≥+3% 且质量不掉。
- 8083 已还原 native PolyStrata（131072，loaded，images true，无 --route-top）。下一步：512K/1M ≥60 tok/s 目标。

## v1.6.57 — 2026-12-21

### 项目定义更新：每台机器定制的「最优内核 + 最优引擎」合集（引擎库）
- 用户定义：对这几台机器**每一台都做定制化**——最优内核 + 最优引擎 + 配置 + 实测；**别人能照着型号套上**。可以叫引擎 / 引擎库。
- README 定义段、AGENTS.md 新增 §0「项目定义」、benchmarks §59 已改；废掉旧句「PolyStrata 的适配配置集合，不是又一个推理引擎」。

## v1.6.56 — 2026-12-21

### 状态订正：16:23 已切回 PolyStrata 原版 native（子代理 poly-autotune 调优中）
- 15:22–16:22 是 KVMem；**16:23 起 `.engine-mode=native`**，loaded 54s，ctx 131072、images true。
- 子代理 poly-autotune 在 8085 临时实例上自主调优 PolyStrata 原版（18:15 起 .paused、8083 暂停）；结束还原 8083。
- README hero 从「15:22 起 KVMem」订正为 PolyStrata 原版；并写明项目定义（适配配置+参数+实测集合）。

## v1.6.55 — 2026-12-21

### 界面按真实速度更新：完整版 dashboard-v3 进 GitHub；停掉「上次 87.3」旧数（benchmarks §58）
- 截图 8095 的 87.3 是 PolyStrata 旧会话的数（现 KVMem 64.5）。改 dashboard-v3：无本次启动 ≥150-token 样本时显示「点跑分测」不显示旧数；最近请求只列本次启动。
- 仓库新增 dashboard/dashboard-v3.mjs（完整版面板）；README hero/面板节/decode 表改成当前 KVMem 数字（m400 64.5 / timings 58.3 / 1M 47.3）。
- 8095 已重启（PID 19496）；当前应显示 64.21（本次启动近 8 次中位）。

## v1.6.53 — 2026-12-21

### ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + 32GB）结项归档 —— 全部配置/脚本/数据进库（机器即将格式化）
- **能跑到 ~99 的方案 = 128K 上下文（`--max-context 131072`）+ poly15 原配置**（`--kv q8_0 --vram-pool --vram-physical --vram-reserve-mib 256 --prompt-batch 2048 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --tail-skip 4 --defer-rank -1 --expert-swaps 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen`）**+ AC 供电 + Windows 高性能电源方案 + 进程 priority High + 连续运行 5–10 分钟（warm）**。
  m400 中位 94–99：95.0 / 93.32 / 94.8 / 94.35 / 98.93；另 100.08 / 97.99 / 96.94 / 96.41 / 95.46；**单次峰值 107.64**。重启冷态 81–84。
- 当前默认（格式化前 8083 在跑）= **BasinKV 512K 档**：`--max-context 524288` + `--basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant wht_int4`（去掉 `--kv`/`--kv-resident`）；126K→94.8 / 329K→61.3 / 500K→65.2 tok/s（§52）。
- 1M 档（`--max-context 1048576 --vram-reserve-mib 512 --kv-resident 32768 --kv q8_0`）：prefill 744.8 tok/s，decode 14–16（§37）。BasinKV 1M 加载 OOM。
- **seppia v0.8.2** 在 4060 8GB：带 drafter 需 4320 MiB VRAM 起不来（可用 ≤3864）；`--drafter none` + `SEPPIA_HOST_PIN_LIMIT_MB=18000` 才 loading → m400 27.69 tok/s ⇒ 不如 BasinKV（§56）。
- **归档文件**（`configs/thinkbook-16-g6-plus-4060-8gb/`）：`native-8083-128k.json`（~99 方案）、`native-8083-basinkv-512k.json`（当前默认）、`native-8083-basinkv-256k.json`、`native-8083-1m-kvres.json`、`bench/thinkbook-results.md`、`bench/*.ps1|txt`；`tools/needle.mjs`。
- 详见 docs/benchmarks.md §55。

## v1.6.54 — 2026-12-21

### KVMem 真 1M token prompt 实测：47.3 tok/s，掉速 18.9%（未达 ≤10%）（benchmarks §57）
- `.engine-mode=kvmem` → KVMem v0.20.poly1（Context 1048576，q8_0，Budget 32768，HostMiB 16384）：短上下文 m400 64.51/65.58，server timings 58.3 tok/s。
- 真 1M：1,029,081 tokens → HTTP 200、needle 命中；prefill 2,916.06 s（48.6 min）@352.9 tok/s；**decode 47.3 tok/s**（draft 48 accepted 40）；wall 2,919.4 s。
- 对比 seppia 1M 14.86 → 3.18×；PolyStrata 1M 19.0 → 2.49×。同口径掉速 18.9% → 仍未达 ≤10% 线；短上下文 64.5 比 PolyStrata 87.7 慢。
- watchdog Test-Health 加 python serve.server（KVMem 模式）；重启 PID 14612（16:18:37）。

## v1.6.52 — 2026-12-21

### 回退到上一任 PolyStrata（ctx 131072，日常 128K）
- `.engine-mode` = `native`；杀 seppia → watchdog 启 start-native-8083.ps1 → loaded 60 s。
- /health: max_context 131072、images true；/v1/models id qwen4-35b-a3b-abliterated-ud-iq4_xs。
- m400：79.23（冷）/ **87.71** → 复现 82–88 水平。
- seppia 配置保留（.engine-mode 写 seppia 可切回）；1M 特殊配方本轮未重跑（旧测 19.0 tok/s @ 1,044,507 token）。

## v1.6.51 — 2026-12-21

### 抄 Basalt 的 suffix-draft 阈值：SEPPIA_SUFFIX_MIN_LEN=4 无效（benchmarks §54）
- seppia suffix 阈值默认 8；试 4 → 35.7 tok/s（accept 0.95）vs 默认 35.9（0.96）→ 无变化，已回滚。
- 备注：Basalt 8GB 那份（Hexue3/qwen4-basalt-optimized）的 1M 真实速度也只有 29.3 tok/s；照抄不了（sm_120/AVX-VNNI/NVFP4）。
- watchdog 在 seppia 模式下仍未记 'serving again' → 手工重启（PID 7852，health ok）。

## v1.6.50 — 2026-12-21

### 1M 掉速小实验：SEPPIA_KV_PREFETCH_MB=0 无效（benchmarks §53）
- 关 prefetch staging → 34.8 tok/s vs 默认 35.9（ctx 1M 短 prompt）→ 无增益，已回滚。
- 结论：ctx 1M 的掉速不是 prefetch staging 造成；1M 仍不达 ≤10% 线（真 1M decode 14.86）。
- watchdog 在 seppia 模式有 'serving again' 没出现的现象 → 已手工重启 watchdog（PID 21396，health ok）；待查。

## v1.6.49 — 2026-12-21

### 真 ≥1M token prompt 实测：1M 跑通，但掉速 ~60%，未达 ≤10% 验收线（benchmarks §52）
- seppia ctx 1048576：prompt **1,029,081 tokens**，HTTP 200，needle 命中；prefill 3,904.28 s（65.1 min）@263.58 tok/s；decode 84 token / 5.586 s = **14.86 tok/s**（spec 40 rounds，draft 43）。
- 同配置短上下文 35.9–37.8 tok/s → **掉 ~60%**（ctx 524288 时 71.9 → 掉 79%）；ctx 设置本身也 −47%。
- 结论：真 1M **通过**；**≤10% 掉速 不通过 → 1M 未达标**。AGENTS §3.3 加「1M 验收线」；README 顶部改成实测结果。

## v1.6.48 — 2026-12-21

### seppia 1M 生产补齐：model id 还原 + vision 开回 + 28 题质量门 28/28（benchmarks §51）
- 28 题：maxtok 400 → 27/28（lo3 content 空 = 400 token 全在 reasoning）；maxtok 1200 → **28/28**（数据 docs/data/seppia-1m-28q.json、docs/data/seppia-1m-28q-maxtok1200.json）。是截断不是算错。
- vision 开回（--vision <mmproj-F16.gguf>）：input_modalities text+image；42 的图片 → 回答 42 正确；30 slots 不变。
- model id 还原为 qwen4-35b-a3b-abliterated-ud-iq4_xs（--model-id）。
- 回滚：.engine-mode=native → 重启 watchdog/引擎。仍未验：真 1M prompt；1M 不掉速未达标。

## v1.6.47 — 2026-12-21

### 上库门禁（AGENTS §3.3）+ README 撤回旧 headline

- 用户要求：**数据真实、必须能复现、上传之前自己测试；1M 上下文要真的验过、1M 不掉速要实测。**
- 新增 `AGENTS.md §3.3 上库门禁`：先跑后写 / 可复现五件套 / 口径写清 / rejected>0·invalid 不许进 headline / 「1M 上下文」= 真的 ≥1M token prompt 跑通 / 「1M 不掉速」= 短 vs 1M decode 对比 / 特殊配方不许冒充通用 / 上传前跑 `node tools/upload_gate.mjs`。§6 checklist 加两条。
- README 顶部旧 headline「80+ tok/s、1M 上下文实测通过（3h21m）」**已撤回**，改成当前产线现状：8083 = sm75 seppia（seal2, ctx 1,048,576, draft 2, 30 slots）→ 短 prompt decode 37.8 tok/s（ctx 524288 时 71.9）；**真 ≥1M prompt 未验**。PolyStrata 时期：最慢类 general 81.72（repeat3@1200）。
- 新增 `tools/upload_gate.mjs`：发布前检查 VERSION/CHANGELOG/README/ITERATIONS 四件套一致 + CHANGELOG 引用的 docs 文件存在 + AGENTS §3.3 在位。
- ⚠️ 未达到「1M 不掉速」：实测 ctx 1M 短 prompt 比 ctx 512K 慢近一半（37.8 vs 71.9）——不写达标。

## v1.6.46 — 2026-12-21

### 换引擎：8083 生产切到 sm75 seppia v0.6.4（benchmarks §50）
- 起因：PolyStrata 的 --kv 没有 seal2；seppia 有 → 用户拍板换引擎。
- 8085 试：ctx 1048576 + seal2 + 30 slots：draft-tokens 3 → overcommit invalid（max_active 32 > 30）；draft-tokens 2 → 有效，accept 0.96，decode 10.565 s/400 = **37.8 tok/s**（ctx 524288 时 71.9/69.2 → 1M ctx 约减半）；还没测真正的长 prompt。
- 切换：.engine-mode=seppia；start-8083.ps1 加 seppia 分支 + 新 start-seppia-8083.ps1；watchdog 支持 seppia 进程（备份 *.bak-seppia-20261221）；8083 已验证 /health ok、max_model_len 1048576、PriorityClass High、ready 40.7 s。
- 警告：sm75 兼容层数值正确性未质量门；vision off；model id → qwen4-35b-a3b。回滚 .engine-mode=native。

## v1.6.45 — 2026-12-21

### Basalt-Ada / STQ 4.000bpw 4090 试跑：chat 275–291 tok/s，不如 run40 的 411 → 不采用

- 用户要求看 GitHub 上 4090 的 Basalt：`KurrynDev13/Basalt-Ada` v0.9.0-ada.2（sm_89 fork）+ `florian862-art/Qwen4-35B-A3B-STQ-Basalt` 的 `Qwen4-35B-A3B-STQ-4.000bpw-24GB.basalt`（30.30 GiB，sha256 c9ae003c…a517cd）。
- 8084：`basalt.exe serve … --kv int8 --max-context 262144 --ple-io direct --vision dynamic`，load 17.7 s；cuda0 17.4 GiB + RAM 15.6 GiB。
- **b01 基线：chat 275.3 / 4K 7,057.6 / 16K 8,269.2 / agent 335.3**；ctx 65536+vision off 290.9；drafter mtp 287.9（agent 278.3）；kv k8v4 260.3 → 都不如 seppia_run40（chat 411.3 / 4K 11,928 / 16K 13,212 / agent 404.4）。
- 结论：不采用、不进引擎模块；已停 Basalt，恢复 `seppia_run40` 8083（`.active=seppia_run40`，ctx 524288）。详见 `docs/BENCH-4090.md`。

## v1.6.44 — 2026-12-21

### 400 达成：4090 run40 Q4_TREE_TEMP=1.5 + Q4_TREE_DECAY=0.98 → chat 411.3 tok/s（UD-IQ4_XS）

- `configs/rtx4090-24gb/seppia-run40.json` env 加 `SEPPIA_Q4_TREE_TEMP=1.5`、`SEPPIA_Q4_TREE_DECAY=0.98`（chunk 8192 不变）。
- chat_quick 15 次中位数：基线 385（4 次 387.3/384.0/388.1/380.7）；候选 **404.5 → 405.8 → 405.8 → 401.6**（4 次，穿插基线 381.7 / 388.1 / 380.7）→ +5.6%。
- 全量 strata bench **b72-run40-d98**：chat **411.3** / 4K 11,928 / 16K 13,212 / agent 404.4。
- 未采纳：TEMP 1.5 单独 392；DECAY .97 399(×2)；WIDTH 8 398–400(×2)；1.5+.97+w8 393.7；1.5+.98+w8 385；1.5+d99 394.9；1.8+d97 395.4；1.8+w8 392.1；1.65 387；SELECTOR_K 32 340.8(−12%)。
- 详见 `docs/BENCH-4090.md`「22:40 Q4_TREE 温度/衰减」节。

## v1.6.43 — 2026-12-21

### 02:00 结果：expert-swaps 384 非法（上限 256）+ vram-physical 复测无增益；MFlashKV 复核（benchmarks §49）
- `--expert-swaps 384` → engine exit 1，日志「0 to 256 experts ...」→ 上限 256，生产已 256。
- `--vram-physical` 8085 复测：expert_slots 1747（vs 1643）；m400 6 次中位 85.76–90.68（mean 87.65） vs 8083 基线 86.53–89.84（mean 87.73）→ 无稳定增益，不采用。
- 新增 `docs/research/MINIMAX-MFLASHKV.md`：MFlashKV/PureLRU 需 Linux x86-64 + 内核模块独占 NVMe + Ampere(sm80+)（PureLRU 要 Hopper）→ 2060 sm75 + Windows 不兼容；且我们 KV 已 spill pinned host RAM，瓶颈是 CPU 内存带宽，SSD 只会更慢。
- 结论：软件旋钮基本到顶（roofline 实用 85–90）；剩硬件建议「加第 4 条 16GB 内存 → 全双通道」。8083 已恢复。

## v1.6.42 — 2026-12-21

### 双路并发复测（benchmarks §48）
- 16K ctx + `--batch 2 --batch-mtp on`（8085 临时）：single 1200 token 70.95 tok/s；dual 2×1200 → r1 80.11、r2 92.13 tok/s（+13%～+30%，同 §13.2 的 +34% 方向）。
- 默认单槽 8083 上直接两个并发 → 被序列化（aggregate 85.8 ≈ 单路），无并发收益 → 要并发必须 `--batch 2 --batch-mtp on`（+ 16K ctx）。
- 数据 docs/data/dual-concurrency-2060-20261220.json；已恢复 8083（131072 loaded）。

## v1.6.41 — 2026-12-21

### 正式多类基线 repeat3@1200 + reasoning_effort=low A/B（benchmarks §47）
- `tools/acceptance.mjs` 加 `--reasoning-effort <v>`（可选，不传则同以前）。
- repeat3 @ max_tokens 1200：valid、invalid 0、errors 0，24 runs → predictable **101.65**（min 78.60）/ general **81.72**（min 78.97）/ complex_code **88.40**（min 81.03）；worst general 81.72。**「复杂代码 30+」在 2060 没复现**；complex_code 9 条仍 finish=length（1200 未写完）但都出了 content。
- low 思考档 A/B（repeat1 @400）：predictable 110.99、general 71.77、complex_code 84.36 → 比 baseline 慢（+6.28/−6.86/−6.10）→ **low 不提速**（质量门里 low 11/16 最好，只能当质量档）。
- 数据 docs/data/acceptance-2060-repeat3-max1200.json、acceptance-2060-effort-low.json；ACCEPTANCE.md §4.2.1/4.2.2。

## v1.6.40 — 2026-12-20

### 生产 8083 max-context：1048576 → 131072（修 1M 陷阱，benchmarks §46）
- 事故：DSH 读 `/v1/models` 的 max_model_len=1,048,576 → contextWindow=1M → 会话堆到 487,919 token → `no VRAM for a prompt's buffers (2 MiB more)`（空闲 337 MiB，留 256 MiB reserve，差 2 MiB）。
- 修：`--max-context` 默认 131072：watchdog-8083.ps1（2 处 -Ctx）、start-8083.ps1、start-native-8083.ps1、template、native-8083.json（备份 *.bak-ctx131072-20261220）；重启 watchdog + 引擎。
- 验证：/health max_context=131072（loaded，42s）；/v1/models max_model_len=131072。README/QUICKSTART 警告已更新（DSH contextWindow ≤131072，还 OOM 就 65536）。

## v1.6.39 — 2026-12-20

### 验收基线瓶颈分析：general 78.63 是「接受率」限制（benchmarks §45）
- §44 的 8 条实测引擎日志：ms/步都在 ~23–25 ms，差别是每步接受 token 数——general 1.66–2.09 vs predictable 2.07–3.33（complex_code 1.84–2.27）。
- 全局 MTP 旋钮之前已扫完无增益；剩余候选：reasoning_effort=low A/B（质量门 low 最好）、seppia sm75（69–72，仍低于 78.63；需 ≥41 slots）、先跑 `--repeat 3 --max-tokens 1200–2000` 验「复杂代码 30+」。
- 修 ACCEPTANCE.md 的「格式不符 = 16 − 严格通过 − 结论错误 − 无法判定」（补 无法判定 项，acceptance-spec 的 2 行修正）。

## v1.6.38 — 2026-12-20

### 验收标准升级：多类速度套件 + qwen-local-eval 质量门（benchmarks §44）
- 新增 `docs/ACCEPTANCE.md` + `AGENTS.md §3.2`：多类负载（predictable/general/complex_code 必测）、per-category median/min、**headline 只能用最慢一类**、质量门、invalid/rejected 不得计入。
- 新工具 `tools/acceptance.mjs` + `tools/acceptance_cases.json`（8 题）；`--engine-log` 扫 invalid/rejected/warn/fallback。
- 2060 基线（repeat1, max_tokens 400, warm 1 轮, 8/8 valid）：predictable **104.71**（min 83.54）、general **78.63**（min 71.51）、complex_code **90.46**（min 78.92），overall 88.10 → **最慢类 78.63，不能再对外说 80+**。8 条全 finish=length（裸 decode 含 reasoning，未写完）；「复杂代码 30+」需 --repeat 3 + max-tokens 1200–2000 再验。
- qwen-local-eval（质量门 Q4，22:50–22:53，API errors 0）：none **3/16**、low **11/16**、xhigh **8/16** 严格通过（格式不符 9/4/8，结论错 2/1/0），台账 2/3；视觉/工具调用全过。数据 docs/data/qwen-local-eval-2060-*.json。

## v1.6.37 — 2026-12-20

### 上库可复现性规则（AGENTS 3.1）+ 3080 配置纠偏
- 用户反馈：别人在 3080 上照搬仓库配置 → 内存跑满、只有 ~95 tok/s（而我们对 3080 Laptop 16GB / 64GB RAM 记的是 208.36 / 128.45）。根因：「3080 Laptop 16GB + 64GB RAM」的配置没有写死适用范围（需要 20GB 主机内存 / 16GB 显存），**不是「3080 通用」**；run40 的 208.36 也没有库内启动脚本（`start_tree512.py` 在他机）→ 不可复现。
- 新增 **AGENTS.md §3.1 上库可复现性规则**：要进 README/机型表的数字必须库内有可照抄脚本 + 列全文件 + 机器限定（Laptop/桌面、显存、RAM）+ 测法；达不到只能写「他机报告/未复现」；旧配置被超过要标「已被 §xx 取代」。
- `configs/rtx3080-laptop-16gb/README.md` 顶部加 ⚠️ 警告（只限 Laptop 16GB + 64GB RAM；32GB 照搬→内存满 ~95 tok/s；桌面 3080 10/12GB 不行；run40 208.36 无库内脚本不可复现）。README 机型表行同步；benchmarks §38 加「可复现性」注。

## v1.6.36 — 2026-12-20

### 「上80」真伪测试（benchmarks §43）
- PolyStrata 8083 复测 m400 ×3：中位 81.35 / 82.85 / 84.91 → **80+ 是真的**。
- sm75 seppia（§42 配置）复测 71.3（accept 1.42）；扫 draft quant int4 62.8 / 激进 tree cost 67.1(1 rejected, invalid) / draft-tokens 2 **71.9** / width6 54.6。
- 结论：sm75 seppia 最高有效 **71.9 tok/s**，没到 80；165 那个是 invalid。测完已恢复 8083。

## v1.6.35 — 2026-12-20

### sm75 seppia + DFlash2：压 VRAM reserve → 30 slots；draft-tokens 3 → 69.2 tok/s 有效（benchmarks §42）
- 改 `k_vram_margin_bytes` 512→128、`k_runtime_reserve_bytes` 768→512、`k_spec_reserve_bytes` 768→512 → moe-cache 16→**30 slots**（cuda free 0，触发 pruned_unembed_oom → 退回普通 unembed，正确）。
- draft-tokens 3：max_active 29、rejected 0、accept 1.28、400 tok/5.762s → **69.2 tok/s**（无 drafter 49.6，+40%；§41 的 draft1 53.8）。
- draft 4（33 active, 26 rejected）→ invalid；draft 7（41 active, 688 rejected）→ invalid（57.5）。30 slots 下 draft 3 是有效上限。测完已恢复 8083。

## v1.6.34 — 2026-12-20

### 2060 sm75 seppia + DFlash2：16 slots + draft-tokens 1 → 有效输出 53.8 tok/s（benchmarks §41）
- 下载 RadixArk/Qwen4-35B-A3B-Dflash2（790MB）；`--drafter hybrid` 加载成功，但 spec reserve → moe-cache 只剩 9 slots → 500 active set may exceed slot pool。
- `--embed-host on` → 14 slots；`--quant kv=seal2` → 16 slots；`--draft-tokens 1` + `SEPPIA_MOE_DRAFT_OVERCOMMIT=1` → rejected=0、输出有效：accept=0.62，400 tok / 7.411s → **53.8 tok/s**（无 drafter 49.6，+8%）。
- draft-tokens 7：accept 4.47 / 165.1 tok/s 但 max_active=41>16 → rejected 17136 → 引擎标 invalid，不算数。
- 下一步：slots 要 ≥41（现在 16）——考虑压 k_spec_reserve（768MiB）等。测完已恢复 8083。

## v1.6.33 — 2026-12-20

### sm75 seppia run40 首次编译成功并在 2060 上跑通（benchmarks §40）
- run40 `source.patch`（base 48f951d）+ sm75 兼容层 → cmake sm75 编译通过：`build-sm75\seppia.exe`（181.5MB）。
- 2060 6GB 6G 档（--vram-budget 6gb / kv-vram-tokens 32768 / ctx 524288 / drafter none）加载成功（21 slots×40 layers），生成连贯；**80 tokens / 1.591 s = 49.6 tok/s**。
- `--drafter mtp` → 首次生成 500：moe::cache::remap active set may exceed slots（21 slots 不够）；下一步调 slots / 装 DFlash2。
- 需 CUDA 13.5 的 cublasLt64_13.dll 在 PATH（否则 0xC0000135）。测完已恢复 8083。

## v1.6.32 — 2026-12-20

### 400 tok/s 目标三轮尝试：全部噪声内 / 更差 → 封顶 385–387

- 0.7.0-tree：把 seppia_run40 的 Q4_TREE 改动移植到 0.7.0（`build/src/seppia-0.7.0-tree`）—— base 378.7 → `SEPPIA_Q4_TREE_ADAPT=1` 385.3；`SEPPIA_Q4_TREE=0` 369.4。width 6 / temp 1.5 / STEP_COST 0.2 / BASE_COST 4 / WIDTH 2 均不如默认。
- 0.8.1 树验证条件：`spec.cpp` 的 `supports_tree_verify = drafter.supports_tree_mode() && !weights_->embed_on_host && ...` → `--embed-host on`（我们的配置）时树验证不启用；强制树宽 8/5 行 → 384.7 / 384.8（上游 386.5，空操作）。
- 0.8.1 `--embed-host off`：PLE 10.73 GiB 进 VRAM → moe-cache 3 层 1.22 GiB → chat 276.4。
- 其他：`SEPPIA_DFLASH2_VOCAB=65536` 377.8；`--draft-tokens 5` 338.7。
- 结论：UD-IQ4_XS 在 4090 的实测上限 385–387 tok/s；400 未达 → 换 GSQ-RCO 3-bit 路线。详见 `docs/BENCH-4090.md`。

## v1.6.31 — 2026-12-20

### 2060 复现单次最高 92.35 tok/s（benchmarks §39）
- §35 的 92.35 = m400 第 1 个 prompt（「Write 400 words about the sea.」，32 tokens），引擎记 92.7 tok/s，accepted 202/253 → 2.02 token/步。
- 复跑 26×m400（78 条）：max 91.96 → 没到；改为只发 sea prompt（新增 `tools/sea400.mjs`）：**第 10 条 = 92.58 tok/s**（accepted 198/247 → 1.98 token/步）。
- 结论：分布尾部（warm + 短 prompt + 采样接受率高），不是新稳态；复现方法 ≈ 跑几轮后只重复 sea prompt，约 10 次里能碰上一次 ≥92。

## v1.6.30 — 2026-12-20

### seppia_run40 prefill 调优：隐藏 env `SEPPIA_PREFILL_CHUNK=8192` → 4K +6.6% / 16K +9.9%

- `seppia_run40.scr` 的 help 没列、但二进制里有 `SEPPIA_PREFILL_CHUNK`（也有 `--prefill-chunk`）。在 `configs/rtx4090-24gb/seppia-run40.json` 的 env 加 `"SEPPIA_PREFILL_CHUNK": "8192"`：
  - 基线 b62/b63：4K 11,145 / 11,216 · 16K 12,031 / 11,776（chat 381.9 / 386.0）
  - b67 4096：4K 11,803.5 / 16K 12,686.7（chat 377.5 / agent 400.2）
  - b69 8192：4K 11,947.0 / 16K 13,036.0（chat 381.3 / agent 407.3）
  - b70 8192 复测：4K 11,968.2 / 16K 13,099.4（chat 372.3 / agent 394.0）
  - b71 16384：4K 11,900.6 / 16K 13,048.4 → 不再涨。**采纳 8192**。
- 无收益：`--quant dense=fp8`（b65 单次 408.6 → b68 373，复测噪声）；`--embed-host on`（b66 373.1，无）。
- `SEPPIA_Q4_TREE_ADAPT=0`（b64）：chat 352.8 / agent 400.2 → 自适应树是有效益的，别关。
- 与 seppia 0.7.0（1M + vision：4K 15,851 / 16K 16,890）仍差：0.7.0 的 prefill 来自一大串内核 PR（#194/#196/#199/#206/#221/#229）——参数补不出来。
- 数据 `bench/strata/b64–b71`；记录 `work/4090-playbook/01-ab-log.md` 第 4 轮。

## v1.6.29 — 2026-12-20

### 用户选定 4090 新配置：seppia-run40 20GB 档 → 新引擎模块 `seppia_run40`

- 用户 17:10：`run40（4090，20GB 档）— chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4` → **我要这个**。
- 新增 `modules/engines/seppia_run40.py` + `configs/rtx4090-24gb/seppia-run40.json`（engine=`seppia_run40`）：seppia v0.6.4 改版（非均匀 MoE + expert profile + Q4 自适应树宽）。参数：`--vram-budget 20gb --ctx 524288 --kv-vram-tokens 131072 --kv-host-budget 2gb --drafter hybrid --draft-tokens 7`（+ `SEPPIA_Q4_TREE_ADAPT=1` 等 15 个 env，原样来自 tools/run40_test_20gb.cmd）。
- `modules/engines/seppia.py` 支持配置里的 `env` / `prepend_path`（CUDA 12 runtime DLL 路径）。
- 已切换到 `seppia_run40`（bfe_engine use → health 200，ready 17.8 s，smoke OK）。复测 **b63-run40-20gb-prod：chat 386.0 / 4K 11,216 / 16K 11,776 / agent 417.5**，与 b62 一致。
- 代价：vs `seppia` 0.7.0 → chat 持平、agent +10.4%、prefill −30%、无 vision（ctx 524,288 而非 1M）。

## v1.6.28 — 2026-12-20

### 版本提升审核 + 目录整理：回退 ThinkBook 1M 默认（负向），v1.6.23 旧数字标注，docs 分类
- **回退负向默认（v1.6.26）**：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083.json` 恢复 128K 产线（`--max-context 131072`、`--vram-reserve-mib 256`，去掉 `--kv-resident 32768`）。v1.6.26 把默认切到 1M 后专家槽 3276→2093（5.2→3.3 GiB）、decode 仅 16–17 tok/s；1M 配方原样另存 `native-8083-1m.json`；`modules/tuning/rtx4060.py` 的 ARGS_SET 同步回 128K。
- README 版本表 / ITERATIONS 的 v1.6.23 行标注「v1.6.25 已更正：16K +3.5%，4K 无增益」；ITERATIONS 的 v1.6.21 行挪回 v1.6.20 之后（正序）。
- docs 整理：10 个 JSON → `docs/data/`；8 篇 research 笔记 → `docs/research/`；新增 `docs/README.md` 索引 + `docs/AUDIT-20261220.md` 审核记录（引用全量同步）。
- 审计：37 个版本在 CHANGELOG / README / ITERATIONS / tag 数量一致、无漏；历史遗留：tag v1.6.7 的 VERSION 仍是 1.6.6（v1.6.16 已补文档，不改历史 tag）。其余 5 个 GitHub 仓库是 fork，不在范围。

## v1.6.27 — 2026-12-20

### RTX 3080 Laptop 16GB · Seppia v0.6.4 run40 便携包（DFlash2）实测：16G 均匀档 208.36 tok/s，较 v1.6.19 的 128.45 提升 62.2%
- 输入 `seppia-run40-portable-3080测速160.zip`（sha256 `605ff786…84c2fec9`，152,452,077 B）内的 `seppia_run40.scr`（257,263,616 B，`32615c15…0a49`）。按包内 `启动-16G档.cmd` 使用 `--vram-budget 11gb --ctx 524288 --quant kv=fp8 --kv-vram-tokens 131072 --kv-host-budget 5gb --drafter dflash2 --drafter-path <DFlash2> --draft-tokens 7`；uniform 112/256×40=4480 槽、MoE cache 7.19 GiB。DFlash2 权重 790,326,352 B（RadixArk/Qwen4-35B-A3B-DFlash2，ModelScope 下载）。
- 同 fdm/code 两题×480 token、temp 0.8/top_p 0.95/thinking off：16G 均匀两轮 8 点均值 **208.36**（fdm 159.38 / code 257.35；轮均 201.00、215.73），较 v1.6.19 旧非均匀档 128.45 **+62.2%**（非控制变量：ctx/kv/drafter 不同，仅作纵向参考），较旧非均匀权重套进 run40 的 183.54 +13.5%；12G 均匀档 204.81（fdm 155.20 / code 254.43），低 1.7% 且显存更少（10555 vs 11732 MiB）。
- **不采纳**把旧非均匀权重套到 run40 16G 档：均值 183.54、fdm 117.68；日志警告 `clamping draft tokens 7 -> 6`（MoE slot pool allows at most 7 decode tokens per forward），fdm2 还出现 65.6 单点离群。新本机推荐 `D:\ai\seppia\run40\启动-16G档.cmd`，旧 `D:\ai\seppia\start-seppia-optimized.cmd` 作回退。
- 边界：仅 fdm/code 两题、480 token、两轮，无质量门、无长上下文/视觉；测试后已停 Seppia 并恢复 PolyStrata 8086；395 gateway 的 `qwen4-3080` 节点仍指向 8086（不是 run40:8003）。数据 `docs/data/3080-seppia-run40-16g.json` 与 benchmarks §38。
- 顺带把 README 的版本表按版本号严格降序归位。

## v1.6.26 — 2026-12-20

### ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + 32GB）**1M 上下文实跑通过**：1,013,805 token，prefill 744.8 tok/s，needle 命中
- 配置：`--max-context 1048576` + `--vram-reserve-mib 512` + `--kv-resident 32768`（其余同 128K 产线）。
  loaded 43.6 s，VRAM pool 3430 MiB，**2093 / 10496 experts in VRAM (3.3 GiB)**（128K 时 3276/5.2 GiB），`/health` max_context=1048576。
- 逐级 needle（needle 在 50% 深度，temperature 0，内容 `7Q4-棒槌-9157`）：
  | prompt tokens | prefill | 速度 | 结果 |
  |---:|---:|---:|---|
  | 5,344 | 13.9 s | 383 tok/s | hit |
  | 126,451 | 144 s | 878.2 tok/s | hit（log decode 17.2 tok/s）|
  | 329,183 | 350.7 s | 938.5 tok/s | hit（decode 16.1）|
  | **1,013,805** | **1361.1 s** | **744.8 tok/s** | **hit**（57 completion；总 1365.1 s）|
- 1M 时 free phys 4.3–5.4 GB，pagefile 8.6GB 基本没用（peak ~148MB）→ 没 OOM。
- 代价：VRAM 专家槽 3276→2093，长上下文 decode 仅 ~16–17 tok/s。
- `native-8083.json` 当时改成 1M 配置（128K 的备份 `native-8083-128k.json`）；`tools/bfe_tune.py` / `modules/tuning/rtx4060.py` 也同步成 1M 配方。preflight（EXPECT_CTX=1048576）**15/15**。
- **v1.6.28 审核回退**：默认配置改回 128K 产线（`native-8083.json`），1M 配方原样另存 `native-8083-1m.json`，ARGS_SET 同步回 128K。理由：1M 默认让专家槽 3276→2093、decode 掉到 16–17 tok/s。
- 详见 docs/benchmarks.md §37。

## v1.6.25 — 2026-12-20

### 更正 v1.6.23 的 A/B：`--prefill-chunk 4096` 只在 16K 有 +3.5%，4K 无增益
- 复查发现 v1.6.23 的「2048 基线 8 次」混了两种 parking 状态：b58–60 / k1a–k1c 带 `--kv-host-budget 2gb`，pc2048a/b 没带（ab2 base args 里没有这个 flag），pc4096 系列也没带 → 原「4K +3.2%」把 parking 差异算进去了。
- 干净对照（都带 `--kv-host-budget 2gb`）：2048 n=5（k1a–c + b61-base-a/b）chat 382.7 / 4K 15,851 / 16K 16,890 / agent 362.7；4096 n=2（b61-final-a/b）chat 378.9 / 4K 15,975 / 16K 17,475 / agent 355.1 → **16K +3.5%**，4K +0.8%（无），chat/agent 噪声。
- 无 parking 的一组同向：2048 pc2048a/b → 4K 16,525 / 16K 17,029；4096 pc4096×4 → 16,602 / 17,652（16K +3.7%，4K +0.5%）。
- 结论：**4096 保留**（16K 一致小增益，其余不伤），撤回「4K +3.2%」的说法。
- `--quant kv=int8` 在 0.7.0 被静默忽略（log/banner 仍 kv fp8，b50/b51 也如此）→ 0.7.0 Qwen4 没有 int8 KV 这一档。
- 数据：`bench/strata/b61-base-a`、`b61-final-a`、`b61-base-b`、`b61-final-b`、`kvint8`。
- （原拟作 v1.6.24，与 3080 续扫的 v1.6.24 撞号 → 改号 v1.6.25。）

## v1.6.24 — 2026-12-20

### RTX 3080 Laptop 16GB · Seppia v0.6.4 续调：draft-tokens / min-confidence 扫描（负结果）
- 在 v1.6.19 的非均匀缓存配置上，同机实测 `--draft-tokens 1..7`（单轮四项均值 129.3 / 133.1 / 132.7 / 126.7 / 132.0 / 124.1 / 125.3 tok/s）。
  K2 与 K3 各复测至 3 轮后，各用例中位的四项均值 K2 133.1 vs K3 132.3（+0.6%），但 fdm2 K2 低约 5%、code1 高约 8%，方向相反 → **不采纳 K2，保留 `--draft-tokens 3`**。
- K2 上再扫 `--min-confidence 0/0.2/0.4/0.6/0.8`：四项均值 127.5 / 132.3 / 128.9 / 129.0 / 131.7，均不高于不设置（133.1）→ **不设置 min-confidence**；`min-confidence=0` 明确更差。`0.8` 首次 wait_ready 超时，重跑一次成功。
- 只测 fdm/code 两题 × 480 token、temp 0.8、无质量门；原始数据 `docs/data/3080-seppia-moe-sweep-2.json` 与 benchmarks §36。本轮无配置、引擎或权重改动。

## v1.6.23 — 2026-12-20

### `--prefill-chunk 4096` 采纳：4K prefill +3.2% / 16K +5.5%（4 次全胜 8 次 2048 基线）
- 起因：0.7.0 的 4090 preset 默认 `prefill_chunk_tokens = 2048`（`profile.cpp:87`）；我们 16K prefill ≈16.9K tok/s，0.8.1 release notes 报 23.6K → 试 chunk 大小。
- A/B（`tools\seppia070_ab2.ps1`，每次 warm-up bench 后测；生产配置 hybrid + fp8 KV + 1M + vision + `--kv-host-budget 2gb`）：
  - 2048 对照 8 次（b58–60、k1a–k1c-hybrid、pc2048a/b）：4K 16,083 / 16K 16,734 / chat 378.9 / agent 355.7
  - 4096 共 4 次（pc4096, pc4096b, pc4096b2, pc4096c）：4K **16,602（+3.2%）** / 16K **17,652（+5.5%）** / chat 378.4 / agent 342.9
  - 1024：4K 13,823 / 16K 13,986（−13%）更差；8192：4K 16,612 / 16K 17,264，16K 略低。
- 方向一致：16K 的 4 个 4096 值（17,628–17,675）全部高于 8 个 2048 值（16,751–17,235）；4K 仅 1 个 4096 值低于 2048 最大值 → 虽在 ±8% 噪声带内，判定为真小幅收益 → 采纳 4096。
- 已写入 `D:\seppia070\start.ps1` 和 `configs/rtx4090-24gb/seppia.json`（经 `bfe_engine use seppia` 生效）；数据 `bench/strata/pc*`。
- 同日微基准（`SEPPIA_DFLASH2_BENCH` / `SEPPIA_GEMV_BENCH`）：dflash2 int4 785.9 GB/s；dense GEMV q8_0 917.6 / q6_k 910.1 / q6_k head M=1 940.1 GB/s → 已在带宽顶 ~95%，kernel 无余量。

- 注（v1.6.25）：本节 4K/16K 增益已更正 —— 4K 无增益，16K 只有 +3.5%（原基线混入 parking 状态差）。

## v1.6.22 — 2026-12-20

### seppia 引擎模块对齐生产：`--kv-host-budget 2gb` 补进 seppia.json
- 12-20 下午生产 `D:\seppia070\start.ps1` 已加 `--kv-host-budget 2gb`（b54），但 `configs/rtx4090-24gb/seppia.json` 没同步 → `bfe_engine use seppia` 起的引擎是 auto host KV parking（这台 64GB 机 `cudaHostRegister(4135.8 MiB)` 失败 → parking disabled）。
- 补上后实测 `bfe_engine.py stop` → `use seppia`：health 23.2 s，smoke `OK` 14 tok @370.4 tok/s，max_model_len 1048576 · modalities text+image；run.log banner `DFlash2 + Suffix drafter | parking 2.0 GB`。
- prefix 探针 54,175 tokens：P1 3.73 s → 同 prompt 0.19 s（cache_n 54,171）→ P2 3.52 s → P1 回来 0.40 s（reuse=parked）→ 5 s 后 0.32 s。`docs/ENGINES.md` 补「对齐」段 + 更新 4090 数字（386.5 / 15,873 / 16,913 / 363.5，6 次交错均值）。

### 2026-12-20 夜深：engine-tuning-kit 的 kernel-iteration 全流程（全部否决，生产不动）
- up kernel `k_warps` 20→22：up M4 30.52→31.29 µs（+2.5% 慢）、M8 47.98→48.64 µs（+1.4% 慢）→ 否决；20→24 ptxas `shared data 0xc004 > 0xc000` 编译失败。
- down kernel split（`>`→`>=`）：down M4 19.11 vs 18.46–18.53 µs、M8 28.65 vs 27.7–27.9 → 慢 → 否决。源码已回滚重建、恢复生产。
- hybrid vs dflash2-only（3+3 交错）：386.5 / 15,873 / 16,913 / 363.5 vs 381.4 / 15,719 / 16,928 / 360.0 → 全在噪声带 → 保留 hybrid。
- `--quant draft=int4`：393.5 / 4K 16,173 / 16K 17,115 / agent 355.7（accept 2.10）→ 无益，回 int8。`--quant dense=int4`：chat 366.7 / agent 351.2，banner 仍 `dense=q5_k`，VRAM 21.85（基线 21.43）→ 未生效 → 丢弃。
- 结论：生产 386.5 = 同 accept 带宽上限 494 的 78%；配置层已到顶，剩 kernel 层（需 Nsight，本机 CUDA 13.0.2 包里没带 ncu/nsys）。台账：`work\4090-playbook\{00-baseline-record,01-ab-log}.md`（工作区）＋ bench/strata/k1a…k3-dense4。

## v1.6.21 — 2026-12-20

### 2060 上的 warm 稳态复测（benchmarks §35）
- 按 §32 的 ThinkBook 做法在 2060 上连续跑 16 次 m400（~5 分钟）：16 个中位的中位 **85.87**（最高 88.02；单次最高 92.35） vs 冷态 ~80–82 → **warm 有 +5–8%，但复现不了 4060 的 94–99**。
- 2060 本来就是「高性能」电源方案 + strata-poly High priority。
- §33 的 3080 Laptop seppia 非均匀缓存：seppia 不支持 sm_75 → 2060 用不上。v1.6.17 面板：2060 可用。
- 结论：v1.6.18 的 warm 效应对 2060 **部分适用**；以后 2060 测速也先连续跑 ~5 分钟。

## v1.6.20 — 2026-12-20

### ThinkBook 第三轮：重新拉 poly.16 / 新 env 旋钮 / GitHub·B站复查 —— 还是 warm 的 poly.15 最好
- 重新下载官方 PolyStrata **v0.2.20-poly.16** Windows zip（121,854,879 B，sha256 `0c88edbc…`，8 段 range 补传）；解出 `strata-poly.exe` 290,558,464 B（BUILD `polystrata: v0.2.20-poly.16`, src 9116f146）。
- 同模型 UD-IQ4_XS、同 8083 args 换 poly16 exe：loaded 42.9 s，3276/10496 专家（5.2 GiB），WIDE_MMA active。冷态 m400 81.02 / 90.61 → warm 92.29 / 95.87 / 94.24 / 90.17 → **≈ poly.15 的 94–99，无增益** → 回退。
- 新 env（poly15）：`STRATA_POLY_WARM_SWAP_HALF=512` + `STRATA_PLE_THREADS=8` → 日志确认 PLE pool 8 threads；冷 84.04 / 89.73 → warm 94.66 / 88.61 / 91.86 / 87.71 / 99.35 / 92.7 / 88.43 / 91.53（~91.5）→ **不如默认** → 回退到默认 env。preflight 15/15。
- GitHub / B站 复查：`desku24/strata-qwen4-8gb-vram`（RTX 4060 Laptop 8GB + 64GB，Linux Strata v0.2.34：UD-IQ4_XS 日均 ~93 tok/s、ISTA IQ3_XXS ~103、DFlash2 + `--kv int8 --kv-resident 20480 --spec 2 --pool-workers 6`）→ 与我们 warm 94–99 同量级；`Sisyphbaous-DT-Project/...146toks`（4070 Laptop 512K K8V4，146.4 峰值，更长上下文）；`913688905/Qwen4-8G-32G-Six-Modes`（5060 sm_120，189.3 峰值）。都不是我们的卡/引擎直搬。B站搜索 API 412 限流，用 web 搜索。
- 详情 docs/benchmarks.md §34；`modules/tuning/rtx4060.py` KNOBS_TRIED 补两条。

## v1.6.19 — 2026-12-20

### RTX 3080 Laptop 16GB · Seppia v0.6.4 非均匀 MoE 缓存
- 新增 `configs/rtx3080-laptop-16gb/`：真实测得的 40 层权重（90–228 槽/层，总槽仍 6880）、
  `expert-profile-40x256.bin`、可复用启动脚本 `start-seppia-optimized.cmd` 与 README。
- 实测（RTX 3080 Laptop 16GB / i7-12700H / 64GB，Qwen4-35B-A3B **原版 Unsloth UD-IQ4_XS**，
  Seppia v0.6.4 nonuniform 包，ctx 131072 / kv seal2 / MTP / vision off）：`fdm`、`code` 各 2 次；
  decode 104.5→116.6 / **116.8→121.6**，49.1→127.4 / **133.0→142.4** tok/s；四项均值 **99.4→128.45（+29.2%）**，
  热缓存 fdm +4.3%、code +11.8%。基线是 uniform 172 包默认，优化档是权重+profile+mmap 等整包 env，
  不是单改权重的净效应；只有 2 题×2 次、未做质量门，code run1 基线偏低。
- 40 层探针（uniform 172/166）拟合 `m(s)=m172*r^(s-172)`（夹到 0.85..0.995）后按边际收益分槽；
  日志确认 `per-layer 90..228 slots (avg 172.0, total 6880, logical 172)`、11.00 GiB VRAM / 16.70 GiB pinned host。
- `docs/benchmarks.md` 新增 §33 + 原始数字 JSON `docs/data/3080-seppia-moe-bench.json`；GPU-SUPPORT 记录 sm_86
  （Seppia 路线，不是 PolyStrata 多架构 exe）；README 机型表/文档索引/版本表、ITERATIONS 同步。
- 边界：131072 ctx / seal2 / MTP / 纯文本；没有 DFlash2 权重。8003 测完已停，8086 的 PolyStrata 已恢复。

## v1.6.18 — 2026-12-20

### ThinkBook 第二轮调优（2 小时）：warm 稳态 94–99 tok/s（+12–15%）· 读 engine-tuning-kit
- 读了 GitHub 1314521gjy/engine-tuning-kit 的 playbook（先冻结基线 / 拆瓶颈 / A/B 纪律）。
- **实测到 94–99 tok/s**（m400 中位）：**交流电供电 + Windows 电源方案「高性能」+ strata-poly 与 serve.server 进程优先级 High + 连续运行约 5–10 分钟不重启**。
  - 重启后冷态 83.7 → 连续跑 13 次 m400 后 94–99（**95.0 / 93.32 / 94.8 / 94.35 / 98.93**）；单次 400-token 最高 **107.64**。
  - 之前全天 85–86 是「经常重启、没热透」的状态；下午一直没重启时也到过 94–100（19 次连续中位 ~93）。
  - 归因：把 AC 接入 + 高性能电源方案 + High priority 都做了，但对照测试（平衡/高性能、Normal/High priority、affinity 0xFFFF/all 切换）都在 94–100 噪声里 → **真正的主因是连续运行的 warm 状态**，系统设置当作保底。
- 重新在 AC 下扫 `--threads`：8/10/14/16/18 = 83.14 / 76.95 / 82.33 / 74.37 / 65.69（重启后冷态）→ 仍不如 12。
- `--mtp-window`/window 等前面 §31.5/31.6 的负结果不变。
- 更新：`modules/tuning/rtx4060.py`（MEASURED 加 warm 94–99、SYSTEM_TWEAKS、KNOBS_TRIED 补 AC threads 扫描）、benchmarks §32、ROOFLINE §7、configs/thinkbook README。
- 以后测速口径：**重启后先连续跑 ~10 分钟再记数**，否则会低估 10–15%。

## v1.6.17 — 2026-12-20

### 仓库自带便携面板 + 桌面快捷方式（一键打开）
- 新增 `dashboard/panel.mjs`：单文件 node、无外部依赖的便携面板 —— 引擎状态 / 模型 / 上下文 / 点按钮跑 m400（3×400，中位）/ 网关接入参数。`BFE_PORT`（默认 8095）、`BFE_API`（默认 http://127.0.0.1:8083）、`BFE_NODE` 可配。**不依赖作者路径** `D:\HarnessWork\kvmem`。
- `dashboard/一键打开面板.cmd` + `open-dashboard.ps1`：没起面板就先起（隐藏窗口）→ 等 /api/status OK → 打开浏览器。
- `dashboard/创建桌面快捷方式.cmd` + `create-shortcut.ps1`：桌面建「大肥鱼面板」快捷方式（`%USERPROFILE%\Desktop\大肥鱼面板.lnk`）。
- README 加「🖥 面板（一键打开）」一节 + 文档索引加 dashboard/ 行；QUICKSTART FAQ 更正（面板现在仓库自带）。
- 实测：8096 端口起 panel → `/api/status` OK、页面 OK、POST `/api/bench` → **81.7**（78.31 / 81.7 / 82.52）；`create-shortcut.ps1` → `Desktop\大肥鱼面板.lnk` ✓；`open-dashboard.ps1` → exit 0。

## v1.6.16 — 2026-12-20

### 版本迭代顺序整理
- README「📋 版本迭代说明」表：v1.6.13 / v1.6.14 两行顺序对调回来（**倒序：新 → 旧**）。
- 补 CHANGELOG 缺失的 **v1.6.7** 条目（4090 retune 复核 + 1M 满载压测）。
- 修 v1.4.0 日期：README/ITERATIONS 的 2026-12-19 → **2026-12-20**（tag 提交时间 00:31）。
- 补缺失的 tag **v1.5.2**（→ `8f6c84d`）。
- CHANGELOG 所有 `## v…` 标题前统一加空行（12 处贴在一起的段落）。
- `AGENTS.md` 加「版本顺序约定」：README 表 / CHANGELOG 倒序（新→旧）、ITERATIONS 时间线正序（旧→新）、tag 集合必须与 CHANGELOG 一致。

## v1.6.15 — 2026-12-20

### ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB）实机首次验证 —— 85–86 tok/s，不是 50
- 在实机（LENOVO 21LE / Core Ultra 5 125H / 31.6GB DDR5-5600 / RTX 4060 Laptop 8GB / Win11 26H2 / 驱动 621.40）跑通 v1.2.0 的 ThinkBook 专项配置：`--max-context 131072 --prompt-batch 2048 --vram-pool --vram-physical --threads 12`、无 `--expert-profile`；官方 poly.15 Windows exe（sm_89）+ pip CUDA 13 运行库 + 源码 zip 的 `terminal`（tokenizer 用 `tools/strata_tokenizer.py --gguf … --out terminal/pack/full` 自己生成）。
- 模型：`unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（官方版，ModelScope 下载，sha 9ac1d6d2… / 419b9385… / mmproj db3ccef7…）。**不是 abliterated**（HF 限速 0.18MB/s 换的 ModelScope 同量化）。
- 启动 **59.9 s**，**3276 / 10496 专家在 VRAM（5.2 GiB）**，VRAM pool 5376 MiB；`--vram-physical`：NVML 空闲 7855 vs DXGI 7088 MiB。
- **m400：刚启动 79.57 → 稳定后 84.98 / 85.49 / 86.31**（连续 3 次中位）；hit_rate 0.985。
- `--threads` 8/10/12/14/16/18 = 81.30 / 76.47 / 79.57 / 77.82 / 71.0 / 68.13；交叉 A/B 8 vs 12 打平（78.97 vs 78.90）→ 保留 12。
- 修正 v1.2.0「未实机验证」与 §28「4060 Laptop ~50」的预期：**实测 85–86，与 2060 的 80–84 同档偏上**。实测数据 → `docs/benchmarks.md` **§31**，roofline 补 ThinkBook 段（理论带宽上限 96.6 tok/s，实测 88–89%）。
- `tools/preflight.mjs`：max_context 检查改成 `EXPECT_CTX` 环境变量（默认 1048576；ThinkBook 128K 用 `EXPECT_CTX=131072` → **15/15**）。
- 新 `tools/ms_download.py`：ModelScope 分块下载器（HF 被限速时用）。
- 另测 appergb/Qwen4-8G-Turbo 的 40 系编译 `qwen4-sm89.exe`（同模型同配置 m400 75.5，wide-MMA 已开）→ 比官方 poly15 的 85–86 慢，不采用（§31.5）。
- 把 Qwen4-8G-Turbo 的参数逐个缝到官方 poly15（window6 / swaps0 / stage-ring / q6_k+bf16 / block-cache / tail-skip0）→ **全部更慢**（§31.6）。
- **新增 4060 专属调优模块**：`modules/tuning/rtx4060.py` + `tools/bfe_tune.py`（`show` / `check` / `apply <config.json> [--write]` / `detect`）——参数档 + `KNOBS_TRIED` 黑名单（threads 扫描、draft-cache-boost、appergb 那套）。`python tools/bfe_tune.py show` 看档。

## v1.6.14 — 2026-12-20

### host KV parking 落地 + 4090 sm89 源码构建（docs/BENCH-4090.md）
- `--kv-host-budget 2gb` 写进 `D:\seppia070\start.ps1` 默认参数：b54 与 b40 持平（±8% 噪声带）；prefix 探针 54,175 tokens：同 prompt 0.016 s、换 prompt 回来 0.215 s（reuse=parked，~16×）；banner `parking 2.0 GB`。生产重启后复测生效（P1 3.75 s → P1-after-P2 0.40 s）。
- `--kv-disk`（b55）没跨重启命中、4K/16K 偏低未确认 → 不启用。
- CUDA 13.0.2 + MSVC 19.40 自编 sm89（134,622,208 B）：b56 chat 382.2（−1.4%）全噪声；fast-math 版 b57 385.4（+0.8%）噪声 → 不替换官方二进制。

## v1.6.13 — 2026-12-20

### engine-tuning-kit 技术落地对照 + 下午外部复查（docs/research/KIT-APPLIED-4090.md）
- 六个 skill 逐条对照：总纲 / 投机解码 / host tier 已用；kernel-iteration、rk4v4 KV 量化、session-hydration 没做（要改源码、本机无 nvcc；seppia 等价物是 prefix parking，未启用）。
- 外部复查（GitHub + B站）：seppia 0.8.1 之后无新 decode 提交；kit 无更新；新视频/新项目（RBA 调 NInfer、Tide、Strata 0.2.31）都不适用 seppia。
- 新测 `--quant draft=bf16`（b53）：chat 369.2（−4.7%）→ 不采纳，恢复 int8 生产（health 10s）。

## v1.6.12 — 2026-12-20

### 4090：v0.8.1 对比 + 带宽 roofline（docs/BENCH-4090.md）
- v0.8.1 五种配置在 1M+vision 下比 0.7.0 慢 12–19%（b43–b47）；只有 120K 关 vision 的 quickstart 配置 chat +1.5% / agent +8.7% / 16K prefill +14.8%（4K prefill −16.9%）。1M 仍是 0.7.0 hybrid/fp8 最优（chat 387.5 / agent 355.6）。
- 0.7.0 其余杠杆全在 ±8% 噪声带：dense=int8（b52）、kv=int8（b51）、suffix-corpus（b49）、dflash2 / mtp drafter（b41/b42）→ 不改默认。
- roofline：w=8 每轮 5,744 MiB → 6.28 ms → 理论 1,275 tok/s（accept=7）；实测 accept 2.09 → 388 tok/s = 同 accept 上限 492 的 79%（带宽效率 79%）。

## v1.6.11 — 2026-12-20

### 给 v1.6.9 补详细简介
- README「📋 版本迭代说明」表 + `docs/ITERATIONS.md` 时间线的 **v1.6.9** 行写全：push `v*` tag → GitHub Actions 用 `CHANGELOG.md` 段做 notes 自动建 GitHub Release；`workflow_dispatch` 可填 tag 补建旧版本。

## v1.6.10 — 2026-12-20

### 给 AI 的版本迭代规则：AGENTS.md
- 新增根目录 **`AGENTS.md`**（AI 必读）：开工必读顺序、四件套同步（VERSION/CHANGELOG/README/ITERATIONS）、实测数字纪律（口径、数据文件、负结果）、commit → push main → tag → GitHub Release 流程、冲突处理、文件放置表、checklist。
- README 顶部导航加「**AI 更新规则**」链接 + 文档索引加 AGENTS.md 行；ITERATIONS 时间线补齐 v1.6.7–v1.6.10。

## v1.6.9 — 2026-12-20

### 发版自动化：tag → GitHub Release
- 新增 `.github/workflows/release.yml`：push `v*` tag 时从 `CHANGELOG.md` 取对应段做 notes，用 `gh release create` 建 GitHub Release（GITHUB_TOKEN，`contents: write`）。
- `workflow_dispatch` 输入 tag（空格分隔可多个）可补建旧 tag 的 Release（例如 `v1.6.7 v1.6.8`）。
- `docs/ITERATIONS.md` 发版约定加第 5 步。

## v1.6.8 — 2026-12-20

### 同步版本迭代说明（补更新）
- `docs/ITERATIONS.md` 补 v1.5.4 → v1.6.6 的版本时间线行 + 新增「夜班第 3 轮（v1.6.x）全部否决」表（SM75_PERF、PR686、cache-bias 质量门、cold-lut、Niko Strata、Agentic387…）。
- README「📋 版本迭代说明」表的顶部补 v1.6.0–v1.6.6 条目（之前停在 v1.5.4）。

## v1.6.7 — 2026-12-20

### 4090 retune 复核 + 1M 满载压测（协作者提交）
- 4090：`--draft-tokens` 4–7 / `--min-confidence` 微调都在 ±8% 噪声带内，无增益。**测前必须 warm-up**（冷机 GPU 起频要 ~9 s：首把 339，连跑回到 370–385）。
- 4090 1M 满载：**973,562 prompt → 3,551 prefill tok/s、decode 86.8 tok/s**。
- 详见 `docs/BENCH-4090.md`、`docs/CHANGES.md`。
- （此条为事后补写：原提交只改了 docs，漏了 CHANGELOG。）

## v1.6.6 — 2026-12-20

### 量化对照：UD-IQ4_XS vs UD-Q4_K_XL（docs/QUANT-CONTROL.md）
- 下载 SC117 abliterated **UD-Q4_K_XL**（36.24 GB，两片 sha 与 HF LFS 一致）→ 8085 同参数跑对照。
- **bench_v2（thinking off）65/100 vs 64/100**、**28 题 28/28 打平**、**mixed89 65/89 vs 66/89** → 217 道题 ±1，没有测出 IQ4_XS 掉精度。
- 对照更慢：m400 **66.70 vs 80.79**（−17.4%）；加载 205 s vs 67 s；VRAM 专家 1351 vs 1643（pinned 19.2 vs 15.3 GiB）。
- 局限：两者都是 4-bit 级（非 BF16 真对照）、样本有限、同一套加速开关（非纯量化对照）。

## v1.6.5 — 2026-12-20

### bench_v2 100 题基线补完（thinking off）
- **64/100 = 64.0%**（macro 63.5%），hard 27/55 = 49.1%；数学 8/20、逻辑 8/15、**代码 18/20**、知识 16/25、指令 14/20；7 题 finish=length（按错计）；avg 384 tok/题、genTps 均值 92.24；elapsed 465.7s。
- 修复 IFEval `number_sentences` 的 NLTK punkt_tab LookupError（判分 bug，不是模型错；2 题重答后 64/100）；runner 默认设 NLTK_DATA。
- 未测：默认 thinking on + effort high 的全量（留作以后的质量门口径）。

## v1.6.4 — 2026-12-20

### 夜班最终汇总：docs/research/NIGHT-SUMMARY.md（+ PREFILL.md round 2）
- 无新的可采纳生产配置：decode 无 ≥+3% 无损增益（80–84 不变）；prefill ≥1000 只在 Niko Strata（16K 1107，但 decode 36）。
- 否决：PR#686 AVX2 prefetch（编译成功；mean 80.91 vs base 83.77 → 更慢）、STRATA_SM75_PERF=1（噪声）、STRATA_QUANT_IQ4XS_X4_V2=1（+0.4% 噪声）、cpu-share / threads16 / stage-next / stage-read-mib、cache-bias 0.6/0.7/0.8 质量门 27/28、25/28、27/28（都掉题）。
- PolyStrata prefill 唯一有效的还是 `--prompt-batch 2048`（16K 885→915.5）；同条件确认 919.3–924。
- 生产恢复原样（8083 loaded=true、preflight 15/15）；源码补丁已还原。

## v1.6.3 — 2026-12-20

### docs/ROOFLINE.md：速度上限（带宽账）
- 从 GGUF tensor 表实数算：每 token 过 **2.66 GB** 权重（GPU 2.2GB dense+VRAM 专家；**CPU 内存 ~449MB/token**）；82 tok/s → CPU **36.8 GB/s** = DDR4-2933 理论 46.9GB/s 的 78%（Flex 有效 39 的 94%）。
- **理论上限 ~104 tok/s；现实 ~85–90；我们 80–84 已到 90–98%**。算术强度 3.7 FLOP/B → memory-bound。100 要 95–100% 理论带宽 → 不现实；GPU 侧 util 也 91–93%。

## v1.6.2 — 2026-12-20

### Niko1221/Strata 0.1.84 实测（docs/research/STRATA-NIKO.md）
- 8090 起官方 Qwen4-35B-A3B UD-IQ4_XS（128K ctx）。默认 prefill 16K 434.6 tok/s、m400 31.63。
- `STRATA_BF16_TC=1` → 16K prefill 1013.25；再叠 SELECT_SIMT/PA_V2T/PREFILL_CPU_SHARE_MAX=6144/NT=32/SM75_EXP=8 → **16K 1107.65（max 1120.5）**、4K 890.7、1K 894.4；m400 36.5→36.27；28 题 28/28（genTps 35.66）。**prefill 首次过 1000**。非无损（改舍入）。
- **decode 只有 PolyStrata 的 ~44%** → decode 仍用 PolyStrata；Strata 已停，8083 恢复 loaded + preflight 15/15。

## v1.6.1 — 2026-12-20

### 过夜调研：docs/research/NIGHT-RESEARCH.md
- GitHub（PolyStrata 上游 / Niko1221 Strata）、B站、lcz、Reddit、外网论文的一晚调研（47KB）。
- 最优先未试杠杆：**`STRATA_SM75_PERF=1`**（PolyStrata Turing 系列内核，源码说 bitwise 等价；公开 sm_75 机器 +1.5–23%，也有人测无变化）；其次 poly.16 + `STRATA_READ_AHEAD=0`（只 prefill）；Niko 0.1.84 的 sm_75 env（`STRATA_BF16_TC=1` 等，会改舍入）；CPU 专家 AVX2 prefetch 补丁（PR #686/#687）。
- 明确纠正：`STRATA_BF16_TC`/`SELECT_SIMT`/`PA_V2T`/`SM75_EXP` 是 Niko 引擎的，poly15 exe 没有。

## v1.6.0 — 2026-12-20

### 评测升级 + prefill 基准（bench-v2 子代理交付）
- **bench_v2（100 题）**：`tools/bench_v2.mjs` + `tools/bench_v2_cases.jsonl`（sha256 4e948fc3…）——数学 20（AIME24/25 + MMLU-Pro math）/ 逻辑 15 / 代码 20（HumanEval 14 + 自写）/ 知识 25（GPQA-D 12 + MMLU-Pro + CMMLU）/ 指令 20（IFEval strict），hard 55。selftest 84/84。
  - 基线（thinking off，41/100 已被 8083 暂停打断）：answered-only **21/41 = 51.2%**（数学 8/20、逻辑 8/15、代码 5/6），hard 16/35；--resume 可续跑。
- **prefill_bench**：`tools/prefill_bench.mjs` —— 1K/4K/16K prompt 的 TTFT / prefill tok/s + needle。基线（thinking off）：491.4 / 742.5 / **859.6 tok/s**。
- 文档 `docs/BENCH-V2.md`、`docs/PREFILL.md` + 基线 JSON。
- 另：prefill 旋钮扫（night-tuner）：`--prompt-batch 2048` 16K → 915.5 tok/s 最好；3072/4096 更差；stage-ring/next ≈ 918–921 单次。**未达 1000**，下一步 `STRATA_MTP_ROOM_MIN` 等。

## v1.5.4 — 2026-12-20

### README 主页面：版本迭代说明入口
- README 顶部导航加「**版本迭代**」链接，版本行加 `版本迭代说明 → docs/ITERATIONS.md`
- 新增「## 📋 版本迭代说明」区块（紧接 TIFF 提示）：最近 9 个版本的一句话时间线 + 性能迭代一览（m400 中位）

## v1.5.3 — 2026-12-20

### 文档
- 新增 `docs/ITERATIONS.md`「版本迭代说明」：版本时间线（v1.1.0 → v1.5.2）+ 性能迭代 v1–v20 全记录（m400 中位、质量门）。
- README 文档索引加一行。

## v1.5.2 — 2026-12-20

### 第二轮迭代（目标 88）+ Agentic387 思路文档
- 新文档 `docs/research/AGENTIC387-IDEAS.md`（Agentic387 的后训练 / 量化 / 推理思路逐条判定：哪些可用、不可用、待试）
- 本轮实测（benchmarks §30）：`--cold-lut` 75–79（更慢）；`--cold-q2-lut` 84.95 中位但 **28 题 24/28**（从 28/28 掉）→ 不采纳。
- 再扫 12 个变体（v9–v20）：`--cache-bias` 0.6→84.64、0.7→85.66、0.9→86.46、**1.2→87.79**（逼近 88），
  但 1.2 的 28 题 **16/28** → 质量崩，不采纳；88 未达成。
- DSH 接 Freefall MCP：本机装了 Freefall 0.3.0（venv）+ `@local/freefall-mcp` 配置型 bundle → `mcp__freefall__*` 工具，
  `freefall_observe` 已返回屏幕帧（dry-run，Listening）。bundle 在 `D:\HarnessWork\dsh-freefall-mcp`（不入仓库）。

## v1.5.1 — 2026-12-20

### 8 轮「冲 100 tok/s」迭代（未达成，记录在案）
- v1 基线 81.94；`--prompt-batch 2048` 82.80；`--stage-ring 1` 81.58；`+ --stage-next 1` 80.21；`--lookup 2` 80.43；`--ple-direct` 72.03；`--draft-vocab-file` 79.59；`--stochastic-mtp --leviathan` 76.20
- 没有一轮超过基线；目标 100 未达成 → 生产配置不变（默认（视频配方）），详见 benchmarks §29。

## v1.5.0 — 2026-12-20

### 1M 上下文首次端到端通过（6GB RTX 2060）
- `--vram-reserve-mib 512 --kv-resident 32768` → **1,044,507 token prompt → HTTP 200**（2026-12-20 00:58）
  - prefill 12,095.7 s = **86.4 tok/s 平均**；8 token 421 ms = 19.0 tok/s；总 12,097 s ≈ **3 小时 21 分**
  - drafts 3/3；expert cache 22.4% hit
- 说明：默认配方 6GB 实测仍只到 133K（133,450 → no VRAM）；1M 是「能跑通但很慢」的长上下文模式。
- docs/benchmarks.md §27、README 的上下文数字/标题同步更新。

## v1.4.0 — 2026-12-20

### 新增（4090 机主合并 + 整理）
- **RTX 4090 24GB 适配**：`configs/rtx4090-24gb/`（`seppia` v0.7.0 / `strata` 两套配置）、`modules/engines/` 引擎模块、`tools/bfe_engine.py` 一条命令切换（`use seppia` ↔ `use strata`，约 28 s）、`docs/ENGINES.md`、`docs/BENCH-4090.md`
  - 4090 实测：seppia **379.3 tok/s** / 4K prefill 17,420；strata 调优版 **283.8** / 7,853；1M 上下文
- README「机型配置」表补上 RTX 4090 24GB 一行
- `tools/optimize.mjs` 认得 4090 机型档（指向 `configs/rtx4090-24gb` + `bfe_engine.py`）

### 文档更正
- `benchmarks.md` §28：外部实机 RTX 4060 Laptop（i5-13500HX / 32GB DDR5-4800）≈ **50 tok/s**，与上游 47.8–50.3 一致 → ThinkBook 预期降到 ~50 档
- README 的版本号行修正（之前还停留在 v1.1.0）

## v1.3.0 — 2026-12-19

### 新增
- **⚡ 一键优化**：`tools/optimize.mjs`（探测 GPU/`/health`/`/metrics` → 跑 m400 → 对比机型档 → 给建议 + 推荐预设）
  + `tools/m400.mjs`（标准 3×400 测速，进仓库）
  + `docs/OPTIMIZE.md`（用法 + 给接上来 AI 的提示词 + 实测过的旋钮表）
  + 面板 8095 顶栏加了「⚡ 一键优化」按钮 / `/api/optimize` 接口：应用推荐预设 → 复测 → 变慢自动回滚（面板代码在作者机器上）。
- README 新增「一键优化」小节。

## v1.2.0 — 2026-12-19

### 新增
- **联想 ThinkBook 16 G6+ IMH（21LE）· RTX 4060 Laptop 8GB 专项配置** `configs/thinkbook-16-g6-plus-4060-8gb/`
  - `--max-context 131072`（128K）· **`--vram-physical`**（内屏走 Intel Arc 核显，4060 不驱动显示）· `--prompt-batch 2048` · `--threads 12`
  - 去掉 `--expert-profile`（2060 机训的，不适用）
  - README 逐条说明和 2060 配方的差别、开跑前设置（插电/性能模式/混合显卡/高性能 GPU）、32GB 内存注意点、上游同卡参考值（prefill 658–672、writing 48–50 tok/s）
  - **状态：未在这台笔记本实测**（作者只有 2060 6GB 机器）→ 等实机 m400 数据
- README 新增「机型配置」表

## v1.1.0 — 2026-12-19

**这次主要是更正说法 + 加「上下文长度」选项。**

### 新增
- **上下文长度可选**：面板「预设」下拉、`configs/rtx2060-6gb/presets.example.json` 新增
  `上下文 128K` / `上下文 256K` / `上下文 512K` / `上下文 1M（默认）` —— 改 `--max-context` 后重启引擎。
- `docs/VERIFICATION.md`：README / QUICKSTART 关键声明的逐条核对（哪些真、哪些是推断、哪些改了）。
- `docs/benchmarks.md` §27：6GB 上的上下文上限实测。

### 更正（原来写错了 / 说过头了）
- **「1M 上下文」是错的**：`--max-context 1048576` 只是参数上限。默认配方实测提示 **133,378 通过、133,450 就 `no VRAM for a prompt's buffers (2 MiB more)`**。
  - 修法 1：`--vram-reserve-mib 512` → 150,057 token 通过（833.7 tok/s）。
  - 修法 2：再加 `--kv-resident 32768` → **333,397 token 通过**（prefill 701.8 tok/s，decode 29.6 tok/s）。
  - 1M 没验证完：1,044,507 token 的请求读到 506,705 时掉到 ~50 tok/s，主动中止。
  - README 标题 / 实测表 / QUICKSTART 全部改成实情，并加了上下文上限警告。
- 「最低启动要求」里 **32GB 内存 / 4核8线程 / 40GB SSD 是推断**（没实测）→ 注明。
- 「放 HDD 只剩 ~5 tok/s」是 QUASAR IQ3_XXS 的数据（不是 IQ4_XS）→ 注明。
- 「UP 的 92 来自私货补丁、我们没追上」→ 按他的整包复测（m400 78.79；8K/32K 更慢），删掉这个推测。
