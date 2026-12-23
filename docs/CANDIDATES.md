# 候选后选项 · CANDIDATES（2060 / 大肥鱼引擎）

> 用户 2026-12-23：「把刚刚那些想法全部都保留一下，做后选项，让他直接去干」。
> 给执行代理（**395 的 Qwen4**：DSH 会话 `session-f60a798c-afba-4e4b-a08a-f587147c30df`，provider `local` → 网关 395 auto）的排队清单。
> **24h 都可以干（免费），晚上不用停。** 主控（DeepSeek 账号）只负责验收。
> 规则：一次只改一个变量 → 先短屏 m400（3×400 中位）→ 有苗头再真 prompt（256K ~15 min；1M prefill ~2.8h）。
> 新结果写 docs/benchmarks.md 新 § + 四件套 + `node tools/upload_gate.mjs` PASS + push/tag。已测过的数在 docs/benchmarks.md §1–§109。

## A. 2060 — 还没试过的旋钮（来自 Qwen4-8G-Turbo v1.2.0 / 4090 配方；poly15 `--help` 证实存在）

| # | 候选 | 说明 | 状态 |
|---|---|---|---|
| A1 | `--defer-rank 1` | 我们只试过 2（60.3）/4（77.95） | 未试 |
| A2 | `--stage-ahead 512`（默认 1024；配 `--stage-ring 1 --stage-next 1`） | prefill 级别实验，~15 min | 未试 |
| A3 | **DFlash2 窗口 6** | 之前 DFlash2 只测了默认窗口 | 未试 |
| A4 | `--dense-requant q4_k+head` | 现在用的 `q4_k` 不带 head | 未试 |
| A5 | `STRATA_POLY_READ_MIB=2048` | prefill 最好用的是 512 | 未试 |
| A6 | 默认关思考；采样 temp 0.7 / top_p 0.8 / top_k 20（开思考 1.0 / 0.95 / 20）；`--draw-temp 0.7` 草稿温度 | 对齐 4090 配方（采样是正确性/口径，不是速度）| 未试 |
| A7 | **128K 原生 `--kv q4_0`**（不用 BasinKV） | 256K q4_0 KV 试过 OOM（135,168 行）；128K 可能装得下且 KV 带宽减半 → 冲 128K ≥90 | 未试（新想法）|
| A8 | 128K `--kv int8` / `int8k` | 同上 | 未试 |
| A9 | **1M 深上下文旋钮**：`--basinkv-beta / cap / resident / index` 在 1M 从未扫过 | 1M ~2.8h/次 | 未试 |
| A10 | `--basinkv-cap` 7 / 9 / 10（256K 只测了 6/8/12） | 细扫 | 未试 |
| A11 | q4_0 KV + 32K/64K 小 ctx 的 128K 原生？ | 若 A7 好再上 | 未试 |

## B. 把各引擎拉到同一标准 → 再决定选谁（用户 12-23 原则：别被选定的引擎框死）

| 引擎/档位 | 现状（m400 中位 decode）| 还缺 |
|---|---:|---|
| PolyStrata poly.15 native 128K | 87.7 | 冲 90；bench_v2 / acceptance |
| BasinKV int8 256K / 512K | 69.7 / 64.3 | gate28 28/28 已有；bench_v2 / acceptance |
| BasinKV wht_int4 1M | 52.0 | 同上 |
| KVMem v0.20.poly1 | 回退模式 | 统一口径重测 |
| seppia sm75 v0.6.4 | 34.3（无 drafter）| 统一口径重测 |
| appergb sm75 exe | prefill 922.4 | 只当 prefill 变体 |

**同一口径** = m400 3×400 中位（+ 真 prompt 数值）+ 28 题质量门 + bench_v2。

## C. 流程 / 质量候选
- depth curve（128K → 256K → 512K → 1M）掉速台阶
- acceptance / bench_v2 质量门（还没跑过）
- 任何有望的配置先过 28/28 + bench_v2 才动生产 8083

