// The Arcane Forge's plain-English layer: per-part one-liners, a keyword glossary, net tower stats,
// a generated sentence, a resolution flow and combo/warning callouts.
// Pure (no DOM). Every number comes from `compileRecipe` (the sim's own compiler) or the part tables,
// so the text cannot drift from what the tower does. Which modifiers a delivery ignores is read
// from src/sim/world.ts (updateTowers, updateBeam, impact, nova, updatePending); tests/forge-explain.test.ts
// checks those claims against the live sim.
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, toAim, autoAim,
  type TargetMode, type Recipe, type ModId, type ElementId, type DeliveryId, type TriggerWhen, type TriggerWhat,
} from '../sim/components';
import { ROLL } from '../sim/boulder';
import { PLATE, reachOf } from '../sim/spring';
import { WRECK, wideOf } from '../sim/wrecker';
import { INERT } from '../sim/inert';
import { CROWD, HOMEWARD, PIECES, railKeep, compileRecipe, recipeCost, payloadIndices, AFFLICT, SPIN, SPIN_AVG, SIEGE, TRIAL, twin, type TowerStats } from '../sim/recipe';
import { RUNES, WANE, FUSE } from '../sim/components';

/** what a Resonance Crystal adds to its neighbours' damage, in percent */
const tuned = () => Math.round((RUNES.resonance ? TRIAL.tuned : 0.2) * 100);
import { VERB } from '../sim/surface';
import { EVOLUTIONS, evolutionOf } from '../game/run';
import { lensOf, lensLine, LENS_INERT, FOCUS, ATTUNED, FAN_SHARE, MAX_LENSES, RICH, FRESH } from '../sim/refraction';

export type Compile = (r: Recipe) => TowerStats;
const plain: Compile = (r) => compileRecipe(r);

// ------------------------------------------------------------------------------------- glossary
export interface Keyword { name: string; text: string }
/** keyword chips: hover shows the definition (Slay the Spire-style glossary) */
export const KEYWORDS: Record<string, Keyword> = {
  burn:      { name: 'Burn',      text: `The hit sets the enemy and the ground alight. Enemies stop at a line of flames for up to ${VERB.nerve}s (less when a crowd pushes from behind). Any caught when fresh ground catches fire run back. Each enemy that dies in the flames makes them hotter.` },
  chill:     { name: 'Chill',     text: 'Slows the enemy and turns the ground to ice: enemies slide wide on bends and knockback throws them three times as far. 5 Chills Freeze the enemy.' },
  freeze:    { name: 'Frozen',    text: `Frozen for ${VERB.statueTime}s as a statue that blocks the road. Damage dealt to it is stored in the ice and lands when it thaws. Ogres and juggernauts only freeze for 0.8s, bosses never.` },
  shatter:   { name: 'Shatter',   text: `Knockback, a blast or gravity breaks a statue: it dies and bursts for ${Math.round(VERB.shatterShare * 100)}% of its full health plus all the damage stored in its ice.` },
  stun:      { name: 'Stun',      text: 'Stops the enemy for an instant (0.1s). Heavy enemies barely notice.' },
  venom:     { name: 'Poison',     text: `Damage every second that lasts until the enemy dies and grows to ${VERB.incubateMax}× as it marches. Enemies standing together infect each other. The undead take 80% less; ogres, juggernauts and bosses shake it off in 5s.` },
  pull:      { name: 'Throw',     text: 'Throws enemies back up the road, or into the chasm beside it. Enemies it throws hurt whatever they land on. Ogres, juggernauts and bosses do not move.' },
  crit:      { name: 'Critical hit',      text: 'A critical hit deals extra damage (×2, or ×3 with Arcane). Base chance 8%.' },
  gold:      { name: 'Coins',     text: `The first gold hit shakes coins out of an enemy, and gold kills drop the rest. Living enemies leave the road to loot them, and take 30% more damage while they pick them up. Kill a looter to get half back. What nobody takes in ${VERB.pileLife}s is yours. Damage also grows +1% for every 25 gold you hold.` },
  pierce:    { name: 'Pierce',    text: 'The shot passes through this many enemies before it stops.' },
  bounce:    { name: 'Bounce',    text: 'After a hit, the shot flies on to the nearest other enemy.' },
  chain:     { name: 'Chain',     text: 'Each hit arcs to more nearby enemies for 60% damage (less each jump).' },
  split:     { name: 'Split',     text: `On impact the shot breaks into smaller copies with ${Math.round(CROWD.fragment * 100)}% damage each.` },
  payload:   { name: 'Copies only',   text: 'Runes placed after the first Fracture only power the copies, at +25%.' },
  area:      { name: 'Area',      text: 'Damage lands in a radius, hitting every enemy inside.' },
  field:     { name: 'Ground',     text: 'Impacts leave burning, icy, poisoned or charged ground for a few seconds.' },
  knockback: { name: 'Knockback', text: 'Knocks enemies back along the road. Heavy enemies resist. A Siege Orb throws them into the air: the lighter, the higher.' },
  homing:    { name: 'Homing',    text: 'Shots curve onto the enemy the tower picked, then onto the nearest one left.' },
  harpoon:   { name: 'Harpooned', text: 'A harpoon sticks in it: half of its armour is open to every tower, and the blow stops it for a moment.' },
  ramp:      { name: 'Ramp',      text: 'Damage builds the longer it stays on the same enemy, up to ×4. It starts again with the next one, but stays hot if the next heavy enemy is near. Damage per second is shown as start → full.' },
  twin:      { name: 'Twin',      text: 'Sometimes fires a second, identical shot.' },
  blackhole: { name: 'Black hole', text: 'Pulls enemies together, then throws them.' },
  bonus:     { name: 'Bonus effect', text: 'Something extra the trigger fires for free. Bonus effects can set off more of them, up to 3 in a row.' },
  aura:      { name: 'Aura',      text: 'Makes other towers near this one stronger.' },
  refract:   { name: 'Bend',   text: `A shot sent through a Prism takes its element (keeping its old one as a second element), gains +${Math.round(FOCUS * 100)}% damage (+${Math.round(ATTUNED * 100)}% if the elements match) and the Prism's runes, then flies on to the Prism's target.` },
  route:     { name: 'Route',     text: `Click Route on a Gatling, Siege Orb, Tesla or Focus Lens, then click a Prism in its range. A Prism can route into another Prism, up to ${MAX_LENSES} deep. With no target at the end of the route, the tower fires directly.` },
  fan:       { name: 'Split copies',       text: `A Prism with Fracture or Volley splits each bent shot into copies (${Math.round(FAN_SHARE * 100)}% damage each) aimed at different enemies.` },
  steam:     { name: 'Steam',     text: `Fire on ice, or frost on fire, makes ${VERB.fogTime}s of fog. Enemies inside are wet and slowed, but towers more than ${VERB.fogSight}m away cannot see them.` },
  gauss:     { name: 'Gauss',     text: 'Lightning on an airborne enemy slams it down for +80% bonus damage.' },
  flashfire: { name: 'Flashfire', text: 'Fire on poisoned ground burns green and races along the road. The stronger the poison, the more damage it does.' },
  livewire:  { name: 'Live Wire', text: `Lightning on a wet or chilled enemy loses no damage and jumps ${VERB.wireHop}m instead of ${VERB.hop}m.` },
  grounding: { name: 'Grounding', text: `Gravity drags a flyer down to walk for ${VERB.groundTime}s, where burning, icy and poisoned ground can reach it. Over the chasm it falls to its death.` },
  jolt:      { name: 'Jolt',      text: `When a lightning chain passes within ${VERB.joltR}m of another tower, that tower works twice as fast for ${VERB.joltBank}s. Each tower once a second.` },
  rewind:    { name: 'Rewind',    text: `The ${VERB.rewindEvery}th arcane hit sends an enemy back to where it stood ${VERB.rewindSec}s ago. It keeps its wounds. Once per enemy.` },
  furious:   { name: 'Furious',   text: `An enemy held up for ${VERB.delayMax}s within ${VERB.delayWindow}s turns Furious for ${VERB.furyTime}s: nothing can stop or push it.` },
  bleed:     { name: 'Bleed',     text: `Each hit adds a stack (max ${AFFLICT.bleedMax}). Every stack deals ${Math.round(AFFLICT.bleed * 100)}% of the hit per second, ${AFFLICT.bleedMoving}× while the enemy walks. Lasts ${AFFLICT.bleedTime}s; every hit refreshes it.` },
  curse:     { name: 'Curse',     text: `Each stack (max ${AFFLICT.curseMax}) makes the enemy take +${Math.round(AFFLICT.curseAmp * 100)}% damage from every tower, spell and status. Lasts ${AFFLICT.curseTime}s; every hit refreshes it.` },
  detonate:  { name: 'Detonate',  text: RUNES.catalyst ? 'An enemy with at least two of burn, poison and bleed takes all that is left of them at once: ×1.5 for two, ×2.25 for three' + ` (+${Math.round(AFFLICT.catalystCurse * 100)}% per Curse stack), and half of it on everything within ${AFFLICT.catalystR}m. That uses up burn, bleed and curse. Poison stays, but bursts only once every 5s.` : `All the burn, poison and bleed an enemy has left lands at once ×${AFFLICT.catalystMul} (+${Math.round(AFFLICT.catalystCurse * 100)}% per Curse stack), and half of it on everything within ${AFFLICT.catalystR}m. That uses up burn, bleed and curse. Poison stays, but bursts only once every 5s.` },
  armor:     { name: 'Armour pierce', text: 'Ignores an enemy\'s armour, or half of it.' },
  elite:     { name: 'Elite',     text: 'Champions, juggernauts and bosses.' },
  spin:      { name: 'Spin-up',   text: `Fire rate winds from ×${SPIN.min} to ×${SPIN.max} over ${1 / SPIN.up}s of firing (×${SPIN_AVG.toFixed(1)} on average, which is the number shown). Every hit chips armour off for good, down to half. ${SPIN.heatTime}s at full spin overheats, and it stops for ${SPIN.vent}s to cool.` },
  rail:      { name: 'Rail',      text: `An instant line to full range: every enemy on it is hit, nearest first, and each one keeps ${Math.round(railKeep() * 100)}% of the damage for the next.` },
  target:    { name: 'Targeting', text: 'Whom the tower shoots first. Click the tower and press T, or choose Aim under More.' },
};

