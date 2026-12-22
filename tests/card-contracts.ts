// The same as rune-contracts.ts for everything else that is chosen: paths, Keystones, Laws and relics. Each is tried where its text says it helps:
// on a tower that has what it feeds on, against the enemies it names.
import { RUNES, type DeliveryId, type ElementId, type ModId, type TriggerWhat, type TriggerWhen } from '../src/sim/components';
import type { Foe, Gain } from './rune-contracts';

export interface CardContract {
  promise: string;
  against: Foe[];
  gain?: Gain | 'gold' | 'none';
  /** works through kills: tried on enemies that do die */
  dies?: boolean;
  /** the tower it goes on (an Arcane Gatling without runes unless said otherwise: fire's burning would drown the rest) */
  d?: DeliveryId; e?: ElementId; mods?: ModId[]; when?: TriggerWhen; what?: TriggerWhat;
  /** why it cannot be measured in a fight, when gain is none */
  why?: string;
}
const CROWD: Foe[] = ['swarm', 'undead'], TOUGH: Foe[] = ['juggernaut', 'boss'], BOTH: Foe[] = ['swarm', 'boss'];

export const PATH_CONTRACTS: Record<string, CardContract> = {
  sharpshooter: { promise: 'Reaches further and hits harder from afar.', against: BOTH, d: 'cannon' },
  barrage: { promise: 'Every extra shot at once makes all hit harder.', against: BOTH, mods: ['multishot'] },
  ruin: { promise: 'Hits harder for every ailment on the enemy.', against: BOTH, ...(RUNES.ruin ? { e: 'poison' as const } : { mods: ['serrated' as const] }) },
  tempest: { promise: 'A quick weapon builds up damage while it fires.', against: BOTH, mods: ['rapid'] },
  apotheosis: { promise: 'Triggers twice as often, harder critical hits.', against: BOTH, e: 'arcane', when: 'hit', what: 'nova' },
  cataclysm: { promise: 'Every 12th shot calls down a meteor.', against: CROWD },
  beltfed: { promise: 'A stream that builds up damage.', against: BOTH, d: 'bolt' },
  ricochet: { promise: 'Shots pierce and bounce on, keeping their force.', against: CROWD, d: 'bolt' },
  steelstorm: { promise: 'The faster it fires, the harder it hits.', against: BOTH, d: 'bolt', mods: ['rapid'] },
  heavyshot: { promise: 'Wider blasts that push enemies back.', against: CROWD, d: 'cannon' },
  clustershell: { promise: 'Shells split into three more bombs.', against: CROWD, d: 'cannon' },
  siegebreaker: { promise: 'Slow shots hit harder.', against: ['juggernaut', 'ogres'], d: 'cannon' },
  lens: { promise: 'Reaches further and hits harder from afar.', against: TOUGH, d: 'beam' },
  prism: { promise: 'The beam chains on, and extra beams make all of them hit harder.', against: CROWD, d: 'beam', mods: ['multishot'] },
  solarlance: { promise: 'Burns through every enemy on its line.', against: ['wall', 'swarm'], d: 'beam' },
  overvolt: { promise: 'Two more jumps.', against: CROWD, d: 'arc' },
  conductor: { promise: 'One more jump, and the first keeps more force.', against: CROWD, d: 'arc' },
  thunderhead: { promise: 'Two more jumps, and every jump makes it hit harder.', against: CROWD, d: 'arc' },
  widepulse: { promise: 'Pulses reach further and hit harder.', against: CROWD, d: 'nova' },
  resonantpulse: { promise: 'Quicker pulses that build up.', against: BOTH, d: 'nova' },
  heartquake: { promise: 'Pushes enemies back; slow pulses hit harder.', against: BOTH, d: 'nova' },
  shapedcharge: { promise: 'Wider, harder blasts.', against: CROWD, d: 'mine' },
  clustermine: { promise: 'Mines split into three small bombs.', against: CROWD, d: 'mine' },
  minefield: { promise: 'More mines, and ground of its element.', against: ['wall', 'swarm'], d: 'mine' },
  pack: { promise: 'One more familiar each time.', against: BOTH, d: 'summon' },
  brood: { promise: 'Familiars split when they kill.', dies: true, against: CROWD, d: 'summon', mods: ['multishot'] },
  alpha: { promise: 'Bigger familiars that bite more often and harder.', against: BOTH, d: 'summon' },
  starfall: { promise: 'One more meteor each time.', against: CROWD, d: 'meteor' },
  crater: { promise: 'Wider impacts that leave ground of its element.', against: ['wall', 'swarm'], d: 'meteor' },
  extinction: { promise: 'Every 6th shot calls one more, four times as strong.', against: BOTH, d: 'meteor' },
  barbs: { promise: 'The harpoon sticks longer and opens more armour, for every tower.', against: ['juggernaut', 'ogres'], d: 'harpoon', gain: 'group' },
  winch: { promise: 'Loads faster and stops tough enemies longer.', against: ['juggernaut', 'ogres'], d: 'harpoon' },
  whaler: { promise: 'Harder, and twice as hard against the wounded.', against: ['juggernaut', 'ogres'], d: 'harpoon' },
  longchute: { promise: 'Faster stones hit harder.', against: ['swarm', 'brutes'], d: 'boulder' },
  ironbound: { promise: 'The stone rolls on through more bodies.', against: ['swarm', 'brutes'], d: 'boulder' },
  landslide: { promise: 'Two stones, both harder.', against: ['swarm', 'brutes'], d: 'boulder' },
  longlever: { promise: 'Throws further and harder.', against: ['swarm', 'brutes'], d: 'spring' },
  counterweight: { promise: 'Lifts twice as much, and whoever it throws falls on two more.', against: ['swarm', 'brutes'], d: 'spring' },
  flywheel: { promise: 'Swings faster and hits harder.', against: ['swarm', 'brutes'], d: 'wrecker' },
  deadweight: { promise: 'A ball twice as heavy, which bodies slow half as much.', against: ['swarm', 'brutes'], d: 'wrecker' },
  twinballs: { promise: 'A second ball beside the first.', against: ['swarm', 'brutes'], d: 'wrecker' },
  twinplates: { promise: 'A second plate, both winding tighter while they wait.', against: ['swarm', 'brutes'], d: 'spring' },
  beamsplitter: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  longfocus: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  choir: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  afterimage: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  spectrumcrown: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  whitelight: { promise: 'Prism.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
};

export const CORE_CONTRACTS: Record<string, CardContract> = {
  splinter: { promise: 'Shots split twice more.', against: CROWD, d: 'cannon' },
  glacier: { promise: 'Kills burst into shards, and critical hits hit harder.', dies: true, against: CROWD, e: 'frost' },
  overdrive: { promise: 'Fires half again as fast.', against: BOTH, d: 'cannon' },
  farsight: { promise: 'Reaches much further and hits harder.', against: BOTH },
  conduit: { promise: 'Every hit chains to four more.', against: CROWD, d: 'cannon' },
  monolith: { promise: 'Three times the damage for a tower with one rune or none.', against: BOTH },
  echo: { promise: 'Bonus effects three times as often.', against: CROWD, when: 'hit', what: 'nova' },
  pyreheart: { promise: 'Burning ground and wider blasts.', against: ['wall', 'swarm'], d: 'cannon', e: 'fire' },
  horizon: { promise: 'Every 3rd shot becomes a black hole.', against: CROWD, gain: 'hold' },
  gambler: { promise: 'More and harder critical hits.', against: BOTH },
  homeward: { promise: 'Shots pierce on and fly back through the horde.', against: CROWD, d: 'bolt' },
  usury: { promise: 'Kills pay more gold.', against: CROWD, gain: 'gold' },
  hydralaw: { promise: 'Every Gatling bolt splits, three deep.', against: CROWD, d: 'bolt' },
  permafrost: { promise: 'Frozen enemies burst; frost towers gain Brittle Hex.', dies: true, against: CROWD, e: 'frost' },
  pyrelaw: { promise: 'Burning deaths spread; fire towers hit harder.', dies: true, against: CROWD, e: 'fire' },
  silence: { promise: 'A rune slot and more damage for every tower.', against: BOTH },
  glasslaw: { promise: 'More and much harder critical hits.', against: BOTH },
  regress: { promise: 'Bonus effects twice as often, and deeper.', against: CROWD, when: 'hit', what: 'nova' },
  purist: { promise: 'Towers of one element hit harder.', against: BOTH },
  broodlaw: { promise: 'One more familiar, and they split when they kill.', dies: true, against: CROWD, d: 'summon' },
  stormlaw: { promise: 'Every chain jumps three more times.', against: CROWD, d: 'arc', e: 'lightning' },
  lenslaw: { promise: 'Prisms add twice as much.', against: [], gain: 'none', why: 'a Prism is measured in tests/refraction.test.ts' },
  siegelaw: { promise: 'Much wider blasts that push back.', against: CROWD, d: 'cannon' },
};

export const RELIC_CONTRACTS: Record<string, CardContract> = {
  capitalism: { promise: 'Damage for the gold you hold.', against: [], gain: 'none', why: 'counted exactly in tests/cards-work.test.ts' },
  recursion: { promise: 'Bonus effects more often, and deeper.', against: CROWD, when: 'hit', what: 'nova' },
  shatterglass: { promise: 'Frozen enemies burst when they die.', dies: true, against: CROWD, e: 'frost' },
  plague: { promise: 'Poison jumps on when its carrier dies.', dies: true, against: ['swarm', 'brutes'], e: 'poison' },
  chainreaction: { promise: 'Explosions explode again.', against: CROWD, d: 'cannon' },
  twinsouls: { promise: 'Familiars that kill split in two.', dies: true, against: CROWD, d: 'summon' },
  kinetic: { promise: 'Shots that speed up gain twice as much.', against: BOTH, mods: ['accelerate'] },
  horizon: { promise: 'Bigger, longer black holes.', against: CROWD, mods: ['vortex'], gain: 'hold' },
  pyre: { promise: 'Burning deaths set others alight.', dies: true, against: CROWD, e: 'fire' },
  midas: { promise: 'More gold from every kill.', against: CROWD, gain: 'gold' },
  leyline: { promise: 'More range.', against: BOTH },
  whetstone: { promise: 'More damage.', against: BOTH },
  clockwork: { promise: 'Faster fire.', against: BOTH },
  conductor: { promise: 'Every chain jumps twice more.', against: CROWD, d: 'arc', e: 'lightning' },
  sunder: { promise: 'Shots pierce two more.', against: ['wall', 'swarm'] },
  hydra: { promise: 'Shots that split do it once more.', against: CROWD, mods: ['split'] },
  overgrowth: { promise: 'A rune slot.', against: [], gain: 'none', why: 'slots are counted in tests/cards-work.test.ts' },
  eye: { promise: 'More critical hits.', against: BOTH },
  bloodmoon: { promise: 'More damage against tougher enemies, more Essence.', against: BOTH },
  glasscannon: { promise: 'More damage, fewer lives.', against: BOTH },
  heartstone: { promise: 'Lives.', against: [], gain: 'none', why: 'lives are counted in tests/cards-work.test.ts' },
};
/** what an element is good at, against whom: it has to be among the better ones there */
export const ELEMENT_CONTRACTS: Record<ElementId, { promise: string; against: Foe[]; not: Foe[]; hold?: boolean }> = {
  fire: { promise: 'Burning ground stops the light ones.', against: ['swarm', 'wall'], not: ['undead', 'flyers'], hold: true },
  frost: { promise: 'Freezes enemies on the road.', against: ['swarm', 'brutes'], not: ['undead'], hold: true },
  lightning: { promise: 'Jumps through crowds and ignores armour.', against: ['swarm', 'juggernaut', 'undead'], not: ['burrower'] },
  gravity: { promise: 'Throws light enemies back and out of the air.', against: ['swarm', 'flyers'], not: ['ogres', 'boss'], hold: true },
  poison: { promise: 'Spreads and grows until they die.', against: ['swarm', 'brutes', 'wall'], not: ['undead'] },
  arcane: { promise: 'Critical hits, and no enemy resists it.', against: ['ogres', 'boss', 'undead'], not: ['shaman'] },
  gold: { promise: 'Coins lure enemies off the road.', against: ['swarm'], not: ['undead'], hold: true },
};
