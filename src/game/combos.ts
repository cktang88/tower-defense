// Combinations: the names, the riddles and what a found one says. Which exist and when they happen is not decided here:
// COMBO_IDS (sim/combos.ts) are counted by the battle itself, EVOLUTIONS (run.ts) are matched against a tower's runes.
// tests/combos.test.ts makes every one of them happen. A riddle hints at an effect and never names a rune or a tower.
import { RUNES, type ElementId, type Recipe } from '../sim/components';
import { COMBO_IDS, type ComboCount, type ComboId } from '../sim/combos';
import { AFFLICT, TRIAL } from '../sim/recipe';
import { VERB } from '../sim/surface';
import { RESONANCE_R, type WaveRecord } from '../sim/ledger';
import { FOCUS } from '../sim/refraction';
import { EVOLUTIONS, type Meta } from './run';
import { prog } from './meta';

export interface ComboText {
  name: string;
  /** one sentence: how it works */
  says: string;
  /** what the message in the battle says, short enough to read in a glance */
  brief: string;
  riddle: string;
  /** [icon, value, label] */
  facts?: [string, string, string][];
  /** its two halves as pictures: an element, or an icon of ui/icon-names.ts with a colour field */
  halves: [Half, Half];
  see?: string[]; words?: string;
}
export type Half = ElementId | `${string}/${string}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const COMBO_TEXT: Record<ComboId, ComboText> = {
  steam: { name: 'Steam', brief: 'Fire on ice makes fog. It slows enemies, but far towers cannot see them.', says: 'Fire on ice, or frost on fire, makes a fog that wets and slows everyone inside.', riddle: 'Two enemies meet on the ground and leave a cloud.',
    facts: [['speed', `×${VERB.fogSpeed}`, 'their speed in the fog'], ['inspect', `${VERB.fogSight}m`, 'how far towers see into it']], halves: ['fire', 'frost'], see: ['livewire'], words: 'fog wet cloud' },
  flashfire: { name: 'Flashfire', brief: 'Poisoned ground burns green, and the flames race along it.', says: 'Your fire on poisoned ground burns green and races along the road. The stronger the poison, the more damage it does.', riddle: 'What makes them sick also burns.',
    halves: ['poison', 'fire'], words: 'burn poison plague green fire flames' },
  shatter: { name: 'Shatter', brief: 'Something heavy hits a frozen enemy, and it bursts.', says: 'A blast, knockback or gravity breaks a frozen enemy: it dies and bursts over those beside it.', riddle: 'What stands still breaks easily.',
    facts: [['w-shatter', pct(VERB.shatterShare), 'of its full health hits the others'], ['speed', `${VERB.statueTime}s`, 'until the ice melts by itself']], halves: ['frost', 'm-explosive/fire'], see: ['packed'], words: 'freeze statue break ice' },
  livewire: { name: 'Live Wire', brief: 'Lightning runs further through the cold and the wet.', says: 'Lightning that meets a wet or chilled enemy loses no strength and leaps twice as far.', riddle: 'Never touch it with wet hands.',
    facts: [['e-lightning', `${VERB.wireHop}m`, `a leap, instead of ${VERB.hop}m`]], halves: ['frost', 'lightning'], see: ['steam'], words: 'chain wet chill' },
  grounding: { name: 'Grounding', brief: 'Gravity pulled a flyer down. Now it has to walk.', says: 'Gravity drags a flyer down, and while it walks the ground can burn, freeze or poison it.', riddle: 'Wings are no use to one who is too heavy.',
    facts: [['e-gravity', `${VERB.groundTime}s`, 'on foot']], halves: ['gravity', 'air-yes/frost'], words: 'flyer imp wraith' },
  gauss: { name: 'Gauss', brief: 'Lightning strikes an enemy in the air and slams it down.', says: 'Lightning that strikes an enemy in the air slams it back to the ground.', riddle: 'The highest thing in the field gets struck.',
    facts: [['e-lightning', '+80%', 'damage of that strike']], halves: ['gravity', 'lightning'], see: ['midair'], words: 'air throw slam' },
  jolt: { name: 'Jolt', brief: 'Lightning ran past another tower, and it fires faster.', says: 'Lightning that passes close to another tower speeds it up for a moment.', riddle: 'A good neighbour lends you some of its spark.',
    facts: [['speed', '×2', `fire rate for ${VERB.joltBank}s`], ['target', `${VERB.joltR}m`, 'how close it has to pass']], halves: ['lightning', 'speed/stone'], see: ['tune'], words: 'faster fire rate' },
  packed: { name: 'Packed Tight', brief: 'One tower drags them together, another hits them all.', says: 'A black hole drags enemies into one place, and another tower’s blast catches them all.', riddle: 'One shot is enough, if they all stand on the same stone.',
    facts: [['m-explosive', '4 or more', 'held enemies in one blast']], halves: ['gravity', 'm-explosive/fire'], see: ['anvil'], words: 'gather hold black hole area pull' },
  anvil: { name: 'Hammer and Anvil', brief: 'They crowd where they are stopped, and one blast hits them all.', says: 'Enemies crowd where a barricade or spearmen stop them, and one blast hits them all.', riddle: 'Stop the first, and the rest run into his back.',
    facts: [['m-explosive', '4 or more', 'stopped enemies in one blast']], halves: ['palisade/build', 'm-explosive/fire'], see: ['packed'], words: 'barricade militia hold gather area' },
  bait: { name: 'Easy Pickings', brief: 'They bend down for the coins, and another tower strikes.', says: 'Enemies that stoop for coins have their guard down, and every other tower hits them harder.', riddle: 'Greed bows its head.',
    facts: [['treasure', '+30%', 'damage while they loot'], ['speed', `${VERB.lootTime}s`, 'to pick a pile up']], halves: ['gold', 'swords/stone'], words: 'coins gold lure loot' },
  blackice: { name: 'Black Ice', brief: 'Knocked back on ice, they slide three times as far.', says: 'An enemy knocked back on icy ground slides three times as far.', riddle: 'A small push goes a long way, on the right floor.',
    facts: [['e-frost', `×${VERB.iceKnock}`, 'knockback on ice']], halves: ['frost', 'm-giant/stone'], see: ['shatter'], words: 'slide knockback push' },
  midair: { name: 'Caught Mid-Air', brief: 'One tower throws them up, another hits them as they fly.', says: 'Enemies one tower has thrown into the air take more damage from all the others.', riddle: 'There is nowhere to hide up there.',
    facts: [['target', '+25%', 'damage in the air']], halves: ['gravity', 'swords/stone'], see: ['gauss'], words: 'throw air juggle' },
  marked: { name: 'Open Season', brief: 'One tower curses them, and every other tower hits harder.', says: 'An enemy cursed by one tower takes more damage from every other tower and spell.', riddle: 'One points a finger, and everybody hits harder.',
    facts: [['m-hex', `+${pct(AFFLICT.curseAmp)}`, 'damage for each stack'], ['swords', `${AFFLICT.curseMax}`, 'stacks at most']], halves: ['m-hex/arcane', 'swords/stone'], words: 'curse hex mark' },
  ailing: { name: 'Salt in the Wound', brief: 'The more others have made them suffer, the harder it hits.', get says() { return RUNES.ruin ? 'A tower on the path of Ruin hits harder for each burn, poison, chill and freeze other towers have left on its enemy.' : 'A tower on the path of Ruin hits harder for every ailment other towers have left on its enemy.'; }, riddle: 'Let the others hurt it first, in as many ways as they can.',
    facts: [['spec', '+35%', 'for each different ailment']], halves: ['poison', 'spec/gold'], see: ['cashin'], words: `ruin burn poison chill${RUNES.ruin ? ' freeze' : ' bleed'}` },
  cashin: { name: 'All at Once', brief: 'All the suffering others had in store for it lands at once.', says: 'One tower sets off all the burning, poison and bleeding that other towers have left on an enemy.', riddle: 'Why wait for what it would suffer anyway?',
    facts: [['m-catalyst', `×${RUNES.catalyst ? TRIAL.kind * 2 : AFFLICT.catalystMul}`, `what was still to come${RUNES.catalyst ? ', from two ailments' : ''}`]], halves: ['poison', 'm-catalyst/arcane'], see: ['ailing'], words: 'detonate burn poison bleed' },
  glass: { name: 'Through the Glass', brief: 'A shot bends through the crystal and comes out stronger.', says: 'A tower shoots into a Prism, and the shot leaves it stronger, for where the Prism is looking.', riddle: 'It never fires, and yet it hits.',
    facts: [['d-prism', `+${pct(FOCUS)}`, 'damage at least']], halves: ['d-prism/frost', 'swords/stone'], see: ['tune'], words: 'prism bend route' },
  tune: { name: 'In Tune', brief: 'The crystal hums, and the towers around it hit harder.', says: 'A tower that carries a Resonance Crystal makes the towers around it stronger and faster.', riddle: 'It hums, and the neighbours sing along.',
    facts: [['resonance', RUNES.resonance ? '+35%' : '+20%', 'damage for each crystal'], ['target', `${RESONANCE_R}m`, 'how far it reaches']], halves: ['resonance/arcane', 'swords/stone'], see: ['glass'], words: 'aura neighbour amplifier' },
};

const R = (delivery: Recipe['delivery'], element: Recipe['element'], mods: Recipe['mods'] = [], when: Recipe['when'] = 'none', what: Recipe['what'] = 'nova', element2?: ElementId): Recipe => ({ delivery, element, mods, when, what, ...(element2 ? { element2 } : {}) });
/** a riddle for every Evolution, and one tower that is it: shown once found, and built by the test */
export const EVO_TEXT: Record<string, { riddle: string; ex: Recipe }> = {
  stormgun: { riddle: 'A stream of sparks looks for company.', ex: R('bolt', 'lightning', ['chain']) },
  clustersun: { riddle: 'It bursts, and what is left of it bursts again.', ex: R('cannon', 'fire', ['split', 'split']) },
  eventhorizon: { riddle: 'Come closer, says the dark, and they do.', ex: R('cannon', 'gravity', ['vortex']) },
  shatterstorm: { riddle: 'One icicle falls, and the whole roof follows.', ex: R('cannon', 'frost', ['shatter']) },
  plagueengine: { riddle: 'The sickness stays after the guest has left.', ex: R('nova', 'poison', ['lingering']) },
  lighthouse: { riddle: 'It turns all night, and no ship is glad to see it.', ex: R('beam', 'arcane', ['orbit']) },
  hydrakiln: { riddle: 'Small helpers who never come alone.', ex: R('summon', 'fire', ['duplicate']) },
  capitalcannon: { riddle: 'Throw money at the problem, from high above.', ex: R('cannon', 'gold') },
  armageddon: { riddle: 'The sky falls, and it brings friends.', ex: R('meteor', 'fire', ['split'], 'hit', 'nova') },
  railgun: { riddle: RUNES.ramjet ? 'Straight through all of them, and hotter the further it goes.' : 'Straight through all of them, and hotter every moment.', ex: R('beam', 'lightning', ['pierce', 'accelerate']) },
  boomerang: { riddle: 'Through their chests, and home through their backs.', ex: R('bolt', 'fire', ['return', 'pierce']) },
  prismlance: { riddle: 'One lucky strike calls for the next.', ex: R('bolt', 'arcane', [], 'crit', 'recast') },
  spectral: { riddle: 'One goes in, and many different ones come out.', ex: R('prism', 'arcane', ['split', 'pierce']) },
  halo: { riddle: 'A crown of blades, and nobody may come near.', ex: R('bolt', 'fire', ['orbit', 'multishot']) },
  tesla: { riddle: 'Every death is a spark for the next one.', ex: R('arc', 'lightning', [], 'kill', 'chain') },
  firestorm: { riddle: 'A heartbeat of flame, and the floor stays hot.', ex: R('nova', 'fire', ['lingering']) },
  steam: { riddle: 'Hot and cold under one roof.', ex: R('cannon', 'fire', [], 'none', 'nova', 'frost') },
  railstorm: { riddle: 'Up they go, and there the storm is waiting.', ex: R('cannon', 'gravity', [], 'none', 'nova', 'lightning') },
};

/** what a run has shown: `evo:<id>` for the Evolutions, the plain id for the rest */
export const comboFound = (m: Meta): string[] => [...COMBO_IDS.filter((id) => prog(m).found.includes(id)), ...EVOLUTIONS.filter((e) => m.evolutions.includes(e.id)).map((e) => `evo:${e.id}`)];
export const COMBO_COUNT = COMBO_IDS.length + EVOLUTIONS.length;
export const comboName = (id: string): string => COMBO_TEXT[id as ComboId]?.name ?? EVOLUTIONS.find((e) => `evo:${e.id}` === id)?.name ?? id;
/** the combinations of several waves added up */
export function together(waves: readonly WaveRecord[]): { combos: ComboCount[] } {
  const by = new Map<ComboId, ComboCount>();
  for (const w of waves) for (const c of w.combos ?? []) { const q = by.get(c[0]); if (q) { q[1] += c[1]; q[2] += c[2]; } else by.set(c[0], [...c]); }
  return { combos: [...by.values()].sort((a, b) => b[2] - a[2] || b[1] - a[1]) };
}
