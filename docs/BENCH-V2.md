# BENCH-V2：100 题升级评测（设计、来源、口径、基线）

> 位置：`tools/bench_v2.mjs`（runner）· `tools/bench_v2_cases.jsonl`（100 题快照）·
> `tools/bench_v2_prepare.py`（重新生成/验证）· `tools/bench_v2_ifeval_check.py`（IFEval strict 判分）·
> `tools/bench_v2_sources/`（小型公开数据快照）
>
> 2026-12-20 编写。旧 28 题/89 题之外的**新质量门口径**：100 题、5 类、55 道 hard、
> 外源题来自 AIME 2024/2025、GPQA Diamond、MMLU-Pro、CMMLU、HumanEval、IFEval，
> 自写逻辑/代码题全部用程序核验。

## 0. 一句话

旧 28 题基线已经 **28/28 到顶**，再测只区分「掉没掉 IQ」；旧 89 题 66/89 = 74.2%，
但组成里有 GSM8K 20 题这种对思考模型偏基础的题，且 IFEval 用的是 loose。
`bench_v2` 把题量、覆盖面、难度都往上抬：**100 题**（数学 20 / 逻辑 15 / 代码 20 / 知识 25 / 指令 20），
其中 **55 题标为 hard**（AIME 12 + GPQA Diamond 12 + MMLU-Pro 16 + 自写逻辑 15）。
全自动判分、可复现（seed 固定、题面快照随仓库、sha256 记录在结果里），
用于本机 8083 的快速回归，不冒充 Agentic387 的 798 全量榜。

## 1. 旧 → 新

| | 旧 28（`kvmem/bench/bench2-8083-effort.mjs`） | 旧 89（`tools/mixed89_eval.py`） | **新 bench_v2（100 题）** |
|---|---|---|---|
| 数量 | 28 | 89 | **100** |
| 类别 | 数学 9 / 逻辑 4 / 代码 6 / 知识 6 / 指令 3 | MMLU-Pro 20、CMMLU 20、GSM8K 20、HumanEval 10、IFEval 19 | **数学 20 / 逻辑 15 / 代码 20 / 知识 25 / 指令 20** |
| 题目来源 | 全手写、短题、单步算术/常识 | 全部公开数据集抽题 | **公开数据 + 自写验证题**（见 §2） |
| 难度 | 低；基线 28/28 | 偏基础（GSM8K 17/20；MMLU-Pro 9/20、CMMLU 14/20） | **hard 55%**：AIME + GPQA Diamond + MMLU-Pro + 多步逻辑；`hard` 子集单独汇报 |
| 判分 | 正则精确匹配；思考 on；max_tokens 400 | 规则提取；**thinking off**；IFEval 用 `loose` | 规则提取 / 子进程真跑 / 官方 **IFEval strict**；默认 thinking on；`--thinking off` 可复刻旧口径 |
| 基线 | 28/28（已到顶） | 66/89 = 74.2% | **64/100 = 64.0%**（thinking off；macro 63.5%；见 §6） |

28 题仍保留为**冒烟/速度回归**（尤其是 effort、量化、cache 开关的快速质量门），
89 题作为与旧记录连续的趋势线；新改动主看 bench_v2。

## 2. 题目构成与来源（100 题）

抽样 seed = `20261220`（`bench_v2_prepare.py --seed`）。
**排除**了 `mixed89.json` 里已抽过的全部题（按原题面子串/IFEval 精确 prompt 比对），
与旧 28 题没有重复；100 题内 prompt 无重复（脚本核对）。快照 sha256 随 `--dry-run` / 结果 `meta.cases_sha256`。

