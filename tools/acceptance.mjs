#!/usr/bin/env node
// tools/acceptance.mjs — stricter multi-category acceptance benchmark.
//
// Dependency-free Node (>=18; uses global fetch). Sends the prompts from
// tools/acceptance_cases.json to an OpenAI-compatible /v1/chat/completions
// endpoint ONE AT A TIME (strictly sequential), with stream:true, and counts
// streamed token pieces client-side the same way tools/m400.mjs does:
//
//   piece = delta.content || delta.reasoning_content
//   tokens = number of non-empty pieces (reasoning_content counts)
//   tok_s  = (tokens - 1) / (t_last_token - t_first_token)
//
// i.e. the rate is decode-only, measured between the first and the last
// streamed piece; wall_s includes prefill/TTFT. This is a chunk count, not a
// server tokenizer count. Keeping the m400 convention makes the two numbers
// directly comparable.
//
// Usage:
//   node tools/acceptance.mjs [--port 8083] [--out file.json] [--repeat 1]
//        [--max-tokens 400] [--cases path] [--host 127.0.0.1]
//        [--temperature 0.4] [--timeout-ms 180000] [--warmup-rounds 1]
//        [--reasoning-effort low] [--engine-log path] [--label name]
//
// Warm-up: by default one full unrecorded pass over all case prompts runs
// first; those requests are NOT in runs[] (only summarized in meta.warmup).
// Use --warmup-rounds 0 to disable.
//
// Validity: client-side `ok` means HTTP 2xx, the stream was consumed without
// error, and at least one token piece arrived. finish_reason:"length" (hit
// max_tokens) is a normal, valid speed sample. With --engine-log <file>, new
// log lines produced during each timed run are also scanned for engine-side
// trouble ("rejected <n>", "invalid", "overcommit", "remap", "OOM", "error",
// "warn", "fallback", ...). Matching runs get valid:false + invalid_reasons[]
// and are excluded from all rate medians. Without --engine-log there is no
// engine-side rejected counter; validity is client-side only.
//
// Exit code: 0 = every run valid, 1 = at least one run errored or invalid,
// 2 = bad CLI / cases file. The JSON (and summary) is written either way.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { openSync, readSync, closeSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { userInfo } from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SCRIPT_REL = 'tools/acceptance.mjs';
const LOG_SETTLE_MS = 300; // wait for the engine to finish writing its per-request log line

const KNOWN_FLAGS = new Set([
  'port', 'host', 'out', 'repeat', 'max-tokens', 'cases', 'temperature', 'timeout-ms',
  'warmup-rounds', 'warmup', 'reasoning-effort', 'engine-log', 'label', 'help',
]);

function helpText() {
  return [
    'Usage: node tools/acceptance.mjs [options]',
    '',
    'Sequential, streaming acceptance benchmark for an OpenAI-compatible endpoint.',
    'tok/s = (tokens-1)/(t_last-t_first), tokens counted from delta.content || delta.reasoning_content',
    '(same convention as tools/m400.mjs).',
    '',
    'Options:',
    '  --port <n>            engine port (default 8083)',
    '  --host <host>         engine host (default 127.0.0.1)',
    '  --out <file>          JSON output path (default acceptance-<label>.json)',
    '  --cases <file>        case list JSON (default tools/acceptance_cases.json)',
    '  --repeat <n>          timed passes over the whole case list (default 1)',
    '  --max-tokens <n>      max_tokens per request (default 400)',
    '  --temperature <x>     sampling temperature (default 0.4)',
    '  --reasoning-effort <v> add reasoning_effort=<v> to every request body (default: omit the field)',
    '  --timeout-ms <n>      per-request timeout, recorded as error (default 180000)',
    '  --warmup-rounds <n>   full unrecorded warm-up passes over all cases (default 1; 0 disables)',
    '  --warmup <n>          alias for --warmup-rounds',
    '  --engine-log <file>   optional engine log; lines appended during a timed run are scanned for',
    '                        rejected>0 / invalid / overcommit / remap / OOM / error / warning / fallback;',
    '                        matching runs become valid=false and are excluded from rate stats',
    '  --label <name>        label stored in meta (default: out basename, else port<n>)',
    '  --help                show this help',
    '',
    'Order: for repeat in 1..R: for case in file order (one request in flight at a time).',
    'Exit code: 0 all runs valid, 1 some run errored/invalid, 2 bad usage.',
  ].join('\n');
}

