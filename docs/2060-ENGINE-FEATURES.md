# 2060 定制引擎 · 功能来源与更新表（用了哪些其他引擎的功能）

> 2027-01-01 整理 · 目的：换到别的电脑复现/改进时，先看清每个能力**来自哪个引擎/上游**、**在我们 2060 定制版里怎么实现/开哪个开关**、**现在是否实装**。
> 当前 8083 生产默认档 = **poly18-mod + BasinKV int8（stage-lend ON）**，模型 Qwen4-35B-A3B-abliterated UD-IQ4_XS，ctx 131072。

## 0. 选型原则（2027-01-01 实测汇总）

- 实测几乎所有方案后：只有 **KVMem + X（引擎层的 KV/缓存管理）** 最能充分利用硬件；没带 KVMem+ 的方案都不如它。
- **MoE 模型 → KVMem + PolyStrata**；**dense 模型 → KVMem + ninfer**（kvmem-llama.cpp + ActKV 系）。
- KVMem 方案不需要过度压量化精度去换速度（UD-IQ4_XS + KV int8 即可）。
- 靠"压精度/换量化"的实验都没有超过基线（m400 median 81.45 tok/s 的 abliterated UD-IQ4_XS）：UD3.5 官方 UD-IQ4_XS 80.57（−1.1%，且该档仍是"未改 v3.1"、28 题 25/28 未过质量门）、engram-Q8_0 65.3 / +`--ple-direct` 71.9、`STRATA_SM75_PERF=1` 79.51、poly19 官方 exe 81.25、poly19-mod exe 78.66。
- 后续优化重点放在 **KV/缓存层**（hydration、rk4v4、prefix anchor 镜像、KV 预算/窗口），不再在 UD3.5/engram 等量化变量上花时间；8083 生产默认暂不动，等 KVMem 调优 A/B 出结果再说。

## 1. 已经用上的「其他引擎/上游」功能

