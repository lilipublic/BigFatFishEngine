// KVMem 监控面板 v3 —— 直接吃引擎的 /metrics JSON（一次请求拿全量）
// 4090 特供版 v1.6.94：4090 唯一最优引擎 = 配置 best:true 的 seppia070；速度门槛 ≥50 token（bench 100-token 也计入）
// 4090 适配版 (v1.6.88): /metrics 缺失时回退 /v1/stats + /v1/logs；MODEL_ROOTS 加 D:\seppia\models；BFE_API / BFE_WLOG / BFE_MODEL_ROOTS 可覆盖
// 启动: node dashboard-v3.mjs   → http://127.0.0.1:8095/
import http from 'node:http';
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';

const PORT = Number(process.env.PORT || 8095);
const HOST = '127.0.0.1';
const API = process.env.BFE_API || 'http://127.0.0.1:8083';
const WLOG = process.env.BFE_WLOG || 'D:\\HarnessWork\\kvmem\\watchdog-8083.log';

const MODEL_ROOTS = process.env.BFE_MODEL_ROOTS ? process.env.BFE_MODEL_ROOTS.split(';') : ['C:\\kvmem-models', 'D:\\HarnessWork\\kvmem\\models', 'D:\\seppia\\models'];

// ==== 4090 特供版 (v1.6.89): 引擎 = BigFatFishEngine 的 4090 引擎模块 (configs/rtx4090-24gb + tools/bfe_engine.py) ====
const BFE_HOME = process.env.BFE_HOME || 'D:\\BigFatFishEngine';
const BFE_CFG_DIR = process.env.BFE_CONFIG_DIR || (BFE_HOME + '\\configs\\rtx4090-24gb');
const BFE_PY = process.env.BFE_PYTHON || 'D:\\HarnessWork\\ComfyUI\\python\\python.exe';
const BFE_ENGINE_PY = BFE_HOME + '\\tools\\bfe_engine.py';
function engineList() {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(BFE_CFG_DIR).filter((f) => f.endsWith('.json')); } catch {}
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(BFE_CFG_DIR + '\\' + f, 'utf8').replace(/^\uFEFF/, ''));
      if (!j || !j.engine || out.some((x) => x.name === j.engine)) continue;
      out.push({ name: j.engine, label: j.label || j.engine, context: j.context || null, vision: !!j.vision, best: !!j.best });
    } catch {}
  }
  let active = '';
  try { active = fs.readFileSync(BFE_CFG_DIR + '\\.active', 'utf8').trim(); } catch {}
  const best = out.filter((x) => x.best);
  return { engines: best.length ? best : out, active };
}
function bfe(args) {
  try {
    const p = spawn(BFE_PY, [BFE_ENGINE_PY].concat(args), { windowsHide: true, stdio: 'ignore', detached: true });
    p.on('error', () => {});
    p.unref();
    return true;
  } catch { return false; }
}

function pathLabel(dir, firstName) {
  const seg = String(dir).split(/[\\/]/).filter(Boolean);
  const quant = seg[seg.length - 1] || '';
  const fam = seg[seg.length - 2] || '';
  return (fam === 'models' ? '' : fam + ' / ') + (quant || firstName.replace(/\.gguf$/i, ''));
}

function listModels() {
  const out = [];
  const seen = new Set();
  function walk(dir, depth) {
    if (depth > 3) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const ggufs = [];
    for (const e of ents) {
      const p = dir + '\\' + e.name;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.gguf$/i.test(e.name)) {
        try { ggufs.push({ name: e.name, path: p, size: fs.statSync(p).size }); } catch {}
      }
    }
    if (!ggufs.length) return;
    const first = ggufs.find((g) => /-00001-of-/i.test(g.name)) || (ggufs.length === 1 ? ggufs[0] : null);
    if (!first) return;
    if (seen.has(first.path)) return;
    seen.add(first.path);
    out.push({
      id: first.path,
      label: /abliterated|uncensored/i.test(first.path) ? '千问4无审查' : '千问4',
      dir,
      bytes: ggufs.reduce((a, g) => a + g.size, 0),
      files: ggufs.length,
      mtime: (() => { try { return fs.statSync(first.path).mtimeMs; } catch { return 0; } })(),
    });
  }
  for (const root of MODEL_ROOTS) walk(root, 1);
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

async function activeModel() {
  // 1) 启动脚本会写 .last-model（真实路径）
  try {
    const p = fs.readFileSync('D:\\HarnessWork\\kvmem\\.last-model', 'utf8').trim();
    if (p && fs.existsSync(p)) return p;
  } catch {}
  // 2) 引擎自报的 /v1/models id（可能是别名）
  const r = await get('/v1/models');
  const id = r.json && r.json.data && r.json.data[0] && r.json.data[0].id;
  if (typeof id === 'string' && id) return id;
  return null;
}

const startedAt = Date.now();
const CHAT_HTML = 'D:\\HarnessWork\\kvmem\\monitor\\chat.html';

function tail(file, n) {
  try {
    const st = fs.statSync(file);
    const len = Math.min(st.size, 200_000);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    return buf.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-n);
  } catch { return []; }
}

async function get(path, ms = 4500) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(API + path, { signal: ctl.signal });
    const txt = await r.text();
    return { ok: r.ok, txt, json: (() => { try { return JSON.parse(txt); } catch { return null; } })() };
  } catch (e) {
    return { ok: false, err: String(e.message || e) };
  } finally { clearTimeout(t); }
}

let lastHw = {};
const REQ_FILE = 'D:\\HarnessWork\\kvmem\\monitor\\requests.jsonl';
let reqLog = [];
const reqSeen = new Set();
function loadReqLog() {
  try {
    const lines = fs.readFileSync(REQ_FILE, 'utf8').split('\n').filter(Boolean).slice(-3000);
    for (const l of lines) {
      try {
        const r = JSON.parse(l);
        if (r && r.id && !reqSeen.has(r.id)) { reqSeen.add(r.id); reqLog.push(r); }
      } catch {}
    }
    reqLog.sort((a, b) => b.time - a.time);
  } catch {}
}
function pushReqs(list) {
  for (const r of list || []) {
    if (!r || !r.id || reqSeen.has(r.id)) continue;
    reqSeen.add(r.id);
    reqLog.unshift(r);
    try { fs.appendFileSync(REQ_FILE, JSON.stringify(r) + '\n'); } catch {}
  }
  if (reqLog.length > 600) reqLog.length = 600;
}
loadReqLog(); let lastEngine = {}; let lastLive = {}; let lastTotals = {};
function mergeHw(prev, cur) {
  const o = Object.assign({}, prev);
  for (const k of Object.keys(cur || {})) {
    const v = cur[k];
    if (v !== null && v !== undefined && v !== '') o[k] = v;
  }
  return o;
}

