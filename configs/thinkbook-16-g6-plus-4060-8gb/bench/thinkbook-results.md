# ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + 32GB）实测汇总（2026-12-20 ~ 12-21 结项归档）

机器：LENOVO 21LE / Core Ultra 5 125H（14C/18T：4P+8E+2LPE）/ 31.6 GB DDR5-5600 双通道 / RTX 4060 Laptop 8GB（sm_89，8188 MiB）/ Win11 26H2 / 驱动 621.40 (32.0.16.2140)。
模型：unsloth Qwen4-35B-A3B `UD-IQ4_XS`（官方，非 abliterated）。引擎：PolyStrata v0.2.20-poly.15（`D:\HarnessWork\poly15\strata-poly.exe`）+ `terminal/serve.server`。

## 1. 最快：128K 上下文，warm m400 中位 94–99 tok/s（单次峰值 107.64）

配置 = **`native-8083-128k.json`**（= `--max-context 131072` + poly15 原配方）：
```
--max-context 131072 --prompt-batch 2048 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16
--draft-cache-boost 2.0 --kv q8_0 --vram-pool --vram-physical --tail-skip 4 --defer-rank -1
--expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5
--prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen
```
**条件（同样重要）**：交流电供电 + Windows 电源方案「高性能」（GUID d17e0c19-31b2-49b4-95f0-f0cc9aa2bb5e，PROCTHROTTLEMIN=100%）+ `strata-poly.exe` 与 `serve.server` 的 python PriorityClass=High + **连续运行 5–10 分钟（warm）**。

- warm m400 中位：**95.0 / 93.32 / 94.8 / 94.35 / 98.93**；另有 100.08 / 97.99 / 96.94 / 96.41 / 95.46 / 96.82 / 94.68 / 94.25 / 93.25 / 92.7 等
- 单次 400-token 请求峰值：**107.64 tok/s**
- 重启后冷态：81.31 → 79.47 → 87.3 → 88.04 → 85.49 → 92.58 → 90.58 → 92.58 → 95.46 → 96.41 → 96.94（4–5 分钟爬上去）
- 对照（都在 94–100 噪声里）：平衡/高性能、Normal/High priority、affinity 0xFFFF（去 LPE 核）↔ 全 18 核 → **主因是连续运行的 warm 状态**，系统设置当保底
- 128K 下 1M 的 96.6 tok/s 是「不摊 MTP」的保守上限；按 MTP ~2 token/forward 摊 ≈160 → 94–99 ≈ 59–62%

## 2. 当前默认：BasinKV 512K 档（`native-8083-basinkv-512k.json`）

去掉 `--kv q8_0` / `--kv-resident 32768`，加
`--basinkv --basinkv-resident 2048 --basinkv-cap 8 --basinkv-index sphere --basinkv-kv-quant wht_int4`
（`--max-context 524288`，其余同 128K 配方）。

| prompt tokens | prefill | decode | needle |
|---:|---:|---:|---|
| 126,451 | 175.5 s / 720.7 tok/s | **94.8**（56 tok/591 ms，drafts 42/49） | hit |
| 329,183 | 1065.6 s / 309.0 tok/s | **61.3**（40 tok/653 ms，drafts 29/34） | hit |
| 500,333 | 2220.7 s / 225.3 tok/s | **65.2**（64 tok/981 ms，drafts 46/47） | hit |

- 256K 上限的 BasinKV 配置（`native-8083-basinkv-256k.json`）同样在 126,451 token 上得到 94.8 tok/s、prefill 720.7。
- BasinKV 让长上下文 decode 快 3.8–5.5×（126K 17.2→94.8；329K 16.1→61.3），代价是 prefill 变慢（878→721；938→309）。
- **1M + BasinKV：加载 OOM**（`cudaMemGetInfo: out of memory`；pinned host KV 5808 MiB）。试过 `--vram-reserve-mib 1024`、`--no-draft`、`--prompt-batch 1024 --prompt-cache 1` → 仍 OOM。

## 3. 1M 档（备份）：`native-8083-1m-kvres.json`

`--max-context 1048576` + `--vram-reserve-mib 512` + `--kv-resident 32768`（`--kv q8_0` 不变）。
loaded 43.6 s，VRAM pool 3430 MiB，**2093/10496 experts in VRAM（3.3 GiB）**，preflight（EXPECT_CTX=1048576）15/15。

