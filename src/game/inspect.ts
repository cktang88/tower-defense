// Monster inspector: pure picking maths and read-outs over the sim arrays (no three, no DOM).
// main.ts feeds it the cursor ray; src/ui/inspector.ts draws what it returns.
import { ENEMY_TYPES, AFFIX, AFFIX_NAMES } from '../sim/enemies';
import { ALL_ELEMENTS, type ElementId } from '../sim/components';
import { VERB, TRAIT_BY_ID } from '../sim/surface';
import { RENDER_SCALE } from '../render/horde/scale';
import { drawnX, drawnZ } from '../render/horde/place';
import { MAX_RESIST, slowFelt, type World } from '../sim/world';
import { PRISM_LENS_Y } from '../sim/refraction';
import type { Tower } from '../sim/types';

export interface Ray { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }

/** Drawn size of a slot (the renderer scales small kinds up so they read at gameplay zoom). */
export function visualSize(w: Pick<World, 'eType' | 'eScale'>, i: number, type = w.eType[i]): { r: number; h: number; lift: number } {
  const d = ENEMY_TYPES[type];
  const k = (i >= 0 ? w.eScale[i] : 1) * (RENDER_SCALE[type] ?? 1);
  return { r: d.radius * k, h: d.height * k, lift: d.alt ?? 0 };
}

/** Distance from a ray to the vertical segment x,z between y0 and y1; also the ray parameter t at the closest point. */
export function rayToSegment(ray: Ray, x: number, y0: number, y1: number, z: number): { d: number; t: number } {
  // closest points between the ray o + t d (t >= 0) and the segment p + s u, u = (0, 1, 0), s in [0, h]
  const h = y1 - y0;
  const wx = ray.ox - x, wy = ray.oy - y0, wz = ray.oz - z;
  const b = ray.dy; // d . u
  const c = 1; // u . u
  const a = ray.dx * ray.dx + ray.dy * ray.dy + ray.dz * ray.dz;
  const dd = ray.dx * wx + ray.dy * wy + ray.dz * wz;
  const e = wy; // u . w
  const den = a * c - b * b;
  let t = den > 1e-9 ? (b * e - c * dd) / den : 0;
  if (t < 0) t = 0;
  let s = (b * t + e) / c;
  if (s < 0) s = 0; else if (s > h) s = h;
  // re-solve t for the clamped s
  t = Math.max(0, (b * s - dd) / a);
  const px = ray.ox + ray.dx * t - x, py = ray.oy + ray.dy * t - (y0 + s), pz = ray.oz + ray.dz * t - z;
  return { d: Math.sqrt(px * px + py * py + pz * pz), t };
}

/** How much a unit is preferred when several overlap under the cursor: bosses, heavies and elites win. */
export function pickWeight(w: Pick<World, 'eType' | 'eAffix'>, i: number): number {
  const kind = ENEMY_TYPES[w.eType[i]].kind;
  let k = 1;
  if (kind === 'boss') k = 0.35;
  else if (kind === 'juggernaut' || kind === 'ogre') k = 0.55;
  else if (kind === 'shaman') k = 0.8;
  if (w.eAffix[i]) k *= 0.6;
  return k;
}

/**
 * Nearest enemy to the cursor ray within its (drawn) radius, plus a pixel-sized tolerance that grows with distance
 * so far-off goblins stay clickable (`slack` metres per metre along the ray, ~10 px at 720p with a 38° lens).
 * Among overlapping hits the score is (miss distance / radius) x pickWeight, then the nearer one along the ray.
 * `maxT` stops at the ground hit so units behind a ridge are not picked. Returns a slot index or -1.
 */
