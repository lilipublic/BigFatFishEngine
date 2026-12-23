# ThinkBook 16 G6+ IMH（21LE）· RTX 4060 Laptop 8GB 专项配置

> ✅ **状态：已在实机跑通（2026-12-20）**。LENOVO 21LE / Core Ultra 5 125H / 31.6GB DDR5-5600 / RTX 4060 Laptop 8GB / Win11 26H2 / 驱动 621.40；官方 poly.15 Windows exe（sm_89）+ CUDA 13 DLL + 源码 zip 的 terminal；模型 = `unsloth/Qwen4-35B-A3B-GGUF` UD-IQ4_XS（官方版，非 abliterated）。
> **实测：启动 59.9 s；3276/10496 专家在 VRAM（5.2 GiB）；m400 刚启动 79.57 → 稳定后 84.98 / 85.49 / 86.31；hit_rate 0.985；preflight 15/15（EXPECT_CTX=131072）**。详见 docs/benchmarks.md §31。

> ⚡ **2026-12-23 更新 · 512K 实测**：新配置 `native-8083-basinkv-512k-cap4.json`（cap 8→4、reserve 256、`engine_silence_s: 0`）→ 真 513,503-token needle **decode 91.6 tok/s**（hit ✓，prefill 198.6 tok/s）；28 题 27/28（未达 28/28 硬门 → 仅机型实测档案，不称推荐配置）。详见 docs/benchmarks.md §107。

## 这台机器（用户读取的实机配置）

| 项 | 配置 | 对参数的影响 |
|---|---|---|
| CPU | Intel Core Ultra 5 125H（4P+8E+2LPE，14 核 18 线程，18 MB L3，最高 4.5 GHz） | 混合核 → `--threads` 建议 A/B |
| 内存 | 32 GB DDR5-5600（2×16 双通道，可见 31.61 GiB） | 比作者 48GB 紧 → 见下「内存」 |
| 独显 | **RTX 4060 Laptop 8GB**（Ada，sm_89，3072 CUDA） | 显存 8GB → 可多放 ~1100 专家 |
| 核显 | Intel Arc Graphics（内屏 2560×1600 @60Hz 走核显，混合模式） | → 可加 `--vram-physical` |
| 硬盘 | 1TB NVMe（C: 500GB 剩 416GB；D: 451GB 剩 450GB） | 全在 SSD 上，OK |
| 系统 | Windows 11 家庭中文版 26H2（Build 26300.10248）64 位 | OK |
| 驱动 | NVIDIA 32.0.16.2140 | 可先用；有问题再更新 |

## 和 RTX 2060 6GB 配方差在哪

| 参数 | 2060 6GB | 这台（专项） | 为什么 |
|---|---|---|---|
| `--max-context` | 1048576 | **131072**（128K） | 上游 RTX 4060 Laptop 8GB 的实测就是 128K 上下文。6GB 上 1M 根本到不了（benchmarks §27）→ 这台先保守，可试 262144 |
| `--vram-physical` | 无 | **加上** | 内屏在 Intel Arc 核显上 → RTX 4060 不驱动显示 → 可用 NVML 物理显存。上游同卡实测：`--vram-pool` 专家 **2262 → 2733**（+471），VRAM 用到 7755–7763 MiB；prompt 读 613–674 → 658–672 tok/s |
| `--vram-pool` | 有 | 有 | 上游同卡：`--kv-whole` 1612 专家 vs `--vram-pool` 2733 → pool 更优 |
| `--vram-reserve-mib` | 256 | 256 | 上游 8GB 实测用的 256。要拉到 256K 上下文再加到 512（6GB 实测 256→512 把提示上限从 133K 抬到 150K） |
| `--prompt-batch` | 默认 1024 | **2048** | 6GB 实测 prefill 866.9 → 903.5 tok/s（+4.2%），不动质量 |
| `--threads` | 12 | 12（先用） | 125H 是 14C/18T（4P+8E+2LPE）。先 12；建议 A/B：8 / 12 / 14 |
| `--expert-profile` | 有 | **不加** | 那份 experts-trained.bin 是 2060 的 IQ4_XS 训的、仓库也没带；先用默认（自适应缓存） |
| 其它 | — | 同 2060 配方 | `--window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --kv q8_0 --tail-skip 4 --defer-rank -1 --expert-swaps 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --draft-head-q4 --draft-screen` |

## 开跑前（针对这台机器）

