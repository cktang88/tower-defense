// The Arcane Forge's plain-English layer: per-part one-liners, a keyword glossary, net tower stats,
// a generated sentence, a resolution flow and combo/warning callouts.
// Pure (no DOM). Every number comes from `compileRecipe` (the sim's own compiler) or the part tables,
// so the text cannot drift from what the tower does. Which modifiers a delivery ignores is read
// from src/sim/world.ts (updateTowers, updateBeam, impact, nova, updatePending); tests/forge-explain.test.ts
// checks those claims against the live sim.
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, defaultTarget,
  type TargetMode, type Recipe, type ModId, type ElementId, type DeliveryId, type TriggerWhen, type TriggerWhat,
} from '../sim/components';
import { CROWD, compileRecipe, recipeCost, payloadIndices, AFFLICT, SPIN, SPIN_AVG, type TowerStats } from '../sim/recipe';
import { VERB } from '../sim/surface';
import { EVOLUTIONS, evolutionOf } from '../game/run';
import { lensOf, lensLine, LENS_INERT, FOCUS, ATTUNED, FAN_SHARE, MAX_LENSES, RICH, FRESH } from '../sim/refraction';

export type Compile = (r: Recipe) => TowerStats;
const plain: Compile = (r) => compileRecipe(r);

// ------------------------------------------------------------------------------------- glossary
export interface Keyword { name: string; text: string }
/** keyword chips: hover shows the definition (Slay the Spire-style glossary) */
export const KEYWORDS: Record<string, Keyword> = {
  burn:      { name: 'Burn',      text: `The hit sets the foe and the ground alight. Foes stop at a line of flames for up to ${VERB.nerve}s (less when a crowd pushes from behind). Any caught when fresh ground catches fire run back. Each foe that dies in the flames makes them hotter.` },
  chill:     { name: 'Chill',     text: 'Slows the foe and turns the ground to ice: foes slide wide on bends and knockback throws them three times as far. 5 Chills Freeze the foe.' },
  freeze:    { name: 'Freeze',    text: `Frozen for ${VERB.statueTime}s as a statue that blocks the road. Damage dealt to it is stored in the ice and lands when it thaws. Ogres and juggernauts only freeze for 0.8s, bosses never.` },
  shatter:   { name: 'Shatter',   text: `Knockback, a blast or gravity breaks a statue: it dies and bursts for ${Math.round(VERB.shatterShare * 100)}% of its max health plus all the damage stored in its ice.` },
  stun:      { name: 'Stun',      text: 'Stops the foe for an instant (0.1s). Heavy foes barely notice.' },
  venom:     { name: 'Venom',     text: `Damage every second that lasts until the foe dies and grows to ${VERB.incubateMax}× as it marches. Foes standing together infect each other. Undead are immune; ogres, juggernauts and bosses shake it off in 5s.` },
  pull:      { name: 'Throw',     text: 'Shoves foes back up the road, or over the edge beside a drop. Foes it throws hurt whatever they land on. Ogres, juggernauts and bosses do not move.' },
  crit:      { name: 'Crit',      text: 'A critical hit deals extra damage (×2, or ×3 with Arcane). Base chance 8%.' },
  gold:      { name: 'Coins',     text: `Kills drop their bonus gold on the ground. Living foes leave the road to loot it; kill a looter to get half back. What nobody takes in ${VERB.pileLife}s is yours. Damage also grows +1% for every 25 gold you hold.` },
  pierce:    { name: 'Pierce',    text: 'The shot passes through this many foes before it stops.' },
  bounce:    { name: 'Bounce',    text: 'After a hit, the shot flies on to the nearest other foe.' },
  chain:     { name: 'Chain',     text: 'Each hit arcs to more nearby foes for 60% damage (less each jump).' },
  split:     { name: 'Split',     text: 'On impact the shot breaks into smaller copies with half damage.' },
  payload:   { name: 'Payload',   text: 'Modifiers placed after the first Fracture only power the fragments, at +25%.' },
  area:      { name: 'Area',      text: 'Damage lands in a radius, hitting every foe inside.' },
  field:     { name: 'Field',     text: 'Impacts leave elemental ground that keeps hurting foes for a few seconds.' },
  knockback: { name: 'Knockback', text: 'Shoves foes back along the road. Heavy foes resist.' },
  homing:    { name: 'Homing',    text: 'Shots curve onto the foe the tower picked, then onto the nearest one left.' },
  ramp:      { name: 'Ramp',      text: 'Damage builds the longer it stays on the same foe, up to ×4. Beam DPS reads start → fully ramped.' },
  twin:      { name: 'Twin',      text: 'Sometimes fires a second, identical shot.' },
  blackhole: { name: 'Black hole', text: 'A small singularity that sucks foes together, then flings them.' },
  bonus:     { name: 'Bonus cast', text: 'An extra spell the trigger fires for free. Bonus casts can trigger more casts, up to 3 deep.' },
  aura:      { name: 'Aura',      text: 'Buffs other towers near this one.' },
  refract:   { name: 'Refract',   text: `A shot routed into a Prism Lens flies to the lens, takes its element (keeping its old one as a second element), gains +${Math.round(FOCUS * 100)}% damage (+${Math.round(ATTUNED * 100)}% if the elements match) and the lens's modifiers, then flies on to the lens's target.` },
  route:     { name: 'Route',     text: `Click Route on a Gatling, Siege Orb, Tesla or Focus Lens, then click a Prism in its range. A Prism can route into another Prism, up to ${MAX_LENSES} deep. With no target at the end of the route, the tower fires directly.` },
  fan:       { name: 'Fan',       text: `A lens with Fracture or Volley splits each refracted shot into copies (${Math.round(FAN_SHARE * 100)}% damage each) aimed at different foes.` },
  steam:     { name: 'Steam',     text: `Fire on ice, or frost on fire, makes ${VERB.fogTime}s of fog. Foes inside are wet and slowed, but towers more than ${VERB.fogSight}m away cannot see them.` },
  gauss:     { name: 'Gauss',     text: 'Lightning on an airborne foe slams it down for +80% bonus damage.' },
  flashfire: { name: 'Flashfire', text: 'Fire on infected ground races along the plague and burns as hot as the venom was.' },
  livewire:  { name: 'Live Wire', text: `Lightning on a wet or chilled foe loses no damage and jumps ${VERB.wireHop}m instead of ${VERB.hop}m.` },
  grounding: { name: 'Grounding', text: `Gravity drags a flyer down to walk for ${VERB.groundTime}s, where fire, ice and plague can reach it. Over the chasm it falls to its death.` },
  jolt:      { name: 'Jolt',      text: `When a lightning chain passes within ${VERB.joltR}m of another tower, that tower works twice as fast for ${VERB.joltBank}s. Each tower once a second.` },
  rewind:    { name: 'Rewind',    text: `The ${VERB.rewindEvery}th arcane hit sends a foe back to where it stood ${VERB.rewindSec}s ago. It keeps its wounds. Once per foe.` },
  furious:   { name: 'Furious',   text: `A foe held up for ${VERB.delayMax}s within ${VERB.delayWindow}s turns Furious for ${VERB.furyTime}s: nothing can stop or push it.` },
  bleed:     { name: 'Bleed',     text: 'Each hit adds a stack (max 10). Every stack deals 12% of the hardest hit per second, 2.5× while the foe walks. Lasts 4s; every hit refreshes it.' },
  curse:     { name: 'Curse',     text: 'Each stack (max 10) makes the foe take +6% damage from every tower, spell and status. Lasts 6s; every hit refreshes it.' },
  detonate:  { name: 'Detonate',  text: 'Cashes in the burn, venom and bleed still to come: it all lands now ×1.5 (+10% per Curse stack), half splashes 3m. The stacks are gone.' },
  armor:     { name: 'Armour pierce', text: 'Ignores the flat armour heavy foes subtract from every hit.' },
  elite:     { name: 'Elite',     text: 'Bosses, juggernauts and affixed champions.' },
  spin:      { name: 'Spin-up',   text: 'Fire rate winds from ×0.5 to ×3 over 2s of firing (×2.4 sustained, which is the number shown). Every hit chips 1 armour off for good. 4s at full spin overheats: 1s to vent.' },
  rail:      { name: 'Rail',      text: 'An instant line to full range: every foe on it is hit, nearest first, gaining 15% per foe passed (exploding rails lose 15% instead).' },
  target:    { name: 'Targeting', text: 'Who the tower shoots first. Set it in the forge; the tower panel can change it later.' },
};

