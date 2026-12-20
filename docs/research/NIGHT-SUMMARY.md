# 过夜 GPU 调优 — night-tuner 总结（2026-12-20 03:00–05:15）

> 目标：prefill ≥1000 tok/s、decode 冲 90（退而求 85），尽量不伤质量。硬件 RTX 2060 6GB / i7-10700 8C16T / 48GB，PolyStrata v0.2.20-poly.15（sm_75）+ Qwen4-35B-A3B abl UD-IQ4_XS，`--threads 12`。
> 相关文档：`dafeiyu-engine/docs/PREFILL.md`（追加 §5 round 2）、`docs/research/STRATA-NIKO.md`、`_strata_niko/RESULT.md`；数据 `kvmem/bench/prefill-sweep.json`、`kvmem/bench/prefill/`。

## 最终状态（05:15）

- **生产保持原样**：`native-8083.json` 未改（无新增 env / 无 PB2048），exe = 原版 build-multi `strata-poly.exe`，**sha256 56F4BCAD026E75FA67F60B066FDD4E50E13D6E722921E0E8257CFE15CE9CDD2E**（实验期间被 PR686 build 覆盖过，已从 `build-multi\strata-poly.exe` 原样拷回并验证 hash）；源码 `dot_avx2.cpp` 的 PR686 补丁已还原（备份 `_night_research\dot_avx2.cpp.orig-poly15`）。
- **8083 loaded=true @05:08:00，preflight 15/15（5.4 s）**；8085、8090 无监听，`nvidia-smi` 只剩 8083（5694 MiB）。`.paused` 已删。
- 结论一句话：**prefill ≥1000 只在 Niko Strata 引擎 + env 上做到（16K 1107.7 tok/s）；PolyStrata 没到（最高 ~920–924）。decode 没找到任何 ≥+3% 的无损增益（最好 ~82–84 中位，没到 85/90）。**

## 1) prefill（PolyStrata 8085，服务端 log_read 中位 tok/s；2 次/档除注明）

### Round 1（03:00–03:15；基线 = 生产 8083，PB 默认 1024）

| 配置 | 1K | 2K | 4K | 16K |
|---|---:|---:|---:|---:|
| 基线（PB1024 生产） | 561.2 | – | 783.0 | 885.0 |
| t01 `--prompt-batch 2048` | 501.5 | – | 817.1 | **915.5** |
| t02 `--prompt-batch 3072` | 453.0 | – | 776.8 | 894.0 |
| t03 `--prompt-batch 4096` | – | – | 732.5 (1) | 866.5 (1) |
| t04 PB2048 `--stage-ring 1` | – | 894.9 (1) | 823.1 (1) | 918.8 (1) |
| t05 PB2048 ring+`--stage-next 1` | – | 776.4 (1) | 811.2 (1) | 921.3 (1) |

（03:15 曾按 lead 暂停指令停扫、恢复 8083；后复工。）

### Round 2（04:20–05:15；均在 PB2048 之上，除非注明）

| 配置 | 1K | 4K | 16K | 结论 |
|---|---:|---:|---:|---|
| s00 PB2048 base（同条件重测） | 512.6 | 822.4 | 919.3 | 基线 |
| s01 + `STRATA_SM75_PERF=1` | 516.8 | 825.8 | 923.4 | 噪声（+0.4~0.8%），无增益 |
| s02 + `--cpu-share 0.25` | 512.6 | 823.9 | 924.0 | 无增益 |
| s03 + `--stage-next 1`（无 ring） | 516.3 | 799.3 | 896.2 | 更差 |
| s04 + `--threads 16` | 504.0 | 821.0 | 899.2 | 更差（12 最好） |
| s05 + `--stage-read-mib 4096` | 486.0 | 786.0 | 891.8 | 更差 + VRAM pressure guard |
| v01 base + `STRATA_QUANT_IQ4XS_X4_V2=1` | – | 814.6 (1) | 914.7 (1) | 无增益 |
| p00 base exe（原版重跑） | 513.1 | 823.5 | 920.0 | 基线 |
| p01 PR#686 补丁 exe | 508.6 | 825.3 | 923.0 | prefill 无变化 |