1. **插电** + 性能模式：联想 Fn+Q → 野兽模式；Windows 设置 → 电源 → 最佳性能。
2. **显卡模式 = 混合**（内屏走 Intel Arc）：`--vram-physical` 才成立。如果你切了「独显直连」→ **删掉 `--vram-physical`**（上游说显示卡打开它可能走 WDDM 回退）。
3. Windows「设置 → 显示卡」里把 `strata-poly.exe` 设为**高性能（NVIDIA）**；NVIDIA 控制面板 → 管理 3D 设置 → 程序设置 → strata-poly.exe → 首选「高性能 NVIDIA 处理器」。
4. **32GB 内存要省着用**：8GB 卡时约 7763 个专家（~12.5–13 GiB）在 pinned RAM 里，加上引擎其它内存、系统，32GB 比较紧 → 关浏览器/微信等；页面文件交给系统托管（C: 有 416GB 空），别关掉。
5. 模型还是用 `UD-IQ4_XS`（29.84 GB，和 2060 一样）；多架构 exe 已含 sm_89，**不用重编译**。

## 怎么用

- 把 `native-8083.json` 里的路径改成你机器上的（`--model` / `cwd` / `exe` / `log` / `mmproj`），或者只把 `args` 抄进你自己的配置（QUICKSTART 第 3 步）。
- **不要抄 `--expert-profile`**（那是 2060 机器的路径）。
- 上下文长度也可以直接换：面板预设里的 `上下文 128K / 256K / 512K / 1M`。

## 跑完请回报 / 期望值（上游数据，非本机实测）

上游 PolyStrata DETAILS 在 RTX 4060 Laptop 8GB（内屏走核显，128K，UD-IQ4_XS，`--vram-pool`+`--vram-physical`）记录：**prefill 658–672 tok/s，writing 48–50 tok/s**（它说 writing 波动大，只看「不更慢」）。我们的 2060 6GB 是 80+ tok/s——这台机器实际多少，**要你跑 m400 才知道**。

自测：
- 启动后 `node tools/preflight.mjs`（15 项）
- 发 3 条 400-token 英文写作请求，取中位（就是 benchmarks 里 m400 的测法）
- 把结果 + 日志里 `loaded ...; N of 10496 routed experts in VRAM` 那一行贴 issue

## 还没验证的（2026-12-20 实机后：以下大部分已不适用）

- 这台笔记本**没实跑**（作者只有 2060 6GB 台式机）。
- `--vram-physical` 是否生效取决于显示走不走核显。
- 32GB 内存够不够稳；`--threads` 最优值。

## 外部实机参考（2026-12-19，用户转述）

有人用 **RTX 4060 Laptop + 32GB DDR5-4800（16×2）+ i5-13500HX → ~50 tok/s**。这与上游 DETAILS 的 4060 Laptop 8GB 实测（writing 47.8–50.3 tok/s）一致。
**别期待它比 2060 的 80–84 快**：4060 Laptop 显存带宽 256 GB/s（2060 桌面 336 GB/s）。这份专项配置能做的只是把 8GB 的空闲显存（--vram-physical 等）用起来 —— 实际多少，要等实机 m400。

## 第二轮（2026-12-20 下午）：warm 稳态 94–99 tok/s

- 读 engine-tuning-kit playbook 后，做 Windows 调度层：AC 供电 + 高性能电源方案 + process priority High。
- **主因是连续运行**：重启后 83.7 冷态 → 连续 m400 ~10 分钟后 94–99（95.0/93.32/94.8/94.35/98.93；单次最高 107.64）。
- AC 下 `--threads` 重扫：8→83.14、10→76.95、14→82.33、16→74.37、18→65.69 → 仍 12 最优。
- 详情 docs/benchmarks.md §32 / docs/ROOFLINE.md §7 / modules/tuning/rtx4060.py。

## 1M 上下文（2026-12-20 下午，实跑通过）

- 在 128K 产线上改三处：`--max-context 1048576`、`--vram-reserve-mib 512`、`--kv-resident 32768`（§27 的 2060 深上下文配方）。
- loaded 43.6 s；VRAM pool 3430 MiB；**2093/10496 专家 in VRAM（3.3 GiB）**；preflight（EXPECT_CTX=1048576）15/15。
- needle：126,451 tok → 878.2 tok/s prefill；329,183 → 938.5；**1,013,805 → 1361.1 s / 744.8 tok/s，hit**（decode ~16–17 tok/s）。
- **v1.6.28 审核回退**：本仓库 `native-8083.json` 已恢复 **128K 产线默认**（`--max-context 131072`、`--vram-reserve-mib 256`，无 `--kv-resident`）；1M 配方原样另存 **`native-8083-1m.json`**（`--max-context 1048576`、`--vram-reserve-mib 512`、`--kv-resident 32768`）。
- 为什么：v1.6.26 把默认切成 1M 后专家槽 3276→2093（5.2→3.3 GiB），长上下文 decode 只有 16–17 tok/s；日常仍是 128K warm 94–99。详见 docs/benchmarks.md §37。
