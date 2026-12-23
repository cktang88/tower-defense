// Compiles a Recipe into flat numbers the simulation reads every shot.
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, BASE_MOD_SLOTS, RUNES, slotsGained,
  type Recipe, type ModId, type ElementId, type DeliveryId,
  BESIDE, WANE,
  FUSE,
} from './components';
import { shown, NO_PATH, type PathRules } from './paths';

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
  trigger: { when: Recipe['when']; what: Recipe['what']; chance: number; cd: number; /** Echo Chamber on trial: times the damage of a bonus effect */ mul?: number };
  cost: number;
  slots: number;
  elements: ElementId[];
  dps: number; // paper DPS into a crowd (beams: at ramp start); see refreshDps
  dpsSingle: number; // expected DPS on one lone foe (beams: at ramp start)
  rampMax: number; // beams: damage multiplier once fully ramped on one foe (1 for everything else)
  cataclysmEvery: number; // 0 = off (spec)
  // ---- archetype parts (docs/design/archetypes.md) ----
  /** 0..1 share of armour ignored (Longshot) */
  armorPierce: number;
  /** extra crit chance against elites, juggernauts and bosses (Longshot) */
  eliteCrit: number;
  /** Longshot: extra damage share against foes below a third of their health */
  execute: number;
  /** Longshot: share of maximum health added to the hit on every foe the round runs through (a quarter of it on bosses) */
  giantslayer: number;
  /** Rail Slug: 1 when shots are instant lines to full range */
  rail: number;
  /** Longshot on a Gatling: the round is an instant tracer to the target (pierce carries it on down the line) */
  hitscan: boolean;
  /** Spin-Up Barrels: `rate` is the sustained average (SPIN_AVG); World scales it by the wind-up */
  spinup: boolean;
  /** share of a hit that heats the ground: parts that trade fire rate for bigger hits do not light a hotter road */
  embers: number;
  /** what a Conductor's arcs add to the damage an enemy takes, and what each enemy in a Detonator's blast adds to it */
  charge: number; bulk: number;
  /** share by which a piece of a Fracture slows, and what a Ricochet gains with a bounce */
  limp: number; skip: number;
  /** Ramjet on trial: what a hit gains at the end of the range (with the square of the distance) */
  ram: number;
  /** Halo on a Focus Lens, on trial: radius of the ring of light in metres */
  ring: number;
  /** how many of `projectiles` fly only if there is one more enemy for each (Volley) */
  own: number;
  /** share of a shot that everyone but one enemy takes from its blasts, jumps and ground (Longshot) */
  beside: number;
  /** Harpoon Gun: how many times its plain blow it deals. Whatever makes the blow bigger adds to this; 1 on every other weapon */
  stack: number;
  /** body burn as a share of the usual: a burn lasts 3 s however slowly the tower fires (Longshot) */
  heat: number;
  /** made for one enemy: what it sets off when something dies stays small */
  lone: boolean;
  /** Harpoon Gun: seconds a harpoon sticks in an enemy, the share of its armour that is open meanwhile, seconds it stops the enemy */
  stick: number; open: number; stop: number;
  /** Boulder Cradle: how hard the stone is to slow (1 = usual), how many enemies too heavy to throw it survives, and 1 when it also blasts as it rolls */
  weight: number; through: number; blasts: number;
  /** armour each hit chips off the foe for good (Spin-Up) */
  shred: number;
  /** share of shots that spray onto a foe beside the target (Spin-Up) */
  spray: number;
  /** Bleed per stack per second as a share of the hit (Serrated, 0 = off) */
  bleed: number;
  /** Curse stacks laid per hit (Hex, 0 = off) */
  curse: number;
  /** Catalyst: every Nth hit detonates the target's afflictions (0 = off) */
  catalystEvery: number;
  /** order-sensitive crafting: modifiers placed after the first Split only empower the fragments (+25%) */
  payload: Payload | null;
  // ---- what a path feeds on (src/sim/specs.ts): each reads something other parts produce, never a list of parts ----
  /** share of its damage a shot keeps for each foe it has already passed or bounced off */
  keep: number;
  /** extra damage per shot in the volley beyond the first */
  salvo: number;
  /** extra damage per metre between the tower and the foe */
  far: number;
  /** extra damage per kind of ailment on the foe (burn, venom, chill, frozen, bleed, curse, broken guard) */
  ail: number;
  /** extra damage per shot still in the stream: every shot adds one, and a third of the stream drains away each second */
  streak: number;
  /** extra damage per shot a second the tower fires */
  quick: number;
  /** extra damage per second between two shots */
  slow: number;
  /** extra damage per metre of blast radius */
  mass: number;
  /** extra damage per jump its lightning can make */
  jumpy: number;
  /** crit multiplier gained per 100% crit chance */
  keen: number;
  /** what its paths make it do (src/sim/paths.ts) */
  path: Readonly<PathRules>;
}

