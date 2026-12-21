// Wave composition: escalating from ~40 goblins to tens of thousands across three acts,
// with elites (Diablo-style affixes), bosses, and adaptive resistance to your favourite element.
import { ENEMY_INDEX, AFFIX, ENEMY_TYPES, type EnemyKind } from './enemies';
import { mulberry32 } from './rng';
import type { World } from './world';
import { ALL_ELEMENTS, ELEMENT_INDEX, type ElementId } from './components';

export const WAVES_PER_ACT = 7;
export const ACTS = 3;
export const TOTAL_WAVES = WAVES_PER_ACT * ACTS;

export interface WavePlan {
  number: number; // 1-based overall
  act: number; // 1..3 (4+ = endless)
  boss: boolean;
  groups: { kind: EnemyKind; count: number; affix: number; path: number; start: number; interval: number }[];
  total: number;
  hpMul: number;
  goldMul: number;
  label: string;
  elites: number;
}

/** Enemy count curve: 40 → ~350 (act 1) → ~2,500 (act 2) → ~12,000 (act 3) → endless ×1.25/wave */
export function waveCount(n: number): number {
  if (n <= TOTAL_WAVES) return Math.round(36 * Math.pow(1.335, n - 1));
  return Math.round(36 * Math.pow(1.335, TOTAL_WAVES - 1) * Math.pow(1.25, n - TOTAL_WAVES));
}

const ROSTER: Record<number, [EnemyKind, number][]> = {
  1: [['goblin', 10], ['orc', 2], ['imp', 1], ['skeleton', 2]],
  2: [['goblin', 8], ['skeleton', 4], ['orc', 3], ['imp', 2], ['shaman', 1], ['burrower', 1], ['wraith', 1]],
  3: [['goblin', 8], ['skeleton', 4], ['orc', 4], ['imp', 3], ['shaman', 1], ['burrower', 2], ['wraith', 2], ['ogre', 0.3], ['juggernaut', 0.08]],
};

const AFFIX_POOL = [AFFIX.shielded, AFFIX.vampiric, AFFIX.splitter, AFFIX.hasted, AFFIX.frozenSoul, AFFIX.teleporter, AFFIX.molten];

