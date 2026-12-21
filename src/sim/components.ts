// The Arcane Forge's parts list. A tower is one Delivery + one Element (+ optional
// grafted second element) + Modifiers + a Trigger that fires a bonus cast.
// Every number here feeds `compileRecipe` in recipe.ts; nothing is balanced to be fair.

export type DeliveryId = 'bolt' | 'cannon' | 'beam' | 'arc' | 'nova' | 'mine' | 'summon' | 'meteor' | 'prism';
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
export type TargetMode = 'first' | 'last' | 'strong' | 'weak' | 'elite' | 'air' | 'fast' | 'cluster' | 'fortress' | 'afflicted' | 'close' | 'carrier';
export const TARGET_MODES: Record<TargetMode, { name: string; icon: string; blurb: string }> = {
  first:     { name: 'First',      icon: '➤', blurb: 'The foe furthest along its road.' },
  last:      { name: 'Last',       icon: '⇤', blurb: 'The foe furthest back: thins the tail of the horde.' },
  strong:    { name: 'Strongest',  icon: '▲', blurb: 'The foe with the most health left.' },
  weak:      { name: 'Execute',    icon: '✝', blurb: 'The foe with the least health left: finishes the wounded.' },
  elite:     { name: 'Elite hunter', icon: '♛', blurb: 'Bosses, juggernauts and affixed champions first.' },
  air:       { name: 'Flyers',     icon: '⌃', blurb: 'Flying foes first.' },
  fast:      { name: 'Fastest',    icon: '»', blurb: 'The quickest foe in range.' },
  cluster:   { name: 'Crowd',      icon: '⁂', blurb: 'The foe standing in the thickest crowd.' },
  fortress:  { name: 'Nearest heart', icon: '♥', blurb: 'The foe closest to the Foundry Heart as the crow flies (catches flyers and cut corners).' },
  afflicted: { name: 'Most afflicted', icon: '☣', blurb: 'The foe carrying the most burns, venom, bleeds, curses and chill.' },
  carrier:   { name: 'Carriers', icon: '⛨', blurb: 'Foes equipped against one of your elements first: wet-hides, plague doctors and the like.' },
  close:     { name: 'Closest',    icon: '◎', blurb: 'The foe nearest this tower.' },
};
export const ALL_TARGETS = Object.keys(TARGET_MODES) as TargetMode[];
export const defaultTarget = (d: DeliveryId): TargetMode => (d === 'meteor' ? 'cluster' : 'first');

export interface Part {
  id: string;
  name: string;
  icon: string; // glyph shown on the rune chip
  cost: number;
  blurb: string;
  rarity: 0 | 1 | 2 | 3; // common, rare, epic, cataclysmic (draft weighting + chip colour)
}

export const DELIVERIES: Record<DeliveryId, Part & {
  damage: number; rate: number; range: number; speed: number; size: number; aoe: number; lobbed?: boolean;
}> = {
  bolt:   { id: 'bolt',   name: 'Gatling Rune',   icon: '⁂', cost: 60,  rarity: 0, damage: 7,   rate: 9,    range: 17, speed: 46, size: 0.16, aoe: 0,   blurb: 'Machine-gun stream of small bolts. Loves on-hit triggers.' },
  cannon: { id: 'cannon', name: 'Siege Orb',      icon: '◉', cost: 90,  rarity: 0, damage: 60,  rate: 0.75, range: 22, speed: 22, size: 0.55, aoe: 3.4, lobbed: true, blurb: 'Lobbed orb that bursts on impact. Split it and it rains smaller orbs.' },
  beam:   { id: 'beam',   name: 'Focus Lens',     icon: '⟋', cost: 110, rarity: 1, damage: 34,  rate: 10,   range: 16, speed: 0,  size: 0.3,  aoe: 0,   blurb: 'Continuous beam that ramps up on the same target (damage per second).' },
  arc:    { id: 'arc',    name: 'Tesla Coil',     icon: 'ϟ', cost: 100, rarity: 0, damage: 30,  rate: 2,    range: 14, speed: 0,  size: 0.2,  aoe: 0,   blurb: 'Instant zap that always chains to 4 more enemies, 25% stronger with each of those jumps.' },
  nova:   { id: 'nova',   name: 'Pulse Obelisk',  icon: '✺', cost: 95,  rarity: 1, damage: 26,  rate: 0.9,  range: 9,  speed: 0,  size: 1,    aoe: 9,   blurb: 'Pulses its element in a ring around itself. Never misses.' },
  mine:   { id: 'mine',   name: 'Rune Layer',     icon: '⌖', cost: 80,  rarity: 1, damage: 80,  rate: 0.8,  range: 12, speed: 0,  size: 0.5,  aoe: 3.2, blurb: 'Seeds glyph-mines on the road that detonate under the horde.' },
  summon: { id: 'summon', name: 'Familiar Kiln',  icon: '♞', cost: 130, rarity: 2, damage: 26,  rate: 0.45, range: 18, speed: 8,  size: 0.5,  aoe: 0,   blurb: 'Bakes elemental familiars that hunt the horde. Duplicate them…' },
  meteor: { id: 'meteor', name: 'Sky Anchor',     icon: '☄', cost: 160, rarity: 2, damage: 140, rate: 0.28, range: 30, speed: 0,  size: 1.2,  aoe: 5.5, blurb: 'Calls a meteor onto the densest cluster in range.' },
  // Refraction Circuits (src/sim/refraction.ts): never fires; bends the shots of towers routed into it
  prism:  { id: 'prism',  name: 'Prism Lens',     icon: '◇', cost: 85,  rarity: 1, damage: 0,   rate: 0,    range: 18, speed: 0,  size: 0.3,  aoe: 0,   blurb: 'Never fires. Route a Gatling, Siege Orb, Tesla or Focus Lens into it: their shots bend through the lens, take its element and modifiers, gain +20% damage and fly on to the lens\'s target or the next Prism.' },
};

