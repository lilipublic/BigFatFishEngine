# 一键部署（Windows · RTX 2060 6GB）

> ## 👉 直接下载 [BigFatFish2060-Setup.exe](https://raw.githubusercontent.com/lilipublic/BigFatFishEngine/main/BigFatFish2060-Setup.exe)，双击就行，别的它会自动拉。
>
> 双击后它会：**检查本机**（GPU/内存/磁盘/Python）→ **检查安装目录**（缺什么拉什么）→ 下引擎 + 模型 + 配置 → 写配置 → 启动 8083 → 等 `/health` loaded。**以后再双击 = 直接启动。**
>
> ⚠️ **SmartScreen 提示（正常现象）**：这个 EXE 没有代码签名证书，浏览器下载会带 Mark-of-the-Web，双击时 Windows 可能弹「**Windows 已保护你的 PC**」。点 **更多信息** → **仍要运行** 即可。它不是病毒——源码就是 [deploy/BfeSetup.cs](../deploy/BfeSetup.cs)（~90 行 C#），可用下面的命令自己重编核对。

## 一键部署会做什么

1. **机器检查**：内存、`nvidia-smi` 的显卡与显存（≥ 6GB）、目标盘空闲（~75GB）、Python 3.10+。
2. **扫描 catalog**（`catalog/engines.json`）→ **自动选默认档 128K native（poly15，87.14 tok/s；一键=官方 poly18+stage-lend env ≈ poly15，bk148 打平）**。想装 256K/512K：`-Engine rtx2060-poly18mod-basinkv-int8`。
3. 下载 **PolyStrata v0.2.20-poly.18 官方 Windows x64 (CUDA 13) release**（`strata-poly-windows-x64-932700327a247a50.zip`，141,403,554 B）→ 解压到 `<安装目录>\engine\poly18`。
   - 官方 release 按 **sm_75;86;89;120** 编译 → RTX 2060（sm75）**原生运行**（含 sm75 SASS，非 JIT）。
   - **为什么是 poly18 官方 release 而不是我们的 poly18-mod？** poly18-mod 与上游 poly18 只差**一处默认**（stage-lend decode 默认 ON，见 [docs/benchmarks.md](benchmarks.md) §114）。官方 release 这个开关默认 OFF，所以部署写在配置里的 `"env": {"STRATA_POLY_STAGE_LEND_DECODE": "1"}` 把它打开 → **行为等同 poly18-mod**，且用的是官方、可校验的引擎（无需我们自己托管二进制）。
4. 下载 **PolyStrata poly.18 源码 zip**（tag `v0.2.20-poly.18`）→ 取 `terminal\serve.server`。
5. 下载 **UD-IQ4_XS abliterated 模型**两片（32.0GB）→ `<安装目录>\models\UD-IQ4_XS\`：
   - `Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf` 20,516,282,464 B · sha256 `7cfc30e5…`
   - `Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf` 11,520,258,240 B · sha256 `419b9385…`
   - `curl.exe -L --fail -C -` 断点续传；下完 `Get-FileHash -Algorithm SHA256` 校验（不符会 throw，不放行）。
6. 写 `<安装目录>\config\native-8083.json`：来自 `configs/rtx2060-6gb/native-8083.json` 的 2060 实测配方（`--max-context 131072` + `env.STRATA_POLY_STAGE_LEND_DECODE=1`；把 model / expert-profile / exe / cwd / log 换成本机路径；去掉 vision）。
7. 写 `<安装目录>\一键启动.cmd`。
8. 启动 **8083**（`python -m serve.server --engine strata --config … --port 8083 --host 127.0.0.1`），等 `/health.loaded`。
9. 就绪：API `http://127.0.0.1:8083/v1`。

## 实测数字（RTX 2060 6GB · Qwen4-35B-A3B abliterated UD-IQ4_XS）

| 档位 | decode 中位 (tok/s) | 说明 |
|---|---|---|
| **128K native（默认）** | **87.14** | m400 3×400 取中位；poly15 无 --batch（一键=官方 poly18+env ≈ poly15） |
| 256K BasinKV int8 | **69.7** | 真 220K prompt（bk136 同批 A/B）|
| 512K BasinKV int8 | **66.4** | 真 445K prompt（bk137 同批 A/B）|
| 1M wht_int4 | 57.4（legacy）| 1M 暂停；poly15 时代，未在 poly18-mod 复测 |

> stage-lend（decode 时把空闲 staging VRAM 借给 expert cache）实测增益：512K 63.6→66.4（+4.4%）、256K 64.1→69.7。原始数据与口径：[docs/benchmarks.md](benchmarks.md) §114。

## 需要

| 项 | 要求 |
|---|---|
| 系统 | Windows 10/11 x64 |
| 显卡 | NVIDIA，≥ 6GB 显存（实测卡：RTX 2060 6GB，sm_75）|
| 驱动 | NVIDIA 580+（`nvidia-smi` 在 PATH）|
| 内存 | ≥ 32GB（48GB 推荐）|
| 磁盘 | ≥ 75GB 空闲 SSD（模型 32GB + 引擎/terminal + 余量）|
| Python | **3.10+ 在 PATH**（`python.exe`）。没有的话先跑官方 PolyStrata 的 `START-HERE.bat` 让它装 Python 3.12；或用 python.org 安装并勾 Add to PATH |
| 网络 | 能访问 GitHub（下引擎 ~135MB + 源码）；模型走 `hf-mirror.com`（国内快，可换 `huggingface.co`）|

