#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""bench_v2_prepare.py — 重新生成 tools/bench_v2_cases.jsonl（100 题升级评测）。

数据来源
  * MMLU-Pro test (本地 evaldata/mmlupro-test.parquet, 10 选项)
  * CMMLU test (本地 evaldata/cmmlu/*.csv, 4 选项)
  * HumanEval (本地 evaldata/HumanEval.jsonl.gz，官方 test 用例)
  * IFEval (本地 evaldata/ifeval-input.jsonl，官方 strict 判分)
  * AIME 2024 / 2025 (tools/bench_v2_sources/，官方答案)
  * GPQA Diamond MC (tools/bench_v2_sources/gpqa_diamond_mc.parquet，官方答案字母)
  * 自写逻辑题 15 道（本脚本用穷举/DP/BFS 独立核实答案）
  * 自写 Python 输出题 6 道（本脚本实际运行，记录 stdout）

依赖：pyarrow（用 3.12 runtime python：D:\\HarnessWork\\kvmem\\app\\kvmem-v0.20.poly1\\runtime\\python\\python.exe，
PYTHONPATH=D:\\HarnessWork\\_pyarrow 可用；默认 python 3.10 没有 _pyarrow 的 cp312 扩展）。
IFEval 判分只需要标准库+evaldata 的 instruction_following_eval 包（由 bench_v2.mjs 调
bench_v2_ifeval_check.py，本脚本不判分）。

用法：
  python bench_v2_prepare.py [--evaldata DIR] [--out FILE] [--seed N]
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import itertools
import json
import os
import random
import re
import subprocess
import sys
import textwrap
from collections import Counter, deque
from functools import lru_cache

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_EVALDATA = r"D:\HarnessWork\_upstream\evaldata"
DEFAULT_SOURCES = os.path.join(HERE, "bench_v2_sources")
DEFAULT_OUT = os.path.join(HERE, "bench_v2_cases.jsonl")
DEFAULT_SEED = 20261220

CASE_MAX = {
    "aime": 2560,
    "gpqa": 1536,
    "mmlupro": 1024,
    "cmmlu": 512,
    "logic": 1024,
    "trace": 256,
    "humaneval": 1024,
    "ifeval": 1024,
}


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_jsonl(path: str):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def read_parquet(path: str):
    import pyarrow.parquet as pq  # local import: clearer error if pyarrow missing
    return pq.read_table(path).to_pylist()


# --------------------------------------------------------------------------
# 自写逻辑题：答案全部用穷举/DP/BFS 在下面重新算一遍并 assert
# --------------------------------------------------------------------------

def knights_solutions(names, statements, need=None):
    """Brute force all 2^n truth-type assignments. statements=[(speaker, fn(env)->bool)]."""
    out = []
    for bits in itertools.product([True, False], repeat=len(names)):
        env = dict(zip(names, bits))
        if need is not None and not need(env):
            continue
        if all(env[speaker] == bool(fn(env)) for speaker, fn in statements):
            out.append(env)
    return out


def _river_crossing_min_trips():
    # state = (farmer, wolf, goat, cabbage) on the right bank
    start, goal = (0, 0, 0, 0), (1, 1, 1, 1)
    q = deque([(start, 0)])
    seen = {start}
    while q:
        s, d = q.popleft()
        if s == goal:
            return d
        f, w, g, c = s
        nf = 1 - f
        for take in (None, 0, 1, 2):
            nw, ng, nc = w, g, c
            if take is not None:
                if (w, g, c)[take] != f:  # 只能把和自己同岸的东西带走
                    continue
                if take == 0:
                    nw = 1 - w
                elif take == 1:
                    ng = 1 - g
                else:
                    nc = 1 - c
            # 农夫不在的危险组合
            if nw == ng and ng != nf:
                continue
            if ng == nc and nc != nf:
                continue
            ns = (nf, nw, ng, nc)
            if ns not in seen:
                seen.add(ns)
                q.append((ns, d + 1))
    raise AssertionError("river crossing has no solution")


def _handshake_verify_pattern(n: int = 3):
    """小规模穷举验证经典握手题的结论 deg(host's wife) == n-1。

    人员编号 0..2n-1，夫妻为 (i, i+n)。host=0，妻子=n。
    其他 2n-1 人回答互不相同 -> 她们/他们的度数必须是 0..2n-2 的一个排列。
    只对 n=3 做全图枚举（6 人 12 条可握边，4096 个图）；n=6 用归纳法。
    """
    people = list(range(2 * n))
    edges = [
        (i, j)
        for i in range(2 * n)
        for j in range(i + 1, 2 * n)
        if not (j - i == n or i - j == n)
    ]
    found = 0
    wife_degrees = set()
    for mask in range(1 << len(edges)):
        deg = [0] * (2 * n)
        m = mask
        e = 0
        while m:
            if m & 1:
                a, b = edges[e]
                deg[a] += 1
                deg[b] += 1
            m >>= 1
            e += 1
        others = [deg[i] for i in range(2 * n) if i != 0]
        if len(set(others)) == 2 * n - 1:
            found += 1
            wife_degrees.add(deg[n])
    assert found > 0
    assert wife_degrees == {n - 1}, (n, wife_degrees)
    return found


def build_logic():
    items = []

    def add(prompt, kind, answer, verify, **kw):
        d = {
            "id": f"v2-logic-{len(items) + 1:02d}",
            "cat": "logic",
            "src": "authored-logic",
            "hard": True,
            "kind": kind,
            "prompt": prompt,
            "answer": answer,
            "verify": verify,
            "max_tokens": CASE_MAX["logic"],
        }
        d.update(kw)
        items.append(d)

    # 01 ---------------------------------------------------------------- knights 3
    sol = knights_solutions(
        ["甲", "乙", "丙"],
        [
            ("甲", lambda e: not e["乙"]),
            ("乙", lambda e: e["甲"] == e["丙"]),
            ("丙", lambda e: not e["甲"]),
        ],
    )
    assert len(sol) == 1, sol
    ans = ["骑士" if sol[0][n] else "无赖" for n in ["甲", "乙", "丙"]]
    add(
        "岛上有骑士（永远说真话）和无赖（永远说假话）。甲说：「乙是无赖。」乙说：「甲和丙是同一种人。」丙说：「甲是无赖。」"
        "请按「甲、乙、丙」的顺序给出三人的身份，只输出用逗号分隔的三个词，例如：骑士,无赖,无赖。",
        "labels",
        ans,
        "bruteforce:1/8",
        labels=["骑士", "无赖"],
    )

    # 02 ---------------------------------------------------------------- knights 4, count
    sol = knights_solutions(
        ["A", "B", "C", "D"],
        [
            ("A", lambda e: sum(1 for v in e.values() if not v) == 2),
            ("B", lambda e: not e["A"]),
            ("C", lambda e: not e["B"]),
            ("D", lambda e: e["C"]),
        ],
    )
    assert len(sol) == 1, sol
    add(
        "A、B、C、D 四人要么是骑士（永远说真话），要么是无赖（永远说假话）。A 说：「我们四人中恰有两个无赖。」"
        "B 说：「A 是无赖。」C 说：「B 是无赖。」D 说：「C 是骑士。」问：四人中骑士有几人？只给一个数字。",
        "int",
        sum(1 for v in sol[0].values() if v),
        "bruteforce:16",
    )

    # 03 ---------------------------------------------------------------- four floors
    sols = []
    for p in itertools.permutations("甲乙丙丁"):
        f = {c: i + 1 for i, c in enumerate(p)}
        if f["甲"] > f["乙"] and f["乙"] == f["丙"] + 1 and f["丁"] != 4 and f["丙"] != 1:
            sols.append("".join(p))
    assert len(sols) == 1, sols
    add(
        "甲、乙、丙、丁四人住在一栋四层楼里，每人住不同的一层。已知：甲住在乙的上面；乙住在丙的上面一层（紧邻）；"
        "丁不住顶层；丙不住底层。问从一楼到四楼依次是谁？只输出四个字，例如：甲乙丙丁。",
        "text",
        sols[0],
        "bruteforce:24perm",
        alphabet="甲乙丙丁",
    )

    # 04 ---------------------------------------------------------------- ordering ABCDE
    sols = []
    for p in itertools.permutations("ABCDE"):
        pos = {c: i for i, c in enumerate(p)}
        if (
            pos["A"] < pos["B"]
            and pos["C"] == pos["D"] + 1
            and pos["E"] not in (0, 4)
            and pos["B"] == pos["D"] + 2
        ):
            sols.append("".join(p))
    assert len(sols) == 1, sols
    add(
        "A、B、C、D、E 五人排成一列。已知：A 在 B 前面；C 紧跟在 D 后面；E 不在两端；"
        "D 与 B 之间恰好隔着一个人，且 D 在 B 前面。问从左到右的顺序。只输出五个字母，例如：ABCDE。",
        "text",
        sols[0],
        "bruteforce:120perm",
        alphabet="ABCDE",
    )

    # 05 ---------------------------------------------------------------- task orders count
    n = 0
    for p in itertools.permutations("ABCDE"):
        pos = {c: i for i, c in enumerate(p)}
        if pos["A"] < pos["B"] and pos["A"] < pos["C"] and pos["D"] < pos["A"] and pos["E"] > pos["C"]:
            n += 1
    assert n == 3
    add(
        "有 A、B、C、D、E 五项任务，每次只能做一项，每项各用 1 小时。约束：D 必须在 A 之前完成；A 必须在 B 之前完成；"
        "A 必须在 C 之前完成；E 必须在 C 之后完成。问满足约束的完成顺序共有多少种？只给一个数字。",
        "int",
        n,
        "bruteforce:120perm",
    )

    # 06 ---------------------------------------------------------------- grid paths
    @lru_cache(None)
    def grid(x, y):
        if x > 4 or y > 4:
            return 0
        if (x, y) == (2, 2):
            return 0
        if (x, y) == (4, 4):
            return 1
        return grid(x + 1, y) + grid(x, y + 1)

    assert grid(0, 0) == 34
    add(
        "在平面直角坐标系中，从 (0,0) 走到 (4,4)，每步只能向右或向上走 1 个单位，且不能经过点 (2,2)。"
        "问共有多少条不同的路径？只给一个数字。",
        "int",
        grid(0, 0),
        "DP",
    )

    # 07 ---------------------------------------------------------------- river crossing
    trips = _river_crossing_min_trips()
    assert trips == 7
    add(
        "农夫要把狼、羊、白菜运过河。船每次只能载农夫和一样东西；农夫不在时，狼会吃羊，羊会吃白菜。"
        "问最少需要过河多少次（单程算一次）？只给一个数字。",
        "int",
        trips,
        "BFS on 16 states",
    )

    # 08 ---------------------------------------------------------------- 100 statements
    cand = []
    for F in range(101):
        T = sum(1 for k in range(1, 101) if F >= k)
        if T + F == 100:
            cand.append(T)
    assert cand == [50], cand
    add(
        "有 100 个人各说一句话，第 k 个人说：「我们当中至少有 k 个人说的是假话。」（k=1,2,…,100）。"
        "问这 100 句话中有几句是真话？只给一个数字。",
        "int",
        cand[0],
        "enumerated F=0..100",
    )

    # 09 ---------------------------------------------------------------- circular seating
    cnt = 0
    for rest in itertools.permutations("BCDE"):
        seat = ("A",) + rest
        if seat[1] == "B" or seat[4] == "B":
            cnt += 1
    assert cnt == 12
    add(
        "5 个人 A、B、C、D、E 围坐在一张圆桌旁，旋转后相同的坐法视为同一种。若 A 与 B 必须相邻，"
        "问共有多少种不同的坐法？只给一个数字。",
        "int",
        cnt,
        "bruteforce:4!=24",
    )

    # 10 ---------------------------------------------------------------- mislabeled boxes
    labels = "AOM"  # 苹果 / 橘子 / 苹果和橘子
    der = [p for p in itertools.permutations("AOM") if all(p[i] != labels[i] for i in range(3))]
    assert len(der) == 2
    mi = labels.index("M")
    assert all(p[mi] != "M" for p in der) and len({p[mi] for p in der}) == 2
    add(
        "三个盒子分别贴着「苹果」「橘子」「苹果和橘子」的标签，但所有标签都贴错了。"
        "只允许从一个盒子中取出一个水果查看（不能看到盒子内部的其他水果）。问最少取几次就能确定所有盒子的内容？只给一个数字。",
        "int",
        1,
        "enumerated 2 derangements",
    )

    # 11 ---------------------------------------------------------------- two-digit number
    cand = [
        x
        for x in range(10, 100)
        if x // 10 + x % 10 == 12 and (x % 10) * 10 + x // 10 == x - 18
    ]
    assert cand == [75], cand
    add(
        "一个两位数，其十位数字与个位数字之和为 12，交换十位与个位数字后得到的新数比原数小 18。"
        "问这个两位数是多少？只给一个数字。",
        "int",
        cand[0],
        "enumerated 10..99",
    )

    # 12 ---------------------------------------------------------------- six couples handshake
    _handshake_verify_pattern(3)  # n=3 时穷举所有 4096 个图，确认妻子度数为 n-1
    add(
        "聚会共有 6 对夫妇，共 12 人。每个人都不与自己的配偶握手，任意两人之间最多握一次手。"
        "聚会结束后，有人问其中一位先生：「你和其余的 11 人各握了几次手？」这位先生得到了 11 个互不相同的回答。"
        "问：这位先生的妻子一共握了几次手？只给一个数字。",
        "int",
        5,
        "n=3 exhaustive (4096 graphs) + induction: wife degree = n-1",
    )

    # 13 ---------------------------------------------------------------- knights 5, one liar
    names = list("ABCDE")
    sol = knights_solutions(
        names,
        [
            ("A", lambda e: e["B"] or e["C"]),
            ("B", lambda e: not e["A"]),
            ("C", lambda e: e["D"] == e["E"]),
            ("D", lambda e: not e["B"]),
            ("E", lambda e: e["A"]),
        ],
        need=lambda e: sum(1 for v in e.values() if v) == 4,
    )
    assert len(sol) == 1, sol
    liar = [k for k, v in sol[0].items() if not v]
    assert liar == ["B"], liar
    add(
        "A、B、C、D、E 五人中，有四人始终说真话，一人始终说假话。A 说：「B 和 C 中至少有一个说真话。」"
        "B 说：「A 说假话。」C 说：「D 和 E 要么都说真话，要么都说假话。」D 说：「B 说假话。」E 说：「A 说真话。」"
        "问谁是说假话的人？只输出一个字母。",
        "mc",
        liar[0],
        "bruteforce:2^5 with exactly 4 truth-tellers",
        options="ABCDE",
    )

    # 14 ---------------------------------------------------------------- thief, exactly one true
    hits = []
    for thief in "ABCD":
        stmts = {
            "A": thief == "B",
            "B": thief == "C",
            "C": not (thief == "C"),
            "D": thief != "C",
        }
        if sum(stmts.values()) == 1:
            hits.append((thief, stmts))
    assert len(hits) == 1 and hits[0][0] == "C", hits
    add(
        "A、B、C、D 四人中只有一个小偷，且四人的话中只有一句是真话。A 说：「B 是小偷。」B 说：「C 是小偷。」"
        "C 说：「B 说的是假话。」D 说：「C 不是小偷。」问谁是小偷？只输出一个字母。",
        "mc",
        hits[0][0],
        "bruteforce:4 thieves",
        options="ABCD",
    )

    # 15 ---------------------------------------------------------------- 8 coins, minimum weighings
    assert 3**1 < 8 <= 3**2
    add(
        "有 8 枚外观完全相同的硬币，其中恰有 1 枚比其余 7 枚都重。用一架没有砝码的天平，"
        "最少称几次就一定能把那枚重币找出来？只给一个数字。",
        "int",
        2,
        "3^k >= 8 -> k>=2; 3v3 then 1v1 constructs k=2",
    )

    assert len(items) == 15, len(items)
    return items


# --------------------------------------------------------------------------
# 自写 Python 输出题：实际运行，答案取 stdout
# --------------------------------------------------------------------------

TRACE_TASKS = [
    (
        "closure-late-binding",
        "fs = [lambda: i for i in range(4)]\nprint([f() for f in fs])\n",
    ),
    (
        "mutable-default-arg",
        "def f(x, acc=[]):\n    acc.append(x)\n    return acc\nprint(f(1))\nprint(f(2))\n",
    ),
    (
        "negative-floor-divmod",
        "print(-7 // 2, -7 % 2)\n",
    ),
    (
        "power-right-associative",
        "print(2 ** 3 ** 2, (2 ** 3) ** 2)\n",
    ),
    (
        "sort-stable-by-key",
        "print(sorted([(1, 'b'), (1, 'a'), (0, 'c')], key=lambda t: t[0]))\n",
    ),
    (
        "list-slice-copy-identity",
        "a = [1, 2, 3, 4]\nb = a[1:3]\nb[0] = 9\nprint(a, b, a is b)\n",
    ),
]


def build_trace():
    items = []
    for k, (name, code) in enumerate(TRACE_TASKS, 1):
        p = subprocess.run(
            [sys.executable, "-c", code],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        assert p.returncode == 0, (name, p.stderr)
        out = p.stdout
        assert out.strip(), name
        prompt = (
            "What is the exact output of this Python 3 program? "
            "Reply with only the output, no explanation and no code fences.\n\n```python\n"
            + code
            + "```"
        )
        items.append(
            {
                "id": f"v2-code-trace-{k:02d}",
                "cat": "code",
                "src": "authored-python-trace",
                "ref": name,
                "hard": False,
                "kind": "trace",
                "prompt": prompt,
                "answer": out,
                "verify": "executed with sys.executable",
                "max_tokens": CASE_MAX["trace"],
            }
        )
    return items


# --------------------------------------------------------------------------
# Public datasets
# --------------------------------------------------------------------------

def build(args):
    rng = random.Random(args.seed)
    used_exact = set()
    used_prompts = []
    mixed_path = os.path.join(args.evaldata, "mixed89.json")
    if os.path.exists(mixed_path):
        with open(mixed_path, encoding="utf-8") as f:
            mixed = json.load(f)
        used_exact = {x["prompt"] for x in mixed if "prompt" in x}
        used_prompts = list(used_exact)
    mixed_text = "\n".join(used_prompts)

    def used_raw(q: str) -> bool:
        if not used_prompts:
            return False
        # mixed89 的 prompt 通常 = 题面 + 追加指令，所以题面是子串
        return q in mixed_text

    sources = {}
    for fn in ("aime24.parquet", "aime25.jsonl", "gpqa_diamond_mc.parquet"):
        p = os.path.join(args.sources, fn)
        if not os.path.exists(p):
            raise SystemExit(f"missing source file: {p}")
        sources[fn] = {"sha256": sha256_file(p), "bytes": os.path.getsize(p)}

    # ----- MMLU-Pro (pyarrow) --------------------------------------------
    mp_path = os.path.join(args.evaldata, "mmlupro-test.parquet")
    mp = read_parquet(mp_path)
    sources["mmlupro-test.parquet"] = {"sha256": sha256_file(mp_path), "rows": len(mp)}

    def mp_opts(r):
        o = r["options"]
        if isinstance(o, str):
            import ast
            o = ast.literal_eval(o)
        return list(o)

    def mp_prompt(r):
        opts = mp_opts(r)
        assert 1 <= len(opts) <= 10, (r.get("question_id"), len(opts))
        assert chr(65 + int(r["answer_index"])) == str(r["answer"]).strip().upper()
        return (
            r["question"]
            + "\n"
            + "\n".join(f"{chr(65 + j)}. {o}" for j, o in enumerate(opts))
            + "\n\nReply with ONLY the letter of the correct option."
        )

    def mp_case(r, cid, src, hard=True):
        # MMLU-Pro is usually 10 options, but the official test set also has
        # 3-9 option rows (e.g. question_id 897 has 8 options, answer G).
        nopts = len(mp_opts(r))
        return {
            "id": cid,
            "cat": "math" if r["category"] == "math" else "knowledge",
            "src": src,
            "ref": str(r["question_id"]),
            "category": r["category"],
            "hard": hard,
            "kind": "mc",
            "prompt": mp_prompt(r),
            "answer": str(r["answer"]).strip().upper(),
            "options": "ABCDEFGHIJ"[:nopts],
            "verify": "official MMLU-Pro test answer; answer==chr(65+answer_index)",
            "max_tokens": CASE_MAX["mmlupro"],
        }

    pool = [r for r in mp if r["category"] == "math" and not used_raw(r["question"])]
    mp_math = rng.sample(pool, 8)
    mmlu_math = [mp_case(r, f"v2-math-mp-{k:02d}", "mmlupro-math") for k, r in enumerate(mp_math, 1)]

    cats = ["physics", "chemistry", "biology", "law", "economics", "engineering", "history", "computer science"]
    mmlu_know = []
    for k, cat in enumerate(cats, 1):
        pool = [r for r in mp if r["category"] == cat and not used_raw(r["question"])]
        r = rng.choice(pool)
        mmlu_know.append(mp_case(r, f"v2-know-mp-{k:02d}", f"mmlupro-{cat}"))

    # ----- AIME 2024 / 2025 ----------------------------------------------
    a24 = read_parquet(os.path.join(args.sources, "aime24.parquet"))
    a25 = read_jsonl(os.path.join(args.sources, "aime25.jsonl"))

    def aime_ans24(r):
        m = re.search(r"\\boxed\{([^}]*)\}", r["solution"])
        assert m, r["solution"]
        s = re.sub(r"[^0-9-]", "", m.group(1))
        return int(s)

    a24s = rng.sample(a24, 6)
    a25s = rng.sample(a25, 6)
    math_aime = []
    for k, r in enumerate(a24s, 1):
        ans = aime_ans24(r)
        assert 0 <= ans <= 999
        math_aime.append(
            {
                "id": f"v2-math-aime24-{k:02d}",
                "cat": "math",
                "src": "AIME 2024",
                "ref": str(r.get("id")),
                "hard": True,
                "kind": "int",
                "prompt": r["problem"].strip()
                + "\n\nGive the final answer as an integer in the form \\boxed{N}.",
                "answer": ans,
                "verify": "AIME 2024 official answer (solution boxed); 0<=N<=999",
                "url": r.get("url", ""),
                "max_tokens": CASE_MAX["aime"],
            }
        )
    for k, r in enumerate(a25s, 1):
        ans = int(r["answer"])
        assert 0 <= ans <= 999
        math_aime.append(
            {
                "id": f"v2-math-aime25-{k:02d}",
                "cat": "math",
                "src": "AIME 2025",
                "ref": str(r.get("id")),
                "hard": True,
                "kind": "int",
                "prompt": r["problem"].strip()
                + "\n\nGive the final answer as an integer in the form \\boxed{N}.",
                "answer": ans,
                "verify": "AIME 2025 official answer; 0<=N<=999",
                "max_tokens": CASE_MAX["aime"],
            }
        )

    # ----- GPQA Diamond MC ------------------------------------------------
    gp = read_parquet(os.path.join(args.sources, "gpqa_diamond_mc.parquet"))
    gpqa = []
    for k, dom in enumerate(["Physics", "Chemistry", "Biology"]):
        pool = [r for r in gp if r["domain"] == dom]
        for r in rng.sample(pool, 4):
            m = re.search(r"\\boxed\{([A-D])\}", r["solution"])
            assert m, r["solution"]
            stem = r["problem"].split("Please write your final answer in the form of")[0].rstrip()
            for L in "ABCD":
                assert f"({L})" in stem, (dom, L)
            gpqa.append(
                {
                    "id": f"v2-know-gpqa-{len(gpqa) + 1:02d}",
                    "cat": "knowledge",
                    "src": "GPQA Diamond",
                    "domain": dom,
                    "hard": True,
                    "kind": "mc",
                    "prompt": stem
                    + "\n\nReply with ONLY the letter of the correct option (A, B, C, or D).",
                    "answer": m.group(1),
                    "options": "ABCD",
                    "verify": "GPQA Diamond MC solution boxed letter",
                    "max_tokens": CASE_MAX["gpqa"],
                }
            )
    assert len(gpqa) == 12

    # ----- CMMLU ----------------------------------------------------------
    cm_cats = ["chinese_history", "chinese_literature", "high_school_physics", "college_medicine", "world_history"]
    cmmlu = []
    for k, cat in enumerate(cm_cats, 1):
        p = os.path.join(args.evaldata, "cmmlu", cat + ".csv")
        with open(p, encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        pool = [r for r in rows if not used_raw(r["Question"])]
        r = rng.choice(pool)
        ans = str(r["Answer"]).strip().upper()
        assert ans in "ABCD", (cat, ans)
        cmmlu.append(
            {
                "id": f"v2-know-cmmlu-{k:02d}",
                "cat": "knowledge",
                "src": "CMMLU",
                "ref": cat,
                "cat_src": cat,
                "hard": False,
                "kind": "mc",
                "prompt": r["Question"]
                + "\n"
                + "\n".join(f"{L}. {r[L]}" for L in "ABCD")
                + "\n\n只输出正确选项的字母（A/B/C/D）。",
                "answer": ans,
                "options": "ABCD",
                "verify": "official CMMLU test answer",
                "max_tokens": CASE_MAX["cmmlu"],
            }
        )

    # ----- HumanEval ------------------------------------------------------
    he_path = os.path.join(args.evaldata, "HumanEval.jsonl.gz")
    with gzip.open(he_path, "rt", encoding="utf-8") as f:
        he = [json.loads(line) for line in f if line.strip()]
    sources["HumanEval.jsonl.gz"] = {"sha256": sha256_file(he_path), "rows": len(he)}
    he_pool = [r for r in he if not used_raw(r["prompt"])]
    he_sel = rng.sample(he_pool, 14)
    he_cases = []
    for k, r in enumerate(he_sel, 1):
        he_cases.append(
            {
                "id": f"v2-code-he-{k:02d}",
                "cat": "code",
                "src": "HumanEval",
                "ref": r["task_id"],
                "hard": False,
                "kind": "code",
                "prompt": "Complete the following Python function. Reply with only the Python code, no explanation.\n\n"
                + r["prompt"],
                "stub": r["prompt"],
                "entry_point": r["entry_point"],
                "test": r["test"],
                "canonical_solution": r["canonical_solution"],
                "answer": None,
                "verify": "official HumanEval test() run in subprocess",
                "max_tokens": CASE_MAX["humaneval"],
            }
        )

    # ----- IFEval ---------------------------------------------------------
    ife_path = os.path.join(args.evaldata, "ifeval-input.jsonl")
    ife = read_jsonl(ife_path)
    sources["ifeval-input.jsonl"] = {"sha256": sha256_file(ife_path), "rows": len(ife)}
    ife_pool = [
        r
        for r in ife
        if len(r["instruction_id_list"]) >= 2 and r["prompt"] not in used_exact
    ]
    ife_sel = rng.sample(ife_pool, 20)
    ife_cases = []
    for k, r in enumerate(ife_sel, 1):
        ife_cases.append(
            {
                "id": f"v2-if-{k:02d}",
                "cat": "instruction",
                "src": "IFEval",
                "ref": str(r.get("key", "")),
                "hard": False,
                "kind": "ifeval",
                "prompt": r["prompt"],
                "instruction_id_list": r["instruction_id_list"],
                "kwargs": r["kwargs"],
                "answer": None,
                "verify": "IFEval official strict (test_instruction_following_strict), all instructions",
                "max_tokens": CASE_MAX["ifeval"],
            }
        )

    logic = build_logic()
    trace = build_trace()

    cases = []
    cases += math_aime + mmlu_math
    cases += logic
    cases += he_cases + trace
    cases += gpqa + mmlu_know + cmmlu
    cases += ife_cases
    assert len(cases) == 100, len(cases)
    assert Counter(c["cat"] for c in cases) == {
        "math": 20,
        "logic": 15,
        "code": 20,
        "knowledge": 25,
        "instruction": 20,
    }, Counter(c["cat"] for c in cases)
    assert len({c["id"] for c in cases}) == len(cases)
    return cases, sources


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--evaldata", default=DEFAULT_EVALDATA)
    ap.add_argument("--sources", default=DEFAULT_SOURCES)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--seed", type=int, default=DEFAULT_SEED)
    args = ap.parse_args()
    cases, sources = build(args)
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        for c in cases:
            f.write(json.dumps(c, ensure_ascii=False) + "\n")
    print("wrote", args.out, len(cases), "cases")
    print("categories", dict(Counter(c["cat"] for c in cases)))
    print("sources", dict(Counter(c["src"] for c in cases)))
    print("hard", sum(1 for c in cases if c.get("hard")), "/", len(cases))
    print("sha256", sha256_file(args.out))
    for k, v in sources.items():
        print("  src", k, v)


if __name__ == "__main__":
    main()
