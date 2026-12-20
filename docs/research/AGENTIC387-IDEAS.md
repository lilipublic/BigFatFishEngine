# Agentic387 的「思路」能不能搬到大肥鱼

> 2026-12-20。除 §4 的实测外都是纸面分析（只读材料 / help / GGUF 头）。
> 对象：Merkyor `Qwen4-35B-A3B-Agentic387`（STEP9）→ 我们：`Qwen4-35B-A3B-abliterated-UD-IQ4_XS`
> @ PolyStrata v0.2.20-poly.15 原生，RTX 2060 6GB（sm_75）/ i7-10700 / 48GB / m400 80–84。
> 材料：`_agentic387_transcript.txt`、`_agentic387_readme.md`、`_agentic387_SHA256SUMS`、`docs/benchmarks.md`（§7–§29）、
> `configs/rtx2060-6gb/native-8083.json`、`strata-poly.exe --help`、本地 GGUF 头（只读）、poly15 源树 docs。
>
> **口径**：Merkyor 的 798/711、241–504 tok/s 等全是作者自报，不是本机口径，本文不当已验证事实。
> 本机只有 28/28、66/89、m400 80–84（§29 基线 81.94）。下文「预期」列是判断，不是承诺。

## 0. 结论（先看五句）

1. **他们的「推理」里只挖出一条 §29 没试过的可搬项**：大批量并发按 K×C 收窄投机（C=2–4 用 K=1，C≥8 关 MTP）。
   单流该调的（`--window 8`、`--mtp-window 8`、`--lookup 3`）我们已经扫过，现在这组就是本地最好；他们的 504 tok/s 是 96GB Blackwell，没有 6GB 的数字。
2. **后训练（SFT、step9 LoRA-RL）本机做不了**（要 96GB 级 GPU）；可借的只有方法论（冻路由、别用长度惩罚压 GDN、配对 eval 选 checkpoint），或者直接换他们发布的权重（另一路正在实测）。
3. **量化上我们已在同一条终点**：UD 敏感层混合精度 + IQ4_XS 专家 + group-32 IQ4_NL PLE 放在主机 mmap。imatrix 只对重新量化有用（质量，不提速）；FP8/INT8/NVFP4/NInfer 在 sm_75 上都不可用或不相干。
4. **PLE offload / `--moe-cache-fit` / q8 KV 的等价物都在产线里**；§29 已扫过，`--ple-direct` 反而慢（72.03）。别重复。
5. **本次补测（新，§4）：CPU 冷专家的 T-MAC LUT 没救我们。** `--cold-lut`（同档）让 m400 从 81.13 掉到 75.25 / 79.09；
   `--cold-q2-lut`（2-bit）三批中位 84.65 / 84.95 / 87.79（+4–8%），且 28 题 **24/28**（基线 28/28），**两条都不采纳**。
   8GB 5060 上的 1.32× 线索在 2060 上复现不了；**100 tok/s 仍未达成**。

## 1. 本机基线快照（判定用的尺子）

| 项 | 值 | 出处 |
|---|---|---|
| GPU | RTX 2060 6GB，sm_75 | 全仓库实测机 |
| 引擎 | `strata-poly.exe` poly.15 原生（无 KVMem），`--kv q8_0`、`--vram-pool` | `configs/rtx2060-6gb/native-8083.json` |
| 模型 | abliterated UD-IQ4_XS，两片 32.04 GB = 29.84 GiB；第二片只有 PLE | 本地 GGUF 头 |
| 架构字段 | `qwen4exp`，41 block（40 主干 + `blk.40` MTP），256 专家 top-8，ffn 512，`nextn_predict_layers=1` | 本地 GGUF 头 |
| 量化 | Q8_0 302 张量 · Q6_K 81 · Q5_K 48 · IQ4_XS 80（路由专家）· Q4_K 40；`--dense-requant q4_k` 再省 530.6 MiB | GGUF 头；本次日志 |
| PLE | 第二片单张量 `per_layer_token_embd.weight`，**IQ4_NL**，10,986.6 MiB（10.73 GiB），主机 mmap | GGUF 头；help `--ple-mmap` 默认 |
| 显存 / 内存分工 | VRAM 1643/10496 专家（2.6 GiB）；**9512 个专家在 pinned RAM 15.3 GiB，由 12 个 CPU 线程算** | 8083 日志（本次加载） |
| 解码 | m400 80–84（§29 基线 81.94；本次未改前 81.13） | §29 + 本次 |
| 质量门 | 28 题 28/28；89 题 66/89（MMLU-Pro 9/20、CMMLU 14/20、GSM8K 17/20、HumanEval 9/10、IFEval 17/19） | §10–§12 |

