# 界面更新统一标准（dashboard · 按机型定制版）

> 2026-12-22 用户定。**所有改 dashboard 的 AI / 人，先读这篇。**
> 适用：改 8095 面板、加/改引擎选择、加/改上下文档位、改工作台等可选块、做新机型的定制版。

## 0. 一句话

**一个机型一份「机型版」文件，共用一套流程：改之前定身份 → 只改本机型文件 → 自检表全过 → 四件套 + gate PASS → push/tag。别的机型的文件不许动。**

## 1. 归属表（谁是谁）

| 机型 | 仓库文件 | 本机 8095 跑的 |
|---|---|---|
| RTX 2060 6GB | `dashboard/dashboard-v3-2060.mjs` | `D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs`（2060 版） |
| RTX 4090 24GB | `dashboard/dashboard-v3-4090.mjs`（4090 特供，v1.6.175 起） | 4090 会话自己的 8095 |
| 其它 / 新机型 | 新建 `dashboard/dashboard-v3-<机型>.mjs` | — |
| 旧便携面板 `dashboard/panel.mjs` | v1.6.17 旧极简；**不再作为推荐入口** | — |

- 4090 版 v1.6.175 起叫 `dashboard/dashboard-v3-4090.mjs`（以 2060 v1.6.174 面板为基线 + 4090 模块）；旧 `dashboard-v3.mjs`（v1.6.88/89–1.6.174 的 4090 特供历史名）已删除。**别把它当公共 core 去改**。2060 的改动只进 `dashboard-v3-2060.mjs`。
- 改公共 bug（两边都有的）：**两个文件都改 + 同一次提交**。只改一边 → CHANGELOG 写明「只 2060」或「只 4090」。
- 改完要同时更新本机线上文件（2060：`D:\HarnessWork\kvmem\monitor\dashboard-v3.mjs`），保证 repo = 线上。

## 2. 改之前（每次都要）

1. `git fetch origin --tags`；`git log -5 --oneline`；看 `VERSION`、CHANGELOG 顶部三节。
   - 别的会话可能刚推了同号（2026-12-22 撞过 1.6.81/82、84、88/89）→ **用下一个号**；被抢号就 rebase 后重做。
2. 确认机型 & 文件名（§1）。**2060 只改 `dashboard-v3-2060.mjs`，4090 只改 `dashboard-v3-4090.mjs`。**
3. 读 §4 本机型档案 —— 新加按钮/标签的数字要跟它一致（实测数字，不许编）。

## 3. 必须遵守的界面规则

1. **引擎选择**：显示总数 + 序号（`引擎 N/3 ▾：名字`）；点开是**列表选择**（不是点一次盲轮换），每个引擎写 **优 / 劣**（带实测数字），当前项标 `← 当前`，输入编号才切。
2. **档位按钮**（2060）：`128K / 256K / 512K / 1M` 四个 → 点一下切到该档**最优配置**（`.engine-mode` 新值 + 重启）；按钮 title 写该档实测 decode。
3. **本机专用块必须默认关**：大肥鱼工作台侧栏只有 `BFE_DAYU=1` 才显示；无 env 时 `/api/dayu*` 返回 `{disabled:true}`。以后加任何「只有作者机器有」的东西都照此（env 开关，默认 off）。
4. **不许删公共 API**：`/api/status`、`/api/engine-mode`、`/api/mode`、`/api/dayu` 等保留；改返回结构要向后兼容。
5. **自检时不许改生产状态**：不切 `.engine-mode`、不重启 8083。要验证切换 → 验完切回并在记录里写明。
6. 删旧 UI 前先查引用（例：v1.6.92 删旧预设下拉 `presetSel` / `presetSave`，因 JS 有 `if(!sel) return` 守卫才安全）。
7. 参数数字、标签必须来自实测或已记录的结果；不写「大概/应该」。
8. **静态资产随仓库走**：`dashboard/chat.html`（打开聊天 /chat 的页面）。`CHAT_HTML = process.env.BFE_CHAT_HTML || fileURLToPath(new URL('./chat.html', import.meta.url))` —— 不许硬编码作者绝对路径（v1.6.94 修：原来写 D:\HarnessWork\kvmem\monitor\chat.html → 别人 clone 后点「打开聊天」= chat.html missing）。

## 4. 机型档案（每台机维护一段，放这里）

### RTX 2060 6GB（v1.6.90+）