// ------------------------------------------------------------------------------------- what each delivery ignores
/** Triggers that never fire on a delivery (none today: zaps and meteors roll On Hit / On Crit too). */
const INERT_WHEN: Partial<Record<TriggerWhen, Partial<Record<DeliveryId, string>>>> = {};

export function inertReason(r: Recipe, m: ModId, s: TowerStats = plain(r)): string | null {
  if (r.delivery === 'prism') return LENS_INERT[m] ?? null;
  const why = INERT[m]?.[r.delivery];
  void s;
  return why ?? null;
}
export function whenInertReason(r: Recipe): string | null {
  if (r.delivery === 'prism' && r.when !== 'none') return 'a Prism fires no shot of its own (the tower that feeds it keeps its trigger)';
  return INERT_WHEN[r.when]?.[r.delivery] ?? null;
}

// ------------------------------------------------------------------------------------- per-part one-liners
export interface PartLine { line: string; /** shorter, for a reward card, when the line would fill it */ card?: string; kws: string[]; num?: string }
const BASE: Recipe = { delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' };
const pct0 = (x: number) => `${Math.round(x * 100)}%`;
const pct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
const n1 = (x: number) => (Math.round(x * 10) / 10).toString();
/** a fire rate in words: a slow gun is easier to grasp by the wait between its shots */
export const rateText = (rate: number) => (rate > 0 && rate < 1 ? `every ${n1(1 / rate)}s` : `${rate.toFixed(rate < 10 ? 1 : 0)}/s`);

/** one element in plain words: what it does, where on the road to build it, and what it cannot do */
export interface ElementGuide { verb: string; does: string; spot: string; weak: string; kws: string[] }
export const ELEMENT_GUIDE: Record<ElementId, ElementGuide> = {
  fire: { verb: 'Ignite', does: 'Sets the ground alight: enemies stop at the flames or run back from them', spot: 'Aim it at a stretch of road your other towers already cover, so enemies stop under fire.', weak: 'Flyers pass over it. Undead and heavy enemies walk through it. Bridges have nothing to burn.', kws: ['burn'] },
  frost: { verb: 'Freeze', does: 'Ices the road and freezes enemies into statues that block it', spot: 'Build it at a bend or a chasm edge, beside a tower with blasts or knockback.', weak: 'Statues need a blast, knockback or gravity to break. Flyers never touch the ice.', kws: ['chill', 'freeze', 'shatter'] },
  lightning: { verb: 'Conduct', does: 'Chains further in crowds, ignores armour and speeds up towers it passes', spot: 'Build it between the road and your other towers.', weak: 'A thin line of enemies: it jumps only 5m.', kws: ['chain', 'jolt', 'stun'] },
  poison: { verb: 'Poison', does: 'Spreads from enemy to enemy and grows while they live', spot: 'Build it far up the road, near where enemies appear, so the poison has time to grow.', weak: 'The undead take 80% less. Ogres, juggernauts and bosses shake it off.', kws: ['venom'] },
  gravity: { verb: 'Throw', does: 'Throws enemies back up the road, into the chasm and out of the air', spot: 'Build it beside a bridge or a chasm edge.', weak: 'Ogres, juggernauts and bosses do not move.', kws: ['pull', 'knockback'] },
  arcane: { verb: 'Rewind', does: 'Sends each enemy back 4s once; critical hits deal ×3 damage', spot: 'Build it near the gate, so enemies walk past your towers a second time.', weak: 'Slow at clearing big crowds.', kws: ['rewind', 'crit'] },
  gold: { verb: 'Tempt', does: 'Shakes coins out of enemies that lure others off the road', spot: 'Build one beside a strong gun, well before the gate: it pays for your other towers and gathers enemies for them.', weak: 'It stops little by itself, and nothing at the gate. Undead and heavy enemies ignore coins. Looters who get through rob your vault.', kws: ['gold'] },
};
/** the five reactions, in the order the Codex lists them (texts in KEYWORDS) */
export const REACTIONS: { kw: string; els: [ElementId, ElementId]; how: string }[] = [
  { kw: 'steam', els: ['fire', 'frost'], how: 'Fire + ice' },
  { kw: 'flashfire', els: ['fire', 'poison'], how: 'Fire + poisoned ground' },
  { kw: 'shatter', els: ['frost', 'gravity'], how: 'Frost + any knockback' },
  { kw: 'livewire', els: ['lightning', 'frost'], how: 'Lightning + wet or chilled enemies' },
  { kw: 'grounding', els: ['gravity', 'fire'], how: 'Gravity + flyers' },
];
const ELEMENT_LINE = Object.fromEntries(Object.entries(ELEMENT_GUIDE).map(([e, x]) => [e, { line: x.does, kws: x.kws }])) as Record<ElementId, PartLine>;
const DELIVERY_LINE: Record<DeliveryId, PartLine> = {
  bolt:   { line: 'Sprays small rounds that each run through 3 enemies; armour stops most of it', kws: [] },
  cannon: { line: 'One heavy orb every 3s that throws a crowd into the air; half as strong on an enemy alone', kws: ['area', 'knockback'] },
  beam:   { line: 'Holds a beam on one enemy; damage ramps up and starts again with the next', kws: ['ramp'] },
  arc:    { line: 'Zaps an enemy and chains to 4 more, harder with every jump', kws: ['chain'] },
  nova:   { line: 'Pulses damage in a ring around itself; half as strong on an enemy alone', kws: ['area'] },
  mine:   { line: 'Drops mines on the road that blow up; half as strong on an enemy alone', kws: ['area'] },
  summon: { line: 'Sends out familiars that hunt the horde', kws: ['pierce'] },
  meteor: { line: 'Drops a meteor on the biggest crowd; half as strong on an enemy alone', kws: ['area'] },
  harpoon:{ line: 'Strikes the toughest enemy with one huge blow, stops it and opens its armour', kws: ['armor', 'harpoon'] },
  boulder:{ line: 'Sends a huge boulder down the road that hits every enemy in its way and breaks on a heavy enemy', kws: ['area', 'knockback'] },
  wrecker: { line: 'Swings an iron ball over the road along the line you choose; whoever it throws also hits others where they land', kws: ['area', 'knockback'] },
  spring: { line: 'Lays a plate on the road that throws whoever stands on it high and far, the way you turn it; ogres only hop', kws: ['area', 'knockback'] },
  prism:  { line: 'Never fires: bends the shots of towers routed into it', kws: ['refract', 'route'] },
};
const WHEN_LINE: Record<TriggerWhen, PartLine> = {
  none:    { line: 'No bonus effect', kws: [] },
  hit:     { line: `${Math.round(TRIGGER_WHEN.hit.chance * 100)}% of hits fire the bonus effect`, kws: ['bonus'] },
  kill:    { line: 'Every kill fires the bonus effect', kws: ['bonus'] },
  crit:    { line: 'Every critical hit fires the bonus effect', kws: ['bonus', 'crit'] },
  timer:   { line: `Fires the bonus effect every ${TRIGGER_WHEN.timer.cd}s at the biggest crowd`, kws: ['bonus'] },
  shatter: { line: 'Each frozen enemy it kills fires the bonus effect', kws: ['bonus', 'freeze', 'shatter'] },
};
const WHAT_LINE: Record<TriggerWhat, PartLine> = {
  recast:      { line: "Fires this tower's own shot again from there", kws: [] },
  nova:        { line: 'A 4m blast of the tower\'s element', kws: ['area'] },
  singularity: { line: 'Opens a black hole for 2.5s', kws: ['blackhole'] },
  meteor:      { line: 'Drops a meteor (×2 damage) after 0.6s', kws: ['area'] },
  chain:       { line: 'Lightning arcs through 5 enemies', kws: ['chain'] },
  shards:      { line: 'Bursts a ring of 8 shards outward', kws: [] },
};

/** What a modifier does inside a Prism Lens (src/sim/refraction.ts applyLens), measured from lensOf. */
function lensModLine(m: ModId): PartLine {
  const why = LENS_INERT[m];
  if (why) return { line: `Does nothing in a Prism: ${why}`, kws: [] };
  const L = lensOf({ ...BASE, delivery: 'prism', mods: [m] });
  switch (m) {
    case 'split': return { line: `Fans each bent shot into ${L.fan} (${Math.round(FAN_SHARE * 100)}% each) at different enemies`, kws: ['fan'], num: `×${L.fan}` };
    case 'multishot': return { line: `Fans each bent shot into ${L.fan} (${Math.round(FAN_SHARE * 100)}% each)`, kws: ['fan'], num: `×${L.fan}` };
    case 'overcharge': case 'giant': return { line: `Bent shots deal ${pct(L.damageMul - 1)}${m === 'giant' ? ', grow ×2 and knock enemies back' : ''}`, kws: m === 'giant' ? ['knockback'] : [], num: pct(L.damageMul - 1) };
    case 'rapid': return { line: `Bent shots fly ${pct(L.speedMul - 1)} faster`, kws: [] };
    case 'explosive': return { line: 'Bent shots explode (3m, or bigger blasts)', kws: ['area'], num: '3m' };
    case 'pierce': return { line: `Bent shots pierce ${L.pierce} more enemies`, kws: ['pierce'], num: `+${L.pierce}` };
    case 'bounce': return { line: `Bent shots bounce ${L.bounce} more times`, kws: ['bounce'], num: `+${L.bounce}` };
    case 'chain': return { line: `Bent hits arc to ${L.chain} more enemies`, kws: ['chain'], num: `+${L.chain}` };
    case 'homing': return { line: 'Bent shots curve into enemies', kws: ['homing'] };
    case 'lingering': return { line: `Bent impacts leave ${L.lingering}s of ground`, kws: ['field'], num: `${L.lingering}s` };
    case 'accelerate': return { line: 'Bent shots speed up and hit harder (lobbed shells just land harder)', kws: [] };
    case 'growing': return { line: `Bent shots grow up to ×${L.growing}`, kws: [], num: `×${L.growing}` };
    case 'serrated': return { line: `Bent hits bleed: ${Math.round(L.bleed * 100)}% of the hit a second, stacking`, kws: ['bleed'] };
    case 'hex': return { line: `Bent hits lay ${L.curse} curse: +${Math.round(AFFLICT.curseAmp * 100)}% damage taken each`, kws: ['curse'] };
    case 'catalyst': return { line: `Every ${L.catalyst}th bent hit detonates ${RUNES.catalyst ? 'an enemy with two of burn, poison and bleed' : 'its burns, poison and bleeds'}`, kws: ['detonate'] };
    case 'duplicate': return { line: `${Math.round(L.twin * 100)}% of bent shots gain a full-strength twin`, kws: ['twin'] };
    case 'resonator': return { line: `Towers within 14m: +${tuned()}% damage, +10% fire rate (bent shots: +${tuned()}% damage)`, kws: ['aura'] };
    default: return { line: MODS[m].blurb, kws: [] };
  }
}

/** One-liner for a modifier, numbers measured by compiling a probe recipe with and without it. */
function modLine(m: ModId, d: DeliveryId): PartLine {
  if (d === 'prism') return lensModLine(m);
  const r0 = { ...BASE, delivery: d }, r1 = { ...r0, mods: [m] };
  const a = plain(r0), b = plain(r1);
  // a Harpoon Gun is for one tough enemy: a rune that spreads its harpoon spreads the opening in the armour, hardly any damage
  const open = d === 'harpoon' ? { split: `the ${b.split} nearest enemies`, multishot: `${b.projectiles - a.projectiles} more tough enemies`, pierce: `${b.pierce - a.pierce} more enemies behind it`, chain: `${b.chain - a.chain} more enemies`, explosive: `everyone within ${n1(b.aoe)}m` }[m as string] : undefined;
  // a boulder is one heavy thing on a road: most runes mean something else to it than to a shot
  const roll = d === 'boulder' ? { split: `Breaks after ${ROLL.crack} hits, or on a heavy enemy, into ${b.split} smaller boulders that roll on (${pct0(ROLL.piece)} damage each)`, homing: 'Rolls at enemies from side to side, and round those too heavy to throw; +10% damage',
    return: `Where it stops or breaks it turns round and rolls home, for ${pct0(HOMEWARD)} damage`, bounce: `Leaps every ${ROLL.skip}m and lands for ${pct0(ROLL.land * Math.ceil(b.bounce / 3))} damage all around; also bounces off a heavy enemy`, accelerate: 'Gathers speed all the way; a faster boulder hits harder',
    pierce: `Heavier: enemies slow it ${pct0(1 - 1 / 1.75)} less; ignores ${CROWD.lancePierce * 100}% of armour`, explosive: `Explodes every ${ROLL.every}m on its way (${n1(b.aoe)}m area)`, lingering: `Leaves ${b.lingering}s of elemental ground every ${ROLL.every}m`,
    giant: `A bigger boulder: ${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} fire rate, and it rolls on over one enemy too heavy to throw`, multishot: `Lets ${b.projectiles} boulders go, one after another`, growing: `Grows up to ×${b.growing} size and damage as it rolls`, vortex: `Every ${b.vortexEvery / 2 === 2 ? '2nd' : `${Math.max(1, Math.round(b.vortexEvery / 2))}th`} boulder opens a black hole in the thick of the crowd` }[m as string] : undefined;
  // a plate throws bodies, and the bodies do the work
  const toss = d === 'spring' ? { split: `Every fall sends ${b.split} splinters into enemies within ${PLATE.chips}m (${pct0(PLATE.chip)} damage each)`, homing: `Throws up to ${PLATE.seek}m off its way to land them on other enemies; +10% damage`,
    return: `Strikes a second time after ${n1(PLATE.again)}s, at ${pct0(HOMEWARD)} of its force, whoever has stepped on it since`, bounce: 'Whoever it throws bounces on once more, and falls on the next ones', accelerate: `Throws ${pct(reachOf(b) / reachOf(a) - 1)} further, and falls deal ${pct(PLATE.ramHit * b.accel)} damage`,
    pierce: `Everybody it throws falls on ${b.pierce - a.pierce} more enemies; ignores ${CROWD.lancePierce * 100}% of armour`, explosive: `Every fall explodes (${n1(b.aoe)}m area)`, lingering: `Where they fall it leaves ${b.lingering}s of elemental ground`,
    giant: `A bigger plate that lifts twice the weight: ${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} fire rate`, multishot: `Lays ${b.projectiles} plates in a row; each lifts ${pct0(1 - PLATE.small)} less and deals ${pct(b.damage / a.damage - 1)} damage`, growing: `Winds tighter with every second between two throws: up to ×${b.growing} damage, and it lifts more`,
    vortex: `Every ${b.vortexEvery}th throw leaves a black hole where they fall`, duplicate: '25% chance that it is loaded again at once', longshot: `Throws ${pct(reachOf(b) / reachOf(a) - 1)} further: ×${n1(b.damage / a.damage)} damage, ${pct(b.rate / a.rate - 1)} rate; ignores armour and finishes the wounded`, spinup: `Every pass that strikes somebody makes the next ${pct0(WRECK.wound)} faster, up to ×${n1(1 + WRECK.wound * WRECK.turns)}; a pass that strikes nobody ends it. ${pct(b.damage / a.damage - 1)} damage, chips away up to half of armour` }[m as string] : undefined;
  const ball = d === 'wrecker' ? { split: `The first ${WRECK.chipped} enemies struck in a pass send ${b.split} splinters each into others within ${WRECK.chips}m (${pct0(WRECK.chip)} damage)`, homing: `The boom turns up to ${n1(WRECK.seek)}m along the road, to where most enemies are`,
    return: `Every second pass hits for ${pct(2 * HOMEWARD)} damage`, bounce: `Springs back from an ogre or heavier with ${pct0(WRECK.spring)} of its speed, and hits it for ${pct(WRECK.kick)} damage`, accelerate: `Swings ${pct(wideOf(b) / wideOf(a) - 1)} wider and faster at the bottom; a faster ball hits harder`,
    pierce: `Enemies slow it ${pct0(1 - 1 / (1 + WRECK.lance * (b.pierce - a.pierce)))} less; ignores ${CROWD.lancePierce * 100}% of armour`, explosive: `The first ${WRECK.blasts} blows of a pass explode for ${pct0(WRECK.blast)} (${n1(b.aoe)}m area)`, lingering: `Leaves ${b.lingering}s of elemental ground where it strikes first`,
    orbit: 'Goes round in a circle instead of to and fro, and strikes everybody in it once a second', giant: `A bigger ball, twice as heavy: ${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} swinging speed`, multishot: `Hangs ${b.projectiles} balls side by side, each ${pct0(1 - WRECK.small)} lighter; each deals ${pct(b.damage / a.damage - 1)} damage`,
    growing: `Grows with every pass: up to ×${b.growing} damage; a blow against an ogre or heavier takes half of that away`, vortex: `Every ${b.vortexEvery}th pass that strikes somebody leaves a black hole`, duplicate: `${pct0(WRECK.twice)} of blows count twice`, longshot: `A longer chain and boom: ×${n1(b.damage / a.damage)} damage, ${pct(b.rate / a.rate - 1)} swinging speed; ignores armour and finishes the wounded`, spinup: `Every pass that strikes somebody makes the next ${pct0(WRECK.wound)} faster, up to ×${n1(1 + WRECK.wound * WRECK.turns)}; a pass that strikes nobody ends it. ${pct(b.damage / a.damage - 1)} damage, chips away up to half of armour` }[m as string] : undefined;
  const own = roll ?? toss ?? ball;
  if (own) return { line: own, kws: [] };
  if (open) return { line: `Also opens the armour of ${open}; they take little damage`, kws: ['harpoon'] };
  switch (m) {
    case 'split':      return { line: `Breaks into ${b.split} copies on impact (${CROWD.fragment * 100}% damage)${RUNES.again && PIECES.has(d) ? `; a heavy enemy alone takes +${Math.round(TRIAL.again * 100)}%` : ''}`, kws: ['split', 'payload'], num: `×${b.split}` };
    case 'multishot':  return { line: d === 'beam' ? `Forks the beam to +${b.projectiles - a.projectiles} more enemies` : d === 'arc' ? `Zaps +${b.projectiles - a.projectiles} extra enemies at once${b.own > a.own ? `; each zap hits ${pct(b.damage / a.damage - 1)}` : ''}`  : `Fires +${b.projectiles - a.projectiles} extra shots${b.own > a.own ? ', each at a different enemy' : ' in a fan'}; each shot hits ${pct(b.damage / a.damage - 1)}`, kws: [], num: `+${b.projectiles - a.projectiles}` };
    case 'pierce':     if (d === 'summon') return { line: `Familiars bite ${b.pierce - a.pierce} more enemies before they fade, and ignore ${CROWD.lancePierce * 100}% of armour`, kws: [], num: `+${b.pierce - a.pierce}` };
      return { line: `Passes through ${b.pierce - a.pierce} more enemies, keeping ${Math.round(b.keep * 100)}% of its damage after each; ignores ${CROWD.lancePierce * 100}% of armour`, kws: ['pierce'], num: `+${b.pierce - a.pierce}` };
    case 'bounce':     if (d === 'summon') return { line: `Familiars bite ${b.bounce - a.bounce} more enemies before they fade`, kws: [], num: `+${b.bounce - a.bounce}` };
      return { line: `Ricochets to ${b.bounce - a.bounce} more enemies, keeping ${Math.round(b.keep * 100)}% of its damage after each`, kws: ['bounce'], num: `+${b.bounce - a.bounce}` };
    case 'chain':      return { line: `Each hit arcs to ${b.chain - a.chain} more enemies`, kws: ['chain'], num: `+${b.chain - a.chain}` };
    case 'return':     return { line: `Shots fly back and hit everything again for ${Math.round(HOMEWARD * 100)}% damage`, kws: [] };
    case 'orbit':      return { line: d === 'beam' ? (RUNES.halo ? 'A ring of light burns the three nearest enemies within 8m' : 'The beam sweeps round like a lighthouse') : `Shots circle the tower for 6s, out where its target is${RUNES.wane ? `; hitting the same enemy again, a shot does ${Math.round(100 - WANE.keep * 100)}% less, down to ${Math.round(WANE.least * 100)}%` : ''}`, kws: [] };
    case 'accelerate': return { line: RUNES.ramjet && d !== 'boulder' ? 'Hits land harder the further from the tower' : d === 'beam' ? 'The beam ramps up 3× faster, to ×7' : d === 'cannon' ? 'Orbs land harder the longer they fly' : 'Shots speed up; faster shots hit harder', kws: d === 'beam' && !RUNES.ramjet ? ['ramp'] : [] };
    case 'homing':     return { line: 'Shots hunt the tower\'s chosen enemy, then the nearest left; +' + (RUNES.seek ? 35 : 10) + '% damage', kws: ['homing'] };
    case 'explosive':  return { line: a.aoe ? `Bigger blasts: area ${n1(a.aoe)}→${n1(b.aoe)}m` : `Every hit explodes (${n1(b.aoe)}m area)`, kws: ['area'], num: `${n1(b.aoe)}m` };
    case 'growing':    return { line: `Shots grow up to ×${b.growing} size and damage`, kws: [], num: `×${b.growing}` };
    case 'overcharge': return { line: `${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} fire rate`, kws: [], num: pct(b.damage / a.damage - 1) };
    case 'rapid':      return { line: `${pct(b.rate / a.rate - 1)} fire rate, ${pct(b.damage / a.damage - 1)} damage${d === 'cannon' ? `; never faster than one orb in ${n1(1 / SIEGE.fastest)}s, the rest goes into the damage` : ''}`, kws: [], num: pct(b.rate / a.rate - 1) };
    case 'giant':      return { line: `Huge shots: ${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} fire rate, knocks enemies back`, kws: ['knockback'], num: pct(b.damage / a.damage - 1) };
    case 'lingering':  return { line: `Impacts leave ${b.lingering}s of elemental ground`, kws: ['field'], num: `${b.lingering}s` };
    case 'duplicate':  return { line: d === 'summon' ? `Familiars split in two ${RUNES.mitosis && !RUNES.litter ? 'after two hits' : 'when they kill'}` : `${Math.round(twin() * 100)}% chance to fire a twin shot`, kws: ['twin'] };
    case 'shatter':    return { line: 'Its kills burst into 6 shards (30% of full health)', kws: ['shatter'] };
    case 'resonator':  return { line: `Towers within 14m: +${tuned()}% damage, +10% fire rate${RUNES.resonance ? '' : '. This one −25%'}`, kws: ['aura'] };
    case 'vortex':     return { line: `Every ${b.vortexEvery}th shot is a black hole`, kws: ['blackhole'] };
    case 'longshot':   return { card: `Sniper: ×${n1(b.damage / a.damage)} damage, ${pct(b.range / a.range - 1)} range, ${pct(b.rate / a.rate - 1)} rate; ignores armour and finishes the wounded${b.beside < 1 ? '. Only one enemy takes the full shot' : ''}`,
      line: `Sniper: ×${n1(b.damage / a.damage)} damage, ${pct(b.range / a.range - 1)} range, ${pct(b.rate / a.rate - 1)} rate; ignores armour, takes ${Math.round(b.giantslayer * 100)}% of the full health of every enemy it runs through (2% on bosses; at most ${Math.round(CROWD.giantCap * 100)}% of its own damage again), +${Math.round(b.eliteCrit * 100)}% critical hit on elites, ×2 on enemies below a third of their health${b.beside < 1 ? `; its blasts and jumps deal ${Math.round(b.beside * 100)}% to all enemies but one` : ''}`, kws: ['armor', 'elite', 'crit'], num: `×${n1(b.damage / a.damage)}` };
    case 'rail':       return { line: `Bolts become instant rails through every enemy in line, keeping ${Math.round(b.keep * 100)}% of their damage after each; ${pct(b.damage / a.damage - 1)} damage, ignores ${Math.round(b.armorPierce * 100)}% of armour`, kws: ['rail'] };
    case 'spinup':     return { line: `Machine gun: winds up to ×${n1(b.rate / a.rate)} fire rate on average, ${pct(b.damage / a.damage - 1)} damage, chips away up to half of armour, sprays the crowd`, kws: ['spin'], num: `×${n1(b.rate / a.rate)}` };
    case 'serrated':   return { line: 'Hits make enemies Bleed, faster while they walk', kws: ['bleed'] };
    case 'hex':        return { line: `Hits Curse: +${Math.round(100 * AFFLICT.curseAmp)}% damage taken per stack, up to +${Math.round(100 * AFFLICT.curseAmp * AFFLICT.curseMax)}%`, kws: ['curse'] };
    case 'catalyst':   return { line: `Every ${b.catalystEvery}th hit detonates ${RUNES.catalyst ? `an enemy with two of burn, poison and bleed, once every ${FUSE}s at most` : "the enemy's burn, poison and bleed at once"}`, kws: ['detonate'] };
  }
}

/** one-liner for any rune key such as 'mod:split'; `d` = the delivery it would join */
export function partLine(cat: string, id: string, d: DeliveryId = 'bolt'): PartLine {
  if (cat === 'delivery') return DELIVERY_LINE[id as DeliveryId];
  if (cat === 'element') return ELEMENT_LINE[id as ElementId];
  if (cat === 'when') return WHEN_LINE[id as TriggerWhen];
  if (cat === 'what') return WHAT_LINE[id as TriggerWhat];
  return modLine(id as ModId, d);
}

// ------------------------------------------------------------------------------------- net stats
export interface NetStats {
  dps: number;
  rampMax: number; // beams reach dps × rampMax on one foe
  hit: number; // damage per hit (beam: damage per second before ramp)
  rate: number; // shots per second (0 for beams: continuous)
  range: number;
  area: number; // blast / pulse radius, 0 = single target
  targets: number; // most foes one shot can strike
  cost: number;
  crit: number;
  statuses: string[]; // keyword ids
  bonusPerSec: number; // expected bonus casts per second at full engagement (0 = no trigger)
}

/** Damage multipliers the world applies on top of compileRecipe (World.recompile): evolution +25%, own Resonator −25% each. */
export function towerMul(r: Recipe) {
  const own = r.mods.filter((m) => m === 'resonator').length;
  return (evolutionOf(r) ? 1.25 : 1) * Math.pow(0.75, own);
}

export function netStats(r: Recipe, compile: Compile = plain): NetStats {
  const s = compile(r);
  const mul = towerMul(r);
  const d = r.delivery;
  const beam = d === 'beam';
  const area = d === 'nova' ? s.aoe : inertReason(r, 'explosive', s) ? 0 : s.aoe;
  const statuses: string[] = [];
  for (const e of s.elements) for (const k of ELEMENT_LINE[e].kws) if (!statuses.includes(k) && k !== 'chain') statuses.push(k);
  if (s.knockback > 0 && !statuses.includes('knockback')) statuses.push('knockback');
  if (s.lingering > 0 && !inertReason(r, 'lingering', s)) statuses.push('field');
  if (s.bleed > 0) statuses.push('bleed');
  if (s.curse > 0) statuses.push('curse');
  if (s.catalystEvery > 0) statuses.push('detonate');
  if (s.armorPierce > 0) statuses.push('armor');
  return {
    dps: s.dps * mul, // compileRecipe's paper DPS (beams: at ramp start)
    rampMax: s.rampMax,
    hit: (beam ? s.damage * s.rate / 10 : s.damage) * mul,
    rate: beam ? 0 : s.rate,
    range: s.range,
    area,
    targets: Math.round(targetsPerShot(r, s)),
    cost: recipeCost(r),
    crit: s.crit,
    statuses,
    bonusPerSec: bonusRate(r, s),
  };
}

/** Most foes a single shot can strike, counting the shot, its pierce, bounces, chain jumps and split copies. */
export function targetsPerShot(r: Recipe, s: TowerStats = plain(r)): number {
  const d = r.delivery;
  const works = (m: ModId) => !inertReason(r, m, s);
  const chain = s.chain;
  if (d === 'nova') return Infinity; // everything in the ring
  if (d === 'prism') return lensOf(r).fan; // a lens fans each routed shot
  if (d === 'arc') return s.projectiles * (1 + chain);
  if (d === 'beam') return 1 + (s.split ? s.split * s.splitDepth : 0) + (s.projectiles - 1) + chain;
  const direct = 1 + (works('pierce') ? s.pierce : 0) + (works('bounce') ? s.bounce : 0);
  let per = direct * (1 + chain);
  if (s.split && works('split')) {
    const pl = s.payload;
    const frag = 1 + (pl ? pl.pierce + pl.bounce : 0);
    const fragChain = pl ? pl.chain : 0;
    let copies = 0, layer = 1;
    for (let k = 0; k < s.splitDepth; k++) { layer *= s.split; copies += layer; }
    per += copies * frag * (1 + fragChain);
  }
  return s.projectiles * per;
}

/** expected bonus casts per second while the tower is shooting into a crowd */
function bonusRate(r: Recipe, s: TowerStats): number {
  if (r.when === 'none' || whenInertReason(r)) return 0;
  const shots = r.delivery === 'beam' ? 4 : s.rate; // beams roll triggers on 4 ticks a second
  const hits = shots * Math.min(targetsPerShot(r, s), 8);
  switch (r.when) {
    case 'hit': return hits * s.trigger.chance * (r.delivery === 'nova' ? 2 : 1);
    case 'crit': return hits * s.crit;
    case 'timer': return 1 / s.trigger.cd;
    default: return 0; // kill / shatter depend on the horde
  }
}

// ------------------------------------------------------------------------------------- flow + sentence
export interface FlowStep { icon: string; label: string; kw?: string; kind: 'fire' | 'move' | 'hit' | 'spread' | 'end' | 'bonus' }

const FIRE_VERB: Record<DeliveryId, [string, string]> = {
  bolt: ['Fires', 'bolt'], cannon: ['Lobs', 'orb'], beam: ['Beams', 'beam'], arc: ['Zaps', 'zap'],
  nova: ['Pulses', 'pulse'], mine: ['Lays', 'mine'], summon: ['Summons', 'familiar'], meteor: ['Calls', 'meteor'], harpoon: ['Shoots', 'harpoon'], boulder: ['Rolls', 'boulder'], spring: ['Throws', 'throw'], wrecker: ['Swings', 'ball'], prism: ['Bends', 'shot'],
};
const ELEMENT_ADJ: Record<ElementId, string> = { fire: 'fire', frost: 'frost', lightning: 'lightning', gravity: 'gravity', poison: 'venom', arcane: 'arcane', gold: 'gold' };
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w.endsWith('y') ? `${w.slice(0, -1)}ies` : w.endsWith('s') ? `${w}es` : `${w}s`}`;

export interface Explanation { sentence: string; flow: FlowStep[]; stats: TowerStats }

/** A Prism Lens fires nothing: its sentence and flow are what it does to a routed shot (src/sim/refraction.ts). */
function explainLens(r: Recipe, s: TowerStats): Explanation {
  const L = lensOf(r);
  const live = r.mods.filter((m) => !LENS_INERT[m]);
  const flow: FlowStep[] = [{ icon: 'd-prism', label: 'Routed shot in', kw: 'route', kind: 'fire' }, { icon: 'e-' + r.element, label: `Becomes ${ELEMENT_ADJ[r.element]}`, kw: 'refract', kind: 'move' }];
  for (const m of [...new Set(live)]) flow.push({ icon: 'm-' + m, label: MODS[m].name, kw: m === 'split' || m === 'multishot' ? 'fan' : undefined, kind: m === 'split' || m === 'multishot' ? 'spread' : 'hit' });
  flow.push({ icon: 'level', label: `Focus ${pct(L.focus * L.damageMul - 1)}`, kind: 'hit' });
  flow.push({ icon: 'target', label: L.fan > 1 ? `Out ×${L.fan} to enemies` : 'Out to its target', kind: 'end' });
  const sentence = `Never fires. Every shot sent through it ${lensLine(r)}, then flies on to this Prism's target (${n1(s.range)}m) or the next Prism.`;
  return { sentence, flow, stats: s };
}

