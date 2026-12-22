// Bestiary lore: one line and one paragraph per enemy kind, and the homelands they march from.
// Shown by the monster inspector (src/ui/inspector.ts) and the Codex. Keep the voice grim, dry and short.
import type { EnemyKind } from '../sim/enemies';

export type HomelandId = 'warrens' | 'tuskhold' | 'barrow' | 'hellgate' | 'anvilwrack';

export interface Lore {
  /** epithet shown under the name */
  title: string;
  /** the one-liner: a proverb, a field note, a grudge */
  line: string;
  /** short bestiary paragraph */
  entry: string;
  /** how the Foundry's veterans deal with it */
  counsel: string;
  home: HomelandId;
}

export const LORE: Record<EnemyKind, Lore> = {
  goblin: {
    title: 'Gutterborn, Many-Handed',
    line: '“One goblin is a nuisance. A thousand is a weather system.”',
    entry: 'Gutter Goblins are born in litters, raised by nobody and named, if at all, after whatever they stole first. '
      + 'They do not fear death so much as fail to notice it coming. The Warlords spend them like small change, and the Warrens never run short.',
    counsel: 'Splash, chains and novas. Anything that hits one goblin should hit the six behind it.',
    home: 'warrens',
  },
  orc: {
    title: 'Tusk Brute of the Tuskhold',
    line: '“Tusk Brutes wear their armour the way other folk wear grudges: thick, rusted and never taken off.”',
    entry: 'Bred in the Tuskhold war-camps on raw meat and worse philosophy, a Brute learns early that a plate of iron settles most arguments. '
      + 'The plate takes its third of every blow, great or small; only lightning, fire and a good sharp point do not care.',
    counsel: 'Few heavy hits beat many light ones. Cannons, beams and arcane ignore what pellets cannot.',
    home: 'tuskhold',
  },
  skeleton: {
    title: 'Legionary of the Unpaid Dead',
    line: '“The Bone Legion marches for wages owed four hundred years ago. They have stopped asking politely.”',
    entry: 'Each Legionary is a soldier of a kingdom that went bankrupt mid-war and buried its army rather than pay it. '
      + 'Cold means nothing to them, venom finds no blood to spoil, and they keep perfect step out of sheer spite.',
    counsel: 'Fire and blunt force. Frost and poison are wasted breath on the already-dead.',
    home: 'barrow',
  },
  imp: {
    title: 'Cinder-Wing, Errand of the Pit',
    line: '“Imps are what the Hellgate sends when it cannot be bothered to walk.”',
    entry: 'Small, quick and wholly unburdened by roads, Cinder Imps flit over cliffs and ditches with a mouthful of embers and no plan at all. '
      + 'They were born in fire and find it merely relaxing.',
    counsel: 'Anything but fire: even a mine goes off as they pass over it. Watch the straight line to the gate, not the road.',
    home: 'hellgate',
  },
  ogre: {
    title: 'Mountain-Eater',
    line: '“An ogre does not walk through your defences. It forgets they were there.”',
    entry: 'Mountain Ogres come down from the Tuskhold peaks when the goats run out. Too heavy to throw, too stupid to stop, '
      + 'they stomp roadside towers flat out of mild irritation and keep the same unhurried pace into the Heart.',
    counsel: 'Slow it, then pour on sustained damage. Gravity barely lifts it; frost buys the time.',
    home: 'tuskhold',
  },
  burrower: {
    title: 'Delve Maw, the Floor That Bites',
    line: '“If the road shudders, step off it. If it opens, it is already too late.”',
    entry: 'The goblins herd Delve Maws through the Warrens like hogs, and like hogs they eat what they are given and then the herder. '
      + 'A Maw swims through bedrock and surfaces only to breathe, which it does through its teeth.',
    counsel: 'Hit it when it surfaces: lingering fields and fast-firing towers catch the short windows.',
    home: 'warrens',
  },
  shaman: {
    title: 'Hex-Speaker of the Totem Fires',
    line: '“The shaman does not fight. It simply makes sure everyone else keeps fighting.”',
    entry: 'Hex Shamans hang bone fetishes on anything that stands still long enough and mutter wards over the brutes around them every few heartbeats. '
      + 'The Tuskhold keeps them for exactly this: a shaman behind a wall of iron is a wall that heals.',
    counsel: 'Kill it first. Snipers, elite-targeting and arcane break the ward before it is renewed.',
    home: 'tuskhold',
  },
  boss: {
    title: 'Lord of the Hellgate, Breaker of Hearths',
    line: '“It was a king once. It kept the crown and ate the kingdom.”',
    entry: 'The Abyssal Warlord walks out of the Hellgate wrapped in its own furnace-light and drags a tide of goblins behind it like a cloak. '
      + 'Wound it and it roars a War Cry that silences your towers; corner it and it raises a bone shield and calls the wraiths. It has never once hurried.',
    counsel: 'Save your Cataclysms for its phases. Spread towers so one War Cry cannot silence them all.',
    home: 'hellgate',
  },
  wraith: {
    title: 'Rime Wraith, Breath of the Barrow',
    line: '“You cannot shoot what is only mostly there.”',
    entry: 'When a Legionary is too broken to march, the cold in it leaves without the bones. A Rime Wraith drifts over the battlefield like a draught under a door, '
      + 'and a good third of your arrows simply pass through the space where it was thinking of being.',
    counsel: 'Damage that does not travel: beams, novas and burning ground never miss it.',
    home: 'barrow',
  },
  juggernaut: {
    title: 'Siege Engine of the Anvilwrack',
    line: '“Somebody built this on purpose. Somebody signed it.”',
    entry: 'The Anvilwrack is the Foundry’s dark twin: a forge that makes nothing but doors to knock down. Its Juggernauts are slabbed in riveted iron, '
      + 'driven by goblins chained inside, and they treat towers and palisades as speed bumps.',
    counsel: 'Fire and explosions peel its plates. Burn it, blast it, and keep your palisades out of its way.',
    home: 'anvilwrack',
  },
};