| prompt tokens | prefill | decode | needle |
|---:|---:|---:|---|
| 5,344 | 13.9 s / 383 tok/s | — | hit |
| 126,451 | 144.0 s / 878.2 tok/s | 17.2 | hit |
| 329,183 | 350.7 s / 938.5 tok/s | 16.1 | hit |
| **1,013,805** | **1361.1 s / 744.8 tok/s** | **~14** | **hit** |

- 1M 时 free phys 4.3–5.4 GB；pagefile 8.6 GB 基本没用；未 OOM。
- 与 128K 相比：专家槽 3276→2093，长上下文 decode 16–17 tok/s。

## 4. 负结果（全部实测）

| 试验 | m400 中位 | 结论 |
|---|---:|---|
| threads 8 / 10 / 14 / 16 / 18（基线 12） | 81.30 / 76.47 / 77.82 / 71.0 / 68.13（另一轮 AC：83.14 / 76.95 / 82.33 / 74.37 / 65.69） | 不如 12 |
| draft-cache-boost 2.5 / 3.0 | 79.99 / 76.67 | 更慢 |
| --expert-swaps 512 | LOAD_FAIL | 上限 256 |
| --dense-requant q4_0 | 70.56 | 更慢 |
| --max-context 262144（128K 配置） | 79.88 | 无益 |
| appergb `qwen4-sm89.exe`（同模型同配置） | 75.5 | 更慢（对方 wide-MMA 已开） |
| appergb: --window 6 / --expert-swaps 0 / stage-ring / --kv-block-cache / --tail-skip 0 | 72.61 / 71.22 / 79.64 / 79.28 / 72.27 | 更慢 |
| appergb: --dense-requant q6_k --snap-dtype bf16 | LOAD_FAIL | 我们 exe 不支持 q6_k |
| poly.16（官方，同配置） | warm 92.29 / 95.87 / 94.24 / 90.17 | ≈ poly15 的 94–99，无增益 → 回退 |
| STRATA_POLY_WARM_SWAP_HALF=512 + STRATA_PLE_THREADS=8 | warm ~91.5 | 更差 → 回退 |
| **seppia v0.8.2**（Windows cu134） | 见下 | 不如 BasinKV |

**seppia v0.8.2（官方 sfumato-ai/seppia，785,592,179 B zip）在 4060 8GB 上的实测**：
- 带 drafter（`--drafter mtp`）→ ❌ `insufficient primary VRAM for MoE minimum live slots + VMM overhead (need 4320.0 MiB, available ≤3864 MiB)`。试了 `--vram-budget 8gb/7gb`、`--vram-reserve off/512M`、`--quant dense=int4/fp8/int8`、`--lm-head-q6 on`、`--spill-mode hybrid`、`--ctx 32768` 全不够。
- `--drafter none` + `--vram-budget 8gb --vram-reserve off --quant kv=seal2 --embed-host on` + `SEPPIA_HOST_PIN_LIMIT_MB=18000` → ✅ 加载 15.2 s（moe-cache 31/256 slots ×34 层 = 1.73 GiB VRAM；14.26 GiB pinned host）；**m400：29.44 / 25.42 / 27.69 → 中位 27.69 tok/s** → 不如 BasinKV。
- 结论：seppia 在 8GB 卡上起不来（带草稿器）或 27.7 tok/s（无草稿器）→ 不采用。

## 5. 文件

- `native-8083-128k.json` —— 94–99 的 128K 方案
- `native-8083-basinkv-512k.json` —— 当前默认（BasinKV 512K）
- `native-8083-basinkv-256k.json` —— BasinKV 256K
- `native-8083-1m-kvres.json` —— 1M（kv-resident 32768）
- `bench/needle.mjs` —— 长上下文 needle 测试（`node needle.mjs <port> <approx_tokens> [max_tokens]`；needle 在 50% 深度，`7Q4-棒槌-9157`）
- `bench/m400.mjs` —— 3×400-token decode 测量（客户端）
- `bench/sweep-*.ps1` / `ab-threads.ps1` / `*-results.txt` —— 扫参脚本与结果
- 仓库 `tools/needle.mjs` 同 `bench/needle.mjs`

## 6. 复现

```powershell
# 1) 8083 起引擎（cwd = PolyStrata terminal）
python -m serve.server --engine strata --config configs\thinkbook-16-g6-plus-4060-8gb\native-8083-128k.json --port 8083 --host 127.0.0.1
# 2) 预热 + 测：node bench/m400.mjs 8083   （连续跑 5–10 分钟后再记数）
# 3) 长上下文：node bench/needle.mjs 8083 96000 64
# Windows：powercfg /change standby-timeout-ac 0 ；电源方案 高性能 ；PriorityClass High
```
