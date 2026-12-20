#!/usr/bin/env node
// prefill_bench.mjs — prompt prefill / TTFT benchmark for PolyStrata (OpenAI-compatible)
//
// 目标：在 1K / 4K / 16K token 的文档里埋一个 passkey，测
//   客户端 TTFT（请求发出 → 首个 delta 内容 token）= ttft_ms
//   prefill_tok_s（优先用 native 日志的 `read in X ms`，否则用 read_tokens / TTFT）
//   decode_tok_s（优先用日志的 generated in，否则用流式时间戳）
// 每条 prompt 唯一（runId+seq），避免 prompt cache 复用；同时报告 cached_tokens。
// 输出 JSON: rows[{prompt_tokens, ttft_ms, prefill_tok_s, decode_tok_s, ...}] + summary.by_tier。
//
// 用法：
//   node tools/prefill_bench.mjs --port 8083 --label baseline --repeat 2 \
//        --tiers 1024,4096,16384 --log D:\HarnessWork\kvmem\native-8083.log \
//        --out docs/data/prefill-baseline-8083.json
//   node tools/prefill_bench.mjs --base http://127.0.0.1:8090 --no-preflight --no-needle
//   node tools/prefill_bench.mjs --dry-run
//
// 注意：
//   * 只在服务端空闲时测（单槽 8083）。别的请求插进来会污染 TTFT/prefill。
//   * 流式响应本身在 8083 不带 timings；usage 在最后一个 chunk（stream_options.include_usage）。
//   * 日志的 prompt N tokens = R reused + P read in X ms (Y tok/s) 是服务端读 token 的精确口径，
//     Y = P / X；本脚本优先用它作为 prefill_tok_s。
//   * --log 可选；不给就用 read_tokens / TTFT 估算（含 HTTP+模板开销，对 1K 档偏低）。
//   * 默认 --thinking off（避免思考 token 拉长 decode；TTFT 不受影响）。
//   * 超时默认 0（不超时）；用 node:http 而不是 fetch，避开 undici 的 300s headersTimeout。
//   * 8090 Niko Strata 的 OpenAI 服务若没有 /health 或字段不同：--no-preflight。

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

const HAS_PERF = typeof performance !== 'undefined';
const nowMs = () => (HAS_PERF ? performance.now() : Date.now());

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
      if (n !== undefined && !n.startsWith('--')) { o[k] = n; i++; } else o[k] = true;
    }
  }
  return o;
}
const A = parseArgs(process.argv.slice(2));
const PORT = Number(A.port || 8083);
const BASE = String(A.base || ('http://127.0.0.1:' + PORT)).replace(/\/+$/, '');
const ENDPOINT = String(A.endpoint || '/v1/chat/completions');
const URL_ = BASE + ENDPOINT;
const LABEL = String(A.label || ('port' + PORT));
const OUT = String(A.out || ('prefill-' + LABEL + '.json'));
const TIERS = String(A.tiers || '1024,4096,16384').split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
const REPEAT = Math.max(1, Number(A.repeat || 3));
const WARMUP = Math.max(0, Number(A.warmup ?? 1));
const MAX_TOKENS = Number(A['max-tokens'] || 12);
const LOG = A.log ? String(A.log) : '';
const NEEDLE = !(A['no-needle'] === true || A['no-needle'] === '1');
const SEED = Number(A.seed || 20261220);
const TIMEOUT_MS = Number(A.timeout || 0);
const THINK = ['1', 'true', 'on'].includes(String(A.thinking ?? 'off').toLowerCase());
const MODE = String(A.mode || 'stream').toLowerCase();
const USE_TEMPLATE_KWARGS = !(A['no-template-kwargs'] === true || A['no-template-kwargs'] === '1');
const USE_STREAM_OPTIONS = !(A['no-stream-options'] === true || A['no-stream-options'] === '1');
const DRY = A['dry-run'] === true;
const TOK_PER_WORD = Number(A['tok-per-word'] || 1.32);
const LOG_WAIT_MS = Number(A['log-wait-ms'] || 1800);
const MAX_TRIES = 4;
const TARGET = 1000;

