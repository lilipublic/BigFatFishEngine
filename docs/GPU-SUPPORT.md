# 显卡适配（GPU-SUPPORT）

## 已验证
- **RTX 2060 6GB（sm_75）**：本仓库所有实测数字都来自这张卡（见 `docs/benchmarks.md`）。
- **RTX 4060 Laptop 8GB（sm_89）**：ThinkBook 16 G6+ IMH 实机 2026-12-20 验证（benchmarks §31）：m400 **84.98 / 85.49 / 86.31**，启动 59.9 s，3276/10496 专家在 VRAM（5.2 GiB），hit_rate 0.985 → 用 `configs/thinkbook-16-g6-plus-4060-8gb/`。
- **RTX 3080 Laptop 16GB（sm_86）**：**Seppia v0.6.4 nonuniform** 路线实机验证（2026-12-20，benchmarks §33 + `docs/data/3080-seppia-moe-bench.json`）：原版 UD-IQ4_XS、131072 ctx、seal2、MTP、纯文本；非均匀 90–228 槽/层（总 6880），fdm/code 四项 decode 均值 99.4→128.45 tok/s（+29.2%，uniform 基线对照，非单独权重效应）→ 用 `configs/rtx3080-laptop-16gb/`。这是 **Seppia 路线**，不等于下面 PolyStrata 多架构 exe 的 sm_86 验证。

## CUDA 多架构构建（同一份 exe 覆盖 20/30/40/50 系）
`CUDA 13.5` 的 `nvcc --list-gpu-arch` 支持：`75, 80, 86, 87, 88, 89, 90, 100, 103, 110, 120, 121`。
用下面的 cmake 参数一次编译进所有架构（`build-multi.cmd` 的做法）：
```
-DCMAKE_CUDA_ARCHITECTURES="75;80;86;87;88;89;90;100;103;110;120;121"
-DSTRATA_ENABLE_CUDA=ON -DSTRATA_BUILD_POLY=ON -DSTRATA_POLY_MMQ=OFF
-DSTRATA_NATIVE_EXPERTS=ON -DSTRATA_BUILD_TESTS=OFF -DSTRATA_OWN_CPU_QUANT=ON
```
- 构建产物在 `poly15/build-multi/strata-poly.exe`（对应架构的 cubin 内嵌；GPU 运行时按设备架构选用）。
- **已实机验证：sm_75（RTX 2060 6GB）、sm_89（RTX 4060 Laptop 8GB）；其余未实机验证**：能编译 ≠ 在该卡上跑通，请自行复测。

## 各显卡参数建议（基于显存容量，按 6GB 实测外推）
| 显存 | 建议 | 说明 |
|---|---|---|
| 4–6 GB | 原生 poly.15 视频配方（本仓库 `native-poly15.json`）或 KVMem 模式 | 专家放 RAM（6G 实测 1643/10496 专家进 VRAM，2.6 GiB）；1M 上下文在原生模式 KV 占 ~0.53 GiB |
| 8 GB | 原生 poly.15，`--expert-swaps 256`、`--vram-reserve-mib 256`；可试 `--window 8 --lookup 3` | 40 系（sm_89）可用社区补丁（Qwen4-8G-Turbo，`native/qwen4-sm89.patch`，Apache-2.0）；其 `STRATA_POLY_WIDE_MMA=1` / `DF2_GEMM_TC` 需 SM80+，在 2060 上不可用，40 系可试 |
| 12–16 GB | 增加专家缓存（`--vram-reserve-mib` 可再降一点、`--expert-swaps` 提高） | 预计专家命中率明显上升、decode 更快 |
| 24 GB+ | 更多专家进 VRAM；KV 可全放显存 | 35B 全量仍放不下（约 30 GB），依然是混合 |
| AMD (HIP) / Apple (Metal) / Intel (SYCL) | 上游 PolyStrata 有这些后端 | 本仓库的补丁（MMVQ 调参、rk4v4、hydration）是 CUDA/Win 侧，**未在这些后端验证** |

## 构建时常见的坑（sm_75 实测）
- 用 `vcvars64.bat` 后跑 cmake/ninja（直接跑会 `cl.exe` 报错）。
- `TEMP/TMP` 要写有权限的目录（DSH 沙箱下 `%TEMP%` 可能不可写 → nvcc 报 “Could not open output file”）。
- 新版 Windows SDK 头文件在 nvcc 下会有 `C4996 getenv` 警告，不影响。
- 启动前把 CUDA/CRT DLL 拷到 exe 旁（从 KVMem worker 目录拷 16 个 DLL 即可）。
- 运行需要 `--model`、`--max-context`、`--window` 等参数；原生模式不要加任何 `--kvmem-*`。
- 面板/健康检查：`http://127.0.0.1:8083/health`；watchdog 用 `.engine-mode` 决定 native/kvmem。

## 其它 NVIDIA 卡的测试清单（建议）
1. 编译多架构 exe → 复制 DLL + tokenizer 到 `terminal/pack/full/tokenizer/`。
2. `python -m serve.server --engine strata --config <cfg> --port 8085`。
3. `/health` 应为 `max_context 1048576`、`images:true`。
4. `node bench/m400.mjs`（端口改 8085）看 tok/s；`bench2.mjs` 28 题；`needle.mjs --tokens 14000`。
5. 结果（卡型号 + 量化 + 显存 + tok/s + 28 题 + needle）发 issue 或 PR。

## 多架构构建结果（2026-12-18 15:39）
- `poly15/build-multi/strata-poly.exe` 编译完成（`NINJA_EXIT=0`），**1,076,155,904 字节**（12 套 cubin 内嵌，单架构版只有 ~85 MB）。
- `cuobjdump -lelf` 确认包含 `sm_75, 80, 86, 87, 88, 89, 90, 100, 103, 110, 120, 121` 全部 12 个架构的 cubin。
- 已部署为 8083 生产 exe（sha256 前缀 `56F4BCAD…`，旧单架构 exe 备份 `strata-poly.exe.bak-sm75-20261218`，sha `4E1A5520…`）。（历史：12-18 当时的生产 exe；当前 128K 生产 = poly15 无 --batch · 87.14，见 README / benchmarks §115）
- **sm_75（RTX 2060）回归通过**：加载 90 s、`/health` loaded=true（1M ctx、images true）、**m400 中位 80.82**（75.33 / 84.81 / 80.82），与单架构版无回归。
- 其余架构（80/86/87/88/89/90/100/103/110/120/121）**仅保证编译通过并已内嵌**，没有对应显卡实测——需要社区按上面「测试清单」验证。
- 编译时间参考：单架构约 5 分钟；12 架构在 4 核上约 1 小时+（-j 8 也用了约 1 小时；build 期间会跟推理抢 CPU，最好停机编）。
