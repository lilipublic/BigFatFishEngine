#!/usr/bin/env node
// upload_gate.mjs — 上传前门禁（AGENTS.md §3.3）。用法: node tools/upload_gate.mjs
// 检查四件套一致 + CHANGELOG 引用的文件存在 + §3.3 在位。
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const fails = [];
const oks = [];
const check = (cond, msg) => (cond ? oks : fails).push(msg);

const V = read('VERSION').trim();
const CH = read('CHANGELOG.md');
const RD = read('README.md');
const IT = read('docs/ITERATIONS.md');
const AG = read('AGENTS.md');

check(/^\d+\.\d+\.\d+$/.test(V), `VERSION 格式: ${V}`);
const reHead = new RegExp('^## v' + V.replace(/\./g, '\\.') + ' — \\d{4}-\\d{2}-\\d{2}(?: \\d{2}:\\d{2})?\\s*$', 'm');
const mh = CH.match(reHead);
const firstHead = CH.match(/^## v[^\n]+/m);
check(!!firstHead && firstHead[0].split(/\s+/)[1] === 'v' + V, `CHANGELOG 第一节就是 v${V}（不是旧版）`);
check(!!mh, `CHANGELOG 顶部有 "## v${V} — YYYY-MM-DD HH:MM"`);
check(!!mh && / \d{2}:\d{2}\s*$/.test(mh[0]), `CHANGELOG 顶部版本节带时间 HH:MM（用户 2026-12-22 要求：以后版本更新要加时间）`);
check(RD.includes('> **版本：v' + V + '**'), `README 版本行 = v${V}`);
check(new RegExp('^\\| \\*\\*v' + V.replace(/\./g, '\\.') + '\\*\\* \\|', 'm').test(RD), `README 迭代表有 v${V} 行`);
check(new RegExp('\\*\\*v' + V.replace(/\./g, '\\.') + '\\*\\*').test(IT), `docs/ITERATIONS.md 有 v${V} 行`);
check(AG.includes('## 3.3') && AG.includes('上库门禁'), 'AGENTS.md §3.3 上库门禁在位');
check(RD.includes('§3.3') || RD.includes('upload_gate'), 'README 指向门禁');

// CHANGELOG 的 v<V> 节里提到的 docs/... tools/... 文件必须存在
if (mh) {
  const start = mh.index;
  const rest = CH.slice(start + mh[0].length);
  const next = rest.search(/^## v/m);
  const sec = next === -1 ? rest : rest.slice(0, next);
  const paths = new Set([...sec.matchAll(/(?<![\w/])((?:docs|tools)\/[\w.\-/]+)/g)].map(m => m[1].replace(/[.。,，)]+$/, '')));
  for (const p of paths) check(existsSync(join(root, p)), `CHANGELOG 引用的文件存在: ${p}`);
  check(/§\d+|benchmarks/.test(sec) || sec.length > 0, 'CHANGELOG 节非空');
}

for (const s of oks) console.log('PASS  ' + s);
for (const s of fails) console.log('FAIL  ' + s);
console.log(fails.length ? `\nUPLOAD GATE: FAIL (${fails.length}) — 修好再 push` : `\nUPLOAD GATE: PASS — v${V} 四件套一致`);
process.exit(fails.length ? 1 : 0);