## 2. 逐条判定

判定只用 **可用 / 不可用 / 待试**；「可用（已有）」= 已经在我们模型或产线里，不用再改。

### 2.1 后训练

| 思路（他们做的） | 判定 | 怎么用 / 为什么不用 | 预期 |
|---|---|---|---|
| SFT v2：750 条五关筛到 350 条零泄漏，44 步、1 epoch、LR 5e-6、真 BF16。两个翻车：FP8 基座上挂 BF16 LoRA loss 卡 1.08–1.26；漏官方 `<think>` 模板 MMLU→430、截断飙升 | **不可用** | 6GB 训不了 35B（要 96GB 级）。能借的只有方法：模板/判分口径一致、数据零泄漏。 | m400 0 |
| 在线 RL step9：只在 310 个非路由投影挂 r16/α32 LoRA（21.17M、0.06%），冻 256 路由专家 + router/gate + 20.48B PLE + MTP + vision；第 9 次更新取峰（自报 711/798） | **不可用**（本机） | 同上。若以后在外面微调，抄「冻路由 + 只训非路由投影 LoRA」，别打乱 256 选 8 的负载均衡。 | 不改推理 tok/s |
| 停在 step9；继续 RL 到 step34 + 长度惩罚崩（+22 修 / −40 回归，P90 反涨 +5162 token）。30 层 GDN 把 think 当「外部工作显存」 | **不可用**（训练） | 训不了。推理侧能借的只有「别硬压长度」：本机 `reasoning_effort low` 已测 28/28、token −35%、总耗时 −23%（§12/§16）；high 是默认，xhigh 无益。 | m400 0；整请求墙钟可 −23%（28 题） |
| 视觉塔冻结 → 任意同系 mmproj 可配 | **可用（已有）** | 我们 vision 走 CPU 的 `mmproj-F16.gguf`（native-8083.json 的 vision 段），不在速度关键路径。 | 0 |

### 2.2 量化

