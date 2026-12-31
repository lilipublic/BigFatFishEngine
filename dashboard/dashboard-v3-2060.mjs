// KVMem 监控面板 v3 —— 直接吃引擎的 /metrics JSON（一次请求拿全量）
// 启动: node dashboard-v3.mjs   → http://127.0.0.1:8095/
import http from 'node:http';
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 8095);
const HOST = '127.0.0.1';
const API = 'http://127.0.0.1:8083';

// ---- portable paths (v1.6.168): dev machine (kvmem watchdog) vs one-click deployment (BigFatFish2060) ----
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const INSTALL_DIR = process.env.BFE_INSTALL_DIR || (path.basename(REPO_ROOT) === 'repo' ? path.dirname(REPO_ROOT) : path.join(os.homedir(), 'BigFatFish2060'));
function resolveKvmemDir() {
  const DEPLOYED_TMP = path.basename(REPO_ROOT) === 'repo' && !!INSTALL_DIR && path.resolve(REPO_ROOT) === path.resolve(path.join(INSTALL_DIR, 'repo'));
  const cands = [process.env.BFE_KVMEM, DEPLOYED_TMP ? '' : 'D:\\HarnessWork\\kvmem', path.join(INSTALL_DIR, 'kvmem')].filter(Boolean);
  for (const d of cands) { try { if (fs.existsSync(d)) return d; } catch (e) {} }
  return process.env.BFE_KVMEM || (path.basename(REPO_ROOT) === 'repo' ? path.join(INSTALL_DIR, 'kvmem') : 'D:\\HarnessWork\\kvmem');
}
const KVMEM_DIR = resolveKvmemDir();
const kvPath = (...parts) => path.join(KVMEM_DIR, ...parts);
const WLOG = kvPath('watchdog-8083.log');

const MODEL_ROOTS = ['C:\\kvmem-models', kvPath('models'), path.join(INSTALL_DIR, 'models')];

// ---- portable repo/tool/template paths (v1.6.169): the same panel runs from a git clone (dev) and from
// <InstallDir>\repo (one-click deployment: no .git, only the deploy files). Do not assume author paths.
const DEV_REPO = 'D:\\HarnessWork\\dafeiyu-engine';
const DEPLOYED = path.basename(REPO_ROOT) === 'repo' && !!INSTALL_DIR && path.resolve(REPO_ROOT) === path.resolve(path.join(INSTALL_DIR, 'repo'));
const DAYU_ROOT = process.env.BFE_DAYU_ROOT || 'D:\\HarnessWork';
function isGitDir(d) { try { return !!(d && fs.existsSync(path.join(d, '.git'))); } catch (e) { return false; } }
function resolveRepoDir() {
  for (const d of [process.env.BFE_REPO, REPO_ROOT, DEPLOYED ? '' : DEV_REPO]) { if (isGitDir(d)) return d; }
  return '';
}
function firstExistingFile(cands) { for (const p of cands) { try { if (p && fs.existsSync(p)) return p; } catch (e) {} } return ''; }
function resolveNativeTemplate() {
  const cands = [process.env.BFE_NATIVE_TEMPLATE];
  if (DEPLOYED) {
    // deployment: the live config written by oneclick has the real paths (repo configs/rtx2060-6gb/*.json are authored
    // on the dev machine and still contain C:\kvmem-models / D:\HarnessWork paths -> only a last-resort fallback)
    cands.push(path.join(INSTALL_DIR, 'config', 'native-8083.json'));
  } else {
    cands.push('D:\\HarnessWork\\_upstream\\poly15\\strata-native-8083.json', path.join(DEV_REPO, 'configs', 'rtx2060-6gb', 'native-8083.json'), path.join(INSTALL_DIR, 'config', 'native-8083.json'));
  }
  cands.push(path.join(REPO_ROOT, 'configs', 'rtx2060-6gb', 'native-8083.json'));
  return firstExistingFile(cands);
}
function resolveRepoTool(name) {
  return firstExistingFile([path.join(REPO_ROOT, 'tools', name), DEPLOYED ? '' : path.join(DEV_REPO, 'tools', name)]);
}
const SCRIPT_PATH = path.resolve(process.argv[1] || fileURLToPath(import.meta.url));
const RESTART_PS1 = firstExistingFile([path.join(REPO_ROOT, 'deploy', 'start-2060.ps1'), path.join(INSTALL_DIR, 'repo', 'deploy', 'start-2060.ps1')]);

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
    const p = fs.readFileSync(kvPath('.last-model'), 'utf8').trim();
    if (p && fs.existsSync(p)) return p;
  } catch {}
  // 2) 引擎自报的 /v1/models id（可能是别名）
  const r = await get('/v1/models');
  const id = r.json && r.json.data && r.json.data[0] && r.json.data[0].id;
  if (typeof id === 'string' && /\.gguf$/i.test(id)) return id;
  return null;
}

const startedAt = Date.now();
import { fileURLToPath as __fup } from 'node:url';
const CHAT_HTML = process.env.BFE_CHAT_HTML || __fup(new URL('./chat.html', import.meta.url));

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
let lastHwAt = 0;
let lastMetricsAt = 0;

// --- Independent host telemetry -------------------------------------------
// Engine /metrics.hardware is only used for NVML-only extras (temp / power /
// GPU util). Memory, CPU and dedicated VRAM come from the OS itself:
//   * RAM/CPU : Node os (GlobalMemoryStatusEx + per-core tick deltas)
//   * VRAM    : Windows WDDM counter \GPU Adapter Memory(*)\Dedicated Usage
//               (nvidia-smi / NVML is broken on this unlocked RTX 2060)
// The adapter total is read once from the display class registry key.
const ENGINE_MODE_FILE = kvPath('.engine-mode');
function readEngineMode() {
  try { return (fs.readFileSync(ENGINE_MODE_FILE, 'utf8').trim().toLowerCase() || 'kvmem'); } catch { return DEPLOYED ? 'native' : 'unknown'; }
}

let sysVram = { used: null, total: null, at: 0, instance: null, error: null };
let sysCpu = { pct: null, at: 0 };
let cpuLast = null;
function sampleCpu() {
  const cs = os.cpus();
  let idle = 0, total = 0;
  for (const c of cs) {
    for (const k of ['user', 'nice', 'sys', 'idle', 'irq']) total += c.times[k] || 0;
    idle += c.times.idle || 0;
  }
  if (cpuLast) {
    const dt = total - cpuLast.total, di = idle - cpuLast.idle;
    if (dt > 0) sysCpu = { pct: Math.max(0, Math.min(100, 100 * (1 - di / dt))), at: Date.now() };
  }
  cpuLast = { total, idle };
}
sampleCpu();
setInterval(sampleCpu, 1000).unref();

function readGpuTotalBytes() {
  try {
    const key = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
    const out = execFileSync('reg.exe', ['query', key, '/s', '/v', 'HardwareInformation.qwMemorySize'],
      { windowsHide: true, timeout: 4000 }).toString();
    const m = out.match(/HardwareInformation\.qwMemorySize\s+REG_\w+\s+0x([0-9a-fA-F]+)/);
    if (m) return Number.parseInt(m[1], 16);
  } catch {}
  return null;
}
sysVram.total = readGpuTotalBytes();

