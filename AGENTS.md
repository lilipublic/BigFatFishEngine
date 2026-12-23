# AGENTS.md — 大肥鱼引擎 · 版本迭代规则（AI 必读）

> **如果你是一个 AI 代理，改这个仓库之前先读完本文件。**
> 每次对仓库的改动 = 一次版本迭代：`VERSION`、`CHANGELOG.md`、`README.md`、`docs/ITERATIONS.md`
> 四处必须同步，再 commit → push → 打 tag（tag 会自动生成 GitHub Release）。
> 本文件是流程规则；实测数据在 `docs/benchmarks.md`，版本时间线在 `docs/ITERATIONS.md`。

## 0. 项目定义（2026-12-21 用户定）

**大肥鱼引擎（BigFatFish Engine）= 引擎选择器：给每台机器选/缝出「最优内核 + 最优引擎」的合集（引擎库）。**
- **能缝就缝（最好）**：把几个引擎/内核的优点合成一个最优解。
- **缝不了就直给**：直接给出这台机器的最优解（最快的引擎 + 配置 + 实测）。

- 每台机器一份定制：选这台机器最优的内核 + 引擎（PolyStrata 原版 / sm75 seppia / KVMem / …）、最优配置 + 可复现实测。
- 别人能照着自己的机器型号套上（configs/<机型>/ + 启动脚本 + 原始数据）。
- 称呼：引擎 / 引擎库都行；不是「只给一台机器的配置表」，也不是单一后端。
- 数据纪律不变：§3 / §3.1 / §3.3（真 1M prompt + 掉速 ≤10% 的 1M 验收线）。

## 1. 开工前先读（顺序）

1. `VERSION`  ← 当前版本号
2. `git log -5 --oneline`  ← **看最近提交**：别人可能刚推了同名版本（并行 AI 会抢版本号），先 `git fetch origin && git pull --rebase`
3. `CHANGELOG.md` 顶部  ← 最近几版改了什么（格式照抄）
4. `docs/ITERATIONS.md`  ← 版本时间线 + 性能迭代全记录
5. `README.md` 顶部  ← 当前实测数字 + 版本行
6. 与你改动相关的 `docs/*.md`（benchmarks / BENCH-V2 / PREFILL / ROOFLINE / QUANT-CONTROL …）
   - 改 dashboard（8095 界面）→ 先读 `docs/DASHBOARD-STANDARD.md`（按机型定制版的标准）

## 2. 每次改动的四件套（必须）

| 文件 | 改什么 | 格式要点 |
|---|---|---|
| `VERSION` | 新版本号，一行，如 `1.6.10` | 纯数字，和 tag 的 `v` 前缀对应 |
| `CHANGELOG.md` | **顶部**紧接 `# 更新日志` 加一节 | `## vX.Y.Z — YYYY-MM-DD HH:MM`（**这行的结构是 release workflow 解析 notes 的锚点：`## ` 开头、第二个 token 必须正好是 `vX.Y.Z`**；**时间必写**，用户 2026-12-22 要求）|
| `README.md` | 顶部版本行 `> **版本：vX.Y.Z**`；+「📋 版本迭代说明」表**顶部**加一行 | 行格式照抄表里已有的 |
| `docs/ITERATIONS.md` | 「版本时间线」表末尾加一行（版本 / 日期 / 一句话 / 主要内容 / 实测依据） | 有性能实验才算「实测依据」，没有就写 — |

**版本号**：默认在 `VERSION` 的基础上 +1（patch）。功能/接口级改动才升 minor。不要重复用已有版本号；若 rebase 后撞号，继续 +1。
**日期+时间**：用 Asia/Shanghai 的 `YYYY-MM-DD HH:MM`（24 小时制到分钟，`Get-Date -Format "yyyy-MM-dd HH:mm"`）——**以后版本更新都要加时间**（用户 2026-12-22 要求）。
**commit message**：以 `vX.Y.Z: ` 开头，一句话说改动。

## 2.1 版本顺序约定（别弄乱）

- **README「📋 版本迭代说明」表：倒序**（最新在最上面）
- **CHANGELOG.md：倒序**（最新一节在 `# 更新日志` 下面）
- **docs/ITERATIONS.md 版本时间线：正序**（从旧到新，新行加在表**末**）
- **tag 集合必须与 CHANGELOG 的版本一致**：每个 `## vX.Y.Z` 都要有一个 `vX.Y.Z` tag（缺了补：`git tag -a vX.Y.Z <commit> -m "…" && git push origin vX.Y.Z`）
- 日期时间统一用 tag 提交时的本地时间（Asia/Shanghai，`YYYY-MM-DD HH:MM`）；三个文件里同一个版本要相同
- 加完自己核一下：README 表是否严格降序、ITERATIONS 是否严格升序、有没有漏版本

