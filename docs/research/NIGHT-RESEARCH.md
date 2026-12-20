# 过夜调研：让 RTX 2060 6GB 上的 Qwen4-35B-A3B 更快（2026-12-20 凌晨）

> 只读调研：读了 PolyStrata / Niko Strata 的 GitHub release、commits、issues/PR、docs、本地源码与二进制字符串、B站、lcz.me、Hugging Face 帖子、几篇 2026 论文。
> **没有启动/重启任何 GPU 进程，没有改生产配置，没有杀进程，没有 git commit。**
> 下面写的“实测数字”都是**别人公开的**（或我们仓库已有的），不是这次跑的；本机结论以 [benchmarks.md](../benchmarks.md) 为准。
> 时间点：2026-12-20 02:56–04:00（Asia/Shanghai）。此时 8083 暂停、8085 被 a387-test 占着——**下面的实验都要等 8085 空出来再做；8083 不动。**

## TL;DR：先看这四件，按“先试哪个”排序

| 顺位 | 试什么 | 怎么改 | 公开证据（别人实测） | 我们的预期 | 风险 / 成本 |
|---:|---|---|---|---|---|
| **1** | **`STRATA_SM75_PERF=1`**（PolyStrata poly.15，生产直接可加） | config 加 `"env": {"STRATA_SM75_PERF": "1"}` | PolyStrata DETAILS：Turing 专用内核，默认**故意关着**，`=1` 才开，内核级 bitwise 等价。Niko #2197：6 台 sm_75 机器 **+1.5%～+23%**（随包/深度）；配对 A/B 的 series 单独 **decode +7.3%**、prefill +4.3% | 可能 decode、prefill 都涨；也可能像 2080Ti 那样没变化。**这是唯一还没试过的“官方已写好的生产引擎开关”** | 极低；不用换 exe，加 env 重启；5–10 分钟可判定 |
| **2** | **poly.16 + `STRATA_READ_AHEAD=0`**（只针对 Windows prefill 回归） | 临时换官方 poly.16 exe；config 加 `"env": {"STRATA_READ_AHEAD": "0"}` | PolyStrata #866（同是 **2×RTX 2060 + 48GB + Win11**）：prefill at 3K **+5.03%**、at 2K **+13.60%**，decode 不变，端到端 −3.06% / −7.90%，输出 **byte-identical** | 只涨 prefill（2–3K 档）；decode 仍是 poly.16 的 ~81.45（§23），不要当 decode 提速 | 低；换 exe、需回退。poly.15 没有这条 per-prefill 路径，**在 poly.15 上设它没用** |
| **3** | **Niko Strata 0.1.84 的 sm_75 环境变量**（只给 8090 的新引擎；不动 poly） | 8090 的 config `env`：先 `STRATA_BF16_TC=1`；再叠加 `STRATA_SELECT_SIMT=1`、`STRATA_PA_V2T=1`、`STRATA_PREFILL_CPU_SHARE_MAX=6144`、`STRATA_PREFILL_CPU_SHARE_NT=32`、`STRATA_SM75_EXP=8` | Niko #10236/#10237（作者 RTX 2060 SUPER 8GB，q4_lite，30,023-token prompt + 128 out）：**24.36s → 20.08s（只开 BF16_TC）→ 19.13s（加宽 CPU share）→ 18.11s（再加 SELECT_SIMT+PA_V2T）**，单次 profile run，不是配对统计 | 对 8090 的 30K 长 prompt 首字/预填明显有帮助；**会改舍入，可能改答案** | 只影响 8090 测试；低风险（可撤销）。decode 收益未知 |
| **4** | **自己编译 CPU 专家 AVX2 prefetch 补丁**（#686 IQ4_XS，+11/−4 行；#687 Q4_K 等） | 把 [PR #686 的 patch](https://github.com/simplexai-labs/PolyStrata/pull/686.patch) 打到 `engine/src/quant/x86/dot_avx2.cpp`，用现有 build 脚本编 sm_75 | #686（**正是我们的 IQ4_XS**）：权重从 DRAM 单核 **5.4 → 10.3 GB/s**；#687（Q4_K）：短上下文 decode **70→76 tok/s**、95K **50→54**，bit-identical | **若有效，是唯一可能动 decode 数个百分点的大头**；9512/10496 个专家在 CPU 算，正好吃这个 | 中：要自编；作者只在 Linux/Zen2 测过；Windows/MSVC 没验证。内核只加 prefetch，理论 bit-exact |

一句话：**PolyStrata 侧最便宜的未试杠杆是 `STRATA_SM75_PERF=1`；要动 decode 上限，只有它和 #686 这两个新东西了。** 其余（poly.16、Niko 的开关）主要赚 prefill/首字，不改变 80–84 的 decode 基线。

---

## 1. 值得马上试（详细版）

### 1.1 `STRATA_SM75_PERF=1` —— poly.15 生产可加，尚未试过

**是什么**

- PolyStrata 源码 `engine/include/strata/core/sm75_series.hpp` 写着：Turing（sm_75）内核由 rafatxf / imanu86 / xrip 贡献（上游 PR #2069–#2072、#2081、#2091–#2093、#2145–#2146、#2220–#2223、#1821），**与它们替换的内核 bitwise 等价**；“队里没有 sm_75 卡确认，所以 **ON ONLY WHEN ASKED FOR**：`STRATA_SM75_PERF=1`”。
- 我们本地 **poly.15 的 `strata-poly.exe` 里确实有这个字符串**（以及 `STRATA_SM75_IL`、`STRATA_Q2_WARP`、`STRATA_TC_SM75` 三个子开关）。所以这不是纸面 flag，二进制里有代码。
- **它不在生产配置里，仓库文档 §13–§30 也没测过它**（我 grep 过 docs）。这是目前唯一一个“官方已经编进去、文档说能开、但我们还没试”的无损开关。

**公开的收益证据**

