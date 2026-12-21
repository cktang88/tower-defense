// Compiles a Recipe into flat numbers the simulation reads every shot.
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, BASE_MOD_SLOTS,
  type Recipe, type ModId, type ElementId,
} from './components';

export interface TowerStats {
  damage: number;
  rate: number; // shots (or beam ticks) per second
  range: number;
  speed: number;
  size: number;
  aoe: number;
  projectiles: number; // per shot
  spread: number; // fan angle (radians)
  pierce: number;
  bounce: number;
  chain: number;
  chainFalloff: number;
  split: number; // children per split
  splitDepth: number;
  returns: boolean;
  orbit: boolean;
  accel: number; // speed multiplier gained per second
  homing: number; // turn rate (rad/s)
  growing: number; // max growth multiplier
  lingering: number; // field seconds
  duplicate: number; // twin-shot chance / familiar mitosis
  shatter: boolean;
  vortexEvery: number; // 0 = off
  crit: number;
  critMult: number;
  knockback: number;
  lobbed: boolean;
  trigger: { when: Recipe['when']; what: Recipe['what']; chance: number; cd: number };
  cost: number;
  slots: number;
  elements: ElementId[];
  dps: number; // rough paper DPS shown in the forge
  cataclysmEvery: number; // 0 = off (spec)
  /** order-sensitive crafting: modifiers placed after the first Split only empower the fragments (+25%) */
  payload: Payload | null;
}

export interface Payload { mods: ModId[]; aoe: number; homing: number; pierce: number; bounce: number; chain: number; lingering: number; accel: number; damageMul: number; knock: number }
/** modifiers that change projectile behaviour and therefore can ride in a split payload */
export const PAYLOADABLE: readonly ModId[] = ['explosive', 'homing', 'pierce', 'bounce', 'chain', 'lingering', 'accelerate', 'giant', 'overcharge'];
/** indices (into r.mods) of the modifiers that form the payload */
export function payloadIndices(r: Recipe): number[] {
  const first = r.mods.indexOf('split');
  if (first < 0) return [];
  const out: number[] = [];
  for (let i = first + 1; i < r.mods.length; i++) if (PAYLOADABLE.includes(r.mods[i])) out.push(i);
  return out;
}

export function recipeCost(r: Recipe): number {
  let c = DELIVERIES[r.delivery].cost + ELEMENTS[r.element].cost;
  for (const m of r.mods) c += MODS[m].cost;
  if (r.when !== 'none') c += TRIGGER_WHEN[r.when].cost + TRIGGER_WHAT[r.what].cost;
  return c;
}

export interface GlobalBonuses {
  damageMul: number;
  rangeMul: number;
  rateMul: number;
  extraChain: number;
  extraPierce: number;
  extraSplitDepth: number;
  triggerChanceMul: number;
  extraSlots: number;
  critBonus: number;
}

export const NO_BONUS: GlobalBonuses = {
  damageMul: 1, rangeMul: 1, rateMul: 1, extraChain: 0, extraPierce: 0, extraSplitDepth: 0,
  triggerChanceMul: 1, extraSlots: 0, critBonus: 0,
};

