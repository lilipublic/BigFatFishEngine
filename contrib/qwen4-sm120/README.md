# Qwen4-8G-Turbo 引擎 · 50 系（sm_120）编译

给 appergb/Qwen4-8G-Turbo（“50 系你自己编译，把编译后的文件上传，我来合并 PR”）准备的 50 系引擎。

- 源码：PolyStrata upstream `5d1dc8a09b4fb8dacd18886c2c6e1a72d9dd0c30` + appergb 的 `native/qwen4-sm89.patch`（sha256 `c4686a3f55ce9502626914d6d24c81d0980e6abb73dca3fa87369c728f8eddb6`，未改一字节）
- 工具链：VS 2022 Build Tools、CMake 3.31.8 + Ninja、CUDA 13.5（nvcc）、`-DCMAKE_CUDA_ARCHITECTURES=120`、`-DSTRATA_ENABLE_CUDA=ON -DSTRATA_BUILD_POLY=ON -DSTRATA_POLY_MMQ=OFF -DSTRATA_NATIVE_EXPERTS=ON -DSTRATA_OWN_CPU_QUANT=ON -DSTRATA_AMD_COMMUNITY_TUNING=ON`
- 产物：`qwen4-sm120-win64.zip` → 解压得 `strata-poly.exe`（103.4 MB，sha256 `88cb145254c46d90ee7b94061d73e224dc19c31b9539f844e10101951ba2542c`）
- 另编了 75+120+121 的验证版（268 MB）：在 RTX 2060（sm_75）上能加载，m400 中位 76.18（冷态 58.23 / 76.18 / 83.02）——说明补丁代码没坏；sm_120 部分只编译通过、未在 50 系显卡实测。
- 用法：与官方 `lowbit/poly/qwen4-sm89.exe` 同位置替换即可（其余环境变量/配置照旧）；或单独指向本 exe。
- 说明：本机没有 GitHub token / fork 权限，没法直接给 appergb 提 PR；产物就放在这里，需要时直接从本仓库取。