export function pickEnemy(w: World, ray: Ray, maxT = Infinity, slack = 0.011): number {
  let best = -1, bestScore = Infinity, bestT = Infinity;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || w.eBuried[i]) continue;
    const v = visualSize(w, i);
    const y0 = w.eY[i] + v.lift;
    // cheap reject: distance of the unit's centre from the ray line, before the segment maths
    const px = drawnX(w, i), pz = drawnZ(w, i), cx = px - ray.ox, cy = y0 + v.h * 0.5 - ray.oy, cz = pz - ray.oz;
    const tc = cx * ray.dx + cy * ray.dy + cz * ray.dz;
    if (tc < 0) continue;
    const reach = v.r + v.h * 0.5 + tc * slack + 1;
    const qx = cx - ray.dx * tc, qy = cy - ray.dy * tc, qz = cz - ray.dz * tc;
    if (qx * qx + qy * qy + qz * qz > reach * reach) continue;
    const { d, t } = rayToSegment(ray, px, y0 + v.r * 0.3, y0 + Math.max(v.r * 0.3, v.h - v.r * 0.4), pz);
    if (t > maxT + v.r * 2) continue;
    const R = Math.max(0.45, v.r * 0.9) + t * slack;
    if (d > R) continue;
    const score = (d / R) * pickWeight(w, i);
    if (score < bestScore - 0.08 || (score < bestScore + 0.08 && t < bestT)) { best = i; bestScore = score; bestT = t; }
  }
  return best;
}

/** how much of a tower stands above its foot, for a click on it (a plate lies flat on the road) */
const bodyTop = (t: Tower) => (t.recipe.delivery === 'prism' ? PRISM_LENS_Y + 0.6 : t.recipe.delivery === 'spring' ? 0.8 : 5);
/**
 * The tower whose body the cursor ray goes through, nearest first; null for none. A tower leans over the ground behind it on the
 * screen, so the ground under the cursor alone finds only its foot. `r` is how far beside its middle still counts.
 */