| 思路（他们做的） | 判定 | 怎么用 / 为什么不用 | 预期 |
|---|---|---|---|
| 334 条 Step9 同源高难轨迹 imatrix + UD 加权 | **待试**（只质量） | imatrix 只在重新量化时用，加不到现成 GGUF 上；同 bit 提质量可能有用，**绝不提 tok/s**。他们的 imatrix 配他们的权，别直接套我们的 abliterated。 | tok/s 0；质量未知/小 |
| UD 敏感层混合精度：router / hc / ssm / QSA / shared_expert / MTP 锁 Q5_K–Q8_0，专家 IQ4_XS | **可用（已有）** | 本地 GGUF 头就是这一类（见 §1）；MTP 是 `blk.40.nextn.*`。我们还多了 `--dense-requant q4_k`（本次日志 396 张量、省 530.6 MiB）；§8 把整组有损开关关掉会掉到 36.26，**别照抄高精敏感层去关它**。 | 无新增；已在产线 |
| BF16 PLE / 分组 4-bit PLE 胜过「8-bit 但单全局标量」的 PLE（长尾知识） | **可用（已有）** | 我们 PLE 已是 group-32 IQ4_NL、10.73 GiB、主机 mmap，不占显存。BF16 PLE 约 38 GiB，48GB RAM 加 29.84 GiB 模型装不下；`--ple-gguf` 能换表，但他们 6-bit PLE（Q5_K_XL，自报 MMLU 453）还低于 4-bit（IQ4_XS 454）→ 预期≈0。 | 无 |
| 动态 FP8 / Block128-FP8 / INT8 W8A8·W8A16 / NVFP4 / NInfer / SGLang / vLLM | **不可用** | 都是 96GB 级 Blackwell/Ada 的引擎与内核；sm_75 没有 FP8/FP4 张量核；poly15 里 `--hc-fp8` 要 SM89+、`--kv nvfp4` 要 SM80+。他们自己的表里硬件 FP4 的 LCB 还输给 IQ4_XS（76 vs 78）。 | 0 |
| 不做 Q2 / GSQ-RCO；256×512 微专家压到 Q3 以下会路由雪崩（自报 IQ3_XXS 仍有 690/798） | **参考**（本机未验） | 与 `--cold-q2-lut` 把冷专家压 2-bit 直接冲突：本次 28 题 28/28 → 24/28（§4）。我们没有干净的 IQ3_XXS 对照（§26 的 QUASAR+Q8 engram 整包不算）。 | — |
| 四条 GGUF 显存技巧：`-ot per_layer_token_embd=CPU`、`-lzm on`、`-fa on -ctk q8_0 -ctv q8_0`、`--moe-cache-fit` | **可用（已有等价）** | PLE 默认已在主机；`--ple-direct` 已测 72.03 更慢（§29 v6），`-lzm on` 等价于它，48GB RAM 用不着；`--kv q8_0` + 原生内核在产线；`--moe-cache-fit` ≈ `--vram-pool` + `--expert-swaps 256` + `--expert-profile` + `--cache-bias 0.5` + `--prefill-cache-bias 0.5` + `--draft-cache-boost 2.0` + `--draft-head-q4/--draft-screen`（已调，§14/§25）。 | 0 |

### 2.3 推理 / 引擎

| 思路（他们测的） | 判定 | 怎么用 / 为什么不用 | 预期 |
|---|---|---|---|
| MTP K×C 三区：C=1→K=2；C=2–4→K=1；C≥8→关 MTP。C=16,K=1 验证 32 token 会唤醒 63.8% 专家 | 单流 **不可用**（已到本地最优）；批量 **待试** | 他们的 K 不等于我们的 `--mtp-window`，不能照搬数值：我们 `--window 8`、`--mtp-window 8`、`--lookup 3` 是 §14/§23/§25 扫出来的最好；2/4/6/7 都差，12/16 LOAD_FAIL。批量 §13.2 只测过 `--batch 2 --batch-mtp on`（16K）→ 合计 102.7（+34%，单路约 51–53）；**没测过** `--batch-mtp off`、`--batch-mtp-cap 1/2`、`--batch-mtp auto`。我们 VRAM 只驻留 16% 专家，和他们的满驻留完全不同，更可能该收窄。命令见 §6-E1。 | 单流 0；批量合计可能变（不是单流 100） |
| RL 后长思考 → 外部 DFlash2 接受率 85%→24.7–28.7%，不如原生 MTP K=2 | **不可用**（同向已证） | 我们早测过：DFlash2 80.14 vs 原生 MTP 80.15（§7）；换新 MTP 头后 DFlash2 77.77（§24）。原生 MTP 在产线，接受 131/190~143/183（§7）。测 Agentic387 也别开 DFlash2。 | 0 |
| 换引擎：Basalt（PLE Q8 胖 10GB、C≥32 拒投机）、SGLang、NInfer、llama.cpp | **不可用** | 那是 96GB Blackwell 的账。我们试过 poly15 / poly16 / main / poly15-share / 社区 sm89 补丁，全在 80–84 上下（§21–§25）；6GB 上只有 poly15 这条线在跑。 | 0 |
| 长上下文：30 层 GDN 零 KV 膨胀、1M KV 池约 26 MiB/1K token；PLE 卸载几乎零降速 | **可用（已有，但不是速度目标）** | §27：默认 133K 到顶；`--vram-reserve-mib 512`→150K；再 `--kv-resident 32768`→333K（decode 29.6）；1,044,507 token 端到端 3h21m 通过。日常别开（§25 `--kv-resident 4096` → 62.68）。 | 与 100 无关 |
| 504 tok/s 单流 × 思考更短（8/9 分位比 27B dense 短）→ 墙钟快 3–6× | **不可用 / 提醒** | 504 是 96GB Blackwell 的 NInfer，不是 GGUF 档（他们 24GB 的 GGUF 才 241–246，而且没给 6GB 的数）。我们的墙钟杠杆是 `reasoning_effort` 与 prefix cache；都不改 m400。 | m400 0；墙钟可 −23% |

