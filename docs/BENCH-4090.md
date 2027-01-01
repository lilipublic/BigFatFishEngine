# RTX 4090 24GB · Qwen4-35B-A3B：公开数据小结 + 本机实测（2026-12-19）

> 「公开」= 别人测的，只抄数、标出处（链接在文末），**不是**本机测的。
> 「本机」= 这台 4090 24GB（i9-13900KF / 63.8 GiB RAM / Windows 11 / driver 621.01 / CUDA UMD 13.5）。
> 不同引擎、不同量化、不同上下文长度的数字不能直接横比——文末有「怎么比才公平」。

## 一句话

- 4090 24GB 跑 Qwen4-35B-A3B（UD-IQ4_XS）的公开**单发** decode：**200–400 tok/s**（看引擎、有没有投机解码）。
- 同一张 4090 拉到 **39 万上下文**，公开的 6 个引擎是 **41–168 tok/s**——上下文越长，引擎差距越大（4 倍+）。
- 本机：**seppia v0.7.0**（1M + vision）chat **379.3** tok/s、4K prefill **17,420** tok/s；
  大肥鱼 **PolyStrata 调优版**（1M，无 vision）chat **283.8** tok/s、4K prefill **7,853** tok/s。

## 本机实测（同一台 4090，同一份 UD-IQ4_XS，`tools/strata_bench.py`，3 次取中位）

| 配置 | ctx | chat decode | agent decode | 4K prefill | 16K prefill | chat TTFT |
|---|---:|---:|---:|---:|---:|---:|
| PolyStrata **b0 基线**（调优前） | 1M | 194.9 | 212.8 | 7,990.5 | 8,351.8 | 0.111 s |
| 大肥鱼 **PolyStrata 调优版**（b11，DFlash2 + hc-fp8） | 1M | 283.8 | 282.9 | 7,853.1 | 8,814.4 | 0.107 s |
| seppia **v0.6.4**（旧，seal2） | 1M | 156.9 | 138.5 | — | — | 0.034 s |
| seppia v0.8.0 hybrid int8（b17） | 114K | 360.3 | 341.9 | 16,564 | 16,820 | 0.035 s |
| seppia v0.8.0 hybrid seal2（b20） | 262K | 330.4 | 389.1 | 16,001 | 16,361 | 0.036 s |
| seppia v0.7.0 hybrid fp8（b21） | 1M | 388.5 | 364.6 | 17,292 | 18,065 | 0.029 s |
| seppia v0.7.0 复核（b22） | 1M | 386.3 | 364.7 | 17,554 | 18,099 | 0.029 s |
| **seppia v0.7.0 + vision（b23，现用生产）** | 1M | 379.3 | 367.9 | 17,420 | 18,124 | 0.029 s |