export function pickTower(towers: readonly Tower[], ray: Ray, maxT = Infinity, r = 1.7): Tower | null {
  let best: Tower | null = null, bestT = Infinity;
  for (const t of towers) {
    const h = rayToSegment(ray, t.x, t.y + 0.5, t.y + bodyTop(t), t.z);
    if (h.d <= r && h.t > 0 && h.t < bestT && h.t <= maxT + r * 2) { best = t; bestT = h.t; }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ read-outs
export function affixTitles(mask: number): string[] {
  const out: string[] = [];
  for (const bit of Object.values(AFFIX)) if (mask & bit) out.push(AFFIX_NAMES[bit]);
  return out;
}
export const AFFIX_ICON: Record<number, string> = {
  1: 'c-champion', 2: 'c-shielded', 4: 'c-vampiric', 8: 'c-splitter', 16: 'c-hasted', 32: 'c-frozenSoul', 64: 'c-teleporter', 128: 'c-molten',
};
export const AFFIX_TEXT: Record<number, string> = {
  1: 'Three times the health, a tenth more of each hit stopped if it wears armour, and it costs twice the lives at the gate.',
  2: 'A ward soaks damage worth a third of its health. It grows back after four seconds without a hit, twice at most.',
  4: 'Heals when an enemy dies beside it, by 10% of that enemy’s health.',
  8: 'Bursts into four goblins when it dies.',
  16: 'Moves 60% faster.',
  32: 'Slowed and frozen only a fifth as much.',
  64: 'Jumps 9m along the road every few seconds.',
  128: 'Bursts into flame when it dies.',
};

/** Effective resistance per element (base + counter-trait, capped as in World.hurt). Arcane pierces everything. */
export function resistances(w: World, i: number): { el: ElementId; base: number; adapt: number; total: number }[] {
  const d = ENEMY_TYPES[w.eType[i]];
  return ALL_ELEMENTS.map((el, k) => {
    const base = el === 'arcane' ? 0 : d.resist[el] ?? 0, total = Math.min(MAX_RESIST, w.soakOf(i, el)); // the very number hurt() uses: gear takes the place of the skin
    return { el, base, adapt: w.eTrait[i] === k + 1 ? total - base : 0, total };
  });
}

/** why a tower does not fire, in one sentence; '' when it does. The time stands there only when it ends by itself */
export function silence(t: Tower): string {
  if (t.wrecked) return 'Wrecked: silent until the Foundry rebuilds it after this wave';
  if (t.disabled > 0) return `${t.hush === 'heat' ? 'Overheated' : 'Silenced by a War Cry'}: silent for ${Math.ceil(t.disabled)}s`;
  return t.stats.spinup && (t.vent ?? 0) > 0 ? 'Overheated: its barrels are cooling' : '';
}

export interface Status { id: string; name: string; icon: string; t: number; detail: string; tone: 'bad' | 'good' }
/** Statuses currently on the unit, with seconds left where the sim keeps a timer. */
export function statuses(w: World, i: number): Status[] {
  const out: Status[] = [];
  const fx = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));
  if (w.eBurn[i] > 0) out.push({ id: 'burn', name: 'Burning', icon: 'e-fire', t: w.eBurn[i], detail: `${fx(w.eBurnDps[i])}/s`, tone: 'good' });
  if (w.ePoisonT[i] > 0 && w.ePoison[i] > 0) out.push({ id: 'poison', name: 'Poisoned', icon: 'e-poison', t: w.ePoisonT[i], detail: `${fx(w.ePoison[i])}/s`, tone: 'good' });
  if (w.eFrozen[i] > 0) out.push({ id: 'frozen', name: 'Frozen', icon: 'w-shatter', t: w.eFrozen[i], detail: w.eStatue[i] ? 'blocks the road' : '+50% damage', tone: 'good' });
  else if (w.eChill[i] > 0.05) out.push({ id: 'chill', name: 'Chilled', icon: 'e-frost', t: w.eChill[i] / 0.7, detail: `−${Math.round(Math.min(0.65, w.eChill[i] * 0.13) * 100)}% speed`, tone: 'good' });
  if (w.eStun[i] > 0) out.push({ id: 'stun', name: 'Stunned', icon: 'e-lightning', t: w.eStun[i], detail: 'cannot move', tone: 'good' });
  else if (w.eShock[i] > 0) out.push({ id: 'shock', name: 'Shocked', icon: 'e-lightning', t: w.eShock[i], detail: 'jolted', tone: 'good' });
  if (w.eVuln[i] > 0) out.push({ id: 'vuln', name: 'Vulnerable', icon: 'target', t: w.eVuln[i], detail: '+30% damage', tone: 'good' });
  if (w.eGrav[i] > 0) out.push({ id: 'grav', name: 'Gravity-bound', icon: 'e-gravity', t: w.eGrav[i], detail: 'pulled', tone: 'good' });
  if (w.eHeld[i] > 0) out.push({ id: 'held', name: 'Held', icon: 'x-singularity', t: 0, detail: `${fx(w.eHeld[i])}s pinned`, tone: 'good' });
  if (w.eAir[i]) out.push({ id: 'air', name: 'Airborne', icon: 'm-giant', t: 0, detail: '+25% damage', tone: 'good' });
  if (w.eGoldMul[i] > 1.01) out.push({ id: 'gilt', name: 'Gilded', icon: 'e-gold', t: 0, detail: `×${w.eGoldMul[i].toFixed(1)} bounty`, tone: 'good' });
  if (w.eStatue[i]) out.push({ id: 'statue', name: 'Statue', icon: 'w-shatter', t: w.eFrozen[i], detail: `ice holds ${fx(w.eIce[i])}`, tone: 'good' });
  if (w.eWet[i] > 0) out.push({ id: 'wet', name: 'Wet', icon: 'e-frost', t: w.eWet[i], detail: 'lightning jumps further', tone: 'good' });
  if (w.eGround[i] > 0) out.push({ id: 'grounded', name: 'Grounded', icon: 'e-gravity', t: w.eGround[i], detail: 'cannot fly', tone: 'good' });
  if (w.eRewound[i]) out.push({ id: 'rewound', name: 'Rewound', icon: 'e-arcane', t: 0, detail: 'once only', tone: 'bad' });
  if (w.eCarry[i] > 0) out.push({ id: 'loot', name: 'Looter', icon: 'gold', t: 0, detail: `carries ${fx(w.eCarry[i])}`, tone: 'bad' });
  if (w.eFury[i] > 0) out.push({ id: 'fury', name: 'Furious', icon: 'warning', t: w.eFury[i], detail: 'cannot be delayed', tone: 'bad' });
  const T = TRAIT_BY_ID[w.eTrait[i]];
  if (T) { out.push({ id: 'trait', name: T.name, icon: 'warning', t: 0, detail: T.text, tone: 'bad' }); }
  if (w.eShield[i] > 0) out.push({ id: 'ward', name: 'Warded', icon: 'shield', t: 0, detail: `${Math.round(w.eShield[i])} ward`, tone: 'bad' });
  if (w.eBuried[i]) out.push({ id: 'buried', name: 'Underground', icon: 'warning', t: 0, detail: 'cannot be hit', tone: 'bad' });
  return out;
}

