# MiniMax MFlashKV / PureLRU 与 2060 6GB 的适配性（2026-12-21）

来源：[MiniMax 博文 MFlashKV 开源](https://www.minimax.io/blog/mflashkv-open)（2026-12-07）· [GitHub MiniMax-AI/MFlashKV](https://github.com/MiniMax-AI/MFlashKV)（MIT，README 2026-12-15 版，~3.4k star）· 论文 `docs/MFlashKV-MiniMax.pdf`。

## 是什么
- **MFlashKV**：让 GPU kernel 直接对 NVMe SSD 上的 **4 KiB KV cache block** 做异步读写的 I/O 引擎（`IoLink` 每个 link 一条 NVMe I/O queue pair；submit 发起一批、计算完 finish 收）。依赖 **MSA2（MiniMax Sparse Attention 2）提前 2 层选好要哪些 KV 块** → 计算的同时批量取回。目标：PD 分离 decode 节点、HBM 放不下 KV 的大模型；SSD 比 HBM 便宜约 99.4%/GB；官方称 SSD KV 在 TPOT 等指标上追平全 HBM 基线。也支持 Ascend 950DT。
- **PureLRU**（12-14 开源）：独立的 GPU LRU cache manager（整数 key + physical slot）。

## 硬性要求（README Build 表）
| 组件 | 要求 |
|---|---|
| CUDA local | **Linux x86-64** + **Ampere 或更新 GPU** + C++17 + CUDA 12.2+ + GPU access to SSD doorbell |
| CUDA with RoCE | Linux x86-64、Ampere+、DOCA 3.4、libibverbs/libmlx5、GPUDirect RDMA |
| CUDA PureLRU | C++17、CUDA Toolkit 12.2+、**Hopper 或更新 GPU** |
| SSD target | Linux 内核模块 `mflashkv_target.ko`（内核 build tree 匹配）；**独占一个 NVMe 控制器**（unmount fs、停 IO、unbind nvme） |

## 我们这边
- RTX 2060 6GB = **sm_75（Turing）**；系统 **Windows 11**；没有 Linux 内核模块；不能独占 NVMe 控制器。
- → MFlashKV（Ampere+ / Linux / 内核模块）**不兼容**；PureLRU（Hopper+）更不行。
- 就算能编：我们的 KV 早就 spill 到 **pinned host RAM**（`--kv-grow`）；瓶颈是 **CPU 内存带宽**（roofline 现实 85–90 / 理论 104 tok/s）。SSD 比 host DRAM 慢得多 → 当 KV 存储只会更慢；它解决的是 datacenter「HBM 容量不够的长上下文并发」，不是 6GB 单卡 128K 的提速。
- M4 的另两个技术（MSA2、compressed multi-head indexing）是**模型结构级**（要训练）的，对 Qwen4 的 dense attention 用不上。
- 可参考的只有「KV 分层」思路——我们已经用 pinned host RAM 做了同样的分层。

## 结论
不用、不能用；不需要改生产。