# RTX 3080 Laptop 16GB · Seppia v0.6.4 非均匀 MoE 缓存（历史回退）

> ⚠️ **只适用于 RTX 3080 Laptop 16GB + i7-12700H + 64GB RAM（sm_86）；不是「3080 通用配置」**
> - 需要 `SEPPIA_HOST_RAM_MB=20480` + pin 18432 ⇒ ~20GB 主机内存。**32GB RAM 的 3080 照搬 → 内存跑满、掉到 ~95 tok/s（用户反馈）**；桌面 3080 10/12GB 显存也不够。
> - 本节（v1.6.19）是 **128K 纯文本非均匀缓存的历史回退**。当前这台 16GB 机器的实测入口改为 [`run40/README.md`](run40/README.md)：**Seppia v0.6.4 run40，ctx 1048576 + vision on + DFlash2，真 1M 保存数据与同配置短文本基线都在该页**；本页旧 128.45 均值不能当作当前推荐或 1M 结果。
> - 2026-12-22 的 run40 便携包/脚本/原始 JSON 已补到同目录 `run40/`（库外二进制与模型见该页说明），旧的“run40 库内不可复现”仅描述 v1.6.27 当时的状态。v1.6.27 的 208.36 是 ctx 524288 + vision off，**不能与新 1M+vision 基线混比**。


> 2026-12-20 实机验证。这是 **Seppia 路线**的配置，不是 PolyStrata 8083 的替换。
> 机器：RTX 3080 Laptop 16GB（GA104，sm_86）· i7-12700H · 64GB RAM · Windows。

## 实测结果

同一个 `seppia v0.6.4` nonuniform 二进制（`seppia-moe-nonuniform-20261219` 包）、同一份
`UD-IQ4_XS` 模型、同一组采样参数。两题 `fdm`、`code`，各请求 2 次：run1 冷提示，
run2 同提示热缓存。`max_tokens=480, temp=0.8, top_p=0.95, seed=42, thinking off`。

| 用例 | uniform 172 基线 run1 → run2 | 非均匀 172（opt1）run1 → run2 |
|---|---:|---:|
| fdm | 104.5 → 116.6 tok/s | **116.8 → 121.6 tok/s** |
| code | 49.1 → 127.4 tok/s | **133.0 → 142.4 tok/s** |
| MoE hit（fdm） | 97.8 → 99.4% | **99.5 → 99.9%** |
| MoE hit（code） | 96.7 → 97.7% | **98.4 → 99.0%** |

- 四项 decode tok/s 均值 **99.4 → 128.45（+29.2%）**；热缓存两项 fdm +4.3%、code +11.8%。
- 基线是包内 uniform 默认（172 槽/层）；优化档是**整包 env 合计**（非均匀权重 + profile + mmap 等），
  **不是单改权重**的净效应。样本只有 2 题×2 次、没有做质量门；`code run1` 基线偏低，均值受它影响较大，
  以表里的每次数值与命中率为准。口径与同机原报告见 `docs/benchmarks.md §33`。
- 日志确认：`172/256 slots x 40 layers (11.00 GiB VRAM), 16.70 GiB pinned host`、
  `per-layer 90..228 slots (avg 172.0, total 6880, logical 172)`；nvidia-smi 峰值 used 15417 / free 759 MiB。

## 怎么放

引擎包（第三方 `seppia-moe-nonuniform-20261219`；仓库不重打包 257MB 二进制、也不带模型）解压后的目录按下面放好：

```text
D:\ai\seppia\
  bin\seppia.exe                    # 包内 seppia-moe-nonuniform.exe，sha256 前缀 3E7086…
  bin\*.dll                         # CUDA 12 的 cudart/cublas/cublasLt + MSVC，放 exe 同目录
  models\Qwen4-35B-A3B-UD-IQ4_XS\
    Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf   # 20,516,282,464 B
    Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf   # 11,520,258,240 B（源文件是 UD-Q4_K_XL 第二分片，改名/硬链接）
    mmproj-BF16.gguf                              # 902,822,144 B
  config\moe-layer-weights.txt      # 本目录同名文件
  config\expert-profile-40x256.bin  # 本目录同名文件
```