export function planWave(n: number, seed: number, greed = 0): WavePlan {
  const rnd = mulberry32(seed * 131 + n * 977);
  const act = Math.min(4, Math.ceil(n / WAVES_PER_ACT));
  const inAct = ((n - 1) % WAVES_PER_ACT) + 1;
  const boss = n <= TOTAL_WAVES && inAct === WAVES_PER_ACT;
  let total = Math.round(waveCount(n) * (1 + greed * 0.25));
  const roster = ROSTER[Math.min(3, act)];
  const weightSum = roster.reduce((s, r) => s + r[1], 0);
  const groups: WavePlan['groups'] = [];
  const duration = 26 + Math.min(70, Math.sqrt(total) * 1.4); // seconds over which the wave arrives
  let elites = 0;
  // a themed wave every so often: swarm / flyers / heavies
  const theme = inAct % 3 === 2 ? Math.floor(rnd() * 3) : -1;
  for (const [kind, w] of roster) {
    let weight = w;
    if (theme === 0 && kind === 'goblin') weight *= 3;
    if (theme === 1 && (kind === 'imp' || kind === 'wraith')) weight *= 4;
    if (theme === 2 && (kind === 'orc' || kind === 'ogre' || kind === 'juggernaut')) weight *= 3;
    const def = ENEMY_TYPES[ENEMY_INDEX[kind]];
    // heavier enemies are fewer: scale count by 1/hp^0.35
    let count = Math.round((total * weight) / weightSum / Math.pow(def.hp / 30, 0.35));
    if (count <= 0) continue;
    const paths = 3;
    for (let p = 0; p < paths; p++) {
      const c = Math.round(count / paths + (rnd() - 0.5) * 2);
      if (c <= 0) continue;
      groups.push({ kind, count: c, affix: 0, path: p, start: rnd() * duration * 0.25, interval: (duration * 0.75) / c });
    }
  }
  // elites: Diablo-style champion packs
  const eliteCount = n < 3 ? 0 : Math.min(40, Math.floor(1 + n * 0.6 + greed * 2));
  for (let e = 0; e < eliteCount; e++) {
    const kinds: EnemyKind[] = act >= 3 ? ['orc', 'skeleton', 'shaman', 'ogre', 'wraith'] : ['orc', 'skeleton', 'goblin', 'shaman'];
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    let affix = AFFIX.champion;
    const extra = 1 + Math.floor(rnd() * Math.min(3, act));
    for (let k = 0; k < extra; k++) affix |= AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)];
    groups.push({ kind, count: 1, affix, path: Math.floor(rnd() * 3), start: duration * (0.2 + rnd() * 0.7), interval: 1 });
    elites++;
  }
  if (boss) groups.push({ kind: act === 2 ? 'juggernaut' : 'boss', count: act === 3 ? 2 : 1, affix: act === 3 ? AFFIX.champion : 0, path: 2, start: duration * 0.5, interval: 6 });
  if (n > TOTAL_WAVES && n % 5 === 0) groups.push({ kind: 'boss', count: 1 + Math.floor((n - TOTAL_WAVES) / 5), affix: AFFIX.champion | AFFIX.shielded, path: 2, start: duration * 0.5, interval: 5 });
  total = groups.reduce((s, g) => s + g.count, 0);
  const hpMul = Math.pow(n <= 6 ? 1.11 : 1.14, n - 1) * (n <= 6 ? 1 : Math.pow(1.11 / 1.14, 5)) / Math.pow(waveCount(n) / 36, 0.42);
  // income per wave grows roughly linearly; per-kill gold shrinks as hordes swell
  const baseGold = groups.reduce((s, g) => s + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].gold, 0);
  const goldMul = (110 + n * 34) / Math.max(1, baseGold);
  const label = boss ? (act === 2 ? 'Siege of the Juggernaut' : act === 3 ? 'The Twin Warlords' : 'The Abyssal Warlord')
    : theme === 0 ? 'Goblin Tide' : theme === 1 ? 'Black Wings' : theme === 2 ? 'Iron March' : `Wave ${n}`;
  return { number: n, act, boss, groups, total, hpMul: Math.max(0.35, hpMul), goldMul, label, elites };
}

/** Push a wave into the world's spawn queue. */
export function launchWave(world: World, plan: WavePlan) {
  const orders: World['spawnQueue'] = [];
  for (const g of plan.groups) {
    const type = ENEMY_INDEX[g.kind];
    for (let k = 0; k < g.count; k++) {
      orders.push({ type, affix: g.affix, path: g.path, at: world.spawnClock + g.start + k * g.interval, hpMul: plan.hpMul * (g.kind === 'boss' || g.kind === 'juggernaut' ? 1 + (plan.act - 1) * 1.5 : 1) });
    }
  }
  for (const o of orders) world.spawnQueue.push(o);
  world.spawnQueue.sort((a, b) => b.at - a.at);
  world.waveGoldMul = plan.goldMul;
  world.waveNo = plan.number;
}

/**
 * Adaptive waves: if one element dealt > 40% of the last wave's damage, the horde grows
 * +10% resistant to it (cap 50%); unused elements decay 5% per wave. Returns the adapted element.
 */
export function adaptResistances(world: World): ElementId | null {
  const total = ALL_ELEMENTS.reduce((s, e) => s + world.waveDamage[e], 0);
  let adapted: ElementId | null = null;
  for (const e of ALL_ELEMENTS) {
    const share = total > 0 ? world.waveDamage[e] / total : 0;
    const k = ELEMENT_INDEX[e];
    if (share > 0.4 && e !== 'arcane') { world.adaptive[k] = Math.min(0.5 + 0.1 * (world.diff.adapt - 1), world.adaptive[k] + 0.1 * world.diff.adapt); adapted = e; }
    else world.adaptive[k] = Math.max(0, world.adaptive[k] - 0.05);
    world.waveDamage[e] = 0;
  }
  return adapted;
}
