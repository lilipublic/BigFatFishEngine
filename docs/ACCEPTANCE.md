# 验收标准（严格版）— 多类负载 · 客户端实测 · 最慢类 headline

> 2026-12-20 升级。硬规则见 [AGENTS.md §3.2](../AGENTS.md)；工具：`tools/acceptance.mjs` +
> `tools/acceptance_cases.json`；原始数据：`docs/data/acceptance-*.json`。
> **验收命令必须带 `--engine-log <引擎日志>`**（不带只能冒烟/参考）；判定/字段见 §2.6、§3。
> 本文定义「什么算实测验收证据、什么数字能对外说」；旧口径不废，但不再单独构成验收。

## 0. 为什么升级

- **旧 headline 只来自一个最轻的 prompt 类**：README 的「80+ tok/s」「m400 82–88」出自
  `tools/m400.mjs`——3 个英文短写作 prompt（"Write 400 words about the sea." 等）、
  `max_tokens=400`、`temperature=0.4`、客户端 delta 计时。2060 上的 m400 数字本身是真的：
  §35 连续 16 次 m400 中位的中位 **85.87**（最高 88.02）；§43 刚重启（warm 前）m400 ×3 中位
  **81.35 / 82.85 / 84.91**；§39 单条 sea prompt 的 **92.58** 是 warm 分布尾部，不是稳态。
  但它只覆盖「warm 引擎 + 英文短写作」——**不能代表通用/复杂任务**。
- **外部反馈差 2–4 倍**：用户转述的 3080 反馈（**外部自报，未在本库复现**，按 §3 只作案例）：
  「可预测性任务」~80+ tok/s、Strata 120+、**复杂代码任务只有 30+ tok/s**。同一个配置，
  任务一换就掉到 30 档；公开的「82–88 / 80+」会系统性高估真实体感。
- **快的数字不一定是有效的数字**：§41 `--draft-tokens 7` 跑到 **165.1 tok/s**，但 rejected 17136、
  引擎警告 `output for this request is invalid`；§42 draft 4/7 分别 rejected 26/688（invalid）；
  §43 激进 tree 67.1 也有 1 次 rejected。只有 rejected=0 的 **69.2 / 71.9** 才算有效。
  **invalid 的峰值不能拿来 headline，也不能进验收统计。**

## 1. 负载分类

必测 3 类：`predictable` / `general` / `complex_code`；可选 1 类：`long_context`。
类别不能合并、不能省略（long_context 除外）。

| 类别 | 定义 / 典型任务 | 题面要求 | 不能当作 |
|---|---|---|---|
| `predictable` 可预测/重复类 | 输出结构高度模板化、可被 draft 猜中：固定格式表格、倒计时/计数、按模板编号步骤、重复句式补全。代表**投机接受率的上界** | 产出确定格式、可核对的结构（表格行/编号/计数）；≥2 prompt（现 3 个） | 不能代表 general/complex_code；不能因为最快就只报它 |
| `general` 通用写作问答 | 日常中文/英文问答、解释、摘要、邮件、短写作（约 300–400 token 量级）。**m400 的 3 个英文短写作只是该类最轻的子集** | ≥2 prompt，中英文都要有（现：英文「冰为什么浮」+ 中文给房东的邮件）；不能全是 sea 这类单句短作文 | m400 的 3 题不能代替本类，更不能代替全套 |
| `complex_code` 复杂代码 | 多步推理/完整实现/调试根因：从需求写完整类或算法、找 bug 并给反例与复杂度证明、从零实现数据结构（LRU、Dijkstra+自写堆…）。不是一行语法问答或补全 | ≥2 prompt（现 3 个）；必须带约束与交付物；不得是单行补全/选择题 | 不能只报一个简单代码题；代码正确性另看质量门，不能用通过率代替速度 |
| `long_context` 长上下文（可选） | 固定长输入（≥16K token 量级，建议分档）+ 需要读材料的问题/代码 | 单列 prompt token 数、prefill、decode；与短上下文分开报 | 未测就写「long_context 未测」，不能宣称长上下文速度 |