模型是原 Unsloth `UD-IQ4_XS`（不是 abliterated）。两个 GGUF 分片名字不同，但 GGUF 的 `split.count=2` 且
`split.no=0/1` 对齐，第二分片改名为 `…IQ4_XS-00002-of-00002.gguf` 后可被 Seppia 自动找到。
本机用 NTFS 硬链接指向原模型，不额外占盘。

## 启动

```bat
set "SEPPIA_HOME=D:\ai\seppia"
configs\rtx3080-laptop-16gb\start-seppia-optimized.cmd
```

- `start-seppia-optimized.cmd` 会从本目录读 `moe-layer-weights.txt` 与 `expert-profile-40x256.bin`，
  进程内设置 `SEPPIA_MOE_LAYER_WEIGHTS`、`SEPPIA_EXPERT_PROFILE`、`SEPPIA_MOE_BALANCED=1`、
  `SEPPIA_ROUTE_PRIOR=0.75`、`SEPPIA_PLE_IO=mmap`、`SEPPIA_PLE_PREFAULT=0`、
  `SEPPIA_HOST_RAM_MB=20480`、`SEPPIA_HOST_PIN_LIMIT_MB=18432`、`SEPPIA_MOE_CACHE_PERLAYER_STATS=0`。
- 默认 `--host 127.0.0.1 --port 8003`（可用 `SEPPIA_HOST` / `SEPPIA_PORT` 覆盖），
  `--ctx 131072 --vram-budget auto --quant kv=seal2 --drafter mtp --embed-host on --draft-tokens 3 --vision off`。
- 启动脚本末尾的 `%*` 可以继续传参。本机实测时加了 `--api-key-file D:\ai\polystrata\api-key.txt`；
  仅测速时可以不加。**要监听非 loopback 地址就务必带 API key。**
- 首次加载约 14–20 秒（保存的 cmd 实测 ready 13.9 秒）；512KB 之外的上下文没有在这个 16GB 配置上验证，
  不要拿 131072 的测速外推到 1M。运行前先停掉 `D:\ai\polystrata` 的 8086（Seppia 与 PolyStrata 不能同时占 GPU）；
  用完再接回 8086。

## 槽位是怎么算的

`SEPPIA_MOE_CACHE_PERLAYER_STATS=1` 记录每层 `slots/hits/misses`；uniform 172 和 uniform 166 两份探针
（`perlayer-probe-output.txt` / `perlayer-probe140-output.txt`）按层拟合
`m(s)=m172*r^(s-172)`，`r=(m172/m166)^(1/6)` 并夹到 0.85..0.995。
在总槽仍为 6880（`172×40 ÷ 256 ≈ 172`，11.00 GiB VRAM）前提下按边际收益迁移，得到 90..228 槽。
40 个权重（层 0→39）：

```text
210,192,213,178,188,185,168,160,186,183,90,183,176,192,228,137,172,185,198,130,168,179,193,191,134,167,178,157,167,162,175,169,154,153,154,167,163,116,178,201
```

模型预测总 miss 6214.8→4505.0（−27.5%）是两档探针的拟合外推，不是实测；真实请求的 hit 与速度见上表。
要回到均匀：不要设置 `SEPPIA_MOE_LAYER_WEIGHTS` 后按同一命令启动（其它 env 不变）。

## 边界

- `seppia v0.6.4` 的 `--drafter mtp`；本机没有 DFlash2/DFlash2 权重，不能复现 4090 的 Hybrid DFlash2 路线。
- KV 用 `seal2`、上下文 131072、纯文本（`--vision off`）；只在本机这个模型/量化上测过。
- 非均匀缓存的权重来自本机探针，其它 GPU/模型/上下文不保证同样收益。
- 该 nonuniform 包不是官方 Seppia 发行版；配置与实测是本仓库贡献，二进制仍以原包为准。
