# 更新日志

## v1.6.177 — 2027-01-02 20:35

### 安装器支持自定义安装/下载目录（不再强制 C 盘默认）
- `BigFatFish2060-Setup.exe` 启动后先提示：安装/下载位置（引擎、模型、缓存、repo 文件全放所选目录；模型约 32GB）。直接回车 = 默认 `C:\Users\<你>\BigFatFish2060`；也可输入/粘贴自定义目录（如 `D:\BigFatFish2060`，该盘需 ≥75GB 空闲）。
- 命令行 `BigFatFish2060-Setup.exe -InstallDir D:\BigFatFish2060` 可跳过提示；`deploy\oneclick-2060.ps1 -InstallDir D:\xxx` 同样支持。
- 重新用 csc.exe 编译 `BigFatFish2060-Setup.exe`（11776B）；csc 通过、未跑完整下载流程（无网络实测）。
- 只改安装器与文档；未动 8083/8095/引擎/模型。

## v1.6.176 — 2027-01-02 17:55

### 4090 面板清 2060 残留：/splash 停用（302 → /）、页脚口径改 /v1/stats + /v1/logs、删不可达的 2060 旧 handler
- dashboard/dashboard-v3-4090.mjs：
  - 页脚「数据口径」从 `/metrics` 改成 `/v1/stats` + `/v1/logs` 实测（statsAsMetrics）——4090 没有 `/metrics`。
  - `/splash` 不再返回 2060 主题的 splash.html：改成 302 跳 `/`，并删掉 2060 的 `/splash` 路由（4090 没有启动动画）。
  - 删掉 4090 早退 handler 后面不可达的 2060 `/api/update`、`/api/optimize`、`/api/mode` 旧 handler（−153 行）；4090 自己的早退返回保留。`/api/update` 文案改「4090 面板与引擎由 4090 会话维护，不自动 git pull」。
- 实测（8097 临时端口，8080 仍是 seppia 0.7.0 c4 524288）：`node --check` PASS；`/api/status` 200 up=true mode=seppia070；`/api/engine-mode` 5 引擎；`/api/mode` unavailable；`POST /api/update` ok:false；`/splash` 302 → `/`；`/` 200；无头 Edge 截图页脚显示新口径；upload_gate PASS。

## v1.6.175 — 2027-01-02 17:46

### 4090 面板换新：`dashboard/dashboard-v3-4090.mjs`（以 2060 v1.6.174 面板为基线做 4090 定制），旧 `dashboard/dashboard-v3.mjs` 退役删除
- 用户 m25011：「把我们大肥鱼引擎的最新的控制面板拉下来，做1个4090的定制款上传上去。你原来的版本呢有问题，那个版本就不要了。」
- 新 `dashboard/dashboard-v3-4090.mjs` = 2060 最新面板（引擎选择列表 / 一键更新 / 看门狗 / 请求表 / 曲线 / 跑分按钮等）为底 + 4090 模块（`tools/bfe_engine.py` 5 引擎列表、无档位按钮、无 2060 的 `/api/mode` 极速稳准；`/api/optimize`、`/api/update` 返回 4090 停用；`/metrics` 缺失回退 `/v1/stats` + `/v1/logs`；默认 `configs/rtx4090-24gb` 相对仓库路径）。
- 旧 `dashboard/dashboard-v3.mjs` 删除；`dashboard/open-dashboard-4090.ps1` 改起 `dashboard-v3-4090.mjs`；`docs/DASHBOARD-STANDARD.md` 归属表 / §4 4090 档案、`README.md` 同步。
- 实测（8097 临时端口，8080 仍是 seppia 0.7.0 c4 524288）：`node --check` PASS；`/api/status` 200 up=true mode=seppia070；`/api/engine-mode` 5 引擎（seppia070 ★）；`/api/presets` 200；`/api/mode` 4090 unavailable；`/api/update` `/api/optimize` 4090 停用；`/api/models` 200；`/chat` 200；无头 Edge 截图：运行中、524,288 tokens、5 引擎选择、435–467 tok/s 实时、专家缓存 100%、显存 22,197 / 24,564 MiB。
- upload_gate PASS。

## v1.6.174 — 2027-01-01 22:01

### docs/2060-ENGINE-FEATURES.md 增补「选型原则」：KVMem+X 是最能充分利用硬件的方案
- 实测几乎所有方案后：只有 **KVMem + X（引擎层 KV/缓存管理）** 最能充分利用硬件；没带 KVMem+ 的方案都不如它。
- **MoE → KVMem + PolyStrata**；**dense → KVMem + ninfer**（kvmem-llama.cpp + ActKV 系）；KVMem 不需要过度压精度换速度（UD-IQ4_XS + KV int8 即可）。
- 量化类实验都没超过基线（m400 median 81.45 tok/s）：UD3.5 官方 UD-IQ4_XS 80.57（−1.1%，该档仍"未改 v3.1"、28 题 25/28 未过质量门）、engram-Q8_0 65.3 / --ple-direct 71.9、STRATA_SM75_PERF=1 79.51、poly19 官方 exe 81.25、poly19-mod exe 78.66。
- 后续重点：KV/缓存层（hydration、rk4v4、prefix anchor、KV 预算/窗口）；8083 生产默认暂不动。
- 仅文档改动；upload_gate PASS。

## v1.6.173 — 2027-01-01 14:00