## D. 已否（别重复）
- 256K int8：threads14 63.5 / window6 59.0 / lookup0 61.2 / lookup2 60.9 / cache-bias0.7 66.8 / draft-cache-boost4.0 61.5 / defer-rank2 60.3 / beta0.05 68.6 / beta0.20 65.4 / cap6 57.1 / cap12 62.1
- block32 65.4（源码重编，已还原）· L3_PF 80.42 / L3_PF_TOP 8 79.2 / ADAPT_LAG 79.47 / STAGE_PIN 82.81（短屏）
- UD-Q4_K_XL 15.9 tok/s · native 256K `--kv q4_0` OOM 于 135,168 行 · `--basinkv-qsa` 62.1 · kv-block-cache · qsa
- prefill 组合（threads16/pb2560/ahead2048/vphys）无超 922.4
- 其它见 docs/benchmarks.md §94–§109

## E. 用户 2026-12-23 20:10 新指令：往理论极限逼 + 多路并发 + 大胆试

1. **「只要没到理论上限，就是优化有问题」→ 往 roofline 逼**
   - decode 理论上限 ~104 tok/s（CPU DDR4-2933 46.9 GB/s ÷ 0.449 GB/token；现实 85–90；GPU 336÷2.2=153）
   - 128K 87.7 已贴近现实墙；**256K / 512K / 1M 离 104 还远**（dr1 真 256K 75.6 = 73% 理论 → 还有空间）
   - prefill 16K 922.4 → 看 docs/PREFILL.md 的 roofline，往 1000 逼
2. **「理论上无损」不能假设** —— 任何提速都要过 gate（28/28 + bench_v2 + acceptance）；有损的（defer-rank / q4_0 KV / 低比特专家）必须证明不掉质量。
3. **多路并发（新指标）**：N 个并发请求（1 / 2 / 4 / 8 …）下的**总吞吐 aggregate tok/s**、per-stream tok/s、p95 延迟 —— 能提越高越好。现在 tools 只有单流 m400，要先写并发测速脚本。
4. **大胆试**：候选不设限（A 表 + 新想法），但一次一变、同口径对比、有苗头就真 prompt + gate。

## F. Hexue3/qwen4-basalt-optimized（用户 2026-12-23 转来，暖雪的思路）— 可借什么、不能借什么

repo: https://github.com/Hexue3/qwen4-basalt-optimized （★1 · text-only repo；release v1.1.0 的 `basalt-optimized-share.zip` 0.93GB 带 exe）
他们机器：**RTX 5060 Ti 8GB / i5-14600K / 32GB DDR4**；**自编译 exe 只编了 sm_120（50 系 Blackwell）→ 2060 sm75 跑不了**；模型是 Swift-Heretic **Basalt NVFP4**（不是我们的 UD-IQ4_XS）。
→ **只借思路，不拿他们的数字当自己的。**

| 他们的旋钮 | 他们实测 | poly15 有没有 | 2060 可试？ |
|---|---|---|---|
| gu8 AVX-VNNI 算子融合（自编译 CPU 内核）| +1~2% | 无（源码级）| ❌ i7-10700 无 AVX-VNNI |
| pool-affinity P 核 + pool-workers 0 | CPU 11→5.5 核，速度 −2% | 无 | ❌ |
| drafter dflash2 | 比 mtp +7.7% | 有 --dflash2 | 已试：256K 真 63.4 vs base 67.4 ❌ |
| **suffix-draft 6（默认 3）** | +4~5% | poly15 --help 没有 | ❌ 无对应开关 |
| **route-tail-skip 6**（借 PolyStrata tail-skip 思路）| **+18~23%，质量 −2 题（有损）** | **有 --tail-skip**（我们生产设 4）| ✅ **可试 5/6/8**（必须过 gate）|
| adapt-swaps 16 / adapt-decay 0.98 | 短 +4.9% / 长 −1.3% | 无 adapt-* | ❌ |
| 磁盘会话缓存 conv-cache（水合，16GiB）| 105K token 恢复 425 ms | 无磁盘缓存（有 --prompt-cache 4 / --prompt-cache-every N）| 只能借：prompt-cache 数量/间隔 |
| --swap-adaptive | （他们无）| poly15 有 `--swap-adaptive` | ✅ 可试 |