| 类别 | 题数 | 来源与构成 | 判分 | hard |
|---|---:|---|---|---:|
| 数学 math | 20 | **AIME 2024 6 题 + AIME 2025 6 题**（`\boxed{整数}`，官方答案 0–999）；**MMLU-Pro `math` 8 题**（10 选项） | 整数：`\boxed{}`/最后一个整数；MC：字母 | 20 |
| 逻辑 logic | 15 | **自写**：骑士/无赖身份与计数、楼层/座次排序、任务排序计数、网格路径、狼羊菜过河、100 句真假话、圆桌相邻计数、错贴标签盒、两位数、6 对夫妇握手（答案 5）、5 人一假话者、小偷与唯一真话、8 枚重币最少称量 | int / labels / text / 单字母 MC | 15 |
| 代码 code | 20 | **HumanEval 14 题**（新的 14 道，官方 `test` 真跑）；**自写 Python 输出题 6 题**（晚绑定闭包、可变默认参数、负数整除取模、幂右结合、排序稳定性、切片拷贝与 `is`） | HumanEval：抽代码 → 写临时 `.py` → 加官方 `test` + `check(entry)` → 20s 超时、看 exit 0；trace：归一化 stdout 与实测输出比较 | 0 |
| 知识 knowledge | 25 | **GPQA Diamond 12 题**（物理/化学/生物各 4，4 选项）；**MMLU-Pro 非数学 8 题**（physics/chemistry/biology/law/economics/engineering/history/computer science 各 1）；**CMMLU 5 题**（chinese_history / chinese_literature / high_school_physics / college_medicine / world_history） | MC 字母 | 20（GPQA+MMLU-Pro；CMMLU 5 不算 hard） |
| 指令 instruction | 20 | **IFEval 20 题**，从「至少 2 条指令」的题里抽（排除 mixed89 的 19 题） | 官方**严格** `test_instruction_following_strict`，全部指令满足才算对；detail 是每位 0/1 | 0 |
| **合计** | **100** | | | **55** |

说明：

- **MMLU-Pro 选项数不是恒为 10**：官方 test 里有 3–10 个选项的题；本次抽样里有 1 道 8 选项（law）
  和 1 道 4 选项（economics），其余 10 选项。题面只展示实际选项，判分也按该题实际字母集合。
  `bench_v2_prepare.py` 校验 `answer == chr(65+answer_index)` 且在可选字母内。
- **GPQA** 用的是 198 题 Diamond 的 4 选项重排版（`hendrydong/gpqa_diamond_mc`）；
  prompt 去掉了原来的 `Please write your final answer in the form of \boxed{...}` 尾巴，
  统一追加 `Reply with ONLY the letter ...`。答案字母来自该数据集的 `\boxed{X}`。
- **AIME**：2024 的答案在 `solution` 的 `\boxed{...}` 里，2025 是整数 `answer`；均校验 0≤N≤999。
- **自写逻辑 15 题全部在 `bench_v2_prepare.py` 里断言验证**：骑士题枚举 2^n 个身份；
  排序题枚举 5!=120 种排列（答案唯一才收）；任务排序/网格路径/过河分别用枚举/DP/BFS；
  握手题对 n=3 穷举 4096 个图验证「妻子握手数 = n−1」，n=6 用归纳；
  其余在脚本里有显式说明（如 8 币：3^1<8≤3^2 且给出 3v3→1v1 的构造）。
- **自写 Python 输出 6 题**：`bench_v2_prepare.py` 用当前解释器实际运行每段代码，
  把 stdout 作为答案；runner 的 selftest 再用黄金输出来测提取器。
- **外源题的答案核实**：以官方答案键为准并做格式/一致性断言
  （AIME 官方键、GPQA `\boxed` 字母、MMLU-Pro `answer == chr(65+answer_index)`、
  CMMLU `Answer ∈ A-D`）；HumanEval 官方 `canonical_solution` 在 selftest 里真跑通过。
  **没有**对 35 道外源 MC 的知识答案做人工逐题重解——MMLU-Pro 的官方键本身有已知噪声，
  解读分数时不要把 1 题差异看得太重。
- hard = AIME + GPQA Diamond + MMLU-Pro（数学和非数学 16 题）+ 自写逻辑，共 55；
  其余 45 为 CMMLU / HumanEval / Python 输出 / IFEval。hard 只是粗分类，不是难度校准后的权重。

## 3. 运行方法

默认打本机 8083 的 OpenAI 兼容 `/v1/chat/completions`（非流式）。

```powershell
$node = 'C:\Users\huoys\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'

# 完整 100 题（默认 thinking on）——质量门口径
& $node D:\HarnessWork\dafeiyu-engine\tools\bench_v2.mjs --port 8083 `
  --label v2-on --out D:\HarnessWork\dafeiyu-engine\docs\bench-v2-on.json

# 和 mixed89 同口径的快跑（thinking off）；本次中断的基线就是这个口径
& $node D:\HarnessWork\dafeiyu-engine\tools\bench_v2.mjs --port 8083 --thinking off `
  --label baseline-8083-off --out D:\HarnessWork\dafeiyu-engine\docs\docs/data/bench-v2-baseline-8083-off.json

# 被打断后续跑：只重跑 error 行，已答（对/错都算）跳过；结果文件原地更新
& $node ...\tools\bench_v2.mjs --port 8083 --thinking off `
  --label baseline-8083-off --out ...\docs\docs/data/bench-v2-baseline-8083-off.json --resume