/** Current ground speed (chill applied), lives it costs at the gate, and a bounty estimate. */
export function vitals(w: World, i: number): { speed: number; base: number; threat: number; gold: number } {
  const d = ENEMY_TYPES[w.eType[i]];
  const slow = Math.min(0.65, w.eChill[i] * 0.13) * slowFelt(ENEMY_TYPES[w.eType[i]].kind, w.eAffix[i]);
  const halted = w.eFrozen[i] > 0 || w.eStun[i] > 0;
  const threat = Math.ceil(d.lives * (w.eAffix[i] & AFFIX.champion ? 2 : 1) * w.diff.leak);
  const base = d.gold * w.waveGoldMul;
  let gold = base * w.eGoldMul[i];
  if (w.relics.midas) gold += base * 0.6;
  if (w.relics.greed > 0) gold *= 1 + 0.5 * w.relics.greed;
  return { speed: halted ? 0 : w.eSpeed[i] * (1 - slow), base: w.eSpeed[i], threat, gold };
}

/** Damage so far: total, per element (descending, non-zero), biggest hit and the tower that hurt it most. */
export function damageTaken(w: World, i: number) {
  const byEl = ALL_ELEMENTS.map((el, k) => ({ el, v: w.eDmgEl[i * 7 + k] })).filter((e) => e.v > 0.5).sort((a, b) => b.v - a.v);
  const W = w.watch.serial === w.eSerial[i] ? w.watch : null;
  let top = w.eTopTower[i], topDmg = w.eTopW[i];
  if (W && W.byTower.size) {
    // the full ledger only covers time since inspection: trust it once it outweighs the running estimate
    for (const [id, v] of W.byTower) if (v > topDmg) { top = id; topDmg = v; }
  }
  return { total: w.eDmgTaken[i], byEl, biggest: w.eBigHit[i], top, topDmg, watch: W };
}

// ------------------------------------------------------------------------------------------------ kin
export interface Kin { sameType: number; warband: number[]; near: { i: number; d: number }[]; wards: number[] }
/** Its people on the field: how many of its kind live, its warband (spawned together), and nearest allies. */
export function kin(w: World, i: number, nearR = 14, nearMax = 6): Kin {
  const type = w.eType[i], g = w.eGroup[i];
  const x = w.eX[i], z = w.eZ[i];
  let sameType = 0;
  const warband: number[] = [], near: { i: number; d: number }[] = [], wards: number[] = [];
  const shaman = ENEMY_TYPES.findIndex((d) => d.kind === 'shaman');
  for (let j = 0; j < w.eCount; j++) {
    if (!w.eAlive[j]) continue;
    if (w.eType[j] === type) sameType++;
    if (j === i) continue;
    if (g && w.eGroup[j] === g) warband.push(j);
    const d = Math.hypot(w.eX[j] - x, w.eZ[j] - z);
    if (d < nearR) near.push({ i: j, d });
    if (w.eType[j] === shaman && d < 6) wards.push(j);
  }
  near.sort((a, b) => a.d - b.d || a.i - b.i);
  if (near.length > nearMax) near.length = nearMax;
  // warband in marching order (front first) so "next friend" walks the column
  warband.sort((a, b) => w.eS[b] - w.eS[a] || a - b);
  return { sameType, warband, near, wards };
}

/** Elites, heavies and bosses for Tab cycling, sorted by how far up the road they are (front first). */
export function notableEnemies(w: World): number[] {
  const out: number[] = [];
  for (let j = 0; j < w.eCount; j++) {
    if (!w.eAlive[j]) continue;
    const k = ENEMY_TYPES[w.eType[j]].kind;
    if (w.eAffix[j] || k === 'boss' || k === 'juggernaut' || k === 'ogre' || k === 'shaman') out.push(j);
  }
  return out.sort((a, b) => w.eS[b] - w.eS[a] || a - b);
}

/** Boss and juggernaut phases: thresholds at 66% and 33% (World.enemySpecial / bossPhase). */
export function bossPhases(w: World, i: number): { phase: number; next: number | null; names: string[] } | null {
  const k = ENEMY_TYPES[w.eType[i]].kind;
  if (k !== 'boss' && k !== 'juggernaut') return null;
  const p = w.ePhase[i];
  return { phase: p, next: p === 0 ? 0.66 : p === 1 ? 0.33 : null, names: ['The March', 'War Cry', 'Bone Shield'] };
}