**排队（未试）**
- **F1 `--tail-skip 5/6/8`** —— 他们最大的单项（route-tail-skip 6：+18~23%，代价质量 −2 题，有损）→ 我们生产 tail-skip 4，先短屏再真 256K，必过 28/28 + bench_v2。
- **F2 `--swap-adaptive`**（on/off）—— host RAM 压力时 throttle swap（今天 drqhead 的 RAM pressure 事故正相关）。
- **F3 `--prompt-cache-every` / `--prompt-cache` 调**（会话水合方向）。
- F4 dflash2 不追（我们的 256K 真测已否）。

## G. 视频 BV1f6CnzmEwW（X超哥来了 · 2026-12-11）· Qwen4-35B-A3B **GSQ-RCO** 量化（ISTA-DASLab）

用户 12-23 21:30 转来：https://www.bilibili.com/video/BV1f6CnzmEwW/
- 视频说：4GB 显卡就能跑 Qwen4-35B-A3B **GSQ-RCO** · 35B/3B active · 1M ctx · 多模态 ·「综合成绩达到原版 BF16 的 **100.2%**，近乎零精度损失」（**视频自报，不是我们的实测**）。
- 权重：**ISTA-DASLab/Qwen4-35B-A3B-GSQ-RCO-GGUF**（HF，hf-mirror 可镜像）→ 文件：**IQ2_S / Q2_K_XL / IQ3_XXS / IQ3_S / Q3_K / Q3_K_XL / Q3_K_XXS / Q4_K_S**（各 2 片）+ **ngram Q8_0 / BF16**（PLE 表）+ mmproj BF16。视频里 IQ2_S≈13GB、IQ3_S≈16GB。
- 视频的做法：LocMod（llama.cpp 一键 app，端口 9931，CUDA12/13）→ IQ3_XXS + ngram Q8_0 + 多模态 BF16；16GB 卡 ~90+ tok/s；ctx 16K（建议 32K+）。
- **旁证**：Strata issue **#10531**（Niko1221/Strata）RTX A2000 Laptop 4GB + 32GB RAM → GSQ-RCO-IQ2_S 在 **Strata 0.2.35**（qwen4 engine q4_lite 0.1.84）上 5.5→**35 tok/s**（tuned `--max-context 32768 --prefill 2048 --vram-reserve-mib 400` → 151 slots）。→ **GSQ-RCO GGUF 在 Strata 系引擎能跑**（我们 poly15 是 0.2.20 分支，要实测能不能 load）。

### 为什么试它（往理论极限逼）
GSQ-RCO ~3.25–3.5 bpw vs 我们 UD-IQ4_XS ~4.25 bpw → **每 token 权重少 ~20%** → 带宽墙（104 tok/s @4bit）会抬高。

### 排队（G）
- **G1** 下 **IQ3_XXS**（3.25bpw，2 片）+ **ngram Q8_0** → poly15 load → m400 → 真 256K needle → gate28。
- **G2** **IQ3_S**（3.5bpw）同。
- **G3** IQ2_S（2.75bpw）只当 4GB 档参考，质量可能掉。
- 注意：① **换权重 → 用户 12-23 12:10 的「Q4 UD-IQ4_XS 必须」暂时放宽**（用户发视频=让试；采纳前先过 gate）。② 该 repo 是 **BF16 base（未 abliterated）**；要无审查可看 abliterated 镜像（aimlapi/Qwen4-35B-A3B-Uncensored-Abliterated-GSQ-RCO-GGUF）。③ 下载前先记录 sha256/size。

## H. 用户 2026-12-23 21:50 新目标：**256K 变成无损 → 以此类推 512K → 1M（全部真 prompt 实测）** + 实验后台化
（21:53 用户更正：**「几乎无损」= 掉速 <5%**）

### 「几乎无损」标准
- 同配置**短上下文** decode（m400 3×400 中位）= B
- **真 X-token prompt**（≥X，HTTP 200 + needle 正确）的 decode = D
- **几乎无损 ⇔ D ≥ 0.95·B（掉速 <5%）且质量门过**（28/28 + bench_v2 不掉 + acceptance）
- 每档都要真 prompt 实测（不许拿 max-context 当实测）