export function explain(r: Recipe, compile: Compile = plain): Explanation {
  const s = compile(r);
  if (r.delivery === 'prism') return explainLens(r, s);
  const d = r.delivery, works = (m: ModId) => r.mods.includes(m) && !inertReason(r, m, s);
  const el = ELEMENT_ADJ[r.element] + (r.element2 ? `-${ELEMENT_ADJ[r.element2]}` : '');
  const [verb, noun] = FIRE_VERB[d];
  const flow: FlowStep[] = [];
  const clauses: string[] = [];
  const chain = s.chain;

  // 1. fire (adjectives for what happens in flight: "Fires 3 homing fire bolts")
  const n = d === 'nova' ? 1 : s.projectiles;
  const adj: string[] = [];
  if (s.homing > 0 && !INERT.homing?.[d]) { adj.push('homing'); flow.push({ icon: 'm-homing', label: 'Homing', kw: 'homing', kind: 'move' }); }
  if (works('accelerate')) { adj.push(d === 'beam' && RUNES.ramjet ? 'far-reaching' : d === 'beam' ? 'fast-ramping' : 'accelerating'); flow.push({ icon: 'm-accelerate', label: d === 'beam' && RUNES.ramjet ? 'Harder far away' : d === 'beam' ? 'Fast ramp' : 'Speed up', kw: d === 'beam' && !RUNES.ramjet ? 'ramp' : undefined, kind: 'move' }); }
  if (works('growing')) { adj.push('swelling'); flow.push({ icon: 'm-growing', label: `Grow ×${s.growing}`, kind: 'move' }); }
  const orbit = works('orbit');
  if (orbit) flow.push({ icon: 'm-orbit', label: d === 'beam' ? 'Sweep' : 'Orbit 6s', kind: 'move' });
  const what = [...adj, el].join(' ');
  const a1 = (w: string) => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;
  let head: string;
  if (d === 'nova') head = `Pulses ${what} damage in a ${n1(s.aoe)}m ring`;
  else if (d === 'arc') head = `Zaps ${n > 1 ? `${n} enemies` : 'an enemy'} with ${what}`;
  else if (d === 'beam') head = orbit ? `Sweeps ${n > 1 ? `${n} ${what} beams` : a1(`${what} beam`)} round the tower` : `Holds ${a1(`${what} beam`)} on an enemy, ramping up`;
  else if (d === 'harpoon') head = `Shoots ${n > 1 ? `${n} huge ${what} harpoons, each at another tough enemy` : `one huge ${what} harpoon at its target`}`;
  else if (d === 'boulder') head = `Rolls ${n > 1 ? `${n} ${what} boulders, one after another,` : a1(`${what} boulder`)} down the road`;
  else if (d === 'wrecker') head = `Swings ${n > 1 ? `${n} ${what} balls` : a1(`${what} ball`)} ${orbit ? 'round and round over' : 'to and fro over'} the road`;
  else if (d === 'spring') head = `Throws whoever stands on its ${n > 1 ? `${n} plates` : 'plate'} ${Math.round(reachOf(s))}m, and ${what} strikes where they fall`;
  else head = `${verb} ${n > 1 ? `${n} ${what} ${noun}s` : a1(`${what} ${noun}`)}${orbit ? ' that circle the tower' : ''}`;
  flow.unshift({ icon: 'd-' + d, label: d === 'nova' ? `Pulse ${n1(s.aoe)}m` : `${verb.replace(/s$/, '')}${n > 1 ? ` ×${n}` : ''}`, kind: 'fire' });
  clauses.push(head);

  // 3. hit (singular verbs: "that pierces…" for one shot, "; each pierces…" for many)
  const hitParts: string[] = [];
  const blast = s.aoe > 0 && d !== 'nova' && (d !== 'spring' || works('explosive')) && !inertReason(r, 'explosive', s);
  flow.push({ icon: 'e-' + r.element, label: blast ? `Blast ${n1(s.aoe)}m` : 'Hit', kw: blast ? 'area' : ELEMENT_LINE[r.element].kws[0], kind: 'hit' });
  if (blast) hitParts.push(`bursts in a ${n1(s.aoe)}m blast`);
  if (s.pierce > 0 && !INERT.pierce?.[d]) { hitParts.push(d === 'beam' ? 'burns through every enemy in line' : `pierces ${plural(Math.round(s.pierce), 'enemy')}`); flow.push({ icon: 'm-pierce', label: d === 'beam' ? 'Pierce line' : `Pierce ${Math.round(s.pierce)}`, kw: 'pierce', kind: 'spread' }); }
  if (s.bounce > 0 && !INERT.bounce?.[d]) { hitParts.push(`bounces ${Math.round(s.bounce)} times`); flow.push({ icon: 'm-bounce', label: `Bounce ${Math.round(s.bounce)}`, kw: 'bounce', kind: 'spread' }); }
  if (chain > 0) { hitParts.push(d === 'nova' ? `sometimes arcs to ${plural(chain, 'more enemy')}` : `chains to ${plural(chain, 'more enemy')}`); flow.push({ icon: 'm-chain', label: `Chain ${chain}`, kw: 'chain', kind: 'spread' }); }
  let payloadClause = '';
  if (s.split > 0 && !inertReason(r, 'split', s)) {
    const total = Array.from({ length: s.splitDepth }, (_, k) => Math.pow(s.split, k + 1)).reduce((a, b) => a + b, 0);
    hitParts.push(d === 'beam' ? `forks to ${s.split * s.splitDepth} more enemies` : d === 'nova' ? `throws ${s.split * 2 * s.splitDepth} shards` : `splits into ${s.split}${s.splitDepth > 1 ? `, and those split again (${total} copies)` : ''}`);
    flow.push({ icon: 'm-split', label: s.splitDepth > 1 ? `Split ×${s.split}, ${s.splitDepth} deep` : `Split ×${s.split}`, kw: 'split', kind: 'spread' });
    if (s.payload) {
      const names = s.payload.mods.map((m) => MODS[m].name);
      payloadClause = `the copies carry ${joinAnd(names)}`;
      flow.push({ icon: 'm-' + s.payload.mods[0], label: `Copies: ${names.join(', ')}`, kw: 'payload', kind: 'spread' });
    }
  }
  if (works('return')) { hitParts.push(d === 'boulder' ? 'rolls home for a second pass' : 'flies back for a second pass'); flow.push({ icon: 'm-return', label: 'Return', kind: 'spread' }); }
  if (s.lingering > 0 && !inertReason(r, 'lingering', s)) { hitParts.push(`leaves ${s.lingering}s of ${ELEMENT_ADJ[r.element]} ground`); flow.push({ icon: 'm-lingering', label: `Ground ${s.lingering}s`, kw: 'field', kind: 'spread' }); }
  if (d === 'spring') { // the bodies strike, not a shot
    const of = [...(s.pierce > 0 ? [`hits ${Math.round(PLATE.under + s.pierce)} others`] : []), ...(blast ? [`bursts in a ${n1(s.aoe)}m blast`] : []), ...(s.bounce > 0 ? ['bounces on'] : []), ...(chain > 0 ? [`chains to ${plural(chain, 'more enemy')}`] : []), ...(s.split > 0 ? [`sends out ${s.split * s.splitDepth} splinters`] : []), ...(s.lingering > 0 ? [`leaves ${s.lingering}s of ${ELEMENT_ADJ[r.element]} ground`] : [])];
    if (of.length) clauses.push(`every fall ${joinAnd(of)}`);
    if (works('return')) clauses.push('the plate strikes a second time');
  } else if (hitParts.length) {
    if (n > 1 || d === 'nova' || d === 'arc' || (d === 'beam' && orbit)) clauses.push(`each ${d === 'arc' ? 'zap' : noun} ${joinAnd(hitParts)}`);
    else clauses[0] += ` that ${joinAnd(hitParts)}`;
  }
  if (payloadClause) clauses.push(payloadClause);
  if (d === 'harpoon' && (n > 1 || chain > 0 || blast || s.pierce > 0 || s.split > 0)) clauses.push('everybody but its target takes little damage, but their armour opens too');

  // 4. extras
  if (works('vortex')) { clauses.push(`every ${s.vortexEvery}th ${d === 'beam' ? 'burst' : noun} ${d === 'spring' ? 'leaves' : 'becomes'} a black hole`); flow.push({ icon: 'm-vortex', label: `Every ${s.vortexEvery}th: black hole`, kw: 'blackhole', kind: 'bonus' }); }
  if (works('duplicate')) { clauses.push(d === 'summon' ? `familiars split in two ${RUNES.mitosis && !RUNES.litter ? 'after two hits' : 'when they kill'}` : d === 'spring' ? '25% of throws load the next at once' : `${Math.round(twin() * 100)}% of shots fire a twin`); flow.push({ icon: 'm-duplicate', label: d === 'summon' ? (RUNES.mitosis && !RUNES.litter ? 'Two hits: split' : 'Kill: split') : `Twin ${Math.round(twin() * 100)}%`, kw: 'twin', kind: 'bonus' }); }
  if (s.rail > 0) { clauses[0] = clauses[0].replace(/bolts?/, (w) => (w === 'bolt' ? 'rail' : 'rails')); clauses.push(`each rail strikes every enemy in line out to ${Math.round(s.range * 1.15)}m`); flow.push({ icon: 'm-rail', label: 'Rail line', kw: 'rail', kind: 'spread' }); }
  if (s.spinup && d === 'wrecker') { clauses.push(`it swings faster with every pass that strikes somebody`); flow.unshift({ icon: 'm-spinup', label: 'Spin-up', kind: 'move' }); }
  else if (s.spinup) { clauses.push(`its barrels spin up to ${n1((s.rate * SPIN.max) / SPIN_AVG)} shots/s and spray the crowd, venting after 4s flat out`); flow.unshift({ icon: 'm-spinup', label: 'Spin-up', kw: 'spin', kind: 'move' }); }
  if (s.armorPierce > 0) { clauses.push(`ignores ${s.armorPierce > 0.99 ? '' : `${Math.round(s.armorPierce * 100)}% of `}armour${s.eliteCrit > 0 ? ` and critical hits elites ${Math.round(Math.min(0.95, s.crit + s.eliteCrit) * 100)}% of the time` : ''}${s.execute > 0 ? `, and hits the badly wounded ×${1 + s.execute}` : ''}`); flow.push({ icon: 'm-longshot', label: 'Armour pierce', kw: 'armor', kind: 'hit' }); }
  if (s.bleed > 0) { clauses.push('hits make enemies bleed'); flow.push({ icon: 'm-serrated', label: 'Bleed', kw: 'bleed', kind: 'hit' }); }
  if (s.curse > 0) { clauses.push(`hits curse enemies to take up to +${Math.round(AFFLICT.curseMax * AFFLICT.curseAmp * 100)}% damage from everything`); flow.push({ icon: 'm-hex', label: 'Curse', kw: 'curse', kind: 'hit' }); }
  if (s.catalystEvery > 0) { clauses.push(`every ${s.catalystEvery}th hit detonates its afflictions`); flow.push({ icon: 'm-catalyst', label: `Every ${s.catalystEvery}th: detonate`, kw: 'detonate', kind: 'bonus' }); }
  if (r.mods.includes('shatter')) { clauses.push(`its kills burst into ${s.lone ? '2 small' : 6} shards`); flow.push({ icon: 'm-shatter', label: `Kill: ${s.lone ? 2 : 6} shards`, kw: 'shatter', kind: 'end' }); }
  if (r.when !== 'none' && !whenInertReason(r)) {
    const w = TRIGGER_WHEN[r.when], x = TRIGGER_WHAT[r.what];
    const whenTxt: Record<TriggerWhen, string> = { none: '', hit: `on ${Math.round(s.trigger.chance * 100)}% of hits`, kill: 'on every kill', crit: 'on every critical hit', timer: `every ${s.trigger.cd}s`, shatter: 'when a frozen enemy dies' };
    const whatTxt: Record<TriggerWhat, string> = { recast: 'fires again from there', nova: `fires a ${ELEMENT_ADJ[r.element]} nova`, singularity: 'opens a black hole', meteor: 'drops a meteor', chain: 'lashes lightning through 5 enemies', shards: 'bursts a ring of shards' };
    clauses.push(`${whenTxt[r.when]}, ${whatTxt[r.what]}`);
    flow.push({ icon: 'w-' + r.when, label: w.name, kw: 'bonus', kind: 'bonus' });
    flow.push({ icon: 'x-' + r.what, label: x.name, kind: 'bonus' });
  }
  if (r.mods.includes('resonator')) clauses.push('it also powers up nearby towers');
  { const aim = toAim(r.target); if (aim !== 'auto' && aim !== autoAim(d, s.rate)) clauses.push(`it aims at ${TARGET_AIM[aim]} first`); }
  const sentence = clauses.map((c, i) => (i === 0 ? c : c.charAt(0).toLowerCase() + c.slice(1))).join('; ') + '.';
  return { sentence, flow, stats: s };
}
const TARGET_AIM: Record<Exclude<TargetMode, 'auto'>, string> = { first: 'the enemy furthest along', strong: 'the toughest enemy', air: 'flyers' };
const joinAnd = (xs: string[]) => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];