### 4090 256K 最快仍是 seppia v0.7.0（c4，中位 393.7 tok/s）；查清 0.8.6/0.9.0 为什么更慢；`seppia070.json` 换成 512K c4 配置
- 用户 m23140（2027-01-01 13:07）：继续优化引擎（先不管 Strata）；用跑得最快的引擎；看上游有没有更新；查为什么老版本更快；把优化最好的版本放 GitHub。
- 上游（2027-01-01 13:10）：最新 release **v0.8.7**（12-29 15:34Z，wave 重构/测试，无 4090 提速项）；main `73a653c82a`（12-31 22:35Z）在 0.8.7 后还有 30+ commits（#755 split-K decode attention 等）。0.9.0 main 本机 256K 只有 74–96 tok/s → 不用。
- **256K 同题套件（5 题 × 2 次，prompt 256,4xx token，max_tokens 128）**：0.7.0 **c4 中位 393.7**（2027-01-01 13:31 重跑 c4d）；12-30 c4 402.7 / c4b 410.6。c5（min-conf 0.6）428.9 但 c5b 393.4（不稳）→ 取 c4。
- c4 = 512K ctx · kv fp8 · dense fp8 · embed-host on · hybrid drafter · draft int8 T12 · min-conf 0.7 · prefill-chunk 2048 · kv-host-budget off · vision on · thinking-answer-reserve 512 · thinking-loop-guard on。
- **为什么新版本慢（实测）**：0.8.5/0.8.6 planner 把 40/40 层 expert 改成 host-backed（15 GiB pinned host）→ 0.8.6 起 `moe_mma=OFF(bf16 dequant MMA)`，256K 套件 227 tok/s；0.9.0 main 256K 只剩 106/256 专家槽 → 74–96。0.7.0 c4 是 40 层 × 256 槽全在 VRAM（16.25 GiB）+ `moe_mma=ON`。
- 改动：`configs/rtx4090-24gb/seppia070.json` 换成 c4 全套参数（512K；原 1M dflash2-only 配置被取代）；`docs/BENCH-4090.md` 新增「2027-01-01 256K 最快还是 0.7.0」章节；`docs/ITERATIONS.md` 新行。
- 验证：`node tools/upload_gate.mjs` PASS。数据：`bench/longctx/suite256k_070_c4d.json`（327.6/353.8/729.6/756.2/388.8/393.7/672.0/724.2/315.0/337.2 → 中位 393.7）。

## v1.6.172 — 2027-01-01 13:23

### 修「重跑一键部署后仍是旧面板代码（旧 ENOENT bug 复现）」：open-panel 总是重启旧面板进程，确保加载刚刷新的 dashboard
- 现象（2027-01-01 06:55 反馈）：刚下载/运行的一键部署版，点「启动引擎」仍报「写 .start-request 失败 ENOENT ... D:\HarnessWork\kvmem\.start-request」（v1.6.168 已修的旧代码）。
- 原因：open-panel-2060.ps1 只要 8095 已响应（旧面板进程还活着）就跳过启动新面板；Setup/一键部署明明刷新了磁盘上的 dashboard-v3-2060.mjs，跑的仍是旧进程里的旧代码。另：Setup 的 raw.githubusercontent 若被网络挡会用 jsdelivr @main 缓存，可能短暂拿到旧文件（本次实测 raw 与 jsdelivr 现在都已是新代码，useWatchdog=true、无硬编码 .start-request）。
- 修复：open-panel-2060.ps1 发现 PanelPort 已有面板在跑时，先停掉该 PID 再启动新面板（总是加载刷新的 repo\dashboard\dashboard-v3-2060.mjs）。
- 验证：临时 InstallDir + PanelPort 8099 实测：首次起面板 200；再跑一次会杀掉旧 PID 并换新 PID，仍 200；不碰 8083/8095。upload_gate PASS。

## v1.6.171 — 2027-01-01 01:51

### 新增 docs/2060-ENGINE-FEATURES.md：2060 定制引擎「功能来源与更新表」
- 表 1：已用上的其他引擎/上游功能（PolyStrata v0.2.20-poly.18 → poly18-mod + stage-lend 默认 ON；BasinKV int8/1M；MTP/DFlash2 草稿开关；月下雪之奶 6G 配方参数；KVMem v0.20.poly1 模式；sm75 seppia v0.6.4 模式），每行写清来源/我们的实现/开哪个开关/状态实测/换机复现；
- 表 2：大肥鱼自己加的东西（每台机器定制、看门狗/面板、预检/冒烟/回滚、质量门）；说明 engine-2060 是独立自研研究线，不在 8083 生产；
- 表 3：调研中「可借鉴但还没实装」（Unsloth Studio v0.1.945 的 mmap 专家预取/动态上下文、ninfer 的 DFlash2 短草稿词表/lookup-ngram/借 buffer/anchor 镜像/KV 精度阶梯、engram-Q8_0 的 --ple-gguf（引擎已支持、preset 未启用，A/B 中）、Unsloth UD3.5 官方 UD-IQ4_XS（下载测速中）、poly.19 sm75 改进）；
- 表 4：换到别的电脑的最短复现步骤与注意（别照抄 vram/threads/expert-swaps）。
- 仅文档改动；upload_gate PASS；未动任何引擎配置/8083。

## v1.6.170 — 2027-01-01 00:00

### 部署版 native 预设模板优先用部署机实际 config\native-8083.json（仓库 configs/rtx2060-6gb 模板含作者机路径，仅兜底）
- v1.6.169 的 resolveNativeTemplate 曾把 repo\configs\rtx2060-6gb\native-8083.json 排在部署机实际 config\native-8083.json 前面；仓库模板的 args 仍含 C:\kvmem-models 与 D:\HarnessWork\_upstream\poly15\experts-trained.bin（记录已核实），部署版用它当模板会写出带作者机路径的预设。
- 修复：DEPLOYED 时模板顺序 = BFE_NATIVE_TEMPLATE → <InstallDir>\config\native-8083.json → repo\configs\... 兜底；开发机顺序不变（仍优先 _upstream\poly15\strata-native-8083.json）。
- 实测：node --check 通过；开发 8097 /api/presets 仍返回 6 个预设；upload_gate PASS；已同步 kvmem\monitor\dashboard-v3.mjs 并重启 8095（/api/status 200）；8083 未动。

## v1.6.169 — 2026-12-31 23:59