// ------------------------------------------------------------------------------------- what each delivery ignores
/** Modifiers that have no effect on a delivery, with the reason (from the sim's per-delivery code paths). */
const INERT: Partial<Record<ModId, Partial<Record<DeliveryId, string>>>> = {
  homing:     { beam: 'beams never miss', arc: 'zaps are instant', nova: 'pulses hit everything around', mine: 'mines sit still', meteor: 'meteors land on the spot', summon: 'familiars already hunt' },
  pierce:     { cannon: 'lobbed orbs burst on landing', arc: 'zaps hit directly', nova: 'pulses already hit everything', mine: 'mines burst once', meteor: 'meteors burst once' },
  bounce:     { cannon: 'lobbed orbs burst on landing', beam: 'beams do not bounce', arc: 'zaps chain instead', nova: 'pulses already hit everything', mine: 'mines burst once', meteor: 'meteors burst once' },
  return:     { cannon: 'lobbed orbs burst on landing', beam: 'beams do not fly', arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall from the sky', summon: 'familiars never come home' },
  orbit:      { arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall from the sky', summon: 'familiars roam freely' },
  accelerate: { arc: 'zaps are instant', nova: 'pulses do not fly', mine: 'mines sit still', meteor: 'meteors fall at a fixed speed' },
  growing:    { arc: 'zaps are instant', meteor: 'meteors have a fixed crater' },
  duplicate:  { beam: 'only bolts, orbs, zaps and familiars twin', nova: 'only bolts, orbs, zaps and familiars twin', mine: 'only bolts, orbs, zaps and familiars twin', meteor: 'only bolts, orbs, zaps and familiars twin' },
  vortex:     { nova: 'pulses never count shots', mine: 'mines never count shots', summon: 'familiars never count shots' },
  split:      { arc: 'zaps have no shot to break' },
  multishot:  { nova: 'one pulse per beat' },
  rail:       { cannon: 'only Gatling bolts become rails', beam: 'only Gatling bolts become rails', arc: 'only Gatling bolts become rails', nova: 'only Gatling bolts become rails', mine: 'only Gatling bolts become rails', summon: 'only Gatling bolts become rails', meteor: 'only Gatling bolts become rails' },
  spinup:     { beam: 'beams fire continuously', nova: 'pulses keep one beat' },
};
/** Triggers that never fire on a delivery (none today: zaps and meteors roll On Hit / On Crit too). */
const INERT_WHEN: Partial<Record<TriggerWhen, Partial<Record<DeliveryId, string>>>> = {};

export function inertReason(r: Recipe, m: ModId, s: TowerStats = plain(r)): string | null {
  if (r.delivery === 'prism') return LENS_INERT[m] ?? null;
  const why = INERT[m]?.[r.delivery];
  void s;
  return why ?? null;
}
export function whenInertReason(r: Recipe): string | null {
  if (r.delivery === 'prism' && r.when !== 'none') return 'a lens fires no shot of its own (the source tower\'s trigger still fires)';
  return INERT_WHEN[r.when]?.[r.delivery] ?? null;
}

// ------------------------------------------------------------------------------------- per-part one-liners
export interface PartLine { line: string; kws: string[]; num?: string }
const BASE: Recipe = { delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' };
const pct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
const n1 = (x: number) => (Math.round(x * 10) / 10).toString();

/** one element in plain words: what it does, where on the road to build it, and what it cannot do */
export interface ElementGuide { verb: string; does: string; spot: string; weak: string; kws: string[] }
export const ELEMENT_GUIDE: Record<ElementId, ElementGuide> = {
  fire: { verb: 'Ignite', does: 'Sets the ground alight: foes stop at the flames or run back from them', spot: 'Aim it at a stretch of road your other towers already cover, so foes stop under fire.', weak: 'Flyers pass over it. Undead and heavies walk through it. Bridges have nothing to burn.', kws: ['burn'] },
  frost: { verb: 'Entomb', does: 'Ices the road and freezes foes into statues that block it', spot: 'Build it at a bend or a chasm edge, beside a tower with blasts or knockback.', weak: 'Statues need a blast, knockback or gravity to break. Flyers never touch the ice.', kws: ['chill', 'freeze', 'shatter'] },
  lightning: { verb: 'Conduct', does: 'Chains further in crowds, ignores armour and speeds up towers it passes', spot: 'Build it between the road and your other towers.', weak: 'A thin line of foes: it jumps only 5m.', kws: ['chain', 'jolt', 'stun'] },
  poison: { verb: 'Infect', does: 'Spreads from foe to foe and grows while they live', spot: 'Build it far up the road, near where foes appear, so the venom has time to grow.', weak: 'Undead are immune. Ogres, juggernauts and bosses shake it off.', kws: ['venom'] },
  gravity: { verb: 'Throw', does: 'Throws foes back up the road, off ledges and out of the air', spot: 'Build it beside a bridge or a chasm edge.', weak: 'Ogres, juggernauts and bosses do not move.', kws: ['pull', 'knockback'] },
  arcane: { verb: 'Rewind', does: 'Sends each foe back 4s once; crits hit ×3', spot: 'Build it near the gate, so foes walk past your towers a second time.', weak: 'Slow at clearing big crowds.', kws: ['rewind', 'crit'] },
  gold: { verb: 'Tempt', does: 'Kills drop coins that lure foes off the road', spot: 'Build it by the road next to a tower with area damage: the crowd gathers on the side the tower stands.', weak: 'Undead and heavies ignore coins. Looters who reach the gate rob your vault.', kws: ['gold'] },
};
/** the five reactions, in the order the Codex lists them (texts in KEYWORDS) */
export const REACTIONS: { kw: string; els: [ElementId, ElementId]; how: string }[] = [
  { kw: 'steam', els: ['fire', 'frost'], how: 'Fire + ice' },
  { kw: 'flashfire', els: ['fire', 'poison'], how: 'Fire + infected ground' },
  { kw: 'shatter', els: ['frost', 'gravity'], how: 'Frost + any knockback' },
  { kw: 'livewire', els: ['lightning', 'frost'], how: 'Lightning + wet or chilled foes' },
  { kw: 'grounding', els: ['gravity', 'fire'], how: 'Gravity + flyers' },
];
const ELEMENT_LINE = Object.fromEntries(Object.entries(ELEMENT_GUIDE).map(([e, x]) => [e, { line: x.does, kws: x.kws }])) as Record<ElementId, PartLine>;
const DELIVERY_LINE: Record<DeliveryId, PartLine> = {
  bolt:   { line: 'Sprays a fast stream of small bolts', kws: [] },
  cannon: { line: 'Lobs a heavy orb that bursts on landing', kws: ['area', 'knockback'] },
  beam:   { line: 'Holds a beam on one foe; damage ramps up', kws: ['ramp'] },
  arc:    { line: 'Instantly zaps a foe and chains to 2 more', kws: ['chain'] },
  nova:   { line: 'Pulses damage in a ring around itself', kws: ['area'] },
  mine:   { line: 'Drops mines on the road that blow up', kws: ['area'] },
  summon: { line: 'Sends out familiars that hunt the horde', kws: ['pierce'] },
  meteor: { line: 'Drops a meteor on the biggest crowd', kws: ['area'] },
  prism:  { line: 'Never fires: bends the shots of towers routed into it', kws: ['refract', 'route'] },
};
const WHEN_LINE: Record<TriggerWhen, PartLine> = {
  none:    { line: 'No bonus cast', kws: [] },
  hit:     { line: `${Math.round(TRIGGER_WHEN.hit.chance * 100)}% of hits fire the bonus cast`, kws: ['bonus'] },
  kill:    { line: 'Every kill fires the bonus cast', kws: ['bonus'] },
  crit:    { line: 'Every critical hit fires the bonus cast', kws: ['bonus', 'crit'] },
  timer:   { line: `Fires the bonus cast every ${TRIGGER_WHEN.timer.cd}s at the biggest crowd`, kws: ['bonus'] },
  shatter: { line: 'Each frozen foe it kills fires the bonus cast', kws: ['bonus', 'freeze', 'shatter'] },
};
const WHAT_LINE: Record<TriggerWhat, PartLine> = {
  recast:      { line: "Fires this tower's own shot again from there", kws: [] },
  nova:        { line: 'A 4m blast of the tower\'s element', kws: ['area'] },
  singularity: { line: 'Opens a black hole for 2.5s', kws: ['blackhole'] },
  meteor:      { line: 'Drops a meteor (×3 damage) after 0.6s', kws: ['area'] },
  chain:       { line: 'Lightning arcs through 5 foes', kws: ['chain'] },
  shards:      { line: 'Bursts a ring of 8 shards outward', kws: [] },
};

/** What a modifier does inside a Prism Lens (src/sim/refraction.ts applyLens), measured from lensOf. */
function lensModLine(m: ModId): PartLine {
  const why = LENS_INERT[m];
  if (why) return { line: `Does nothing in a lens: ${why}`, kws: [] };
  const L = lensOf({ ...BASE, delivery: 'prism', mods: [m] });
  switch (m) {
    case 'split': return { line: `Fans each refracted shot into ${L.fan} (${Math.round(FAN_SHARE * 100)}% each) at different foes`, kws: ['fan'], num: `×${L.fan}` };
    case 'multishot': return { line: `Fans each refracted shot into ${L.fan} (${Math.round(FAN_SHARE * 100)}% each)`, kws: ['fan'], num: `×${L.fan}` };
    case 'overcharge': case 'giant': return { line: `Refracted shots deal ${pct(L.damageMul - 1)}${m === 'giant' ? ', grow ×2 and knock foes back' : ''}`, kws: m === 'giant' ? ['knockback'] : [], num: pct(L.damageMul - 1) };
    case 'rapid': return { line: `Refracted shots fly ${pct(L.speedMul - 1)} faster`, kws: [] };
    case 'explosive': return { line: 'Refracted shots explode (3m, or bigger blasts)', kws: ['area'], num: '3m' };
    case 'pierce': return { line: `Refracted shots pierce ${L.pierce} more foes`, kws: ['pierce'], num: `+${L.pierce}` };
    case 'bounce': return { line: `Refracted shots bounce ${L.bounce} more times`, kws: ['bounce'], num: `+${L.bounce}` };
    case 'chain': return { line: `Refracted hits arc to ${L.chain} more foes`, kws: ['chain'], num: `+${L.chain}` };
    case 'homing': return { line: 'Refracted shots curve into foes', kws: ['homing'] };
    case 'lingering': return { line: `Refracted impacts leave ${L.lingering}s of ground`, kws: ['field'], num: `${L.lingering}s` };
    case 'accelerate': return { line: 'Refracted shots speed up and hit harder (lobbed shells just land harder)', kws: [] };
    case 'growing': return { line: `Refracted shots grow up to ×${L.growing}`, kws: [], num: `×${L.growing}` };
    case 'serrated': return { line: `Refracted hits bleed: ${Math.round(L.bleed * 100)}% of the hit a second, stacking`, kws: ['bleed'] };
    case 'hex': return { line: `Refracted hits lay ${L.curse} curse: +6% damage taken each`, kws: ['curse'] };
    case 'catalyst': return { line: `Every ${L.catalyst}th refracted hit detonates its burns, venom and bleeds`, kws: ['detonate'] };
    case 'duplicate': return { line: `${Math.round(L.twin * 100)}% of refracted shots gain a full-strength twin`, kws: ['twin'] };
    case 'resonator': return { line: 'Towers within 14m: +20% damage, +10% rate (refracted shots: +20% Focus)', kws: ['aura'] };
    default: return { line: MODS[m].blurb, kws: [] };
  }
}

/** One-liner for a modifier, numbers measured by compiling a probe recipe with and without it. */
function modLine(m: ModId, d: DeliveryId): PartLine {
  if (d === 'prism') return lensModLine(m);
  const r0 = { ...BASE, delivery: d }, r1 = { ...r0, mods: [m] };
  const a = plain(r0), b = plain(r1);
  switch (m) {
    case 'split':      return { line: `Breaks into ${b.split} copies on impact (half damage)`, kws: ['split', 'payload'], num: `×${b.split}` };
    case 'multishot':  return { line: d === 'beam' ? `Forks the beam to +${b.projectiles - a.projectiles} more foes` : d === 'arc' ? `Zaps +${b.projectiles - a.projectiles} extra foes at once` : `Fires +${b.projectiles - a.projectiles} extra shots in a fan`, kws: [], num: `+${b.projectiles - a.projectiles}` };
    case 'pierce':     if (d === 'summon') return { line: `Familiars bite ${b.pierce - a.pierce} more foes before they fade`, kws: [], num: `+${b.pierce - a.pierce}` };
      return { line: `Passes through ${b.pierce - a.pierce} more foes${b.aoe > 0 ? '' : `, +${CROWD.lance * 100}% damage per foe passed`}; ignores ${CROWD.lancePierce * 100}% of armour`, kws: ['pierce'], num: `+${b.pierce - a.pierce}` };
    case 'bounce':     if (d === 'summon') return { line: `Familiars bite ${b.bounce - a.bounce} more foes before they fade`, kws: [], num: `+${b.bounce - a.bounce}` };
      return { line: `Ricochets to ${b.bounce - a.bounce} more foes${b.aoe > 0 ? '' : `, +${CROWD.lance * 100}% damage per bounce`}`, kws: ['bounce'], num: `+${b.bounce - a.bounce}` };
    case 'chain':      return { line: `Each hit arcs to ${b.chain - a.chain} more foes`, kws: ['chain'], num: `+${b.chain - a.chain}` };
    case 'return':     return { line: 'Shots fly back and hit everything again', kws: [] };
    case 'orbit':      return { line: d === 'beam' ? 'The beam sweeps round like a lighthouse' : 'Shots circle the tower for 6s', kws: [] };
    case 'accelerate': return { line: d === 'beam' ? 'The beam ramps up 3× faster' : d === 'cannon' ? 'Orbs land harder the longer they fly' : 'Shots speed up; faster shots hit harder', kws: d === 'beam' ? ['ramp'] : [] };
    case 'homing':     return { line: 'Shots hunt the tower\'s chosen foe, then the nearest left; +35% damage', kws: ['homing'] };
    case 'explosive':  return { line: a.aoe ? `Bigger blasts: area ${n1(a.aoe)}→${n1(b.aoe)}m` : `Every hit explodes (${n1(b.aoe)}m area)`, kws: ['area'], num: `${n1(b.aoe)}m` };
    case 'growing':    return { line: `Shots grow up to ×${b.growing} size and damage`, kws: [], num: `×${b.growing}` };
    case 'overcharge': return { line: `${pct(b.damage / a.damage - 1)} damage, ${pct(b.rate / a.rate - 1)} fire rate`, kws: [], num: pct(b.damage / a.damage - 1) };
    case 'rapid':      return { line: `${pct(b.rate / a.rate - 1)} fire rate, ${pct(b.damage / a.damage - 1)} damage`, kws: [], num: pct(b.rate / a.rate - 1) };
    case 'giant':      return { line: `Huge shots: ${pct(b.damage / a.damage - 1)} damage, knocks foes back`, kws: ['knockback'], num: pct(b.damage / a.damage - 1) };
    case 'lingering':  return { line: `Impacts leave ${b.lingering}s of elemental ground`, kws: ['field'], num: `${b.lingering}s` };
    case 'duplicate':  return { line: d === 'summon' ? 'Familiars split in two when they kill' : '25% chance to fire a twin shot', kws: ['twin'] };
    case 'shatter':    return { line: 'Its kills burst into 6 shards (30% of max HP)', kws: ['shatter'] };
    case 'resonator':  return { line: 'Towers within 14m: +20% damage, +10% rate. This one −25%', kws: ['aura'] };
    case 'vortex':     return { line: `Every ${b.vortexEvery}th shot is a black hole`, kws: ['blackhole'] };
    case 'longshot':   return { line: `Sniper: ×${n1(b.damage / a.damage)} damage, ${pct(b.range / a.range - 1)} range, ${pct(b.rate / a.rate - 1)} rate; ignores armour, +${Math.round(b.eliteCrit * 100)}% crit on elites, ×2 on foes below a third of their health`, kws: ['armor', 'elite', 'crit'], num: `×${n1(b.damage / a.damage)}` };
    case 'rail':       return { line: 'Bolts become instant rails through every foe in line', kws: ['rail'] };
    case 'spinup':     return { line: `Machine gun: winds up to ×${n1(b.rate / a.rate)} rate sustained, ${pct(b.damage / a.damage - 1)} damage, chips armour, sprays the crowd`, kws: ['spin'], num: `×${n1(b.rate / a.rate)}` };
    case 'serrated':   return { line: 'Hits make foes Bleed, faster while they walk', kws: ['bleed'] };
    case 'hex':        return { line: `Hits Curse: +${Math.round(100 * 0.06)}% damage taken per stack, up to +60%`, kws: ['curse'] };
    case 'catalyst':   return { line: `Every ${b.catalystEvery}th hit detonates the foe's burn, venom and bleed at once`, kws: ['detonate'] };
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
    range: d === 'nova' ? s.aoe : s.range,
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
  nova: ['Pulses', 'pulse'], mine: ['Lays', 'mine'], summon: ['Summons', 'familiar'], meteor: ['Calls', 'meteor'], prism: ['Bends', 'shot'],
};
const ELEMENT_ADJ: Record<ElementId, string> = { fire: 'fire', frost: 'frost', lightning: 'lightning', gravity: 'gravity', poison: 'venom', arcane: 'arcane', gold: 'gold' };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : w.endsWith('s') ? 'es' : 's'}`;

export interface Explanation { sentence: string; flow: FlowStep[]; stats: TowerStats }

/** A Prism Lens fires nothing: its sentence and flow are what it does to a routed shot (src/sim/refraction.ts). */
function explainLens(r: Recipe, s: TowerStats): Explanation {
  const L = lensOf(r);
  const live = r.mods.filter((m) => !LENS_INERT[m]);
  const flow: FlowStep[] = [{ icon: 'd-prism', label: 'Routed shot in', kw: 'route', kind: 'fire' }, { icon: 'e-' + r.element, label: `Becomes ${ELEMENT_ADJ[r.element]}`, kw: 'refract', kind: 'move' }];
  for (const m of [...new Set(live)]) flow.push({ icon: 'm-' + m, label: MODS[m].name, kw: m === 'split' || m === 'multishot' ? 'fan' : undefined, kind: m === 'split' || m === 'multishot' ? 'spread' : 'hit' });
  flow.push({ icon: 'level', label: `Focus ${pct(L.focus * L.damageMul - 1)}`, kind: 'hit' });
  flow.push({ icon: 'target', label: L.fan > 1 ? `Out ×${L.fan} to foes` : 'Out to its target', kind: 'end' });
  const sentence = `Never fires. Every shot routed into it ${lensLine(r)}, then flies on to this lens's target (${n1(s.range)}m) or the next Prism.`;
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
  if (works('accelerate')) { adj.push(d === 'beam' ? 'fast-ramping' : 'accelerating'); flow.push({ icon: 'm-accelerate', label: d === 'beam' ? 'Fast ramp' : 'Speed up', kw: d === 'beam' ? 'ramp' : undefined, kind: 'move' }); }
  if (works('growing')) { adj.push('swelling'); flow.push({ icon: 'm-growing', label: `Grow ×${s.growing}`, kind: 'move' }); }
  const orbit = works('orbit');
  if (orbit) flow.push({ icon: 'm-orbit', label: d === 'beam' ? 'Sweep' : 'Orbit 6s', kind: 'move' });
  const what = [...adj, el].join(' ');
  const a1 = (w: string) => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;
  let head: string;
  if (d === 'nova') head = `Pulses ${what} damage in a ${n1(s.aoe)}m ring`;
  else if (d === 'arc') head = `Zaps ${n > 1 ? `${n} foes` : 'a foe'} with ${what}`;
  else if (d === 'beam') head = orbit ? `Sweeps ${n > 1 ? `${n} ${what} beams` : a1(`${what} beam`)} round the tower` : `Holds ${a1(`${what} beam`)} on a foe, ramping up`;
  else head = `${verb} ${n > 1 ? `${n} ${what} ${noun}s` : a1(`${what} ${noun}`)}${orbit ? ' that circle the tower' : ''}`;
  flow.unshift({ icon: 'd-' + d, label: d === 'nova' ? `Pulse ${n1(s.aoe)}m` : `${verb.replace(/s$/, '')}${n > 1 ? ` ×${n}` : ''}`, kind: 'fire' });
  clauses.push(head);

  // 3. hit (singular verbs: "that pierces…" for one shot, "; each pierces…" for many)
  const hitParts: string[] = [];
  const blast = s.aoe > 0 && d !== 'nova' && !inertReason(r, 'explosive', s);
  flow.push({ icon: 'e-' + r.element, label: blast ? `Blast ${n1(s.aoe)}m` : 'Hit', kw: blast ? 'area' : ELEMENT_LINE[r.element].kws[0], kind: 'hit' });
  if (blast) hitParts.push(`bursts in a ${n1(s.aoe)}m blast`);
  if (s.pierce > 0 && !INERT.pierce?.[d]) { hitParts.push(d === 'beam' ? 'burns through every foe in line' : `pierces ${plural(Math.round(s.pierce), 'foe')}`); flow.push({ icon: 'm-pierce', label: d === 'beam' ? 'Pierce line' : `Pierce ${Math.round(s.pierce)}`, kw: 'pierce', kind: 'spread' }); }
  if (s.bounce > 0 && !INERT.bounce?.[d]) { hitParts.push(`bounces ${Math.round(s.bounce)} times`); flow.push({ icon: 'm-bounce', label: `Bounce ${Math.round(s.bounce)}`, kw: 'bounce', kind: 'spread' }); }
  if (chain > 0) { hitParts.push(d === 'nova' ? `sometimes arcs to ${plural(chain, 'more foe')}` : `chains to ${plural(chain, 'more foe')}`); flow.push({ icon: 'm-chain', label: `Chain ${chain}`, kw: 'chain', kind: 'spread' }); }
  let payloadClause = '';
  if (s.split > 0 && !inertReason(r, 'split', s)) {
    const total = Array.from({ length: s.splitDepth }, (_, k) => Math.pow(s.split, k + 1)).reduce((a, b) => a + b, 0);
    hitParts.push(d === 'beam' ? `forks to ${s.split * s.splitDepth} more foes` : d === 'nova' ? `throws ${s.split * 2 * s.splitDepth} shards` : `splits into ${s.split}${s.splitDepth > 1 ? `, and those split again (${total} copies)` : ''}`);
    flow.push({ icon: 'm-split', label: s.splitDepth > 1 ? `Split ×${s.split}, ${s.splitDepth} deep` : `Split ×${s.split}`, kw: 'split', kind: 'spread' });
    if (s.payload) {
      const names = s.payload.mods.map((m) => MODS[m].name);
      payloadClause = `the copies carry ${joinAnd(names)}`;
      flow.push({ icon: 'm-' + s.payload.mods[0], label: `Copies: ${names.join(', ')}`, kw: 'payload', kind: 'spread' });
    }
  }
  if (works('return')) { hitParts.push('flies back for a second pass'); flow.push({ icon: 'm-return', label: 'Return', kind: 'spread' }); }
  if (s.lingering > 0 && !inertReason(r, 'lingering', s)) { hitParts.push(`leaves ${s.lingering}s of ${ELEMENT_ADJ[r.element]} ground`); flow.push({ icon: 'm-lingering', label: `Field ${s.lingering}s`, kw: 'field', kind: 'spread' }); }
  if (hitParts.length) {
    if (n > 1 || d === 'nova' || d === 'arc' || (d === 'beam' && orbit)) clauses.push(`each ${d === 'arc' ? 'zap' : noun} ${joinAnd(hitParts)}`);
    else clauses[0] += ` that ${joinAnd(hitParts)}`;
  }
  if (payloadClause) clauses.push(payloadClause);

  // 4. extras
  if (works('vortex')) { clauses.push(`every ${s.vortexEvery}th ${d === 'beam' ? 'burst' : noun} becomes a black hole`); flow.push({ icon: 'm-vortex', label: `Every ${s.vortexEvery}th: black hole`, kw: 'blackhole', kind: 'bonus' }); }
  if (works('duplicate')) { clauses.push(d === 'summon' ? 'familiars split in two when they kill' : '25% of shots fire a twin'); flow.push({ icon: 'm-duplicate', label: d === 'summon' ? 'Kill: split' : 'Twin 25%', kw: 'twin', kind: 'bonus' }); }
  if (s.rail > 0) { clauses[0] = clauses[0].replace(/bolts?/, (w) => (w === 'bolt' ? 'rail' : 'rails')); clauses.push(`each rail strikes every foe in line out to ${Math.round(s.range * 1.15)}m`); flow.push({ icon: 'm-rail', label: 'Rail line', kw: 'rail', kind: 'spread' }); }
  if (s.spinup) { clauses.push(`its barrels spin up to ${n1((s.rate * SPIN.max) / SPIN_AVG)} shots/s and spray the crowd, venting after 4s flat out`); flow.unshift({ icon: 'm-spinup', label: 'Spin-up', kw: 'spin', kind: 'move' }); }
  if (s.armorPierce > 0) { clauses.push(`ignores ${s.armorPierce > 0.99 ? '' : `${Math.round(s.armorPierce * 100)}% of `}armour${s.eliteCrit > 0 ? ` and crits elites ${Math.round(Math.min(0.95, s.crit + s.eliteCrit) * 100)}% of the time` : ''}${s.execute > 0 ? `, and hits the badly wounded ×${1 + s.execute}` : ''}`); flow.push({ icon: 'm-longshot', label: 'Armour pierce', kw: 'armor', kind: 'hit' }); }
  if (s.bleed > 0) { clauses.push('hits make foes bleed'); flow.push({ icon: 'm-serrated', label: 'Bleed', kw: 'bleed', kind: 'hit' }); }
  if (s.curse > 0) { clauses.push(`hits curse foes to take up to +${Math.round(AFFLICT.curseMax * AFFLICT.curseAmp * 100)}% damage from everything`); flow.push({ icon: 'm-hex', label: 'Curse', kw: 'curse', kind: 'hit' }); }
  if (s.catalystEvery > 0) { clauses.push(`every ${s.catalystEvery}th hit detonates its afflictions`); flow.push({ icon: 'm-catalyst', label: `Every ${s.catalystEvery}th: detonate`, kw: 'detonate', kind: 'bonus' }); }
  if (r.mods.includes('shatter')) { clauses.push('its kills burst into 6 shards'); flow.push({ icon: 'm-shatter', label: 'Kill: 6 shards', kw: 'shatter', kind: 'end' }); }
  if (r.when !== 'none' && !whenInertReason(r)) {
    const w = TRIGGER_WHEN[r.when], x = TRIGGER_WHAT[r.what];
    const whenTxt: Record<TriggerWhen, string> = { none: '', hit: `on ${Math.round(s.trigger.chance * 100)}% of hits`, kill: 'on every kill', crit: 'on every crit', timer: `every ${s.trigger.cd}s`, shatter: 'when a frozen foe dies' };
    const whatTxt: Record<TriggerWhat, string> = { recast: 'fires again from there', nova: `casts a ${ELEMENT_ADJ[r.element]} nova`, singularity: 'opens a black hole', meteor: 'drops a meteor', chain: 'lashes lightning through 5 foes', shards: 'bursts a ring of shards' };
    clauses.push(`${whenTxt[r.when]}, ${whatTxt[r.what]}`);
    flow.push({ icon: 'w-' + r.when, label: w.name, kw: 'bonus', kind: 'bonus' });
    flow.push({ icon: 'x-' + r.what, label: x.name, kind: 'bonus' });
  }
  if (r.mods.includes('resonator')) clauses.push('it also powers up nearby towers');
  if (r.target && r.target !== defaultTarget(d)) clauses.push(`it aims at ${TARGET_AIM[r.target]} first`);
  const sentence = clauses.map((c, i) => (i === 0 ? c : c.charAt(0).toLowerCase() + c.slice(1))).join('; ') + '.';
  return { sentence, flow, stats: s };
}
const TARGET_AIM: Record<TargetMode, string> = {
  first: 'the foe furthest along', last: 'the tail of the horde', strong: 'the healthiest foe', weak: 'the most wounded foe',
  elite: 'elites and bosses', air: 'flyers', fast: 'the fastest foe', cluster: 'the thickest crowd',
  fortress: 'whatever is nearest the Heart', afflicted: 'the most afflicted foe', close: 'the nearest foe', carrier: 'foes equipped against your elements',
};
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
  out.push({ kind: 'hint', title: 'Route guns into it', text: 'Build a Gatling, Siege Orb, Tesla or Focus Lens within reach: it routes into the nearest Prism by itself. Use Route on the tower panel to rewire.', icon: 'd-prism', kw: 'route' });
  if (L.fan > 1) out.push({ kind: 'mult', title: `Fan ×${L.fan}`, text: `Every refracted shot leaves as ${L.fan} copies at ${Math.round(FAN_SHARE * 100)}% each: ${Math.round(L.fan * FAN_SHARE * 100)}% total damage, spread over the crowd.`, icon: 'm-split', kw: 'fan' });
  out.push({ kind: 'hint', title: 'Vary a chain', text: `In a chain, each Prism adds +${Math.round(RICH * 100)}% damage for every different modifier earlier Prisms gave the shot, and +${Math.round(FRESH * 100)}% if it brings a new element. Put the Prism with the most modifiers first.`, icon: 'route', kw: 'route' });
  out.push({ kind: 'combo', title: 'Element swap', text: `Shots leave as ${ELEMENT_ADJ[r.element]} and keep their old element: route a fire gun through a frost lens to make Steam.`, icon: 'e-' + r.element, kw: 'steam' });
  r.mods.forEach((m, i) => { const why = LENS_INERT[m]; if (why) out.push({ kind: 'warn', title: `${MODS[m].name} does nothing`, text: `In a Prism Lens: ${why}.`, icon: 'm-' + m, mod: i }); });
  if (r.when !== 'none') out.push({ kind: 'warn', title: `${TRIGGER_WHEN[r.when].name} never fires`, text: 'A lens fires no shot of its own. The source tower\'s trigger still fires on every refracted hit.', icon: 'w-' + r.when });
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
  if (E.has('fire') && E.has('frost')) out.push({ kind: 'combo', title: 'Steam', text: 'Fire on ice makes fog that wets and slows foes.', icon: 'e-frost', kw: 'steam' });
  if (E.has('fire') && E.has('poison')) out.push({ kind: 'combo', title: 'Flashfire', text: 'Fire races along infected ground.', icon: 'e-fire', kw: 'flashfire' });
  if (E.has('frost') && force) out.push({ kind: 'combo', title: 'Shatter', text: 'It freezes foes and breaks them itself.', icon: 'w-shatter', kw: 'shatter' });
  else if (E.has('frost')) out.push({ kind: 'hint', title: 'Needs a hammer', text: 'Pair it with a Siege Orb, Colossus or gravity tower to shatter its statues.', icon: 'w-shatter', kw: 'shatter' });
  if (E.has('lightning') && E.has('frost')) out.push({ kind: 'combo', title: 'Live Wire', text: 'Chilled foes carry its lightning twice as far.', icon: 'e-lightning', kw: 'livewire' });
  if (E.has('gravity') && (E.has('fire') || E.has('frost') || E.has('poison'))) out.push({ kind: 'combo', title: 'Grounding', text: 'Gravity drags flyers down onto its burning, icy or infected ground.', icon: 'e-gravity', kw: 'grounding' });
  if (E.has('lightning') && E.has('gravity')) out.push({ kind: 'combo', title: 'Gauss', text: 'Gravity lifts foes, lightning slams them down for +80%.', icon: 'e-lightning', kw: 'gauss' });

  // multipliers
  const works = (m: ModId) => r.mods.includes(m) && !inertReason(r, m, s);
  const shots = r.delivery === 'nova' ? 1 : s.projectiles;
  if (s.split && !inertReason(r, 'split', s)) {
    let copies = 0, layer = 1;
    for (let k = 0; k < s.splitDepth; k++) { layer *= s.split; copies += layer; }
    if (shots > 1 && r.delivery !== 'beam') out.push({ kind: 'mult', title: `${shots} shots × ${copies} copies`, text: `Every shot splits, so one volley throws up to ${shots * (1 + copies)} projectiles.`, icon: 'm-split', kw: 'split' });
    else if (s.splitDepth > 1) out.push({ kind: 'mult', title: `Split ×${s.split}, ${s.splitDepth} deep`, text: `Copies split again: ${copies} copies from one shot.`, icon: 'm-split', kw: 'split' });
    if (s.payload) out.push({ kind: 'mult', title: 'Payload armed', text: `Copies carry ${s.payload.mods.map((m) => MODS[m].name).join(', ')} at +25%.`, icon: 'm-' + s.payload.mods[0], kw: 'payload' });
    else if (r.delivery !== 'beam') out.push({ kind: 'hint', title: 'Arm the copies', text: 'Modifiers placed after Fracture power the copies at +25%.', icon: 'm-split', kw: 'payload' });
  }
  const chain = s.chain;
  if (chain > 0 && shots > 1 && (r.delivery === 'bolt' || r.delivery === 'arc' || r.delivery === 'summon')) out.push({ kind: 'mult', title: `${shots} shots × ${chain} jump${chain === 1 ? '' : 's'}`, text: `Every shot chains: up to ${Math.round(targetsPerShot(r, s))} foes per volley.`, icon: 'm-chain', kw: 'chain' });
  const st = netStats(r, compile);
  if (st.bonusPerSec >= 0.5) out.push({ kind: 'mult', title: `~${n1(st.bonusPerSec)} bonus casts/s`, text: `${TRIGGER_WHEN[r.when].name} fires ${TRIGGER_WHAT[r.what].name} often while it has targets.`, icon: 'w-' + r.when, kw: 'bonus' });
  if (E.has('frost') && r.mods.includes('shatter')) out.push({ kind: 'combo', title: 'Frostburst', text: 'Frozen foes it kills throw 6 frost shards.', icon: 'm-shatter', kw: 'shatter' });
  if (s.catalystEvery > 0 && !(E.has('fire') || E.has('poison') || s.bleed > 0)) out.push({ kind: 'warn', title: 'Nothing to detonate', text: 'Catalyst cashes in burn, venom and bleed. Add Ember, Blight or Serrated Edge, or pair it with a tower that does.', icon: 'm-catalyst', kw: 'detonate' });
  if (s.catalystEvery > 0 && s.bleed > 0) out.push({ kind: 'combo', title: 'Bloodletting', text: 'Serrated stacks Bleed, Catalyst cashes it in every few hits.', icon: 'm-catalyst', kw: 'detonate' });
  if (s.curse > 0 && s.catalystEvery > 0) out.push({ kind: 'combo', title: 'Doom', text: 'Each Curse stack adds +10% to the detonation.', icon: 'm-hex', kw: 'curse' });
  if (s.rail > 0 && s.armorPierce > 0) out.push({ kind: 'combo', title: 'Gauss rifle', text: 'An armour-piercing rail through the whole line.', icon: 'm-rail', kw: 'rail' });
  if (s.spinup && r.mods.includes('longshot')) out.push({ kind: 'hint', title: 'Mixed signals', text: 'Longshot slows the barrels that Spin-Up speeds up; both still work.', icon: 'm-spinup' });
  if (E.has('arcane') && r.when === 'crit' && !whenInertReason(r)) out.push({ kind: 'combo', title: 'Crit engine', text: `${Math.round(s.crit * 100)}% crit chance feeds On Crit.`, icon: 'e-arcane', kw: 'crit' });

  // warnings: parts that do nothing here
  r.mods.forEach((m, i) => {
    const why = inertReason(r, m, s);
    if (why) out.push({ kind: 'warn', title: `${MODS[m].name} does nothing`, text: `On ${DELIVERIES[r.delivery].name}: ${why}.`, icon: 'm-' + m, mod: i });
  });
  const wi = whenInertReason(r);
  if (wi) out.push({ kind: 'warn', title: `${TRIGGER_WHEN[r.when].name} never fires`, text: `On ${DELIVERIES[r.delivery].name}: ${wi}.`, icon: 'w-' + r.when });
  if (r.when === 'shatter' && !E.has('frost')) out.push({ kind: 'warn', title: 'Needs frozen foes', text: 'On Shatter only fires when a frozen foe dies. Add Frost, or freeze them with another tower.', icon: 'w-shatter', kw: 'freeze' });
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
  for (const x of Object.keys(TRIGGER_WHAT) as TriggerWhat[]) if (x !== r.what) tries.push([{ ...r, what: x, when: r.when === 'none' ? 'kill' : r.when }, `Bonus cast ${TRIGGER_WHAT[x].name}`]);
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
    return ({ bolt: 'Rapid fire', cannon: `Lobbed blast`, beam: 'Ramping beam', arc: 'Instant chain', nova: 'Ring pulse', mine: 'Road mines', summon: 'Hunting pets', meteor: 'Crowd strike', prism: 'Bends shots' } as Record<DeliveryId, string>)[id as DeliveryId] + ` · ${x.range}m`;
  }
  if (cat === 'element') return ({ fire: 'Stops foes', frost: 'Freezes · blocks', lightning: 'Chains · speeds towers', gravity: 'Throws foes', poison: 'Spreads · grows', arcane: 'Sends back · crits', gold: 'Lures with coins' } as Record<ElementId, string>)[id as ElementId];
  if (cat === 'when') return ({ none: 'Off', hit: `${Math.round(TRIGGER_WHEN.hit.chance * 100)}% of hits`, kill: 'Every kill', crit: 'Every crit', timer: `Every ${TRIGGER_WHEN.timer.cd}s`, shatter: 'Frozen kill' } as Record<TriggerWhen, string>)[id as TriggerWhen];
  if (cat === 'what') return ({ recast: 'Shoot again', nova: '4m blast', singularity: 'Black hole', meteor: 'Meteor ×3', chain: 'Arc 5 foes', shards: '8 shards' } as Record<TriggerWhat, string>)[id as TriggerWhat];
  const m = id as ModId;
  const r0: Recipe = { ...BASE, delivery: d }, a = plain(r0), b = plain({ ...r0, mods: [m] });
  switch (m) {
    case 'split': return `Split ×${b.split}`;
    case 'multishot': return `+${b.projectiles - a.projectiles} shots`;
    case 'pierce': return `Pierce +${b.pierce - a.pierce}`;
    case 'bounce': return `Bounce +${b.bounce - a.bounce}`;
    case 'chain': return `Chain +${b.chain - a.chain}`;
    case 'return': return 'Flies back';
    case 'orbit': return d === 'beam' ? 'Sweeping beam' : 'Circles tower';
    case 'accelerate': return d === 'beam' ? 'Ramp ×3 faster' : 'Speeds up';
    case 'homing': return 'Seeks foes';
    case 'explosive': return a.aoe ? `Blast ×${n1(b.aoe / a.aoe)}` : `Blast ${n1(b.aoe)}m`;
    case 'growing': return `Grows ×${b.growing}`;
    case 'overcharge': return `${pct(b.damage / a.damage - 1)} dmg, ${pct(b.rate / a.rate - 1)} rate`;
    case 'rapid': return `${pct(b.rate / a.rate - 1)} rate, ${pct(b.damage / a.damage - 1)} dmg`;
    case 'giant': return `${pct(b.damage / a.damage - 1)} dmg · knock`;
    case 'lingering': return `Field ${b.lingering}s`;
    case 'duplicate': return d === 'summon' ? 'Pets multiply' : 'Twin 25%';
    case 'shatter': return 'Kills → 6 shards';
    case 'resonator': return 'Aura +20% dmg';
    case 'vortex': return `${b.vortexEvery}th shot: hole`;
    case 'longshot': return `Sniper ×${n1(b.damage / a.damage)} dmg`;
    case 'rail': return 'Rail line';
    case 'spinup': return `Spin-up ×${n1(b.rate / a.rate)} rate`;
    case 'serrated': return 'Bleed';
    case 'hex': return 'Curse +6%/stack';
    case 'catalyst': return `${b.catalystEvery}th hit: detonate`;
  }
}