function startVramSampler() {
  if (process.platform !== 'win32') return;
  const script = "$ErrorActionPreference='SilentlyContinue'; while($true){ $s=(Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples | Sort-Object CookedValue -Descending | Select-Object -First 1; if($s){ [Console]::Out.WriteLine(('{0}|{1}' -f $s.CookedValue,$s.InstanceName)); [Console]::Out.Flush() }; Start-Sleep -Milliseconds 2000 }";
  let child;
  try {
    child = spawn('powershell.exe', ['-NoProfile', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { sysVram.error = String(e.message || e); return; }
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      const m = line.match(/^([0-9.]+)\|(.*)$/);
      if (!m) continue;
      const v = Number(m[1]);
      if (Number.isFinite(v)) {
        sysVram.used = v; sysVram.instance = m[2]; sysVram.at = Date.now(); sysVram.error = null;
      }
    }
  });
  child.stderr.on('data', () => {});
  child.on('exit', () => { const t = setTimeout(startVramSampler, 5000); if (t.unref) t.unref(); });
  child.on('error', (e) => { sysVram.error = String(e.message || e); });
}
startVramSampler();

function sysInfo() {
  const total = os.totalmem(), free = os.freemem();
  return {
    memTotalBytes: total,
    memFreeBytes: free,
    memUsedBytes: total - free,
    cpuPercent: sysCpu.pct,
    cpuModel: (os.cpus()[0] || {}).model || null,
    cpuCount: os.cpus().length,
    vramUsedBytes: sysVram.used,
    vramTotalBytes: sysVram.total || lastHw.gpu_mem_total || null,
    vramAt: sysVram.at || null,
    vramInstance: sysVram.instance || null,
    vramError: sysVram.error || null,
    sampledAt: Date.now(),
  };
}
const REQ_FILE = kvPath('monitor', 'requests.jsonl');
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

async function status() {
  const m = await get('/metrics');
  const h = await get('/health');
  const d = m.json || {};
  const hist = d.history || {};
  if (m.ok) lastMetricsAt = Date.now();
  if (m.ok && d.hardware) {
    lastHw = mergeHw(lastHw, d.hardware);
    lastHwAt = Date.now();
  }
  return {
    now: Date.now(),
    up: m.ok && h.ok && !(h.json && h.json.loaded === false),
    starting: (function () { if (m.ok && h.ok && !(h.json && h.json.loaded === false)) return false; try { const o = execFileSync('tasklist.exe', ['/NH', '/FI', 'IMAGENAME eq strata-poly.exe'], { windowsHide: true, timeout: 1500 }).toString(); return /strata-poly\.exe/i.test(o); } catch (e) { return false; } })(),
    model: await activeModel(),
    models: listModels(),
    health: h.json || null,
    mode: readEngineMode(),
    sys: sysInfo(),
    engine: (function () {
      const e = (lastEngine = mergeHw(lastEngine, d.engine));
      const f = d.engine || {};
      // native PolyStrata has no KVMem fields: drop stale values instead of merging them forever
      if (!('kvmem_budget' in f)) { delete e.kvmem_budget; delete e.kvmem_reserve; delete e.kvmem_host_mib; delete e.kvmem_sessions; delete e.kv_type; }
      return e;
    })(),
    live: (lastLive = mergeHw(lastLive, d.live)),
    hardware: lastHw,
    hardwareAt: lastHwAt || null,
    hardwareFreshMs: lastHwAt ? (Date.now() - lastHwAt) : null,
    metricsAt: lastMetricsAt || null,
    totals: (lastTotals = mergeHw(lastTotals, d.totals)),
    requests: (pushReqs(d.requests), reqLog.slice(0, 400)),
    static: d.hardware_static || {},
    history: { tok_s: (hist.tok_s || []).slice(-60) },
    watchdog: tail(WLOG, 4),
    panelUptimeSec: Math.round((Date.now() - startedAt) / 1000),
  };
}

// Poll the engine even when no browser tab is open: /metrics.requests is a
// 12-entry ring, so an idle panel used to miss most requests until the user
// opened it. One shared cache also keeps /api/status from stampeding the engine.
let statusCache = null;
let statusBusy = false;
async function refreshStatus() {
  if (statusBusy) return;
  statusBusy = true;
  try { statusCache = await status(); } catch {} finally { statusBusy = false; }
}
setInterval(refreshStatus, 1000).unref();

