# bench_v2_sources

`tools/bench_v2_prepare.py` 用到的三个小型公开数据快照（下载于 2026-12-20，经
`https://hf-mirror.com`，当时 `huggingface.co` 直连超时）。runner 本身不读这里；
`tools/bench_v2_cases.jsonl` 才是可复现的题面/答案快照。

| 文件 | 上游（镜像） | 内容 | 行数 | sha256 |
|---|---|---|---:|---|
| `aime24.parquet` | `math-ai/aime24` · `test-00000-of-00001.parquet` | AIME 2024 I/II，字段 `id,problem,solution,url`；`solution` 里是 `\boxed{N}` | 30 | `2602156eb2a0ab64393dc46617a3bfee3451ae3c985a7ea6ac2b55436e094a38` |
| `aime25.jsonl` | `math-ai/aime25` · `test.jsonl` | AIME 2025 I/II，字段 `problem,answer,id`（answer 为整数） | 30 | `b4e273c02d3e7fe1b74b59eae768fc8230bfb0f79539890cb56f4361caac0331` |
| `gpqa_diamond_mc.parquet` | `hendrydong/gpqa_diamond_mc` · `data/test-...parquet` | GPQA Diamond 198 题的 4 选项重排；`problem` 内嵌 (A)–(D)，`solution` 为 `\boxed{A..D}`，`domain` | 198 | `810ff1bb411fbd523c2672a506803bb868983e91f07f6d43f2fe312b27b69213` |

其余外源题直接读本地 `D:\HarnessWork\_upstream\evaldata`（不复制）：
`mmlupro-test.parquet`（MMLU-Pro test，12032 行；选项数官方就是 3–10 不等，抽样里有 8 题 10 选项、1 题 8 选项、1 题 4 选项）、
`cmmlu/*.csv`、`HumanEval.jsonl.gz`、`ifeval-input.jsonl`。它们的 sha256/行数由
`bench_v2_prepare.py` 运行时打印。GPQA 原论文为 Rein et al. 2023（Diamond 是 198 题子集）；
AIME 为 MAA/Art of Problem Solving 的公开竞赛题；此镜像只做格式转换，答案字母/整数未改。
若要做公开再分发，请按各上游数据集的许可/条款核对（本目录仅为本地评测逐题留档）。