- 题面**入库冻结**在 `tools/acceptance_cases.json`（每项 `{id, category, prompt}`）：当前 8 题 =
  predictable ×3（素数/约数表、700 倒数步长 7、12 步手冲咖啡）/ general ×2 / complex_code ×3
  （线程安全 LRU、merge-intervals 找 bug、Dijkstra+自写二叉堆）。
- 改题面/换题库 = 新基准版本：必须重建基线，不能与旧基线混比；**不允许删掉慢的 prompt**。
  每个 prompt 按原文单条 user message 发送，不加 system prompt、不加催促语、不带历史。

## 2. 测试协议（所有验收共用）

### 2.1 环境与配置

- 同一个被测实例、同一个端口、同一份启动配置/二进制/模型/量化/drafter/env。与上版基线对比时，
  除被验收的变更外，**机器、驱动、电源方案、后台负载、启动参数、题面、采样、max_tokens
  全部相同**；机器写死 GPU 型号 + Laptop/桌面 + 显存 + RAM + OS（AGENTS §3.1）。
- **单流、严格串行**：同一时刻只允许 1 个生成请求（前一个 SSE 流读完再发下一个）。测速期间
  不并发跑 bench_v2 / 28 题 / 其它 GPU 任务，不下载、不切别的服务。实验用 8085 临时实例，
  测完恢复 8083 + `preflight.mjs` 15/15（AGENTS §3）；验收要在最终要推荐的实例上跑。
- 启动后确认 loaded、`/v1/models` 正常、无 warning。记录 meta：git commit（dirty 要写）、
  argv、host/port、配置路径、模型/量化/drafter、GPU/RAM/OS、开始/结束时间。

### 2.2 warm（强制，先整轮）

- **先完整跑至少 1 轮整套题**（全部类别、全部 prompt、同样的 max_tokens/采样），整轮丢弃，
  不进 median/min。引擎重启、崩溃、换配置 → 重新 warm。
- 工具默认 `--warmup-rounds 1` 就是 1 轮完整 warm（整轮跑全部题、记录在 `meta.warmup.runs`，
  不进 `runs[]`）；`--warmup-rounds 0` 关闭 → 不能用于验收。验收要求
  `meta.warmup.rounds >= 1` 且 `meta.warmup.ok == meta.warmup.n`（warm 轮有 error → 先修好再重测）。
  正式计时的 `--repeat` 轮在 warm 之后。

### 2.3 次数与顺序

- 每个 prompt **至少 1 次**；**建议 `--repeat 3`**（每 prompt 3 次）。基线用几次，候选就同几次。
- 工具顺序：`for repeat in 1..repeat: for case in 文件顺序`，题面顺序固定、串行。基线与候选必须
  同题面、同顺序、同 repeat；改了顺序/并发/题面就不具可比性。若做 ABBA 交替，要写明并两边都做。
- `--repeat 1` 时 `general` 只有 2 个样本，median 是两值均值；要发布推荐配置建议 3 次。

### 2.4 请求、max_tokens、采样

- `POST http://127.0.0.1:<port>/v1/chat/completions`；body 与 m400 一样只有
  `{ messages:[{role:"user", content: prompt}], max_tokens, temperature: 0.4, stream: true }`；
  不传 top_p/top_k/seed/reasoning_effort、不加 system prompt。
- 采样固定 **temperature 0.4**；同一对比中不得变。max_tokens 默认 **400**（全部类别统一，
  与 m400 同 cap）；A/B 必须相同。`complex_code` 在 400 处可能截断：`finish_reason=="length"`
  是正常停止、**不是 invalid**，但报告必须给 per-category 的 length 计数——这测的是前 400 token
  的解码速度，不是完整代码质量。要测完整长度另跑 `--max-tokens 1024/2048` 的一组并单列，
  不与 400 基线混比。

### 2.5 客户端 tok/s 口径（沿用 `tools/m400.mjs`，不得自换算法）

- 只从 SSE 的 `choices[0].delta` 取非空增量块：`piece = delta.content || delta.reasoning_content`；
  `tokens = n` = **非空增量块数**（reasoning 计入）。这是客户端块数口径，**不是 tokenizer 精确
  token 数**；若响应带 `usage`，只作参考/交叉核对，不能替换分子。
