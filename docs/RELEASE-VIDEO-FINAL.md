# 发布视频文案（可照读版 v2）— 大肥鱼引擎 dafeiyu-engine

> 已上传：B站 **BV17XUqzGE5B**（2026-12-19，标题「6G显存跑35B大模型：80+ tok/s、1M上下文，还开源了」）· https://www.bilibili.com/video/BV17XUqzGE5B

> 用法：口播稿直接照读；【画面】是录屏提示。数字口径：本机 2026-12-18 ~ 12-19 实测
> （RTX 2060 6GB / i7-10700 / 48GB DDR4 / Win11 / CUDA 13.5 / Qwen4-35B-A3B-abliterated-UD-IQ4_XS · 原生 PolyStrata v0.2.20-poly.15）。
> 仓库：https://github.com/lilipublic/BigFatFishEngine

## 标题（选一）
1. 6GB 显存跑 35B：RTX 2060 上 Qwen4-35B 跑出 80+ tok/s，1M 上下文，还开源了
2. 6G 老卡跑 35B 模型：我把速度从 60 干到 80+，顺便把智力也调上去了
3. 一张 RTX 2060 跑 Qwen4-35B-A3B：80 tok/s · 89 题 66/89 · 无审查（大肥鱼引擎开源）

## 简介（复制用）
```
大肥鱼引擎（dafeiyu-engine）：PolyStrata v0.2.20-poly.15 的 6GB 卡适配配置+参数+实测集合（Apache-2.0，fork 自 KVMem）。
在一张 6GB 显存的 RTX 2060 上跑 Qwen4-35B-A3B：原生 poly.15（无 KVMem）m400 解码 75–84 tok/s（中位 80+，单次最好 86.9）。
实测：28 题 28/28；89 题混编 66/89 = 74.2%（和 UP 的 IQ4_XS 一致）；needle 16.8K / 119.7K 通过；1M 上下文可加载（6GB 实际提示上限约 133K）。
智力开关：reasoning_effort=high 时知识选择题 34/40（关思考只有 23/40）；low 保持 28/28 但省 35% 思考 token。
还做了：多架构 CUDA exe（sm_75–sm_121 共 12 个架构）、双槽并发（合计 +34%）、预填充 prompt-batch 2048（+4–11%）、更新前冒烟+自动回滚、命名预设、15 项预检全过。
两种模式：原生 PolyStrata poly.15（更快，现行）/ KVMem（回退，带会话水合 11.4s→0.92s 与 4k/rk4v4 KV）。
仓库：https://github.com/lilipublic/BigFatFishEngine
小白先看 docs/QUICKSTART.md；数据都在 docs/benchmarks.md。
```
标签：`本地大模型` `Qwen4` `RTX2060` `PolyStrata` `KVMem` `6GB显存` `长上下文` `开源` `投机解码` `MTP`

## 口播稿（约 3 分钟）

**【0:00–0:15 开头】**
（画面：任务管理器显存条 6GB 拉满 + 终端 m400 输出 80+ tok/s）
“6GB 显存的 RTX 2060，跑 35B 参数的 Qwen4，上下文 100 万。先把数字放这：解码 **75 到 84 tok/s，中位 80 出头，单次最好 86.9**；28 道综合题 **28 对 28**；89 题混编 **66/89**，和 B 站那位 UP 的 IQ4_XS 一模一样；12 万 token 的针测也答对了。”

**【0:15–0:50 为什么难】**
（画面：模型文件夹 30GB + 显存 6.1GB 线）
“35B 的模型光权重就 30 个 G，6GB 显存肯定装不下。所以关键就两件事：专家权重放内存里按需读，KV 缓存要能塞下长上下文。这两件事靠 PolyStrata 和 KVMem 两个开源项目，我做的是把它们接起来、调对参数、再把坑填平。”

**【0:50–1:30 我做的关键改动】**
（画面：仓库 README “实测”和“我们做了什么”）
“第一，**复现了 B 站 UP 的 6G 配方**：关掉 KVMem 走原生 poly.15，window 8、lookup 3、snap-dtype fp16、draft-cache-boost 2.0……从 KVMem 模式的 64 tok/s 提到 80+，代价是没有水合和 rk4v4，所以两套模式并存，一条命令切换回退。
第二，**看门狗和更新流程**：加载要 60–90 秒，原来的看门狗 32 秒就把正在加载的引擎杀掉——现在加宽限；更新 exe 前先在 8086 做启动测试+一条对话冒烟，通过才部署，失败自动回滚。
第三，**多架构 exe**：把 PolyStrata 编成了内嵌 12 个 CUDA 架构（sm_75 到 sm_121）的二进制，2060 上回归没掉速度——以后 30/40/50 系显卡能直接用这个 exe 试。”

