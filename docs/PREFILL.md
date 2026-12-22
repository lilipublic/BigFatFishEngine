# PREFILL：预填充 / TTFT 基准（目标 ≥1000 tok/s）

> **2026-12-23 最新**：16K 最好 **922.4 tok/s**（appergb sm75 exe + `STRATA_POLY_READ_MIB=512` + `--prompt-batch 2048 --stage-ring 1 --stage-next 1`；4K 861.8）→ benchmarks §76/§91。下面 12-20 的 920–924 扫描是 poly15 原版 exe。

> 工具：`tools/prefill_bench.mjs` · 基线：`docs/data/prefill-baseline-8083.json`
> 2026-12-20 凌晨写。此前我们的指标一直是 decode（m400、28 题 genTps）；这份补齐 **prefill**。
> 目标：**16K 档 prefill ≥1000 tok/s（越高越好）**，同时报 TTFT / decode 速度 / 正确率对照。

## 0. 现状（2026-12-20 03:26–03:27，8083）

本机 8083 的现行生产配方（native PolyStrata v0.2.20-poly.15，IQ4_XS abl，
`configs/rtx2060-6gb/native-8083.json`）：`--max-context 1048576 --window 8 --lookup 3
--prompt-cache 4 --prompt-batch`（默认 1024）`--kv q8_0 --vram-pool --tail-skip 4
--defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k
--cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen`。
（`--prefill-cache-bias-max` 默认 256，因此下面 1K/4K/16K 的请求其实都超过阈值，这个 0.5
对长 prefill 不生效。）

**本次实测**：`thinking off`、needle 检索 on、流式 TTFT、每档 1 次（另加 1 次短 warmup；
字数校准各丢弃 1 次试发，所以每档 `attempt=2`）；prompt 是唯一英文长文档，在 35–65% 处
随机埋 `PASSKEY=XXXXXXXX`，末尾问它。**cached_tokens 均为 0**，needle 3/3 答对。

| 档位 | 实际 prompt_tokens | TTFT（客户端首 token） | prefill_ms（日志 read） | **prefill tok/s（日志口径）** | 用 TTFT 估算 | decode tok/s | 生成 tokens | needle |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1K | **1,061** | 2,176.1 ms | 2,159 | **491.4** | 487.6 | 96.1 | 7 | ✓ |
| 4K | **4,244** | 5,736.8 ms | 5,716 | **742.5** | 739.8 | 86.4 | 11 | ✓ |
| 16K | **16,909** | 19,699.7 ms | 19,670 | **859.6** | 858.3 | 75.1 | 9 | ✓ |

- 结果文件：`docs/data/prefill-baseline-8083.json`（`mode=stream, repeat=1, warmup=1,
  max_tokens=12, thinking=false, seed=20261220, run_id=88BB6A`）。
- 结果：**16K 859.6 tok/s，距 1000 还差 16.3%**（1000/859.6−1）；4K 742.5，1K 491.4。
  当前未达标。短档较低主要是固定开销 + 小 batch 效率；目标主要看 16K 稳态。
- 同日 lead / night-tuner 的参考（prompt 文本不同，不要逐位比）：基线 **561 / 783 / 885**（1K/4K/16K），
  换 `--prompt-batch 2048` 后 **502 / 817 / 915**。也就是说 PB2048 在大档约 +3~4%，
  16K 的 915 离 1000 仍差 ~9%。我这次 491/743/860 略低属于 prompt/噪声差异。
- 旧记录（`docs/benchmarks.md` §13.3，8085，11,032-token prompt，改 `--prompt-batch`）：
  512 → 815.3，1024 → 866.9，**2048 → 903.5**（+4.2% vs 默认）。
  旧 needle：16.8K 863、119.7K 831.9、133.4K 836.0 tok/s。
  同一天 8083 日志里也见过 4,011→781.5、15,931→880.8 / 889.2 tok/s。量级相互印证。

## 1. 怎么测（口径）

### 1.1 服务器的两个数据源

- OpenAI 响应 `usage.prompt_tokens` / `usage.completion_tokens`；
  `usage.prompt_tokens_details.cached_tokens`（8083 有）。流式时要在请求体带
  `stream_options:{include_usage:true}`，用量在最后一个 `choices:[]` 的 chunk 里。