/** copies of one modifier fade: the second adds half of what the first did, the third a quarter */
export const fade = (n: number) => (n > 0 ? 2 - Math.pow(2, 1 - n) : 0);
/** seconds a shot stays in the stream (Belt-Fed, Tempest) */
export const STREAM = 3;
/** the paths that read finished numbers: once every part, Keystone and law has had its say */
export function settle(s: TowerStats, plain = s.damage) { // `plain`: the damage before paths and Keystones
  if (s.stick > 0 && s.damage > plain) { const more = s.damage / plain - 1; s.damage = plain * (1 + more / s.stack); s.stack += more; } // on a Harpoon Gun they add to the blow like runes do
  if (s.keen) s.critMult += s.keen * s.crit;
  s.damage *= (1 + s.salvo * (s.projectiles - 1)) * (1 + s.quick * s.rate) * (1 + (s.rate > 0 ? s.slow * Math.min(5, 1 / s.rate) : 0)) * (1 + s.mass * s.aoe) * (1 + s.jumpy * s.chain);
}

/** Spin-Up Barrels: fire-rate multiplier at wind-up `spin` (0..1), and its sustained average over the
 * heat cycle (World.updateTowers): 1s climbing after a vent, 4s at full spin, 1s venting. */
export const SPIN = { up: 0.5, down: 0.8, min: 0.5, max: 2, heatTime: 4, vent: 1, afterVent: 0.5 } as const;
export const spinMul = (spin: number) => SPIN.min + (SPIN.max - SPIN.min) * spin;
export const SPIN_AVG = (() => {
  const ramp = (1 - SPIN.afterVent) / SPIN.up; // seconds from the post-vent spin back to full
  const rampShots = ramp * spinMul((1 + SPIN.afterVent) / 2);
  return (rampShots + SPIN.heatTime * SPIN.max) / (ramp + SPIN.heatTime + SPIN.vent);
})();
/** affliction rules shared by World and the forge explainer */
export const AFFLICT = {
  bleed: 0.08, bleedMax: 10, bleedTime: 4, bleedMoving: 1.5,
  curseMax: 10, curseTime: 6, curseAmp: 0.04,
  catalystMul: 1.5, /** armour each Spin-Up hit chips off, as a share of a hit */ shred: 0.02, shredKeep: 0.5, catalystCurse: 0.1, catalystSplash: 0.5, catalystR: 3.5,
} as const;

/**
 * What each crowd part does that a blast cannot: a Lance runs on through a file of foes and a kill costs it nothing, a
 * Ricochet reaches foes a blast is too small for, a Rail strikes the whole line at once. Each foe passed takes a fifth
 * of the shot's force (`keep`; the Ricochet Rounds path saves most of it), so a line is worth about four foes, not forty.
 * A Longshot takes a share of the full health of every foe its round runs through and spends what is left of a kill on
 * the next in line.
 */
export const CROWD = {
  clean: 8, blunt: 3,
  keep: 0.75,
  bounceReach: 14,
  lancePierce: 0.5, // share of armour each Lance Tip ignores
  railDamage: 1.1, railHits: 48,
  seeker: 1.1, // a shot that never strays lands on the weak spot
  giantShare: 0.08, bossShare: 0.02, giantCap: 0.3, // at most this much of the round's own damage again
  /** a Detonator's blast beside the hit itself, as a share of it (weapons that do not already explode) */
  splash: 0.35,
  /** Fracture: a fragment's damage, as a share of what the shot still had */
  fragment: 0.4,
} as const;
/** a Cataclysm shot, as a multiple of the tower's hit */
export const CATACLYSM = 4;
/** a Boomerang's hits on the way home, as a share of the way out */
export const HOMEWARD = 0.6;
/** Familiar Kiln: bites before a familiar fades, extra damage per bite taken, seconds of life a kill gives back,
 * and the share of a bite that rakes every other foe within rakeR metres */
export const FAMILIAR = { bites: 14, frenzy: 0.08, frenzyMax: 15, feed: 1.5, rake: 0.35, rakeR: 1.8 } as const;

/** Runes on trial (RUNES in components.ts): what they do beyond the crowd limit of World.spread */
export const TRIAL = { charge: 0.25, chargeTime: 4, bulk: 0.06, bulkMax: 0.5, limp: 0.5, limpTime: 2, skip: 0.8, leap: 0.85, twin: 0.5, tuned: 0.35, sear: 0.5, brittle: 0.25, gap: 0.5, far: 1.3, farBeam: 2.6, ring: 8, ringPart: 0.7, ringMost: 3, kind: 0.75, crush: 0.1, crushMax: 1.5, thick: 8, ransom: 0.1, ransomPay: 0.05, line: 0.92, again: 0.5, seek: 1.35, burst: 1 / 3, burstN: 6, burstR: 3.5, echo: 2 };
/** what a rail keeps of its damage after each enemy */
export const railKeep = () => (RUNES.line ? TRIAL.line : CROWD.keep);
/** chance of a Mitosis twin */
export const twin = () => (RUNES.mitosis ? TRIAL.twin : 0.25);
/** weapons whose shots break into pieces with Fracture (a beam forks, a coil has nothing to break) */
export const PIECES: ReadonlySet<string> = new Set(['bolt', 'cannon', 'nova', 'mine', 'summon', 'meteor', 'harpoon']);
/** Volley on trial: the strength of each of its three shots, and what Barrage adds for every extra shot */
export const VOLLEY = { share: 0.6, barrage: 0.15 };
/** Gatling: enemies a round runs through by itself (a Longshot's round stops in the first it does not kill) */
export const GATLING = { pierce: 2 } as const;
/** Tesla Coil: built-in jumps. The first enemy takes only a share of the zap; the force builds with every built-in jump */
export const TESLA = { jumps: 4, first: 0.35, grow: 1.15 } as const;
/** Harpoon Gun: one blow. What the harpoon does while it sticks, what its element does (as a share of the blow), and how much a Longshot adds.
 *  What makes the blow bigger adds up and never multiplies (`stack`: a boss must not fall to one or two harpoons), and in return runes for bigger shots do not slow it down.
 *  `stray`: whoever it was not aimed at shares this much of a harpoon, all together, whatever runes brought it to them (World.stray); their armour opens instead */
