#!/usr/bin/env node
// bench_v2.mjs — 100 题升级评测（math 20 / logic 15 / code 20 / knowledge 25 / instruction 20）
//
// 用法（默认 8083）:
//   node tools/bench_v2.mjs --port 8083 --label baseline --out docs/bench-v2-baseline-8083.json
//   node tools/bench_v2.mjs --thinking off          # 快跑；和旧 89 题（关思考）更接近
//   node tools/bench_v2.mjs --only logic --limit 5 --dry-run
//
// 数据：同目录 bench_v2_cases.jsonl（bench_v2_prepare.py 生成，含来源/答案/验证说明）。
// 判分：MC/整数/文本 → 规则提取；HumanEval → 真跑官方 test；Python-trace → 比对 stdout；
//       IFEval → 官方 strict 判分（tools/bench_v2_ifeval_check.py，需要 python 的
//       instruction_following_eval 包与 PYTHONPATH，见文档）。
// 计分：总 micro = 做对数 / 作答题数；macro = 5 个类别准确率的等权平均。
//       --only 后分母只含实际选中的题。
// 依赖：Node >= 18（用到 fetch）；HumanEval/IFEval 判分需要 python。
//       默认 python 优先用 kvmem runtime 的 3.12（_pyarrow 的 regex 扩展是 cp312）；
//       可用 --python / BENCH_V2_PYTHON 覆盖。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAT_ZH = { math: '数学', logic: '逻辑', code: '代码', knowledge: '知识', instruction: '指令' };
const DEFAULT_PYTHON = 'D:\\HarnessWork\\kvmem\\app\\kvmem-v0.20.poly1\\runtime\\python\\python.exe';
const DEFAULT_EVALDATA = 'D:\\HarnessWork\\_upstream\\evaldata';
const DEFAULT_PYARROW = 'D:\\HarnessWork\\_pyarrow';

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) o[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const k = a.slice(2);
      const n = argv[i + 1];
      if (n !== undefined && !n.startsWith('--')) {
        o[k] = n;
        i++;
      } else o[k] = true;
    }
  }
  return o;
}
const A = parseArgs(process.argv.slice(2));
const PORT = Number(A.port || 8083);
const BASE = String(A.base || ('http://127.0.0.1:' + PORT)).replace(/\/+$/, '');
const LABEL = String(A.label || ('port' + PORT));
const OUT = String(A.out || ('bench-v2-' + LABEL + '.json'));
const CASES = path.resolve(String(A.cases || path.join(HERE, 'bench_v2_cases.jsonl')));
const THINKING = !['off', '0', 'false'].includes(String(A.thinking ?? 'on').toLowerCase());
const EFFORT = A.effort ? String(A.effort) : '';
const MAXTOK_OVERRIDE = Number(A['max-tokens'] || 0);
const ONLY = A.only ? String(A.only).split(',').map((s) => s.trim()).filter(Boolean) : null;
const IDS = A.ids ? String(A.ids).split(',').map((s) => s.trim()).filter(Boolean) : null;
const LIMIT = Number(A.limit || 0);
const TIMEOUT_MS = Number(A.timeout || 600000);
const RESUME = Boolean(A.resume);
const DRY = Boolean(A['dry-run']);
const PYTHON = String(A.python || process.env.BENCH_V2_PYTHON || (fs.existsSync(DEFAULT_PYTHON) ? DEFAULT_PYTHON : 'python'));
const EVALDATA = String(A.evaldata || process.env.BENCH_V2_EVALDATA || DEFAULT_EVALDATA);
const PYARROW = String(A.pyarrow || process.env.BENCH_V2_PYARROW || DEFAULT_PYARROW);
// IFEval 的 length_constraints:number_sentences 需要 NLTK punkt_tab（4.3 MB）。
// 本地放在 evaldata/nltk_data（2026-12-20 从 nltk_data gh-pages 下载）；可用 --nltk-data 覆盖。
const NLTK_DATA = String(A['nltk-data'] || process.env.BENCH_V2_NLTK_DATA || path.join(EVALDATA, 'nltk_data'));

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const nowIso = () => new Date().toISOString();
const round = (x, n = 1) => (x == null || Number.isNaN(x) ? null : Number(x.toFixed(n)));