function statsAsMetrics() {
  return (async function () {
    const s = await get('/v1/stats');
    if (!s.ok) return s;
    const j = s.json || {}, g = j.gpu || {}, sys = j.system || {}, kv = j.kv || {}, q = j.queue || {}, lr = j.last_request || {};
    const dts = Number(lr.decode_tok_s) || 0;
    const reqs = [];
    try {
      const lg = await get('/v1/logs', 2500);
      const logs = (lg.json && lg.json.logs) || [];
      for (const L of logs) {
        if (!L || typeof L.msg !== 'string' || L.msg.indexOf('request id=') !== 0) continue;
        const f = {};
        L.msg.replace(/([A-Za-z_][A-Za-z0-9_]*)=([^ ]+)/g, function (m, k, v) { f[k] = v; return m; });
        const pre = Number(f.prefilled) || 0, gen = Number(f.generated) || 0;
        const ps = Number(f.prefill_s) || 0, ds = Number(f.decode_s) || 0;
        let tt = Date.now() / 1000;
        try { const p = String(L.time || '').split(':'); if (p.length === 3) { const dd = new Date(); dd.setHours(Number(p[0]), Number(p[1]), Math.floor(Number(p[2]))); tt = dd.getTime() / 1000; } } catch (e) {}
        reqs.push({ id: f.id || '', time: tt, prompt_tokens: pre, output_tokens: gen,
          prompt_ms: ps * 1000, ttft_ms: ps * 1000, duration_s: ps + ds, decode_s: ds,
          decode_tok_s: ds > 0 ? gen / ds : 0,
          hit_rate: pre > 0 ? (Number(f.reused) || 0) / pre : 0,
          reused: Number(f.reused) || 0, actual_cached_tokens: Number(f.reused) || 0 });
      }
      reqs.sort(function (a, b) { return b.time - a.time; });
    } catch (e) {}
    const sum = function (f) { let t = 0; for (const r of reqs) t += Number(f(r)) || 0; return t; };
    return { ok: true, json: {
      engine: { backend: 'seppia 0.7.0 (4090)', engine: 'seppia', model: j.model || 'qwen4', version: '0.7.0',
        context: kv.max_tokens, max_context: kv.max_tokens, kv_type: kv.format,
        mode: (j.drafter && j.drafter.kind) || '', expert_slots: 256, expert_cache_mib: 16640,
        mtp: 0, pool_workers: 1, has_vision: j.has_vision, prefill_chunk: j.prefill_chunk_tokens,
        precision: j.precision || '' },
      hardware: { gpu_util: g.util_pct, gpu_mem_used: (g.vram_used_bytes || 0) / 1024, gpu_mem_total: (g.vram_total_bytes || 0) / 1024,
        gpu_power: g.power_w, gpu_temp: g.temp_c, ram_used: sys.ram_used_bytes, ram_total: sys.ram_total_bytes, cpu: sys.cpu_pct },
      live: { state: q.running ? 'generating' : 'idle', queued: q.waiting || 0, tok_s: dts, tok_s_mean: dts, generated: (lr.generated_tokens || 0) },
      totals: { requests: reqs.length, prompt_tokens: sum(function (r) { return r.prompt_tokens; }),
        output_tokens: sum(function (r) { return r.output_tokens; }), decode_ms: sum(function (r) { return r.decode_s * 1000; }),
        drafts_accepted: 0, drafts_offered: 0, since: 0 },
      requests: reqs, history: { tok_s: [] },
      hardware_static: { gpu_name: g.name, cpu_name: sys.cpu_name }
    } };
  })();
}
async function status() {
  let m = await get('/metrics');
  if (!m.ok) m = await statsAsMetrics();
  const h = await get('/health');
  const d = m.json || {};
  const hist = d.history || {};
  return {
    now: Date.now(),
    up: m.ok && h.ok && !(h.json && h.json.loaded === false),
    starting: (function () { if (m.ok && h.ok && !(h.json && h.json.loaded === false)) return false; try { const o = execFileSync('tasklist.exe', ['/NH', '/FI', 'IMAGENAME eq strata-poly.exe'], { windowsHide: true, timeout: 1500 }).toString(); return /strata-poly\.exe/i.test(o); } catch (e) { return false; } })(),
    model: await activeModel(),
    models: listModels(),
    health: h.json || null,
    engine: (function () {
      const e = (lastEngine = mergeHw(lastEngine, d.engine));
      const f = d.engine || {};
      // native PolyStrata has no KVMem fields: drop stale values instead of merging them forever
      if (!('kvmem_budget' in f)) { delete e.kvmem_budget; delete e.kvmem_reserve; delete e.kvmem_host_mib; delete e.kvmem_sessions; delete e.kv_type; }
      return e;
    })(),
    live: (lastLive = mergeHw(lastLive, d.live)),
    hardware: (lastHw = mergeHw(lastHw, d.hardware)),
    totals: (lastTotals = mergeHw(lastTotals, d.totals)),
    requests: (pushReqs(d.requests), reqLog.slice(0, 400)),
    static: d.hardware_static || {},
    history: { tok_s: (hist.tok_s || []).slice(-60) },
    watchdog: tail(WLOG, 4),
    panelUptimeSec: Math.round((Date.now() - startedAt) / 1000),
  };
}

