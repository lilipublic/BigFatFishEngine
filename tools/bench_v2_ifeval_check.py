#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""IFEval official strict check, one item per invocation (stdin JSON -> stdout JSON).

Used by tools/bench_v2.mjs. Needs the `instruction_following_eval` package
(from the official google-research IFEval repo) on PYTHONPATH, plus its deps
(immutabledict, langdetect, nltk, absl, ...). The mixed89 runner used the
*loose* variant; bench_v2 grades with the official *strict* variant.
"""
import json
import sys


def main():
    try:
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    from types import SimpleNamespace

    from instruction_following_eval import evaluation_lib

    payload = json.loads(sys.stdin.read())
    inp = SimpleNamespace(
        prompt=payload["prompt"],
        instruction_id_list=payload["instruction_id_list"],
        kwargs=payload["kwargs"],
    )
    try:
        res = evaluation_lib.test_instruction_following_strict(
            inp, {inp.prompt: payload["response"]}
        )
        out = {
            "ok": bool(res.follow_all_instructions),
            "follow": [bool(x) for x in res.follow_instruction_list],
            "ids": payload["instruction_id_list"],
        }
    except Exception as exc:  # keep the harness alive; report the exception as a failed item
        out = {"ok": False, "follow": [], "error": f"{type(exc).__name__}: {exc}"[:500]}
    sys.stdout.write(json.dumps(out, ensure_ascii=True))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
