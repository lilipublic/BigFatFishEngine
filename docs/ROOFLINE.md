# 速度上限：带宽 roofline（2026-12-20）

> **2026-12-23 最新实测**：128K **87.7** · 256K **69.7** · 512K **64.3** · 1M **52.0** · prefill 16K **922.4**。上界口径不变（decode 理论 ~104 / 现实 85–90）。

> 问题：m400 decode 现在 80–84 tok/s，prefill 16K 885–920。**上限在哪？** 这份是硬件的账。
> 数据来源：GGUF tensor 表（`_agentic387/ablit_tensors.json`，实数不是估的）、8083 启动日志、§15 的利用率采样、Intel/AMD 公开规格。

## TL;DR

- 解码 ≈ **CPU 内存带宽受限**（memory-bound）。每生成 1 个 token 要过 **2.66 GB** 权重：
  **GPU 侧 ~2.2 GB**（dense 2.11 GB + VRAM 专家 ~85 MB），**CPU 内存 ~0.45 GB**（路由专家 545 MB 的 84%）。
- **DDR4-2933 双通道理论 46.9 GB/s**（3 条 DIMM，Intel Flex mode 有效 ~39 GB/s）。
  82 tok/s × 0.449 GB = **36.8 GB/s → 理论 78% / Flex 有效 94%**。
- → **理论上限 ~104 tok/s（100% 理论带宽）；现实可用 ~85–90 tok/s。** 我们 80–84 已在现实天花板的 90–98%。
- 100 tok/s 要拿 95–100% 的理论带宽 → 不现实。**「不影响智力」下能挤的只有 0–8%；88 是现实上限附近。**
- GPU 侧：2.2 GB/token × 82 = 180 GB/s（336 的 54%），但 **GPU util 实测 91–93%**（§15）→ GPU kernel 也接近墙。两头都紧。

## 1. 硬件峰值

| 部件 | 规格 | 峰值 |
|---|---|---:|
| RTX 2060 6GB | GDDR6 192-bit | **336 GB/s** |
| RTX 2060 | FP32 6.5 TFLOPS / FP16 tensor 51.6 TFLOPS | — |
| i7-10700 | DDR4-2933 双通道（2×8 B×2.933 GT/s） | **46.9 GB/s** 理论 |
| 3×16GB DIMM（ChannelA 1 条 + ChannelB 2 条） | Intel Flex mode：32GB 双通 + 16GB 单通 | 混合有效 **~39 GB/s** |
| PCIe 3.0 x16 | 15.75 GB/s | 稳态不用（专家在 pinned RAM，不走 PCIe） |

> Windows 记住的 `Win32_PhysicalMemory`：16GB 2933 / 16GB 3200 / 16GB 3200（实际都跑 2933）。

## 2. 每 token 字节（从 GGUF tensor 表实数）

- routed experts：shard1 的 120 张量合计 **17.448 GB** ÷ 10,496 专家 = **1.66 MB/专家**
- 每 token 路由：40 层 × top-8/256 → 320 次选择 × 1.66 MB = **545 MB**
- dense（attention/GDN/hc/shared expert/lm head…）：**2.114 GB**（其中 output.weight 417 MB；token_embd 360 MB 只查 1 行）
- **合计 2.66 GB/token**。VRAM 1643/10496=15.65% → ~85 MB；**CPU 内存 ~449 MB/token**。
- KV（q8_0 ~544 B/row/layer）在短上下文只有几十 MB，不是 decode 主项。
- 对照：Qwen4-35B-A3B 文档 = 35B core、**~3.8B active**、20.5B PLE（n-gram 表，主机 mmap，只查少量行）。

## 3. roofline

- 算术强度（CPU 侧）= 2×0.84 GFLOP / 0.449 GB = **3.7 FLOP/byte**；CPU 脊点 ≈ 1 TF/s ÷ 46.9 = 21 → 差 5.7× → **memory-bound**。
- **CPU 天花板 = 46.9 ÷ 0.449 = 104 tok/s**（100% 理论）；×85% 实际效率 → **88 tok/s**；按 Flex 有效 39 GB/s → 87。
- **GPU 天花板 = 336 ÷ 2.2 = 153 tok/s**（当前不是限制；超 ~150 才轮到它）。
- 实测 80–84 ≈ 理论 77–80% ≈ 现实 93–96%。

## 4. 要突破 100 的四条路（都难）

| 路 | 账 | 实测 / 结论 |
|---|---|---|
| 更多专家进 VRAM | 6 GB 已 5.5/6.1 GiB（90%），VRAM pool 只有 2674 MiB | 已满；1643 experts |
| 专家降 bit | 2-bit 冷专家字节减半 → 理论上限 200 | `--cold-q2-lut` 实测只 **84.95**（+5%）→ 瓶颈变成 T-MAC 指令开销，且 28 题 **24/28** → 否 |
| 更快内存 | i7-10700+B460 锁 DDR4-2933，3 DIMM Flex | 不能超（非 K CPU）|
| 更少 forward/token | MTP 已 2.12 tokens/forward（211/275 accepted）| 再榨 = 提高接受率（window/mtp 已扫到最优）|
| 全放 VRAM（换卡/多卡）| GPU 336 ÷ 2.66 = **126 tok/s** | 硬件路 |

## 5. 口径注意

- 上表字节是「每 token 从头读 dense 一次」的朴素算法。开 MTP 后 400 token 只 ~189 个 forward（211/275 accepted）→ dense 是每 forward 读一次、摊到 token 更低。所以 GPU 侧 180 GB/s 是**上限估计**。
- 实测 **GPU util 91–93% / CPU 67–73% / VRAM 90%**（2000-word 生成采样，§15）说明 GPU 与 CPU 都在紧区。
- 结论不变：**天花板 ~85–90 tok/s（现实）/ ~104（理论 100% 带宽），我们已经贴着。**

## 6. ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB）实测后补（2026-12-20）

- GPU: RTX 4060 Laptop 8GB，128-bit GDDR6 @8001 MHz → **256 GB/s**；CPU: Core Ultra 5 125H，DDR5-5600 双通道 → **89.6 GB/s** 理论。
- 实测配置：128K、`--vram-physical`、`--threads 12` → **3276/10496 专家在 VRAM（5.2GiB）**，/metrics **hit_rate 0.985**。
- 带宽账：dense 2.114GB + experts 545MB×0.985=537MB → **2.65 GB/token** 都在 VRAM → 2.65/256 = 10.35 ms → **96.6 tok/s**（不摊 MTP）；CPU 只剩 ~8MB/token → 89.6/0.0082 ≈ 10,900 → 不是瓶颈。
- 实测 **84.98 / 85.49 / 86.31**（m400 中位）→ 96.6 的 **88–89%**。
- 结论：理论上限（带宽 100%）**96.6 tok/s**；现实 ≈ 85–90。**实测已贴顶**。


## 7. ThinkBook 第二轮（warm 稳态 94–99 tok/s）— 2026-12-20 下午

- 连续运行 8–10 分钟（不重启）后 m400 中位 **94–99**（单次最高 107.64）→ 已越过 §6 的 96.6「不摊 MTP」保守口径。
- 口径：用 MTP 摊薄（~2 token/forward，2.65 GB → 约 1.6 GB/token）→ 160 tok/s 理论；94–99 = **59–62%**。GPU 74–77 W / 74–78°C / SM 2.5–2.6 GHz。
- 之前 85–86 是频繁重启、未热透的读数。详见 docs/benchmarks.md §32。
