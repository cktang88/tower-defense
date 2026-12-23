// Does every rune do what its card says, against the enemies it is for? One tower beside a real road, enemies walking past it,
// the same fight with and without the rune:
//   node --import tsx tools/balance/contracts.mts run <out.json> [weapons] [levels] [seeds] [runes]     measure (slow: minutes a weapon)
//   node --import tsx tools/balance/contracts.mts report <in.json,...> [out.md]                 the table, and what fails its contract
//   node --import tsx tools/balance/contracts.mts bare tests/bare-towers.json                    what plain towers deal: write it anew after a change that was meant
//   node --import tsx tools/balance/contracts.mts one <weapon> <rune> [element] [level]         one rune against every enemy
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt } from '../../src/sim/map';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../../src/sim/enemies';
import { SPRING_ON, WRECKER_ON, ALL_DELIVERIES, ALL_MODS, DELIVERIES, ELEMENT_INDEX, MODS, type DeliveryId, type ElementId, type ModId, type Recipe } from '../../src/sim/components';
import { INERT } from '../../src/sim/inert';
import { CONTRACTS, type Foe } from '../../tests/rune-contracts';
import { CORE_CONTRACTS, ELEMENT_CONTRACTS, PATH_CONTRACTS, RELIC_CONTRACTS, type CardContract } from '../../tests/card-contracts';
import { SPEC_BY_ID } from '../../src/sim/specs';
import { CORE_BY_ID } from '../../src/sim/cores';
import { RELIC_BY_ID } from '../../src/game/run';

export interface Build { d: DeliveryId; e: ElementId; /** its second element */ e2?: ElementId; mods: ModId[]; level: number; specs?: string[]; cores?: string[]; when?: Recipe['when']; what?: Recipe['what'] }
/** who walks past: kind, how many, metres between them */
export const FOES: Record<Foe, { groups: [EnemyKind, number, number][]; affix?: number; gear?: boolean; wall?: boolean }> = {
  swarm: { groups: [['goblin', 50, 0.5]] }, brutes: { groups: [['orc', 14, 1.4]] }, ogres: { groups: [['ogre', 3, 5]] }, juggernaut: { groups: [['juggernaut', 1, 0]] },
  flyers: { groups: [['imp', 24, 0.9]] }, undead: { groups: [['skeleton', 30, 0.7]] }, shaman: { groups: [['skeleton', 24, 0.7], ['shaman', 2, 6]] },
  burrower: { groups: [['burrower', 8, 2]] }, champions: { groups: [['orc', 4, 3]], affix: AFFIX.champion, gear: true }, boss: { groups: [['boss', 1, 0]] },
  lone: { groups: [['goblin', 1, 0]] }, wall: { groups: [['orc', 10, 1], ['goblin', 25, 0.5]], wall: true },
};
export const ALL_FOES = Object.keys(FOES) as Foe[];
const STEP = 1 / 40, map = generateMap(3), path = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 };
/** open ground 7 m from the road, with road enough before and behind */
const SPOTS = (() => {
  const out: { x: number; z: number; s: number }[] = [];
  for (let s = 60; s < path.length - 45 && out.length < 40; s += 1) for (const k of [1, -1]) {
    pathPoint(path, s, P); const x = P.x - P.tz * 7 * k, z = P.z + P.tx * 7 * k;
    if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, P.x, P.z)) < 2.5 && out.every((o) => Math.hypot(o.x - x, o.z - z) > 5)) out.push({ x, z, s });
  }
  return out;
})();
/** three neighbours, close enough for a Resonance Crystal */
const BESIDE = (() => {
  const at = SPOTS[0], out: { x: number; z: number }[] = [];
  for (let r = 4; r < 13 && out.length < 3; r += 0.5) for (let a = 0; a < 6.28 && out.length < 3; a += 0.3) {
    const x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
    let gap = 1e9; for (let s = at.s - 20; s < at.s + 20; s += 1) { pathPoint(path, s, P); gap = Math.min(gap, Math.hypot(x - P.x, z - P.z)); }
    if (gap < 9.5 && canBuild(map, x, z) && out.every((o) => Math.hypot(o.x - x, o.z - z) >= 4)) out.push({ x, z });
  }
  if (out.length < 3) throw new Error('no room for neighbours');
  return out;
})();
export interface Result { gold: number; /** share of all their health they lost */ lost: number; own: number; all: number; killed: number; /** mean metres walked */ way: number }