// ---------------------------------------------------------------------------
// Load / select cases
// ---------------------------------------------------------------------------
if (!fs.existsSync(CASES)) {
  console.error('cases not found: ' + CASES + '\nRun: python tools/bench_v2_prepare.py');
  process.exit(2);
}
const casesBuf = fs.readFileSync(CASES);
const CASES_SHA = sha256(casesBuf);
const ALL = casesBuf.toString('utf8').split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
  try { return JSON.parse(l); } catch (e) { throw new Error('bad JSONL line ' + (i + 1) + ': ' + e.message); }
});
let items = ALL.slice();
if (ONLY) items = items.filter((x) => ONLY.includes(x.cat));
if (IDS) items = items.filter((x) => IDS.includes(x.id));
if (LIMIT > 0) items = items.slice(0, LIMIT);
if (!items.length) { console.error('no cases selected'); process.exit(2); }

const counts = {};
for (const it of items) counts[it.cat] = (counts[it.cat] || 0) + 1;
console.log('== bench_v2 ' + LABEL + ' ==');
console.log('base=' + BASE + '  cases=' + items.length + '  thinking=' + (THINKING ? 'on' : 'off') +
  (EFFORT ? '  effort=' + EFFORT : '') + '  python=' + PYTHON);
console.log('categories ' + JSON.stringify(counts) + '  hard=' + items.filter((x) => x.hard).length);
if (DRY) {
  console.log('dry-run: no requests sent. cases sha256=' + CASES_SHA);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
async function getJson(url, timeoutMs = 8000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  const t = await r.text();
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + t.slice(0, 200));
  return JSON.parse(t);
}
let health = null;
let props = null;
let modelName = null;
if (!A.selftest) {
  try {
    health = await getJson(BASE + '/health');
    if (health && health.loaded === false) {
      console.error('server health.loaded=false — refusing to run (wait until loaded).');
      process.exit(2);
    }
  } catch (e) {
    console.error('cannot reach ' + BASE + '/health: ' + e.message);
    process.exit(2);
  }
  try { props = await getJson(BASE + '/props'); } catch { /* optional */ }
  modelName = (props && (props.model_alias || props.model_path)) || (health && health.model) || null;
}

// ---------------------------------------------------------------------------
// Graders
// ---------------------------------------------------------------------------
function extractFencedCode(raw) {
  const s = String(raw || '');
  const blocks = [...s.matchAll(/```(?:python|py)?\s*\r?\n([\s\S]*?)```/gi)].map((m) => m[1].replace(/\s+$/, ''));
  if (blocks.length) return blocks.find((b) => /\bdef\s+/.test(b)) || blocks[0];
  // Do NOT strip leading indentation: a response may be a bare indented function body.
  return s.replace(/^```[a-zA-Z]*[ \t]*\r?\n?/, '').replace(/```\s*$/, '').replace(/\s+$/, '');
}