- `tFirst` / `tLast` = 第一个 / 最后一个非空增量块到达时间；
  **`tok_s = (n - 1) / ((tLast - tFirst) / 1000)`**（m400 第 34 行同式）。
- 不含 prefill/TTFT：`ttft_s = tFirst - t0` 单独记；`decode_s = tLast - tFirst`；
  `wall_s = t0 → 流结束`。不能拿 `tokens / wall_s` 当验收 tok/s；`tokens==1` 的
  `wall-fallback` 不是有效验收数字（有效样本必须 `n >= 2`、`tok_s` 为有限正数）。
- 必须 `stream: true`；非流式响应不能参与验收速度。

### 2.6 样本有效性（硬性）

有效样本必须同时满足：HTTP 2xx；SSE 正常读完（`error` 为空、无超时）；`tokens >= 2`、
`rate_method == "inter-token"`、`tok_s` 为有限正数；端口/配置/题面正确；属于 warm 之后的计时轮。
`finish_reason=="length"` 是正常到 cap 停止、**不是 invalid**；`tokens==1` 的 `wall-fallback`
不是验收数字（出现即按无效处理，不得进 median/min）。

**必须带 `--engine-log <引擎日志>` 跑**（不带时 `tools/acceptance.mjs` 只做客户端判定
`ok = HTTP 2xx + 流无错 + tokens >= 1`，没有 rejected 计数 → 只能算冒烟/参考，**不能作验收证据**）。
带 `--engine-log` 后，runner 在每个计时样本后读取 warm 之后**新追加**的日志行（settle 300 ms；
窗口起止/字节数记在 `meta.engine_log`），命中以下任一 pattern 就把该 run 标 `valid:false`、
`invalid_reasons` 记原文，并排除出所有 median/min/max/mean：

- `rejected>0`（`\brejected\b\s*[=:]?\s*[1-9]\d*`；`rejected 0` 不匹配）、`invalid`、`overcommit`
  （含 `MoE overcommit` / `output for this request is invalid`）、`remap`（`moe::cache::remap`）、
  `oom`（`OOM` / `out of memory` / `pruned_unembed_oom`）、`error`/`fatal`、`warn(ing)`、
  `fallback`/`falling back`（例如 `pruned_unembed_oom … 退回普通 unembed`）。

判定：

- 一轮验收**必须** `summary.valid == true`、`summary.errors == 0`、`summary.invalid == 0`、
  工具退出码 0；`meta.validity.scope == "client-side + engine-log text scan"` 且
  `meta.engine_log.available == true`。任何 run `valid:false` / `ok:false` → 本轮 **FAIL**；
  `summary.excluded_runs` / `invalid_reasons` 原样保留。修复后重新 warm、**整轮重测**。
- **不许静默丢样本、不许只重跑失败/慢的那一条直到过（cherry-pick）**；被排除的样本必须计数并写原因
  （`n / ok / errors / invalid / used`）。
- 某一类有效样本不足（<2 prompt × 1 次）或为 0 → 该类 FAIL、整轮 incomplete：不能给 headline，
  不能称「推荐配置」。不能用更容易的题补洞。
- 工具口径注意：`summary` 的 `used` 只要求 `ok && valid && tok_s` 为有限数，若出现 `tokens==1`
  的 `wall-fallback` 样本，它可能被计入 `used`；**验收要求 `rate_method=="inter-token"`**，
  出现 `wall-fallback` 就本轮 FAIL 重测，报告里不得拿它当 tok/s。
- 已有例子：§41 draft 7 的 165.1（rejected 17136，invalid）、§42 draft 4/7 的 60.6 / 57.5
  （rejected 26/688，invalid）、§43 激进 tree 的 67.1（rejected 1，invalid）→ 全部不算；
  rejected=0 的 53.8 / 69.2 / 71.9 才有效。

## 3. 报告要求（必须 per-category median 和 min）

