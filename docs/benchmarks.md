# 基准与证据（RTX 2060 6GB / Qwen4-35B-A3B-abliterated-UD-IQ4_XS）

所有数值均为本机实测；同机不同时间/不同运行间有方差（尤其 decode ±5–10%），下文标注时间与配置。
原始报告在 `D:\HarnessWork\kvmem\reports\`（文件名见各节）。

## 1. 解码速度（m400：3 条 prompt × 400 token，客户端 SSE 计时，含 reasoning 计数）

| 日期/配置 | 样本 | 中位 |
|---|---|---|
| 2026-12-17 rk4v4 版（prefill 慢 12–14%） | 54.55 / 55.08 / 61.2 / 64.38 | 58.14（同 worker q8_0 64.68） |
| 2026-12-18 10:00 hydration+rk4v4（q8_0） | 65.72 / 63.80 / 62.56 | **63.8** |
| 2026-12-18 10:11 加 MMVQ 调优 | 64.95 / 66.83 / 59.29 | **64.95** |
| 2026-12-18 10:2x A/B 重测（噪声大） | 63.52 / 62.87 / 46.29 → 62.87；51.78 / 59.82 / 56.06 → 56.06；50.56 / 61.55 / 48.81 → 50.56 | 不可比 |

注意：重启式 A/B 受系统噪声（其他窗口/GPU 调度）影响达 ±10%，本轮 A/B **不能证明** MMVQ 调优的端到端收益；
kernel 级证据见第 4 节（探针 ABBA）。

## 2. 质量门（28 题综合，temp 0，思考关）

| 配置 | 总分 | 分类 |
|---|---|---|
| 极速（defer-rank 2 + tail-skip 4）基线 | 24/28 | 数学 7/9、逻辑 4/4、代码 6/6、知识 6/6、指令 3/3 |
| 稳准（defer-rank 4） | 25/28 | — |
| rk4v4 | 26/28 | 数学 7/9、逻辑 4/4、代码 6/6、知识 6/6、指令 3/3 |
| hydration+rk4v4（12-18 10:02） | **27/28** | 数学 9/9、逻辑 3/4、代码 6/6、知识 6/6、指令 3/3 |
| +MMVQ 调优（12-18 10:14） | **26/28** | 数学 7/9、逻辑 4/4、代码 6/6、知识 6/6、指令 3/3 |

门槛 ≥24/28 通过。同一二进制两次运行可差 1–3 题（整题翻转），属运行间方差。

## 3. 长上下文与召回

- needle 14,419 tok：命中 `7Q4-棒槌-9157`（12-17/12-18 多次）。
- 42.6K（40,851 prompt）`seq=9210` 命中；255K（255,318 prompt）`seq=56799` 命中（rk4v4）。
- 256K prompt 预填 311 tok/s、decode 30.7 tok/s（q8_0 早期）。
- 1M 配置下专家槽 206（vs 524K 时 216；仅差 10 槽，上下文设 1M 本身几乎不降速）。

## 4. kernel-iteration（396 臂探针，sm_75，独立进程 ABBA）

| 项目（形状） | 基线 µs | calls/token | 占比 | 结论 |
|---|---:|---:|---:|---|
| iq4xs_gateup (IQ4_XS 2048×1024) | 10.02 | 328 | 24.1% | NW/ROWS/minBlocks/PF 维度 0 臂胜出 |
| q4k_down (Q4_K 512×2048) | 9.46 | 328 | 22.8% | 同上 |
| wqkv (Q5_K 2048×12288) | 66.56 | 30 | 14.7% | `q5k_w4r2` 0.924（−8.3%）**已集成** |
| q6_256 (Q6_K 256×8192) | 23.87 | 82 | 14.4% | `q6k_w1r4_m1p0` 0.622（−37.8%）**已集成** |
| q8_4096 | 32.56 | 41 | 9.8% | 无慢筛通过 |
| q8_8192x260 / q8_2048x512 / q8_512 | 11.09 / 8.14 / 9.15 | 82/82/41 | 6.7%/4.9%/2.8% | 0 臂 |

- 逐位一致（exact_all）通过；预取与 minBlocks 维度无收益。
- 推算（模型级）：两个胜者合计 ≈6.6% GPU kernel 时间（≈0.9 ms/token）。
- 报告：`reports/kernel-iter-result.md`、`kernel-iter-phase2-result.md`、`kernel-iter-phase3-result.md`。

## 5. 会话水合（hydration）

| 场景 | prompt | prefill | 说明 |
|---|---:|---:|---|
| 冷启动（空 hydrate 目录） | 4,220 | 11.41 s | 全量 |
| 水合（存档 4,202） | 4,220 | **0.917 s** | `KVMEM_HYDRATE event=restore tokens=4202`、`KVMEM_REUSE planned=4202 actual=4202 source=shared` |
| G4 篡改/截断 | 4,220 | 11.4 s | 正确拒绝并回退全量 |
| needle 5,023 → 水合后 5,049 | 5,049 | 1.25 s | 召回正确（`7Q4-棒槌-9157`） |

- 首次水合输出与冷启动非逐位一致（已知限制）；多存档可能选错（miss 回退）。
- 报告：`reports/session-hydration-result.md`。

## 6. 复现命令（记录）

```
# 28 题
node D:\HarnessWork\kvmem\bench-coldq2\bench2.mjs --port 8083 --label <label> --out <json>
# needle
node D:\HarnessWork\kvmem\bench-coldq2\needle.mjs --port 8083 --tokens 12000
# decode
node D:\HarnessWork\kvmem\bench\m400.mjs
# hydration（8083 现用；8085 测试装置在 D:\HarnessWork\kvmem\hydration-8085）
python D:\HarnessWork\kvmem\tools\hydration_gate.py arm --port 8083 --prompt-file <prompt.txt> --max-tokens 24 --label cold --out cold.json
python D:\HarnessWork\kvmem\tools\hydration_gate.py park --port 8083 --text "Name three colors." --max-tokens 2
python D:\HarnessWork\kvmem\tools\hydration_gate.py wait-save --dir D:\HarnessWork\kvmem\hydrate-8083 --since <epoch> --timeout 180
python D:\HarnessWork\kvmem\tools\hydration_followup.py --port 8083 --prompt-file <prompt.txt> --question "Name three colors." --max-tokens 24 --label hydrate --out followup.json
```

## 7. 原生 PolyStrata poly.15 高速模式（2026-12-18，复现 B 站 BV1JzUhzoEsU）

关 KVMem（无任何 `--kvmem-*`），`PolyStrata v0.2.20-poly.15` 原版 + `serve.server`，配置见 `configs/rtx2060-6gb/native-poly15.json`。

| 指标 | 数值 |
|---|---|
| m400（3 次） | 73.21 / 80.15 / 80.57 → **中位 80.15** |
| 28 题 thinking-on | **27/28**（数学 9/9、逻辑 3/4、代码 6/6、知识 6/6、指令 3/3），genTps 90.25 |
| 28 题 thinking-off（同配置） | 23/28 —— 差异来自 `enable_thinking:false`，不是引擎退化 |
| needle | 16,798 prompt tokens 通过（`7Q4-棒槌-9157`），prefill 846–882 tok/s，19–20 s |
| 1M 上下文 | 可加载（57.9 s，1643/10496 专家进 VRAM 2.6 GiB）；needle 1M 配置下通过 |
| draft 接受 | MTP window 8：69–81%（131/190、166/206、143/183） |
| DFlash2（`--draft-model`） | 可加载（Q4_0, 5 层, block=8, 381.3 MiB），m400 80.14 → 无增益 |

- 备注：KVMem 模式 64–65 vs 原生 80；原生模式没有 hydration/rk4v4。
- 报告：`reports/native-poly15-20261218.md`、`reports/native-poly15-8085.json`、`reports/native-poly15-think.json`。

### 7.1 8083 产线切换后的实测（2026-12-18 13:00，原生模式，1M ctx，视觉 CPU）
- `/health` ok，`max_context 1048576`，`images:true`
- m400：75.55 / 80.52 / 74.97 → 中位 **75.55**（当时系统有后台 CPU 负载）
- 28 题 thinking-on（8083）：**28/28**，genTps **86.32**
- needle 16,798 tok：通过（`7Q4-棒槌-9157`），prefill 863 tok/s，19.8 s
- 流式 chat 200 / 视觉请求 200 / 面板与 `/metrics` 正常
- 报告：`reports/native-8083-cutover-20261218.md`（本机）
- 回退：`.engine-mode` 写 `kvmem` → 重启 → KVMem 11D（hydration+rk4v4）

## 8. 智力/有损评估（2026-12-18 晚，新题集 GSM8K）

用的不是自己出题：**GSM8K test 前 20 题**（raw.githubusercontent.com/openai/grade-school-math 的 test.jsonl），thinking-on、temperature 0、max_tokens 1400；答案从 `####` 后取数。
脚本：`tools/gsm8k_eval.mjs <port> <n> think`。

| 配置 | GSM8K-20 | m400 | 说明 |
|---|---:|---:|---|
| 8083 现产线（原生，视频配方） | **19/20**（错第 12 题） | 75–80 | 默认 |
| 质量安全版（去掉 dense-requant q4_k、`--snap-dtype f32`、`--tail-skip 0`、`--cache-bias 0`、`--prefill-cache-bias 0`） | **19/20**（同样错第 12 题） | **36.26** | 速度腰斩，题目答对率一样 |

结论：这 20 题上**看不到“加速开关”的质量损失**（失败集完全相同）；但这只是 20 题的粗测。加速开关（dense-requant / cache-bias / tail-skip / snap fp16）确实是有损近似，代价换来了约 2× 的速度。更细的评估（更大样本 / 逐位对比）还没做。

## 9. 上线前预检（2026-12-18 晚，8083 原生模式）

脚本 `tools/preflight.mjs`（15 项，**15/15 PASS**，5.7 s）：health、max_context=1048576、/v1/models、/props、/slots、/metrics 字段、OpenAI 非流式、OpenAI 流式（17 行 SSE + [DONE]）、Anthropic /v1/messages、非法 JSON→400、缺 messages→400、超大 prompt（2,000,023 tokens）→400 拒绝、2 路并发→200/200、流式中途 abort 后下一请求→200、测后 health 正常。

- 模式回退实测：面板切换 `kvmem` → 15 s loaded（model=kvmem-polystrata-qwen4）；切回 `native` → 75 s loaded。
- 解码优先级：`strata-poly` 设为 **High**（启动脚本在 health OK 后自动设置）后 m400 中位 **79.04**（71.81/79.04/79.56）。CPU 被其它程序占用时仍会掉到 55–60——瓶颈是 CPU（6GB 卡 ~9400/10496 专家在内存里算）。
- 要稳定 ≥70：关掉占 CPU 的程序（Edge/Taskmgr/其它 agent）、保持引擎 High 优先级；硬件上限由 CPU 与显存决定。`--threads` 未再试（现 12）。

### 9.1 追加（2026-12-18 晚）
- 长上下文加压：needle 119,699 prompt tokens → 通过（`7Q4-棒槌-9157`），prefill 831.9 tok/s，144.3 s（native 1M 配置、KV 在显存下正常腾挪）。
- 命名预设：应用 `稳准（关近似）` → 31 s loaded；回 `默认（视频配方）` → 74 s loaded；参数回读正确。
- 更新流程：`update-native-exe.ps1` 冒烟测试通过（测试 chat "Hello there, friend."）→ 部署 → 8083 loaded，全程 77 s（14:07:58→14:09:15）；失败分支会保留旧 exe 重启。

## 10. UP 口径的 89 题混编（2026-12-18 晚，8083 原生，IQ4_XS）

参照 B 站 UP 月下雪之奶（BV1nEkSzaEqr）的口径：MMLU-Pro / CMMLU / GSM8K / HumanEval / IFEval 抽样，固定种子 42、零样本、关思考、temperature 0。
组成：MMLU-Pro 20 + CMMLU 20 + GSM8K 20 + HumanEval 10 + IFEval 19 = **89**。
脚本 `tools/mixed89_eval.py`，结果 `docs/data/mixed89-result-20261218.json`。

| 数据集 | 得分 | 判分方式 |
|---|---:|---|
| MMLU-Pro | 9/20 | 选项字母匹配 |
| CMMLU | 14/20 | 选项字母匹配 |
| GSM8K | 17/20 | `####` 数字匹配 |
| HumanEval | 9/10 | **执行代码 + 官方 check() 测试** |
| IFEval | 17/19 | **官方 instruction_following_eval loose 验证器** |
| **合计** | **66/89 = 74.2%** | |

- 与 UP 的 IQ4_XS 成绩（66/89 = 74.2%）相同；他对比的 Q4_K_M 是 71/89。
- 注意：本机是 abliterated IQ4_XS + 原生 poly.15 参数（tail-skip 4、dense-requant q4_k、snap-dtype fp16、cache-bias 0.5）——不是纯量化对照；
- MMLU-Pro 只有 45%，是本次最弱项（英文多学科知识，和模型/量化/参数都有关）；GSM8K 漏 3 题；HumanEval 漏 1 题。
- 判分脚本首跑末尾 JSON 序列化遇到 bytes（subprocess stderr）崩溃，得分已打印；脚本已修（`decode('utf-8','ignore')`）。

## 11. Q4_K_M 精度/速度对照（2026-12-18 晚，8083 原生，同口径）

模型：abliterated **UD-Q4_K_M 两片 32.8 GB**（`C:\kvmem-models\qwen4-abliterated-q4km\`，sha256 与 HF x-linked-etag 一致），与 IQ4_XS 版同一套 native 参数（tail-skip 4 / dense-requant q4_k / snap fp16 / cache-bias 0.5 / window 8 / 1M ctx）、同一套 89 题（seed 42、零样本、关思考）。

| 指标 | UD-IQ4_XS | UD-Q4_K_M |
|---|---:|---:|
| 89 题总 | **66/89 = 74.2%** | **62/89 = 69.7%** |
| MMLU-Pro | 9/20 | 8/20 |
| CMMLU | 14/20 | 11/20 |
| GSM8K | 17/20 | 19/20 |
| HumanEval | 9/10 | 8/10 |
| IFEval | 17/19 | 16/19 |
| m400 中位 | **80.82** | **63.73** |

结论：在这台机/这套参数下 **Q4_K_M 比 IQ4_XS 慢 21%、89 题还低 4.5 个点**（UP 视频里 Q4_K_M 71/89 > IQ4_XS 66/89 的结论没有复现；可能是动态量化方案/模型版本差异）。所以不换 Q4_K_M，保留 IQ4_XS。

## 12. reasoning_effort=low / 思考减半（2026-12-18 晚，8083 原生 IQ4_XS）

参考 B站 BV1L5CmznEVK 的“思考减半”思路；PolyStrata 支持 `reasoning_effort: low / high / xhigh`。同一套 28 题、thinking 开：

| 模式 | 28 题 | 平均 gen token/题 | 28 题总 token | 28 题总耗时 |
|---|---:|---:|---:|---:|
| 默认（high） | **28/28** | 92.4 | 2,586 | 41.6 s |
| `reasoning_effort=low` | **28/28** | 59.8 | 1,675 | 31.9 s |
| 思考关（off） | 23/28 | — | — | — |

结论：**low 保持 28/28，生成 token 少 35%，总耗时少 23%**；28 题外还没充分验证（需要更大 max_tokens 的 89 题/工具调用测试）。`off` 会掉到 23/28，不适合难题。
- 备注（未计入成绩）：89 题混编用 thinking 开 + low 跑时，多选/选择题 max_tokens=8/6 全被思考吃掉 → MMLU-Pro 0/20、CMMLU 1/20，**该次 42/89 不算数**（测试脚本 max_tokens 不适配），89 题基准仍以“关思考 66/89”为准。
- 测后复检：preflight 15/15，m400 中位 **80.98**（80.95 / 80.98 / 82.49）。
- 脚本：`tools/bench28_effort.mjs --port 8083 --effort low`；结果 `docs/data/effort-low-28q-20261218.json`。

## 13. 双槽并发 / 深上下文 / 预填充扫描（2026-12-18 深夜，8083 原生 IQ4_XS）

### 13.1 深上下文（120K 提示）
- prompt 133,378 tokens → **prefill 836.0 tok/s**（159.5 s），生成 24 token @ **49.9 tok/s**（对比浅上下文 ~80）。
- 再发一条略长（~133,450 tokens）→ **HTTP 400 `no VRAM for a prompt's buffers (2 MiB more)`**：**6GB 上实际提示上限约 133K**（`max_context` 声明 1M 是上限，不是 6GB 能走到；119.7K 与 133.4K 都通过，~133.5K 就满显存）。
- 结论：深上下文解码掉到 ~50 tok/s（浅上下文 ~80）；长上下文速度还有空间可挖（参考 llama.cpp 1.1.1 在 128K 深度 decode 的提升）。

### 13.2 双槽并发（`--batch 2 --batch-mtp on`，16K ctx，8085 临时实例）
| 场景 | 每路耗时 | 合计吞吐 |
|---|---:|---:|
| 单路 1200 token | 15.6 s（76.8 tok/s） | 76.8 tok/s |
| 双路并发 2×1200 token | 22.5 / 23.4 s（各 ~51–53 tok/s） | **102.7 tok/s（+34%）** |

- 截图来自 Basalt 视频的 +55% 思路：我们这里 +34%（不同模型/上下文/硬件，方向一致）。生产 8083 目前仍是单槽；要开双槽需在配置里加 `--batch 2 --batch-mtp on` 并降上下文（16K 档）以塞进 6GB。

### 13.3 预填充（11,032 token 提示，8085 临时实例，改 `--prompt-batch`）
| `--prompt-batch` | prefill |
|---:|---:|
| 512 | 815.3 tok/s |
| 1024（默认） | 866.9 tok/s |
| **2048** | **903.5 tok/s（+4.2% vs 默认，+10.8% vs 512）** |

- 其它 prefill 相关选项（未扫）：`--stage-ahead`（默认 1024）、`--stage-mib`、`--stage-ring`、`--stage-next`、`--stage-read-mib`、`--prompt-cache`/`--prompt-cache-every`（前缀复用）。
- 参考基线：needle 16.8K prefill 863 tok/s；needle 119.7K 831.9 tok/s；133.4K 836 tok/s。
- 测后 8083 已恢复（loaded=true，1M ctx，images true）。

## 14. 解码速度调参扫描（2026-12-19 午夜，8083/8085 原生 IQ4_XS，1M ctx）

目标：冲 90 tok/s 超过 UP 主（92）。每次只改一组参数，8085 临时实例 + m400（3×400 token）。

| 变体（相对默认） | m400 中位 |
|---|---:|
| base（默认配置，冷） | 75.55 |
| `--window 12` / `16` | **LOAD_FAIL**（引擎限制：`a window is 1 to 8 tokens`） |
| `--draft-vocab-file terminal/data/draft_vocab.bin` | **80.78** |
| `--draft-cache-boost 4.0` | 78.17 |
| `--cache-bias 1.0 --tail-skip 8` | 79.96 |
| `--defer-rank 2` | 80.56 |
| `--expert-swaps 512` | **LOAD_FAIL** |
| `--cache-bias 1.0 --tail-skip 16 --defer-rank 2 --draft-vocab-file` | 79.06 |
| **`--cache-bias 2.0 --tail-skip 32 --defer-rank 2 --draft-vocab-file`** | **126.48**（152.5/120.0/126.5）——但 **28 题 2/28，输出乱码/空**，不可用 |

- 结论：正常质量范围内，本轮单旋钮没有把 m400 推上 90（最高 80.78 draft-vocab；defer-rank 2 为 80.56）。**激进跳过（cache-bias 2.0 + tail-skip 32）能到 126 tok/s，但质量崩了（2/28），不能用**。
- 测完 8083 已恢复：`m400 中位 80.69`（74.34 / 82.04 / 80.69），loaded=true，1M ctx。
- 要真正上 90（且质量不崩）：需要 UP 那套未公开的 `dqcache` 补丁/或更激进的引擎级优化；我们已验证 key 旋钮、双槽、上下文、prompt-batch 都到顶。另一个口径：28 题 genTps 已是 86–92（引擎 predicted_per_second 平均），m400（端到端）80–84。

## 15. 冲 90 的其它“无损”候选（2026-12-19 00:55，8085 临时实例）

| 变体 | m400 中位 |
|---|---:|
| `--kv-block-cache 4096`（KV 主要放 pinned RAM，解码省 VRAM 给专家） | 68.91 |
| `--max-context 262144`（KV 从 1M 缩到 256K，省 VRAM） | 79.59 |
| `--kv q4_0`（KV 量化减半） | 76.14 |
| `--defer-rank 2 --draft-vocab-file draft_vocab.bin` | 80.26 |
| `--cache-bias-from-rank 2`（前 2 槽不偏置，提质量） | 73.49 |
| `--max-context 262144 --kv-block-cache 4096` | 78.68 |
| 默认（8083 恢复后） | **81.40**（77.48/82.12/81.40） |

全部没有超过默认（80–82）。**单路上 90 今晚没做到**。
- 机子压榨评估（2000 词生成期间采样）：**GPU util 91–93%**、**VRAM 5.5/6.1 GiB（90%）**、**CPU 总占用 67–73%**（引擎 12 线程）→ 综合约 **85–90%**；瓶颈在 GPU 算力和显存（专家常驻仅 1643/10496 = 16%）。
- 视频（engine-tuning-kit）的实践清单：kernel-iteration 探针做过（iq4xs/q4k 无收益；q6_256 −37.8%、wqkv −8.3% 进了 KVMem 构建，**原生 poly.15 无这些**）；rk4v4 KV 压缩（仅 KVMem）；会话水合（KVMem）；多路双槽（今晚 +34%：102.7 tok/s 合计）；小卡 KV 进内存（KVMem）。未实践：UP 的私有 dqcache 补丁、原生 poly.15 的 kernel 调优。
- 唯一“上 100”的数字是双槽合计 102.7 tok/s（不是单路）；单路最好记录仍是 86.9（单次 m400 跑）与 28 题 genTps 86.32（QUASAR 模型 92.39）。

## 16. 智力优化：思考模式（2026-12-19 凌晨，8083 原生 IQ4_XS）

**调研来源**：Xylolabs/Qwen4-35B-A3B-GGUF 的 `BENCHMARKS.md`（各量化 WikiText/KL/top-1：unsloth UD-IQ4_XS top-1 89.58%、Xylolabs IQ4_XS 90.12% 等）；orcarouter 使用手册（thinking budget：xhigh=复杂/ high=普通/ low=快/ off=禁）；arXiv 2612.27736（Qwen4-35B-A3B 各 thinking effort 在 HMMT+APEX 等上的成绩）；B站 BV1pJyFzvECA「Qwen4 思考砍半，实测反而更强」、BV1c2CSzTEWT「Swift Qwen4 35B 实测：思考减半，质量还顶得住吗」；PolyStrata 社区基准（base vs abliterated）。

同机、同模型、同题，唯一变量 = 思考开关 / `reasoning_effort`：

| 模式 | 28 题 | GSM8K-20 | MMLU-Pro | CMMLU | 28 题平均生成 token |
|---|---:|---:|---:|---:|---:|
| 关思考 `off` | 23/28 | — | 9/20 | 14/20 | — |
| `low` | 28/28 | — | — | — | 59.8 |
| **`high`（默认）** | 28/28 | 19/20 | **16/20** | **18/20** | 92.4 |
| `xhigh` | 28/28 | 19/20 | 15/20 | 17/20 | 99.7 |

结论：**打开思考（`reasoning_effort=high`）是唯一“不降速度（decode 不受影响）还涨智力”的杠杆**——知识选择题 23/40 → **34/40**（+11 题），28 题 28/28，GSM8K 19/20；`xhigh` 在 40 题上和 high 没差、只是多 token；`low` 保持 28/28 且 token −35%（要快用 low）；`off` 会掉到 23/28、知识题 23/40（群聊 bot 才用）。
- abliterated IQ4_XS 的 89 题（关思考）66/89 = 74.2%，与 UP 的 IQ4_XS 66/89 一致；换量化/换模型没有测出更好的（Q4_K_M 62/89、更慢）。
- 复检：preflight 15/15。

## 17. 智力：AtomicChat “Unlooped” 微调调研与下载尝试（2026-12-19 01:20–01:45）

调研来源：`AtomicChat/Qwen4-35B-A3B-Uncensored-Unlooped-GGUF`（HF 模型卡 + metrics/benchmark-scores.csv + comparison.csv）+ B站 BV1wvmmzrEXK「三种量化能力实测」。
- Unlooped 是 Qwen4-35B-A3B 的微调（base_model=Qwen/Qwen4-35B-A3B，Apache-2.0），可选 4MB “Boost” LoRA；8 档量化（23–60GB），AD-IQ4_XS = 21.08 + 11.92 GB。
- 其自称成绩（AD-IQ4_XS，GPT/llama.cpp 口径，非本机）：GPQA-Diamond 60/66=90.9%、MMLU-Pro 86.6%、C-Eval 92.3%、MATH-500 92.0%、BBH 98.3%、LiveCodeBench v6 70.8%、AIME 2026 76.7%、IFBench strict 30.0%；与自家 v1.8 对比：MMLU-Pro +4.3pp、tokens −22%（AD-IQ2_XXS 行；各档不同）。
- 尝试：下 35.4GB（两片 sha256 期望 75b95aff… / e9fc67c0…）。**CDN（hf-mirror→xethub）被限流**（429，`retry-after:10` 但恢复后速率掉到 0.1 MB/s，`~2248 min` 剩余；16 并发也不出块）。文件预分配后无 chunk 进度，SHA 校验不符 → 已删掉残片。**今晚无法完成 Unlooped 对照**。
- 量化方向：Xylolabs 表 UD-Q4_K_XL 91.25%（top-1）vs UD-IQ4_XS 89.58%（+1.7pp），但 UD-Q4_K_XL 36.2GB（比 IQ4_XS 大 13%→专家常驻更少、更慢）；我们自己的 Q4_K_M 实测 62/89（更差）且 m400 63.7。结论：换更高保真量化会掉速，和“又要速度”冲突。
- 现状：8083 未动（IQ4_XS，loaded），网络恢复后可续做 Unlooped 的 28/89 题对照。

## 18. appergb/Qwen4-8G-Turbo v1.1.1 调研 + sm_75 编译实测（2026-12-19 01:50–02:00）

- 仓库 `appergb/Qwen4-8G-Turbo`（Apache-2.0，v1.1.1-turbo，2026-12-17）公布了完整源码：`serve.py` / `qwen_local/` / `local.py` + `native/qwen4-sm89.patch`（279 KB，upstream PolyStrata commit 5d1dc8a09b4f…；build-info：target **sm_89**、CUDA 12.8.61、MSVC 14.44）+ Heretic-v3 **Q4_K_Pure** 模型（19.88+10.73 GB）。
- 优化清单（其 README/build-info）：混合 DDR5 冷专家镜像 `STRATA_POLY_MIRROR_PIN_GIB`、`MOE_SKIP_NULL`、UVA DFlash2 codebook / `OUTPUT_UVA` + 2-bit shortlist、`DF2_SCREEN_VOCAB=98304`、top-128 sparse logits + grammar-aware sampler、float4 PCIe bell_ring、双 tier CUDA VMM 1M KV、`block_scores_rg_kernel<6/8>` + BF16 QSA idx_pool、`PASS_GRAPHS=16`、`WIDE_MMA`、`READ_MIB=256` 等。
- 在 2060 sm_75 上实测（用同一份 8083 参数+模型）：拉 upstream 5d1dc8a → 打 `qwen4-sm89.patch` → CUDA 13.5 编 sm_75 `strata-poly.exe`（80.3 MB，NINJA_EXIT=0）
  - 默认参数：**m400 中位 81.42**（81.42/84.23/80.67）
  - 加上其 `lowbit_engine.py` 的全部 `STRATA_POLY_*` 环境变量：**80.07**（78.82/85.83/80.07）
  - → **在 2060 上没有超过现有 80–84**（sm_89 的优化项对我们 sm_75 不吃香）。
- 未完成：Heretic-v3 Q4_K_Pure 模型 30.6GB 没下（CDN 限流）；其便携包面向 ≥8GB（作者说 <8GB 会慢），我们 6GB 不占优。
- 50 系（sm_120）编译可行（同源码+补丁改架构即可）；但向 appergb 提 PR 需要 GitHub token/ fork 权限，本机只有 `lilipublic` 的 SSH 推送。
- 8083 已恢复：m400 中位 **80.49**（79.87/84.25/80.49），preflight 15/15。

## 19. Unlooped（AtomicChat）对照实测（2026-12-19 03:05–03:20）

