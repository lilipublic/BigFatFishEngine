# 第三方组件与许可（2026-12-26 更新）

大肥鱼引擎（BigFatFish Engine）是以下开源项目的 fork / 组合，不包含模型权重。

| 组件 | 来源 | 许可 |
|---|---|---|
| **PolyStrata**（当前生产：v0.2.20-poly.18 源码；我们的 fork 名为 **poly18-mod**）| https://github.com/simplexai-labs/PolyStrata | **MIT**（Copyright (c) 2026 Niko1221 and the Strata contributors；Copyright (c) 2026 VecSzn and the PolyStrata contributors）|
| ggml / llama.cpp 派生内核（经 PolyStrata）| https://github.com/ggml-org/llama.cpp | MIT（Copyright (c) 2023-2024 The ggml authors）|
| KVMem（v0.20，`2ee4d16`）| https://github.com/kvmem/kvmem | Apache-2.0 |
| 模型 Qwen4-35B-A3B（不在仓库内）| 按模型自身许可取用 | 见模型发布方 |

- PolyStrata 完整 MIT 文本：`docs/LICENSE-PolyStrata-MIT.txt`
- KVMem（Apache-2.0）文本：`LICENSE-Apache-2.0.txt`
- **本项目原创部分 + 我们对 PolyStrata 的修改（poly18-mod）以 AGPL-3.0 发布**：`LICENSE` / `LICENSE-AGPL-3.0.txt`；请保留上述上游版权与许可声明。
- 我们对 PolyStrata 的修改：**poly18-mod — 把 `STRATA_POLY_STAGE_LEND_DECODE` 的默认改为 ON**（`engine/src/poly/` 两处；`STRATA_POLY_STAGE_LEND_DECODE=0` 可回退）；对应 benchmarks §114。
- 对 AGPL 的说明：上游 PolyStrata 的 MIT / KVMem 的 Apache-2.0 文本仍按各自原许可；AGPL-3.0 只适用本项目原创部分和我们的修改。闭源商业使用见 `COMMERCIAL-LICENSE.md`；商标见 `TRADEMARK.md`。
- 改造者：B 站 **冥河老师145**（uid 498677379 · https://space.bilibili.com/498677379）