- 引擎（5 个，优/劣在选择列表里；对应 watchdog 实际支持的 `.engine-mode`）：
  - `basinkv-int8` BasinKV int8 + poly18-mod — 优：128K ctx 84（当前默认）；窗口 589824 时 256K 69.7、512K 67；劣：窗口由 preset 决定，切档要改预设并重启
  - `basinkv-1m` BasinKV 1M wht_int4 + poly18-mod — 优：ctx 1048576（历史 57 tok/s，legacy 口径）；劣：最慢、加载更久
  - `native` PolyStrata poly18-mod（stage-lend 默认 ON）— 优：短上下文最快（128K m400 87.14）；劣：ctx 131072 上限，要更大窗口需切 BasinKV
  - `kvmem` KVMem v0.20.poly1 — 优：1M 可用 47.3；512K 57.2；劣：短上下文较慢（server 58.3 / m400 64.5）
  - `seppia` sm75 seppia v0.6.4 — 优：1M ctx、DFlash2；劣：最慢（1M 14.86；短 37.8）
- 档位 → `.engine-mode` + `ctx` → 配置 → 实测 decode（v1.6.158 起 128K 走 BasinKV int8，不再把 native 当 128K 档）：

| 档位 | mode / ctx | 配置 | decode |
|---|---|---|---:|
| 128K | `basinkv-int8` / 131072 | preset-basinkv-int8.json (ctx 131072) | 84（真 128K） |
| 256K | `basinkv-int8` / 589824 | preset-basinkv-int8.json (ctx 589824) | 69.7 |
| 512K | `basinkv-int8` / 589824 | 同上 | 67 |
| 1M | `basinkv-1m` / 1048576 | preset-basinkv-1m.json (ctx 1048576, wht_int4) | 57（legacy） |

- `POST /api/engine-mode?m=...&ctx=...`：`basinkv-int8` 只接受 ctx 131072 / 589824，`basinkv-1m` 只接受 1048576；写预设前备份 `preset-basinkv-int8.json.bak-before-ctx-switch`，临时文件 + rename 原子写。已是同模式同窗口时返回 `already:true`，不写文件、不重启。
- 遥测口径（v1.6.158 修正；不再把引擎 `hardware` 当唯一真值）：
  - 解码 / 缓存 / 请求 / 累计 / 上下文 = 引擎 `/metrics` 实测
  - 内存（物理）/ CPU = 面板 Node `os` 系统 API 1 秒采样，显示 GiB（1024³）
  - 显存（专用）= Windows WDDM `\\GPU Adapter Memory(*)\\Dedicated Usage`（后台 2 秒采样，取最大适配器）+ 注册表 `HardwareInformation.qwMemorySize` 总量；**不再显示引擎 `gpu_mem_used`**（本机实测该口径 5,677 MiB，WDDM 真值 5,408 MiB，差约 269 MiB）
  - GPU 利用率 / 温度 / 功耗 = 引擎运行且 `/metrics` 新鲜时的 NVML 采样；引擎停止时隐藏
  - 请求表：面板后台每秒抓取 `/metrics.requests` 并落盘；引擎环形缓冲只保留最近 12 条，所以表头写「面板已记录本次 N 条」，总数用 `totals.requests`（两者不混）
  - 解码速度大数字 = 本次启动最近 8 条 ≥50 token 请求的 `decode_tok_s` 中位；正在生成时显示实时均值；曲线只画真实请求点，空闲不补假点
  - 极速 / 稳准（defer-rank）仅在 `.engine-mode=kvmem` 时显示；其它模式 `/api/mode` 返回 `available:false`、`mode:"unavailable"`
  - 「一键优化」改为「诊断建议」：只跑 m400 给建议，不再自动应用旧预设
  - 聊天页上下文数从 `/api/status` 读取，不再写死 1,048,576

- 可选块：大肥鱼工作台 → 仅 `BFE_DAYU=1` 显示（本机启动 8095 时要带；别人默认看不到）
- 端口：`PORT`（默认 8095）；改完重启 8095。

### RTX 4090 24GB（v1.6.175）