export const HARPOON = { stick: 6, open: 0.5, stop: 0.5, bossStop: 0.35, status: 0.05, embers: 0.01, cast: 0.2, chain: 0.1, splash: 0.03, scope: 2, crit: 0.5, stray: 0.5, volley: 0.85 };
/**
 * Siege Orb: one shot is an event. `fastest` shots a second at most (what goes beyond it goes into the damage of the shot). The throw: metres a goblin at the
 * centre flies up (others by weight), how much of that is gone at the edge, metres outward, how much stronger than that it can get, a fragment's share;
 * how much of the way outward has to reach over an edge for a fall; how far out (in radii) they lose their footing and for how long; seconds the thrown lie there, seconds after that before they can be thrown again; how far from the middle of the road they may land; turns a second for one a Spring Plate throws; the shove for what is too
 * heavy to throw.
 */
export const SIEGE = { embers: 0.5, fastest: 1 / 1.5, high: 4.8, edge: 0.65, out: 3, most: 1.35, fragment: 0.4, brim: 0.55, brink: 1.35, fall: 0.5, lie: 0.75, steady: 1.1, turns: 1.3, verge: 3.6, stagger: 26 } as const;
/**
 * Sky Anchor: the stone throws nobody, it presses them flat. `fall` seconds from the call to the blow; within `flat` of its reach they go down for `down` seconds, and
 * not again for `steady`. The `crater`, in shares of the reach, stays `stay` seconds: who walks through it is `slow` slower (nobody more than `most` in all, a boss
 * a fifth as much) and is burnt; one who stood in it all the time would take `burn` of the blow, which itself keeps `blow`. A piece of a Fracture has `piece` of all this.
 */
export const SLAM = { fall: 1.4, flat: 0.5, down: 0.9, steady: 1.2, crater: 0.6, stay: 3.5, slow: 0.45, most: 0.8, burn: 0.24, blow: 0.95, piece: 0.5, embers: 2 } as const;
/** Mine: it clicks, and `fuse` seconds later goes off straight up under whoever stepped on it. Everybody within `step` metres goes up with it, a goblin `high` metres, lies there for `lie` seconds and is not lifted again for `steady` more. Held there they stand closer for the next one: `blow` takes that back. */
export const MINE = { fuse: 0.25, step: 1, high: 3.4, lie: 0.4, steady: 3, blow: 0.94 } as const;
/** what a critical hit multiplies: one lucky blow of a Harpoon Gun must not decide a boss fight */
export const critOf = (s: { stick: number; critMult: number; stack: number }) => (s.stick > 0 ? 1 + ((s.critMult - 1) * HARPOON.crit) / s.stack : s.critMult);
/** A blast needs bodies to work on: a lone enemy takes this share of it, and `full` or more take all of it */
export const PACK = { alone: 0.5, full: 6 } as const;
export const packed = (n: number) => (n >= PACK.full ? 1 : PACK.alone + ((1 - PACK.alone) * Math.max(0, n - 1)) / (PACK.full - 1));
/** Detonator on a Tesla: the blast at each zapped foe deals this share of the zap */
export const ZAP_BLAST = 0.35;
/** Ramjet on a lobbed orb: extra landing damage per second of flight, per point of accel (it keeps its arc) */
export const LOB_RAM = 0.35;
/** Lance Tip on a Focus Lens: share of the beam's damage dealt again to everything on its line, target included */
export const BEAM_LINE = 1;
/** a beam's ramp stops at ×4; a Ramjet lets it climb on to ×7 */
export const beamRampCap = (accel: number) => 3 + 2.5 * accel;
/** heat a Focus Lens loses a second on its way from one ogre or heavier (mass) to the next; small ones always meet it cold.
 *  At 4 only one close behind the last meets it hot; at 0.3 the Lens leaves the Harpoon Gun far behind (tools/balance/lens.mts) */
export const BEAM_KEEP = { mass: 8, cools: 4 };
/** Halo on a Focus Lens: the sweeping beam's damage against a standing beam before its ramp */
export const HALO_BEAM = 3.2;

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

/** each modifier after the first makes all of them this much dearer: stacking stays possible, and becomes a choice */
export const MOD_STEP = 0.3;
/** what n modifiers are multiplied by together; their order never changes the price */
export const modMul = (n: number): number => 1 + MOD_STEP * Math.max(0, n - 1);