## EXE 怎么工作 / 手动参数

`BigFatFish2060-Setup.exe`（源码 [deploy/BfeSetup.cs](../deploy/BfeSetup.cs)，用 .NET Framework 自带 csc.exe 编，~8KB）：

```
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:exe /r:System.dll /out:BigFatFish2060-Setup.exe deploy\BfeSetup.cs
```

- 先把部署需要的小文件（oneclick/start 两个 ps1、catalog、configs、expert profile）从仓库拉到 `%USERPROFILE%\BigFatFish2060\repo\`（GitHub raw；失败自动回退 jsDelivr CDN）。
- **第一次**（安装目录没配置）→ 跑 `oneclick-2060.ps1`（下引擎 + 模型 + 写配置 + 启动）。**以后再双击**（已有配置）→ 跑 `start-2060.ps1`（只启动）。
- 重的大件（引擎 zip 135MB、模型 32GB）由 ps1 用 `curl` 断点续传下载，**不在 EXE 里**（所以 EXE 只有 ~8KB）。

不用 EXE、手动跑：`powershell -ExecutionPolicy Bypass -File deploy\oneclick-2060.ps1 [参数]`

- `-InstallDir <目录>`（默认 `%USERPROFILE%\BigFatFish2060`；别放快满的盘）
- `-Engine <id>`（默认自动选 catalog 的 default 档；256K/512K = `rtx2060-poly18mod-basinkv-int8`）
- `-Mirror hf-mirror.com`（可换 `huggingface.co`）
- `-ModelPath <已有 model shard1 路径>` → 不下载模型，直接用已有文件
- `-SkipModel` / `-SkipEngine`（假设已有）· `-NoStart`（只部署不启动）

`deploy\start-2060.ps1 -InstallDir <目录> [-Port 8083] [-WaitSeconds 300]`：单独启动已部署的引擎（`一键启动.cmd` / EXE 第二次双击就是调它）。

## 依赖 / CUDA 运行时

- Python 依赖：`terminal\requirements.txt` 的包（numpy/jinja2/regex/pyyaml/tqdm/requests/pillow/psutil…），缺就 `python -m pip install -r …`。
- **cublas64_13.dll / cudart64_13.dll**：若 exe 同目录没有，会 `python -m pip install nvidia-cublas==13.0.2.14 nvidia-cuda-runtime==13.0.96`，并把 `site-packages\nvidia\cu13\bin\x86_64` 加进本进程 PATH 后再启动（和官方 PolyStrata setup 用的版本一致）。
  - 缺 DLL 时的原报错：`exit code 0xC0000135` / `cublas64_13.dll not found`。

## 已验证（2026-12-26，RTX 2060）

- **脚本语法**：`oneclick-2060.ps1` / `start-2060.ps1` Parser **0 错误**（UTF-8 BOM，Windows PowerShell 5.1 可读中文）。
- **配置生成**：`-SkipEngine -SkipModel -ModelPath <真模型> -NoStart`（engine/terminal 用占位）→ 生成 `config\native-8083.json`：`--max-context 131072`、**`env.STRATA_POLY_STAGE_LEND_DECODE=1`**、无 vision、exe/cwd/log 为本机路径 ✓；`一键启动.cmd` ✓。
- **自动选档**：不带 `-Engine` 时自动选 catalog 的 default（128K poly18-mod），不再交互 ✓。
- **EXE**：csc.exe 编译通过（~8KB）；下载 / 选档 / 启动逻辑见 [deploy/BfeSetup.cs](../deploy/BfeSetup.cs)。
- **下载 URL**：poly18 win zip（141,403,554 B）与 poly.18 源码 zip 均 HTTP 200 ✓。
- **未验证（要干净机器才能测）**：从零的完整链路（引擎 135MB + 源码 + 模型 32GB）端到端下载 + 首次启动 loaded。本机到 GitHub 只有 ~20KB/s，模型没在干净机器重下；sha256 不符脚本会 throw 不放行。**poly18 官方 release 引擎的 decode 数字未在干净机器复测**——表中 79.65/69.7/66.4 来自 poly18-mod / poly18+stage-lend 的实测（§114）；官方 release 与 poly18-mod 同源、含 sm75 SASS、只差 stage-lend 默认（已用 env 打开），应当一致，但按数据纪律这里如实标「未复测」。

## 常见问题

- **SmartScreen「Windows 已保护你的 PC」**：未签名 exe 的正常提示 → **更多信息** → **仍要运行**。不放心可自己用 csc.exe 重编 [deploy/BfeSetup.cs](../deploy/BfeSetup.cs) 核对。
- **下载很慢/断了**：`curl -C -` 断点续传，脚本重试 5 次；重跑会从已下字节继续（大小相等就跳过）。GitHub 慢可挂代理；模型走 hf-mirror.com（国内快）。
- **SHA256 不符**：脚本 throw，删掉对应 gguf 重下（别用坏文件）。
- **8083 未就绪**：看 `<InstallDir>\logs\server.out.log` / `server.err.log` / `native-8083.log`。
- **显存/内存不够**：确认 ≥6GB 显存、≥32GB RAM，关掉其它占显存的程序。
- **每次都要双击**：重启后 8083 不会自己起来；双击 `一键启动.cmd`（或 EXE），等 1–3 分钟加载。