/** the road from where it comes within `r` metres of the tower to where it has left them */
function stretch(r: number): [number, number] {
  const at = SPOTS[0], out = (s: number) => { pathPoint(path, s, P); return Math.hypot(P.x - at.x, P.z - at.z) > r; };
  let a = at.s, b = at.s;
  while (a > 26 && !out(a)) a--;
  while (b < path.length - 25 && !out(b)) b++;
  return [a, b];
}
export function fight(b: Build, foe: Foe, hpMul: number, seed: number, near = false, prep?: (w: World) => void): Result {
  const w = new World(map, seed) as any, F = FOES[foe], at = SPOTS[0];
  w.gold = 0; w.lives = 1e6; w.strata.on = false; prep?.(w);
  const put = (r: Recipe, x: number, z: number, lv: number) => { const t = w.placeTower(r, x, z); t.level = lv; t.hp = t.maxHp = 1e12; return t; };
  const t = put({ delivery: b.d, element: b.e, ...(b.e2 ? { element2: b.e2 } : {}), mods: b.mods, when: b.when ?? 'none', what: b.what ?? 'nova' }, at.x, at.z, b.level);
  if (foe === 'boss') t.targetMode = 'strong'; // his goblins would draw the fire; a player aims at him
  t.specs = b.specs; t.cores = b.cores;
  if (near) for (const [k, d] of (['bolt', 'cannon', 'arc'] as const).entries()) put({ delivery: d, element: 'arcane', mods: [], when: 'none', what: 'nova' }, BESIDE[k].x, BESIDE[k].z, b.level);
  w.recompileAll();
  const reach = Math.min(30, DELIVERIES[b.d].range), slow = ENEMY_TYPES[ENEMY_INDEX[F.groups[0][0]]].speed;
  // the first of them starts well out of reach (a longer range must be able to show), and the fight lasts until the last has passed
  const [head, end] = stretch(reach * 1.9), mine: [number, number, number][] = [];
  let column = 0;
  for (const [kind, n, gap] of F.groups) for (let k = 0; k < n; k++) {
    const i = w.spawn(ENEMY_INDEX[kind], 0, F.affix ?? 0, hpMul, Math.max(1, head - k * gap), F.gear && k % 2 ? ELEMENT_INDEX[b.e] + 1 : 0);
    if (ENEMY_TYPES[ENEMY_INDEX[kind]].flying) { // they make straight for the gate: start where that line runs past the tower
      pathPoint(path, at.s, P); const qx = P.x, qz = P.z; pathPoint(path, path.length, P);
      const dx = qx - P.x, dz = qz - P.z, d = Math.hypot(dx, dz), r = Math.min(reach * 1.7, 34) + k * gap, side = ((k * 7) % 5) - 2;
      w.eX[i] = qx + (dx / d) * r - (dz / d) * side; w.eZ[i] = qz + (dz / d) * r + (dx / d) * side;
    }
    column = Math.max(column, k * gap); mine.push([i, w.eSerial[i], w.eMaxHp[i]]);
  }
  if (F.wall) { pathPoint(path, at.s, P); w.placeBarricade(P.x, P.z, 1e9); }
  const s0 = mine.map(([i]) => w.eS[i]), secs = F.groups[0][0] === 'imp' ? (reach * 3.4 + column) / slow : Math.min(50, (1.1 * (end - head) + column) / slow);
  for (let k = 0; k < secs / STEP; k++) { for (const q of w.towers) { q.hp = q.maxHp = 1e12; if (q.wrecked) { q.wrecked = false; q.disabled = 0; } } w.tick(STEP); w.drain(); } // a heavy one that walks by may not flatten the tower
  let had = 0, left = 0, killed = 0, way = 0;
  mine.forEach(([i, serial, hp], k) => {
    had += hp;
    if (w.eAlive[i] && w.eSerial[i] === serial) { left += Math.min(hp, w.eHp[i]); way += w.eS[i] - s0[k]; } else killed++;
  });
  return { gold: w.stats.goldEarned ?? w.gold, lost: 1 - left / had, own: t.damageDealt, all: w.stats.damage, killed, way: way / Math.max(1, mine.length - killed) };
}
/** health at which the plain tower (or the group) takes about half of a crowd's, a third of a big one's: room to show what a rune adds, and some still die */
export function toughness(b: Build, foe: Foe, near: boolean, dies = false, aim = dies ? 0.72 : FOES[foe].groups[0][1] > 3 ? 0.5 : 0.33): number {
  let m = 1;
  for (let k = 0; k < 6; k++) {
    const r = fight(b, foe, m, 1, near).lost;
    if (Math.abs(r - aim) < 0.08) break;
    m = Math.min(1e7, Math.max(0.02, m * (r > 0.97 ? 6 : Math.max(0.05, r / aim))));
  }
  return m;
}
/** the prism has no shot of its own, and the Spring Plate lies on the road and has tests of its role (tests/spring.test.ts) */
export const WEAPONS = ALL_DELIVERIES.filter((d) => d !== 'prism' && d !== 'spring' && d !== 'wrecker');
export const worksOn = (m: ModId, d: DeliveryId) => WEAPONS.includes(d) && !INERT[m]?.[d];
/** two runes everybody has: many small hits */
export const COMPANY = (d: DeliveryId, m: ModId): ModId[] => (d === 'nova' || d === 'harpoon' ? ['rapid', 'giant'] : m === 'rapid' ? ['multishot', 'multishot'] : ['rapid', 'multishot']);
export interface Row { m: ModId; d: DeliveryId; e: ElementId; level: number; company: boolean; foe: Foe; near: boolean; x: number; own: number; hp: number; way: number; kills: number; sd: number }