- 0.8.0 也试过 seal2 + 1M（`--vram-budget 20gb/21gb`）→ 掉到 **104–121** tok/s（KV spill，不能要）。0.8.0 能稳住的是 262K（seal2）/ 114K（int8）。**要 1M + vision 就留在 0.7.0**。
- seppia 0.7.0 needle（72,057 prompt token）：prefill **16,449** tok/s，召回 `ZX9Q-7F3K` 正确；带图请求（`datasets\style_az\img\az_047.png`）答出「彩色条纹测试卡」。vision 对速度影响 ≈ −2%。
- 原始结果都在 `D:\dsh_work\solo\comfyui_researcher\bench\strata\b*\`（本机工作区，不在本仓库）。
- 引擎模块与切换：见 [docs/ENGINES.md](ENGINES.md)。

## 公开数据

### 1) seppia 官方 README · 4090 · UD-IQ4_XS

v0.8.0（README 表，kv / ctx 见列）：

| 模式 | KV | ctx | Short+Code | Math | Code(HE) | Agent | 16K prefill | 224K prefill | 224K decode |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hybrid DFlash2+Suffix | int8 | 262K | 579.4 | 793.3 | 1,108.4 | 443.8 | 19,342 | 17,231 | 461.6 |
| Hybrid DFlash2+Suffix | seal2 | 512K | 564.0 | 835.0 | 904.8 | 483.3 | 18,817 | 16,025 | 470.5 |
| Native MTP | int8 | 262K | 468.6 | 559.7 | 823.4 | 411.8 | 19,538 | 17,360 | 416.1 |
| Plain（无投机） | int8 | 262K | 253.7 | 256.5 | 257.1 | 240.4 | 19,723 | 17,752 | 229.2 |
| Strata 0.1.75.1 MTP | int8 | 262K | 313.6 | 331.0 | 429.1 | 285.0 | 8,850 | 8,448 | 233.4 |

v0.7.0 README（4090 UD-IQ4_XS，kv=int8，`--embed-host`）：
Short+Code **557.1** / Math **831.6** / Code(HE) **1,031.9** / 16K prefill **21,305** / 224K prefill **17,760** / 224K decode **233.2** / median TTFT 25.0 ms / 19.92 GiB VRAM。
README 首页的 804.2 tok/s、41 ms TTFT 是官方 demo 数字（短 prompt + 特定负载）。

### 2) PolyStrata 官方 `docs/models/qwen4.md`（main，2026-12-19 抓）

4090 **D**（24GB，Linux，CUDA 13）：

| 量化 | 模式 | decode (tok/s) | 备注 |
|---|---|---:|---|
| UD-IQ2_XS | no-draft | 210.5–211.2 | long_qsa 197.1 |
| UD-IQ2_XS | 内嵌 MTP | 306.4–319.1 | long_qsa 273.3 |
| UD-IQ2_XS | DFlash2 Q8_0 | 314.0–399.1 | code 370.0 / math 399.1 / long_qsa 281.8 |
| UD-Q4_K_XL | no-draft | 161.3–166.1 | long_qsa 179.8 |
| UD-Q4_K_XL | MTP | 207.2–224.6 | |
| UD-Q4_K_XL | DFlash2 Q8_0 | 245.4 | long_qsa 218.0 |

另：UD-IQ2_XS QSA sparse prefill **4,988.5** tok/s（ctx 7,075）；UD-Q4_K_XL 8K→256K NIAH：prefill 3,433→2,894、decode 111→90.8（23.7 GiB）。

### 3) PolyStrata release notes（v0.2.20-poly.15 / .16）

- poly.15（12-15）：4090 D UD-IQ2_XS 32K dflash2：prefill **8,577** pp/s、T1 **373.5**、T2 1,054.4 tok/s；64K 8,711–8,999 pp/s、353–731、1,015.9；96K 8,594 pp/s、416.8–460.6、623.2。
- poly.16（12-17，我们现在的版本）：批量 DFlash2 c=2 **+72.7%**、c=4 **+27.2%**；8GB 显卡 16K prefill 3.65× 等小显存修补。
- 注意 T1/T2：T2 是「接续上一轮」的速度，不能跟单发直接比。

### 4) Niko1221/Strata PR #7778（2026-12-04，4090，UD-IQ3_XXS）

short-chat 中位（9 次）：**MTP 257.5**（233.4–311.0）、无 MTP **204.8**（203.0–207.4）；prefill 4K **4,806** / 16K **5,403**；首 token 0.14 s；10,240 专家 13.2 GiB 全在 VRAM。

### 5) lainyzine 六引擎 4090 对比（2026-12-10，UD-IQ4_XS，24GB 270W）

decode tok/s（约 2K ctx / 12 万 / 39 万 / 最大 ctx）：

| 引擎 | ~2K | ~12 万 | ~39 万 | 最大 ctx |
|---|---:|---:|---:|---:|
| llama.cpp b13024 (q8_0) | 131–136 | 78–85 | 41 | 18（1.04M q4_0）|
| llama.cpp + PR #33682 | 132–141 | 119 | 96 | — |
| Strata 0.2.28 (int8) | 189–201 | 178 | 144 | 108（979K）|
| NInfer-all 2026-12-06.3 | 207 | 192 | 162 | 133（979K）|
| **seppia v0.5.0 (fp8)** | 203–205 | 198 | 168 | 143（979K）|
| ik_llama.cpp IQ4_KS | 116–126 | 106 | 61 | — |
| ExLlamaV3 1.7.0 (FP16) | 144–146 | 146 | — | — |

3 个 350K 并发会话只有 NInfer 撑住（85 tok/s each，总 251）。

### 6) ninfer-all-rtx4090 README

Qwen4 Heretic V2 GSQ-RCO **IQ3_S**：**606.0** tok/s mean decode（+26.6% vs UD-IQ4_XS）、617.9 tok/s @200K input，17.52 GB 模型。
条件：4090 unlocked、Windows CUDA 13.4、device experts、INT8 KV、chunk 4096、DFlash2 K6/0.6、vision off。

### 7) 其它（摘要级，没有细读）

- 阿里云开发者社区文章：24GB 卡 131–138 tok/s，64–128K 上下文。
- 什么值得买：4090 + 32G 内存，134 tok/s。
- compshare：Qwen4-35B-A3B UD-Q6 128K，4090，130+ tok/s（Strata MTP）。
- habr 文标题「585 t/s on RTX 4090」——页面 curl 失败，未读到正文，**不算数**。

## 怎么比才公平

- **自报 vs 客户端**：seppia 0.6.4 不报 timing，那一行是客户端测的；其余是引擎自报。
- **T1/T2**：T2 是接续轮（cache 热），不能和「单发 fresh」比；release notes 的 T2 普遍是高值。
- **ctx**：1M 要 KV 上主机内存 / spill，速度会掉（本机 0.8.0 1M 试过：掉到 ~110）。
- **量化**：UD-IQ4_XS / UD-IQ2_XS / IQ3_XXS 不是一档，数字不能混。
- **4090 vs 4090 D**：D 版（中国特供）规格略低，数字会偏低一些。
- **thinking / max_tokens / temp / 并发** 都会改数；本机 suite 全是 thinking off、temp 0、单并发。

## 出处

- seppia README：https://github.com/sfumato-ai/seppia（v0.7.0 tag 的 README 已存 `downloads/seppia070-readme.md`）
- seppia releases：https://github.com/sfumato-ai/seppia/releases
- PolyStrata qwen4 文档：https://github.com/simplexai-labs/PolyStrata/blob/main/docs/models/qwen4.md
- PolyStrata releases：https://github.com/simplexai-labs/PolyStrata/releases
- Niko1221/Strata PR #7778：https://github.com/Niko1221/Strata/pull/7778
- lainyzine：https://www.lainyzine.com/ja/@selain/qwen4-35b-a3b-4090-engine-benchmark/
- ninfer-all-rtx4090：https://github.com/spk-c/ninfer-all-rtx4090
- seppia 官方 issue（v0.8.0 在 4090 1M 上变慢）：https://github.com/sfumato-ai/seppia/issues/385

## 2026-12-20 复核：`--draft-tokens` / `--min-confidence` 微调 + 1M 满载压测

**先记一条测量坑**：机器闲置 13 小时后，GPU 从 360 MHz 起频，要 ~9 s 才爬到 2.1–2.7 GHz。
同一个 seppia v0.7.0 配置，冷机第一把 chat 只有 339 / 4K 13,200（b26），连跑第二把立刻回到
370–385 / 17.2K（b29 370.0、b30 384.9、b40 387.5）。**每次测前先跑一遍 warm-up bench，冷机数字不能用。**
（今天所有变体都是 warm-up 后再测的。）

### `--draft-tokens`（1M ctx、vision 开、hybrid DFlash2）

| 变体 | chat decode | agent decode | 4K prefill | 16K prefill |
|---|---:|---:|---:|---:|
| 默认 / `--draft-tokens 7` | 363–388 / 363.4 | 347–368 / 410.8 | ~17.0K | ~17.4K |
| `--draft-tokens 6` | 365.6 / 371.6 | 418.7 / 376.4 | 17,011 | 17,438 |
| `--draft-tokens 5` | 377.4 / 382.7 | 396.4 / 365.4 | 17,286 | 17,468 |
| `--draft-tokens 4` | 370.8 | 391.6 | 16,891 | 17,155 |

- 都一样在 ±8% 噪声带里；agent 的 n=15、sd 30–50，且 temp=0 时生成长度仍会变（生成的 token 数不同），
  “agent 偏高”不能当真。
- 日志的 accept/rnd：**默认 5.50 = `--draft-tokens 7` 5.50**，dt6 4.75，dt4 2.83 → **默认已经是 block_size−1=7 的上限**。
- 结论：**不加、不改**，默认 K=7 已最优。

### `--min-confidence`（自适应 cutoff，默认 0 = 关）

| 变体 | chat decode | agent decode | 4K prefill |
|---|---:|---:|---:|
| 0.3 | 367.7 | 344.3 | 16,799 |
| 0.5 | 367.7 | 357.9 | 16,943 |
| 0.7 | 367.5 | 347.9 | 16,857 |

三项都约等于基线（chat 370–385 / agent 347–368 / 4K ~17.0–17.2K），没有超噪声带的收益 → **保持默认 0**。
（kit 的 drafters-and-params 里那种 6–10% 收益没在这台 + 这个 drafter 上复现。）

### 1M 满载压测（seppia v0.7.0 hybrid fp8、vision 开、ctx 1,048,576）

`tools/_seppia_needle1m.py <target_words>`：把 `IMPORTANT RECORD: the key to the safe box is ZX9Q-7F3K.`
埋在 45% 处，问 key。

| prompt tokens | prefill | prefill tok/s | decode tok/s | 答案 |
|---:|---:|---:|---:|---|
| 649,043 | 93.2 s | 6,964 | 64.7 | ZX9Q-7F3K ✓ |
| 973,562 | 274.1 s | 3,551 | 86.75 | ZX9Q-7F3K ✓ |

- **973,562 / 1,048,576 = 92.8% 满载通过**（没崩、没 spill、答案对）。
- 长上下文下 decode 掉到 65–87 tok/s（attention 变长，正常）；prefill 也从 17K 掉到 7K/3.5K。
- 代表数字：**1M 满载 = 973K prompt、prefill 274 s / 3,551 tok/s、decode 86.8 tok/s**。


﻿
## 2026-12-20 晚：v0.8.1 对比 + RTX 4090 带宽上限（roofline）

**结论：1M context + vision 仍是 v0.7.0 hybrid/fp8（b40 基线：chat 387.5、agent 355.6、4K 16,999、16K 17,617）最优。v0.8.1 在 1M 下慢 12–19%；accept 相同（2.15–2.20 vs 2.09）但每轮多 ~2 ms。**

### v0.8.1 实测（对比 b40 = 0.7.0 基线）

| 变体 | 配置 | chat | 4K prefill | 16K prefill | agent |
|---|---:|---:|---:|---:|---:|
| b43 | 0.8.1 同配置：fp8 1M vision | 313.9 (−19.0%) | 17,861 (+5.1%) | 17,787 (+1.0%) | 338.1 (−4.9%) |
| b44 | 0.8.1 quickstart：kv int8、ctx 119,968、vision off | 393.2 (+1.5%) | 14,134 (−16.9%) | 20,220 (+14.8%) | 386.6 (+8.7%) |
| b45 | 0.8.1 seal2 1M vision | 319.2 (−17.6%) | 13,955 (−17.9%) | 18,284 (+3.8%) | 344.9 (−3.0%) |
| b46 | 0.8.1 seal2 64K | 330.8 (−14.6%) | 13,756 (−19.1%) | 19,046 (+8.1%) | 365.8 (+2.9%) |
| b47 | 0.8.1 seal2 1M `--kv-host-budget off` | 339.4 (−12.4%) | 18,394 (+8.2%) | 18,325 (+4.0%) | 352.0 (−1.0%) |

- 0.8.1 release notes 的 4090 数字（DFlash2 421/556、SEAL2 580、16K prefill 23.6K）没能以 1M+vision 复现。
- 0.8.1 只适合 120K 关 vision 的 quickstart 场景（chat +1.5%、agent +8.7%、16K prefill +14.8%，但 4K prefill −16.9%、chat TTFT +65%）。

### v0.7.0 其余杠杆（都在 ±8% 噪声带内，不改）

| 变体 | chat | agent | 判定 |
|---|---:|---:|---|
| b52 `--quant dense=int8`（改主参数） | 372.4 | 376.5 | −3.9% / +5.9% 噪声 |
| b49 `--suffix-corpus`（bench 6 篇 docs 建 132K tokens 语料） | 388.0 | 372.4 | +0.1% / +4.7% 噪声 |
| b51 `--quant kv=int8`（改主参数，日志仍 kv_format=fp8） | 386.4 | 381.5 | −0.3% / +7.3% 噪声 |
| b41 `--drafter dflash2` | 401.1 | — | +3.5% 噪声 |
| b42 `--drafter mtp` | 389.9 | — | +0.6% 噪声 |

### RTX 4090 理论带宽上限（roofline，UD-IQ4_XS）

权重：dense 1,613.41 MiB + top-8 experts 520.0 MiB + output head 397.9 MiB = 2,531.3 MiB（w=1）；每多 1 个 unique expert/层加 1.625 MiB×40 = 65 MiB。实测显存带宽 959.6 GB/s（理论 1008）。

| draft 数 w | 唯一 expert/层 | 每轮 MiB | 100% 带宽用时 | 上限 tok/s（全接受） |
|---:|---:|---:|---:|---:|
| 1 | 8 | 2,531 | 2.77 ms | 361 |
| 2 | 15.75 | 3,035 | 3.32 ms | 603 |
| 4 | 30.53 | 3,996 | 4.37 ms | 916 |
| 6 | 44.4 | 4,897 | 5.35 ms | 1,121 |
| 8 | 57.42 | 5,744 | 6.28 ms | **1,275** |

- 实测 b40：accept **2.09**/轮 → 3.09 tok/轮，7.97 ms/轮 → 388 tok/s。6.28 ms / 7.97 ms = **79% 带宽效率**；同 accept 的 100% 带宽上限 ≈ 492 tok/s。
- 要 1,275 tok/s 需要 7 个 draft 全部接受（只有代码续写/重复文本会接近：单条 chat 曾 656–880 tok/s，accept 5.5）。通用对话 accept 2.09 是模型/数据决定的，调参数上不去。
- **当前 388 tok/s = 同 accept 带宽上限的 79%。** 剩余 21% 是内核/调度开销；再上台阶只能换更小的量化或另一个引擎。

### 数据
`bench/strata/b40-base-confirm`（0.7.0 基线）、b41–b52（本轮全部变体）。

## 2026-12-20 下午：draft 精度 bf16（b53）

- `--quant draft=bf16`（其余同生产）：chat 369.2（−4.7%）/ 4K 16,932 / 16K 17,645 / agent 337.9 → 噪声偏负，**不采纳**；恢复 int8 生产（health 10s）。
- 数据：bench/strata/b53-070-draftbf16 的 results.json（对照 b40）；日志确认 format=bf16。
- kit 六 skill 落地对照见 docs/research/KIT-APPLIED-4090.md。


## 2026-12-20 下午二：host KV parking 启用 + 4090 sm89 源码构建（CUDA 13.0.2）

### host KV parking（`--kv-host-budget 2gb`）— 采纳到生产默认

- 背景：0.7.0 默认 `--kv-host-budget auto` 在 24GB 卡上 `cudaHostRegister(4135.8 MiB) failed: cudaErrorMemoryAllocation` → 日志「auto host KV parking disabled」，parking 实际没开。
- **b54**（`--kv-host-budget 2gb`，其余同 b40）：chat 372.1 / 4K 15,802 / 16K 17,104 / agent 364.8（对 b40 387.5 / 16,999 / 17,617 / 355.6）→ 全在 ±8% 噪声带（短对话吞吐不变）；banner `parking 2.0 GB`。
- prefix 探针（54,175 tokens，`tools/_prefix_probe.py`）：P1 首次 3.418 s → 同 prompt 0.016 s（checkpoint，cache_n 54,171）→ P2 首次 3.209 s → P1 再来 0.215 s（**reuse=parked**，约 16× 快）→ 5 s 后 0.033 s。
- 已把 `--kv-host-budget 2gb` 写进 `D:\seppia070\start.ps1` 默认参数（`-KvHostBudget`，默认 `2gb`；`off` 可关）。重启后 health 10 s、ready 22.6 s、banner parking 2.0 GB；生产探针复测：P1 3.75 s → P1-after-P2 0.40 s（prompt_ms 217.9）→ 生效。
- 磁盘 tier 未采纳：**b55**（`--kv-disk D:\seppia070\kvdisk --kv-disk-budget 8gb`）banner `parking 2.0 GB + disk`，但 4K 12,814.7 / 16K 15,017.3 偏低（未再确认）；重启后同一 prompt `reuse=none` → 没跨重启命中。不启用，`--kv-disk` 保持 off。
- 对 bench 的短对话吞吐没提升；收益只在多轮长上下文：第二轮起重放 54K token 从 ~3.4 s → ~0.2–0.4 s。

### RTX 4090 专属 sm89 源码构建（CUDA 13.0.2 + MSVC 19.40）— 与官方持平，不替换

- 工具链：CUDA 13.0.2 local installer（2,467,827,288 B）解包合并 → `downloads\cuda1302\_toolkit`，nvcc 13.0.88；VS2022 MSVC 14.40.33807；CMake 4.4.3 + Ninja。
- `cmake --preset sm89` → `build\sm89\seppia.exe` 134,622,208 B（官方多架构 402,541,056 B）→ `D:\seppia070\bin\seppia-sm89.exe`。
- **b56**（sm89 构建）vs b40（官方）：chat 382.2（−1.4%）/ 4K 16,891.9（−0.6%）/ 16K 17,927.5（+1.8%）/ agent 369.0（+3.8%）→ 全在噪声带 → 官方多架构 = 自编 sm89，不换。
- **b57**（sm89 + `-O3 --use_fast_math --extra-device-vectorization`）vs b56：chat 385.4（+0.8%）/ 4K 17,255.6（+2.2%）/ 16K 18,125.8（+1.1%）/ agent 368.1（−0.3%）→ 噪声 → 不采纳。
- 结论：源码里没有 4090 专属开关（sm_89 无额外 kernel 分支，只有注释提到 100KB SMEM），编译选项也榨不出可测增益。官方二进制继续做生产。

数据：`bench/strata/b54-kvhost2gb`、`b55-kvdisk`、`b56-070-sm89`、`b57-070-sm89fast`。

## 2026-12-20 夜深：engine-tuning-kit 的 kernel-iteration 流程（全部否决，生产不动）

- 基线：b40 / k1 6 次交错均值 **386.5 tok/s** / 4K **15,873** / 16K **16,913** / agent **363.5**（hybrid + fp8 KV + vision 1M + `--kv-host-budget 2gb`）。
- **up kernel `k_warps` 20→22**（`src/kernels/moe/up.cu` `k_up_cpasync_warps`）：up M4 30.52→31.29 µs（+2.5% 慢）、M8 47.98→48.64 µs（+1.4% 慢）→ 否决；20→24 时 ptxas `shared data 0xc004 > 0xc000` 编译失败。源码回滚 20 并重建。
- **down kernel split（`>`→`>=`）**：down M4 19.11 vs 18.46–18.53 µs、M8 28.65 vs 27.7–27.9 → 慢 → 否决，源码已回滚。
- **hybrid vs dflash2-only**（3+3 交错，k1a–k1c）：386.5 / 15,873 / 16,913 / 363.5 vs 381.4 / 15,719 / 16,928 / 360.0 → 噪声 → 保留 hybrid。
- **`--quant draft=int4`**：chat 393.5 / 4K 16,173 / 16K 17,115 / agent 355.7，accept 2.10（hybrid 2.15）→ 无益，回 int8。
- **`--quant dense=int4`**：chat 366.7 / agent 351.2，banner 仍 `dense=q5_k`，VRAM 21.85（基线 21.43）→ 未生效 → 丢弃。
- 结论：生产 386.5 = 同 accept 带宽上限 494 的 78%；配置层已到顶，剩 kernel 层（需 Nsight，本机 CUDA 13.0.2 包里没带 ncu/nsys）。
  台账：`work\4090-playbook\{00-baseline-record,01-ab-log}.md`（工作区）＋ bench/strata/k1a…k3-dense4。

## 2026-12-20 引擎模块对齐：`--kv-host-budget 2gb` 补进 seppia.json

- 生产 `D:\seppia070\start.ps1` 的默认 `--kv-host-budget 2gb`（b54）当时没同步到 `configs/rtx4090-24gb/seppia.json` → `bfe_engine use seppia` 起的引擎退到 auto（这台 64GB 机 `cudaHostRegister(4135.8 MiB)` 失败 → parking disabled）。
- 补上后 `bfe_engine.py stop` → `use seppia`：health 23.2 s，smoke `OK` 14 tok @370.4 tok/s，max_model_len 1048576 · modalities text+image；run.log banner `DFlash2 + Suffix drafter | parking 2.0 GB`。
- prefix 探针 54,175 tokens：P1 3.73 s → 同 prompt 0.19 s（cache_n 54,171）→ P2 3.52 s → P1 回来 0.40 s（prompt_ms 216，reuse=parked）→ 5 s 后 0.32 s。
- 模块两条路（`start.ps1` / `bfe_engine use seppia`）现在参数一致；详见 `docs/ENGINES.md`。

## 2026-12-20 16:20 prefill-chunk 4096（采纳，v1.6.23）

- 0.7.0 的 4090 preset 默认 `prefill_chunk_tokens = 2048`（profile.cpp:87；`--prefill-chunk N`）。
- **2048 对照（8 次：b58–60、k1a–k1c-hybrid、pc2048a/b）**：4K 16,083 / 16K 16,734 / chat 378.9 / agent 355.7
- **4096（4 次：pc4096, pc4096b, pc4096b2, pc4096c）**：4K **16,602（+3.2%）** / 16K **17,652（+5.5%）** / chat 378.4 / agent 342.9
- 1024：4K 13,823 / 16K 13,986 → −13%，更差；8192：4K 16,612 / 16K 17,264 → 16K 略低于 4096。
- 16K：4 个 4096 值（17,628–17,675）全部高于 8 个 2048 值（16,751–17,235）；4K：4096 的 4 个值 16,519–16,699，2048 最大 16,540（仅 1 个 4096 低于它）→ 方向一致，采纳。
- 已写入 `D:\seppia070\start.ps1` 与 `configs/rtx4090-24gb/seppia.json`（`bfe_engine use seppia` 起生效）。
- 数据：`bench/strata/pc1024`、`pc2048a/b`、`pc4096`、`pc4096b`、`pc4096b2`、`pc4096c`、`pc8192`。
- 同日微基准：`SEPPIA_DFLASH2_BENCH` dflash2 int4 785.9 GB/s @12288×2048、q6k_topk 818.4 GB/s；`SEPPIA_GEMV_BENCH` q8_0 917.6 @9216×2048、q6_k 910.1 @248320×2048、q6_k head M=1 940.1 GB/s → 已在带宽顶 ~95%。

## 2026-12-20 16:40 **更正**（v1.6.25）：prefill-chunk 4096 只有 16K 有 +3.5%（4K 无增益）

- v1.6.23 的「2048 基线 8 次」混了 parking 状态：b58–60 / k1a–k1c 带 `--kv-host-budget 2gb`，pc2048a/b 与 pc4096 系列用 ab2 `-Extra "--prefill-chunk 4096"` 时**没有带** `--kv-host-budget 2gb`（ab2 的 base args 不含它）→ 4K +3.2% 是 parking 状态差。
- 干净对照（都带 `--kv-host-budget 2gb`）：2048 n=5（k1a–c + b61-base-a/b）chat 382.7 / 4K 15851 / 16K 16890 / agent 362.7；4096 n=2（b61-final-a/b）chat 378.9 / 4K 15975 / 16K 17475 / agent 355.1 → **16K +3.5%**，4K +0.8%（无），chat/agent 噪声。
- 无 parking 组同向：pc2048a/b 4K 16525 / 16K 17029 vs pc4096×4 16602 / 17652 → 16K +3.7%，4K +0.5%。
- 结论：4096 保留（16K 一致）；撤回 4K 增益说法。
- `--quant kv=int8` 0.7.0 静默忽略（banner 仍 kv fp8）→ Qwen4 没有 int8 KV 档（b50/b51/kvint8）。
- 数据：bench/strata/b61-base-a, b61-final-a, b61-base-b, b61-final-b, kvint8。

## 2026-12-20 17:15 用户选定：seppia-run40 20GB 档（引擎模块 seppia_run40，v1.6.29）

- b62-run40-20gb（16:52 实跑，tools\run40_test_20gb.cmd）：chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4
- b63-run40-20gb-prod（17:15，经 modules/engines/seppia_run40 + seppia-run40.json 起的生产实例复核）：chat 386.0 / 4K 11,216 / 16K 11,776 / agent 417.5
- 配置：--vram-budget 20gb、--ctx 524288、--kv-vram-tokens 131072（KV 131072 VRAM + 393216 host pinned）、--kv-host-budget 2gb、--drafter hybrid、--quant kv=fp8、--quant draft=int8、--embed-host off、--draft-tokens 7、--vision off；env SEPPIA_Q4_TREE=1、SEPPIA_Q4_TREE_ADAPT=1、SEPPIA_Q4_TREE_BASE_COST=10.8、SEPPIA_Q4_TREE_NODE_COST=0.66、SEPPIA_Q4_TREE_ADAPT_MAX_CTX=131072、SEPPIA_EXPERT_PROFILE=…expert-profile-40x256.bin、SEPPIA_MOE_BALANCED=1、SEPPIA_ROUTE_PRIOR=0.75、SEPPIA_PLE_IO=ram、SEPPIA_HOST_RAM_MB=51200、SEPPIA_HOST_PIN_LIMIT_MB=40960。
- 启动日志：moe-cache 253/256 slots × 40 层（16.17 GiB VRAM）、16.38 GiB pinned host；PLE io=ram；kv-grow 16384/524288；DFlash2 draft int8；ready 17.8 s。
- 对比 seppia 0.7.0（1M + vision，k1 n=5）：chat 382.7 / 4K 15,851 / 16K 16,890 / agent 362.7 → chat 持平、agent +10.4%、prefill −30%。
- 选择人：用户（17:10「我要这个」）。数据：bench/strata/b62-run40-20gb、b63-run40-20gb-prod。


## 2026-12-20 17:30：seppia_run40 prefill 调优 —— SEPPIA_PREFILL_CHUNK=8192（v1.6.30）

- `seppia_run40.scr` 隐藏 env `SEPPIA_PREFILL_CHUNK`（help 不列；同源有 `--prefill-chunk`）。
- b62/b63 基线：4K 11,145 / 11,216 · 16K 12,031 / 11,776 · chat 381.9 / 386.0 · agent 400.4 / 417.5
- b67 4096：4K 11,803.5 · 16K 12,686.7 · chat 377.5 · agent 400.2
- b69 8192：4K 11,947.0 · 16K 13,036.0 · chat 381.3 · agent 407.3
- b70 8192 复测：4K 11,968.2 · 16K 13,099.4 · chat 372.3 · agent 394.0
- b71 16384：4K 11,900.6 · 16K 13,048.4（不再涨）→ 采纳 8192
- b64 `SEPPIA_Q4_TREE_ADAPT=0`：chat 352.8 / 4K 11,171.4 / 16K 11,829.2 / agent 400.2（自适应树有效）
- b65 `--quant dense=fp8`：chat 408.6 单次 → b68 复测 373.1（噪声，不采纳）；b66 `--embed-host on`：373.1（无）
- 对照 seppia 0.7.0：4K 15,851 · 16K 16,890（差距 = 0.7.0 的内核 PR，参数补不出）


## 2026-12-20 晚：400 tok/s 目标的边界 —— 0.7.0-tree / 0.8.1 树验证 / embed-host off（v1.6.31）

目标：chat decode ≥ 400（当时基线 386.5）。三轮都 ≤ 噪声或更差。

- **0.7.0 移植 Q4_TREE**（build/src/seppia-0.7.0-tree，dflash2 + spec.cpp 14 处）：base 378.7 → `SEPPIA_Q4_TREE_ADAPT=1` 385.3（+1.7%）；`SEPPIA_Q4_TREE=0` 369.4（树 −2.5%）。`width 6` 383.4、`temp 1.5` 385.4、`STEP_COST 0.2` 376.2、`BASE_COST 4` 382.0、`WIDTH 2` 380.9 → 默认最优。
- **0.8.1 树验证条件**：`spec.cpp` 的 `supports_tree_verify = drafter.supports_tree_mode() && !weights_->embed_on_host && tree_ple_ok && tree_kv_ok` → `--embed-host on` 时树验证从不启用。改 `choose_solo_tree_rows` 恒 8 行 → 384.7；恒 5 行 → 384.8（上游 386.5）→ 空操作。
- **0.8.1 `--embed-host off`**：PLE 10.73 GiB 进 VRAM → `moe-cache 256/256 slots x 3 layers`（1.22 GiB）→ chat 276.4 / 4K 11063.8 / 16K 16629.3 / agent 270.7。
- 其他 0.8.1：`SEPPIA_DFLASH2_VOCAB=65536` 377.8；`--draft-tokens 5` 338.7。
- roofline：满带宽 959.6 GB/s + accept 2.1 → ~494 tok/s；实测 386.5 ≈ 78%。

**结论**：Qwen4-35B-A3B UD-IQ4_XS 在 4090 的实测上限 385–387 tok/s；400 未达。下一步换量化路线（GSQ-RCO IQ3_XXS）。


## 2026-12-20 22:40–23:00：Q4_TREE 温度 1.5 + decay 0.98 → chat 411.3（400 达成）

- 前置（22:00 Round 10，run40 env 扫，chat_quick 15 次中位数）：基线 385（4 次）｜TEMP 1.5 → 392｜TEMP 1.8 → 393.7｜TEMP 1.65 → 387｜DFLASH_TEMP_SCALE 1.0 → 386.2｜Q4_TREE_WIDTH 6 → 384.1｜SELECTOR_K 32 → 340.8（−12%）。
- 22:40 组合扫（同法）：
  - TEMP 1.5 + DECAY 0.97 → 399.0 / 399.6；TEMP 1.5 + WIDTH 8 → 398.1 / 400.5；TEMP 1.5 + DECAY 0.99 → 394.9
  - TEMP 1.8 + DECAY 0.97 → 395.4；TEMP 1.8 + WIDTH 8 → 392.1；TEMP 1.5 + WIDTH 7 → 397.9
  - **TEMP 1.5 + DECAY 0.98 → 404.5 → 405.8 → 405.8 → 401.6（4/4 复现）**
  - TEMP 1.5 + DECAY 0.98 + WIDTH 8 → 385.0（差）；TEMP 1.5 + DECAY 0.97 + WIDTH 8 → 393.7
- 穿插基线：388.1 / 380.7 / 381.7 /（早前）387.3 / 384.0 → 均值 ~385。
- **全量 strata bench b72-run40-d98**：chat **411.3**，4K **11,928**（ttft 0.333），16K **13,212**（ttft 1.198），agent **404.4**（n=15）。
- 采纳：`configs/rtx4090-24gb/seppia-run40.json` env 加 `"SEPPIA_Q4_TREE_TEMP":"1.5"`、`"SEPPIA_Q4_TREE_DECAY":"0.98"` → v1.6.44。
- 备注：run40 里 `SEPPIA_Q4_TREE_TEMP` 默认 1.25 / `SEPPIA_Q4_TREE_DECAY` 默认 0.95。

## 2026-12-21 11:00 Basalt-Ada v0.9.0-ada.2（sm89 fork）+ STQ 4.000bpw 24GB 试跑 — 不如 run40

- 来源：用户「去 GitHub 上查一下 Basalt 针对 4090 的版本」→ `KurrynDev13/Basalt-Ada` v0.9.0-ada.2（Ada sm_89 fork；上游 jesdga95/basalt v0.9.0）；模型 `florian862-art/Qwen4-35B-A3B-STQ-Basalt` 的 `Qwen4-35B-A3B-STQ-4.000bpw-24GB.basalt`（30.30 GiB = 32,537,724,296 B，sha256 c9ae003c…a517cd；hf-mirror 下载）。
- 安装：`D:\BasaltAda\basalt-v0.9.0-ada.2-windows-x64`。`basalt doctor` 要把 `downloads\cuda1302\_toolkit\bin\x64` 加进 PATH（cuBLAS 13）。启动（8084，先停 8083）：
  `basalt.exe serve …STQ-4.000bpw-24GB.basalt --kv int8 --max-context 262144 --ple-io direct --vision dynamic --port 8084`
  load 17.7 s：cuda0 17.4 GiB + RAM 15.6 GiB（一半 expert 在主机内存；CPU 无 AVX-512，AVX-2 跑 expert）。

| 变体 | chat | 4K prefill | 16K prefill | agent |
|---|---:|---:|---:|---:|
| b01 基线（kv int8, 262144, vision dynamic） | 275.3 | 7,057.6 | 8,269.2 | 335.3 |
| b02b（ctx 65536, vision off） | 290.9 | 7,528.1 | 8,435.6 | 335.3 |
| b03（drafter mtp） | 287.9 | 7,362.6 | 8,270.5 | 278.3 |
| b04（kv k8v4, vision off） | 260.3 | 6,730.3 | 7,572.4 | 288.1 |
| **对照 seppia_run40 b72** | **411.3** | **11,928** | **13,212** | **404.4** |

- 全部变体都不如 seppia_run40（最好 chat 290.9 = 71%）；→ 不采用，不进引擎模块表。
- 试完已停 Basalt，恢复 seppia_run40（8083，`.active=seppia_run40`，ctx 524288）。
- 数据：`bench\basalt\b01-stq4000`, `b02b-ctx64k-novis`, `b03-mtp`, `b04-kv4`。

## 2026-12-22：seppia v0.8.2 @ 1M 修好 — 中位 377.3 / **平均 487.0**；新增 seppia082 模块

用户要求（12-22）：「平均 ≥400」+ **1M 上下文** + Q4（UD-IQ4_XS）。官方 0.8.2 默认 1M 只有 119；根因：auto host KV parking 的 `cudaHostRegister(5676 MiB)` 返回 cudaErrorMemoryAllocation → parking off。

- **修法**：`--kv-host-budget 2gb` → parking 2.0 GB → **b93 中位 371.6 / 平均 474.9 / max 743.6；4K 14618；16K 15985；agent 386.8**。
- **最好**：再加 `--embed-host off`（打开 tree verify）+ `--draft-tokens 15` → **b103 中位 377.3 / 平均 487.0 / max 759.7**。
- 其余 1M 扫参（都不超过 375）：kv fp8 350.1；MIN_CONFIDENCE=0.7 374.9；T7 353.4；SEPPIA_PREFILL_CHUNK=8192（clamp 2048）369.0；kv-host-budget 4gb 366.3；dflash2-only 342.6；vision on 361.1；auto 331.2；T15 360.1；DFLASH2_VOCAB=65536 373.3；LM_HEAD_Q6 362.0；embed off T8 357.6；`--quant dense=int8` 362.2（banner 仍 dense=q5_k → Qwen4 不生效）；`--profile 4090` 346.6。
- 源码：`supports_tree_verify` 要求 `!embed_on_host`（qwen35/batch.cpp）；tree_temp 1.25/1.60、decay 0.95、width 4 硬编码；`wide_suffix` 需 T≥15（日志里 N/A）。
- 对照 0.7.0 1M（b92 dflash2-only）：中位 396.1 / 平均 537.3 / max 948.4。
- **用户 m12891 确认「平均」口径 → 0.8.2 1M 平均 487.0 ≥400 达成。** 新模块 `seppia082`（`configs/rtx4090-24gb/seppia082.json`）→ `.active=seppia082`，`/v1/models` max_model_len=1048576。日志走 workspace `logs\seppia082.log`（Python 写不了 D:）。
- 备注：0.8.2 官方 358.1（b88，128K）比 0.7.0 慢 ~8%；main（7975740）~300 更慢（issue #499，v0.8.3 待发）；官方 804 demo 是 69-token 输入 / KV 8,183/1M / accept 5.7×，不是 1M 均值。


## 2026-12-22 16:20 — 1M 满上下文 + 官方 262K benchmark 复现 + B 站视频

| 项目 | 数字 |
|---|---:|
| 1M needle prompt tokens | 1,038,434 |
| needle 结果 | 答对 ZX9Q-7F3K |
| elapsed | 196.23 s |
| prefill | 195.2 s → 5,319.7 tok/s |
| decode | 845.79 ms / 32 tok → 36.65 tok/s |
| 官方 4090 262K 配置（0.8.2, kv int8, vision off, draft auto int4） | 464.4（官方 579.4 的 80.2%） |
| 同上 + --quant draft=int8 | 470.8（81.3%）；code 917.6 |
| 官方 metrics.json 4090 行 | all 579.4 / mt 442.4 / trans 622.7 / sum 521.7 / qa 414.2 / math 793.3 / rag 538.5 / code 1108.4 / agent 443.8 |

- 0.8.2 262K 日志：moe-host 10/40 层 pinned host（4.06 GiB moe-cache）；auto KV parking 16337.2 → 12252.9 MiB（cudaHostRegister OOM）→ 和官方 579.4 的差距。
- 视频 BV1GuU6zuEKD：《一张4090跑Qwen4：1M上下文，峰值883.8 tok/s，平均546.9，中位429.8》（1280×720，233 s，9 页幻灯片，2026-12-22 16:20）。
- 复现命令：`python build/src/seppia-0.8.2/benchmark/bench.py --url http://127.0.0.1:8083/v1 --short-only --out <json>`；1M needle：`python tools/_seppia_needle1m.py 960000 5400`（960000 词 ≈ 1,038,434 tok）。