export interface Homeland {
  id: HomelandId;
  name: string;
  /** who lives there */
  people: string;
  /** "where they come from" vignette, two or three short paragraphs */
  vignette: string[];
  /** a closing proverb from the Foundry */
  motto: string;
  /** accent colour for the page */
  color: string;
  /** baked diorama layers (public/assets/ui/homelands/<id>-{bg,mid,fg}.webp, tools/homelands) */
  art: string;
  kinds: EnemyKind[];
}

export const HOMELANDS: Record<HomelandId, Homeland> = {
  warrens: {
    id: 'warrens', name: 'The Warrens of Gutterdeep', people: 'Gutter Goblins and their Delve Maws', color: '#9cff6e',
    vignette: [
      'Under the old cistern-towns the drains go down further than drains should. The Goblins call it Gutterdeep and call it home, '
      + 'which tells you all you need to know about their standards.',
      'Every tunnel is a nursery, a larder and a latrine, usually at once. Litters hatch faster than they can be counted, so nobody counts. '
      + 'The Delve Maws are kept in the deep sumps and fed on whoever lost the last argument.',
      'When the Warlord blows its horn the whole Warren empties upward like a kicked anthill, and keeps emptying for a very long time.',
    ],
    motto: 'For every goblin you see, there are nine you have not met yet.',
    art: 'warrens', kinds: ['goblin', 'burrower'],
  },
  tuskhold: {
    id: 'tuskhold', name: 'The Tuskhold War-Camps', people: 'Tusk Brutes, Hex Shamans and the Mountain Ogres', color: '#ffb04a',
    vignette: [
      'High on the shoulder of the mountains, the Tuskhold is less a city than a permanent argument with a palisade around it. '
      + 'Brutes spar in the mud pits from dawn to dusk, and the loser does the cooking.',
      'Totem fires burn on every ridge. The Hex Shamans tend them, read omens in the smoke, and are wise enough always to find good ones. '
      + 'Above the camps the Ogres sleep in caves they ate their way into.',
      'They come down the passes for one reason only: someone told them the Foundry was the last forge left in the world, and the Tuskhold has a great deal of iron to sharpen.',
    ],
    motto: 'Kill the one with the feathers first.',
    art: 'tuskhold', kinds: ['orc', 'shaman', 'ogre'],
  },
  barrow: {
    id: 'barrow', name: 'The Barrow of the Unpaid', people: 'The Bone Legion and its Rime Wraiths', color: '#bfefff',
    vignette: [
      'A whole army was buried in the Barrow, in ranks, still in its boots, because the treasury was empty and a mass grave is cheaper than a pension.',
      'The cold has kept them neat. On still nights you can hear them drilling under the frost: the creak of the column turning, the sergeant counting a pay roll that never arrives.',
      'The Legion does not hate the living. It merely has an outstanding invoice, and the Foundry is the nearest building with a vault.',
    ],
    motto: 'The dead do not tire, but they do fall apart. Help them.',
    art: 'barrow', kinds: ['skeleton', 'wraith'],
  },
  hellgate: {
    id: 'hellgate', name: 'The Hellgate of Ash', people: 'The Abyssal Warlord and its Cinder Imps', color: '#ff5a2a',
    vignette: [
      'Where the world wore thin, something pushed. The Hellgate is a wound in the sky over a plain of black glass, ringed by spires that were once a cathedral and have opinions about it.',
      'Imps boil out of it like sparks from a kicked hearth, and every few generations the gate shudders, widens, and lets out something that was a king before the fire got it.',
      'The Warlord keeps no court and gives no speeches. It simply walks toward the brightest flame it can see, and lately that has been yours.',
    ],
    motto: 'It wants the Heart because it has none of its own. Do not lend it yours.',
    art: 'hellgate', kinds: ['boss', 'imp'],
  },
  anvilwrack: {
    id: 'anvilwrack', name: 'The Anvilwrack Siegeworks', people: 'The Siege Juggernauts and their chained crews', color: '#c8b8a0',
    vignette: [
      'Every forge has a shadow. The Anvilwrack was built by smiths who left the Foundry in a dispute over who owned the fire, and kept building in spite.',
      'Its hammers never stop. Its chimneys rain soot for forty miles. Its foremen chain goblins into the bellies of iron engines and point them downhill.',
      'They do not want the Foundry burned. They want it taken, intact, so they can finally prove they were right.',
    ],
    motto: 'What one smith can forge, another can break. Make sure it is you.',
    art: 'anvilwrack', kinds: ['juggernaut'],
  },
};

export const HOMELAND_ORDER: HomelandId[] = ['warrens', 'tuskhold', 'barrow', 'hellgate', 'anvilwrack'];
export const homelandOf = (k: EnemyKind): Homeland => HOMELANDS[LORE[k].home];

/** Bestiary milestones (lifetime kills of a kind): each one reveals another line of the Codex entry. */
export const BESTIARY_RANKS = [
  { kills: 1, name: 'Sighted' },
  { kills: 50, name: 'Studied' },
  { kills: 500, name: 'Mastered' },
] as const;
export const BOSS_RANKS = [1, 3, 10];
export function bestiaryRank(kind: EnemyKind, kills: number): number {
  const steps = kind === 'boss' || kind === 'juggernaut' ? BOSS_RANKS : BESTIARY_RANKS.map((r) => r.kills);
  let r = 0;
  for (const s of steps) if (kills >= s) r++;
  return r;
}