### 清掉一键部署版面板里剩余的“写死开发机路径”类 bug：/api/update、/api/optimize、/api/presets 模板、/api/bench、/api/model、引擎模式切换与 /api/dayu
- 排查 dafeiyu-engine 全部 git 跟踪文件里的 HarnessWork/作者机路径：可部署运行时只剩 dashboard-v3-2060.mjs 有残留（tools/*.mjs 等是开发机评测脚本，不随 Setup 分发）。
- dashboard-v3-2060.mjs：
  - 新增 resolveRepoDir() / resolveNativeTemplate() / resolveRepoTool() / RESTART_PS1 / DAYU_ROOT（可用 BFE_REPO / BFE_NATIVE_TEMPLATE / BFE_DAYU_ROOT 覆盖；DEPLOYED 时不再回退开发机路径）。
  - /api/update：部署版（<InstallDir>\repo 非 git 仓库）不再对不存在路径跑 git，改为明确提示“重新运行 BigFatFish2060-Setup.exe 更新或手动覆盖 dashboard”；git 版的同步/重启/日志改用 kvPath('monitor')、process.argv[1] 与同目录 update.log（不再写死 D:\HarnessWork\kvmem\monitor）。
  - /api/presets 的 native 模板改 resolveNativeTemplate()：部署版可读 repo\configs\rtx2060-6gb\native-8083.json 或 config\native-8083.json；缺模板时返回清楚错误。
  - /api/optimize 改 resolveRepoTool('optimize.mjs')；/api/bench 与 /api/model(POST) 缺脚本时返回 ok:false + 明确说明，不再 spawn 不存在文件/长时间挂起。
  - 引擎档位：部署版只允许 native（切别的档位返回 ok:false 说明）；部署版 native 重启改调用 deploy\start-2060.ps1（不再 schtasks KVMem-Engine，部署机没有该计划任务）；部署版 readEngineMode() 默认 native。
  - /api/dayu 深色功能三处硬编码改 path.join(DAYU_ROOT, ...)（默认 D:\HarnessWork，可用 BFE_DAYU_ROOT 覆盖）。
- 实测（本机）：node --check 通过；模拟部署（BFE_INSTALL_DIR=假目录、BFE_KVMEM=假目录空 kvmem、PORT=8098）：GET /api/status 200；POST /api/update → ok:false deployed:true 明确提示；/api/optimize → ok:false（无 tools/optimize.mjs）；/api/engine-mode?m=kvmem → ok:false（仅 native）；/api/bench → ok:false（无 bench/m400.mjs）；GET /api/presets → ok:true presets:[]。
  开发模式（PORT=8097、默认路径）：GET /api/status 200、/api/presets 仍返回 6 个 native 预设、/api/engine-mode → basinkv-int8（未破坏开发机功能）。upload_gate PASS；已同步 D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs 并重启 8095 验证 /api/status 200；8083 未动。
- 未验证：真实部署机上跑（本机无）；/api/update 部署版改为明确提示（不自动下载新版，仍需 Setup 或手动覆盖）。

## v1.6.168 — 2026-12-31 23:24

### 修面板「启动引擎」在部署版上 ENOENT：kvmem 运行时路径不再写死作者机 D:\HarnessWork\kvmem；一键部署版改走 deploy\start-2060.ps1
- 现象：点面板「启动引擎」报 `已清除 .paused · 写 .start-request 失败: ENOENT ... D:\HarnessWork\kvmem\.start-request`。原因：dashboard-v3-2060.mjs 把 kvmem 运行时文件（.paused / .start-request / 看门狗日志 / presets 等）写死在作者机 D:\HarnessWork\kvmem；一键部署机（<InstallDir>\repo\dashboard，配置/引擎在 <InstallDir>\config、<InstallDir>\engine）没有这个目录，写标志文件必然 ENOENT。
- 修复：dashboard-v3-2060.mjs 增加可移植路径解析 —— KVMEM 目录按 `BFE_KVMEM` → 存在的 `D:\HarnessWork\kvmem`（开发机）→ `BFE_INSTALL_DIR\kvmem` 解析，所有 kvmem 运行时路径改用 `kvPath()`；`/api/engine/start` 仅在检测到 kvmem 看门狗（watchdog-8083.ps1 + start-basinkv-8083.ps1 都在）时才写 .start-request；部署版没有看门狗 → 改为后台调用 `deploy\start-2060.ps1 -InstallDir <InstallDir> -Port 8083 -WaitSeconds 420` 并轮询 /health 反馈；`/api/engine/stop` 部署版跳过 .paused 直接杀引擎进程。open-panel-2060.ps1 启动面板时传入 `$env:BFE_INSTALL_DIR = $InstallDir`。
- 实测（本机）：`node --check` 通过；用 PORT=8097（开发环境：KVMEM 自动解析到 D:\HarnessWork\kvmem）与 PORT=8098（模拟部署：BFE_INSTALL_DIR 指向假目录、BFE_KVMEM 指向不存在的 kvmem）启动面板，GET /api/status 均 200；**未在真部署机实测**（留待他机验证）。
- 未改引擎 / 配置 / 8083；`/api/update` 的 git 仓库路径仍是开发机路径（另案）。

## v1.6.167 — 2026-12-30 21:02

### 修「一键更新」的自动重启：改用 cmd /c start 脱离启动 PowerShell（并写 update.log / update-restart.log 便于排查）
- 现象：v1.6.166 的 /api/update 返回 synced+restart:true 后 8095 进程未重启（旧 PID 仍在）。原因：从隐藏的 dashboard node 进程直接 spawn powershell.exe detached+windowsHide 的子进程没有真正执行。
- 修复：restart 改为 `cmd.exe /c start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "<ps>"`（detached+ignore+unref），PowerShell 输出重定向到 D:\HarnessWork\kvmem\monitor\update-restart.log；请求记录写 update.log；spawn 出错也记日志。
- 实测：把部署副本改脏后 POST /api/update → 返回 synced:["dashboard-v3.mjs"], restart:true → 8095 进程换新 PID 并正常返回页面（含 updateBtn）。
- 未改引擎/性能/8083 配置。

## v1.6.166 — 2026-12-30 21:01

### 面板加「一键更新」：从 GitHub 仓库拉取最新版本（git pull origin main）+ 自动同步面板文件并重启 8095
- dashboard/dashboard-v3-2060.mjs：header 工具条新增按钮「⬇ 一键更新」；点击 → 确认 → POST /api/update → 显示 before → after 短哈希、拉取新提交数、同步的面板文件；若面板文件有变化，5 秒后自动 location.reload()。
- 新增后端路由 POST /api/update：在 D:\HarnessWork\dafeiyu-engine 跑 `git pull --ff-only origin main`（失败时 fetch + reset --hard origin/main；工作区脏先 stash 再 pull 再 pop）；前后对比 rev-parse --short HEAD 与 rev-list --count；把仓库的 dashboard/dashboard-v3-2060.mjs、dashboard/splash.html、dashboard/chat.html 与 D:\HarnessWork\kvmem\monitor\ 下部署副本比对，有差异就复制并在 1.5 秒后用同一 node 重启 8095 面板。返回 JSON {ok,before,after,changed,synced,restart,dirty,out}。
- 已同步部署：D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs（仓库 dashboard/dashboard-v3-2060.mjs 的部署副本，两边一致）；重启 8095 后生效。
- 未改引擎/性能/8083 配置。

## v1.6.165 — 2026-12-30 18:00

### 一键部署修下载：curl 加 `--ssl-no-revoke`（修 Windows 报 CRYPT_E_NO_REVOCATION_CHECK / exit 60 导致引擎下载失败）
- 用户反馈（另一台 Windows 机器 C:\Users\30457\BigFatFish2060）：一键部署下载 PolyStrata 官方引擎 zip 时 curl exit 60：schannel: next InitializeSecurityContext failed: CRYPT_E_NO_REVOCATION_CHECK (0x80092012) - 吊销功能无法检查吊销，重试 5 次后 下载失败（curl exit 60） → 脚本 exit 1。
- 修复：deploy/oneclick-2060.ps1 的 Get-RemoteFile 里 `curl.exe` 增加 `--ssl-no-revoke`（Windows schannel 默认查证书吊销；部分网络连不上吊销服务器就整段下载失败。跳过吊销检查，仍校验证书链与域名）；所有走 Get-RemoteFile 的下载（PolyStrata 引擎 zip、源码 zip、模型 2 片、mmproj）统一生效。
- 失败提示补充：exit 60 / CRYPT_E_NO_REVOCATION_CHECK 时提示更新到 v1.6.165+ 或检查网络/代理。
- 重编 BigFatFish2060-Setup.exe（BfeSetup.exe 每次启动会从 GitHub raw / jsdelivr 刷新 repo\deploy\oneclick-2060.ps1 到新版）。
- 未改引擎 / 性能 / 8083 配置。他机验证待用户复跑确认。

## v1.6.164 — 2026-12-30 14:21

### GitHub 首页顶部展示大肥鱼图标（docs/assets/bfe-icon-512.png）+ 桌面快捷方式图标刷新
- README 顶部居中加 `<img src="docs/assets/bfe-icon-512.png" width="132" height="132">`：GitHub 仓库首页/README 最上方直接展示 Q 版大肥鱼抱碗白米饭图标。
- 新增 docs/assets/bfe-icon-512.png（512×512 透明底，与 dashboard/bfe.ico 同一张图）。
- 本机桌面「大肥鱼面板」与「大肥鱼控制面板」快捷方式图标均指向 dashboard\bfe.ico,0，并执行 ie4uinit -show 刷图标缓存。
- 未改引擎/性能/8083 配置。

## v1.6.163 — 2026-12-30 14:15

### 桌面图标换新：大肥鱼抱碗白米饭（流水线③ 光影重塑 V5.1 出图）+ 安装包内置
- 新增 dashboard/bfe.ico（256/128/64/48/32/16 多尺寸）+ dashboard/bfe-icon-512.png：Q 版大肥鱼抱碗白米饭（透明底；PH3 光影重塑 V5.1，seed 20261241，提示词见视频出图包 `提示词/bfe_icon.txt`）。
- deploy/create-shortcut-2060.ps1：桌面「大肥鱼面板」快捷方式 IconLocation 优先用 `<repo>\dashboard\bfe.ico,0`（找不到回退 shell32 图标）。
- deploy/BfeSetup.cs RepoFiles 增加 dashboard/bfe.ico、dashboard/bfe-icon-512.png；重编 BigFatFish2060-Setup.exe（9,728 B）。
- 实测：临时 OutDir 建 .lnk → IconLocation=D:\HarnessWork\dafeiyu-engine\dashboard\bfe.ico,0；Parser 0 errors；本机桌面 大肥鱼面板.lnk 图标已指向新 ico。
- 未改引擎 / 性能 / 8083 配置。

## v1.6.162 — 2026-12-30 13:29

### 数据口径更新（2026-12-30 最新）：128K 中位 84（最高 93 tokens/s）· 512K 67 · 1M 57
- 按用户 2026-12-30 更正：128K 对外口径从 74.4 → **中位数 84、最高 93 tokens/s**；512K 66.4 → **67**；1M 57.4 → **57**（legacy）；256K 69.7 不变；m400 短屏 poly15 native 87.14 不变（short ≠ 长上下文）。显示统一写 `tokens/s`（不写 `TOKEN`）；128K 说「中位数 84」不说「平均 84」。
- 同步：README（顶部数字 / badge / 一键部署 / 真值表 / 档位选择）、docs/ONECLICK.md、docs/DASHBOARD-STANDARD.md、docs/CATALOG.md、catalog/engines.json（128K 默认档 decode 74.4→84，label「中位 84 / 最高 93 tokens/s」；589824 档 label 加「256K 69.7 / 512K 67 tokens/s」；1M 档 decode 52→57，label「57 tokens/s」）；docs/benchmarks.md 新增 §118 记录新口径（§117 等旧记录保留为历史）。
- 来源：用户 2026-12-30 口播口径更正（主控未在今日重新跑测；原始 JSON 待补录 docs/data → 之后升级为正式实测记录）。视频成片 / 封面 / 发布文案同步更新到 93 / 中位数 84 / tokens/s。

## v1.6.161 — 2026-12-30 13:14

### 识图放 CPU：一键部署保留视觉头（vision.gpu=false），自动下 mmproj，不占 6GB 显存
- deploy/oneclick-2060.ps1：不再删除 vision；把模板里的 vision 块改成本机路径并强制 gpu=false（strata-vision.exe 在 CPU 上跑，不占显存）；在 engine 目录里递归找 strata-vision.exe，在 models\ 找 mmproj-BF16/F16；找不到就从 hf-mirror 下 mmproj-BF16.gguf（SC117/Qwen4-35B-A3B-abliterated-UD-GGUF，902,822,144 B，sha256 校验）；vision.model=$modelFile、max_tokens=1024、threads=6。新增 -NoVision 开关（不下 mmproj、去掉 vision，纯文本照常）；找不到 strata-vision.exe 时警告并回退纯文本。
- 文档：docs/ONECLICK.md、README 更新（原文「去掉 vision」→ 现在识图保留、视觉头放 CPU）。
- 未改引擎 / 性能 / 8083 线上配置（8083 运行实例未重启；识图在新部署或重启读新配置后生效）。
- 实测（本机 dry-run：-SkipEngine -SkipModel -ModelPath <本机 Qwen4 GGUF> -NoStart，临时 InstallDir，stub nvidia-smi）：生成的 config\native-8083.json 里 vision={exe: <temp>\engine\poly18\terminal\engine-poly\strata-vision.exe, mmproj:<temp>\models\mmproj-F16.gguf, model:<本地模型>, gpu:false, max_tokens:1024, threads:6}；-NoVision 时无 vision 键；PowerShell Parser 0 errors。未在 2060 上发起识图请求（8083 被 worker 占用，未重启）。

## v1.6.160 — 2026-12-30 13:03

### 启动动画「大肥鱼开饭」：按人设卡做鲸鱼娘启动画面，接入桌面快捷方式
- 新增 dashboard/splash.html（单文件、无依赖）：大肥鱼（住在主人电脑里的鲸鱼娘，困困眼 → 被叫醒 → 端碗白米饭 → 倒进 GPU 电饭煲（RTX 2060 · 6GB · 32 SM）→ 蒸饭 → 开饭）。
- 由真实状态驱动：轮询 8095 的 /api/status（up / starting / health.loaded / health.max_context）。引擎已就绪走约 4 秒短版（本鱼醒了 → 开饭了 → 进面板）；未就绪走完整开场（约 7 秒）后进入「蒸饭中」循环，字幕轮换（256 个专家，本鱼只挑 8 个 / 这一锅 128K 的火候 / 才 6GB 的碗，装得下 35B 的米 / 每说一句都要烧 token 的……算了，饭要紧）；loaded 后显示「开饭了。8083 就绪 · 本鱼在吃了」并自动进面板；8 分钟未就绪显示「……糊锅了。」提示看日志或重新双击快捷方式。
- 可跳过（右上角按钮 / Esc），可静音（Web Audio 合成小音效，无素材）；尊重 prefers-reduced-motion。
- dashboard-v3-2060.mjs 新增 /splash 路由（同步到本机 kvmem/monitor/dashboard-v3.mjs 并重启 8095 验证 200）。
- deploy/open-panel-2060.ps1：8083 未 ready 时改为后台调 start-2060.ps1（不再阻塞等 6 分钟），随后打开 /splash 让动画显示蒸饭进度；面板不支持 /splash 时自动回退到 /。dashboard/open-dashboard.ps1 同样优先打开 /splash。
- deploy/BfeSetup.cs RepoFiles 增加 dashboard/splash.html；重编 BigFatFish2060-Setup.exe（9,216 B）。
- 设计预览：http://127.0.0.1:8095/splash?scene=1|2|3|ready 可定格看画面（不跳转）。
- 未改引擎 / 性能 / 8083 配置。实测：8095 /splash 200 且 /api/status up=true、max_context=131072；headless Edge 截图验证 scene=1 / cook / ready 三种画面；PowerShell Parser 0 errors；upload_gate PASS。

## v1.6.159 — 2026-12-30 12:47

### 一键部署小白化：桌面「大肥鱼面板」快捷方式 + 自动拉起 8083 引擎和 8095 监控面板
- 新增 deploy/open-panel-2060.ps1：双击快捷方式时若 8083 未 loaded 先调 start-2060.ps1 启动（最多等 360s），然后 8095 未起则用 node 启动 dashboard-v3-2060.mjs（找 BFE_NODE / PATH / Program Files / DSH 自带 node），最后打开 http://127.0.0.1:8095/；找不到 Node 时弹窗提示。
- 新增 deploy/create-shortcut-2060.ps1：在桌面创建「大肥鱼面板.lnk」→ PowerShell 隐藏窗口 → open-panel-2060.ps1 -InstallDir ...（图标 shell32.dll,13）。
- deploy/oneclick-2060.ps1：一键部署完成后自动创建桌面快捷方式；一键启动.cmd 改为调用 open-panel-2060.ps1（启动引擎+面板+打开浏览器）；首装完成后直接打开面板。
- deploy/BfeSetup.cs：RepoFiles 增加 deploy/open-panel-2060.ps1、deploy/create-shortcut-2060.ps1、dashboard/dashboard-v3-2060.mjs、dashboard/chat.html；已部署后再次双击 Setup.exe 改为走 open-panel-2060.ps1（启动引擎并打开面板）；重新编译 BigFatFish2060-Setup.exe（9,216 B）。
- dashboard/open-dashboard.ps1 也兼容新面板：优先启动 dashboard-v3-2060.mjs（回退 panel.mjs），并补 DSH 自带 node 回退，BOM 保持。未改引擎/性能/生产 8083 配置。实测：新建 .lnk 的 Target/Arguments/WorkDir 正确；open-panel 对本机 8083/8095 返回 exit 0；PowerShell 4 个脚本 Parser 0 errors；csc 编译成功。

## v1.6.158 — 2026-12-29 18:41

### 2060 面板（8095）：遥测 / 按钮真值修正 + 界面整理
- 显存：不再用引擎 `/metrics.hardware.gpu_mem_used`（本机 NVML 口径显示 5,677 MiB，且 `nvidia-smi` 已坏）；改为 Windows WDDM `GPU Adapter Memory(*) / Dedicated Usage` 专用占用（实测真值 5,408 MiB / 6,144 MiB），总量从注册表 `HardwareInformation.qwMemorySize` 读取。2 秒后台采样，NVML 只补充 GPU 利用率/温度/功耗（引擎停止时不显示）。
- 内存 / CPU：从引擎 `ram_used`/`cpu` 改为面板进程直接读系统：Node `os.totalmem/freemem` + `os.cpus()` 1 秒 tick 差值；显示已用 / 总量 GiB、可用 GiB 与 CPU%；实测 30.5 / 47.8 GiB、CPU 约 2%（与 Windows CIM/性能计数器交叉核对一致）。
- 其它真值修正：上下文卡去掉假「预算/预留/host」破折号，显示实际 `reserve_mib`、`vram_free_mib`、`sessions`、模式/KV/专家槽；引擎参数去掉占位破折号，「线程」改「工作池」、「MTP」改「草稿接受」；解码大数字/曲线只用真实请求的 `decode_tok_s`（≥50 token 近 8 次中位；正在生成时显示实时均值），空闲不再每秒补假点；「最近请求」总数改用 `totals.requests`，并标明「面板已记录本次 N 条」（引擎环形缓冲只保留 12 条）；面板后台每秒轮询 `/api/status`，未开浏览器也持续抓请求。
- 控件真值修正：128K 档不再指向 native（改为 `basinkv-int8` + ctx 131072，真 128K 74.4）；256K/512K → `basinkv-int8` + ctx 589824，1M → `basinkv-1m` + ctx 1048576。`POST /api/engine-mode?m=...&ctx=...` 校验 ctx、先备份再原子写预设并重启；同模式同窗口返回 `already:true`，不写文件不重启。引擎列表补全 5 个实际 mode（`basinkv-int8` / `basinkv-1m` / `native` / `kvmem` / `seppia`）。「极速/稳准」只在 `.engine-mode=kvmem` 时显示；当前生产 `basinkv-int8` 下 `/api/mode` 返回 `available:false`，不再把实际 `--defer-rank -1` 误报成 speed。「一键优化」改「诊断建议」，只跑 m400 出报告，不再自动应用旧预设。聊天页写死的「上下文 1,048,576」改为从 `/api/status` 动态读取当前引擎窗口。
- 界面：页脚标数据口径与采样时间；显存/内存单位统一为 MiB / GiB；请求列名写明 tok 与解码口径；看门狗标注「最近 4 行（可能不是本次）」。
- 自检：`node --check dashboard/dashboard-v3-2060.mjs` 与页面内联脚本 `node --check` 通过；临时 8097 实例（无 BFE_DAYU）`/api/status`、`/api/mode`、`/api/engine-mode`、`/api/dayu`(disabled) 通过；无头 Edge 渲染 DOM 核对显存 5,408 / 6,144 MiB、内存 30.5 / 47.8 GiB、CPU 2.2%；生产 8083 `loaded=true max_context=131072` 未变。
- 文件：dashboard/dashboard-v3-2060.mjs、dashboard/chat.html、docs/DASHBOARD-STANDARD.md。

## v1.6.157 — 2026-12-27 23:58

### 一键部署：已有本地 Qwen4 GGUF 就不用下 32GB（+ EXE 缓存/参数修复）
- 反馈（RTX 4060 Laptop 8GB，本地已有模型）：一键部署无条件下 32GB。`oneclick-2060.ps1` 新增本地模型扫描（InstallDir/Downloads/Desktop/Documents/models/LM Studio，≥500MB）/编号选择/粘贴路径；`-ModelPath` 校验存在 + GGUF `general.architecture=qwen4exp`（非 Qwen4 拒绝）+ 分片齐全；确认后 `--model` 指向本地文件，跳过下载。
- `BfeSetup.cs`：每次双击刷新 repo 小文件（旧版只在缺失时下载 → 拿不到更新）；命令行参数透传给 ps1（如 `-ModelPath ...`）；RepoFiles 补上 v1.6.156 落下的 `configs/rtx2060-6gb/preset-basinkv-int8-128k.json`（否则 catalog 默认档在 2060 上找不到模板）。重编 `BigFatFish2060-Setup.exe`（9216 B）。
- 本机 scratch 测：`-SkipEngine -ModelPath <真 Qwen4 GGUF> -NoStart` → config 的 `--model` 指向本地路径、ctx131072、BasinKV int8、stage-lend env ✓；arch=llama 假 GGUF 被拒 ✓。未登记显卡仍 warning，走 128K native 默认（不保证）。
- `docs/ONECLICK.md` 更新默认档（BasinKV int8 128K 74.4）与本地模型说明。

## v1.6.156 — 2026-12-27 16:55

### 128K 专用档：BasinKV int8 + --max-context 131072 → 74.4 tok/s（+21%）
- bk157/158 同批 A/B：ctx131072 74.4/72.6 vs ctx589824 61.4/62.3；专家槽 1607/1611 vs 1563/1574；gate28 28/28。
- 新 catalog 默认入口 rtx2060-poly18mod-basinkv-int8-128k（config preset-basinkv-int8-128k.json，ctx 131072）；原 rtс2060-poly18mod-basinkv-int8 改 256K–512K 用（ctx589824）。
- live preset max-context→131072；8083 重启 loaded ctx131072。
- benchmarks §117；ledger bk156–158。

## v1.6.155 — 2026-12-27 15:00

### 开源协议合规自查（docs/LICENSE-AUDIT.md）+ README 明写上游署名
- 明写：本引擎基于 PolyStrata v0.2.20-poly.18（MIT）修改（改 engine.cpp/engine.hpp 两处 stage-lend 默认 ON）→ 公开 patch。
- 结论：MIT 允许修改并用 AGPL-3.0 发布组合（保留上游版权/许可文本即可）；MIT→AGPL 兼容；Apache-2.0 (KVMem) 与 GPLv3/AGPLv3 兼容。
- README 标题区加「基于 PolyStrata v0.2.20-poly.18（MIT）修改」+ LICENSE-AUDIT 链接。

## v1.6.154 — 2026-12-27 14:50

### 128K 默认档 → BasinKV int8（poly18-mod）：真 128K 68.6 tok/s（用户：哪个快就用哪个）
- 依据 §116：真 128K needle（125,661 token）native poly15 54.5–61.3 → BasinKV int8 68.6 tok/s。
- catalog：`rtx2060-poly18mod-basinkv-int8` 设为 default（decode_by_ctx 加 131072:68.6，label 改 128K–512K）；`rtx2060-poly15-native-128k` 去 default、标 legacy（m400 短屏 87.14）。
- live：`.engine-mode=basinkv-int8`；kvmem preset-basinkv-int8.json exe → poly18-mod；8083 已重启 loaded（ctx 589824）。

## v1.6.153 — 2026-12-27 01:15

### 128K 真长上下文实测 + 更正口径（benchmarks §116）
- 真 128K 上下文（needle prompt 125,661 token）：native poly15 decode 54.5 / 61.3 tok/s；BasinKV int8 68.6 tok/s（+12~26%）。之前「128K 87.14」是 m400 短屏口径，已更正。
- docs/benchmarks.md §116；ledger bk150/bk151。

## v1.6.152 — 2026-12-27 00:26

### 修正 v1.6.151 遗漏：repo 模板去 --batch + §115 槽位口径
- `configs/rtx2060-6gb/native-8083.json`：去掉 `--batch 2`（v1.6.151 漏改；catalog 128K 档的 arg_override 只覆盖 max-context、**不**覆盖 --batch，不去掉的话一键部署 128K 会带 batch2 → 1441 槽而非宣称的 1643）+ `display_name` 改回 `native poly15`（原误留 `poly18-mod stage-lend`，与 exe=poly15 不符）。与 live（poly15 无 batch）一致。
- `docs/benchmarks.md` §115：槽位口径修正——当前生产 8083（restore 后无 --batch）= **1643 槽 → m400 87.14**（主控 12-26 深夜实测 86.53/87.44/87.14）；删去「生产常态 ~1420 槽 → 81–84」的过时说法（那是 16:3x 带 batch2 的旧数，非当前生产）。
- 实测依据：主控 m400（生产 8083 poly15 无 batch，1643 槽）+ bk148 同批 A/B。

## v1.6.151 — 2026-12-26 22:55

### 128K 生产回巅峰：poly15 无 --batch · 87.14 tok/s（catalog 默认档切 poly15）
- **生产**：128K 档 exe poly18-mod → **poly15**（用户决定：128K 单独用 poly15；256K/512K 仍 poly18-mod），配置去掉 `--batch 2` → 专家槽 1441→**1643**。
- **bk148 同批 A/B**（128K，整卡 1643 槽，warmup+3 轮）：poly15 中位 **86.68** vs poly18-mod **85.82** → **平手**（+1.0%，轮间噪声内）。
- **87.7 巅峰复现**：生产 8083（poly15 无 --batch，1643 槽）m400 中位 **87.14 ≈ 87.7**。旧「87.7 vs 79.65」之差 = 显存余量 / 专家槽数条件不同，**非引擎回退**。
- catalog/engines.json 128K 默认档 → **poly15 87.14**（benchmarks §115）；README / CATALOG / DASHBOARD-STANDARD / ONECLICK 的「当前 128K」口径同步到 87.14/poly15；`native-8083.json` 模板提交（poly15 无 --batch）。
- 实测依据：tune2/ledger.json `bk148-poly15-128k` / `bk148-poly18mod-128k`（valid=True）+ 生产 m400（用户 12-26 22:2x 在 8083 实测）。

## v1.6.150 — 2026-12-26 18:20

### 源码公开：可复刻的补丁 + 复刻步骤（docs/SOURCE.md）
- `patches/polystrata-poly18-mod-stage-lend-default.patch`：基于上游 v0.2.20-poly.18 的 diff（engine/src/poly/engine.cpp、engine.hpp），把 STRATA_POLY_STAGE_LEND_DECODE 默认从 OFF 改为 ON → poly18-mod（生产，§114）。
- `patches/polystrata-poly19-mod-stage-lend-default.patch`：同改法移植 main b11dcc2（512K 61.3 vs 66.4 → 未采纳，留档）。
- `docs/SOURCE.md`：上游 tag → git apply → CMake 构建命令（sm75）→ CUDA DLL → config → gate28/needle 验证。也说明「官方 poly18 release + STRATA_POLY_STAGE_LEND_DECODE=1」等价路线（一键安装器用的）。
- README 文档表加入 docs/SOURCE.md；patches/README.md 重写。

## v1.6.149 — 2026-12-26 17:06

### 一键部署 EXE 安装器（BigFatFish2060-Setup.exe）+ 引擎源 poly15→poly18 官方 release（=poly18-mod 行为）
- 新增 **`BigFatFish2060-Setup.exe`**（源码 `deploy/BfeSetup.cs`，.NET Framework csc.exe 编，~8KB）：双击 → 检查本机（GPU/内存/磁盘/Python）→ 检查安装目录 → 缺什么拉什么（引擎+模型+配置）→ 写配置 → 启动 8083 → 等 `/health` loaded；**以后再双击 = 直接启动**。未签名 exe → 浏览器下载会触发 SmartScreen，docs/ONECLICK.md 已说明（更多信息 → 仍要运行；源码可自编核对）。
- `deploy/oneclick-2060.ps1`：引擎下载 **poly15 → PolyStrata v0.2.20-poly.18 官方 release**（`strata-poly-windows-x64-932700327a247a50.zip`，141,403,554 B；官方按 sm_75;86;89;120 编译 → RTX 2060 原生）；terminal 源码 zip 同步到 tag poly.18。
- **poly18-mod 行为用 env 复现，无需自托管二进制**：poly18-mod 与上游 poly18 只差一处默认（stage-lend decode ON）。官方 release 默认 OFF → 一键写出的配置带 `"env": {"STRATA_POLY_STAGE_LEND_DECODE": "1"}`（serve.server `child_env` 把 config env 并入引擎环境）→ 行为等同 poly18-mod。
- 一键档位：不带 `-Engine` 时**自动选 catalog 默认档**（128K poly18-mod 79.65）；无唯一默认时才回退手动编号选择。
- `deploy/start-2060.ps1`：头注 poly.15 → poly18+stage-lend。
- README 顶部「一键部署」节 + `docs/ONECLICK.md` 重写：EXE 直链 + 「双击就行」+ SmartScreen 说明 + 已验证/未验证分列。
- **验证**（本机 2060）：ps1 Parser 0 错误（UTF-8 BOM）；`-SkipEngine -SkipModel -NoStart` 配置生成含 `env.STRATA_POLY_STAGE_LEND_DECODE=1` + `--max-context 131072` + 无 vision；自动选档 ✓；EXE 编译 ✓；poly18 win zip / 源码 zip URL HTTP 200 ✓。**未验证**：从零完整下载链路（引擎 135MB+源码+模型 32GB）+ 干净机器首次启动 loaded（本机 GitHub ~20KB/s）；官方 release 引擎 decode 未在干净机器复测——表中 79.65/69.7/66.4 引 §114（poly18-mod / poly18+stage-lend 实测），官方 release 同源+含 sm75 SASS+env 开 stage-lend，应一致（按数据纪律如实标「未复测」）。
- 无性能改动、无新 benchmarks/新 §。

## v1.6.148 — 2026-12-26 16:10

### 文档：把过时数字更新到最新（poly18-mod）— 无性能/代码改动
- README headline/badge/表格/「两种运行模式」：poly.15→poly18-mod；128K 87.7→79.65；512K 64.3→66.4；1M 52.0→57.4（legacy）
- docs/CATALOG.md 示例、docs/DASHBOARD-STANDARD.md 档位表同步

## v1.6.147 — 2026-12-26 15:40

### 许可：原创部分 → AGPL-3.0（+ 商业授权）+ 商标声明；NOTICES 更新到 poly18-mod（无性能改动）
- LICENSE → GNU AGPL-3.0（同文 LICENSE-AGPL-3.0.txt）；原 Apache-2.0 文本保留为 LICENSE-Apache-2.0.txt（KVMem 等 Apache 组件的原许可）。
- 本项目原创部分（docs / tools / scripts / dashboard / patches）以及我们对 PolyStrata 的修改 poly18-mod → AGPL-3.0；上游 PolyStrata（MIT）与 KVMem（Apache-2.0）仍按各自原许可（docs/LICENSE-PolyStrata-MIT.txt / LICENSE-Apache-2.0.txt）。
- 新增 COMMERCIAL-LICENSE.md（想闭源商用 → 需另购商业授权）；TRADEMARK.md（「大肥鱼引擎 / BigFatFish Engine」名称 ™，AGPL 不授予商标权，不得冒用/暗示官方背书）。
- docs/THIRD-PARTY-NOTICES.md 更新：PolyStrata 从 poly.11 改为当前 poly18-mod 事实 + stage-lend 改动（STRATA_POLY_STAGE_LEND_DECODE 默认 ON）署名。
- README 许可节/徽章 + 版本行 + ITERATIONS 行。



## v1.6.146 — 2026-12-26 05:53

### catalog/engines.json 反映 poly18-mod 生产（一键部署登记；无新实测）
- rtx2060-6gb：native-128K → **poly18-mod**（decode 79.65，**default**）+ BasinKV int8 256K–512K → **poly18-mod stage-lend**（69.7 / 66.4）；source benchmarks §114。
- 旧 poly15 128K 87.7 / 256K–512K 69.7–64.3 条目去掉（被 poly18-mod 取代）；1M wht4 条目保留并标 **legacy**（1M 暂停、未在 poly18-mod 复测；poly17 57.4）。
- config 模板 exe 同步 poly18-mod（native-8083.json + preset-basinkv-int8.json；.bak 备份；部署脚本仍会把 exe 换成本机下载路径）。
- updated → 2026-12-26。catalog 登记的是 §114 的提升（无新实测、无新 §）。
## v1.6.145 — 2026-12-26 05:50

### 生产引擎 poly18 → poly18-mod（stage-lend decode 默认 ON fork）：512K +4.4% / 256K +5.8–8.7%；gate28 28/28 ✅
- poly18 首个源码 fork（`_upstream\poly18-mod\`，engine/src/poly/ 两处，.bak 备份）：`STRATA_POLY_STAGE_LEND_DECODE` 默认 ON（空闲 staging VRAM 借给 expert cache）；env=0 可回退。
- 速度（2060 sm75 · 真 prompt needle · 同批 A/B）：256K 64.1→69.7（+8.7%，bk136）/ 68.6→72.6（+5.8%，bk135）；512K 63.6→66.4（+4.4%，bk137）；fork 默认 exe 复现（bk138 66.0/62.7）。
- 质量门 gate28（temp 0）：589824 ×3 = 27/27/27（baseline 27/26/26 不差于）；**生产配置（128K --batch 2）= 28/28 ✅**（genTps 94.22）。
- 128K sanity m400 = 79.65（poly17 基线 78.64 一致，无回归）。生产 exe → poly18-mod；8083 loaded 131072 + preflight 15/15 ✅。
- 原始数据 docs/data/stage-lend-bk137-bk138-2060.json；benchmarks §114。相关记否（lazy-kv/combo/B6=1）留 tune2 ledger。
## v1.6.144 — 2026-12-24 14:29

### 生产引擎升级 **poly15 → poly17**（上游最新优先；gate28 28/28）
- 上游 v0.2.20-poly.17（12-23 16:51Z）build SM75；gate28（128K+--batch2）28/28 ✅ genTps 90.26。
- 生产模板 exe + repo config exe → poly17；8083 loaded 131072。
- 坑：poly17 build 缺 cublas64_13.dll 等 → 0xC0000135 → 从 poly15 build 拷 16 DLL。
- m400 单次 78.64（低于 87.7，待复测）；256K needle 平均 64.2 vs poly15 69.9（未验证提升）。
## v1.6.143 — 2026-12-24 12:52

### 上下文卫生（context rot 对策）→ docs/CONTEXT-HYGIENE.md
- 网上做法落地：structured note-taking（tune2\STATE.md 冷启动看板）· 主动压缩/重置（写完 STATE.md 后新会话冷启动）· 子 agent 隔离 · tool clearing · 只写事实不写散文摘要 · 已否清单只增不减。
- SELF-UPGRADE §7 指向；依据 Chroma Context Rot / Anthropic context engineering / Claude Code session management（链接见文档）。
## v1.6.142 — 2026-12-24 01:39

### 更正 v1.6.141 的 § 编号（并发正文补进 §111）+ 记上游巡查 §112
- v1.6.141 写「benchmarks §110」有误（§110 是 ThinkBook 那节）→ 多路并发正文写进 **§111**；README/ITERATIONS 引用已改。
- **§112 上游更新检查 2026-12-24 01:35**：poly.17 已发；poly.16 已 build，256K 短屏 84.0 vs 84.3 持平 → 真 256K needle A/B 在跑；basalt v1.1.0 拆解；seppia v0.8.3 等。
## v1.6.141 — 2026-12-24 00:52

### 多路并发 `--batch 2` 采纳（gate28 28/28 ✅）：aggregate 86→107 tok/s（+25%）
- 新指标 多路并发（concbench.mjs）：N=1/2/4/8/16。默认串行 ~85–88；`--batch 2` 单流 86 不掉、aggregate 107 到 N=16（+25%）；batch4/8 可到 115/127.5 但 single-stream −5~8%；batch12 无优势。
- 生产 native 模板加 `--batch 2` → 8083 loaded 131072 确认；gate28 28/28（genTps 94.03）。
- 原始 docs/data/concurrency-2060-20261224.json；benchmarks §110。
## v1.6.140 — 2026-12-24 00:22

### 用户 00:20 改：**能同时开工的就同时开工**（并行原则）
- docs/SELF-UPGRADE.md §2：Qwen4 24h 都可以干（免费）→ 谷时主控在干活的同时也同时给 Qwen4 派可独立做的活（调研/草稿/算账/写脚本）；峰时 Qwen4 单独值班。不是二选一。
