# 大肥鱼引擎 · 小白教程（RTX 2060 6GB · 本地跑 Qwen4-35B）

> 写给**第一次折腾本地大模型**的人：不用懂代码，照着点就行。
> 一张 6GB 的老显卡（RTX 2060），在本地跑 35B 大模型，128K 上下文实测 **87.14 tok/s**。
> 想看「是什么、多快、准不准」的数据 → [README](../README.md) · [实测数据](benchmarks.md)。

---

## 0. 你的电脑要满足什么

| 项 | 要求 | 说明 |
|---|---|---|
| 显卡 | **NVIDIA，6GB 显存起**（RTX 2060 实测） | 6–8GB 能跑；12GB 以上更快更稳 |
| 内存 | **32GB 起**（推荐 48GB） | 6GB 显存放不下全部专家，约 15–27GB 放在内存里 |
| 硬盘 | **≥75GB 空闲** | 引擎 + 模型（~30GB）+ 运行库 |
| 系统 | Windows 10/11 64 位 | Linux 也可以 |
| 驱动 | NVIDIA 驱动 **580+** | 去 nvidia.com 或 NVIDIA App 更新 |
| Python | **3.10+ 加进 PATH** | 安装器会检查；没有会提示装 |
| 网络 | 能访问 GitHub + hf-mirror | 模型走国内镜像 hf-mirror，支持断点续传 |

> 跑之前先关掉占显存/内存的程序（浏览器视频、游戏、其它 AI），速度会更高。

---

## 1. 三步开始

### 第一步：下载安装器
下载 **`BigFatFish2060-Setup.exe`**（只有 ~8KB，是个小程序）：

- 仓库地址：`https://github.com/lilipublic/BigFatFishEngine` → 根目录的 `BigFatFish2060-Setup.exe`
- 直链：`https://raw.githubusercontent.com/lilipublic/BigFatFishEngine/main/BigFatFish2060-Setup.exe`

### 第二步：双击运行
**双击 `BigFatFish2060-Setup.exe`**，它会自动帮你做完所有事：

1. **检查本机**：显卡 / 内存 / 磁盘 / Python 环不环境够不够；
2. **检查安装目录**：缺什么拉什么（引擎 + 模型 + 配置）；
3. **自动下载**：PolyStrata 引擎（~135MB）+ Qwen4-35B 模型（~30GB，走 hf-mirror 国内镜像，可断点续传）；
4. **写配置 + 启动**：自动起服务（端口 8083），等它就绪。

> ⚠️ **第一次下载模型 ~30GB，要等一会儿**（取决于网速）。中途断了没关系，**再双击一次会接着下**。
> 等模型加载时电脑会卡 1–3 分钟（第一次最久）——正常，别关窗口。

### 第三步：开聊
看到它说服务就绪（`loaded`）后，就能用了。兼容 OpenAI 接口，地址：

```
http://127.0.0.1:8083/v1
```

接到任何支持 OpenAI 接口的前端就能聊（推荐的本地聊天应用：**Linger**）。

> **以后再双击 `BigFatFish2060-Setup.exe` = 直接启动**（不用重新下载），几秒就绪。

---

## 2. 常见问题（FAQ）

**Q1：双击 exe 弹出蓝色窗口「Windows 已保护你的 PC」？**
正常。这个安装器没有花钱买数字签名，所以 Windows 会拦一下。
点 **「更多信息」→「仍要运行」** 就行。
（不放心？安装器是开源的，源码在仓库 `deploy/BfeSetup.cs`，可以用系统的 csc.exe 自己编译核对。）

**Q2：显存 / 内存不够会怎样？**
- 显存 <6GB：跑不了（模型放不下）。
- 内存 <32GB：会很慢或爆内存（专家权重要放内存）。推荐 48GB。
- 安装器第一步就会检查，不够会提示你。

**Q3：下载特别慢 / GitHub 连不上？**
- 模型（~30GB）走的是国内镜像 **hf-mirror**，一般不慢。
- 引擎（~135MB）和安装器走 GitHub；如果 GitHub 慢，可用镜像前缀 `https://gh-proxy.com/` 加在 GitHub 链接前面。
- 下载支持**断点续传**，断了再双击接着下。

**Q4：以后想重置 / 换配置？**
- 配置文件在安装目录的 `native-8083.json`，可以改（上下文长度、显存保留等）。
- 想清空重装：删掉安装目录，重新双击 exe。

**Q5：速度大概多少？**
- 128K 上下文：**87.14 tok/s**（RTX 2060 6GB 实测）。
- 256K / 512K / 1M 见 [README](../README.md) 与 [benchmarks.md](benchmarks.md)。

---

## 3. 有开源仓库

本项目**开源**，完整代码、配置、实测数据、一键安装器源码都在 GitHub：

```
https://github.com/lilipublic/BigFatFishEngine
```

网址也在**视频简介**和**置顶评论**里。欢迎 star / fork / 提 issue。