// ------------------------------------------------------------------------------------- combos + warnings
export interface Callout { kind: 'combo' | 'mult' | 'warn' | 'evo' | 'hint'; title: string; text: string; icon: string; kw?: string; mod?: number }

/** elements that actually land on foes: main, graft, and the Arc Lash bonus (lightning unless fire/frost) */
function elementsInPlay(r: Recipe): Set<ElementId> {
  const e = new Set<ElementId>([r.element]);
  if (r.element2) e.add(r.element2);
  if (r.when !== 'none' && r.what === 'chain' && r.element !== 'fire' && r.element !== 'frost') e.add('lightning');
  return e;
}

function lensCallouts(r: Recipe, out: Callout[]): Callout[] {
  const L = lensOf(r);
  out.push({ kind: 'hint', title: 'Route guns into it', text: 'Build a Gatling, Siege Orb, Tesla, Focus Lens or Harpoon Gun within reach: it feeds the nearest Prism by itself. Use Route on the tower panel to rewire.', icon: 'd-prism', kw: 'route' });
  if (L.fan > 1) out.push({ kind: 'mult', title: `Fan ×${L.fan}`, text: `Every bent shot leaves as ${L.fan} copies at ${Math.round(FAN_SHARE * 100)}% each: ${Math.round(L.fan * FAN_SHARE * 100)}% total damage, spread over the crowd.`, icon: 'm-split', kw: 'fan' });
  out.push({ kind: 'hint', title: 'Vary a chain', text: `In a chain, each Prism adds +${Math.round(RICH * 100)}% damage for every different rune earlier Prisms gave the shot, and +${Math.round(FRESH * 100)}% if it brings a new element. Put the Prism with the most runes first.`, icon: 'route', kw: 'route' });
  out.push({ kind: 'combo', title: 'Element swap', text: `Shots leave as ${ELEMENT_ADJ[r.element]} and keep their old element: route a fire gun through a frost Prism to make Steam.`, icon: 'e-' + r.element, kw: 'steam' });
  r.mods.forEach((m, i) => { const why = LENS_INERT[m]; if (why) out.push({ kind: 'warn', title: `${MODS[m].name} does nothing`, text: `In a Prism: ${why}.`, icon: 'm-' + m, mod: i }); });
  if (r.when !== 'none') out.push({ kind: 'warn', title: `${TRIGGER_WHEN[r.when].name} never fires`, text: 'A Prism fires no shot of its own. The tower that feeds it keeps its trigger on every bent hit.', icon: 'w-' + r.when });
  return out;
}

