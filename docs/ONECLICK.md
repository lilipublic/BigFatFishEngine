# 一键部署（Windows · RTX 2060 6GB）

> 目标：**下载仓库 → 双击 `一键部署.cmd` → 自动下引擎 + 模型（32GB）→ 写配置 → 启动 8083 → 能聊天**。
> 入口：仓库根 **`一键部署.cmd`**（手动跑：`powershell -ExecutionPolicy Bypass -File deploy\oneclick-2060.ps1`）
> 以后每次启动：**`一键启动.cmd`**（或在安装目录里双击生成的 `一键启动.cmd`）。

## 一键部署会做什么
1. **机器检查**：内存、`nvidia-smi` 的显卡与显存（≥ 6GB）、目标盘空闲（~75GB）
2. 下载 **PolyStrata v0.2.20-poly.15 Windows x64**（官方 GitHub release zip，121,144,848 B）→ 解压到 `<安装目录>\engine\poly15`
3. 下载 **PolyStrata 源码 zip**（tag `v0.2.20-poly.15`）→ 取 `terminal\serve.server`
4. 下载 **UD-IQ4_XS abliterated 模型**两片（32.0GB）→ `<安装目录>\models\UD-IQ4_XS\`
   - `Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf` 20,516,282,464 B · sha256 `7cfc30e5…`
   - `Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf` 11,520,258,240 B · sha256 `419b9385…`
   - 用 `curl.exe -L --fail -C -` 断点续传；下完 `Get-FileHash -Algorithm SHA256` 校验（不符会 throw）
5. 写 `<安装目录>\config\native-8083.json`：来自 `configs/rtx2060-6gb/native-8083.json` 的 2060 实测配方（`--max-context 131072`，把 model / expert-profile / exe / cwd / log 换成本机路径；去掉 vision）
6. 写 `<安装目录>\一键启动.cmd`
7. 启动 **8083**（`python -m serve.server --engine strata --config … --port 8083 --host 127.0.0.1`），等 `/health.loaded`
8. 就绪：API `http://127.0.0.1:8083/v1`

## 需要
| 项 | 要求 |
|---|---|
| 系统 | Windows 10/11 x64 |
| 显卡 | NVIDIA，≥ 6GB 显存（实测卡：RTX 2060 6GB，sm_75）|
| 驱动 | NVIDIA 580+（`nvidia-smi` 在 PATH）|
| 内存 | ≥ 32GB（48GB 推荐）|
| 磁盘 | ≥ 75GB 空闲 SSD（模型 32GB + 引擎/terminal + 余量）|
| Python | **3.10+ 在 PATH**（`python.exe`）。没有的话先跑官方 PolyStrata 的 `START-HERE.bat` 让它装 Python 3.12；或用 python.org 安装并勾 Add to PATH |

## 参数
`powershell -ExecutionPolicy Bypass -File deploy\oneclick-2060.ps1 [参数]`
- `-InstallDir <目录>`（默认 `%USERPROFILE%\BigFatFish2060`；路径别放 C 盘满的盘）
- `-Mirror hf-mirror.com`（默认；可换 `huggingface.co`）
- `-ModelPath <已有 model shard1 路径>` → 不下载模型，直接用已有文件
- `-SkipModel` / `-SkipEngine`（假设已有）
- `-NoStart`（只部署不启动）

`deploy\start-2060.ps1 -InstallDir <目录> [-Port 8083] [-WaitSeconds 300]`：单独启动已部署的引擎（`一键启动.cmd` 就是调它）。

## 依赖 / CUDA 运行时
- 依赖：`terminal\requirements.txt` 的包（numpy/jinja2/regex/pyyaml/tqdm/requests/pillow/psutil…），缺就 `python -m pip install -r …`
- **cublas64_13.dll / cudart64_13.dll**：若 exe 同目录没有，会 `python -m pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96`，并把 `site-packages\nvidia\cu13\bin\x86_64` 加进本进程 PATH 后再启动（和官方 PolyStrata setup 用的版本一致）。
  - 缺 DLL 时的原报错：`exit code 0xC0000135` / `cublas64_13.dll not found`。

## 已验证（2026-12-23，2060）
- 脚本语法：Parser 0 错误。
- 配置生成：`-SkipEngine -SkipModel -ModelPath <真模型>`（engine 用 hardlink、terminal 复制）→ 生成 `config\native-8083.json`（max_context 131072、无 vision）、`一键启动.cmd`。
- 启动：先停 8083 → 跑 `deploy\start-2060.ps1` → 第一次因缺 cublas64_13.dll 失败 → 加 CUDA wheels 安装 + PATH 后 → **8083 loaded, max_context=131072，耗时 109s**（含 pip 下 nvidia-cublas 401.9MB）→ 之后 `harness.py restore` 还原生产 8083。
- **未验证**：从零的下载链路（release zip 121MB / 源码 zip / 模型 32GB）：本机到 GitHub 只有 ~20KB/s，模型没在干净机器上重下；所以「新机器首次一键」的端到端还没实测。若 sha256 不符脚本会 throw 不放行。

## 常见问题
- **下载很慢/断了**：`curl -C -` 断点续传，脚本重试 5 次；重跑会从已下字节继续（大小相等就跳过）。
- **SHA256 不符**：脚本 throw，删掉对应 gguf 重下（别用坏文件）。
- **8083 未就绪**：看 `<InstallDir>\logs\server.out.log` / `server.err.log` / `native-8083.log`。
- **显存/内存不够**：确认 ≥6GB 显存、≥32GB RAM、别的占显存的程序关掉。
- **每次都要 `一键启动.cmd`**：重启后 8083 不会自己起来；双击 `一键启动.cmd`（等 1–3 分钟加载）。