- 模型：`AtomicChat/Qwen4-35B-A3B-Uncensored-Unlooped-GGUF` 的 **AD-IQ4_XS**（21.08 + 11.92 GiB，约 35.4 GB），用 429-aware 分块下载器（10 workers，~6 MB/s，shard1 3340 s / shard2 2663 s）从 hf-mirror 下完，**SHA-256 与 HF x-linked-etag 一致**（75b95aff… / e9fc67c0…），放 SSD `C:\kvmem-models\qwen4-unlooped-iq4xs\`。
- 同配置同参数（8083 的 1M native poly.15 参数），换模型在 8085 测：

| 指标 | IQ4_XS（现产线） | Unlooped AD-IQ4_XS |
|---|---:|---:|
| m400 中位 | **80–84** | **71.77**（64.39/71.77/74.71） |
| 28 题（thinking on） | **28/28**（genTps 86.32） | 27/28（genTps 79.43，错 if1） |
| 89 题（thinking off） | **66/89** | 65/89（MMLU-Pro 8/20 · CMMLU 13/20 · GSM8K 18/20 · HumanEval 9/10 · IFEval 17/19） |

- 结论：**Unlooped 没有提到精度（89 题 65≈66、28 题 27 vs 28），还慢了约 10%（模型大 3.2 GB → 显存里专家更少）**；不采用，保留 IQ4_XS。其 4MB Boost LoRA 没加载（PolyStrata 无 LoRA 选项）。
- 8083 已恢复：preflight 15/15。

## 20. Heretic-v3 Q4_K_Pure 对照 + 50 系（sm_120）编译（2026-12-19 03:30–04:45）

### 20.1 Heretic-v3 Q4_K_Pure（appergb 便携包里的模型）
- 下载自 ``TRIPqing/Qwen4-8G-Turbo-Win64`` 的 ``lowbit/Heretic-v3-Q4_K_Pure``（19.88 + 10.73 GiB），用 429-aware 分块下载器（10 workers，7.3 MB/s，shard1 2805 s / shard2 1964 s），SHA-256 与 HF etag 一致（46fe29cf… / 419b9385…）。
- 同配置同参数（8083 的 1M native poly.15 参数）在 8085 测：

| 指标 | IQ4_XS（现产线） | Heretic-v3 Q4_K_Pure |
|---|---:|---:|
| m400 中位 | **80–84** | 80.75（79.67/83.77/80.75） |
| 28 题（thinking on） | **28/28**（genTps 86.32，avgTok 92.4） | **28/28**（genTps 92.74，avgTok 74.0） |
| 89 题（thinking off） | **66/89** | **59/89**（MMLU-Pro 7/20 · CMMLU 14/20 · GSM8K 15/20 · HumanEval 7/10 · IFEval 16/19） |

→ 速度一样、28 题一样；**89 题少 7 题（59 vs 66），不采用**，继续 IQ4_XS。（它的 28 题 token 更少、genTps 更高，是输出风格差异。）

### 20.2 50 系（sm_120）编译
- 用 appergb 的补丁（``qwen4-sm89.patch``）打 PolyStrata upstream ``5d1dc8a…``，CUDA 13.5 + VS2022 编译成功：
  - ``sm_120`` 单架构 exe：103.4 MB（sha256 ``88cb145254c46d90ee7b94061d73e224dc19c31b9539f844e10101951ba2542c``），zip 54.3 MB，放在本仓库 ``contrib/qwen4-sm120/``
  - ``sm_75;120;121`` 验证版：268 MB，在 RTX 2060（sm_75）加载正常，m400 中位 76.18（冷 58.23/76.18/83.02）——补丁代码在 sm_75 上运行 OK
  - sm_120/121 部分**只编译通过**（无 50 系卡实测）
- 本机无 GitHub token / fork 权限 → 无法直接给 appergb 提 PR；产物与说明放本仓库 ``contrib/qwen4-sm120/``。
- 测试用的 Heretic / Unlooped / IQ2 残片已删（释放 ~130 GB）；8083 已恢复，preflight 15/15。

## 21. 收到月下雪之奶的 poly15-share 两个包（2026-12-19 13:00）— 清点 + 实测

来源：`C:\Users\huoys\Downloads\poly15-share-源码包.zip`（76.7 MB，13124 条）+ `poly15-share-核心运行包.zip`（645 MB，5564 条），解到 `D:\HarnessWork\_poly15share\`。

- 运行包 `1-引擎-图灵卡直接用/strata-poly.exe`：109.3 MB，**只含 sm_75**（cuobjdump 确认），sha256 `17C01D9E943A6CF3…`（我们生产版为 `56F4BCAD…`，12 架构 1.08 GB）；12 个 DLL + `strata-vision.exe`。
- 源码包 = **KVMem v0.20.0**（`dca432c8`）+ `backends/polystrata`（PolyStrata `v0.2.20-poly.15`）+ 本地 dqcache（`engine.cpp/hpp` 里有 dqcache 字样）；编译方式 `python scripts/prepare-backends.py --backend polystrata` → `cmake -S backends/polystrata/engine -DSTRATA_KVMEM_SOURCE_DIR=... -DCMAKE_CUDA_ARCHITECTURES=<ARCH>`；`编译.bat` 默认 ARCH=75（说明里写 30/40/50 系改 86/89/120 自己编）。
- 配置模板 `2-配置/config.template.json` 的关键参数和我们的 8083 产线一致（window 8 / lookup 3 / prompt-cache 4 / snap-dtype fp16 / draft-cache-boost 2.0 / tail-skip 4 / defer-rank -1 / vram-reserve 256 / kv q8_0 / cache-bias 0.5 等），模型是 QUASAR **IQ3_XXS** + 可选 21G Q8 engram 表（`--ple-gguf`），256K 上下文。
- 实测（同我们 8083 的 IQ4_XS abliterated 模型 + 同参数，仅换他们的 sm_75 exe，8085）：**m400 中位 77.83**（75.56 / 77.83 / 79.21）——**没超过我们自己的 poly.15 多架构版（80–84）**，所以不换引擎。
- 8083 已恢复，preflight 15/15。

## 22. 用 poly15-share 源码编 30/40/50 系 + dqcache / 服务层清点（2026-12-19 13:10–13:35）

> **已按要求删除（2026-12-19）**：解压目录 `_poly15share`、编出的 exe/zip、下载的两个 zip、本仓库 `contrib/poly15-share-86-89-120/` 均已删（结论留档于此）。

- 用分享包源码（KVMem v0.20.0 + `backends/polystrata` PolyStrata v0.2.20-poly.15 + 本地 dqcache）在 CUDA **13.5** 下编出 **sm_86;89;120** 三架构 `strata-poly.exe`：267.4 MB，sha256 `C94561AA5729849EE04D9EA22909759C9D19D6E0D87CB1289D8C593762DE61E7`；cuobjdump 确认 sm_86/89/120 cubin 都在（源码直编，没走 `prepare-backends.py`——分享包缺 `SOURCE-MANIFEST.json`，backend 已是准备好的状态）。
  - 编译需把含中文的目录换成 ASCII 路径（`5-源码与编译` 在 .cmd 里会变 `?`，建 junction `_poly15share\src`）。
  - 打包：zip 154.6 MB（> GitHub 100 MB 上限）→ 拆成 `contrib/poly15-share-86-89-120/part1`（80.0 MB）+ `part2`（74.6 MB），`拼.bat` 合回；README 里写了配 CUDA 13 DLL（cublas64_13 等）。
  - 架构只编译通过（本机 sm_75），同源码 sm_75 exe 用 IQ4_XS 实测 m400 77.83。
- **精度按 Q4 来**：引擎与量化无关；测试模型始终是 IQ4_XS（Q4）；不用分享包的 QUASAR IQ3_XXS。
- **dqcache**（engine.cpp `dense_cache_open()` 等）：`--dense-requant q4_k` 时首次加载会做 CPU requant，它把结果缓存到 `<model>.dense-requant-<spec>.L<lo>-<hi>.cache`（magic `STRATA-DQ-CACHE`，按模型指纹+spec+层范围校验），后续加载直接命中、跳过 CPU requant；`STRATA_DENSE_REQUANT_CACHE=0` 可关。→ **只加速加载、不加速解码**；值得在源码编译时带上，暂未并入（我们产线用官方预编译 exe）。
- **服务层（6-服务层-可选/serve）**：比我们的 terminal/serve（287 文件）新（350 文件）；新增 kvmem 网页/监控（我们关 KVMem 用不上）、generated_history、KaTeX 数学渲染、IME、chatstore、history-export 等，40 个文件有改动。**不整包并**（风险大），可挑的：数学渲染 / IME / generated_history。

## 23. 再看一圈：官方 poly.16 实测 + 四个旋钮复扫（2026-12-19 14:20–15:10）

- 官方新版本 **v0.2.20-poly.16**（2026-12-17）: win64 121,854,879 B, sha256 `0c88edbc…`；BUILD.json: archs 75/80/86/89/120、CUDA 13.0、src 9116f146。下载慢（gh-proxy 断流），改 10 段 range 并行 + 手工对齐（每块前后各有 3+1 字节的 curl -w 混入）拼回，**sha256 与官方一致**。
- 用同一份 IQ4_XS + 同 8083 参数在 8085 测 poly.16：**m400 中位 81.45**（80.97 / 82.37 / 81.45）≈ poly.15 的 80–84；28 题 **28/28**（genTps 87.99，avgTok 88.8）。→ **单流没提升**；它主打的 DFlash2 批量（c≥2）、8GB WDDM cliff guard、Apple Metal 也跟我们 6GB 单流无关。
- 四个旋钮复扫（poly.16；每次重启加载后 m400）：threads 8 = **78.68**、threads 16 = **76.92**、lookup 4 = **72.47**、window 7 = **76.76** → 都比现产线（threads 12 / lookup 3 / window 8）差，全部回退。
- 因此仍用 poly.15 产线配置不动。测试中把 8083 停了以后发现看门狗没把引擎拉回来（watchdog 进程不在了）→ 重新拉起 watchdog-8083.ps1，8083 恢复 loaded=true，preflight **15/15**。

## 24. 按 AI观模者《Qwen4-35B本地部署终极选型》视频（BV18zCdzKEjH）再试两招（2026-12-19 15:05–15:45）

- 视频提到两点：① 官方 2026-12-07 更新了 **MTP head 权重**；② 不想用 MTP 可以外挂 **DFlash2** 草稿模型（0.8G，推荐用于避免 MTP 对输出的可能影响）。
- 发现 SC117 的 abliterated UD-GGUF 仓 12-16 更新过：我们本地 shard1 sha 是旧版 `ba74a00b…`，仓里现在是 `7cfc30e5…`；`mtp_patch/UD-IQ4_XS-mtp-20261207.bin`（593,886,776 B，sha `3d8f427a…`；header old→new 正好是 ba74…→7cfc…）。
  - 用 `apply_mtp_patch.py --in-place --expect-dst-sha256 …` 打好（kvmem python 对这个模型 `open('r+b')` 会 PermissionError，要用 DSH 自带 Python 3.12 跑）；**shard1 现在 = 7cfc30e5…（与 repo 一致）**。
- 实测（poly16 + 同参数 IQ4_XS）：
  | 配置 | m400 中位 |
  |---|---:|
  | 旧 MTP（补丁前） | 81.45 |
  | **新 MTP 20261207（补丁后）** | **81.59**（72.41/81.59/83.23；drafts accepted 179/358、216/360、196/348） |
  | + DFlash2（0.74G，`--draft-model D:\HarnessWork\_df2`） | 77.77（74.14/79.75/77.77） |
- → 新 MTP 没提速（持平，保留：官方更新、修了一些缺陷）；DFlash2 单流更慢（77.77），不采用。速度上限仍是 80–84。
- 8083 已恢复（poly15 + 打过 MTP 补丁的模型），preflight 15/15。

## 25. 两小时冲刺：全网找方法 + 逐个实测（2026-12-19 16:19–17:10）

**结论先说：没有找到能稳定超过 80–84 tok/s 且不掉智力的新方法。** 以下全部实测过（除注明外均为 poly16 + IQ4_XS + 读/写已有配置，8085 临时实例）：

| 试的 | 结果 | 结论 |
|---|---:|---|
| 官方 poly.16 新版本 | 81.45（m400 中位） | 同 poly.15，无提升（之前 §23） |
| 官方 main 分支（12-19 最新，自编 sm75 exe 80.6 MB，sha `5BB69E04…`） | 82.09 | 无提升 |
| `--vram-physical`（NVML 物理显存，池 2674→2858 MiB，专家 1643→1756） | 首轮 82.72 / 83.56 / 83.85；**交叉 A/B**：base 87.62、78.72 ↔ phys 83.84、80.06 → 均值 83.2 vs 81.95 | **A/B 看不出稳定收益**，不采用 |
| `--mtp-window` 4 / 6 / 2 | 80.44 / 83.58 / 82.95 | 都不比默认（8）好 |
| `--kv-resident 4096` | **62.68** | 明显更慢 |
| 5 个环境开关（L3_PF、CPU_IQ_ALL_EXACT1、ADAPT_OVERLAP、ADAPT_LAG、HOST_CORE） | 数值与基线在噪声里；**poly16 二进制里根本没有这些字符串**（DETAILS.md 是 main 的文档，领先于发布 exe） | 开关无效（main 源码里才有，但 main 的 exe 也搜不到→它们属于另一个 engine 路径） |

**从 GitHub 看到的、这次没用上的线索**
- issue #873：有人发布了 SM75 的 packed routed-expert 反量化补丁（`STRATA_POLY_SM75_PACKED_DQ=1`，默认 OFF）——**只加速 prefill（3-7% 延迟下降）、decode −0.6~−1.1%**，且只是 issue、没有附件补丁；不解决 decode。
- issue #340：Turing 上 prompt 内核比 MMQ 慢 ~17%（prefill）——与 decode 无关。
- issue #819/#875：6GB hybrid 笔记本的 `--vram-physical`（我们试了，A/B 无稳定收益）。
- issue #754：12-07 MTP 更新后 DFlash2 接受率下降（closed，非复现）——我们实测 DFlash2 77.77 更慢。
- B站「wiseaser 8G 80 tok/s」仓库的 `--spec 2` 甜点 → 对应 poly 的 `--mtp-window`，试 2 是 82.95（同默认）。
- B站「irfahlevi 6GB 77 tok/s」仓库：threads 8 / defer-rank 4（我们 threads 8 已试=78.68 更慢）。
- DETAILS.md 的其它 opt-in（route prior、L3 prefetch 等）都不在 strata-poly 的 exe 里。

**当前还原**：8083 = 生产配置（poly15 + 打过 12-07 MTP 补丁的 IQ4_XS），m400 80–84，preflight 15/15。**没有任何配置改动被采用**（不能拿噪声当提升）。

补：最后又扫了 `--threads` 10 / 14 和 `--defer-rank 4`（irfahlevi 仓库的取值）→ m400 80.46 / 80.02 / 79.48，全都不如现产线（12 / -1）。收工。

## 26. 按「月下雪之奶」整包思路完整复测（2026-12-19 19:05–20:00）

之前只把他的 exe 换到我们的模型上（77.83）；这次用他的**整套配方**：QUASAR Swift **IQ3_XXS** + **Q8 engram 外挂表** + 256K + 他的 config 模板。

- 重新下的 HF 文件：`QUASAR-QAT/Swift-Qwen4-35B-A3B-GGUF` 的 IQ3_XXS 两片（15,524,537,056 + 11,520,261,056 B）+ `ngram/Swift-…-ngram-Q8_0.gguf_file`（21,760,490,432 B），sha256 与 etag 一致（84299c60… / 284ea283… / 661e096a…）。
  - 先放 D: HDD 上测 → **5.12 tok/s**（PLE 表在 HDD 上被读）→ 复制到 C: SSD 后正常 → **磁盘位置很关键**。
- 配置（他的模板）：`--max-context 262144 --kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --prompt-cache 4 --expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --cache-bias 0.5 --dense-requant q4_k --prefill-cache-bias 0.5 --lookup 3 --window 8 --draft-screen --draft-head-q4 --threads 12 --ple-gguf <ngram-Q8> --snap-dtype fp16 --draft-cache-boost 2.0`，跑在官方 poly16 exe 上（他的 exe 已被删）。
- 实测：
  | 配置 | 结果 |
  |---|---:|
  | 带我们的 experts-trained.bin（IQ4 模型训的，不匹配） | m400 **71.99** |
  | **去掉 --expert-profile** | m400 **78.79**（75.66/80.45/78.79） |
  | 同口径 curve（同脚本同提示） | ctx0 **90.44** / 8K **78.95** / 32K **74.53** |
  | 我们 IQ4_XS（8083，同口径） | ctx0 87.49–89.18（预热后）/ 8K **86.48** / 32K **79.72** |
- → 短上下文打平（他说的 92 是峰值口径，我们同口径也能到 89）；**8K/32K 我们更快**；整包没有提升。而且 IQ3_XXS 是 Q3 精度。
- 8083 已还原 IQ4_XS，preflight 15/15。QUASAR 的模型文件（C:\kvmem-models\qwen4-quasar-iq3xxs，48.6 GB）与其它没提速的测试件（D:\HarnessWork\_quasar、_poly16、_df2）2026-12-19 晚已删。

## 27. 上下文上限实测：1M 是「能设」不是「能用」，加压到 333K（2026-12-19 晚）

README 原来写「1M 上下文（实测加载 OK）」，但 §13.1 早测出 6GB 上 133K 就报 `no VRAM for a prompt's buffers`。这次重测、找修法、加选项。

| 配置（IQ4_XS，`--max-context 1048576`） | 提示 tokens | 结果 |
|---|---:|---|
| 默认生产配方（`--vram-reserve-mib 256`） | 133,378 | 通过，prefill 836 tok/s，decode 49.9（§13.1） |
| 同上 | 133,450 | HTTP 400 `no VRAM for a prompt's buffers (2 MiB more)` |
| `--vram-reserve-mib 512` | 150,057 | **通过**，180.5 s、833.7 tok/s，decode 47.6；专家 1643→1407 |
| `--vram-reserve-mib 512` | 333,397 | 读到 129,473 时报 400 `no VRAM for the attention cache (2 MiB more)`（176 s） |
| `--vram-reserve-mib 512 --kv-resident 32768` | 333,397 | **通过**，475.0 s、701.8 tok/s，decode 29.6 tok/s；启动 447 专家进 VRAM、10496 专家全在 pinned RAM |
| 同上 | 1,044,507 | **通过（HTTP 200，2026-12-20 00:58）**：prefill 12,095,683 ms = **86.4 tok/s**；8 token 421 ms = 19.0 tok/s（drafts 3/3；expert cache 22.4% hit）；总 12,097 s = **3 小时 21 分**。前 350K 约 830 tok/s，450K 后掉到 50–100 tok/s |

- **结论：1M 在 6GB 默认配方上不成立**（默认 133K 上限）；`--vram-reserve-mib 512` → 150K；再加 `--kv-resident 32768` → 333K 通过；**2026-12-20 00:58 用同一配方的 1,044,507 token 请求终于端到端通过（HTTP 200，3h21m，prefill 86.4 tok/s 平均）** —— 6GB 上 1M「能跑通但很慢」。
- 这些失败报的都是 VRAM（prompt buffers / attention cache）；host 侧也紧（333K 的 kv-resident 跑完 commit 67.8/71.2 GB、RAM avail ~3.7 GB、日志里 host RAM pressure 在 release 引擎 host buffers）——「虚拟内存不足」在 Windows 上是另一个墙，扩页面文件/关别的东西只是缓解，不解决 VRAM。
- `--kv-resident 32768` 的代价很大（启动只有 447 个专家在 VRAM，333K 下 decode 只有 29.6 tok/s）→ 只当「深上下文模式」用，日常仍是默认配方。
- 选项：面板「预设」下拉里新增 **上下文 128K / 256K / 512K / 1M（默认）**（改 `--max-context`，见 presets.example.json）。选 1M 只是把上限放开，6GB 装不装得下看上面。
- 测试客户端注意：Node 的 fetch (undici) 默认 headersTimeout=300 s，>300 s 的 prefill 会「fetch failed」被误判成引擎挂了 → 用 `node:http` 的 `req.setTimeout(0)`（`bench/deeptest2.mjs`）。

## 28. 外部实测：RTX 4060 Laptop 也就在 ~50 tok/s 档（2026-12-19）

- 用户转述：有人用 **RTX 4060 Laptop + 32GB DDR5-4800（16×2）+ i5-13500HX → ~50 tok/s**。
- 与上游 PolyStrata DETAILS 里 RTX 4060 Laptop 8GB 的实测一致：128K 上下文、`--vram-pool`（加不加 `--vram-physical` 差不多）→ writing **47.8–50.3 tok/s**，prompt read 658–672 tok/s。
- 所以之前「4060 笔记本会更宽裕/更快」的期待要改：**4060 Laptop 的显存带宽只有 256 GB/s（2060 桌面是 336 GB/s）**，CPU 也不同 → 我们 2060 的 80–84 不被 4060 Laptop 超过，很正常。
- ThinkBook 的专项配置（`configs/thinkbook-16-g6-plus-4060-8gb/`）没有实机数据，**按 ~50 tok/s 档来预期**，别宣传更快。

## 29. 冲 100 tok/s 的 8 轮迭代（2026-12-20 凌晨，8085 临时，IQ4_XS，1M ctx 配置）

目标：在「稳定兼容 / 不影响智力」的前提下把 m400 从 80–84 拉到 100。每轮只改一组参数，跑 m400（3×400 取中位），完事恢复。

| 迭代 | 相对生产的改动 | m400 中位 | 结论 |
|---|---:|---:|---|
| v1 | 基线复测 | 81.94 | — |
| v2 | `--prompt-batch 2048` | 82.80 | 在噪声内（prefill 有 +4.2%，见 §13.3） |
| v3 | v2 + `--stage-ring 1` | 81.58 | 无提升 |
| v4 | v3 + `--stage-next 1` | 80.21 | 无提升 |
| v5 | v2 + `--lookup 2` | 80.43 | 无提升 |
| v6 | v2 + `--ple-direct` | 72.03 | 明显更慢（PLE 的 direct 读比 mmap 慢） |
| v7 | v2 + `--draft-vocab-file …\terminal\data\draft_vocab.bin` | 79.59 | 无提升 |
| v8 | v2 + `--stochastic-mtp --leviathan`（temp 0.4 下） | 76.20 | 更慢 |

- **8 轮没有一轮超过基线（81.94）。最高 82.80 也在噪声内 → 目标 100 tok/s 未达成。** 生产配置保持原样（默认（视频配方））。
- 这些全是「不改答案」的选项（stage-ring / prompt-batch / lookup / ple-direct / draft-vocab / leviathan 均为无损投机/调度类）；20 小时前测过的有损开关（tail-skip / cache-bias / dense-requant）本来就在生产里。
- 踩坑：`--stage-ring` 要带值（`--stage-ring 1`）；只写 `--stage-ring` 会把后面的 `8192` 当值 → `unknown option 8192`（v3 第一次 LOAD_FAIL，修正后重跑）。
- 实验后 8083 已恢复（preflight 15/15）。

## 30. 第二轮迭代（目标 88）+ cache-bias 质量门（2026-12-20 02:05–02:25）

上轮 §29 冲 100 没成，这轮目标降到 88：在 `--prompt-batch 2048` 之上扫了 12 个变体（v9–v20，8085 临时实例）。

| 迭代 | 改动（在 prompt-batch 2048 之上） | m400 中位 |
|---|---|---:|
| v9 | `--tail-skip 5` | 78.19 |
| v10 | `--tail-skip 6` | 80.15 |
| v11 | `--cache-bias 0.6` | 84.64 |
| v12 | `--cache-bias 0.7` | 85.66 |
| v13 | `--draft-cache-boost 2.5` | 78.47 |
| v14 | `--expert-swaps 192` | 80.16 |
| v15 | `--threads 11` | 79.55 |
| v16 | `--threads 13` | 79.97 |
| v17 | `--cache-bias 0.8` | 85.17 |
| v18 | `--cache-bias 0.9` | 86.46 |
| v19 | `--cache-bias 1.0` | 85.18 |
| v20 | `--cache-bias 1.2` | **87.79**（89.68 / 87.40 / 87.79） |

- 趋势：cache-bias 0.5（基线 81.94）→ 0.6 84.64 → 0.7 85.66 → 0.9 86.46 → 1.2 **87.79**。
- **质量门：v20 的 28 题 16/28**（基线 28/28；avgTok 177.9 vs 92.4；错了一堆 co/kn/if/lo 题）→ **质量崩，不采纳**。
  cache-bias 是在路由上给 VRAM 专家加分（近似）；加到 1.2 就伤质量了。**88 仍未达成**（没找到既不伤质量、又能上 88 的设置）。
- 下一步：对 0.6 / 0.7 / 0.8 / 0.9 逐个跑 28 题，找「还 28/28 的最大 cache-bias」（0.6–0.7 可能能保住）。
- 另：本轮同时把 Freefall 的 MCP 接进了 DSH（`@local/freefall-mcp` bundle，`mcp__freefall__*` 工具；dry-run 的 observe 已验证）。

## 31. ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB）实机首次验证：85–86 tok/s，不是 50（2026-12-20 13:00–13:30）

v1.2.0 的 ThinkBook 专项配置此前「未实机验证」，§28 还按外部数据预期 ~50 tok/s。2026-12-20 在实机上跑通：

- 机器：LENOVO 21LE，Core Ultra 5 125H（14C/18T，18MB L3），31.6GB DDR5-5600 双通道，RTX 4060 Laptop 8GB（sm_89，驱动 621.40 / 32.0.16.2140），Windows 11 26H2。
- 模型：`unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（官方版，ModelScope 下载；shard1 sha 9ac1d6d2…、shard2 419b9385…、mmproj db3ccef7…）。**不是 abliterated**（HF 限速 0.18 MB/s，改走 ModelScope 官方同尺寸同量化；shard2 与 abliterated 同哈希）。
- 引擎：官方 v0.2.20-poly.15 Windows 包（`strata-poly.exe` 287,815,168 B，archs 75/80/86/89/120，CUDA 13.0）+ pip CUDA 13 运行库（cublasLt64_13.dll 等）+ 源码 zip 的 `terminal`；tokenizer 要自己跑 `tools/strata_tokenizer.py --gguf … --out terminal/pack/full`（不然 serve.server 报 `the model's tokenizer is missing`）。
- 配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083.json` 原样（128K、`--prompt-batch 2048`、`--vram-pool` + `--vram-physical`、`--threads 12`、无 `--expert-profile`）。

| 项 | 实测 |
|---|---:|
| 启动 | **loaded 59.9 s**；**3276 / 10496 专家在 VRAM（5.2 GiB）**；VRAM pool 5376 MiB |
| `--vram-physical` | NVML 空闲 7855 MiB vs DXGI 7088 MiB；日志 `Windows would not map 90 MiB of the pool's handles … 90 MiB made again` |
| m400 刚启动 | 79.57（80.11 / 79.57 / 78.33）|
| **m400 稳定后** | **84.98（86.1 / 84.98 / 83.18）→ 85.49 → 86.31**（连续 3 次中位）|
| 单次 400-token | 最好 86.37；个别 97.83 |
| /metrics | **hit_rate 0.985**，pcie_share 0，ram_blobs 0 |

### 31.1 `--threads` 扫描（每次重启 + m400）
| `--threads` | 8 | 10 | 12 | 14 | 16 | 18 |
|---|---:|---:|---:|---:|---:|---:|
| m400 中位 | 81.30 | 76.47 | **79.57** | 77.82 | 71.0 | 68.13 |

交叉 A/B（8 vs 12，各 2 次）：8 → 78.44 / 79.50（均值 78.97）；12 → 80.31 / 77.48（均值 78.90）→ **打平 → 保留 12**（同 §14 的 2060 结论）。

### 31.2 修正 §28
- §28 的「RTX 4060 Laptop ≈ 50 tok/s」是外部/上游 3,618-token prompt 口径；本机 m400（32-token prompt）稳定 **85–86**，与 2060 的 80–84 同档偏上。
- 原因：**hit_rate 0.985**（3276 专家在 VRAM）→ CPU 内存不是瓶颈。见下面 roofline。

### 31.3 ThinkBook 的 roofline（沿用 ROOFLINE.md 的字节口径）
- dense 2.114 GB + routed experts 545 MB/token（GGUF 实数，见 ROOFLINE.md §2）
- hit 0.985 → CPU 内存只剩 ~8 MB/token（DDR5-5600 双通道 89.6 GB/s → 不是瓶颈）
- GPU 侧：2.65 GB/token ÷ **256 GB/s** = 10.35 ms → **96.6 tok/s**（不摊 MTP 的保守带宽上限）；按 MTP ~2 token/forward 摊 → ~1.59 GB/token → 160 tok/s
- 实测 85–86 = 96.6 口径的 **88–89%**
- m400 期间采样：GPU util 54–84%、SM 2595 MHz、显存 8001 MHz、power 65–70 W、温度 65–68°C
- → 这台机器的现实上限 ≈ 85–90 tok/s；85–86 已在上面。