- Niko1221/Strata [issue #2197](https://github.com/Niko1221/Strata/issues/2197)（rafatxf，Turing 系列的原作者，56 条评论）：
  - 6 台 sm_75 机器实测 `STRATA_SM75_PERF=1`：**+1.5%～+23%**（随 pack 和上下文深度不同），60 分钟 soak 无错。
  - engine 0.1.54（Strata 0.2.8）上 3×2080 Ti、IQ3_S、3 轮交替配对：**series 单独 decode +7.3%**、prefill +4.3%；12/12 对为正。
  - 再叠 `STRATA_SM75_EXP=8`（i-quant pack 的 expert mode 8）可到 **+21.3%**；但**这个子开关在 PolyStrata 的二进制里没有**（见 §2.2 的字符串核对），只能在 Niko 的引擎上试。
  - 也说清楚了“等价”的意思：内核结果等价；遇到几乎平票的答案，可能选另一个同样好的 token，大多数文本不变。别把它宣传成“逐字节无损”。
- 反证：PolyStrata `DETAILS.md` 同时提到，维护者在一台 RTX 2080 Ti / 48GB 上用某个 pack 测得**没有速度变化**（#7041 又报 32K→207K 冷 prefill +5%～+21%）。我们的 6GB + CPU 专家外溢场景没有公开数据 —— 所以必须自己测。

**怎么开（落盘位置很重要）**

`start-native-8083.ps1` 每次启动会从模板重新生成 `native-8083.json`（第 22–30 行）；所以 **env 要加在模板里**，只改生成物会在下次重启时丢：

```jsonc
// D:\HarnessWork\_upstream\poly15\strata-native-8083.json  （模板）
{
  "args": [ /* 原样不动 */ ],
  "env": { "STRATA_SM75_PERF": "1" }
  // ... 原样其他字段
}
```

- 生成后的 `D:\HarnessWork\kvmem\native-8083.json` 也会带 `env`（脚本原样 `json.load` → `json.dump`）。
- `terminal/serve/server.py:6356` 会把 `cfg["env"]` 合并进子进程环境（我看了本地 poly.15 源码）。
- 8085 临时实例同理：在它用的那份 config JSON 加 `env` 即可。
- 该开关在进程启动时只读一次；**必须重启引擎**。回退：把 env 删掉或设 `"0"`。
- ⚠️ 不要现在动 8083（暂停中）、也不要动 8085（a387-test 在测）。等它空出来再做；用你们的 8085 临时实例流程即可。

**怎么验（最小充分）**

```powershell
# 同配置、只差 env；先 base（env 无），再 SM75（env=1）
node tools/m400.mjs 8085                      # 3×400，看中位，至少 3 轮
node tools/prefill_bench.mjs --port 8085 --label sm75-perf --repeat 2 `
     --tiers 1024,2048,4096,16384 --log <本次引擎日志路径> --out docs/prefill-sm75perf.json
```

- 判定：m400 中位 **≥ +3% 才算**；prefill 至少一档 ≥ +3%。若只是噪声 → 记“无”，不要开。
- 质量：`STRATA_SM75_PERF` 是内核等价的，但仍可能出现 near-tie 换词；如果速度有明显提升，按老规矩过 28 题 / 89 题再采用。m400 没变化就不用开。
- 预期：参考值 +7.3% decode（3×2080Ti 的 series），我们的 6GB CPU 外溢场景可能更明显也可能 0。

---

### 1.2 poly.16 + `STRATA_READ_AHEAD=0` —— 赚 Windows 的 prefill，不是 decode

**新问题（issue #866，2026-12-18，仍是 open）**

- 作者 Kross2710 的机器：**双 RTX 2060（SM75）+ 48GB RAM + Windows 11**，和我们非常像。同一个 poly.16 exe（`bb3381bd`）、同一组 flags、同一份 expert-profile，只差 `STRATA_READ_AHEAD=0`。
- 症状：poly.16 在 Windows 上每次多 pack 的 prefill 都会做 ~14.5 GiB 的**逻辑** `ReadTransferCount`（~2,575 次 ReadFile）+ ~3.36M 额外 page faults；默认读 ahead 的 8 MiB buffer 读进来又扔掉、开销落在 prefill 上。`STRATA_READ_AHEAD=0` 后逻辑读量 −99.9999%，page fault −86%。
- 实测（同一 exe 的 config-only A/B、输出 SHA-256 相同）：

| | 3,059→256 | 2,035→256 |
|---|---:|---:|
| prefill 延迟 | 8,549 → 8,139 ms（−4.80%） | 6,954 → 6,122 ms（−11.96%） |
| prefill 吞吐 | 357.8 → **375.8 tok/s（+5.03%）** | 292.6 → **332.4 tok/s（+13.60%）** |
| decode | 52.1 → 52.1（0%） | 67.3 → 67.6（+0.45%） |
| 端到端 | −3.06% | −7.90% |

- 局限：作者只测了 2K/3K 两种长度、一台 48GB 的 Windows 主机、单次 A/B；16–24GB RAM 的机器没测。我们正是 48GB，条件吻合。
- 注意这是**逻辑读**（多半命中 Windows File Cache / Standby），不是磁盘物理读。

**为什么 poly.15 上设了也没用**

- 我看了本地两份源码：poly.15 的 `engine.cpp` 里 `read_ahead` 只用在 `fill_expert_cache()`（载入时，约 L5542/L5554）；poly.16 在 `win_run_ahead`（约 L20830）和 `win_layer_ahead`（约 L24133）新增了每个 prefill 都会走的两处 `read_ahead_cancellable()`，而且不判断宿主 RAM 是否充裕 → 这才是 #866 的回归。
- 所以：**poly.16 专属**；poly.15 上无需试。
- poly.16 本身我们已经测过（§23）：m400 中位 **81.45**，≈ poly.15（80–84）；28 题 28/28。所以**不为了 decode 换 poly.16**；只为了这次 #866 的 prefill 修复。

**怎么试**

1. 官方 poly.16 Windows 资产（release `v0.2.20-poly.16`，`strata-poly-windows-x64-5b8b827ef8390f97.zip`，121,854,879 B，sha256 `0c88edbc21f0799761a8595c37563d5f97d3b65fa5aa2673dd0377ed8925df5e`）解到一个临时目录，别覆盖生产 exe。
2. 同参数（生产全参数不动），config 加：
   ```jsonc
   "env": { "STRATA_READ_AHEAD": "0" }
   ```
3. 比较时**只换 exe + env**，别同时改别的东西。poly.16 在 sm_75 上默认把 `mtp_window` 从 8 改成 4（#818 的修复；`26cdc8573`），这已经包含在 §23 的 81.45 里，不是新变量。
4. 验：`prefill_bench.mjs` 的 1K/2K/3K/4K/16K；再跑 m400 确认 decode 不回退。判定：prefill **≥ +5%**、decode 在噪声内。若成立，可以只在上线 poly.16 后常驻这个 env；不成立就回 poly.15。

**不要误读**：#866 也提到有些内存紧的 host 需要读 ahead 才快（原文“genuinely memory-constrained Windows hosts (16–24 GB RAM) were not tested”）。我们是 48GB/单卡 2060，属于它测的那类；但如果 m400/短 prompt 变慢，就回退。

---

### 1.3 Niko Strata 0.1.84 的 sm_75 开关（8090 的测试实例）

> 前提：0.1.84 的 `strata-q4-lite` CUDA13 就是当前 NVIDIA 的 Qwen4 引擎。2026-12-19 的 **v0.2.35** 没有重编 CUDA q4_lite（0.2.35 新的 Qwen4 0.1.85 是 AMD 和 Mac 的；未重编的引擎沿用 0.2.34 文件）。所以 **0.1.84 已经是最新**，不用为 NVIDIA 0.1.85 重下。
> 官方 release 的 Qwen4 模型是 32.9GB 的 UD-IQ4_XS，正在下载/8090 待测；下面的证据来自别人（同引擎 0.1.84 的 q4_lite）。

**证据一：`STRATA_BF16_TC` 等 5 个 sm_75 prompt 开关（Niko #10236 / PR #10237）**

- 作者 trim21，**RTX 2060 SUPER 8GB、Qwen4-35B-A3B GSQ-RCO-IQ2_S、q4_lite**，**30,023-token prompt + 128 output**，单次 profile run（不是配对统计）：
  - 无表：**24.36 s**
  - 加 `STRATA_BF16_TC=1`：**20.08 s**（−17.6%）
  - 再加宽 CPU prompt share（见下面两个变量）：**19.13 s**
  - 再加 `STRATA_SELECT_SIMT=1` + `STRATA_PA_V2T=1`：**18.11 s**（相对基线 **−25.66%**）
- 五个开关是下文这套（作者在 issue 里明确列出；二进制里全都有）：
  - `STRATA_BF16_TC=1`：BF16 projection 走 FP16 Tensor Core（2060 有 FP16 TC，没有 BF16 TC）；**会改舍入**，题面说可能出不同答案（其它文档：Quadro RTX 8000 上 9 对 prompt 有 3 对变了；decode 没有提升，prefill +20–34%）。
  - `STRATA_SELECT_SIMT=1`：tiled FP32 QSA block scorer。
  - `STRATA_PA_V2T=1`：v2 prompt attention，带寄存器 staging。
  - `STRATA_PREFILL_CPU_SHARE_MAX=6144`：把 auto CPU share 的 prompt chunk 上限从默认 3,072 token 放宽到 6,144；`STRATA_PREFILL_CPU_SHARE_NT=32`：让 CPU share 也可以接手一个 chunk 里被最多 32 个 token 用到的专家（默认只接手 ≤8 token 的专家，省下的反复读）。Niko `DETAILS.md` 说这两项要一起抬高才够到 4K 以上 prompt；也是**改输出数值**的近似项（旧文里 KL ~0.004），不是无损。
- **我们在本地 Niko `strata.exe`（0.1.84）的字符串里核对过：5 个名字都在**（`STRATA_BF16_TC`、`STRATA_SELECT_SIMT`、`STRATA_PA_V2T`、`STRATA_PREFILL_CPU_SHARE_MAX`、`STRATA_PREFILL_CPU_SHARE_NT`），所以现在这份 0.1.84 就能试，不用重新下载/编译。
- 行为：这些是**数值/舍入会变**的开关，不是无损。不要用于最终质量结论前先不设质量门。

**证据二：`STRATA_SM75_PERF` 系列 + `STRATA_SM75_EXP=8`（#2197）**

- Niko 的 Strata 从 0.2.23 起 Turing 系列**默认已开**（Niko docs `OLDER_GPUS.md`）。`STRATA_SM75_EXP=8` 是把 i-quant（IQ2_XS/IQ3_XXS/IQ3_S…）的 grouped-expert 布局设为 mode 8（只对 Turing；i-quant）。
- #2197 的 1×V100/2×V100 表里：mode 8 在 IQ3 上单独 +2.7%～+12.3%；engine 0.1.54 上 series+mode8 合计 +21.3%。**它不是 PolyStrata**（PolyStrata 的二进制没有 `STRATA_SM75_EXP` / `STRATA_EXP_MODE` 字符串）。
- 可在 8090 上叠：`"STRATA_SM75_EXP": "8"`（找不到/不生效也无害）。

**建议的 8090 env（分两步，别一把梭）**

```jsonc
// 第二步：在 A 有收益后，再把其余加上做 A/B
"env": {
  "STRATA_BF16_TC": "1",
  "STRATA_SELECT_SIMT": "1",
  "STRATA_PA_V2T": "1",
  "STRATA_PREFILL_CPU_SHARE_MAX": "6144",
  "STRATA_PREFILL_CPU_SHARE_NT": "32",
  "STRATA_SM75_EXP": "8"
}
```

- 第一步只加 `STRATA_BF16_TC=1`（单独就能拿 24.36→20.08s 的大部分）；第二步叠全。
- 8090 的 prefill 可以用仓库已有脚本：`node tools/prefill_bench.mjs --base http://127.0.0.1:8090 --no-preflight --no-needle ...`（脚本头注释就是为 8090 的 Niko OpenAI 服务写的）。
- 提醒：Niko 引擎启动时会把 env 写进子进程（其 config 的 `env` 对象，旧版同样支持）。等 8090 起稳、先测一次 baseline，再关掉重启加 env，否则读数混在一起。
- 这些开关**只动 8090 的 Niko 引擎**；PolyStrata 二进制里没有这几个（见 §2.2），不要在 8083/poly.15 上找它们。

**Niko 其它 6GB 经验（低优先、仅 8090）**

- lcz.me 的 RTX 2060 SUPER 8GB / Strata 0.2.28（Qwen4 0.1.74，不是我们 0.1.84）：`--expert-cache 1280 --resident-budget-gib 12 --max-context 4096 --prefill 512 --kv int8 --vram-reserve-mib 768 --spec 2 --conversation-cache-mib 0`；他们最初 4.9→5.6→23.9 tok/s（加大专家缓存/RAM 驻留），后来把 `--prefill 512` 换 `--prefill auto:4096` + `--kv k8v4 --kv-resident 20480`，32K/64K prefill 170→1083 / 141→1100 tok/s、decode ~19 tok/s。**关 MTP（只用 `--spec 2`）在那边更快**；首轮 MTP 变慢。不同引擎版本/模型，仅参考，不能直接套。
- Niko #9638（RTX 3060 Laptop 6GiB sm_86，GSQ-RCO IQ3_XXS，Windows）：6GiB 上 `--spec 4 --draft-conf 0.70` 比 `--spec 6 --draft-conf 0.35` 好（“over-drafted”）；`STRATA_ROUTE_TAIL_SKIP` 等属于有损家族。该帖的 “Balanced 64K / Turbo 64K” 是叠加多项：`--host-core sibling --aux-cpus auto`、`STRATA_PREFILL_CPU_SHARE_NT=16`、`STRATA_PREFILL_LAYER_MAJOR=1`、`--kv q4_0 --kv-resident 16384` 等，**不是单变量结论**，不要照抄。
- 再次提醒：这些是 **Niko 的 Strata** 的参数，PolyStrata help 里没有同名选项（例如 `--spec`、`--draft-conf`、`--host-core`）。

---

### 1.4 自己编译：CPU 专家 AVX2 dot kernel 的 prefetch 补丁（#686 / #687）

**为什么值得看**

- 我们 10,496 个路由专家里 9,512 个（≈90.6%）在 CPU 算。CPU 端是 DDR4-2933 的读带宽 + AVX2 dot 内核。每个 token 的 CPU 专家都在“按行读权重 → 乘 → 丢”。AVX2 内核只提前预取“后两块的第一条 cache line”，剩下 136 字节和下一次调用的行都变成 demand miss。
- phorel 在 12-12 给了两个**纯 prefetch**的 PR，**结果 bit-identical**：
  - [#686 IQ4_XS](https://github.com/simplexai-labs/PolyStrata/pull/686)：`dot_iq4_xs_q8_K_x4_avx2` 与 `rows_iq4_xs_q8_K`；**只有 1 个文件、+11/−4 行**。作者单核 Zen 2 从 DRAM：**5.4 → 10.3 GB/s**（cache 内 10.5）。
  - [#687 Q4_K/Q5_K/Q6_K](https://github.com/simplexai-labs/PolyStrata/pull/687)：Q4_K 四行内核 DRAM **6.3 → 14.4 GB/s**；端到端 Qwen4-35B-A3B UD-Q4_K_XL（Ryzen 5 3600、32GB DDR4-3333、RTX 2060 SUPER 8GB、`--threads 6 --kv q8_0 --max-context 108000 --prompt-batch 4096`）：2.4K 上下文 **69.6→78.3 / 70.9→73.7 tok/s**，95K **51.1→53.5 / 48.8→55.1**。
- **我们的 abliterated UD-IQ4_XS 的路由专家是 IQ4_XS，对应 #686；#687 是 K-quant 模型用的（别的模型也许用得上）。** #687 的端到端幅度可当 #686 的参考。
- 两个 PR 在 12-15 被维护者以 “PolyStrata 必须对上游 Strata core 保持 0-byte diff” 为由 **关闭（未合并）**，让作者先去 Niko1221/Strata 提。我们搜了 Niko 上游，**目前没有对应的已合并 PR**。所以 `main` 里没有它——§25 的 “官方 main 自编 82.09” 不含这两个补丁。

**最小落地步骤（要自己编）**

1. 拿一份 PolyStrata 源码副本（`D:\HarnessWork\_upstream\poly15\PolyStrata-0.2.20-poly.15` 或 poly.16 源码，**别改原树**，复制后在副本里做）。
2. `git apply D:\HarnessWork\_night_research\pr686.patch`（我已把两个 patch 下到这个目录；也可以直接从 PR 链接取）。它只改 `engine/src/quant/x86/dot_avx2.cpp`。
3. 用你们现有的 `build-poly15.cmd` / CMake 流程编 sm_75 CUDA exe（§25 你们已编过 main 的 sm75，流程照旧）。
4. 同一配置、只换 exe 做 m400 + prefill，至少 3 轮；看长短上下文。**这是纯 prefetch，答案应当 byte-identical**，可以额外 sha 对照。
5. 若有效：按贡献规则先提给 Niko1221/Strata 上游（要写清在 Windows/MSVC 也过了），等它流回 PolyStrata 的下一次 merge，而不是在 dafeiyu-engine 里 permanent patch 上游 core。

**风险**

- 作者只在 Linux/Zen2 验证；**Windows/MSVC 没跑过**。我们 i7-10700（8C16T、AVX2、无 AVX-512？）的缓存/内存拓扑不同，收益可能小于 #687 的 70→76；也有“in-cache 行数变少反而略慢”的小概率（#687 的 512-value 行在 cache 内最多 −7%）。
- 它是单核微基准 5.4→10.3 GB/s 的改善，端到端还要受线程数/内存通道/其他阶段影响；先别把它当“稳拿 10%”。

---

### 1.5 还可看一眼的（低优先，别占今晚的时间）

- **`--basinkv`（poly.15 help 有；我们 docs 没测过）**：把 KV 全量放 pinned RAM + 固定 FP16 热片留 VRAM（默认 `--basinkv-resident 2048`）。理论上能把注意力缓存放回的显存还给专家，对 **长上下文** / 133K 上限有用；但它是稀疏/近似注意力，质量需要门；短上下文可能不如现在。我们已试的 `--kv-resident 32768`（短上下文 m400 ~30）、`--kv-block-cache 4096`（68.91）都更慢，别对 basinkv 抱太大希望。要试就在 8085 空后用长文测 + 28/89。**没有公开的 Qwen4 6GB 实测**。
- **`--max-vram-mib N` / `STRATA_MAX_VRAM_MIB`（poly.16 新增，#758/#794）**：给引擎设 VRAM 上限，是防 WDDM 异常的保险，不是提速；poly.15 help 里没有它。暂不试。
- **`STRATA_PREFILL_CPU_SHARE` / `STRATA_PREFILL_ROUTED_STREAM=1`**：Niko 上游文档里的 prefill CPU 份额 / routed-stream 开关（例如 `STRATA_PREFILL_ROUTED_STREAM` 在 3090 上 2K prompt 少 23% 专家拷贝、2K/4K/32K 快 20%/8%/5%，byte-identical）。**我核了 poly.15 的 exe：这两个字符串没有**，所以 PolyStrata 用不上；只是记录一个前沿方向。
- **Niko 的 `--tune quick|thorough`**：`strata launch --tune quick` ≈ 20 分钟、thorough 可达 2 小时；命令行默认不调。它是 launcher 对整机的自动调参，**没有 Qwen4 6GB 的公开结果**，且需要它来启动/管理实例。时间不够就先不做。
- **Niko `--spec` / `--spec-min-p` 扫**：Qwen4 官方默认 `--spec 3`（Control），0.1.84 help 里的 `--spec-min-p` 默认 0.5；#9638 的 6GB 帖子是另一台机器上的 `--spec 4 --draft-conf 0.70` 好。这是最后再扫的低成本项（只对 8090）。

---

## 2. 新事实核对（别被旧结论/名字坑了）

### 2.1 版本状态（截至 2026-12-20 02:56 的 API）

- **PolyStrata**：最新正式版仍是 **`v0.2.20-poly.16`（2026-12-17 15:43Z）**；没有 poly.17。之后 `main` 到 12-19 的 commits 主要是 Metal（Apple10 聚合 MoE prefill、Qwen4 NVFP4 KV、QSA 稀疏 BasinKV、Metal 4 FlashAttention 等）和 serve（#807 ephemeral 缓存保护 / “poly.17 rollout”、#855、#854）。**没有新的 CUDA/sm_75 单流 decode 优化**。所以“升个新版本就会更快”不成立。
- **poly.16** 里和 Turing 有关的只有 #818 的修复：pre-SM80 不再默认 wide `mtp_window=8`、不再 `DraftPolicy::set_all_cached()`，回到 M=4；22GB 全专家驻留的 2080Ti 用户从 107.5 → 116.6 tok/s，但我们的 6GB 外溢场景 §23 测得 81.45（≈poly.15）。#869 的 V100 也说明 `--mtp-window 8` 只对“全专家在 VRAM”的大卡有用。
- **Niko Strata**：最新 **v0.2.35**（2026-12-19），App 0.2.35、Control 0.1.85；主打 NemoChonk-95B、AMD Qwen4 加速。**新的 Qwen4 0.1.85 只有 AMD / Mac**；Windows NVIDIA 的 `strata-q4-lite 0.1.84` 未重编。我们装的就是 `0.1.84 (commit debef41f5c88, CUDA 13.0, archs 75/86/89/120, features: strata_on_main / strata_q4s_tier / strata_spec_long_ctx)` —— 已是最新可用。
- 另外 Niko 的 `v0.2.34` 说的是 “AMD 上 strata-q4-lite 没了，全走主引擎”，**不是 NVIDIA**。NVIDIA 仍是 q4_lite 0.1.84。

### 2.2 二进制字符串核对（本地只读，没有运行）

| 字符串 | `poly15\build\strata-poly.exe`（生产） | `_strata_niko\engine-x\strata.exe`（0.1.84） |
|---|---:|---:|
| `STRATA_SM75_PERF` | **1** | 1 |
| `STRATA_SM75_IL` / `STRATA_Q2_WARP` / `STRATA_TC_SM75` | 各 1 | —（同样有） |
| `STRATA_SM75_EXP` / `STRATA_EXP_MODE` | **0** | 1 / 1 |
| `STRATA_BF16_TC` | **0** | 2 |
| `STRATA_SELECT_SIMT` | **0** | 1 |
| `STRATA_PA_V2T` | **0** | 1 |
| `STRATA_PREFILL_CPU_SHARE_MAX` | 0 | 3 |
| `STRATA_PREFILL_CPU_SHARE_NT` | 0 | 1 |
| `STRATA_PREFILL_ROUTED_STREAM` | 0 | 4 |
| `STRATA_READ_AHEAD` | 1（只有 load 时用） | 0 |

结论：**Niko 的 `STRATA_BF16_TC` / `SELECT_SIMT` / `PA_V2T` / `SM75_EXP` 等在 PolyStrata 上没有代码，别在 8083 上设这些 env 浪费时间**；PolyStrata 只有 `STRATA_SM75_PERF` 这一根（及其 3 个子开关）。

### 2.3 你听到的 Niko flag，哪些存在、对谁生效

| 名字 | 是否存在 | 实际作用对象 | 结论 |
|---|---|---|---|
| `--tune quick|thorough|skip`、`--tune-allow-small`、`--retune` | 存在 | `strata launch`（所有模型） | quick≈20 分钟；命令行默认不调；无 Qwen4 6GB 公开结果 |
| `--turbo` / `--turbo-max` | 存在（Niko docs `DETAILS.md` 1245） | **Inkling-2-Mini** 的 tail skip | 跟 Qwen4 无关 |
| `--expert-skip LEVEL` | 存在（`SETTINGS.md` 1055） | **Ling-3.2-Air**（= `--skip-tau 0.05`） | 跟 Qwen4 无关 |
| `--cpu-coexec N` | 存在（`SETTINGS.md` 1054） | **Ling-3.2-Air** | 跟 Qwen4 无关 |
| `--vram-budget-gib` / `--ram-budget-gib` | 存在（`SETTINGS.md` 1051–1052） | **Ling-3.2-Air** launcher | 跟 Qwen4 无关 |
| `--fast-kernels` | **不存在** | — | 文档/help 都搜不到，别找 |
| `--draft-tokens` | **不存在** | — | 对应的是 `--spec N` / `--spec-min-p` / `--draft-conf` / `--lookup-max-t` |
| `--pool-cores LIST` | 存在 | 通用（engine + launcher） | 绑核；不保证增速；我们 12 线程已是最优附近 |
| `--ple q4|q8` | 存在（launcher） | Qwen4：选 PLE 表 Q4（11.5GB）/Q8_0（21.8GB） | 精度/内存选择，不是加速开关（我们的是模型自带第二片） |
| `--mtp on|off` | 存在（launcher） | Qwen4：MTP sidecar | 官方说 off 省 ~1GB 但更慢；lcz 的 2060S 8GB 上 off 反而快（不同版本/配置），可当 8090 的 A/B 项 |
| `--context SIZE` / `--kv FORMAT` | 存在（launcher） | 通用 | 引擎层是 `--max-context` / `--kv`；`--kv` 0.1.84 帮助列 `fp16|int8|q4_0|fp8|k8v4` |
| `--host-core` / `--aux-cpus` | 存在（engine） | 线程绑核 | 在 #9638 的 6GB 收据里是组合项；不单独推荐 |

---

## 3. 已证实无效，勿重试（本机数据，详见 [benchmarks.md](../benchmarks.md) §13–§30）

> 全部是 8085 临时实例、IQ4_XS、m400（3×400 中位）。基线在 80–84 间波动（§29 基线 81.94，§30 基线 ~81.13，§30 的 v20 全带 `--prompt-batch 2048`）。**未见任何“不掉智力”的配置稳定超过 ~84／有损强推值不算。**

### 3.1 §29（poly.15，目标 100；基线 81.94）

| 变体（相对生产） | m400 中位 | 结论 |
|---|---:|---|
| v1 基线 | 81.94 | — |
| v2 `--prompt-batch 2048` | 82.80 | 噪声内；prefill 曾测 +4.2%（866.9→903.5）但 decode 没涨，未采用 |
| v3 v2 + `--stage-ring 1` | 81.58 | 无 |
| v4 v3 + `--stage-next 1` | 80.21 | 无 |
| v5 v2 + `--lookup 2` | 80.43 | 无 |
| v6 v2 + `--ple-direct` | 72.03 | 明显更慢 |
| v7 v2 + `--draft-vocab-file …draft_vocab.bin` | 79.59 | 无 |
| v8 v2 + `--stochastic-mtp --leviathan` | 76.20 | 更慢 |

### 3.2 §30（在 `--prompt-batch 2048` 之上扫；同时含质量门）

| 变体 | m400 中位 | 结论 |
|---|---:|---|
| v9 `--tail-skip 5` / v10 `--tail-skip 6` | 78.19 / 80.15 | 无 |
| v11 `--cache-bias 0.6` | 84.64 | 未过质量门→别当提升 |
| v12 `--cache-bias 0.7` | 85.66 | 同上 |
| v17 `--cache-bias 0.8` | 85.17 | 同上 |
| v18 `--cache-bias 0.9` | 86.46 | 同上 |
| v19 `--cache-bias 1.0` | 85.18 | 同上 |
| **v20 `--cache-bias 1.2`** | **87.79** | **28 题 16/28（基线 28/28）→ 质量崩，否** |
| v13 `--draft-cache-boost 2.5` | 78.47 | 更慢 |
| v14 `--expert-swaps 192` | 80.16 | 无 |
| v15 `--threads 11` / v16 `--threads 13` | 79.55 / 79.97 | 无（12 最好） |
| 同轮 `--cold-lut` | 77.17 | 更慢 |
| 同轮 `--cold-q2-lut` | 84.65 / 84.95 / 87.79 | **28 题 24/28，否** |

### 3.3 更早（§13–§28）已否掉的方向（别重复）

- `--threads` 8/10/14/16 → 78.68/80.46/80.02/76.92（12 最好）；`--lookup 4` → 72.47；`--window 7` → 76.76，12/16 加载失败（引擎上限 8）。
- `--defer-rank 2` → 80.56，4 → 79.48（默认 -1）；`--mtp-window` 4/6/2 → 80.44/83.58/82.95（不优于默认 8）；`--draft-cache-boost 4.0` → 78.17；`--expert-swaps 512` 加载失败。
- 组合拳 `--cache-bias 2.0 --tail-skip 32 --defer-rank 2 --draft-vocab-file` → **126.48 tok/s 但 28 题 2/28**（输出乱码/空），不可用；`--cache-bias 1.0 --tail-skip 8` → 79.96；`cache-bias 1.0 + tail-skip 16 + defer 2 + vocab file` → 79.06。
- `--kv-block-cache 4096` → 68.91；`--max-context 262144` → 79.59；`--kv q4_0` → 76.14；`--kv-resident 4096` → 62.68；`--kv-resident 32768` 短上下文 m400 ~30（只配长上下文用）；`--cache-bias-from-rank 2` → 73.49；`--vram-physical` 交叉 A/B 81.95 vs 83.17，没稳定收益。
- `--draft-vocab-file`（§14 里 80.78）、`--ple-direct`、DFlash2（77.77 / §29 v8 变体也都慢）、`--cold-lut` 等都试过。
- 版本：poly.16 81.45（§23）、官方 main 自编 82.09（§25）、poly15-share 77.83、Q4_K_M 63.7、Unlooped 71.77、Heretic-v3 80.75（均无提升/质量掉）；5 个 main 的 env 开关在 poly16 exe 里根本不存在。
- **`STRATA_READ_AHEAD=0` 在 poly.15 上不是新旋钮**：poly.15 只在载入 `fill_expert_cache` 时 read ahead；不改 prefill 路径（见 §1.2 源码行号）。
- 如果有人在 PolyStrata 上提 `STRATA_BF16_TC` / `SELECT_SIMT` / `PA_V2T` / `SM75_EXP`：**这些字符串在 poly15/16 的 exe 里没有**，试了也不会生效，别浪费时间（它们是 Niko Strata 的引擎开关）。

---

## 4. “别人测什么题”（他们怎么报速度）

### 4.1 PolyStrata 社区 benchmark 的口径

`tools/strata_bench.py --long` / `standard-v1`，**必须**：模型已加载后再测；先 warm-up 一次 chat + 一个 1K prompt 丢弃；thinking off、temperature 0；每项 3 次取 median+range：
- **短聊天**：`tools/ab_engine.py` 的 3 个问题，最多生成 100 token，3 次（9 个请求）。
- **4K / 16K（部分还有 32K）全新 prompt**：生成 word list 按 calibration 定长，生成 24 token，3 次；每次 prompt 带唯一 tag，防止 conversation cache 命中（测的是冷 prefill）。
- **agent session**：system prompt + 4 个工具，5 轮，每轮追加约 1500 words 的项目文件并续写自己的上轮回答，每轮生成 64 token，3 个 session；报告 cache hit（如 69.1%）。部分 `--long` 上 32K。
- 可选 concurrency；标准套件还有 sanity check（11–12 项，含 JSON/工具调用；**代码围栏不算严格 JSON 会挂**，很多 “sanity 失败” 其实是回答正确但外面套了 ```json）。
- 新结果还会列 engine timings（prompt tok/s 取服务端 `read … ms`）与 HTTP client TTFT 分开报；**不要拿 TTFT 折算的 prefill 与应用内 `prompt_n` 混比**。

**6GB / 2060 级公开数（同口径、别跨机器硬比）**

| 机器 | 引擎/模型/配置 | 短聊天 decode | 4K / 16K / 32K prefill | 其它 |
|---|---|---|---|---|
| **RTX 2060 SUPER 8GB**，Ryzen 5 5600G，31.4GB，Win11 | PolyStrata 0.1.66，**UD-IQ2_XS**，128K，安装默认配置 | **75.2 tok/s**（64.0–87.2） | **701.0 / 743.9 / 679.2** | agent 5 轮 73.7 tok/s，cache hit 69%；[报告](https://github.com/simplexai-labs/PolyStrata/blob/88dcc0ab182b7d8c4f74eea74d8712d57bbb4d9d/docs/bench-results/2026-12-09-community-rtx-2060-super-qwen4-35b-a3b-ud-iq2-xs/README.md) |
| RTX 3060 Laptop 6GB（Linux，Ryzen 5 5600H 6 线程，30.2GB） | poly.15，Swift IQ4_XS + Q8 engram，128K，`--kv q8_0 --defer-rank -1 --threads 6 --ple-direct --prompt-batch 2048 --vram-reserve-mib 256 --vram-pool --conversation-cache-mib 4096` | **64.6**（58.3–76.0） | 690.4 / 1309.8 | agent 56.2，cache hit 69.1%；同机 poly.12 58.8 / 668 / 1264 → poly.15 +9% decode（[#785](https://github.com/simplexai-labs/PolyStrata/issues/785)） |
| RTX 3050 6GB Laptop（Win11） | 0.1.66，GSQ-RCO IQ2_S，安装配置不变 | **48.4** | 535.3 / 876.3 / 797.2（4K/16K/32K） | agent follow-up 51.5；36 请求 0 失败（[#863](https://github.com/simplexai-labs/PolyStrata/issues/863)） |
| RTX 4050 Laptop 6GB（Win，Ryzen 7 7735HS，32GB） | 0.1.66，UD-IQ2_XS，20,480 ctx | 46.3 / 46.8（thinking on / off diagnostic） | 1038.5/1279.0（on），1180.3/1351.1（off） | 有 2/12 strict JSON 检查因 code fence 失败（[#905](https://github.com/simplexai-labs/PolyStrata/issues/905)） |

> ⚠️ 这些 6GB 本都比我们的 IQ4_XS 模型小（IQ2_S / IQ2_XS），且 CPU/PCIe 不同；他们 46–65 tok/s，我们 80–84，是因为我们引擎+量化+参数不同，不能直接说我们“赢了”/他们“输了”。**唯一值得抄的做法**：新版本对比同机同日同套件（poly.12 vs poly.15 的 +9%），以及报告时同时给 short/4K/16K/agent、cache hit、thinking on/off 两栏。

### 4.2 lcz.me / Reddit / HF / B站上的实测

- **lcz.me（johnnybegood）** RTX 2060 SUPER 8GB / Ryzen 9 3950X / 32GB / Win11 / Strata 0.2.28 + Qwen4 0.1.74 / AtomicChat AD-IQ4_XS（35.43GB）：
  - 测法：**2 条知识问答 + 1 条 Python 小题，4K ctx，单并发，thinking off，temp 0，每条最多 96 token**，取 API 的解码中位。
  - 第一版 4.9→5.6→23.9 tok/s（`--expert-cache 1280 --resident-budget-gib 12 --max-context 4096 --prefill 512 --kv int8 --vram-reserve-mib 768 --spec 2 --conversation-cache-mib 0`），MTP 开反而 11.5；“显存专家缓存 128→1280、RAM 预算 4→12GiB，命中率 29.0%→47.7%”。
  - 第二版：**合成库存清单 + 开头校验码（needle）**，8K–64K；`--prefill auto:4096` 后 32K prefill 170→1083 tok/s、decode 10.8→19.1；64K 141→1100、8.0→19.2；开启 `--kv k8v4 --kv-resident 20480` + `--prompt-cache 2 --prompt-cache-tail --prompt-cache-every 8192`（追问只读 25 新 token）。他日常 40–51 tok/s。**MTP 关掉在那台更快**。→ [lcz.me/topic/3583](https://lcz.me/topic/3583)
- **B站 UP 主/关键词**（2026-12-04～12-19，大多“短对话 tok/s + 长回答/长文”两档）：
  - BV1xqCBzCEpp（冥河老师145，12-10）“6GB 显存跑 35B：RTX 2060 上 65 tok/s”：同款 i7-10700+48GB，KVMem poly.10；**21 发 400-token 长回答中位 64.9**（62–67），参数 `--expert-swaps 64 --vram-pool --vram-reserve-mib 1300 --defer-rank …`（他的旧版；我们后来 poly.15 到 80+）。BV1bHCFzgE1Q 同作者更早 38 tok/s 的踩坑。
  - BV12WCnzbENf（12-11）：“GTX 1070 8G → 40 多 tok/s，2060 6GB → 22–33 tok/s”，测的是 Strata 换引擎 + MTP。
  - BV1sEUVzEEA4（12-19）是**我们自己**大肥鱼的开源实测（80+ tok/s、28 题 28/28、89 题 66/89、1M=133K、双槽 102.7 合计），不算“别人”。
  - BV1HBCez4EDd（12-09）“8GB 显卡榨出 103.3 tok/s：Qwen4-35B-A3B 调优全复盘”；BV1axUzzBEXe（12-19）“3080 10G 也能 175 T/S”；BV1JzUhzoEsU（12-18 月下雪之奶）6G 均速 92；BV1HTC7zCEuL（12-10）IQ4_XS 是 12GB 卡推荐；BV1mvUNzeEUa（12-15）4060 Laptop 8G 为什么没复现（参数锁没锁、首字 vs 生成分开）。→ 这些“XX tok/s”多是不同量化/引擎/上下文，不要照数字。
- **HF 帖子**：[savoji 的帖子](https://huggingface.co/posts/savoji/799257015075383) 指出 Strata 三套 Qwen4 pack 都“能上 6GiB”，但 README **没给 6GB 的速度数字**；论坛里有人 6G 20–30 tok/s、有人说 80–90（多半是 8GB+ 或不同模型）。**没有找到同配置可复现的 HF discussion 实测**。
- **Reddit r/LocalLLaMA**：这轮 web 搜索没有捞到 2060 6GB + Qwen4 的一手实测帖子；有讨论也是 6G 20–30 tok/s 的零散回帖（locdd 等）。**结论：6GB 的硬数据主要在 GitHub issue 和中文站**，Reddit 价值低。
- **Niko 的 6GB 实测**：除 §1.3 的 #10236，还有 #9638 的 RTX 3060 Laptop 6GB 表格：测的是 **短 decode（P1）、9.4K 冷 prefill（P2）、9.4K decode、hard bugfix decode（P3）**，外加 **16-prompt Enterprise Tool/RBAC/RAG gate**（6/6 JSON/Schema、4/4 RAG、raw/semantic 分栏）。这是比“短聊天”更贴近 agent 的题。
- 我们的测试：m400（3×400，中位）、`bench28_effort.mjs` 28 题、`mixed89_eval.py` 89 题、GSM8K-20、MMLU-Pro/CMMLU 各 20、think low/high/xhigh、needle 16.8K/119.7K、1M/333K 长上下文。**质量门槛（28/28、66/89）比多数帖子严**；引用别人数字时不能绕过这一条。

---

## 5. 外网前沿（能落地/不能落地）

> 这里只放“对我们 6GB + CPU 专家外溢有解释力”的；不堆论文名。2026 的论文很多还在模拟器/大显存/公有云场景，**没有能在 2060 上直接开的开关**。真正能落地的是上面 #686 的内核级 prefetch——那其实已经是“论文级”思路的工程版。

- **TwinCore: Native-Exact Heterogeneous CPU-GPU Serving for Memory-Constrained MoE Models**（arXiv 2026-12，[2612.28716](https://arxiv.org/abs/2612.28716)）：让 CPU 端 AVX2 lane 对齐原生 Tensor Core 与 fused-activation 的算术，在 Qwen4-35B-A3B-FP8 等上做到 logits bit-for-bit。**含义**：小卡跑 MoE 的 CPU 专家算术可以做“等价而不是近似”的优化——正是 #686/#687 的路线（纯 prefetch、bit-identical）。不是现成引擎，但可作为“让 CPU 专家更快且不掉智能”的论据。
- **DALI: A Workload-Aware Offloading Framework for Efficient MoE Inference on Local PCs**（arXiv 2026-02，[2602.03495](https://arxiv.org/abs/2602.03495)）：动态专家缓存 + 预测性预取，指出静态专家分配导致 CPU/GPU 负载失衡、已有 prefetch 准确率差。**落地点**：我们 `--expert-profile`/`--expert-swaps`/`--cache-bias` 的静态/半静态安排在真实 agent 负载上可能 CHURN；但这需要改引擎，不是 flag。且我们已测 cache-bias 的激进值质量崩，说明“预测/替换策略”得先把质量门跑过。
- **Speculating Experts Accelerates Inference for Mixture-of-Experts**（arXiv 2026-03，[2603.19289](https://arxiv.org/abs/2603.19289)）：用内部表示预测未来专家、做专家级“推测执行”，在对 CPU→GPU on-demand 加载上最高 −14% TPOT。**落地点**：未来一代 PolyStrata/Niko 的“下一层专家预取”可参考；注意我们的 90% 专家是 CPU 算（不是 PCIe 搬），这个增益不直接等于我们；且 #818 的经验是投机/窗口在大卡全驻留才划算，6GB 外溢不一定。
- **Liam: A Locality-Enhanced Inference Acceleration Method for MoE on Edge Devices**（IEEE 2026，[11744407](https://ieeexplore.ieee.org/abstract/document/11744407)）：边缘设备上 expert offloading + speculative decoding 的 locality 观察；指出 SD 的并行 verify 会激活更多专家、放大 CPU–GPU I/O。**对我们是反面提醒**：别盲目把窗口开大——我们的 `--window 8` 已经到顶，`--mtp-window` 更大不好，`--defer-rank` 近似伤格式，根因就是 verify 窗口把更多 CPU 专家拉进来。
- **其它方向（先当背景，不是可执行项）**：T-MAC/LUT 系（`--cold-lut` / `--cold-q2-lut` 我们已实测更慢/质量掉）；KV 压缩（`--kv q4_0`、`--kv-block-cache` 已试更慢；BasinKV 待测，见 §1.5）；量化更小（GSQ-RCO IQ2_S/IQ3_XXS 在 Niko 的 6GB 报告里反而 46–48 tok/s，说明小模型不是万能）；更多 spec（DFlash2 on 6GB 已试 77.77，不划算）。
- 值得一提的 **Niko 上游 Turing prompt 默认表**（#10236/10237）和 **sm_75 PERF 默认化**（#2197）都是“已测量过的现有开关”改成默认；我们 PolyStrata 仍要手开 `STRATA_SM75_PERF=1`。如果 PolyStrata 下次 merge 上游时这个成为默认，就不需要手动 env——**poly.17 看 release 再确认**。

---

## 6. 推荐执行顺序（等 8085 空闲后，一个变量一测）

1. **先 `STRATA_SM75_PERF=1`**（poly.15；模板加 env，重启 8085；m400 3 轮 + prefill_bench 1K/2K/4K/16K）。只测这一个变量。
2. 若空出窗口：**poly.16 + `STRATA_READ_AHEAD=0`** 的同 8085 对比（先 baseline poly.16+default env 一次，再 =0）；重点看 2–3K 新 prompt 的 prefill，不期待 m400。
3. **8090 的 Niko**：先用它官方 Qwen4 UD-IQ4_XS / 0.1.84 跑出 baseline（`prefill_bench.mjs --base ... --no-preflight --no-needle` + 它的 `strata_bench` 短聊），再加 `STRATA_BF16_TC=1`；有收益再加其余五个。
4. 有空有编译环境：在副本上打 **#686**（IQ4_XS）重编 sm_75，做配对 m400。**这是最有希望动 decode 的**；如果成功，记得先报 Niko 上游。
5. 上面都不要就停；`--basinkv`/`--max-vram-mib`/Niko `--spec` 微调放最后，别挤掉 1–4。

判定与留证（沿用仓库规矩）：
- 每个试次写进 `benchmarks.md` 新 §（版本、exe sha/参数、m400 三次、prefill、28 题/89 题分数、回滚没有）。
- **提升 ≥3% 且重复**才叫有；m400 波动 ±5 tok/s 常见。噪音里的“新高”不要写进结论。
- 采用任何有损/改舍入开关（Niko 的 BF16_TC/SELECT_SIMT/PA_V2T 等）前先过质量门；PolyStrata 的 `SM75_PERF` 是内核等价，但出现 near-tie 换词也要留意。
- 测完恢复原样；不要拿测试值当生产。

---

## 7. 引用链接

**PolyStrata（GitHub）**

- 仓库：https://github.com/simplexai-labs/PolyStrata
- 最新 release `v0.2.20-poly.16`（2026-12-17）：https://github.com/simplexai-labs/PolyStrata/releases/tag/v0.2.20-poly.16
- 该 release 的 Turing 修复（#818，commit `26cdc8573`）：https://github.com/simplexai-labs/PolyStrata/issues/818
- `v0.2.20-poly.16` 之后 main 的 commits（12-18/19，Metal / serve）：https://github.com/simplexai-labs/PolyStrata/commits/main
- `docs/DETAILS.md`（Turing kernels “opt-in” 段，约行 1539）：https://github.com/simplexai-labs/PolyStrata/blob/main/docs/DETAILS.md
- `docs/COMMUNITY_BENCHMARKS.md`：https://github.com/simplexai-labs/PolyStrata/blob/main/docs/COMMUNITY_BENCHMARKS.md
- RTX 2060 SUPER 8GB / IQ2_XS 的 benchmark 报告：https://github.com/simplexai-labs/PolyStrata/blob/88dcc0ab182b7d8c4f74eea74d8712d57bbb4d9d/docs/bench-results/2026-12-09-community-rtx-2060-super-qwen4-35b-a3b-ud-iq2-xs/README.md
- **#866** Windows prefill read-ahead 回归：https://github.com/simplexai-labs/PolyStrata/issues/866
- **#687** Q4_K/Q5_K/Q6_K AVX2 prefetch：https://github.com/simplexai-labs/PolyStrata/pull/687 （patch：`https://github.com/simplexai-labs/PolyStrata/pull/687.patch`）
- **#686** IQ4_XS AVX2 prefetch：https://github.com/simplexai-labs/PolyStrata/pull/686 （patch：`https://github.com/simplexai-labs/PolyStrata/pull/686.patch`）
- #873 SM75 packed routed-expert 反量化（只 prefill +3–7%，decode −0.6～−1.1%，无附件）：https://github.com/simplexai-labs/PolyStrata/issues/873
- #340 Turing prompt 内核比 MMQ 慢 ~17%（prefill）：https://github.com/simplexai-labs/PolyStrata/issues/340
- #819 / #875：6GB 混合本 `--vram-physical`（我们试过无稳定收益）：https://github.com/simplexai-labs/PolyStrata/issues/819 、 https://github.com/simplexai-labs/PolyStrata/issues/875
- #869 V100 / pre-SM80 `--mtp-window` 回归的另一半：https://github.com/simplexai-labs/PolyStrata/issues/869
- #785 3060 Laptop 6GB；#863 3050 6GB Laptop；#905 4050 6GB：https://github.com/simplexai-labs/PolyStrata/issues/785 、 https://github.com/simplexai-labs/PolyStrata/issues/863 、 https://github.com/simplexai-labs/PolyStrata/issues/905
- 本机旧数据：[benchmarks.md](../benchmarks.md) §13–§30；[ITERATIONS.md](../ITERATIONS.md)；[OPTIMIZE.md](../OPTIMIZE.md)；[AGENTIC387-IDEAS.md](AGENTIC387-IDEAS.md)
- 本地源码行号（poly.15）：`engine/include/strata/core/sm75_series.hpp:24-44`（`STRATA_SM75_PERF` 的定义：默认关）；`engine/src/poly/engine.cpp:600-613`（read_ahead）；`terminal/serve/server.py:6356`（cfg env 进子进程）
- 本地源码行号（poly.16）：`engine/src/poly/engine.cpp:20827-20868`（`win_run_ahead`）、`:24129-24175`（`win_layer_ahead`）

**Niko1221/Strata**

- 仓库：https://github.com/Niko1221/Strata
- 最新 release `v0.2.35`：https://github.com/Niko1221/Strata/releases/tag/v0.2.35
- `docs/OLDER_GPUS.md`（Turing switches / 2080Ti 与 2060S 的数据）：https://github.com/Niko1221/Strata/blob/main/docs/OLDER_GPUS.md
- `docs/DETAILS.md`（RTX 20 kernels on by default since 0.2.23；SM75 系列变量）：https://github.com/Niko1221/Strata/blob/main/docs/DETAILS.md
- `docs/SETTINGS.md`（Qwen4 / Ling 的 launcher flags，`--ple`、`--tune` 等）：https://github.com/Niko1221/Strata/blob/main/docs/SETTINGS.md
- `docs/QWEN4_35B.md`（Qwen4 的 MTP、DFlash2、量化、V100 数据）：https://github.com/Niko1221/Strata/blob/main/docs/QWEN4_35B.md
- `docs/TERMINAL_LAUNCH.md`（--tune / --pool-cores / --mtp 等 launcher flags）：https://github.com/Niko1221/Strata/blob/main/docs/TERMINAL_LAUNCH.md
- **#10236** `[Engine] enable measured sm_75 (Turing) prompt defaults`：https://github.com/Niko1221/Strata/issues/10236
- **#10237** 同 PR（draft，2026-12-19）：https://github.com/Niko1221/Strata/pull/10237
- **#2197** Turing `STRATA_SM75_PERF` 默认化 + expert mode 8（sm_75 系列数据）：https://github.com/Niko1221/Strata/issues/2197
- **#8693** Qwen4 on 8GB GPUs: 5 small speedups（AVX2 register broadcast、hybrid CPU pool、PLE prefetch 等，open）：https://github.com/Niko1221/Strata/issues/8693
- **#9638** 6GiB sm_86 tuning receipts（含 `--spec 4 --draft-conf 0.70`、`--host-core sibling` 等）：https://github.com/Niko1221/Strata/issues/9638
- #8341 Qwen4 on sm_86 exact speedups（仅 sm_86，不适用 2060；看思路）：https://github.com/Niko1221/Strata/pull/8341
- #415 IQ4_XS AVX2 多 token kernel（AVX2 path，只 gate/up；历史）：https://github.com/Niko1221/Strata/issues/415
- #754 RTX 2060 SUPER 8GB DFlash2 接受率掉（旧）：https://github.com/Niko1221/Strata/issues/754

**论坛 / 视频 / HF**

- lcz.me RTX 2060 SUPER 8GB 两轮实测：https://lcz.me/topic/3583
- B站 BV1xqCBzCEpp（2060 6GB，65 tok/s）：https://www.bilibili.com/video/BV1xqCBzCEpp
- B站 BV1bHCFzgE1Q（2060 6GB，38 tok/s 踩坑）：https://www.bilibili.com/video/BV1bHCFzgE1Q
- B站 BV12WCnzbENf（GTX 1070 / 2060，Strata 22–33）：https://www.bilibili.com/video/BV12WCnzbENf
- B站 BV1sEUVzEEA4（我们自己，大肥鱼；不算外部）：https://www.bilibili.com/video/BV1sEUVzEEA4
- B站 BV1HBCez4EDd（8GB 103.3 tok/s 调优复盘）：https://www.bilibili.com/video/BV1HBCez4EDd
- B站 BV1JzUhzoEsU（月下雪之奶，6G 均速 92）：https://www.bilibili.com/video/BV1JzUhzoEsU
- B站 BV1axUzzBEXe（3080 10G 175 T/S）：https://www.bilibili.com/video/BV1axUzzBEXe
- B站 BV1mvUNzeEUa（4060 Laptop 8G 参数没锁/首字与生成分开）：https://www.bilibili.com/video/BV1mvUNzeEUa
- B站 BV1HTC7zCEuL（12GB 卡 IQ4_XS 推荐）：https://www.bilibili.com/video/BV1HTC7zCEuL
- HF 帖子（Strata 三个 pack 6GiB 能起但没有速度数字）：https://huggingface.co/posts/savoji/799257015075383
- 小众软件 Strata 0.2.29（6G 显存 + 新 MTP 提速 6–13%）：https://www.appinn.com/strata-0-2-29/

**论文 / 外网前沿**

- TwinCore (arXiv 2612.28716): https://arxiv.org/abs/2612.28716
- DALI (arXiv 2602.03495): https://arxiv.org/abs/2602.03495
- Speculating Experts (arXiv 2603.19289): https://arxiv.org/abs/2603.19289
- Liam (IEEE 11744407): https://ieeexplore.ieee.org/abstract/document/11744407

---

### 附：这次调研没做的事（避免误读）

- 没跑任何 m400 / prefill / 28 题 / 89 题；没有“本机新实测”。第 1 节的“预期”是从公开数据推断，是否有效要你们在 8085 空出来后测。
- 没查/没改 `D:\HarnessWork\kvmem\app` 的面板/预设 UI；没改 `native-8083.json` 或任何生产配置。
- 没有提交 PR/issue/评论/弹幕；没登录 B站做写操作。
- 没找到 6GB 2060 上“有效且不掉智力、能稳定超过 84 tok/s”的公开现成配方；有数字的 6GB 帖子多是 IQ2 量化 / 46–65 tok/s。