# 冒烟/检查（不发请求）
& $node ...\tools\bench_v2.mjs --dry-run
& $node ...\tools\bench_v2.mjs --selftest           # 84 项：规则抽取、14 道 HumanEval canonical_solution、IFEval helper、3 个反例
& $node ...\tools\bench_v2.mjs --only logic --limit 5   # --only 支持逗号分隔 cat；--ids v2-logic-01,...
```

常用选项：`--thinking on|off`（[off,0,false] 以外都算 on；不要用 `--thinking high`，那是 on 不是 effort）、
`--effort high`（会放进请求体 `reasoning_effort`，和旧 28 的 `--effort` 一样）、
`--max-tokens N`（覆盖每题默认上限）、`--timeout ms`（默认 600000，单题）、
`--cases FILE`、`--base URL`、`--resume`、`--only`、`--ids`、`--limit`、`--dry-run`、`--selftest`、
`--python` / `BENCH_V2_PYTHON`、`--evaldata`、`--pyarrow`、`--nltk-data` / `BENCH_V2_NLTK_DATA`、`--model`。

**python 依赖**：runner 需要 python 跑 HumanEval 和 IFEval。默认优先
`D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe`（3.12；`_pyarrow` 里的
regex 扩展是 cp312，系统 python 3.10 不能直接搭 `_pyarrow`）。IFEval helper 用环境变量
`PYTHONPATH = D:\HarnessWork\_pyarrow; D:\HarnessWork\_upstream\evaldata` 调起
`instruction_following_eval`（原 mixed89 就用这个包，只是 v2 改为 strict）。
**IFEval 的 `length_constraints:number_sentences` 还需要 NLTK `punkt_tab`**：
2026-12-20 从 nltk_data gh-pages 把 `punkt_tab.zip`（4.3 MB）解到了
`D:\HarnessWork\_upstream\evaldata\nltk_data\tokenizers\punkt_tab`，runner 默认把它设为
子进程的 `NLTK_DATA`。没有这个数据时，带 number_sentences 的 IFEval 会返回
`LookupError`（judge error，不是模型答错）；换机器要补下载或传 `--nltk-data`。
可另行传 `--python` / `--evaldata` / `--pyarrow` / `--nltk-data`。没装 python 时规则题仍可跑，但 code/instruction 会判错。

**重生成题面**（一般不用；快照已提交）：

```powershell
$env:PYTHONPATH = 'D:\HarnessWork\_pyarrow'
& 'D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe' `
  D:\HarnessWork\dafeiyu-engine\tools\bench_v2_prepare.py
# 读 evaldata（默认 D:\HarnessWork\_upstream\evaldata）+ 本目录 bench_v2_sources/*；
# 最终重新写 tools/bench_v2_cases.jsonl 并打印 sources hash。
```

## 4. 评分口径

- **主分（micro）**：`total.correct / total.answered`，`total.pct`。
  完整跑就是 `n/100`。**`total` 把 HTTP/网络 error 行也当 0 分**（失败即错，和旧 28 / mixed89 一致）。
- **macro**：5 个类别准确率的等权平均（`macro_pct`），对应 Agentic387 三类等权的习惯；
  类别题数不等时（25 vs 15）micro 与 macro 会不同，两个都写出来。
- **hard 子集**：`hard.correct / hard.answered`（55 题）单独作为「难题能力」参考。
- **被中断时**：看 `summary.answered_only` / `macro_pct_answered_only` / `hard_answered_only` 和
  `by_cat[*].pct_answered`（只统计无 error 行）。`errors > 0` 的结果不是最终分；
  用 `--resume` 续跑补齐。console 在 errors>0 时会打一行 `-- INTERRUPTED? ...` 提醒。