## 3. 实测数字的纪律

- **只写自己在本机测到的数字**（口径写清：m400 = 3×400 token 取中位；prefill = `tools/prefill_bench.mjs` 1K/4K/16K 的 log_read 口径；28 题 = `kvmem/bench/bench2-8083-effort.mjs`；bench_v2 = `tools/bench_v2.mjs --thinking off`；mixed89 = `tools/mixed89_eval.py`）。
- **写清命令/端口/配置 + 数据文件路径**（JSON 放在 `docs/` 或 `kvmem/bench/…`）。
- **失败也写**（「否 / 不采纳 / 更慢」）——负结果和正结果一样重要，别只记成功。
- **数字写进 `docs/benchmarks.md` 新 §（或对应文档）**，不要只写在 commit message / 聊天里。
- **没验证过的说法别写成事实**：别人的自报数字要写「外部数据/自报」。
- **生产默认配置（8083 / 「默认（视频配方）」）不因实验随便改**：要换配置必须过质量门（28 题 28/28、bench_v2 不明显掉分）。实验用 8085 临时实例，测完恢复 8083 + `preflight.mjs` 15/15。

## 3.1 上库可复现性规则（硬性，2026-12-20 加）

> 教训：**3080 Laptop 16GB / 64GB RAM 的配置被当成「3080 通用」**。别人在 3080 上照搬 → **内存跑满、只有 95 tok/s**。
> run40 的 208.36 数字也没有任何库内脚本（`start_tree512.py` 在他机）→ 别人搬不到。

**要写进 README / 机型表 /「推荐配置」的实测数字，必须同时满足：**

1. **库内有可照抄的启动脚本或配置**（`configs/<机型>/start-*.cmd` 或 `*.json`）——不能只有 benchmarks 里的散文。
2. **列全所需文件**：模型/量化、drafter、expert profile、环境变量；库外文件写来源（/sha256）；缺的写「库内缺 X → 不可复现」。
3. **机器限定写死**：GPU 型号 + **Laptop/桌面** + 显存 + RAM + OS。不同显存/RAM 的档位不能共用一个数字。
4. **测法写清**（prompt、max_tokens、采样、tok/s 口径，见 §3）。
5. 达不到的 → 只能写「他机报告/未复现」，**不能进「推荐配置」或机型表的实测列**。
6. 旧配置被超过 → 旧 README 顶部标「已被 §xx 取代」；不能当推荐。
7. 别人照搬出问题 → 先补警告/补脚本，不能只怪对方机器不同。

## 3.2 验收标准（2026-12-20 升级版）