export const ELEMENTS: Record<ElementId, Part & { color: number; glow: number; dmgMul: number }> = {
  fire:      { id: 'fire',      name: 'Ember Core',      icon: '🜂', cost: 30, rarity: 0, color: 0xff6a1f, glow: 0xffb347, dmgMul: 1.2,  blurb: 'Sets the ground alight. Foes stop at the flames or run back from them; undead, heavies and flyers do not care.' },
  frost:     { id: 'frost',     name: 'Rime Shard',      icon: '❄', cost: 30, rarity: 0, color: 0x7fd8ff, glow: 0xd6f4ff, dmgMul: 0.85, blurb: 'Ices the road and freezes foes into statues that block it. Blasts, knockback or gravity shatter them.' },
  lightning: { id: 'lightning', name: 'Storm Filament',  icon: 'ϟ', cost: 35, rarity: 0, color: 0x9fb8ff, glow: 0xe8ecff, dmgMul: 0.9,  blurb: '+1 chain on every hit, more in crowds. Ignores armour and speeds up your towers it passes.' },
  gravity:   { id: 'gravity',   name: 'Void Lodestone',  icon: '◎', cost: 45, rarity: 1, color: 0x8a4dff, glow: 0xc9a6ff, dmgMul: 1.15,  blurb: 'Throws foes back up the road, over chasm edges and out of the air. Heavies do not move.' },
  poison:    { id: 'poison',    name: 'Blight Ichor',    icon: '☣', cost: 35, rarity: 1, color: 0x7dff4a, glow: 0xc8ff8a, dmgMul: 0.7,  blurb: 'Venom spreads from foe to foe and grows until they die. Undead are immune.' },
  arcane:    { id: 'arcane',    name: 'Arcane Prism',    icon: '✧', cost: 40, rarity: 1, color: 0xff4df0, glow: 0xffb3f7, dmgMul: 1.15, blurb: 'The 5th hit sends a foe back to where it stood 4s ago, once. +25% crit chance, crits ×3, ignores resistances.' },
  gold:      { id: 'gold',      name: 'Midas Ingot',     icon: '✪', cost: 50, rarity: 2, color: 0xffd23f, glow: 0xfff1a8, dmgMul: 0.6,  blurb: 'Shakes coins out of foes that lure others off the road; what they do not steal is yours. +1% damage per 25 gold you hold.' },
};

