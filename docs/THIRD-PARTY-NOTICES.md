# 第三方组件与许可

大肥鱼引擎是以下两个开源项目的 fork / 组合，不包含模型权重：

| 组件 | 来源 | 许可 |
|---|---|---|
| KVMem（v0.20，`2ee4d16`） | https://github.com/kvmem/kvmem | Apache-2.0 |
| PolyStrata（v0.2.20-poly.11，`7cef952`，子模块 `backends/polystrata`） | https://github.com/simplexai-labs/PolyStrata | MIT（Copyright (c) 2026 Niko1221 and the Strata contributors；Copyright (c) 2026 VecSzn and the PolyStrata contributors） |
| ggml / llama.cpp 派生内核（经 PolyStrata） | https://github.com/ggml-org/llama.cpp | MIT（Copyright (c) 2023-2024 The ggml authors） |
| 模型 Qwen4-35B-A3B（不在仓库内） | 按模型自身许可取用 | 见模型发布方 |

- PolyStrata 完整 MIT 文本：`docs/LICENSE-PolyStrata-MIT.txt`
- KVMem / 本项目 Apache-2.0 文本：`LICENSE`
- 本项目的改动（`docs/CHANGES.md`）同样以 Apache-2.0 发布，并保留上述上游版权与许可声明。

- 现役原生模式的引擎：PolyStrata v0.2.20-poly.15（上游原版，MIT）；参数配方来自 B 站 UP 主 **月下雪之奶**（BV1JzUhzoEsU）。
- 改造者：B 站 **冥河老师145**（uid 498677379 · https://space.bilibili.com/498677379）