export function callouts(r: Recipe, compile: Compile = plain): Callout[] {
  const s = compile(r);
  const out: Callout[] = [];
  const evo = evolutionOf(r);
  if (evo) out.push({ kind: 'evo', title: evo.name, text: `${evo.blurb} +25% damage.`, icon: 'evolution' });
  if (r.delivery === 'prism') return lensCallouts(r, out);

  // where to build it, then the reactions its elements can set off by themselves
  out.push({ kind: 'hint', title: 'Where to build', text: ELEMENT_GUIDE[r.element].spot, icon: 'e-' + r.element, kw: ELEMENT_GUIDE[r.element].kws[0] });
  const E = elementsInPlay(r), force = s.knockback > 0 || E.has('gravity');
  if (E.has('fire') && E.has('frost')) out.push({ kind: 'combo', title: 'Steam', text: 'Fire on ice makes fog that wets and slows enemies.', icon: 'e-frost', kw: 'steam' });
  if (E.has('fire') && E.has('poison')) out.push({ kind: 'combo', title: 'Flashfire', text: 'Fire races along poisoned ground.', icon: 'e-fire', kw: 'flashfire' });
  if (E.has('frost') && force) out.push({ kind: 'combo', title: 'Shatter', text: 'It freezes enemies and breaks them itself.', icon: 'w-shatter', kw: 'shatter' });
  else if (E.has('frost')) out.push({ kind: 'hint', title: 'Needs a hammer', text: 'Ice only holds them. Something heavy has to break it.', icon: 'w-shatter', kw: 'shatter' });
  if (E.has('lightning') && E.has('frost')) out.push({ kind: 'combo', title: 'Live Wire', text: 'Chilled enemies carry its lightning twice as far.', icon: 'e-lightning', kw: 'livewire' });
  if (E.has('gravity') && (E.has('fire') || E.has('frost') || E.has('poison'))) out.push({ kind: 'combo', title: 'Grounding', text: 'Gravity drags flyers down onto its burning, icy or poisoned ground.', icon: 'e-gravity', kw: 'grounding' });
  if (E.has('lightning') && E.has('gravity')) out.push({ kind: 'combo', title: 'Gauss', text: 'Gravity lifts enemies, lightning slams them down for +80%.', icon: 'e-lightning', kw: 'gauss' });

  // multipliers
  const works = (m: ModId) => r.mods.includes(m) && !inertReason(r, m, s);
  const shots = r.delivery === 'nova' ? 1 : s.projectiles;
  if (s.split && !inertReason(r, 'split', s)) {
    let copies = 0, layer = 1;
    for (let k = 0; k < s.splitDepth; k++) { layer *= s.split; copies += layer; }
    if (shots > 1 && r.delivery !== 'beam') out.push({ kind: 'mult', title: `${shots} shots × ${copies} copies`, text: `Every shot splits, so one volley throws up to ${shots * (1 + copies)} shots.`, icon: 'm-split', kw: 'split' });
    else if (s.splitDepth > 1) out.push({ kind: 'mult', title: `Split ×${s.split}, ${s.splitDepth} deep`, text: `Copies split again: ${copies} copies from one shot.`, icon: 'm-split', kw: 'split' });
    if (s.payload) out.push({ kind: 'mult', title: 'Payload armed', text: `Copies carry ${s.payload.mods.map((m) => MODS[m].name).join(', ')} at +25%.`, icon: 'm-' + s.payload.mods[0], kw: 'payload' });
    else if (r.delivery !== 'beam') out.push({ kind: 'hint', title: 'Arm the copies', text: 'Runes placed after Fracture power the copies at +25%.', icon: 'm-split', kw: 'payload' });
  }
  const chain = s.chain;
  if (chain > 0 && shots > 1 && (r.delivery === 'bolt' || r.delivery === 'arc' || r.delivery === 'summon')) out.push({ kind: 'mult', title: `${shots} shots × ${chain} jump${chain === 1 ? '' : 's'}`, text: `Every shot chains: up to ${Math.round(targetsPerShot(r, s))} enemies per volley.`, icon: 'm-chain', kw: 'chain' });
  const st = netStats(r, compile);
  if (st.bonusPerSec >= 0.5) out.push({ kind: 'mult', title: `~${n1(st.bonusPerSec)} bonus effects/s`, text: `${TRIGGER_WHEN[r.when].name} fires ${TRIGGER_WHAT[r.what].name} often while it has targets.`, icon: 'w-' + r.when, kw: 'bonus' });
  if (E.has('frost') && r.mods.includes('shatter')) out.push({ kind: 'combo', title: 'Frostburst', text: 'Frozen enemies it kills throw frost shards.', icon: 'm-shatter', kw: 'shatter' });
  const ails = +E.has('fire') + +E.has('poison') + +(s.bleed > 0);
  if (RUNES.catalyst && s.catalystEvery > 0 && ails < 2) out.push({ kind: 'warn', title: 'Too little to detonate', text: `Catalyst needs two of burn, poison and bleed on the enemy. This tower leaves ${ails ? 'only one' : 'none'}; other towers can leave the rest.`, icon: 'm-catalyst', kw: 'detonate' });
  else if (s.catalystEvery > 0 && !ails) out.push({ kind: 'warn', title: 'Nothing to detonate', text: 'Catalyst needs burn, poison or bleed. Add fire, poison or Serrated Edge, or pair it with a tower that does.', icon: 'm-catalyst', kw: 'detonate' });
  if (s.catalystEvery > 0 && s.bleed > 0 && (!RUNES.catalyst || ails > 1)) out.push({ kind: 'combo', title: 'Bloodletting', text: 'Serrated stacks Bleed, Catalyst cashes it in every few hits.', icon: 'm-catalyst', kw: 'detonate' });
  if (s.curse > 0 && s.catalystEvery > 0) out.push({ kind: 'combo', title: 'Doom', text: 'Each Curse stack adds +10% to the detonation.', icon: 'm-hex', kw: 'curse' });
  if (s.rail > 0 && s.armorPierce > 0) out.push({ kind: 'combo', title: 'Gauss rifle', text: 'An armour-piercing rail through the whole line.', icon: 'm-rail', kw: 'rail' });
  if (s.bleed > 0 && s.bounce > 0 && r.delivery === 'bolt') out.push({ kind: 'combo', title: 'Red rain', text: 'Every bounce opens a fresh wound: one shot sets a whole crowd bleeding, and they bleed faster the more they run.', icon: 'm-serrated' });
  if (s.giantslayer > 0 && s.pierce > 0 && s.hitscan) out.push({ kind: 'combo', title: 'Skewer', text: `One round takes up to ${Math.round(s.giantslayer * 100)}% of the full health of every enemy on its line.`, icon: 'm-longshot' });
  if (s.spinup && r.mods.includes('longshot')) out.push({ kind: 'hint', title: 'Mixed signals', text: r.delivery === 'wrecker' ? 'Longshot slows the swing that Spin-Up speeds up; both still work.' : 'Longshot slows the barrels that Spin-Up speeds up; both still work.', icon: 'm-spinup' });
  if (E.has('arcane') && r.when === 'crit' && !whenInertReason(r)) out.push({ kind: 'combo', title: 'Critical hits feed the trigger', text: `${Math.round(s.crit * 100)}% critical hit chance feeds On Critical Hit.`, icon: 'e-arcane', kw: 'crit' });

  // warnings: parts that do nothing here
  r.mods.forEach((m, i) => {
    const why = inertReason(r, m, s);
    if (why) out.push({ kind: 'warn', title: `${MODS[m].name} does nothing`, text: `On ${DELIVERIES[r.delivery].name}: ${why}.`, icon: 'm-' + m, mod: i });
  });
  const wi = whenInertReason(r);
  if (wi) out.push({ kind: 'warn', title: `${TRIGGER_WHEN[r.when].name} never fires`, text: `On ${DELIVERIES[r.delivery].name}: ${wi}.`, icon: 'w-' + r.when });
  if (r.when === 'shatter' && !E.has('frost')) out.push({ kind: 'warn', title: 'Needs frozen enemies', text: 'On Shatter only fires when a frozen enemy dies. Add Frost, or freeze them with another tower.', icon: 'w-shatter', kw: 'freeze' });
  if (r.mods.filter((m) => m === 'resonator').length && r.mods.length === 1) out.push({ kind: 'hint', title: 'Support tower', text: 'Resonance buffs neighbours; place it among your best towers.', icon: 'm-resonator', kw: 'aura' });

  // one step from an evolution
  if (!evo) {
    const near = nearEvolution(r);
    if (near) out.push({ kind: 'hint', title: `Next: ${near.name}`, text: `${near.step} to evolve (+25% damage).`, icon: 'evolution' });
  }
  return out;
}

