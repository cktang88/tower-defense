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
  /** hpMul: optional per-group override of the wave's hpMul (bosses keep their own curve) */
  groups: { kind: EnemyKind; count: number; affix: number; path: number; start: number; interval: number; hpMul?: number }[];
  total: number;
  hpMul: number;
  goldMul: number;
  label: string;
  elites: number;
}

/**
 * Enemy count curve. Act 1 opens as a swarm (~70 bodies at wave 1, ~230 by the first boss), then the
 * curve rejoins the old 1.335x/wave climb ×1.1: ~300 at wave 8, ~1,700 at 14, ~12,800 at 21.
 * Endless keeps growing ×1.25/wave.
 */
export function waveCount(n: number): number {
  const early = 1 + Math.max(0, 8 - n) / 7; // ×2.0 at wave 1, fading to ×1 at wave 8
  const base = 36 * Math.pow(1.335, Math.min(n, TOTAL_WAVES) - 1) * Math.max(1.1, early);
  if (n <= TOTAL_WAVES) return Math.round(base);
  return Math.round(base * Math.pow(1.25, n - TOTAL_WAVES));
}

const ROSTER: Record<number, [EnemyKind, number][]> = {
  1: [['goblin', 10], ['orc', 2], ['imp', 1.2], ['skeleton', 2], ['shaman', 0.25]],
  2: [['goblin', 8], ['skeleton', 4], ['orc', 3], ['imp', 2], ['shaman', 1.4], ['burrower', 1.5], ['wraith', 1.5]],
  3: [['goblin', 8], ['skeleton', 4], ['orc', 4], ['imp', 3], ['shaman', 1.6], ['burrower', 2.5], ['wraith', 2.5], ['ogre', 0.35], ['juggernaut', 0.1]],
};

const AFFIX_POOL = [AFFIX.shielded, AFFIX.vampiric, AFFIX.splitter, AFFIX.hasted, AFFIX.frozenSoul, AFFIX.teleporter, AFFIX.molten];

const BOSS_HP = 1.1; // bosses keep their own hp curve (about the old one, +10%)
/**
 * Per-enemy hp growth before the crowd discount: 1.11x/wave through act 1's opening, a steep
 * 1.24x/wave across waves 7-12 (act 2 is where a build has to come together), then 1.13x/wave in
 * act 3, where broken combos are meant to catch up and break the horde back.
 */
function hpGrowth(n: number) {
  const a = Math.min(n, 6) - 1, b = Math.max(0, Math.min(n, 12) - 6), c = Math.max(0, n - 12);
  return Math.pow(1.11, a) * Math.pow(1.24, b) * Math.pow(1.13, c);
}