export const MODS: Record<ModId, Part & { slots?: number }> = {
  split:      { id: 'split',      name: 'Fracture',     icon: '✣', cost: 45, rarity: 0, blurb: 'On impact the shot shatters into 3 smaller copies (60% size, 50% damage). Stacks add depth: copies split again.' },
  multishot:  { id: 'multishot',  name: 'Volley',       icon: '⋔', cost: 50, rarity: 0, blurb: '+2 projectiles per shot in a fan. Beams fork, arcs hit more first targets.' },
  pierce:     { id: 'pierce',     name: 'Lance Tip',    icon: '➶', cost: 30, rarity: 0, blurb: 'Runs through +8 enemies, gaining 40% damage with each and 5% per metre flown, and ignores half of armour. A kill costs it nothing. Shots that explode pierce only 3.' },
  bounce:     { id: 'bounce',     name: 'Ricochet',     icon: '↯', cost: 35, rarity: 0, blurb: 'Bounces to +8 enemies it has not hit yet, up to 14m away, gaining 25% damage with each. Shots that explode bounce only 3 times.' },
  chain:      { id: 'chain',      name: 'Conductor',    icon: '⛓', cost: 45, rarity: 0, blurb: 'Every hit arcs to +2 enemies for 60% damage.' },
  return:     { id: 'return',     name: 'Boomerang',    icon: '⟲', cost: 35, rarity: 1, blurb: 'Shots fly back to the tower, hitting everything again on the way home.' },
  orbit:      { id: 'orbit',      name: 'Halo',         icon: '◌', cost: 55, rarity: 1, blurb: 'Shots circle the tower for 6s. Beams sweep round like a lighthouse of death.' },
  accelerate: { id: 'accelerate', name: 'Ramjet',       icon: '⇶', cost: 35, rarity: 0, blurb: 'Shots speed up over time and gain damage with speed. Beams ramp 3x faster, and on to ×7 instead of ×4.' },
  homing:     { id: 'homing',     name: 'Seeker',       icon: '⌁', cost: 30, rarity: 0, blurb: 'Shots hunt the foe the tower picked (see Target), then the nearest one left. +35% damage.' },
  explosive:  { id: 'explosive',  name: 'Detonator',    icon: '✹', cost: 50, rarity: 0, blurb: 'Every hit explodes (+3m area, or +60% area on things that already explode).' },
  growing:    { id: 'growing',    name: 'Swell',        icon: '⬤', cost: 45, rarity: 1, blurb: 'Shots, fields and novas grow up to 3x in size and damage while alive.' },
  overcharge: { id: 'overcharge', name: 'Overcharge',   icon: '⚡', cost: 40, rarity: 0, blurb: '+80% damage, -30% fire rate.' },
  rapid:      { id: 'rapid',      name: 'Hasten',       icon: '»', cost: 40, rarity: 0, blurb: '+70% fire rate, -10% damage.' },
  giant:      { id: 'giant',      name: 'Colossus',     icon: '▲', cost: 45, rarity: 1, blurb: 'Shots 2x size, +60% area, +40% damage, -30% speed. Knocks enemies back.' },
  lingering:  { id: 'lingering',  name: 'Residue',      icon: '♨', cost: 40, rarity: 1, blurb: 'Impacts leave a 3s elemental field: burning ground, ice, venom cloud, static, or a gravity well.' },
  duplicate:  { id: 'duplicate',  name: 'Mitosis',      icon: '⧉', cost: 70, rarity: 2, blurb: 'Familiars split in two when they kill. Projectiles and zaps: 25% chance to fire a twin.' },
  shatter:    { id: 'shatter',    name: 'Brittle Hex',  icon: '✶', cost: 55, rarity: 2, blurb: 'Enemies killed by this tower burst into 6 shards of its element (30% of max HP each).' },
  resonator:  { id: 'resonator',  name: 'Resonance Crystal', icon: '❖', cost: 75, rarity: 2, blurb: 'Amplifier: every other tower within 14m deals +20% damage and fires +10% faster (stacks). This tower deals 25% less.' },
  vortex:     { id: 'vortex',     name: 'Event Horizon',icon: '◍', cost: 80, rarity: 3, blurb: 'Every 4th shot becomes a miniature black hole that drags the horde in, then flings it.' },
  longshot:   { id: 'longshot',   name: 'Longshot Scope', icon: '⌖', cost: 50, rarity: 1, blurb: 'Sniper: +50% range, ×5.6 damage, −78% fire rate, 2.5× shot speed. Ignores armour; +40% crit chance on elites and bosses; double damage to foes below a third of their health. The round takes 8% of the full health of every foe it runs through (2% on bosses): add a Lance Tip for more of them, and what a kill did not need carries on to the next foe in line.' },
  rail:       { id: 'rail',       name: 'Rail Slug',    icon: '═', cost: 55, rarity: 2, blurb: 'Gatling shots become instant rails that hit every foe on the line out to full range. +80% damage, ignores armour, +15% per foe passed (−15% if it explodes).' },
  spinup:     { id: 'spinup',     name: 'Spin-Up Barrels', icon: '✇', cost: 50, rarity: 1, blurb: 'Machine gun: barrels wind up from ×0.5 to ×4 fire rate over 2s (×3.2 sustained), +10% damage. Every hit chips 1 armour off for good. Sprays the crowd around the target. 4s at full spin overheats: 1s to vent.' },
  serrated:   { id: 'serrated',   name: 'Serrated Edge', icon: '⟆', cost: 40, rarity: 0, blurb: 'Hits cause Bleed: up to 10 stacks, each 25% of the hit per second for 4s. Bleeds 2.5× faster while the foe walks.' },
  hex:        { id: 'hex',        name: 'Hex Mark',     icon: '⛤', cost: 45, rarity: 1, blurb: 'Hits lay Curse stacks (max 10): each makes the foe take +6% damage from everything for 6s.' },
  catalyst:   { id: 'catalyst',   name: 'Catalyst',     icon: '✸', cost: 50, rarity: 2, blurb: 'Every 4th hit detonates the target: all its burn, venom and bleed still to come lands at once ×1.5 (+10% per Curse stack), splashing in full within 3.5m. Stacks are consumed.' },
};