- 8083 非流式响应有 `timings {prompt_n, prompt_ms, prompt_per_second, predicted_n,
  predicted_ms, predicted_per_second, cache_n, ...}`；**流式响应不带 timings**。
- native 日志（`D:\HarnessWork\kvmem\native-8083.log`）每请求一行：
  ```
  strata serve: prompt 16909 tokens = 0 reused + 16909 read in 19670 ms (859.6 tok/s), 9 generated in 120 ms (75.1 tok/s)
  ```
  这是最准的口径：`read` 只算真正新读的 token（排除 reused / prompt cache），
  `tok/s = read / read_ms * 1000`。脚本按「usage.prompt_tokens == 日志 prompt N」且
  「usage.completion_tokens == 日志 generated N」匹配本次请求的那一行（在请求前记下文件偏移，
  响应后最多轮询 1.8 s 等日志落盘）。

### 1.2 指标定义

- **ttft_ms**（客户端）：从 `http.request` 发出到第一个非空 `delta.content` 或
  `delta.reasoning_content` 的 chunk 到达。包含排队、HTTP、模板等开销，是用户感知的 TTFT。
  8083 上它 ≈ 日志的 read_ms + ~20 ms（上面表格两列差 ~17–40 ms）。`--mode json` 时退化为
  服务端 `timings.prompt_ms`（`ttft_source=server_prompt_ms`，不含 HTTP 开销）。
- **prefill_tok_s**：默认 `log read_tokens / read_ms`（`prefill_tok_s_source=log_read`）；
  不给 `--log` 时 `read_tokens / (ttft_ms/1000)`（`ttft_wall`，把 HTTP/template 开销也算进去，
  对 1K 档偏低，是保守下界）。`prefill_tok_s_ttft` 始终记这个估算值，便于对照。
  `read_tokens = prompt_tokens − cached_tokens`。
- **decode_tok_s**：优先日志的 `generated tok/s`（`generated_ms` 分母），否则
  `(completion_tokens−1)/((wall_ms−ttft_ms)/1000)`；只生成 1 个 token 时为 null。
- 输出每行至少包含：
  `{tier, target_tokens, repeat, attempt, prompt_tokens, cached_tokens, read_tokens, ttft_ms,
  ttft_source, prefill_ms, prefill_tok_s, prefill_tok_s_source, prefill_tok_s_ttft,
  decode_tok_s, decode_ms, completion_tokens, wall_ms, finish_reason, needle_ok,
  answer_preview, words, log_line}`，by_tier 汇总取中位数/均值/最大值。

### 1.3 测试 prompt 的控制

- **唯一性**：每次发都带 `run_id + seq`，句子随机组合，几乎不可能被 prompt cache 命中；
  结果里仍记录 `cached_tokens`；基线三次都是 0。`--log` 可以核对 `reused`=0。
- **长度**：英文长文档 + 埋点。按实测 token/word 比自适应校准：初始 1.32，沿用上一档
  的 ratio 更新；实际 usage.prompt_tokens 必须 **≥ tier 且 ≤1.25×tier** 才接受，
  否则改词数重发，最多 4 次（`attempt` 记录）。所以 **tier 是名义值，真实值看
  prompt_tokens**（本次是 1,061 / 4,244 / 16,909，分别 +3.6% / +3.6% / +3.2%）。
- **needle**：正文 35%–65% 随机位置插一句
  `Register note: the hidden access code ... is PASSKEY=XXXXXXXX`，末尾问 access code，
  `enable_thinking:false`、`max_tokens:12`、temperature 0。`needle_ok` = 回答归一化后包含该 code；
  用它证明 prefill 真的把整篇读进去了（不是跳过/缓存）。基线 3/3。
  可 `--no-needle` 关掉，但对比时别混口径。
- **其它**：`temperature 0`；`stream_options.include_usage`；默认
  `chat_template_kwargs.enable_thinking=false`（`--thinking on` 可改，但 TTFT 不受影响，
  只影响 decode）；`warmup=1` 先发一条短请求（不算分）；tiers 按升序发。