- **Round 1 结论**：`--prompt-batch 2048` 是唯一确认有效的 prefill 旋钮（16K +3.4%，4K +4.4%；1K 反而 −10.6%）。3072/4096 更差（没 OOM）。stage-ring / stage-next 单次噪声内无益。
- **Round 2 结论**：SM75_PERF、cpu-share、stage-next、threads16、stage-read-mib、X4_V2 全部无益或更差。**poly15 上 prefill 上限 ~920–924 tok/s（16K），到不了 1000。**
- 二进制字符串核对（poly15 exe）：`STRATA_SM75_PERF`/`SM75_IL`/`Q2_WARP`/`TC_SM75` 存在；**`STRATA_MTP_ROOM_MIN`、`STRATA_PREFILL_ROUTED_STREAM`、`STRATA_PREFILL_CPU_SHARE`、`STRATA_SELECT_SIMT`、`STRATA_PA_V2T`、`STRATA_BF16_TC`、`STRATA_PF_FUSED_SM75` 均 0 次** → research 里这几项是 poly.16/Niko 的东西，poly15 无法用。
- 其它可用但未测的 CPU env（在 exe 里）：`STRATA_QUANT_ROWS4`（默认已开？）、`STRATA_DEQUANT_WIDE`（GPU dequant）、`STRATA_FORCE_AVX2`、`STRATA_POLY_CPU_SPIN_US`、`STRATA_POLY_CPU_IQ8` 等；没时间试。

## 2) decode（m400：3 prompt × 400 tokens，temp 0.4，stream；一组 = 多次调用合并）

| 组 | n（400-token 运行数） | mean | median | min–max |
|---|---:|---:|---:|---|
| base（p00 12 次 + s00 3 次） | 15 | 83.53 | 84.10 | 78.23–87.38 |
| base p00（12 次，PR686 实验期间） | 12 | 83.77 | 84.64 | 78.23–87.38 |
| s00 base（首批 3 次） | 3 | 82.55 | 82.16 | 78.56–86.93 |
| SM75_PERF=1 | 3 | 83.75 | 82.62 | 81.50–87.14 |
| **PR686 patched exe** | 9 | 80.91 | 81.51 | 70.35–89.58 |
| **X4_V2=1** | 15 | 84.13 | 84.57 | 75.14–90.41 |

- 噪声很大（单次 3-run median 在 75–90 间跳）。**没有一组达到 +3%**：SM75 与 base 相同；X4_V2 +0.4%（噪声）；PR686 点估计 −3.4% 但首组低（75.76）后两组 82.86 / 89.58 已回到噪声带 → 按「无增益」否决。
- `--cpu-share 0.25`、`--stage-next 1`、`--threads 16`、`--stage-read-mib 4096` 只测了 prefill（更差/持平），没再花时间测 m400。
- 生产 8083 的 m400 历史上 ~80–84（docs §29–30）。

### PR#686 编译 / A/B 细节

- 源码 `_upstream/poly15/PolyStrata-0.2.20-poly.15/engine/src/quant/x86/dot_avx2.cpp`：python 字符串替换打上 `_night_research/pr686.patch` 的两处（dot_iq4_xs_q8_K_x4_avx2 的预取循环 + rows_iq4_xs_q8_K 的预取），+11/−4，diff 与 patch 一致。
- 用 `build-poly15.cmd`（CUDA arch 只有 75 → 82 MB exe，sha `F2346E2E13D81FE357D90ED59A8A9EA6E0180D2E955A1BD2C9CCDDBA1C329842`，`_night_research/strata-poly-poly15-pr686.exe` 留档）重编。原来生产在用的是 `build-multi\strata-poly.exe`（多架构 → 1.076 GB，sha 56F4…，与 build 目录 exe 的差别只有 CUDA arch 列表，sm75 的代码相同）——实验后已把 build exe 拷回 56F4… 原版。
- 首次 patched m400 = 75.76（3 次 75.76 / 76.63 / 70.35），base 对照 82.68；以为 −8%。再切 patched 复测两轮：82.86、89.58 → 差异是噪声，点了「否决」。**没有 +3% 收益。**
- 编译耗时 ~6.4 分钟（384s，155 步）。