function mcExtract(raw, letters) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const up = letters.toUpperCase();
  const set = new Set(up.split(''));
  // 1) \boxed{X}
  {
    const ms = [...text.matchAll(/\\boxed\s*\{\s*(?:\\(?:text|mathrm|mathbf)\s*\{)?\s*[\(\[]?\s*([A-Ja-j])\s*[\)\]]?\s*\}?\s*\}/g)];
    for (let i = ms.length - 1; i >= 0; i--) {
      const L = ms[i][1].toUpperCase();
      if (set.has(L)) return L;
    }
  }
  // 2) explicit "answer is X" / "答案：X" / "option X" etc.
  {
    const re = /(?:final\s+answer|answer|correct\s+(?:option|answer|choice)|option|choice|答案|正确选项|选项)\s*(?:is|should\s+be|would\s+be|:|：|=|是|为)?\s*[\(\[（]?\s*([A-Ja-j])\s*[\)\]）]?(?![A-Za-z])/gi;
    const ms = [...text.matchAll(re)];
    for (let i = ms.length - 1; i >= 0; i--) {
      const L = ms[i][1].toUpperCase();
      if (set.has(L)) return L;
    }
  }
  // 3) the whole reply is one option letter (possibly wrapped in punctuation/markdown)
  {
    const clean = text.replace(/[\s*`"'$。.!！:：()\[\]（）]/g, '').toUpperCase();
    if (clean.length === 1 && set.has(clean)) return clean;
  }
  // 4) last non-empty line: last standalone allowed letter
  const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const reStandalone = new RegExp('(?<![A-Za-z])([' + up + '])(?![A-Za-z])', 'gi');
  {
    const last = lines[lines.length - 1] || '';
    const ms = [...last.matchAll(reStandalone)];
    if (ms.length) return ms[ms.length - 1][1].toUpperCase();
  }
  // 5) whole reply: last standalone allowed letter
  {
    const ms = [...text.matchAll(reStandalone)];
    if (ms.length) return ms[ms.length - 1][1].toUpperCase();
  }
  return null;
}

function intExtract(raw) {
  const text = String(raw || '');
  if (!text.trim()) return null;
  const cleaned = text.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1'); // 1,234 -> 1234
  // \boxed{...}
  {
    const ms = [...cleaned.matchAll(/\\boxed\s*\{([^{}]*)\}/g)];
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i][1].match(/-?\d+/);
      if (m) return parseInt(m[0], 10);
    }
  }
  const lastNum = (s) => {
    const ms = [...s.matchAll(/-?\d+/g)];
    return ms.length ? parseInt(ms[ms.length - 1][0], 10) : null;
  };
  // explicit answer lines first
  const lines = cleaned.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/(?:final\s+answer|answer|答案|结果)\s*(?:is|:|：|=|是|为)?/i.test(lines[i])) {
      const v = lastNum(lines[i]);
      if (v != null) return v;
    }
  }
  // last number on the last non-empty line, else the last number overall
  if (lines.length) {
    const v = lastNum(lines[lines.length - 1]);
    if (v != null) return v;
  }
  return lastNum(cleaned);
}

function normTrace(raw) {
  let t = String(raw || '').trim();
  t = t.replace(/```[a-zA-Z0-9_-]*\s*\r?\n?/g, '').replace(/```/g, '');
  t = t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/`/g, '').replace(/"/g, "'");
  t = t.replace(/\s+/g, ' ').trim().toLowerCase();
  t = t.replace(/\s*([\[\]\(\),:])\s*/g, '$1');
  return t.replace(/[。.]+$/, '').trim();
}
function traceExtract(raw) {
  const lines = String(raw || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const last = lines.length ? lines[lines.length - 1] : '';
  return { last: normTrace(last), all: normTrace(raw) };
}

function seqFilter(raw, alphabet) {
  const alpha = alphabet.toUpperCase();
  let out = '';
  for (const ch of String(raw || '').toUpperCase()) if (alpha.includes(ch)) out += ch;
  return out;
}
function textExtract(raw, alphabet) {
  const lines = String(raw || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const lastLine = lines.length ? lines[lines.length - 1] : '';
  return { last: seqFilter(lastLine, alphabet), all: seqFilter(raw, alphabet) };
}
function labelsExtract(raw, labels) {
  const alts = labels.slice().sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(alts, 'g');
  const lines = String(raw || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const lastLine = lines.length ? lines[lines.length - 1] : '';
  const getAll = (s) => [...s.matchAll(re)].map((m) => m[0]);
  return { last: getAll(lastLine), all: getAll(raw) };
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-v2-'));
process.on('exit', () => { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {} });

function runCode(item, raw) {
  const code = extractFencedCode(raw);
  if (!code) return { ok: false, detail: 'empty code' };
  let program;
  if (!new RegExp('\\bdef\\s+' + item.entry_point + '\\b').test(code)) {
    program = String(item.stub || '') + '\n' + code;
  } else program = code;
  const prog = program + '\n' + item.test + '\ncheck(' + item.entry_point + ')\n';
  const fp = path.join(tmpRoot, item.id.replace(/[^\w.-]/g, '_') + '.py');
  fs.writeFileSync(fp, prog, 'utf8');
  const r = spawnSync(PYTHON, [fp], { encoding: 'utf8', timeout: 20000, maxBuffer: 8 << 20, windowsHide: true });
  if (r.error) return { ok: false, detail: String(r.error.message || r.error).slice(0, 300) };
  if (r.status === 0) return { ok: true, detail: 'test() exit 0' };
  const err = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' | ');
  return { ok: false, detail: ('exit ' + r.status + ': ' + err).slice(0, 500) };
}

function runIfeval(item, raw) {
  const payload = JSON.stringify({
    prompt: item.prompt,
    instruction_id_list: item.instruction_id_list,
    kwargs: item.kwargs,
    response: raw,
  });
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
  const pyp = [PYARROW, EVALDATA, process.env.PYTHONPATH || ''].filter(Boolean).join(path.delimiter);
  env.PYTHONPATH = pyp;
  env.NLTK_DATA = NLTK_DATA;
  const r = spawnSync(PYTHON, [path.join(HERE, 'bench_v2_ifeval_check.py')], {
    input: payload,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 8 << 20,
    env,
    windowsHide: true,
  });
  if (r.error) return { ok: false, detail: String(r.error.message || r.error).slice(0, 300) };
  const lines = String(r.stdout || '').trim().split(/\r?\n/).filter(Boolean);
  try {
    const j = JSON.parse(lines[lines.length - 1]);
    if (j.error) return { ok: false, detail: ('ifeval error: ' + j.error).slice(0, 400) };
    return {
      ok: Boolean(j.ok),
      detail: (j.follow || []).map((b, i) => (b ? '1' : '0')).join('') + ' ' + (j.ids || []).join(','),
    };
  } catch {
    const err = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' | ');
    return { ok: false, detail: ('ifeval helper failed: ' + err).slice(0, 500) };
  }
}

function grade(item, content) {
  const c = String(content ?? '');
  if (!c.trim() && item.kind !== 'code') return { ok: false, got: null };
  switch (item.kind) {
    case 'mc': {
      const got = mcExtract(c, item.options || 'ABCDEFGHIJ');
      return { ok: got === String(item.answer).toUpperCase(), got };
    }
    case 'int': {
      const got = intExtract(c);
      return { ok: got != null && got === Number(item.answer), got };
    }
    case 'trace': {
      const want = normTrace(item.answer);
      const got = traceExtract(c);
      const ok = got.last === want || got.all === want || (got.all.length >= want.length && got.all.endsWith(want)) ||
        (got.last.length >= want.length && got.last.endsWith(want));
      return { ok, got: got.last || got.all };
    }
    case 'text': {
      const got = textExtract(c, item.alphabet || '');
      const want = String(item.answer).toUpperCase();
      return { ok: got.last.endsWith(want) || got.all.endsWith(want), got: got.last || got.all };
    }
    case 'labels': {
      const want = item.answer;
      const got = labelsExtract(c, item.labels || []);
      const tail = got.last.length >= want.length ? got.last.slice(-want.length) : got.all.slice(-want.length);
      return {
        ok: tail.length === want.length && tail.every((x, i) => x === want[i]),
        got: (got.last.length ? got.last : got.all).join(','),
      };
    }
    case 'code': {
      const res = runCode(item, c);
      return { ok: res.ok, got: res.detail };
    }
    case 'ifeval': {
      const res = runIfeval(item, c);
      return { ok: res.ok, got: res.detail };
    }
    default:
      return { ok: false, got: 'unknown kind ' + item.kind };
  }
}

// ---------------------------------------------------------------------------
// --selftest: verify the rule extractors against the gold answers (no server needed)
// ---------------------------------------------------------------------------
if (A.selftest) {
  let pass = 0, fail = 0;
  let testedIfeval = false;
  for (const it of items) {
    let text;
    if (it.kind === 'mc') text = 'Answer: ' + it.answer;
    else if (it.kind === 'int') text = '\\boxed{' + it.answer + '}';
    else if (it.kind === 'trace' || it.kind === 'text') text = String(it.answer);
    else if (it.kind === 'labels') text = it.answer.join(',');
    else if (it.kind === 'code') {
      if (!it.canonical_solution) continue;
      const g = grade(it, it.canonical_solution);
      if (g.ok) pass++; else { fail++; console.log('SELFTEST CODE FAIL', it.id, '->', JSON.stringify(g)); }
      continue;
    } else if (it.kind === 'ifeval') {
      if (!testedIfeval) {
        testedIfeval = true;
        const r = runIfeval(it, 'This is a short test response.');
        if (String(r.detail).startsWith('ifeval helper failed') || String(r.detail).startsWith('ifeval error')) {
          fail++; console.log('SELFTEST IFEVAL FAIL', it.id, JSON.stringify(r));
        } else { pass++; console.log('selftest ifeval helper ok:', JSON.stringify(r)); }
      }
      continue;
    } else continue;
    const g = grade(it, text);
    if (g.ok) pass++; else { fail++; console.log('SELFTEST FAIL', it.id, JSON.stringify(text), '->', JSON.stringify(g)); }
  }
  // negative checks: wrong answer must fail for a few kinds
  const neg = [
    ['int', '45', '\\boxed{46}'],
    ['mc', 'B', 'Answer: C'],
    ['trace', '[3, 3, 3, 3]', '[0, 1, 2, 3]'],
  ];
  for (const [k, gold, wrong] of neg) {
    const fake = { id: 'neg', kind: k, answer: k === 'int' ? 45 : gold, options: 'ABCDEFGHIJ', labels: [] };
    const g = grade(fake, wrong);
    if (g.ok) { fail++; console.log('SELFTEST NEG FAIL', k, wrong); } else pass++;
  }
  console.log('selftest pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
let prev = new Map();
let priorElapsedSec = 0;
if (RESUME && fs.existsSync(OUT)) {
  try {
    const j = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    for (const r of (j.rows || [])) if (!r.error) prev.set(r.id, r);
    priorElapsedSec = Number((j.summary && j.summary.elapsed_s) || 0);
    console.log('resume: loaded ' + prev.size + ' finished rows from ' + OUT);
    if (j.meta && j.meta.cases_sha256 && j.meta.cases_sha256 !== CASES_SHA) {
      console.log('WARNING: cases sha differs from resumed run; kept rows by id anyway');
    }
  } catch (e) { console.log('resume parse failed, starting fresh: ' + e.message); prev = new Map(); }
}

const rows = [];
const doneItems = [];
let elapsedMs = 0;
const t_start = Date.now();

function summarize() {
  const byCat = {};
  for (const it of doneItems) {
    const c = it.cat;
    byCat[c] = byCat[c] || { n: 0, correct: 0, answered: 0 };
    byCat[c].n++;
  }
  let right = 0;
  let hN = 0, hC = 0;       // all selected done items (errors count as wrong)
  let ansN = 0, hAN = 0, hAC = 0; // answered only: rows without a network/HTTP error
  for (const r of rows) {
    const it = doneItems.find((x) => x.id === r.id);
    if (!it) continue;
    if (r.ok) { right++; byCat[it.cat].correct++; }
    if (!r.error) { ansN++; byCat[it.cat].answered++; }
    if (it.hard) { hN++; if (r.ok) hC++; if (!r.error) { hAN++; if (r.ok) hAC++; } }
  }
  const cats = Object.keys(byCat).sort((a, b) => ['math', 'logic', 'code', 'knowledge', 'instruction'].indexOf(a) - ['math', 'logic', 'code', 'knowledge', 'instruction'].indexOf(b));
  const byCatOut = {};
  for (const c of cats) {
    byCatOut[c] = {
      n: byCat[c].n,
      correct: byCat[c].correct,
      pct: round((100 * byCat[c].correct) / Math.max(1, byCat[c].n), 1),
      answered: byCat[c].answered,
      pct_answered: round((100 * byCat[c].correct) / Math.max(1, byCat[c].answered), 1),
    };
  }
  const macro = cats.length ? round(cats.reduce((s, c) => s + byCatOut[c].pct, 0) / cats.length, 1) : null;
  // 被中断时（有 error 行）：只用真正答过的题算 macro，别把 59 个网络错误当 0 分平均进去
  const acats = cats.filter((c) => byCat[c].answered > 0);
  const macroAns = acats.length ? round(acats.reduce((s, c) => s + byCatOut[c].pct_answered, 0) / acats.length, 1) : null;
  const tps = rows.map((r) => r.gen_tps).filter((x) => typeof x === 'number' && Number.isFinite(x));
  const toks = rows.map((r) => r.completion_tokens).filter((x) => typeof x === 'number');
  const ptoks = rows.map((r) => r.prompt_tokens).filter((x) => typeof x === 'number');
  return {
    total: { correct: right, answered: rows.length, pct: round((100 * right) / Math.max(1, rows.length), 1) },
    answered_only: { correct: right, answered: ansN, pct: round((100 * right) / Math.max(1, ansN), 1) },
    macro_pct: macro,
    macro_pct_answered_only: macroAns,
    by_cat: byCatOut,
    hard: { correct: hC, answered: hN, pct: round((100 * hC) / Math.max(1, hN), 1) },
    hard_answered_only: { correct: hAC, answered: hAN, pct: round((100 * hAC) / Math.max(1, hAN), 1) },
    avg_gen_tps: tps.length ? round(tps.reduce((a, b) => a + b, 0) / tps.length, 2) : null,
    avg_completion_tokens: toks.length ? round(toks.reduce((a, b) => a + b, 0) / toks.length, 1) : null,
    total_completion_tokens: toks.reduce((a, b) => a + b, 0),
    total_prompt_tokens: ptoks.reduce((a, b) => a + b, 0),
    truncated: rows.filter((r) => r.truncated).length,
    errors: rows.filter((r) => r.error).length,
    elapsed_s: round(priorElapsedSec + (Date.now() - t_start) / 1000),
  };
}

function report(complete) {
  return {
    meta: {
      benchmark: 'bench-v2',
      schema: 2,
      label: LABEL,
      base: BASE,
      model: modelName,
      at: nowIso(),
      thinking: THINKING,
      effort: EFFORT || null,
      max_tokens_override: MAXTOK_OVERRIDE || null,
      cases_file: CASES,
      cases_sha256: CASES_SHA,
      selected: { only: ONLY, ids: IDS, limit: LIMIT || null, n: items.length },
      python: PYTHON,
      complete,
    },
    summary: summarize(),
    rows,
  };
}

function persist(complete) {
  fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report(complete), null, 2), 'utf8');
}

let reused = 0;
for (let idx = 0; idx < items.length; idx++) {
  const it = items[idx];
  if (prev.has(it.id)) {
    rows.push(prev.get(it.id));
    doneItems.push(it);
    reused++;
    console.log('[' + (idx + 1) + '/' + items.length + '] ' + it.id.padEnd(22) + ' SKIP(resume)');
    continue;
  }
  const maxTok = MAXTOK_OVERRIDE > 0 ? MAXTOK_OVERRIDE : Number(it.max_tokens || 1024);
  const body = {
    model: String(A.model || 'bench'),
    messages: [{ role: 'user', content: it.prompt }],
    max_tokens: maxTok,
    temperature: 0,
    stream: false,
    chat_template_kwargs: { enable_thinking: THINKING },
  };
  if (EFFORT) body.reasoning_effort = EFFORT;
  const t0 = Date.now();
  let row = {
    id: it.id, cat: it.cat, src: it.src || null, hard: Boolean(it.hard), kind: it.kind,
    ok: false, got: null, wall_s: null, prompt_tokens: null, completion_tokens: null,
    gen_tps: null, finish_reason: null, truncated: false, text_preview: '',
  };
  try {
    const r = await fetch(BASE + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error('HTTP ' + r.status + ' ' + t.slice(0, 300));
    }
    const j = await r.json();
    const ch = (j.choices && j.choices[0]) || {};
    const msg = ch.message || {};
    const content = typeof msg.content === 'string' ? msg.content : '';
    const reasoning = typeof msg.reasoning_content === 'string' ? msg.reasoning_content : (typeof msg.reasoning === 'string' ? msg.reasoning : '');
    const tm = j.timings || {};
    const us = j.usage || {};
    const g = grade(it, content);
    row = {
      ...row,
      ok: Boolean(g.ok),
      got: g.got != null ? String(g.got).slice(0, 300) : null,
      wall_s: round((Date.now() - t0) / 1000, 2),
      prompt_tokens: us.prompt_tokens ?? tm.prompt_n ?? null,
      completion_tokens: us.completion_tokens ?? tm.predicted_n ?? null,
      gen_tps: typeof tm.predicted_per_second === 'number' ? round(tm.predicted_per_second, 2) : null,
      finish_reason: ch.finish_reason ?? null,
      truncated: ch.finish_reason === 'length',
      reasoning_chars: reasoning.length,
      text_preview: content.slice(0, 160).replace(/\s+/g, ' '),
    };
  } catch (e) {
    row.error = String(e && e.message || e).slice(0, 400);
    row.wall_s = round((Date.now() - t0) / 1000, 2);
  }
  rows.push(row);
  doneItems.push(it);
  persist(false);
  const secs = row.wall_s != null ? String(row.wall_s).padStart(6) + 's' : '  err ';
  console.log('[' + (idx + 1) + '/' + items.length + '] ' + it.id.padEnd(22) + ' ' + (row.ok ? 'PASS' : 'FAIL') +
    ' ' + (row.got == null ? '' : JSON.stringify(row.got).slice(0, 60)).padEnd(32) + ' ' + secs +
    (row.gen_tps ? ' ' + row.gen_tps.toFixed(1) + 'tok/s' : '') +
    (row.error ? ' ' + row.error.slice(0, 100) : '') +
    (row.truncated ? ' TRUNC' : ''));
}

const sm = summarize();
// 有 error 行（例如 8083 被暂停）时不算 complete；--resume 补完全部 error 行后才会变 true。
persist(sm.errors === 0);
console.log('-- total=' + sm.total.correct + '/' + sm.total.answered + ' (' + sm.total.pct + '%)  macro=' + sm.macro_pct + '%  genTps=' +
  sm.avg_gen_tps + '  avgTok=' + sm.avg_completion_tokens + '  totalTok=' + sm.total_completion_tokens +
  '  elapsed=' + sm.elapsed_s + 's' + '  hard=' + sm.hard.correct + '/' + sm.hard.answered + ' (' + sm.hard.pct + '%)' +
  '  truncated=' + sm.truncated + ' errors=' + sm.errors + (reused ? '  reused=' + reused : ''));
console.log('-- byCat: ' + Object.entries(sm.by_cat).map(([k, v]) => (CAT_ZH[k] || k) + ' ' + v.correct + '/' + v.n + ' (' + v.pct + '%)').join('  '));
if (sm.errors > 0) {
  console.log('-- INTERRUPTED? errors=' + sm.errors + ' (network/HTTP, NOT graded wrong in this view): answered_only=' +
    sm.answered_only.correct + '/' + sm.answered_only.answered + ' (' + sm.answered_only.pct + '%)  macro_answered_only=' +
    sm.macro_pct_answered_only + '%  hard_answered_only=' + sm.hard_answered_only.correct + '/' + sm.hard_answered_only.answered +
    ' — rerun with --resume to finish.');
}
console.log('saved -> ' + OUT);