- **环境要求**：单槽 8083 上**必须空闲独占**再测（别的请求会直接插进 TTFT/prefill）；
  `--tiers 16384,32768,65536` 更长也可以（TTFT 会线性增长；日志口径不受客户端 300 s 超时限制，
  脚本用 `node:http` 且默认 `--timeout 0`）。有 VRAM pressure guard/OOM 时先降档或修配置。

### 1.4 运行

```powershell
$node = 'C:\Users\huoys\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'

# 8083 基线（带日志 → 用精确的 log_read 口径）
& $node D:\HarnessWork\dafeiyu-engine\tools\prefill_bench.mjs --port 8083 `
  --label baseline-8083 --tiers 1024,4096,16384 --repeat 2 --warmup 1 `
  --log D:\HarnessWork\kvmem\native-8083.log `
  --out D:\HarnessWork\dafeiyu-engine\docs\docs/data/prefill-baseline-8083.json

# 只干跑/看参数（不发请求）
& $node ...\tools\prefill_bench.mjs --dry-run

# 以后 8090 Niko Strata 的 OpenAI 兼容服务（写文档时未起，未实测）
& $node ...\tools\prefill_bench.mjs --base http://127.0.0.1:8090 --no-preflight --no-needle `
  --tiers 4096,16384 --repeat 2 --out some.json
