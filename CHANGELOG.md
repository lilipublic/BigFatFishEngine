# 更新日志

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


## v1.6.121 — 2026-12-23 12:10

### ThinkBook 4060 8GB · BasinKV 512K `--basinkv-cap` 8→4：真 513,503-token needle decode 68.2→91.6 tok/s（hit ✓），prefill 162.5→198.6 tok/s；28 题 27/28 → 机型实测档案（未达推荐门槛）

- 机器：LENOVO 21LE / Core Ultra 5 125H (14C/18T) / 31.6GB DDR5 / **RTX 4060 Laptop 8GB (sm_89)** / Windows 10 Pro 19045 / NVIDIA 610.82（原 566.24 最高 CUDA 12.7，CUDA13 的 poly.15 报 `cudaStreamCreate: unknown error` → 升级到 610.82；CUDA13 运行库走 NVIDIA redist：cudart 13.0.48 + libcublas 13.0.0.19）
- 引擎：PolyStrata v0.2.20-poly.15（官方 Windows zip，strata-poly.exe 287,815,168 B）+ 源码 zip 的 `terminal` serve.server（python 3.12 venv）；模型 `unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（hf-mirror 下载，非 abliterated）
- 相对归档 BasinKV 512K 档（`native-8083-basinkv-512k.json`）的改动：**`--basinkv-cap` 8→4**；`--vram-reserve-mib` 512→256（610.82 下 512 载入后 `cudaMemGetInfo: out of memory`，256 可 loaded）；顶层 `engine_silence_s: 0`（不设时首跑 513K prefill 到 404,405 tok 后静默 897 s 被 serve.server 按 engine_silence_s 结束引擎 → `done: 0 tokens`，不算成功）；其余同归档（resident 2048 / sphere / wht_int4 / window 8 / threads 12 / expert-swaps 256 / prompt-batch 2048 …）
- 配置：`configs/thinkbook-16-g6-plus-4060-8gb/native-8083-basinkv-512k-cap4.json`；启动 = `python -m serve.server --engine strata --config <该配置> --port 8083 --host 127.0.0.1`（cwd=terminal）

**真 512K 实测**（`node tools/needle.mjs 8083 390000 300`，needle 埋 ~50% 深度；prompt usage 实计 **513,503 tokens**，ctx 524,288 的 97.9%）

| 配置 | prompt tokens | hit | prefill（client） | decode（engine `generated in`） | drafts | expert cache |
|---|---:|---|---:|---:|---:|---:|
| **cap=4** | 513,503 | ✓ | 2585.1 s / 198.6 tok/s | **91.6 tok/s**（60 tok / 655 ms） | 43/57 | 94.8% |
| cap=8 | 513,503 | ✓ | 3160.6 s / 162.5 tok/s | 68.2 tok/s（40 tok / 587 ms） | 28/33 | 94.0% |

- 短上下文同配置（server 口径，m400 的 3 个 prompt，400 tok）：75.8 / 83.7 / 77.0 tok/s（中位 77.0）→ 513K 的 91.6 不低于短上下文（未掉速）；client m400 口径中位 76.94（流式块数口径，不与 engine 口径混比）
- **28 题**（`bench28_effort.mjs --port 8083 --maxtok 400`）：**27/28**（数学 9/9 · 逻辑 4/4 · 代码 5/6 · 知识 6/6 · 指令 3/3），genTps 93.01，avgTok 105.1；错题 co4（代码）。**未达 AGENTS §3.2 的 28/28 硬门槛 → 只作机型实测档案，不称「推荐配置」/headline；bench_v2 / acceptance 三类 / qwen-local-eval 未跑。**
- 原始证据：`docs/data/thinkbook-4060-basinkv512k-cap4-needle-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap8-needle-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap4-28q-20261222.json`、`docs/data/thinkbook-4060-basinkv512k-cap4-m400-20261222.json`；详见 `docs/benchmarks.md §107`
- 同机其它引擎（真 513K needle）：**Qwen4-8G-Turbo v1.1.1** 基线（Heretic-v3 Q4_K_Pure；threads 8 / expert-swaps 128 / reasoning off）：prompt 513,504 → prefill 1988.8 s（258.2 tok/s），decode **29.6 tok/s**（13 tok / 439 ms，drafts 7/11），hit ✓ → 慢于 PolyStrata，不采用。Turbo 自身调优：128K 短 prompt threads 24→8 47.5→59.3、swaps 256→128 →62.2；ctx 512K 短 prompt 21.5→59.0；swaps 上限 256（512/1024 被引擎拒绝）；原样 1M ctx 7.8 → 高性能电源 10.6 → 128K 11.1
- 未动其它机型（2060 / 4090 / 3080 Laptop）的推荐与生产默认。

## v1.6.120 — 2026-12-23 11:59

### 「KV 全驻显存」搬 2060 实测：native 256K + q4_0 KV → prefill 到 135,168 行 OOM（6GB 装不下）→ 不采用
- batch88：--kv q4_0 load OK（1591 experts）；但 ctx 262144 装不下 263,283 prompt（400）。
- batch89（ctx 294912）：prefill 到 135,168 行时 OOM «not enough VRAM to grow the attention cache to 135168 rows（1232 MiB more）»；reserve512 同样 OOM。
- 256K 最好仍 BasinKV int8 host KV 69.7。bandwidth 104 上限不变；benchmarks §106。

## v1.6.119 — 2026-12-23 10:22

### RTX 3080 Laptop 16GB · Seppia run40 1M+vision 机型档案：真 1,008,073 token 检索通过，但 decode 掉 76.88% 未达 1M ≤10% 线；官方 0.8.2 未超基线不升级

- 库内可复现入口 `configs/rtx3080-laptop-16gb/run40/`：1M+视觉启动脚本、DFlash2 双路与采样脚本、`source.patch`、expert profile、README（模型/二进制 SHA256、库外来源、host-KV/内存限制）。**只作机型实测档案，不称推荐/通用配置。**
- 同配置（ctx 1M + vision on，fp8 KV + DFlash2 hybrid int8）短文本基线三轮均值 **180.874 tok/s**（12 点中位 179.453，min 134.64 / max 230.99；原始数据 `docs/data/3080-seppia-run40-1m-vision-baseline.json`；不是质量门）。
- 真 ≥1M prompt：**1,008,073 tokens → HTTP 200 / `ZEBRA-2718` / finish stop**；prefill **2,783.671 s @ 362.14 tok/s**，decode **0.550 s / 23 tokens = 41.82 tok/s**，总 **2,784.221 s**（客户端 2,784.31 s）。同口径相对短基线 **掉速 76.88% > 10%**，所以只能写「真 1M 能检索但未达 1M 可用/不掉速线」，不进 headline/推荐表；未跑 28 题、bench_v2 或 acceptance 质量门。
- 视觉 smoke 通过：同一实例发黄底蓝字 `VISION 1M` PNG → HTTP 200，内容 `VISION 1M`（1.79 s，prompt 339 / completion 51 / reasoning 45）；证据 `docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json`。
- 失败记录：首轮超时 3600 s（客户端无响应/0 completion；服务端后来 43509.493 s prefill 被 `client_disconnected` 取消）保留为证据，不计成功；第二次 86400 s 超时参数下完成。
- 官方 Seppia v0.8.2 隔离对照（同 UD-IQ4_XS、1M+vision、端口 8004）：官方用 kv=seal2 而生产用 fp8+host spill（KV 精度不同，需明示）；同口径官方各轮均值 **118.90–128.96 tok/s**，全部低于 180.874（最好单轮仍低约 28.7%），且 doctor 把本机 sm86 标 untested → **不升级，生产继续社区 v0.6.4 run40**。官方隔离测试原始日志未进仓。
- 详见 `docs/benchmarks.md §105` 与 `configs/rtx3080-laptop-16gb/run40/README.md`；证据 JSON `docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json`、原始响应 `docs/data/3080-seppia-run40-1m-vision-1m-needle-response.json`。没有改其它机型推荐/生产默认（2060/4090 原配置不动）。

## v1.6.118 — 2026-12-23 08:50

### 08:50 收尾：夜间（12-22 18:00 → 12-23 08:50）新实验全部无新最好；补 raw JSON；目标「逼近 2060 现实上界」
- 夜间 batch79–87：threads14/window6/lookup0/lookup2/cb07/dcb40/beta/cap/defer-rank2/vram-reserve/expert-swaps/L3_PF/ADAPT_LAG/STAGE_PIN 全输；
  block_size 16→32 重编 65.4 < 69.7（已还原）；UD-Q4_K_XL 混合精度 15.9 tok/s（更慢）→ 不采用。
- 最终最好没变：128K 87.7 · 256K 69.7 · 512K 64.3 · 1M 52.0 · prefill 16K 922.4（benchmarks §104）。
- 新增 docs/data/night-20261222-23-ledger-entries.json（58 条原始记录）。
- 版本表/CHANGELOG 仍严格 5 条（v1.6.114–v1.6.118）；v1.6.113 原文入归档。

## v1.6.117 — 2026-12-23 03:45

### 修正：版本表严格 5 条（v1.6.113–v1.6.117）；v1.6.111 移入归档
- README 版本表删 v1.6.111 行、加 v1.6.117 行 → 只剩 5 条；注里数字 119→120。
- CHANGELOG：v1.6.111 原文移入 docs/CHANGELOG-ARCHIVE.md → CHANGELOG 只剩 5 节。
