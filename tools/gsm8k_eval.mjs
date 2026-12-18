import fs from 'fs';
const port = Number(process.argv[2]||8083), N = Number(process.argv[3]||20), mode = process.argv[4]||'think';
const rows = fs.readFileSync('D:\\HarnessWork\\_upstream\\gsm8k_test.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l));
const out = [];
function num(s){ if(s==null) return null; s=String(s).replace(/,/g,'').replace(/\$|\s/g,''); const m=s.match(/-?\d+(?:\.\d+)?/); return m?Number(m[0]):null; }
function pick(s){ const m=[...String(s).matchAll(/####\s*([^\n]+)/g)]; if(m.length) return m[m.length-1][1]; const nums=[...String(s).matchAll(/-?\d+(?:\.\d+)?/g)]; return nums.length? nums[nums.length-1][0]:null; }
for(let i=0;i<N;i++){
  const r=rows[i];
  const prompt='Solve this math problem. Give the final numeric answer on the last line as: #### <number>\n\n'+r.question;
  const t0=Date.now();
  try{
    const res=await fetch(`http://127.0.0.1:${port}/v1/chat/completions`,{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(300000),body:JSON.stringify({model:'x',messages:[{role:'user',content:prompt}],max_tokens:1400,temperature:0,stream:false,chat_template_kwargs:{enable_thinking:mode==='think'}})});
    const j=await res.json();
    const text=j.choices?.[0]?.message?.content||'';
    const got=num(pick(text)), want=num(pick(r.answer));
    const ok = got!==null && want!==null && Math.abs(got-want) < 1e-6;
    out.push({i, ok, got, want, ms:Date.now()-t0});
    console.log(i, ok?'OK':'FAIL', 'got', got, 'want', want, (Date.now()-t0)+'ms');
  }catch(e){ out.push({i, ok:false, err:String(e.name||e)}); console.log(i,'ERR',e.name||e); }
}
const ok=out.filter(x=>x.ok).length;
console.log(`GSM8K ${mode} on ${port}: ${ok}/${N}`);
fs.writeFileSync('D:\\HarnessWork\\_upstream\\gsm8k_eval_'+port+'_'+mode+'.json', JSON.stringify({port,N,mode,ok,total:N,rows:out},null,1));