```

选项：`--base URL`（或 `--port`）、`--tiers 1024,4096,16384`、`--repeat 3`、`--warmup 1`、
`--max-tokens 12`、`--thinking off|on`、`--no-needle`、`--log PATH`（可选）、
`--mode stream|json`（默认 stream；json 用服务端 timings）、`--timeout ms`（默认 0 不超时）、
`--seed`、`--no-preflight`、`--no-template-kwargs`、`--no-stream-options`、`--endpoint PATH`、
`--label`、`--out`。
**8090 若接口不同**：先用 `--no-preflight --no-needle --mode stream`（只要 OpenAI 流式 + usage 可用）；
不接受 `stream_options` 就加 `--no-stream-options`（此时若连 usage 都没有，需要看它是否把
prompt_tokens 放在别处/日志里，或按它的原生 API 适配）；不接受 `chat_template_kwargs` 就加
`--no-template-kwargs`。写文档的时候 8090 尚未起，以上只是兜底选项，未实测。

**已做过的离线验证**：用本地 mock OpenAI 服务（无 GPU）跑通 stream / json / 有日志 / 无日志 /
needle / 长度校准；`--dry-run` 通过。基线是在真 8083 上跑的，日志解析 `log_parsed=true`。

## 2. 候选旋钮：怎么才能上 1000

原则：**一次只改一个变量**；先做「不改答案」的调度类；有损开关必须过 28 题 + bench_v2
（必要时 89 题）质量门；每轮都从 1K/4K/16K 三档 + needle + 质量门对比，回退差的。
不加载/重启别人的实例，不在生产 8083 上乱改参数；需要换参时用临时端口（如 8085）或等窗口。

当前（本机实测 16K 859.6）需要 **+16.3%**；参考的 PB2048 16K 915 也需要再 +9.3%。
先列按性价比排序的候选（`--help` 原文 + 已有证据 + 风险）：

| 优先 | 旋钮（现行/默认） | 说明与证据 | 对 prefill 的预期 | 风险/注意 |
|---:|---|---|---|---|
| 1 | `--prompt-batch 2048`（默认 1024） | §13.3 11K prompt：866.9→**903.5（+4.2%）**；night-tuner 参考 16K 885→**915**；1K 参考反而 561→502（噪声/短档开销） | 大档 **+3~4%**，已知最靠谱的一档 | 会吃更多 VRAM；6GB 上 2048 已实测可用，但要盯 `VRAM pressure guard`；它**不会**把 859 变 1000，只是第一步 |
| 2 | `--prompt-batch 3072/4096`（默认 1024） | 2048 之上再放大 batch；**未测**。`--help`: "prompt tokens read at a time ... about 1.4 MiB of VRAM each" | 可能继续 +几 %，也可能 VRAM 爆/guard 掉速 | 6GB 风险高；先单独试 3072，再 4096；每次看 no VRAM 报错和 pressure guard；有回退再试别的组合 |
| 3 | `--stage-ahead 2048/4096`（默认 1024；0=never）、`--stage-mib N`（NVIDIA 默认 128 / 其它 2048）、`--stage-read-mib`（默认 2048）、`--stage-ring 1`、`--stage-next 1` | 这些是 prefill 分批时把「不在 cache 的专家」暂存/提前拷/两半流水线的调度；**§29 的 decode 结果（m400）没帮上**（stage-ring 81.58、stage-next 80.21 vs 81.94 基线），但 prefill 没有系统扫过 | 可能省掉专家换入等待（尤其 16K 读很多 cold experts）；幅度未知 | 全是不改路由的质量中性调度（仍要 A/B 确认）；`--stage-ring` 要写 **`--stage-ring 1`**（裸 flag 会吞下一个参数，§29 踩过）；`--stage-ring 1`/`--stage-next 1` 需要 `--stage-ahead` |
| 4 | `--cpu-share F`（默认 0=off） | "share of those experts the CPU computes meanwhile, the ones the fewest tokens chose"；让 CPU 用空闲时间分担一部分未驻 VRAM 专家 | 可能把 GPU 等待藏到 CPU 计算后；也可能被 DDR4 带宽/CPU 线程拖慢 | 质量中性（同权重同路由；CPU/GPU 数值差可能有极小差异）；试 0.1/0.2/0.3，与 stage-ahead/ring 搭配；看 CPU 是否被占满 |
| 5 | `--threads N`（现行 12；默认 70% 可用 CPU） | i7-10700 8C16T；§30 测过 11 / 13 对 m400 无益 | prefill 的 CPU 专家路径可能敏感，试 12 vs 16 | 小；不要和其它变量同轮改；decode 已被证明无益 |
| 6 | `--prefill-cache-bias-max 32768` 配合 `--prefill-cache-bias 0.5/1.0` | 生产已有 `--prefill-cache-bias 0.5` + 默认 `--prefill-cache-bias-max 256`：只对「未读 ≤256 token」的短增量生效，对 1K/4K/16K prefill **不生效**。要把 max 抬到 32768/0 才会对长 prefill 给 VRAM 常驻专家加路由偏置 | 可能明显加速 prefill（少换冷专家） | **有损路由**（近似 VRAM 专家偏好）；必须过 28 题、bench_v2，最好 89；§30 已看到 cache-bias 拉高到 1.2 会让 28 题掉到 16/28；不要直接上生产 |
| 7 | `--prefill-skip-weight F`、`--gpu-skip-weight`、`--skip-weight` 等剪枝 | `--help` 说 `--prefill-skip-weight` 默认继承 `--skip-weight`（当 `--prefill-cache-bias` 激活），>0 会剪 rank≥2 的冷专家 | 有潜力但不可控 | **有损**，同 tail-skip/cache-bias 家族；优先级最低，必须质量门 |
| 8 | `--prefill-prefetch` | opt-in async page prefetch advisory（macOS F_RDADVISE / POSIX madvise），default off | 在 Windows 预计无作用（help 明说 macOS/POSIX） | 低优先，不值得先花时间 |
| — | `--prompt-cache N`（当前 4）/`--prompt-cache-every`（默认 2048） | 多轮/前缀复用；本 benchmark 每请求唯一，没有可复用前缀 | 对本 bench 无效 | 不要拿 turn 2 的「假 prefill」当冷 prefill；要报 reused=0 |
| — | `--prompt-int8`（生产已开） | Qwen4 在 RTX20 Turing 上用 int8 tensor core 做 prompt（默认 Turing 是 OFF，生产配了它） | 已经是当前基线的一部分 | 别误以为没开 |
| — | `--batch N` / 并发 | 多路并发的**聚合**吞吐；单槽下反而抢资源 | 不是单请求 prefill 指标 | 要单列「吞吐」口径，不要和本基准混；本 bench 默认单路 |

**引擎/上游层面（本任务不动引擎，只列线索）**

- 本机是 sm_75（Turing）；`docs/benchmarks.md` 记录上游 issue #340：Turing 的 prompt 内核
  比 MMQ 慢约 17% —— 这决定单靠参数可能压不出那 ~10–16%。
- 同 docs §issue #873：有人发了 **SM75 packed routed-expert 反量化**补丁/环境变量
  `STRATA_POLY_SM75_PACKED_DQ=1`（默认 OFF），报告**只加速 prefill（延迟 −3~7%）、decode −0.6~−1.1%**；
  不是我们构建里的正式选项，先当线索，若以后有安全构建/开关再 A/B（同样要质量门）。
- 之后 8090 的 Niko1221/Strata 引擎（`_strata_niko` 那个）是另一套：**不要与 PolyStrata 的
  数字混比**；等它起后用 `--base http://127.0.0.1:8090 --no-preflight` 同一 prompt 口径测，
  引擎/量化/上下文不同就分别列。