export function recipeCost(r: Recipe): number {
  let c = DELIVERIES[r.delivery].cost + ELEMENTS[r.element].cost, mods = 0;
  for (const m of r.mods) mods += MODS[m].cost;
  c += Math.round((mods * modMul(r.mods.length)) / 5) * 5;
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

/** damage each level adds, as a share of the first level's */
export const LEVEL_DAMAGE = 0.22;
/** a Swell pulse reaches this much further */
export const PULSE_SWELL = 1.4;
/** a pulse has no range of its own: it reaches as far as it hits. Every ring and card shows `range`, so it is kept equal */
export function pulseReach(s: TowerStats) { s.range = s.aoe * (s.growing > 1 ? PULSE_SWELL : 1); }
/** what standing high adds to range: 3% a metre, up to 45%. A pulse gains nothing */
export const heightReach = (y: number, d?: DeliveryId) => (d === 'nova' ? 1 : 1 + Math.max(0, Math.min(15, y - 0.8)) * 0.03);
export function compileRecipe(r: Recipe, level = 1, g: GlobalBonuses = NO_BONUS): TowerStats {
  const d = DELIVERIES[r.delivery];
  const el = ELEMENTS[r.element];
  const pIdx = new Set(payloadIndices(r));
  const payloadMods = r.mods.filter((_, i) => pIdx.has(i));
  const parentMods = r.mods.filter((_, i) => !pIdx.has(i));
  const count = (m: ModId) => parentMods.reduce((n, x) => n + (x === m ? 1 : 0), 0);
  const pc = (m: ModId) => payloadMods.reduce((n, x) => n + (x === m ? 1 : 0), 0) * 1.25;
  const lvl = 1 + (level - 1) * LEVEL_DAMAGE;

  let damage = d.damage * el.dmgMul * lvl * g.damageMul;
  let rate = d.rate * g.rateMul;
  let range = d.range * g.rangeMul * (1 + (level - 1) * 0.03);
  let speed = d.speed;
  let size = d.size;
  let aoe = d.aoe;
  let projectiles = 1;
  let pierce = g.extraPierce;
  let bounce = 0;
  let chain = (r.delivery === 'arc' ? TESLA.jumps : 0) + g.extraChain;
  let split = 0, splitDepth = 0;
  let crit = 0.08 + g.critBonus, critMult = 2;
  let knockback = r.delivery === 'cannon' ? 2 : 0;

  if (r.element === 'lightning' || r.element2 === 'lightning') chain += 1;
  if (r.element === 'arcane' || r.element2 === 'arcane') { crit += 0.25; critMult = 3; }
  if (r.element === 'gravity' || r.element2 === 'gravity') knockback += 1.5;

  const sp = count('split');
  if (sp) { split = 3; splitDepth = sp + g.extraSplitDepth; }
  const vol = r.delivery === 'nova' ? 0 : count('multishot'); // a pulse has no shots to add
  projectiles += count('multishot') * 2;
  if (r.delivery === 'harpoon') damage *= HARPOON.volley ** vol; // its extra harpoons open armour and hurt next to nobody (World.stray): they may not cost what real shots do
  else damage *= (1 + (RUNES.volley ? 3 * VOLLEY.share - 1 : 1.1) * fade(vol)) / (1 + 2 * vol); // Volley: three shots at 70%, five at 53%; on trial 60% and 44%
  // a clean shot runs through (or bounces off) far more foes than one that spends itself in a blast
  const clean = !count('explosive') && !d.lobbed;
  pierce += count('pierce') * (clean ? CROWD.clean : CROWD.blunt);
  if (r.delivery === 'bolt' && !count('longshot')) pierce += GATLING.pierce;
  bounce += count('bounce') * (clean ? CROWD.clean : CROWD.blunt);
  chain += count('chain') * 2;
  const oc = fade(count('overcharge')), ra = fade(count('rapid'));
  const gun = r.delivery === 'harpoon', slow = gun ? 0 : 1, bigger = (by: number) => { if (gun) { damage *= (stack + by) / stack; stack += by; } else damage *= 1 + by; };
  let stack = 1;
  bigger(0.8 * oc); damage *= 1 - 0.1 * ra; rate *= (1 + 0.4 * ra) / (1 + 0.4 * oc * slow);
  const gi = count('giant');
  const gf = fade(gi);
  size *= 1 + gf; aoe *= 1 + 0.35 * gf; bigger(0.4 * gf); rate /= 1 + 0.2 * gf * slow; if (r.delivery !== 'boulder' && r.delivery !== 'spring' && r.delivery !== 'wrecker') speed *= Math.pow(0.7, gf); knockback += 2 * gi;
  const ex = RUNES.detonator && (r.delivery === 'arc' || r.delivery === 'summon') ? 0 : count('explosive'); // on trial it is nothing for them (INERT)
  const blows = aoe > 0; // it explodes without a Detonator
  if (ex) { aoe = blows ? aoe * (1 + 0.4 * fade(ex)) : 3 * fade(ex); damage *= RUNES.detonator && blows ? 1 : 0.85; }
  const ram = RUNES.ramjet && r.delivery !== 'boulder' && r.delivery !== 'spring' && r.delivery !== 'wrecker', ramFar = ram && ['bolt', 'cannon', 'beam', 'summon'].includes(r.delivery) ? (r.delivery === 'beam' ? TRIAL.farBeam : TRIAL.far) * fade(count('accelerate')) : 0;
  const accel = ram && (r.delivery === 'beam' || r.delivery === 'cannon') ? 0 : count('accelerate') * 1.2;
  const homing = count('homing') * 5;
  const growing = 1 + fade(count('growing'));
  const lingering = count('lingering') * 3;
  const duplicate = count('duplicate');
  const vortexEvery = count('vortex') ? Math.max(1, 5 - count('vortex')) : 0;

  // ---- archetype parts ----
  let armorPierce = 0, eliteCrit = 0;
  const execute = fade(count('longshot'));
  const ls = fade(count('longshot'));
  const stone = r.delivery === 'boulder' || r.delivery === 'spring' || r.delivery === 'wrecker'; // it is a sniper already: a scope makes it half again as slow, not five times
  if (ls) { range *= 1 + 0.5 * ls; bigger((gun || stone ? HARPOON.scope - 1 : 4) * ls); rate /= 1 + (gun ? 0 : stone ? 0.7 : 3.5) * ls; speed *= r.delivery === 'boulder' ? 1 : r.delivery === 'spring' ? 1 + 0.4 * ls : 2.5; armorPierce = 1; eliteCrit = 0.2 * ls; }
  if (gun) armorPierce = 1;
  const embers = (gun ? HARPOON.embers : r.delivery === 'beam' ? 0.12 : r.delivery === 'cannon' ? SIEGE.embers : 1) / ((1 + 3.5 * ls) * (1 + 0.4 * oc) * (1 + 0.2 * gf));
  const rail = count('rail') && r.delivery === 'bolt' ? 1 : 0;
  if (rail) damage *= CROWD.railDamage;
  if (r.delivery === 'bolt' || r.delivery === 'summon' || stone) armorPierce = Math.max(armorPierce, 1 - Math.pow(1 - CROWD.lancePierce, count('pierce') + rail));
  if (homing && (r.delivery === 'bolt' || r.delivery === 'cannon')) damage *= RUNES.seek ? TRIAL.seek : CROWD.seeker;
  const giantslayer = ls * CROWD.giantShare;
  const hitscan = gun || (count('longshot') > 0 && r.delivery === 'bolt');
  const spinup = count('spinup') > 0 && !gun && (!stone || r.delivery === 'wrecker');
  let spray = 0, shred = 0;
  if (spinup && r.delivery === 'wrecker') { damage *= 0.95; shred = count('spinup'); } // every pass that strikes makes the next one faster (Wreckers.wound)
  else if (spinup && r.delivery !== 'beam' && r.delivery !== 'nova') { rate *= SPIN_AVG * (1 + 0.3 * (fade(count('spinup')) - 1)); damage *= 0.9; spray = 0.2 + 0.15 * count('spinup'); shred = count('spinup'); }
  const bleed = fade(count('serrated')) * AFFLICT.bleed;
  const curse = count('hex');
  const catalystEvery = count('catalyst') ? Math.max(1, 5 - count('catalyst')) : 0;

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
    damageMul: (1 + 0.4 * fade(pc('giant'))) * (1 + 0.8 * fade(pc('overcharge'))),
    knock: pc('giant') * 2,
  } : null;
  const s: TowerStats = {
    damage, rate, range, speed, size, aoe, projectiles,
    spread: projectiles > 1 ? Math.min(1.2, 0.18 * projectiles) : 0,
    pierce, bounce, chain, chainFalloff: gun ? HARPOON.chain : 0.6, split, splitDepth,
    returns: count('return') > 0, orbit: count('orbit') > 0 && !(RUNES.halo && r.delivery === 'beam'), ring: RUNES.halo && r.delivery === 'beam' && count('orbit') ? TRIAL.ring : 0, accel, homing, growing, lingering, duplicate,
    shatter: count('shatter') > 0, vortexEvery, crit: Math.max(0, Math.min(crit, 0.95)), critMult, knockback,
    lobbed: !!d.lobbed, trigger, cost: recipeCost(r),
    slots: BASE_MOD_SLOTS + slotsGained(level) + g.extraSlots,
    elements: r.element2 ? [r.element, r.element2] : [r.element],
    dps: 0, dpsSingle: 0, rampMax: 1, cataclysmEvery: 0, payload,
    keep: rail ? railKeep() : CROWD.keep, salvo: 0, far: 0, ail: 0, streak: 0, quick: 0, slow: 0, mass: 0, jumpy: 0, keen: 0, path: NO_PATH,
    stack, armorPierce, eliteCrit, execute, giantslayer, rail, hitscan, spinup, spray, embers, lone: gun || r.delivery === 'beam',
    charge: RUNES.conductor ? TRIAL.charge * fade(count('chain')) : 0, bulk: RUNES.detonator && ex && blows ? TRIAL.bulk : 0, limp: RUNES.fracture && sp && r.delivery !== 'arc' ? TRIAL.limp : 0, skip: RUNES.ricochet && bounce > 0 ? (RUNES.leap ? TRIAL.leap : TRIAL.skip) : 0, ram: ramFar,
    own: RUNES.volley && !gun && r.delivery !== 'beam' && r.delivery !== 'nova' && r.delivery !== 'boulder' && r.delivery !== 'spring' && r.delivery !== 'wrecker' && !count('orbit') && !(homing && !RUNES.lone && (r.delivery === 'bolt' || r.delivery === 'cannon')) ? 2 * vol : 0, // a Harpoon Gun finds its own marks (World.toughest), and stones roll one behind the other
    beside: RUNES.longshot && ls && !(RUNES.litter && r.delivery === 'summon') ? BESIDE : 1, heat: RUNES.longshot && !gun ? 1 / (1 + 3.5 * ls) : 1, stick: gun ? HARPOON.stick : 0, open: gun ? HARPOON.open : 0, stop: gun ? HARPOON.stop : 0, shred, bleed, curse, catalystEvery,
    weight: 1 + gf, through: Math.round(gi) + (r.element === 'arcane' || r.element2 === 'arcane' ? 1 : 0), blasts: ex,
  };
  if (r.delivery === 'nova') { s.aoe *= range / (d.range * (1 + (level - 1) * 0.03)); pulseReach(s); } // more range is a wider pulse
  refreshDps(s, r.delivery);
  return s;
}

