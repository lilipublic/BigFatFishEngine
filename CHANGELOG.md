# 更新日志

## v1.6.120 — 2026-12-23 11:59

### 「KV 全驻显存」搬 2060 实测：native 256K + q4_0 KV → prefill 到 135,168 行 OOM（6GB 装不下）→ 不采用
- batch88：--kv q4_0 load OK（1591 experts）；但 ctx 262144 装不下 263,283 prompt（400）。
- batch89（ctx 294912）：prefill 到 135,168 行时 OOM «not enough VRAM to grow the attention cache to 135168 rows（1232 MiB more）»；reserve512 同样 OOM。
- 256K 最好仍 BasinKV int8 host KV 69.7。bandwidth 104 上限不变；benchmarks §106。

## v1.6.119 — 2026-12-23 10:22

### RTX 3080 Laptop 16GB · Seppia run40 1M+vision 机型档案：真 1,008,073 token 检索通过，但 decode 掉 76.88% 未达 1M ≤10% 线；官方 0.8.2 未超基线不升级

- 库内可复现入口 `configs/rtx3080-laptop-16gb/run40/`：1M+视觉启动脚本、DFlash2 双路与采样脚本、`source.patch`、expert profile、README（模型/二进制 SHA256、库外来源、host-KV/内存限制）。**只作机型实测档案，不称推荐/通用配置。**
- 同配置（ctx 1M + vision on，fp8 KV + DFlash2 hybrid int8）短文本基线三轮均值 **180.874 tok/s**（12 点中位 179.453，min 134.64 / max 230.99；原始数据 `docs/data/3080-seppia-run40-1m-vision-baseline.json`；不是质量门）。
- 真 ≥1M prompt：**1,008,073 tokens → HTTP 200 / `ZEBRA-2718` / finish stop**；prefill **2,783.671 s @ 362.14 tok/s**，decode **0.550 s / 23 tokens = 41.82 tok/s**，总 **2,784.221 s**（客户端 2,784.31 s）。同口径相对短基线 **掉速 76.88% > 10%**，所以只能写「真 1M 能检索但未达 1M 可用/不掉速线」，不进 headline/推荐表；未跑 28 题、bench_v2 或 acceptance 质量门。
- 视觉 smoke 通过：同一实例发黄底蓝字 `VISION 1M` PNG → HTTP 200，内容 `VISION 1M`（1.79 s，prompt 339 / completion 51 / reasoning 45）；证据 `docs/data/3080-seppia-run40-1m-vision-image-smoke-response.json`。
- 失败记录：首轮超时 3600 s（客户端无响应/0 completion；服务端后来 43509.493 s prefill 被 `client_disconnected` 取消）保留为证据，不计成功；第二次 86400 s 超时参数下完成。
- 官方 Seppia v0.8.2 隔离对照（同 UD-IQ4_XS、1M+vision、端口 8004）：官方用 kv=seal2 而生产用 fp8+host spill（KV 精度不同，需明示）；同口径官方各轮均值 **118.90–128.96 tok/s**，全部低于 180.874（最好单轮仍低约 28.7%），且 doctor 把本机 sm86 标 untested → **不升级，生产继续社区 v0.6.4 run40**。官方隔离测试原始日志未进仓。
- 详见 `docs/benchmarks.md §105` 与 `configs/rtx3080-laptop-16gb/run40/README.md`；证据 JSON `docs/data/3080-seppia-run40-1m-vision-1m-needle-evidence.json`、原始响应 `docs/data/3080-seppia-run40-1m-vision-1m-needle-response.json`。没有改其它机型推荐/生产默认（2060/4090 原配置不动）。

## v1.6.118 — 2026-12-23 08:50

### 08:50 收尾：夜间（12-22 18:00 → 12-23 08:50）新实验全部无新最好；补 raw JSON；目标「逼近 2060 现实上界」
- 夜间 batch79–87：threads14/window6/lookup0/lookup2/cb07/dcb40/beta/cap/defer-rank2/vram-reserve/expert-swaps/L3_PF/ADAPT_LAG/STAGE_PIN 全输；
  block_size 16→32 重编 65.4 < 69.7（已还原）；UD-Q4_K_XL 混合精度 15.9 tok/s（更慢）→ 不采用。
- 最终最好没变：128K 87.7 · 256K 69.7 · 512K 64.3 · 1M 52.0 · prefill 16K 922.4（benchmarks §104）。
- 新增 docs/data/night-20261222-23-ledger-entries.json（58 条原始记录）。
- 版本表/CHANGELOG 仍严格 5 条（v1.6.114–v1.6.118）；v1.6.113 原文入归档。

## v1.6.117 — 2026-12-23 03:45

### 修正：版本表严格 5 条（v1.6.113–v1.6.117）；v1.6.111 移入归档
- README 版本表删 v1.6.111 行、加 v1.6.117 行 → 只剩 5 条；注里数字 119→120。
- CHANGELOG：v1.6.111 原文移入 docs/CHANGELOG-ARCHIVE.md → CHANGELOG 只剩 5 节。

## v1.6.116 — 2026-12-23 03:44

### 文档瘦身 + 数字刷新：README 版本表只留最新 5 版；CHANGELOG 只留 5 节（其余进 docs/CHANGELOG-ARCHIVE.md）；AGENTS §3.4「不上传垃圾」
- README 版本表：只留 v1.6.111–v1.6.115 五行，其余 → [docs/ITERATIONS.md](docs/ITERATIONS.md) 完整名单。
- CHANGELOG：顶部 5 节留，其余原文 → docs/CHANGELOG-ARCHIVE.md。
- 数字刷新：徽章 128K-87.7、两种运行模式表 87.7、我们做了什么 87.7、本机现状 v1.6.115；28 题加注 256K BasinKV int8 亦 28/28；上下文一节加 2026-12-23 最新注（256K 69.7 / 512K 64.3 / 1M 52.0）。
- docs/VERIFICATION.md、docs/PREFILL.md、docs/ROOFLINE.md 顶部加最新实测注（prefill 16K 922.4）。
- AGENTS §3.4：日志/缓存/大二进制/草稿不上传；版本表瘦身规则。
