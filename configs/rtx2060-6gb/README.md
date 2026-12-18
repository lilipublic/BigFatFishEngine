# RTX 2060 6GB 配置（本机实测）

硬件：RTX 2060 6GB（sm_75）、i7-10700、48 GB DDR4-2933、Windows 11。
模型：`Qwen4-35B-A3B-abliterated-UD-IQ4_XS`（2 分片 GGUF），视觉 `mmproj-F16.gguf`（CPU 驻留）。
引擎二进制：`strata-poly.exe`（KVMem v0.20.poly1 包 + build-master；含 hydration 与 rk4v4 代码；`STRATA_POLY_MMVQ_TUNE=ON` 时为 MMVQ 调优版）。

## 生产启动参数（实际运行，按顺序）

```
--serve
--model <你的模型路径>/...-00001-of-00002.gguf
--max-context 1048576
--prompt-batch 512
--window 2
--lookup 0
--prompt-cache 0
--conversation-cache-mib 0
--conversation-cache-slots 0
--kvmem-budget 32768
--kvmem-gen-reserve 2048
--kvmem-block-tokens 32
--kvmem-host-mib 16384
--kvmem-score-agg mean
--kvmem-query-scorer page-softmax
--kvmem-graph-alpha 0.2
--kvmem-query-max-tokens 512
--kvmem-query-replay-max-tokens 2048
--kv q8_0                       # 想用 4-bit KV 改成 --kv rk4v4（prefill 会慢 12–14%）
--kvmem-mtp
--kvmem-hydrate-dir <C 盘 NVMe 或 D:\HarnessWork 下可写目录>
--kvmem-hydrate-mib 8192
--kvmem-hydrate-ttl-hours 24
--kvmem-hydrate-mmproj <mmproj-F16.gguf>
--no-kvmem-lrfu
--kvmem-sample-thinking
--kvmem-history-reuse
--kvmem-sessions 2
--expert-swaps 64
--vram-pool
--vram-reserve-mib 1300
--defer-rank 2
--tail-skip 4
--ram-experts-mib -1
```

- 启动器顶层参数：`-HostMiB 16384 -Ctx 1048576 -Budget 32768 -Reserve 2048 -Prefill 512 -MtpDrafts 1 -Vision -VisionResidency cpu -VisionTokens 1024 -Mmproj ... -BlockTokens 32`
- 模式切换（面板/手动）：`--defer-rank 2`（⚡极速，24–27/28，~60–66 tok/s）↔ `--defer-rank 4`（🎯稳准，14–18% 慢，题目更稳）。
- 看门狗：60 s 探 `/health`，连续 2 次失败 → 重跑启动脚本；面板“启动引擎”写 `.start-request` 立即拉起。
- 已知坑：
  - `--kvmem-hydrate-*` 不能放进 `-WorkerArgs`（launcher 的“wrapper 内存设置”校验会拒），要走 8085 补丁同名 launcher 参数或启动包装层。
  - hydrate 目录不能放旋转盘检测为真的盘；本机 `D:\HarnessWork\...` 可用，`C:\Users\...` 下引擎报 `save_failed cannot create`。
  - 第一次请求会触发 VRAM 守卫，之后才进稳态。

## 8085 实验

`D:\HarnessWork\kvmem\hydration-8085\` 下的 `start-hydration-8085.ps1` 是同一套引擎的私有副本（独立端口/目录，不动 8083）；kernel 探针在 `D:\HarnessWork\kvmem\probe\kernel-iter\`。

## 原生 PolyStrata poly.15 高速模式（2026-12-18，复现 B 站 BV1JzUhzoEsU）

**不改 KVMem 产线**：这是独立的第二种模式，跑在 8085。单卡 6GB 只能一个引擎，所以脚本会 `pause watchdog` + 停 8083，`-Restore` 恢复。

- 构建：下载 PolyStrata `v0.2.20-poly.15` tarball，`cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CUDA_ARCHITECTURES=75 -DSTRATA_ENABLE_CUDA=ON -DSTRATA_BUILD_POLY=ON -DSTRATA_POLY_MMQ=OFF -DSTRATA_NATIVE_EXPERTS=ON -DSTRATA_BUILD_TESTS=OFF`，`ninja strata-poly.exe`。
- 运行前：把 CUDA/CRT DLL（与 KVMem worker 同目录）拷到 exe 旁；把 Qwen4 tokenizer 放到 `<PolyStrata>\terminal\pack\full\tokenizer\`（vocab.json / merges.txt / tokenizer.json / chat_template.jinja / token_type.json）。
- 配置：`native-poly15.json`（含视频全部旗标：`--window 8 --lookup 3 --prompt-cache 4 --snap-dtype fp16 --draft-cache-boost 2.0 --dense-requant q4_k --prefill-cache-bias 0.5 --draft-head-q4 --draft-screen --defer-rank -1 --expert-swaps 256 …`；**没有任何 `--kvmem-*`**）。
- 启动：`.\start-native.ps1`（→ 8085）；恢复：`.\start-native.ps1 -Restore`。
- 实测（abliterated IQ4_XS，1M ctx）：m400 80.15 tok/s；28 题 thinking-on 27/28（genTps 90.25）；needle 16,798 tok 通过；加载 60 s，1515–1643/10496 专家进 VRAM（2.4–2.6 GiB）。
- 备注：原生的 `--draft-model <Qwen4 DFlash2 目录>` 也能加载（Q4_0/block=8/381 MiB），但 6G 上 80.14 与 MTP 80.15 持平，无增益。