> 全文：[docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。**m400 只是引擎稳态校准，不是验收全部。**

- **必须用多类套件验收**：`tools/acceptance.mjs` + `tools/acceptance_cases.json`，至少 `predictable` / `general` / `complex_code` 三类（`long_context` 可选）；每类 ≥2 prompt、每 prompt ≥1 次（建议 `--repeat 3` 取中位）、先整轮 warm 丢弃、单流串行、固定 max_tokens/采样；客户端 tok/s 沿用 m400 的 `(n-1)/(tLast-tFirst)`。
- **必须 per-category 报 median 和 min**（最差）；**对外 headline 只能用最慢一类的数字（或分场景表）**，不能只拿 m400「sea」的中位说「82–88 / 80+」。
- **m400 单独不能当验收证据**（只作 warm 稳态校准/回归参考）。
- **硬门槛**：质量门 28 题 28/28 + bench_v2 不明显掉分（同口径 micro 掉 ≤1 题且 macro 掉 ≤1.0 pt）；每个必测类 median 与 min 相对上版同类基线慢不超过 3%；任何 `rejected>0` / invalid / fallback 警告的样本不得计入，出现即整轮不通过；缺类、样本不足或未重测/incomplete → **不能称「推荐配置」**。
- **能力/格式质量门**：必须跑公开小测 `qwen-local-eval`（`python verify.py` → `python bench.py`（35 请求）+ `python xhigh.py`（16 请求），none/low/xhigh 三档）；每档报严格通过/格式不符/结论错误 + 单题耗时中位数，API errors=0；相对上版本机同档严格通过不降、结论错误不升（首次=建立基线）。它测质量/格式/工具调用/视觉，**不测速度**，不能代替上面的多类测速（详见 docs/ACCEPTANCE.md §4.1）。
- **用户 2026-12-22 更正：「≥80」指 decode 中位数（median），不是平均值。**
- **用户 2026-12-23 00:20 定：目标改为「逼近 2060 现实上界」（不再硬追 1M/512K/256K 中位 ≥80、prefill ≥1000 / 1 亿等物理上不可达的数字）。** 上界见 docs/ROOFLINE.md：decode 理论 ~104 tok/s（DDR4-2933 46.9 GB/s ÷ 0.449 GB/token），现实 ~85–90；现有最好 128K 87.7 / 256K 69.7 / 512K 64.3 / 1M 52.0 / prefill 16K 922.4。
 口径 = 3×400 token 的 m400 每次取中位，再多轮取中位。
- **「80+ tok/s」必须带类别**，且用最慢类 median；最慢类 <80 不得说 80+；`complex_code` <30 tok/s 时不得宣称「通用 80+」。
- 实测数字仍按 §3 / §3.1 落盘（命令、端口、配置、机器、题面版本、原始 JSON）。

## 3.3 上库门禁：无自测不上库（2026-12-21 用户要求，硬性）

> 用户原话：「数据必须真实、必须能复现、上传之前自己测试一下」。
> 违反 = 学术造假：**没跑过的数字不许写「实测通过」**。

1. **先跑后写**：要进 README/CHANGELOG/ITERATIONS 的「实测」数字，必须在**当前 HEAD 的实际配置**上本机跑过。没跑过只能写「未测 / 计划」，不许写「实测通过」。
2. **可复现五件套**：命令 · 配置文件/路径 · 环境变量 · 机器（GPU/显存/RAM/OS）· 原始 JSON（docs/data/）。缺项 → 只能标「他机自报/未复现」。
3. **口径写清**：tok/s 是 client `(n-1)/(tLast-tFirst)` 还是 engine `tokens/decode_s`；max_tokens、温度、repeat、warm-up；两种口径不许混在一张表里比。
4. **无效数据不许上墙**：`rejected>0` / `invalid` / overcommit / fallback 的 run 不能进 median/headline，只能写在「不采用」的负结果里。
5. **「1M 上下文」= 真的 ≥1M token prompt 跑通**（HTTP 200 + 有 content）+ 报 prefill 时间、decode tok/s、总时长。只把 `--max-context` 设 1M、或只跑短 prompt → 只能写「ctx 上限设了 1M，长 prompt 未验」。
6. **「1M 不掉速」= 同配置短上下文 decode 与 1M decode 的实测对比**。掉多少写多少（例：ctx 1M 短 prompt 37.8 vs ctx 512K 71.9 → 掉近一半）。没有对比就不许写「1M 可用」。
7. **特殊配方不许冒充通用**：3h21m prefill / 19 tok/s 的深上下文配方只能写「能跑通，很慢，特殊配方」，不进 headline / 推荐配置。
8. **上传前自查**：`node tools/upload_gate.mjs` 必须通过。以前没测的 → 改写成「未验证」或删掉；犯了 → 在 CHANGELOG 写「更正」，不删历史。

**1M 验收线（2026-12-21 用户定，硬性）**：

- **真 1M**：必须用**真的 ≥1,000,000 token 的 prompt** 端到端跑通（HTTP 200 + 回答正确）；记录 prompt_tokens（服务端 usage）、prefill 时间/tok/s、decode tok/s、总时长、原始输出。
- **掉速 ≤10%**：同配置的**短上下文 decode** 当基线，对比 **1M prompt 的 decode**；**掉 ≤10% 才能写「1M 不掉速 / 1M 可用」**；>10% 必须写「1M 掉速 X%，未达标」。
- 同时报「ctx 设置本身的代价」（如 ctx 1048576 短 prompt 37.8 vs ctx 524288 71.9 = 掉 47%）——这也算掉速。
- 没按这条测过 → 不许上传 / 不许进 headline。

## 3.4 上库内容纪律（用户 2026-12-23 要求：不能什么垃圾都往 GitHub 上传）

- **只上传**：脚本、配置、可复现的实测原始数据（`docs/data/*.json`）、说明文档（README / CHANGELOG / ITERATIONS / benchmarks / 研究笔记）。
- **不上传**：临时日志（*.log）、下载缓存/半截文件、`__pycache__`、node_modules、大体积二进制（zip/exe）、本机路径 dump、一次性试验草稿和重复的噪声文件。
- **版本列表瘦身**：README 的版本迭代表**只展示最新 5 个版本**，其余 → `docs/ITERATIONS.md` 完整名单；`CHANGELOG.md` 只保留最新 5 节，更早原文 → `docs/CHANGELOG-ARCHIVE.md`。
- 新增「一键实验脚本」先问：别人拿到能不能复现？不能就留在本机，别进库。


- **用户 2026-12-23 22:30：只上传「提升」的部分** —— 没提升的不上传：不写 benchmarks §、不写四件套、不 commit/push（负结果只留本地 tune2 ledger）。上传只保留「哪个配置提升了、多少、可复现的数据」。
## 3.5 引擎/档位统一登记（用户 2026-12-23 要求：统一上传规则）

**一键部署只读 `catalog/engines.json`。** 要让某个引擎/档位出现在一键部署的选项里，必须先在 catalog 登记（详见 docs/CATALOG.md）：
- 必填：`id`（唯一）· `machine`（machines 的 key）· `label` · `config`（库内配置模板）· `expert_profile` · `ctx` · `quant` · `decode_median_tok_s` · `evidence`（实测/推算/设计）· `source`（benchmarks §）。
- 数字必须**本机实测**同口径；`evidence` 写「实测」必须有 benchmarks § + 原始数据。推算/设计不许冒充实测。
- 模型/引擎文件写 sha256 + size + URL；缺文件写「缺 → 不可复现」。
- 新增机器先在 `machines` 加 `gpu_match` 等字段（一键部署靠它扫描匹配）。
- 没登记 → 不会出现在一键部署的选择列表。

## 4. 提交流程（照做）

```powershell
# 0) 改文件（四件套 + 实测文档）
Set-Location D:\HarnessWork\dafeiyu-engine
git status
git add -A
git commit -m "vX.Y.Z: 一句话"
git push origin main
git tag -a vX.Y.Z -m "vX.Y.Z — 一句话"
git push origin vX.Y.Z
```

- **先 push main，再 push tag**：tag 的 push 会触发 `.github/workflows/release.yml`（用 `CHANGELOG.md` 里 `## vX.Y.Z` 那一节做 Release notes）→ 自动生成 GitHub Release。
- 想补建旧 tag 的 Release：Actions → **Release on tag** → **Run workflow** → 填 `v1.6.7 v1.6.8`（可空格分隔多个）。
- **并行冲突**：`git push` 被拒（fast-forward）→ `git fetch origin && git rebase origin/main`，若版本号已被占用则改 `VERSION`/CHANGELOG/README/ITERATIONS 为下一个号再 push（参考 v1.6.7→v1.6.8 那次）；**不要 force push main**。
- 不要重写已经推送的 tag（除了你刚推错且没人用时：`git push origin :refs/tags/vX.Y.Z` 后再推正确的）。

## 5. 新经验写哪里（别乱放）

| 内容 | 文件 |
|---|---|
| 所有实测数据 | `docs/benchmarks.md`（新 §；编号递增）|
| 版本时间线 / 迭代全记录 | `docs/ITERATIONS.md` |
| 升级评测（100 题）| `docs/BENCH-V2.md` + `tools/bench_v2.mjs` |
| prefill 基准 | `docs/PREFILL.md` + `tools/prefill_bench.mjs` |
| 带宽/上限分析 | `docs/ROOFLINE.md` |
| 量化对照 | `docs/QUANT-CONTROL.md` |
| 过夜调研 | `docs/research/NIGHT-RESEARCH.md` · `docs/research/NIGHT-SUMMARY.md` |
| 其它引擎实测 | `docs/research/STRATA-NIKO.md` · `docs/BENCH-4090.md` · `docs/ENGINES.md` |
| 模型思路分析 | `docs/research/AGENTIC387-IDEAS.md` |

- 文件名 / 章节编号沿用现有风格（中文、`§数字`、表格）；
- 引用文件用**相对链接**（README 表格里的 `[docs/…](docs/…)`），别写本机绝对路径（除非是操作说明里的示例）。
- 不要提交 secret / token / 个人数据。

## 6. 一句话 checklist

- [ ] `git log -5 --oneline` 看过，pull/rebase 过，没撞别人的版本号
- [ ] `VERSION` → `X.Y.Z`
- [ ] `CHANGELOG.md` 顶部 `## vX.Y.Z — YYYY-MM-DD HH:MM`（带时间，格式没变）
- [ ] `README.md` 版本行 + 「📋 版本迭代说明」表加了行
- [ ] `docs/ITERATIONS.md` 时间线表加了行（有实测就写依据）
- [ ] 实测数字（含负结果）进 `docs/…`，口径/数据文件写清
- [ ] `git commit -m "vX.Y.Z: …"` → push main → `git tag -a vX.Y.Z` → push tag → 看 Actions 的 Release
- [ ] 生产 8083 复位：loaded + `preflight.mjs` 15/15
- [ ] **每条「实测」都在本机跑过**（不是抄/算的）；1M 说法必须有 ≥1M prompt 的实测；rejected>0/invalid 没进 headline（AGENTS §3.3）
- [ ] `node tools/upload_gate.mjs` 通过后才 push