| 功能 | 来源（谁做的） | 在我们 2060 定制版里的实现 | 开关/默认（本机 `preset-basinkv-int8.json`，部署版 `<InstallDir>\config\native-8083.json`） | 状态 / 实测 | 换机复现 |
|---|---|---|---|---|---|
| 推理引擎基座（CUDA kernels、Qwen4-35B-A3B MoE、QSA/attention、expert paging/offload、prompt 量化等） | **PolyStrata v0.2.20-poly.18**（MIT，simplexai-labs）；我们在它上面 fork 出 **poly18-mod**（只改 2 处默认：**stage-lend 默认 ON**） | exe=`poly18-mod\build\strata-poly.exe`；serve=`terminal` 的 `serve.server --engine strata --config ...` + kvmem python；配置模板 `configs/rtx2060-6gb/native-8083.json` | `--model <abliterated UD-IQ4_XS> --max-context 131072 --snap-dtype fp16 --expert-swaps 256 --vram-reserve-mib 512 --vram-physical --threads 12 --expert-profile experts-trained.bin` 等 48 项 | 生产运行中；128K 84 / 256K 69.7 / 512K 67 tok/s（needle 真 prompt，README 12-30 口径）；m400 短屏基线 81.45 tok/s（2027-01-01 复测 8083） | `deploy/oneclick-2060.ps1` 下载官方 poly18 + stage-lend fork；或直接 `use` 仓库 build |
| stage-lend（专家/KV 的 stage 借位调度默认开） | **poly18-mod 自己对 PolyStrata 的改动**（不是别家） | fork 的 2 处默认改动 | 默认 ON | 生产 ON | 用仓库的 poly18-mod exe；官方原版 poly18 需手动开对应开关 |
| MTP/DFlash2 草稿（draft）相关：草稿头 q4、draft-screen、draft-cache-boost、window/lookup | **PolyStrata 内置**（DFlash2/MTP draft） | preset 开启 | `--window 8 --lookup 3 --draft-cache-boost 2.0 --draft-head-q4 --draft-screen` | 生产 ON | 同 preset；说明见 README「参数配方」段 |
| **BasinKV 稀疏 KV**（int8 KV、sphere index、resident/cap） | **PolyStrata 内置 BasinKV** | preset 开启；面板 128K/256K/512K 档 = BasinKV int8 | `--basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant int8` | **8083 默认档**；128K 84 · 256K 69.7 · 512K 67 tok/s | 面板选上下文档（128K/256K/512K→BasinKV int8；1M→wht_int4 legacy） |
| BasinKV 1M（wht_int4 legacy） | PolyStrata BasinKV 的 1M 量化档 | 面板档位 `basinkv-1m` | `--basinkv-kv-quant wht_int4` 等 | legacy 档；1M 约 57 tok/s（README 12-30 口径） | 面板切 1M / 或 `configs` 里对应配置 |
| prompt/prefix cache、lookup、prompt-int8、dense-requant q4_k、tail-skip、defer-rank、cache-bias | **PolyStrata 内置**；参数配方来自 **B 站 UP 主 月下雪之奶** 的 6G 跑 Qwen4 poly15 配方（[BV1JzUhzoEsU](https://www.bilibili.com/video/BV1JzUhzoEsU/)） | preset 直接采用并实测：`--prompt-cache 4 --prompt-int8 --dense-requant q4_k --prompt-batch 2048 --cache-bias 0.5 --prefill-cache-bias 0.5 --tail-skip 4 --defer-rank -1` 等 | 见左列 | 生产 ON（本机实测口径见 docs/benchmarks.md） | 同 preset；换机注意显存/内存不同，别照抄 `--vram-reserve-mib 512` 等（按卡调） |
| **KVMem 模式**（hydration 磁盘水合、rk4v4 等；面板 1M 可用 47.3 / 512K 57.2） | **KVMem v0.20.poly1**（参考 KVMem v0.20，Apache-2.0） | 面板 3 个引擎之一 `kvmem`（`KVMem v0.20.poly1`）：另一套带 hydration/rk4v4 的 KV 管理；**不是 8083 默认档**（短上下文较慢） | 切引擎模式到 `kvmem` 才生效（`.engine-mode`/面板「引擎」按钮） | 可选引擎；面板档案：1M 可用 47.3 / 512K 57.2（短屏较慢） | 面板切 `kvmem`，或 `.engine-mode=kvmem` 后重启；配置见 KVMem 档 |
| **sm75 seppia 模式**（Turing sm75 专用优化） | **sm75 seppia v0.6.4**（另一套引擎包） | 面板引擎之一 `seppia`（独立引擎，不混内核；按仓库规则「整包竞争，不缝合」） | 切到 `seppia` 档 | 可选引擎（非默认） | 面板切 `seppia`；4090 上另有 seppia070/082 档（docs/ENGINES.md） |

> 原则（2026-12-20 定）：**跨引擎只共享参数经验，内核不混**——每个引擎的优化做在自己引擎里，整包竞争，输了整包淘汰。所以 8083 默认只跑 `poly18-mod`；KVMem/seppia 是并列的可选档，不是焊进 poly18-mod 的内核。

## 2. 大肥鱼自己加的东西（不是别的引擎的内核）

- **每台机器定制**：`configs/rtx2060-6gb/` 的配置与启动脚本、一键部署 `deploy/oneclick-2060.ps1`、按上下文命名的预设「默认（视频配方）/ 稳准（关近似）/ 上下文 128K / 256K / 512K / 1M」。
- **运维/面板**：kvmem 看门狗（暂停/恢复 8083、加载宽限）、8095 面板（监控、切引擎/档位/预设、一键更新、启动引擎）、部署版路径可移植（v1.6.168–170）、`/api/update` 仅源码仓库可用。
- **质量与可复现**：更新前冒烟 + 自动回滚、`tools/preflight.mjs` 15 项预检、`tools/upload_gate.mjs`、全部实测数据 `docs/benchmarks.md`、验收标准 `docs/ACCEPTANCE.md`（28 题 28/28 + bench_v2 不明显掉分）。
- **注意**：仓库 `engine-2060` 是另一条**自研引擎研究线**（对照该 2060 引擎做 golden 对齐/复现，目标 G0），目前在自研代码里还没对齐 golden；**不影响/不属于这里 8083 的生产 engine**。

## 3. 视频/上游调研里「可借鉴但还没实装」的功能（2027-01-01 状态）

| 可借鉴功能 | 来自哪个引擎/项目 | 我们现在有没有 | 换机改进建议 |
|---|---|---|---|
| 12GB 卡 Qwen4 自动上下文 32K→131K；32GB 内存机器 mmap 下 **prompt 阶段专家链式预取**（1.23–1.45× 读 prompt） | **Unsloth Studio v0.1.945-beta**（PR #28983 / #28813 / #28988，`studio/backend/core/inference/llama_cpp.py` 启动规划器；studio 为 AGPL-3.0-only；llama.cpp env：`LLAMA_MOE_PROMPT_CHAIN_MAPPED`、`LLAMA_MOE_PROMPT_CHAIN`、`LLAMA_MOE_PROMPT_UP_DMA`、`GGML_CUDA_MOE_COMPACT_FETCH` 等） | **未实装**：poly18-mod 源码里这些 env 0 命中，不认；代码副本在 `D:\HarnessWork\research\unsloth-0.1.945\` | 思路可移植到 PolyStrata 的 mmap/专家预取路径（要自己写并实测）；不要直接抄 studio 代码（AGPL） |
| **DFlash2 5 层 q4c4 草稿头**、6 drafts/floor 0.9/lookup-ngram 8；**短草稿词表**（248,320→38,386 listed+1024 环=39,424 行，63.2MiB）；lookup-ngram；三级专家缓存；**借闲置 buffer**（span/logits 尾部/workspace/vision→专家缓存，workspace 1025→438MiB、专家缓存 3698→4240MiB）；磁盘水合、prefix anchor 镜像、n-gram 去重；KV 精度阶梯+质量门 | **ninfer-kvmem-ring**（tancau，`qwen4-moe-tier0` 分支，基于 kvmem-llama.cpp+ActKV，B站 BV18P2gzVE4o，RTX 3060 12GB 93→189 tok/s 自报） | **多数未实装/未验证**：我们的 PolyStrata 已有 draft-screen/draft-head-q4/DFLASH2 影子（§1）与 BasinKV；短草稿词表、lookup-ngram、借 buffer、anchor 镜像、n-gram 去重还没做；D3.11/D3.12 千问审计进行中（只读评估 + A/B 方案） | 优先试：① 借闲置 buffer 给 expert cache（6GB 卡最值钱）；② 短草稿词表 + lookup-ngram；③ 被否决清单避坑：自动 prefill chunk（短上下文 code −2.2%）、gdn-state-fp16（质量 97/85/29 全挂）、MTP 独立 KV 精度/扫参无收益 |
| **engram / PLE n-gram 表换 Q8_0**（`engram-Q8_0.gguf_file`，21.76GB，sha256 0d6fdae2…；UP 称平均 KLD ↓约 6%、不额外占显存、不掉速） | 数据文件来自 **unsloth/Qwen4-35B-A3B-GGUF**（`engram/` 路径）；视频 BV1Bp2MzpEYJ | **引擎已支持、preset 未启用**：poly18-mod `--ple-gguf PATH`（main.cpp:9974-9975 / 10660）从外部 GGUF 取 PLE 表；默认用模型自带表；**正在下载 C:\kvmem-models\qwen4-engram**，下完做 A/B | 在自己的机器上：加 `--ple-gguf <engram-Q8_0 路径>`（RAM 紧可配 `--ple-direct` 或 `STRATA_PLE_DIRECT`）；必须实测质量+速度再上线 |
| **Unsloth Dynamic v3.5 官方 Qwen4-35B-A3B UD-IQ4_XS**（同精度同尺寸 19.11+10.73GiB 的 UD3.5 量化） | **Unsloth**（`unsloth/Qwen4-35B-A3B-GGUF`，HF/ModelScope；视频 BV1cK2szuEzx） | **正在下到 C:\kvmem-models\qwen4-ud35\UD-IQ4_XS**，下完用 8084 测速（基线 m400 81.45 tok/s）+ 质量对比；官方版非 abliterated（换它丢去限制） | 仅当质量/速度实测更优、且能接受官方版时采用；换模型后 golden 要重建（engine-2060 的 golden 别动） |
| **PolyStrata v0.2.20-poly.19 的 sm75 相关改进**：#1570 `Engine::lin_raw` 保持 `w.n_out==1`（恢复 Qwen4 shared-expert gate 的 bit-exact poly.16 greedy parity）、opt-in sm75 INT8 LM head（#1493）、FP16 Flash Attention decode（#1494）、DFlash2 WDDM readback hazard 修复（#1543） | **PolyStrata 上游**（simplexai-labs，2026-12-30 release） | **未实装**：我们生产基于 poly.18（poly18-mod）；poly.19 未评估/未构建 | 可另起 8086 harness 试 poly.19（重点 #1570 bit-exact）；用质量门/验收对比后再决定是否升级上游 |

## 4. 换到另一台电脑的做法（最短路径）

1. 装：`BigFatFish2060-Setup.exe`（或 `一键部署.cmd`，有本地 GGUF 可 `-ModelPath <gguf>`）→ 配置写到 `<InstallDir>\config\native-8083.json`、面板从桌面快捷方式打开。
2. 选档：面板里按显存/内存选上下文档（128K/256K/512K → BasinKV int8；1M → wht_int4 legacy）；要 KVMem/seppia 就切「引擎」。
3. 关键开关都集中在配置 `args` 里（上表第 4 列）；**别照抄本机的显存/线程相关参数**（`--vram-reserve-mib`、`--threads`、`--expert-swaps` 按卡/内存调）。
4. 改完必过：质量门（`docs/ACCEPTANCE.md`：28 题 28/28 + bench_v2 不明显掉分）+ 测速（`m400.mjs`/`needle.mjs`）；数据写回 `docs/benchmarks.md`，再按四件套发版。
5. 待实装清单见 §3，按收益排序先做「借 buffer 给 expert cache」「短草稿词表」「engram-Q8_0 A/B」。