/** what is left of a tower's damage when it deals `a` hits' worth at a time (World.spread) */
export const thinned = (d: DeliveryId, a: number) => {
  const gun = d === 'beam' || d === 'harpoon', reach = gun ? 1.5 : 3;
  return a <= reach ? 1 : (reach / a) * (1 + (gun ? 0.2 : 0.5) * Math.log(a / reach));
};
/** paper: how far away the road within range is on average, over 308 good building places on eight maps */
export const halfway = (range: number) => Math.min(range, 3 + 0.54 * range);
/** paper: the lone enemy lives this long, so wounds and venom take time to add up; [from, to] in seconds */
const FIGHT = [3, 33] as const;
/** paper: burning on one enemy against half its hottest hit. A blast lights the ground as well, and mines lie close together (measured) */
const FLAME: Partial<Record<DeliveryId, number>> = { bolt: 0.8, cannon: 1.3, mine: 3.5, meteor: 2.6, nova: 2.3, arc: 1.9, summon: 1.75, harpoon: HARPOON.status };
/** paper: what a Vortex's hole does, in hits of the shot that opens it, and shots per hole against `vortexEvery` */
const HOLE: Partial<Record<DeliveryId, number>> = { arc: 1.96, cannon: 1.3, meteor: 1.1, bolt: 0.35, harpoon: -1.3 };

