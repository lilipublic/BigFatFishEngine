# 源码与复刻（Source & Reproduce）

> 用户 18:1x：**源码要放上去——别人应该能复刻，而不是只听我们说做到了。**

本仓库不含引擎源码（PolyStrata 是上游 MIT 项目，体积大）。**我们对引擎的每一处改动都以 patch 公开**，加上上游源码 + 本仓库的 config / 脚本 = 可完整复刻。

## 我们改了哪些源码

| 补丁 | 基于 | 改了什么 | 状态 |
|---|---|---|---|
| `patches/polystrata-poly18-mod-stage-lend-default.patch` | PolyStrata **v0.2.20-poly.18** | 2 个文件（`engine/src/poly/engine.cpp`、`engine.hpp`）：把 `STRATA_POLY_STAGE_LEND_DECODE` 的默认从 OFF 改为 **ON**（显式 env 仍生效，`=0` 可回退）→ `poly18-mod` | **生产**（v1.6.145）；256K +5.8–8.7%、512K +4.4%（同批 A/B，见 docs/benchmarks.md §114）|
| `patches/polystrata-poly19-mod-stage-lend-default.patch` | PolyStrata main **b11dcc2**（poly19 预览） | 同型（`resolve_stage_lend_decode_enabled()` 默认 → true） | 试验过，512K 61.3 vs 66.4 → 未采纳 |

其它全部是 env / 命令行参数（不改源码）。

## 复刻步骤（Windows · RTX 2060 sm75 示例）

1. **取上游源码**：`git clone https://github.com/simplexai-labs/PolyStrata` → `git checkout v0.2.20-poly.18`（poly19-mod 用 `b11dcc2`）。
2. **打我们的 patch**：`git apply <仓库>/patches/polystrata-poly18-mod-stage-lend-default.patch`（应当干净 apply；只改 engine/src/poly/engine.cpp、engine.hpp）。
3. **编译**（VS 2022 BuildTools + CUDA 13.5 + CMake 3.31 + Ninja；实际用的命令）：
```
cmake -S engine -B build -G Ninja -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_CUDA_COMPILER=<cuda>/bin/nvcc.exe -DCMAKE_CUDA_ARCHITECTURES=75 ^
  -DSTRATA_ENABLE_CUDA=ON -DSTRATA_BUILD_POLY=ON -DSTRATA_POLY_MMQ=OFF ^
  -DSTRATA_NATIVE_EXPERTS=ON -DSTRATA_BUILD_TESTS=OFF ^
  -DSTRATA_AMD_COMMUNITY_TUNING=ON -DSTRATA_OWN_CPU_QUANT=ON
cmake --build build --target strata-poly.exe
```
4. **CUDA 运行库 DLL**：把 CUDA 13.5 的 16 个 DLL（cublas64_13.dll 等）放到 exe 同目录。
5. **配置**：`configs/rtx2060-6gb/native-8083.json`（128K 档）/ `configs/rtx2060-6gb/preset-basinkv-int8.json`（256K/512K 档）→ exe 指向你刚编的 strata-poly.exe。
6. **验证口径**：gate28（28 题全对，多次）+ 真 prompt needle（256K prompt 263,283 token；512K 532,501 token）→ 见 docs/benchmarks.md §114 与 docs/data/stage-lend-bk137-bk138-2060.json。

## 等价路线（一键安装器用的那条）

不想自己编译：**官方 PolyStrata v0.2.20-poly.18 release**（自带 sm75 SASS）+ 在配置的 env 里写 **`STRATA_POLY_STAGE_LEND_DECODE=1`** → 行为 = poly18-mod（我们只在 fork 里把默认改成了 ON）。`BigFatFish2060-Setup.exe` 就是这么做的（v1.6.149）。

## 证据 / 数据
- `docs/benchmarks.md` §114（poly18-mod 采纳：gate28、256K/512K 同批 A/B 原始数字）
- `docs/data/stage-lend-bk137-bk138-2060.json`
- ledger：`D:\HarnessWork\kvmem\tune2\ledger.json`（bk135–bk138）