if (!TIERS.length) { console.error('no tiers'); process.exit(2); }
if (DRY) {
  console.log('prefill_bench dry-run: url=' + URL_ + ' tiers=' + TIERS.join(',') + ' repeat=' + REPEAT +
    ' max_tokens=' + MAX_TOKENS + ' needle=' + NEEDLE + ' mode=' + MODE + ' log=' + (LOG || '-'));
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (arr) => {
  const a = arr.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const r1 = (x, n = 2) => (x == null || !Number.isFinite(x) ? null : Number(x.toFixed(n)));
const mean = (arr) => { const a = arr.filter((x) => typeof x === 'number' && Number.isFinite(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };

// ---------------------------------------------------------------------------
// Tiny deterministic PRNG + prompt builder
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const NOUNS = ['harbor', 'ledger', 'signal', 'meadow', 'archive', 'lantern', 'compass', 'orchard', 'canyon', 'beacon', 'market', 'garden', 'valley', 'bridge', 'station', 'window', 'island', 'forest', 'river', 'tunnel', 'tower', 'cabin', 'desert', 'corridor', 'warehouse', 'registry', 'package', 'folder', 'drawer', 'bottle', 'carpet', 'pillow', 'kettle', 'blanket', 'curtain', 'cabinet', 'ceiling', 'doorway', 'shelf', 'ticket', 'label', 'envelope', 'notebook', 'calendar', 'clock', 'harbor', 'observatory'];
const ADJS = ['quiet', 'narrow', 'distant', 'wooden', 'silver', 'hidden', 'ancient', 'steady', 'broken', 'frozen', 'gentle', 'modern', 'empty', 'bright', 'ordinary', 'sudden', 'modest', 'private', 'formal', 'silent', 'crowded', 'northern', 'southern', 'eastern', 'western', 'wooden', 'painted', 'folded', 'warm', 'dusty'];
const VERBS = ['recorded', 'observed', 'described', 'checked', 'copied', 'carried', 'counted', 'marked', 'moved', 'reported', 'measured', 'collected', 'examined', 'followed', 'noticed', 'returned', 'compared', 'noted', 'listed', 'sorted', 'stored', 'packed', 'read', 'reviewed'];
const NOUNS2 = ['clerk', 'courier', 'keeper', 'visitor', 'archivist', 'worker', 'manager', 'guide', 'passenger', 'collector', 'assistant', 'neighbor', 'traveler', 'inspector', 'operator'];
const TIMES = ['morning', 'afternoon', 'evening', 'winter', 'spring', 'autumn', 'summer', 'midday', 'nightfall', 'noon'];
const PASS_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const RUN_ID = crypto.randomBytes(3).toString('hex').toUpperCase();
let seq = 0;

function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }

function buildPrompt(words, tag) {
  const rng = mulberry32(hashString(SEED + '|' + RUN_ID + '|' + seq + '|' + tag));
  seq++;
  const code = Array.from({ length: 8 }, () => PASS_CHARS[Math.floor(rng() * PASS_CHARS.length)]).join('');
  const sents = [];
  let produced = 0;
  let n = 0;
  while (produced < words) {
    n++;
    let s;
    const kind = Math.floor(rng() * 3);
    if (kind === 0) s = `Record ${String(n).padStart(5, '0')}: the ${pick(rng, ADJS)} ${pick(rng, NOUNS)} ${pick(rng, VERBS)} the ${pick(rng, NOUNS)} near the ${pick(rng, ADJS)} ${pick(rng, NOUNS)}.`;
    else if (kind === 1) s = `Entry ${String(n).padStart(5, '0')}: a ${pick(rng, NOUNS2)} ${pick(rng, VERBS)} the ${pick(rng, ADJS)} ${pick(rng, NOUNS)} during the ${pick(rng, TIMES)} while the ${pick(rng, NOUNS2)} ${pick(rng, VERBS)} the ${pick(rng, NOUNS)}.`;
    else s = `Line ${String(n).padStart(5, '0')}: the ${pick(rng, ADJS)} ${pick(rng, NOUNS)} and the ${pick(rng, ADJS)} ${pick(rng, NOUNS)} were ${pick(rng, VERBS)} beside a ${pick(rng, NOUNS)} in the ${pick(rng, ADJS)} ${pick(rng, NOUNS)}.`;
    sents.push(s);
    produced += s.split(/\s+/).length;
  }
  let prompt;
  if (NEEDLE) {
    const pos = Math.min(sents.length - 1, Math.max(0, Math.floor(sents.length * (0.35 + 0.3 * rng()))));
    sents.splice(pos, 0, `Register note: the hidden access code for archive reference ${RUN_ID}-${seq} is PASSKEY=${code}. Keep this access code for the final question.`);
    prompt = `Archive reference ${RUN_ID}-${seq}. Internal transcript follows.\n` + sents.join('\n') +
      `\nEnd of archive reference ${RUN_ID}-${seq}.\n\nQuestion: The document above contains a hidden access code in the form PASSKEY=XXXXXX. What is the access code? Reply with only the access code.`;
  } else {
    prompt = `Archive reference ${RUN_ID}-${seq}. Internal transcript follows.\n` + sents.join('\n') +
      `\nEnd of archive reference ${RUN_ID}-${seq}.\n\nReply with only: OK`;
  }
  const wordCount = (prompt.match(/\S+/g) || []).length;
  return { prompt, code: NEEDLE ? code : null, wordCount };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
function postStreamLike(body, { timeoutMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(URL_);
    const mod = u.protocol === 'https:' ? https : http;
    const payload = Buffer.from(JSON.stringify(body), 'utf8');
    const t0 = nowMs();
    let settled = false;
    const st = {
      t0, status: null, contentType: '', isSse: false, raw: '', buf: '', usage: null, timings: null,
      firstTokenAt: null, endAt: null, doneAt: null, finishReason: null, content: '', reasoning: '',
      chunks: 0, badLines: 0, jsonResponse: null, streamOptionsAccepted: true,
    };
    const req = mod.request(u, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': payload.length,
        accept: 'text/event-stream, application/json',
      },
    }, (res) => {
      st.status = res.statusCode;
      st.contentType = res.headers['content-type'] || '';
      st.isSse = /text\/event-stream/i.test(st.contentType);
      res.setEncoding('utf8');
      if (st.status < 200 || st.status >= 300) {
        let errBody = '';
        res.on('data', (d) => { errBody += d; });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          reject(new Error('HTTP ' + st.status + ' ' + errBody.slice(0, 400)));
        });
        return;
      }
      res.on('data', (chunk) => {
        const now = nowMs();
        st.raw += chunk;
        if (!st.isSse && /^\s*data:/.test(st.raw)) st.isSse = true;
        if (!st.isSse) return;
        st.buf += chunk;
        let nl;
        while ((nl = st.buf.indexOf('\n')) >= 0) {
          let line = st.buf.slice(0, nl).replace(/\r$/, '');
          st.buf = st.buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data) continue;
          if (data === '[DONE]') { st.doneAt = now; continue; }
          let j;
          try { j = JSON.parse(data); } catch { st.badLines++; continue; }
          if (j.error) { st.usage = st.usage || null; st.errorField = j.error; continue; }
          if (j.usage) st.usage = j.usage;
          if (j.timings) st.timings = j.timings;
          const ch = Array.isArray(j.choices) ? j.choices[0] : null;
          if (!ch) continue;
          st.chunks++;
          if (ch.finish_reason) st.finishReason = ch.finish_reason;
          const d = ch.delta || {};
          const reasoningPiece = (typeof d.reasoning_content === 'string' && d.reasoning_content) || (typeof d.reasoning === 'string' && d.reasoning) || '';
          const contentPiece = typeof d.content === 'string' ? d.content : '';
          if (contentPiece || reasoningPiece) {
            if (st.firstTokenAt == null) st.firstTokenAt = now;
            st.content += contentPiece;
            st.reasoning += reasoningPiece;
          } else if ((st.chunks === 1) && st.firstTokenAt == null && (d.role || ch.finish_reason)) {
            // role-only / empty chunk does not count as first token
          }
        }
      });
      res.on('end', () => {
        if (settled) return;
        st.endAt = nowMs();
        if (!st.isSse) {
          try {
            const j = JSON.parse(st.raw);
            st.jsonResponse = j;
            if (j.usage) st.usage = j.usage;
            if (j.timings) st.timings = j.timings;
            const ch = j.choices && j.choices[0];
            if (ch) {
              st.finishReason = ch.finish_reason || null;
              const msg = ch.message || {};
              st.content = typeof msg.content === 'string' ? msg.content : '';
              st.reasoning = typeof msg.reasoning_content === 'string' ? msg.reasoning_content : (typeof msg.reasoning === 'string' ? msg.reasoning : '');
            }
          } catch (e) {
            settled = true;
            return reject(new Error('bad response (' + st.status + ', ' + st.contentType + '): ' + st.raw.slice(0, 300)));
          }
        }
        settled = true;
        resolve(st);
      });
      res.on('error', (e) => { if (!settled) { settled = true; reject(e); } });
    });
    req.on('error', (e) => { if (!settled) { settled = true; reject(e); } });
    if (timeoutMs > 0) req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout after ' + timeoutMs + ' ms')));
    // no timeout when timeoutMs == 0 (node:http default is no timeout)
    req.end(payload);
  });
}

