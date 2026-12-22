# 小白三步走：新显卡 + 没有模型，也能跑起来

> 这份教程写给**第一次折腾本地大模型**的人。不需要懂代码，照做就行。
> 想先看「这是什么、多快、准不准」→ [README](../README.md) 和 [benchmarks.md](benchmarks.md)。
> 本文 2026-12-18 验证于：**RTX 2060 6GB + i7-10700 + 48GB 内存 + Windows 11**。

---

## 0. 你要有什么

| 项 | 要求 | 说明 |
|---|---|---|
| 显卡 | **NVIDIA，6GB 显存起** | 6–8GB 能跑（我们 6GB 实测 ~75–82 tok/s）；12GB 以上更快、更稳 |
| 内存 | **32GB 起**（推荐 48GB） | 6GB 显存放不下全部专家，约 15GB 在内存里 |
| 硬盘 | **~80GB 空闲** | 引擎 + 模型 + 运行库 |
| 系统 | Windows 10/11 64 位 | Linux 也行（官方安装器同样支持） |
| 驱动 | NVIDIA 驱动 **580+** | 去 nvidia.com 或 NVIDIA App 更新 |
| 网络 | 能下载 ~30GB | 断点续传，断了下一次接着下 |

> **最低启动要求（实测口径）**：NVIDIA 6GB 显存（sm_75）· x86-64 AVX2 CPU（4核8线程起）· 32GB 内存（引擎工作集 27.4GB，推荐 48GB）· ≥40GB 空闲 **SSD**（模型放 HDD 实测仅 ~5 tok/s）· Windows 10/11 x64 · NVIDIA 驱动 580+。低于这个不保证能启动。

> 先关掉占显存/CPU 的程序（浏览器视频、游戏、其它推理程序），不然速度会掉。

---

## 1. 第一步：装引擎（官方一键安装）

