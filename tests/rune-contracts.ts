// What every rune promises on its card, and against whom. A new rune has to be written in here (tests/rune-contracts.test.ts fails without it),
// and tools/balance/contracts.mts measures each one against the enemies named here and against all the others.
import { RUNES, type DeliveryId, type ElementId, type ModId } from '../src/sim/components';

/** the enemies of the test road (tools/balance/contracts.mts FOES) */
export type Foe = 'swarm' | 'brutes' | 'ogres' | 'juggernaut' | 'flyers' | 'undead' | 'shaman' | 'burrower' | 'champions' | 'boss' | 'lone' | 'wall';
/** own: the tower's own damage. group: what it and three neighbours do together. hold: metres of road the enemies lose as well */
export type Gain = 'own' | 'group' | 'hold';
export interface Contract {
  promise: string;
  /** where it must be worth its slot */
  against: Foe[];
  gain: Gain;
  /** elements it is measured with, when the card needs one */
  elements?: ElementId[];
  /** a tower of this element is measured with that second one, because the card asks for both */
  second?: Partial<Record<ElementId, ElementId>>;
  /** weapons on which the card means other enemies */
  on?: Partial<Record<DeliveryId, Foe[]>>;
}

const CROWDS: Foe[] = ['swarm', 'undead', 'wall'], TOUGH: Foe[] = ['juggernaut', 'boss', 'ogres'], ARMOURED: Foe[] = ['brutes', 'ogres', 'juggernaut'];
/** for runes that are simply more damage: a bit of everything */
const ALL: Foe[] = ['swarm', 'brutes', 'juggernaut', 'boss'];

export const CONTRACTS: Record<ModId, Contract> = {
  // a boulder breaks and bounces only on somebody heavy
  split:      { promise: 'The shot breaks into 3 pieces that hit others near the one it struck.', against: CROWDS, gain: 'own' },
  multishot:  { promise: 'More shots at once: more enemies hit in a crowd.', against: CROWDS, gain: 'own' },
  pierce:     { promise: 'Runs through a line of enemies and ignores half of armour.', against: ['wall', ...ARMOURED], gain: 'own', on: { harpoon: ['swarm', 'undead', 'flyers'] } }, // a harpoon ignores all armour already
  bounce:     { promise: 'Jumps on to more enemies nearby, also when they stand apart.', against: CROWDS, gain: 'own' },
  chain:      { promise: 'Every hit arcs to 2 more enemies.', against: CROWDS, gain: 'own' },
  return:     { promise: 'The shot hits again on its way home.', against: ['juggernaut', 'boss', 'swarm'], gain: 'own' },
  orbit:      { promise: 'Shots circle the tower and hit whatever stands around it.', against: CROWDS, gain: 'own' },
  accelerate: { promise: 'Shots gain damage as they fly; a beam builds up higher.', against: ALL, gain: 'own', on: { beam: TOUGH } },
  homing:     { promise: 'Shots never miss, so moving enemies and flyers are hit.', against: ['flyers', 'lone', 'swarm'], gain: 'own' },
  explosive:  { promise: 'Every hit explodes and hurts everything beside it.', against: CROWDS, gain: 'own' },
  growing:    { promise: 'Shots grow in size and damage while they last.', against: ALL, gain: 'own', on: { beam: TOUGH } },
  overcharge: { promise: 'Harder and rarer hits: good against armour.', against: ARMOURED, gain: 'own' },
  rapid:      { promise: 'More hits a second.', against: ['swarm', 'flyers', 'undead'], gain: 'own' },
  giant:      { promise: 'Bigger, harder shots and blasts that push enemies back.', against: CROWDS, gain: 'own', on: { harpoon: TOUGH } },
  lingering:  { promise: 'Leaves ground of its element: hurts whoever walks or stands in it.', against: ['wall', 'swarm', 'undead'], gain: 'own', elements: ['poison', 'arcane'] },
  duplicate:  { promise: 'A quarter of the shots come twice; familiars split when they kill.', against: ALL, gain: 'own', on: { summon: ['swarm', 'undead'] } },
  shatter:    { promise: 'Whatever this tower kills bursts into shards that hurt the rest.', against: CROWDS, gain: 'own' },
  vortex:     { promise: 'Every 4th shot drags enemies together and holds them.', against: CROWDS, gain: 'hold' },
  resonator:  { promise: 'Every other tower near it hits harder and faster.', against: ALL, gain: 'group' },
  longshot:   { promise: 'One huge shot that ignores armour, for a tough or wounded enemy.', against: TOUGH, gain: 'own' },
  rail:       { promise: 'Hits everything on the line, at once, and ignores half of armour.', against: ['swarm', 'wall', ...ARMOURED], gain: 'own' },
  spinup:     { promise: 'A stream that winds up while it fires, and chips armour away.', against: ['juggernaut', 'boss', 'swarm'], gain: 'own' },
  serrated:   { promise: 'Wounds that bleed: for enemies that live long.', against: TOUGH, gain: 'own' },
  hex:        { promise: 'A curse that makes one enemy take more from every tower.', against: TOUGH, gain: 'group' },
  // one ailment alone would pay any tower of fire or poison; two have to be brought together (RUNES.catalyst)
  catalyst:   { promise: RUNES.catalyst ? 'On an enemy with two of burn, poison and bleed, all of it still to come lands at once.' : 'All the burning, poison and bleeding still to come lands at once.', against: TOUGH, gain: 'own', elements: ['fire', 'poison'], ...(RUNES.catalyst ? { second: { fire: 'poison', poison: 'fire' } } : {}) },
};