| 档 | B（同配置短）| 几乎无损线 0.95B | 现状最好 | 差距 |
|---|---:|---:|---:|---|
| 256K | 84.0（BasinKV int8 短 m400）| **≥79.8** | 69.7 基线；drqhead 74.3 | −11.5%（差 5.5）|
| 512K | 84.0 | ≥79.8 | 64.3 | −23.5% |
| 1M | 84.55 | ≥80.3 | 52.0 | −38.5% |

### 后台化（用户：一直弹终端 → 想办法变成后台任务）
- 实验全部 `run_in_background` 后台 job 跑，靠完成通知拿结果；**不再每几分钟 pwsh 轮询**（每次 pwsh 调用会起 powershell+conhost → 闪终端窗口）。
- 检查合并；一轮只发必要的命令。

### ⚠️ 用户 2026-12-23 21:56：**不采用 Q3 权重** —「不要不能 Q3，除非你用它制造我自己的 Q4」
- **G1/G2/G3（直接下 GSQ-RCO Q3 权重）取消**：不用外部 Q3 权重替换我们的 UD-IQ4_XS abliterated。
- 改为 **G4：借 GSQ-RCO 的方法（GSQ 量化 + RCO 每张量预算分配）对我们自己的 abliterated 权重制造「自己的 Q4」**（~4.25bpw 预算 → 非均匀分配）—— 先只读调研 GSQ/RCO 代码可行性（calibration、算力、时间）。

## I. 视频 BV1Z2UgzhEM6（沈三殊 · 12-16）「1394t/s？！压榨显卡极限，千问4引擎调优黑科技」= engine-tuning-kit 方法

用户 22:0x 问「这个方法我们可以用上吗」。
- 同一个 repo：github.com/1314521gjy/engine-tuning-kit（视频描述给的）；章节：1394t/s · 高性能算子 · 先进 kv 压缩 · MFlash kv · 鹈鹕测试
- UP 置顶：**「strata 和 basalt 已经非常极限了，优化的收益看卡大概在百分之十左右，不必期待大幅跃升，嫌麻烦的开箱即用就好不用折腾这个」**；他们按本机显卡+CPU 定制引擎不通用 → 只给优化工具/skill；全程用 ds 推进。
- 内容：`skills/` 5 个（inference-tuning-playbook · kernel-iteration · rk4v4-kv-quantization · session-hydration · host-memory-tiering）+ `tools/kernel-iter/`（measure.py · screen.py · loop.py）。

| 模块 | 对我们（2060 poly15）| 判断 |
|---|---|---|
| **kernel-iteration**（单进程多臂探针 · ABBA · 逐位一致硬门 · 快慢两级筛）| 有 PolyStrata 源码；我们编过 appergb sm75 exe → 工具有 | ✅ 能试；但 GPU util 91–93%、UP 说 ~10% → 预期小，先搭 probe |
| rk4v4 KV 量化（Hadamard 旋转 + Lloyd-Max → 4.375 bits/值）| 我们 KV 走 BasinKV int8 住主机；128K 是**权重带宽墙**不是 KV 墙（它自己写「不适用：瓶颈是权重带宽」）| ⚠️ 低优先；1M 阶段再谈 |
| session-hydration / MFlashKV | poly15 有 prompt-cache / snap-dtype / conversation-cache-slots → 借「会话水合/停车」思路 | 🔵 可看 |
| host-memory-tiering | 已在做（专家 cache、BasinKV）| ✅ 对齐，查漏 |
| speculative-decoding | 已有 MTP / DFlash2（已测）| ✅ 对齐 |
| 1394 t/s | 别人机器 + NInfer 案例（4080S）| ❌ 不可搬数字 |

**结论**：能用（方法论+工具），但不是一键 1394。最高价值 = kernel-iteration（要自己搭 probe）与 rk4v4（1M 再谈）；当前瓶颈是带宽 → 先继续 drqhead/tail-skip，kernel 迭代排后。