function die(msg) {
  console.error('acceptance: ' + msg);
  process.exit(2);
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) die(`unexpected argument: ${a}`);
    const eq = a.indexOf('=');
    let k, v;
    if (eq > 0) { k = a.slice(2, eq); v = a.slice(eq + 1); }
    else {
      k = a.slice(2);
      const n = argv[i + 1];
      if (n !== undefined && !n.startsWith('--')) { v = n; i++; } else v = true;
    }
    o[k] = v;
  }
  return o;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (x, d = 2) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const A = parseArgs(process.argv.slice(2));
if (A.help !== undefined) { console.log(helpText()); process.exit(0); }
for (const k of Object.keys(A)) {
  if (!KNOWN_FLAGS.has(k)) die(`unknown option --${k}\n\n${helpText()}`);
}
for (const k of Object.keys(A)) {
  if (k !== 'help' && A[k] === true && k !== 'engine-log') die(`--${k} needs a value`);
}
if (A['engine-log'] === true) die('--engine-log needs a path');

const numArg = (k, dflt) => {
  if (A[k] === undefined) return dflt;
  const n = Number(A[k]);
  if (!Number.isFinite(n)) die(`--${k} must be a finite number, got ${JSON.stringify(A[k])}`);
  return n;
};
const intArg = (k, dflt, min) => {
  const n = numArg(k, dflt);
  if (!Number.isInteger(n) || n < min) die(`--${k} must be an integer >= ${min}, got ${JSON.stringify(A[k])}`);
  return n;
};

const PORT = intArg('port', 8083, 1);
const HOST = A.host !== undefined ? String(A.host) : '127.0.0.1';
const BASE = 'http://' + HOST + ':' + PORT;
const ENDPOINT = '/v1/chat/completions';
const URL_ = BASE + ENDPOINT;
const REPEAT = intArg('repeat', 1, 1);
const MAX_TOKENS = intArg('max-tokens', 400, 1);
const TEMPERATURE = numArg('temperature', 0.4);
if (TEMPERATURE < 0) die('--temperature must be >= 0');
const REASONING_EFFORT = A['reasoning-effort'] !== undefined ? String(A['reasoning-effort']).trim() : null;
if (A['reasoning-effort'] !== undefined && !REASONING_EFFORT) die('--reasoning-effort needs a non-empty value');
const TIMEOUT_MS = intArg('timeout-ms', 180000, 100);
let WARMUP_ROUNDS;
if (A['warmup-rounds'] !== undefined) WARMUP_ROUNDS = intArg('warmup-rounds', 1, 0);
else if (A.warmup !== undefined) WARMUP_ROUNDS = intArg('warmup', 1, 0);
else WARMUP_ROUNDS = 1;

const CASES_PATH = path.resolve(process.cwd(), String(A.cases ?? path.join(HERE, 'acceptance_cases.json')));
const LABEL = A.label !== undefined
  ? String(A.label)
  : (A.out !== undefined ? path.basename(String(A.out)).replace(/\.json$/i, '') : 'port' + PORT);
const OUT_PATH = path.resolve(process.cwd(), String(A.out ?? ('acceptance-' + LABEL + '.json')));
const ENGINE_LOG = A['engine-log'] !== undefined ? path.resolve(process.cwd(), String(A['engine-log'])) : null;

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------
let parsedCases;
try {
  parsedCases = JSON.parse(await readFile(CASES_PATH, 'utf8'));
} catch (e) {
  die(`cannot read cases file ${CASES_PATH}: ${e?.message || e}`);
}
const cases = Array.isArray(parsedCases)
  ? parsedCases
  : (parsedCases && Array.isArray(parsedCases.cases) ? parsedCases.cases : null);
if (!Array.isArray(cases) || cases.length === 0) die(`cases file must be a non-empty array or {cases:[...]}: ${CASES_PATH}`);
const seenIds = new Set();
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  if (!c || typeof c !== 'object' || Array.isArray(c)) die(`case #${i + 1} is not an object`);
  if (typeof c.id !== 'string' || !c.id.trim()) die(`case #${i + 1} has no non-empty string id`);
  if (seenIds.has(c.id)) die(`duplicate case id: ${c.id}`);
  seenIds.add(c.id);
  if (typeof c.category !== 'string' || !c.category.trim()) die(`case ${c.id} has no non-empty string category`);
  if (typeof c.prompt !== 'string' || !c.prompt.trim()) die(`case ${c.id} has no non-empty string prompt`);
}
const categories = [...new Set(cases.map((c) => c.category))];
for (const cat of categories) {
  const count = cases.filter((c) => c.category === cat).length;
  if (count < 2) console.error(`acceptance: warning: category "${cat}" has only ${count} case(s) (>=2 recommended)`);
}

