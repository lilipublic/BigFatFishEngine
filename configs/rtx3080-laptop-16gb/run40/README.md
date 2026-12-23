# RTX 3080 Laptop 16GB · Seppia v0.6.4 run40 · 1M + 视觉

> **机型限定**：RTX 3080 **Laptop** 16GB（GA104 / sm86）· i7-12700H（14C20T）· 64GB RAM · Windows 11 Pro build 28000 · NVIDIA 621.47。
> 不是「3080 通用配置」。桌面 3080 或 32GB RAM 的机器不能把这组数字 / 启动参数当成已验证结果。
> 这是 3080 Laptop 的**实测机型档案**；没有做 v1.6.119 新质量门，不进入主流 2060/4090 推荐 headline。

## 这组方案是什么

- 引擎：社区便携版 **Seppia v0.6.4 run40**（`seppia_run40.scr`，不是官方 v0.8.2）。
- 模型：Unsloth `Qwen4-35B-A3B-UD-IQ4_XS`，两 GGUF 分片 + `mmproj-BF16.gguf`。
- 加速：DFlash2 drafter，`--drafter hybrid --drafter-path models\Qwen4-35B-A3B-DFlash2 --quant draft=int8 --draft-tokens 7`。
- 上下文 / 视觉：**`--ctx 1048576 --vision on`**；KV `fp8`，GPU 驻留 131072 token，其余溢出到 host KV（`--kv-grow on --kv-vram-tokens 131072 --kv-host-budget 10gb`）。
- 其他：`--vram-budget 11gb --embed-host off`，`SEPPIA_HOST_RAM_MB=51200`，`SEPPIA_HOST_PIN_LIMIT_MB=40960`，`SEPPIA_MOE_BALANCED=1`，`SEPPIA_ROUTE_PRIOR=0.75`，`SEPPIA_PLE_IO=ram`，uniform 16G 专家档（**不要**设置旧 nonuniform 的 `SEPPIA_MOE_LAYER_WEIGHTS`）。
- 引擎 / API：`qwen4-35b-a3b`，`127.0.0.1:8003` 或经 `--ListenHost 0.0.0.0` 仅给内网；API key 文件必填（访问 `/v1/models` 也要 Bearer）。`/v1/models` 的 `max_model_len=1048576`、`input_modalities=[text,image]`。

## 库内文件和库外依赖

本目录不放 257MB 社区二进制或 GB 级模型。**库内缺 `seppia_run40.scr`、CUDA DLL、模型与 drafter 权重 → 只凭仓库不能从零跑起来**；需要下列原始包 / 权重，不能把本页称作“全自包含”。

