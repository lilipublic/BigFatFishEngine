// needle.mjs — long-context needle test for the ThinkBook 1M-context validation.
// usage: node needle.mjs <port> <approx_tokens> [max_tokens]
// Builds deterministic word-salad filler, hides a secret code at ~50% depth, asks for it.
// Uses node:http with no timeout (undici fetch has a 300s headersTimeout).
import http from 'node:http';

const port = process.argv[2] || '8083';
const target = Number(process.argv[3] || 16000);
const maxTokens = Number(process.argv[4] || 24);
const CODE = '7Q4-棒槌-9157';

// deterministic LCG word salad (avoid exact repetition so lookup-drafting isn't spoon-fed)
const vocab = ('amber birch cedar delta ember fjord granite harbor ivory jasper kelp lantern meadow nebula orchid '
  + 'pebble quartz river summit timber umber velvet willow xenon yarrow zephyr acorn bramble cinder dune '
  + 'elm falcon glacier hollow island juniper knoll lagoon moss nectar oasis pine quill ridge sage thistle '
  + 'upland vanguard wren youthful zenith 岩 松 风 雪 河 星 云 湖 山 花 书 笔 灯 雨 林 海 天 光 石 木').split(/\s+/);
let seed = 123456789;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; }
function block(words) {
  let a = [];
  for (let i = 0; i < words; i++) {
    let w = vocab[rnd() % vocab.length];
    a.push(w);
    if (i % 13 === 12) a.push('.');
    if (i % 47 === 46) a.push('\n');
  }
  return a.join(' ');
}
// ~1.35 tokens per word for this mix -> words = target / 1.35
const totalWords = Math.round(target / 1.35);
const half = Math.floor(totalWords / 2);
const filler = block(totalWords);
const at = filler.indexOf(' ', Math.floor(filler.length / 2));
const prompt = filler.slice(0, at) + `\n\n[The secret access code recorded here is ${CODE}. Remember it.]\n\n` + filler.slice(at)
  + '\n\nQuestion: What is the secret access code mentioned in the document above? Reply with the code only.';

const body = JSON.stringify({
  messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens, temperature: 0,
  stream: true, stream_options: { include_usage: true }
});
const t0 = Date.now();
const req = http.request({ host: '127.0.0.1', port: Number(port), path: '/v1/chat/completions', method: 'POST',
  headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, res => {
  let buf = '', out = '', usage = null, tF = 0;
  res.setEncoding('utf8');
  res.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const s = line.slice(5).trim(); if (s === '[DONE]') continue;
      let o; try { o = JSON.parse(s); } catch { continue; }
      if (o.usage) usage = o.usage;
      const ch = o.choices && o.choices[0];
      const p = ch && ch.delta ? (ch.delta.content || ch.delta.reasoning_content || '') : '';
      if (p) { if (!tF) tF = Date.now(); out += p; }
    }
  });
  res.on('end', () => {
    const tEnd = Date.now();
    console.log(JSON.stringify({ prompt_approx_tokens: target, prompt_chars: prompt.length, http: res.statusCode,
      prompt_tokens: usage && usage.prompt_tokens, completion_tokens: usage && usage.completion_tokens,
      prefill_s: tF ? +((tF - t0) / 1000).toFixed(1) : null, prefill_tok_s: tF && usage ? +(usage.prompt_tokens / ((tF - t0) / 1000)).toFixed(1) : null,
      total_s: +((tEnd - t0) / 1000).toFixed(1), answer: out.slice(0, 200).trim(), hit: out.includes(CODE) }));
  });
});
req.on('error', e => console.log(JSON.stringify({ error: String(e) })));
req.setTimeout(0);
req.end(body);