const PAGE = String.raw`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>大肥鱼引擎 · 4090 特供版 · 8083 监控</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0b0e13;--panel:#131820;--panel2:#171d27;--line:#202834;--line2:#2a3442;--fg:#e8eef6;--fg2:#b6c2d2;--mut:#7d8b9e;--acc:#5b9dff;--acc2:#8b6bff;--ok:#39d98a;--warn:#ffb020;--bad:#ff5d5d}
*{box-sizing:border-box}html,body{margin:0}
body{background:radial-gradient(1200px 600px at 15% -10%,rgba(91,157,255,.10),transparent 60%),radial-gradient(900px 500px at 90% 0%,rgba(139,107,255,.08),transparent 55%),var(--bg);color:var(--fg);font:14px/1.55 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1600px;margin:0 auto;padding:22px 24px 40px;display:flex;gap:16px;align-items:flex-start}
.main{flex:1;min-width:0}
.btn2{display:inline-flex;align-items:center;gap:6px;border:1px solid #2b3546;background:#1a212c;color:#c7d2de;font-weight:600;font-size:12.5px;padding:9px 12px;border-radius:10px;cursor:pointer;white-space:nowrap}
  .btn2:hover:not(:disabled){border-color:#3a4a63;color:#fff;background:#1f2734}
  .btn2:disabled{opacity:.38;cursor:default}
  .modebar{display:flex;gap:6px;margin-left:8px}
.modebtn{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.10);color:#9fb0c8;font-size:13px;padding:7px 12px;border-radius:10px;cursor:pointer;font-family:inherit}
.modebtn.on{background:linear-gradient(135deg,rgba(0,214,163,.22),rgba(74,144,255,.22));border-color:rgba(0,214,163,.5);color:#eafff8;font-weight:700}
.modebtn:hover{color:#fff}
.modebtn:disabled{opacity:.35;cursor:default}
.btn2.stop{color:#ff9b9b}
  .btn2.stop:hover:not(:disabled){border-color:#5a2e2e;background:#241a1a;color:#ffbdbd}
  .toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#1b2430;border:1px solid #2b3546;color:#d5dee8;padding:10px 16px;border-radius:11px;font-size:13px;box-shadow:0 12px 32px #0008;opacity:0;pointer-events:none;transition:opacity .18s;z-index:50;max-width:70vw}
  .toast.on{opacity:1}
  .side{flex:0 0 316px;display:flex;flex-direction:column;gap:14px;position:sticky;top:16px}
@media(max-width:1180px){.side{display:none}}
.dy-row{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:12.5px}
.dy-row:last-child{border-bottom:0}
.dy-row .nm{color:#c8d2e2;flex:1}
.dy-row .st{font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.06);color:#8b96a8}
.dy-row .st.ok{background:rgba(46,204,130,.14);color:#49d597}
.dy-row .st.bad{background:rgba(255,92,92,.14);color:#ff8080}
.dy-btns{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.dy-btns button{flex:1;min-width:88px;cursor:pointer;font-family:inherit}
.dy-fix{border:1px solid #2f6bd8;background:linear-gradient(180deg,rgba(91,157,255,.22),rgba(91,157,255,.12));color:#dbe8ff;border-radius:9px;padding:9px 10px;font-size:12.5px;font-weight:600}
.dy-fix:hover{background:rgba(91,157,255,.3)}
.dy-fix:disabled{opacity:.45;cursor:default}
.dy-open{border:1px solid var(--line2);background:rgba(255,255,255,.04);color:#c8d2e2;border-radius:9px;padding:9px 10px;font-size:12.5px}
.dy-open:hover{background:rgba(255,255,255,.08)}
.dy-note{margin-top:10px;font:11.5px/1.5 ui-monospace,Consolas,monospace;color:#6b7686;white-space:pre-wrap;max-height:120px;overflow:auto}
header{display:flex;align-items:center;gap:10px 14px;margin-bottom:14px;flex-wrap:wrap}
.ttl{flex:0 0 auto}
.t1,.t2{white-space:nowrap}
.tools{flex:1 0 100%;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:2px}
.logo{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--acc),var(--acc2));display:grid;place-items:center;font-weight:800;font-size:15px;color:#0b0e13;box-shadow:0 6px 18px rgba(91,157,255,.28)}
.t1{font-size:16px;font-weight:650;letter-spacing:.2px}.t2{font-size:12px;color:var(--mut);margin-top:1px}
.pill{display:inline-flex;align-items:center;gap:7px;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--line2);background:rgba(255,255,255,.03);color:var(--fg2)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--bad)}
.on .dot{background:var(--ok);animation:pulse 2.2s infinite}
.on{border-color:rgba(57,217,138,.35);background:rgba(57,217,138,.08);color:#9ff0c4}
.wait{border-color:rgba(245,194,107,.35);background:rgba(245,194,107,.08);color:#f7d9a3}
.wait .dot{background:#f5c26b;animation:pulse 2.2s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(57,217,138,.45)}70%{box-shadow:0 0 0 7px rgba(57,217,138,0)}100%{box-shadow:0 0 0 0 rgba(57,217,138,0)}}
.spacer{flex:1}
.grid{display:grid;gap:14px;grid-template-columns:repeat(12,1fr)}
.card{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:14px;padding:16px 18px;position:relative;overflow:hidden}
.card::before{content:"";position:absolute;inset:0 0 auto;height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.12),transparent)}
.k{font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--mut);font-weight:650}
.big{font-size:34px;font-weight:680;line-height:1.12;margin-top:6px;font-variant-numeric:tabular-nums;letter-spacing:-.5px}
.big span{font-size:13px;color:var(--mut);font-weight:600;margin-left:5px;letter-spacing:0}
.sub{font-size:12px;color:var(--mut);margin-top:5px;font-variant-numeric:tabular-nums}
.c3{grid-column:span 3}.c4{grid-column:span 4}.c5{grid-column:span 5}.c6{grid-column:span 6}.c7{grid-column:span 7}
@media(max-width:1080px){.c3,.c4,.c5,.c6,.c7{grid-column:span 6}}
@media(max-width:680px){.c3,.c4,.c5,.c6,.c7{grid-column:span 12}}
.live{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;letter-spacing:.12em;color:#7ff0b0;background:rgba(57,217,138,.10);border:1px solid rgba(57,217,138,.30);border-radius:999px;padding:3px 9px}
.live i{width:6px;height:6px;border-radius:50%;background:#39d98a;box-shadow:0 0 0 0 rgba(57,217,138,.6);animation:beat 1.6s infinite}
@keyframes beat{0%{box-shadow:0 0 0 0 rgba(57,217,138,.55)}70%{box-shadow:0 0 0 7px rgba(57,217,138,0)}100%{box-shadow:0 0 0 0 rgba(57,217,138,0)}}
.delta{font-size:13px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--mut)}
.delta.up{color:#39d98a}.delta.down{color:#ff5d5d}
.dotpulse{animation:dp 1.8s infinite}
@keyframes dp{0%{opacity:.9}50%{opacity:.25}100%{opacity:.9}}
.bar{height:7px;border-radius:99px;background:#1b2230;margin-top:12px;overflow:hidden}
.bar>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#2f6bd8,var(--acc));transition:width .5s ease}
.bar.w>i{background:linear-gradient(90deg,#8a6100,var(--warn))}
.bar.b>i{background:linear-gradient(90deg,#8a1f1f,var(--bad))}
svg{display:block;width:100%}
.ring{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;position:relative;background:conic-gradient(var(--ok) calc(var(--p,0)*1%),#1b2230 0);flex:0 0 auto}
.ring::after{content:"";position:absolute;inset:9px;border-radius:50%;background:var(--panel)}
.ring b{position:relative;z-index:1;font-size:19px;font-variant-numeric:tabular-nums}
.ring i{position:relative;z-index:1;font-size:10px;color:var(--mut);letter-spacing:.08em;font-style:normal;margin-top:-2px}
table{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}
th{text-align:right;color:var(--mut);font-weight:600;padding:6px 8px;border-bottom:1px solid var(--line);font-size:11px;letter-spacing:.04em}
th:first-child,td:first-child{text-align:left}
td{padding:7px 8px;border-bottom:1px solid rgba(32,40,52,.6);color:var(--fg2)}
tr:last-child td{border-bottom:0}
.chips{display:flex;flex-wrap:wrap;gap:7px;margin-top:12px}
.chip{font:11.5px/1 ui-monospace,Consolas,monospace;padding:5px 9px;border-radius:7px;background:#0f141b;border:1px solid var(--line);color:var(--fg2)}
.chip b{color:var(--fg);font-weight:600}
pre{margin:10px 0 0;white-space:pre-wrap;word-break:break-word;font:12px/1.6 ui-monospace,Consolas,monospace;color:#a9b7c9;max-height:120px;overflow:auto}
.hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px}
.legend{display:flex;gap:14px;font-size:11.5px;color:var(--mut)}
.legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
a.cta{display:inline-flex;align-items:center;gap:10px;padding:10px 20px;border-radius:12px;text-decoration:none;font-size:15px;font-weight:650;color:#fff;background:linear-gradient(135deg,#2f6bd8,#5b9dff 60%,#8b6bff);box-shadow:0 8px 22px rgba(91,157,255,.35);border:1px solid rgba(255,255,255,.14);line-height:1.15;margin-left:6px}a.cta:hover{filter:brightness(1.08);box-shadow:0 10px 26px rgba(91,157,255,.45)}a.cta .cta-ico{font-size:19px}a.cta small{display:block;font-size:11px;font-weight:500;opacity:.82;letter-spacing:.02em}a.btn{border:1px solid var(--line2);background:#101620;color:var(--fg2);border-radius:9px;padding:6px 12px;font-size:12.5px;font-weight:600;text-decoration:none}a.btn:hover{color:#fff;border-color:#31518a}.tag{font-size:11px;padding:2px 7px;border-radius:6px;background:#0f141b;border:1px solid var(--line);color:var(--mut)}
.reqwrap{max-height:296px;overflow-y:auto;overflow-x:hidden;margin-right:-8px;padding-right:8px}
  .reqwrap table{margin-top:2px}
  .reqwrap thead th{position:sticky;top:0;z-index:2;background:linear-gradient(180deg,#1a212c,#161c25);box-shadow:0 1px 0 #232c3a}
  .reqwrap::-webkit-scrollbar{width:8px}
  .reqwrap::-webkit-scrollbar-thumb{background:#2b3546;border-radius:4px}
  .reqwrap::-webkit-scrollbar-track{background:transparent}
</style></head><body><div class="wrap">
<div class="main">
<header>
  <div class="logo">K</div>
  <div class="ttl"><div class="t1">大肥鱼引擎 · Qwen4-35B-A3B</div><div class="t2" id="sub">BigFatFish Engine · 4090 特供版 · 8083</div></div>
  <span class="pill" id="pill"><span class="dot"></span><span id="pillTxt">连接中</span></span>
  <span class="tag" id="upt">–</span><span class="tag" id="clock">–</span>
  <span class="spacer"></span>
  <a class="cta" href="/chat" target="_blank"><span class="cta-ico">💬</span><span>打开聊天<small>流式 · Qwen4</small></span></a>
  <div class="tools">
    <button class="btn2" id="engStart" title="启动大肥鱼引擎">▶ 启动引擎</button>
    <button class="btn2 stop" id="engStop" title="终止大肥鱼引擎（同时暂停看门狗）">⏹ 终止引擎</button>
    <button class="btn2" id="benchBtn" title="跑一次 m400 基准（3×400 token），显示中位 tok/s">⏱ 跑分</button>
    <button class="btn2" id="optBtn" title="一键优化：m400 测速 → 按显卡匹配机型档/推荐预设 → 若不同则应用并复测（变慢自动回滚）">⚡ 一键优化</button>
    <button class="btn2" id="engMode" title="切换推理引擎（3 选 1）：native PolyStrata poly.15 / KVMem v0.20.poly1 / sm75 seppia v0.6.4（写 .engine-mode 后重启，约 1 分钟）">引擎 –</button>
    <select id="presetSel" title="参数预设：切换会改模板并重启（约 1 分钟）" style="background:#1a212c;color:#c7d2de;border:1px solid #2b3546;border-radius:10px;font-size:12.5px;padding:8px;max-width:210px"></select>
    <button class="btn2" id="presetSave" title="把当前模板参数另存为预设">保存预设</button>
    <div class="modebar"><button class="modebtn" id="modeSpeed" title="defer-rank 2：约 60–66 tok/s，个别多步算术会打滑">⚡ 极速</button><button class="modebtn" id="modeQuality" title="defer-rank 4：约 53–55 tok/s，难度题更稳">🎯 稳准</button></div>
  </div>
</header>
<div class="grid">
  <div class="card c6">
    <div class="hd">
      <div class="k">解码速度</div>
      <div style="display:flex;align-items:center;gap:10px">
        <span class="live" id="liveBadge"><i></i>LIVE</span>
        <span class="legend"><span><i style="background:#5b9dff"></i>tok/s</span></span>
      </div>
    </div>
    <div style="display:flex;align-items:baseline;gap:12px">
      <div><span class="big" id="tps">–</span><span style="font-size:13px;color:var(--mut)">tok/s</span></div>
      <div class="delta" id="delta">–</div>
    </div>
    <div class="sub" id="tpsSub">等待请求</div>
    <div class="sub" id="benchOut"></div>
    <svg id="chart" viewBox="0 0 600 132" preserveAspectRatio="none" style="height:132px;margin-top:8px"></svg>
  </div>
  <div class="card c3" style="display:flex;align-items:center;gap:16px">
    <div class="ring" id="ring" style="--p:0"><b id="hit">–</b><i>CACHE</i></div>
    <div><div class="k">专家缓存命中</div><div class="sub" id="hitSub">上一请求</div></div>
  </div>
  <div class="card c3">
    <div class="k">上下文上限</div>
    <div class="big" id="ctx">–<span>tokens</span></div>
    <div class="sub" id="ctxSub">预算 / 驻留</div>
    <div class="chips" id="kvchips"></div>
  </div>
  <div class="card c3"><div class="k">显存</div><div class="big" id="vram">–<span>MiB</span></div>
    <div class="bar" id="vramBarWrap"><i id="vramBar"></i></div><div class="sub" id="vramSub">–</div></div>
  <div class="card c3"><div class="k">系统内存</div><div class="big" id="ram">–<span>GB</span></div>
    <div class="bar" id="ramBarWrap"><i id="ramBar"></i></div><div class="sub" id="ramSub">–</div></div>
  <div class="card c3"><div class="k">首字延迟 TTFT</div><div class="big" id="ttft">–<span>s</span></div>
    <div class="sub" id="ttftSub">上一请求</div></div>
  <div class="card c3"><div class="k">累计输出</div><div class="big" id="tot">–<span>tok</span></div>
    <div class="sub" id="totSub">–</div></div>
  <div class="card c7">
    <div class="hd"><div class="k">最近请求</div><span class="tag" id="reqTag">–</span></div>
    <div class="reqwrap"><table><thead><tr><th>时间</th><th>提示</th><th>输出</th><th>tok/s</th><th>命中</th><th>耗时</th></tr></thead>
    <tbody id="rows"><tr><td colspan="6" style="color:var(--mut)">暂无请求</td></tr></tbody></table></div>
  </div>
  <div class="card c5">
    <div class="k">引擎参数</div>
    <div class="chips" id="engChips"></div>
    <div class="chips" id="hwInfo" style="margin-top:8px"></div>
    <div class="k" style="margin-top:16px">看门狗</div>
    <pre id="wlog">–</pre>
  </div>
</div>
</div>
<aside class="side" id="dySide" style="display:none">
  <div class="card">
    <div class="hd"><div class="k">大肥鱼工作台</div><span class="pill" id="dyPill"><span class="dot"></span><span id="dyPillTxt">检查中</span></span></div>
    <div class="sub" style="margin-bottom:6px">大脑 7400 · 桥 7401 · 直播 8787</div>
    <div id="dyRows"></div>
    <div class="dy-btns">
      <button class="dy-fix" id="dyFix">🛠 一键修复</button>
      <button class="dy-open" id="dyOpen">打开工作台</button>
    </div>
    <div class="dy-btns" style="margin-top:8px">
      <button class="dy-open" id="dyLive">直播台</button>
      <button class="dy-open" id="dyRecheck">重新检查</button>
    </div>
    <div class="dy-note" id="dyNote">—</div>
  </div>
</aside>
</div>
<script>
const $=id=>document.getElementById(id);
const LIVE=[];
const nf=n=>n==null?'–':Number(n).toLocaleString(undefined,{maximumFractionDigits:1});
function line(pts,w,h,color,avg){
  if(!pts.length) return '';
  const pad=12, xPad=6;
  const mx=Math.max.apply(null,pts), mn=Math.min.apply(null,pts);
  const cushion=Math.max((mx-mn)*0.25, mx*0.04, 0.8);
  const lo=mn-cushion, hi=mx+cushion, span=(hi-lo)||1;
  const step=pts.length>1?(w-xPad*2)/(pts.length-1):w;
  const Y=function(v){return h-((v-lo)/span)*(h-pad*2)-pad};
  const xy=pts.map(function(v,i){return [xPad+i*step,Y(v)]});
  const d=xy.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)}).join(' ');
  const area=d+' L'+w+' '+h+' L0 '+h+' Z';
  const lp=xy[xy.length-1];
  const yA=(avg!=null)?Y(avg):null;
  let out='<defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+color+'" stop-opacity=".28"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>';
  if(yA!=null) out+='<line x1="0" y1="'+yA.toFixed(1)+'" x2="'+w+'" y2="'+yA.toFixed(1)+'" stroke="#3a4a63" stroke-width="1" stroke-dasharray="5 5"/>';
  out+='<path d="'+area+'" fill="url(#g1)"/>';
  out+='<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
  out+='<circle class="dotpulse" cx="'+lp[0].toFixed(1)+'" cy="'+lp[1].toFixed(1)+'" r="11" fill="'+color+'" opacity=".16"/>';
  out+='<circle cx="'+lp[0].toFixed(1)+'" cy="'+lp[1].toFixed(1)+'" r="3.6" fill="#fff" stroke="'+color+'" stroke-width="2"/>';
  return out;
}
async function tick(){
  try{
    const d=await (await fetch('/api/status',{cache:'no-store'})).json();
    const e=d.engine||{}, hw=d.hardware||{}, live=d.live||{}, tots=d.totals||{}, reqs=d.requests||[];
    $('pill').className='pill'+(d.up?' on':(d.starting?' wait':''));
    $('pillTxt').textContent=d.up?'运行中':(d.starting?'启动中':'已停止');
    $('sub').textContent='4090 特供版 · '+(e.backend||'')+' · engine '+(e.engine||'')+' · '+(e.model||'');
    $('clock').textContent=new Date(d.now).toLocaleTimeString('zh-CN',{hour12:false});
    $('upt').textContent='面板 '+d.panelUptimeSec+'s';
    const since=Number(tots.since)||0;
    const inSess=function(r){ return !since || (Number(r.time)||0)>=since; };
    const lastAll=reqs[0]||null;
    const last=reqs.find(inSess)||lastAll||null;
    const qual=reqs.filter(function(r){return (r.output_tokens||0)>=50});
    const sessQual=qual.filter(inSess);
    const lastq=sessQual[0]||null;
    // 大数字 = 本次引擎启动以来最近 8 条 ≥50 token 回答的中位数（避免一条短问答把数字拉飞，也避免旧配置/旧运行的噪声混进来）；实时请求优先显示当前值
function effTps(r){ if(!r) return 0; const out=Number(r.output_tokens)||0; const dur=Number(r.duration_s)||0; const pms=Number(r.prompt_ms)||0; if(out>0&&dur>0){ const dd=dur-pms/1000; if(dd>0.2) return out/dd; } return Number(r.decode_tok_s)||0; }
const qualVals=sessQual.slice(0,8).map(effTps).filter(function(v){return v>0}).sort(function(x,y){return x-y});
const med8=qualVals.length?(qualVals.length%2?qualVals[(qualVals.length-1)/2]:(qualVals[qualVals.length/2-1]+qualVals[qualVals.length/2])/2):null;
const latestV=lastq?effTps(lastq):((last&&inSess(last))?effTps(last):null);
const curLive=(live.state!=='idle'&&(live.generated||0)>=50)?(Number(live.tok_s_mean)||Number(live.tok_s)||0):0;
const cur=curLive>0?curLive:(med8!=null?med8:latestV);
    if($('liveBadge')) $('liveBadge').innerHTML='<i></i>'+(live.state&&live.state!=='idle'?'LIVE':'空闲');
    // 股票式实时滚动：每 2 秒推一个采样点，空闲时沿用上一笔（相当于停牌价）
    if(live.state!=='idle'&&(Number(live.tok_s_mean)||Number(live.tok_s))>0) LIVE.push({v:Number(live.tok_s_mean)||Number(live.tok_s),t:Date.now()});
    else if(lastq) LIVE.push({v:effTps(lastq),t:Date.now()});
    else if(cur!=null) LIVE.push({v:cur,t:Date.now()});
    while(LIVE.length>90) LIVE.shift();
    const vals=LIVE.map(function(p){return p.v});
    const avg=vals.length?vals.reduce(function(a,b){return a+b},0)/vals.length:0;
    const peak=qualVals.length?qualVals[qualVals.length-1]:(vals.length?Math.max.apply(null,vals):0);
    const prev=vals.length>10?vals[vals.length-11]:null;
    $('tps').textContent=cur==null?'–':nf(cur);
    const de=cur==null?'–':(prev==null?'Δ –':(cur>=prev?'▲ +':'▼ ')+(cur-prev).toFixed(1));
    const del=$('delta'); del.textContent=de;
    del.className='delta'+(cur==null||prev==null?'':(cur>=prev?' up':' down'));
    $('tpsSub').textContent=(curLive>0?'实时均值 '+nf(curLive)+' · ':'')+(med8!=null?('本次启动近 8 次中位 '+nf(med8)+' · 峰值 '+nf(peak)+' · 最新 '+(latestV!=null?nf(latestV):'–')):(latestV!=null?('本次启动近 8 次中位 '+nf(latestV)):'本次启动暂无 ≥50 token 请求 · 点「跑分」测'))+' · 扣预填后的解码(与客户端实测一致) · 仅计 ≥50 token';
    $('chart').innerHTML=line(vals,600,132,'#5b9dff',avg);
    const hit=last?Math.round((last.hit_rate||0)*100):null;
    $('ring').style.setProperty('--p',hit||0);
    $('hit').textContent=hit==null?'–':hit+'%';
    $('ring').style.background='conic-gradient('+(hit>=40?'#39d98a':hit>=20?'#ffb020':'#ff5d5d')+' '+((hit||0))+'%,#1b2230 0)';
    $('hitSub').textContent=last?('提示 '+(last.prompt_tokens||0)+' tok · 复用 '+((last.actual_cached_tokens!=null)?last.actual_cached_tokens:(last.reused||0))+(inSess(last)?'':'（上次会话）')):'上一请求';
    const ctxN=e.max_context||e.context||null;
    $('ctx').innerHTML=(ctxN?nf(ctxN):'–')+'<span>tokens</span>';
    $('ctxSub').textContent='预算 '+nf(e.kvmem_budget)+' · 预留 '+nf(e.kvmem_reserve)+' · host '+nf(e.kvmem_host_mib)+' MiB';
    $('kvchips').innerHTML=[['KV',e.kv_type||'–'],['会话',e.kvmem_sessions==null?'–':e.kvmem_sessions],['专家槽',e.expert_slots==null?'–':e.expert_slots],['缓存',e.expert_cache_mib==null?'–':nf(e.expert_cache_mib)+' MiB']].map(function(x){return '<span class="chip">'+x[0]+' <b>'+x[1]+'</b></span>'}).join('');
    if(hw.gpu_mem_total){
      const used=hw.gpu_mem_used/1048576, total=hw.gpu_mem_total/1048576, p=used/total*100;
      $('vram').innerHTML=nf(Math.round(used))+'<span>MiB</span>';
      $('vramBar').style.width=p.toFixed(1)+'%';
      $('vramBarWrap').className='bar'+(p>94?' b':p>88?' w':'');
      $('vramSub').textContent='/ '+nf(Math.round(total))+' MiB'
        +(hw.gpu_util!=null?' · GPU '+nf(hw.gpu_util)+'%':'')
        +(hw.gpu_temp!=null?' · '+nf(hw.gpu_temp)+'°C':'')
        +(hw.gpu_power!=null?' · '+nf(hw.gpu_power)+' W':'');
    }
    if(hw.ram_total){
      const used=hw.ram_used/1073741824, total=hw.ram_total/1073741824, p=used/total*100;
      $('ram').innerHTML=(total-used).toFixed(1)+'<span>GB 可用</span>';
      $('ramBar').style.width=p.toFixed(1)+'%';
      $('ramBarWrap').className='bar'+(p>94?' b':p>88?' w':'');
      $('ramSub').textContent='已用 '+used.toFixed(1)+' / '+total.toFixed(1)+' GB'
        +(hw.cpu!=null?' · CPU '+nf(hw.cpu)+'%':'');
    }
    if(last){
      const ttftMs = last ? (last.ttft_ms != null ? Number(last.ttft_ms) : (last.first_engine_token_s != null ? Number(last.first_engine_token_s) * 1000 : Number(last.prompt_ms || 0))) : 0;
    $('ttft').innerHTML=nf(ttftMs/1000)+'<span>s</span>';
      $('ttftSub').textContent='首 token · 预填 '+nf(last.prompt_tokens)+' tok'+(inSess(last)?'':'（上次会话）');
    } else {
      $('ttft').innerHTML='–<span>s</span>';
      $('ttftSub').textContent='等待请求';
    }
    if(tots.requests){
      $('tot').innerHTML=nf(tots.output_tokens)+'<span>tok</span>';
      $('totSub').textContent='本次引擎启动 · 共 '+tots.requests+' 请求 · 提示 '+nf(tots.prompt_tokens)+' · 解码 '+(tots.decode_ms/1000).toFixed(0)+' s';
    } else {
      $('tot').innerHTML='0<span>tok</span>';
      $('totSub').textContent='本次引擎启动暂无请求';
    }
    if($('engStop')) $('engStop').disabled = !d.up;
  window.__up = !!d.up;
    if($('engStart')){ $('engStart').disabled = false; $('engStart').title = window.__up ? '引擎已在运行（如需重启请先点终止）' : '启动大肥鱼引擎'; }
    $('reqTag').textContent=(live.state||'idle')+(live.queued?(' · 排队 '+live.queued):'')+' · 本次启动共 '+reqs.filter(inSess).length+' 条';
    $('rows').innerHTML=reqs.filter(inSess).map(function(r){
      const t=new Date(r.time*1000).toLocaleTimeString('zh-CN',{hour12:false});
      return '<tr><td>'+t+'</td><td>'+(r.prompt_tokens||0)+'</td><td>'+(r.output_tokens||0)+'</td><td>'+nf(effTps(r))+'</td><td>'+Math.round((r.hit_rate||0)*100)+'%</td><td>'+nf(r.duration_s)+'s</td></tr>';
    }).join('')||'<tr><td colspan="6" style="color:var(--mut)">暂无请求</td></tr>';
    const st=d.static||{};
    $('engChips').innerHTML=[['ctx',e.max_context==null?'–':nf(e.max_context)],['预算',e.kvmem_budget==null?'–':e.kvmem_budget],['host',e.kvmem_host_mib==null?'–':e.kvmem_host_mib+' MiB'],['专家槽',e.expert_slots==null?'–':e.expert_slots],['MTP',(e.mtp!=null?(e.mtp?'on':'off'):(tots.drafts_offered?('接受 '+Math.round(100*tots.drafts_accepted/tots.drafts_offered)+'%'):'–'))],['线程',e.pool_workers==null?'–':e.pool_workers],['引擎',e.version||'–']]
      .map(function(x){return '<span class="chip">'+x[0]+' <b>'+x[1]+'</b></span>'}).join('')
      +'<span class="chip">接口 <b>127.0.0.1:8083/v1</b></span>';
    $('hwInfo').innerHTML=(st.gpu_name?('<span class="chip">GPU <b>'+st.gpu_name+'</b></span>'):'')
      +(st.cpu_name?('<span class="chip">CPU <b>'+String(st.cpu_name).replace(/\(R\)|\(TM\)| CPU| @.*$/g,'')+'</b></span>'):'')
      +(st.threads?('<span class="chip">核/线程 <b>'+st.cores+'/'+st.threads+'</b></span>'):'');
    $('wlog').textContent=(d.watchdog||[]).join(String.fromCharCode(10))||'（无日志）';
  }catch(err){
    $('pill').className='pill';$('pillTxt').textContent='面板异常';
  }
}
tick();setInterval(tick,1000);
function dyRow(name,st,ok,extra){
  return '<div class="dy-row"><span class="nm">'+name+'</span><span class="st'+(ok?' ok':(st==='—'?'':' bad'))+'">'+st+'</span>'+(extra?'<span style="color:#6b7686;font-size:11px">'+extra+'</span>':'')+'</div>';
}
async function dyTick(){
  try{
    const d=await (await fetch('/api/dayu',{cache:'no-store'})).json();
    if(d.disabled){ $('dySide').style.display='none'; return; }
    $('dySide').style.display='';
    const p=d.ports||{}, h=d.health||{}, s=d.status||{};
    const st=(h.state&&h.state.state)?h.state.state:(h.state||{});
    $('dyPill').className='pill'+(d.ok?' on':'');
    $('dyPillTxt').textContent=d.ok?'正常':'有异常';
    const rows=[
      dyRow('大脑 7400', p.core?'在线':'离线', !!p.core, h.memories?('记忆 '+(h.memories.live||0)):''),
      dyRow('桥接 7401', p.bridge?'在线':'离线', !!p.bridge, s.model||''),
      dyRow('直播台 8787', p.live?'在线':'离线', !!p.live, ''),
      dyRow('语音 8081', p.tts?'在线':'离线', !!p.tts, ''),
      dyRow('弹幕 8090', p.shim?'在线':'离线', !!p.shim, ''),
      dyRow('QQ 进程', (h.qq!=null?h.qq+' 个':'—'), (h.qq||0)>0, st.mood?('状态 '+st.mood):''),
      dyRow('群白名单', (s.policy&&s.policy.allowedGroups)?((s.policy.allowedGroups.length||0)+' 个'):'—', !!((s.policy&&s.policy.allowedGroups)||[]).length, (s.policy&&s.policy.allowedGroups)?s.policy.allowedGroups.join(','):''),
    ];
    $('dyRows').innerHTML=rows.join('');
    $('dyNote').textContent=(st.mood?('大肥鱼 '+(st.mood||'')+' · '+(st.awake?'醒着':'睡着')+' · '+(st.localTime||'')):'')+
      (d.checkedAt?('\n检查于 '+new Date(d.checkedAt).toLocaleTimeString()):'');
  }catch(e){ $('dyNote').textContent='检查失败: '+e.message }
}
async function dyFix(){
  const b=$('dyFix'); b.disabled=true; const old=b.textContent; b.textContent='修复中…';
  $('dyNote').textContent='正在按顺序检查并拉起缺失的服务…';
  try{
    const r=await fetch('/api/dayu/fix',{method:'POST'}); const j=await r.json();
    $('dyNote').textContent=(j.steps||[]).join('\n')||(j.error||'完成');
  }catch(e){ $('dyNote').textContent='修复失败: '+e.message }
  b.disabled=false; b.textContent=old; dyTick();
}
function toast(msg){ let t=$('toast'); if(!t){ t=document.createElement('div'); t.id='toast'; t.className='toast'; document.body.appendChild(t);} t.textContent=msg; t.classList.add('on'); clearTimeout(window.__tt); window.__tt=setTimeout(function(){ t.classList.remove('on'); },4200); }
    async function engineAct(act){
      const btn = act==='start' ? $('engStart') : $('engStop');
      const label = btn.textContent;
      if (act==='start' && window.__up){
        toast('引擎已经在运行了（pid 见“引擎”卡）。要重启请先点“终止引擎”，等它变成已停止再点启动。');
        return;
      }
      btn.disabled = true;
      const t0 = Date.now();
      const timer = setInterval(function(){ btn.textContent = (act==='start'?'启动中 ':'终止中 ') + Math.round((Date.now()-t0)/1000) + 's'; }, 400);
      toast(act==='start' ? '已通知看门狗启动，正在读权重…（约 20–60 s）' : '正在终止引擎…');
      try{
        const r = await fetch('/api/engine/'+act,{method:'POST'});
        const j = await r.json();
        toast((j.steps||[]).join(' · ')||'已执行');
        if (j.watchdog === false) toast('⚠ 看门狗没有响应 .start-request，可能没在运行。请双击桌面的「大肥鱼控制面板」或重启面板。');
        const wait = act==='start' ? 20000 : 5000;
        const t1 = Date.now();
        const poll = setInterval(async function(){
          try{
            const s = await (await fetch('/api/status',{cache:'no-store'})).json();
            window.__up = !!s.up;
            if (act==='start' ? s.up : !s.up){
              clearInterval(poll); clearInterval(timer); btn.textContent = label; btn.disabled = false;
              toast(act==='start' ? '引擎已就绪' : '引擎已停止');
              dyTick(); tick();
            } else if (Date.now()-t1 > wait){
              clearInterval(poll); clearInterval(timer); btn.textContent = label; btn.disabled = false;
              tick(); toast(act==='start' ? '还没就绪，请稍后自动刷新（看门狗日志见面板底部）' : '仍在停止中…');
            }
          }catch(e){ clearInterval(poll); clearInterval(timer); btn.textContent = label; btn.disabled = false; }
        }, 1500);
      }catch(e){ clearInterval(timer); btn.textContent = label; btn.disabled = false; toast('失败: '+e.message); }
    }
    $('engStart').onclick=function(){ engineAct('start') };
    async function loadMode(){
  try{ const r=await fetch('/api/mode',{cache:'no-store'}); const m=await r.json();
    $('modeSpeed').classList.toggle('on', m.mode==='speed');
    $('modeQuality').classList.toggle('on', m.mode==='quality');
    $('modeSpeed').title='defer-rank 2：约 60–66 tok/s（当前'+(m.mode==='speed'?'生效':'未选')+'）';
  }catch(e){}
  try { const e = await (await fetch('/api/engine-mode',{cache:'no-store'})).json();
    const nat = (e.mode === 'native');
    if ($('modeSpeed')) { $('modeSpeed').disabled = nat; $('modeQuality').disabled = nat; }
    if (nat) {
      $('modeSpeed').classList.remove('on'); $('modeQuality').classList.remove('on');
      $('modeSpeed').title='native 模式没有 defer-rank 档位（切到 KVMem 才可用）';
      $('modeQuality').title='native 模式没有 defer-rank 档位（切到 KVMem 才可用）';
    }
  } catch(e) {}
}
async function setMode(m){
  if(!confirm(m==='speed'?'切到「极速」？defer-rank 2，约 60–66 tok/s；个别多步算术会偶尔打滑。引擎会重启，约 40–70 秒不可用。':'切到「稳准」？defer-rank 4，约 53–55 tok/s；难度题更稳。引擎会重启，约 40–70 秒不可用。')) return;
  toast('正在切换模式并重启引擎…');
  try{ const r=await fetch('/api/mode?m='+m,{method:'POST'}); const j=await r.json(); toast(j.ok?'已切换，引擎重启中（约 1 分钟）':'切换失败：'+(j.error||'')); setTimeout(loadMode, 3000); }catch(e){ toast('切换失败：'+e.message); }
}
$('modeSpeed').onclick=function(){ setMode('speed') };
$('modeQuality').onclick=function(){ setMode('quality') };
loadMode(); setInterval(loadMode, 15000);
$('engStop').onclick=function(){ if(confirm('终止引擎？推理与聊天会停，看门狗一并暂停；点“启动引擎”才恢复。')) engineAct('stop') };
$('engMode').textContent=(E.length===1?'4090 最优引擎 ▾：':'4090 引擎 '+(ei>=0?ei+1:0)+'/'+E.length+' ▾：')+(ei>=0?(E[ei].label||E[ei].name):j.mode); $('engMode').title='4090 引擎模块（configs/rtx4090-24gb）：点击切换（bfe_engine.py use → 停旧 → 起新 → /health → smoke）';
$('engMode').onclick=function(){
  fetch('/api/engine-mode',{cache:'no-store'}).then(r=>r.json()).then(async j=>{
    const E=j.engines||[];
    if(E.length===1){ alert('4090 唯一最优引擎：'+E[0].name+'\n'+(E[0].label||'')+'\n上下文 '+(E[0].context||'–')+' tokens · vision '+(E[0].vision?'开':'关')); return; }
    if(!E.length){ toast('没有找到 4090 引擎配置（configs/rtx4090-24gb）'); return; }
    const cur=j.mode||'';
    let msg='4090 引擎（configs/rtx4090-24gb）：共 '+E.length+' 个\n';
    E.forEach((o,i)=>{ msg+='\n'+(i+1)+'. '+(o.label||o.name)+'   ['+o.name+']'+(o.name===cur?'   ← 当前':'')+'\n'; });
    msg+='\n输入编号 1-'+E.length+' 切换（bfe_engine.py use：停旧 → 起新 → 等 /health → smoke）；取消返回。';
    const pick=prompt(msg, String((E.findIndex(x=>x.name===cur)+1)||1));
    if(pick==null) return;
    const want=E[parseInt(pick,10)-1];
    if(!want){ alert('没有这个编号（只有 1-'+E.length+'）'); return; }
    if(want.name===cur){ toast('已经是 '+want.name); return; }
    if(!confirm('切换 4090 引擎到 '+(want.label||want.name)+'？会重启引擎，约 1 分钟不可用。')) return;
    toast('正在切换 4090 引擎…');
    try{ const r2=await fetch('/api/engine-mode?m='+encodeURIComponent(want.name),{method:'POST'}); const k=await r2.json(); toast(k.ok?('已切换 '+want.name+'，引擎重启中（约 1 分钟）'):('切换失败：'+(k.error||''))); setTimeout(loadEngMode, 3000); }catch(e){ toast('切换失败：'+e.message); }
  }).catch(()=>{});
};
$('benchBtn').onclick=async function(){
  const b=$('benchBtn'); if(b.disabled) return; b.disabled=true; $('benchOut').textContent='跑分中…（约 20 s，3×400 token）';
  try{ const r=await fetch('/api/bench',{method:'POST'}); const j=await r.json();
    if(j.ok){ const runs=(j.runs||[]).map(x=>Number(x.tok_s).toFixed(1)).join(' / '); $('benchOut').textContent='跑分：中位 '+Number(j.median).toFixed(1)+' tok/s（'+runs+'）'; toast('跑分完成：中位 '+Number(j.median).toFixed(1)+' tok/s'); }
    else { $('benchOut').textContent='跑分失败 '+String(j.out||j.error||j.code||'').slice(-160); toast('跑分失败'); }
  }catch(e){ $('benchOut').textContent='跑分失败 '+e.message; }
  b.disabled=false;
};

$('optBtn').onclick=async function(){
  const b=$('optBtn'); if(b.disabled) return; b.disabled=true;
  const out=$('benchOut'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
  const waitLoaded=async()=>{ for(let i=0;i<100;i++){ await sleep(3000); try{ const s=await (await fetch('/api/status',{cache:'no-store'})).json(); if(s.health&&s.health.loaded===true) return true; }catch(e){} } return false; };
  try{
    out.textContent='一键优化：测当前速度…（约 20 s）';
    let j=await (await fetch('/api/optimize',{method:'POST'})).json();
    if(!j.ok){ out.textContent='一键优化失败 '+String(j.out||j.error||'').slice(-150); b.disabled=false; return; }
    const r=j.report||{}; const before=(r.bench&&r.bench.median)||null;
    out.textContent='一键优化：当前 '+(before!=null?before.toFixed(1):'–')+' tok/s · '+r.profile+' · 推荐预设：'+(r.preset||'无');
    if(r.preset && r.preset!==j.active){
      toast('一键优化：应用推荐预设「'+r.preset+'」并重启…');
      const a=await (await fetch('/api/presets/apply?name='+encodeURIComponent(r.preset),{method:'POST'})).json();
      if(!a.ok){ out.textContent='一键优化：应用预设失败 '+String(a.error||''); b.disabled=false; return; }
      await sleep(6000); const ok=await waitLoaded();
      if(!ok){ out.textContent='一键优化：应用「'+r.preset+'」后等加载超时（3 分钟）'; b.disabled=false; return; }
      let j2=await (await fetch('/api/optimize',{method:'POST'})).json();
      const r2=j2.report||{}; const after=(r2.bench&&r2.bench.median)||null;
      let msg='一键优化：'+before+' → '+(after!=null?after.toFixed(1):'–')+' tok/s（预设「'+r.preset+'」）';
      if(after!=null && before!=null && after < before*0.97 && j.active){
        await fetch('/api/presets/apply?name='+encodeURIComponent(j.active),{method:'POST'});
        await sleep(6000); await waitLoaded();
        msg+=' —— 没更快，已回滚到「'+j.active+'」';
      }
      out.textContent=msg; toast(msg); loadPresets();
    } else {
      toast('一键优化：'+out.textContent);
    }
  }catch(e){ out.textContent='一键优化失败 '+e.message; }
  b.disabled=false;
};
loadEngMode(); setInterval(loadEngMode, 15000);
async function loadPresets(){ try{ const j=await (await fetch('/api/presets',{cache:'no-store'})).json(); const sel=$('presetSel'); if(!sel) return; const cur=sel.value; sel.innerHTML=(j.presets||[]).map(function(n){return '<option>'+n+'</option>'}).join(''); sel.value=(j.active&&(j.presets||[]).indexOf(j.active)>=0)?j.active:(cur||(j.presets||[])[0]||''); }catch(e){} }
if($('presetSel')) $('presetSel').onchange=async function(){ const name=this.value; if(!confirm('应用预设「'+name+'」？会改参数并重启引擎（约 1 分钟）')) { loadPresets(); return; } toast('正在应用预设并重启…'); try{ const j=await (await fetch('/api/presets/apply?name='+encodeURIComponent(name),{method:'POST'})).json(); toast(j.ok?('已应用 '+name+'，引擎重启中'):('应用失败：'+(j.error||''))); }catch(e){ toast('应用失败：'+e.message); } setTimeout(loadPresets, 3000); };
if($('presetSave')) $('presetSave').onclick=async function(){ const name=prompt('预设名字：'); if(!name) return; try{ const j=await (await fetch('/api/presets/save?name='+encodeURIComponent(name.trim()),{method:'POST'})).json(); toast(j.ok?('已保存预设 '+j.saved):('保存失败：'+(j.error||''))); setTimeout(loadPresets, 500); }catch(e){ toast('保存失败：'+e.message); } };
loadPresets(); setInterval(loadPresets, 30000);
    $('dyFix').onclick=dyFix;
$('dyRecheck').onclick=dyTick;
$('dyOpen').onclick=()=>{ fetch('/api/dayu/open',{method:'POST'}) };
$('dyLive').onclick=()=>{ window.open('http://127.0.0.1:8787/','_blank') };
dyTick();setInterval(dyTick,8000);
</script>
<script>
// 4090 特供版：隐藏 2060 专用按钮（一键优化 / 极速稳准档 / 预设 / 大肥鱼工作台）
try { ['optBtn','modeSpeed','modeQuality','presetSel','presetSave'].forEach(function(id){ var el=document.getElementById(id); if (el) el.style.display='none'; }); var mb=document.querySelector('.modebar'); if(mb) mb.style.display='none'; var sd=document.querySelector('.side'); if(sd) sd.style.display='none'; } catch(e) {}
</script>
</body></html>`;

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/status')) {
    const s = await status();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(s));
    return;
  }
   if (req.url.startsWith('/api/engine/stop')) {
        const okSpawn = bfe(['stop']);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: okSpawn, steps: [okSpawn ? '已调用 bfe_engine.py stop：停 8083 的 4090 引擎' : 'spawn bfe_engine.py 失败'] }));
        return;
      }
      if (req.url.startsWith('/api/engine/start')) {
        const el = engineList();
        let name = '';
        if (el.active && el.engines.some((x) => x.name === el.active)) name = el.active;
        if (!name && el.engines.some((x) => x.name === 'seppia070')) name = 'seppia070';
        if (!name && el.engines[0]) name = el.engines[0].name;
        if (!name) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, steps: ['没有可用的 4090 引擎配置: ' + BFE_CFG_DIR] })); return; }
        const okSpawn = bfe(['use', name, '--no-smoke']);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: okSpawn, steps: [okSpawn ? ('已调用 bfe_engine.py use ' + name + '（停旧 → 起新 → 等 /health → smoke）') : 'spawn bfe_engine.py 失败'] }));
        return;
      }
      if (req.url === '/api/presets' || req.url.startsWith('/api/presets?') || req.url.startsWith('/api/presets/')) {
    const PF = 'D:\\HarnessWork\\kvmem\\presets.json';
    const AF = 'D:\\HarnessWork\\kvmem\\.preset-active';
    const TF = 'D:\\HarnessWork\\_upstream\\poly15\\strata-native-8083.json';
    const readPresets = () => { try { return JSON.parse((fs.readFileSync(PF, 'utf8') || '{}').replace(/^\uFEFF/, '')); } catch (e) { return {}; } };
    const readActive = () => { try { return fs.readFileSync(AF, 'utf8').trim(); } catch (e) { return ''; } };
    const u = new URL(req.url, 'http://x');
    if (req.method === 'POST' && u.pathname === '/api/presets/save') {
      const name = (u.searchParams.get('name') || '').trim();
      if (!name) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'name required' })); return; }
      try {
        const tpl = JSON.parse(fs.readFileSync(TF, 'utf8').replace(/^\uFEFF/, ''));
        const all = readPresets();
        all.native = Array.isArray(all.native) ? all.native : [];
        const entry = { name: name, args: tpl.args };
        const idx = all.native.findIndex((x) => x.name === name);
        if (idx >= 0) all.native[idx] = entry; else all.native.push(entry);
        fs.writeFileSync(PF, JSON.stringify(all, null, 2), 'utf8');
        fs.writeFileSync(AF, name, 'utf8');
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: true, saved: name }));
      } catch (e) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: String(e.message || e) })); }
      return;
    }
    if (req.method === 'POST' && u.pathname === '/api/presets/apply') {
      const name = u.searchParams.get('name') || '';
      const all = readPresets();
      const p = (all.native || []).find((x) => x.name === name);
      if (!p) { res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'preset not found' })); return; }
      try {
        const tpl = JSON.parse(fs.readFileSync(TF, 'utf8').replace(/^\uFEFF/, ''));
        if (Array.isArray(p.args)) { tpl.args = p.args.slice(); }
        else {
          const ov = p.overrides || {}; const a = Array.isArray(tpl.args) ? tpl.args : [];
          for (const k of Object.keys(ov)) {
            const i = a.indexOf(k);
            if (ov[k] == null) { if (i >= 0) a.splice(i, 2); }
            else if (i >= 0) a[i + 1] = String(ov[k]);
            else a.push(k, String(ov[k]));
          }
          tpl.args = a;
        }
        fs.writeFileSync(TF, JSON.stringify(tpl, null, 1), 'utf8');
        fs.writeFileSync(AF, name, 'utf8');
        fs.writeFileSync('D:\\HarnessWork\\kvmem\\.engine-mode', 'native', 'utf8');
      } catch (e) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: String(e.message || e) })); return; }
      await new Promise((resolve) => {
        const cmd = "Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue | Stop-Process -Force; " +
          "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*serve.server*' -or $_.CommandLine -like '*tools\\polystrata\\server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
        const p2 = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true });
        p2.on('close', () => resolve()); setTimeout(resolve, 15000);
      });
      await new Promise((resolve) => { const p3 = spawn('schtasks.exe', ['/Run', '/TN', 'KVMem-Engine'], { windowsHide: true }); p3.on('close', () => resolve()); setTimeout(resolve, 8000); });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: true, applied: name }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, presets: (readPresets().native || []).map((x) => x.name), active: readActive() }));
    return;
  }
  if (req.url === '/api/engine-mode' || req.url.startsWith('/api/engine-mode?')) {
    const el = engineList();
    if (req.method === 'POST') {
      const want = new URL(req.url, 'http://x').searchParams.get('m');
      if (!el.engines.some((x) => x.name === want)) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: '未知引擎（只列 configs/rtx4090-24gb 的 4090 引擎）' })); return; }
      if (want === el.active) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: true, mode: want, already: true })); return; }
      const okSpawn = bfe(['use', want, '--no-smoke']);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: okSpawn, mode: want, switching: okSpawn }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, mode: el.active, engines: el.engines }));
    return;
  }
  if (req.url === '/api/optimize' || req.url.startsWith('/api/optimize?')) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: '4090 特供版：一键优化是 2060 的 KVMem 专用功能，已停用' }));
    return;
  }
  if (req.url === '/api/optimize' || req.url.startsWith('/api/optimize?')) {
    const OPT = 'D:\\HarnessWork\\dafeiyu-engine\\tools\\optimize.mjs';
    const p = spawn(process.execPath, [OPT, '--port', '8083', '--json'], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (c) => { out += c.toString('utf8'); });
    p.stderr.on('data', (c) => { out += c.toString('utf8'); });
    p.on('close', (code) => {
      let j = null;
      try { const lines = out.trim().split('\n'); j = JSON.parse(lines[lines.length - 1]); } catch {}
      let active = '';
      try { active = fs.readFileSync('D:\\HarnessWork\\kvmem\\.preset-active', 'utf8').trim(); } catch {}
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      if (j) res.end(JSON.stringify({ ok: true, report: j, active }));
      else res.end(JSON.stringify({ ok: false, code, out: out.slice(-600) }));
    });
    return;
  }
  if (req.url === '/api/bench' || req.url.startsWith('/api/bench?')) {
    const BFE_BENCH = process.env.BFE_BENCH || 'D:\\dsh_work\\solo\\comfyui_researcher\\tools\\bench_fair.py';
    const out = process.env.BFE_BENCH_OUT || 'D:\\dsh_work\\solo\\comfyui_researcher\\bench\\fair\\dashboard-last.json';
    const p = spawn(BFE_PY, [BFE_BENCH, '--tag', 'dashboard-4090', '--rounds', '5', '--warmup', '2', '--max-tokens', '100', '--out', out], { windowsHide: true });
    let so = '';
    p.stdout.on('data', (c) => { so += c.toString('utf8'); });
    p.stderr.on('data', (c) => { so += c.toString('utf8'); });
    p.on('close', (code) => {
      let j = null;
      try { j = JSON.parse(fs.readFileSync(out, 'utf8')); } catch {}
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      if (j && j.summary) {
        const rows = (j.rows || []).filter((x) => x.ok && typeof x.decode_tps === 'number').map((x) => x.decode_tps.toFixed(1));
        res.end(JSON.stringify({ ok: true, median: j.summary.median, mean: j.summary.mean, runs: rows, n: j.summary.n }));
      } else {
        res.end(JSON.stringify({ ok: false, code, out: so.slice(-600) }));
      }
    });
    return;
  }
  if (req.url === '/api/mode' || req.url.startsWith('/api/mode?')) {
    let engineMode = 'kvmem';
    try { engineMode = ((fs.readFileSync('D:\\HarnessWork\\kvmem\\.engine-mode', 'utf8') || 'kvmem').trim().toLowerCase()); } catch {}
    if (engineMode === 'native') {
      if (req.method === 'POST') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, mode: 'native', error: 'native poly.15 mode: defer-rank switch is not available' })); return; }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ mode: 'native', deferRank: null })); return;
    }
    const LAUNCHER = 'D:\\HarnessWork\\kvmem\\start-kvmem-8083.ps1';
    const readMode = () => {
      try {
        const s = fs.readFileSync(LAUNCHER, 'utf8');
        const m = s.match(/--defer-rank',\s*'(\d+)'/);
        const n = m ? Number(m[1]) : null;
        return { deferRank: n, mode: n === 2 ? 'speed' : (n === 4 ? 'quality' : 'custom') };
      } catch (e) { return { deferRank: null, mode: 'unknown', error: e.message }; }
    };
    if (req.method === 'POST') {
      const want = new URL(req.url, 'http://x').searchParams.get('m');
      const rank = want === 'speed' ? 2 : (want === 'quality' ? 4 : null);
      if (!rank) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'm must be speed|quality' })); return; }
      const steps = [];
      try {
        let s = fs.readFileSync(LAUNCHER, 'utf8');
        s = s.replace(/--defer-rank',\s*'(\d+)'/, "--defer-rank','" + rank + "'");
        fs.writeFileSync(LAUNCHER, s, 'utf8');
        steps.push('launcher -> --defer-rank ' + rank);
      } catch (e) { steps.push('write failed: ' + e.message); }
      await new Promise((resolve) => {
        const cmd = "Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue | Stop-Process -Force; " +
          "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*kvmem*server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
        const p = spawn('powershell.exe', ['-NoProfile','-ExecutionPolicy','Bypass','-Command', cmd], { windowsHide: true });
        p.on('close', () => resolve());
        setTimeout(resolve, 15000);
      });
      steps.push('engine stopped');
      await new Promise((resolve) => {
        const p = spawn('schtasks.exe', ['/Run','/TN','KVMem-Engine'], { windowsHide: true });
        p.on('close', () => resolve());
        setTimeout(resolve, 8000);
      });
      steps.push('restart requested via KVMem-Engine');
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(Object.assign({ ok: true, steps }, readMode())));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(readMode()));
    return;
  }
  if (req.url.startsWith('/api/dayu') && process.env.BFE_DAYU !== '1') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ disabled: true, error: '大肥鱼工作台默认关闭（开源版）；本机要显示请设环境变量 BFE_DAYU=1 后重启 dashboard' }));
    return;
  }
  if (req.url.startsWith('/api/dayu/fix')) {
    const steps = [];
    const run = (file, args, label) => new Promise((resolve) => {
      const p = spawn(file, args, { windowsHide: true });
      let out = '';
      p.stdout.on('data', (c) => { out += c.toString('utf8'); });
      p.stderr.on('data', (c) => { out += c.toString('utf8'); });
      p.on('close', () => { steps.push(label + ' → ' + (out.trim() || 'ok')); resolve(); });
      p.on('error', (e) => { steps.push(label + ' → ' + e.message); resolve(); });
    });
    await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; & 'D:\\HarnessWork\\dafeiyu2\\workbench\\workbench.ps1' -Cmd start"], '大肥鱼服务');
    await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; $ProgressPreference='SilentlyContinue'; & 'D:\\HarnessWork\\live-room\\tools\\watchdog.ps1' 2>$null; '直播台/语音已检查'"], '直播台/语音');
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, steps }));
    return;
  }
  if (req.url.startsWith('/api/dayu/open')) {
    try {
      spawn('cmd.exe', ['/c', 'start', '', 'D:\\HarnessWork\\dafeiyu2\\workbench\\启动工作台.bat'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: String(e.message || e) }));
    }
    return;
  }
  if (req.url.startsWith('/api/dayu')) {
    const ports = {};
    const portOk = (p) => new Promise((resolve) => {
      const s = net.connect({ host: '127.0.0.1', port: p });
      s.setTimeout(400);
      s.on('connect', () => { s.destroy(); resolve(true); });
      s.on('timeout', () => { s.destroy(); resolve(false); });
      s.on('error', () => resolve(false));
    });
    const [core, bridge, live, tts, shim] = await Promise.all([7400, 7401, 8787, 8081, 8090].map(portOk));
    ports.core = core; ports.bridge = bridge; ports.live = live; ports.tts = tts; ports.shim = shim;
    let health = null, status = null;
    try { health = await (await fetch('http://127.0.0.1:7400/health')).json(); } catch {}
    try { status = await (await fetch('http://127.0.0.1:7401/status')).json(); } catch {}
    let qq = null;
    try {
      const out = await new Promise((resolve) => {
        const p = spawn('tasklist', ['/FI', 'IMAGENAME eq QQ.exe', '/NH'], { windowsHide: true });
        let s = ''; p.stdout.on('data', (c) => { s += c.toString(); }); p.on('close', () => resolve(s)); p.on('error', () => resolve(''));
      });
      qq = (out.match(/QQ\.exe/g) || []).length;
    } catch {}
    const h = { ...(health || {}), qq };
    const ok = core && bridge && live && tts && shim && qq > 0;
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok, ports, health: h, status, checkedAt: Date.now() }));
    return;
  }
  if (req.url.startsWith('/api/models')) {
    const list = listModels();
    let act = null;
    try { act = await activeModel(); } catch {}
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    const only = list.length === 1 ? list[0].id : null;
    const eff = act || only;
    res.end(JSON.stringify({ models: list.map((m) => ({ ...m, active: eff ? m.id === eff : false })), activeModel: eff }));
    return;
  }
  if (req.url.startsWith('/api/model') && req.method === 'POST') {
    const bufs = [];
    for await (const c of req) bufs.push(c);
    let body = {};
    try { body = JSON.parse(Buffer.concat(bufs).toString('utf8') || '{}'); } catch { body = {}; }
    const id = String(body.id || '');
    const ok = listModels().some((m) => m.id === id);
    if (!ok) {
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'unknown model: ' + id }));
      return;
    }
    try {
      const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'D:\\HarnessWork\\kvmem\\switch-model.ps1', '-Model', id], {
        detached: true, stdio: 'ignore', windowsHide: true,
      });
      ps.unref();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, switching: id }));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: String((e && e.message) || e) }));
    }
    return;
  }
  if (req.url.startsWith('/api/chat')) {
    const bufs = [];
    for await (const c of req) bufs.push(c);
    let body = {};
    try { body = JSON.parse(Buffer.concat(bufs).toString('utf8') || '{}'); } catch { body = {}; }
    const payload = {
      model: 'x',
      messages: Array.isArray(body.messages) ? body.messages : [],
      max_tokens: Number(body.max_tokens) || 1024,
      temperature: typeof body.temperature === 'number' ? body.temperature : 0.7,
      stream: true,
      chat_template_kwargs: { enable_thinking: !!body.think }
    };
    try {
      const up = await fetch(API + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      res.writeHead(up.status, {
        'content-type': up.headers.get('content-type') || 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store'
      });
      if (up.body) { for await (const c of up.body) res.write(Buffer.from(c)); }
      res.end();
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: String(e && e.message || e) }));
    }
    return;
  }
  if (req.url.startsWith('/chat')) {
    try {
      const page = fs.readFileSync(CHAT_HTML);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(page);
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('chat.html missing');
    }
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGE);
});

server.listen(PORT, HOST, () => console.log('KVMem monitor v3 -> http://' + HOST + ':' + PORT + '/'));