| 文件 | 位置 | 大小 / SHA256（来源 / 校验） |
|---|---|---|
| `seppia_run40.scr` | 库外；原社区便携包 | 257,263,616 B；`32615C159FA24320193029BCCD0635BACE97FE0F38394B52B2548F1C977F0A49` |
| 原始便携包 `seppia-run40-portable-3080测速160.zip` | 库外（社区来源；本库未重打包） | 152,452,077 B；`605FF786850BA5E17E70A122D46BFB1E21E9C34E810D657BD9D5ACBA84C2FEC9` |
| CUDA 12 DLL（`cudart64_12`、`cublas64_12`、`cublasLt64_12` 等） | 原便携包 `run40\` 同目录 | 见原包；库内不重复分发 |
| `source.patch` | 本目录 `source.patch` | 223,701 B；`8CF4C6F6FF72BDF87A15ED02E12740B555A5A6FFA00BE1A565F03158B736761C`；对社区包 base `48f951d` 的补丁，含 `--kv-vram-tokens` / `--kv-host-budget` 等。**未从源码重新编译，只使用原包二进制。** |
| `expert-profile-40x256.bin` | 本目录（已内联） | 81,944 B；`2D2B771DCF90D3A9D56B0EBB4180717EADE94ADBF4392308DFE90782040A292C`；与上游 BFF 仓库同名文件一致 |
| `start_run40.ps1` | 本目录（已内联，本机实测版） | 4,433 B；`A57594761BA1AD449D6E7FEEFB371D739A65AA28ACF2CB06FB911EEECDBE7400` |
| `Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf` | 库外（原模型，非本仓分发） | 20,516,282,464 B；`513D029C8C267EE07C9D6742DD9958629BB73D4046604524CE3A6734B813120C` |
| `Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf` | 库外（原 `UD-Q4_K_XL` 第二分片改名/硬链接） | 11,520,258,240 B；`419B93856E79A6F2338160D98D3B6B75042C57786AF92C3010405B7B808DC4B4` |
| `mmproj-BF16.gguf` | 库外（视觉投影） | 902,822,144 B；`DB3CCEF727493272BD338CA87A3E186CAAF5FE442118DE1C561F7E07AC15A70E` |
| `Qwen4-35B-A3B-DFlash2\model.safetensors` + `config.json` | 库外；从 ModelScope `RadixArk/Qwen4-35B-A3B-Dflash2` 补装 | `model.safetensors` 790,326,352 B；`50DD263ECEE4E8E8EC26C1A7C3D3B9630450305483C35CAD2F4B60CB7AD3DC9D`；`config.json` 2,072 B |

> 来源小注：原社区包的 `MANIFEST.txt` 写的 `Script SHA256=63A72F…` 与包内实际脚本并不相符（旧包本身如此）；表中 `A5759476…` 是本次**实测使用并内联**的 1M+vision 版脚本。二进制和补丁的 SHA256 与包内 MANIFEST 相符。

## 复制到本机后的目录

以下路径是这台机器的实际布局。`models\` 下可用 NTFS 硬链接以省盘；其它机器按自己盘符调整 `SEPPIA_HOME`。

```text
D:\ai\seppia\
  api-key.txt                              # 本机自己的 key；绝不提交
  start-seppia.cmd / start-seppia.ps1
  stop-seppia.cmd  / stop-seppia.ps1
  status-seppia.cmd / status-seppia.ps1
  run40\
    seppia_run40.scr                       # 原社区包二进制
    *.dll                                  # 原包 CUDA12/CRT DLL
    start_run40.ps1                        # 本目录副本
    source.patch
    expert-profile-40x256.bin
    models\
      Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf
      Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf
      mmproj-BF16.gguf
      Qwen4-35B-A3B-DFlash2\
        config.json
        model.safetensors
```

把本目录的 `start-seppia.*` / `stop-seppia.*` / `status-seppia.*` 放到 `D:\ai\seppia\`，把 `run40\` 下的脚本/补丁/profile/README 放到便携包解压出的同名 `run40\`；放好自己的 `api-key.txt`。先停掉其它占显存的引擎（本机原 8086 PolyStrata / 8091 状态页已停）。

## 启停与接口（本机实际用的命令）

```powershell
# 启动（内部：run40\start_run40.ps1 -Tier 16 -Port 8003 -ListenHost 0.0.0.0 -ApiKeyFile D:\ai\seppia\api-key.txt）
cd D:\ai\seppia
.\start-seppia.cmd

# 状态 / 停止
.\status-seppia.cmd
.\stop-seppia.cmd
```

- `start_run40.ps1` 默认 `Tier=16, Port=8003, HostRamMB=51200, PinMB=40960, ContextSize=1048576, Vision=on, KvHostBudget=10gb, KvVramTokens=0`（`0` 时 Tier16 的 `kvTok=131072`）。可选 `-ListenHost 0.0.0.0 -ApiKeyFile <file>`；不传时只监听 `127.0.0.1` 且无 key。**不要直接把 `-Tier` 换成 12/8/6 后还声称本节 180.88 数字适用于它。**
- 若要 LAN 访问：Windows 防火墙放行 **TCP 8003，仅限 `192.168.1.0/24`**，必须带 key；不要把端口裸暴露公网。key 从 `api-key.txt` 读，既不放脚本也不放 JSON。
- 首次加载本机约 20–30 s（1M+vision 重启观测到 READY 约 26 s）；启动后 `GET http://127.0.0.1:8003/v1/models`（加 `Authorization: Bearer <key>`）确认 `max_model_len=1048576` 与 `input_modalities=["text","image"]`。
- `status-seppia.cmd` 末尾总会 `pause`，双击不会一闪而过；自动化调用用 `cmd /d /c "...\status-seppia.cmd"` 或直接调 ps1。
- 两个旧脚本 `bin\seppia.exe` + `start-seppia-optimized.cmd` 是 128K/text-only 的历史回退；不是本页 1M+vision 路径。