### 31.4 其它
- `preflight` 原来的写死 `max_context 1048576` 在 128K 配置上会 FAIL → 已改成 `EXPECT_CTX` 环境变量（默认 1048576；ThinkBook 用 `EXPECT_CTX=131072`）→ **15/15**。
- 新增 `tools/ms_download.py`：ModelScope 分块下载器（HF 被限速时用）。

### 31.5 appergb/Qwen4-8G-Turbo 的 40 系编译（qwen4-sm89.exe）在本机实测：更慢
- 从 HF `TRIPqing/Qwen4-8G-Turbo-Win64` 下 `lowbit/poly/qwen4-sm89.exe`（70,510,592 B）+ pip 的 CUDA 12 DLL（cublas64_12 / cublasLt64_12 / cudart64_12）。
- 用它替换我们的 poly15 exe（同模型 UD-IQ4_XS、同 args，去掉它不支持的 `--vision`）→ **loaded 56.1 s**，3276/10496 专家在 VRAM，日志 `STRATA_POLY_WIDE_MMA=1: wide masked-MMA MMVQ active (8-blk cp.async Q8_0 + ncols>8 …)` 已生效。
- **m400 = 75.5（82.62 / 75.5 / 71.94）** vs 我们的官方 poly15 **85–86** → 更慢，不采用；8083 已恢复（preflight 15/15）。
- 它宣传的 186.67 tok/s 是 RTX 4070 Laptop 8GB + **Heretic-v3 Q4_K_Pure** 模型 + Q8_0 PLE ngram + 自己 config 的口径；我们没下那套 31GB 包（12-19 已测 Heretic-v3 Q4_K_Pure：59/89，不及格）。40 系编译不是我们模型的加速。

### 31.6 把 Qwen4-8G-Turbo 的参数逐个缝到我们官方 poly15 上：全部更慢
- 我们的官方 poly15 在 sm_89 上本来就有 WIDE_MMA（日志 `STRATA_POLY_WIDE_MMA=1: wide masked-MMA MMVQ active …`）。按 appergb `qwen_local/lowbit_engine.py` 的取值逐个试（同模型 UD-IQ4_XS、同基线 128K/threads 12）：

| 变体（appergb 的取值） | m400 中位 |
|---|---:|
| `--window 6` | 72.61 |
| `--expert-swaps 0` | 71.22 |
| `--stage-ahead 512 --stage-ring 1 --stage-next 0` | 79.64 |
| `--dense-requant q6_k --snap-dtype bf16` | LOAD_FAIL（我们 exe 的 dense-requant 不支持 q6_k） |
| `--kv-block-cache 4096 --kv-block-stage-above 0` | 79.28 |
| `--tail-skip 0 --defer-rank off` | 72.27 |

- 全都不如基线（84.98–86.31）。环境变量：我们的 binary 里没有 `STRATA_POLY_HC_NATIVE` / `STRATA_POLY_MOE_SKIP_NULL` 等（appergb 自己 patch 才有）。
- 结论：能缝的都试了，**没有一项提速**；它的 186.67 tok/s 靠自己的 exe（我们实测用我们的模型/配置 = 75.5）+ Heretic-v3 模型口徑。**不采用，4060 专项仍是我们的 v1.2.0 config**。

## §32 ThinkBook 第二轮调优（2026-12-20 下午，约 2 小时）

**结论：把「连续运行」当优化项 —— warm 稳态 m400 中位 94–99 tok/s（单次最高 107.64），比全天常用的 85–86 高 12–15%。**

### 32.1 做了什么
- 读 GitHub `1314521gjy/engine-tuning-kit`（总纲 playbook：先冻基线 / 拆瓶颈 / A/B / 双门）。本机没有 nvcc，kernel-iter / rk4v4 / hydration 不适用；只做 L1 配置 + Windows 调度层。
- Windows 层改动（持久）：
  - 电源方案：`powercfg -duplicatescheme 8c5e7fda-…` → **高性能**（GUID `d17e0c19-31b2-49b4-95f0-f0cc9aa2bb5e`，PROCTHROTTLEMIN=0x64）；`powercfg /setactive` 切到它。
  - `strata-poly.exe` 与 `serve.server` 的 python：`PriorityClass = High`。
  - AC 供电（用户接入充电器后 `Win32_Battery.BatteryStatus=2`，charge 99%）。
  - 试过把亲和性设 0xFFFF（去掉 2 个 LPE 核）再恢复 262143：都没显著差别。

### 32.2 数据（全部 m400 中位，8083，同模型/配置）
- 重启后冷态（15:16–15:26 连续跑，无重启）：83.74 → 84.27 → 85.78 → 84.69 → 84.57 → 91.45 → 83.02 → 90.74 → 90.87 → **95.0 → 93.32 → 94.8 → 94.35 → 98.93**（约 8–10 分钟后稳定在 94–99）。
- 下午未重启前的一段（15:00–15:10，切了电源方案/优先级后）：88.43 / 84.53 / 82.73 → 87.04 / 95.11 / 92.7 / 93.25 / 100.08 / 97.99 / 95.81 / 93.14 / 94.25 / 94.68 →（切回平衡）89.34 / 93.18 →（再回高性能）94.16 / 92.94 / 96.82 / 92.0。
- 这些数里「平衡 vs 高性能」「Normal vs High priority」「affinity 0xFFFF vs 全 18 核」互相交叉都落在 94–100 噪声里 → **不能把功劳归给单一开关；主因是连续运行的 warm 状态**（自适应专家缓存/热状态）。系统设置保留作保底。
- AC 下重扫 `--threads`（刚重启的冷态）：8 → 83.14，10 → 76.95，14 → 82.33，16 → 74.37，18 → 65.69 → 仍不如 12。
- 热态遥测：GPU power 74–77 W，temp 74–78°C，SM 2505–2580 MHz（之前冷态 65–70 W / 65–68°C / 2595 MHz）。
- 单次 400-token 峰值：**107.64 tok/s**（一次 400-token 请求）。

### 32.3 口径修正
- §31.3 的 **96.6 tok/s 是「不摊 MTP」的保守带宽上限**（2.65 GB/token ÷ 256 GB/s）。实测 warm 94–99 已越过它 → 该口径过保守。
- 用 §31.3 同段算过的 **MTP 摊薄口径（~2 token/forward → ~160 tok/s）**：94–99 = 59–62%。还有空间但已接近现实效率的顶部。
- §31 的 85–86 是「频繁重启、没热透」的读数。以后测速：**重启后先连续跑 ~10 分钟再记数**，否则会低估 10–15%。

## §33 RTX 3080 Laptop 16GB · Seppia v0.6.4 非均匀 MoE 缓存（2026-12-20 15:00–15:15）

**结论：在 RTX 3080 Laptop 16GB 上，把 Seppia v0.6.4 的 40 层 MoE 缓存从均匀 172 槽/层（共 6880 槽）改成 90–228 槽/层（总槽不变），两题各 2 次的四项 decode 均值 99.4 → 128.45 tok/s（+29.2%），fdm/code 的 MoE 命中率均上升。**

这是 **Seppia 路线**的实测，不是 PolyStrata 8083 的替代。配置与可复用的权重/启动脚本见
[`configs/rtx3080-laptop-16gb/`](../configs/rtx3080-laptop-16gb/README.md)；结构化数据见
[`docs/data/3080-seppia-moe-bench.json`](data/3080-seppia-moe-bench.json)。

### 33.1 环境与口径

- GPU：NVIDIA GeForce RTX 3080 Laptop GPU，16384 MiB，sm_86，驱动 621.47；i7-12700H；64GB RAM；Windows。
- 引擎：`seppia v0.6.4` 的 nonuniform 包（`seppia-moe-nonuniform-20261219`；exe sha256
  `3E7086B6725A9E7439C35BD6D13F1B591219EAD66CD0E656ED8F2D8D095432EC`），不是官方 0.8.x 二进制。
- 模型：Qwen4-35B-A3B 原版 Unsloth **UD-IQ4_XS**，GGUF split.count=2（20,516,282,464 + 11,520,258,240 B；
  第二片源文件是 `UD-Q4_K_XL-00002-of-00002.gguf`，按 `split.no=1` 改名/硬链接为 `UD-IQ4_XS-00002-of-00002.gguf`）；另有
  `mmproj-BF16.gguf`，本次 `--vision off`。
- 服务：`--ctx 131072 --vram-budget auto --quant kv=seal2 --drafter mtp --embed-host on --draft-tokens 3`；
  本机无 DFlash2 权重，因此不是 4090 的 Hybrid DFlash2 路线。Seppia 测完即停，8086 已恢复为 PolyStrata 生产服务。
- 测试：`fdm`、`code` 两题，各请求 2 次（run1 冷提示、run2 同提示热缓存）；max_tokens=480、temperature=0.8、
  top_p=0.95、seed=42、thinking off。tok/s 取日志 `[seppia:perf] decode=...`（480 token ÷ decode_s）。

### 33.2 怎么分槽

1. 用 `SEPPIA_MOE_CACHE_PERLAYER_STATS=1` 记录每层 `slots=... hits=... misses=...`。uniform 172 槽和（只改总槽的）
   uniform 166 槽两次探针，按层拟合 `m(s)=m172 * r^(s-172)`，`r=(m172/m166)^(1/6)`，夹到 0.85..0.995。
2. 总槽仍为 6880（平均 172/层，VRAM 11.00 GiB、pinned host 16.70 GiB），按逐层边际收益迁移得到 90..228 槽。
   40 个权重（层 0→39）：
   `210,192,213,178,188,185,168,160,186,183,90,183,176,192,228,137,172,185,198,130,168,179,193,191,134,167,178,157,167,162,175,169,154,153,154,167,163,116,178,201`
   （`configs/rtx3080-laptop-16gb/moe-layer-weights.txt`，sha256 `37E1D249…AC5380`）。
3. 日志确认 `moe-cache 172/256 slots x 40 layers (11.00 GiB VRAM), 16.70 GiB pinned host` 和
   `moe-cache nonuniform profile: per-layer 90..228 slots (avg 172.0, total 6880, logical 172)`；无 warn/error。
   由探针模型外推的总 miss 6214.8→4505.0（−27.5%）不是实测总量，以 §33.3 真实请求为准。

### 33.3 实测（同二进制、同模型、同参数）

| 用例 | uniform 172 基线 | 非均匀 172（opt1） |
|---|---:|---:|
| fdm run1（冷） | 104.5 tok/s，hit 97.8% | **116.8 tok/s，hit 99.5%** |
| fdm run2（热） | 116.6 tok/s，hit 99.4% | **121.6 tok/s，hit 99.9%** |
| code run1（冷） | 49.1 tok/s，hit 96.7% | **133.0 tok/s，hit 98.4%** |
| code run2（热） | 127.4 tok/s，hit 97.7% | **142.4 tok/s，hit 99.0%** |

- 四项均值 **99.4→128.45（+29.2%）**；热缓存两项 fdm +4.3%、code +11.8%。
- **口径提醒**：基线是包内 uniform 默认（未启 nonuniform profile/mmap），优化档是整包 env 的合计效果
  （`SEPPIA_MOE_LAYER_WEIGHTS` + `SEPPIA_EXPERT_PROFILE` + `SEPPIA_MOE_BALANCED=1` + `SEPPIA_ROUTE_PRIOR=0.75` +
  `SEPPIA_PLE_IO=mmap` + `SEPPIA_PLE_PREFAULT=0` + `SEPPIA_HOST_RAM_MB=20480` + `SEPPIA_HOST_PIN_LIMIT_MB=18432`），
  **不是单独改权重的净效应**。只做了 2 题×2 次、没有做质量门；temperature=0.8 使输出长度不同
  （chars：fdm 766 → 741/777；code 1012/1065 → 1029/1018），且 code run1 基线偏低把四项均值影响较大。
  这是可复现的第一批实测，不是等强度 ABBA 结论。
- 峰值：日志 `cuda free 905/16384 MiB`；nvidia-smi after opt used 15417 / free 759 MiB，58.25°C，13.79 W。
- 复测：保存的启动 cmd（`configs/rtx3080-laptop-16gb/start-seppia-optimized.cmd`）在 15:13 启动 ready 13.9 s；
  无 key→401，带 key `/v1/models` 返回 `qwen4-35b-a3b` / `max_model_len 131072`；thinking off 的 chat 返回 `OK`
  （usage 28+2）。测完已停 8003，恢复 8086 PolyStrata；不要把 131072 的结论外推到 1M 或其它 GPU。

## §34 ThinkBook 第三轮（16:00 之后）：重新拉 poly.16 / 新 env 旋钮 / GitHub·B站复查 —— 还是 warm 的 poly.15 最好

- **重新下载官方 PolyStrata v0.2.20-poly.16** Windows zip（121,854,879 B，sha256 `0c88edbc…`；gh-proxy 8 段 range，2 段失败后补传）。
  解出 `strata-poly.exe` 290,558,464 B（BUILD: polystrata v0.2.20-poly.16 / src 9116f146），CUDA13 DLL 用 poly15 的一套。
- 同模型 UD-IQ4_XS、同 8083 args 换 poly16 exe（临时目录 `D:\HarnessWork\poly16\x`）：
  - loaded 42.9 s；3276/10496 experts in VRAM（5.2 GiB）；`STRATA_POLY_WIDE_MMA=1 … active`。
  - 冷态 m400 **81.02 / 90.61** → warm **92.29 / 95.87 / 94.24 / 90.17** → **≈ poly.15 的 94–99，无增益** → 回退 poly15。
- 新 env（poly15）：`STRATA_POLY_WARM_SWAP_HALF=512` + `STRATA_PLE_THREADS=8`（日志确认 PLE gather pool: 8 threads）
  → 冷 84.04 / 89.73 → warm 94.66 / 88.61 / 91.86 / 87.71 / 99.35 / 92.7 / 88.43 / 91.53（均 ~91.5）→ **不如默认** → 回退默认 env。
  （PolyStrata qwen4 文档提到我们 binary 里有的 `STRATA_POLY_WARM_SWAP_HALF / TRADES / WARM_PIN_MIB`、`STRATA_PLE_THREADS`。）
- GitHub / B站 外部复查（12-20 下午）：
  - `desku24/strata-qwen4-8gb-vram`：**RTX 4060 Laptop 8GB + 64GB DDR4，Linux，Strata v0.2.34 (engine 0.1.84)**：UD-IQ4_XS 日均 ~93 tok/s，ISTA IQ3_XXS ~103；用 DFlash2 + `--kv int8 --kv-resident 20480 --spec 2 --pool-workers 6 --ple-io direct --prefill 4096`。→ 与我们 warm 94–99 同量级（不同引擎/OS）。
  - `Sisyphbaous-DT-Project/qwen4-35b-a3b-8gb-vram-512k-146toks`：RTX 4070 Laptop 8GB+32GB，512K 主档 51.0 tok/s / 峰值 146.4（K8V4 + 全专家池 + DFlash2）→ 长上下文方向，不是短上下文 decode。
  - `913688905/Qwen4-8G-32G-Six-Modes`：RTX 5060 Laptop（sm_120）六模式 189.3 t/s → 不同架构。
  - B站搜索 API 返回 412（限流），改用 web 搜索做复查。
- 结论不变：**ThinkBook 最优 = poly15 + 128K 配置；AC + 高性能电源方案 + High priority + 连续运行 → warm 94–99**。测试完已回退到该配置（preflight 15/15）。

## §35 2060 上的 warm 稳态复测（2026-12-20 16:05–16:15）

§32 在 ThinkBook（RTX 4060 Laptop 8GB）上测到：重启后连续跑 ~10 分钟，m400 中位从 85–86 升到 **94–99**（+12–15%）。**在 2060 6GB 上试了同样的做法：**

- 8083 生产（同配置），连续跑 16 次 `m400.mjs`（每次 3×400 token，间隔 3 s，共 ~4.8 分钟）。
- 16 次的中位（tok/s）：
  `79.21, 87.23, 87.81, 85.96, 86.19, 84.26, 88.02, 87.67, 88.02, 85.90, 82.15, 84.46, 84.04, 85.55, 85.84, 83.28`
  → **16 个中位的中位 = 85.87**，最高 88.02；单次最高 92.35。
- 对照冷态（重启后第一把） ~80–82 → **warm 有 +5–8%**，但**没到 4060 笔记本的 94–99**。
- 2060 这台机本来就是「高性能」电源方案，`strata-poly` PriorityClass=High（启动脚本设）→ Windows 层的两项已具备。
- **结论**：v1.6.18 的 warm 效应对 2060 **部分适用**（85–88），**§32 的 94–99 不能套到 2060**；以后 2060 测速也先连续跑 ~5 分钟再记数，否则低估 ~5%。
- §33 的 3080 Laptop / seppia 非均匀缓存：seppia 不支持 sm_75 → **2060 用不上**。
- v1.6.17 的便携面板（dashboard/）→ 2060 可用。

## §36 RTX 3080 Laptop 16GB · Seppia v0.6.4 续扫：draft-tokens / min-confidence（2026-12-20 16:05–16:30）

在 §33 的同一套 nonuniform 172 配置上继续（RTX 3080 Laptop 16GB / i7-12700H / 64GB，原版 Unsloth
`UD-IQ4_XS`，`ctx 131072 / kv seal2 / MTP / vision off`；启动参数见
`configs/rtx3080-laptop-16gb/start-seppia-optimized.cmd`）。不改二进制、权重、环境变量，仅在末尾追加被测参数。

口径：`fdm`、`code` 两题，`max_tokens=480`，`temperature=0.8`，`top_p=0.95`，`enable_thinking=false`；
每测一项重启服务（除特别注明外的单轮）。速度是日志 `[seppia:perf]` 的
`generated / decode_seconds`，不是假设 480 token 的近似值。没有做质量门。

### 36.1 `--draft-tokens` K=1..7（单轮）

| K=`--draft-tokens` | fdm1 | fdm2 | code1 | code2 | 四项均值 |
|---:|---:|---:|---:|---:|---:|
| 1 | 120.5 | 126.5 | 134.2 | 135.8 | 129.3 |
| 2 | 118.3 | 118.8 | 151.1 | 144.0 | 133.1 |
| 3 | 118.3 | 125.2 | 139.8 | 147.4 | 132.7 |
| 4 | 118.1 | 119.5 | 128.2 | 140.9 | 126.7 |
| 5 | 112.6 | 119.4 | 142.8 | 153.1 | 132.0 |
| 6 | 114.7 | 113.0 | 129.6 | 139.3 | 124.1 |
| 7 | 114.9 | 119.6 | 127.9 | 139.0 | 125.3 |

单位 tok/s。K2 的首项 fdm 提前 EOS（generated 469 与 479），这里已按 `generated/decode_seconds` 实算
（118.3 / 118.8），不是 480 假设值。

### 36.2 K2 与 K3 各 3 轮（交错复测）

| 轮次 | fdm1 | fdm2 | code1 | code2 | 四项均值 |
|---|---:|---:|---:|---:|---:|
| K2 第 1 轮 | 118.3 | 118.8 | 151.1 | 144.0 | 133.1 |
| K2 第 2 轮 | 118.4 | 119.0 | 151.1 | 145.4 | 133.5 |
| K2 第 3 轮 | 116.8 | 118.0 | 147.8 | 139.6 | 130.6 |
| K3 第 1 轮 | 118.3 | 125.2 | 139.8 | 147.4 | 132.7 |
| K3 第 2 轮 | 116.8 | 125.3 | 140.4 | **52.2*** | 108.7 |
| K3 第 3 轮 | 116.9 | 125.2 | 139.5 | 147.1 | 132.2 |

\* K3 第 2 轮 code2 为一次 52.2 tok/s（wall 9.21 s）的离群点；其余三项与该轮其它值正常，日志原样保留，
未删除样本。按各用例三轮中位：K2 = 118.3 / 118.8 / 151.1 / 144.0，均值 **133.1**；
K3 = 116.9 / 125.2 / 139.8 / 147.1，均值 **132.3**。K2 仅高约 0.8 tok/s（0.6%），且 fdm2 K2
低约 5%、code1 K2 高约 8%，两题方向相反。**不采纳 K2；保留原默认 `--draft-tokens 3`。**

### 36.3 K2 上扫 `--min-confidence`（单轮）

| min-confidence | fdm1 | fdm2 | code1 | code2 | 四项均值 |
|---:|---:|---:|---:|---:|---:|
| 不设置（默认） | 118.3 | 118.8 | 151.1 | 144.0 | 133.1 |
| 0 | 113.8 | 119.8 | 131.7 | 144.6 | 127.5 |
| 0.2 | 119.0 | 125.2 | 137.0 | 147.9 | 132.3 |
| 0.4 | 113.4 | 120.9 | 134.5 | 146.8 | 128.9 |
| 0.6 | 114.9 | 127.1 | 137.8 | 136.3 | 129.0 |
| 0.8 | 117.6 | 120.0 | 139.5 | 149.6 | 131.7 |

不设置仍是最高；`min-confidence=0` 明确更慢。**不设置 min-confidence，默认保留。**
0.8 第一次 `wait_ready` 90s 超时（进程已退出），直接用同一组参数重跑一次成功，表中是重跑值。

### 36.4 结论与边界

- 本轮没有可采纳的性能增益；**不修改 v1.6.19 的启动脚本、引擎、权重、槽位或默认参数**。
- 只覆盖 fdm/code 两题、480 token、temp 0.8；没有质量门，也没有扫描其它种子/长上下文/其它 GPU。
  不能把这里的差值外推到其它温度、长输出、MTP 以外的 drafter、视觉或 1M 配置。
- 原始数据：`docs/data/3080-seppia-moe-sweep-2.json`；本机原始日志：
  `D:\ai\seppia\logs\sweep-mtp*.err.log`（仅留存本机，不提交日志）。

## §37 ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + 32GB）**1M 上下文实跑通过**

2026-12-20 16:04–16:37。配置在 128K 产线上改三处：`--max-context 1048576`、`--vram-reserve-mib 512`、`--kv-resident 32768`（＝§27 的 2060 深上下文配方）。

- 启动：loaded 43.6 s；VRAM pool 3430 MiB（128K 时 5376）；**2093 / 10496 experts in VRAM（3.3 GiB）**（128K 时 3276 / 5.2 GiB）；`/health` max_context=1048576；preflight（EXPECT_CTX=1048576）**15/15**。
- needle 测试（`kvmem/bench/needle.mjs`，needle 在 50% 深度、temperature 0；内容 `7Q4-棒槌-9157`）：

| prompt tokens | prefill | prefill tok/s | 结果 |
|---:|---:|---:|---|
| 5,344 | 13.9 s | 383 | hit |
| 126,451 | 144.0 s | 878.2 | hit（log：decode 17.2 tok/s）|
| 329,183 | 350.7 s | 938.5 | hit（log：decode 16.1 tok/s）|
| **1,013,805** | **1361.1 s** | **744.8** | **hit**（57 completion tokens；total 1365.1 s）|

- 1M 时 free phys 4.3–5.4 GB，pagefile 8.6 GB 基本没用（peak ~148 MB），没出 OOM。
- 代价：专家槽 3276→2093（`--kv-resident 32768` 占 VRAM），长上下文 decode 掉到 ~16–17 tok/s。
- 结论：**8GB + 32GB 的 ThinkBook 可以 1M**（约 23 分钟 prefill）。日常 128K warm 94–99 仍是产线。
- **v1.6.28 审核回退**：`native-8083.json` 恢复 128K 产线默认（131072 / vram-reserve 256，无 kv-resident）；1M 配方原样另存 `native-8083-1m.json`。v1.6.26 曾把默认切成 1M → 专家槽 3276→2093（5.2→3.3 GiB）、长上下文 decode 16–17 tok/s（负向默认）。
- `tools/bfe_tune.py` / `modules/tuning/rtx4060.py`：ARGS_SET 同步回 128K 产线（1M 数据保留在 MEASURED.ctx1m*）。

---

## §38 RTX 3080 Laptop 16GB · Seppia v0.6.4 run40 便携包（DFlash2，2026-12-20）

用户提供的 `seppia-run40-portable-3080测速160.zip`（sha256 `605FF786…C2FEC9`，152,452,077 B）内含 `seppia_run40.scr`（257,263,616 B，sha256 `32615C15…F0A49`）、DFlash2 启动脚本和 expert-profile。本机解包到 `D:\ai\seppia\run40`，补齐模型硬链接、CUDA12 DLL，并从 ModelScope 取 `RadixArk/Qwen4-35B-A3B-DFlash2` 的 config + 790,326,352 B 权重。模型仍是原来的 Qwen4-35B-A3B UD-IQ4_XS。

### 37.1 三组的差异

- **16G 均匀**：`启动-16G档.cmd`，`--vram-budget 11gb --ctx 524288 --quant kv=fp8 --kv-vram-tokens 131072 --kv-host-budget 5gb --drafter dflash2 --draft-tokens 7`。uniform 112/256×40=4480 槽、MoE cache 7.19 GiB；DFlash2 5 层、8-token ring 2048 int8。启动约 23 s、GPU 用量约 11.7 GiB（空闲 4.4 GiB）。
- **12G 均匀**：同 run40 启动器切 12G 档；uniform 96/256×40=3840 槽，GPU 约 10.6 GiB（空闲 5.6 GiB）。
- **16G 旧权重对照**：同 16G，但设置 v1.6.19 的 `SEPPIA_MOE_LAYER_WEIGHTS`；日志出现 `weighted MoE cache slots active` 和 `clamping draft tokens 7 -> 6`（pool 只允许最多 7 decode tokens）。权重 90–228/172 平均、总 4480 槽。

### 37.2 结果

同 fdm/code 两题、480 token（临时 0.8/top_p 0.95、thinking off）、按 decode 秒数计 tok/s；每档 2 轮、每轮 4 次请求。

| 档 | fdm1 / fdm2 / code1 / code2（第1轮） | 第2轮 | 8 点均值 | fdm 均值 | code 均值 |
|---|---|---|---:|---:|---:|
| **16G 均匀** | 151.1 / 163.1 / 228.8 / 261.0 | 150.0 / 173.3 / 261.7 / 277.9 | **208.36** | 159.38 | 257.35 |
| 16G + v1.6.19 旧非均匀权重 | 133.5 / 154.7 / 236.6 / 254.4 | 116.9 / 65.6 / 239.0 / 267.6 | 183.54 | 117.68 | 249.40 |
| 12G 均匀 | 138.4 / 179.0 / 254.0 / 251.3 | 147.7 / 155.7 / 257.2 / 255.2 | 204.81 | 155.20 | 254.43 |

16G 均匀相比 v1.6.19 的旧 128.45 基准高 **62.2%**；不过两者 ctx/kv/drafter 配置不同，**不是控制变量**，只作纵向参考。同 run40 下，16G 均匀比旧权重快 13.5%、比 12G 均匀快 1.7%；旧权重出现 65.6 单点离群（已保留在原始数据），其 fdm 明显退化 → **不采纳旧权重，推荐 16G 均匀档，12G 作为省显存档**。

### 37.3 边界与完整性

- 未做质量门、长上下文、视觉或其它 seeds；只覆盖这两个 prompt。测试期间未运行 PolyStrata，测试后停 Seppia、恢复 8086。
- 该 run40 包自带 `MANIFEST` 的 `start_run40.ps1` 期望哈希 `63A7…FAC7` 与本机解出的 `03B0…4B86` 不一致；binary、patch、expert-profile 三项哈希匹配。脚本已全文读过，只做本机启动配置，无下载/修改系统代码。
- 原始数据：`docs/data/3080-seppia-run40-16g.json`；本机日志 `D:\ai\seppia\logs\run40-*.err.log`（只留本机）。


- **可复现性（AGENTS 3.1）**：本节数字（208.36 等）**没有随库的启动配置**——`start_tree512.py` 他机才有，库内只有 `docs/data/3080-seppia-run40-16g.json` 原始数据 → **属「他机实测、库内不可复现」**，不能当推荐配置照抄。可复现的 3080 配置只有 v1.6.19 那份（64GB RAM，128.45 均值）。用户反馈：别人 3080 照搬 → 内存跑满、~95 tok/s（RAM/显存档位不同）。
## §39 2060 复现「单次最高 92.35 tok/s」（2026-12-20 21:10–21:30）

§35 的 16 次 m400（48 条请求）里出现过一次 **92.35 tok/s**（客户端口径）。这次按那一条的**同一个 prompt** 去复现：