/** what works through kills is tried on enemies that do die */
const DIES = (m: ModId, d: DeliveryId) => m === 'shatter' || (m === 'duplicate' && d === 'summon');
export function gain(m: ModId, d: DeliveryId, e: ElementId, level: number, company: boolean, foe: Foe, near: boolean, seeds: number, hard: Map<string, number>, base: Map<string, Result[]>, second = true): Row {
  // a Focus Lens and a Sky Anchor do not lay their second element: they wound instead
  const pair = second ? CONTRACTS[m].second?.[e] : undefined, wounds = pair && (d === 'beam' || d === 'meteor'), e2 = wounds ? undefined : pair;
  const rest: ModId[] = [...(company ? COMPANY(d, m) : []), ...(wounds ? ['serrated' as const] : [])], b: Build = { d, e, e2, mods: rest, level }, dies = DIES(m, d), key = [d, e, e2, level, rest, foe, near, dies].join();
  if (!hard.has(key)) hard.set(key, toughness(b, foe, near, dies));
  const hp = hard.get(key)!;
  if (!base.has(key)) base.set(key, Array.from({ length: seeds }, (_, k) => fight(b, foe, hp, 11 + k, near)));
  const was = base.get(key)!, now = was.map((_, k) => fight({ ...b, mods: [...rest, m] }, foe, hp, 11 + k, near));
  const avg = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length, r = now.map((n, k) => n.lost / Math.max(1e-9, avg(was.map((o) => o.lost))) );
  const x = avg(r);
  return { m, d, e, level, company, foe, near, x, own: avg(now.map((n) => n.own)) / Math.max(1e-9, avg(was.map((n) => n.own))), hp,
    way: avg(now.map((n) => n.way)) - avg(was.map((n) => n.way)), kills: avg(now.map((n) => n.killed)) - avg(was.map((n) => n.killed)), sd: Math.sqrt(avg(r.map((v) => (v - x) ** 2))) };
}

