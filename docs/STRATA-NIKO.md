# Niko1221/Strata 实测（Strata Terminal 0.1.85 + q4_lite 引擎 0.1.84，8090）

> 2026-12-20 凌晨。模型：官方 pack 的 **Qwen4-35B-A3B UD-IQ4_XS**（128K ctx，`qwen4exp_q4_lite`）。
> 机器：RTX 2060 6GB（sm_75）/ 16 逻辑 CPU / 48GB RAM（与 PolyStrata 测试同机）。
> 原始记录：`D:\HarnessWork\_strata_niko\RESULT.md`，JSON 在 `D:\HarnessWork\_strata_niko\`。

## TL;DR

- **默认 env 下 Niko 引擎比 PolyStrata 慢很多**：prefill 16K 435 tok/s（Poly 885–915），m400 decode 31.6 tok/s（Poly ~83）。
- **`STRATA_BF16_TC=1` 是分水岭**：prefill 16K → **1013 tok/s**，1K 112→787，4K 370→749；m400 36.5 tok/s（+15%）。
- 再叠 `STRATA_SELECT_SIMT=1 STRATA_PA_V2T=1 STRATA_PREFILL_CPU_SHARE_MAX=6144 STRATA_PREFILL_CPU_SHARE_NT=32 STRATA_SM75_EXP=8`：prefill **16K 1107.7 tok/s（max 1120.5）**、4K 890.7、1K 894.4；m400 36.27；**28 题 28/28**（genTps 35.66）。
- **这是今晚首次实测到 ≥1000 tok/s 的 prefill**（16K 档，Niko 引擎 + env）；但 decode 只有 PolyStrata 的 ~44%，且这些 env 是**会改数值/舍入的近似**（不是 bitwise 无损）。
- 2K 档严重波动（同配置两次 290 与 794），单次读数不能当真。
- 测后已 `strata launch --stop`，恢复 8083（04:19:00 loaded，preflight 15/15）。

## 实测表

### prefill（`dafeiyu-engine/tools/prefill_bench.mjs`，thinking off，needle on，每档 repeat=2；中位，log_read 口径）

| 配置（env） | 1K | 2K | 4K | 16K | needle |
|---|---:|---:|---:|---:|---:|
| 默认（无 env） | 111.8 | 279.7 | 370.1 | 434.6 | 8/8 |
| `STRATA_BF16_TC=1` | 786.6 | 542.5 | 749.1 | **1013.3** | 8/8 |
| 全量：BF16_TC + SELECT_SIMT + PA_V2T + CPU_SHARE_MAX=6144 + CPU_SHARE_NT=32 + SM75_EXP=8 | 894.4 | 580.4 | 890.7 | **1107.7**（max 1120.5） | 8/8 |

各次读数（tok/s）：
- 默认：1K 122 / 101.6；2K 257.5 / 301.8；4K 335.5 / 404.7；16K 436.6 / 432.5
- BF16_TC：1K 726.7 / 846.5；2K 290.5 / 794.5；4K 732 / 766.2；16K 1015.2 / 1011.3
- 全量：1K 876.1 / 912.6；2K 328.4 / 832.4；4K 821.7 / 959.7；16K 1094.8 / 1120.5
- 对应 TTFT（中位）：默认 1K 10.0s / 4K 11.4s / 16K 38.0s；BF16 1.4s / 5.6s / 16.3s；全量 1.25s / 4.77s / 15.1s。
- needle 全部 8/8 命中（含 passkey 校验），全量 16K 有 1 次 attempt=2（第一次没命中后重试成功）。

### decode m400（3×400，temp 0.4，stream，thinking on/high 即默认；同 `kvmem/bench/m400-8085-native.mjs` 口径）

| 配置 | 3 次 tok/s | 中位 |
|---|---|---:|
| 默认 | 32.06 / 31.63 / 31.61 | 31.63 |
| + BF16_TC | 37.57 / 36.06 / 36.5 | 36.5 |
| + 全量 env | 33.96 / 36.3 / 36.27 | 36.27 |

- 默认 thinking on/high，completion_tokens=400 几乎全在 reasoning_tokens；m400 计数 content+reasoning。
- prefill_bench 里 thinking off 的 decode 中位：默认 26–35，BF16 31–42，全量 34–41（见各 JSON）。
- 与此前 PolyStrata 8085/8083 的 m400 中位 ~80–84 tok/s 比，Niko 只有 ~36（44%）。

### 28 题质量门（`kvmem/bench/bench2-8083-effort.mjs --port 8090`，全量 env）

- **28/28**：数学 9/9、逻辑 4/4、代码 6/6、知识 6/6、指令 3/3。genTps 35.66，avgTok 73.9，totalTok 2068。
- JSON：`D:\HarnessWork\_strata_niko\bench2-8090-allenv.json`。
- ⚠️ 只跑了全量 env 一档；默认/只 BF16 没跑 28 题。这些 env 不是无损：`STRATA_BF16_TC` 让 BF16 projection 走 FP16 Tensor Core（改舍入），CPU share 是近似专家分配（文档称 KL ~0.004@<1K，~0.011@1-3K）。28/28 只说明这 28 题没掉分，不等于全面等价。

## 启动与 env 机制（踩坑记录）

- 启动（env 必须先设在启动它的那个 shell 里，子进程继承；`strata launch` 没有 `--env` 参数）：
  ```powershell
  $env:STRATA_FEED='https://gh-proxy.com/https://github.com/Niko1221/Strata/releases/latest/download'
  $env:STRATA_BF16_TC='1'; $env:STRATA_SELECT_SIMT='1'; $env:STRATA_PA_V2T='1'
  $env:STRATA_PREFILL_CPU_SHARE_MAX='6144'; $env:STRATA_PREFILL_CPU_SHARE_NT='32'; $env:STRATA_SM75_EXP='8'
  python C:\Users\huoys\AppData\Local\Strata\terminal\current\strata.py launch --family qwen4-35b-a3b --model ud-iq4_xs `
    --data-dir D:\HarnessWork\_strata_niko\data --port 8090 --access local --vision off --yes --no-tui
  ```
  也可在 Niko 的 `serve.server` 的 config `env` 对象里给（`serve/server.py:4512` 支持 `cfg.get("env")`）。env 只在进程启动时读，改完必须重启引擎（stop → launch，加载 ~3.5–4.5 min）。