- 其它可能的系统层：锁 GPU 频率、关其它 GPU 占用、CUDA 版本、共享显存/TDR；本任务不展开。

### 建议的 sweep 顺序（等有 8085 窗口再执行）

1. 基线重复 3 次（16K + 4K）确认噪声带；留 3 个中位数。
2. `--prompt-batch 2048`，重复 3 次；质量 28 题冒烟（应不变，PB 不改答案）。
3. 在 2 上 + `--stage-ahead 2048`；再 `4096`；再 `--stage-mib 256`（VRAM 够才）；
   再 `--stage-ring 1`（记得带 1）→ `--stage-next 1`；每步跑 1K/4K/16K 各 1 次筛，涨才补 3 次。
4. 在最好的调度组合上 + `--cpu-share 0.1` → `0.2` → `0.3`；再试 `--threads 16`。
5. 若还没到 1000：试 `--prompt-batch 3072/4096`（VRAM 风险，单独一档）；
   仍不够再考虑 `--prefill-cache-bias-max`（有损）——**先 28 题 + bench_v2**，任何掉分即回退。
6. 每一轮都记 config args、`prompt_tokens`、ttft、prefill、decode、needle、VRAM guard 是否出现；
   16K 的 3 次中位数 ≥1000 才算「单路 prefill 达标」（4K 也 ≥1000 更好）；达标的组合还有质量门才推广。

**达标判据（建议）**：同配方下 16K ≥3 次有效重复的中位 `prefill_tok_s ≥ 1000`，
`needle_ok` 全对、`cached_tokens` 低（不靠缓存）、28 题 28/28、bench_v2 不掉（若改了有损旋钮）。
报告里必须写 `thinking`、`needle`、repeat、实际 prompt_tokens、是否日志口径。

## 3. 和旧指标的衔接

- `m400` / 28 题 `genTps` 仍是 decode；prefill 单独看本基准。最终对外说「prefill ≥1000」
  时要注明是 **prompt read 的稳态（16K，median）**，而不是 turn 2 的 prefix-cache 复用。
- decode 速度受 prefill 配置影响（例如 prompt-batch 改大可能占更多 VRAM 让 decode 变慢，§29 v2
  m400 82.80 在噪声内没有变差；但需要复测）——每个 prefill 改动同时要报 m400/28 题 genTps。
- 当前实际应用里 16K 冷上下文的 TTFT 约 19.7 s（859.6 tok/s）；达到 1000 后同长度约 16.9 s，
  1K 档则由固定开销主导（2.18 s / 491 tok/s）。**短档的 TTFT 更大头来自固定成本**，
  不要用 1K 的数字否定 16K 的目标。

## 4. 文件与复现

| 文件 | 作用 |
|---|---|
| `tools/prefill_bench.mjs` | prefill/TTFT runner（node:http，SSE usage + 日志匹配 + needle + 长度校准 + JSON 输出） |
| `docs/data/prefill-baseline-8083.json` | 2026-12-20 8083 基线（3 档，单次） |
| `docs/PREFILL.md` | 本文（口径、基线、候选旋钮、达标判据） |
| `docs/benchmarks.md` §13.3 / §29 / §30 | 旧的 prompt-batch / stage 试项 / 质量门记录（本文引用的证据） |
| `configs/rtx2060-6gb/native-8083.json`、`kvmem/native-8083.log` | 现行生产配方、日志（不改） |