async function getHealth() {
  try {
    const r = await fetch(BASE + '/health', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { ok: false, error: 'HTTP ' + r.status };
    const j = await r.json();
    return { ok: true, j };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

// ---------------------------------------------------------------------------
// native log reader: pick the line for this request
// ---------------------------------------------------------------------------
const logRe = /^strata serve: prompt (\d+) tokens = (\d+) reused \+ (\d+) read in ([\d.]+) ms \(([\d.]+) tok\/s\)(?:, (\d+) generated in ([\d.]+) ms \(([\d.]+) tok\/s\))?/;
let logPos = 0;
let logOk = false;
if (LOG) {
  try { if (fs.existsSync(LOG)) { logPos = fs.statSync(LOG).size; logOk = true; } else console.log('WARN log not found: ' + LOG); }
  catch (e) { console.log('WARN log stat failed: ' + e.message); }
}
function readSlice(start) {
  const size = fs.statSync(LOG).size;
  if (size <= start) return '';
  const fd = fs.openSync(LOG, 'r');
  try {
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}
async function matchLog(logStart, promptN, completionN) {
  if (!logOk) return null;
  const deadline = Date.now() + LOG_WAIT_MS;
  for (;;) {
    let text = '';
    try { text = readSlice(logStart); } catch { return null; }
    const hits = [];
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(logRe);
      if (!m) continue;
      if (promptN != null && Number(m[1]) !== promptN) continue;
      if (completionN != null && m[6] && Number(m[6]) !== completionN) continue;
      hits.push(m);
    }
    if (hits.length) {
      const m = hits[hits.length - 1];
      return {
        prompt_tokens: Number(m[1]), reused_tokens: Number(m[2]), read_tokens: Number(m[3]),
        read_ms: Number(m[4]), prefill_tok_s: Number(m[5]),
        generated: m[6] ? Number(m[6]) : null, generated_ms: m[7] ? Number(m[7]) : null,
        decode_tok_s: m[8] ? Number(m[8]) : null,
      };
    }
    if (Date.now() >= deadline) return null;
    await sleep(60);
  }
}

// ---------------------------------------------------------------------------
// Preflight
// ---------------------------------------------------------------------------
let health = null;
if (!(A['no-preflight'] === true || A['no-preflight'] === '1')) {
  const h = await getHealth();
  if (!h.ok) { console.error('cannot reach ' + BASE + '/health: ' + h.error + ' (use --no-preflight to skip)'); process.exit(2); }
  health = h.j;
  if (health && health.loaded === false) { console.error('server health.loaded=false — not measuring a non-loaded server'); process.exit(2); }
  console.log('health: ' + JSON.stringify(health).slice(0, 300));
} else console.log('preflight skipped');
let props = null;
try { const r = await fetch(BASE + '/props', { signal: AbortSignal.timeout(5000) }); if (r.ok) props = await r.json(); } catch {}
const modelName = (props && (props.model_alias || props.model_path)) || (health && health.model) || null;
console.log('== prefill_bench ' + LABEL + ' ==  url=' + URL_ + '  tiers=' + TIERS.join(',') + '  repeat=' + REPEAT +
  '  thinking=' + (THINK ? 'on' : 'off') + '  needle=' + (NEEDLE ? 'on' : 'off') + '  mode=' + MODE);

// ---------------------------------------------------------------------------
// Warmup
// ---------------------------------------------------------------------------
async function callOnce(prompt, { isWarmup = false, tierTag = '' } = {}) {
  const body = {
    model: String(A.model || 'bench'),
    messages: [{ role: 'user', content: prompt }],
    max_tokens: MAX_TOKENS,
    temperature: 0,
    stream: MODE !== 'json',
  };
  if (MODE !== 'json' && USE_STREAM_OPTIONS) body.stream_options = { include_usage: true };
  if (USE_TEMPLATE_KWARGS) body.chat_template_kwargs = { enable_thinking: THINK };
  const logStart = logOk ? fs.statSync(LOG).size : 0;
  const st = await postStreamLike(body, { timeoutMs: TIMEOUT_MS });
  const wallMs = st.endAt - st.t0;
  const usage = st.usage || {};
  const tm = st.timings || {};
  const promptTokens = usage.prompt_tokens ?? tm.prompt_n ?? null;
  const completionTokens = usage.completion_tokens ?? tm.predicted_n ?? null;
  let lg = null;
  if (logOk && promptTokens != null) lg = await matchLog(logStart, promptTokens, completionTokens);
  if (logOk) { try { logPos = fs.statSync(LOG).size; } catch {} }
  return { st, wallMs, usage, tm, promptTokens, completionTokens, lg };
}

if (WARMUP > 0) {
  try {
    const w = await callOnce('Warm-up request. Reply with OK.', { isWarmup: true });
    console.log('warmup done: wall=' + Math.round(w.wallMs) + 'ms tokens=' + w.promptTokens + '/' + w.completionTokens);
  } catch (e) { console.log('WARMUP FAILED (continue): ' + e.message); }
}

// ---------------------------------------------------------------------------
// Measure
// ---------------------------------------------------------------------------
let ratio = TOK_PER_WORD;
const rows = [];
const t_start = Date.now();
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

for (let ti = 0; ti < TIERS.length; ti++) {
  const tier = TIERS[ti];
  for (let rep = 0; rep < REPEAT; rep++) {
    let words = Math.max(60, Math.round(tier / ratio));
    let row = null;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      const doc = buildPrompt(words, 't' + tier + '-r' + rep + '-a' + attempt);
      let res;
      try {
        res = await callOnce(doc.prompt, { tierTag: 't' + tier + '-r' + rep });
      } catch (e) {
        row = { tier, target_tokens: tier, repeat: rep + 1, attempt, error: String(e && e.message || e).slice(0, 400) };
        break;
      }
      const promptTokens = res.promptTokens;
      if (promptTokens == null) {
        row = { tier, target_tokens: tier, repeat: rep + 1, attempt, error: 'response has no usage.prompt_tokens (use --log or check API)' };
        break;
      }
      ratio = promptTokens / Math.max(1, doc.wordCount);
      // "至少 tier token"：低于 tier 一定重来；略高于 tier（<=25%）直接接受，
      // 只有高出太多才缩回来，避免在边界上来回抖动。
      const accept = promptTokens >= tier && promptTokens <= tier * 1.25;
      if (!accept && attempt < MAX_TRIES) {
        words = Math.max(80, Math.round(words * (tier * 1.03) / promptTokens));
        continue;
      }
      const cached = (res.usage && res.usage.prompt_tokens_details && res.usage.prompt_tokens_details.cached_tokens) || res.tm.cache_n || 0;
      const readTokens = res.lg ? res.lg.read_tokens : Math.max(0, promptTokens - cached);
      const ttftMs = res.st.firstTokenAt != null ? res.st.firstTokenAt - res.st.t0 : (res.tm.prompt_ms != null ? res.tm.prompt_ms : null);
      let prefillMs = res.lg ? res.lg.read_ms : (res.tm.prompt_ms != null ? res.tm.prompt_ms : null);
      let prefillTps = null;
      let prefillSrc = null;
      if (res.lg && res.lg.prefill_tok_s) { prefillTps = res.lg.prefill_tok_s; prefillSrc = 'log_read'; }
      else if (res.tm && res.tm.prompt_per_second != null && modeIsJson()) { prefillTps = res.tm.prompt_per_second; prefillSrc = 'server_timings'; }
      if (ttftMs && ttftMs > 0) {
        const ttftTps = readTokens / (ttftMs / 1000);
        if (prefillTps == null) { prefillTps = ttftTps; prefillSrc = 'ttft_wall'; }
        row = {
          tier, target_tokens: tier, repeat: rep + 1, attempt,
          prompt_tokens: promptTokens,
          cached_tokens: cached,
          read_tokens: readTokens,
          ttft_ms: Math.round(ttftMs * 10) / 10,
          ttft_source: res.st.firstTokenAt != null ? 'stream_first_token' : 'server_prompt_ms',
          prefill_ms: prefillMs != null ? Math.round(prefillMs * 10) / 10 : null,
          prefill_tok_s: r1(prefillTps, 2),
          prefill_tok_s_source: prefillSrc,
          prefill_tok_s_ttft: r1(ttftTps, 2),
          completion_tokens: res.completionTokens != null ? res.completionTokens : (usageCount(res.usage)),
          decode_ms: res.lg && res.lg.generated_ms != null ? Math.round(res.lg.generated_ms * 10) / 10 : null,
          decode_tok_s: res.lg && res.lg.decode_tok_s != null ? r1(res.lg.decode_tok_s, 2) : deriveDecode(res),
          wall_ms: Math.round(res.wallMs * 10) / 10,
          finish_reason: res.st.finishReason,
          needle_ok: NEEDLE ? normText(res.st.content).includes(doc.code) : null,
          answer_preview: res.st.content.slice(0, 80).replace(/\s+/g, ' '),
          log_line: res.lg ? true : false,
          words: doc.wordCount,
        };
      } else {
        row = { tier, target_tokens: tier, repeat: rep + 1, attempt, prompt_tokens: promptTokens, error: 'no first token / ttft' };
      }
      break;
    }
    if (!row) row = { tier, target_tokens: tier, repeat: rep + 1, error: 'unreachable' };
    rows.push(row);
    console.log('tier ' + String(tier).padStart(6) + ' rep ' + (rep + 1) + '/' + REPEAT +
      (row.error ? '  ERROR ' + row.error :
        '  pt=' + row.prompt_tokens + '  ttft=' + row.ttft_ms + 'ms  prefill=' + row.prefill_tok_s + 'tok/s(' + row.prefill_tok_s_source + ')' +
        '  decode=' + (row.decode_tok_s == null ? '-' : row.decode_tok_s) + 'tok/s  needle=' + row.needle_ok + '  tries=' + row.attempt));
  }
}

function modeIsJson() { return MODE === 'json'; }
function usageCount(u) { return u && typeof u.completion_tokens === 'number' ? u.completion_tokens : null; }
function deriveDecode(res) {
  const ct = res.completionTokens;
  const ttft = res.st.firstTokenAt != null ? res.st.firstTokenAt - res.st.t0 : null;
  if (ct == null || ct <= 1 || ttft == null) return null;
  const ms = res.wallMs - ttft;
  return ms > 0 ? r1((ct - 1) / (ms / 1000), 2) : null;
}
function normText(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

// ---------------------------------------------------------------------------
// Summary + output
// ---------------------------------------------------------------------------
function tierSummary(tier) {
  const rs = rows.filter((r) => r.tier === tier && !r.error);
  const pt = rs.map((r) => r.prompt_tokens);
  const tt = rs.map((r) => r.ttft_ms);
  const pf = rs.map((r) => r.prefill_tok_s);
  const pfTtft = rs.map((r) => r.prefill_tok_s_ttft);
  const dc = rs.map((r) => r.decode_tok_s);
  return {
    target_tokens: tier,
    n: rs.length,
    errors: rows.filter((r) => r.tier === tier && r.error).length,
    prompt_tokens_min: pt.length ? Math.min(...pt) : null,
    prompt_tokens_median: median(pt),
    prompt_tokens_max: pt.length ? Math.max(...pt) : null,
    ttft_ms_median: r1(median(tt)),
    ttft_ms_mean: r1(mean(tt)),
    prefill_tok_s_median: r1(median(pf)),
    prefill_tok_s_mean: r1(mean(pf)),
    prefill_tok_s_max: pf.length ? r1(Math.max(...pf)) : null,
    prefill_tok_s_ttft_median: r1(median(pfTtft)),
    decode_tok_s_median: r1(median(dc)),
    needle_ok: rs.filter((r) => r.needle_ok === true).length,
    needle_total: rs.filter((r) => r.needle_ok != null).length,
    met_target_1000: median(pf) != null ? median(pf) >= TARGET : false,
    prefill_sources: [...new Set(rs.map((r) => r.prefill_tok_s_source))],
  };
}
const byTier = TIERS.map(tierSummary);
const good = rows.filter((r) => !r.error);
const summary = {
  target_prefill_tok_s: TARGET,
  by_tier: byTier,
  overall: {
    n: good.length,
    errors: rows.filter((r) => r.error).length,
    prefill_tok_s_median_all_tiers: r1(median(good.map((r) => r.prefill_tok_s))),
    ttft_ms_median_all_tiers: r1(median(good.map((r) => r.ttft_ms))),
    met_at_16k: (byTier.find((x) => x.target_tokens === 16384) || {}).met_target_1000 ?? null,
  },
};

const out = {
  meta: {
    benchmark: 'prefill-bench',
    schema: 1,
    label: LABEL,
    base: BASE,
    endpoint: ENDPOINT,
    model: modelName,
    health: health || null,
    at: new Date().toISOString(),
    tiers: TIERS,
    repeat: REPEAT,
    max_tokens: MAX_TOKENS,
    thinking: THINK,
    mode: MODE,
    needle: NEEDLE,
    log_file: LOG || null,
    log_parsed: logOk,
    seed: SEED,
    run_id: RUN_ID,
    tok_per_word_final: r1(ratio, 4),
    elapsed_s: Math.round((Date.now() - t_start) / 100) / 10,
  },
  summary,
  rows,
};
const OUT_DIR = path.dirname(path.resolve(OUT));
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8');

console.log('-- summary:');
for (const t of byTier) {
  console.log('   ' + String(t.target_tokens).padStart(6) + ': n=' + t.n + ' prompt_tokens(median)=' + t.prompt_tokens_median +
    ' ttft(median)=' + t.ttft_ms_median + 'ms prefill(median)=' + t.prefill_tok_s_median + 'tok/s mean=' + t.prefill_tok_s_mean +
    ' max=' + t.prefill_tok_s_max + ' [ttft-est ' + t.prefill_tok_s_ttft_median + '] decode(median)=' + t.decode_tok_s_median +
    ' needle=' + t.needle_ok + '/' + t.needle_total + ' met1000=' + t.met_target_1000 + ' sources=' + t.prefill_sources.join(','));
}
console.log('saved -> ' + OUT);
