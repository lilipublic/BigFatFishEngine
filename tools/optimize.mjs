#!/usr/bin/env node
// 大肥鱼引擎 · 一键优化（分析器）
//
//   node tools/optimize.mjs [--port 8083] [--json]
//
// 做的事：探测显卡/内存 → 读 /health /metrics → 跑一次 m400（3×400 token）
//        → 对照本仓库的实测数据 → 给建议 + 推荐预设名。
// 面板 8095 顶栏的「⚡ 一键优化」按钮调用这个脚本（/api/optimize）。
//
// 它不改任何配置：只报告。真正“应用”由面板按钮按推荐预设调 /api/presets/apply 完成。

import { execFileSync } from 'node:child_process';
import os from 'node:os';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const port = Number(arg('--port', process.env.BFY_PORT || 8083));
const asJson = argv.includes('--json');
const BASE = 'http://127.0.0.1:' + port;

const PROMPTS = [
  'Write 400 words about the sea.',
  'Explain how a diesel engine works, about 400 words.',
  'Write a 400-word short story about a lighthouse keeper.'
];

async function getJson(path) {
  try { const r = await fetch(BASE + path); if (!r.ok) return null; return await r.json(); } catch { return null; }
}

// 与 tools/m400.mjs 同一口径：客户端数 content+reasoning 增量，三题取中位
async function bench400() {
  const out = [];
  for (const p of PROMPTS) {
    const t0 = Date.now();
    let r;
    try {
      r = await fetch(BASE + '/v1/chat/completions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: p }], max_tokens: 400, temperature: 0.4, stream: true })
      });
    } catch (e) { out.push({ error: String(e) }); continue; }
    if (!r.ok) { out.push({ error: r.status }); continue; }
    const rd = r.body.getReader(); const dec = new TextDecoder();
    let buf = '', n = 0, tF = 0, tL = 0;
    while (true) {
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
    out.push({ tokens: n, tok_s: +((n - 1) / ((tL - tF) / 1000)).toFixed(2), wall_s: +((tL - t0) / 1000).toFixed(1) });
  }
  const rates = out.filter(o => o.tok_s).map(o => o.tok_s).sort((a, b) => a - b);
  const median = rates.length ? (rates.length % 2 ? rates[(rates.length - 1) / 2] : (rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2) : null;
  return { runs: out, median };
}

function gpuInfo() {
  try {
    const s = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total,memory.free,driver_version', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split('\n')[0];
    const f = s.split(',').map(x => x.trim());
    return { name: f[0], vramMiB: Number(f[1]), freeMiB: Number(f[2]), driver: f[3] };
  } catch { return null; }
}

function classify(gpu) {
  const n = ((gpu && gpu.name) || '').toLowerCase();
  if (n.includes('4090')) return 'rtx4090-24gb';
  if (n.includes('4060') && n.includes('laptop')) return 'thinkbook-16-g6-plus-4060-8gb';
  if (n.includes('2060') || (gpu && gpu.vramMiB && gpu.vramMiB <= 6200)) return 'rtx2060-6gb';
  return 'other';
}

const health = await getJson('/health');
const metrics = await getJson('/metrics');
const gpu = gpuInfo();
const ramGiB = +(os.totalmem() / 2 ** 30).toFixed(1);
const profile = classify(gpu);
const eng = (metrics && metrics.engine) || {};
const ctx = health && (health.max_context || health.context);

const result = {
  ok: true, port, gpu, ramGiB, profile,
  health: health ? { loaded: health.loaded, status: health.status, max_context: health.max_context || health.context, model: health.model } : null,
  engine: { expert_slots: eng.expert_slots, experts: eng.experts, max_context: eng.max_context, version: eng.version },
  bench: null, advice: [], preset: null, configFile: null
};

if (!health) {
  result.ok = false;
  result.advice.push('引擎没响应（' + BASE + '）：先点「▶ 启动引擎」，等 loaded=true。');
} else if (health.loaded !== true) {
  result.ok = false;
  result.advice.push('引擎还在加载（loaded=false）：等 1–2 分钟再试。');
} else {
  result.bench = await bench400();
  const med = result.bench.median;
  const a = result.advice;

  if (profile === 'thinkbook-16-g6-plus-4060-8gb') {
    result.configFile = 'configs/thinkbook-16-g6-plus-4060-8gb/native-8083.json';
    a.push('检测到 RTX 4060 Laptop 8GB：用 configs/thinkbook-16-g6-plus-4060-8gb/ 的配置（128K、--vram-physical、--prompt-batch 2048、--threads 12、无 --expert-profile）。');
    a.push('内屏走核显（混合模式）才加 --vram-physical；切了独显直连就去掉。');
  }
  if (profile === 'rtx2060-6gb') {
    result.preset = '默认（视频配方）';
    a.push('检测到 6GB 档：推荐的预设是「默认（视频配方）」（本仓库实测 80–84 tok/s）。');
  }
  if (profile === 'rtx4090-24gb') {
    result.configFile = 'configs/rtx4090-24gb/';
    a.push('检测到 RTX 4090 24GB：用 configs/rtx4090-24gb/（seppia v0.7.0 或 strata 两条路），一条命令切：python tools/bfe_engine.py use seppia | use strata（docs/ENGINES.md）。');
  }
  if (profile === 'other') {
    a.push('没匹配到本仓库的机型档：先把「默认（视频配方）」或 ThinkBook 档里的参数抄一份，再按 --threads=物理核数 微调。');
  }

  if (ctx && Number(ctx) > 262144) {
    a.push('--max-context=' + ctx + ' 在 6/8GB 上只是参数上限：6GB 默认配方实测 133K 就 no VRAM（§27），8GB 参考 128K。想真的用长上下文，把预设换成「上下文 128K / 256K」。');
  }
  if (med != null) {
    if (profile === 'rtx2060-6gb' && med < 65) a.push('m400 中位 ' + med + ' 偏低（预期 75–84）：先关占 CPU 的浏览器视频/其它程序；确认引擎是 High 优先级。');
    else if (med >= 65) a.push('m400 中位 ' + med + ' tok/s：在预期区间内。');
  }
  a.push('试完改动要复测：node tools/m400.mjs ' + port + '（3×400 token，取中位）。');
}

if (asJson) {
  console.log(JSON.stringify(result));
} else {
  console.log('GPU        :', gpu ? gpu.name + ' · ' + gpu.vramMiB + ' MiB · 驱动 ' + gpu.driver : '（nvidia-smi 不可用）');
  console.log('RAM        :', ramGiB, 'GB');
  console.log('机型档     :', profile);
  if (result.bench) console.log('m400       :', result.bench.median, 'tok/s  →', JSON.stringify(result.bench.runs.map(r => r.tok_s)));
  console.log('推荐预设   :', result.preset || '（无内置推荐）');
  console.log('建议       :'); for (const s of result.advice) console.log('  -', s);
}
