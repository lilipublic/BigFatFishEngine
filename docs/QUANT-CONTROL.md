# 量化对照：UD-IQ4_XS vs UD-Q4_K_XL（同源 abliterated · 同参数 · 2026-12-20）

> 问题：「bench_v2 64/100 怎么确定我们的 Q4 没掉精度？」
> 之前只有绝对分（64/100、28/28、66/89）没有对照。这份是补的高码率对照组。
> 对照：SC117/Qwen4-35B-A3B-abliterated-UD-GGUF 的 **UD-Q4_K_XL**（同模型同 fine-tune，码率更高）
> 用**完全相同的引擎 + 生产参数**跑同一套题。

## 模型 / 条件

| | UD-IQ4_XS（我们） | UD-Q4_K_XL（对照） |
|---|---|---|
| 文件 | 19.11 + 10.73 GiB = 29.84 GiB | 24.72 + 11.52 GB = **36.24 GB**（33.75 GiB）|
| sha256 | — | 两片均与 hf-mirror LFS sha 一致（`a61b6957…` / `419b9385…`）|
| 加载 | 67.1 s | **205.1 s** |
| VRAM 专家 | **1643** / 10496（2.6 GiB）| 1351 / 10496（2.6 GiB）|
| pinned RAM 专家 | 9512（15.3 GiB）| 9779（**19.2 GiB**）|
| 引擎/参数 | poly15 native，生产全参数（tail-skip 4 / cache-bias 0.5 / dense-requant q4_k / snap fp16 / window 8 …）| **同一套**（只换 --model）|
| 实例 | 8083（生产）| 8085（临时，测完已停）|

下载：hf-mirror `SC117/Qwen4-35B-A3B-abliterated-UD-GGUF` → `UD-Q4_K_XL/Qwen4-35B-A3B-abliterated-UD-Q4_K_XL-00001/2-of-00002.gguf` → `D:\HarnessWork\_q4kxl\`。

## 结果

| 测试 | UD-IQ4_XS | UD-Q4_K_XL | 差 |
|---|---:|---:|---:|
| **bench_v2（thinking off，100 题）** | **64/100**（macro 63.5%，hard 27/55）| **65/100**（macro 64.5%，hard 28/55）| **+1 题（对照高）** |
| 　数学 | 8/20 | 9/20 | +1 |
| 　逻辑 | 8/15 | 8/15 | 0 |
| 　代码 | 18/20 | 18/20 | 0 |
| 　知识 | 16/25 | 16/25 | 0 |
| 　指令 | 14/20 | 14/20 | 0 |
| **28 题** | **28/28** | **28/28** | 0 |
| **mixed89** | **66/89**（MMLU-Pro 9/20、CMMLU 14/20、GSM8K 17/20、HumanEval 9/10、IFEval 17/19）| **65/89**（10/20、12/20、17/20、8/10、18/19）| **−1 题（对照低）** |
| **m400 decode** | 80.79（本早复测） | **66.70** | **−17.4%** |
| bench_v2 genTps | 92.24 | 83.25 | |
| bench_v2 截断题 | 7 | 4 | |

数据文件：`docs/data/bench-v2-q4kxl-off.json`、`docs/data/q4kxl-28q.json`、`docs/data/mixed89-q4kxl-8085.json`。

## 结论

- **在这 217 道题（100 + 28 + 89）上，码率更高的 UD-Q4_K_XL 与我们的 UD-IQ4_XS 胜负各差 1 题**：
  bench_v2 对照 +1、mixed89 对照 −1、28 题打平。**没有测出 IQ4_XS 掉精度**；差异在噪声范围内。
- **UD-Q4_K_XL 明显更慢**：decode 66.70 vs 80.79（−17.4%），加载 205 s vs 67 s（VRAM 专家 1351 vs 1643，pinned 19.2 vs 15.3 GiB）。没有换的理由。
- **局限（要诚实）**：
  - 两者都是「4-bit 级」（Q4_K_XL 只是同一 4-bit 档里码率更高），**不是 BF16/FP16 真对照**（48GB 内存装不下 ~70GB 的 BF16）；
  - 每套题只有 100/28/89 道，±1 题不显著——只能说「没测出差异」，不能说「证明无损」；
  - 两边都开着同一套加速开关（tail-skip 4 / cache-bias .5 / dense-requant q4_k / snap fp16），所以这是「整套栈」的对照，不是纯量化的；
  - abliterated 本身 vs 原版的影响也未分离。
- 下一步（想要更严）：Q6_K_XL（48.6GB，48GB 内存悬）或分段 KL/perplexity —— 不划算；当前证据足以说明 **IQ4_XS 没有比更高码率的 Q4_K_XL 差**。