- 文件：`dashboard/dashboard-v3-4090.mjs`（4090 特供，线上 8095；v1.6.175 起 = 2060 v1.6.174 面板基线 + 4090 模块）。引擎 = 4090 引擎模块（`configs/rtx4090-24gb` 的 5 个 json + `tools/bfe_engine.py`）；`/api/engine-mode` 的 engines 来自配置的 engine/label/context/vision/pro/con/best。`pro`/`con` = 列表里的优/劣 文案（带实测数字）。
- 引擎（5 个，`引擎 N/5 ▾：名字` 列表选择，输入编号才切；★ = `best: true` 的 4090 最优解 seppia070，排第一、当前）：
  - **seppia070 ★** — 优：4090 最快（公平对决 n=15 中位 429.8 / mean 546.9 / 峰 883.8）；1M ctx + vision。劣：1M 长上下文压测后掉速 ~430→~260，重启即回（quick 412.8）
  - **seppia082** — 优：上游最新 v0.8.2，1M int8 KV（同题 377.3 中位 / 487.0 平均；横评 404.5 / 493.5）。劣：无 vision；1M 时 37/40 层 MoE host-backed（15.03 GiB pinned）→ 比 seppia070 慢 6–11%
  - **seppia** — 优：0.7.0 Hybrid（DFlash2+Suffix）1M + vision（388.5 中位 / 523.8 平均）。劣：比 DFlash2-only seppia070 慢 ~10%
  - **seppia_run40** — 优：524,288 ctx 最快（411.3 中位 / 492.2 平均，Q4_TREE，chunk 8192）。劣：不能 1M（524,288 就 OOM）、无 vision
  - **strata** — 优：PolyStrata 原生 1M + vision（DFlash2，q8_0 KV，hc-fp8）。劣：最慢（调优后中位 283.8）
- 没有档位按钮：4090 不按上下文档位切；`/api/mode` 的 speed/quality 是 2060 的，4090 上隐藏。
- v1.6.176 清 2060 残留：`/splash` 302 跳 `/`（没有 2060 启动动画）；页脚数据口径写 `/v1/stats` + `/v1/logs`（statsAsMetrics，4090 无 `/metrics`）；`/api/update`、`/api/optimize` 返回 4090 停用。
- 当前生产：seppia070（512K ctx，hybrid DFlash2，fp8 KV，draft int8 T12，min-conf 0.7，prefill-chunk 2048，vision on；256K 套件中位 393.7）。`/metrics` 404 → 回退 `/v1/stats` + `/v1/logs`（statsAsMetrics）；`BFE_API`（默认 `http://127.0.0.1:8080`）、`BFE_WLOG=D:\seppia\logs\serve.err`、`BFE_HOME`/`BFE_CFG_DIR`（默认仓库 `configs/rtx4090-24gb`）、`BFE_DAYU=1`（工作台）等 env 可覆盖。
- 详见 `docs/BENCH-4090.md`、`configs/rtx4090-24gb/README.md`。

## 5. 改完自检表（全过才算完，缺一项不上库）

- [ ] `node --check <file>` pass
- [ ] 重启自己的 8095（2060 要带 `BFE_DAYU=1`）→ 记新 PID
- [ ] `GET http://127.0.0.1:8095/` 200；HTML 含你要加的 id / 文案；**已删的 id 不再出现**
- [ ] API smoke 200：`/api/status`、`/api/engine-mode`、`/api/mode`、`/api/dayu`（带 env → 正常；临时 `PORT=8097` 无 env 的实例 → `disabled:true`）
- [ ] `/api/engine-mode` 的 mode 正确、与 `.engine-mode` 文件一致（当前 native）
- [ ] 8083 状态没被自检改掉：`/health` loaded=true 且 max_context 与自检前一样（现在 131072）
- [ ] 目视/截图：引擎 N/3（4090：N/5）、4 个档位按钮（4090 无）、工作台按 env 显隐
- [ ] `/chat` 200（chat.html 在 repo dashboard/ 下、相对路径读取）；`/api/models` 200
- [ ] 有实测数字 → `docs/benchmarks.md` 新 §（编号递增）

## 6. 发版（和别的一样：四件套 + gate）

`CHANGELOG.md` 顶部 `## vX.Y.Z — YYYY-MM-DD HH:MM` → `README.md` 版本行 + 迭代表顶行 → `docs/ITERATIONS.md` 末行 → `VERSION`
→ `node tools/upload_gate.mjs` **PASS** → `git add -A && git commit -m "vX.Y.Z: …"` → `git push origin main` → `git tag -a vX.Y.Z -m …` → `git push origin vX.Y.Z`
- 被抢号 / push 被拒 → `git fetch` → `git reset --hard origin/main`（或 rebase）→ 把改动重做成下一号 → 重跑 gate → 再 push。
- CHANGELOG 里 **别写通配符路径**（gate 会 FAIL）；写具体文件。
- 带时间 HH:MM（v1.6.62 起 gate 强制）。

## 7. 新机型上架（照抄）

1. 新建 `dashboard/dashboard-v3-<机型>.mjs`（拷 2060 版改）。
2. 改：引擎列表（名称 + 优/劣）、档位表（mode → 配置 → decode）、默认 env。
3. 启动脚本 / configs：`configs/<机型>/…`。
4. 自检表（§5）→ 在本文档 §4 加该机型档案 → 四件套 → gate → push/tag。
5. 该机型要工作台的 → 启动 8095 时带 `BFE_DAYU=1`。
