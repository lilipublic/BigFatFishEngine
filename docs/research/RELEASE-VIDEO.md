# 发布视频脚本（草稿 v0.1）

目标：3–5 分钟，B 站/YouTube 横屏 1080p。核心信息：**一张 6GB 老卡（RTX 2060）跑 Qwen4-35B-A3B，1M 上下文、80–90 tok/s、28 题 27/28、needle 通过**；开源两项改动（Session Hydration、rk4v4 4-bit KV）与一条“原生 poly.15 高速模式”配方（复现 B 站 BV1JzUhzoEsU）。

## 片头（0:00–0:15）
画面：`nvidia-smi` 显示 RTX 2060 6GB → 切 `curl 8083/health` 返回 `max_context: 1048576` → 终端打出 `m400 80.15 tok/s`。
字幕/口播：
> 6GB 显存，35B 参数的 MoE，100 万 token 上下文，解码 80 tok/s 以上。不是演示，是这台 2060 上的日常。

## 问题（0:15–0:45）
- 6GB 装不下 35B：专家放不下 → 于是把专家分层：VRAM 缓存 + 主机内存；上下文 KV 放主机内存（KVMem）。
- 但代价：KVMem 的换页让 decode 只有 60 出头；换一条原生路径反而更快（这是本期最大的反直觉点）。

## 我们做了什么（0:45–1:45）
1. **Session Hydration**：空闲会话 KV 落盘 `.kvhyd`，重启复用前缀；4,220 tok 存档 → 重启后 prefill 11.4 s → 0.92 s（~11.5×）；needle 通过。
2. **rk4v4 4-bit KV**（opt-in）：K 侧 WHT256+4×64 组 RMS+16 级 Lloyd-Max，V 侧 G32 absmax INT4；KV payload 444→257 MiB（−42%），28 题 26/28；代价是 prefill 慢 12–14%。
3. **MMVQ launch 调优**（`STRATA_POLY_MMVQ_TUNE`）：探针 396 臂，q6_256 −37.8%、wqkv −8.3%，逐位一致；Q4_K 的探针胜者端到端疑似回退 → 已回退。
4. **原生 poly.15 高速模式**（关 KVMem）：`--window 8 --lookup 3 --snap-dtype fp16 --draft-cache-boost 2.0 --draft-head-q4 --draft-screen --dense-requant q4_k` 等；m400 **80.15**、28 题 thinking-on **27/28**（genTps 90.25）、needle 16,798 通过、1M 可加载；DFlash2 在 6G 上 80.14，无增益（如实说明）。

## 数据画面（1:45–2:45）
- 表格：KVMem 64–65 vs 原生 80.15；28 题 24–27/28 vs 27/28；needle 通过；上下文 1M。
- 强调口径：28 题统一 **thinking-on**；thinking-off 时 23/28，差异是思考开关不是引擎。
- 诚实说明：`--tail-skip 4`、`--dense-requant q4_k`、`--snap-dtype fp16` 是有损近似；不宣称逐位无损。

## 怎么复现（2:45–3:30）
- GitHub：`dafeiyu-engine`（README / 许可证 / `configs/rtx2060-6gb/` 两套配置 / `docs/benchmarks.md`）。
- 一键：`start.example.ps1`（KVMem 模式）/ `start-native.ps1`（原生高速模式）。
- 依赖上游：KVMem v0.20（Apache-2.0）、PolyStrata v0.2.20-poly.15（MIT）。

## 片尾（3:30–4:00）
- 局限：仅 sm_75 + Windows + 这一套模型/量化验证过；单卡 6GB；1M 下首 token 慢；有损项已标。
- 一句邀请：如果你也是 6GB 卡，仓库里有完整参数，欢迎对照复测。

## 录制清单
- `node D:\HarnessWork\kvmem\bench\m400.mjs`（8083）/ `m400-8085-native.mjs`
- `node D:\HarnessWork\kvmem\bench-coldq2\needle.mjs --port 8083 --tokens 12000`
- `node D:\HarnessWork\kvmem\bench-coldq2\bench2-native-think.mjs --port 8085`
- `Get-Content watchdog-8083.log -Tail 5`、`curl 8083/health`
- 8085 原生：`configs\rtx2060-6gb\start-native.ps1`

## 待办
- [ ] 定稿口播文字（本稿是提纲）
- [ ] 录屏（终端 + 任务管理器显存曲线）
- [ ] 剪辑/字幕/BGM
- [ ] 上传：标题、简介、置顶评论（配置全文）
