"""mixed89_eval.py — 按 6G UP 的 89 题口径：MMLU-Pro / CMMLU / GSM8K / HumanEval / IFEval 混编，固定种子、零样本、关思考。

用法: python mixed89_eval.py [port] [--prepare-only]
需要 PYTHONPATH 含 pyarrow 与 evaldata (instruction_following_eval 包)。
输出: D:\\HarnessWork\\_upstream\\evaldata\\mixed89.json / mixed89_result_<port>.json
"""
import csv, glob, gzip, json, os, random, re, subprocess, sys, tempfile, time, urllib.request
from types import SimpleNamespace

BASE = r'D:\HarnessWork\_upstream\evaldata'
sys.path.insert(0, BASE)
from instruction_following_eval import evaluation_lib as ifeval_lib  # noqa: E402
import pandas as pd  # noqa: E402

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8083
PREPARE_ONLY = '--prepare-only' in sys.argv
SEED = 42
COUNTS = {'mmlupro': 20, 'cmmlu': 20, 'gsm8k': 20, 'humaneval': 10, 'ifeval': 19}
random.seed(SEED)


def load_all():
    out = []
    mp = pd.read_parquet(os.path.join(BASE, 'mmlupro-test.parquet'))
    idx = random.sample(range(len(mp)), COUNTS['mmlupro'])
    for k, i in enumerate(idx):
        r = mp.iloc[i]
        opts = list(r['options'])
        body = r['question'] + '\n' + '\n'.join(f'{chr(65 + j)}. {o}' for j, o in enumerate(opts))
        out.append(dict(id=f'mp-{k}', src='mmlupro', kind='mc', prompt=body + '\n\nReply with ONLY the letter of the correct option.', answer=str(r['answer']).upper(), max_tokens=8))
    rows = []
    for f in sorted(glob.glob(os.path.join(BASE, 'cmmlu', '*.csv'))):
        with open(f, encoding='utf-8') as h:
            for r in csv.DictReader(h):
                rows.append(r)
    idx = random.sample(range(len(rows)), COUNTS['cmmlu'])
    for k, i in enumerate(idx):
        r = rows[i]
        body = r['Question'] + '\n' + '\n'.join(f'{c}. {r[c]}' for c in 'ABCD')
        out.append(dict(id=f'cm-{k}', src='cmmlu', kind='mc', prompt=body + '\n\nReply with ONLY the letter of the correct option.', answer=str(r['Answer']).strip().upper(), max_tokens=8))
    g = [json.loads(l) for l in open(os.path.join(BASE, 'gsm8k-test.jsonl'), encoding='utf-8')]
    idx = random.sample(range(len(g)), COUNTS['gsm8k'])
    for k, i in enumerate(idx):
        r = g[i]
        out.append(dict(id=f'gs-{k}', src='gsm8k', kind='num', prompt='Solve this math problem. Give the final numeric answer on the last line as: #### <number>\n\n' + r['question'], answer=r['answer'], max_tokens=1200))
    he = [json.loads(l) for l in gzip.open(os.path.join(BASE, 'HumanEval.jsonl.gz'), 'rt', encoding='utf-8')]
    idx = random.sample(range(len(he)), COUNTS['humaneval'])
    for k, i in enumerate(idx):
        r = he[i]
        out.append(dict(id=f'he-{k}', src='humaneval', kind='code', prompt='Complete the following Python function. Reply with only the Python code, no explanation.\n\n' + r['prompt'], entry_point=r['entry_point'], test=r['test'], max_tokens=600))
    it = [json.loads(l) for l in open(os.path.join(BASE, 'ifeval-input.jsonl'), encoding='utf-8')]
    idx = random.sample(range(len(it)), COUNTS['ifeval'])
    for k, i in enumerate(idx):
        r = it[i]
        out.append(dict(id=f'if-{k}', src='ifeval', kind='ifeval', prompt=r['prompt'], instruction_id_list=r['instruction_id_list'], kwargs=r['kwargs'], max_tokens=900))
    return out


