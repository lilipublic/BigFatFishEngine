// 大肥鱼引擎 · 便携面板（无外部依赖，单文件 node）
// 用法: node dashboard/panel.mjs   → http://127.0.0.1:8095/
// 环境变量: BFE_PORT(默认8095) BFE_API(默认http://127.0.0.1:8083) BFE_HOST(默认127.0.0.1)
import http from 'node:http';

const PORT = Number(process.env.BFE_PORT || 8095);
const API = (process.env.BFE_API || 'http://127.0.0.1:8083').replace(/\/+$/, '');
const HOST = process.env.BFE_HOST || '127.0.0.1';
const VERSION = '1.6.17';

async function getJson(url, ms = 5000) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    const body = await r.json();
    return { ok: r.ok, status: r.status, body };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

const PROMPTS = [
  'Write 400 words about the sea.',
  'Explain how a diesel engine works, about 400 words.',
  'Write a 400-word short story about a lighthouse keeper.'
];

async function runM400() {
  const runs = [];
  for (const p of PROMPTS) {
    const t0 = Date.now();
    try {
      const r = await fetch(API + '/v1/chat/completions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: p }], max_tokens: 400, temperature: 0.4, stream: true })
      });
      if (!r.ok || !r.body) { runs.push({ error: r.status }); continue; }
      const rd = r.body.getReader(); const dec = new TextDecoder();
      let buf = '', n = 0, tF = 0, tL = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          const d = line.slice(5).trim(); if (d === '[DONE]') continue;
          let o; try { o = JSON.parse(d); } catch { continue; }
          const ch = o.choices && o.choices[0];
          const piece = ch && ch.delta ? (ch.delta.content || ch.delta.reasoning_content || '') : '';
          if (piece) { if (!n) tF = Date.now(); n++; tL = Date.now(); }
        }
      }
      runs.push({ tokens: n, tok_s: n > 1 && tL > tF ? +(((n - 1) / ((tL - tF) / 1000)).toFixed(2)) : 0, wall_s: +(((tL - t0) / 1000).toFixed(1)) });
    } catch (e) { runs.push({ error: String(e && e.message || e) }); }
  }
  const rates = runs.filter(x => x.tok_s > 0).map(x => x.tok_s).sort((a, b) => a - b);
  const median = rates.length ? +(rates.length % 2 ? rates[(rates.length - 1) / 2] : (rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2).toFixed(2) : null;
  return { runs, median, at: Date.now() };
}

const HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>大肥鱼引擎 · 面板</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#e6edf7;font-family:system-ui,"Microsoft YaHei",sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:26px;margin:0 0 4px}.sub{color:#7f8ea8;font-weight:400;font-size:15px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin:18px 0}
.card{background:#141b2d;border:1px solid #26314a;border-radius:12px;padding:14px 16px}
.k{color:#8aa0bd;font-size:13px}.v{font-size:24px;font-weight:650;margin-top:6px;word-break:break-all}
.v.small{font-size:15px}.u{font-size:13px;color:#8aa0bd;font-weight:400}
.s{color:#7f8ea8;font-size:12px;margin-top:4px}
.on{color:#5ee08a}.off{color:#ff7b72}
button{background:#2563eb;color:#fff;border:0;border-radius:10px;padding:11px 18px;font-size:15px;cursor:pointer}
button:disabled{opacity:.5;cursor:wait}
pre{background:#0d1424;border:1px solid #26314a;border-radius:10px;padding:10px 12px;white-space:pre-wrap;color:#9fb3d1;font-size:12px;min-height:20px}
h2{font-size:17px;margin-top:26px}
table{border-collapse:collapse;width:100%}td{padding:6px 8px;border-bottom:1px solid #1e2940;font-size:14px}
td:first-child{color:#8aa0bd;width:120px}
code{background:#1b2540;padding:1px 6px;border-radius:5px}
.foot{color:#62728d;font-size:12px;margin-top:24px}
a{color:#7db2ff}
</style></head><body><div class="wrap">
<h1>大肥鱼引擎 <span class="sub">· 便携面板 v${VERSION} · 旧版极简（完整版 dashboard-v3）</span></h1>
<div class="cards">
<div class="card"><div class="k">引擎状态（8083）</div><div class="v" id="st">…</div><div class="s" id="stSub"></div></div>
<div class="card"><div class="k">模型</div><div class="v small" id="mdl">…</div></div>
<div class="card"><div class="k">上下文（max_model_len）</div><div class="v" id="ctx">…</div></div>
<div class="card"><div class="k">解码速度 · m400 中位</div><div class="v"><span id="tps">–</span> <span class="u">tok/s</span></div><div class="s" id="tpsSub">还没测 — 点下面的按钮</div></div>
</div>
<button id="bench">⏱ 跑一次 m400（3 × 400 token，约 20 秒）</button>
<pre id="out">就绪</pre>
<h2>接入参数（OpenAI 兼容）</h2>
<table>
<tr><td>Base URL</td><td><code id="base">…</code></td></tr>
<tr><td>Model</td><td><code id="mid">…</code></td></tr>
<tr><td>API Key</td><td>无鉴权（任意 / 留空）</td></tr>
<tr><td>接口</td><td><code>/v1/chat/completions</code> · <code>/v1/models</code> · <code>/health</code></td></tr>
</table>
<p class="foot">数据每 2 秒刷新 · 本面板是仓库自带的便携版（<code>dashboard/panel.mjs</code>），不依赖作者的 D:\HarnessWork\kvmem 目录。
如果引擎离线：按 docs/QUICKSTART.md 启动 8083 引擎后刷新本页。</p>
</div><script>
let bench = null;
const $ = (id) => document.getElementById(id);
async function tick() {
  try {
    const j = await (await fetch('/api/status', { cache: 'no-store' })).json();
    const h = j.health;
    const ok = !!h && (h.status === 'ok' || h.loaded === true);
    $('st').textContent = ok ? (h.loaded === false ? '加载中…' : '● 运行中') : '○ 离线';
    $('st').className = 'v ' + (ok ? 'on' : 'off');
    $('stSub').textContent = ok ? '' : ((j.error || '请先启动 8083 引擎（docs/QUICKSTART.md）'));
    const mid = (j.models && j.models[0]) || h && h.model || '–';
    $('mdl').textContent = mid;
    $('mid').textContent = mid;
    $('ctx').textContent = h && (h.max_context || h.max_model_len) ? Number(h.max_context || h.max_model_len).toLocaleString() : '–';
    $('base').textContent = j.api + '/v1';
  } catch (e) { $('st').textContent = '○ 面板出错'; $('st').className = 'v off'; }
}
$('bench').onclick = async () => {
  $('bench').disabled = true; $('out').textContent = '跑分中…（3 × 400 token）';
  try {
    const r = await fetch('/api/bench', { method: 'POST' });
    const j = await r.json();
    if (j.error) { $('out').textContent = '失败: ' + j.error; return; }
    bench = j;
    $('tps').textContent = j.median == null ? '–' : Number(j.median).toFixed(1);
    $('tpsSub').textContent = '3 次: ' + j.runs.map(x => x.tok_s || x.error || '?').join(' / ');
    $('out').textContent = JSON.stringify(j.runs);
  } catch (e) { $('out').textContent = '失败: ' + e; }
  finally { $('bench').disabled = false; }
};
tick(); setInterval(tick, 2000);
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/status') {
    const h = await getJson(API + '/health');
    let models = [];
    const m = await getJson(API + '/v1/models');
    if (m.ok && m.body && Array.isArray(m.body.data)) models = m.body.data.map(x => x.id);
    const out = { now: Date.now(), api: API, health: h.ok ? h.body : null, models, error: h.ok ? null : (h.error || ('HTTP ' + h.status)) };
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out));
    return;
  }
  if (u.pathname === '/api/bench' && req.method === 'POST') {
    const out = await runM400();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out));
    return;
  }
  if (u.pathname === '/' || u.pathname === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }
  res.writeHead(404); res.end('not found');
});
server.listen(PORT, HOST, () => console.log('大肥鱼面板: http://127.0.0.1:' + PORT + '/  (API ' + API + ')'));