引擎本体是 [PolyStrata](https://github.com/simplexai-labs/PolyStrata)（MIT，开源）。**不用自己编译**，官方有安装器。

1. 打开 https://github.com/simplexai-labs/PolyStrata → 点绿色 **Code → Download ZIP**
   （国内直连 GitHub 慢的话，用镜像：`https://gh-proxy.com/https://github.com/simplexai-labs/PolyStrata/archive/refs/heads/main.zip`）
2. 解压到**没有中文、没有空格**的目录，例如 `C:\PolyStrata`
3. 双击里面的 **`START-HERE.bat`**
   - 它会先检查你的显卡/内存/磁盘，然后自动装：Python 3.12（如没装）、引擎、模型、需要的 CUDA 库
   - 中途会问几个问题，**看不懂就直接按回车**（用推荐值）
   - 模型 ~30GB，第一次要等一会儿；中断了没关系，再双击会接着下
4. 装完会自动启动。看到它说服务就绪后，API 地址是 **`http://127.0.0.1:8080/v1`**

**等模型加载时电脑会卡 1–3 分钟（第一次最久）——正常，别关窗口。**

> 想直接装 Qwen4（本仓库测试的模型）用这条命令，而不是双击：
> ```powershell
> START-HERE.bat --family qwen4 --model UD-IQ4_XS
> ```
> 6GB 显卡推荐 `UD-IQ4_XS`（约 30GB，我们实测最快）；`UD-Q4_K_M` 更准一点但慢、也更占内存。
> 视觉（识图）给安装器加 `--vision yes` 即可。

**之后怎么用：**
- 装一个支持 OpenAI 接口的聊天软件，例如官方推荐的 [Linger](https://github.com/simplexai-labs/linger)，地址填 `http://127.0.0.1:8080/v1`；任何支持 OpenAI / Anthropic API 的软件都可以。
- 或者命令行测试（PowerShell）：
  ```powershell
  $body = '{"model":"x","messages":[{"role":"user","content":"你好，用一句话介绍你自己"}]}'
  Invoke-RestMethod 'http://127.0.0.1:8080/v1/chat/completions' -Method Post -ContentType 'application/json' -Body $body
  ```
- **下次启动**：再双击 `START-HERE.bat` 就行（加载 30–90 秒），不会重复下载；关掉窗口就是停止。
- 换模型/改设置：`START-HERE.bat --setup`

---

## 2. 第二步：模型从哪来

**官方安装器会自动下载模型**（存到它自己的目录里），所以这一步你可以完全跳过。

如果你想用**我们实测的那版**（abliterated，无审查微调，结果更好）：

| 文件 | 大小 | 下载 |
|---|---:|---|
| `UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf` | 19.11 GiB | [hf-mirror 直链](https://hf-mirror.com/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf) · [HF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf) |
| `UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf` | 10.73 GiB | [hf-mirror 直链](https://hf-mirror.com/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf) · [HF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf) |
| `mmproj-BF16.gguf`（可选，看图用） | 0.90 GB | [hf-mirror](https://hf-mirror.com/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/mmproj-BF16.gguf) |

- 页面：https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF （国内用 https://hf-mirror.com/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF ，把域名换掉即可）
- 官方原版（安装器自动下的就是它）：https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF
- 两个分片**放同一目录**，任何名字都行（`00001-of-00002` 开头那个是主分片）
- 网络不稳/想断点续传：用本仓库下载器（需要 Python）：
  ```powershell
  python tools/hf_download.py SC117/Qwen4-35B-A3B-abliterated-UD-GGUF UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf D:\models\Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf 20516282464 8
  python tools/hf_download.py SC117/Qwen4-35B-A3B-abliterated-UD-GGUF UD-IQ4_XS/Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf D:\models\Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf 11520258240 8
  ```
- 用自己下好的模型：安装时加 `--custom-gguf`：
  ```powershell
  START-HERE.bat --family qwen4 --custom-gguf "D:\models\Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf"
  ```

**量化怎么选**（同一模型，数字越小文件越小、越快、越不准）：

| 量化 | 大小 | 6GB 显卡上 | 建议 |
|---|---:|---|---|
| `UD-IQ4_XS` | ~30GB | 最快（我们实测 75–82 tok/s） | **推荐**（本仓库实测用它） |
| `UD-Q4_K_M` | ~33–38GB | 更慢（实测 64 tok/s） | 内存大、重质量时再试 |
| `UD-Q6_K_XL` / `UD-Q8_K_XL` | 更大 | 6GB 跑不动 | 别选 |

---

## 3. 第三步（可选）：套用我们的 2060 6GB 调优参数

装好能跑之后，想更快一点，可以把本仓库 [configs/rtx2060-6gb/native-8083.json](../configs/rtx2060-6gb/native-8083.json) 里的 `args` 当作参考（我们的实测数据都来自这组参数）：

```
--max-context 1048576 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16
--draft-cache-boost 2.0 --kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1
--expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k
--cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen
```


> ⚠️ **`--max-context 1048576` 只是参数上限，6GB 默认配方实测到 133K 就 `no VRAM for a prompt's buffers`。** 想更大：`--vram-reserve-mib 512` → 150K 通过；再加 `--kv-resident 32768` → 333K 通过（decode ~30 tok/s）。1M 没验证完。详见 [benchmarks.md](benchmarks.md) §27。上下文长度可在面板预设下拉里选 128K / 256K / 512K / 1M。
>
> ⚠️ **v1.6.40 起生产 8083 默认已改为 `--max-context 131072`**：`/health` 与 `/v1/models` 的 max_model_len 都报 131072。另一台电脑的 DSH 里 `contextWindow` 也设 ≤131072（还 OOM 就 65536）。之前它按 1M 设，会话堆到 487,919 token → `no VRAM for a prompt's buffers (2 MiB more)`。

- 这组参数是 **6GB 显存 + 12 线程（i7-10700）** 试出来的；`--threads` 按你 CPU 的物理核数改（8 核 → 8~12）。
- 不想动参数就不动，官方默认也能跑。
- 注意：`--dense-requant q4_k`、`--tail-skip 4`、`--cache-bias 0.5`、`--snap-dtype fp16` 是**有损**近似开关（用一点精度换速度）；我们在 89 题对照里没看到明显掉分（详见 [benchmarks.md](benchmarks.md)）。
- 更详细的参数分析在 [docs/GPU-SUPPORT.md](GPU-SUPPORT.md) 和 [configs/rtx2060-6gb/README.md](../configs/rtx2060-6gb/README.md)。

---

## 常见问题（FAQ）

**Q：第一次装要多久？**
看网速。模型 ~30GB，10MB/s 约 50 分钟；引擎、Python 等十几分钟。装过一次后启动只要 30–90 秒。

**Q：安装时电脑卡死了？**
它在把模型加载进内存/显存，正常；等 1–3 分钟（第一次最久），别关窗口。

**Q：报错 `cublas64_13.dll` 找不到？**
官方安装器会用 pip 装 NVIDIA CUDA 库（`terminal/.venv`），走安装器就不会遇到。如果你手动跑 exe，需要 CUDA 13 运行库（把 CUDA 13.x 的 `cublas64_13.dll`、`cudart64_13.dll` 等放在 exe 同目录）。

**Q：显存不够 / 报 out of memory？**
6GB 是下限。先关掉其它占显存的程序；还是不行就换 `UD-IQ2_XS` 或 `UD-Q2_K_XL` 更小的量化。

**Q：怎么知道它成功了？**
浏览器打开 `http://127.0.0.1:8080/health`，看到 `"status":"ok"`、`"loaded":true` 就是好了；或者用上面的 PowerShell 发一句“你好”，能回文字就行。

**Q：怎么让它回答快一点？**
请求里加 `"reasoning_effort": "low"`（思考减半）或 `"off"`（不思考）会明显变快——我们实测 low 时 28 题仍 28/28、思考 token 少 35%；off 时掉到 23/28，难题别关。

**Q：怎么让它更聪明？**
保持 `reasoning_effort` 为 `high`（默认）或复杂任务用 `xhigh`；别关思考。实测知识选择题（MMLU-Pro+CMMLU）：关思考 23/40 → 开思考 34/40。这个开关不影响解码速度，只影响思考 token 数（回答时间）。

**Q：能改端口吗？**
可以，启动参数/配置里改（我们生产用的是 8083，因为 8080 被别的占了）。

**Q：下载中断了怎么办？**
再双击 `START-HERE.bat` 会续传；或对模型文件用本仓库 `tools/hf_download.py`（带断点续传和 SHA 校验）。

**Q：我想用别的显卡？**
官方安装器会自动检测 NVIDIA 20/30/40/50 系列；更多显卡/架构和我们的多架构编译说明见 [GPU-SUPPORT.md](GPU-SUPPORT.md)（12 个架构已内嵌编译，但我们只在 RTX 2060 sm_75 上实测过）。

**Q：本仓库那些脚本（start-8083.ps1 / 面板 / 跑分）我能直接用吗？**
那些是按作者机器路径写死的（`D:\HarnessWork\kvmem`、`C:\kvmem-models`），不是一键通用脚本；小白先用官方安装器。想要我们的面板和自动拉起，改动量见 README 的“本机环境”一节。
（例外：**`dashboard/` 的便携面板**是仓库自带、一键可用的——注意它是 12-20 的 v1.6.17 旧极简便携版；本机 8095 跑的是 dashboard-v3（v1.6.79 起「引擎 N/3」）。看到「便携面板 v1.6.17」= 旧版页面——双击 `dashboard\创建桌面快捷方式.cmd` 或 `dashboard\一键打开面板.cmd`，见 README「🖥 面板（一键打开）」一节。）

---

## 还是不会？

把报错信息（窗口里的红字、整个最后几行）截图/复制，发 issue：https://github.com/lilipublic/BigFatFishEngine/issues
