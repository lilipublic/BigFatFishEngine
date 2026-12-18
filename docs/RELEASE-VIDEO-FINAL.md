# 发布视频文案（可照读版 v1）— 大肥鱼引擎 dafeiyu-engine

> 用法：口播稿直接照读；【画面】是录屏提示；数字口径都是本机 2026-12-18 实测（RTX 2060 6GB / i7-10700 / 48GB DDR4 / Win11 / CUDA 13.5 / Qwen4-35B-A3B-abliterated-UD-IQ4_XS）。

## 标题（选一）
1. 6GB 显存跑 35B 模型：我把 Qwen4 跑到了 80 tok/s，上下文 100 万
2. 一张 RTX 2060 跑 Qwen4-35B：从 60 到 80 tok/s，我做了哪些取舍
3. 6G 老卡本地跑 35B：大肥鱼引擎开源（1M 上下文 · 28/28 · 无审查）

## 简介（复制用）
```
大肥鱼引擎（dafeiyu-engine）：基于 KVMem + PolyStrata 的本地推理改良版（Apache-2.0/MIT fork）。
在一张 6GB 显存的 RTX 2060 上跑 Qwen4-35B-A3B，1,048,576 token 上下文、无审查版。
实测：m400 解码 75–80 tok/s；28 题综合 28/28（thinking-on）；16,798 token 针测通过。
两种模式：原生 PolyStrata poly.15（更快）/ KVMem（带会话水合 11.4s→0.92s 与 4-bit rk4v4 KV）。
仓库：<GitHub 链接待填>
本视频是个人实测分享，参数与数据都在仓库 docs/benchmarks.md，欢迎对照复测和提 issue。
```
标签：`本地大模型` `Qwen4` `RTX2060` `KVMem` `PolyStrata` `llama.cpp` `6GB显存` `开源` `长上下文`

## 口播稿（约 2 分 30 秒，按时间轴）

**【0:00–0:15 开头】**
（画面：任务管理器显存条 6GB 拉满 + 终端打出 `m400 中位 78.7 tok/s`）
“6GB 显存的 RTX 2060，跑 35B 参数的 Qwen4，上下文 100 万。不吹不黑，先把数字放这：解码 75 到 80 tok/s，28 道综合题 28 对 28，一万六千 token 的海捞针，答对了。”

**【0:15–0:45 为什么难】**
（画面：模型文件夹 30GB + 显存 6.1GB 红线）
“35B 的模型光权重就 30 个 G，6GB 显存肯定装不下。所以关键就两件事：专家权重得放在内存里按需读，KV 缓存要能塞进 100 万上下文。这两件事，靠的是 KVMem 和 PolyStrata 两个开源项目，我做的是把它们接起来、调对参数、再补上两个功能。”

**【0:45–1:35 我做的改动】**
（画面：仓库 README 的“相比上游的改动”一节）
“第一个，会话水合。对话聊到一半重启引擎，以前要从头把上下文再读一遍——实测 4,220 个 token 要 11 秒；现在把空闲会话的 KV 存成 .kvhyd，重启之后 0.92 秒就接上了，快了 11 倍多。针测也还能答对。
第二个，rk4v4——一种 4-bit 的 KV 压缩。KV 体积直接砍 42%，28 道题 26 对 28；代价是预填慢 12% 到 14%，所以默认还是 q8。
第三个，MMVQ 的核函数调优。用探针在 396 组参数里筛出两个形状的胜者，逐位一致，q6 的核快了 37.8%，q5 的核快了 8.3%。”

**【1:35–2:05 更重要的发现】**
（画面：8083 面板，速度 78 tok/s）
“但真正把速度拉上去的，是一个反直觉的结论：关掉 KVMem，走 PolyStrata 原生路径。
我把 B 站一位 UP 主的 6GB 配方复现了一遍：window 8、lookup 3、snap-dtype fp16、draft-cache-boost 2.0，再把 KV 放显存。结果从 KVMem 模式的 64 tok/s，提到 75 到 80。代价是没了水合和 rk4v4；所以我现在是两套模式并存，一条命令切换、随时回退。
质量上：28 道题是思考模式开的版本，28 对 28；关掉思考是 23 对 28——差的是思考开关，不是引擎。”

**【2:05–2:30 结尾】**
（画面：仓库首页 + 一键启动脚本）
“仓库里放好了：完整的启动参数、两套配置的对话记录、所有基准数据和复现命令、还有一个下载器和显存估算小工具。许可证是 Apache-2.0，上游的 MIT 和 Apache 许可都保留在仓库里。
它不是给所有人的——只测了 2060、Windows、这一套模型；别的显卡和量化要你自己验证。所有数字都可复现，欢迎来仓库对照、提 issue。”

## 置顶评论（复制用）
```
部署环境：RTX 2060 6GB / i7-10700 / 48GB DDR4 / Win11 / CUDA 13.5
模型：Qwen4-35B-A3B-abliterated-UD-IQ4_XS（两分片）
8083 现产线（原生 poly.15，无 --kvmem-*）：
--max-context 1048576 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0
--kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256
--prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12
--draft-head-q4 --draft-screen --expert-profile profiles/experts-trained.bin
回退模式：KVMem v0.20.poly1 + hydration + rk4v4（.engine-mode=kvmem）
实测：m400 75–80 tok/s；28 题 thinking-on 28/28；needle 16,798 通过；1M ctx 可加载
仓库：<GitHub 链接待填> · 基准：docs/benchmarks.md · 完整参数：configs/rtx2060-6gb/
```

## 录制清单
- 终端：`node D:\HarnessWork\kvmem\bench\m400.mjs`（8083）；面板里点“跑分”也可以
- `node D:\HarnessWork\kvmem\bench-coldq2\needle.mjs --port 8083 --tokens 14000`
- `node D:\HarnessWork\kvmem\bench-coldq2\bench2-8083-think.mjs --port 8083 --label demo --out demo.json`
- 面板：`http://127.0.0.1:8095/`（速度、显存、上下文、请求历史）
- 仓库：`docs/benchmarks.md`、`configs/rtx2060-6gb/README.md`、`docs/CHANGES.md`

## 发布前检查
- [ ] GitHub 建仓并 `git push`（README 里“待填”链接换成真链接）
- [ ] 确认 LICENSE / docs/LICENSE-PolyStrata-MIT.txt / THIRD-PARTY-NOTICES 都在
- [ ] 口播里所有数字与 docs/benchmarks.md 一致
- [ ] 视频内声明含 AI 生成内容（B 站上传时默认勾选）
- [ ] 置顶评论补上仓库链接