**合起来**：他们比我们多出来的东西，几乎全在「96GB Blackwell 的引擎/核」和「他们自己有权重的后训练」；
在 2060 6GB 上，我们已经在引擎这一层吃到了同类思路的本地最优。

## 3. 模型本身：Agentic387 的 GGUF 能不能直落我们引擎（纸面；另一路在测）

| 维度 | 我们（本地 header） | Agentic387 UD-IQ4_XS（卡） | 判断 |
|---|---|---|---|
| 架构 | `qwen4exp`；41 block（40 + MTP）；256 专家 top-8；ffn 512；nextn 1 层 | 同基座 Qwen4-35B-A3B：40 层 10×(3 GDN+QSA)、256 选 8、512 微专家、内置 MTP | 同构，理论上可直落 |
| PLE | 第二片单张量 `per_layer_token_embd.weight`，IQ4_NL，10.73 GiB，主机 mmap | UD-IQ4_XS：PLE 是 group-32 IQ4_NL（4.500 bpw），与主干同在一个 GGUF | 引擎默认从分片读；单文件若不被自动认出，可试 `--ple-gguf <该文件>`（未实测） |
| MTP | `blk.40.nextn.*`（Q5_K）+ `--draft-head-q4`（131072/248320 行，144.0 MiB） | 卡：原生内嵌（UD 保护 Q5_K–Q8_0）；用 `--spec-type draft-mtp`（llama.cpp 口径） | 可用原生 MTP；**别拿我们的 12-07 mtp 补丁去打它** |
| 量化 | UD 敏感层 Q8_0/Q6_K/Q5_K + IQ4_XS 专家；`--dense-requant q4_k` 已应用 | UD + 334 轨迹 imatrix | 同型；`--dense-requant` 是引擎加载期开关，对所有模型一样 |
| 尺寸 | 两片 32.04 GB（29.84 GiB），去 PLE 约 19.1 GiB | 单文件 31.54 GB（卡） | 相近；6GB 上驻留专家数可能变，看日志 |

落地注意（给实测那一路，都是纸面）：

- **不要直接复用我们的 `--expert-profile ...\experts-trained.bin`**：它是 abliterated IQ4_XS 的使用计数训的，而 Agentic387 的 RL 会改隐藏态→路由分布；引擎 serve 还会把计数**写回**这个文件。用新路径（或去掉该参数）；§26 里不匹配的 profile 让 QUASAR 从 78.79 掉到 71.99。
- 它是**非 abliterated** 的后训练模型：拒答风格/指令遵循可能不同；我们的 89 题（IFEval/HumanEval 等）必须本机重跑。
- 本机口径只认：m400（3×400 取中位）、28 题（28/28）、89 题（≥66/89）；不认他们的 798/711。
- `SHA256SUMS` 里有 3 个 GGUF + 2 个 mmproj + 1 个 imatrix；到本地后请核 SHA（本次没核）。
- 只有 `--ple-gguf` 指向同源权重才该混用；别拿我们的 PLE 去配它的主干。