## 3) cache-bias 质量门（PB2048 + `--cache-bias X`，28 题 bench2，8085）

| cache-bias | 28 题 | 明细 |
|---:|---:|---|
| 0.5（生产基线） | 28/28 | 此前记录 |
| 0.6 | **27/28** | 逻辑 3/4 |
| 0.7 | **25/28** | 代码 5/6、知识 4/6 |
| 0.8 | **27/28** | 逻辑 3/4 |
| 1.2（v20 之前） | 16/28 | 早前记录 |

→ 0.6 已经掉题，**cache-bias 路线对「不影响智力」不成立，停止继续扫**（lead 指示）。genTps 94.7–96.0（比 base 高，速度有，但质量掉）。

## 4) Niko Strata 引擎（8090）— 详见 `docs/research/STRATA-NIKO.md` / `_strata_niko/RESULT.md`

- 默认：prefill 16K 434.6，m400 31.63 tok/s。
- `STRATA_BF16_TC=1`：16K **1013.25**，m400 36.5。
- + SELECT_SIMT / PA_V2T / PREFILL_CPU_SHARE_MAX=6144 / NT=32 / SM75_EXP=8：**16K 1107.65（max 1120.5）**、4K 890.7、1K 894.4、2K 580.4（波动大）；m400 36.27；**28 题 28/28**（genTps 35.66）。
- 这是今晚**唯一实测到 ≥1000 tok/s** 的 prefill；但 decode 仅 ~36（PolyStrata 的 ~44%）。env 改舍入/近似，非无损。
- 引擎 0.1.84 q4_lite，128K ctx，args: `--prefill 4096 --kv int8 --spec 2 --kv-resident 4096 --vram-reserve-mib 640 --expert-cache auto`。测完已 `launch --stop`。

## 5) 文件索引

- 数据：`kvmem/bench/prefill-sweep.json`（round1 + `round2`：s00–s05/p00/p01/v01 的 sizes、m400 分组统计、quality gate、结论）、`kvmem/bench/prefill/probe-*.json`、`prefill/probe-*.json`（round1 t01–t05 在 `kvmem/bench/prefill/probe-t0*.json`）、`prefill/m400-*.json`、`prefill/q-cb*.json/.log`、`prefill/*.log`（各候选引擎日志）。
- 脚本（kvmem/bench）：`prefill-probe.mjs`、`make-prefill-config.ps1`（-Extra / -EnvJson）、`switch-8085.ps1`、`run-prefill-candidate.ps1`（-Extra / -Sizes / -Runs / -EnvJson / -SkipProbe）、`compile-prefill-sweep.mjs`、`compile-prefill-sweep2.mjs`。
- PR686：`_night_research/apply-pr686.py`、`dot_avx2.cpp.orig-poly15`、`build-pr686.log`、`strata-poly-poly15-pr686.exe`、`strata-poly-poly15-base.exe`。
- Strata：`_strata_niko/RESULT.md`、`prefill-8090-*.json`、`m400-8090*.log`、`m400-8090.mjs`、`bench2-8090-allenv.json`。

## 6) 给 lead 的结论

- 采用：**无**（生产配置/exe/源码全部保持原样）。PB2048 有 +3~4% prefill 但 1K 变慢，**没有**写进生产配置；如要采用，需你决定（prefill 专项可考虑，decode 不变）。
- 下一步若继续：只剩 poly.16 + `STRATA_READ_AHEAD=0`（prefill 专项；官方 Windows 资产本地没找到，需下 121MB zip；poly16 的 decode 之前测过 ~81.45 不比 poly15 好）、CPU 的其它 env（未测）、或 PR687（Q4_K，对 IQ4_XS 专家帮助存疑）。
