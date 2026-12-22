// node --import tsx tools/balance/breaker-table.mts <folder of breaker.sh> [small.json name]   tables (Markdown) of one run; adds the raw numbers to small.json
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { ALL_DELIVERIES, ALL_MODS, DELIVERIES, MODS, type DeliveryId, type ModId } from '../../src/sim/components';
import { INERT } from '../../src/sim/inert';
const [, , dir, out, name] = process.argv, CROWD: DeliveryId[] = ['bolt', 'cannon', 'arc', 'nova', 'mine', 'summon', 'meteor'];
interface Row { mods: string; per: number; v: number; gold: number; specs: string }
interface Case { d: DeliveryId; job: string; e: string; bare: { v: number; per: number }; top: Row[]; other?: Row; singles: { m: ModId; x: number }[]; n: number }
const all: Case[] = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) { const [, e, job] = f.replace('.json', '').split('-'), o = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')), k = Object.keys(o)[0]; all.push({ ...o[k], d: k.split('/')[0], job, e }); }
// beside neighbours a bare tower can add next to nothing: then a multiple of it says nothing
const solid = (c: Case) => c.job !== 'mixed' || c.bare.v > 0.05 * c.top[0].v, times = (c: Case) => solid(c) ? (c.top[0].v / c.bare.v).toFixed(1) : '-';
const jobs = ['boss', 'swarm', 'mixed'];
all.sort((a, b) => ALL_DELIVERIES.indexOf(a.d) - ALL_DELIVERIES.indexOf(b.d) || jobs.indexOf(a.job) - jobs.indexOf(b.job) || b.e.localeCompare(a.e));
const say = (s: string) => MODS[s as ModId].name.split(' ')[0], set = (s: string) => s.split('+').map(say).join(', '), pct = (x: number) => `${Math.round(100 * x)}%`;
console.log('| Weapon | Fight | Best set | Paths | Times bare | Per 1000 gold | Best different set | Reaches |\n|---|---|---|---|---|---|---|---|');
for (const c of all) { const b = c.top[0]; console.log(`| ${DELIVERIES[c.d].name} | ${c.job}, ${c.e} | ${set(b.mods)} | ${b.specs.replace(',', ', ')} | ${times(c)} | ${Math.round(b.per)} | ${c.other ? set(c.other.mods) : '-'} | ${pct((c.other?.per ?? 0) / b.per)} |`); }
const reach = all.filter((c) => (c.other?.per ?? 0) >= 0.83 * c.top[0].per);
console.log(`\nDifferent set at 83% or more: **${reach.length} of ${all.length}** (${jobs.map((j) => `${j} ${reach.filter((c) => c.job === j).length} of ${all.filter((c) => c.job === j).length}`).join(', ')}); on average it reaches ${pct(all.reduce((n, c) => n + Math.min(1, (c.other?.per ?? 0) / c.top[0].per), 0) / all.length)}`);
const has = (c: Case, m: string) => c.top[0].mods.split('+').includes(m);
console.log('\n| Rune | In best sets | of cases where it does something | boss | swarm | mixed | In any set within 5% of the best |\n|---|---|---|---|---|---|---|');
const use = ALL_MODS.map((m) => { const can = all.filter((c) => !INERT[m]?.[c.d]), inn = can.filter((c) => has(c, m)), near = can.filter((c) => c.top.some((r) => r.per >= 0.95 * c.top[0].per && r.mods.split('+').includes(m))); return { m, can, inn, near, x: inn.length / can.length }; }).sort((a, b) => b.x - a.x);
for (const u of use) console.log(`| ${MODS[u.m].name} | ${pct(u.x)} | ${u.inn.length} of ${u.can.length} | ${jobs.map((j) => u.inn.filter((c) => c.job === j).length).join(' | ')} | ${u.near.length} |`);
const pairs = new Map<string, Case[]>();
for (const c of all) { const m = c.top[0].mods.split('+').sort(), got = new Set<string>(); for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) got.add(`${m[i]}+${m[j]}`); for (const k of got) pairs.set(k, [...(pairs.get(k) ?? []), c]); }
console.log('\n| Pair in the best set | Cases | boss | swarm | mixed | Weapons |\n|---|---|---|---|---|---|');
for (const [k, cs] of [...pairs].sort((a, b) => b[1].length - a[1].length).filter((p) => p[1].length >= 3 || p[0] === 'serrated+shatter')) console.log(`| ${set(k)} | ${cs.length} | ${jobs.map((j) => cs.filter((c) => c.job === j).length).join(' | ')} | ${new Set(cs.map((c) => c.d)).size} |`);
const get = (d: DeliveryId, e: string) => all.find((c) => c.d === d && c.job === 'boss' && c.e === e)?.top[0].per ?? NaN;
console.log('\n| Crowd weapon on a boss, per gold | fire: of the Lens | of the Harpoon | arcane: of the Lens | of the Harpoon |\n|---|---|---|---|---|');
for (const d of CROWD) console.log(`| ${DELIVERIES[d].name} | ${['fire', 'arcane'].flatMap((e) => (['beam', 'harpoon'] as const).map((o) => pct(get(d, e) / get(o, e)))).join(' | ')} |`);
console.log('\nOver 8 times the bare tower: ' + (all.filter((c) => solid(c) && c.top[0].v > 8 * c.bare.v).map((c) => `${DELIVERIES[c.d].name} ${c.job} ${c.e} ${(c.top[0].v / c.bare.v).toFixed(1)} (${set(c.top[0].mods)})`).join('; ') || 'none'));
if (out) { const o = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
  o[name ?? dir.split('/').pop()!] = all.map((c) => ({ weapon: c.d, fight: c.job, element: c.e, bare: Math.round(c.bare.v), sets: c.n, top: c.top.slice(0, 5).map((r) => [r.mods, Math.round(r.v), Math.round(r.per)]), other: c.other && [c.other.mods, Math.round(c.other.v), Math.round(c.other.per)], alone: Object.fromEntries(c.singles.map((s) => [s.m, +s.x.toFixed(2)])) }));
  writeFileSync(out, '{\n' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: [\n${(v as any[]).map((x) => JSON.stringify(x)).join(',\n')}\n]`).join(',\n') + '\n}\n'); }