## 4. 本次补测：`--cold-lut` / `--cold-q2-lut`（2026-12-20 01:52–02:00）

**为什么试**：8083 日志显示 **9512/10496 个专家在 15.3 GiB pinned RAM 里由 CPU 算**；help 有两条 §29 没试过的项：
`--cold-lut`（native-tier T-MAC bit-plane，help 称同档无损 repack）/ `--cold-q2-lut`（冷专家压 2-bit）。
poly15 源树里的社区实测（RTX 5060 Laptop 8GB，同 UD-IQ4_XS，32GB RAM，q4_0 KV，13 线程，reasoning off，warm 短答）：
`--cold-q2-lut` decode 49.9→65.8（**1.32×**；RAM 受限时 2.0–2.5×）；140 条短题 128.8→128.6/140（只覆盖短题）。
那是**引擎侧**的线索，不是 Agentic387 的。

**做法**：复制 `D:\HarnessWork\kvmem\native-8083.json` 成 8085 配置（port 8085、独立 log、args 末尾加 flag；其余参数与产线逐字相同，含 `--expert-profile`）；
写 `.paused`→停 8083 的 serve.server+strata-poly→`serve.server --engine strata --config <cfg> --port 8085`→等 `/health` loaded→`node m400-8085-native.mjs`。
测完停 8085、删 `.paused`、写 `.start-request`、等 8083 loaded、`preflight.mjs`。
（没改 8083 的生产配置文件；没 commit。）

| 测试臂 | 加载 | T-MAC repack | m400 各次（3 条 prompt → 中位） | 各次中位 | 28 题 |
|---|---|---|---|---|---|
| 基线（改前 8083，同会话，仅一次） | 已有 | — | 81.13 / 83.61 / 80.19 → **81.13** | 81.13 | 历史 28/28 |
| `--cold-lut`（native 档） | 82.8 s | 8853 个冷专家，14.16→**14.59 GiB** private LUT heap，34.33 s | ① 69.34 / 76.94 / 75.25 → **75.25**；② 79.09 / 80.17 / 75.81 → **79.09** | 75.25、79.09（两批中位 77.17） | 没跑（更慢） |
| `--cold-q2-lut`（2-bit 档） | 91.0 s | 8853 个冷专家，14.16→**8.11 GiB** private LUT heap，46.00 s | ① 73.24 / 84.65 / 86.07 → **84.65**；② 93.82 / 84.95 / 83.81 → **84.95**；③ 90.97 / 87.79 / 83.89 → **87.79** | 84.65、84.95、87.79（三批中位 **84.95**） | **24/28**（genTps 96.96，avgTok 114.1） |

- 两条臂都能加载；启动日志都写 `cold LUT cache '...tmaclut': creating temporary cache: permission denied; using heap with the expert RAM budget`
  → **没有落盘 `.tmaclut`**，用的是 14.59 / 8.11 GiB 的私有堆（`--cold-lut-cache` 指到可写盘这条路径没测）。
- native 臂期间出现 `host RAM pressure (avail ≈8.6–8.7 GiB < soft_floor 8704 MiB)` 多次；q2 臂没有这条。native 比基线低 2.5–7.3%，里面可能有堆/内存压力成分，但差这么多，不认为换文件映射能翻成收益。native 臂只跑了两批就停（已确定不采纳）。
- **28 题明细（cold-q2-lut，只跑了一次）**：数学 9/9、逻辑 4/4、代码 4/6、知识 4/6、指令 3/3。
  错：`co3` 答 `[3, 1, 2]`（应 `[3,2,1]`）；`co5` 答 `0.30000000000000001`（应 …004）；`kn5`、`kn6` **用满 400 token 没给出最终答案**（空文本）。
  avgTok 114.1 vs §7.1 基线的 92.4 → 思考变长/空转的迹象。28 题本身有 ±1–3 的运行方差、只跑一次是 caveat；但仓库的采纳规则是「不许比 28/28 低」，它不通过。没时间跑 89 题（8085 要让给 a387-test）。