- 对照（引擎日志，§35 那次）：92.35 那条是 m400 的第 1 个 prompt「Write 400 words about the sea.」（32 prompt tokens），引擎记 **92.7 tok/s / 400 generated in 4315 ms / drafts accepted 202 of 253** → 198 步 → 2.02 token/步、21.8 ms/步。
- 先复跑 26 次 m400（78 条请求）：mean 84.93 / median 84.9 / **max 91.96** —— 没到 92.35。
- 然后只发这个 sea prompt（`tools/sea400.mjs`，与 m400 同参数：max_tokens 400 / temperature 0.4 / stream）：**第 10 条 = 92.58 tok/s（wall 4.38 s）** → 复现成功。
  - 引擎日志：92.6 tok/s / 4322 ms / accepted 198 of 247 → 202 步 → 1.98 token/步、21.4 ms/步。
  - 头 10 条里还有 91.43 / 91.75 / 91.26 → 不是孤例。
- 结论：**92.35 是「warm 态 + sea 这个短 prompt + 某次采样接受率高（~2.0 token/步）」的分布尾部，不是新稳态**。复现方法 = 连续跑几轮后，只重复这个 prompt；大约 10 次里能碰上一次 ≥92。中位仍是 ~85。

## §40 sm75 seppia run40 首次编译成功并在 2060 上跑通（2026-12-20 21:00–22:05）

- 输入：`seppia-run40-portable-3080测速160.zip`（run40 便携包，**sm86** 二进制；base 48f951d + `source.patch`，30 文件）。
- 做法：干净 48f951d + `source.patch`（run40）→ 再叠 sm75 兼容层（`sm75_compat.cuh`：软件 bf16 转换/bf16x2 算术、m16n8k16→2×m16n8k8、m16n8k32 s8→dp4a+shuffle、m16n8k256 b1 xor→shuffle+popc、cp.async→同步、cvta 修正；源码在 `D:\HarnessWork\_seppia\src\seppia-run40-clean\seppia-48f951d…\`）→ `cmake -DCMAKE_CUDA_ARCHITECTURES=75` → **编译通过** `build-sm75\seppia.exe`（181.5 MB，21:49）。
- 运行（RTX 2060 6GB，abliterated UD-IQ4_XS）：`--vram-budget 6gb --ctx 524288 --kv-vram-tokens 32768 --kv-host-budget 5gb --kv-grow on --quant kv=fp8 --embed-host off --vision off --drafter none` + env（host 34816 / pin 26624、expert profile）→ **加载成功**，`moe-cache 21/256 slots x 40 layers`、`cuda free 743/6144 MiB`。
- 生成正确：中文问题 50 tokens 回了连贯的 reasoning_content。**--drafter none：80 tokens / decode 1.591 s → 49.6 tok/s**。
- 需要 CUDA 13.5 的 `cublasLt64_13.dll`（PATH 加 `D:\HarnessWork\kvmem\poly11\tools\cuda-13.5\bin\x64`），否则 0xC0000135。
- 带 `--drafter mtp`（draft-tokens 7 或 3）→ 第一次生成就 500：`moe::cache::remap: active set may exceed slots`（21 slots/层不够，投机验证会同时激活多 token 的专家）→ 下一步：提高 vram budget / 降 kv-vram-tokens 换 slots，或装 DFlash2 权重（0.74 GiB）。
- 仍待验证：emulated sm75 内核的数值正确性（没有对照）；MTP 修好后速度。
- 测完已停 8004、恢复 8083（loaded，High priority）。

## §41 2060 sm75 seppia + DFlash2 drafter：16 slots / draft-tokens 1 → 有效输出 53.8 tok/s

- 下载 `RadixArk/Qwen4-35B-A3B-Dflash2`（config.json 2KB + model.safetensors 790,326,352 B）→ `D:\HarnessWork\_seppia\models\Qwen4-35B-A3B-DFlash2`。
- `--drafter hybrid --drafter-path <draft>`（同 run40 参数）→ `dflash2: loaded 5 layers, block=8, ring=2048, format=int8 ... heap=358.8 MiB`；但 **moe-cache 只有 9/256 slots**（spec reserve 768MiB → slots 从 21 掉到 9）→ 首次生成 500 `moe::cache::remap: active set may exceed slot pool`。
- 试过 **无效** 的旋钮：`--vram-budget 6500mb / 7gb`（effective_vram_budget 被 free_vram-margin 截住）、`--kv-vram-tokens 8192`、`--ctx 131072`、`--quant dense=int8` → 都还是 9 slots。
- **有效**的两步：`--embed-host on` → **14 slots**；再 `--quant kv=seal2` → **16 slots**。
- `--draft-tokens 1`（+ `SEPPIA_MOE_DRAFT_OVERCOMMIT=1`）→ `max_active=16` 恰好装下、`rejected=0` → **输出有效**：`accept=0.62/rnd`，400 tokens / decode 7.411 s → **53.8 tok/s**（无 drafter 49.6 → +8%）。
- 更激进 `--draft-tokens 7`（Q4 tree）：`accept=4.47`、`tok_s=165.1`，但 `max_active=41 > 16` → `rejected 17136` → 引擎自己警告 `MoE overcommit overflow ... output for this request is invalid`，**不算数**。
- 下一步：让 slots ≥ 41（现在 16）。每 slot 65 MiB。可试压 `k_spec_reserve_bytes`（现 768 MiB，DFlash2 实测 heap 358.8 + commit 46 + scratch 46 + draft_ws 2.3 ≈ 453 MiB）→ 最多 +11 slots，仍不够 41；还得从 dense/PLE 再省。
- 配置（有效那次）：`--drafter hybrid --drafter-path <DFlash2> --quant kv=seal2 --quant draft=int8 --embed-host on --vram-budget 6gb --ctx 524288 --kv-grow on --kv-vram-tokens 8192 --kv-host-budget 5gb --draft-tokens 1` + env（host 34816/pin 26624, expert profile, SEPPIA_Q4_TREE* , SEPPIA_MOE_DRAFT_OVERCOMMIT=1）。测完已恢复 8083。

## §42 sm75 seppia + DFlash2：压 VRAM reserve 换到 30 slots；draft-tokens 3 → 69.2 tok/s（有效）

- §41 的 16 slots 下只能 `--draft-tokens 1`（53.8 tok/s）。
- 改常量重编译 sm75：`src/engine/options.h` `k_vram_margin_bytes` 512→128 MiB；`src/models/qwen4/placement.h` `k_runtime_reserve_bytes` 768→512、`k_spec_reserve_bytes` 768→512。
  → **moe-cache 30/256 slots × 40 层（1.95 GiB VRAM）**；`cuda free 0/6144 MiB`。
  - 副作用：`pruned_unembed_oom(x1: insufficient free VRAM for pruned unembed index)` → 初始化时 free VRAM 不够建剪枝索引 → 退回普通 unembed 路径（代码是 return，正确、可能慢些）。
- 扫 draft-tokens（同配置：`--drafter hybrid --drafter-path <DFlash2> --quant kv=seal2 --quant draft=int8 --embed-host on --vram-budget 6gb --ctx 524288 --kv-vram-tokens 8192 --kv-host-budget 5gb` + env + `SEPPIA_MOE_DRAFT_OVERCOMMIT=1`）：

| draft-tokens | max_active | rejected | accept | decode 400tok | tok/s | 有效? |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 16 | 0 | 0.62 | 7.411 s | 53.8 | ✅（§41，16 slots 时）|
| **3** | **29** | **0** | **1.28** | **5.762 s** | **69.2** | ✅ |
| 4 | 33 | 26 | 1.25 | 6.588 s | 60.6 | ❌ invalid |
| 7 | 41 | 688 | 1.28 | 6.933 s | 57.5 | ❌ invalid |

- 结论：30 slots 下 **draft-tokens 3** 是有效上限：accept 1.28、**69.2 tok/s**（无 drafter 49.6 → +40%）。draft 4/7 都是 rejected>0 的 invalid 数字。
- 下一步：想让 draft 更大 → 要更多 slots（每 slot 65 MiB）或先给 pruned_unembed 留出空间（cuda free 0）。测完恢复 8083。

## §43 「上 80」是真还是假：2060 PolyStrata 80+ 是真的；sm75 seppia 最高有效 71.9 没到 80

- **PolyStrata 8083**（刚重启，warm 前）：m400 ×3 中位 **81.35 / 82.85 / 84.91** → 80+ 复现，真。
- **sm75 seppia**（30 slots / DFlash2 hybrid / kv=seal2 / embed-host on / draft-tokens 3，§42 配置）复测 **71.3 tok/s, accept 1.42**（之前 69.2；同配置噪声 ±3%）。
- 再扫（每次重启 + sea prompt 400 tok）：
  | 试验 | tok/s | accept | max_active | 有效 |
  |---|---:|---:|---:|---|
  | base（draft 3, int8, 默认 tree 参数）| 71.3 | 1.42 | 29 | ✅ |
  | draft quant int4 | 62.8 | 1.10 | 29 | ✅ |
  | 激进的 tree cost（base 8.0 / node 0.5）| 67.1 | 1.22 | 31 | ❌ 1 rejected |
  | draft-tokens 2 | **71.9** | 1.15 | 24 | ✅ |
  | Q4_TREE_WIDTH 6 | 54.6 | 1.11 | 29 | ✅ |
- 结论：**sm75 seppia 目前最高有效 71.9 tok/s（draft 2）—— 没到 80**；能打出 165 的是 rejected>0 的 invalid（§41）。PolyStrata 的 82–88 仍是 2060 上的第一。
- 测完恢复 8083。

## §44 验收标准升级（v1.6.38）：多类速度套件 + qwen-local-eval 质量门

起因：用户转述 3080 反馈——「可预测性任务跑满 80+、复杂代码只有 30+、Strata 120+」，旧 headline（m400 sea 中位 82–88）只覆盖最轻的一类 prompt。新标准见 `docs/ACCEPTANCE.md` + `AGENTS.md §3.2`。

- 新工具：`tools/acceptance.mjs`（Node 流式，按类别统计；`--engine-log` 扫 rejected>0/invalid/overcommit/remap/OOM/error/warn/fallback，命中则该 run invalid 且整轮 FAIL）+ `tools/acceptance_cases.json`（8 题：predictable×3 / general×2 / complex_code×3）。
- **2060 多类基线**（repeat 1、max_tokens 400、temperature 0.4、warm 1 整轮、`--engine-log D:\HarnessWork\kvmem\native-8083.log`、8/8 valid）：

  | 类别 | n | median tok/s | min | max |
  |---|---:|---:|---:|---:|
  | predictable | 3 | 104.71 | 83.54 | 106.43 |
  | general | 2 | 78.63 | 71.51 | 85.74 |
  | complex_code | 3 | 90.46 | 78.92 | 92.92 |

  overall 88.10（min 71.51）；**worst_category = general 78.63 → 按新规 headline 只能用这个，不能再对外说「80+」**。
  注意：8 条全部 `finish_reason=length`（400 token 没写完，多条只有 reasoning、content=0）→ 这份是「裸 decode 含 reasoning」口径，不是完整回答速度；要验「复杂代码 30+」需 `--repeat 3` 与 `--max-tokens 1200–2000`（尚未跑）。
- **qwen-local-eval（质量门 Q4，非速度）**：2060 2060年12月20日 22:50–22:53 跑，API errors 0：none **3/16**（9 格式不符 / 2 结论错 / 2 无法判定，中位 1.211 s）、low **11/16**（4/1/0，1.790 s）、xhigh **8/16**（8/0/0，2.500 s）；台账 2/3（多轮1「收到。」多句号）；视觉/工具调用三档全过。参考机 3060 sample 3/8/5。数据 `docs/data/qwen-local-eval-2060-results.json` / `-xhigh.json` / `-notes.json`。→ 质量上 low 档最好。
- 第一次直接跑 bench.py 遇 `UnicodeEncodeError: gbk ... \u2212`（重定向 stdout 的 print）→ 加 `PYTHONUTF8=1 PYTHONIOENCODING=utf-8` 重跑成功（非 API 错误）。
- 原始基线：`docs/data/acceptance-2060-baseline.json`（20.7 KB；meta/runs/summary 全）。

## §45 §44 基线的瓶颈分析：general 慢在「接受率」不是每步开销（2026-12-20 22:5x）

取 §44 那 8 条实测的引擎日志（`native-8083.log`，`strata serve: prompt … generated 400 in … drafts accepted A of B`）：

| 类别 | 题 | prompt tok | accepted | token/步 | ms/步 | tok/s |
|---|---|---:|---:|---:|---:|---:|
| predictable | prime-table | 86 | 280/294 | 3.33 | 31.6 | 104.71 |
| predictable | countdown-7 | 104 | 261/294 | 2.88 | 27.1 | 106.43 |
| predictable | recipe-steps | 79 | 207/268 | 2.07 | 24.8 | 83.54 |
| general | ice-float | 60 | 209/273 | 2.09 | 24.4 | 85.74 |
| general | email-zh | 93 | 159/228 | 1.66 | 23.2 | 71.51 |
| complex_code | lru | 107 | 183/227 | 1.84 | 23.4 | 78.92 |
| complex_code | debug-intervals | 189 | 219/257 | 2.21 | 24.5 | 90.46 |
| complex_code | dijkstra | 124 | 224/255 | 2.27 | 24.5 | 92.92 |

（token/步 = 400/(400−accepted)；ms/步 = 400-token 耗时/(400−accepted)。）

- **ms/步 各题都在 ~23–25 ms**（predictable 接受多 → 一次验证的 token 多、步略慢到 27–32 ms），差别主要来自**每步接受几个 token**：general 1.66–2.09 vs predictable 2.07–3.33。
- → 要提 general 只能提接受率。**全局 MTP 旋钮已被扫完没增益**（window 8、mtp-window、CUM_SCALE 0.8–2.0/off、cache-bias、lookup…；m400 和 general 是同一类 prose）。这就是 78.63 的来源。
- 剩余可试（按优先级）：
  1. **思考档**：qwen-local-eval 质量门 low 11/16 最好（none 3 / xhigh 8）。在 acceptance 套件上 A/B `reasoning_effort=low`（请求级，已验 API 接受）：看 reasoning token 变少后「完整回答」的体感速度；测速口径不能变（同题/token 上限）。
  2. **seppia sm75**（DFlash2 draft 3 → 69.2 / draft 2 → 71.9）仍低于 general 78.63；要翻盘得把 slots 从 30 弄到 ≥41，draft 7 的 accept 4.47 才有意义。
  3. 先跑 `--repeat 3 --max-tokens 1200–2000`（未做）：现在 400 全是 finish=length 的裸 decode；若长回答/完整代码真掉到 30+，真正的优化目标在那。

## §46 生产 8083 的 max-context：1048576 → 131072（2026-12-20 23:14，修 1M 陷阱）

- **事故**：另一台电脑的 DSH 用 `/v1/models` 的 max_model_len=1,048,576 设 `contextWindow=1M` → 会话堆到 **487,919 tokens** → 请求 `finish:error`（0.5s，0 token）：`no VRAM for a prompt's buffers (2 MiB more)`（空闲仅 337 MiB，256 MiB reserve，差 2 MiB）。小请求仍 HTTP 200，服务没死。
- **原因**：`--max-context 1048576` 只是参数上限；6GB 默认配方实测 133K 就满（QUICKSTART 有写），但服务器 `/v1/models` 仍报 1M，客户端信了。
- **修**：Ctx 1048576 → **131072**：`kvmem\watchdog-8083.ps1`（2 处 `-Ctx`）、`start-8083.ps1`、`start-native-8083.ps1` 默认、`_upstream\poly15\strata-native-8083.json` 模板、`kvmem\native-8083.json`；备份 `*.bak-ctx131072-20261220`。重启 watchdog（新脚本）+ 引擎。
- **验证**：`/health` max_context=**131072**（status ok, loaded=true，重启 42s）；`/v1/models` max_model_len=**131072** / context_length=131072。
- 客户端建议：DSH 的 `contextWindow` ≤131072；还报 OOM 就 65536。1M 仍是特殊配方（§27），不是生产默认。

## §47 正式多类基线（repeat3 @ max_tokens 1200）+ reasoning_effort=low A/B

- 新工具参数：`tools/acceptance.mjs --reasoning-effort <v>`（默认不传字段；meta 记 `reasoning_effort_sent`）。
- `docs/data/acceptance-2060-repeat3-max1200.json`：valid=true / invalid=0 / errors=0，warm 1 轮，24 runs，367.3 s，`--engine-log` 带（0 suspicious）。

  | 类别 | n | median | min | max |
  |---|---:|---:|---:|---:|
  | predictable | 9 | 101.65 | 78.60 | 112.19 |
  | general | 6 | 81.72 | 78.97 | 87.23 |
  | complex_code | 9 | 88.40 | 81.03 | 97.55 |

  worst=general **81.72**（overall 85.69）；finish stop 15 / length 9（complex_code 9 条仍 length，但 24 条都出了 content）→ **「复杂代码 30+」在 2060 上没复现**（88.40）。
- `docs/data/acceptance-2060-effort-low.json`（repeat1 @400，reasoning_effort=low）：predictable 110.99 / general 71.77 / complex_code 84.36 vs baseline 104.71 / 78.63 / 90.46 → **low 档不提速**（+6.28 / −6.86 / −6.10）；worst 71.77。质量门 low 最好（qwen-local-eval 11/16）≠ 速度好。
- 未跑：max_tokens 2000 repeat1（被打断，无文件）。

## §48 双路并发复测（`--batch 2 --batch-mtp on`，16K ctx，2026-12-20 23:3x）

- 复现 §13.2 的双槽配置：`native-8083.json` + `--max-context 16384` + `--batch 2 --batch-mtp on`（8085 临时实例；`batch_slots=2`，expert_slots 1441）。2×1200 token 同时发。

| 场景 | 每路 | 合计 |
|---|---:|---:|
| 单路 1200 token | 70.95 tok/s（17.43 s）| — |
| 双路 r1 | 40.28 / 40.79 | **80.11 tok/s**（span 29.71 s）|
| 双路 r2 | 47.29 / 47.12 | **92.13 tok/s**（span 25.82 s）|

- 双路合计 80–92 vs 单路 71 → **+13%～+30%**（§13.2 当时是 76.8 → 102.7，+34%）。
- ⚠️ 这是「两个人同时用」的总吞吐；单路绝对 70.95 低于默认 128K 单槽产线（82–88）——因为双槽要 16K ctx + 更少专家（1441 vs 1643）。不是单路提速。
- 先试过在默认单槽 8083 上直接发两个并发：**被序列化**（r2 一个 4.66 s 完成、另一个 9.22 s 完成；aggregate 85.76 ≈ 单路）→ 单槽下并发没收益；要并发得配置 `--batch 2 --batch-mtp on`。
- 数据 `docs/data/dual-concurrency-2060-20261220.json`。测完 8083 已恢复（131072 loaded）。

## §49 02:00 两项：`--expert-swaps 384` 非法（上限 256）+ `--vram-physical` 复测无增益

- **`--expert-swaps 384`**：8085 没起来，engine exit 1；日志 `0 to 256 experts can be on their way into the cache at a time (-1: the default)` → **上限 256**，生产已是 256 → 不能加。
- **`--vram-physical` 复测**（8085，其他同产线）：loaded，expert_slots **1747**（基线 1643）、vram_free 336；6 次 m400 中位 **85.76 / 87.17 / 90.68 / 87.98 / 87.27 / 87.04**（mean 87.65） vs 恢复 8083 后基线 4 次 **86.53 / 87.23 / 87.31 / 89.84**（mean 87.73）→ **无稳定增益**（同早先 A/B 结论）→ 不采用。
- 结论：又两个旋钮排除；软件侧基本到顶（roofline 现实 85–90 tok/s）。剩余建议只有硬件：**加第 4 条 16GB 内存**（现 ChannelA-DIMM1 一条 + ChannelB-DIMM0/1 两条 = flex mode）→ 64GB 全双通道。
- 数据 `docs/data/0200-vramphys-m400-2060.json`；MFlashKV 复核见 `docs/research/MINIMAX-MFLASHKV.md`（2060/Windows 不兼容）。
- 测完 8083 已恢复（loaded、max_context 131072）。

## §50 换引擎：8083 生产切到 sm75 seppia v0.6.4（seal2 KV · ctx 1048576 · DFlash2 · draft-tokens 2 · 30 slots）

- 起因：PolyStrata `--kv` 只支持 fp16/q8_0/q4_0/nvfp4(SM80+)/int8/int8k/fp8，**seal2 等只有 seppia 有** → 用户拍板「那就换引擎」。
- **先试 8085**（§42 的 30-slot seppia 配置，但 `--ctx 524288 → 1048576`）→ loaded 43.1 s，kv seal2、1,048,576 tok、DFlash2+Suffix drafter、30 slots：
  - `--draft-tokens 3` → `max_active=32 > 30 slots` → `MoE overcommit overflow: 27 active expert misses had no free slot; output for this request is invalid` → **invalid**（m400p 中位 15.32）
  - `--draft-tokens 2` → **有效**：accept 0.96/rnd、decode 10.565 s / 400 token → **37.8 tok/s（decode 口径）**；client m400p 中位 18.8 / 19.31
  - 同配置 ctx 524288 时是 71.9 / 69.2 → **ctx 开到 1M 后短 prompt decode ≈ 37.8（约减半）**；还没用真正的长 prompt 测（只跑了 37 token 的 prompt）
  - 对比：PolyStrata 的 1M 深上下文 19 tok/s（是真实 1M prompt 的 decode；语境不同只作参考）