## 2027-01-01 — 256K 上下文最快仍是 seppia v0.7.0（c4 中位 393.7 tok/s）；0.8.6/0.9.0 为什么更慢

用户 m23140（2027-01-01 13:07）：用跑得最快的引擎，看上游有没有更新，查为什么老版本更快，把优化最好的版本放 GitHub。

- **上游（2027-01-01 13:10）**：最新 release **v0.8.7**（2026-12-29 15:34Z；PR 全是 wave 重构/测试，无 4090 提速项）；main `73a653c82a`（12-31 22:35Z）在 0.8.7 后还有 30+ commits（#755 split-K paged decode attention 4.0–5.5× 32K decode、#726 graph cache 等）。0.9.0 main 本机 256K 只有 74–96 tok/s（专家槽只分到 106/256）→ 不用。
- **同题 256K 套件**（5 题 × 2 次，prompt 256,4xx tokens，max_tokens 128；`tools/longctx_suite_256k.py`）：**0.7.0 c4 = 393.7 中位（13:31 重跑 c4d）**；12-30 c4 402.7 / c4b 410.6。c5（min-confidence 0.6）428.9 但 c5b 393.4（不稳）→ 取 c4。
- **c4 配置**：512K ctx · kv fp8 · dense fp8 · embed-host on · hybrid drafter · draft int8 · draft-tokens 12 · min-confidence 0.7 · prefill-chunk 2048 · kv-host-budget off · vision on · thinking-answer-reserve 512 · thinking-loop-guard on（`configs/rtx4090-24gb/seppia070.json`）。
- **为什么新版本慢（实测）**：0.8.5/0.8.6 的 memory planner 把 40/40 层 expert 改成 host-backed（15 GiB pinned host）→ 0.8.6 起 `moe_mma=OFF (bf16 dequant MMA)`，256K 套件 227 tok/s；0.9.0 main 256K 只剩 106/256 专家槽 → 74–96。0.7.0 c4 是 40 层 × 256 槽全在 VRAM（16.25 GiB）+ `moe_mma=ON`。
- 数据：`bench/longctx/suite256k_070_c4d.json`（本次 10 条：327.6 / 353.8 / 729.6 / 756.2 / 388.8 / 393.7 / 672.0 / 724.2 / 315.0 / 337.2 → 中位 393.7）。c4/c4b：402.7 / 410.6。