const geo = (v: number[]) => (v.length ? Math.exp(v.reduce((p, q) => p + Math.log(Math.max(0.05, q)), 0) / v.length) : NaN);
export type CardKind = 'path' | 'core' | 'relic';
export const CARDS: Record<CardKind, Record<string, CardContract>> = { path: PATH_CONTRACTS, core: CORE_CONTRACTS, relic: RELIC_CONTRACTS };
/** a path, Keystone, Law or relic against one enemy: health lost, gold and metres, each against the same fight without it */
export function cardGain(kind: CardKind, id: string, foe: Foe, level = 6, seeds = 3): { x: number; gold: number; way: number; own: number } {
  const c = CARDS[kind][id], b: Build = { d: c.d ?? 'bolt', e: c.e ?? 'arcane', mods: c.mods ?? [], level, when: c.when, what: c.what }, near = c.gain === 'group';
  const core = kind === 'core' ? CORE_BY_ID[id] : undefined;
  const prep = kind === 'relic' ? (w: World) => RELIC_BY_ID[id].apply(w) : core?.kind === 'law' ? (w: World) => { w.laws = [id]; core.swear?.(w); } : undefined;
  const wears: Build = { ...b, ...(kind === 'path' ? { specs: [id] } : {}), ...(core?.kind === 'socket' ? { cores: [id] } : {}) };
  const hp = toughness(b, foe, near, c.dies), a: Result[] = [], z: Result[] = [];
  for (let k = 0; k < seeds; k++) { a.push(fight(b, foe, hp, 11 + k, near)); z.push(fight(wears, foe, hp, 11 + k, near, prep)); }
  const sum = (v: Result[], q: (r: Result) => number) => v.reduce((p, r) => p + q(r), 0);
  return { x: sum(z, (r) => r.lost) / sum(a, (r) => r.lost), own: sum(z, (r) => r.own) / sum(a, (r) => r.own), gold: sum(z, (r) => r.gold) / Math.max(1, sum(a, (r) => r.gold)), way: (sum(z, (r) => r.way) - sum(a, (r) => r.way)) / seeds };
}
/** a boulder never reaches flyers, and with a barricade right at its foot (`wall`) the cradle lets none go: nothing to compare */
export const meets = (d: DeliveryId, f: Foe) => d !== 'boulder' || (f !== 'wall' && f !== 'flyers');
export const meantFor = (m: ModId, d: DeliveryId): Foe[] => (CONTRACTS[m].on?.[d] ?? CONTRACTS[m].against).filter((f) => meets(d, f));
export interface Verdict { m: ModId; d: DeliveryId; /** gain against those it is for: alone and beside two common runes */ alone: number; beside: number; best: number; other: number; way: number; fails: string[] }
/** one rune on one weapon against its contract */
export function judge(rows: Row[], m: ModId, d: DeliveryId): Verdict {
  const own = rows.filter((r) => r.m === m && r.d === d), meant = own.filter((r) => meantFor(m, d).includes(r.foe)), g = (v: Row[]) => geo(v.map((r) => r.x));
  const alone = g(meant.filter((r) => !r.company)), beside = g(meant.filter((r) => r.company)), other = g(own.filter((r) => !meantFor(m, d).includes(r.foe)));
  const best = Math.max(...meantFor(m, d).map((f) => g(meant.filter((r) => r.foe === f)))), way = Math.min(...meantFor(m, d).map((f) => { const v = meant.filter((r) => r.foe === f); return v.reduce((p, r) => p + r.way, 0) / v.length; }));
  const fails: string[] = [], holds = CONTRACTS[m].gain === 'hold' && way <= -3;
  if (!holds && Math.min(alone, beside) < 0.97) fails.push('worse than an empty slot');
  else if (!holds && best < 1.1) fails.push('does nothing');
  else if (!holds && Math.min(alone, beside) < 1.1) fails.push(alone < beside ? 'weak alone' : 'weak beside other runes');
  if (geo([alone, beside]) < other * 0.95) fails.push('better against everybody else');
  return { m, d, alone, beside, best, other, way, fails };
}
/** what a plain level 1 tower deals in one passage: weapon, enemy, element. tests/bare-towers.test.ts holds these to tests/bare-towers.json */
export type Bare = Record<string, Partial<Record<Foe, Partial<Record<ElementId, number>>>>>;
export const bareTower = (d: DeliveryId, foe: 'swarm' | 'juggernaut', e: ElementId) => Math.round([1, 2, 3, 4].reduce((p, k) => p + fight({ d, e, mods: [], level: 1 }, foe, foe === 'swarm' ? 20 : 4, 11 + k).own, 0) / 4);
export const BARE_FOES = ['swarm', 'juggernaut'] as const;