- **切换**：`.engine-mode` = `seppia`；`start-8083.ps1` 加 `elseif ($mode -eq 'seppia')` → 新 `start-seppia-8083.ps1`；`watchdog-8083.ps1` 的 Test-Health 接受 strata-poly/**seppia** 进程、Stop-Engine 也杀 seppia、young 判断含 seppia。备份 `*.bak-seppia-20261221`；watchdog 已重启（新 pid 19472）。
- `start-seppia-8083.ps1` 关键 args：`serve <model> --drafter hybrid --drafter-path DFlash2 --quant kv=seal2 --quant draft=int8 --embed-host on --vram-budget 6gb --ctx 1048576 --kv-grow on --kv-vram-tokens 8192 --kv-host-budget 5gb --draft-tokens 2 --port 8083 --host 127.0.0.1 --vision off`；env：`SEPPIA_HOST_RAM_MB=34816`、`SEPPIA_HOST_PIN_LIMIT_MB=26624`、`SEPPIA_MOE_DRAFT_OVERCOMMIT=1`、`SEPPIA_EXPERT_PROFILE=...expert-profile-40x256.bin`、PATH 加 cuda-13.5 DLL 目录。
- **验证**：`/health` → `{"status":"ok","model":"qwen4-35b-a3b",...}`；`/v1/models` → `max_model_len: 1048576`, `input_modalities:["text"]`；ready 40.7 s；PriorityClass High。
- ⚠️ 警告：sm75 是兼容层仿真（数值正确性还没跑质量门）；`--vision off`（input_modalities 只有 text）；model id 从 `qwen4-35b-a3b-abliterated-ud-iq4_xs` 变成 `qwen4-35b-a3b`。
- 回滚：`.engine-mode` 写 `native` → 重启 watchdog/引擎。

## §51 seppia 1M 生产补齐：model id 还原 + vision 开回 + 28 题质量门（2026-12-21 13:25）

- 用户点名的四条 caveat 的处置：
  - **sm75 数值正确性** → 28 题质量门 `kvmem/bench/bench2-8083-effort.mjs --port 8083 --maxtok 400 --out docs/data/seppia-1m-28q.json`：**27/28**（逻辑 lo3 content 空：400 token 全花在 reasoning）。`--maxtok 1200` 重跑 → **28/28**（`docs/data/seppia-1m-28q-maxtok1200.json`；数学 9/9 逻辑 4/4 代码 6/6 知识 6/6 指令 3/3，genTps 39.26，avgTok 82.5）。lo3 单问 1200 → content "**2**" 正确。→ 是 400 token 截断，不是算错；但「28/28」只在 maxtok 1200 达成（400 时 27/28，必须写明）。
  - **vision off** → `--vision C:\kvmem-models\qwen4-iq4xs\mmproj-F16.gguf` 开回：`/v1/models` input_modalities `["text","image"]`；发一张写着 42 的 PNG → 回 "42"（content）正确；moe-cache 30 slots 不变；banner ready 43.0 s。
  - **model id** → `--model-id qwen4-35b-a3b-abliterated-ud-iq4_xs` 还原：/health model 与 /v1/models id 都是旧 id。
  - **回滚** 仍：`.engine-mode` 写 `native` → 重启 watchdog/引擎。
- 改的脚本：`kvmem/start-seppia-8083.ps1`（备份 `start-seppia-8083.ps1.bak-before-vision-20261221`）；watchdog 之前已支持 seppia。
- **仍未达到**（如实）：真 ≥1M token prompt 在 seppia 上**未测**；1M 不掉速**未达标**（短 prompt decode 37.8 tok/s，client m400p 18.6；同配置 ctx 524288 时 71.9）。

## §52 真 ≥1M token prompt 实测（seppia ctx 1048576）：1M 跑通，但掉速 ~60% → 未达标（2026-12-21 13:36–14:41）

- 命令：`node D:\HarnessWork\_needle_1m.mjs 8083 860000 300`（node:http，无 headers timeout；needle 在 63% 深度）；prompt **1,029,081 tokens**（usage.prompt_tokens），HTTP 200，finish stop，**needle 命中**「7Q4-棒槌-9157」（content 139 chars，reasoning 0）。
- timings：prefill 3,904.28 s（65.07 min）@ **263.58 tok/s**；decode 84 token / 5.586 s = **14.86 tok/s**（spec 40 rounds，draft accepted 43）；wall 3,910.3 s（65.2 min）。
- 对比（同一引擎/配置的短上下文 400 token）：engine decode **35.9–37.8 tok/s** → **掉 ~60%**；ctx 524288 短 prompt 71.9 → 掉 79%；PolyStrata general 81.72 → 掉 82%。
- 另测：ctx 设置本身已有代价（ctx 1048576 短 prompt 37.8 vs ctx 524288 71.9 = −47%）。
- 按 AGENTS §3.3 1M 验收线：**真 1M = 通过；掉速 ≤10% = 不通过 → 1M 未达标**，不得称「1M 可用 / 1M 不掉速」。
- 数据 `docs/data/seppia-1m-needle-20261221.json`。

## §53 1M 掉速的一个小实验：SEPPIA_KV_PREFETCH_MB=0 → 无效（2026-12-21 14:45）

- 试：`SEPPIA_KV_PREFETCH_MB=0`（关掉 kv-prefetch host-tail staging 128 MiB x2）→ 重启 → 同 ctx 1048576 短 prompt m400：engine decode 400 token / 11.471 s = **34.8 tok/s**（client m400p 17.74），默认（128 MiB prefetch）是 **35.9** → 无增益，**回滚**。
- 结论：ctx 1M 的短 prompt 掉速不是 prefetch staging 造成的。
- 观察（未修完）：watchdog 的 Wait-Ready 在 seppia 模式下没记 'serving again'（最后 13:24:47 / 14:49:44 两次超时）；手工重启 watchdog（14:56:12，PID 21396）后 health ok。待查。

## §54 抄 Basalt 的 suffix-draft 思路：SEPPIA_SUFFIX_MIN_LEN=4 → 无效（2026-12-21 15:03）

- 看了 Hexue3/qwen4-basalt-optimized（RTX 5060 Ti 8GB、sm_120、i5-14600K）的调优笔记：route-tail-skip 6 / DFlash2 / suffix-draft 3→6 / gu8 AVX-VNNI 融合 等；它的 1M 实测也只有 29.3 tok/s（瘦身后 512K 19.6–34.3），并自认推荐 512K。照抄不了（只编 sm_120、要 AVX-VNNI、NVFP4 pack），只试可借鉴的 suffix-draft 阈值。
- seppia 的 suffix drafter（prompt-lookup）阈值是 `SEPPIA_SUFFIX_MIN_LEN`（默认 **8**，k_suffix_max_tokens 7）。试 **4**：m400 client 中位 17.77，engine decode 11.166 s/400 = **35.7 tok/s**，accept 0.95 —— 默认是 35.9 / 0.96 → **无变化**（该 prompt 没有 suffix 命中，阈值动了也没用）。已回滚（去掉 env）。
- 观察：watchdog 在 seppia 模式下 Wait-Ready 始终没记 'serving again'（超时 15:09:45），每次都要手工重启 watchdog：15:11:55 PID 7852（health ok）。待查。

## §55 回退到上一任 PolyStrata（ctx 131072 日常 128K）— 2026-12-21 15:15

- 用户要求「上一任 PolyStrata 去试试」→ `.engine-mode` 写 `native` → 杀 seppia → watchdog 走 start-native-8083.ps1：
  - loaded **60 s**；`/health` max_context **131072**、images **true**、status ok；`/v1/models` id `qwen4-35b-a3b-abliterated-ud-iq4_xs`、max_model_len 131072；strata-poly PriorityClass High。
  - m400：#1 **79.23**（76.79/84.54/79.23，冷）→ #2 **87.71**（87.71/91.6/83.39）→ 复现 82–88 水平。
- seppia 配置保留：`.engine-mode` 写 `seppia` → 重启回 sm75 seppia（ctx 1M，seal2，35.9–37.8 engine decode）。KVMem 也可写 `kvmem`。
- 1M 特殊配方（ctx 1048576 + `--vram-reserve-mib 512` + `--kv-resident 32768`）本轮**没重跑**（prefill 需 ~3h21m）；旧测 1,044,507 token → 19.0 tok/s decode。
## §56 ThinkBook 16 G6+ IMH 结项归档（2026-12-21）——「能跑到 99 的方案」= 128K + warm

- **能跑到 ~99 的配置 = 128K 上下文**（`--max-context 131072`）+ poly15 原配方（§32）+ AC 供电 + Windows 高性能电源方案 + 进程 priority High + **连续运行 5–10 分钟（warm）**。m400 中位 94–99：95.0 / 93.32 / 94.8 / 94.35 / 98.93；单次峰值 **107.64**；重启冷态 81–84。
- 当前默认（格式化前 8083 在跑）＝ **BasinKV 512K 档**（`--max-context 524288` + `--basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant wht_int4`）：126K→94.8 / 329K→61.3 / 500K→65.2 tok/s；prefill 变慢（720.7 / 309.0 / 225.3）。
- 1M 档（`--max-context 1048576 --vram-reserve-mib 512 --kv-resident 32768`）：prefill 744.8 tok/s、decode 14–16。BasinKV 1M 加载 OOM（§52 补充）。
- seppia v0.8.2 在 4060 8GB：带 drafter 需 4320 MiB VRAM 起不来；`--drafter none` + `SEPPIA_HOST_PIN_LIMIT_MB=18000` 可加载 → **m400 27.69 tok/s** → 不如 BasinKV。
- **全部配置 / 脚本 / 结果进库**：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-128k.json`（~99 方案）、`native-8083-basinkv-512k.json`（默认）、`native-8083-basinkv-256k.json`、`native-8083-1m-kvres.json`、`configs/thinkbook-16-g6-plus-4060-8gb/bench/thinkbook-results.md`（全量汇总）、`bench/*`、`tools/needle.mjs`。

## §57 KVMem 真 ≥1M token prompt 实测（2026-12-21 15:29–16:18）：decode 47.3 tok/s，掉速 18.9% → 仍未达 ≤10%

- 切换 `.engine-mode=kvmem` → start-kvmem-8083.ps1（脚本里 Context 写死 1048576；HostMiB 16384）；`/v1/models`: id `kvmem-polystrata-qwen4`、max_model_len 1048576、input_modalities text,image。
- 短上下文：m400 client 中位 **64.51 / 65.58**；server timings（300 token 非流式）predicted_per_second **58.3**。
- **真 1M**：prompt **1,029,081 tokens** → HTTP 200，needle「7Q4-棒槌-9157」命中，finish stop，content 155 chars，reasoning 0。
  - prefill prompt_ms 2,916,057.8 → **2,916.06 s = 48.60 min** @ **352.9 tok/s**
  - decode predicted 95 token / 2,007.4 ms → **47.3 tok/s**（draft_n 48 accepted 40）
  - wall 2,919.4 s（48.66 min）
- 对比：同口径短上下文 58.3 → **−18.9%**（未达 ≤10% 线）；相比 seppia 1M **14.86** → **3.18×**；PolyStrata 1M 19.0 → **2.49×**；prefill 48.6 min（seppia 65.1 min、Poly 3h21m）。
- 结论：**KVMem 是目前 1M 最快的（47.3 tok/s）**，但仍未达 ≤10% 的掉速线；短上下文 64.5 比 PolyStrata 的 87.7 慢。
- 数据 `docs/data/kvmem-1m-needle-20261221.json`。
- 另：watchdog 的 Test-Health 已加「python serve.server 进程也算」（KVMem 模式用；备份 watchdog-8083.ps1.bak-kvmemhealth-20261221）；watchdog 重启（16:18:37，PID 14612）。

## §58 界面按真实速度更新（dashboard-v3 进 GitHub；停掉「上次 87.3」旧数）— 2026-12-21 16:4x

- 用户截图：8095 面板「解码速度 87.3 tok/s · 本次启动暂无 ≥150 token 请求 · 上次 87.3」「最近请求 02:07 的行」——那是上一任 PolyStrata 会话的旧数（当时 87.3；现产线 KVMem 是 64.5）。
- 改（本机 `D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs` 与仓库 `dashboard/dashboard-v3.mjs` 同步）：
  - `latestV` 只在本次启动内取（`inSess`）；无 ≥150-token 样本时显示「本次启动暂无 ≥150 token 请求 · 点「跑分」测」，不再显示旧会话 87.3。
  - 「最近请求」只列本次启动的（`reqs.filter(inSess)`），reqTag 只数本次启动。
  - 8095 重启（新 PID 19496），页面含新文案。
- 当前（KVMem 启动 since 15:22:58）应显示：本次启动近 8 次中位 **64.21**（65.0/63.0/65.9/67.1/63.7/64.2 + 300-token 55.8）。
- 仓库补上**完整版面板** `dashboard/dashboard-v3.mjs`（之前只有便携版 `panel.mjs`）；README 面板节/hero/decode 表改成当前 KVMem 真实数字（旧 81.7 / 75–84 标成 PolyStrata 时期）。

## §59 状态订正：16:23 从 KVMem 切回 PolyStrata 原版（+ 子代理 poly-autotune 起步）— 2026-12-21 16:23/18:21

- 15:22–16:22 期间 8083 = KVMem（§57）。**16:23 起 `.engine-mode=native`**，loaded 54 s，max_context **131072**、images true、model `qwen4-35b-a3b-abliterated-ud-iq4_xs`。
- 16:25 起子代理 **poly-autotune** 自主调优 PolyStrata 原版：在 8085 临时实例跑变体（18:15 起 `.paused`、8083 暂停、8085 loaded 131072）；结束会还原 8083 native。
- v1.6.55 的 README hero 还写「15:22 起 KVMem」→ 已订正为 PolyStrata 原版。
- 项目定义（README §「大肥鱼引擎是…」）：**大肥鱼引擎 = 给这几台机器各自定制的「最优内核 + 最优引擎」的合集（引擎库）；每台机器一份定制，别人能照着型号套上**（2026-12-21 用户更新；旧句「PolyStrata 的适配配置集合，不是推理引擎」已废）。

## §60 PolyStrata 原版 128K 自主调优（子代理 poly-autotune，16:25–18:26）：无赢家，不采纳

- 方法：8085 临时实例、同一 harness、每臂 fresh-profile 同起点；最后 8083 已还原 native PolyStrata（loaded、131072、images true、PriorityClass High，config 无 --route-top；.paused 已删）。
- 基线 m400 中位 **86.55 / 88.56 / 87.23 / 85.48**（±2 噪声）。「**route-top 6**」→ **88.62 / 91.12 / 88.88 / 89.21**。
- route-top 6 的其它门：28 题 **28/28** @1200（avgTok 98.3/103.6 vs 基线 92.4）；acceptance repeat3@1200 **三档全快**: predictable 106.56 (base 101.65) / general 83.55 (81.72) / complex_code 92.30 (88.40)，valid=true invalid=0。
- ⚠️ 但 **bench_v2（thinking off）掉穿**：基线今天实测 67/100、macro 67.5；route-top 6 = **57/100、56.3**（−10 题 / −11.2 pt，FAIL）；route-top 6 + `--tail-renorm` = 64/100、65.2（−3 题 / −2.3 pt，FAIL）。route-top 5 更是 28 题 27/28（co3 错）→ **不采纳**。
- 其余 30+ 臂全部 ≤ 基线或 +1%（噪声内）：skip-weight 0.05–0.15、cache-bias-from-rank 1/2、draft-vocab 65536、draft-cache-boost 1.5、mtp-window 7、window 7、draft-head-q4/screen off、CPU_SPIN_US 0/20000、GR_FUSED=1、tail-skip 3(+renorm)、tail-renorm 等 → 不采纳；**没有 ≥+3% 且质量不掉的候选**。
- 下一步（用户 18:25 新指标）：这台 2060 **≥512K 上下文、decode ≥60 tok/s（最好 80，1M 更好）**——子代理已转向 512K/1M。

## §61 上游更新检查（2026-12-21 20:40）＋ 今晚目标：2060 ≥512K、≥60 tok/s（最好 80、1M）、精度必须 Q4

- **PolyStrata**：最新 release 仍是 v0.2.20-poly.16（12-17）——之前测过（§23：m400 81.45 vs poly.15 80–84，无提升；28题 28/28）。main 自 poly.16 后 94 commits（到 12-21）几乎全是 Apple Metal / AMD HIP；唯一「Qwen4 QSA 256K decode optimization」#938 是 Metal-only；CUDA 只有 parity 修复 → **没有可捡的 CUDA/Qwen4 长上下文新优化**。
- **KVMem**：最新 v0.20.poly2（12-13）底层是 PolyStrata poly.13，比我们用的 v0.20.poly1（poly.15 底座）更旧 → 不算升级，不换。
- **seppia**：最新 v0.8.2（12-20）> 我们 sm75 移植的 v0.6.4（run40 48f951d + sm75 兼容层）；v0.8.x 主要是新卡的改进，无 sm75 build，重移植成本大；且 seppia 1M 14.86 是三家最慢 → 不作为主线。
- 结论：底座维持 PolyStrata poly.15（128K 产线）+ KVMem v0.20.poly1（512K/1M 候选）。**今晚：在 KVMem 上冲 512K ≥60、最好 1M；模型精度必须 Q4（UD-IQ4_XS），不许换 IQ3/IQ2 换速度。**
- 用户 2026-12-21 20:40 原话目标：这台 2060 —— 512K 至少、最好 1M；速度至少 60、最好 80；精度要 Q4 必须 Q4；有一晚上。

## §62 BasinKV 512K 达标：真 532,501-token prompt decode 63.0 tok/s（2060 6GB，Q4）— 2026-12-21 21:02–21:51

- 用户 20:40 目标：2060 ≥512K、decode ≥60（最好 80）、**精度必须 Q4（UD-IQ4_XS）**。MiniMax MSA2/MFlashKV 思路的 2060 适配 → 用 PolyStrata 自带 **BasinKV**（稀疏 KV offload + lookahead prefetch）。
- 配置（`docs/data/basinkv-2060-512k-config-20261221.json`，8085 临时实例，poly.15 native exe）：`--max-context 589824 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 512 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen --expert-profile ... --prompt-batch 2048 --vram-physical --basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant wht_int4`
  **去掉 `--kv q8_0`**（basinkv 要求 omit --kv）；max-context 用 **589824** 而不是 524288（532,501 prompt + 生成 > 524288 → HTTP 400）。
- 实测（`docs/data/basinkv-2060-512k-needle-20261221.json`，`node _needle_1m.mjs 8085 445000 300`）：prompt_tokens **532,501** · HTTP 200 · needle ok · prefill **2873.4 s @185.3 tok/s** · decode `timings.predicted_per_second` **63.0**（125 tok / 1985.6 ms；drafts 66/87；expert cache hit 87.6%）→ **≥60 达标**。
- 同配置短 prompt m400p **83.6 / 85.51**；loaded 61.4 s；experts 1445/10496 in VRAM（2.3 GiB）；BasinKV 日志 `Qwen4 BasinKV: 11 attn layers, resident 2048 tok (4 sink + 112 sparse + 12 local, B=16), cap=8, index=sphere (alpha=0.25, beta=0.10), host=wht_int4, UVA=on | GPU 140.7 MiB (hot 44.0 + idx 93.5 + meta 3.2), pinned RAM 2904.0 MiB`。
- ⚠️ prefill 很慢：开头 ~437 tok/s 一路降到末尾 ~70 tok/s（48 分钟；KVMem 同长度 27 分钟）→ **只证明 decode 63.0，不是说 512K 全场景都快**。
- 对比 KVMem 512K 调参（`docs/data/kvmem-2060-512k-b64q256-needle-20261221.json`）：最好 **57.2**（reserve256+BlockTokens64+QueryMaxTokens256）；默认 53.6；reserve256 53.4；b64q128 47.3。

### 已查的 GitHub issue（2026-12-21 23:58）
- **#728**（closed；poly.15 已修 #729）：DenseTc prompt scratch 缺 VRAM headroom → prompt read 慢 ~35% → 我们 poly.15 已含修复（未设 STRATA_POLY_DENSE_TC_KEEP=0）→ 排除。
- **#818**（poly.16 用 26cdc8573 修）：poly.15 sm_75 Qwen4 decode −13%（MTP window 8）→ poly.16 gate 掉；我们实测 `--mtp-window 4` 80.44、poly.16 128K 81.45 无增益。
- **#920**（open，HIP）：每 4 个 prompt batch 有 1 个跑 QSA attention kernel，占长 prefill 16–18%。
- **#573**（open）：BasinKV/nvfp4 长 prefill 偶发 Xid 13。
- 接下来队列：BasinKV **1M**（在跑）→ **256K ≥80** → poly.16 BasinKV 复测 → Qwen4-8G-Turbo **Phase 8**（12-19 patch）→ rk4v4 512K；seppia **v0.8.2→sm75** 移植（源码级已完，等 build）。
- **更正（2026-12-22 00:17）**：Qwen4-8G-Turbo 的 `native/qwen4-sm89.patch` 自 v1.1.1-turbo 起**没变过**（blob `d0716fbb`，sha256 `c4686a3f…`，285,348 B —— 之前说的「279 KB」就是它，285348/1024=279）。12-19 的「Phase 8」只改了 build-info / README / python 网关，**没改 native patch** → 这个 patch 我们 12-18/19 已测过（默认 m400 80.3 ≈ stock poly.15 80.15；带它 env → 28.96 更慢，`kvmem/reports/qwen4-8g-turbo-sm75-20261218.md`）→ **Phase 8 复测取消，从队列去掉**。

### 版规（用户 2026-12-22 00:08）
- **以后版本更新要加时间**：CHANGELOG 标题 `## vX.Y.Z — YYYY-MM-DD HH:MM`（Asia/Shanghai 24h）；README / ITERATIONS 同版本日期也写 `YYYY-MM-DD HH:MM`；`tools/upload_gate.mjs` 已强制。

## §63 BasinKV 1M 跑通：真 1,029,081-token prompt decode **52.0 tok/s**（2060 6GB，Q4 不变）— 2026-12-22 00:40

- 配置 = 512K 那条同款（`docs/data/basinkv-2060-512k-config-20261221.json`），仅 `--max-context 1048576`（BasinKV 全开：resident 2048 / cap 8 / index sphere / wht_int4）；load 65.2 s，experts 1218 in VRAM。
- **真 1,029,081-token prompt**：HTTP 200、needle ok（`7Q4-棒槌-9157`）· prefill **10049.7 s @102.4 tok/s**（2h47m；速度从 ~339 掉到 ~56）· decode **52.0 tok/s**（116 tok / 2232.7 ms；drafts 63/78）· wall 10052.4 s。
- 对比：KVMem 1M 47.3 → BasinKV 1M **+9.9%** 但仍 **<60** → 1M 目标未达（512K 的 63.0 仍是 ≥60 达标点）。
- 掉速：同配置短 m400p 83.6/85.51（~84.55）→ 1M 52.0 = **−38.5%** → **未过 ≤10% 线**（AGENTS §3.3：>10% 必须写未达标）。
- 证据：`docs/data/basinkv-2060-1m-needle-20261222.json`（`tune2\bk1-1m-needle.log`）。
- 下一步：**BasinKV 256K**（TARGET 220000 → ~263,259 tok）看是否 ≥80；不到就调 cap/resident/index/quant/reserve/prompt-batch/window。

## §64 BasinKV 256K：真 263,283-token prompt decode **60.3 tok/s**（2060 6GB，Q4 不变）— 2026-12-22 00:55

- 配置同 512K 配方（ctx 589824、prompt-batch 2048、reserve 512、vram-physical、basinkv resident 2048 cap 8 sphere wht_int4、无 --kv）。
- 真 prompt **263,283**：HTTP 200、needle ok · prefill **822.1 s @320.3 tok/s** · decode **60.3**（84 tok / 1392.0 ms；drafts 42/52）· experts 1198 in VRAM · load 64.5 s。
- **目标 ≥80 未达**；与 512K 的 63.0 几乎一样 → depth 效应弱，相对短 prompt 83.6 的 **~25% 代价来自 BasinKV 自身**。
- 下一步（等 seppia smoke 让出 GPU）：调 BasinKV cap（8→4→2）、resident、index、quant 等，拿真 ~263K prompt 验证。
- 证据：`docs/data/basinkv-2060-256k-needle-20261222.json`。

## §65 seppia v0.8.2 → sm75 移植：编译成功 + 冒烟通过（无 drafter，ctx 65536）— 2026-12-22 01:01

- 构建：`D:\HarnessWork\_seppia\src\seppia-v082-sm75\seppia-0.8.2\build-sm75\seppia.exe` 311,630,848 B，sha256 `2856221D86DDE920C2709C070839BE029495D11C9FB64208A54ABBEC192C70F3`（00:46:11）；`ninja -j6 seppia.exe` NINJA_EXIT=0（4.5 分钟）；patch `v082-sm75.patch` 135 files（123 个只加 sm75_compat include）；`PORT_NOTES.md`。
- sm75 改动：sm75_compat.cuh（软件 bf16/half2、__hmax2/__hmin2/__habs2）；mma k16→2×k8、k32 s8→dp4a+shuffle、cp.async→sync；pruned_unembed b1 xor→shuffle+popc；GDN 的 mbarrier/tf32 prefill guard 掉走 chunk32 fallback；nemochonk mbarrier guard。**未移植 run40 fork 的 extras**（--kv-vram-tokens、SEPPIA_MOE_DRAFT_OVERCOMMIT、SEPPIA_Q4_TREE*、expert profile 等）。
- ⚠️ 上游 v0.8.2 `seppia plan` 在 6GB 上装不下旧 run40 配置：`--drafter hybrid` + draft int8 + ctx 524288 → **INFEASIBLE**（need 4320.0 MiB, available 1268.0 MiB；v0.8.2 有 drafter 时 max_decode_m=8 → min live slots 64）；`--drafter none` + ctx 524288 → INFEASIBLE（KV+headroom 1835.5 MiB > 892.4 MiB）。feasible: `--drafter none --ctx 262144 --vram-reserve 128M --prefill-chunk 512`（未跑）。
- **能跑的冒烟配置**（load 28.1 s）：`--drafter none --quant kv=seal2 --embed-host on --vram-budget 6gb --ctx 65536 --kv-grow on --kv-host-budget 5gb --vision off --vram-reserve 128M` → moe-cache 29/256 slots ×40 layers（1.95 GiB VRAM、16.70 GiB pinned host）；短 prompt decode **34.24 / 34.29**（engine timings，400 tok；默认 reserve 17/256 时 28.78–30.48）。内容 sane（中文）。
- 未做：质量门、512K/1M prompt（plan 不可行）、drafter 速度、vision。
- 找回 DFlash2/512K 需要再移植：把 fork 的 host-KV split（--kv-vram-tokens）搬回来；放宽 max_decode_m=8 的 planner；gguf 格式的 CPU-miss compute。

## §66 BasinKV 256K cap 扫描：**cap8 是甜点（60.3），cap4 39.6，cap16 45.2**（2026-12-22 01:35）

- 真 263,283-token prompt，全部 needle ok；配置同 512K 配方（仅 cap 变）：
  | cap | decode tok/s | drafts | expert hit | prefill |
  |---:|---:|---|---:|---|
  | **8** | **60.3** | 42/52 | 87.8% | 822.1 s @320.3 |
  | 4 | 39.6 | 57/72 | 88.3% | 818.0 s @321.9 |
  | 16 | 45.2 | 44/67 | 88.8% | 822.6 s @320.1 |
- → **cap8 是甜点；调 cap 不是到 80 的路**（256K 目前最好仍 60.3）。
- 原始：`docs/data/basinkv-2060-256k-cap-scan-20261222.json`（cap4/cap16 从 `tune2\logs\bk-256k-cap*.out.log` 的 `strata serve: prompt ...` 行摘出）。
- 下一步（用户 01:27 指示）：cap8 配置上 `--threads` 10/8/14/16 short m400p 快筛 → 最好上真 263K；采 `/metrics` hardware.cpu / expert hit / PCIe rx,tx 增量；试 ProcessorAffinity=0x00FF（8 物理核；i7-10700 无小核）。

## §67 线程 / CPU 采样：降低 --threads 无收益（2026-12-22 01:44）

- 用户 01:24–01:27 指示：降 CPU 线程、看 CPU 是否吃满、内存带宽、专家命中率；拉到 80–90%；绑大核；提频；看内存频率/交换效率。
- 采样（cap16 256K prefill 期间）：`/metrics` hardware.cpu **44.9–55.5%**；Get-Counter 全机 41–48%；每核平均 43.5% / 最高 **62.8%**（16 逻辑核）→ **CPU 没吃满**。GPU util **100%**、164–171 W（limit 170）、76°C → GPU 侧满。
- **i7-10700 = 8 核 16 线程全同构大核（无小核/E-core）**；负载时 `% Processor Performance` 145%（≈4.2 GHz）；电源方案=高性能、最小处理器状态 100%。内存 3 条 DIMM 都跑 **2933**（i7-10700 官方 max DDR4-2933，B460 无 XMP）→ 不能提。PCIe gen3 x16（2060 max）。
- host 内存带宽估算（cap8，hit 87.8%）：320 expert 载入/token × 12.2% miss × 1.66 MB = 64.8 MB/token × 60.3 = **~3.9 GB/s**（理论 46.9 的 ~8%）→ 远没吃满。
- **threads 快筛**（cap8 256K 配置，m400p 中位，rounds 2-3）: **t10 79.08 / t8 79.52 / t14 80.16 / t16 78.48**；同配置早先 t12 是 83.6/85.51（机器漂移；本轮四臂都 78–80）→ **降 threads 没收益；t14 最好也只是噪声级**。CPU 利用率低不代表有得赚。
- 已停手把 GPU 让给 seppia-sm75-port（round-2 host-KV tier smoke）；之后继续绑 8 物理核（0x00FF）/PCIe 采样/prefill ≥1000。

## §68 seppia v0.8.2 sm75 本土化第二轮：drafter + ctx 524288 可行并跑通（33–35 tok/s）— 2026-12-22 01:56

- 改动（in-tree，见 `…\seppia-v082-sm75\ROUND2_NOTES.md`；patch 150 files +717/−28 sha 3774A99A…；exe 311,616,000 B 01:46:54 sha256 F0885ECD…）：
  1. **host-KV tier**：`--kv-vram-tokens N`（+SEPPIA_KV_VRAM_TOKENS）plumb 进 Options/args/RuntimeConfig/PlanRequest/memory_plan；memory_plan 只算 N 个 hot KV token 为 VRAM demand，其余进 host pin budget；qwen4 allocate_state 的 4 个 KV heap 设 host tail（fork 的 set_host_tail / device_grow_delta / CU_MEM_LOCATION_TYPE_HOST VMM tail）。
  2. **planner**：`max_decode_m = has_drafter ? clamp(1+draft_tokens,2,8) : 1`（原 flat 8）→ draft-tokens 2 → min slots 64→24（MoE need 4320→1720 MiB）。
- `seppia plan` **FEASIBLE**：ctx 524288 seal2 embed_host on；DFlash2 int8 + Suffix；gpu static 2.44 GiB、experts 1.82 GiB（1049 slots）、scratch 370.9 MiB、floor 128 MiB。
- 运行（`start-v082-8085-v2.1.ps1`）：`--drafter hybrid … --ctx 524288 --kv-vram-tokens 8192 --kv-host-budget 5gb --draft-tokens 2 --vram-reserve 128M --prefill-chunk 512`；ready 44.8 s；`kv-vram-tokens 8192 -> KV split 8192 VRAM + 516096 host-pinned RAM`；moe-cache 27/256 slots ×40（1.80 GiB）。
- 冒烟（engine timings）：sea 32→293 tok **32.24 tok/s**（accept 0.98/rnd）；m400 harbor 400 tok：**33.47 / 35.07 tok/s**（accept 0.92–0.93/rnd）；draft-tokens 1 → 34.88（0.69/rnd）。内容 sane。
- ⚠️ **比旧 run40 的 71.9 慢**：per round ~57 ms (m=3) vs ~30 ms old；accept/rnd 0.92 vs 1.15；slots 27 vs 30 → **原因未查**（下一挖：verify-forward 成本 / tokens=3 的 MoE path / 新 GDN fallback）。
- ⚠️ 未验：KV 超过 8192 hot 窗口的真实 512K/1M prompt（host-tail 映射**没跑过**）、质量门、vision off、GGUF CPU-miss compute 未做。

## §69 预填充 prefill 基线 + prompt-batch 2048：853.4 → 902.5 tok/s @16K（未到 1000）— 2026-12-22 02:00

- 用户 00:50 新目标 **prefill ≥1000 tok/s**；`prefill_bench.mjs` 同口径（log_read；tiers 4096 / 16384；2060 原生 128K 配置，max_context 131072）。
  | 配置 | 4096 档 | 16384 档 |
  |---|---|---:|
  | 生产默认 pb1024 | prompt 4,909 → **763.0** | prompt 16,920 → **853.4**（TTFT 19.87 s）|
  | `--prompt-batch 2048` | prompt 4,887 → **844.5** | prompt 16,948 → **902.5**（TTFT 18.83 s）→ **+5.8%** |
- 仍 **没到 1000**。后续臂（等 GPU）：prompt-batch 4096、+prefill-prefetch、+threads16、+stage-read-mib 4096。
- 原始：`docs/data/prefill-2060-pb1024-20261222.json`、`docs/data/prefill-2060-pb2048-20261222.json`。

## §70 prefill 扫描（16 臂，16K 档）：最好 **908.8**，离 1000 还差 ~10% — 2026-12-22 02:36

- 口径：`prefill_bench.mjs`（log_read；4096 / 16384 档）；prompt-batch 2048 为基准；16K 档 prompt ~16,400–16,950；slots 1590–1617。
- 16K 档（tok/s）：pb1024 845.2（另轮 853.4）· **pb2048 886.2 / 902.5** · pb4096 735.6 · pb2560 905.0 · pb3072 893.3 · `--vram-physical` 906.0 · **`--stage-ring 1 --stage-next 1` 908.8** · `--stage-ahead 2048` 905.4 · `--stage-read-mib 4096`(pb4096) 833.7 · `--prefill-prefetch` 791 · `--threads 16` 741 · `STRATA_POLY_THIN_PREFILL=1` 875.5 · `STRATA_POLY_STREAM_STAGE=1` 881.8 · thin+stream 880.3。
- 4K 档 ~840–850（pb2048 844.5；stage-ring 844.9）。
- → 最好 ~**906–909**（pb2048 + vram-physical / stage-ring 同一水平 ±2 噪声）；**离 1000 还差 ~10%，目前没找到上 1000 的旋钮**。
- 下一步：组合臂（pb2048+vram-physical+stage-ring+stage-ahead2048+stage-read-mib4096）+ poly.16 prefill 快测；回 BasinKV 256K 的 resident/index/quant/hot-quant 扫描 + BasinKV 512K 质量门。
- 原始：`docs/data/prefill-2060-pf*.json`（16 臂）。

## §71 BasinKV host KV **int8**：256K decode **69.7 tok/s**（+15.6% vs wht_int4 60.3）— 2026-12-22 03:49

- 真 263,283 prompt：`--basinkv-kv-quant int8`（其余同：sphere, resident 2048, cap 8, reserve 512, vram-physical, prompt-batch 2048）→ **69.7 tok/s**（129 tok / 1849.8 ms；drafts 76/94=80.9%；expert hit 89.9%；needle ok；prefill 830.8 s @316.9；experts 1235）。
- 对比 wht_int4 60.3 → **+15.6%**。quest index 62.2（vs sphere 60.3，噪声级）。
- 下一步：int8+quest 组合 / hotq8 / qsa → 拿最好的上真 532,501-token 512K（目标 80）；再 1M。
- 原始：`docs/data/basinkv-2060-256k-int8-20261222.json`。

## §72 seppia v0.8.2 sm75 真 512K prompt 通过（host-KV 实测）：decode 20.41 tok/s，prefill 229.98 tok/s — 2026-12-22 05:11

- **真 508,561-token prompt**（needle script TARGET=425000，与 BasinKV 532K 同生成器）→ **HTTP 200、finish=stop、needle ok:true**（`7Q4-棒槌-9157` + 摘要，81 completion tokens）。
- timings：prefill **2,211,339.8 ms → 229.98 tok/s**；decode **81 tok / 3918.73 ms → 20.41 tok/s**；spec_rounds 38，accepted 44（accept **1.16/rnd**）；wall 2215.5 s；vram 5.86/6.00 GiB。
- warnings：spill_mode_gpu_fallback(x1) + seal_unpack_fallback(x8040: sparse unpack scratch below 1-head grouped budget → k_q_batch=512)。
- 修复：`gqa_prefill_sparse_grouped_u8_tc_kernel<GqaFmtTag<bf16>,true>` 要 82048 B smem（>64 KiB）→ 加 gate `smem <= 64KiB || cc >= 80` → sm75 走 grouped non-u8 kernel（32832/26688 B）；build run7 NINJA_EXIT=0。
- **host-KV tail 实测有效**：prefill 读了 host-backed 的 500K tokens，~230 tok/s。但 decode 20.41（短 prompt 37–39）→ 要 80 还差很远。
- 下一步：查慢（试 sm75 上关掉 s8tc MoE repack → moe_mma OFF 路，像旧 run40）→ 质量门 28q。
- 原始：`docs/data/seppia-v082-sm75-512k-needle-20261222.json`。

## §73 seppia v0.8.2 sm75：s8tc OFF 更慢（回 ON）+ 质量门 27/28@400 — 2026-12-22 05:20

- **s8tc/moe_mma OFF 实验**（build run8：`repack_moe_s8tc_weights` gate 到 cc>=80 → moe_mma=OFF bf16-dequant MMA，graphs ON，PLE UVA 同）：m400 harbor 38 tok → **35.49 / 38.22 tok/s**（accept 0.97/rnd）
  vs s8tc ON（run9 revert，512K 通过的那版）**37.09 / 39.28**（accept 1.12/1.19）→ **OFF 慢 ~5%** → 回 ON。
  → 剩余「57 ms/round vs 旧 30 ms」的原因**不是 s8tc**，仍未明。
- 最终 exe：311,619,584 B，sha256 `4F75A428769F12FA7837F34F537B5A1B2D92C5C73240C88F972F780951C80FEB`（run9，无待 rebuild）。
- **质量门**（同 server，revert 后）：`bench2-8083-effort.mjs --port 8085 --maxtok 400 --label v082-sm75-r3` → **27/28**，genTps 38.06，avgTok 73.0，totalTok 2044；数学 9/9、逻辑 4/4、代码 5/6、知识 6/6、指令 3/3。唯一错：**co3**（`sorted([3,1,2], key=lambda x:-x)` → 答 `[3,1,2]`，应 `[3,2,1]`，34.27 s）→ **真错答案，非截断**。
- 旧 run40 也是 27/28@400（lo3 空 → 28/28@1200）→ 值得 later 短窗口 retest（co3 或全 28q@1200）看是否噪声/数值。
- 文件：v082r3g-28q.log / v082-sm75-r3-28q.json / v082r3e-8085.err.log 等。

## §74 BasinKV 512K int8：**64.3 tok/s**（vs wht_int4 63.0，+2% 噪声）→ 256K 的 int8 收益没重现；1M int8 已开跑 — 2026-12-22 06:08

- 真 532,501-token prompt：decode **64.3**（119 tok / 1851.3 ms；drafts 63/86；needle ok；prefill 2906.8 s @183.2；experts 1524；load 68.8 s）。
- 对比 wht_int4 63.0 → **+2%（噪声级）** → **没到 80**；**256K 的 int8 增益（69.7 vs 60.3）在 512K 没重现**。
- 按 05:30 指示已立刻开 **1M int8 真 prompt**（1,029,081；ctx 1048576；06:07 启动，正在 load）；prefill ~2.8h → 预计 **~08:55–09:00**（比 08:50 硬停晚几分钟）。
- 到 08:50 未完成就按硬停停掉，照实写「1M int8 未完成（已读 X 万 token）」。
- 证据：`docs/data/basinkv-2060-512k-int8-20261222.json`。

## §75 夜班收官：1M int8 = 47.8 tok/s（< 52.0 wht_int4）；整夜总结 — 2026-12-22 09:05

- **1M int8 最终**（真 1,029,081 tokens，06:13:20 重启成功 → 09:03 完）：HTTP 200、needle ok；prefill **10,165.8 s @101.2 tok/s**（2h49m）；decode **47.8 tok/s**（99 tok / 2072.5 ms；drafts 47/69）；1718 experts in VRAM（2.7 GiB, pool 2796 MiB）→ **不如 wht_int4 的 52.0**。
  - 证据 `docs/data/basinkv-2060-1m-int8-needle-20261222.json`；一次 1M int8 load 只剩 200MiB → 0 experts → 作废（06:12 停）；06:13 重启才计入。
- **整夜最好（2060 6GB，Q4 UD-IQ4_XS，真 prompt）**：
  | 目标 | 最好 | 达标 |
  |---|---:|---|
  | 512K decode ≥60 / ≥80 | **64.3**（BasinKV int8, 532,501）; 63.0（wht_int4） | 60 ✅ / 80 ❌ |
  | 1M decode ≥80 | **52.0**（wht_int4）; 47.8（int8） | ❌ |
  | 256K decode ≥80 | **69.7**（int8+sphere）; 60.3（wht_int4） | ❌ |
  | prefill ≥1000 | **908.8** @16K（pb2048+stage-ring/next）; 906 vram-physical | ❌ |
  | 质量门 | 未跑 | — |
  - KVMem 512K 最好 57.2（reserve256+BlockTokens64+QueryMaxTokens256）。
  - 512K≥60 配置：`configs/rtx2060-6gb/native-basinkv-512k-int8.json`（BasinKV resident 2048 / cap 8 / sphere / wht_int4|int8；`--max-context 589824`、`--prompt-batch 2048`、`--vram-reserve-mib 512`、`--vram-physical`；**去掉 `--kv q8_0`**）。
- 负结果：route-top 6（128K）速度 +2.5–4% 但 bench_v2 57 vs 67/100 掉穿 → 128K 无赢家；cap4 39.6 / cap16 45.2（cap8 最好）；resident 4096→43.9、1024→60.7；quest 62.2；int8+quest 62.6；int8+hotq8 64.0；threads 10/8/14/16 79–80 无益；pb4096 735、pb2560 905、pb3072 893、thin/stream/prefetch 无益；hydration 不可用；pf4-combo 与 seppia 冲突 experts=0 → invalid 不采用。
- 状态：**8083 已还原 native loaded**（max_context 131072、images true、model qwen4-35b-a3b-abliterated-ud-iq4_xs、PriorityClass High，09:04:21）；.paused/arm.txt 删，8086 down，`.engine-mode=native`。

## §76 午间窗口（12:00–）：appergb 新 patch、月下雪 poly16+KVMem 包、256K 无损基线 — 2026-12-22 12:30

### a) appergb 12-22 新 patch（340,726 B）sm75 rebuild（84,848,128 B）
- 新 exe 原生 131K 默认：m400 **87.15**（86.56/87.54/87.15）→ ≈ 旧 poly15 基线 86.5–88（**无增益**）；prefill 16K **838.7** / 4K 793.7。
- 新 exe + `STRATA_POLY_READ_MIB=512` + `--prompt-batch 2048 --stage-ring 1 --stage-next 1`：prefill **922.4**（4K 861.8）→ **新最好**（旧 908.8）；m400 82.24（ambient）。
- 旧 poly15 + 同 READ_MIB=512+ring：prefill 904.7 / 818.8，m400 87.68。
- → **chunked resident prefill 有效（prefill 16K +10%）**；decode 没变。

### b) 月下雪之奶 poly16-12.21+KVMem 包（iq4-256k, **no-engram 预试**, STRATA_SM75_PERF=1）
- 256K 真 prompt (263,283)：prefill **513.4 s @512.8**；decode **53.1**（123 tok/2317.5 ms；drafts 75/106）
- 512K 真 prompt (532,501)：prefill **1055.3 s @504.6**；decode **65.7**（79 tok / 1203 ms；drafts 50/61）；kvmem 计时 paging 7.6 s / checkpoint 5.7 s / recall 3.0 s → **decode ≈ BasinKV 64.3 同档；prefill 快 2.7×（185→505）**
- 256K 53.1 低于 512K 65.7（同配置反常，方差/ambient 可能）。
- 短 m400p 63.34/61.14（宣传 76.9 未到；no-engram + 机器差异）；原 config ctx 262144 装不下 263,283 → 改 589824 才跑通。
- 证据 `docs/data/yanxia-poly16kv-2060-{256k,512k}-iq4-20261222.json`。

### c) 「256K 速度无损」基线（BasinKV int8+sphere m400p）
- 短 prompt m400p：80.08 / 86.66 / 84.65 → 中位 **84.65**；256K 69.7 → **−17.7%**（>10% 未达无损）；wht4：短 83.6 → 60.3 = −27.9%。
- 已开 appergb 新 exe + BasinKV int8 + READ_MIB512 + ring 的 512K 真 prompt（12:31，prefill ~48min → ~13:20）。

（数据文件 `docs/data/prefill-2060-app2-base/readring-20261222.json`；月下雪 512K JSON 见上。）

## §77 4090：seppia 0.8.2 @1M 修好 — 中位 377.3 / 平均 487.0（v1.6.81，2026-12-22）

- 官方 0.8.2 默认 @1M 119 → `--kv-host-budget 2gb` → 中位 371.6 / 平均 474.9（b93）
- 再加 `--embed-host off --draft-tokens 15` → **377.3 / 487.0 / max 759.7**（b103）；4K 14,618 / 16K 15,985 / agent 386.8
- 对照 0.7.0 @1M（b92 dflash2-only）：396.1 / 537.3
- 扫参（≤375）：kv fp8 350.1；min-conf .7 374.9；T7 353.4；chunk8192 369.0；hb4g 366.3；dflash2-only 342.6；vision 361.1；auto 331.2；T15 360.1；vocab64k 373.3；lmhead q6 362.0；embed off T8 357.6；dense=int8 362.2；profile 4090 346.6
- 数据：docs/BENCH-4090.md 2026-12-22 节

## §78 午间窗口收官（13:21）：appergb 新 exe 512K 60.2（不如此前旧 exe 64.3）→ 新 patch 无实际收益；8083 已还原 native — 2026-12-22 13:21

- **appergb 新 patch exe + BasinKV int8 + READ_MIB=512 + pb2048 + stage-ring/next → 真 532,501 prompt**：prefill **2912.4 s @182.8**（旧 exe 2906.8，不快）；decode **60.2**（95 tok / 1578 ms；drafts 54/79）；needle ok → **不如旧 exe 64.3**。
  → 新 patch 在 2060 上：131K m400 87.15（无涨）、16K prefill 922.4（有涨）、但 512K prefill/decode 都没赢 → **没看到实际收益**。
  - 编 exe 说明：clean 5d1dc8a + patch sha 6f197371 ✓（patch 引用但没打包 prefill_prof.hpp → 写 no-op stub 才编过）；exe 84,848,128 B sha cbc3a8f4…；需 CUDA13.5 PATH。
- **午间窗口三个候选结论**：① appergb 新 patch → 无收益（仅 16K prefill 922.4 新最好）；② 月下雪 poly16+KVMem 包（iq4-256k no-engram）→ 512K decode 65.7 ≈ 我们 64.3，但 prefill 504.6（2.75× 快）；256K 53.1；③ 256K 无损 → int8 短 84.65 → 69.7 = −17.7%（未达）。
- **状态**：8083 已还原 **native PolyStrata**：loaded、max_context 131072、images true、model qwen4-35b-a3b-abliterated-ud-iq4_xs、PriorityClass High（PID 16336，13:20:26）；.engine-mode=native、.paused 删、arm.txt 删、8111/8086 down。
- 未做/未达：质量门、1M/256K ≥80、512K ≥80、prefill ≥1000、256K 无损、poly16 复测、rk4v4、qsa。
- 原始：`docs/data/appergb-new1222-basinkv-512k-int8-read512-needle-20261222.json`。

> 注：v1.6.81/82 被 4090 会话先占了（4090 seppia 0.8.2 等）→ 本条改为 v1.6.83；benchmarks 号顺延到 §78。

## §79 4090：0.8.2 追加三组仍不敌 → 回 0.7.0 定版（vision 开）+ 面板更新（v1.6.84，2026-12-22 14:20）

- 基线 b103：0.8.2 @1M，377.3 中位 / 487.0 平均（§77）。
- b112 `--quant dense=fp8` → 331.0 / 427.0；b113 `--draft-tokens 16` → 362.5 / 446.2；b115 0.7.0 全套参数跑 0.8.2 → 338.7 / 389.4 → 全 < b103。
- `--moe-host-budget 100mb / 1gb / 3gb / 8gb` → 全 INFEASIBLE（1M KV 需 11328 MiB headroom）。
- 回 0.7.0：`--drafter dflash2 --quant kv=fp8 --quant dense=fp8 --embed-host on --ctx 1048576 --prefill-chunk 4096 --vision …\mmproj-BF16.gguf --kv-host-budget 2gb`；`/v1/models` 1048576 / text+image；`.active=seppia070`。
- dashboard 拉新（dashboard-v3.mjs + panel.mjs 等）→ 重启 8095 → `/api/status` 200。
- 数据：bench\b112-082-densefp8.json、bench\b113-082-T16.json、bench\b115-082-070style.json。

## §80 dashboard / watchdog 文案修正（2060）— 2026-12-22 14:07

- 用户截图（14:04，8083 已还原 native）里看门狗区仍显示 `starting KVMem on 8083` / `KVMem did not become ready within 300 s` → 原因：`watchdog-8083.ps1` 的 Write-Log 文案硬编码 KVMem（实际 `start-8083.ps1` 已按 `.engine-mode` 分派 native/kvmem/seppia）。
- 修：`watchdog-8083.ps1` 的日志改为读 `.engine-mode`：`starting engine on 8083 (mode=native)` / `engine is serving again (mode=…)` / `engine did not become ready within 300 s (mode=…)`；`watchdog started (engine follows .engine-mode: native/kvmem/seppia)`。
- 重启 watchdog → 新 PID 19480（14:05:55），8083 loaded、max_context 131072（native）仍正常。
- 另：v1.6.79 的 dashboard「引擎 N/3」已上传 GitHub（在 v1.6.83 历史里）；用户截图是 12:24 之前打开的旧页面（旧 JS）→ Ctrl+F5 刷新即见新标签。
- 注：v1.6.84 被 4090 会话占 → 本条改 v1.6.85，benchmark 号 §80。

## §81 dashboard-v3 引擎选择改成「列表选择器」：显示共 3 个 + 每个优/劣 — 2026-12-22 14:35

- 用户：「点一下切换引擎不能点一次就切到第二个；应看一共几个引擎可选，并分别写优势和劣势」。
- 改：`engMode` 点击 → prompt 列出 **可选引擎：共 3 个**：
  1. **native PolyStrata poly.15** — 优：短上下文最快（128K m400 87.7）；生产默认 128K；劣：ctx 131072 上限；512K 要另配 BasinKV（512K 64.3 / 256K 69.7 / 1M 52.0）
  2. **KVMem v0.20.poly1** — 优：1M 可用 47.3；512K 57.2；有 hydration/rk4v4；劣：短上下文较慢（server 58.3 / m400 64.5）；1M 掉速 −18.9%
  3. **sm75 seppia v0.6.4** — 优：1M 上下文（ctx 1048576）、DFlash2；劣：最慢（真 1M 14.86；1M ctx 短 prompt 37.8）
  → 输入 1-3 选（当前标 ←），取消返回；切到同一个 → toast「已经是 …」。按钮文本加 ▾ 提示可选。
- 验证：node --check 过；8095 重启（新 PID 5132）；GET / 35670 B 含「可选引擎：共」「优：」；api/engine-mode=native。

## §82 2060：按上下文档位一键切「该档最优配置」（退而求其次方案）— 2026-12-22 14:45

- 用户愿景：最好一个引擎全档都快；退而求其次：点 128K → 切 128K 最优引擎，点 256K → 切 256K 最优。
- **落地（2060）**：dashboard 加 4 个档位按钮 + `/api/engine-mode` 接受新模式：
  | 档位 | mode | 配置 | 实测 decode |
  |---|---|---|---:|
  | 128K | native | native-8083.json（poly.15 生产配方）| m400 87.7 |
  | 256K | basinkv-int8 | preset-basinkv-int8.json（ctx 589824, BasinKV int8, sphere, resident2048, cap8）| 69.7 |
  | 512K | basinkv-int8 | 同上 | 64.3 |
  | 1M | basinkv-1m | preset-basinkv-1m.json（ctx 1048576, wht_int4）| 52.0 |
- 新文件：`configs/rtx2060-6gb/preset-basinkv-int8.json`、`preset-basinkv-1m.json`、`start-basinkv-8083.ps1`（起 serve.server，等 health loaded，PriorityClass High）；`start-8083.ps1` 加 basinkv-int8/basinkv-1m 分支。
- **验证**：POST `/api/engine-mode?m=basinkv-int8` → 8083 loaded **max_context 589824**（14:42:14 起 → 14:43:18 loaded）；POST `m=native` → loaded max 131072 images true（14:44:32）。页面 8095 含 4 个档位按钮。
- ⚠️ 4090 会话把 `dashboard/dashboard-v3.mjs` 改成 4090 特供版（v1.6.88/89）→ 2060 的这份存为 `dashboard/dashboard-v3-2060.mjs`（含 v1.6.79 引擎 3 选 + v1.6.87 优/劣列表 + 本次 4 档按钮）；线上 8095 跑的仍是 2060 版。
- 理想方案（一个引擎全档最快）未达成：128K 靠 native、256K/512K 靠 BasinKV int8、1M 靠 wht_int4 — 是拼接配置的选择器，不是统一内核。

## §83 dashboard：大肥鱼工作台侧栏改成可选（默认关，BFE_DAYU=1 才显示）— 2026-12-22 15:00

- 用户：开源版不需要右侧「大肥鱼工作台」（大脑 7400/桥接 7401/直播台 8787/语音 8081/弹幕 8090/QQ/群白名单/一键修复…）—— 别人不养大肥鱼 → 做成可选择。
- 改（2060 dashboard-v3-2060.mjs 与 4090 dashboard-v3.mjs 都改）：
  - `<aside class="side">` → `id="dySide" style="display:none"`（默认隐藏）
  - dyTick：/api/dayu 返回 disabled → 保持隐藏；否则显示
  - 服务端：`/api/dayu*`（含 /fix /open）在 `process.env.BFE_DAYU !== '1'` 时直接返回 `{disabled:true, error:'大肥鱼工作台默认关闭（开源版）；本机要显示请设环境变量 BFE_DAYU=1 后重启 dashboard'}`
- 验证：8097 临时实例（无 env）→ /api/dayu disabled=True、/api/dayu/fix disabled=True；8095（BFE_DAYU=1 重启，PID 20484）→ /api/dayu ok=True ports.core=True，页面含 dySide（隐藏属性，dyTick 后显示）。
- 用法：本机要显示 → `BFE_DAYU=1` 环境变量再启 dashboard；别人默认看不到。

## §84 2060 dashboard：删掉旧的「参数预设」下拉 + 保存预设（已被 4 个档位按钮取代）— 2026-12-22 15:05

- 用户红框问：改完之后「默认（视频配方）▾ / 保存预设」还有什么用？
- 查明：这是旧 KVMem 时期的 **native-only 参数预设**（presets.json）：默认（视频配方，args 38 条 ctx 1048576）、稳准（关近似）、上下文 128K/256K/512K/1M（只改 native 模板的 --max-context）。apply 时会写 .engine-mode=native 并重启。
  → 与新的 4 档最优按钮冲突：选「上下文 256K」得到的是 native 256K 而不是 256K 最优 BasinKV int8 69.7；「默认（视频配方）」还把 ctx 设成 1048576。已过时。
- 处置：从 2060 dashboard（kvmem/monitor/dashboard-v3.mjs 与 repo dashboard-v3-2060.mjs）**删掉 `<select id="presetSel">` 和 `<button id="presetSave">`** 两个元素；JS 里 loadPresets 有 `if(!sel) return` 守卫、onchange/onclick 都有 `if($('presetSel'))` → 安全无引用错误。/api/presets 接口留着（无害，不再有 UI 入口）。
- 验证：node --check 过；8095 重启（PID 22568，BFE_DAYU=1）→ 页面无 id="presetSel"/id="presetSave"，ctxBar 4 档还在；8083 loaded 131072。

## §85 修「打开聊天」在仓库版用不了（chat.html 不在仓库 + 路径写死作者机）— 2026-12-22 15:10

- 用户：上传的版本点「打开聊天」用不了。
- 根因：两份 dashboard 的 `CHAT_HTML` 都硬编码 `D:\HarnessWork\kvmem\monitor\chat.html`（作者机路径）；仓库里没有 chat.html → 别人 clone 后 GET /chat → 500 `chat.html missing`。
- 修：① 把 `chat.html`（23,391 B）复制进 `dashboard/chat.html`；② 两份 dashboard 改成 `const CHAT_HTML = process.env.BFE_CHAT_HTML || fileURLToPath(new URL('./chat.html', import.meta.url))`（node:url 的 fileURLToPath as __fup 引入）。
- 验证：repo 目录起 8098 临时实例 → GET /chat 200 len 23391；live 8095 重启（PID 7976，BFE_DAYU=1）→ /chat 200 len 23391；/api/models 200（6 个）。
- 文档 DASHBOARD-STANDARD §3 加规则 8 + 自检表加 /chat 检查。
- 注：v1.6.94 已被 4090 会话占用（4090 唯一最优引擎等）→ 本条重做为 v1.6.95。

## §86 2060 dashboard 同样存在「≥150 token 阈值」bug → 改 ≥50（学 4090 v1.6.94）— 2026-12-22 15:00

- 4090 会话 v1.6.94：面板大数字取「本次启动最近 8 条 ≥150 token 回答」中位；bench 100-token 全被过滤 → 显示 200 的 bug。已改 ≥50。
- 查 2060 dashboard（dashboard-v3-2060.mjs + 线上 kvmem/monitor/dashboard-v3.mjs）：同样 `qual=reqs.filter(output_tokens>=150)`、`curLive ... >=150`、文案「≥150」→ **同一个 bug 存在**。
- 修：>=150 → >=50（2 处代码）、≥150 → ≥50（3 处文案，含「仅计 ≥50 token」）。
- 验证：node --check 过；8095 重启（PID 6540，BFE_DAYU=1）；page 含 ≥50 无 ≥150；8083 native loaded 131072。
- 4090 的另一个 bug「1M 长上下文后速度 430→260，重启恢复」：2060 数据未见证据 —— 1M int8 跑完（06:13）后，次日 11:52 m400 87.15 ≈ 基线 → **未复现**；仍建议 1M 压测后先重启再测（写待办）。

## §87 4090 面板按 docs/DASHBOARD-STANDARD.md 统一标准（rebase v1.6.97 → v1.6.98）

- 用户 15:00：「去看一下刚刚更新的统一标准，按它来更新」。DASHBOARD-STANDARD §3.1：引擎列表显示总数+序号；点开是列表选择；每项写 优/劣（实测数字）；当前项 ← 当前；输入编号才切。
- v1.6.94 把 engineList() 过滤为 best:true 的 seppia070 → engines 只剩 1 个。→ engineList() 返回全部 5 个（best 第一，按名字排序）；按钮 `引擎 N/5 ▾：label`；prompt 每项加 「优：…」「劣：…」（configs/rtx4090-24gb 的 pro / con）+ `★ 4090 最优解`（best:true 的 seppia070）+ `← 当前`。
- 修 v1.6.94 合并丢掉的 `async function loadEngMode(){…}` 函数头（否则浏览器 ReferenceError E/ei）。已补回，页面引擎按钮正常刷新。
- 自检：node --check PASS；8095 重启 PID 12268；GET / 200 len 35921 含「优：」「★ 4090 最优解」「← 当前」；/api/engine-mode mode=seppia070 engines=5（seppia070,seppia,seppia_run40,seppia082,strata）；/api/status up=true ctx 1048576；/chat 200 len 23391；/api/models 200；/api/dayu 无 env → disabled:true（BFE_DAYU=1 的 8097 正常）；/api/mode 200；8083 未动（max_model_len 1048576）；截图 tmp\shot_1696.png 1440x1000。
- ★ 版本号：v1.6.96 被 2060 会话占用 → rebase 到 v1.6.97 并改号 **v1.6.98**（同一批文件）。

## §88 appergb main (b33bfd73) 新默认值在 2060 的 A/B：m400 & prefill 全部无收益（短屏）— 2026-12-22 19:05

前提：main 的 `native/qwen4-sm89.patch` 与中午 8c2915cc 比没变（340,726 B，sha 6f197371…）→ 不用重编；appergb sm75 exe cbc3a8f4… 即最新。新增 runtime 提交（0e64994b 等）只是 1M Windows KV/mirror tuning / PLE Q8_0 fallback / tokenizer 资产 / docs。

### a) m400 短 prompt screen（batch72；appergb sm75 exe；native-8083 args；rounds 3 + warmup 1）
| variant | m400 中位 | 3 轮 |
|---|---:|---|
| knob-base2 | 85.84 | 85.51 / 89.79 / 85.84 |
| knob-snapbf16（--snap-dtype bf16）| 83.09 | 81.39 / 84.95 / 83.09 |
| knob-hcnative（STRATA_POLY_HC_NATIVE=1 + HC_UP_FUSED=1）| 80.82 | 80.39 / 84.31 / 80.82 |
| knob-kvidxbf16（QWEN_KV_INDEX_BF16=1）| 85.7 | 85.7 / 85.41 / 89 |
| knob-plecache（STRATA_PLE_CACHE_ROWS=8388608）| 82.99 | 87.93 / 82.99 / 80.81 |
| knob-df2vocab（STRATA_POLY_DF2_SCREEN_VOCAB=98304）| 82.67 | 82.67 / 84.01 / 82.17 |
| knob-kvblock（--kv-block-cache 4096 --kv-block-stage-above 0）| 84.91 | 84.91 / 80.01 / 86.99 |
| knob-stagedtiles（STRATA_POLY_STAGED_TILES=8,16,32,64）| 84.6 | 82.37 / 84.94 / 84.6 |
→ 全部 ≤ 基线（−1%~−6%），**无收益**。

### b) prefill screen（batch73；base = app2 exe + READ_MIB=512 + --prompt-batch 2048 --stage-ring --stage-next；tiers 4K/16K tok/s）
| variant | 4K | 16K |
|---|---:|---:|
| pf73-base | 880.3 | 899.8 |
| +stagedtiles | 895.9 | 895.1 |
| +hcnative | 883.8 | 896 |
| +snapbf16 | 886.9 | 893.3 |
| +kvidxbf16 | 890.2 | 901.8 |
| +kvblock | 882 | 909.1 |
→ 全部在噪声内（base 899.8 vs 之前 922.4 也是 ambient 漂移）→ **无显著收益**。

### c) kv-block-cache 不能与 BasinKV 同用（invalid）
batch74（256K int8 BasinKV + --kv-block-cache 4096）LOAD FAIL：`strata-poly: --kv-block-cache and --kv-block-stage-above cannot be combined with --basinkv (both manage the attention cache)` → invalid（不进 headline）。
→ 改测 plain（无 BasinKV）256K + --kv-block-cache（batch75，正在跑，结果见 §89）。

## §89 kv-block-cache 真 256K prompt（plain，不用 BasinKV）：prefill 187.5 tok/s、decode 54.2 — 远不如 BasinKV int8（316.9 / 69.7）— 2026-12-22 19:30

- batch75：plain native-8083 args（无 BasinKV），set `--max-context 589824 --prompt-batch 2048 --vram-reserve-mib 512 --vram-physical --kv-block-cache 4096 --kv-block-stage-above 0`；真 **263,283** prompt，ok True，needle ok。
- **prefill 1403.9 s @187.5 tok/s**（BasinKV int8 256K 是 830.8 s @316.9 → 慢 41%）；**decode 54.2**（102 tok / 1883 ms；drafts 69 accepted 48）vs 69.7 → **−22%**。
- → appergb 的「64K+ 无损 KV 块缓存」在 2060/sm75 上不能替代 BasinKV int8，无收益。batch74 已证 kvblock+basinkv 不能共存（LOAD FAIL）。
- **总结：appergb main 新默认值的全部候选（batch72/73/75）在 2060 均无提升**；native patch 未变 → 不改 2060 现配置。

## §90 `--basinkv-qsa` 256K 真 prompt：62.1 tok/s（baseline int8 sphere 69.7）→ 不采用 — 2026-12-22 19:48

- batch76：256K int8 basin 配置（ctx 589824, resident 2048, cap 8, sphere, int8）+ `--basinkv-qsa`（用模型自己的 QSA indexer 选块，eager decode 无 CUDA graph）
- 真 263,283 prompt，needle ok；prefill **827.8 s @318.1**（baseline 316.9 ~same）
- decode **62.1**（111 tok / 1787.4 ms；drafts 75 accepted 56）vs baseline **69.7** → −11%
- → qsa 不采用；256K 最好仍是 BasinKV int8 + sphere（69.7）
- 下一批：batch77 prefill combos（threads16 / pb2560 / ahead2048 / vram-physical，在 922.4 组合之上）

## §91 prefill 组合在 922.4 最佳上的 5 个变体：无新最好（vphys 922.4 追平）— 2026-12-22 19:58

- batch77（appergb sm75 exe + READ_MIB512 + pb2048 + stage-ring/next 为底；tiers 4K/16K tok/s）：
| variant | 4K | 16K |
|---|---:|---:|
| pf77-threads16 | 797.5 | 881.2 |
| pf77-pb2560 | 877.6 | 862.7 |
| pf77-ahead2048 | 896.6 | 898.1 |
| pf77-vphys（+--vram-physical）| 887.9 | **922.4** ← 追平最好 |
| pf77-pb2560-t16 | 878.2 | 885 |
- 对比同轮 base（pf73-base）880.3 / 899.8 → **没有超过 922.4**；threads16/pb2560 更差。prefill ≥1000 仍未达。

## §92 256K BasinKV int8 质量门：28/28（genTps 87.17, avgTok 96.9）— 2026-12-22 20:05

- batch78：在 256K int8 sphere 配置（ctx 589824, resident 2048, cap 8, int8）上跑 gate28（tools/bench28_effort.mjs，maxtok 1200，effort default）
- **right 28 / total 28**：数学 9/9 · 逻辑 4/4 · 代码 6/6 · 知识 6/6 · 指令 3/3；avgTok 96.9；genTps 87.17
- → 256K int8 配置质量门通过（与 native 28/28 一致）；此前「质量门未做」的 256K int8 项已补。

## §93 口径更正：目标「≥80」= decode 中位数（median），不是平均值 — 2026-12-22 20:10

- 用户原话：「更正下80是中位数不是平均」。
- 我们所有 headline 数字本来就是 m400 的**中位**（3×400 token 每次取中位；多轮再取中位）：128K 87.7 / 256K 69.7 / 512K 64.3 / 1M 52.0 / prefill 922.4。
- 已写入 AGENTS §3.2 一句：「≥80」指 decode 中位数。00:00 自动任务 prompt 也改了。

## §94 256K int8 再扫 4 个旋钮（threads14 / window12 / window6 / lookup0）：全部 ≤ 69.7 — 2026-12-22 21:03

- batch79：在 256K int8（69.7）上真 263,283 prompt：
  | variant | decode | 明细 |
  |---|---:|---|
  | baseline int8（参考）| **69.7** | 129 tok / 1849.8 ms；drafts 76/94 |
  | threads14 | 63.5 | 95 tok/1497.2 ms；drafts 66 accepted 53；prefill 318.4 |
  | window12 | invalid | load fail「a window is 1 to 8 tokens」 |
  | window6 | 59.0 | 79 tok/1338.5 ms；drafts 68 accepted 41；prefill 318.0 |
  | lookup0 | 61.2 | 81 tok/1323.0 ms；drafts 59 accepted 43；prefill 319.4 |
- → 都不如 baseline；window 上限 8（超过就 load fail）。256K 最好仍是 BasinKV int8 + sphere（69.7）。

## §95 256K int8 配置上的短 m400 屏 7 臂（cache-bias / draft-cache-boost / tail-skip）— 2026-12-22 21:24

- batch80：256K int8 sphere 配置（同 256K 69.7），m400 3 轮 + warmup：
| variant | m400 中位 | 3 轮 |
|---|---:|---|
| **bk-i8-base2**（同批基准）| **84.0** | 84 / 83.53 / 85.77 |
| cache-bias 0.3 | 77.85 | 74.72 / 77.85 / 82.27 |
| cache-bias 0.7 | 85.14 | 83.77 / 85.14 / 85.21 |
| draft-cache-boost 1.0 | 82.54 | 82.54 / 83.87 / 81.11 |
| draft-cache-boost 4.0 | 85.4 | 85.4 / 83.54 / 88.18 |
| tail-skip 0 | 76.36 | 76.4 / 76.36 / 73 |
| tail-skip 8 | 73.86 | 73.86 / 74.64 / 73.26 |
- → 只 cb07（+1.4%）与 dcb40（+1.7%）微超基线（噪声级）→ 上 256K 真 prompt（batch81，跑中）；其余更差（cb03 −7%、tail-skip 更差 −9/−12%）。

## §96 256K 真 prompt 验证 cb07 / dcb40：66.8 / 61.5（都 < 69.7）→ 短屏赢家不成立 — 2026-12-22 21:55

- batch81（真 263,283 prompt，BasinKV int8 256K）：
  | variant | decode | 明细 |
  |---|---:|---|
  | baseline int8 sphere | **69.7** | 129 tok / 1849.8 ms；drafts 76/94 |
  | cache-bias 0.7 | 66.8 | 90 tok / 1346.7 ms；drafts 67 accepted 47；prefill 824.5 s @319.3 |
  | draft-cache-boost 4.0 | 61.5 | 75 tok / 1219.4 ms；drafts 46 accepted 34；prefill 827.5 s @318.2 |
- → 短 m400 的 +1.4%/+1.7% 在 256K 不成立（反而 −4.2%/−11.8%）。256K 最好仍 BasinKV int8 + sphere 69.7。
- 晚间批次汇总（batch72–81）全部无新最好：appergb main knobs、kvblock(plain)、qsa、prefill combos、threads14/window6/lookup0、cache-bias/draft-cache-boost/tail-skip。

## §97 256K int8 最后 4 个 BasinKV 旋钮（beta 0.05/0.20，cap6/12）：全部 < 69.7 — 2026-12-22 23:05

- batch82（真 263,283 prompt）：
  | variant | decode | 明细 |
  |---|---:|---|
  | baseline int8 sphere（cap8, beta 0.10）| **69.7** | 129 tok / 1849.8 ms；drafts 76/94 |
  | basinkv-beta 0.05 | 68.6 | 140 tok / 2040.3 ms；drafts 109 accepted 87；prefill 318.1 |
  | basinkv-beta 0.20 | 65.4 | 93 tok / 1421.6 ms；drafts 62 accepted 53；prefill 318.1 |
  | basinkv-cap 6 | 57.1 | 90 tok / 1576.3 ms；drafts 54 accepted 40；prefill 318.6 |
  | basinkv-cap 12 | 62.1 | 82 tok / 1321.0 ms；drafts 56 accepted 43；prefill 318.4 |
- → 都不如 baseline；256K 最好仍 **BasinKV int8 + sphere, cap8, beta 0.10（69.7）**。
- 当晚（18:00 后 → 23:05）batch79–82 中 BasinKV 旋钮全部扫完，无新最好。

## §98 256K int8 配置短 m400 屏 batch83（8 臂：vram-reserve / expert-swaps / defer-rank / draft 开关）— 2026-12-22 23:24

- batch83（256K int8 sphere，短 m400，3 轮 + warmup；参照 batch80 同配置 base 84.0）：
  | variant | m400 中位 | 3 轮 |
  |---|---:|---|
  | vram-reserve 384 | 82.95 | 84.78 / 82.95 / 79.59 |
  | vram-reserve 768 | 80.41 | 80.41 / 79.58 / 80.75 |
  | expert-swaps 128 | 81.65 | 82.78 / 80.17 / 81.65 |
  | expert-swaps 512 | invalid | load failed |
  | defer-rank 2 | **84.32** | 84.32 / 86.25 / 83.18 |
  | defer-rank 4 | 77.95 | 76.88 / 77.95 / 81.92 |
  | 去掉 draft-head-q4 | 81.32 | 81.32 / 81.73 / 80.97 |
  | 去掉 draft-screen | 80.1 | 80.07 / 80.1 / 80.1 |
  → 唯一名义上略超的是 defer-rank 2（+0.4%，噪声级）→ 真 256K 复测（batch84）；其余都更差。
- 附：短 m400 的 drafts accepted：183/252、198/260、167/229（≈73–76%）；256K int8 = 76/94（80.9%）→ **深度掉速不是 acceptance 变差**，是每 token 其他开销随深度增大。

## §99 256K 真 prompt：defer-rank 2 = 60.3、lookup 2 = 60.9（都 < 69.7）→ 不采用 — 2026-12-23 00:00

- batch84（真 263,283 prompt，BasinKV int8 256K）：
  | variant | decode | 明细 |
  |---|---:|---|
  | baseline int8 sphere | **69.7** | 129 tok / 1849.8 ms；drafts 76/94 |
  | defer-rank 2 | 60.3 | 125 tok / 2074.0 ms；drafts 89 accepted 62；prefill 317.0 |
  | lookup 2 | 60.9 | 95 tok / 1559.2 ms；drafts 56 accepted 42；prefill 319.0 |
- → 短 m400 的 dr2 名义 +0.4% 不成立；lookup2 也不行。256K 最好仍 BasinKV int8 + sphere 69.7。
- 晚 23:00 后 batch83/84 也全无提升。BasinKV / draft / routing 的常见旋钮已扫完。

## §100 目标改为「逼近 2060 现实上界」（用户 2026-12-23 00:20 定）— 2026-12-23 00:20

- 起因：用户提出 prefill 1 亿 tok/s / decode 1000 tok/s 的模板目标；查 docs/ROOFLINE.md 的实数账：
  - decode 每 token 2.66 GB 权重；RTX 2060 336 GB/s → GPU-only 上界 126 tok/s；CPU DDR4-2933 46.9 GB/s ÷ 0.449 GB → **104 tok/s（100% 理论）**，现实 ~85–90 → 当前 128K **87.7** 已在现实天花板的 90–98%。
  - 1000 tok/s 需 2.66 TB/s（显存带宽的 7.9×）；prefill 1e8 tok/s 需 ~760 PFLOPS（RTX 2060 FP16 tensor 51.6 TFLOPS 的 ~15,000×）→ 物理不可达。
- 用户接受：**目标写成「逼近 2060 现实上界」**（不再硬追 80 / 1000 / 1 亿）。
- 现有最好：128K 87.7 · 256K 69.7 · 512K 64.3 · 1M 52.0 · prefill 16K 922.4。后续方向：继续压 depth 代价、prefill 922.4 向上界靠、质量门。

## §101 「超 MFlashKV」尝试 1：BasinKV block_size 16→32（源码改动 + sm75 重编）256K 65.4 < 69.7 → 回滚 — 2026-12-23 00:45

- 背景：用户「直接超 MiniMax 的 MFlashKV！试试」。MFlashKV 本体要 Linux+SM80+ + NVMe 内核模块 + 独占控制器（见 docs/research/MINIMAX-MFLASHKV.md）→ 2060/Windows 跑不了；只借它的 block-sparse 思路，已在 BasinKV 上。
- 尝试：改 `engine/src/poly/qwen4.cpp` 的 `cfg.block_size = 16` → **32**（块数减半：index/top-k 的块数减半，热区 128 块覆盖 4096 tokens 而不是 2048），用 `build-poly15.cmd` sm75 重编（新 exe 82,388,992 B；第一次 link 被 8083 占用失败 → `.paused` + kill 后重 link OK）。
- 真 263,283 prompt（同 256K int8 配置）：
  - **decode 65.4**（142 tok / 2170.1 ms；drafts 103 accepted 77）；prefill 827.2 s @318.3
  - baseline block16: 69.7 → **−6%** → 回滚（源码 qwen4.cpp 与 exe 都从 bak-mflash-attempt 还原，8083 已恢复 native 131072）。
- 结论：block32 无增益。block 大小这个旋钮排除。

## §102 QAQ(TRIP) 思路的本地实测：路由前瞻/专家预取 4 个开关（batch86，256K int8 短 m400）全部不涨 — 2026-12-23 00:58

- 用户转 QAQ(TRIP)：16 个一组提前预缓存、小模型预测下一批 → 提前读进显存；混合精度（编程专家保留高精度）。PolyStrata 已有对应的 router-lookahead/prefetch 机制（docs/DETAILS.md）：`STRATA_L3_PF=1`（每层后 CPU 跑下一层 router 挑 4 个最可能不在 VRAM 的专家，从 RAM 读进 cache）、`STRATA_L3_PF_TOP`、`STRATA_ADAPT_LAG`、`STRATA_STAGE_PIN`、`STRATA_FS_SLOTS`（docs 自己说 measured 都是 <1 的 B/A）。
- batch86（256K int8 sphere 同 69.7 配置，短 m400 3 轮 + warmup；参照同配置 base 84.0）：
  | variant | m400 中位 | 3 轮 |
  |---|---:|---|
  | STRATA_L3_PF=1（默认 top4）| 80.42 | 80.42 / 81.54 / 79.74 |
  | STRATA_L3_PF=1 + L3_PF_TOP=8 | 79.2 | 79.2 / 80.56 / 78.59 |
  | STRATA_ADAPT_LAG=2 | 79.47 | 77.22 / 79.47 / 82.83 |
  | STRATA_STAGE_PIN=1 | 82.81 | 83.05 / 82.68 / 82.81 |
  → 全部 < 84.0 base → **不采用**；这些机制在 2060（内存带宽已 90%+ 饱和）上没有收益（与 docs 的 0.91–0.98 B/A 一致）。
- **混合精度部分**：本机 `C:\kvmem-models\qwen4-abliterated\UD-Q4_K_XL\` 目录存在但是空的（0 文件）→ 没有混合精度（Q6/Q4）权重；UD-IQ4_XS 是唯一可用。要做「编程专家 Q6/Q4 混合」需要重新量化/下载 UD-Q4_K_XL（约 40GB）→ 未做。

## §103 UD-Q4_K_XL 混合精度（Q6/Q4）真 256K 实测：15.9 tok/s（远慢于 IQ4_XS 69.7）→ 不采用 — 2026-12-23 03:41

- 用户转 QAQ(TRIP)：混合精度，编程专家保高精度、其他专家 Q6/Q4。本机原来 `C:\kvmem-models\qwen4-abliterated\UD-Q4_K_XL\` 是空的 → 自己补下载。
- 来源：HF `SC117/Qwen4-35B-A3B-abliterated-UD-GGUF` → `UD-Q4_K_XL/`；shard1 24,719,106,144 B **sha256 a61b6957… ✅**；shard2 sha `419b9385…` 与 UD-IQ4_XS shard2 相同（复用）。落盘 `D:\kvmem-models\qwen4-abliterated\UD-Q4_K_XL\`。
  - 下载坑（记录）：hf-mirror 限速一阵一阵；curl `--retry` 会把半截 tmp 截断、且 8-conn 分块边界混进 16-conn 的 part 会坏数据 → 第一次拼出的 sha 不对（b43494e7…）→ 删掉重下（16 块×每次 600s 截止→merge→续传，不用 --retry）→ 第二次 sha 通过。训练：硬件下载也要校验 sha。
- batch87：同 256K BasinKV int8 sphere 配置，只换 `--model` 为 UD-Q4_K_XL。
  - load 191.3 s（harness load timeout 180→600s 才能起来）；**1208 / 10496 experts in VRAM**（IQ4_XS 1235；差不多）
  - **decode 15.9 tok/s**（96 tok / 6056.1 ms；drafts 58 accepted 50）| prefill 851.7 s @309.1（IQ4_XS 316.9）
  - → 比 IQ4_XS 的 **69.7 慢 77%** → 不采用。
- 猜测原因（未验证）：UD-Q4_K_XL 的专家是 Q4_K/Q6_K，PolyStrata 的 CPU 专家路径对这些 block 的吞吐远低于 IQ4_XS 的 IQ4 路径（非带宽可比，33.75GB vs 32.04GB 只大 5%）。

## §104 夜间收尾（2026-12-22 18:00 → 12-23 08:50）：新实验全部无新最好；目标改为「逼近 2060 现实上界」— 2026-12-23 08:50

- **窗口**：用户 12-22 22:05 把开始时间 00:00 → 18:00，本夜从 18:32 起跑到 03:41（之后 08:50 收尾，无新实验）。
- **最好成绩没变**：128K 87.7 · 256K 69.7（BasinKV int8 sphere）· 512K 64.3 · 1M 52.0（wht_int4）· prefill 16K 922.4。
- 夜间批次（全部原始记录：`docs/data/night-20261222-23-ledger-entries.json`，58 条；ledger 在 `D:\HarnessWork\kvmem\tune2\ledger.json` 游标 58→142）：
  | 批次 | 内容 | 结果（vs 69.7 / 短屏 84.0）|
  |---|---|---|
  | batch79 | 256K int8 真 prompt：threads14 / window12 / window6 / lookup0 | 63.5 / invalid（window 1–8）/ 59.0 / 61.2 → 全输 |
  | batch80 | 256K int8 短 m400 屏 7 臂 | base 84.0；cb03 77.85、cb07 85.14、dcb10 82.54、dcb40 85.4、ts0 76.36、ts8 73.86 |
  | batch81 | 真 256K：cache-bias 0.7 / draft-cache-boost 4.0 | 66.8 / 61.5 → 短屏赢家不成立 |
  | batch82 | 真 256K：basinkv-beta 0.05/0.20、cap6/12 | 68.6 / 65.4 / 57.1 / 62.1 → 全输 |
  | batch83 | 短 m400 8 臂：vram-reserve 384/768、expert-swaps 128/512、defer-rank 2/4、去 draft-head-q4、去 draft-screen | 82.95 / 80.41 / 81.65 / invalid / 84.32 / 77.95 / 81.32 / 80.1 → 只 dr2 名义 +0.4% |
  | batch84 | 真 256K：defer-rank 2 / lookup 2 | 60.3 / 60.9 → 全输 |
  | batch85 | 源码改 BasinKV block_size 16→32，sm75 重编 | 65.4 → 输（已还原 block16）|
  | batch86 | 短 m400：STRATA_L3_PF=1、L3_PF_TOP=8、ADAPT_LAG=2、STAGE_PIN=1 | 80.42 / 79.2 / 79.47 / 82.81 → 全输 |
  | batch87 | 下载 UD-Q4_K_XL 混合精度（Q6/Q4），真 256K | **15.9** → 大输（prefill 309.1；load 191.3s；1208 experts in VRAM）|
- **目标变更**：用户 00:20 定 → 「逼近 2060 现实上界」（v1.6.112；1e8 prefill 需 ~760 PFLOPS、1000 decode 需 2.66 TB/s → 物理不可达）。
- **质量门**：256K BasinKV int8 配置 28/28（v1.6.104）；本轮未重跑。
- **数据卫生**：README 版本表/CHANGELOG 只留最新 5 条（其余 122 条 → ITERATIONS 完整名单 / docs/CHANGELOG-ARCHIVE.md）；AGENTS §3.4 不上传垃圾。

## §105 RTX 3080 Laptop 16GB · Seppia run40 1M+vision：真 1,008,073 token 检索正确，但 decode 掉 76.88%（未达 1M ≤10% 线）；官方 0.8.2 未超基线 — 2026-12-23 10:22

> **机型实测档案 / 负结果，不是推荐配置。** 只在这台 RTX 3080 **Laptop** 16GB（GA104 sm86）+ i7-12700H + 64GB RAM + Windows 11 Pro build 28000 + 驱动 621.47 上跑过。未跑 28 题、`bench_v2`、`qwen-local-eval` 或 `tools/acceptance.mjs`，不能进 headline/推荐表，也不能称「通用 80+」。

### 配置与可复现入口

- 生产：社区便携版 **Seppia v0.6.4 run40**（`seppia_run40.scr`，SHA256 `32615C…F0A49`），模型 Unsloth `Qwen4-35B-A3B-UD-IQ4_XS` 两 GGUF 分片 + `mmproj-BF16.gguf`，DFlash2 drafter（`--drafter hybrid --drafter-path ...\Qwen4-35B-A3B-DFlash2 --quant draft=int8 --draft-tokens 7`）。
- `--ctx 1048576 --vision on`；`--quant kv=fp8`；`--vram-budget 11gb --embed-host off --kv-grow on --kv-vram-tokens 131072 --kv-host-budget 10gb`；uniform 16G 专家档（不设旧 `SEPPIA_MOE_LAYER_WEIGHTS`）；host RAM 51200 MiB / pin 40960 MiB。
- 库内脚本/配置：`configs/rtx3080-laptop-16gb/run40/start_run40.ps1`、同目录 `README.md`（逐文件来源、SHA256、库缺的二进制/权重）、`bench_two_prompts.py`、`longctx_probe.py`。库外二进制/模型不在本仓；**不是自包含可下载即跑**，请按该 README 核对/提供原包与权重。
- 本机入口 `D:\ai\seppia\start-seppia.ps1`（LAN 仅 `192.168.1.0/24` + Bearer key），端口 8003；`/v1/models` 返回 `qwen4-35b-a3b`、`max_model_len=1048576`、`input_modalities=["text","image"]`。旧 512K/no-vision 的 208.36（§38）**不能当本配置基线**。

### 同配置短文本基线（1M+vision；不是质量门）

- 4 请求/轮（fdm×2、code×2），`max_tokens=480, temperature=0.8, top_p=0.95, seed=42`，`chat_template_kwargs.enable_thinking=false`。**tok/s = usage.completion_tokens ÷ 引擎 `[seppia:perf] decode_s`**。同一次启动，先有一个未保存热身轮，再三轮连续保存：

| 轮 | fdm#1 | fdm#2 | code#1 | code#2 | 轮均值 |
|---|---:|---:|---:|---:|---:|
| baseline1 | 134.64 | 149.21 | 224.30 | 224.93 | 183.27 |
| baseline2 | 137.46 | 140.93 | 218.88 | 209.70 | 176.74 |
| baseline3 | 142.56 | 146.74 | 210.16 | 230.99 | 182.61 |
| **三轮合计均值** | | | | | **180.874 tok/s** |

- 12 个保存点全为 `finish_reason=length`；12 点中位 **179.453**、min **134.64**、max **230.99**。四类小样本，非多类验收；原始 per-sample 在 `docs/data/3080-seppia-run40-1m-vision-baseline.json`。

### 真 ≥1M prompt 检索（实测成功）与 1M 验收判断

- `python -X utf8 configs\rtx3080-laptop-16gb\run40\longctx_probe.py --repeats 72000 --needle-at 71500 --timeout 86400 --out tmp\seppia_longctx_1m_response.json`；生产实例 PID 8624，`max_tokens=40, temperature=0`。合成英文重复文本，中间 needle `ARCHIVE REFERENCE: ZEBRA-2718.`，末尾问 reference；本地 4,464,183 字符 / 720,027 words。
- **结果：HTTP 200，content `ZEBRA-2718`，`finish_reason=stop`，答案正确。** 服务端 usage **prompt_tokens=1,008,073**（>1,000,000）、completion_tokens=23（reasoning 13）、total 1,008,096、cached 0。
- 引擎 `[seppia:perf]` 原行：`kv_format=fp8 reuse=none reused=0 prefilled=1008073 generated=23 accept=3.00/rnd prefill=2783.671s decode=0.550s ttft=2783.671s total=2784.221s`。故 **prefill 2,783.671 s（46.39 min）@362.14 tok/s；decode 0.550 s / 23 tokens = 41.82 tok/s；TTFT 2,783.671 s；总 2,784.221 s**（客户端 HTTP 2,784.31 s）。raw `timings.predicted_per_second=40.03` 含运行时开销，不与上面引擎 `decode_s` 口径混用。
- KV 随请求增长到 **1,015,808 tokens**（GPU 1,320 MiB + host 8,920 MiB；prefill 时 MoE hit 37.2%、decode 91.1%）。这是 64GB 主机内存 + host KV spill 的特定配方，不能外推未配足内存的机器。
- **验收：满足「真 ≥1M prompt 端到端、有正确 content」，但不满足「1M 掉速 ≤10%」。** 同配置短文本三轮均值 180.874 → decode 41.818：`(180.874 − 41.818) / 180.874 = 76.88%` 掉速（>10%）。必须写 **1M 掉速 76.88%，未达标**，不得写「1M 可用 / 1M 不掉速」，不得进 headline。口径与限制：均用引擎 `decode_s`，但短基线 `max_tokens=480`、长探针 `max_tokens=40`（23 completion tokens）；这是一个合成 needle 检索，不是通用质量评测。
- **失败也保留**：第一次探针 `timeout=3600 s` 约 1 小时后客户端 `TimeoutError`、无 HTTP 响应、0 completion；服务端仍同步 prefill 约 11 小时后到 `prefill_s=43509.493` 并以 `client_disconnected` 取消（随后 kv-shrink）。不计为成功。原始客户端输出与引擎关键日志尾见下方 evidence JSON 的 `attempt1_timeout`。引擎没崩；09:31 以 86400 s 超时重跑同配置才得到上述成功结果。
- **视觉 smoke**：同一 1M+vision 实例，发送 960×320 黄底蓝字 `VISION 1M` PNG，HTTP 200 / 1.79 s，回答 `VISION 1M`；usage prompt 339 / completion 51 / reasoning 45。`docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json` 与 `docs/data/3080-seppia-run40-1m-vision-image-smoke-input.png`。只是接口/识别 smoke，不是视觉质量评测。

### 官方 Seppia v0.8.2 隔离对照（同模型/同一 1M+vision 目标；未采用）

- 官方 GitHub 最新 release v0.8.2（<https://github.com/sfumato-ai/seppia/releases/tag/v0.8.2>）的 Windows CUDA 13.4 包（785,592,179 B，SHA256 `2ff57e4ec14b6fbf325f3ea855e8d1b85c56a570aa71e2813d0c89f3d2747ad3`）只解到 `D:\ai\seppia-0.8.2-test\app`，未覆写生产；`seppia.exe --version` 为 v0.8.2；doctor 报 sm86 `untested`。
- 用同一 UD-IQ4_XS 权重、DFlash2、mmproj、`--ctx 1048576 --vision resident` 在端口 8004 隔离实例，脚本 `start-v082.ps1`；官方 CLI 无旧定制的 `--kv-vram-tokens`，自动配置/日志提示 GGUF MoE 不支持 CPU-in-place miss（`spill_mode_gpu_fallback`）；实际用 `--quant kv=seal2,drafter=int8 --vram-budget auto --drafter hybrid --draft-tokens 7 --embed-host off`。**KV 量化是 seal2，不是生产 fp8+host spill，两者 KV 精度不同，不能把差异全归因版本。**
- 同口径四点（fdm/code×2）均低于本机基线：v0.8.2 auto/resident/embed-host off **127.95**（106.8/111.4/144.8/148.8）；dynamic-only **118.90**；dynamic+lm-head-q6+embed-host on **122.20**；embed-host on 两轮 **106.20**（该轮含 code1 异常 54.9 tok/s）与 **128.96**。所有官方轮均值 **118.90–128.96**，最好的单轮 128.96 也低于 180.874 约 28.7%。→ **未超基线，生产继续 run40，不升级 v0.8.2。** 官方文档的 24GB 4090/3090 高数值不是这台 16GB Laptop 的结果；官方 doctor 也将此 sm86 标为 untested。

### 原始证据

- `docs/data/3080-seppia-run40-1m-vision-baseline.json`（短文本 3 轮原始 usage/perf）；
- `docs/data/3080-seppia-run40-1m-vision-1m-needle-response.json`（成功请求的精确原始响应），`docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json`（probe 参数/引擎 perf/派生指标/掉速判定/失败说明）；
- `docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json` 的 `attempt1_timeout`（第一次客户端超时输出 + 原引擎日志的关键尾行；不作为成功）；
- `docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json`、`docs/data/3080-seppia-run40-1m-vision-image-smoke-input.png`（视觉 smoke）；
- 官方 v0.8.2 隔离测试原始每轮 JSON/日志在本机 `work/2026-12-20-seppia-optimized/v082-bench-summary.json` 与 `D:\ai\seppia-0.8.2-test\logs\`（未复制进本仓；不用于推荐/headline）。

## §106 「KV 全驻显存」搬到 2060 的尝试：native 256K + q4_0 KV → prefill 到 135,168 行 OOM — 2026-12-23 11:58

- 起因：用户问 4070m 那台的「KV 全驻显存 + vram-reserve 256 + 启动前压内存」能否提升 2060（带宽是上限，其余是优化）。
- batch88（native 无 BasinKV，`--max-context 262144`）：
  - `--kv q4_0`：load 65.1s 成功、1591 experts in VRAM（2.5 GiB）→ needle prompt 263,283 超了 max-context 262,144 → HTTP 400（0.1s，**不是**内存问题）
  - `--kv int8`：load failed
- batch89（把 `--max-context` 改 **294912**）：
  - `--kv q4_0`：loaded 60s，1597 experts in VRAM；prefill 做到 **135,168 行** 时 **OOM 400**：`not enough VRAM to grow the attention cache to 135168 rows (1232 MiB more; the pool holds 798 MiB, the expert cache 0 MiB, the attention rows 1386 MiB)`
  - `--kv q4_0 --vram-reserve-mib 512`：loaded 1361 experts，同样 OOM（到 135,168 行）
- → 「KV 全驻显存」在 6GB 上装不下 256K（即使 q4_0 也只能 ~135K 行）；**BasinKV 的 host KV（69.7）仍是 256K 最好**。
- 结论：带宽上限 104 不变、256K 69.7 仍有优化空间；但这条来自 4070m（8GB Ada、且那组数在 96GB RAM 机器上）的方法搬到 2060 容量不成立。
- ledger 142–147；cfg 在 tune2/ batch88/89。


## §107 ThinkBook RTX 4060 Laptop 8GB · BasinKV 512K `--basinkv-cap` 8→4：真 513,503-token needle decode 91.6 tok/s（68.2→91.6，hit ✓）— 2026-12-23 12:10

- 机器：LENOVO 21LE / Core Ultra 5 125H（14C/18T）/ 31.6GB DDR5-5600 / **RTX 4060 Laptop 8GB (sm_89)** / Windows 10 Pro 19045 / NVIDIA **610.82**（原 566.24 的 CUDA 最高 12.7；用 CUDA13 poly.15 报 `cudaStreamCreate: unknown error` → 升级 610.82；CUDA13 运行库 = NVIDIA redist cudart 13.0.48 + libcublas 13.0.0.19）
- 引擎：PolyStrata v0.2.20-poly.15 官方 Windows zip（strata-poly.exe 287,815,168 B）+ 源码 zip 的 `terminal` serve.server（python 3.12 venv）；模型 `unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（hf-mirror 下载，非 abliterated）
- 配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-basinkv-512k-cap4.json`（= 归档 `native-8083-basinkv-512k.json` 的三处改动）：
  - **`--basinkv-cap` 8 → 4**
  - `--vram-reserve-mib` 512 → 256（驱动 610.82 下 512 载入后 `cudaMemGetInfo: out of memory`；256 可 loaded：49.3 s / 3244 experts）
  - 顶层 `"engine_silence_s": 0`（不设时：一次 513K prefill 到 404,405 tok 后静默 897 s → serve.server 按 engine_silence_s 结束引擎，`done: 0 tokens`——不算成功；设 0 后跑完）
- 测试命令：`node tools/needle.mjs 8083 390000 300`（needle 在 ~50% 深度，埋 `7Q4-棒槌-9157`）

| 配置 | prompt tokens（usage） | hit | prefill（client） | decode（engine `generated in`） | drafts | expert cache |
|---|---:|---|---:|---:|---:|---:|
| **cap=4** | **513,503** | ✓ | 2585.1 s / 198.6 tok/s | **91.6 tok/s**（60 tok / 655 ms） | 43/57 | 94.8% |
| cap=8 | 513,503 | ✓ | 3160.6 s / 162.5 tok/s | 68.2 tok/s（40 tok / 587 ms） | 28/33 | 94.0% |

- 短上下文同配置（同 server 口径，m400 的 3 个 prompt，400 tok）：**75.8 / 83.7 / 77.0 tok/s（中位 77.0）** → 513K 的 91.6 **不低于**短上下文（未掉速）；client m400 口径中位 **76.94**（流式块数口径，不与 engine 口径混比）
- **28 题** `bench28_effort.mjs --port 8083 --maxtok 400` → **27/28**（数学 9/9 · 逻辑 4/4 · 代码 5/6 · 知识 6/6 · 指令 3/3），genTps 93.01，avgTok 105.1（错题 co4）。**< 28/28 硬门槛 → 不称推荐配置；bench_v2 / acceptance 三类 / qwen-local-eval 未跑。**
- 同机其它引擎（真 513K needle）：**Qwen4-8G-Turbo v1.1.1**（Heretic-v3 Q4_K_Pure；threads 8、expert-swaps 128、reasoning off）：prompt 513,504 → prefill 1988.8 s / 258.2 tok/s，decode **29.6 tok/s**（13 tok / 439 ms，drafts 7/11），hit ✓ → 慢于 PolyStrata。Turbo 自身调优：128K 短 prompt threads 24→8（47.5→59.3）、swaps 256→128（→62.2）、ctx 512K 短 prompt 21.5→59.0；`--expert-swaps` 上限 256（512/1024 被拒）；Turbo 原样 1M ctx 7.8 → 高性能电源 10.6 → 128K 11.1
- 其它机器（2060/4090/3080）的配置与推荐未动。

## §108 一键部署脚本（deploy/oneclick-2060.ps1 + start-2060.ps1）实测 — 2026-12-23 16:20

- 新增 `deploy/oneclick-2060.ps1`（一键部署：检查机器 → 下 PolyStrata v0.2.20-poly.15 Windows release zip 121,144,848 B + 源码 zip → 下 UD-IQ4_XS 两片 20,516,282,464 / 11,520,258,240 B（sha256 校验）→ 写 config → 启动）＋ `deploy/start-2060.ps1`（一键启动）＋ 根 `一键部署.cmd` / `一键启动.cmd` + `docs/ONECLICK.md` + `configs/rtx2060-6gb/expert-profile-trained.bin`（148,317 B, sha256 C26AF402…）。
- 验证 1：Parser 语法 0 错。
- 验证 2：测试安装目录（hardlink exe、复制 terminal、-ModelPath 真模型）跑 `oneclick-2060.ps1 -SkipEngine -SkipModel -ModelPath … -NoStart` → 产出 config/native-8083.json（max_context 131072、无 vision、exe/cwd/log 都是测试目录）＋ 一键启动.cmd。
- 验证 3：停 8083 后跑 `start-2060.ps1`：**第一次失败** exit 0xC0000135 «cublas64_13.dll not found» → 加 `python -m pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96` + PATH 加 `nvidia\cu13\bin\x86_64` → **8083 loaded，max_context=131072，109 s**（含 pip 下 401.9MB 的 cublas wheel）→ 之后 `harness.py restore` 还原生产 8083。
- **未验证**：从零下载链路（GitHub 121MB zip / 源码 zip / 模型 32GB）——本机到 GitHub 仅 ~20KB/s；干净机器首次一键的端到端未做。sha256 不符会 throw 停下。

## §109 统一上架规则 + 一键部署设备扫描/引擎选择（catalog/engines.json）— 2026-12-23 16:3x

- 用户 2026-12-23：统一上传规则；一键部署要「扫描设备 → 显示每个引擎在本机实测的速度 → 让用户选 → 下载启动」；引用 engine-tuning-kit 的证据分级。
- 新增 `catalog/engines.json`（schema 1）：machines（gpu_match=RTX 2060→rtx2060-6gb）· engines 3 档（native 128K 87.7 / BasinKV int8 ctx 589824 69.7–64.3 / wht_int4 1M 52.0，evidence=实测，source=§71/§74/§63）· other_machines（4090 五引擎、ThinkBook 4060 参照）。
- `deploy/oneclick-2060.ps1`：扫描 -> 匹配机型 -> 打印候选表（编号/ctx/decode 中位/evidence）-> Read-Host 选或 `-Engine <id>` -> 用该条目 config/expert_profile/arg_override 生成配置。
- 验证（测试安装目录、-SkipEngine -SkipModel -NoStart）：
  - `-Engine rtx2060-poly15-basinkv-int8` → config 含 --basinkv、max-context **589824**、profile expert-profile-trained.bin
  - `-Engine rtx2060-poly15-basinkv-1m-wht4` → wht_int4、max-context **1048576**、profile expert-profile-work.bin（新入库 148,141 B sha C2DF5845…）
  - `-Engine rtx2060-poly15-native-128k` → 回 131072 native
  - Parser 语法 0 错

## §110 ThinkBook RTX 4060 Laptop 8GB · 128K/256K/512K depth curve + A 组旋钮 OOM 记录 — 2026-12-23 20:10

> **机型实测档案 / 负结果记录。** 只在这台 LENOVO 21LE / Core Ultra 5 125H / 31.6GB DDR5-5600 / **RTX 4060 Laptop 8GB (sm_89)** / Windows 10 Pro 19045 / NVIDIA 610.82 上跑过。未跑 28 题、`bench_v2`、`qwen-local-eval`，不能进 headline/推荐表。

### 配置与可复现入口

- 引擎：PolyStrata v0.2.20-poly.15（`D:\HarnessWork\poly15\strata-poly.exe`）+ `terminal` serve.server（python 3.12 venv）
- 模型：`C:\kvmem-models\qwen4-unsloth\UD-IQ4_XS\Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf`
- 128K 基线配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-128k.json`（`--max-context 131072 --kv q8_0 --vram-reserve-mib 256`，无 BasinKV）
- 256K 基线配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-256k-base.json`（`--max-context 262144 --basinkv-cap 4 --vram-reserve-mib 512`）
- 512K cap4 配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-basinkv-512k-cap4.json`（`--max-context 524288 --basinkv-cap 4 --vram-reserve-mib 256`）

### A 组旋钮 OOM 记录（CANDIDATES.md A1–A4）

| 旋钮 | 配置 | 结果 | 日志 |
|---|---|---|---|
| A1 `--defer-rank 1` | 512K cap4 | loaded 42.2s，3004/10496 experts (4.8 GiB) → `cudaMemGetInfo: out of memory` | `kvmem/native-8083-defer1.err.log` |
| A2 `--stage-ahead 512` | 512K cap4 | loaded 41.9s，3017/10496 experts (4.8 GiB) → OOM | `kvmem/native-8083-stage512.err.log` |
| A4 `--dense-requant q4_k+head` | 512K cap4 | loaded 47.1s，3103/10496 experts (5.0 GiB) → OOM | `kvmem/native-8083-q4khead.err.log` |
| A1 `--defer-rank 1` | 256K cap4 | loaded 43.1s，2828/10496 experts (4.5 GiB) → OOM | `kvmem/_256kdefer1.err.log` |
| BasinKV int8 256K | 256K cap8 | loaded 39.8s，2828/10496 experts (4.5 GiB) → OOM（pinned RAM 2860 MiB，VRAM pool 4638 MiB） | `kvmem/ctx256k-int8.log` |

**结论**：4060 8GB 上 512K BasinKV cap4 已显存饱和（3004 experts / 4.8 GiB），任何让 VRAM 略增的旋钮（defer-rank1 / stage-ahead512 / q4_k+head / int8 KV）都在加载完成后 `cudaMemGetInfo` OOM。A 组旋钮是 2060 6GB 清单，在 4060 8GB 的 256K/512K 档位不成立。

### 128K 基线实测（native q8_0 KV，无 BasinKV）

| 口径 | 数值 | 命令/工具 | 数据文件 |
|---|---|---|---|
| m400 client-side | 55.42 / 54.43 / 49.99 → **median 54.43** | `node tools/m400.mjs 8083` | — |
| needle（真 128K prompt） | prompt 128,403 tokens，prefill 188.2 s → **682.4 tok/s**，hit ✓ | `node tools/needle.mjs 8083 97500 300` | `kvmem/_needle-128k-20261223.txt` |
| prefill_bench 1K | **311.05 tok/s**（log_read） | `node tools/prefill_bench.mjs --tiers 1024 --repeat 2` | `docs/data/prefill-128k-base.json` |
| prefill_bench 4K | **541.2 tok/s**（log_read） | 同上 | 同上 |
| prefill_bench 16K | **777.2 tok/s**（log_read，n=1；1 个 ERROR：response has no usage.prompt_tokens） | 同上 | 同上 |
| acceptance predictable | **median 76.41 / min 59.83** | `node tools/acceptance.mjs --repeat 1 --max-tokens 400` | `docs/data/acceptance-128k-base.json` |
| acceptance general | **median 56.20 / min 53.47** | 同上 | 同上 |
| acceptance complex_code | **median 62.00 / min 56.82** | 同上 | 同上 |
| acceptance overall | **median 60.92 / min 53.47** | 同上 | 同上 |

- acceptance 所有 run `finish_reason=length`（400 max_tokens 打满），suite valid=true，total runtime 119.51 s。
- m400 日志显示每次都在 thinking 中达到 max_tokens（"reply reached max tokens while still thinking"），说明思考预算挤占回答空间。

### 256K 基线实测（BasinKV cap4）

| 口径 | 数值 | 备注 |
|---|---|---|
| m400 client-side | 31.14 / 39.62 / 48.46 → **median 39.62** | 远低于 128K 的 54.43 和 §107 的 77.0 |
| defer-rank=1 | OOM | 见上表 |

### 512K cap4 现状（§107 已记录）

- §107：真 513,503-token needle decode 91.6 tok/s（engine 口径），短上下文 m400 中位 77.0（engine）/ 76.94（client）。
- 本轮未重跑 512K needle/acceptance（显存饱和，A 组旋钮全 OOM）。

### depth curve 小结（client-side m400 口径）

| 上下文 | 配置 | m400 median | 备注 |
|---|---|---|---|
| 128K | native q8_0 | **54.43** | acceptance overall 60.92 |
| 256K | BasinKV cap4 | **39.62** | defer-rank1 OOM |
| 512K | BasinKV cap4 | — | §107 engine 口径 91.6（needle），client 未测 |
| 1M | — | — | 未测 |

- **掉速台阶**：128K → 256K 掉 27.2%（54.43 → 39.62）。256K → 512K 无法用同一口径比较（512K 只有 engine 口径 needle 数据）。
- **prefill 口径**：128K needle 682.4 tok/s；prefill_bench 1K/4K/16K = 311.05 / 541.2 / 777.2 tok/s（log_read）。16K 未达 1000 tok/s 目标。

### 原始证据

- `docs/data/acceptance-128k-base.json`（128K acceptance 完整 JSON）
- `docs/data/prefill-128k-base.json`（128K prefill_bench 完整 JSON）
- `kvmem/native-8083-defer1.err.log` / `native-8083-stage512.err.log` / `native-8083-q4khead.err.log` / `_256kdefer1.err.log` / `ctx256k-int8.log`（OOM 日志）
- `kvmem/_needle-128k-20261223.txt`（128K needle 原始输出）

## §111 多路并发基线 + `--batch 2` 采纳（2060 native 128K）：aggregate 86→107 tok/s（+25%）；gate28 28/28 — 2026-12-24 00:50

- （v1.6.141 正文误注为 §110，§110 是 ThinkBook 那节；此节为多路并发正文。）
- **新指标：多路并发**（`kvmem/tune2/concbench.mjs`）：N 个并发 `/v1/chat/completions` 流式请求，prompt「Write 400 words about the sea.」，max_tokens 400，temperature 0.4（同 m400 口径）；N=1/2/4/8/16。
  aggregate tok/s = sum tokens / wall；per-stream 中位/p95 = 客户端 (n-1)/(tLast-tFirst)。原始：`docs/data/concurrency-2060-20261224.json`。
- **默认（无 --batch）**：aggregate ~85–88（round1 N=1/2/4/8: 82.88/89.68/85.72/86.13；round2 N=1..16: 78.45/86.42/88.10/84.70/86.84）→ 服务端串行排队（wall 随 N 线性）。
- **`--batch N`**（engine: N answers written together）round1 aggregate：batch2 **87.0/107.0/108.0/108.2**；batch4 79.2/106.4/115.0/118.3；batch8 78.5/103.7/103.5/**127.5**（N=1/2/4/8）。
- **round2 复测**：**batch2 86.15/107.67/107.81/106.87/107.14（N=1/2/4/8/16）→ 确认**（单流不掉，aggregate +25% 到 N=16）；batch12 77.0/95.7/71.9/85.7/85.1 无优势。batch16 未测成（脚本崩）。
- **采纳 `--batch 2`**：生产 native 模板加 `--batch 2` → 重启 8083 loaded 131072，log 确认 `--batch 2`；prod 复测 N=2 107.38 / N=4 108.91。
- **gate28（--batch 2，maxtok 1200，thinking on）：28/28 ✅**（genTps 94.03，avgTok 101.8；ledger 204）。

## §112 上游更新检查 2026-12-24 01:35 — poly.17 已发；poly.16 build/测（短屏持平 → 真 256K needle A/B 在跑）；basalt v1.1.0 拆解

- **simplexai-labs/PolyStrata**：**v0.2.20-poly.17** 发布（12-23 16:51Z，43 PR：BasinKV 未初始化 score 清零、磁盘缓存、CUDA 跨流 WAR/VMM unmap 等稳定性修复）；**v0.2.20-poly.16**（12-17，“Qwen4-35B-A3B lossless speedups”：多并发、8GB WDDM、Metal；0 env、T=0 等价；Windows console-flash 消除）。
  已本地 build poly.16 SM75（`_upstream\poly16\build\strata-poly.exe` 84.5MB，01:28）→ batch104 256K int8 短屏 **poly15 84.0 vs poly16 84.3（持平）** → batch105 真 256K needle A/B 在跑。
- **Hexue3/qwen4-basalt-optimized v1.1.0**（12-21）：Basalt 8GB 256K 最终配置（gu8 exe 只编 sm_120 → 不能用；可借参数：tail-skip 已试否 / 磁盘会话缓存仅多轮 TTFT / dflash2 已否）→ 本地 tune2/basalt-256k-analysis.md。
- **sfumato-ai/seppia v0.8.3**（12-23）：多卡 hotfix / sm120 / wave-b roofline → 2060 无直接利好。
- **appergb/Qwen4-8G-Turbo v1.1.1-turbo**（12-17）：32GB Windows host KV backing 等 → 48GB 机器非直接利好。
- kvmem 12-23 commits（ninfer/Glimmer）无关；1314521gjy/engine-tuning-kit 无新（12-18 后）。
- 结论：主攻 poly.16 → poly.17；其余仅参考。

## §113 生产引擎升级 poly15 → poly17（上游最新；gate28 28/28）— 2026-12-24 14:29

- 上游 **PolyStrata v0.2.20-poly.17**（12-23 16:51Z）→ build SM75（87.4MB，02:20）。
- **gate28（128K + --batch 2，maxtok 1200）= 28/28 ✅**（genTps 90.26，avgTok 118.0；ledger 229 bk112-poly17-gate28）。
- 生产模板 exe → `_upstream\poly17\build\strata-poly.exe`；repo `configs/rtx2060-6gb/native-8083.json` exe 同步。8083 loaded 131072（log 确认 poly17）。
- ⚠️ 坑：poly17 build 目录缺 CUDA DLL → exit 0xC0000135（缺 cublas64_13.dll）→ 从 poly15 build 拷 16 个 DLL 后能起。
- m400 单次（3 prompt，8083 poly17）**78.64** —— 低于 poly15 的 87.7，单次噪声待复测。
- 256K needle：poly17 平均 64.2 vs poly15 69.9（batch106/107）→ 未验证到速度提升；按用户 14:20「上游更新优先」仍切最新。

## §114 生产引擎 poly18 → poly18-mod（stage-lend decode 默认 ON fork）：512K +4.4% / 256K +5.8–8.7%；gate28 生产配置 28/28 ✅ — 2026-12-26 05:50

- **poly18 首个源码 fork**（`_upstream\poly18-mod\`，engine/src/poly/ 两处，`.bak-stagelend-default` 备份）：`STRATA_POLY_STAGE_LEND_DECODE` 默认 **ON**（VMM decode-time stage lending：把空闲 staging VRAM 借给 expert cache）。上游本为 opt-in（env=1）→ 本 fork 改默认；`STRATA_POLY_STAGE_LEND_DECODE=0` 可显式回退。SM75 build NINJA_EXIT=0（[196/196]）。
- **速度（RTX 2060 sm75 · Qwen4-35B-A3B UD-IQ4_XS · 真 prompt needle · 同批 A/B）**：
  | 配置 | baseline | stage-lend | Δ |
  |---|---|---|---|
  | 256K needle 220K（bk136 同批） | 64.1 | 69.7 | **+5.6 (+8.7%)** |
  | 256K（bk135） | 68.6 | 72.6 | +4.0 (+5.8%) |
  | 512K needle 445K（bk137 同批） | 63.6 | 66.4 | **+2.8 (+4.4%)** |
  | 512K fork 默认 exe（bk138 n=2） | — | 66.0 / 62.7 | 复现 bk137 |
- **质量门 gate28（temp 0）**：589824 配置 ×3 = **27/27/27**（baseline bk131 分布 27/26/26，不差于、均值 27.0 ≥ 26.3）；**生产配置（128K --batch 2）= 28/28 ✅**（bk138-mod-gate-prod，genTps 94.22）。
- **128K sanity**：m400 = **79.65**（runs 77.5/79.7/84.5；poly17 代基线 78.64 一致 → 非 stage-lend 回归；与 poly15 87.7 的差是已知 poly17/18 短屏差）。
- **生产**：模板 + native-8083.json exe → `_upstream\poly18-mod\build\strata-poly.exe`（拷 16 个 CUDA DLL）；8083 loaded 131072 + **preflight 15/15 ✅**。
- **相关记否**（同 env sweep，不采纳，详见 tune2 ledger）：lazy-kv（LAZY_KV_COMPACT，512K −4.9% / 256K 不复现）· combo（lazy-kv+stage-lend 不叠加）· B6=1（512K −9.4%）。
- 原始数据：[docs/data/stage-lend-bk137-bk138-2060.json](data/stage-lend-bk137-bk138-2060.json) · gate28 JSON：tune2/gate28-bk138-mod-gate-{r1,r2,r3,prod}.json。
- **Lineage**：v1.6.144 poly17 →（12-25 配置切 poly18，VRAM 修复，未单独版本号）→ 本版 poly18-mod（stage-lend fork）。catalog/engines.json 仍 poly15 代数字（未随本 § 更新）。

## §115 128K 生产回巅峰：poly15 无 --batch · 87.14 tok/s（bk148 同批 A/B 平手 poly18-mod）— 2026-12-26

- **生产变更**：128K 档 exe 从 poly18-mod 切回 **poly15**（用户 12-26 决定：128K 单独用 poly15；256K/512K 仍 poly18-mod），配置去掉 `--batch 2`。
- **bk148 同批 A/B**（harness、停 8083 腾整卡、128K 同配置、warmup+3 轮/引擎、两引擎都 1643 专家槽 2.6GiB）：

  | 引擎 | m400 测量轮 (tok/s) | 中位 |
  |---|---|---|
  | poly15（无 --batch） | 86.68 / 88.27 / 84.02 | **86.68** |
  | poly18-mod | 84.8 / 86.76 / 85.82 | **85.82** |

  → poly15 +0.86（+1.0%），在轮间噪声（±2-4）内 = **平手**（poly15 微领先）。
- **87.7 巅峰复现**：生产 8083（poly15 无 --batch，1643 槽）m400 = 86.53 / 87.44 / 87.14 → **中位 87.14 ≈ 87.7**（噪声内）。整卡条件（1643 槽）poly15 达 86.68–88.27。
- **槽位解释（1643 vs 1441）**：`--batch 2` 占显存 → 专家槽 1441（m400 ~83.67）；去掉 `--batch` → **1643 槽**（~87）。旧「87.7 vs 79.65」之差 = **显存余量 / 专家槽数条件不同**，非引擎回退（§114 的 79.65 是 poly18-mod 带 batch2 的 1441 槽口径）。当前生产 8083（restore 后无 --batch）= **1643 槽 → m400 87.14**（主控 12-26 深夜实测 86.53/87.44/87.14）；1441 槽是带 `--batch 2` 的旧口径、非当前生产。
- **结论**：128K 保留 poly15 无性能代价（用户选择）；poly15 ≈ poly18-mod（整卡 + 生产两条件都平手）。catalog 128K 默认档 → **poly15 87.14**（§114 的 poly18-mod 79.65 口径被本 § 取代）。
- 原始数据：tune2/ledger.json（bk148-poly15-128k / bk148-poly18mod-128k，valid=True）· tune2/logs/bk148-*.log · 生产 m400 为用户 12-26 22:2x 在 8083 实测。


## §116 128K 真长上下文实测：native poly15 54.5–61.3 → BasinKV int8 68.6 tok/s — 2026-12-27 01:10

- 更正：以前文案里的「128K 87.14」是 **m400 短屏**（3 条 ~30 token 问题，max-context=131072）。真 128K 上下文 = needle **prompt 125,661 tokens**（答案 7Q4-棒槌-9157），在生产 8083（poly15 native · 131072 · 无 --batch · 1643 slots）实测：
  - 第 1 次（冷）：decode **54.5 tok/s**（118 tok / 2166 ms）· prefill 815.2 tok/s（154.1 s）
  - 第 2 次（prompt 已缓存）：decode **61.3 tok/s**（112 tok / 1826 ms）
  - needle 两次都 ok=True
- 换 BasinKV int8 配置（poly18-mod exe；`--max-context 589824 --prompt-batch 2048 --vram-reserve-mib 512 --vram-physical --basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant int8`，remove --kv --batch）→ 同一 125,661-token needle：decode **68.6 tok/s**（112 tok / 1632.4 ms），prefill 512.3 tok/s（245.3 s 冷），ok=True，slots 1524。
- 对比：native 54.5–61.3 → BasinKV 68.6（**+12%~+26%**）。
- 数据：ledger `bk150-128k-true-needle-poly15` / `-r2` / `bk151-128k-basinkv-int8-needle`；`tune2/128K-TRUE-SPEED.md`。
- 结论：**128K 真长上下文用 BasinKV int8 那套配置更快**（与 256K/512K 同一套）；m400 短屏 poly15 native 87.14 是另一个口径（短=快不代表长上下文）。

- **2026-12-27 14:50 采纳（用户：哪个引擎更快就直接上）**：128K 默认档 → `rtx2060-poly18mod-basinkv-int8`（catalog default；live `.engine-mode=basinkv-int8`；8083 loaded ctx 589824）；`rtx2060-poly15-native-128k` 去 default、标 legacy（m400 短屏口径）。


## §117 128K 专用档：BasinKV int8 + `--max-context 131072` → 74.4 tok/s（ctx 589824 61.4 → +21%）— 2026-12-27 16:50

- 背景：128K 真上下文 needle prompt 125,661 token。bk151 测 BasinKV int8 ctx589824 = 68.6。bk157/158 同批 A/B：**降 ctx → KV 少占显存 → 专家槽多 → decode 更快**：

  | arm | ctx | 槽 | needle decode@125,661 |
  |---|---:|---:|---:|
  | bk157-base | 589824 | 1563 | 61.4 |
  | bk157-ctx147k | 147456 | 1594 | 68.6 |
  | **bk157-ctx131k** | **131072** | **1607** | **74.4** |
  | bk157-p18mod-native | 131072 | 1643 | 56.1 |
  | bk158-base | 589824 | 1574 | 62.3 |
  | **bk158-ctx131k** | **131072** | **1611** | **72.6**（gate28 28/28）|

- **两批一致：ctx131072 74.4 / 72.6 vs ctx589824 61.4 / 62.3 → +16~21%**；gate28 = **28/28**（数学9/9 逻辑4/4 推理6/6 知识6/6 指令3/3）。
- bk156（误用 150,441-token prompt 的一批）：res4096 57.6、res8192 58.9、cap6 64.6、cap10 62.2、cap12 63.5、base(res2048/cap8) 68.0 最好 → **res2048/cap8 已是最优**。
- 对照：poly18-mod native（无 basinkv）@131k = 56.1 输给 basinkv。
- **采纳（v1.6.156）**：新 catalog 默认入口 `rtx2060-poly18mod-basinkv-int8-128k`（`configs/rtx2060-6gb/preset-basinkv-int8-128k.json`，ctx 131072，74.4）；live preset `kvmem/preset-basinkv-int8.json` 的 `--max-context` → 131072，8083 loaded **ctx 131072**。
- ⚠️ 这是 **128K 专用档**：ctx 131072 封顶，跑不了 256K/512K；大上下文仍用 ctx 589824 的 `rtx2060-poly18mod-basinkv-int8`（256K 69.7 / 512K 66.4）。
- 数据：ledger bk156–bk158；tune2/STATE.md。


## §118 2026-12-30 最新口径更正（用户提供）：128K 中位 84 / 最高 93 tokens/s · 512K 67 · 1M 57

> 来源：用户 2026-12-30 更正（口播口径）。主控未在今日重新跑测；原始 JSON 待补录（补录后本节升级为正式实测记录）。此前 12-27 记录（§117：128K 74.4；§114/§116：256K 69.7 / 512K 66.4；1M 57.4 legacy）保留为历史。

- 128K：中位数 **84** tokens/s，最高 **93** tokens/s（RTX 2060 6GB）
- 256K：69.7 tokens/s（不变）
- 512K：**67** tokens/s
- 1M：**57** tokens/s（legacy，1M 暂停）
- m400 短屏（poly15 native）：87.14（short ≠ 长上下文，不变）
- 对外显示统一写 tokens/s（不写 TOKEN）；128K 说「中位数 84」不说「平均 84」。
