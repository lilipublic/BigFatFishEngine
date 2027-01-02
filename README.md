<div align="center">

<img src="docs/assets/bfe-icon-512.png" width="132" height="132" alt="大肥鱼引擎图标">

# 大肥鱼引擎 · BigFatFish Engine

**一张 6 GB 老显卡，在本地跑 Qwen4-35B-A3B。** 生产 8083 默认档 = **poly18-mod + BasinKV int8（stage-lend ON）**：**真 128K 上下文 84 · 256K 69.7 · 512K 67 tok/s**（needle 真 prompt）。m400 短屏最佳 = poly15 native 87.14（短≠长上下文，已标 legacy）。**按上下文点一下选最优（2060 面板 4 个档位按钮）：128K / 256K / 512K → BasinKV int8，1M → wht_int4 legacy**。3 个引擎可选：poly18-mod / KVMem v0.20.poly1 / sm75 seppia v0.6.4（面板「引擎 N/3 ▾」，各带优/劣）。

> **基于 PolyStrata v0.2.20-poly.18（MIT）修改**（poly18-mod：stage-lend 默认 ON）；另参考 KVMem v0.20（Apache-2.0）。

> **功能来源表（用了哪些其他引擎的功能、哪些还没实装、怎么换机复现）→ [docs/2060-ENGINE-FEATURES.md](docs/2060-ENGINE-FEATURES.md)**上游版权与许可见 [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md) · 合规自查看 [docs/LICENSE-AUDIT.md](docs/LICENSE-AUDIT.md)。