const n2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '');

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , mode, a, b, c, d, only] = process.argv, hard = new Map<string, number>(), base = new Map<string, Result[]>();
  if (mode === 'one') {
    for (const company of [false, true]) for (const near of [false, true])
      console.log(`${company ? 'with two' : 'alone'}${near ? ', beside three towers' : ''}`.padEnd(32), ALL_FOES.map((f) => { const g = gain(b as ModId, a as DeliveryId, (c ?? 'fire') as ElementId, Number(d ?? 5), company, f, near, 3, hard, base); return `${f} x${g.x.toFixed(2)}`; }).join('  '));
  } else if (mode === 'run') {
    const ds = (b && b !== 'all' ? b.split(',') : WEAPONS) as DeliveryId[], levels = (c ?? '5').split(',').map(Number), seeds = Number(d ?? 2), rows: Row[] = [];
    for (const w of ds) {
      const t0 = Date.now();
      for (const m of ALL_MODS) if (worksOn(m, w) && (!only || only.split(',').includes(m))) for (const e of CONTRACTS[m].elements ?? (['fire', 'arcane'] as ElementId[])) for (const level of levels) for (const company of [false, true])
        for (const foe of ALL_FOES) {
          if (!meets(w, foe)) continue;
          if (level !== 5 && !meantFor(m, w).includes(foe)) continue; // the other levels: only where it matters
          rows.push(gain(m, w, e, level, company, foe, CONTRACTS[m].gain === 'group', seeds, hard, base));
        }
      writeFileSync(a, JSON.stringify(rows));
      console.log(w, rows.length, Math.round((Date.now() - t0) / 1000) + 's');
    }
    console.log('exit 0');
  } else if (mode === 'cards') { // every path, Keystone, Law and relic where its text says it helps
    for (const kind of ['path', 'core', 'relic'] as const) for (const [id, k] of Object.entries(CARDS[kind])) if (k.gain !== 'none' && (k.d !== 'spring' || SPRING_ON) && (k.d !== 'wrecker' || WRECKER_ON)) {
      const v = k.against.map((f) => ({ f, g: cardGain(kind, id, f, 6, Number(a ?? 3)) }));
      console.log(kind.padEnd(6), id.padEnd(14), v.map(({ f, g }) => `${f} x${g.x.toFixed(2)}${k.gain === 'gold' ? ` gold x${g.gold.toFixed(2)}` : k.gain === 'hold' ? ` way ${g.way.toFixed(1)}m` : ''}`).join('  '));
    }
  } else if (mode === 'bare') { // damage of the plain tower in one passage, every weapon with every element: nothing should be far off its neighbours
    const es = Object.keys(ELEMENT_INDEX) as ElementId[], out: Bare = {};
    console.log('weapon'.padEnd(10), BARE_FOES.map((f) => f.padEnd(10) + es.map((e) => e.padStart(10)).join('')).join('   '));
    for (const w of WEAPONS) {
      out[w] = Object.fromEntries(BARE_FOES.map((f) => [f, Object.fromEntries(es.map((e) => [e, bareTower(w, f, e)]))]));
      console.log(w.padEnd(10), BARE_FOES.map((f) => ' '.repeat(10) + es.map((e) => String(out[w][f]![e]).padStart(10)).join('')).join('   '));
    }
    if (a) writeFileSync(a, '{\n' + Object.entries(out).map(([w, v]) => `"${w}": ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
  } else if (mode === 'elements') { // each element on each weapon: health lost against the middle of all seven
    for (const w of WEAPONS) {
      console.log(w); const t = new Map<Foe, Result[][]>();
      for (const f of ALL_FOES) { const hp = toughness({ d: w, e: 'arcane', mods: [], level: 5 }, f, false); t.set(f, (Object.keys(ELEMENT_INDEX) as ElementId[]).map((e) => [1, 2, 3].map((k) => fight({ d: w, e, mods: [], level: 5 }, f, hp, 11 + k)))); }
      for (const [k, e] of (Object.keys(ELEMENT_INDEX) as ElementId[]).entries()) console.log('  ', e.padEnd(10), ALL_FOES.map((f) => { const all = t.get(f)!, lost = (v: Result[]) => v.reduce((p, r) => p + r.lost, 0) / 3; const mid = all.map(lost).sort((p, q) => p - q)[3], c = ELEMENT_CONTRACTS[e]; return `${c.against.includes(f) ? '*' : c.not.includes(f) ? '!' : ''}${f} ${(lost(all[k]) / Math.max(1e-6, mid)).toFixed(2)}`; }).join('  '));
    }
  } else if (mode === 'report') {
    const rows: Row[] = (a.split(',').flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))) as Row[]).filter((r) => meets(r.d, r.foe)), out: string[] = [];
    const ds = WEAPONS.filter((q) => rows.some((r) => r.d === q));
    out.push('# Rune audit', '', 'Written by `tools/balance/contracts.mts`. One tower beside a real road, enemies walking past, the same fight with and without the rune.',
      'A number is how much more of the enemies\u2019 health is lost with the rune: 1.00 = the slot could as well be empty. **Bold** = the enemies its card is for (`tests/rune-contracts.ts`).',
      'Hex and Resonance are measured with three plain towers beside them, the whole group counted.', '',
      '## Rune by enemy', '', '| Rune | ' + ALL_FOES.join(' | ') + ' |', '|---|' + ALL_FOES.map(() => '---').join('|') + '|');
    for (const m of ALL_MODS) out.push(`| ${MODS[m].name} | ` + ALL_FOES.map((f) => { const v = geo(rows.filter((r) => r.m === m && r.foe === f && r.level === 5).map((r) => r.x)); return CONTRACTS[m].against.includes(f) ? `**${n2(v)}**` : n2(v); }).join(' | ') + ' |');
    out.push('', '## Rune by weapon', '', 'Against the enemies it is for: alone / beside two common runes.', '', '| Rune | ' + ds.map((q) => DELIVERIES[q].name).join(' | ') + ' |', '|---|' + ds.map(() => '---').join('|') + '|');
    const bad: Verdict[] = [];
    for (const m of ALL_MODS) out.push(`| ${MODS[m].name} | ` + ds.map((q) => { if (!worksOn(m, q)) return '\u2013'; const v = judge(rows, m, q); if (v.fails.length) bad.push(v); return `${n2(v.alone)} / ${n2(v.beside)}`; }).join(' | ') + ' |');
    out.push('', '## What breaks its promise', '', '| Rune | Weapon | Fault | Alone | Beside two | Everybody else | Metres walked |', '|---|---|---|---|---|---|---|');
    for (const v of bad.sort((p, q) => Math.min(p.alone, p.beside) - Math.min(q.alone, q.beside))) out.push(`| ${MODS[v.m].name} | ${DELIVERIES[v.d].name} | ${v.fails.join('; ')} | ${n2(v.alone)} | ${n2(v.beside)} | ${n2(v.other)} | ${v.way.toFixed(1)} |`);
    // written by hand, kept when the tables are written anew
    const kept = b && existsSync(b) ? readFileSync(b, 'utf8').split('\n## Notes\n')[1] : undefined;
    const text = out.join('\n') + '\n' + (kept ? '\n## Notes\n' + kept : '');
    if (b) writeFileSync(b, text); else console.log(text);
  }
}
