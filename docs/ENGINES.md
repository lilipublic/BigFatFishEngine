# 引擎模块（modules/engines）— 一条命令切换引擎

> 2026-12-19 新增。把「大肥鱼 → PolyStrata 原生」和「seppia」做成同一个接口下的两个**引擎模块**：
> `python tools\bfe_engine.py use seppia` ↔ `use strata` 一条命令切换（实测各 ~28 秒）。
> 以后再加引擎 = 加一个适配器文件 + 一份 JSON 配置，不改 CLI。
>
> **2026-12-20 对齐**：`configs/rtx4090-24gb/seppia.json` 补上 `--kv-host-budget 2gb`（与生产 start.ps1 一致；
> 不补的话经 `bfe_engine use seppia` 起的引擎会退回 auto → 这台 64GB 机 host KV parking 落空）。

## 引擎取舍原则（2026-12-20 主人定）

- **跨引擎只共享参数经验**（例：`--prefill-chunk 4096` 来自 0.8.1 的默认值）；**内核不混**。
- 每个引擎的优化只做在本引擎里。引擎之间整包竞争：**输了整个淘汰，赢了整个切过去**。
- 本仓库的「切换」= `bfe_engine use <engine>` 整引擎切换，不是两家代码缝合；`build/src/seppia-0.7.0-tree` 等只是同一 seppia 引擎内的实验分叉，非产线。

## 现在有哪五个引擎（RTX 4090 24GB）

| 名字 | 到底是什么 | 上下文 | 本机 decode（chat） | 本机 4K prefill |
|---|---|---:|---:|---:|
| `seppia070` | **2026-12-22 现用**：seppia v0.7.0 @1M，DFlash2-only，fp8 KV，dense fp8，embed-host on，vision | 1M + vision | 429.8 tok/s（平均 546.9）| — |
| `seppia082` | seppia v0.8.2 @1M（DFlash2 树验证、int8 KV、embed-host off、T15）| 1M | 377.3 tok/s（平均 487.0）| 14,618 tok/s |
| `strata` | 大肥鱼精调的 PolyStrata v0.2.20-poly.16 原生 + DFlash2 | 1M | 283.8 tok/s | 7,853 tok/s |
| `seppia_run40` | **2026-12-20 用户选定（现用）**：seppia v0.6.4 改版 run40 便携包（非均匀 MoE + expert profile + Q4 自适应树，20GB 档）| 524,288 | 386.0 tok/s | 11,216 tok/s |
| `seppia` | seppia v0.7.0（Hybrid DFlash2+Suffix，fp8 KV） | 1M + vision | 386.5 tok/s | 15,873 tok/s |

> **2026-12-20 17:10 用户选定 `seppia_run40`**（b62：chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4；b63 复测 386.0 / 11,216 / 11,776 / 417.5）。对比 seppia 0.7.0：chat 持平、agent +10.4%、prefill −30%、无 vision（ctx 524,288）。切回 1M+vision 用 `use seppia`。
>
> seppia 数字 = 2026-12-20 晚 6 次交错均值（chat 386.5 / 4K 15,873 / 16K 16,913 / agent 363.5，`docs/BENCH-4090.md`）；
> 早先单次 b23 是 379.3 / 17,420。strata 数字为 v1.4.0 时测的 283.8 / 7,853。

两个都吃同一份模型权重（`D:\seppia\models\Qwen4-35B-A3B\UD-IQ4_XS`），**8083 端口只能跑一个**。
谁在跑记在 `configs\rtx4090-24gb\.active`。

## 怎么用

```powershell
cd D:\BigFatFishEngine
.\.venv\Scripts\python.exe tools\bfe_engine.py list            # 有哪两个引擎
.\.venv\Scripts\python.exe tools\bfe_engine.py status          # 8083 现在是谁（PID/health/模型名）
.\.venv\Scripts\python.exe tools\bfe_engine.py use seppia      # 停 strata → 起 seppia → 等 health → 冒烟
.\.venv\Scripts\python.exe tools\bfe_engine.py use strata      # 换回来
.\.venv\Scripts\python.exe tools\bfe_engine.py smoke           # 发一条 chat 冒烟
.\.venv\Scripts\python.exe tools\bfe_engine.py stop            # 停掉 8083 的引擎
```