**【1:30–2:10 智力和速度还能吃多少】**
（画面：benchmarks.md 表 + 面板）
“智力：同一模型同一套题，只改一个开关——**思考**。关掉思考：28 题 23/28、知识选择题 23/40；打开思考（reasoning_effort=high）：28 题 28/28、知识选择题 **34/40**。**解码速度完全不受影响**——思考只是多生成一些 token，所以想更聪明就把思考开着。
速度：VRAM 用 90%、GPU 利用率 92%、CPU 70%，基本榨干了。我们试过 window 16、draft-vocab、defer-rank、KV 量化、KV 进内存、256K 上下文、关掉 KVMem 补丁……所有不崩质量的旋钮最多到 80 出头；能到 126 tok/s 的 `cache-bias 2.0 + tail-skip 32` 会把 28 题打到 2/28，不能用。
额外：**双槽并发**（--batch 2）合计吞吐 +34% 到 102.7 tok/s；**预填充** prompt-batch 2048 比默认快约 4–11%；**深上下文** 133K 提示 prefill 836 tok/s，但 6GB 提示上限大约就 133K。”

**【2:10–2:50 质量对照，说明白什么会损】**
“模型本身的 IQ4_XS 量化是有损的；我们的参数里 dense-requant q4_k、tail-skip 4、cache-bias 0.5、snap fp16 也是有损近似。我做过对照：全部关掉——GSM8K 还是 19/20、还是同一道题错——但速度从 80 掉到 36。所以没有明显掉分的前提下我保留它们，这个丑话说在前面。
另外测了 Q4_K_M：更慢（64）、89 题还更低（62/89），所以不换。”

**【2:50–3:10 结尾】**
（画面：仓库首页 + QUICKSTART）
“仓库里放好了一切：小白三步走教程、模型下载直链、完整的启动参数、15 项预检脚本、更新回滚脚本、所有基准数据和复现命令。许可证 Apache-2.0，上游 MIT/Apache 许可都保留。
只测了 2060、Windows、这一套模型，别的显卡要你自己验证——欢迎来仓库对照、提 issue，一起把它调得更好。”

## 置顶评论（复制用）
```
环境：RTX 2060 6GB / i7-10700 / 48GB DDR4 / Win11 / CUDA 13.5
模型：Qwen4-35B-A3B-abliterated-UD-IQ4_XS（两分片，30GB）
生产 8083 = 原生 PolyStrata v0.2.20-poly.15（无 --kvmem-*）：
--max-context 1048576 --window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0
--kv q8_0 --vram-pool --tail-skip 4 --defer-rank -1 --expert-swaps 256 --vram-reserve-mib 256
--prompt-int8 --dense-requant q4_k --cache-bias 0.5 --prefill-cache-bias 0.5 --threads 12
--draft-head-q4 --draft-screen --expert-profile experts-trained.bin
回退模式：KVMem v0.20.poly1 + hydration(11.4s→0.92s) + rk4v4（.engine-mode=kvmem）
实测：m400 75–84 tok/s（中位 80+，最好 86.9）；28 题 28/28；89 题 66/89；needle 16.8K/119.7K 通过；prefill ~836 tok/s@133K
智力：reasoning_effort=high → 知识选择题 34/40（off=23/40）；low → 28/28 且省 35% token；off → 23/28
双槽：--batch 2 --batch-mtp on（16K ctx）合计 102.7 tok/s（+34%）
预填充：--prompt-batch 2048 → +4~11%
仓库：https://github.com/lilipublic/BigFatFishEngine
小白看 docs/QUICKSTART.md；基准 docs/benchmarks.md；参数 configs/rtx2060-6gb/
```

## 录制清单
- 终端：`node D:\HarnessWork\kvmem\bench\m400.mjs`（8083）；面板“跑分”按钮也行
- `node D:\HarnessWork\kvmem\bench-coldq2\needle.mjs --port 8083 --tokens 100000`
- `node D:\HarnessWork\kvmem\bench\bench2-8083-effort.mjs --port 8083 --label demo --out demo.json --effort high`
- 面板：`http://127.0.0.1:8095/`（速度、显存、上下文、请求历史）
- 仓库：`docs/benchmarks.md`（§13–16：深上下文/双槽/预填充/解码扫描/思考模式）、`configs/rtx2060-6gb/README.md`、`docs/CHANGES.md`、`docs/QUICKSTART.md`

## 发布前检查
- [x] GitHub 已建仓并 push（main，链接：https://github.com/lilipublic/BigFatFishEngine）
- [x] LICENSE / docs/LICENSE-PolyStrata-MIT.txt / THIRD-PARTY-NOTICES 都在
- [x] 口播数字与 docs/benchmarks.md 对齐（§12–16）
- [ ] 视频内声明含 AI 生成内容（B 站上传时默认勾选）
- [ ] 置顶评论补上仓库链接（已含）
