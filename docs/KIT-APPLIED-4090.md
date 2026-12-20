# engine-tuning-kit 技术 → 4090（seppia 0.7.0）落地对照

日期：2026-12-20　对象：RTX 4090 24GB / Qwen4-35B-A3B UD-IQ4_XS / seppia v0.7.0
生产配置：hybrid DFlash2+Suffix、kv=fp8、ctx 1,048,576、vision 开（chat 387.5 / accept 2.09）
知识源：https://github.com/1314521gjy/engine-tuning-kit @ 54ce0cc（2026-12-18，6 个 skill；12-20 复查仍无更新）

## 一、kit 六个 skill 的落地状态

| skill | 状态 | 我们做了什么 / 为什么没做 |
|---|---|---|
| `inference-tuning-playbook`（调优总纲） | 已用 | 基准冻结（b0 → b40 387.5）；瓶颈分解（roofline：w=8 每轮 5,744 MiB → 6.28 ms → 理论 1,275 tok/s；accept 2.09 → 388 = 同 accept 上限 492 的 79%）；杠杆排序（先旗标/调度，后内存，kernel 最后）；A/B 纪律（3 次取中位、±8% 噪声带、tools/ab_compare.py）；失败照写；质量门（1M needle） |
| `speculative-decoding`（投机解码） | 已用 | drafter 选 hybrid DFlash2+Suffix；`--draft-tokens` 4/5/6/7 全在噪声带（默认 7 = 上限）；`--min-confidence` 0.3/0.5/0.7 无收益（默认 0）；suffix corpus（132,295 tokens 自建）噪声；draft 精度 int8 vs bf16（b53）：369.2（−4.7%）→ int8 最优。lossy verification / 裁 draft 词表：0.7.0 没这个开关（0.8.1 才有 SEPPIA_DFLASH2_VOCAB） |
| `host-memory-tiering`（主机内存分层） | 部分 | `--embed-host on`：PLE 10.73 GiB 常驻 pinned host，零拷贝 GPU gather；MoE 256/256 槽 × 40 层全驻留 VRAM（16.25 GiB）→ 不需要 host experts。host KV parking：`--kv-host-budget auto` 在 24GB/64GB 机上 `cudaHostRegister(4,135.8 MiB) failed: cudaErrorMemoryAllocation` → auto parking disabled |
| `kernel-iteration`（内核迭代） | 没做 | 本机没有 nvcc / 构建链；seppia 是预编译二进制，只做版本对比（0.7.0 vs 0.8.1） |
| `rk4v4-kv-quantization`（4-bit KV 量化） | 没做 | 要改注意力内核（Hadamard 旋转 + Lloyd-Max 查表），seppia 未开放该接口。引擎自带 KV 格式试过：int8（0.7.0 这次没生效，日志仍 fp8）、seal2（0.8.1）更慢 → 生产继续 fp8（1M 占 10.56 GiB） |
| `session-hydration`（会话水合） | 没启用 | seppia 的等价物是 multi-tier prefix parking（pinned host + NVMe `--kv-disk`）。当前 host parking auto 失败（见上）、`--kv-disk` 默认 off。**未测**；只影响重复前缀 TTFT，不影响稳态 decode |

## 二、2026-12-20 下午新鲜搜索（GitHub + B站）

- seppia：最新仍 v0.8.1（12-20 02:12Z）；之后提交只有 tokenizer / StreamParser / docs → **没有新的 decode 杠杆**。
- engine-tuning-kit：仍 54ce0cc，53 files，只有 case-ninfer-4080s → 没更新。
- B站（按发布时间）：
  - BV1LFUBzqEuT 十字鱼：ResearchBoost-Agent 自主调优 NInfer（RTX 6000D 85GB）373.1→419.2 TPS（+12.4%）— 换引擎+换硬件，不适用 seppia；
  - BV192m1zsEyP 特爱科技：4090D 48G vs 5090D 32G 七框架横评 — Seppia 能力分最高（16.5），并发是排队；
  - BV12TmUzUEMt 霖二：Tide（Strata 派生，12GB 显卡）纯生成 +58% — 不是 seppia；
  - BV1bVUKzBEr2：Strata 0.2.31 更新速览；BV1ryC4zuETD 云八云六框架横评（12-19 已看）。
- GitHub 新项目：Laaaaaaaam/Tide（Tide Core 0.2.11 独立引擎 + Tide Compact Preview 0.1.7 Strata 派生）— 非 seppia。
- 新测：`--quant draft=bf16`（b53）→ chat 369.2（−4.7%）/ 4K 16,932 / 16K 17,645 / agent 337.9 → **不采纳**，恢复 int8 生产（health 10s）。日志 format=bf16 确认生效；结果 bench/strata/b53-070-draftbf16 的 results.json。

## 三、还能试的（都还没跑）

1. `--kv-host-budget` 手动给 2–4GB（auto 会试 4,135.8 MiB 而失败），看能否启用 host KV parking；`--kv-disk auto --kv-disk-budget 32gb`。**只影响重复前缀 TTFT**，不影响稳态 decode。
2. rk4v4 / kernel 迭代：要 seppia 源码 + CUDA 工具链（本机无 nvcc）→ 不做。

## 结论

kit 里「改旗标就能用」的招（投机解码参数、draft 精度、suffix 语料、host tier）已全部扫过，没有超过默认的；剩下三项（kernel、rk4v4、会话水合）要么要改源码/编译，要么只影响 TTFT。当前 4090 生产配置（0.7.0 hybrid fp8 1M vision）是扫完可用杠杆后的最优。
