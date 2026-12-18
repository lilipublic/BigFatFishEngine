# 可借鉴功能清单（参考 Plinth v0.1.0，Scorp1o117/plinth，Apache-2.0）

对照我们的 8083 产线和面板（dashboard-v3.mjs、chat.html）：

| Plinth 功能 | 我们现状 | 结论 |
|---|---|---|
| 先算显存再决定下载（读 GGUF 文件头估 VRAM/RAM/磁盘，给出能不能跑） | 没有；靠人工经验调 --vram-reserve-mib / --expert-swaps | **可抄**：做一个小脚本 `tools/fit_estimate.py` |
| 自动推荐量化/引擎，可手调，一套模型存多套命名配置 | 有 极速/稳准 两档（defer-rank），配置写在启动器里 | 可把两档 + 原生/KVMem 做成命名配置 |
| 下载中途校验 SHA-256、断点续传、损坏隔离，可选 HF/ModelScope 源 | 刚做过：分块续传 + 逐块 tracker + sha256 校验（手动），脚本 `tools/hf_download.py` | **已抄**（本次入库；hf-mirror 源） |
| 换模型不改端口（固定 /v1，OpenAI + Anthropic Messages） | 8083 固定端口，两种接口都有 | 已具备 |
| 实时监控（速度/首字/上下文/显存/内存/GPU） | 面板已有；并修了速度中位、启动中、native 字段 | 已具备 |
| 内建测速（可对比不同引擎） | 有 m400 / 28题 / needle 脚本，但面板没有按钮 | **可抄**：面板加“跑分”按钮调 m400 |
| 引擎更新前先做启动测试、不通过就回退 | 我们有 .engine-mode 回退（KVMem），没有自动启动测试 | 部分（回退有） |
| 局域网共享 + 可选 API key | 没有 | 可抄（低优先级） |
| 中英双语、零遥测、Apache-2.0 | Apache-2.0；零遥测；面板中文 | 已具备 |

## 已落地
- `tools/hf_download.py`：8 线程 32MB 分块、断点续传（.chunks.json）、403 换签名 URL 重试；下完用 `Get-FileHash` 对 HF 的 `x-linked-etag`（sha256）核对。

## 已落地（2026-12-18 晚）
1. 面板“跑分”按钮：`/api/bench` spawn `bench/m400.mjs`，显示中位 tok/s（实测 75.27，17 s）。
2. 面板“引擎切换”按钮：`/api/engine-mode?m=native|kvmem` → 写 `.engine-mode` → 查杀引擎 → `schtasks /Run /TN KVMem-Engine` → 调度器按模式起；实测 native→native 重启 99 s 到 loaded。
3. `tools/fit_estimate.py`：读 GGUF 头部估显存/内存（本机 IQ4_XS：dense 2.33 GiB + expert 16.77 GiB，KV 0.53 GiB，6GB 卡约 1776/10496 专家进显存，其余 13.93 GiB 需 RAM → OK）。

## 待做
4. 命名配置（参数预设保存）。
5. 更新前启动测试 + 自动回滚（现在只有手动 .engine-mode 回退）。