/** the first named evolution one part away, using the evolutions' own match rules */
export function nearEvolution(r: Recipe): { name: string; step: string } | null {
  const tries: [Recipe, string][] = [];
  for (const m of Object.keys(MODS) as ModId[]) tries.push([{ ...r, mods: [...r.mods, m] }, `Add ${MODS[m].name}`]);
  for (const e of Object.keys(ELEMENTS) as ElementId[]) if (e !== r.element) tries.push([{ ...r, element: e }, `Switch to ${ELEMENTS[e].name}`]);
  for (const w of Object.keys(TRIGGER_WHEN) as TriggerWhen[]) if (w !== 'none' && w !== r.when) tries.push([{ ...r, when: w }, `Trigger ${TRIGGER_WHEN[w].name}`]);
  for (const x of Object.keys(TRIGGER_WHAT) as TriggerWhat[]) if (x !== r.what) tries.push([{ ...r, what: x, when: r.when === 'none' ? 'kill' : r.when }, `Bonus effect ${TRIGGER_WHAT[x].name}`]);
  for (const ev of EVOLUTIONS) {
    if (ev.id === 'steam' || ev.id === 'railstorm') continue; // grafts, not forge picks
    const hit = tries.find(([t]) => ev.match(t));
    if (hit) return { name: ev.name, step: hit[1] };
  }
  return null;
}

