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