`use` 做的事：`stop`（按 8083 的监听 PID 杀进程树）→ 按配置起新引擎 → 等 `/health` 直到真正 ready
→ 发一条 chat 冒烟。`--wait` / `--no-smoke` 可调。实测：

| 切换 | 停旧 | 起新等 health | 冒烟 | 合计 |
|---|---:|---:|---|---:|
| seppia → strata | 1.3 s | 27.8 s | ok `OK` 20 tok @331 tok/s | 28.1 s |
| strata → seppia | ~1 s | 27.7 s | ok `OK` 14 tok @73 tok/s（冷） | 28.2 s |

HTTP 还是同一个口：`http://127.0.0.1:8083/v1`（OpenAI 兼容），不需要改任何客户端。

## 目录结构

```
tools/bfe_engine.py           入口（薄壳，转 modules.engines.cli:main）
modules/engines/base.py       EngineAdapter 接口 + Windows 工具（netstat/tasklist/taskkill/http）
modules/engines/registry.py   扫描 configs\rtx4090-24gb\*.json 发现引擎；读写 .active
modules/engines/seppia.py     seppia 适配器：seppia.exe serve …（子进程）；支持 cfg.env / prepend_path
modules/engines/seppia_run40.py  seppia_run40 适配器（seppia-run40 20GB 档，子类复用 seppia.py）
modules/engines/strata.py     PolyStrata 适配器：python -m serve.server --engine strata --config …
modules/engines/cli.py        list | status | use | stop | smoke
configs/rtx4090-24gb/
  seppia.json                 引擎配置（"engine": "seppia"）
  seppia-run40.json           引擎配置（"engine": "seppia_run40"，用户选定 20GB 档）
  strata.json                 引擎配置（"engine": "strata"）
  strata-native-8083.json     strata 的完整 4090 args（run 的时候传给 serve.server --config）
  .active                     use 之后写下当前引擎名（不提交）
```

## 加一个新引擎 / 改一个引擎

1. 在 `modules/engines/<name>.py` 里写 `EngineAdapter` 子类，模块级 `ADAPTER = <实例>`。
   `start()` 负责起进程（`self.cfg` 是配置 dict），`stop()` 有默认实现（按端口杀进程树）。
2. 在 `configs/rtx4090-24gb/<name>.json` 里写上 `"engine": "<name>"` 和它的字段。
3. `python tools\bfe_engine.py list` 能看到 → `use <name>`。

**接口（base.EngineAdapter）**：`api` / `port` / `cfg` / `name` 属性；
`health()`、`models()`、`model_info()`、`alive()`、`wait_http(timeout, proc=None)`、`start()`、`stop()`、`chat(prompt, max_tokens=…)`、`smoke()`。
公共字段：`engine`（模块名）、`label`、`port`、`context`、`vision`、`ready_timeout_s`；
seppia 另有 `exe`、`cwd`、`log`、`args`（`{port}` 会替换）；strata 另有 `python`、`terminal`、`template`、`stdout`/`stderr`。
`registry` 用 `configs\rtx4090-24gb\*.json` 里的 `engine` 字段动态 import `modules.engines.<engine>`（找不到就跳过）。

## 与原来启动脚本的关系

- `start-native-8083.ps1`（原 strata 启动脚本）**原样保留**——它读根目录 `native-8083.json`；
  模块用的是拷贝 `configs\rtx4090-24gb\strata-native-8083.json`（内容相同），改参数改这份即可。
- `use strata` 不跑 ps1：它直接用 `.venv` 的 python 起
  `python -m serve.server --engine strata --config <template> --port 8083 --host 127.0.0.1`
  （cwd = `PolyStrata\terminal`，日志 `logs\native-8083.out.log` / `.err.log`），ready 后把 `strata-poly` 设 High 优先级。
