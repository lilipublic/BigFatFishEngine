// 400-token decode measurement, client side, counts content+reasoning deltas.
const prompts = [
  'Write 400 words about the sea.',
  'Explain how a diesel engine works, about 400 words.',
  'Write a 400-word short story about a lighthouse keeper.'
];
const out = [];
const port = Number(process.argv[2] || 8083);
for (const p of prompts) {
  const t0 = Date.now();
  const r = await fetch('http://127.0.0.1:'+port+'/v1/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: p }], max_tokens: 400, temperature: 0.4, stream: true })
  });
  if (!r.ok) { out.push({ error: r.status }); continue; }
  const rd = r.body.getReader(); const dec = new TextDecoder();
  let buf = '', n = 0, tF = 0, tL = 0;
  while (true) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const d = line.slice(5).trim();
      if (d === '[DONE]') continue;
      let o; try { o = JSON.parse(d); } catch { continue; }
      const ch = o.choices && o.choices[0];
      const piece = ch && ch.delta ? (ch.delta.content || ch.delta.reasoning_content || '') : '';
      if (piece) { if (!n) tF = Date.now(); n++; tL = Date.now(); }
    }
  }
  out.push({ tokens: n, tok_s: +((n - 1) / ((tL - tF) / 1000)).toFixed(2), wall_s: +((tL - t0) / 1000).toFixed(1) });
}
const rates = out.filter(o => o.tok_s).map(o => o.tok_s).sort((a, b) => a - b);
const med = rates.length ? (rates.length % 2 ? rates[(rates.length - 1) / 2] : (rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2) : null;
console.log(JSON.stringify({ runs: out, median: med }));