// ------------------------------------------------------------------------------------- palette tags
/** two-to-three word summary on each palette card (Balatro-style); numbers measured like partLine */
export function partTag(cat: string, id: string, d: DeliveryId = 'bolt'): string {
  if (cat === 'delivery') {
    const x = DELIVERIES[id as DeliveryId];
    return ({ bolt: 'Rapid fire', cannon: `Throws crowds`, beam: 'Ramping beam', arc: 'Instant chain', nova: 'Ring pulse', mine: 'Road mines', summon: 'Hunting pets', meteor: 'Crowd strike', harpoon: 'One huge blow', boulder: 'Rolls over crowds', spring: 'Throws crowds far', wrecker: 'Strikes all in its line', prism: 'Bends shots' } as Record<DeliveryId, string>)[id as DeliveryId] + ` · ${x.range}m`;
  }
  if (cat === 'element') return ({ fire: 'Stops enemies', frost: 'Freezes · blocks', lightning: 'Chains · speeds guns', gravity: 'Throws enemies', poison: 'Spreads · grows', arcane: 'Sends back · critical hits', gold: 'Lures with coins' } as Record<ElementId, string>)[id as ElementId];
  if (cat === 'when') return ({ none: 'Off', hit: `${Math.round(TRIGGER_WHEN.hit.chance * 100)}% of hits`, kill: 'Every kill', crit: 'Every critical hit', timer: `Every ${TRIGGER_WHEN.timer.cd}s`, shatter: 'Frozen kill' } as Record<TriggerWhen, string>)[id as TriggerWhen];
  if (cat === 'what') return ({ recast: 'Shoot again', nova: '4m blast', singularity: 'Black hole', meteor: 'Meteor ×2', chain: 'Arc 5 enemies', shards: '8 shards' } as Record<TriggerWhat, string>)[id as TriggerWhat];
  const m = id as ModId;
  const r0: Recipe = { ...BASE, delivery: d }, a = plain(r0), b = plain({ ...r0, mods: [m] });
  const plate = d === 'spring' ? { split: `${b.split} splinters`, multishot: `${b.projectiles} plates`, pierce: `Falls on +${b.pierce - a.pierce}`, bounce: 'Bounces on', return: 'Second blow', accelerate: 'Throws further', homing: 'Falls on crowds', explosive: `Falls burst ${n1(b.aoe)}m`, growing: 'Winds tighter', giant: 'Lifts ×2', lingering: `Ground ${b.lingering}s`, duplicate: 'Loads at once 25%', vortex: `${b.vortexEvery}th throw: hole`, longshot: `Far · ×${n1(b.damage / a.damage)} damage`, spinup: `Up to ×${n1(1 + WRECK.wound * WRECK.turns)} faster` }[m as string] : undefined;
  const ball = d === 'wrecker' ? { split: `${b.split} splinters`, multishot: `${b.projectiles} balls`, pierce: 'Slowed less', bounce: 'Springs back', return: 'Every 2nd pass harder', accelerate: 'Wider, faster', homing: 'Turns to crowds', explosive: `Blasts ${n1(b.aoe)}m`, growing: 'Grows every pass', giant: 'Weight ×2', orbit: 'Goes in a circle', lingering: `Ground ${b.lingering}s`, duplicate: `${pct0(WRECK.twice)} hit twice`, vortex: `${b.vortexEvery}th pass: hole`, longshot: `Far · ×${n1(b.damage / a.damage)} damage`, spinup: `Up to ×${n1(1 + WRECK.wound * WRECK.turns)} faster` }[m as string] : undefined;
  if (plate ?? ball) return (plate ?? ball)!;
  switch (m) {
    case 'split': return `Split ×${b.split}`;
    case 'multishot': return `+${b.projectiles - a.projectiles} shots`;
    case 'pierce': return `Pierce +${b.pierce - a.pierce}`;
    case 'bounce': return `Bounce +${b.bounce - a.bounce}`;
    case 'chain': return `Chain +${b.chain - a.chain}`;
    case 'return': return 'Flies back';
    case 'orbit': return d === 'beam' ? (RUNES.halo ? 'Ring of light' : 'Sweeping beam') : 'Circles tower';
    case 'accelerate': return RUNES.ramjet && d !== 'boulder' ? 'Harder far away' : d === 'beam' ? 'Ramp ×4.6 faster' : 'Speeds up';
    case 'homing': return 'Seeks enemies';
    case 'explosive': return a.aoe ? `Blast ×${n1(b.aoe / a.aoe)}` : `Blast ${n1(b.aoe)}m`;
    case 'growing': return `Grows ×${b.growing}`;
    case 'overcharge': return `${pct(b.damage / a.damage - 1)} damage, slower`;
    case 'rapid': return `${pct(b.rate / a.rate - 1)} rate, weaker`;
    case 'giant': return `${pct(b.damage / a.damage - 1)} damage · knock`;
    case 'lingering': return `Ground ${b.lingering}s`;
    case 'duplicate': return d === 'summon' ? 'Pets multiply' : `Twin ${Math.round(twin() * 100)}%`;
    case 'shatter': return 'Kill: 6 shards';
    case 'resonator': return `Aura +${tuned()}% damage`;
    case 'vortex': return `${b.vortexEvery}th shot: hole`;
    case 'longshot': return `Sniper ×${n1(b.damage / a.damage)} damage`;
    case 'rail': return 'Rail line';
    case 'spinup': return `Spin-up ×${n1(b.rate / a.rate)} rate`;
    case 'serrated': return 'Bleed';
    case 'hex': return `Curse +${Math.round(AFFLICT.curseAmp * 100)}%/stack`;
    case 'catalyst': return `${b.catalystEvery}th hit: burst`;
  }
}

/** shots that leave together, as the panels count them: a pulse is always one */
export const together = (d: DeliveryId, s: { projectiles: number }): number => (d === 'nova' || d === 'prism' ? 1 : Math.max(1, s.projectiles));