- **单题判分**：
  - `mc`：先找 `\boxed{X}`，再找 `Answer/answer/选项/答案/option ... X`，再整条单字母；
    最后才在该行/全文取最后一个独立的合法字母；只接受该题 `options` 内的字母。返回该字母，严格等于 gold。
  - `int`：优先 `\boxed{...}`（取里面第一个整数）；再找含 final answer/答案 的整行最后一个整数；
    否则最后行/全文最后一个整数。需要精确等于 gold（都是整数，无容差问题）。
  - `text`：从「最后一个非空行」只保留该题 alphabet 内字符，做 `endsWith(gold)`；再退到全文。用于排序题。
  - `labels`：在最后非空行里找 labels（骑士/无赖）出现序列，末尾 N 个等于 gold；再退到全文。
  - `trace`：去掉代码围栏/反引号，统一引号；空白折叠、去标点两侧空格、小写；
    未取 / 全文 与**实际运行得到的 stdout**归一化后相等或 endsWith。按文本判分，不执行模型给的代码。
  - `code`：取回答里的 `python` 代码块（优先含 `def` 的）；没有 `def <entry_point>` 就把原
    stub + 回答拼起来。写临时 `.py`，追加官方 `test` 代码和 `check(<entry_point>)`，
    用 python 子进程跑，**20s 超时**，`returncode==0` 才算对。HumanEval 官方 test 跑真的函数。
  - `ifeval`：把 prompt/instruction_id_list/kwargs 和原样 `content` 交给官方
    `evaluation_lib.test_instruction_following_strict`，`follow_all_instructions == true` 才对；
    detail 是每条指令 0/1 的串 + 指令 id。**与 mixed89 的 loose 不同**，通常会更低。
  - 空 content、`finish_reason=='length'` 截断：截断只在 row 里标 `truncated=true`，
    但 content 里能提取出答案仍可能对；提取不到就错。**截断不剔除分母**。
- 请求：`temperature:0`、`stream:false`、`chat_template_kwargs:{enable_thinking:thinking}`；
  默认每题的 `max_tokens` 存在题面 JSONL 里：
  AIME 2560 / GPQA 1536 / MMLU-Pro 1024 / CMMLU 512 / 逻辑 1024 / trace 256 / HumanEval 1024 / IFEval 1024；
  `--max-tokens N` 统一覆盖。不传 top_p/top_k/seed。
- 产出 JSON：`meta {label, base, model, at, thinking, effort, cases_sha256, selected, complete, ...}`、
  `summary {total, answered_only, macro_pct, by_cat, hard, ...}`、`rows[{id,cat,src,hard,kind,ok,got,
  wall_s,prompt_tokens,completion_tokens,gen_tps,finish_reason,truncated,text_preview,error?}]`。
  **每做完一题就把整个 JSON 落盘（`complete:false`）**，全部行都没有 error 才写 `complete:true`
  （有 error 的 partial 文件保持 false）；所以中断不丢。`--resume` 只复用「非 error」的旧行
  （错题也保留，不重跑）；`elapsed_s` 会累计上次的耗时。
- `--dry-run` 不打网络；`--selftest` 目前 84 项全过：规则类 gold 回放 66 + 14 道 HumanEval
  `canonical_solution` 超时/失败路径 + IFEval helper 冒烟 1 + 3 个反例。runner 本身用
  mock server 跑通过 math/logic/code/knowledge 共 80 题，全部 100% —— 证明判分管线没问题，不是模型分数。

## 5. 与旧 28 / 89 的关系

- **不是旧题的加长版，也不是 28 或 89 的超集**：题目独立抽取（并与 mixed89 去重）、判分协议不同。
  不要把 28 的 28/28、89 的 66/89 与 v2 的分数相加/直接换算。
- **28 题**继续做快检：每题短、max_tokens=400、基线 28/28 已无区分度；它仍是「任何引擎/配置
  不能明显掉 IQ」的第一道门（尤其 cache-bias 这类有损路由）。v2 的 `--selftest` 和 `preflight`
  不应影响 28 的口径。
- **89 题**是旧记录（`docs/data/mixed89-result-20261218.json`：MMLU-Pro 9/20、CMMLU 14/20、GSM8K 17/20、
  HumanEval 9/10、IFEval 17/19 = 66/89 = 74.2%）的连续基线；它 thinking off、IFEval loose、
  含 20 道 GSM8K。v2 同样 thinking off 时更硬，分数大概率明显低于 74.2%，这是设计目的；两者都保留。
- 建议质量门顺序：**28 题冒烟（~1 分钟）→ bench_v2（100 题）→ 89 题（需要与旧线对齐时）**。
  任何有损旋钮（cache-bias / prefill-cache-bias / tail-skip / dense-requant 之类）必须 28 题
  不掉 + v2 不掉/上升，再谈算力收益。
- Agentic387 那 798 题 = GPQA 198 + MMLU 500 + LCB 100（README；xhigh、102.4K context、94K
  gen cap、`grade_v2` judge）。它 / 公开跑分不是 v2 的对照物；v2 是**本机便宜、可复现**的
  内部回归，不用于对外宣称「追上/超过 Agentic387」。

## 6. 当前基线（2026-12-20，thinking off，100 题完整）

