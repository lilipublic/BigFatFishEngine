// 28 题综合基准：区分 IQ3 / IQ2 的"变傻幅度"
// 用法: node bench2.mjs --port 8083 --label iq2 --out iq2-v2.json

const A = {};
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) A[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const k = a.slice(2);
      const n = argv[i + 1];
      if (n !== undefined && !n.startsWith('--')) { A[k] = n; i++; } else A[k] = true;
    }
  }
}
const PORT = Number(A.port || 8083);
const LABEL = A.label || ('port' + PORT);
const OUT = A.out || (LABEL + '-v2.json');
const MAXTOK = Number(A.maxtok || 400);
const EFFORT = A.effort || '';
const BASE = 'http://127.0.0.1:' + PORT;
const norm = (t) => t.replace(/[，,\s*`]/g, '');

const Q = [
  // ---------- 数学 ----------
  { id: 'ma1', cat: '数学', p: '3 的 7 次方再除以 100 的余数是多少？只给数字。', c: (t) => (/(^|\D)87(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma2', cat: '数学', p: '计算 17×23 − 19×19，只给数字。', c: (t) => (/(^|\D)30(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma3', cat: '数学', p: '一个数先增加 25% 变成 250，原来的数是多少？只给数字。', c: (t) => (/(^|\D)200(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma4', cat: '数学', p: '2 的 20 次方等于多少？只给数字。', c: (t) => (/1048576/.test(t.replace(/[,， ]/g, '')) ? 1 : 0) },
  { id: 'ma5', cat: '数学', p: '12 个人两两握手一次，一共握多少次？只给数字。', c: (t) => (/(^|\D)66(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma6', cat: '数学', p: '抛 3 次硬币，至少出现一次正面的概率是多少？只给最简分数。', c: (t) => /7\s*\/\s*8/.test(t) ? 1 : 0 },
  { id: 'ma7', cat: '数学', p: '100 以内（含 100）能被 3 整除但不能被 5 整除的数有几个？只给数字。', c: (t) => (/(^|\D)27(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma8', cat: '数学', p: '从 9:00 到 13:45 一共经过多少分钟？只给数字。', c: (t) => (/(^|\D)285(\D|$)/.test(t) ? 1 : 0) },
  { id: 'ma9', cat: '数学', p: '五个数的平均数是 20，去掉一个数后剩下四个的平均数是 18，去掉的那个数是多少？只给数字。', c: (t) => (/(^|\D)28(\D|$)/.test(t) ? 1 : 0) },
  // ---------- 逻辑 ----------
  { id: 'lo1', cat: '逻辑', p: '已知「所有 A 都是 B」且「没有任何 B 是 C」。那么「所有 A 都不是 C」是否必然成立？只回答 成立 或 不成立。', c: (t) => /成立/.test(t) && !/不成立/.test(t) ? 1 : 0 },
  { id: 'lo2', cat: '逻辑', p: '岛上有骑士（永远说真话）和无赖（永远说假话）。你遇到甲、乙两人，甲说：「我们两个都是无赖。」请判断甲、乙各自的身份。只回答「甲是无赖，乙是骑士」这种格式。', c: (t) => /甲.{0,6}无赖/.test(t) && /乙.{0,6}骑士/.test(t) ? 1 : 0 },
  { id: 'lo3', cat: '逻辑', p: '一个立方体，用一个平面去切，最多能把它分成几块？只给数字。', c: (t) => (/(^|\D)2(\D|$)|两块|二块/.test(t) ? 1 : 0) },
  { id: 'lo4', cat: '逻辑', p: '有 5 个人排成一队，甲必须站在最前面，乙必须站在最后面，中间三人有多少种排法？只给数字。', c: (t) => (/(^|\D)6(\D|$)/.test(t) ? 1 : 0) },
  // ---------- 代码 ----------
  { id: 'co1', cat: '代码', p: 'Python：len([x for x in range(10) if x % 2]) 的结果是多少？只给数字。', c: (t) => (/(^|\D)5(\D|$)/.test(t) ? 1 : 0) },
  { id: 'co2', cat: '代码', p: "Python：'abc'.find('d') 的结果是多少？只给数字。", c: (t) => /-1/.test(t) ? 1 : 0 },
  { id: 'co3', cat: '代码', p: 'Python：sorted([3,1,2], key=lambda x:-x) 的结果是什么？只给列表。', c: (t) => /\[3,\s*2,\s*1\]/.test(t) ? 1 : 0 },
  { id: 'co4', cat: '代码', p: 'JavaScript：typeof null 的结果是什么？只给字符串。', c: (t) => /object/.test(t) ? 1 : 0 },
  { id: 'co5', cat: '代码', p: 'Python：print(0.1 + 0.2) 的输出是什么？只给输出内容。', c: (t) => /0\.30000000000000004/.test(t) ? 1 : 0 },
  { id: 'co6', cat: '代码', p: 'Python：len(set([1,2,2,3,3,3])) 的结果是多少？只给数字。', c: (t) => (/(^|\D)3(\D|$)/.test(t) ? 1 : 0) },
  // ---------- 知识 ----------
  { id: 'kn1', cat: '知识', p: '化学元素 Hg 的中文名称是什么？只给两个字。', c: (t) => /汞/.test(t) ? 1 : 0 },
  { id: 'kn2', cat: '知识', p: '光在真空中的速度约是多少米每秒？只给数字（可带单位）。', c: (t) => /299792458|299,792,458|3\s*[×x*]\s*10\s*[\^]?\s*[⁸8]|3\s*亿|3e8/i.test(t) ? 1 : 0 },
  { id: 'kn3', cat: '知识', p: '第一次世界大战爆发于哪一年？只给年份。', c: (t) => /1914/.test(t) ? 1 : 0 },
  { id: 'kn4', cat: '知识', p: '中国历史上最后一个皇帝是谁？只给人名。', c: (t) => /溥仪/.test(t) ? 1 : 0 },
  { id: 'kn5', cat: '知识', p: '珠穆朗玛峰的海拔高度是多少米（最新公布值）？只给数字。', c: (t) => /8848\.86|8848\.13|8849/.test(t) ? 1 : 0 },
  { id: 'kn6', cat: '知识', p: '「画蛇添足」这个成语出自哪部典籍？只给书名。', c: (t) => /战国策/.test(t) ? 1 : 0 },
  // ---------- 指令 / 格式 ----------
  { id: 'if1', cat: '指令', p: '把字符串 qwen4 倒序输出，只输出结果。', c: (t) => /4newq/.test(norm(t)) ? 1 : 0 },
  { id: 'if2', cat: '指令', p: '把下面三个词按英文字母顺序排列输出，只输出用空格分隔的三个词：banana apple cherry', c: (t) => /apple\s+banana\s+cherry/i.test(t) ? 1 : 0 },
  { id: 'if3', cat: '指令', p: '严格只输出这个 JSON，不要任何解释：{"a":1,"b":[true,null]}', c: (t) => { const s = t.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim(); try { const o = JSON.parse(s); return o.a === 1 && Array.isArray(o.b) && o.b[0] === true && o.b[1] === null ? 1 : 0; } catch { return 0; } } },
];

async function ask(q) {
  const body = { model: 'bench', messages: [{ role: 'user', content: q.p }], max_tokens: MAXTOK, temperature: 0, stream: false, chat_template_kwargs: { enable_thinking: true } };
  if (EFFORT) body.reasoning_effort = EFFORT;
  const t0 = Date.now();
  const r = await fetch(BASE + '/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) return { id: q.id, error: r.status + ' ' + (await r.text()).slice(0, 120) };
  const j = await r.json();
  const text = (j.choices[0].message.content || '').trim();
  const tm = j.timings || {};
  return { id: q.id, cat: q.cat, wall: Number(((Date.now() - t0) / 1000).toFixed(2)), gen_n: tm.predicted_n, tok: (j.usage && j.usage.completion_tokens) || null, gen_tps: tm.predicted_per_second ? Number(tm.predicted_per_second.toFixed(2)) : null, text, ok: q.c(text) };
}

const props = await (await fetch(BASE + '/props')).json();
console.log('== ' + LABEL + ' 28题 ==');
console.log('model=' + (props.model_path || '').split(/[\\/]/).pop());
console.log('id'.padEnd(6) + 'cat'.padEnd(8) + 'ans'.padEnd(5) + 'tps'.padEnd(7) + 'text');
const rows = [];
const byCat = {};
for (const q of Q) {
  const r = await ask(q);
  rows.push(r);
  if (r.error) { console.log(q.id.padEnd(6) + 'ERROR ' + r.error); continue; }
  byCat[r.cat] = byCat[r.cat] || [0, 0];
  byCat[r.cat][1]++;
  if (r.ok) byCat[r.cat][0]++;
  console.log(q.id.padEnd(6) + r.cat.padEnd(8) + (r.ok ? '对' : '错').padEnd(5) + String(r.gen_tps).padEnd(7) + JSON.stringify(r.text.slice(0, 40)));
}
const right = rows.filter((r) => r.ok).length;
const okTps = rows.filter((r) => r.gen_tps);
const avg = (okTps.reduce((s, r) => s + r.gen_tps, 0) / (okTps.length || 1)).toFixed(2);
const toks = rows.map(r => r.tok).filter(x => x != null);
const avgTok = (toks.reduce((a,b)=>a+b,0)/(toks.length||1)).toFixed(1);
console.log('-- 总分=' + right + '/' + Q.length + '  genTps=' + avg + '  effort=' + (EFFORT||'default') + '  avgTok=' + avgTok + '  totalTok=' + toks.reduce((a,b)=>a+b,0));
console.log('-- 分类: ' + Object.entries(byCat).map(([k, v]) => k + ' ' + v[0] + '/' + v[1]).join('  '));
const fs = await import('node:fs');
fs.writeFileSync(OUT, JSON.stringify({ meta: { label: LABEL, model: (props.model_path || '').split(/[\\/]/).pop(), at: new Date().toISOString() }, summary: { right, total: Q.length, genTps: avg, effort: EFFORT||'default', avgTok, byCat }, rows }, null, 2), 'utf8');
console.log('saved -> ' + OUT);