- 工具输出 `docs/data/acceptance-<label>.json` 原样落盘；`summary` 里必须能看到：
  - `per_category[cat]`: `n`（尝试数）、`ok`、`errors`、`invalid`、`used`、**`median`**、
    **`min`**（该类全部有效样本的最差一次）、`max`、`mean`、`tok_per_s[]`、`finish_reasons`、
    `median_wall_s`、`median_tokens`；median/min **只用有效样本**；
  - `per_case[id]`: 每个 prompt 的 `category/n/ok/errors/invalid/used/median/min/max/mean/
    tokens/tok_s/wall_s/finish_reasons`；
  - `summary`: `n/ok/errors/invalid/used/valid/median/min/max/mean`、`per_category`、`per_case`、
    `overall`、`worst_category`（median 最低的必测类）、`fastest_category`、`spread`、
    `excluded_runs`、`invalid_reasons`；`meta` 含 `warmup`、`engine_log`、`validity`、`git_commit`、
    `git_dirty`、`argv/command`、`max_tokens`、`temperature`、`cases_file` 等。
  无效样本不进 median/min，但 `errors`/`invalid` 与原因必须列出；`rate_method=="wall-fallback"`
  不算有效样本（见 §2.6）。
- 报告（`docs/benchmarks.md` 新 §）至少给这张表：

  | 类别 | n | ok | errors/invalid | median tok/s | min tok/s | length 截断 | 对比上版 |
  |---|---:|---:|---:|---:|---:|---:|---|
  | predictable | | | | | | | |
  | general | | | | | | | |
  | complex_code | | | | | | | |
  | long_context（可选，未测写「未测」） | | | | | | | |

- **对外 headline 只能用最慢一类的数字**（`worst_category` 的 median），且必须带类别名、n、min；
  例：`complex_code 中位 31 tok/s（该类最差单次 27，n=9，最慢类）`。
  **或**给上面这样的分场景表。不能只挑最快类、不能取各类平均/最高、不能把单次峰值当 headline、
  不能只写「82–88 / 80+」不写来自哪类 prompt。
- 没有完整套件结果（任一必测类缺失 / 有效样本不足 / invalid>0 / 质量门没过）→ 不给单一 tok/s
  headline、不称「推荐配置」。
- 跨机数字按 AGENTS §3.1：他机自报（含用户转述的 3080「80+ / 120+ / 30+」）只能写「外部自报、
  未复现」，**不能进推荐配置/机型表实测列**；§33 的 3080 Laptop 日志 decode 128.45 一类是
  引擎日志口径、2 题×2 次、非本套件，也不是多类验收。
- 外部口径：m400 的 81.35 / 82.85 / 84.91 / 85.87 只能标「`general` 的英文短写作子集、引擎稳态校准」，
  §39 的 92.58 只能标「warm sea 单 prompt 分布尾部」；都不能写成通用速度。

## 4. 硬性验收门槛（可执行 pass/fail checklist）

**质量门（任何默认/推荐配置变更都要过；输出相关的模型/量化/有损旋钮必过）：**

- [ ] **Q1 28 题 = 28/28**（既有口径，当前基线 28/28；`kvmem/bench/bench2-8083-effort.mjs`）。
- [ ] **Q2 bench_v2 不明显掉分**：与上版**同口径**比（当前唯一完整基线 = `--thinking off`：
  **64/100 = 64.0%**，macro 63.5%，hard 27/55，`meta.complete=true`、`summary.errors=0`）：
  **micro 掉 ≤1 题**（即 ≥63/100）**且 macro 掉 ≤1.0 pt**；`errors>0`/不完整的结果不是最终分
  （`--resume` 补齐）。想用 thinking-on 口径，必须先有同口径完整基线（BENCH-V2 §6：尚未测）。
  更大的下降不能拿「噪声」解释；本题库抽样噪声按 BENCH-V2 §7 只认 ±1 题。
- [ ] Q3 不得新增 judge error / 超时 / OOM（题面、判分、`temperature:0` 同口径）。
- [ ] **Q4 qwen-local-eval 能力/格式门**：`verify.py` → `bench.py`（35 请求）+ `xhigh.py`
  （16 请求），none/low/xhigh 三档全跑完；报每档严格通过/格式不符/结论错误 + 单题耗时中位数；
  **API errors=0**；三档严格通过不降、结论错误不升（相对上版**本机**基线；首次=建立基线）。
  详见 §4.1。**它测质量/格式/工具调用/视觉，不测速度**。

