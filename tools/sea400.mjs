// Repeat m400's fastest prompt only: "Write 400 words about the sea." (the prompt of the 92.35 run)
const p = 'Write 400 words about the sea.';
const t0 = Date.now();
const r = await fetch('http://127.0.0.1:8083/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: p }], max_tokens: 400, temperature: 0.4, stream: true }) });
if (!r.ok) { console.log(JSON.stringify({ error: r.status })); process.exit(0); }
const rd = r.body.getReader(); const dec = new TextDecoder();
let buf = '', n = 0, tF = 0, tL = 0;
for (;;) { const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (d === '[DONE]') continue; let o; try { o = JSON.parse(d); } catch { continue; } const ch = o.choices && o.choices[0]; const piece = ch && ch.delta ? (ch.delta.content || ch.delta.reasoning_content || '') : ''; if (piece) { if (!n) tF = Date.now(); n++; tL = Date.now(); } } }
console.log(JSON.stringify({ tokens: n, tok_s: +((n - 1) / ((tL - tF) / 1000)).toFixed(2), wall_s: +((tL - t0) / 1000).toFixed(2) }));