export function planWave(n: number, seed: number, greed = 0): WavePlan {
  const rnd = mulberry32(seed * 131 + n * 977);
  const act = Math.min(4, Math.ceil(n / WAVES_PER_ACT));
  const inAct = ((n - 1) % WAVES_PER_ACT) + 1;
  const boss = n <= TOTAL_WAVES && inAct === WAVES_PER_ACT;
  let total = Math.round(waveCount(n) * (1 + greed * 0.25));
  const roster = ROSTER[Math.min(3, act)];
  const weightSum = roster.reduce((s, r) => s + r[1], 0);
  const groups: WavePlan['groups'] = [];
  // seconds over which the wave arrives: tight early (a swarm, not a trickle), longer for the big hordes
  const duration = 18 + Math.min(70, Math.sqrt(total) * 1.3);
  let elites = 0;
  // the main thrust: one road carries half of the horde, so an evenly spread defence springs a leak
  const main = Math.floor(rnd() * 3);
  const share = (p: number) => (p === main ? 0.5 : 0.25);
  // a themed wave every so often: swarm / flyers / heavies
  const theme = inAct % 3 === 2 ? Math.floor(rnd() * 3) : -1;
  // pressure spikes: part of the goblin share arrives as a dense rush down one road
  const rushes = Math.min(4, 1 + Math.floor(n / 6));
  let rushPool = 0;
  for (const [kind, w] of roster) {
    let weight = w;
    if (theme === 0 && kind === 'goblin') weight *= 3;
    if (theme === 1 && (kind === 'imp' || kind === 'wraith')) weight *= 4;
    if (theme === 2 && (kind === 'orc' || kind === 'ogre' || kind === 'juggernaut')) weight *= 3;
    const def = ENEMY_TYPES[ENEMY_INDEX[kind]];
    // heavier enemies are fewer: scale count by 1/hp^0.35
    let count = Math.round((total * weight) / weightSum / Math.pow(def.hp / 30, 0.35));
    if (kind === 'goblin') { rushPool = Math.round(count * 0.3); count -= rushPool; }
    if (count <= 0) continue;
    for (let p = 0; p < 3; p++) {
      const c = Math.round(count * share(p) + (rnd() - 0.5) * 2);
      if (c <= 0) continue;
      groups.push({ kind, count: c, affix: 0, path: p, start: rnd() * duration * 0.2, interval: (duration * 0.7) / c });
    }
  }
  for (let r = 0; r < rushes && rushPool > 0; r++) {
    const c = Math.round(rushPool / rushes);
    // ~5 goblins a second down one road, at a random moment of the wave
    if (c > 0) groups.push({ kind: 'goblin', count: c, affix: n >= 9 && r % 2 ? AFFIX.hasted : 0, path: Math.floor(rnd() * 3), start: duration * (0.15 + rnd() * 0.6), interval: 0.2 });
  }
  // threat squads from wave 4: problems a pure damage pile cannot solve on its own
  // - war bands: a shaman (or two) wrapped in heavies, so the ward keeps landing on them
  // - delve packs: burrowers surfacing together
  // - wraith flocks: fast fliers that ignore the road
  if (n >= 4) {
    const squads = Math.min(9, Math.floor((n - 2) / 2));
    for (let k = 0; k < squads; k++) {
      const type = (k + n) % 3;
      const path = Math.floor(rnd() * 3);
      const start = duration * (0.25 + rnd() * 0.6);
      const size = Math.round(Math.min(40, 4 + n * 1.1) * Math.max(1, Math.pow(total / 400, 0.25)));
      if (type === 0 || n < 6) {
        groups.push({ kind: 'shaman', count: n >= 10 ? 2 : 1, affix: n >= 12 ? AFFIX.frozenSoul : 0, path, start: start + 0.6, interval: 0.6 });
        groups.push({ kind: n >= 12 ? 'orc' : 'skeleton', count: size, affix: 0, path, start, interval: 0.3 });
      } else if (type === 1) {
        groups.push({ kind: 'burrower', count: Math.max(3, Math.round(size * 0.4)), affix: n >= 14 ? AFFIX.hasted : 0, path, start, interval: 0.35 });
      } else {
        groups.push({ kind: 'wraith', count: Math.max(4, Math.round(size * 0.6)), affix: 0, path, start, interval: 0.3 });
      }
    }
  }
  // elites: Diablo-style champion packs
  const eliteCount = n < 2 ? 0 : Math.min(48, Math.floor(1 + n * 0.85 + greed * 2));
  for (let e = 0; e < eliteCount; e++) {
    const kinds: EnemyKind[] = act >= 3 ? ['orc', 'skeleton', 'shaman', 'ogre', 'wraith', 'burrower'] : act === 2 ? ['orc', 'skeleton', 'shaman', 'wraith', 'burrower'] : ['orc', 'skeleton', 'goblin', 'shaman'];
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    let affix = AFFIX.champion;
    const extra = 1 + Math.floor(rnd() * Math.min(3, act + 1));
    for (let k = 0; k < extra; k++) affix |= AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)];
    groups.push({ kind, count: 1, affix, path: Math.floor(rnd() * 3), start: duration * (0.2 + rnd() * 0.7), interval: 1 });
    elites++;
  }
  if (boss) {
    const bp = Math.floor(rnd() * 3);
    const at = duration * 0.5;
    // the Twin Warlords carry a champion's 3x hp but not its double leak cost: one leaked warlord is
    // 40 lives, a grievous wound rather than an instant loss at the end of a 21-wave run
    groups.push({ kind: act === 2 ? 'juggernaut' : 'boss', count: act === 3 ? 2 : 1, affix: 0, path: bp, start: at, interval: 6, hpMul: BOSS_HP * (act === 3 ? 3 : 1) });
    // the honour guard: champions march in step with the warlord, a wraith flock screams overhead
    // (no shamans: a ward is 30% of max hp, which on a warlord is a second health bar every 4 s)
    groups.push({ kind: 'wraith', count: 6 + act * 6, affix: 0, path: bp, start: at + 4, interval: 0.25 });
    for (let k = 0; k < 2 + act + (act === 2 ? 1 : 0); k++) {
      groups.push({ kind: act === 1 ? 'orc' : 'ogre', count: 1, affix: AFFIX.champion | AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)], path: bp, start: at - 3 + k * 1.5, interval: 1 });
      elites++;
    }
  }
  if (n > TOTAL_WAVES && n % 5 === 0) groups.push({ kind: 'boss', count: 1 + Math.floor((n - TOTAL_WAVES) / 5), affix: AFFIX.champion | AFFIX.shielded, path: 2, start: duration * 0.5, interval: 5 });
  total = groups.reduce((s, g) => s + g.count, 0);
  // per-enemy hp: growth, discounted as the crowd swells (big hordes are many weak bodies, not walls)
  const hpMul = hpGrowth(n) / Math.pow(waveCount(n) / waveCount(1), 0.42);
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
      orders.push({ type, affix: g.affix, path: g.path, at: world.spawnClock + g.start + k * g.interval, hpMul: (g.hpMul ?? plan.hpMul) * (g.kind === 'boss' || g.kind === 'juggernaut' ? 1 + (plan.act - 1) * 1.5 : 1) });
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
  const dealt = (e: ElementId) => { const d = world.waveDamage[e]; return d === Infinity ? 1e30 : d > 0 ? d : 0; }; // a NaN share would never adapt
  const total = ALL_ELEMENTS.reduce((s, e) => s + dealt(e), 0);
  let adapted: ElementId | null = null;
  for (const e of ALL_ELEMENTS) {
    const share = total > 0 ? dealt(e) / total : 0;
    const k = ELEMENT_INDEX[e];
    if (share > 0.4 && e !== 'arcane') { world.adaptive[k] = Math.min(0.5 + 0.1 * (world.diff.adapt - 1), world.adaptive[k] + 0.1 * world.diff.adapt); adapted = e; }
    else world.adaptive[k] = Math.max(0, world.adaptive[k] - 0.05);
    world.waveDamage[e] = 0;
  }
  return adapted;
}