## 短文本基线（1M+视觉配置，实测）

机器、启动参数如本页；引擎日志 `D:\ai\seppia\run40\run40.err.log`。协议：4 个请求 / 轮（fdm×2、code×2），`max_tokens=480, temperature=0.8, top_p=0.95, seed=42`，`chat_template_kwargs.enable_thinking=false`；**tok/s = usage.completion_tokens ÷ 引擎 `[seppia:perf] decode_s`**（不是客户端 wall-time）。三次保存轮都在同一次启动后的一个未保存热身轮之后连续采集：

| 轮 | fdm#1 | fdm#2 | code#1 | code#2 | 轮均值 tok/s |
|---|---:|---:|---:|---:|---:|
| baseline1 | 134.64 | 149.21 | 224.30 | 224.93 | 183.27 |
| baseline2 | 137.46 | 140.93 | 218.88 | 209.70 | 176.74 |
| baseline3 | 142.56 | 146.74 | 210.16 | 230.99 | 182.61 |
| **三轮合计 / 均值** | | | | | **180.88** |

- 12 个保存点全为 `finish_reason=length`；12 点 **中位 179.45**、min 134.64、max 230.99（仅作统计参考；本节不是官方多类验收，不称「80+」也**不称达到质量门**）。每点原始 `perf`/usage/前180字符输出：`docs/data/3080-seppia-run40-1m-vision-baseline.json`。
- 测试命令：`python -X utf8 configs\rtx3080-laptop-16gb\run40\bench_two_prompts.py --port 8003 --model qwen4-35b-a3b --log D:\ai\seppia\run40\run40.err.log --tag baseline1 --out baseline1.json`（key 由 `SEPPIA_API_KEY_FILE` 或默认本机 key 文件提供）。
- **不要拿旧的 208.36 做同口径对照**：那是 ctx 524288 + vision off 的旧配置；本页换了 1M + vision，先得到 180.88 的同配置短文本基线。旧 208.36 的来源/原始数据见 `docs/benchmarks.md §38` 与旧记录。

## 真 ≥1M prompt 与视觉实测

- 短文本基线不是质量门；这里只验证了「真 ≥1M prompt 能返回正确内容」以及视觉接口，不把这份档案称作推荐配置或通用 80+ 配置。
- 测试命令（生产实例 PID 8624，监听 8003；同一次启动的上一轮热身已丢弃）：

  ```powershell
  python -X utf8 configs\rtx3080-laptop-16gb\run40\longctx_probe.py `
    --repeats 72000 --needle-at 71500 --timeout 86400 `
    --out tmp\seppia_longctx_1m_response.json
  ```

  题面为合成英文重复文本，中间一处 needle `ARCHIVE REFERENCE: ZEBRA-2718.`，末尾只问该 reference；本地 4,464,183 字符 / 720,027 words。`max_tokens=40, temperature=0`。脚本用 key 文件认证。