**速度门（同机、同协议、同题面、同参数，对比上版验收基线）：**

- [ ] **S1 完整**：3 个必测类各 ≥2 prompt、每 prompt ≥1 个有效样本；invalid=0；每类都有 median/min
  和 `finish_reasons` 计数。
- [ ] **S2 不慢 >3%**：对每个必测类，候选 `median ≥ 0.97 × 上版基线同类 median`，**且**
  候选 `min ≥ 0.97 × 上版基线同类 min`（最差一次也不能慢超过 3%）。
  第一次跑多类套件 = 建立基线（不算「通过」；之后每版都相对它比）。没有上版同类基线就只写
  「建立基线」，不写「更快/达标」。
- [ ] **S3 headline**：对外单一数字 = 最慢类 median，带类别名/n/min（见 §3）。
- [ ] **S4 「80+」与 complex_code 护栏**：
  - 只有**所有必测类**的 median 都 ≥80，才允许写「80+ tok/s」，且仍须写「最慢类 <类别> 中位 X」；
    最慢类 median <80 → 禁止写任何「80+ tok/s」。
  - **`complex_code` median < 30 tok/s → 不得宣称「通用 80+」「日常 80+」**；必须写
    `complex_code` 的真实数字（外部 3080 反馈的复杂代码就是 30+ 档）。
- [ ] **S5 有效性**：必须带 `--engine-log <引擎日志>`；`summary.valid==true`、退出码 0、
  errors=0、invalid=0、无 `wall-fallback`；`rejected>0` / invalid / fallback 警告的样本一律
  不计入且本轮 FAIL；invalid_reasons 有记录；修复后整轮重测（§2.6）。
- [ ] **S6 long_context（可选，只在宣称时必测）**：decode 同 S2（不慢 >3%），prefill/TTFT 单列，
  不混进 tok/s；未测写「未测」，不得宣称长上下文速度/能力。
- [ ] **S7 上库可复现**（AGENTS §3.1）：库内有启动脚本/配置，列全模型/量化/drafter/expert profile/
  env 与来源（/sha256），机器写死，命令+端口+题面版本+原始 JSON 路径齐全；达不到只能写
  「他机报告/未复现」，**不能进推荐配置或机型表实测列**。
- [ ] **S8 推荐配置**：只有 Q1+Q2+Q4+S1+S2+S5+S7 全过（且无缺类）才能写「推荐配置」；incomplete
  一律不能。
- [ ] （校准，不计入门槛）可另跑 warm m400 作为引擎稳态参考；它不能替代以上任何一条。

### 4.1 qwen-local-eval 能力/格式质量门（2026-12-20 新增）

