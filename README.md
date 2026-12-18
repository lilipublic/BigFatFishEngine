# 大肥鱼引擎 · BigFatFish Engine（dafeiyu-engine）

基于 [KVMem](https://github.com/kvmem/kvmem) v0.20 与 [PolyStrata](https://github.com/simplexai-labs/PolyStrata) v0.2.20-poly.11 的本地推理引擎改良版（Apache-2.0 / MIT fork）。
目标：让一张 6 GB 显存的老显卡（本机 RTX 2060）在 50 万～100 万 token 上下文中跑 Qwen4-35B-A3B，且尽量不损失质量。

> **第一次用？先看 [docs/QUICKSTART.md](docs/QUICKSTART.md)（小白三步走）**：从下载引擎/模型到聊天全流程、模型下载链接、常见问题。
> **模型下载**：官方版 [unsloth/Qwen4-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF)（安装器自动下）· 本仓库实测的 abliterated 版 [SC117/Qwen4-35B-A3B-abliterated-UD-GGUF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF)（国内镜像：把 huggingface.co 换成 hf-mirror.com）。具体文件、大小和命令行见 QUICKSTART 第 2 节。
> 状态：仓库已上 GitHub（`lilipublic/BigFatFishEngine`，main 分支）；发布视频文案见 `docs/RELEASE-VIDEO-FINAL.md`。

## 本机实测（RTX 2060 6GB · i7-10700 · 48 GB DDR4-2933 · Windows 11 · CUDA 13.5 sm_75）

| 项 | 8083 现产线：原生 poly.15（1M） | KVMem 回退模式 |
|---|---|---|
| decode（m400，3×400 token） | **75–80 tok/s**（75.27 / 75.55 / 78.74 / 80.15） | 63.8–65 |
| 28 题（thinking-on） | **28/28**（genTps 86.3；另一次 27/28 genTps 92.4） | 24–27/28 |
| needle | 通过 16,798 tok（prefill ~860 tok/s） | 通过 14,419 / 42.6K / 255K |
| 上下文 | 1,048,576（原生加载 OK） | 1,048,576 |
| 显存 | ~5.9–6.2 / 6.1 GiB（专家 1643/10496 在 VRAM，其余 15.3 GiB 在 pinned RAM） | 4.5–5.4 GiB；专家槽 206 |
| 水合 / rk4v4 | 无 | 有（prefill 11.4 s → 0.92 s；KV −42%） |
| 模型 | Qwen4-35B-A3B-abliterated-UD-IQ4_XS（GGUF，2 分片） | 同左 |

## 两种运行模式（2026-12-18：**8083 产线已切到原生 poly.15**）

> 2026-12-18 13:00 起，8083 生产端口运行 **原生 PolyStrata poly.15** 模式（启动器 `start-8083.ps1` 读 `.engine-mode=native`；回退到 KVMem 只需把 `.engine-mode` 写 `kvmem` 并重启）。KVMem 栈（hydration + rk4v4）作为回退模式保留。

| | KVMem 模式（8083 回退） | 原生 PolyStrata poly.15（8083 现行，无 KVMem） |
|---|---|---|
| 引擎 | KVMem v0.20.poly1 + PolyStrata poly.11（+ 本仓库补丁） | PolyStrata v0.2.20-poly.15 原版 + `serve.server` |
| 关键参数 | `--kvmem-budget 32768 --kvmem-mtp --window 2 …` | `--window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen` |
| m400 解码中位 | 63.8–65 | **80.15**（thinking-on 28 题 genTps 90.25） |
| 28 题（thinking-on 口径） | 24–27/28 | **27/28** |
| needle | 通过 | 通过（16,798 tok prompt，prefill 846–882 tok/s） |
| 上下文 | 1M（KV 在主机内存） | 1M 可加载（q8_0 KV 544 B/行 ≈ 570 MB） |
| 水合 / rk4v4 | 有 | 无（纯原生） |
| 备注 | 1M 长上下文 + 水合是强项 | 速度达标；来源：B站 BV1JzUhzoEsU 配方复现 |

- 原生模式由 `configs/rtx2060-6gb/native-poly15.json` + `start-native.ps1` 复现；测试记录 `reports/native-poly15-20261218.md`。
- DFlash2 也可在原生路径加载（Q4_0，block=8，381 MiB VRAM），但 6G 上 80.14 vs MTP 80.15，无增益。

## 相比上游的改动

1. **Session Hydration（会话水合）**：空闲会话 KV 落盘 `.kvhyd`，重启/重开后续写直接复用前缀。
   - 修了 `kvmem_hydration.cpp::load()` 的 sha 前缀过滤 bug（原来永不命中）。
   - 实测：4,202 token 存档 → 重启后 followup prefill 10.58 s → 0.917 s（~11.5×）；needle 5,022 token 水合后召回正确。
   - 已知限制：首次水合输出与冷启动非逐位一致；多存档可能选错（miss 回退全量）。
2. **rk4v4 4-bit KV**（`--kv rk4v4`，opt-in）：K=WHT256 + 4×64 组 RMS + 16 级 Lloyd-Max，V=G32 absmax INT4；4.375 bits/值。
   - 实测：prefill −12~14%、decode 持平、KV payload −42%；28 题 26/28；needle 14,419 / 42.6K / 255K 全中。
   - 代价：prefill 慢，**默认仍走 q8_0**。
3. **MMVQ launch 调优**（编译开关 `STRATA_POLY_MMVQ_TUNE`，默认 OFF）：按形状特化 `native_q5_k_mmvq_kernel` / `native_q6_k_mmvq_kernel`。
   - Q5_K 2048-in：4 warps / 2 rows-per-block（探针 ratio 0.924）；Q6_K 256-in：1 warp / 4 rows（ratio 0.622）。
   - 逐位一致（exact_all）；端到端收益受噪声影响待量（见 docs/benchmarks.md）。
4. 继承上游：KV 放主机内存的 1M 上下文、专家分层（VRAM 缓存 + RAM 映射）、MTP、CPU 视觉（mmproj）。

## 复现

- 构建脚本：`build-tune.cmd`（VS2022 BuildTools `vcvars64` + CMake 3.31.8 + Ninja；`-DSTRATA_POLY_MMVQ_TUNE=ON`）。
- 运行配置：`configs/rtx2060-6gb/README.md`（完整参数清单）与 `start.example.ps1`。
- 基准/证据：`docs/benchmarks.md`。
- 上游：`kvmem/kvmem`（Apache-2.0）+ `simplexai-labs/PolyStrata`（MIT，子模块 `backends/polystrata`）。
  本仓库自己的补丁清单放在 `patches/`（整理中）。

## 许可

- 本项目（大肥鱼引擎）：**Apache-2.0**（见 `LICENSE`）
- PolyStrata（含其上游 Strata 代码）：**MIT**，Copyright (c) 2026 Niko1221 and the Strata contributors / VecSzn and the PolyStrata contributors（见 `docs/LICENSE-PolyStrata-MIT.txt`）
- KVMem：**Apache-2.0**（上游）
- llama.cpp / ggml 相关内核：MIT（随 PolyStrata 引入）

## 现状与局限（如实）

- 速度目标「≥ 70 tok/s」在**原生 poly.15 模式**下达成（m400 80.15；thinking-on genTps 90.25）；KVMem 产线仍是 60–66。
- 28 题口径统一为 **thinking-on**（`chat_template_kwargs.enable_thinking=true`）；thinking-off 时同一原生配置 23/28，差异来自思考开关不是引擎。
- 待办：推送到 GitHub（需填远端与凭据）、按 `docs/RELEASE-VIDEO-FINAL.md` 录视频；`iq4xs_gateup` / `q4k_down` 的新 kernel-iteration 维度在原生模式下未做（相关 MMVQ tune 在 KVMem 侧）。
- 仅验证单卡 sm_75、Windows、这一套模型/量化；其他显卡、量化与多并发未测。多架构编译说明与各显存档参数建议见 `docs/GPU-SUPPORT.md`。
- 有损项（tail-skip、tail 4、水合数值差、dense-requant、snap-dtype fp16）已标注；不宣称逐位无损。
