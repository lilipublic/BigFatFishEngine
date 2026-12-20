import fs from 'node:fs';
﻿const base='http://127.0.0.1:8083';
const out=[]; const t0=Date.now();
function rec(name, ok, detail){ out.push({name, ok, detail:String(detail||'')}); console.log((ok?'PASS':'FAIL')+'  '+name+(detail?'  — '+detail:'')); }
async function j(path, opt){ const r=await fetch(base+path,opt); const t=await r.text(); let j=null; try{j=JSON.parse(t)}catch{} return {status:r.status, json:j, text:t}; }
// 1. metadata endpoints
{ const h=await j('/health'); rec('health', h.status===200 && h.json?.status==='ok' && h.json?.loaded===true, 'ctx='+h.json?.max_context+' images='+h.json?.images); }
{ const h=await j('/health'); const EXP=Number(process.env.EXPECT_CTX||1048576); rec('max_context '+EXP, h.json?.max_context===EXP, String(h.json?.max_context)); }
{ const m=await j('/v1/models'); rec('/v1/models', m.status===200 && Array.isArray(m.json?.data) && m.json.data.length>0, m.json?.data?.[0]?.id||('HTTP '+m.status)); }
{ const m=await j('/props'); rec('/props', m.status===200, 'HTTP '+m.status); }
{ const m=await j('/slots'); rec('/slots', m.status===200, 'HTTP '+m.status); }
{ const m=await j('/metrics'); rec('/metrics', m.status===200 && !!m.json?.totals && !!m.json?.history, 'keys='+Object.keys(m.json||{}).length); }
// 2. OpenAI non-stream
{ const r=await j('/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'x',messages:[{role:'user',content:'Say hi in 3 words.'}],max_tokens:24,stream:false,chat_template_kwargs:{enable_thinking:false}})});
  const c=r.json?.choices?.[0]?.message?.content; rec('OpenAI non-stream', r.status===200 && typeof c==='string' && c.length>0, 'content='+JSON.stringify(c).slice(0,40)+' usage='+JSON.stringify(r.json?.usage)); }
// 3. OpenAI stream
{ const r=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'x',messages:[{role:'user',content:'Count 1 to 5.'}],max_tokens:30,stream:true,chat_template_kwargs:{enable_thinking:false}})});
  const t=await r.text(); const lines=t.split('\n').filter(l=>l.startsWith('data: ')); const done=lines.includes('data: [DONE]'); let content='';
  for(const l of lines){ if(l==='data: [DONE]') continue; try{ const d=JSON.parse(l.slice(6)); const c=d.choices?.[0]?.delta?.content; if(c) content+=c; }catch{} }
  rec('OpenAI stream', r.status===200 && lines.length>=2 && done && content.length>0, 'lines='+lines.length+' done='+done+' content='+JSON.stringify(content.slice(0,30))); }
// 4. Anthropic messages
{ const r=await j('/v1/messages',{method:'POST',headers:{'content-type':'application/json','anthropic-version':'2023-06-01'},body:JSON.stringify({model:'x',max_tokens:24,messages:[{role:'user',content:'Say hi.'}]})});
  const ok=r.status===200 && (r.json?.content?.length>0 || typeof r.json?.content==='string'); rec('Anthropic /v1/messages', ok, 'HTTP '+r.status+' '+JSON.stringify(r.json)?.slice(0,120)); }
// 5. invalid JSON
{ const r=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:'{"messages": ['}); rec('invalid JSON -> 4xx', r.status>=400 && r.status<500, 'HTTP '+r.status); }
// 6. missing messages
{ const r=await j('/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'x',max_tokens:8})}); rec('missing messages -> 4xx', r.status>=400 && r.status<500, 'HTTP '+r.status+' '+r.text.slice(0,120)); }
// 7. context overflow (2M words)
{ try{ const big='word '.repeat(2000000); const r=await j('/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'x',messages:[{role:'user',content:big}],max_tokens:8,stream:false})}); rec('oversized prompt -> 4xx', r.status>=400 && r.status<500, 'HTTP '+r.status+' '+r.text.slice(0,120)); }catch(e){ rec('oversized prompt -> 4xx', false, 'EXC '+e.message.slice(0,80)); } }
// 8. concurrency (2 at once)
{ const body=JSON.stringify({model:'x',messages:[{role:'user',content:'Say hi.'}],max_tokens:16,stream:false,chat_template_kwargs:{enable_thinking:false}});
  const [a,b]=await Promise.all([fetch(base+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body}), fetch(base+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body})]);
  rec('2 concurrent requests', a.status===200 && b.status===200, 'HTTP '+a.status+'/'+b.status); }
// 9. abort mid-stream then recover
{ try{ const c=new AbortController(); const r=await fetch(base+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},signal:c.signal,body:JSON.stringify({model:'x',messages:[{role:'user',content:'Write a long essay.'}],max_tokens:2000,stream:true})});
    const rd=r.body.getReader(); await rd.read(); await rd.read(); c.abort();
  }catch(e){}
  await new Promise(r=>setTimeout(r,1500));
  const r=await j('/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'x',messages:[{role:'user',content:'hi'}],max_tokens:8,stream:false,chat_template_kwargs:{enable_thinking:false}})});
  rec('abort mid-stream then next request', r.status===200, 'HTTP '+r.status); }
// 10. health after everything
{ const h=await j('/health'); rec('health after tests', h.status===200 && h.json?.loaded===true, 'loaded='+h.json?.loaded); }
const fails=out.filter(x=>!x.ok);
console.log(`\nPREFLIGHT: ${out.length-fails.length}/${out.length} passed in ${((Date.now()-t0)/1000).toFixed(1)}s`);
fs_write(out);
function fs_write(o){ try{ fs.writeFileSync('D:\\HarnessWork\\kvmem\\reports\\preflight-8083.json', JSON.stringify({at:new Date().toISOString(), results:o}, null, 1)); }catch(e){} }