---

## 5. round 2 实测（night-tuner，2026-12-20 04:20–05:15；8085，PB2048 之上）

> 数据：`D:\HarnessWork\kvmem\bench\prefill-sweep.json` 的 `round2` 与 `kvmem\bench\prefill\`；另有总结 `kvmem\bench\prefill\docs/research/NIGHT-SUMMARY.md`。
> 口径：1K/4K/16K 档，唯一 nonce 的英文填充 prompt，`max_tokens=1`、thinking off，服务端日志 `prompt N tokens = 0 reused + N read in X ms (Y tok/s)`；每档 2 次取中位（个别注明 1 次）。与 §0 的 prompt 文本不同，**不要跨表逐位比**。

| 变体（都含 `--prompt-batch 2048`） | 1K | 4K | 16K | 结论 |
|---|---:|---:|---:|---|
| 基线 PB2048（s00） | 512.6 | 822.4 | 919.3 | — |
| + `STRATA_SM75_PERF=1`（env） | 516.8 | 825.8 | 923.4 | 噪声（<+1%），无益 |
| + `--cpu-share 0.25` | 512.6 | 823.9 | 924.0 | 无增益 |
| + `--stage-next 1`（无 ring） | 516.3 | 799.3 | 896.2 | 更差 |
| + `--threads 16` | 504.0 | 821.0 | 899.2 | 更差（12 最优） |
| + `--stage-read-mib 4096` | 486.0 | 786.0 | 891.8 | 更差 + VRAM pressure guard |
| base exe + `STRATA_QUANT_IQ4XS_X4_V2=1` | – | 814.6 (1) | 914.7 (1) | 无增益 |
| PR#686 补丁 exe（p01） | 508.6 | 825.3 | 923.0 | 与 base 相同 |

- Round 1（同夜 03:00–03:15，见 NIGHT-SUMMARY）：PB1024 基线 561.2/783.0/885.0；PB2048 501.5/817.1/915.5；PB3072 453/776.8/894；PB4096 –/732.5/866.5；PB2048+ring 894.9(2K)/823.1/918.8；ring+next 776.4/811.2/921.3。**poly15 的 prefill 上限 ~920–924（16K），没到 1000。**
- 源码/env 核对：poly15 exe 有 `STRATA_SM75_PERF` 及子开关 `STRATA_SM75_IL/Q2_WARP/TC_SM75`；**没有** `STRATA_MTP_ROOM_MIN`、`STRATA_PREFILL_*`、`STRATA_SELECT_SIMT`、`STRATA_PA_V2T`、`STRATA_BF16_TC`（那是 Niko/poly.16 的；poly15 设了没用）。
- **唯一实测到 ≥1000 的 prefill：Niko Strata 8090**（`STRATA_BF16_TC=1` → 16K 1013；+ SELECT_SIMT/PA_V2T/CPU_SHARE_MAX=6144/NT=32/SM75_EXP=8 → 16K **1107.7**、4K 890.7、1K 894.4；needle 8/8；28 题 28/28；但 decode ~36 tok/s，PolyStrata ~83）。详见 `docs/research/STRATA-NIKO.md`。
- **质量门**（PB2048 + `--cache-bias`，28 题）：0.6 → **27/28**（逻辑 3/4）；0.7 → **25/28**；0.8 → **27/28**（逻辑 3/4）；生产 0.5 = 28/28。→ cache-bias 路线对「不掉智力」不成立，停止继续扫描。
- **PR#686 AVX2 prefetch**：源码打补丁重编 sm_75（82MB，sha F2346E…），同配置 A/B：prefill 与 base 相同；m400 9 次 mean 80.91 / median 81.51 vs base 12 次 mean 83.77 / median 84.64。首组 75.76 后复测 82.86、89.58（噪声大）→ 无 +3% 收益，**否决**；已把 exe 还原为原版 56F4…、源码补丁还原。
- 最终：生产未改；8083 loaded@05:08:00，preflight 15/15（5.4s）。
