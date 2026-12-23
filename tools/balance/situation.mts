// Is one rune the best answer in the situation made for it? The best set with it against the best without it, both on seeds the search never saw.
// RUNES2=1 node --import tsx tools/balance/situation.mts bolt fire column rail   situations: column, warded (a column behind wards), loose (14 orcs 6 m apart), strays (24 goblins 4 m apart), and every job of breaker.mts
import { search, repeat, type Job } from './breaker.mts';
const [, , d, e, job, rune] = process.argv as any[];
const q: any = search(d, e, job as Job, 6, 3), has = (x: any) => x.mods.split('+').includes(rune), rows = q.rows;
const pick = [...q.top.slice(0, 5), ...rows.filter(has).slice(0, 6), ...rows.filter((x: any) => !has(x)).slice(0, 6)].map((x) => ({ ...x, per: 1000 }));
const f: any = repeat({ ...q, top: pick, rows: pick }, d, e, job, 6, 3), a = f.top.find((x: any) => !has(x)), b = f.top.find(has);
const sg = q.singles.map((s: any) => `${s.m} ${s.x.toFixed(2)}`);
console.log(`${job} ${d} ${e}: with ${rune} ${Math.round(b.per)} ${b.mods}[${b.specs}] | without ${Math.round(a.per)} ${a.mods}[${a.specs}] => ${Math.round((100 * b.per) / a.per)}% | bare ${Math.round(f.bare.per)} | alone: ${sg.slice(0, 5).join(', ')}; ${sg.find((x: string) => x.startsWith(rune))}`);