- **引擎「SHA-256 不匹配」导致 launch 报找不到引擎**：实际 engine 目录 `%LOCALAPPDATA%\Strata\components\shapes\q4_lite\engine\0.1.84-windows-x86_64-cuda-cuda13` 已存在且 `shape_engine.status()` 报 `usable=True, signed=True`；第一次 `strata launch`（02:34 启动、03:49 结束）在内存里一直记着最初的 engine_problem，所以模型 ready 后仍报 no engine。**重跑一次 launch 即可**（03:52:47 重跑，03:57:24 ready）。
- 下载文件名：shard1 = `Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf`（19.11 GiB）；**shard2 是各 UD 量化共享的 PLE 表，文件名是 `Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf`**（11.52 GB / 10.73 GiB）——不是下错（`qwen4_family.py` 注释：只有 shard1 按量化区分）。另有 `mmproj-BF16.gguf` 902,822,144 B。下完后 qwen4_split_gguf.py 生成 `trunk40-UD-IQ4_XS.gguf`（18.55 GiB）。
- 实际引擎命令行（launch config 生成）：
  `strata.exe --serve --pack D:\HarnessWork\_strata_niko\data\packs\qwen4-35b-a3b-ud-iq4_xs --native …\trunk40-UD-IQ4_XS.gguf --native-dense-gguf … --ple-gguf …\Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf --expert-profile …\expert-profile-40x256.bin --expert-cache auto --prefill 4096 --vram-reserve-mib 640 --kv int8 --spec 2 --max-context 131072 --kv-resident 4096 --conversation-cache-min-free-mib 8192`
- API：`http://127.0.0.1:8090/health`、`/v1/models`（id `qwen4-35b-a3b-ud-iq4_xs`）、`/props`、`/v1/chat/completions`（OpenAI 兼容，stream 可用）。引擎日志 `C:\Users\huoys\AppData\Local\Strata\launch\ud-iq4_xs-128k.engine.log`，**日志格式与 PolyStrata 一样**（`strata serve: prompt N tokens = … read in X ms (Y tok/s)`），prefill_bench 的 `--log` 可以直接用（`--base http://127.0.0.1:8090 --no-preflight`）。
- 控制：`strata.cmd launch --status --data-dir D:\HarnessWork\_strata_niko\data`、`launch --stop --data-dir …`。status 要带 `--data-dir` 才能看到（不带会说 Nothing running）。

## 文件索引（D:\HarnessWork\_strata_niko\）

- prefill：`prefill-8090-base.json/.log`、`prefill-8090-bf16tc.json/.log`、`prefill-8090-allenv.json/.log`
- decode：`m400-8090.log`（默认）、`m400-8090-bf16tc.log`、`m400-8090-allenv.log`；脚本 `m400-8090.mjs`
- 28 题：`bench2-8090-allenv.json/.log`
- 启动日志：`launch2.out.log`（第一次成功的 launch）、`launch-bf16.out.log`、`launch-allenv.out.log`
- 早期失败日志：`launch.log`（原始 launch，含引擎 SHA 报错）

## 结论

- 若主用途是**长 prompt prefill**：Niko 引擎 + `STRATA_BF16_TC=1`（+其余 env）在这台 6GB 2060 上比 PolyStrata 16K 快 ~21%（1108 vs 915），1K/4K 也更快（894/891 vs 501–561/783–817）。
- 若看**对话 decode**：Niko ~36 tok/s vs PolyStrata ~83，差一倍多；混合用途建议仍以 PolyStrata 为主。
- 质量：28/28 过了，但 env 改数值，未做长答/更多题验证；PolyStrata 的生产配置（baseline）质量门 28/28 且 decode 更快。