/**
 * Paper DPS from the rules World applies per delivery (updateTowers, updateBeam, impact, nova).
 * Stats a delivery ignores are not counted: pierce/bounce only on bolts, familiars (and pierce on
 * beams), Fracture and blasts never on zaps, Volley never on pulses, Mitosis twins only on bolts/orbs.
 * `dpsSingle` is one lone foe (tests/dps.test.ts holds it to the measured sim); `dps` adds a crowd
 * estimate for extra foes reached. The lone foe is a tough one (elite, Juggernaut, Warlord) that stands still
 * `dist` away (as far as the road within range is on average) for half a minute and wears no armour. Burn, venom, bleed, Curse, Residue, Vortex, Halo's laps and
 * Longshot's share of its health are counted; venom in Catalyst bursts, freezing and bonus casts are not. tools/balance/paper.mts compares.
 * Called by compileRecipe and again by World.recompile once specs, cores and auras are applied.
 */
export function refreshDps(s: TowerStats, d: DeliveryId, dist = halfway(s.range)) {
  if (d === 'cannon' && s.rate > SIEGE.fastest) { s.damage *= s.rate / SIEGE.fastest; s.rate = SIEGE.fastest; }
  const aimed = d === 'bolt' || d === 'arc' || d === 'summon' || d === 'harpoon'; // hits that land on somebody, not on the ground: only those crit tough ones more, and take a share of their health
  const crit = Math.max(0, Math.min(1, s.crit + (aimed || d === 'mine' || (d === 'cannon' && s.orbit) ? s.eliteCrit : 0))), critF = 1 + crit * (critOf(s) - 1);
  // what the paths feed on, at a steady stream, the foe `dist` away, and the ailments this tower lays itself
  const own = s.elements.filter((e) => e === 'fire' || e === 'frost' || e === 'poison').length + (RUNES.ruin ? 0 : Number(s.bleed > 0) + Number(s.curse > 0));
  const fed = (1 + (s.streak * STREAM * s.rate) / s.stack) * (1 + (s.far * dist) / s.stack) * (1 + (s.ail * own) / s.stack);
  const hit = s.damage * critF * fed;
  const shots = d === 'nova' ? 1 : s.projectiles, volley = s.projectiles - s.own, lone = d === 'summon' ? 1 + (volley - 1) * s.beside : volley, splash = d === 'harpoon' ? HARPOON.splash : CROWD.splash;
  let single: number, rampMax = 1, cold = 0;
  switch (d) {
    case 'beam': {
      const base = (hit * s.rate) / 10; // updateBeam: damage × rate / 10 per second
      // the pierce line also covers the target (+60%); a blast every 0.25s tick adds 25% × 4
      // only the hold itself builds up: the line and the blast stay as strong as a cold beam
      cold = base;
      const extra = (s.pierce > 0 ? BEAM_LINE : 0) + (s.aoe > 0 ? CROWD.splash * PACK.alone : 0);
      single = s.orbit ? base * HALO_BEAM * s.projectiles * 0.15 : base * (1 + extra);
      rampMax = s.orbit ? 1 : (1 + beamRampCap(s.accel) * (s.growing > 1 ? 1.5 : 1) + extra) / (1 + extra);
      break;
    }
    case 'nova': single = PACK.alone * hit * s.rate; break;
    case 'arc': single = hit * s.rate * (lone + twin() * s.duplicate) * ((s.beside < 1 && !RUNES.jolt ? 1 : TESLA.first) + (s.aoe > 0 ? ZAP_BLAST * PACK.alone : 0)); break;
    case 'summon': single = hit * s.rate * lone; break; // extra zaps / familiars all reach a lone foe
    case 'meteor': single = PACK.alone * hit * s.rate * lone; break; // extra meteors land close enough
    case 'mine': single = PACK.alone * hit * s.rate; break;
    case 'boulder': single = hit * s.rate * (1 + s.accel * 0.25) * s.projectiles * (s.returns ? 1 + HOMEWARD : 1); break; // it breaks on a lone tough one; the burst is mostly wasted
    case 'spring': single = hit * s.rate * (s.returns ? 1 + HOMEWARD : 1); break; // a lone one is on one plate at a time
    case 'wrecker': single = hit * s.rate * (1 + s.accel * 0.22) * (s.returns ? 1 + HOMEWARD : 1) * (1 + 0.4 * s.duplicate); break; // every pass of one ball meets it
    default: // bolt, cannon: one shot per volley meets a lone foe unless they home; boomerangs hit it twice
      single = (s.lobbed ? PACK.alone : s.aoe > 0 ? 1 - splash * (1 - PACK.alone) : 1) * hit * s.rate * (s.homing > 0 ? lone : 1) * (s.returns && !s.lobbed ? 1 + HOMEWARD : 1) * (1 + twin() * s.duplicate);
  }
  // what one hit gains on its way: familiars are full grown before they bite
  const grown = s.growing <= 1 ? 1 : d === 'summon' ? s.growing * 0.95 : d === 'bolt' ? Math.min(s.growing, 1 + (0.9 * dist) / s.speed) : d === 'nova' ? 1.6 : d === 'cannon' && s.orbit ? 1 + (s.growing - 1) * 0.9 : 1; // a shell on a ring flies long enough to grow up
  single *= grown;
  if (s.orbit && d !== 'beam') { const laps = s.lobbed ? Math.max(0, Math.min(1, 1.75 * Math.log(Math.max(1, dist / 2.3)) + Math.max(0, 6 - dist / 8) * 14 / dist + s.aoe / dist - 5.28)) /* the 6 s it flies may not take it round from beside the foe to the foe */ : Math.max(1, (6 * 14) / (2 * Math.PI * dist)), k = RUNES.wane ? WANE.keep : 1; single *= k < 1 ? (1 - Math.pow(k, laps)) / (1 - k) : laps; }
  // afflictions on a lone foe: Curse settles at its cap (or what the hit rate keeps up) and amplifies
  // everything; Bleed holds 10 stacks of 25% of a hit while hits land inside its 4s timer (rooted foe)
  const beam = d === 'beam'; // a beam lands four quarter-second hits a second
  // what one hit keeps on a lone foe, and hits per second
  const keeps = grown * (d === 'nova' || d === 'mine' || d === 'meteor' || s.lobbed ? PACK.alone : d === 'arc' ? (s.beside < 1 && !RUNES.jolt ? 1 : TESLA.first) : 1);
  const landed = beam ? 4 : hit > 0 ? single / (hit * keeps) : 0;
  const perHit = beam ? (hit * s.rate) / 40 : hit * keeps;
  if (RUNES.again && s.split > 0 && PIECES.has(d)) single *= 1 + TRIAL.again; // Fracture's pieces come back to a lone heavy one, but bring no element
  // stacks on the foe, averaged over the fight: every hit adds some and refreshes the lot, so they reach their cap unless the hits come too seldom
  const stacks = (most: number, each: number, time: number) => {
    if (landed * time < 1) return each * landed * time;
    const full = most / (each * landed); // seconds until the cap
    return most * (full < FIGHT[1] ? 1 - full / (2 * FIGHT[1]) : FIGHT[1] / (2 * full));
  };
  const curseF = s.curse > 0 ? 1 + AFFLICT.curseAmp * stacks(AFFLICT.curseMax, s.curse, AFFLICT.curseTime) : 1;
  // Catalyst: seconds from one burst to the next; each spends the burn and the bleed that are there
  const kinds = Number(s.elements.includes('fire')) + Number(s.elements.includes('poison')) + Number(s.bleed > 0);
  const bang = RUNES.catalyst && s.catalystEvery > 0 && kinds > 1 && landed > 0 ? Math.max(FUSE, s.catalystEvery / landed) : 0;
  const open = Math.min(AFFLICT.bleedMax, landed * bang); // the wounds a burst finds
  const wounds = s.bleed <= 0 ? 0 : bang > 0 ? open / 2 : stacks(AFFLICT.bleedMax, 1, AFFLICT.bleedTime);
  const bleedDps = s.bleed > 0 ? wounds * s.bleed * perHit : 0;
  const has = (e: ElementId) => s.elements.includes(e);
  const flat = s.damage * fed, lay = keeps * (s.aoe > 0 && aimed && s.stick <= 0 ? CROWD.splash : 1); // with a Detonator the blast brings the element, not the round
  let dots = bleedDps, venom = 0;
  if (has('fire') && !beam) { // the hottest hit burns on; the ground it lights goes out sooner with a slow or heavy weapon (embers)
    const F = FLAME[d] ?? 1, ground = Math.max(0, F - 1) * (s.embers / (d === 'cannon' ? SIEGE.embers : 1)), hot = 0.5 * flat;
    const burn = hot * lay * (Math.min(1, F) * s.heat + ground) * (1 + (critOf(s) - 1) * Math.min(1, crit * landed * FIGHT[1]));
    dots += burn * Math.min(1, 3 * landed);
    if (bang > 0) dots += (Math.max(0, 3 - 1 / landed) * burn * TRIAL.kind * kinds) / bang; // what is left of the burn of the hit before
    if (s.cataclysmEvery > 0) dots += Math.max(0, hot * CATACLYSM * PACK.alone * 3 * s.heat - burn) * Math.min(1, (3 * s.rate) / s.cataclysmEvery);
  }
  if (bang > 0) dots += (open * s.bleed * perHit * AFFLICT.bleedTime * TRIAL.kind * kinds) / bang;
  if (has('poison')) {
    const doses = lay / keeps * perHit * landed * (s.stick > 0 ? HARPOON.status : 1) + (s.lingering > 0 && !beam ? 0.46 * s.embers * flat * s.rate * s.lingering : 0); // damage that brings venom, per second
    venom = 0.22 * doses * (landed < 0.2 ? 5 : s.vortexEvery > 0 && s.rate < 0.4 ? Math.min(18, s.vortexEvery / 2 / s.rate) : (FIGHT[0] + FIGHT[1]) / 2) * rampMax; // it adds up while a hit lands every 5 seconds; the shot that is a vortex instead leaves a gap
  }
  if (s.lingering > 0 && !beam) dots += (has('arcane') ? 0.19 : has('gold') ? 0.11 : 0) * s.embers * flat * s.rate * s.lingering * (d === 'nova' ? 0.8 : d === 'meteor' ? lone : 1);
  if (s.vortexEvery > 0) dots += ((HOLE[d] ?? 0) * flat * s.rate) / s.vortexEvery;
  if (s.cataclysmEvery > 0) dots += (CATACLYSM * PACK.alone * flat * s.rate) / s.cataclysmEvery;
  // one tower's force has its limit (World.spread); Ramjet on trial: enemies cross the middle of the range more than its edge
  const ram = 1 + s.ram * (dist / s.range) ** 2, back = s.chain > 0 && keeps === PACK.alone * grown ? 1.22 : 1; // the arc from a blast may jump straight back to whom it struck
  const all = beam ? ((single + bleedDps) * rampMax + dots - bleedDps) * ram : (single * ram + dots) * back;
  const force = beam ? cold * (1 + beamRampCap(s.accel) * (s.growing > 1 ? 1.5 : 1)) : hit * s.rate * (d === 'nova' ? 1 : lone) * (d === 'summon' ? FAMILIAR.bites / 10 : 1);
  const thin = force > 0 ? thinned(d, (all + venom * (s.lone ? 1 : 0.5)) / force) : 1;
  single = (((all + venom) * thin) / rampMax + ((aimed || (d === 'cannon' && s.orbit)) && s.giantslayer > 0 ? CROWD.giantCap * single : 0)) * curseF;
  // crowd: extra foes each shot reaches through the parts this delivery actually uses
  const flies = d === 'bolt' || d === 'summon' || d === 'harpoon' || d === 'boulder';
  const along = (n: number) => (n > 0 && d !== 'summon' ? (s.keep * (1 - Math.pow(s.keep, n))) / (1 - s.keep) : n); // foes down the line, each struck softer
  const pierce = along((flies || d === 'beam' ? s.pierce : 0) + (s.rail > 0 ? 8 : 0)); // a rail line meets ~8 more foes in a crowd
  const bounce = along(flies ? s.bounce : 0);
  const chain = d === 'nova' ? s.chain * 0.15 : s.chain;
  const split = d === 'arc' ? 0 : s.split;
  const aoe = d === 'arc' ? s.aoe * ZAP_BLAST : flies || d === 'beam' ? s.aoe * splash : s.aoe;
  const pl = s.payload;
  const payloadHits = pl ? (1 + pl.pierce * 0.4 + pl.bounce * 0.3 + pl.chain * 0.3 + pl.aoe * 0.3) * pl.damageMul : 1;
  const spread = (1 + pierce * 0.6 + bounce * 0.5 + chain * 0.5) * (split ? 1 + 1.5 * s.splitDepth * 0.5 * payloadHits : 1) * (aoe ? 1 + aoe * 0.6 : 1);
  const perSec = d === 'beam' ? (hit * s.rate) / 10 : hit * s.rate;
  const twins = d === 'bolt' || d === 'cannon' || d === 'arc' || d === 'harpoon' ? 1 + twin() * s.duplicate : 1;
  s.dpsSingle = single;
  s.dps = d === 'harpoon' ? single : Math.max(single, (perSec * shots * spread * twins * (d === 'boulder' || d === 'spring' || d === 'wrecker' ? 3 : 1) + dots + venom) * curseF); // a stone meets a road full of them
  s.rampMax = rampMax;
  const paths = shown(s.path); s.dpsSingle *= paths; s.dps *= paths;
}

/** One-line flavour summary like the forge preview: "Fires gravity beam magic that gains speed…" */
export function describeRecipe(r: Recipe): string {
  const d = DELIVERIES[r.delivery].name.toLowerCase();
  const e = r.element + (r.element2 ? `+${r.element2}` : '');
  const mods = r.mods.length ? r.mods.map((m) => MODS[m].name.toLowerCase()).join(', ') : 'no modifiers';
  const trig = r.when === 'none' ? '' : ` Bonus effect: ${TRIGGER_WHAT[r.what].name} ${TRIGGER_WHEN[r.when].name.toLowerCase()}.`;
  return `A ${e} ${d} with ${mods}.${trig}`;
}