[![License](https://img.shields.io/badge/License-AGPL--3.0-16a34a)](LICENSE)
![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20Linux-475569)
![GPU](https://img.shields.io/badge/GPU-RTX%202060%206GB%20tested-0f766e)
![Speed](https://img.shields.io/badge/128K-84%20tok%2Fs-2563eb)

[小白三步走](docs/QUICKSTART.md) · [实测数据](docs/benchmarks.md) · [**版本迭代**](docs/ITERATIONS.md) · [**AI 更新规则**](AGENTS.md) · [GPU 支持](docs/GPU-SUPPORT.md) · [模型下载](#模型下载)

</div>

> **版本：v1.6.177** · **版本迭代说明 → [docs/ITERATIONS.md](docs/ITERATIONS.md)** · 更新点见 [CHANGELOG.md](CHANGELOG.md) · 声明核对见 [docs/VERIFICATION.md](docs/VERIFICATION.md) · 上库门禁 `node tools/upload_gate.mjs`（[AGENTS §3.3](AGENTS.md)）

> 📌 **2026-12-30 最新口径**：128K 中位 **84**（最高 **93 tokens/s**）· 256K 69.7 · 512K **67** · 1M **57**（legacy）。旧 74.4 / 66.4 / 57.4 为 12-27 记录（docs/benchmarks.md §117）；新口径来源：用户 2026-12-30 更正，原始 JSON 待补录。

---

> [!TIP]
> **第一次折腾本地大模型？** 直接看 **[docs/QUICKSTART.md](docs/QUICKSTART.md)**（小白三步走）：从下载引擎、下载模型、改配置到聊天，全流程带截图级说明 + 常见问题。本文是给折腾党看的数据和细节。

## ⚡ 一键部署（Windows · RTX 2060 6GB）

> ### 👉 直接下载 [BigFatFish2060-Setup.exe](https://raw.githubusercontent.com/lilipublic/BigFatFishEngine/main/BigFatFish2060-Setup.exe)，双击就行，别的它会自动拉。
> ⚠️ 未签名 exe：浏览器下载后双击可能弹 SmartScreen「Windows 已保护你的 PC」→ **更多信息** → **仍要运行**（正常现象；源码 [deploy/BfeSetup.cs](deploy/BfeSetup.cs) 可用 csc.exe 自编核对）。

双击 EXE → **检查本机**（GPU/内存/磁盘/Python）→ **检查安装目录**（每次刷新小文件）→ 下 PolyStrata poly18 官方引擎 + stage-lend env（= poly18-mod 行为）+ terminal 源码 → **模型**：默认下 UD-IQ4_XS 2 片 32.0GB（sha256）；**已有本地 Qwen4-35B-A3B GGUF 就直接用（自动扫描/按提示选，或 `-ModelPath <gguf>`，不下 32GB）** → 自动选 catalog 默认档 BasinKV int8 ctx131072（128K 84 / 256K 69.7 / 512K 67 / 1M 57 legacy）→ 写 8083 配置 → 启动 → 等 `/health` loaded。**以后再双击 = 直接启动。** 也可用仓库里的 `一键部署.cmd`（效果相同）。详见 [docs/ONECLICK.md](docs/ONECLICK.md) · [docs/CATALOG.md](docs/CATALOG.md)。
> 需要：Windows 10/11 x64 · NVIDIA 驱动 580+ · ≥6GB 显存 · ≥32GB 内存（48GB 推荐）· ≥75GB 空闲磁盘 · **Python 3.10+ 在 PATH** · 能访问 GitHub（下引擎；模型走 hf-mirror）。
> 📁 **自定义安装/下载位置**：双击后会先问安装目录——引擎、模型、缓存、repo 文件**全部放在你选的目录**；直接回车 = 默认 `C:\Users\<你>\BigFatFish2060`，或输入/粘贴自定义路径（如 `D:\BigFatFish2060`，该盘需 ≥75GB 空闲）；也可命令行 `BigFatFish2060-Setup.exe -InstallDir D:\BigFatFish2060` 跳过询问。直接运行脚本时可传 `-InstallDir D:\BigFatFish2060`。

## 📋 版本迭代说明

**完整版本时间线 + 每次性能迭代的实测 → [docs/ITERATIONS.md](docs/ITERATIONS.md)** · 逐版本变更 → [CHANGELOG.md](CHANGELOG.md)

| 版本 | 日期 | 一句话 |
|---|---|---|
| **v1.6.177** | 2027-01-02 20:35 | **安装器支持自定义安装/下载目录**：BigFatFish2060-Setup.exe 启动先提示设备安装路径（默认 C:\Users\<你>\BigFatFish2060 回车沿用，也可输入/粘贴 D:\BigFatFish2060 等任意目录；引擎/模型/缓存/repo 全放所选目录，该盘需 ≥75GB 空闲），支持 -InstallDir <dir> 跳过提示；重新编译 exe | deploy/BfeSetup.cs · BigFatFish2060-Setup.exe · README | csc.exe 编译通过（exe 11776B）；未跑完整下载流程 |
| **v1.6.176** | 2027-01-02 17:55 | **4090 面板清 2060 残留：/splash → 302 到 /、页脚口径 /v1/stats + /v1/logs、删不可达的 2060 旧 handler** | dashboard/dashboard-v3-4090.mjs · docs/DASHBOARD-STANDARD.md | 8097 smoke：/splash 302、/api/mode unavailable、POST /api/update ok:false；upload_gate PASS |
| **v1.6.175** | 2027-01-02 17:46 | **4090 面板换新：dashboard-v3-4090.mjs（2060 v1.6.174 面板基线 + 4090 模块）；旧 dashboard-v3.mjs 删除** | dashboard/dashboard-v3-4090.mjs · dashboard/open-dashboard-4090.ps1 · docs/DASHBOARD-STANDARD.md · README.md | 8097 临时实例 API smoke 全 200；无头 Edge 截图 524,288 / 5 引擎 / 467 tok/s；upload_gate PASS |
| **v1.6.174** | 2027-01-01 22:01 | **docs/2060-ENGINE-FEATURES.md 增补「选型原则（2027-01-01 实测汇总）」：KVMem+X 最能充分利用硬件；MoE→KVMem+PolyStrata、dense→KVMem+ninfer；不用过度压精度换速度；量化类实验（UD3.5/engram/SM75_PERF/poly19 exe）均未超基线 81.45** | docs/2060-ENGINE-FEATURES.md | —（文档） |
| **v1.6.173** | 2027-01-01 14:00 | **4090 256K 最快仍是 seppia v0.7.0（c4 中位 393.7 tok/s）；查清 0.8.6/0.9.0 更慢原因（moe_mma=OFF / 专家槽只剩 106）；seppia070.json → 512K c4 配置** | configs/rtx4090-24gb/seppia070.json · docs/BENCH-4090.md | 256K 套件 c4 393.7；upload_gate PASS |
| **v1.6.172** | 2027-01-01 13:23 | **修「重跑一键部署仍是旧面板代码」：open-panel 发现旧面板在跑先停掉再起新面板（确保加载新 dashboard；旧 ENOENT bug 不再复现）** | deploy/open-panel-2060.ps1 | 临时 InstallDir + PanelPort 8099 实测：第二次运行会换新 PID、/api/status 200；upload_gate PASS |
| **v1.6.171** | 2027-01-01 01:51 | **新增 docs/2060-ENGINE-FEATURES.md：2060 定制引擎「功能来源表」— 已用上的其他引擎/上游功能（PolyStrata poly18-mod+stage-lend、BasinKV、KVMem、seppia、月下雪之奶配方）+ 未实装可借鉴清单（Unsloth Studio/ninfer/engram-Q8_0/poly.19）+ 换机复现步骤** | docs/2060-ENGINE-FEATURES.md · README | —（文档） |
| **v1.6.170** | 2027-01-01 00:00 | **部署版 native 预设模板优先用部署机实际 config\native-8083.json（仓库 configs 模板含作者机路径，仅兜底）** | dashboard/dashboard-v3-2060.mjs | —（node --check；开发 8097 预设 6 个正常；upload_gate PASS） |
| **v1.6.169** | 2026-12-31 23:59 | **清掉面板剩余写死开发机路径（/api/update、optimize、presets 模板、bench、model、engine-mode、dayu）；部署版改为明确提示/走 Setup** | dashboard/dashboard-v3-2060.mjs | —（node --check；模拟部署 8098 各接口 ok:false 明确提示；开发 8097 正常；upload_gate PASS） |
| **v1.6.168** | 2026-12-31 23:24 | **修面板「启动引擎」在部署版 ENOENT：kvmem 路径不再写死开发机，部署版改走 deploy\start-2060.ps1** | dashboard/dashboard-v3-2060.mjs · deploy/open-panel-2060.ps1 |
| **v1.6.167** | 2026-12-30 21:02 | **修面板「一键更新」的自动重启：cmd /c start 脱离启动 PowerShell + update.log/update-restart.log；实测 8095 换新 PID 正常** | dashboard/dashboard-v3-2060.mjs · kvmem/monitor/dashboard-v3.mjs |
| **v1.6.166** | 2026-12-30 21:01 | **面板加「⬇ 一键更新」：从 GitHub 仓库 git pull 最新版本，自动同步面板文件并重启 8095 面板** | dashboard/dashboard-v3-2060.mjs · kvmem/monitor/dashboard-v3.mjs |
| **v1.6.165** | 2026-12-30 18:00 | **一键部署修下载：Get-RemoteFile 的 curl 加 `--ssl-no-revoke`，修 Windows 报 CRYPT_E_NO_REVOCATION_CHECK / exit 60 下载引擎失败；重编 Setup.exe** | deploy/oneclick-2060.ps1 · deploy/BfeSetup.cs |
| **v1.6.164** | 2026-12-30 14:21 | **GitHub 首页顶部展示大肥鱼图标（README 居中图标 + docs/assets/bfe-icon-512.png）；本机桌面快捷方式图标刷新为 bfe.ico** | README · docs/assets/bfe-icon-512.png |
| **v1.6.163** | 2026-12-30 14:15 | **桌面图标换新：Q 版大肥鱼抱碗白米饭（PH3 光影重塑 V5.1，透明底 512 PNG + 多尺寸 .ico）；快捷方式 IconLocation 指向 bfe.ico；安装包 RepoFiles 加入图标并重编 Setup.exe（9,728 B）** | dashboard/bfe.ico · dashboard/bfe-icon-512.png · deploy/create-shortcut-2060.ps1 · deploy/BfeSetup.cs |
| **v1.6.162** | 2026-12-30 13:29 | **数据口径更新（用户 2026-12-30 更正）：128K 中位 84（最高 93 tokens/s）· 256K 69.7 · 512K 67 · 1M 57 legacy；README/catalog/benchmarks §118 同步；显示统一 tokens/s** | README · catalog/engines.json · docs/benchmarks.md §118 · docs/ONECLICK.md · docs/DASHBOARD-STANDARD.md · docs/CATALOG.md |
| **v1.6.161** | 2026-12-30 13:14 | **识图放 CPU：一键部署保留视觉头 vision.gpu=false（strata-vision.exe 走 CPU 不占 6GB 显存）+ 自动下载 mmproj-BF16.gguf（sha256 校验）+ -NoVision 开关** | deploy/oneclick-2060.ps1 · docs/ONECLICK.md |
| **v1.6.160** | 2026-12-30 13:03 | **启动动画「大肥鱼开饭」：按人设卡做鲸鱼娘启动画面（端白米饭 → GPU 电饭煲蒸饭 → 开饭）；真实 /api/status 驱动（就绪短版 / 蒸饭循环 / 糊锅提示），可跳过可静音；快捷方式先播 /splash 再进面板** | dashboard/splash.html · dashboard/dashboard-v3-2060.mjs · deploy/open-panel-2060.ps1 · deploy/open-dashboard.ps1 · deploy/BfeSetup.cs |

> 版本表只列**最新 5 个**（其余 144 个已移出）→ **完整版本名单：[docs/ITERATIONS.md](docs/ITERATIONS.md)** · 旧 CHANGELOG 原文 → [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md)

**性能迭代一览（历史记录，12-19；当时 m400 基线 81.94）**：第 1 轮 v1–v8 全无提升；第 2 轮 v9–v20 里 `--cache-bias 0.6` 84.64 / `0.7` 85.66 / `0.9` 86.46（质量门待测）、`--cache-bias 1.2` **87.79** 但 28 题 16/28 → 否。**当时生产配置不变（默认（视频配方））。** **当前（v1.6.152）：128K 87.14 · 256K 69.7 · 512K 67 · 1M 57（legacy）· prefill 16K 922.4。**

**大肥鱼引擎（BigFatFish Engine）= 这台机器的「引擎选择器」+ 每台机器的最优解。** 对每台机器（RTX 2060 6GB / ThinkBook 4060 8GB / RTX 4090 24GB / 3080 Laptop 16GB …）先比较各家引擎/内核的长处（PolyStrata 原版 / sm75 seppia / KVMem / …）：**能缝到一起就缝——把各家的优点合成一个最优解（最好）；缝不了，就直接给出这台机器的最优解**（最快的引擎 + 最优配置 + 实测）。别人能照着型号套上。所以它可以叫「引擎」，也可以叫「引擎库」/「引擎选择器」。

> **这个引擎库是由什么组成的？**
>
> - **内核 + 引擎（按机器定，取最优）**：[PolyStrata](https://github.com/simplexai-labs/PolyStrata) **v0.2.20-poly.18 + 我们的 stage-lend fork poly18-mod**（MIT 上游；改了 2 处默认）· **sm75 seppia v0.6.4**（2060 sm75 兼容层）· **KVMem v0.20** · Basalt（4090 试过，不采用）… 每台机器选它最快的那套。
> - **参数配方来源**：B 站 UP 主 **月下雪之奶** 的 6G 跑 Qwen4 poly15 配方（[BV1JzUhzoEsU](https://www.bilibili.com/video/BV1JzUhzoEsU/)：关 KVMem 走原生 poly.15、`--snap-dtype fp16`、`--draft-cache-boost 2.0` 等）。
> - **我们改了什么**：每台机器的适配配置与启动脚本、看门狗加载宽限、更新前冒烟 + 自动回滚、15 项预检、命名预设、多架构 exe、全部实测（[docs/benchmarks.md](docs/benchmarks.md)）。
> - **改造者（B 站号）**：**冥河老师145** · uid 498677379 · https://space.bilibili.com/498677379

**[B站视频 · 6G显存跑Qwen4：换引擎+两个开关，从60干到80+](https://www.bilibili.com/video/BV1sEUVzEEA4)**

## 🖥 面板（一键打开 · 部署/克隆后就有）

> ⚠️ **两个面板别搞混**：本机 8095 跑的是 **dashboard-v3**（完整版，v1.6.79 起「引擎 N/3」可选引擎，数据来自 8083 /metrics）。仓库里的 **`dashboard/panel.mjs`（便携面板 v1.6.17，12-20 的极简旧版）** 是另一份页面（单文件、只看状态/跑 m400，**不是**本机 8095 那个）——看到「便携面板 v1.6.17」就说明开的是旧版。两者默认端口都是 8095，别同时开。
>
> 🧭 **2060 的本机版是 `dashboard/dashboard-v3-2060.mjs`**（线上 `D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs`）：3 引擎列表+优/劣、4 个档位按钮、大肥鱼工作台 `BFE_DAYU=1` 才显示。**4090 特供** 是 `dashboard/dashboard-v3-4090.mjs`（v1.6.175 起以 2060 同款新面板为基线；旧 `dashboard-v3.mjs` 已删）。修改前先读 [docs/DASHBOARD-STANDARD.md](docs/DASHBOARD-STANDARD.md)（按机型定制版统一标准：归属 / 规则 / 自检表 / 发版）。

> 🟢 **4090 特供版（v1.6.175 起 = `dashboard/dashboard-v3-4090.mjs`，2060 v1.6.174 面板基线 + 4090 模块）**：本面板专给 4090 —— 引擎 5 选 1 列表（`引擎 N/5 ▾：label`；点开每项写 优 / 劣 实测数字 + `← 当前`，输入编号才切；★ = `best: true` 的 **seppia070 = 4090 最优解**：seppia v0.7.0 · 512K ctx · hybrid DFlash2 · fp8 KV · vision，4090 256K 最快 c4（256K 套件中位 393.7；旧 1M 口径 n=15 中位 429.8 / mean 546.9 已取代））。其它 4 个：seppia、seppia_run40、seppia082、strata（优/劣 见列表 + docs/DASHBOARD-STANDARD.md §4）。切换/启停走 `bfe_engine.py use|stop`，跑分走 `tools/bench_fair.py`；2060 的引擎与「一键优化·极速稳准档·预设」已隐藏。无 /metrics 时回退 `/v1/stats` + `/v1/logs`；`MODEL_ROOTS` 加 `D:\seppia\models`；`BFE_API` / `BFE_WLOG` / `BFE_MODEL_ROOTS` 可覆盖。启动：`node dashboard/dashboard-v3-4090.mjs`（8095；`BFE_API` 默认 `http://127.0.0.1:8080`）。※ 速度大数字门槛 ≥50 token（bench 的 100-token 回答计入）；1M needle 压测后 0.7.0 会掉速（~430→~260），重启引擎即恢复（实测 412.8）。

**部署完看不到页面？** 现在仓库自带一个便携面板，一键就能打开：

1. 双击 `dashboard\创建桌面快捷方式.cmd` → 桌面出现 **大肥鱼面板** 图标
2. 双击桌面「大肥鱼面板」→ 自动在后台起面板（没有黑窗口）→ 打开浏览器 `http://127.0.0.1:8095/`
3. 不想建快捷方式也行：直接双击 `dashboard\一键打开面板.cmd`

面板显示：**引擎状态 / 模型 / 上下文上限 / m400 解码速度（点按钮跑 3×400）/ 网关接入参数**。
- **完整版面板**：`dashboard/dashboard-v3-2060.mjs`（2060 本机 8095 在跑的那个，吃 8083 的 `/metrics`）+ **4090 专用版 `dashboard/dashboard-v3-4090.mjs`**（v1.6.175 起，2060 v1.6.174 面板基线 + 4090 模块；无 /metrics 时自动回退 `/v1/stats` + `/v1/logs`）：解码速度曲线 / 专家缓存命中 / 显存 / 上下文 / 最近请求 / 引擎参数 / 看门狗日志（路径按作者机器写的，需要 `D:\HarnessWork\kvmem\...`）
- 仓库自带的**便携版**（`dashboard/panel.mjs`，单文件 node，无外部依赖），**不依赖** `D:\HarnessWork\kvmem` 作者路径
- 改端口/API：环境变量 `BFE_PORT`（默认 8095）、`BFE_API`（默认 `http://127.0.0.1:8083`）、`BFE_NODE`（node 路径）
- 前提：引擎已按 docs/QUICKSTART.md 起在 8083（面板本身不启动引擎）
- 本机现状（v1.6.158）：8083 = poly18-mod + BasinKV int8 loaded（ctx 131072，当前 128K 档）；真 128K 84 · 256K 69.7 · 512K 67 · 1M 57（legacy）。面板显存/内存改用系统真值来源，口径见 [docs/DASHBOARD-STANDARD.md](docs/DASHBOARD-STANDARD.md)。
- 面板修正（v1.6.55）：没有「本次启动样本」时**不再显示「上次 87.3」**（那是 PolyStrata 旧会话的数，会误导）；「最近请求」只列本次启动的。v1.6.96 起门槛 ≥50 token（100-token 跑分也计入）。

## 实测（RTX 2060 6GB · i7-10700 · 48 GB DDR4-2933 · Windows 11 · CUDA 13.5）

| 项 | 结果 |
|---|---|
| **decode 速度**（真 prompt needle）| **128K 84** · 256K **69.7** · 512K **67**（poly18-mod + BasinKV int8 + stage-lend）；1M **57**（wht_int4，legacy）；m400 短屏（poly15 native，旧口径）= 87.14 |
| 上下文 | `--max-context` 可设 **1,048,576**；默认配方 6GB 实测 133K 就满显存。加压 `--vram-reserve-mib 512` → 150K；再加 `--kv-resident 32768` → 333K；**1,044,507 token 于 2026-12-20 00:58 端到端通过（HTTP 200，prefill 12,095.7 s = 86.4 tok/s，3h21m）** → §27｜v1.6.40 起生产 8083 默认 `--max-context 131072`（`/v1/models` 也报 131072）|
| 28 题（thinking-on） | **28/28**（genTps 86–92；256K BasinKV int8 配置亦 28/28，v1.6.104） |
| 89 题混编（MMLU-Pro/CMMLU/GSM8K/HumanEval/IFEval） | **66/89 = 74.2%**（与 UP 的 IQ4_XS 成绩一致） |
| GSM8K-20（thinking-on） | **19/20** |
| needle | 通过 16.8K 与 **119.7K** token（prefill ~830 tok/s） |
| 显存 | ~5.8–6.2 / 6.1 GiB（约 1600/10496 专家在 VRAM，其余 ~15 GiB 在 pinned RAM） |
| 启动 | 30–90 秒（看系统负载） |
| 模型 | Qwen4-35B-A3B-abliterated **UD-IQ4_XS**（GGUF，2 分片，29.84 GB） |

> **智力开关（想更聪明）**：默认 `reasoning_effort=high`（思考开）→ 28 题 28/28、知识选择题（MMLU-Pro+CMMLU）**34/40**；`low` 仍 28/28 但生成 token 少 35%（更快的折中）；**`off` 会掉**：28 题 23/28、知识选择题 23/40。解码速度与思考模式无关（思考只增加生成 token 数），所以要“又聪明又快”就用 high，日常聊天/机器人用 low 或 off。

> 数据会随系统 CPU 占用波动：引擎解码是 **CPU 密集型**（6 GB 显存放不下全部专家）。想让速度稳定上 80，请关掉占 CPU 的程序（浏览器视频、任务管理器、其它 agent 等），并让引擎保持 **High 优先级**（启动脚本已自动设置）。

## 上下文到底能开多大（2026-12-19 实测，6GB / IQ4_XS）

> **2026-12-26 最新**：6GB 现在用 BasinKV int8 已实测 **256K 69.7 · 512K 67 tok/s**（poly18-mod stage-lend · 真 prompt）；1M **57**（poly17 wht_int4，legacy）→ 见下「现在怎么选上下文」。下面 12-19 的 133K–1M 是 **native 配方（无 BasinKV）** 的历史实测。

- `--max-context 1048576` **只是上限参数，不等于 6GB 能真的走到**。
- 默认配方：提示 **133,378 token 通过**（prefill 836 tok/s）；**133,450 → HTTP 400 `no VRAM for a prompt's buffers (2 MiB more)`**。
- 把 `--vram-reserve-mib` 从 256 提到 **512**：150,057 token 通过（833.7 tok/s）；再大（~333K）→ `no VRAM for the attention cache`。
- 再加 **`--kv-resident 32768`**（KV 放主机内存，只驻留 32768 格）：**333,397 token 通过**（prefill 701.8 tok/s，decode 29.6 tok/s）。
- **1M：`--kv-resident 32768 --vram-reserve-mib 512` → 1,044,507 token 通过（HTTP 200，2026-12-20 00:58）**：prefill 12,095.7 s（**86.4 tok/s 平均**），8 token 421 ms（19.0 tok/s），**总 12,097 s ≈ 3h21m**；前期 ~830 tok/s，450K 后 50–100 tok/s。→ 6GB 上「能跑通但很慢」；日常用 128K 档。
- **现在怎么选上下文**：2060 面板顶部 4 个档位按钮 `128K / 256K / 512K / 1M` → 点一下切该档**最优配置**（128K/256K/512K→BasinKV int8 + stage-lend；1M→wht_int4 legacy）。旧「预设」下拉已删（v1.6.92）。实测：128K 84 · 256K 69.7 · 512K 67 · 1M 57。详见 [docs/DASHBOARD-STANDARD.md](docs/DASHBOARD-STANDARD.md)

## 最低启动要求（本套 8083 生产配置，实测）

| 项 | 最低（能启动） | 本机实测 / 推荐 |
|---|---|---|
| 显卡 | NVIDIA **6 GB 显存**（sm_75 实测；多架构 exe 含 sm_75–121，其它架构未实测） | RTX 2060 6GB |
| CPU | x86-64，**AVX2**，4 核 8 线程起 | i7-10700（8C16T）`--threads 12` |
| 内存 | **32 GB**（引擎工作集 27.4 GB、系统 commit 37.2 GB） | **48 GB** 更稳 |
| 硬盘 | **≥40 GB 空闲、SSD**（UD-IQ4_XS 模型 29.8 GB + mmproj 0.8 GB + 引擎/运行库） | C: SSD；HDD 慢（QUASAR IQ3_XXS 的 HDD 实测 5.12 tok/s，IQ4_XS 未测 HDD） |
| 系统 | Windows 10/11 x64（PowerShell 5.1） | Windows 11 实测 |
| 驱动 | NVIDIA 驱动 **580+**（CUDA 运行库随包，不用装 CUDA） | — |
| 其它 | 启动时可用显存 ≥5.5 GB；关掉浏览器视频/游戏等占显存和 CPU 的程序 | 页面文件 20 GB（系统托管） |

> 注：表里「32GB 内存」已在 ThinkBook（31.6GB）实机跑通（§31）；4核8线程 / 40GB SSD 仍是推断。

> 也就是说：**6GB 显存 + 32GB 内存 + 40GB 空闲 SSD + AVX2 的 x86-64 CPU + Win10/11** 就能启动这套配置。
> 内存低于 32GB、显存低于 6GB、或模型放机械盘 → 不保证能启动 / 速度会很难看（HDD 实测 ~5 tok/s）。
> 显存 8GB+ / 内存 48GB 会更宽裕；8GB 的 RTX 4060 Laptop 已实测（85–86 tok/s，§31）；其它超过 6GB 的卡没实测（只看编译通过）。

## 一键优化

- 面板顶栏 **⚡ 一键优化** 按钮：跑 m400 → 按显卡匹配机型档/推荐预设 → 应用 → 复测（变慢 >3% 自动回滚）。
- 命令行：`node tools/m400.mjs 8083`（测速）、`node tools/optimize.mjs --port 8083`（分析 + 建议）。
- **4060 专属调优模块**：`python tools/bfe_tune.py show`（看 8GB+32GB 档 + 已测 knob 黑名单）/ `check <config.json>` / `apply <config.json> --write`（参数档在 `modules/tuning/rtx4060.py`）。
- 想把调优交给 AI：把 [docs/OPTIMIZE.md](docs/OPTIMIZE.md) 里那段提示词发给它就行（里面附了「实测过能调/不能调」的表）。

## 机型配置

| 机型 | 配置 |
|---|---|
| RTX 2060 6GB（作者实测） | [configs/rtx2060-6gb/](configs/rtx2060-6gb/README.md) |
| **联想 ThinkBook 16 G6+ IMH（RTX 4060 Laptop 8GB + Core Ultra 5 125H + 32GB）** | **[configs/thinkbook-16-g6-plus-4060-8gb/](configs/thinkbook-16-g6-plus-4060-8gb/README.md)** — 128K ctx、`--vram-physical`、`--prompt-batch 2048`（**已实机验证 2026-12-20：m400 84.98 / 85.49 / 86.31；启动 59.9 s；3276/10496 专家在 VRAM；hit_rate 0.985** → benchmarks §31） |
| **RTX 4090 24GB**（i9-13900KF / 63.8 GiB RAM / Windows 11，**实测**） | **[configs/rtx4090-24gb/](configs/rtx4090-24gb/README.md)** — 两条路一条命令切：`python tools\bfe_engine.py use seppia` / `use strata`（[docs/ENGINES.md](docs/ENGINES.md)）· seppia v0.7.0 **379.3** tok/s / 4K prefill 17,420 · strata 283.8 / 7,853 · 1M 上下文 · 数据 [docs/BENCH-4090.md](docs/BENCH-4090.md) |
| **RTX 3080 Laptop 16GB**（i7-12700H / 64GB RAM / Windows，**实测**） | **[configs/rtx3080-laptop-16gb/](configs/rtx3080-laptop-16gb/README.md)** — Seppia v0.6.4 nonuniform（不是 PolyStrata）：40 层非均匀 90–228 槽/层、总槽 6880；ctx 131072 / kv seal2 / MTP / 纯文本；fdm 116.8→121.6、code 133.0→142.4 tok/s，四项均值 99.4→128.45（**+29.2%**，口径见 benchmarks §33） ⚠️**只限 64GB RAM**（32GB 会内存满→~95 tok/s）；run40 208.36 无库内脚本不可复现 |

## 模型下载

| 模型 | 下载 | 说明 |
|---|---|---|
| 官方原版 Qwen4-35B-A3B | [unsloth/Qwen4-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) | PolyStrata 安装器自动下载的版本 |
| **abliterated（本仓库实测）** | [SC117/Qwen4-35B-A3B-abliterated-UD-GGUF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF) | 实测用的 `UD-IQ4_XS`（2 分片 29.84 GB）+ 可选 `mmproj-BF16.gguf` |
| 国内镜像 | 把上面链接里的 `huggingface.co` 换成 **`hf-mirror.com`** 即可 | 另可用 `tools/hf_download.py` 断点续传 |

具体文件名、大小、直链和 `--custom-gguf` 用法见 [docs/QUICKSTART.md](docs/QUICKSTART.md) 第 2 节。

## 三步开始

1. **装引擎**：下载 [PolyStrata](https://github.com/simplexai-labs/PolyStrata) 解压 → 双击 `START-HERE.bat`（或 `START-HERE.bat --family qwen4 --model UD-IQ4_XS`）→ 它会自动装 Python、引擎、模型。
2. **等它启动**：API 在 `http://127.0.0.1:8080/v1`，用 [Linger](https://github.com/simplexai-labs/linger) 或任何 OpenAI 兼容软件连上就能聊。
3. **（可选）套上本仓库的 2060 调优参数**：`configs/rtx2060-6gb/native-8083.json` 里的 `args`（详见下文与 QUICKSTART 第 3 步）。

详细图文步骤 → [docs/QUICKSTART.md](docs/QUICKSTART.md)

## 我们做了什么

1. **原生 PolyStrata poly18-mod 模式**（8083 生产，无 KVMem）：`--window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256 --prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12 --draft-head-q4 --draft-screen`
   - 来源：复现 B 站 UP 主 **月下雪之奶** 的 [BV1JzUhzoEsU](https://www.bilibili.com/video/BV1JzUhzoEsU/)（6G 显存跑 Qwen4 均速 92）的配方；我们现在 128K m400 中位 **87.14**（v1.6.151 实测）。
2. **KVMem 回退模式**保留（`.engine-mode` 写 `kvmem` 即切回）：会话水合（hydration）、rk4v4 4-bit KV、MMVQ 调优补丁都在那边（见下方“继承自 KVMem”）。
3. **多架构 exe**：自己编译了内嵌 12 个 CUDA 架构（sm_75/80/86/87/88/89/90/100/103/110/120/121）的 `strata-poly.exe`（1.08 GB），2060 回归通过；其它架构未实测（见 [docs/GPU-SUPPORT.md](docs/GPU-SUPPORT.md)）。
4. **避免看门狗误杀**：`watchdog-8083.ps1` 对“启动后 <150 秒”的引擎进程不计失败（加载要 60–90 秒，原来 32 秒就杀）。
5. **更新流程**：`configs/rtx2060-6gb/update-native-exe.ps1` —— 新 exe 先在 8086 做启动测试 + 一条 chat 冒烟，通过才部署；失败保留旧 exe 自动重启。
6. **命名参数预设**：`configs/rtx2060-6gb/presets.example.json`（`默认（视频配方）` / `稳准（关近似）` / **`上下文 128K` / `256K` / `512K` / `1M（默认）`**）。
7. **评测**：preflight 15/15、错误输入 400、并发、abort 恢复、89 题混编、GSM8K、needle 120K、有损开关对照、Q4_K_M 对照 —— 全部数据在 [docs/benchmarks.md](docs/benchmarks.md)。
8. **修复面板**（作者本地环境，面板本身不在本仓库）：重启后空的统计不再一片 `–`；会话级中位数；TTFT 用 `first_engine_token_s`。

## 已知局限（如实）

- 仅验证：**单卡 sm_75**、Windows 11、这一个模型/量化；其它显卡只保证编译通过，未实测。
- 有损项：`--tail-skip 4`、`--cache-bias 0.5`、`--dense-requant q4_k`、`--snap-dtype fp16`（加上模型本身的 IQ4_XS 量化）—— 不宣称逐位无损；89 题对照里没看出明显掉分，但样本小。
- 速度受 CPU 占用影响大（解码在 CPU 上算专家）。
- UP 的 92 tok/s 是**短上下文峰值**口径。2026-12-19 按他的整套配方复测（QUASAR IQ3_XXS + Q8 engram + 256K + 全部参数，官方 poly16 exe）：m400 78.79；曲线 ctx0 90.44 / 8K 78.95 / 32K 74.53；我们 IQ4_XS 同口径 87.49–89.18 / 86.48 / 79.72 → **整包没有超过 IQ4_XS**（8K/32K 更慢）。他的私改 exe 已被删，未再测。
- KVMem 回退模式与原生模式互斥（单卡 6 GB 只能跑一个引擎）。
- 面板/看门狗/自动拉起等脚本是按作者机器路径写的（`D:\HarnessWork\kvmem`、`C:\kvmem-models`），不是一键通用脚本（小白请走官方安装器）。

## 文档索引

| 文档 | 内容 |
|---|---|
| [docs/QUICKSTART.md](docs/QUICKSTART.md) | **小白三步走**：安装、模型下载、使用、FAQ |
| [docs/ONECLICK.md](docs/ONECLICK.md) | **一键部署**（Windows 2060）：下载 **BigFatFish2060-Setup.exe** 双击 → 自动拉 poly18 引擎+模型 → 写配置 → 启动 8083；以后双击即启动 |
| [AGENTS.md](AGENTS.md) | **AI 改库必读**：版本迭代规则（四件套 / 实测纪律 / commit→tag→Release / checklist）|
| [docs/ITERATIONS.md](docs/ITERATIONS.md) | **版本迭代说明**：版本时间线 + 性能迭代 v1–v20 全记录 |
| [dashboard/](dashboard/) | **一键面板**：`panel.mjs` 便携面板 + `一键打开面板.cmd` + `创建桌面快捷方式.cmd` |
| [docs/BENCH-V2.md](docs/BENCH-V2.md) | **升级评测 bench_v2（100 题）**：AIME/GPQA-D/MMLU-Pro/CMMLU/HumanEval/IFEval + 自写逻辑 · 基线 · 用法 |
| [docs/PREFILL.md](docs/PREFILL.md) | **prefill 基准**：1K/4K/16K 的 TTFT / prompt tok/s，已测旋钮与候选 |
| [docs/OPTIMIZE.md](docs/OPTIMIZE.md) | **⚡ 一键优化**：面板按钮 / `tools/optimize.mjs` / 给 AI 的提示词 / 实测过的旋钮表 |
| [docs/benchmarks.md](docs/benchmarks.md) | 所有实测数据（速度、质量、预检、更新/回滚、89 题、Q4_K_M 对照） |
| [docs/GPU-SUPPORT.md](docs/GPU-SUPPORT.md) | 多架构编译、各显存档建议、12 架构说明 |
| [docs/CHANGES.md](docs/CHANGES.md) | 改动日志（水合、rk4v4、MMVQ 调优、预设、更新脚本…） |
| [docs/research/FEATURES-FROM-PLINTH.md](docs/research/FEATURES-FROM-PLINTH.md) | 从 Plinth 抄的功能（下载器、跑分、引擎切换、估算） |
| [docs/ENGINES.md](docs/ENGINES.md) | **引擎模块**：`seppia070` / `seppia082` / `seppia_run40` / `seppia` / `strata` 一条命令切换（`tools/bfe_engine.py`）|
| [docs/BENCH-4090.md](docs/BENCH-4090.md) | RTX 4090 公开数据汇总 + 本机实测（seppia 0.7.0 / PolyStrata 调优）|
| [configs/rtx4090-24gb/](configs/rtx4090-24gb/README.md) | 4090 引擎配置（seppia070.json / seppia082.json / seppia-run40.json / seppia.json / strata.json）|
| [configs/rtx3080-laptop-16gb/](configs/rtx3080-laptop-16gb/README.md) | **3080 Laptop 16GB**：Seppia v0.6.4 非均匀 MoE 缓存权重 + profile + 启动脚本（benchmarks §33）|
| [configs/rtx2060-6gb/](configs/rtx2060-6gb/README.md) | 生产配置与启动脚本 |
| [patches/README.md](patches/README.md) | 补丁说明 |
| [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md) | 第三方许可（PolyStrata MIT / KVMem Apache-2.0 / llama.cpp MIT） |

## 两种运行模式（2026-12-26 起 8083 生产 = poly18-mod）

| | KVMem 模式（回退，`.engine-mode=kvmem`） | poly18-mod（**现行**） |
|---|---|---|
| 引擎 | KVMem v0.20.poly1 + PolyStrata poly.11（+ 本仓库补丁） | PolyStrata v0.2.20-poly.18 + 我们的 stage-lend fork poly18-mod + `serve.server` |
| 关键参数 | `--kvmem-budget 32768 --kvmem-mtp --window 2 …` | 上面 26 个参数（无任何 `--kvmem-*`） |
| m400 解码 | 63.8–65 tok/s | **79.65 tok/s**（128K native m400，v1.6.145） |
| 28 题 thinking-on | 24–27/28 | **28/28** |
| 上下文 / 水合 | 1M（KV 在主机内存）/ 有 | 1M（q8_0 KV ~570 MB）/ 无 |
| 备注 | 水合 + rk4v4 是强项 | 速度最快 + 质量最好（当前默认） |

- 原生模式配置：`configs/rtx2060-6gb/native-8083.json`；切换：写 `.engine-mode` 为 `native` / `kvmem` 后重启（`start-8083.ps1` 分发）。
- DFlash2 在原生路径也可加载（6G 上 80.14 vs MTP 80.15，无增益）。

## 引擎模块（2026-12-19 起，4090：一条命令在 seppia070 / seppia082 / seppia_run40 / seppia / strata 间切换）

4090 这台 8083 上有五条路，同一份权重、同一个端口，用 `tools/bfe_engine.py` 选：

| 名字 | 引擎 | ctx | chat decode | 4K prefill |
|---|---|---:|---:|---:|
| `seppia070`（**现用**，12-22）| seppia v0.7.0，DFlash2-only，fp8 KV，dense fp8，vision | 1M + vision | 429.8 tok/s（平均 546.9）| — |
| `seppia082` | seppia v0.8.2，DFlash2 树验证，int8 KV，embed-host off，T15 | 1M | 377.3 tok/s（平均 487.0）| 14,618 tok/s |
| `seppia_run40` | seppia v0.6.4 改版 run40（非均匀 MoE + Q4 自适应树）· 20GB 档 | 524,288 | 411.3 tok/s | 11,928 tok/s |
| `seppia` | seppia v0.7.0，Hybrid DFlash2+Suffix，fp8 KV | 1M + vision | 386.5 tok/s | 15,873 tok/s |
| `strata` | 大肥鱼 PolyStrata 原生（DFlash2、q8_0 KV、hc-fp8）| 1M | 283.8 tok/s | 7,853 tok/s |

```powershell
.\.venv\Scripts\python.exe tools\bfe_engine.py list
.\.venv\Scripts\python.exe tools\bfe_engine.py status
.\.venv\Scripts\python.exe tools\bfe_engine.py use seppia070   # 或 use seppia082 / use seppia_run40 / use seppia / use strata（~28 秒）
```

- 模块在 `modules/engines/`（base / registry / seppia / seppia070 / seppia082 / strata / cli），配置在 `configs/rtx4090-24gb/`；**加引擎 = 加一个适配器 + 一份 JSON**，见 [docs/ENGINES.md](docs/ENGINES.md)。
- 4090 公开数据与本机实测：[docs/BENCH-4090.md](docs/BENCH-4090.md)。

## 继承自上游 / 上游改动（KVMem 模式）

1. **Session Hydration**：空闲 KV 落盘 `.kvhyd`，重启/重开续写直接复用前缀（4,202 token 存档 → 重启后 followup prefill 10.58 s → 0.917 s；needle 5K 水合后召回正确）。
2. **rk4v4 4-bit KV**（`--kv rk4v4`，opt-in）：4.375 bits/值；prefill −12~14%、decode 持平、KV −42%；28 题 26/28；needle 14.4K/42.6K/255K 全中。
3. **MMVQ 调优**（`STRATA_POLY_MMVQ_TUNE`，默认 OFF）：Q5_K 2048-in 4 warps/2 rows；Q6_K 256-in 1 warp/4 rows。
4. **QSA 索引器 / 会话水合 / 专家分层等** —— 上游 KVMem 继承。

## 许可

- **本项目原创部分**（docs / tools / scripts / dashboard / patches，以及我们对 PolyStrata 的修改 **poly18-mod**）：**AGPL-3.0**（见 [LICENSE](LICENSE) / LICENSE-AGPL-3.0.txt）
  - 想闭源商业使用 → 需 **商业授权**：见 [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md)
  - 名称 / logo：「大肥鱼引擎 / BigFatFish Engine」™ — 见 [TRADEMARK.md](TRADEMARK.md)（AGPL 不授予商标权）
- PolyStrata（含上游 Strata 代码）：**MIT**（见 [docs/LICENSE-PolyStrata-MIT.txt](docs/LICENSE-PolyStrata-MIT.txt)）—— 上游原许可不变
- KVMem：**Apache-2.0**（文本 LICENSE-Apache-2.0.txt）
- llama.cpp / ggml 内核：MIT

## 反馈

- 问题 / 报错：开 issue → https://github.com/lilipublic/BigFatFishEngine/issues
- 想自己复现某组数据：看 `docs/benchmarks.md` 里对应小节的命令与脚本（`tools/`）。
- 改造者 B 站号：**冥河老师145**（https://space.bilibili.com/498677379）
