# 开源协议合规自查 / License Audit — 2026-12-27

## 1. 我们的引擎是基于什么改进的

- **上游**：[PolyStrata](https://github.com/simplexai-labs/PolyStrata) **v0.2.20-poly.18**（**MIT**，Copyright (c) 2026 Niko1221 and the Strata contributors；Copyright (c) 2026 VecSzn and the PolyStrata contributors）。
- **我们的改动**：`engine/src/poly/engine.cpp`、`engine/src/poly/engine.hpp` 两处 — 把 `STRATA_POLY_STAGE_LEND_DECODE` 默认从 OFF 改 ON（fork 名 **poly18-mod**），公开 patch：`patches/polystrata-poly18-mod-stage-lend-default.patch`。2026-12-26 修改。
- 另参考/历史上用过：[KVMem](https://github.com/kvmem/kvmem) v0.20（**Apache-2.0**）；ggml / llama.cpp（**MIT**，经 PolyStrata 派生内核）；halcyon / basalt（MIT，仅阅读参考，未并入）；engine-tuning-kit（Apache-2.0，仅参考）。
- 模型 Qwen4-35B-A3B（UD-IQ4_XS 量化）不在本仓库，按模型自身的许可使用。
- 本项目原创部分（docs / tools / configs / 脚本 / 我们的 patch）→ **AGPL-3.0**（LICENSE / LICENSE-AGPL-3.0.txt）。

## 2. 合法性结论（是否允许这样改 + 用 AGPL 发）

**允许。** 依据：
1. **MIT 是宽松许可**：可以修改、再发布、闭源或商用；**唯一硬性义务是保留原版权声明 + 许可文本**（我们保留在 `docs/LICENSE-PolyStrata-MIT.txt`、`docs/THIRD-PARTY-NOTICES.md`）。
2. **MIT 兼容 AGPL-3.0**：MIT 代码可被并入 AGPL 项目（FOSSA 的兼容表：MIT → AGPL 3.0 "generally safe"，义务 = 保留 MIT 版权与许可文本，无冲突）。
3. **Apache-2.0 与 GPLv3/AGPLv3 兼容**（GNU/FSF：GPLv3 与 Apache 2.0 的专利条款兼容）→ KVMem 的 Apache 部分可与之组合；Apache 要求保留 NOTICE / 声明改动（如有分发）。
4. **我们自己的修改可以选 AGPL**（我们是这部分著作权人）——只要不改掉上游 MIT 声明。即「组合/衍生作品整体按 AGPL-3.0 发布 + 上游组件仍保留 MIT」是合法的。
5. 反过来：**MIT 非 copyleft** → 别人仍可直接拿 PolyStrata 上游自己做同样那两行改动并闭源（我们拦不住）；AGPL 只约束「包含我们原创部分/补丁的作品在分发（含网络服务）时必须开源」。我们自己也可另售商业授权（我们是原创部分著作权人）。

## 3. 我们要保持的合规清单

- ✅ `LICENSE` = AGPL-3.0 全文；`LICENSE-AGPL-3.0.txt` 同文；`LICENSE-Apache-2.0.txt`（KVMem 原许可）；`docs/LICENSE-PolyStrata-MIT.txt` 完整 MIT 文本。
- ✅ `docs/THIRD-PARTY-NOTICES.md` 列了 PolyStrata (MIT) / ggml-llama.cpp (MIT) / KVMem (Apache-2.0) + 版权人。
- ✅ README 明写「基于 PolyStrata … 改进」+ 修改说明（AGPL/GPL 系列要求标注 modified 及日期）。
- ✅ `patches/` 公开 patch；`docs/SOURCE.md` 复刻步骤（上游 tag → git apply → build）。
- ✅ 商标：不改用上游名字当自家品牌；提及 PolyStrata 是事实性署名（nominative）；见 `TRADEMARK.md`。
- ⚠️ 如分发含 KVMem 代码的旧版二进制/源码 → 需附 Apache-2.0 文本与改动说明（目前仓库不含 KVMem 源码，仅文档提及）。

## 4. 参考（2026-12-27 查）

- FOSSA — Is MIT compatible with AGPL 3.0? https://fossa.com/resources/license-compliance-tools/license-compatibility-checker/mit-vs-agpl-3-0/
- GNU — License Compatibility and Relicensing https://www.gnu.org/licenses/license-compatibility.en.html
- FOSSA — License compatibility checker https://fossa.com/resources/license-compliance-tools/license-compatibility-checker/
- 开放原子法律 FAQ — 对开源代码进行修改后，是否必须公开修改后的源代码？https://legal.openatom.tech/faq/bzlKc5BH2J6