**8083 口径**：native PolyStrata v0.2.20-poly.15 IQ4_XS、`--thinking off`（不是默认；为了
和 mixed89 同口径）、每题默认 max_tokens、`temperature 0`、非流式。
`docs/data/bench-v2-baseline-8083-off.json` 现在是 **100/100 完整结果：`meta.complete=true`、
`summary.errors=0`**。

**过程**：03:27 开始；03:32:13 night-tuner 为 Strata 测试暂停 8083（写 `.paused`，不是 crash），
当时 41/100 已答、后 59 个 `fetch failed`；05:08 8083 loaded 后 `--resume` 补完（41 → 100，
累计 elapsed_s 465.7）。补完后发现 2 条 IFEval（v2-if-11、v2-if-14）的
`number_sentences` 判分因本机缺 NLTK `punkt_tab` 抛 LookupError（judge error，不是模型答错）；
装好 `punkt_tab` 并让 runner 设 `NLTK_DATA` 后，只删掉这 2 行、重答该 2 题（其余 98 题原样）：
v2-if-11 仍 FAIL（101），v2-if-14 PASS（11）。下面的 64/100 是修正后的最终值
（中间态 63/100 作废；输入/输出/设置除这 2 条重答外未变）。

| 类别 | n | 对 | 准确率 |
|---|---:|---:|---:|
| 数学 math | 20 | 8 | 40.0% |
| 逻辑 logic | 15 | 8 | 53.3% |
| 代码 code | 20 | 18 | 90.0% |
| 知识 knowledge | 25 | 16 | 64.0% |
| 指令 instruction | 20 | 14 | 70.0% |
| **合计** | **100** | **64** | **64.0%** |

- **总 micro = 64/100 = 64.0%**；**macro = (40.0+53.3+90.0+64.0+70.0)/5 = 63.5%**；
  **hard = 27/55 = 49.1%**；`answered_only` 同 64/100（errors=0）。
- **7 题 `finish_reason=length` 截断**（按错计）：v2-math-aime24-01、v2-math-aime24-05、
  v2-math-aime25-02、v2-math-mp-01、v2-logic-12、v2-if-05、v2-if-16。
- 完整 100 题累计 **elapsed 465.7 s**（含中断前 259 s）、completion **38,413 tokens**（avg 384.1）、
  genTps 均值 92.24。`enable_thinking:false` 不保证回答短：AIME 等难题仍输出很长
  （有的 1024–2560 tokens 截断），所以 100 题全量按 10–20 分钟预算。
- **尚未测**：默认 `--thinking on`（质量门口径）的全量 100 题；可用 `--effort high`
  （请求里的 `reasoning_effort`，不是 `--thinking high`）。记录时务必写清 `thinking`/`effort`/`max_tokens`。

## 7. 已知限制

- 100 题是粗粒度（每题 1 个百分点），抽样噪声大；不用于精确到 0.1% 的对比。
- 35 道外源 MC 的答案键不是我们重推的；MMLU-Pro 等官方键有少量噪声。
- 自动抽取对非常规输出可能误判（尤其长 reasoning 混在 content 里时取最后字母/数字）；
  要判读失败题时看 `rows[*].got/text_preview/content`。截断按错，影响倾向低估长思考模型。
- 代码题会在本机执行模型生成的 Python（20s 超时、只有官方测试）；只应在可信的本地测试环境跑。
- IFEval strict 依赖官方 `instruction_following_eval` 包的实现版本（本地快照）；
  不同版本/loose 口径不可直接对比。
- benchmark 的题面/答案会长期留在仓库（本地），不要用于训练数据；若外发，请先检查
  各上游数据集的许可与是否允许再分发（见 `tools/bench_v2_sources/README.md`）。

## 8. 文件清单

| 文件 | 作用 |
|---|---|
| `tools/bench_v2.mjs` | 100 题 runner + 判分 + 落盘/续跑/自检 |
| `tools/bench_v2_cases.jsonl` | 100 题快照（sha256 `4e948fc38469f37f45dae376a16787eb279a6db0b413160b720ae28a7e12fb42`） |
| `tools/bench_v2_prepare.py` | 从 evaldata + `bench_v2_sources` 重新生成并断言的脚本 |
| `tools/bench_v2_ifeval_check.py` | IFEval strict 单条判分 helper（stdin JSON → stdout JSON） |
| `tools/bench_v2_sources/*` | AIME24/25、GPQA Diamond MC 小文件 + 来源/hash 的 README |
| `docs/data/bench-v2-baseline-8083-off.json` | 2026-12-20 thinking-off 完整基线（100 题，meta.complete=true；曾中断，已 --resume 补齐） |
| `docs/BENCH-V2.md` | 本文 |
