# 引擎目录 · catalog/engines.json（统一上架规则）

> 用户 2026-12-23 要求：**统一上传规则**。一键部署 = 先扫描你的设备 → 列出这台机器上**实测过的引擎/档位与速度** → 你选一个 → 只下它需要的引擎/模型 → 启动。

## 流程（`一键部署.cmd`）
1. `nvidia-smi` 读显卡名/显存 → 在 `machines` 里按 `gpu_match` 匹配机型（如 `RTX 2060` → `rtx2060-6gb`）
2. 读出 `engines` 里 `machine == 本机` 的条目，打印：编号 · 名称 · ctx · decode 中位 · evidence
   ```
   [1] PolyStrata poly18-mod native · 128K | ctx 131072 | decode 79.65 | 实测
   [2] PolyStrata poly18-mod + BasinKV int8 (stage-lend) · 256K–512K | ctx 589824 | decode 69.7 / 66.4 | 实测
   [3] PolyStrata poly.15 + BasinKV wht_int4 · 1M | ctx 1048576 | decode 52.0 | legacy
   ```
3. 输入编号（或脚本参数 `-Engine <id>`）→ 用该条目 `config` 的配置模板 + `expert_profile` 生成 8083 配置
4. 下载（引擎 zip、源码 zip、模型 2 片，均 sha256）→ 启动 → `/health loaded`
5. 其他机器的实测（`other_machines`，仅供参考，不参与本机选择）

## 统一上架规则（写进 AGENTS §3.5）
要在**一键部署的选项里出现**，必须在 `catalog/engines.json` 有条目，且：

| 字段 | 要求 |
|---|---|
| `id` | 唯一，小写 + 连字符（例 `rtx2060-poly15-native-128k`）|
| `machine` | 必须是 `machines` 的 key |
| `label` | 显示名：引擎 + 档位 |
| `config` | 库内的配置模板路径（相对仓库根）；部署脚本会把 model/expert-profile/exe/cwd/log 换成本机路径并去掉 vision |
| `expert_profile` | 该档位用的 profile（库内文件）|
| `arg_override` | 可选的参数覆盖（如 `--max-context`）|
| `ctx` | 上下文 |
| `quant` / `decode_median_tok_s` | 量化 + 中位 decode（m400 口径）|
| `evidence` | **实测 / 推算 / 设计**（engine-tuning-kit 的证据分级）；只有「实测」可进选择列表的数字列 |
| `source` | docs/benchmarks.md 的 § / 原始数据文件 |
| `decode_note` | 口径/上下文（例「真 263,283 prompt → 69.7」）|

- **没实测 → 不许进目录**（只能写负结果/设计）。
- **口径必须一致**：decode = m400 3×400 token 的中位（或明确写别的口径）；不同平台/不同探针不可比（engine-tuning-kit 原则）。
- 换机器要在 `machines` 加一条：`name` / `gpu_match`（数组，扫描用子串匹配）/ `vram_gb` / `ram_gb` / `cpu` / `os`
- 上架同时在 `docs/benchmarks.md` 写新 § + 原始 JSON（AGENTS §3.3）。
- 参考：https://github.com/1314521gjy/engine-tuning-kit （证据分级 / 不搬不可比数据 / 先门后优化）

## 其他机器（other_machines，仅供参照）
- `rtx4090-24gb`：seppia070 429.8（平均 546.9）/ seppia082 377.3（487.0）/ seppia_run40 411.3 / seppia Hybrid 386.5 / PolyStrata strata 283.8 —— 来源 docs/BENCH-4090.md、README 引擎模块表
- `thinkbook-4060-8gb`：seppia run40 + BasinKV 512K cap4 91.6（真 513,503 prompt；28q 27/28，仅存档）