const PAGE = String.raw`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>大肥鱼引擎 · 8083 监控</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0b0e13;--panel:#131820;--panel2:#171d27;--line:#202834;--line2:#2a3442;--fg:#e8eef6;--fg2:#b6c2d2;--mut:#7d8b9e;--acc:#5b9dff;--acc2:#8b6bff;--ok:#39d98a;--warn:#ffb020;--bad:#ff5d5d}
*{box-sizing:border-box}html,body{margin:0}
body{background:radial-gradient(1200px 600px at 15% -10%,rgba(91,157,255,.10),transparent 60%),radial-gradient(900px 500px at 90% 0%,rgba(139,107,255,.08),transparent 55%),var(--bg);color:var(--fg);font:14px/1.55 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1600px;margin:0 auto;padding:22px 24px 40px;display:flex;gap:16px;align-items:flex-start}
.main{flex:1;min-width:0}
.btn2{display:inline-flex;align-items:center;gap:6px;border:1px solid #2b3546;background:#1a212c;color:#c7d2de;font-weight:600;font-size:12.5px;padding:9px 12px;border-radius:10px;cursor:pointer;white-space:nowrap}
  .btn2:hover:not(:disabled){border-color:#3a4a63;color:#fff;background:#1f2734}
  .btn2:disabled{opacity:.38;cursor:default}
  .btn2.tier-on{border-color:rgba(57,217,138,.55);background:rgba(57,217,138,.10);color:#9ff0c4}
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
  .src{font:10.5px/1.2 ui-monospace,Consolas,monospace;color:var(--mut);font-weight:500;letter-spacing:0;text-transform:none;margin-left:6px;white-space:nowrap}
  .live.off{color:#8b96a8;background:rgba(255,255,255,.04);border-color:var(--line2)}
  .live.off i{background:#7d8b9e;animation:none;box-shadow:none}
  .foot{margin-top:14px;padding:10px 2px 0;border-top:1px solid var(--line);font-size:11px;line-height:1.75;color:#65758a}
  .foot b{color:#8ea0b8;font-weight:600}
  .foot span{white-space:nowrap}
  .rowhint{font-size:11px;color:var(--mut);font-weight:400}
</style></head><body><div class="wrap">
<div class="main">
<header>
  <div class="logo">K</div>
  <div class="ttl"><div class="t1">大肥鱼引擎 · Qwen4-35B-A3B</div><div class="t2" id="sub">BigFatFish Engine · 8083</div></div>
  <span class="pill" id="pill"><span class="dot"></span><span id="pillTxt">连接中</span></span>
  <span class="tag" id="upt" title="面板进程本次运行时长">–</span><span class="tag" id="clock" title="服务器当前时间">–</span>
  <span class="spacer"></span>
  <a class="cta" href="/chat" target="_blank"><span class="cta-ico">💬</span><span>打开聊天<small>流式 · Qwen4</small></span></a>
  <div class="tools">
    <button class="btn2" id="engStart" title="启动大肥鱼引擎">▶ 启动引擎</button>
    <button class="btn2 stop" id="engStop" title="终止大肥鱼引擎（同时暂停看门狗）">⏹ 终止引擎</button>
    <button class="btn2" id="benchBtn" title="跑一次 m400 基准（3×400 token），显示中位 tok/s">⏱ 跑分</button>
    <button class="btn2" id="optBtn" title="诊断建议：跑一次 m400 测速并给出建议，只报告不改配置">🩺 诊断建议</button>
    <button class="btn2" id="updateBtn" title="一键更新：从 GitHub 仓库拉取最新版本（git pull origin main）并同步面板文件">⬇ 一键更新</button>
    <button class="btn2" id="engMode" title="切换推理引擎（写 .engine-mode 后重启，约 1 分钟）">引擎 –</button>
    <span id="ctxBar" style="display:inline-flex;gap:4px;margin-left:6px"></span>
    <div class="modebar" id="modeBar" style="display:none"><button class="modebtn" id="modeSpeed">⚡ 极速</button><button class="modebtn" id="modeQuality">🎯 稳准</button></div>
  </div>
</header>
<div class="grid">
  <div class="card c6">
    <div class="hd">
      <div class="k">解码速度 <span class="src" id="tpsMode">近 8 次 ≥50 token 请求中位</span></div>
      <div style="display:flex;align-items:center;gap:10px">
        <span class="live off" id="liveBadge"><i></i>空闲</span>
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
    <div><div class="k">专家缓存命中</div><div class="sub" id="hitSub">最近一次请求</div></div>
  </div>
  <div class="card c3">
    <div class="k">上下文上限</div>
    <div class="big" id="ctx">–<span>tokens</span></div>
    <div class="sub" id="ctxSub">–</div>
    <div class="chips" id="kvchips"></div>
  </div>
  <div class="card c3" title="专用显存占用来自 Windows WDDM 性能计数器；温度/功耗/GPU 利用率来自引擎 NVML 采样"><div class="k">显存（专用）</div><div class="big" id="vram">–<span>MiB</span></div>
    <div class="bar" id="vramBarWrap"><i id="vramBar"></i></div><div class="sub" id="vramSub">–</div></div>
  <div class="card c3" title="物理内存：总量/可用来自系统 API（Node os）；CPU 为全部核心 1 秒均值"><div class="k">系统内存（物理）</div><div class="big" id="ram">–<span>GiB</span></div>
    <div class="bar" id="ramBarWrap"><i id="ramBar"></i></div><div class="sub" id="ramSub">–</div></div>
  <div class="card c3"><div class="k">首字延迟 TTFT</div><div class="big" id="ttft">–<span>s</span></div>
    <div class="sub" id="ttftSub">上一请求</div></div>
  <div class="card c3"><div class="k">累计输出</div><div class="big" id="tot">–<span>tok</span></div>
    <div class="sub" id="totSub">–</div></div>
  <div class="card c7">
    <div class="hd"><div class="k">最近请求 <span class="rowhint" id="reqHint"></span></div><span class="tag" id="reqTag">–</span></div>
    <div class="reqwrap"><table><thead><tr><th>时间</th><th>提示 tok</th><th>输出 tok</th><th>解码 tok/s</th><th>专家命中</th><th>耗时</th></tr></thead>
    <tbody id="rows"><tr><td colspan="6" style="color:var(--mut)">暂无请求</td></tr></tbody></table></div>
  </div>
  <div class="card c5">
    <div class="k">引擎参数</div>
    <div class="chips" id="engChips"></div>
    <div class="chips" id="hwInfo" style="margin-top:8px"></div>
    <div class="k" style="margin-top:16px">看门狗 <span class="src">日志最近 4 行（可能不是本次）</span></div>
    <pre id="wlog">–</pre>
  </div>
</div>
<div class="foot" id="srcNote">
  <b>数据口径</b>：<span>解码 / 缓存 / 请求 / 累计 / 上下文 = 引擎 <code>/metrics</code> 实测</span> · <span>内存 / CPU = Windows 系统 API</span> · <span>显存 = Windows GPU Adapter Memory 专用占用（WDDM）</span> · <span>GPU 利用率/温度/功耗 = 引擎 NVML 采样（引擎停止时不显示）</span> · <span id="srcAt">采样 –</span>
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
function effTps(r){
  if(!r) return 0;
  const dec=Number(r.decode_tok_s);
  if(dec>0) return dec;
  const out=Number(r.output_tokens)||0, dur=Number(r.duration_s)||0, pms=Number(r.prompt_ms)||0;
  if(out>0&&dur>0){ const dd=dur-pms/1000; if(dd>0.2) return out/dd; }
  return 0;
}
function median(a){
  if(!a.length) return null;
  return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2;
}
async function tick(){
  try{
    const d=await (await fetch('/api/status',{cache:'no-store'})).json();
    const e=d.engine||{}, hw=d.hardware||{}, sys=d.sys||{}, live=d.live||{}, tots=d.totals||{}, reqs=d.requests||[];
    const up=!!d.up;
    $('pill').className='pill'+(up?' on':(d.starting?' wait':''));
    $('pillTxt').textContent=up?'运行中':(d.starting?'启动中':'已停止');
    $('sub').textContent=[e.engine?('engine '+e.engine):'',e.model||''].filter(Boolean).join(' · ');
    $('clock').textContent=new Date(d.now).toLocaleTimeString('zh-CN',{hour12:false});
    $('upt').textContent='面板运行 '+d.panelUptimeSec+'s';
    const since=Number(tots.since)||0;
    const inSess=function(r){ return since>0 && (Number(r.time)||0)>=since; };
    const sessReqs=reqs.filter(inSess);
    const last=sessReqs[0]||null;
    const qual=sessReqs.filter(function(r){return (r.output_tokens||0)>=50;});
    const qualVals=qual.slice(0,8).map(effTps).filter(function(v){return v>0;});
    const qualSorted=qualVals.slice().sort(function(x,y){return x-y;});
    const med8=median(qualSorted);
    const latestV=qual.length?effTps(qual[0]):null;
    const prevLatestV=qual.length>1?effTps(qual[1]):null;
    const liveActive=!!(live.state&&live.state!=='idle');
    const curLive=liveActive?(Number(live.tok_s_mean)||Number(live.tok_s)||0):0;
    const cur=curLive>0?curLive:(med8!=null?med8:(sessReqs[0]?effTps(sessReqs[0]):null));
    const badge=$('liveBadge');
    if(badge){ badge.className='live'+(liveActive?'':' off'); badge.innerHTML='<i></i>'+(liveActive?'实时':'空闲'); }
    $('tpsMode').textContent=!up&&cur!=null?'引擎已停止 · 上次数据':(curLive>0?'当前生成实时均值':(med8!=null?'近 8 次 ≥50 token 请求中位':'最近一次请求'));
    $('tps').textContent=cur==null?'–':nf(cur);
    let deltaVal=null;
    if(curLive>0){ if(latestV!=null) deltaVal=curLive-latestV; }
    else if(latestV!=null&&prevLatestV!=null) deltaVal=latestV-prevLatestV;
    const del=$('delta');
    if(deltaVal==null){ del.textContent='–'; del.className='delta'; }
    else { del.textContent=(deltaVal>=0?'▲ +':'▼ ')+deltaVal.toFixed(1)+(curLive>0?' 实时较上次':' 最新较上次'); del.className='delta'+(deltaVal>=0?' up':' down'); }
    // 只画真实请求点：本次引擎启动后最近 60 条 ≥20 token 的解码速度（时间从旧到新），
    // 正在生成时在末尾追加引擎实时均值。空闲时不重复填充假点。
    const chartPts=sessReqs.slice(0,60).filter(function(r){return (r.output_tokens||0)>=20&&effTps(r)>0;}).reverse().map(effTps);
    if(curLive>0) chartPts.push(curLive);
    const avg=chartPts.length?chartPts.reduce(function(a,b){return a+b;},0)/chartPts.length:0;
    $('chart').innerHTML=chartPts.length?line(chartPts.slice(-40),600,132,'#5b9dff',avg):'<text x="20" y="70" fill="#65758a" font-size="12">暂无 ≥20 token 的请求数据</text>';
    let sub='';
    if(curLive>0) sub+='实时均值 '+nf(curLive)+' · ';
    if(med8!=null) sub+='近 8 次（≥50 tok）中位 '+nf(med8)+' · 峰值 '+nf(Math.max.apply(null,qualVals))+' · 最新 '+nf(latestV)+' · 样本 '+qualVals.length+' 条';
    else if(sessReqs.length) sub+='本次启动尚无 ≥50 token 请求，大数字为最近一次（输出 '+(sessReqs[0].output_tokens||0)+' tok）';
    else sub='本次引擎启动后暂无已记录请求';
    sub+=' · 取引擎 decode tok/s';
    $('tpsSub').textContent=(!up&&cur!=null?'引擎未运行，显示上次数据 · ':'')+sub;
    const hit=last&&last.hit_rate!=null?Math.round(last.hit_rate*100):null;
    $('ring').style.setProperty('--p',hit||0);
    $('hit').textContent=hit==null?'–':hit+'%';
    $('ring').style.background='conic-gradient('+(hit>=40?'#39d98a':hit>=20?'#ffb020':'#ff5d5d')+' '+((hit||0))+'%,#1b2230 0)';
    $('hitSub').textContent=last?((!up?'上次引擎运行 · ':'最近一次 · ')+'提示 '+(last.prompt_tokens||0)+' tok · 前缀复用 '+((last.actual_cached_tokens!=null)?last.actual_cached_tokens:(last.reused||0))+' tok'):(reqs.length?'最近请求属于上次引擎运行，本次暂无数据':'本次启动暂无请求');
    const ctxN=e.max_context||e.context||null;
    $('ctx').innerHTML=(ctxN?nf(ctxN):'–')+'<span>tokens</span>';
    const modeLabels={'native':'Native PolyStrata','kvmem':'KVMem','seppia':'Seppia sm75','basinkv-int8':'BasinKV int8','basinkv-1m':'BasinKV 1M wht_int4'};
    const modeTxt=modeLabels[d.mode]||d.mode||'–';
    let ctxSub='';
    if(e.kvmem_budget!=null||e.kvmem_reserve!=null||e.kvmem_host_mib!=null){
      ctxSub='预算 '+nf(e.kvmem_budget)+' · 预留 '+nf(e.kvmem_reserve)+' · host '+nf(e.kvmem_host_mib)+' MiB';
    } else {
      const bits=[];
      if(e.reserve_mib!=null) bits.push('显存保留 '+nf(e.reserve_mib)+' MiB');
      if(e.vram_free_mib!=null) bits.push('引擎报告空闲 '+nf(e.vram_free_mib)+' MiB');
      if(e.sessions!=null) bits.push('会话 '+e.sessions);
      ctxSub=bits.join(' · ')||'引擎未上报 KVMem 预算字段';
    }
    $('ctxSub').textContent=ctxSub;
    document.querySelectorAll('#ctxBar button').forEach(function(b){
      b.classList.toggle('tier-on',d.mode===b.dataset.mode&&Number(ctxN)===Number(b.dataset.ctx));
    });
    const kvType=e.kv_type||({'basinkv-int8':'BasinKV int8','basinkv-1m':'BasinKV 1M wht_int4'}[d.mode]||null);
    const kvChips=[['模式',modeTxt]];
    if(kvType) kvChips.push(['KV',kvType]);
    if(e.sessions!=null) kvChips.push(['会话',e.sessions]);
    if(e.expert_slots!=null) kvChips.push(['专家槽',e.expert_slots]);
    if(e.expert_cache_mib!=null) kvChips.push(['专家缓存',nf(e.expert_cache_mib)+' MiB']);
    $('kvchips').innerHTML=kvChips.map(function(x){return '<span class="chip">'+x[0]+' <b>'+x[1]+'</b></span>';}).join('');
    // 显存：用 Windows WDDM 专用占用（真值）；引擎 NVML 只补充温度/功耗/利用率
    const vUsed=Number(sys.vramUsedBytes), vTotal=Number(sys.vramTotalBytes);
    if(Number.isFinite(vUsed)&&vUsed>=0&&Number.isFinite(vTotal)&&vTotal>0){
      const used=vUsed/1048576, total=vTotal/1048576, p=used/total*100;
      $('vram').innerHTML=nf(Math.round(used))+'<span>/ '+nf(Math.round(total))+' MiB</span>';
      $('vramBar').style.width=Math.min(100,p).toFixed(1)+'%';
      $('vramBarWrap').className='bar'+(p>94?' b':p>88?' w':'');
      const extras=[];
      const hwFresh=(d.hardwareFreshMs!=null&&d.hardwareFreshMs<5000)||up;
      if(hwFresh){
        if(hw.gpu_util!=null) extras.push('GPU '+nf(hw.gpu_util)+'%');
        if(hw.gpu_temp!=null) extras.push(nf(hw.gpu_temp)+'°C');
        if(hw.gpu_power!=null) extras.push(nf(hw.gpu_power)+' W');
      }
      const age=sys.vramAt?Math.max(0,Math.round((d.now-sys.vramAt)/1000)):null;
      $('vramSub').textContent='WDDM 专用占用'+(extras.length?' · '+extras.join(' · '):'')+(age!=null&&age>6?' · 采样 '+age+'s 前':'');
    } else {
      $('vram').innerHTML='–<span>MiB</span>';
      $('vramBar').style.width='0%';
      $('vramSub').textContent='Windows GPU 计数器尚无采样'+(sys.vramError?('（'+sys.vramError+'）'):'');
    }
    // 系统内存 / CPU：系统 API 直采
    const rTotal=Number(sys.memTotalBytes), rUsed=Number(sys.memUsedBytes), rFree=Number(sys.memFreeBytes);
    if(Number.isFinite(rTotal)&&rTotal>0&&Number.isFinite(rUsed)){
      const total=rTotal/1073741824, used=rUsed/1073741824, free=rFree/1073741824, p=used/total*100;
      $('ram').innerHTML=used.toFixed(1)+'<span>/ '+total.toFixed(1)+' GiB</span>';
      $('ramBar').style.width=Math.min(100,p).toFixed(1)+'%';
      $('ramBarWrap').className='bar'+(p>94?' b':p>88?' w':'');
      $('ramSub').textContent='可用 '+free.toFixed(1)+' GiB'+(sys.cpuPercent!=null?' · CPU '+nf(sys.cpuPercent)+'%':' · CPU 采样中…');
    } else {
      $('ram').innerHTML='–<span>GiB</span>';
      $('ramSub').textContent='系统内存读取失败';
    }
    if(last){
      const ttftMs=last.ttft_ms!=null?Number(last.ttft_ms):(last.first_engine_token_s!=null?Number(last.first_engine_token_s)*1000:null);
      $('ttft').innerHTML=(ttftMs!=null?nf(ttftMs/1000):'–')+'<span>s</span>';
      $('ttftSub').textContent=ttftMs!=null?((!up?'上次引擎运行 · ':'')+'首 token（含预填）· 预填 '+nf(last.prompt_tokens)+' tok'):'引擎未上报首 token 时间';
    } else {
      $('ttft').innerHTML='–<span>s</span>';
      $('ttftSub').textContent='本次启动暂无请求';
    }
    if(tots.requests){
      $('tot').innerHTML=nf(tots.output_tokens)+'<span>tok</span>';
      $('totSub').textContent=(!up?'上次引擎启动 · ':'本次引擎启动 · ')+'共 '+tots.requests+' 请求 · 提示 '+nf(tots.prompt_tokens)+' tok · 解码 '+(tots.decode_ms/1000).toFixed(0)+' s';
    } else {
      $('tot').innerHTML='0<span>tok</span>';
      $('totSub').textContent='本次引擎启动暂无请求';
    }
    if($('engStop')) $('engStop').disabled=!up;
    window.__up=up;
    if($('engStart')){ $('engStart').disabled=false; $('engStart').title=window.__up?'引擎已在运行（如需重启请先点终止）':'启动大肥鱼引擎'; }
    $('reqTag').textContent=(up?((liveActive?live.state:'idle')+(live.queued?(' · 排队 '+live.queued):'')):'引擎已停止')+' · '+(up?'引擎共 ':'上次共 ')+(tots.requests||0)+' 请求';
    $('reqHint').textContent=up?('（面板已记录本次 '+sessReqs.length+' 条）'):('（引擎已停止，显示上次运行已记录的 '+sessReqs.length+' 条）');
    $('rows').innerHTML=sessReqs.slice(0,60).map(function(r){
      const t=new Date(r.time*1000).toLocaleTimeString('zh-CN',{hour12:false});
      return '<tr><td>'+t+'</td><td>'+(r.prompt_tokens||0)+'</td><td>'+(r.output_tokens||0)+'</td><td>'+nf(effTps(r))+'</td><td>'+(r.hit_rate==null?'–':Math.round(r.hit_rate*100)+'%')+'</td><td>'+nf(r.duration_s)+'s</td></tr>';
    }).join('')||'<tr><td colspan="6" style="color:var(--mut)">本次启动暂无请求记录</td></tr>';
    const st=d.static||{};
    const chips=[];
    if(e.max_context!=null) chips.push(['ctx',nf(e.max_context)]);
    if(e.expert_slots!=null) chips.push(['专家槽',e.expert_slots]);
    if(e.expert_cache_mib!=null) chips.push(['专家缓存',nf(e.expert_cache_mib)+' MiB']);
    if(e.kvmem_budget!=null) chips.push(['预算',e.kvmem_budget]);
    if(e.kvmem_host_mib!=null) chips.push(['host',e.kvmem_host_mib+' MiB']);
    if(tots.drafts_offered>0) chips.push(['草稿接受',Math.round(100*tots.drafts_accepted/tots.drafts_offered)+'%']);
    if(e.pool_workers!=null) chips.push(['工作池',e.pool_workers]);
    if(e.version||e.engine) chips.push(['引擎',e.version||e.engine]);
    chips.push(['接口','127.0.0.1:8083/v1']);
    $('engChips').innerHTML=chips.map(function(x){return '<span class="chip">'+x[0]+' <b>'+x[1]+'</b></span>';}).join('');
    $('hwInfo').innerHTML=(st.gpu_name?('<span class="chip">GPU <b>'+st.gpu_name+'</b></span>'):'')
      +(st.cpu_name||sys.cpuModel?('<span class="chip">CPU <b>'+String(st.cpu_name||sys.cpuModel).replace(/\(R\)|\(TM\)| CPU| @.*$/g,'')+'</b></span>'):'')
      +(st.threads?('<span class="chip">核/线程 <b>'+st.cores+'/'+st.threads+'</b></span>'):(sys.cpuCount?('<span class="chip">逻辑线程 <b>'+sys.cpuCount+'</b></span>'):''));
    $('wlog').textContent=(d.watchdog||[]).join(String.fromCharCode(10))||'（无日志）';
    const fmtT=function(ms){ return ms?new Date(ms).toLocaleTimeString('zh-CN',{hour12:false}):'–'; };
    $('srcAt').textContent='采样 · 系统 '+fmtT(sys.sampledAt)+' · 引擎 '+(up?fmtT(d.metricsAt):'未连接（显示上次）');
  }catch(err){
    $('pill').className='pill';$('pillTxt').textContent='面板异常';
    $('srcAt').textContent='采样失败：'+String(err&&err.message||err);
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
  try{ const m=await (await fetch('/api/mode',{cache:'no-store'})).json();
    // defer-rank 档位只对 KVMem 模式有效；服务端按实际进程/启动器判断，不再看陈旧文件
    const ok=!!m.available;
    $('modeBar').style.display=ok?'flex':'none';
    if(!ok) return;
    $('modeSpeed').classList.toggle('on', m.mode==='speed');
    $('modeQuality').classList.toggle('on', m.mode==='quality');
    $('modeSpeed').disabled=false; $('modeQuality').disabled=false;
    $('modeSpeed').title='defer-rank 2 · 当前'+(m.mode==='speed'?'生效':'未选')+'（KVMem 模式专用）';
    $('modeQuality').title='defer-rank 4 · 当前'+(m.mode==='quality'?'生效':'未选')+'（KVMem 模式专用）';
  }catch(e){}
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
const MODE_ORDER=['basinkv-int8','basinkv-1m','native','kvmem','seppia'];
const MODE_INFO={
  'basinkv-int8':{n:'BasinKV int8 + poly18-mod',short:'BasinKV int8',pro:'实测 128K ctx 74.4 tok/s；窗口 589824 时 256K 69.7、512K 亦走同一预设',con:'窗口由 preset-basinkv-int8.json 决定；128K↔256K/512K 切换会改预设并重启'},
  'basinkv-1m':{n:'BasinKV 1M wht_int4 + poly18-mod',short:'BasinKV 1M',pro:'支持 1M 上下文（ctx 1048576），历史实测约 52–57 tok/s',con:'最慢，加载更久；1M 是否满足验收线以 benchmarks 为准'},
  native:{n:'Native PolyStrata poly18-mod',short:'Native',pro:'短上下文最快（128K m400 87.7）',con:'ctx 131072 上限；要 256K/512K/1M 需切 BasinKV'},
  kvmem:{n:'KVMem v0.20.poly1',short:'KVMem',pro:'1M 可用：真 1M 47.3、512K 57.2；有 hydration/rk4v4',con:'短上下文较慢；1M 掉速 -18.9%；极速/稳准档仅此模式有效'},
  seppia:{n:'sm75 seppia v0.6.4',short:'Seppia',pro:'支持 1M 上下文（ctx 1048576）、DFlash2 投机',con:'最慢：真 1M 14.86；1M ctx 短 prompt 37.8'}
};
async function loadEngMode(){
  try{
    const j=await (await fetch('/api/engine-mode',{cache:'no-store'})).json();
    let s=null; try{ s=await (await fetch('/api/status',{cache:'no-store'})).json(); }catch(e){}
    const info=MODE_INFO[j.mode]||{short:j.mode,n:j.mode};
    const mc=s&&((s.health&&s.health.max_context)||(s.engine&&s.engine.max_context));
    $('engMode').textContent='引擎：'+(info.short||info.n)+(mc?' · '+nf(mc)+' ctx':'');
    $('engMode').title='当前 '+j.mode+(mc?' · ctx '+Number(mc).toLocaleString():'')+'；点击查看/切换（会重启，约 1 分钟）';
  }catch(e){}
}
async function apiModeSwitch(mode, ctx, label){
  const qs='m='+encodeURIComponent(mode)+(ctx?'&ctx='+encodeURIComponent(ctx):'');
  const r=await fetch('/api/engine-mode?'+qs,{method:'POST'});
  const j=await r.json();
  if(!j.ok) throw new Error(j.error||('HTTP '+r.status));
  if(j.already){ toast('已经是 '+label); loadEngMode(); return; }
  toast('已写入 '+label+'，等待引擎重启并加载…');
  const t0=Date.now(); let got=false;
  while(Date.now()-t0<420000){
    await new Promise(function(res){setTimeout(res,3000);});
    try{
      const s=await (await fetch('/api/status',{cache:'no-store'})).json();
      const mc=s.health&&s.health.max_context||s.engine&&s.engine.max_context;
      if(s.up&&s.health&&s.health.loaded&&s.mode===mode&&(!ctx||Number(mc)===Number(ctx))){ got=true; break; }
    }catch(e){}
  }
  toast(got?(label+' 已就绪'):(label+' 等待超时：仍可能在加载，请看看门狗日志'));
  loadEngMode(); loadMode(); tick();
}
$('engMode').onclick=function(){
  fetch('/api/engine-mode',{cache:'no-store'}).then(r=>r.json()).then(async j=>{
    const cur=j.mode||'unknown';
    let msg='可选引擎：共 '+MODE_ORDER.length+' 个\n';
    MODE_ORDER.forEach((k,i)=>{ const o=MODE_INFO[k]; msg+='\n'+(i+1)+'. '+o.n+(k===cur?'   ← 当前':'')+'\n    优：'+o.pro+'\n    劣：'+o.con+'\n'; });
    msg+='\n输入编号 1-'+MODE_ORDER.length+' 切换（引擎会重启，约 1 分钟）；取消返回。';
    const pick=prompt(msg, String((MODE_ORDER.indexOf(cur)+1)||1));
    if(pick==null) return;
    const want=MODE_ORDER[parseInt(pick,10)-1];
    if(!want){ alert('没有这个编号（只有 1-'+MODE_ORDER.length+'）'); return; }
    if(want===cur){ toast('已经是 '+MODE_INFO[want].n); return; }
    if(!confirm('切换引擎到 '+MODE_INFO[want].n+'？引擎会重启，约 1 分钟不可用。')) return;
    try{ await apiModeSwitch(want,null,MODE_INFO[want].n); }catch(e){ toast('切换失败：'+e.message); }
  }).catch(function(){});
};
(function(){ try{ var CTX=[{label:'128K',mode:'basinkv-int8',ctx:'131072',title:'BasinKV int8 · ctx 131,072（实测 128K decode 74.4）'},{label:'256K',mode:'basinkv-int8',ctx:'589824',title:'BasinKV int8 · ctx 589,824（实测 256K decode 69.7）'},{label:'512K',mode:'basinkv-int8',ctx:'589824',title:'BasinKV int8 · ctx 589,824（256K/512K 共用预设；512K 口径见 benchmarks）'},{label:'1M',mode:'basinkv-1m',ctx:'1048576',title:'BasinKV 1M wht_int4 · ctx 1,048,576'}]; var bar=document.getElementById('ctxBar'); if(!bar) return; CTX.forEach(function(c){ var b=document.createElement('button'); b.className='btn2'; b.textContent=c.label; b.title=c.title+' — 点击切到该档（会写预设并重启）'; b.dataset.mode=c.mode; b.dataset.ctx=c.ctx; b.onclick=async function(){ if(!confirm('切换到 '+c.label+' 档？\n'+c.title+'\n引擎会重启，约 1 分钟不可用。')) return; try{ await apiModeSwitch(c.mode,c.ctx,c.label); }catch(e){ toast('切换失败：'+e.message); } }; bar.appendChild(b); }); }catch(e){} })();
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
  const out=$('benchOut');
  try{
    out.textContent='诊断：跑 m400 测速（3×400 token，约 20 s）…';
    let j=await (await fetch('/api/optimize',{method:'POST'})).json();
    if(!j.ok){ out.textContent='诊断失败 '+String(j.out||j.error||'').slice(-200); b.disabled=false; return; }
    const r=j.report||{}; const med=(r.bench&&r.bench.median!=null)?Number(r.bench.median):null;
    const advice=Array.isArray(r.advice)?r.advice.join('；'):'';
    out.textContent='诊断：m400 中位 '+(med!=null?med.toFixed(1):'–')+' tok/s · 机型 '+(r.profile||'–')+' · 建议预设 '+(r.preset||'无')+'（仅建议，未改配置）'+(advice?' · '+advice:'');
    toast('诊断完成（未改配置）');
  }catch(e){ out.textContent='诊断失败 '+e.message; }
  b.disabled=false;
};
$('updateBtn').onclick=async function(){
  const b=$('updateBtn'); if(b.disabled) return;
  if(!confirm('从 GitHub 仓库拉取最新版本？\n（git pull origin main；面板文件有变化会自动重启 8095 面板）')) return;
  const old=b.textContent; b.disabled=true; b.textContent='更新中…';
  const out=$('benchOut');
  try{
    if(out) out.textContent='正在从 GitHub 拉取最新版本（git pull）…';
    const j=await (await fetch('/api/update',{method:'POST'})).json();
    if(!j.ok){ if(out) out.textContent='更新失败：'+String(j.error||j.out||j.code||'').slice(-260); toast('更新失败'); b.textContent=old; b.disabled=false; return; }
    const msg='更新完成：'+j.before+' → '+j.after+(j.changed?'（拉取 '+j.changed+' 个新提交）':'（已是最新）')+(j.synced&&j.synced.length?' · 已同步面板文件 '+j.synced.join(', '):'');
    if(out) out.textContent=msg;
    toast('更新完成'+(j.restart?'，面板重启中…':''));
    if(j.restart){ setTimeout(function(){ location.reload(); }, 5000); }
  }catch(e){ if(out) out.textContent='更新失败 '+e.message; toast('更新失败'); }
  b.textContent=old; b.disabled=false;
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
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/status')) {
    if (!statusCache) await refreshStatus();
    const s = statusCache || await status();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(s));
    return;
  }
   if (req.url.startsWith('/api/engine/stop')) {
        const steps = [];
        const useWatchdog = fs.existsSync(kvPath('watchdog-8083.ps1'));
        if (useWatchdog) {
          try { fs.mkdirSync(KVMEM_DIR, { recursive: true }); fs.writeFileSync(kvPath('.paused'), new Date().toISOString()); steps.push('已写 .paused（看门狗暂停拉起）'); } catch (e) { steps.push('写 .paused 失败: ' + e.message); }
        } else {
          steps.push('当前为部署版（未发现 kvmem 看门狗），直接终止引擎进程');
        }
        await new Promise((resolve) => {
          const cmd = "Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue | Stop-Process -Force; " +
            "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*serve.server*' -or $_.CommandLine -like '*kvmem*server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
          const p = spawn('powershell.exe', ['-NoProfile','-ExecutionPolicy','Bypass','-Command', cmd], { windowsHide: true });
          p.on('close', (c) => { steps.push('引擎进程已终止 (exit ' + c + ')'); resolve(); });
          setTimeout(resolve, 15000);
        });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, steps }));
        return;
      }
      if (req.url.startsWith('/api/engine/start')) {
        const steps = [];
        let watchdog = null;
        let mode = 'unknown';
        try {
          const h = await fetch('http://127.0.0.1:8083/health', { signal: AbortSignal.timeout(2000) });
          if (h.ok) {
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: true, already: true, steps: ['引擎已经在运行，无需启动（要重启请先点“终止引擎”）'] }));
            return;
          }
        } catch (e) {}
        const useWatchdog = fs.existsSync(kvPath('watchdog-8083.ps1')) && fs.existsSync(kvPath('start-basinkv-8083.ps1'));
        if (useWatchdog) {
          mode = 'watchdog';
          try { fs.mkdirSync(KVMEM_DIR, { recursive: true }); fs.rmSync(kvPath('.paused'), { force: true }); steps.push('已清除 .paused'); } catch (e) { steps.push('清除 .paused 失败: ' + e.message); }
          try {
            const flag = kvPath('.start-request');
            fs.writeFileSync(flag, new Date().toISOString());
            steps.push('已通知看门狗启动（约 5–20 s 内拉起，读权重另需 20–60 s）');
            await new Promise(function(r){ setTimeout(r, 6000); });
            watchdog = !fs.existsSync(flag);
            steps.push(watchdog ? '看门狗已接单' : '⚠ .start-request 仍在，看门狗可能没在运行');
          } catch (e) { steps.push('写 .start-request 失败: ' + e.message); }
        } else {
          // One-click deployment (BigFatFish2060): no kvmem watchdog. Start through deploy\start-2060.ps1.
          const startPs1 = path.join(REPO_ROOT, 'deploy', 'start-2060.ps1');
          if (!fs.existsSync(startPs1)) {
            steps.push('找不到启动脚本: ' + startPs1 + '（既没有 kvmem 看门狗，也没有一键部署启动脚本；请重新运行 Setup.exe 更新部署文件）');
          } else {
            mode = 'deploy';
            try {
              const args = ['-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File', startPs1, '-InstallDir', INSTALL_DIR, '-Port', '8083', '-WaitSeconds', '420'];
              const ch = spawn('powershell.exe', args, { windowsHide: true, detached: true, stdio: 'ignore' });
              ch.unref();
              steps.push('已调用部署启动脚本 deploy\\start-2060.ps1（后台启动，加载权重约 1–3 分钟）');
              let up = false;
              for (let i = 0; i < 30; i++) { await new Promise(function(r){ setTimeout(r, 500); }); try { const h = await fetch('http://127.0.0.1:8083/health', { signal: AbortSignal.timeout(1500) }); if (h.ok) { up = true; break; } } catch (e) {} }
              steps.push(up ? '引擎已响应（可能仍在加载权重）' : '启动请求已发出（加载中；稍后页面会自动刷新状态）');
            } catch (e) { steps.push('调用部署启动脚本失败: ' + e.message); }
          }
        }
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, mode, steps, watchdog }));
        return;
      }
      if (req.url === '/api/presets' || req.url.startsWith('/api/presets?') || req.url.startsWith('/api/presets/')) {
    const PF = kvPath('presets.json');
    const AF = kvPath('.preset-active');
    const TF = resolveNativeTemplate();
    const readPresets = () => { try { return JSON.parse((fs.readFileSync(PF, 'utf8') || '{}').replace(/^\uFEFF/, '')); } catch (e) { return {}; } };
    const readActive = () => { try { return fs.readFileSync(AF, 'utf8').trim(); } catch (e) { return ''; } };
    const u = new URL(req.url, 'http://x');
    if (req.method === 'POST' && u.pathname === '/api/presets/save') {
      const name = (u.searchParams.get('name') || '').trim();
      if (!name) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'name required' })); return; }
      try {
        if (!TF) throw new Error('找不到 native 模板（缺 configs/rtx2060-6gb/native-8083.json 或 config/native-8083.json）');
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
        if (!TF) throw new Error('找不到 native 模板（缺 configs/rtx2060-6gb/native-8083.json 或 config/native-8083.json）');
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
        fs.writeFileSync(kvPath('.engine-mode'), 'native', 'utf8');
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
    const MF = ENGINE_MODE_FILE;
    if (req.method === 'POST') {
      if (DEPLOYED) {
        const _w = new URL(req.url, 'http://x').searchParams.get('m');
        if (_w !== 'native') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: '一键部署版只提供原生引擎（native）；其它档位请在一键部署/源码仓库使用' })); return; }
      }
      const u = new URL(req.url, 'http://x');
      const want = u.searchParams.get('m');
      const ctxRaw = u.searchParams.get('ctx');
      if (!['native','kvmem','seppia','basinkv-int8','basinkv-1m'].includes(want)) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'm must be native|kvmem|seppia|basinkv-int8|basinkv-1m' })); return; }
      let ctx = null;
      if (ctxRaw != null && ctxRaw !== '') {
        ctx = Number(ctxRaw);
        if (!Number.isInteger(ctx) || ctx <= 0) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'ctx must be a positive integer' })); return; }
        if (want === 'basinkv-int8') {
          if (![131072, 589824].includes(ctx)) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'basinkv-int8 ctx must be 131072 or 589824' })); return; }
        } else if (want === 'basinkv-1m') {
          if (ctx !== 1048576) { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'basinkv-1m ctx must be 1048576' })); return; }
        } else {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'ctx is only supported for basinkv-int8 and basinkv-1m' })); return;
        }
      }
      // 已是目标模式且窗口一致时不重启
      try {
        const h = await (await fetch('http://127.0.0.1:8083/health', { signal: AbortSignal.timeout(2000) })).json();
        if (h && h.status === 'ok' && h.loaded === true && readEngineMode() === want && (!ctx || Number(h.max_context) === ctx)) {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, already: true, mode: want, ctx }));
          return;
        }
      } catch {}
      if (want === 'basinkv-int8' && ctx) {
        try {
          const PF = kvPath('preset-basinkv-int8.json');
          const cfg = JSON.parse(fs.readFileSync(PF, 'utf8').replace(/^\uFEFF/, ''));
          if (!Array.isArray(cfg.args)) throw new Error('preset args missing');
          const i = cfg.args.indexOf('--max-context');
          if (i >= 0) { if (i + 1 >= cfg.args.length) throw new Error('--max-context has no value'); cfg.args[i + 1] = String(ctx); }
          else cfg.args.push('--max-context', String(ctx));
          cfg.display_name = 'BasinKV int8 (ctx ' + ctx + ') - poly18-mod';
          try { fs.copyFileSync(PF, PF + '.bak-before-ctx-switch'); } catch {}
          const tmp = PF + '.tmp-' + process.pid;
          fs.writeFileSync(tmp, JSON.stringify(cfg, null, 1) + '\n', 'utf8');
          fs.renameSync(tmp, PF);
        } catch (e) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'write preset failed: ' + e.message })); return; }
      }
      try { fs.writeFileSync(MF, want, 'utf8'); } catch (e) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'write failed: ' + e.message })); return; }
      await new Promise((resolve) => {
        const cmd = "Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue | Stop-Process -Force; " +
          "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*serve.server*' -or $_.CommandLine -like '*tools\\polystrata\\server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
        const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true });
        p.on('close', () => resolve());
        setTimeout(resolve, 15000);
      });
      if (DEPLOYED) {
        if (RESTART_PS1) {
          try { const ch = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', RESTART_PS1, '-InstallDir', INSTALL_DIR, '-Port', '8083', '-WaitSeconds', '420'], { windowsHide: true, detached: true, stdio: 'ignore' }); ch.unref(); } catch (e) {}
        }
      } else {
        await new Promise((resolve) => {
          const p = spawn('schtasks.exe', ['/Run', '/TN', 'KVMem-Engine'], { windowsHide: true });
          p.on('close', () => resolve());
          setTimeout(resolve, 8000);
        });
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: true, mode: want, ctx }));
      return;
    }
    const m = readEngineMode();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ ok: true, mode: m }));
    return;
  }
  if (req.url === '/api/update' || req.url.startsWith('/api/update?')) {
    const REPO = resolveRepoDir();
    const MON = kvPath('monitor');
    if (req.method !== 'POST') { res.writeHead(405, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: 'POST only' })); return; }
    if (!REPO) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: false, deployed: true, error: '当前面板是一键部署版（' + REPO_ROOT + ' 不是 git 仓库）：请重新运行 BigFatFish2060-Setup.exe 更新（会重新拉取 dashboard/脚本/配置）；或手动下载新版 dashboard-v3-2060.mjs 覆盖 repo\\dashboard\\ 后重启面板。' }));
      return;
    }
    const runGit = (args) => new Promise((resolve) => {
      let out = '', err = '';
      try {
        const p = spawn('git', ['-C', REPO, ...args], { windowsHide: true });
        p.stdout.on('data', (c) => { out += c.toString('utf8'); });
        p.stderr.on('data', (c) => { err += c.toString('utf8'); });
        p.on('error', (e) => { err += String(e.message || e); resolve({ code: -1, out, err }); });
        p.on('close', (code) => resolve({ code, out, err }));
      } catch (e) { resolve({ code: -1, out, err: String(e.message || e) }); }
    });
    (async () => {
      const r0 = await runGit(['rev-parse', '--short', 'HEAD']);
      const before = (r0.out || '').trim();
      const st = await runGit(['status', '--porcelain']);
      const dirty = (st.out || '').trim().length > 0;
      let stash = false;
      if (dirty) { const rs = await runGit(['stash', 'push', '-m', 'bfe-oneclick-update']); stash = rs.code === 0; }
      let pull = await runGit(['pull', '--ff-only', 'origin', 'main']);
      if (pull.code !== 0) {
        const rf = await runGit(['fetch', 'origin', 'main']);
        if (rf.code === 0) pull = await runGit(['reset', '--hard', 'origin/main']);
      }
      if (stash) await runGit(['stash', 'pop']);
      if (pull.code !== 0) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, before, error: 'git pull 失败', out: ((pull.out || '') + (pull.err || '')).slice(-600) })); return; }
      const r1 = await runGit(['rev-parse', '--short', 'HEAD']);
      const after = (r1.out || '').trim();
      let changed = 0;
      if (before && after && before !== after) {
        const rc2 = await runGit(['rev-list', '--count', before + '..' + after]);
        if (rc2.code === 0) changed = Number((rc2.out || '0').trim()) || 0;
      }
      const synced = [];
      const pairs = [['dashboard\\dashboard-v3-2060.mjs', 'dashboard-v3.mjs'], ['dashboard\\splash.html', 'splash.html'], ['dashboard\\chat.html', 'chat.html']];
      for (const [srcRel, dstName] of pairs) {
        try {
          const src = REPO + '\\' + srcRel; const dst = MON + '\\' + dstName;
          if (fs.existsSync(src)) {
            const a = fs.readFileSync(src, 'utf8'); let b2 = '';
            try { b2 = fs.readFileSync(dst, 'utf8'); } catch {}
            if (a !== b2) { fs.copyFileSync(src, dst); synced.push(dstName); }
          }
        } catch {}
      }
      const restart = synced.includes('dashboard-v3.mjs');
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, before, after, changed, synced, restart, dirty, out: (pull.out || '').trim().slice(-500) }));
      if (restart) {
        const nodeExe = String(process.execPath || 'node').replace(/'/g, "''");
        const scriptArg = '"' + String(SCRIPT_PATH) + '"';
        const logDir = path.dirname(SCRIPT_PATH);
        const updLog = path.join(logDir, 'update.log');
        const updRLog = path.join(logDir, 'update-restart.log');
        const ps = "Start-Sleep -Milliseconds 1500; " +
          "$c=Get-NetTCPConnection -LocalPort 8095 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){ Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }; " +
          "Start-Sleep -Milliseconds 500; Start-Process -FilePath '" + nodeExe + "' -ArgumentList '" + scriptArg.replace(/'/g, "''") + "' -WindowStyle Hidden";
        try {
          fs.appendFileSync(updLog, '[' + new Date().toISOString() + '] restart requested (after ' + before + ' -> ' + after + ')\n');
          const ps2 = ps + ' *>> "' + updRLog + '"';
          const ch = spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps2], { windowsHide: true, detached: true, stdio: 'ignore' });
          ch.on('error', (e) => { try { fs.appendFileSync(updLog, 'spawn error: ' + e.message + '\n'); } catch {} });
          ch.unref();
        } catch (e) { try { fs.appendFileSync(updLog, 'exception: ' + e.message + '\n'); } catch {} }
      }
    })();
    return;
  }
  if (req.url === '/api/optimize' || req.url.startsWith('/api/optimize?')) {
    const OPT = resolveRepoTool('optimize.mjs');
    if (!OPT) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: '当前面板没有 tools/optimize.mjs（一键部署版不带该工具，仅源码仓库可用）' })); return; }
    const p = spawn(process.execPath, [OPT, '--port', '8083', '--json'], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (c) => { out += c.toString('utf8'); });
    p.stderr.on('data', (c) => { out += c.toString('utf8'); });
    p.on('close', (code) => {
      let j = null;
      try { const lines = out.trim().split('\n'); j = JSON.parse(lines[lines.length - 1]); } catch {}
      let active = '';
      try { active = fs.readFileSync(kvPath('.preset-active'), 'utf8').trim(); } catch {}
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      if (j) res.end(JSON.stringify({ ok: true, report: j, active }));
      else res.end(JSON.stringify({ ok: false, code, out: out.slice(-600) }));
    });
    return;
  }
  if (req.url === '/api/bench' || req.url.startsWith('/api/bench?')) {
    const BENCH = kvPath('bench', 'm400.mjs');
    if (!fs.existsSync(BENCH)) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: '当前安装没有 bench/m400.mjs（仅开发机/源码仓库可用）' })); return; }
    const p = spawn(process.execPath, [BENCH], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (c) => { out += c.toString('utf8'); });
    p.stderr.on('data', (c) => { out += c.toString('utf8'); });
    p.on('close', (code) => {
      let j = null;
      try { const lines = out.trim().split('\n'); j = JSON.parse(lines[lines.length - 1]); } catch {}
      if (j && typeof j.median === 'number') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: true, median: j.median, runs: j.runs || [] })); }
      else { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, code, out: out.slice(-600) })); }
    });
    return;
  }
  if (req.url === '/api/mode' || req.url.startsWith('/api/mode?')) {
    const engineMode = readEngineMode();
    if (engineMode !== 'kvmem') {
      const unavailable = { available: false, mode: 'unavailable', deferRank: null, engineMode, note: '极速/稳准（defer-rank）仅 KVMem 模式可用；当前模式 ' + engineMode };
      if (req.method === 'POST') { res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(Object.assign({ ok: false, error: unavailable.note }, unavailable))); return; }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(unavailable)); return;
    }
    const LAUNCHER = kvPath('start-kvmem-8083.ps1');
    const readMode = () => {
      try {
        const s = fs.readFileSync(LAUNCHER, 'utf8');
        const m = s.match(/--defer-rank',\s*'(\d+)'/);
        const n = m ? Number(m[1]) : null;
        return { available: true, deferRank: n, mode: n === 2 ? 'speed' : (n === 4 ? 'quality' : 'custom') };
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
    await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; & '" + path.join(DAYU_ROOT, 'dafeiyu2', 'workbench', 'workbench.ps1') + "' -Cmd start"], '大肥鱼服务');
    await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; $ProgressPreference='SilentlyContinue'; & '" + path.join(DAYU_ROOT, 'live-room', 'tools', 'watchdog.ps1') + "' 2>$null; '直播台/语音已检查'"], '直播台/语音');
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, steps }));
    return;
  }
  if (req.url.startsWith('/api/dayu/open')) {
    try {
      spawn('cmd.exe', ['/c', 'start', '', path.join(DAYU_ROOT, 'dafeiyu2', 'workbench', '启动工作台.bat')], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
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
      const SW = kvPath('switch-model.ps1');
      if (!fs.existsSync(SW)) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ ok: false, error: '当前安装没有 switch-model.ps1（部署版切换模型请重新运行 Setup）' })); return; }
      const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SW, '-Model', id], {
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
  if (req.url.startsWith('/splash')) {
    try {
      const page = fs.readFileSync(new URL('./splash.html', import.meta.url));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(page);
    } catch (e) {
      res.writeHead(302, { location: '/' });
      res.end();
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