def chat(prompt, max_tokens):
    body = json.dumps({'model': 'x', 'messages': [{'role': 'user', 'content': prompt}], 'max_tokens': max_tokens, 'temperature': 0, 'stream': False, 'chat_template_kwargs': {'enable_thinking': False}}).encode('utf-8')
    req = urllib.request.Request(f'http://127.0.0.1:{PORT}/v1/chat/completions', data=body, headers={'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=600) as r:
        j = json.loads(r.read().decode('utf-8'))
    return j['choices'][0]['message'].get('content') or ''


def num_of(s):
    m = re.findall(r'####\s*([^\n]+)', str(s))
    if m:
        x = m[-1]
    else:
        nums = re.findall(r'-?\d+(?:\.\d+)?', str(s))
        if not nums:
            return None
        x = nums[-1]
    x = x.replace(',', '').replace('$', '').strip()
    m = re.search(r'-?\d+(?:\.\d+)?', x)
    return float(m.group()) if m else None


def score(it, resp):
    k = it['kind']
    if k == 'mc':
        m = re.search(r'\b([A-J])\b', resp.upper())
        got = m.group(1) if m else None
        return got == it['answer'], got
    if k == 'num':
        got = num_of(resp)
        want = num_of(it['answer'])
        return (got is not None and want is not None and abs(got - want) < 1e-6), got
    if k == 'code':
        code = resp.strip()
        m = re.search(r'```(?:python)?\n(.*?)```', code, re.S)
        if m:
            code = m.group(1)
        if 'def ' not in code:
            code = it['prompt'] + '\n' + code
            code = it['prompt'] + code[len(it['prompt']):]
            code = it['prompt'] + resp
        prog = code + '\n' + it['test'] + f"\ncheck({it['entry_point']})\n"
        with tempfile.NamedTemporaryFile('w', suffix='.py', delete=False, encoding='utf-8') as f:
            f.write(prog)
            p = f.name
        try:
            r = subprocess.run([sys.executable, p], capture_output=True, timeout=15)
            return r.returncode == 0, ((r.stderr.decode('utf-8','ignore')[-200:]) if r.returncode else '')
        except subprocess.TimeoutExpired:
            return False, 'timeout'
        finally:
            os.unlink(p)
    if k == 'ifeval':
        ns = SimpleNamespace(prompt=it['prompt'], instruction_id_list=it['instruction_id_list'], kwargs=it['kwargs'])
        try:
            res = ifeval_lib.test_instruction_following_loose(ns, {it['prompt']: resp})
            return bool(res.follow_all_instructions), res.follow_instruction_list
        except Exception as e:
            return False, str(e)[:200]
    return False, None


def main():
    items = load_all()
    print('items', len(items), {s: sum(1 for i in items if i['src'] == s) for s in COUNTS})
    json.dump(items, open(os.path.join(BASE, 'mixed89.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if PREPARE_ONLY:
        return
    res = []
    for it in items:
        t0 = time.time()
        try:
            resp = chat(it['prompt'], it['max_tokens'])
            ok, detail = score(it, resp)
            res.append(dict(id=it['id'], src=it['src'], ok=bool(ok), detail=detail, sec=round(time.time() - t0, 1)))
            print(it['id'], it['src'], 'OK' if ok else 'FAIL', f'{time.time()-t0:.0f}s', flush=True)
        except Exception as e:
            res.append(dict(id=it['id'], src=it['src'], ok=False, err=str(e)[:300], sec=round(time.time() - t0, 1)))
            print(it['id'], it['src'], 'ERR', str(e)[:120], flush=True)
    summary = {}
    for s in COUNTS:
        sub = [r for r in res if r['src'] == s]
        summary[s] = f"{sum(1 for r in sub if r['ok'])}/{len(sub)}"
    print('SUMMARY', json.dumps(summary), 'total', f"{sum(1 for r in res if r['ok'])}/{len(res)}")
    json.dump(dict(port=PORT, seed=SEED, summary=summary, total=f"{sum(1 for r in res if r['ok'])}/{len(res)}", rows=res), open(os.path.join(BASE, f'mixed89_result_{PORT}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