- **判定**：`--cold-lut` = 明显变慢，**不可用**；`--cold-q2-lut` = +4–8% 的 m400 换 28/28→24/28，**不采纳**。
  不再追这条线；若有人要抢救那 5%，只有 `--cold-lut-cache D:\...`（避开权限→堆）+ `STRATA_TMAC_Q2_MODE=g64_sym|g32_aff|g64_aff` 重过 28/89，优先级低。
- 产物：`D:\HarnessWork\kvmem\native-8085-coldlut.json`、`...\native-8085-coldq2lut.json`（8085 专用副本，可留作复现）、
  `...\coldlut-8085.log`、`...\coldq2lut-8085.log`、`...\bench\coldq2lut-28q.json`。
- 收尾：8085 已停；`.paused` 已删、`.start-request` 已写；8083 42 s 内 loaded=true；`preflight.mjs` **15/15**；无 8085 监听。

为什么 5060 Laptop 的 1.32× 没复现：机器不同（8GB/32GB，q4_0 KV，13 线程，reasoning off，上限 128 token），我们 §15 采样时 GPU 91–93% 忙、VRAM 90%、CPU 67–73%——
瓶颈不只在 CPU 冷专家。他们那 1.32× 的 baseline 是 49.9 tok/s 的 5060 Laptop，不是我们 81 的 2060。

## 5. 读 help 时看到、但与 100 无关或风险高的剩余项（不要重复踩）

| 项 | 是什么 | 判定 |
|---|---|---|
| `--batch-mtp off` / `--batch-mtp-cap N` / `--batch-mtp auto` + `--batch-mtp-max-seqs` / `--batch-mtp-min-hit` | 批量投机的收窄/命中率门控（K×C 的可调实现） | **待试**，仅批量合计；§6-E1 |
| `--consensus-bias F`（需 `--cache-bias-from-rank K≥1`） | 多行 batch 的两遍 consensus 路由 | 仅 batch；`--cache-bias-from-rank 2` 单独试过 73.49（§15），不如默认。低优先 |
| `--gpu-route-top N`、`--gpu-skip-weight F`(+`--gpu-skip-min`/`--tail-renorm`)、`--skip-weight F`、`--prefill-skip-weight F`、`--route-top N` | 按权重/排名剪路由的**有损**近似家族 | 不建议；产线已有 tail-skip 4 + cache-bias 0.5，§14 更激进（2.0+32）是 126.48 但 2/28。要试必须先过 28/89 |
| `--dense-requant iq4_nl/q5_0/q5_k/q4_0`（可 `+head`） | 换一种 dense 重量化 spec | 与 q4_k 同档、速度大致同；质量向，不是冲向 100 的杠杆 |
| `--stage-ahead/--stage-mib/--stage-read-mib/--cpu-share` | prefill 分批 | 只在 prefill；§13.3 的 prompt-batch 2048 已证明没转化成 m400（§29 v2） |
| `--prompt-cache-every`、`--shared-prefix-mib`、`--pinned-session`、`--conversation-cache-*` | 前缀/会话复用 | 省墙钟（多轮）不是 m400 |
| `--ple-direct` + `STRATA_QWEN4_PLE_AHEAD=1` | Windows 下 PLE direct 的预读 | §29 的 `--ple-direct` 已 72.03 更慢；map 是默认且更快，不值得回头 |

## 6. 下一步值得试的 3 个（cold-LUT 已测并否决之后）

