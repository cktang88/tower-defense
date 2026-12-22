// Top functions of a .cpuprofile by self and total time: node tools/perf/top.mjs file.cpuprofile [frames] [n]
import fs from 'node:fs';
const [f, frames = '1', N = '40'] = process.argv.slice(2), p = JSON.parse(fs.readFileSync(f)), byId = new Map(p.nodes.map((n) => [n.id, n]));
const dt = new Map(); p.samples.forEach((s, i) => dt.set(s, (dt.get(s) ?? 0) + p.timeDeltas[i]));
const name = (n) => { const c = n.callFrame; return `${c.functionName || '(anon)'} ${c.url.split('/').slice(-2).join('/')}:${c.lineNumber + 1}`; };
const self = new Map(), total = new Map();
const walk = (n, stack) => {
  const k = name(n); let t = dt.get(n.id) ?? 0; self.set(k, (self.get(k) ?? 0) + t);
  const fresh = !stack.has(k); if (fresh) stack.add(k);
  for (const c of n.children ?? []) t += walk(byId.get(c), stack);
  if (fresh) { stack.delete(k); total.set(k, (total.get(k) ?? 0) + t); }
  return t;
};
walk(p.nodes[0], new Set());
const show = (m, title) => { console.log(title); [...m].sort((a, b) => b[1] - a[1]).slice(0, +N).forEach(([k, v]) => console.log(`${(v / 1000 / +frames).toFixed(2).padStart(8)} ms  ${k}`)); };
show(self, 'SELF per frame'); show(total, 'TOTAL per frame');
