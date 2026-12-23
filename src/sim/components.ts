// The Arcane Forge's parts list. A tower is one Delivery + one Element (+ optional
// grafted second element) + Modifiers + a Trigger that fires a bonus cast.
// Every number here feeds `compileRecipe` in recipe.ts; nothing is balanced to be fair.

/**
 * The second round of rune rules (docs/design/runes.md) and four relics. All on; for tests and balance runs SLOTS=0, VOLLEY=0 and
 * so on turn one off, and RUNES2=0 (in the browser ?runes2=0) all but the relics. The texts follow.
 */
const only = (k: string) => (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[k] !== '0';
const PACKAGE = only('RUNES2') && !(typeof location !== 'undefined' && /[?&]runes2=0/.test(location.search ?? ''));
const trial = (k: string) => PACKAGE && only(k);
export const RUNES = { /** five modifier slots at most, not seven */ slots: trial('SLOTS'), /** every shot of a Volley needs its own enemy */ volley: trial('VOLLEY'), /** one enemy takes the full Longshot */ longshot: trial('LONGSHOT'),
  /** the enemies a Conductor's arcs reach take more for a while */ conductor: trial('CONDUCTOR'), /** a Detonator is stronger the more its blast catches */ detonator: trial('DETONATOR'),
  /** a Fracture's pieces make enemies limp */ fracture: trial('FRACTURE'), /** a Ricochet hits harder with every bounce */ ricochet: trial('RICOCHET'),
  /** Mitosis is one more shot, not one more hit in the crowd */ mitosis: trial('MITOSIS'), /** a Resonance Crystal costs its own tower nothing */ resonance: trial('RESONANCE'),
  /** armour counts against burns, poison and wounds */ sear: trial('SEAR'),
  /** cold makes armour brittle */ brittle: trial('BRITTLE'), /** critical hits of Arcane find the gap in armour */ gap: trial('GAP'), /** gold shakes coins out of big enemies again and again */ ransom: trial('RANSOM'),
  /** a Ramjet's hits gain with the distance from the tower, nothing else */ ramjet: trial('RAMJET'), /** a Catalyst wants several afflictions at once */ catalyst: trial('CATALYST'),
  /** gravity crushes a heavy enemy with the crowd around it */ crush: trial('CRUSH'), /** a Seeker's orb goes for the thick of the crowd */ seeker: trial('SEEKER'),
  /** a Halo on a Focus Lens is a ring of light beside its beam */ halo: trial('HALO'),
  /** the path of Ruin counts what elements do, not bleeding and Hex Mark */ ruin: trial('RUIN'), /** a Tesla's weak first jump stays weak with a Longshot */ jolt: trial('JOLT'),
  /** a Rail Slug keeps more of its damage on the way through */ line: trial('LINE'), /** Fracture's pieces hit a lone heavy enemy again */ again: trial('AGAIN'),
  /** a Seeker hits harder */ seek: trial('SEEK'), /** a Volley with a Seeker: every shot needs its own enemy as well */ lone: trial('LONE'),
  /** a Halo's shot does less to an enemy with every lap */ wane: trial('WANE'), /** a shot that can both bounce and pierce bounces first */ leap: trial('LEAP'),
  /** a Kiln's Longshot spares nobody, and Mitosis there splits on every kill while the pack is small */ litter: trial('LITTER'),
  /** relics and a Keystone. Plague Censer: whoever dies poisoned bursts */ censer: only('CENSER'), /** Eternal Pyre: fires never go out */ pyre: only('PYRE'),
  /** Twin Souls: familiars come in pairs */ twins: only('TWINS'), /** Echo Chamber: bonus effects hit twice as hard as well */ echo: only('ECHO') };

export type DeliveryId = 'bolt' | 'cannon' | 'beam' | 'arc' | 'nova' | 'mine' | 'summon' | 'meteor' | 'harpoon' | 'boulder' | 'spring' | 'wrecker' | 'prism';
export type ElementId = 'fire' | 'frost' | 'lightning' | 'gravity' | 'poison' | 'arcane' | 'gold';
export type ModId =
  | 'split' | 'multishot' | 'pierce' | 'bounce' | 'chain' | 'return' | 'orbit' | 'accelerate'
  | 'homing' | 'explosive' | 'growing' | 'overcharge' | 'rapid' | 'giant' | 'lingering' | 'duplicate'
  | 'shatter' | 'vortex' | 'resonator'
  // archetype parts: sniper, machine gun, afflictions (docs/design/archetypes.md)
  | 'longshot' | 'rail' | 'spinup' | 'serrated' | 'hex' | 'catalyst';
export type TriggerWhen = 'none' | 'hit' | 'kill' | 'crit' | 'timer' | 'shatter';
export type TriggerWhat = 'recast' | 'nova' | 'singularity' | 'meteor' | 'chain' | 'shards';

export interface Recipe {
  delivery: DeliveryId;
  element: ElementId;
  element2?: ElementId; // from grafting
  mods: ModId[];
  when: TriggerWhen;
  what: TriggerWhat;
  /** targeting priority the tower is built with (the tower panel can still change it); default per delivery */
  target?: TargetMode;
}

/** Who a tower shoots first. Part of the recipe (the forge's fifth stage) and cycled on the tower panel. */
export type TargetMode = 'auto' | 'first' | 'strong' | 'air';
export const TARGET_MODES: Record<TargetMode, { name: string; icon: string; blurb: string }> = {
  auto:   { name: 'Automatic', icon: '◎', blurb: 'The best target for this weapon: heavy shots take the toughest enemy, others the enemy furthest along.' },
  first:  { name: 'First',     icon: '➤', blurb: 'The enemy furthest along its road.' },
  strong: { name: 'Toughest',  icon: '▲', blurb: 'The enemy with the most health left.' },
  air:    { name: 'Flyers',    icon: '⌃', blurb: 'Flying enemies first, then the one furthest along.' },
};
export const ALL_TARGETS = Object.keys(TARGET_MODES) as TargetMode[];
/** an aim from a save or a blueprint: there used to be twelve */
export const toAim = (m: string | undefined): TargetMode => (m && m in TARGET_MODES ? (m as TargetMode) : m === 'elite' ? 'strong' : 'auto');
/** shots a second below which a shot is too dear for whoever happens to walk in front */
const SLOW = 2;
/** in words, for the tower's own panel */
export const AUTO_AIM = { first: 'the enemy furthest along', strong: 'the toughest enemy' } as const;
/** whom a weapon left on Automatic takes; `rate` with its runes, so a Gatling turned into a rifle aims like one. Same towers,
 *  same waves: Siege Orbs that take the toughest lose 12 to 22% fewer lives than on the front; the thickest crowd did no better */
export const autoAim = (d: DeliveryId, rate: number): 'first' | 'strong' =>
  d === 'beam' || ((d === 'harpoon' || d === 'cannon' || d === 'meteor' || d === 'bolt') && rate < SLOW) ? 'strong' : 'first';

export interface Part {
  id: string;
  name: string;
  icon: string; // glyph shown on the rune chip
  cost: number;
  blurb: string;
  rarity: 0 | 1 | 2 | 3; // common, rare, epic, cataclysmic (draft weighting + chip colour)
}

/** Longshot on trial: the share of the full shot that other enemies take */
export const BESIDE = 0.4;
/** Halo on trial: each further lap of the same shot does this much of its last to an enemy, down to `least` */
export const WANE = { keep: 0.5, least: 0.1 };
/** Mitosis on a Kiln, on trial: a familiar splits only while its Kiln has fewer than this many */
export const LITTER = 12;
/** Catalyst on trial: seconds before the same tower can set the same enemy off again */
export const FUSE = 0.5;
const pc = (v: number) => `${Math.round(v * 100)}%`;

export const DELIVERIES: Record<DeliveryId, Part & {
  damage: number; rate: number; range: number; speed: number; size: number; aoe: number; lobbed?: boolean;
}> = {
  bolt:   { id: 'bolt',   name: 'Gatling',        icon: '⁂', cost: 60,  rarity: 0, damage: 9,   rate: 9,    range: 17, speed: 46, size: 0.16, aoe: 0,   blurb: 'Fires a fast stream of small rounds, each running through 2 more enemies. Armour stops most of it.' },
  cannon: { id: 'cannon', name: 'Siege Orb',      icon: '◉', cost: 90,  rarity: 0, damage: 120, rate: 1 / 3, range: 22, speed: 16, size: 0.75, aoe: 4.2, lobbed: true, blurb: 'One heavy orb every 3 seconds. The blast throws a crowd into the air; it only pushes ogres back. An enemy caught alone takes half the blast.' },
  beam:   { id: 'beam',   name: 'Focus Lens',     icon: '⟋', cost: 110, rarity: 1, damage: 52,  rate: 10,   range: 16, speed: 0,  size: 0.3,  aoe: 0,   blurb: 'Holds a beam on one enemy and ignores its armour. Damage builds up to ×4 while it holds, and starts again with the next enemy. If the next heavy enemy is near, the beam stays hot.' },
  arc:    { id: 'arc',    name: 'Tesla Coil',     icon: 'ϟ', cost: 100, rarity: 0, damage: 27,  rate: 2,    range: 14, speed: 0,  size: 0.2,  aoe: 0,   blurb: 'Zaps an enemy at once and chains to 4 more. The first takes a third of the damage; the force builds with every jump.' },
  nova:   { id: 'nova',   name: 'Pulse Obelisk',  icon: '✺', cost: 95,  rarity: 1, damage: 70,  rate: 0.9,  range: 9,  speed: 0,  size: 1,    aoe: 9,   blurb: 'Hits every enemy around it with each pulse. Never misses. An enemy caught alone takes half.' },
  mine:   { id: 'mine',   name: 'Mine Layer',     icon: '⌖', cost: 80,  rarity: 1, damage: 90,  rate: 0.8,  range: 12, speed: 0,  size: 0.5,  aoe: 3.2, blurb: 'Lays mines on the road. A moment after an enemy steps on one, it explodes and throws those on it straight up. An enemy caught alone takes half the blast.' },
  summon: { id: 'summon', name: 'Familiar Kiln',  icon: '♞', cost: 130, rarity: 2, damage: 22,  rate: 0.45, range: 18, speed: 8,  size: 0.5,  aoe: 0,   blurb: 'Makes familiars: small creatures of its element that hunt enemies.' },
  meteor: { id: 'meteor', name: 'Sky Anchor',     icon: '☄', cost: 160, rarity: 2, damage: 190, rate: 0.28, range: 30, speed: 0,  size: 1.2,  aoe: 5.5, blurb: 'Calls a meteor down on the thickest crowd in range. Nobody flies: enemies near where it lands fall down, and the hot ground slows and burns them for 3 seconds. An enemy caught alone takes half the blast.' },
  harpoon:{ id: 'harpoon',name: 'Harpoon Gun',    icon: '➳', cost: 120, rarity: 0, damage: 440, rate: 0.5, range: 32, speed: 90, size: 0.5,  aoe: 0,   blurb: 'Takes aim at the toughest enemy it can reach and hits it with one huge harpoon every 2s, straight through armour. A tough enemy is stopped for a moment, and its armour counts only half for every tower while the harpoon sticks in it (6s). Wasted on small enemies.' },
  boulder:{ id: 'boulder',name: 'Boulder Cradle', icon: '●', cost: 110, rarity: 1, damage: 215, rate: 0.11, range: 13, speed: 11,  size: 1.5,  aoe: 3.2, blurb: 'Sends a huge boulder down the road every 9s. The faster it is, the more damage it deals. Every enemy it hits makes it slower, small ones fly out of its way, and it breaks on a heavy one.' },
  spring: { id: 'spring', name: 'Spring Plate',   icon: '◪', cost: 100, rarity: 1, damage: 170, rate: 0.14, range: 11, speed: 13,  size: 1,    aoe: 2.4, blurb: 'Lays a plate on the road beside it. When enough enemies stand on it, it throws them high and far, the way you turned it; whoever they fall on is hurt too. Small ones fly furthest, ogres only hop. The more stand on it, the shorter the throw and the softer the fall. Loads for 7s.' },
  wrecker:{ id: 'wrecker',name: 'Wrecking Ball',  icon: '⚲', cost: 115, rarity: 1, damage: 48,  rate: 0.45, range: 12, speed: 0,  size: 1.25, aoe: 0,   blurb: 'A crane swings an iron ball over the road along the line you choose. It strikes everyone in its way and knocks small ones into others, who take damage too. Beside a drop it throws small ones down it. Every body it meets slows it, ogres the most.' },
  // Refraction Circuits (src/sim/refraction.ts): never fires; bends the shots of towers routed into it
  prism:  { id: 'prism',  name: 'Prism',     icon: '◇', cost: 85,  rarity: 1, damage: 0,   rate: 0,    range: 18, speed: 0,  size: 0.3,  aoe: 0,   blurb: 'Never fires. Send the shots of a Gatling, Siege Orb, Tesla, Focus Lens or Harpoon Gun through it: they take its element and runes, gain +20% damage and fly on to the Prism\'s target or the next Prism.' },
};

export const ELEMENTS: Record<ElementId, Part & { /** what the Field Guide says the rune is made of; everywhere else it is just the element */ lore: string; color: number; glow: number; dmgMul: number }> = {
  fire:      { id: 'fire',      name: 'Fire', lore: 'Ember Core', icon: '🜂', cost: 30, rarity: 0, color: 0xff6a1f, glow: 0xffb347, dmgMul: 1.2,  blurb: 'Sets the ground alight. Enemies stop at the flames or run back from them. Undead, heavy enemies and flyers ignore them.' },
  frost:     { id: 'frost',     name: 'Frost', lore: 'Rime Shard', icon: '❄', cost: 30, rarity: 0, color: 0x7fd8ff, glow: 0xd6f4ff, dmgMul: 0.85, get blurb() { return 'Ices the road and freezes enemies into statues that block it. Blasts, knockback or gravity shatter the statues.' + (RUNES.brittle ? ' Armour stops 25% less on a chilled enemy, for every tower.' : ''); } },
  lightning: { id: 'lightning', name: 'Lightning', lore: 'Storm Filament', icon: 'ϟ', cost: 35, rarity: 0, color: 0x9fb8ff, glow: 0xe8ecff, dmgMul: 0.9,  blurb: '+1 chain on every hit, more in crowds. Ignores armour and speeds up your towers it passes.' },
  gravity:   { id: 'gravity',   name: 'Gravity', lore: 'Void Lodestone', icon: '◎', cost: 45, rarity: 1, color: 0x8a4dff, glow: 0xc9a6ff, dmgMul: 1.15,  get blurb() { return RUNES.crush ? 'Throws enemies back up the road, into the chasm and out of the air. Heavy enemies do not move. Instead every other enemy caught in the same blast adds 10% to the damage they take, up to +150%.' : 'Throws enemies back up the road, into the chasm and out of the air. Heavy enemies do not move.'; } },
  poison:    { id: 'poison',    name: 'Poison', lore: 'Blight Ichor', icon: '☣', cost: 35, rarity: 1, color: 0x7dff4a, glow: 0xc8ff8a, dmgMul: 0.7,  blurb: 'Poison spreads from enemy to enemy and grows until they die. The undead take 80% less.' },
  arcane:    { id: 'arcane',    name: 'Arcane', lore: 'Arcane Prism', icon: '✧', cost: 40, rarity: 1, color: 0xff4df0, glow: 0xffb3f7, dmgMul: 1.15, get blurb() { return RUNES.gap ? 'The 5th hit sends an enemy back to where it stood 4s ago, once. +25% critical hit chance, critical hits deal ×3 damage and ignore half of armour. Ignores resistance.' : 'The 5th hit sends an enemy back to where it stood 4s ago, once. +25% critical hit chance, critical hits deal ×3 damage, ignores resistance.'; } },
  gold:      { id: 'gold',      name: 'Gold', lore: 'Midas Ingot', icon: '✪', cost: 50, rarity: 2, color: 0xffd23f, glow: 0xfff1a8, dmgMul: 0.6,  get blurb() { return 'Shakes coins out of enemies that lure others off the road; what they do not steal is yours. +1% damage per 25 gold you hold.' + (RUNES.ransom ? ' Heavy enemies drop more coins each time they lose 10% of their health.' : ''); } },
};

export const MODS: Record<ModId, Part & { slots?: number }> = {
  split:      { id: 'split',      name: 'Fracture',     icon: '✣', cost: 45, rarity: 0, get blurb() { return `On impact the shot splits into 3 smaller copies (40% damage each) that each hit one enemy. ${RUNES.fracture ? 'An enemy they hit is half as fast for 2s. ' : ''}${RUNES.again ? 'With no other enemy near, they hit a heavy one again: +50% damage. ' : ''}A second Fracture makes the copies split again.`; } },
  multishot:  { id: 'multishot',  name: 'Volley',       icon: '⋔', cost: 50, rarity: 0, get blurb() { return RUNES.volley ? '3 shots at once, each at a different enemy, but every shot deals 40% less damage. Beams fork, and the forks never build up.' : '+2 shots at once, in a fan, but every shot deals 30% less damage. Beams fork, and the forks never build up; zaps start on more enemies.'; } },
  pierce:     { id: 'pierce',     name: 'Lance Tip',    icon: '➶', cost: 30, rarity: 0, blurb: 'Runs through +8 enemies, keeping 75% of its damage after each, and ignores half of armour. A kill costs it nothing. Shots that explode pierce only 3. The line behind a beam\'s target takes no build-up.' },
  bounce:     { id: 'bounce',     name: 'Ricochet',     icon: '↯', cost: 35, rarity: 0, get blurb() { return RUNES.ricochet ? `Bounces to +8 enemies it has not hit yet, up to 14m away, keeping ${RUNES.leap ? 85 : 80}% of its damage after each. ${RUNES.leap ? 'It runs through enemies only when nobody is left to bounce to. ' : ''}Shots that explode bounce only 3 times.` : 'Bounces to +8 enemies it has not hit yet, up to 14m away, keeping 75% of its damage after each. Shots that explode bounce only 3 times.'; } },
  chain:      { id: 'chain',      name: 'Conductor',    icon: '⛓', cost: 45, rarity: 0, get blurb() { return RUNES.conductor ? 'Every hit arcs to +2 enemies for 60% damage. An enemy hit this way, or by a blast of this tower, takes 25% more damage from every tower for 4s.' : 'Every hit arcs to +2 enemies for 60% damage.'; } },
  return:     { id: 'return',     name: 'Boomerang',    icon: '⟲', cost: 35, rarity: 1, blurb: 'Shots fly back to the tower, hitting everything again for 60% damage on the way home.' },
  orbit:      { id: 'orbit',      name: 'Halo',         icon: '◌', cost: 55, rarity: 1, get blurb() { return `Shots circle the tower for 6s, as far out as the target is, and hit every enemy on the ground there again each time round. ${RUNES.wane ? `Each time a shot hits the same enemy again, it does ${pc(1 - WANE.keep)} less, down to ${pc(WANE.least)}. ` : ''}${RUNES.halo ? 'A Focus Lens keeps its beam and burns the three nearest enemies within 8m as well.' : 'Beams sweep round and round.'}`; } },
  accelerate: { id: 'accelerate', name: 'Ramjet',       icon: '⇶', cost: 35, rarity: 0, get blurb() { return RUNES.ramjet ? 'The further from the tower a hit lands, the harder it is: nothing extra next to it, +130% damage at the end of its range (Focus Lens: +260%). Shots speed up as they fly.' : 'Shots speed up over time and gain damage with speed. Beams ramp ×4.6 faster, and on to ×7 instead of ×4.'; } },
  homing:     { id: 'homing',     name: 'Seeker',       icon: '⌁', cost: 30, rarity: 0, get blurb() { return `Shots hunt the enemy the tower picked (see Target), then the nearest one left. +${RUNES.seek ? 35 : 10}% damage.${RUNES.seeker ? ' Orbs land where most enemies are.' : ''}`; } },
  explosive:  { id: 'explosive',  name: 'Detonator',    icon: '✹', cost: 50, rarity: 0, get blurb() { return RUNES.detonator ? 'Every hit explodes: 35% of it lands on everything within 3m. −15% damage. Does nothing on a Tesla Coil or a Familiar Kiln. Things that already explode explode 40% wider instead, and deal +6% damage for every other enemy the blast catches, up to +50%.' : 'Every hit explodes: 35% of it lands on everything within 3m. Things that already explode explode 40% wider. −15% damage.'; } },
  growing:    { id: 'growing',    name: 'Swell',        icon: '⬤', cost: 45, rarity: 1, blurb: 'Shots, pulses and burning or icy ground grow up to ×2 in size and damage while they last.' },
  overcharge: { id: 'overcharge', name: 'Overcharge',   icon: '⚡', cost: 40, rarity: 0, blurb: '+80% damage, −29% fire rate.' },
  rapid:      { id: 'rapid',      name: 'Hasten',       icon: '»', cost: 40, rarity: 0, blurb: '+40% fire rate, −10% damage.' },
  giant:      { id: 'giant',      name: 'Colossus',     icon: '▲', cost: 45, rarity: 1, blurb: 'Shots ×2 size, 35% wider explosions, +40% damage, −30% speed, −17% fire rate. Knocks enemies back.' },
  lingering:  { id: 'lingering',  name: 'Residue',      icon: '♨', cost: 40, rarity: 1, blurb: 'Impacts leave ground of its element for 3s: flames, ice, poison, static or a gravity well.' },
  duplicate:  { id: 'duplicate',  name: 'Mitosis',      icon: '⧉', cost: 70, rarity: 2, get blurb() { return RUNES.mitosis ? `Familiars split in two ${RUNES.litter ? `with every kill while their Kiln has fewer than ${LITTER}; the second one does not split again` : 'after two hits'}. Shots and zaps: 50% chance to fire a second, identical one.` : 'Familiars split in two when they kill, but the second one does not split again. Shots and zaps: 25% chance to fire a second, identical one.'; } },
  shatter:    { id: 'shatter',    name: 'Brittle Hex',  icon: '✶', cost: 55, rarity: 2, blurb: 'Enemies killed by this tower burst into 6 shards of its element (30% of full health each).' },
  resonator:  { id: 'resonator',  name: 'Resonance Crystal', icon: '❖', cost: 75, rarity: 2, get blurb() { return RUNES.resonance ? 'Amplifier: every other tower within 14m deals +35% damage and fires +10% faster (a second one adds half as much).' : 'Amplifier: every other tower within 14m deals +20% damage and fires +10% faster (a second one adds half as much). This tower deals 25% less.'; } },
  vortex:     { id: 'vortex',     name: 'Event Horizon',icon: '◍', cost: 80, rarity: 3, blurb: 'Every 4th shot becomes a small black hole that drags enemies in, then throws them.' },
  longshot:   { id: 'longshot',   name: 'Longshot Scope', icon: '⌖', cost: 50, rarity: 1, get blurb() { return `Sniper: +50% range, ×5 damage, −78% fire rate, 2.5× shot speed. Ignores armour; +20% critical hit chance on elites and bosses; double damage to enemies below a third of their health. ${RUNES.longshot ? `Only one enemy takes the full shot: blasts and jumps deal ${pc(BESIDE)} of it to the others. ${RUNES.litter ? 'Familiars hit every enemy with full damage. ' : ''}` : ''}The round also takes 8% of the full health of every enemy it runs through (2% on bosses), at most 30% of its own damage again. What a kill did not need carries on to the next enemy in line.`; } },
  rail:       { id: 'rail',       name: 'Rail Slug',    icon: '═', cost: 55, rarity: 2, get blurb() { return `Gatling shots become instant rails that hit every enemy on the line out to full range, keeping ${RUNES.line ? 92 : 75}% of their damage after each. +10% damage, ignores half of armour.`; } },
  spinup:     { id: 'spinup',     name: 'Spin-Up Barrels', icon: '✇', cost: 50, rarity: 1, blurb: 'Machine gun: barrels wind up from ×0.5 to ×2 fire rate over 2s (×1.6 on average), −10% damage. Every hit chips armour off for good, down to half of it. Sprays the crowd around the target. 4s at full spin overheats, and it stops for 1s to cool.' },
  serrated:   { id: 'serrated',   name: 'Serrated Edge', icon: '⟆', cost: 40, rarity: 0, blurb: 'Hits cause Bleed: up to 10 stacks, each 8% of its hit per second for 4s. Bleeds 1.5× faster while the enemy walks.' },
  hex:        { id: 'hex',        name: 'Hex Mark',     icon: '⛤', cost: 45, rarity: 1, blurb: 'Hits add Curse stacks (max 10): each makes the enemy take +4% damage from everything for 6s.' },
  catalyst:   { id: 'catalyst',   name: 'Catalyst',     icon: '✸', cost: 50, rarity: 2, get blurb() { return RUNES.catalyst ? `Every 4th hit detonates an enemy that has at least two of burn, poison and bleed: all that is left of them lands at once, ×1.5 for two and ×2.25 for three, half of it on everything within 3.5m too. With only one it does nothing. A tower does this to the same enemy only once every ${FUSE}s. Poison stays, but bursts only once every 5s.` : 'Every 4th hit detonates the enemy: all the burn, poison and bleed it has left lands at once ×1.5 (+10% per Curse stack), half of it on everything within 3.5m too. That uses up burn, bleed and curse. Poison stays and grows on, but bursts only once every 5s.'; } },
};

export const TRIGGER_WHEN: Record<TriggerWhen, Part & { chance: number; cd: number }> = {
  none:    { id: 'none',    name: 'No Trigger',  icon: '·', cost: 0,  rarity: 0, chance: 0,    cd: 0,   blurb: 'No bonus effect.' },
  hit:     { id: 'hit',     name: 'On Hit',      icon: '✦', cost: 40, rarity: 0, chance: 0.12, cd: 0.1, blurb: '12% of hits fire the bonus effect.' },
  kill:    { id: 'kill',    name: 'On Kill',     icon: '☠', cost: 45, rarity: 0, chance: 1,    cd: 0,   blurb: 'Every kill fires the bonus effect from the corpse.' },
  crit:    { id: 'crit',    name: 'On Critical Hit',     icon: '✷', cost: 45, rarity: 1, chance: 1,    cd: 0.1, blurb: 'Every critical hit fires the bonus effect (base chance 8%).' },
  timer:   { id: 'timer',   name: 'Every 3s',    icon: '⧗', cost: 35, rarity: 0, chance: 1,    cd: 3,   blurb: 'Fires the bonus effect at the thickest crowd every 3s.' },
  shatter: { id: 'shatter', name: 'On Shatter',  icon: '❆', cost: 50, rarity: 2, chance: 1,    cd: 0,   blurb: 'When a frozen enemy dies, fire the bonus effect.' },
};

export const TRIGGER_WHAT: Record<TriggerWhat, Part> = {
  recast:      { id: 'recast',      name: 'Recast',      icon: '↻', cost: 30, rarity: 0, blurb: 'Fires this tower\'s own shot again from where it happened. That shot can set off the bonus effect too.' },
  nova:        { id: 'nova',        name: 'Nova',        icon: '✺', cost: 25, rarity: 0, blurb: 'A 4m blast of the tower\'s element.' },
  singularity: { id: 'singularity', name: 'Singularity', icon: '◎', cost: 60, rarity: 2, blurb: 'Opens a small black hole for 2.5s.' },
  meteor:      { id: 'meteor',      name: 'Meteor',      icon: '☄', cost: 50, rarity: 1, blurb: 'Drops a meteor on the spot after 0.6s.' },
  chain:       { id: 'chain',       name: 'Arc Lash',    icon: 'ϟ', cost: 30, rarity: 0, blurb: 'Lightning chain through 5 enemies.' },
  shards:      { id: 'shards',      name: 'Shard Ring',  icon: '✶', cost: 30, rarity: 0, blurb: '8 shards burst outwards in a ring.' },
};

/** the Spring Plate can be left out: ?spring=0, in tools and tests SPRING=0 */
export const SPRING_ON = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.SPRING !== '0' && !(typeof location !== 'undefined' && /[?&]spring=0/.test(location.search ?? ''));
/** the Wrecking Ball can be left out: ?wrecker=0, in tools and tests WRECKER=0 */
export const WRECKER_ON = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.WRECKER !== '0' && !(typeof location !== 'undefined' && /[?&]wrecker=0/.test(location.search ?? ''));
export const ALL_DELIVERIES = (Object.keys(DELIVERIES) as DeliveryId[]).filter((d) => (SPRING_ON || d !== 'spring') && (WRECKER_ON || d !== 'wrecker'));
export const ALL_ELEMENTS = Object.keys(ELEMENTS) as ElementId[];
export const ALL_MODS = Object.keys(MODS) as ModId[];
export const ALL_WHEN = Object.keys(TRIGGER_WHEN) as TriggerWhen[];
export const ALL_WHAT = Object.keys(TRIGGER_WHAT) as TriggerWhat[];

export const ELEMENT_INDEX: Record<ElementId, number> = { fire: 0, frost: 1, lightning: 2, gravity: 3, poison: 4, arcane: 5, gold: 6 };

export const BASE_MOD_SLOTS = 3;
/** modifier slots a tower has gained by this level */
export const slotsGained = (level: number) => (RUNES.slots ? Math.min(2, Math.floor((level - 1) / 3)) : Math.floor((level - 1) / 2));
/** when they come, for the texts */
export const SLOT_WHEN = RUNES.slots ? 'at levels 4 and 7' : 'every second level';