// ---------------------------------------------------------------------------
// Engine log scanner (optional)
// ---------------------------------------------------------------------------
// Lines that mean this sample's output may be invalid / the engine fell back
// or complained. `rejected 0` / `rejected=0` intentionally do NOT match.
const LOG_PATTERNS = [
  { name: 'rejected>0', re: /\brejected\b\s*[=:]?\s*[1-9]\d*/i },
  { name: 'invalid', re: /\binvalid\b/i },
  { name: 'overcommit', re: /overcommit/i },
  { name: 'remap', re: /\bremap\b/i },
  { name: 'oom', re: /\boom\b|out of memory|pruned_unembed_oom/i },
  { name: 'error', re: /\berror\b|\bfatal\b/i },
  { name: 'warning', re: /\bwarn(?:ing)?\b/i },
  { name: 'fallback', re: /\bfallback\b|\bfalling back\b/i },
];

function makeLogScanner(logPath) {
  if (!logPath) return null;
  const state = {
    path: logPath,
    available: false,
    start_offset: null,
    warmup_drained_bytes: null,
    scan_offset: null,
    scanned_bytes: 0,
    scanned_lines: 0,
    serve_report_lines: 0,
    suspicious_lines: 0,
    settle_ms: LOG_SETTLE_MS,
    patterns: LOG_PATTERNS.map((p) => p.name),
    error: null,
  };
  try {
    const st = statSync(logPath);
    if (!st.isFile()) throw new Error('not a regular file');
    state.available = true;
    state.start_offset = st.size;
    state.scan_offset = st.size;
  } catch (e) {
    state.error = String(e?.message || e);
  }
  let carry = '';
  return {
    state,
    // Forget everything logged so far (warm-up lines, load lines) and start scanning from here.
    rebase() {
      if (!state.available) return;
      try {
        const st = statSync(logPath);
        state.warmup_drained_bytes = Math.max(0, st.size - state.scan_offset);
        state.scan_offset = st.size;
        carry = '';
      } catch (e) { state.error = String(e?.message || e); }
    },
    // Read only bytes appended since the last call; return suspicious complete lines.
    readNew() {
      if (!state.available) return { lines: 0, suspicious: [] };
      try {
        const st = statSync(logPath);
        if (st.size < state.scan_offset) { state.scan_offset = 0; carry = ''; } // truncated / rotated
        const len = st.size - state.scan_offset;
        if (len <= 0) return { lines: 0, suspicious: [] };
        const fd = openSync(logPath, 'r');
        const buf = Buffer.alloc(len);
        let got = 0;
        try {
          while (got < len) {
            const n = readSync(fd, buf, got, len - got, state.scan_offset + got);
            if (n <= 0) break;
            got += n;
          }
        } finally { closeSync(fd); }
        state.scan_offset += got;
        state.scanned_bytes += got;
        const text = carry + buf.subarray(0, got).toString('utf8');
        const parts = text.split(/\r?\n/);
        carry = parts.pop() ?? '';
        const lines = parts.map((l) => l.replace(/\r$/, '')).filter((l) => l.trim().length);
        state.scanned_lines += lines.length;
        const suspicious = [];
        for (const l of lines) {
          if (/strata serve: prompt/.test(l)) state.serve_report_lines++;
          for (const p of LOG_PATTERNS) {
            if (p.re.test(l)) {
              suspicious.push({ pattern: p.name, line: l.trim().slice(0, 500) });
              state.suspicious_lines++;
            }
          }
        }
        return { lines: lines.length, suspicious };
      } catch (e) {
        state.error = String(e?.message || e);
        return { lines: 0, suspicious: [] };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
async function healthCheck() {
  const t = Date.now();
  try {
    const r = await fetch(BASE + '/health', { signal: AbortSignal.timeout(8000) });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* non-JSON health */ }
    return { ok: r.ok, status: r.status, ms: Date.now() - t, body: body ?? { text: text.slice(0, 500) }, error: null };
  } catch (e) {
    return { ok: false, status: null, ms: Date.now() - t, body: null, error: String(e?.message || e) };
  }
}

// One request, fully consumed. Never throws: every failure becomes `error`.
async function streamOnce(prompt, { maxTokens, temperature, timeoutMs, reasoningEffort }) {
  const t0 = Date.now();
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs);
  let tokens = 0, contentChunks = 0, reasoningChunks = 0, tFirst = 0, tLast = 0;
  let finishReason = null, usage = null, parseErrors = 0, sawDone = false;
  let firstError = null, httpStatus = null, wall = 0;

  try {
    const res = await fetch(URL_, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // m400's request fields (no model, no stream_options), plus reasoning_effort only when requested.
      body: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        max_tokens: maxTokens,
        temperature,
        ...(reasoningEffort != null ? { reasoning_effort: reasoningEffort } : {}),
        stream: true,
      }),
      signal: ac.signal,
    });
    httpStatus = res.status;
    if (!res.ok) {
      let bodyText = '';
      try { bodyText = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 600); } catch { /* ignore */ }
      firstError = `HTTP ${res.status}${bodyText ? ': ' + bodyText : ''}`;
    } else if (!res.body) {
      firstError = 'HTTP response has no body stream';
    } else {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      const handleLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const d = line.slice(5).trim();
        if (d === '[DONE]') { sawDone = true; return; }
        if (!d) return;
        let o;
        try { o = JSON.parse(d); } catch { parseErrors++; return; }
        if (o && o.usage) usage = o.usage;
        const ch = o && o.choices && o.choices[0];
        if (!ch) return;
        if (ch.finish_reason) finishReason = ch.finish_reason;
        const delta = ch.delta;
        if (!delta) return;
        const c = delta.content || '';
        const rc = delta.reasoning_content || '';
        if (c) contentChunks++;
        if (rc) reasoningChunks++;
        // m400 convention: one count per non-empty delta chunk; content wins if both are present.
        const piece = c || rc || '';
        if (piece) {
          const now = Date.now();
          if (!tokens) tFirst = now;
          tokens++;
          tLast = now;
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const rawLine = buf.slice(0, i);
          buf = buf.slice(i + 1);
          handleLine(rawLine);
        }
      }
      buf += dec.decode();
      if (buf.trim()) for (const l of buf.split('\n')) handleLine(l);
    }
  } catch (err) {
    firstError = timedOut
      ? `timeout after ${timeoutMs} ms`
      : `network: ${(err && err.name && err.name !== 'Error') ? err.name + ': ' : ''}${err?.message || String(err)}`;
  } finally {
    clearTimeout(timer);
    wall = (Date.now() - t0) / 1000;
  }

  let tokS = null, rateMethod = null;
  if (tokens >= 2 && tLast > tFirst) {
    tokS = round((tokens - 1) / ((tLast - tFirst) / 1000), 2);
    rateMethod = 'inter-token';
  } else if (tokens >= 1 && wall > 0) {
    // Fallback only when there is no usable first->last token span (n<2 / same-ms).
    tokS = round(tokens / wall, 2);
    rateMethod = 'wall-fallback';
  }
  if (!firstError && tokens === 0) firstError = 'stream ended without any token delta (content or reasoning_content)';
  const ok = !firstError && tokens >= 1;

  return {
    at: new Date(t0).toISOString(),
    tokens,
    tok_s: tokS,
    rate_method: rateMethod,
    wall_s: round(wall, 3),
    ttft_s: tFirst ? round((tFirst - t0) / 1000, 3) : null,
    decode_s: (tokens >= 2 && tLast > tFirst) ? round((tLast - tFirst) / 1000, 3) : null,
    finish_reason: finishReason,
    ok,
    error: firstError,
    http_status: httpStatus,
    has_content: contentChunks > 0,
    has_reasoning: reasoningChunks > 0,
    content_chunks: contentChunks,
    reasoning_chunks: reasoningChunks,
    parse_errors: parseErrors,
    saw_done: sawDone,
    ...(usage ? { usage } : {}),
  };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const T_START = Date.now();
