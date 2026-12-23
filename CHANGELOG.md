# 更新日志

## v1.6.126 — 2026-12-23 16:17

### 统一上架规则：catalog/engines.json；一键部署 = 扫描设备 → 列本机实测引擎/速度 → 用户选择 → 下载启动
- 新增 catalog/engines.json（schema 1）：machines（gpu_match）+ engines（rtx2060 三档：native 128K 87.7 / BasinKV int8 589824 69.7–64.3 / wht_int4 1M 52.0，均带 evidence=实测 + source）+ other_machines（4090/ThinkBook 参照）。
- deploy/oneclick-2060.ps1：nvidia-smi 扫描→匹配机型→打印候选表（含 ctx/decode 中位/evidence）→ 输入编号（或 -Engine <id> 跳过交互）→ 用该条目的 config/expert_profile/arg_override 生成 8083 配置。
- 新增 configs/rtx2060-6gb/expert-profile-work.bin（1M 档用，148,141 B sha C2DF5845…）+ docs/CATALOG.md；AGENTS §3.5「引擎/档位统一登记」。
- 验证：-Engine rtx2060-poly15-basinkv-int8 → 配置含 --basinkv、max-context 589824；-Engine …-1m-wht4 → wht_int4、1048576、expert-profile-work.bin；native→131072。

## v1.6.125 — 2026-12-23 16:14

### 一键部署：`一键部署.cmd`（下引擎+模型 32GB → 写配置 → 启动 8083）；`一键启动.cmd`；版本表恢复严格 5 条
- 新增 deploy/oneclick-2060.ps1 + deploy/start-2060.ps1 + 根 一键部署.cmd / 一键启动.cmd + docs/ONECLICK.md + configs/rtx2060-6gb/expert-profile-trained.bin。
- 下载：PolyStrata v0.2.20-poly.15 Windows zip (121,144,848 B) + 源码 zip → terminal；模型 UD-IQ4_XS 两片（20,516,282,464 / 11,520,258,240 B，sha256 7cfc30e5… / 419b9385…）；curl -C - 断点续传 + sha 校验。
- 修：启动缺 cublas64_13.dll → pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96 + PATH 加 nvidia\cu13\bin\x86_64。
- 验证：测试安装目录（hardlink exe + 复制 terminal + 真模型）跑 start-2060.ps1 → 8083 loaded max_context 131072（109 s 含 pip 401.9MB 下载）。全新从零下载链路未在干净机器端到端验证。
- 版本表恢复严格 5 条（v1.6.121–v1.6.125）：把 v1.6.120 / 119 / 118 / 117 的 README 行删掉、CHANGELOG 段落原文搬到 docs/CHANGELOG-ARCHIVE.md。benchmarks §108。

## v1.6.124 — 2026-12-23 15:35

### 4090 面板「跑分」修 8083 残留：`/api/bench` 的 spawn 加 `--url API`（默认 8080）→ 跑分恢复（中位 402.5 / 平均 529.8 / 峰 874.3，n=15）

- 12-23 引擎迁到 8080 后，`/api/bench` 的 spawn 没传 `--url`，而 `bench_fair.py` 的 `--url` 默认仍是 `http://127.0.0.1:8083` → 15 条全 ConnectionRefused（`summary n=0`、median 空 → 页面「跑分：中位」）。
- 修：`spawn(BFE_PY, [BFE_BENCH, '--url', API, '--tag', 'dashboard-4090', ...])`；与面板 `BFE_API` 同一地址。
- 文件：`dashboard/dashboard-v3.mjs`；实测 `/api/bench` → median 402.5 / mean 529.8 / n 15；分题中位 831.6 / 402.5 / 350.6；TTFT 中位 31.3 ms。

## v1.6.123 — 2026-12-23 15:30

### 4090 面板：没有 ≥50 token 样本时大数字回退显示「最新单条」，并标注 <50 不参与中位（不再显示「–」）

- 重启后只有 1 条 10-token 短请求 → v1.6.122 改成 cur=null 后大数字是「–」，用户问「为啥不显示速度」。现在 `cur = curLive>0 ? curLive : (med8!=null ? med8 : latestV)`，文案写清「最新单条 10 token · <50 不参与中位 · 点「跑分」测」；有 ≥50 样本时照旧显示近 8 次中位。
- 文件：`dashboard/dashboard-v3.mjs`。

## v1.6.122 — 2026-12-23 12:55

### 4090 面板修数：前缀缓存命中率 7448% → 98.7%；旧记录归一；停引擎时 LIVE 徽标改「未连接」

- **根因**：`statsAsMetrics()` 把 seppia 0.7.0 日志的 `prefilled` 当 prompt_tokens，`hit_rate = reused / prefilled` → 1M 上下文 reused 105,842 ÷ prefilled 1,421 = **7448%**。seppia 日志里 `reused + prefilled = prompt`（109,372 + 59 = 109,431），正确分母 = reused + prefilled。
- **修**：`prompt_tokens = prefilled + reused`；`hit_rate = reused / (prefilled + reused)`；`loadReqLog()` / `pushReqs()` 对旧 `requests.jsonl` 行归一（hit_rate>1 → prompt_tokens += reused 后重算）；卡片标题「专家缓存命中」→「前缀缓存命中」（这是 KV 前缀复用，不是专家缓存）。
- **顺带**：无 ≥50 token 样本时 `cur=null` 显示「–」（不再把 latestV 当「近 8 次中位」）；`up=false` 时 LIVE 徽标显示「未连接」。
- 文件：`dashboard/dashboard-v3.mjs`（4090 特供版）。无需重测速度。
- **12-23 部署到 `D:\seppia` 后（8080）**：面板默认 API `8083→8080`、默认 WLOG → `D:\seppia\logs\serve.err`、标题/接口 chip 的 8083→8080；`configs/rtx4090-24gb/seppia070.json` port→8080 / exe→`D:\seppia\bin\bin\seppia.exe` / cwd→`D:\seppia` / log→`D:\seppia\logs\serve.err`；`dashboard/open-dashboard-4090.ps1` 默认 `BFE_API=http://127.0.0.1:8080`。引擎没动；395 网关节点已指 8080。