- seppia 的 0.7.0 参数=生产配置（`D:\seppia070\start.ps1` 同款）：`--drafter hybrid`、`--quant kv=fp8`、
  `--quant dense=fp8`、`--embed-host on`、`--ctx 1048576`、`--thinking-answer-reserve 512`、
  `--thinking-loop-guard on`、`--kv-host-budget 2gb`、`--vision …mmproj-BF16.gguf`。
- 本机**没有** watchdog/计划任务在抢 8083（2026-12-19 查过）；别机器上 2060 的 KVMem-Engine 计划任务与本模块无关。

## 2026-12-20：seppia 配置对齐（host KV parking 2.0 GB）

- 12-20 下午给生产 `D:\seppia070\start.ps1` 加了默认 `--kv-host-budget 2gb`（默认 auto 在这台 64GB 机上
  `cudaHostRegister(4135.8 MiB) failed` → parking disabled）。`seppia.json` 当时没同步 → 走模块起的引擎会回到 auto。
- 已补进 `configs/rtx4090-24gb/seppia.json` args：`"--kv-host-budget", "2gb"`。
- 实测 `bfe_engine.py stop` → `use seppia`：health 23.2 s，smoke ok `OK` 14 tok @370.4 tok/s，
  `/v1/models` qwen4 max_model_len 1048576 · modalities text+image；`D:\seppia070\run.log` banner
  `DFlash2 + Suffix drafter | parking 2.0 GB`。
- prefix 探针（54,175 tokens，`tools/_prefix_probe.py`）：P1 3.73 s → 同 prompt 0.19 s（cache_n 54,171）→
  P2 3.52 s → P1 回来 0.40 s（prompt_ms 216）→ 5 s 后 0.32 s → **reuse=parked 生效**。

## 实测注意

- `use` 前如果 8083 上不是本模块起的进程（比如旧 ps1 起的），照杀（按端口）—— 停旧引擎是设计行为。
- seppia 冷启动第一次冒烟只有 ~70 tok/s（权重刚加载、cache 冷），跑一两条就回到 300+。
- 两个引擎的 `/v1/models` 返回不一样：seppia 有 `input_modalities: ["text","image"]` 且 owned_by `seppia`；
  strata 只有 `max_model_len: 1048576`，看 `/health` 的 `"service":"strata","images":true,"loaded":true` 认。
- `status` 只看 8083；换端口用 `--port` 或改配置。

## 2026-12-20 17:15：seppia_run40（4090 20GB 档，用户选定，v1.6.29）

- 用户 17:10 选定「run40（4090，20GB 档）chat 381.9 / 4K 11,145 / 16K 12,031 / agent 400.4」。
- 模块：`modules/engines/seppia_run40.py`（继承 seppia 适配器）+ `configs/rtx4090-24gb/seppia-run40.json`；exe = `D:\dsh_work\solo\comfyui_researcher\downloads\seppia-run40-portable\seppia_run40.scr`（seppia v0.6.4 改版，非均匀 MoE + expert profile + Q4 自适应树）。
- 关键参数：`--vram-budget 20gb` `--ctx 524288` `--kv-vram-tokens 131072` `--kv-host-budget 2gb` `--drafter hybrid` `--draft-tokens 7` `--quant kv=fp8` `--quant draft=int8` `--embed-host off` `--vision off`；env：`SEPPIA_Q4_TREE=1` `SEPPIA_Q4_TREE_ADAPT=1` `SEPPIA_Q4_TREE_BASE_COST=10.8` `SEPPIA_Q4_TREE_NODE_COST=0.66` `SEPPIA_Q4_TREE_ADAPT_MAX_CTX=131072` `SEPPIA_EXPERT_PROFILE=…expert-profile-40x256.bin` `SEPPIA_MOE_BALANCED=1` `SEPPIA_ROUTE_PRIOR=0.75` `SEPPIA_PLE_IO=ram` `SEPPIA_PLE_PREFAULT=0` `SEPPIA_HOST_RAM_MB=51200` `SEPPIA_HOST_PIN_LIMIT_MB=40960`；PATH 前置 CUDA 12 runtime 目录（`downloads\seppia-moe-nonuniform\runtime`）。
- 启动日志：`moe-cache 253/256 slots x 40 layers (16.17 GiB VRAM), 16.38 GiB pinned host`；`kv-vram-tokens 131072 -> KV 131072 VRAM + 393216 host-pinned`；`kv-grow 16384/524288`；`dflash2 format=int8 ... max_tokens=7`；ready 17.8 s。
- b63 复测（`bench/strata/b63-run40-20gb-prod`）：chat 386.0 / 4K 11,216 / 16K 11,776 / agent 417.5 → 与 b62 一致。
- `seppia.py` 改了两处：`cfg.env` 覆盖环境变量、`cfg.prepend_path` 前置 PATH（seppia_run40 靠它找 CUDA 12 DLL）。