| 指标 | 实测值 | 证据 |
|---|---:|---|
| HTTP / 正确性 | **200 / `ZEBRA-2718`**，`finish_reason=stop` | 原始响应 `docs/data/3080-seppia-run40-1m-vision-1m-needle-response.json` |
| 服务端 usage | **prompt 1,008,073**；completion 23（reasoning 13）；total 1,008,096；cached 0 | 同上 |
| prefill | **2,783.671 s（46.39 min） @ 362.14 tok/s** | `[seppia:perf]`，`1008073 / 2783.671` |
| decode | **0.550 s / 23 tokens = 41.82 tok/s** | 同上；与短文本基线同口径 |
| 总时间 | 引擎 2,784.221 s；客户端 HTTP 2,784.31 s | 同上（TTFT 2,783.671 s） |
| KV 增长 / 命中 | 增长到 **1,015,808 tokens**（GPU 1,320 MiB + host 8,920 MiB）；prefill MoE hit 37.2%，decode 91.1% | `D:\ai\seppia\run40\run40.err.log` 当时的窗口，完整派生记录见 evidence JSON |

- **验收结论：真 ≥1M token 端到端通过，但 1M 掉速 76.88%，未达到 ≤10% 的「1M 可用 / 不掉速」线。** 基线取本页同配置（ctx 1M + vision on）短文本三轮均值 **180.88 tok/s**：`(180.88 − 41.82) / 180.88 = 76.88%` 掉速。故本页只能记「长上下文能正确检索、非常慢」，**不得**把这份配置宣传为 1M 可用、1M 不掉速、通用 80+ 或推荐配置，也不得进入 headline。raw 响应里的 `timings.predicted_per_second=40.03` 含运行时开销，本表与基线统一用引擎 `decode_s` 口径。
- **一次失败尝试也保留**：首轮 `timeout=3600s`，客户端约 1 小时超时（`TimeoutError`，无 HTTP 响应，0 个 completion token）；服务端仍继续同步 prefill，约 11 小时后才到 `prefill_s=43509.493` 并以 `client_disconnected` 取消，随后 kv-shrink。这不是成功数据；原始客户端输出与引擎关键日志尾保存在 `docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json` 的 `attempt1_timeout` 字段。进程没崩，之后在 09:31 重启同配置 86400 s 的探测才成功。
- **视觉实测**：1M+视觉实例 `/v1/models` 返回 `input_modalities=["text","image"]`；发送一张 960×320、黄底蓝字 `VISION 1M` 的 PNG，请求 `max_tokens=200, temperature=0`，HTTP 200 / 1.79 s，模型回答 `VISION 1M`（usage prompt 339 / completion 51 / reasoning 45）。原始响应 `docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json`，输入图 `docs/data/3080-seppia-run40-1m-vision-image-smoke-input.png`。这是短图像 smoke，不是视觉质量评测。
- 汇总/派生证据：`docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json`（含 probe 参数、客户端耗时、引擎原始 perf 行、相同配置基线、掉速计算与失败尝试说明）。只做过这一台机器、这一条合成 prompt 的真 1M；没有跑 28 题、`bench_v2`、`qwen-local-eval` 或 `tools/acceptance.mjs`，不能声称通过任何质量门。

## 边界（必读）

- 只在这一张 RTX 3080 Laptop 16GB + 64GB RAM 机器、这一个社区 run40 二进制和这个模型量化上跑过。**不是 3080 通用配方，不是官方 v0.8.2 的复现。**
- 1M 依赖 GPU KV 之外大量 host KV/pinned expert；内存不足时可能掉到很慢或 OOM。观察到的资源峰值/进程占用见上；不要与其它应用同时占显存。
- 本页短文本是 4 请求/轮的小样本 decode 校准，不是 `tools/acceptance.mjs` 多类质量/速度验收，未跑 28 题。按 AGENTS §3.3，不能由本节声称「1M 不掉速 / 通用 80+ / 推荐配置」。
- 1M / 视觉接口能返回内容 ≠ 1M 速度验收通过；请以「真 ≥1M prompt」一节的实测数字和是否达到 ≤10% 掉速线为准。
- 本页/本目录只作 3080 Laptop 的历史实测档案；没有修改任何其它机器（2060/4090）的推荐配置。