export function compileRecipe(r: Recipe, level = 1, g: GlobalBonuses = NO_BONUS): TowerStats {
  const d = DELIVERIES[r.delivery];
  const el = ELEMENTS[r.element];
  const pIdx = new Set(payloadIndices(r));
  const payloadMods = r.mods.filter((_, i) => pIdx.has(i));
  const parentMods = r.mods.filter((_, i) => !pIdx.has(i));
  const count = (m: ModId) => parentMods.reduce((n, x) => n + (x === m ? 1 : 0), 0);
  const pc = (m: ModId) => payloadMods.reduce((n, x) => n + (x === m ? 1 : 0), 0) * 1.25;
  const lvl = 1 + (level - 1) * 0.18;

  let damage = d.damage * el.dmgMul * lvl * g.damageMul;
  let rate = d.rate * g.rateMul;
  let range = d.range * g.rangeMul * (1 + (level - 1) * 0.03);
  let speed = d.speed;
  let size = d.size;
  let aoe = d.aoe;
  let projectiles = 1;
  let pierce = g.extraPierce;
  let bounce = 0;
  let chain = (r.delivery === 'arc' ? 2 : 0) + g.extraChain;
  let split = 0, splitDepth = 0;
  let crit = 0.08 + g.critBonus, critMult = 2;
  let knockback = r.delivery === 'cannon' ? 2 : 0;

  if (r.element === 'lightning' || r.element2 === 'lightning') chain += 1;
  if (r.element === 'arcane' || r.element2 === 'arcane') { crit += 0.25; critMult = 3; }
  if (r.element === 'gravity' || r.element2 === 'gravity') knockback += 1.5;

  const sp = count('split');
  if (sp) { split = 3; splitDepth = sp + g.extraSplitDepth; }
  projectiles += count('multishot') * 2;
  pierce += count('pierce') * 3;
  bounce += count('bounce') * 3;
  chain += count('chain') * 2;
  for (let i = 0; i < count('overcharge'); i++) { damage *= 1.8; rate *= 0.7; }
  for (let i = 0; i < count('rapid'); i++) { rate *= 1.7; damage *= 0.8; }
  const gi = count('giant');
  for (let i = 0; i < gi; i++) { size *= 2; aoe = aoe > 0 ? aoe * 1.6 : 0; damage *= 1.4; speed *= 0.7; knockback += 2; }
  const ex = count('explosive');
  if (ex) aoe = aoe > 0 ? aoe * (1 + 0.6 * ex) : 3 * ex;
  const accel = count('accelerate') * 1.2;
  const homing = count('homing') * 5;
  const growing = count('growing') ? 1 + 2 * count('growing') : 1;
  const lingering = count('lingering') * 3;
  const duplicate = count('duplicate');
  const vortexEvery = count('vortex') ? Math.max(1, 5 - count('vortex')) : 0;

  const tw = TRIGGER_WHEN[r.when];
  const trigger = { when: r.when, what: r.what, chance: Math.min(1, tw.chance * g.triggerChanceMul), cd: tw.cd };

  const payload: Payload | null = payloadMods.length ? {
    mods: payloadMods,
    aoe: pc('explosive') * 2.4 + (pc('giant') ? 1.5 : 0),
    homing: pc('homing') * 5,
    pierce: pc('pierce') * 3,
    bounce: pc('bounce') * 3,
    chain: pc('chain') * 2,
    lingering: pc('lingering') * 3,
    accel: pc('accelerate') * 1.2,
    damageMul: Math.pow(1.4, pc('giant')) * Math.pow(1.8, pc('overcharge')),
    knock: pc('giant') * 2,
  } : null;
  const payloadHits = payload ? (1 + payload.pierce * 0.4 + payload.bounce * 0.3 + payload.chain * 0.3 + payload.aoe * 0.3) * payload.damageMul : 1;
  const hitsPerShot = projectiles * (1 + pierce * 0.6 + bounce * 0.5 + chain * 0.5) * (split ? 1 + 1.5 * splitDepth * 0.5 * payloadHits : 1) * (aoe ? 1 + aoe * 0.6 : 1);
  const dps = damage * rate * hitsPerShot * (1 + crit * (critMult - 1));

  return {
    damage, rate, range, speed, size, aoe, projectiles,
    spread: projectiles > 1 ? Math.min(1.2, 0.18 * projectiles) : 0,
    pierce, bounce, chain, chainFalloff: 0.6, split, splitDepth,
    returns: count('return') > 0, orbit: count('orbit') > 0, accel, homing, growing, lingering, duplicate,
    shatter: count('shatter') > 0, vortexEvery, crit: Math.min(crit, 0.95), critMult, knockback,
    lobbed: !!d.lobbed, trigger, cost: recipeCost(r),
    slots: BASE_MOD_SLOTS + Math.floor((level - 1) / 2) + g.extraSlots,
    elements: r.element2 ? [r.element, r.element2] : [r.element],
    dps, cataclysmEvery: 0, payload,
  };
}

/** One-line flavour summary like the forge preview: "Fires gravity beam magic that gains speed…" */
export function describeRecipe(r: Recipe): string {
  const d = DELIVERIES[r.delivery].name.toLowerCase();
  const e = r.element + (r.element2 ? `+${r.element2}` : '');
  const mods = r.mods.length ? r.mods.map((m) => MODS[m].name.toLowerCase()).join(', ') : 'no modifiers';
  const trig = r.when === 'none' ? '' : ` Bonus cast: ${TRIGGER_WHAT[r.what].name} ${TRIGGER_WHEN[r.when].name.toLowerCase()}.`;
  return `A ${e} ${d} with ${mods}.${trig}`;
}