const STARTED_AT = new Date(T_START).toISOString();
console.log(`acceptance benchmark: ${cases.length} cases × repeat ${REPEAT}, max_tokens ${MAX_TOKENS}, temperature ${TEMPERATURE}${REASONING_EFFORT != null ? ', reasoning_effort ' + REASONING_EFFORT : ''}, sequential`);
console.log(`target: ${URL_}  label: ${LABEL}`);

const hc = await healthCheck();
const model = hc.body && typeof hc.body === 'object' ? (hc.body.model ?? null) : null;
if (!hc.ok) console.error(`acceptance: warning: /health check failed (${hc.error || 'HTTP ' + hc.status}); continuing`);
else if (hc.body && hc.body.loaded === false) console.error('acceptance: warning: /health says loaded=false');
console.log(`health: ${hc.ok ? 'ok' : 'FAILED'}${model ? '  model: ' + model : ''}`);

// Construct the log scanner now so start_offset is the pre-warm-up size.
// Scanning of timed runs only starts after the warm-up drain below.
const scanner = makeLogScanner(ENGINE_LOG);
if (scanner && !scanner.state.available) {
  console.error(`acceptance: warning: cannot read engine log ${ENGINE_LOG} (${scanner.state.error}); validity is client-side only`);
}

// --- unrecorded warm-up: full passes over all case prompts -----------------
const warmupRuns = [];
if (WARMUP_ROUNDS > 0) {
  console.log(`warmup: ${WARMUP_ROUNDS} full unrecorded round(s) × ${cases.length} case prompts (same max_tokens/temperature)`);
  for (let w = 1; w <= WARMUP_ROUNDS; w++) {
    for (const c of cases) {
      const r = await streamOnce(c.prompt, { maxTokens: MAX_TOKENS, temperature: TEMPERATURE, timeoutMs: TIMEOUT_MS, reasoningEffort: REASONING_EFFORT });
      warmupRuns.push({ round: w, id: c.id, category: c.category, tokens: r.tokens, tok_s: r.tok_s, wall_s: r.wall_s, finish_reason: r.finish_reason, ok: r.ok, error: r.error });
      console.log(`  warmup ${w}/${WARMUP_ROUNDS} ${c.id.padEnd(32)} tokens=${String(r.tokens).padStart(3)} tok/s=${r.tok_s == null ? 'n/a' : r.tok_s.toFixed(2)} wall=${r.wall_s.toFixed(3)}s${r.error ? '  ERROR: ' + String(r.error).slice(0, 160) : ''}`);
    }
  }
}

