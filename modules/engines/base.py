"""大肥鱼引擎 · 引擎适配模块的公共底座（只用标准库）.

约定
----
- 一个引擎 = ``modules/engines/<name>.py`` 里的 ``EngineAdapter`` 子类（模块级 ``ADAPTER``）
  + ``configs/<卡型>/<name>.json`` 一份配置（里面 ``"engine": "<name>"``）。
- ``tools/bfe_engine.py``（CLI）只依赖本文件和 ``registry.py``，不 import 具体引擎。
- 新增一个引擎：复制 ``seppia.py`` → 改 ``start()`` → 在 configs 放 ``<name>.json`` →
  ``python tools/bfe_engine.py list`` 就能看到它（不用改 CLI）。
"""
from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

_PROXY_KEYS = {"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"}


def clean_env() -> dict:
    """子进程环境：去掉代理变量。

    Windows 上 HTTP_PROXY / http_proxy 这种只有大小写不同的重复键会让
    PowerShell 的 Start-Process 抛 "Item has already been added. Key in dictionary"；
    引擎都是本机服务，本来也不需要代理。
    """
    env = os.environ.copy()
    for key in list(env):
        if key.upper() in _PROXY_KEYS:
            env.pop(key, None)
    return env


def http_json(url: str, payload: dict | None = None, timeout: float = 5.0):
    """GET（payload=None）或 POST JSON → dict；失败返回 None（不抛异常）。"""
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except Exception:
        return None


def listener_pid(port: int) -> int | None:
    """谁在监听这个 TCP 端口（Windows netstat，不依赖第三方库）。"""
    try:
        out = subprocess.run(
            ["netstat", "-ano", "-p", "tcp"], capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=20,
        ).stdout
    except Exception:
        return None
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 5 and parts[0].upper() == "TCP" and parts[3].upper() == "LISTENING":
            if parts[1].rsplit(":", 1)[-1] == str(port):
                try:
                    return int(parts[4])
                except ValueError:
                    return None
    return None


def process_name(pid: int) -> str:
    """tasklist 查进程名（查不到返回 '?'）。"""
    try:
        out = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20,
        ).stdout
        first = out.strip().splitlines()[0] if out.strip() else ""
        if first.startswith('"'):
            return first.split('"')[1]
    except Exception:
        pass
    return "?"


def kill_pid_tree(pid: int) -> None:
    subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, timeout=30)


class EngineAdapter:
    """引擎模块统一接口。子类实现 start()；stop()/探测/冒烟在基类里。"""

    name = "base"
    label = "engine module"

    def __init__(self, cfg: dict, repo_root: str | Path | None = None):
        self.cfg = dict(cfg or {})
        self.repo = Path(repo_root) if repo_root else REPO_ROOT
        self.port = int(self.cfg.get("port", 8083))
        self.probe_host = self.cfg.get("probe_host", "127.0.0.1")

    # ---------- HTTP 探测（两种引擎共用） ----------
    @property
    def api(self) -> str:
        return f"http://{self.probe_host}:{self.port}"

    def health(self):
        return http_json(f"{self.api}/health", timeout=3.0)

    def models(self):
        return http_json(f"{self.api}/v1/models", timeout=5.0)

    def model_info(self) -> dict:
        data = (self.models() or {}).get("data") or []
        return data[0] if data else {}

    def alive(self) -> bool:
        h = self.health()
        return bool(h and h.get("status") == "ok")

    def wait_http(self, timeout: float, proc=None, interval: float = 2.0) -> bool:
        """等 /health 变 ok；proc 提前退出就当失败（不用等满超时）。"""
        end = time.time() + timeout
        while time.time() < end:
            if self.alive():
                return True
            if proc is not None and proc.poll() is not None:
                return False
            time.sleep(interval)
        return self.alive()

    # ---------- 生命周期 ----------
    def start(self, wait: float | None = None) -> bool:
        raise NotImplementedError

    def stop(self, timeout: float = 60.0) -> bool:
        """停掉占着本端口的引擎进程（按端口找 PID → taskkill 进程树）。"""
        pid = listener_pid(self.port)
        if not pid:
            return False
        kill_pid_tree(pid)
        end = time.time() + timeout
        while time.time() < end:
            if listener_pid(self.port) is None:
                return True
            time.sleep(0.5)
        raise TimeoutError(f"port {self.port} still held after stop")

    # ---------- 冒烟 ----------
    def chat(self, payload: dict, timeout: float = 300.0):
        return http_json(f"{self.api}/v1/chat/completions", payload, timeout)

    def smoke(self, prompt: str = "Reply with exactly: OK") -> dict:
        info = self.model_info()
        payload = {
            "model": info.get("id", "qwen4"),
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": 64,
            "temperature": 0,
        }
        r = self.chat(payload)
        if not r:
            return {"ok": False, "error": "no response from /v1/chat/completions"}
        try:
            msg = r["choices"][0]["message"]
            content = (msg.get("content") or "").strip()
            usage = r.get("usage") or {}
            out = {"ok": bool(content), "content": content[:200],
                   "completion_tokens": usage.get("completion_tokens")}
            timings = r.get("timings") or {}
            if timings.get("predicted_per_second"):
                out["tok_per_s"] = round(timings["predicted_per_second"], 1)
            return out
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": repr(exc), "raw": str(r)[:300]}