## 2026-12-20 17:30：seppia_run40 的隐藏 prefill 调参（v1.6.30）

- `configs/rtx4090-24gb/seppia-run40.json` 的 `env` 增加 `SEPPIA_PREFILL_CHUNK: "8192"`。
- 实测 4K 11,216→11,947、16K 11,776→13,036（两次复测一致）；16384 不再涨；dense=fp8 / embed-host on 无收益。

## 2026-12-22：seppia082 — 0.8.2 @1M 修好（v1.6.81）

- `modules/engines/seppia082.py`（继承 seppia 适配器）+ `configs/rtx4090-24gb/seppia082.json`；exe `D:\seppia082\bin\seppia.exe`。
- 参数：`--quant kv=int8 --embed-host off --ctx 1048576 --kv-host-budget 2gb --draft-tokens 15 --quant draft=int8 --no-vision` + `--drafter hybrid --drafter-path …\DFlash2`；ready 18.8 s。
- 实测 b103：chat 中位 377.3 / 平均 487.0 / max 759.7；4K 14,618 / 16K 15,985 / agent 386.8（同一套 bench）。
- `log` 放 `D:\dsh_work\solo\comfyui_researcher\logs\seppia082.log`（这台机的 Python 写 D: 文本会 PermissionError；适配器 `open(log,"ab")` → 只能放 workspace）。
- 注意：`bfe_engine.py use seppia082` 在起好引擎后写 `.active` 仍会 PermissionError；已用 PowerShell `Set-Content` 写 `.active=seppia082`。

## 2026-12-22 14:05：公平对决 0.7.0 vs 0.8.2 → 生产切回 seppia070（v1.6.82）

- `bench_fair.py`（n=15，3 题×5 轮，warmup 2，max_tokens 100）@1M：0.7.0 dflash2 中位 **429.8** / 平均 546.9 / P10 373.3 / P90 842.3 / 峰值 883.8 / TTFT 27.8ms；0.8.2 best 中位 404.5 / 平均 493.5 / 峰值 783.7 / TTFT 74.7ms。
- 0.7.0 三题都赢（q0 +14% CI 不跨 0；q1 +3%；q2 +6% 边缘），accept 数 70.6 vs 69.9（相同）。
- 0.8.2 的 37/40 host-backed 无 CLI 可调回（`--gpu-plan`：host 15.03 GiB；`--moe-host-budget off` → INFEASIBLE；其余 knob 不变；`--kv-grow off` → 13/40 spilled）。要改得动 `src/gpu/memory_plan.cpp`。
- 新模块 `modules/engines/seppia070.py` + `configs/rtx4090-24gb/seppia070.json`：与 `seppia.json` 的唯一差别是 `--drafter dflash2`（原 hybrid 386.5 → 429.8）。`.active=seppia070`。
- 日志：`logs/seppia070.log`；`--kv-host-budget 2gb`、`--prefill-chunk 4096`、`--quant dense=fp8`、`--embed-host on`、vision on、`--ctx 1048576`。
- 切法：`python tools\bfe_engine.py use seppia070`，若 stop 报「port 8083 still held」→ `Stop-Process` 掉监听后再 use；起成功后 `Set-Content .active seppia070`（Python 写 .active 会 PermissionError）。