// --- optional engine log scan starts AFTER warm-up -------------------------
if (scanner && scanner.state.available) {
  await sleep(500); // let warm-up lines flush before forgetting them
  scanner.rebase();
  console.log(`engine log scan: ${ENGINE_LOG} (scanning bytes appended during timed runs)`);
}

// --- timed runs -------------------------------------------------------------
const runs = [];
const totalPlanned = REPEAT * cases.length;
let idx = 0;
for (let rep = 1; rep <= REPEAT; rep++) {
  for (const c of cases) {
    idx++;
    const r = await streamOnce(c.prompt, { maxTokens: MAX_TOKENS, temperature: TEMPERATURE, timeoutMs: TIMEOUT_MS, reasoningEffort: REASONING_EFFORT });
    let suspicious = [];
    if (scanner && scanner.state.available) {
      await sleep(LOG_SETTLE_MS);
      suspicious = scanner.readNew().suspicious;
    }
    const invalidReasons = suspicious.map((s) => `engine log [${s.pattern}]: ${s.line}`);
    const run = {
      id: c.id,
      category: c.category,
      repeat: rep,
      at: r.at,
      prompt_chars: c.prompt.length,
      tokens: r.tokens,
      tok_s: r.tok_s,
      rate_method: r.rate_method,
      wall_s: r.wall_s,
      ttft_s: r.ttft_s,
      decode_s: r.decode_s,
      finish_reason: r.finish_reason,
      ok: r.ok,
      valid: r.ok && invalidReasons.length === 0,
      error: r.error,
      invalid_reasons: invalidReasons,
      http_status: r.http_status,
      has_content: r.has_content,
      has_reasoning: r.has_reasoning,
      content_chunks: r.content_chunks,
      reasoning_chunks: r.reasoning_chunks,
      parse_errors: r.parse_errors,
      saw_done: r.saw_done,
      ...(r.usage ? { usage: r.usage } : {}),
    };
    runs.push(run);
    let line = `[${String(idx).padStart(String(totalPlanned).length)}/${totalPlanned}] ${run.id.padEnd(32)} tokens=${String(run.tokens).padStart(3)} tok/s=${(run.tok_s == null ? 'n/a' : run.tok_s.toFixed(2)).padStart(7)} wall=${run.wall_s.toFixed(3)}s ttft=${run.ttft_s == null ? 'n/a' : run.ttft_s.toFixed(3)}s finish=${run.finish_reason ?? '-'}`;
    if (run.error) line += `  ERROR: ${String(run.error).slice(0, 200)}`;
    else if (!run.valid) line += `  INVALID: ${run.invalid_reasons.join(' | ').slice(0, 200)}`;
    console.log(line);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
function summarize(group) {
  const used = group.filter((r) => r.ok && r.valid && Number.isFinite(r.tok_s));
  const rates = used.map((r) => r.tok_s);
  const finish = {};
  for (const r of group) { const k = r.finish_reason ?? 'none'; finish[k] = (finish[k] || 0) + 1; }
  return {
    n: group.length,
    ok: group.filter((r) => r.ok).length,
    errors: group.filter((r) => r.error).length,
    invalid: group.filter((r) => r.ok && !r.valid).length,
    used: used.length,
    median: round(median(rates), 2),
    min: rates.length ? Math.min(...rates) : null,
    max: rates.length ? Math.max(...rates) : null,
    mean: rates.length ? round(rates.reduce((a, b) => a + b, 0) / rates.length, 2) : null,
    median_wall_s: round(median(used.map((r) => r.wall_s)), 3),
    median_tokens: round(median(used.map((r) => r.tokens)), 1),
    total_wall_s: round(group.reduce((a, r) => a + (r.wall_s || 0), 0), 3),
    finish_reasons: finish,
  };
}

const perCategory = {};
for (const cat of categories) {
  const cr = runs.filter((r) => r.category === cat);
  const s = summarize(cr);
  perCategory[cat] = {
    n: s.n, ok: s.ok, errors: s.errors, invalid: s.invalid, used: s.used,
    median: s.median, min: s.min, max: s.max, mean: s.mean,
    tok_per_s: cr.filter((r) => r.ok && r.valid && Number.isFinite(r.tok_s)).map((r) => r.tok_s),
    median_wall_s: s.median_wall_s, median_tokens: s.median_tokens, total_wall_s: s.total_wall_s,
    finish_reasons: s.finish_reasons,
  };
}

const perCase = {};
for (const c of cases) {
  const cr = runs.filter((r) => r.id === c.id);
  const s = summarize(cr);
  perCase[c.id] = {
    category: c.category, n: s.n, ok: s.ok, errors: s.errors, invalid: s.invalid, used: s.used,
    median: s.median, min: s.min, max: s.max, mean: s.mean,
    tokens: cr.map((r) => r.tokens), tok_s: cr.map((r) => r.tok_s), wall_s: cr.map((r) => r.wall_s),
    finish_reasons: s.finish_reasons,
  };
}

const overall = summarize(runs);
const ranked = categories.filter((cat) => perCategory[cat].median != null)
  .sort((a, b) => perCategory[a].median - perCategory[b].median);
const worstCategory = ranked.length ? ranked[0] : null;
const fastestCategory = ranked.length ? ranked[ranked.length - 1] : null;
const spread = ranked.length ? {
  fastest_median: perCategory[fastestCategory].median,
  slowest_median: perCategory[worstCategory].median,
  ratio: round(perCategory[fastestCategory].median / perCategory[worstCategory].median, 2),
  delta_tok_s: round(perCategory[fastestCategory].median - perCategory[worstCategory].median, 2),
} : null;

const excludedRuns = runs.filter((r) => !r.valid).map((r) => ({
  id: r.id, repeat: r.repeat,
  reasons: r.error ? ['error: ' + r.error, ...r.invalid_reasons] : r.invalid_reasons,
}));
const invalidReasons = excludedRuns.flatMap((e) => (e.reasons.length ? e.reasons : ['invalid']).map((x) => `${e.id}#${e.repeat}: ${x}`));

const summary = {
  n: overall.n, ok: overall.ok, errors: overall.errors, invalid: overall.invalid, used: overall.used,
  valid: runs.length > 0 && runs.every((r) => r.valid),
  median: overall.median, min: overall.min, max: overall.max, mean: overall.mean,
  per_category: perCategory,
  per_case: perCase,
  overall,
  worst_category: worstCategory,
  fastest_category: fastestCategory,
  spread,
  excluded_runs: excludedRuns,
  invalid_reasons: invalidReasons,
};

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------
function gitInfo() {
  try {
    const commit = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    let branch = null, dirty = null;
    try { branch = execFileSync('git', ['-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* ignore */ }
    try { dirty = execFileSync('git', ['-C', ROOT, 'status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().length > 0; } catch { /* ignore */ }
    return { commit, branch, dirty };
  } catch { return null; }
}
const git = gitInfo();

const warmOk = warmupRuns.filter((r) => r.ok).length;
const warmTotal = round(warmupRuns.reduce((a, r) => a + (r.wall_s || 0), 0), 3);
const T_END = Date.now();
const osUser = (() => { try { return userInfo().username; } catch { return null; } })();
void osUser; // not stored: keep machine/user names out of the data file

const meta = {
  benchmark: 'acceptance',
  schema: 1,
  label: LABEL,
  started_at: STARTED_AT,
  ended_at: new Date(T_END).toISOString(),
  at: new Date(T_END).toISOString(),
  timezone_offset_min: new Date(T_START).getTimezoneOffset(),
  timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; } })(),
  total_runtime_s: round((T_END - T_START) / 1000, 2),
  argv: process.argv.slice(2),
  command: `node ${SCRIPT_REL} ${process.argv.slice(2).join(' ')}`.trim(),
  node: process.version,
  platform: process.platform,
  host: HOST, port: PORT, base: BASE, endpoint: ENDPOINT, url: URL_,
  model,
  health: hc.body,
  health_check: { ok: hc.ok, status: hc.status, ms: hc.ms, error: hc.error },
  cases_file: CASES_PATH,
  cases_file_rel: path.relative(ROOT, CASES_PATH).replace(/\\/g, '/'),
  cases_count: cases.length,
  categories,
  category_counts: Object.fromEntries(categories.map((cat) => [cat, cases.filter((c) => c.category === cat).length])),
  repeat: REPEAT,
  max_tokens: MAX_TOKENS,
  temperature: TEMPERATURE,
  reasoning_effort: REASONING_EFFORT,
  reasoning_effort_sent: REASONING_EFFORT !== null,
  timeout_ms: TIMEOUT_MS,
  stream: true,
  request_body_fields: ['messages', 'max_tokens', 'temperature', ...(REASONING_EFFORT !== null ? ['reasoning_effort'] : []), 'stream'],
  model_field_sent: false,
  concurrency: 1,
  order: 'for rep in 1..repeat: for case in cases file order; one request fully consumed before the next starts',
  warming: 'one unrecorded full pass over all case prompts happens before runs[] unless --warmup-rounds 0; meta.warmup.runs holds it',
  token_count: 'one count per non-empty SSE delta chunk, piece = delta.content || delta.reasoning_content (tools/m400.mjs convention); includes reasoning tokens; chunk count, not server tokenizer count',
  tok_s_formula: '(tokens - 1) / (t_last_token - t_first_token) seconds; tokens == 1 falls back to tokens / wall_s (rate_method "wall-fallback"); tokens == 0 -> null',
  wall_s_definition: 'request start -> response stream fully consumed (includes prefill/TTFT)',
  ttft_s_definition: 'request start -> first non-empty token delta',
  decode_s_definition: 'first token delta -> last token delta',
  units: {
    median: 'tok/s', min: 'tok/s', max: 'tok/s', mean: 'tok/s',
    median_wall_s: 's', median_tokens: 'tokens', total_wall_s: 's', ttft_s: 's', decode_s: 's',
  },
  median_rule: 'median of per-run tok_s over valid runs (even count: mean of the two middle values)',
  warmup: {
    enabled: WARMUP_ROUNDS > 0,
    recorded: false,
    rounds: WARMUP_ROUNDS,
    kind: 'full pass over all case prompts (same max_tokens/temperature), discarded from runs[]',
    max_tokens: MAX_TOKENS,
    reasoning_effort: REASONING_EFFORT,
    prompt_source: 'same case prompts, file order',
    n: warmupRuns.length,
    ok: warmOk,
    errors: warmupRuns.length - warmOk,
    total_wall_s: warmTotal,
    median: round(median(warmupRuns.filter((r) => r.ok && Number.isFinite(r.tok_s)).map((r) => r.tok_s)), 2),
    runs: warmupRuns,
  },
  engine_log: scanner ? scanner.state : null,
  validity: {
    scope: scanner && scanner.state.available ? 'client-side + engine-log text scan' : 'client-side only (no engine log scanned)',
    client_side: 'ok = HTTP 2xx, stream consumed without error, tokens >= 1; valid = ok and no invalid_reasons; finish_reason "length" is a normal capped sample',
    excluded: 'runs with ok=false or valid=false are listed in summary.excluded_runs and are excluded from all median/min/max/mean stats',
    engine_log_scan: scanner && scanner.state.available ? {
      path: ENGINE_LOG,
      window: 'bytes appended after the warm-up drain; scanned after each timed run',
      settle_ms: LOG_SETTLE_MS,
      patterns: LOG_PATTERNS.map((p) => ({ name: p.name, regex: p.re.source })),
    } : null,
    note: 'The runner never reads engine-side rejected counters except via the optional --engine-log text scan; without it, engine rejections are not detected.',
  },
  git,
  git_commit: git ? git.commit : null,
  git_branch: git ? git.branch : null,
  git_dirty: git ? git.dirty : null,
};

const payload = { meta, runs, summary };

// ---------------------------------------------------------------------------
// Write + print
// ---------------------------------------------------------------------------
try {
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
} catch (e) {
  die(`cannot write ${OUT_PATH}: ${e?.message || e}`);
}

console.log('');
console.log('tok/s summary over valid runs:');
const nameW = Math.max(9, ...categories.map((c) => c.length), 'overall'.length) + 2;
console.log(`${'category'.padEnd(nameW)}${'runs'.padStart(5)}${'used'.padStart(6)}${'err'.padStart(5)}${'invalid'.padStart(9)}${'median'.padStart(9)}${'min'.padStart(9)}${'max'.padStart(9)}${'mean'.padStart(9)}${'wall_s'.padStart(9)}`);
const fmt = (v) => (v == null ? 'n/a' : Number(v).toFixed(2));
for (const cat of categories) {
  const s = perCategory[cat];
  console.log(`${cat.padEnd(nameW)}${String(s.n).padStart(5)}${String(s.used).padStart(6)}${String(s.errors).padStart(5)}${String(s.invalid).padStart(9)}${fmt(s.median).padStart(9)}${fmt(s.min).padStart(9)}${fmt(s.max).padStart(9)}${fmt(s.mean).padStart(9)}${(s.median_wall_s == null ? 'n/a' : s.median_wall_s.toFixed(2)).padStart(9)}`);
}
console.log(`${'overall'.padEnd(nameW)}${String(overall.n).padStart(5)}${String(overall.used).padStart(6)}${String(overall.errors).padStart(5)}${String(overall.invalid).padStart(9)}${fmt(overall.median).padStart(9)}${fmt(overall.min).padStart(9)}${fmt(overall.max).padStart(9)}${fmt(overall.mean).padStart(9)}${(overall.median_wall_s == null ? 'n/a' : overall.median_wall_s.toFixed(2)).padStart(9)}`);
console.log('');
console.log(`worst category (lowest median): ${worstCategory ?? 'n/a'}${worstCategory ? ' @ ' + fmt(perCategory[worstCategory].median) + ' tok/s' : ''}`);
console.log(`fastest category: ${fastestCategory ?? 'n/a'}${fastestCategory ? ' @ ' + fmt(perCategory[fastestCategory].median) + ' tok/s' : ''}`);
if (spread) console.log(`spread: fastest/slowest = ${spread.ratio}× (${spread.delta_tok_s} tok/s)`);
if (scanner) console.log(`engine log: ${scanner.state.available ? `${scanner.state.scanned_lines} lines / ${scanner.state.scanned_bytes} bytes scanned, ${scanner.state.serve_report_lines} serve reports, ${scanner.state.suspicious_lines} suspicious` : 'unavailable (' + scanner.state.error + ')'}`);
console.log(`warmup: ${warmupRuns.length} request(s), ${warmOk} ok${warmupRuns.length - warmOk ? ', ' + (warmupRuns.length - warmOk) + ' failed' : ''}, not recorded`);
console.log(`suite valid: ${summary.valid}${invalidReasons.length ? '  (' + invalidReasons.length + ' issue(s): ' + invalidReasons.slice(0, 3).join(' | ').slice(0, 400) + ')' : ''}`);
console.log(`wrote ${OUT_PATH}`);
console.log(`total runtime: ${meta.total_runtime_s} s`);

process.exitCode = summary.valid ? 0 : 1;