### E1（最便宜，仍不是单流答案）：双槽按 K×C 收窄投机
§13.2 只测过 `--batch 2 --batch-mtp on`（16K，合计 102.7）；Agentic387 的 K×C 说：C 变大或专家命中不够时，验证多 token 会多唤醒专家、可能变负收益。
我们的 VRAM 专家只有 1643/10496（16%），更该测「少投机/不投机」。用 8085 临时实例，只改副本配置：

```powershell
# 副本：把 args 里的 --max-context 1048576 改成 16384；加上下面 3 个臂的开关（每次只改一组）
#   A: --batch 2 --batch-mtp on                 （§13.2 已知：合计 102.7）
#   B: --batch 2 --batch-mtp on --batch-mtp-cap 1
#   C: --batch 2 --batch-mtp off
# 参考：--batch-mtp auto --batch-mtp-min-hit 0.60（默认门限；我们命中率低，可能直接不投机）
$d='D:\HarnessWork\dafeiyu-engine\configs\rtx2060-6gb'
$j=Get-Content "$d\native-poly15.json" -Raw | ConvertFrom-Json
# 手改 $j.args 里 --max-context 的下一项为 '16384'，再 $j.args += @('--batch','2','--batch-mtp','on')
$j | ConvertTo-Json -Depth 10 | Set-Content "$d\native-poly15-batch2.json" -Encoding utf8
.\start-native.ps1 -Config "$d\native-poly15-batch2.json"      # 8085，暂停 8083
# 两路各 1200 token（§13.2 的脚本）；看单路耗时与合计 tok/s
.\start-native.ps1 -Restore
```
预期：单路还是 ~50–60；合计可能比 102.7 再高一点，也可能 `off` 更快。**不解决单流 100。**

### E2（真正的变量，不属我这一路）：Agentic387 的本机口径门
等 a387-test 用他们的 8085 实例测完 m400/28 题/89 题。要点（纸面）：

```powershell
# 8085 副本里换 --model 为 Agentic387 的 UD-IQ4_XS（单文件）；--expert-profile 换成新路径（别让引擎写回我们的）
# 新路径可以直接去掉 --expert-profile；别用我们的 experts-trained.bin
# 其余与产线相同；不要加 --draft-model；不要用我们的 mtp 补丁
node D:\HarnessWork\kvmem\bench\m400-8085-native.mjs
node D:\HarnessWork\kvmem\bench\bench2-8083-effort.mjs --port 8085 --label agentic387 --out D:\HarnessWork\kvmem\bench\agentic387-28q.json
python D:\HarnessWork\dafeiyu-engine\tools\mixed89_eval.py 8085
```
门槛：28/28、≥66/89。过了再看 m400（模型一样大，预计不快于 80–84；若 89 题全面更高，价值在质量不在 100）。

### E3（只为质量，不是 100）：UD / dense-requant 的质量回补
本次只动了冷专家，就付出 28 题 24/28 的代价——说明 2-bit 冷路不能碰。若后面要提质量，方向是「同 bit 下换更聪明的码本」而不是压 bit：
`--dense-requant iq4_nl`（非线性码本，help 支持的 spec）替代 `q4_k` 跑 28+89，看速度是否在同噪声内、质量是否更好；
或者用我们自己的题目轨迹做 imatrix 重新量化（需要量化工具，不在本轮任务内）。**不会把 m400 推到 100。**

## 7. 一句话给下一个接手的人

Agentic387 值得试的只有「换他们发布的权重」和「批量 K×C 的投机收窄」；后训练、FP8/NVFP4、BF16 PLE、imatrix、PLE offload、`--moe-cache-fit` 对我们不是不可用就是已有。
本次试过的 CPU 冷专家 T-MAC（native / q2）也没成：native 更慢，q2 只 +5% 左右还掉题。**单流 100 tok/s 在这张 2060 上目前没有纸面可交付的下一步；剩下的只能靠换模型，或改内核/编译（超出本任务）。**
