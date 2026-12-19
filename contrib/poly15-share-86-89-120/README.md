# poly15-share 源码编译 · 30/40/50 系引擎（sm_86 / sm_89 / sm_120）

用月下雪之奶的 `poly15-share-源码包` 里的 KVMem-poly15 源码编的 30/40/50 系 `strata-poly.exe`。

- 源码：`5-源码与编译/kvmem-poly15`（KVMem v0.20.0 + `backends/polystrata` PolyStrata v0.2.20-poly.15 + 本地 dqcache）
- 编译：VS2022 BuildTools + CMake 3.31.8 + Ninja + **CUDA 13.5**
  `at
  cmake -S backends/polystrata/engine -B out -G Ninja -DCMAKE_BUILD_TYPE=Release ^
    -DSTRATA_KVMEM_SOURCE_DIR=<kvmem-poly15>/kvmem ^
    -DSTRATA_ENABLE_CUDA=ON -DSTRATA_BUILD_TESTS=OFF ^
    -DCMAKE_CUDA_ARCHITECTURES="86;89;120" ^
    -DCMAKE_CUDA_COMPILER=<CUDA 13.5>/bin/nvcc.exe -DCUDAToolkit_ROOT=<CUDA 13.5>
  `
- 产物：`strata-poly.exe` **267.4 MB**，sha256 `C94561AA5729849EE04D9EA22909759C9D19D6E0D87CB1289D8C593762DE61E7`；cuobjdump 确认内嵌 sm_86 / sm_89 / sm_120 cubin
- 打包：zip 154.6 MB 拆成两片（GitHub 单文件 100 MB 上限）：
  - `part1` 80.0 MB + `part2` 74.6 MB → `copy /b part1+part2 qwen4-poly15-sm86-89-120-win64.zip` → 解压得 `strata-poly.exe`
- **运行时要配 CUDA 13 的 DLL**（这个 exe 用 CUDA 13.5 编）：`cublas64_13.dll / cublasLt64_13.dll / cudart64_13.dll / curand64_10.dll / msvcp140 系 / vcruntime140 系`——可取本仓库 `_upstream/poly15/build` 里的那套（我们多架构版同款）。不要配分享包 `1-引擎` 里那些 CUDA 12 的 DLL（那是他们 12.8 编的 sm_75 exe 用的）。
- 用法：放进引擎目录，配置沿用 `2-配置/config.template.json` 的模板（端口 8111）或我们 8083 的参数；**模型保持 Q4**（用我们的 IQ4_XS abliterated；不要用分享包里的 QUASAR IQ3_XXS——精度要求是 Q4）。
- 验证范围：sm_86/89/120 **只编译通过**（本机只有 sm_75）；同源码的 sm_75 exe 我们实测过：配 IQ4_XS、同参数 m400 中位 **77.83**（我们自己的多架构版 80–84，所以不换引擎）；cuobjdump 已确认三个架构都在。
