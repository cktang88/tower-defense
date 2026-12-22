// Sim cost in the late-game battle (stage.mts), and a hash of the outcome: an optimisation must leave the hash alone.
//   node --expose-gc --import tsx tools/perf/latesim.mts [wave=19] [ticks=300]     PROF=file.cpuprofile  CROWD=0 (no pushing apart while measuring)
import { Session } from 'node:inspector/promises';
import fs from 'node:fs';
import { lateGame } from './stage.mts';
const wave = Number(process.argv[2] ?? 19), T = Number(process.argv[3] ?? 300);
const t0 = performance.now(), { w } = lateGame(wave, { alive: Number(process.env.ALIVE ?? 10000), hp: Number(process.env.HP ?? 40) });
const built = performance.now() - t0, start = w.aliveCount, s = new Session();
s.connect();
if (process.env.CROWD === '0') (w as any).crowd.on = false;
if (process.env.PROF) { await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 300 }); await s.post('Profiler.start'); }
const ms: number[] = [], cpu0 = (process as any).threadCpuUsage();
for (let k = 0; k < T; k++) { const a = performance.now(); w.tick(1 / 40); ms.push(performance.now() - a); w.drain(); }
const cpu = (process as any).threadCpuUsage(cpu0);
if (process.env.PROF) fs.writeFileSync(process.env.PROF, JSON.stringify((await s.post('Profiler.stop')).profile));
let h = 2166136261 >>> 0;
const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
mix(w.aliveCount); mix(w.stats.kills); mix(w.gold); mix(w.stats.damage); mix(w.projectiles.length); mix(w.rnd());
for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { mix(w.eX[i]); mix(w.eZ[i]); mix(w.eHp[i]); }
for (const t of w.towers) { mix(t.kills); mix(t.damageDealt); }
ms.sort((a, b) => a - b);
const q = (p: number) => ms[Math.min(T - 1, Math.floor(T * p))].toFixed(2);
console.log(`wave ${wave}: ${start} -> ${w.aliveCount} foes, ${w.fields.length} fields, ${w.projectiles.length} shots, built in ${(built / 1000).toFixed(1)} s; tick cpu ${((cpu.user + cpu.system) / 1000 / T).toFixed(2)} ms, p50 ${q(0.5)} p95 ${q(0.95)} p99 ${q(0.99)} worst ${q(1)}  hash ${h.toString(16)}`);
