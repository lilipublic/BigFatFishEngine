# 一键优化 · 让 AI 来调

> 2026-12-19 · v1.3.0

## 面板上的「⚡ 一键优化」

监控面板 http://127.0.0.1:8095 顶栏（「⏱ 跑分」旁边）多了 **⚡ 一键优化** 按钮。

点一下，它自动做：

1. **测**：跑 m400（3×400 token，取中位）→ 当前 tok/s
2. **看**：`/health` `/metrics` + `nvidia-smi` → 显卡、显存、内存、`max_context`
3. **判**：按显卡匹配机型档
   - 6GB 卡（RTX 2060 等）→ 推荐预设 **默认（视频配方）**
   - RTX 4060 Laptop 8GB → 指向 `configs/thinkbook-16-g6-plus-4060-8gb/`
   - 其它 → 通用建议（`--threads` 按物理核数等）
4. **改 + 复测**：推荐预设 ≠ 当前预设时，调 `/api/presets/apply` 应用 → 等引擎加载（~1 分钟）→ 再跑 m400。
   **变慢 >3% → 自动回滚到原预设**。
5. 输出：`当前 → 之后` tok/s + 建议文字（含「--max-context 1M 在 6/8GB 上只是参数上限」这类提醒）

实现：按钮 → `POST /api/optimize` → `node tools/optimize.mjs --port 8083 --json` → 报告；应用 / 等加载 / 复测 / 回滚在面板 JS。
**这个按钮在作者的面板里**（`dashboard-v3.mjs` 不在本仓库）；仓库里给的是同一个 `tools/optimize.mjs`。

## 命令行

```powershell
node tools/m400.mjs 8083            # 测当前速度（3×400 token，中位）—— 所有对比都用它
node tools/optimize.mjs --port 8083 # 分析 + 推荐预设；不改任何配置
node tools/preflight.mjs            # 15 项健康检查
```

## 让接上来的 AI 去调（把这段发给它）

```text
你接手的是「大肥鱼引擎」（PolyStrata poly.15 的 Qwen4-35B-A3B 适配）。请按 docs/OPTIMIZE.md 帮我调：

1. 先 node tools/preflight.mjs（要 15/15），node tools/m400.mjs 8083 记基线（3×400 中位）。
2. node tools/optimize.mjs --port 8083 看机型档、当前 max_context 和建议。
3. 只做「本仓库实测过」的旋钮（见 docs/OPTIMIZE.md 的表）：先只改一项，马上复测 m400；
   变慢 >3% 就回滚（恢复原预设/原参数并重启）。
4. 有损开关（--tail-skip / --cache-bias / --prefill-cache-bias / --snap-dtype fp16 / --dense-requant q4_k）
   不要乱动；改了必须跑 28 题（tools/bench28_effort.mjs）和 89 题（tools/mixed89_eval.py），
   不许比 28/28 和 66/89 低。
5. 每次改动写文件留证：改了什么、m400 前后、28 题分数、回滚了没有。
6. 别信「数字很漂亮」：m400 波动 ±5 tok/s 很正常，至少 3 次中位才能下结论。
```

## 实测过、可以调的（本仓库数据，别重复踩坑）

| 改什么 | 结果 | 结论 |
|---|---|---|
| `--prompt-batch 2048`（默认 1024） | prefill 866.9 → **903.5 tok/s**（+4.2%，11K prompt） | 可以开（不动质量） |
| `--threads` 8 / 10 / 14 / 16（默认 12） | 78.68 / 80.46 / 80.02 / 76.92 | 12 最好，别动 |
| `--lookup 4` | 72.47 | 别动（3） |
| `--window 7` / 12 / 16 | 76.76 / 加载失败 / 加载失败 | 别动（8） |
| `--defer-rank 2` / `4` | 80.56 / 79.48 | 别动（-1） |
| `--mtp-window` 4 / 6 / 2 | 80.44 / 83.58 / 82.95 | 默认 8 就好 |
| `--vram-physical` | 首轮看着 +2，交叉 A/B 均值 81.95 vs 83.17 | 6GB 上没稳定收益；8GB 4060 上有上游数据 +471 槽 |
| `--kv-resident 32768`（短上下文） | m400 掉到 ~30 | 只为长上下文（133K→333K），日常别开 |
| poly.16 / main 分支 / DFlash2 / 省 token 的近似开关 | 全都没有稳定提速 | 不要换 |

**上下文**：`--max-context 1048576` 只是参数上限。6GB 默认配方实测 **133K** 就 `no VRAM for a prompt's buffers`（benchmarks §27）；
8GB 4060 参考上游测试用 128K。→ 想更稳，用预设「上下文 128K / 256K」。

**8GB RTX 4060 Laptop**：用 `configs/thinkbook-16-g6-plus-4060-8gb/native-8083.json`（128K、`--vram-physical`、`--prompt-batch 2048`、`--threads 12`、无 `--expert-profile`）。

**16GB RTX 3080 Laptop**：2026-12-20 另验证了 **Seppia v0.6.4 nonuniform** 路线（不是 PolyStrata 8083 / 上表旋钮）：
`configs/rtx3080-laptop-16gb/`（非均匀 90–228 槽/层，总槽 6880；131K / seal2 / MTP / 纯文本）实测 fdm/code 四项
decode 均值 99.4→128.45 tok/s（+29.2%；uniform 对照，非权重净效应）→ `docs/benchmarks.md §33`。