export const TRIGGER_WHEN: Record<TriggerWhen, Part & { chance: number; cd: number }> = {
  none:    { id: 'none',    name: 'No Trigger',  icon: '·', cost: 0,  rarity: 0, chance: 0,    cd: 0,   blurb: 'No bonus cast.' },
  hit:     { id: 'hit',     name: 'On Hit',      icon: '✦', cost: 40, rarity: 0, chance: 0.12, cd: 0.05, blurb: '12% of hits fire the bonus cast.' },
  kill:    { id: 'kill',    name: 'On Kill',     icon: '☠', cost: 45, rarity: 0, chance: 1,    cd: 0,   blurb: 'Every kill fires the bonus cast from the corpse.' },
  crit:    { id: 'crit',    name: 'On Crit',     icon: '✷', cost: 45, rarity: 1, chance: 1,    cd: 0.1, blurb: 'Critical hits fire the bonus cast (base crit 8%).' },
  timer:   { id: 'timer',   name: 'Every 3s',    icon: '⧗', cost: 35, rarity: 0, chance: 1,    cd: 3,   blurb: 'Fires the bonus cast at the densest cluster every 3 seconds.' },
  shatter: { id: 'shatter', name: 'On Shatter',  icon: '❆', cost: 50, rarity: 2, chance: 1,    cd: 0,   blurb: 'When a frozen enemy dies, fire the bonus cast.' },
};

export const TRIGGER_WHAT: Record<TriggerWhat, Part> = {
  recast:      { id: 'recast',      name: 'Recast',      icon: '↻', cost: 30, rarity: 0, blurb: 'Re-fires this tower\'s own spell from the trigger point. Recursion allowed.' },
  nova:        { id: 'nova',        name: 'Nova',        icon: '✺', cost: 25, rarity: 0, blurb: 'A 4m blast of the tower\'s element.' },
  singularity: { id: 'singularity', name: 'Singularity', icon: '◎', cost: 60, rarity: 2, blurb: 'Opens a small black hole for 2.5s.' },
  meteor:      { id: 'meteor',      name: 'Meteor',      icon: '☄', cost: 50, rarity: 1, blurb: 'Drops a meteor on the spot after 0.6s.' },
  chain:       { id: 'chain',       name: 'Arc Lash',    icon: 'ϟ', cost: 30, rarity: 0, blurb: 'Lightning chain through 5 enemies.' },
  shards:      { id: 'shards',      name: 'Shard Ring',  icon: '✶', cost: 30, rarity: 0, blurb: '8 shards burst outwards in a ring.' },
};

export const ALL_DELIVERIES = Object.keys(DELIVERIES) as DeliveryId[];
export const ALL_ELEMENTS = Object.keys(ELEMENTS) as ElementId[];
export const ALL_MODS = Object.keys(MODS) as ModId[];
export const ALL_WHEN = Object.keys(TRIGGER_WHEN) as TriggerWhen[];
export const ALL_WHAT = Object.keys(TRIGGER_WHAT) as TriggerWhat[];

export const ELEMENT_INDEX: Record<ElementId, number> = { fire: 0, frost: 1, lightning: 2, gravity: 3, poison: 4, arcane: 5, gold: 6 };

export const BASE_MOD_SLOTS = 3;