- **是什么**：用户提供的公开本地评测 `qwen-local-eval`（解压位置
  `D:\HarnessWork\_qwen_local_eval\qwen-local-eval`，库外；含 README.md / bench.py / verify.py /
  viewer.py / xhigh.py / sample/*.json）。16 道自编题 × 3 档思考设置（none/low/xhigh）+ 三轮台账
  检索（多轮1–3）。它测**能力/格式/工具调用/视觉**，**不测速度**：不能替代 §2 的多类测速，
  不出 tok/s，`seconds` 不进速度门。
- **必须跑**（质量门，不是可选）：
  1. `python verify.py` → 必须输出 `Reference checks passed.`（独立校验数学/组合参考答案）。
  2. 被测配置在 `http://127.0.0.1:8111` 提供兼容服务（脚本写死 8111）；脚本读取 `/v1/models`
     的**第一个**模型并用它发请求；服务必须支持 `reasoning_effort`、图像、函数调用；
     `xhigh.py` 还要求第一个模型的 `supported_reasoning_efforts` 含 `xhigh`。环境：Python 3.12 +
     Pillow；`viewer.py` 需要 Tk（只读预览，不参与判分）。
  3. `python bench.py` → `results.json`：16 题 × none + 16 题 × low + 三轮台账检索 = **35 个请求**；
     `python xhigh.py` → `xhigh.json`：16 题 × xhigh（不覆盖 bench 结果）。三档合计 **51 个请求**。
     顺序按 README：先 none 再 low，xhigh 另跑。
  4. 原始 `results.json` / `xhigh.json` 原样落盘到 `docs/data/qwen-local-eval-<机器>-results.json`；
     2060 基线路径为 `docs/data/qwen-local-eval-2060-results.json`（acceptance-bench 产出）。
     报告写清命令、端口、`/v1/models` 第一个模型 id、配置、git commit、机器（GPU/显存/RAM/OS）、日期。
- **参数/口径**（套件自带，不要改）：`temperature=0`、`seed=42`、`max_tokens=2048`、`stream=true`；
  每题每档只跑 1 次；`seconds` 是单题墙钟耗时（含本地排队/生成），报告取各档 16 题的中位数。
- **判分**：严格通过 = 去掉首尾空白后文本完全相等；JSON 按解析后的内容比对；工具调用按
  「一次调用的 name+args」比对。`bench.py` 自动判每条 `ok` / `bad` / `errors`；**「格式不符」要按
  README 人工复核**：最终结论正确但多了说明/间隔/公式/Markdown 等（接受额外说明；只评最终结果，
  不评推理步骤）；其余 bad = **结论错误**。三轮台账检索（`name`=多轮1/2/3，`mode`=none）单列：
  参考轮第 1 轮因多一个句号严格不通过、第 2/3 轮答案 525/222 正确（窗口累计 13/35 含台账 2 次）。
  `无法判定（600 字截断）` 单列、不猜，不算格式不符也不算结论错误（`results.json` 只保存正文前
  600 字；严格不通过照算）。
- **必报表**（每档一行；`errors` 必须 0；每档 16 题 = 严格通过 + 格式不符 + 结论错误 + 无法判定）：

  | 档位 | 严格通过 | 格式不符（人工复核） | 结论错误 | 无法判定（600 字截断） | API errors | 单题耗时中位数 s |
  |---|---:|---:|---:|---:|---:|---:|
  | none | /16 | | | | | |
  | low | /16 | | | | | |
  | xhigh | /16 | | | | | |
  | 多轮台账（none，单独） | /3 | | | | | |

- **通过条件**：
  - `verify.py` 通过；`bench.py` + `xhigh.py` 三档都跑完；**任何一条 `result=="errors"`
    （HTTP/流错误/超时/缺 finish_reason）→ FAIL**；error 不得混进「结论错误」，也不计入 16 题
    通过率，修好后重跑。
  - **首次跑 = 建立本机基线**；之后每次验收与**本机上一版同档**比：三档 `严格通过` 不得下降、
    `结论错误` 不得上升（`格式不符`、`无法判定` 必须报；`格式不符` = 16 − 严格通过 − 结论错误 −
    无法判定）；上版为 0 的项必须保持 0。没有上版本机基线时只写「建立基线」，不写「达标/更好」。
  - 这是质量门 Q4：不过 → 整体验收 FAIL，不能称「推荐配置」。A/B 必须同机、同题、同档、同参数、
    同模型 id。
  - 先跑质量门（28 题 / bench_v2 / qwen-local-eval），再跑速度套件；qwen-local-eval 的台账检索会
    留下长上下文/缓存状态，之后测速必须先重新整轮 warm（必要时重启实例）。
- **2060 实测（2026-12-20 22:50–22:53，PolyStrata 8083，abliterated UD-IQ4_XS，max_tokens 2048 / temp 0 / seed 42）**：

  | 档位 | 严格通过 | 格式不符 | 结论错误 | 无法判定 | 单题中位 s | API errors |
  |---|---:|---:|---:|---:|---:|---:|
  | none | 3/16 | 9 | 2 | 2 | 1.211 | 0 |
  | low | 11/16 | 4 | 1 | 0 | 1.790 | 0 |
  | xhigh | 8/16 | 8 | 0 | 0 | 2.500 | 0 |
  | 多轮台账（none）| 2/3 | 1（「收到。」多句号）| 0 | 0 | — | 0 |

  - API errors = 0；视觉、工具调用三档全通过；无 max_tokens 截断（2048 未触顶）；每档 finish = 15×stop + 1×tool_calls。
  - 数据：`docs/data/qwen-local-eval-2060-results.json`、`...-xhigh.json`、`...-notes.json`（逐题人工分类/耗时）。
  - none 的「无法判定」2 题（计数、代码阅读）是 `results.json` 只存前 600 字、结论在 600 字之后 → 严格口径 fail，不计入结论错误。
  - 这是**本机基线**（首次跑，不写「达标」）；以后同机同档对比：严格通过不降、结论错误不升。
  - 参考：套件 README 的 RTX 3060 Laptop 6 GiB / PolyStrata poly.15 sample：none 3/16、low 8/16、xhigh 5/16（中位 0.86/1.77/2.34 s）——**外部参考，不能当本机 pass 线**（权重/机器不同：本机 abliterated）。
  - 注：temperature=0/seed=42 也不是逐字确定（第一次尝试 none/信息不足 带说明 → bad；复跑输出恰好纯文本 → pass）；一次结果只当基线。

### 4.2 当前 2060 多类速度基线（2026-12-20，repeat 1 @ max_tokens 400）

`docs/data/acceptance-2060-baseline.json` 是第一份多类基线（**只算建立基线，不算通过**）：
2060 6 GB、`qwen4-35b-a3b-abliterated-ud-iq4_xs`、整轮 warm 1 轮（8/8 ok）、`--engine-log` 已带
（9 行扫描 / 0 suspicious）、`summary.valid=true`、errors=0、invalid=0、git 8b78271 + dirty
（当时未提交）。`--repeat 1`、`max_tokens=400`、`temperature=0.4`、单流串行、8 题：

| 类别 | n | median tok/s | min tok/s | max | 中位 tokens | finish_reason |
|---|---:|---:|---:|---:|---:|---|
| predictable | 3 | 104.71 | 83.54 | 106.43 | 399 | length ×3 |
| general | 2 | 78.63 | 71.51 | 85.74 | 399.5 | length ×2 |
| complex_code | 3 | 90.46 | 78.92 | 92.92 | 400 | length ×3 |

- `worst_category = general`（78.63）；按 §4 S4，最慢类 <80 → **此基线下不得写「80+ tok/s」**。
- **异常/局限（必须写明）**：8 条全部 `finish_reason=="length"`（400 token 到 cap）；5/8 条的
  `content_chunks=0`（整段还在 `reasoning_content`），其余也只有 6–34 个 content chunk。
  所以这份基线测的是「400 token 上限内、含 reasoning 的原始解码速度」，**不是完整答案速度**，
  也不能说明 complex_code 真的比 general 快（90.46 > 78.63 只是这 8 条截断样本的结果）。
  `--repeat 1` 每类只有 2–3 个样本，噪声大。
- 后续验收证据建议 `--repeat 3`；要测完整答案，另跑 `--max-tokens 1200–2000` 一组并单列，
  不与 400 基线混比；不要改写这份 400 基线。

#### 4.2.1 正式多类基线：repeat 3 @ max_tokens 1200（2026-12-20 23:03）

`docs/data/acceptance-2060-repeat3-max1200.json`：valid=true、invalid=0、errors=0、warm 1 整轮、24 runs、runtime 367.3 s、`--engine-log` 带。

| 类别 | n | median tok/s | min | max |
|---|---:|---:|---:|---:|
| predictable | 9 | 101.65 | 78.60 | 112.19 |
| general | 6 | 81.72 | 78.97 | 87.23 |
| complex_code | 9 | 88.40 | 81.03 | 97.55 |

- worst_category = **general 81.72**（overall 85.69）→ headline 只能报 81.72。
- finish：stop 15 / length 9；**complex_code 9 条仍全是 `length`**（1200 token 还没写完），但 24 条都输出了 content（不是 400 那次的纯 reasoning）。
- **「复杂代码 30+」在 2060 上没复现**：complex_code median 88.40。
- （可选）max_tokens 2000 repeat1 未跑（被打断）。

#### 4.2.2 reasoning_effort=low 的 A/B（repeat 1 @ max_tokens 400，2026-12-20 23:05）

`docs/data/acceptance-2060-effort-low.json`（`reasoning_effort_sent: true`，其余同 4.2 基线）：

| 类别 | baseline（不传字段）| low | Δ |
|---|---:|---:|---:|
| predictable | 104.71 | 110.99 | +6.28 |
| general | 78.63 | 71.77 | −6.86 |
| complex_code | 90.46 | 84.36 | −6.10 |

worst = general 71.77（vs 78.63）→ **low 思考档不提速，反而更慢**；8 条只有 2 条出了 content（同基线 3/8，没缩短 reasoning）。质量门里 low 最好（11/16）→ **质量用 low，但不能拿它当提速项**。

## 5. 与 AGENTS.md §3 / §3.1 的关系

- **§3 实测数字纪律继续有效**：只写本机实测、写清命令/端口/配置/数据路径、失败也写、未验证的
  说法注明「外部自报」、生产默认配置要过质量门。本文是在 §3 之上**加严**验收口径，不放松任何一条。
- **§3.1 上库可复现性继续有效**：README/机型表/「推荐配置」的数字必须有库内脚本+完整文件+
  写死机器+测法；本题库 `tools/acceptance.mjs` / `tools/acceptance_cases.json` / 原始 JSON
  就是验收证据的库内载体。
- **m400 的定位**：`tools/m400.mjs` 是**引擎 warm 稳态校准 / 快速回归**（3 个英文短写作 prompt，
  属 `general` 的最轻子集）；它只回答「引擎有没有明显变慢」，**不是验收全部**。m400 单独
  不能作为验收证据，不能用来支撑「推荐配置」，其「82–88 / 80+」不能当通用速度 headline。
  写 m400 数字时标「校准（非验收）」。
- **§3.2（新增）**：把本文件的硬规则压缩成 AGENTS 里的短条款；冲突时以本文更严格者为准。

## 6. 发布前 checklist（照抄）

- [ ] 变更已写明；git commit、机器（GPU/显存/RAM/OS）、配置、模型/量化/drafter 写死（§3.1）
- [ ] 28 题 28/28；bench_v2 同口径 micro 掉 ≤1 题且 macro 掉 ≤1.0 pt、complete=true/errors=0
- [ ] qwen-local-eval：`verify.py` 过 → `bench.py`（35 请求）+ `xhigh.py`（16 请求）三档全跑完；
      报 none/low/xhigh 的严格通过/格式不符/结论错误/无法判定 + 单题耗时中位数；API errors=0；
      三档严格通过不降、结论错误不升（首次 = 建立本机基线）；它不测速度（§4.1）
- [ ] 已整轮 warm 并丢弃（默认 `--warmup-rounds 1`，`meta.warmup.ok == n`）；单流串行、顺序/题面/采样/max_tokens 与基线一致
- [ ] 跑 `node tools/acceptance.mjs --port 8083 --repeat 3 --label <label> --engine-log <引擎日志路径> --out docs/data/acceptance-<label>.json`
      （最低 `--repeat 1`；默认 400 / temperature 0.4 / 8 题；不带 `--engine-log` 不算验收）
- [ ] `summary.valid==true`、退出码 0、errors=0、invalid=0；`meta.validity.scope` 为
      `client-side + engine-log text scan`；rejected / invalid / overcommit / remap / fallback / warn 命中
      → 该 run 不计入且整轮 FAIL 重测
- [ ] 报告有 per-category median+min、per-case、n/ok/errors、length 计数；无效样本原因已列
- [ ] 每类 median 与 min 相对上版同类基线慢 ≤3%（首次 = 建立基线，不称通过）
- [ ] headline = 最慢类 median（带类别名/n/min）；`complex_code` <30 → 不写「通用 80+」；
      最慢类 <80 → 不写「80+」；长上下文未测就写「未测」
- [ ] 缺类 / 样本不足 / invalid>0 / 质量门没过 → 不写「推荐配置」
- [ ] 原始 JSON 在 `docs/data/`，`docs/benchmarks.md` 新 § 有表；测完恢复 8083 + preflight 15/15
