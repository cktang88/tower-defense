// Who calls when a wave begins: read off the wave plans alone, so the same run always gives the same calls. Never touches the sim.
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import type { WavePlan } from '../sim/waves';

export interface Call {
  /** whose call leads, and who answers it */
  host: EnemyKind; second: EnemyKind | null;
  /** road (path index) of each, for the side it comes from */
  road: number; road2: number;
  /** how long it may take, 2 the shortest .. 5 a boss */
  bars: 2 | 3 | 4 | 5;
  /** 0 a scouting party .. 1 the whole horde */
  size: number;
  /** which of the host's three calls */
  variant: 0 | 1 | 2;
  /** strokes for the champions before the blow, 0..3 */
  marks: number;
  /** this host has not led a wave of this run before */
  first: boolean;
  boss: boolean;
  seed: number;
}

/** how much one kind stands out beside its number and weight: one shaman matters more than one goblin */
const NOTICE: Record<EnemyKind, number> = { goblin: 0.75, orc: 1, skeleton: 1, imp: 1.3, burrower: 1.7, wraith: 1.7, shaman: 3, ogre: 9, juggernaut: 14, boss: 1000 };
const heft = (k: EnemyKind) => Math.pow(ENEMY_TYPES[ENEMY_INDEX[k]].hp / 30, 0.45);

/** how present each kind is when the wave opens; who comes first counts most */
export function presence(p: WavePlan): { kind: EnemyKind; weight: number; road: number }[] {
  const of = new Map<EnemyKind, { weight: number; roads: Map<number, number> }>(), roads = Math.max(1, p.lanes.length);
  const thrust = p.lanes.find((l) => l.main) ?? p.lanes[0];
  for (const g of p.groups) {
    const lord = g.hpMul !== undefined && (g.kind === 'juggernaut' || g.kind === 'boss');
    const w = g.count * heft(g.kind) * NOTICE[g.kind] * (lord ? 1000 : 1) * (g.start < 12 ? 1 : 0.6) * (thrust?.theme && thrust.kind === g.kind ? 2.2 : 1), e = of.get(g.kind) ?? { weight: 0, roads: new Map() };
    e.weight += w; e.roads.set(g.path % roads, (e.roads.get(g.path % roads) ?? 0) + w); of.set(g.kind, e);
  }
  return [...of].map(([kind, e]) => ({ kind, weight: e.weight, road: [...e.roads].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] })).sort((a, b) => b.weight - a.weight || ENEMY_INDEX[a.kind] - ENEMY_INDEX[b.kind]);
}
/** 14 foes are 0, 7,000 are 1; every doubling counts the same */
const sizeOf = (p: WavePlan) => Math.max(0, Math.min(1, Math.log2(Math.max(1, p.total) / 14) / 9));

/** the second voice: the next host in force; the less often it has answered, the sooner it is picked */
function answers(all: ReturnType<typeof presence>, heard: Map<EnemyKind, number>, boss: boolean) {
  const n = (k: EnemyKind) => 1 / (0.4 + (heard.get(k) ?? 0));
  const best = all.slice(1).filter((x) => boss || x.weight > all[0].weight * 0.08).sort((a, b) => b.weight * n(b.kind) - a.weight * n(a.kind))[0];
  return best ?? null;
}

/** the call of the last of these waves; the ones before it say what this player has already heard */
export function callFor(waves: WavePlan[], seed: number): Call {
  const p = waves[waves.length - 1], all = presence(p), lead = all[0] ?? { kind: 'goblin' as const, weight: 1, road: 0 };
  let led = 0, biggest = 0; const heard = new Map<EnemyKind, number>();
  waves.slice(0, -1).forEach((_, i) => {
    const q = waves[i], a = presence(q); if (a[0]?.kind === lead.kind) led++; biggest = Math.max(biggest, sizeOf(q));
    const b = answers(a, heard, q.boss); if (b) heard.set(b.kind, (heard.get(b.kind) ?? 0) + 1);
  });
  const other = p.lanes.find((l) => l.path !== lead.road && l.bodies > 0);
  const two = answers(all, heard, p.boss);
  const size = sizeOf(p), first = led === 0;
  return {
    host: lead.kind, second: two?.kind ?? null, road: lead.road, road2: two && two.road !== lead.road ? two.road : other?.path ?? lead.road,
    bars: p.boss ? 5 : size < 0.12 ? 3 : first || size > biggest + 0.1 ? 4 : led < 3 ? 3 : 2,
    size, variant: ((seed + ENEMY_INDEX[lead.kind] * 7 + led) % 3) as 0 | 1 | 2,
    marks: p.elites >= 18 ? 3 : p.elites >= 9 ? 2 : p.elites >= 4 ? 1 : 0, first, boss: p.boss, seed: (seed * 131 + p.number * 977) >>> 0,
  };
}
