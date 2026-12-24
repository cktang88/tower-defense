// The second set of tower paths: every one changes how the tower is used (where it stands, what stands beside it, when it pays off).
// They are the game's paths since 23 December 2026. PATHS2=0 for tests and balance runs, ?paths2=0 in the browser: the old ones. Every id is an old one, so a save
// simply gets the new path of that name. What a path does lives in World (look for `path.`); what it needs is on `stats.path`.
import type { TowerStats } from './recipe';
import type { DeliveryId } from './components';

export const PATHS = { on: (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PATHS2 !== '0' && !(typeof location !== 'undefined' && /[?&]paths2=0/.test(location.search ?? '')) };

/** the behaviours a tower has from its paths */
export interface PathRules {
  /** Lookout: metres round the tower where it cannot aim */ blind?: number;
  /** Close Quarters: faster with an enemy at its feet */ close?: boolean;
  /** Vulture: hits harder on whoever another tower burns or froze */ vulture?: boolean;
  /** Ambush: saves up while nobody is in reach */ ambush?: boolean;
  /** Lone Giant: grows in battle while no tower is near; `alone` is for World to fill in */ giant?: boolean; alone?: boolean;
  /** Cataclysm Engine: deaths in its reach call a meteor */ tolls?: boolean;
  /** Sweep: a Gatling that does not aim */ sweep?: boolean;
  /** Ricochet Rounds: how many towers a round may bounce off */ walls?: number;
  /** Storm of Steel: a barrel for every enemy round it */ ring?: boolean;
  /** Crater: seconds the pit under each blast stays */ pit?: number;
  /** Cluster Shells: bombs a shell drops along the road */ rain?: number;
  /** Weld: how many times its reach it follows the enemy it holds */ weld?: number;
  /** Crossed Beams: twice as hot where another Lens burns too */ cross?: boolean;
  /** Solar Lance: gathers what it deals and strikes with it */ lance?: boolean;
  /** Live Wire: how far off the tower at the other end may stand */ wire?: number;
  /** Long Arc: how many times as far its lightning jumps */ leap?: number;
  /** Thunderhead: a cloud goes with the crowd */ cloud?: boolean;
  /** Barbs: harder for every harpoon that sticks in the enemy */ barbs?: boolean;
  /** Winch: metres it drags a big enemy back */ winch?: number;
  /** Whaler: chains two big enemies together */ tie?: boolean;
  /** Undertow: every how many pulses it drags them in */ pull?: number;
  /** Chorus: beats faster for every tower in its circle */ choir?: boolean;
  /** Heartquake: every how many pulses the earth shakes */ quake?: number;
  /** Crawlers: metres at which a mine starts after somebody */ crawl?: number;
  /** Daisy Chain: one mine sets off the next */ daisy?: boolean;
  /** Minefield: mines it lays ahead of need */ field?: number;
  /** Guard Post: familiars hold the road beside the Kiln */ guard?: boolean;
  /** Carrion: every how many deaths near it a familiar rises */ carrion?: number;
  /** Powder Kegs: familiars burst */ keg?: boolean;
  /** Starfall: small meteors in a row */ row?: number;
  /** Standing Stone: seconds the meteor stays as a rock */ rock?: number;
  /** Extinction Event: strikes the same place again, up to so many times as strong */ again?: number;
  /** Beamsplitter: a whole copy for a second enemy */ twins?: boolean;
  /** Long Focus: fed from any distance */ afar?: boolean;
  /** Choir: shots that come together leave as one */ sing?: boolean;
  /** Afterimage: most copies it stores */ store?: number;
  /** Spectrum Crown: ways a shot from another Prism parts */ crown?: number;
  /** White Light: shots carry every element that feeds it */ white?: boolean;
  /** Long Chute: weak at first, strong after a long run */ run?: boolean;
  /** Snowball: small bodies make it bigger */ snow?: boolean;
  /** Landslide: rolls back, so many times as strong */ back?: number;
  /** Long Lever: how many it throws at most */ few?: number;
  /** Human Cannonballs: they land like bombs */ shot?: boolean;
  /** Relay: a second plate throws them on */ relay?: boolean;
  /** Flywheel: empty swings are saved up */ idle?: boolean;
  /** Dead Weight: big ones do not stop the ball */ plough?: boolean;
  /** Full Circle: the ball flies round the crane */ round?: boolean;
  /** The Big One: shells it saves for a crowd that cannot run */ hoard?: number;
}
export const NO_PATH: Readonly<PathRules> = Object.freeze({});
/** the damage a tower's sheet promises (refreshDps) knows nothing of these rules, so it is multiplied by what a fight gave: half a minute
 *  on one big enemy that stands still (tests/paper.test.ts). Only for show: no rule of the game reads it */
const SHOWN: Partial<Record<keyof PathRules, number>> = { vulture: 0.75, ring: 3, rain: 3.2, hoard: 0.4, weld: 2.2, lance: 1.5, cloud: 3.2, crawl: 6.5, daisy: 3, again: 2, barbs: 1.4 };
export const shown = (p: Readonly<PathRules>): number => { let k = 1; for (const r in SHOWN) if (p[r as keyof PathRules]) k *= SHOWN[r as keyof PathRules]!; return k; };
/** paths that make a tower faster never do so more than this many times together */
export const FASTEST = 4;
/** what the paths of a crowd weapon add to a hit counts this much on a big enemy */
export const TOUGH = 0.25;
export const LOOKOUT = { blind: 10, range: 1.5, far: 0.03, slower: 0.75 } as const;
export const CLOSE = { reach: 6, fast: 2, range: 0.85, /** what rolls or swings gains from its speed as well */ by: { boulder: 1.8, wrecker: 1.7 } as Partial<Record<DeliveryId, number>> } as const;
export const VULTURE = { harder: 1.5, else: 0.7, ail: 0.08 } as const;
export const AMBUSH = { most: 12, fast: 3, harder: 1.4 } as const;
/** `step` seconds of battle make it grow once, `most` times; each time its hits gain `harder` and its reach `further` */
export const GIANT = { alone: 12, step: 12, most: 5, harder: 0.17, lone: 0.13, further: 0.1, slow: 0.12, big: 0.05, single: ['beam', 'harpoon'] as readonly string[] } as const;
/** how often a Lone Giant has grown after so many seconds */
export const giantStage = (grown = 0) => Math.min(GIANT.most, Math.floor(grown / GIANT.step + 1e-9));
/** the meteor does what the tower does in `worth` seconds, and the next one cannot come for `wait` seconds */
export const TOLLS = { deaths: 50, wait: 10, worth: 12, radius: 6, /** of one that falls on a single enemy */ narrow: 2.5, by: { bolt: 0.05, cannon: 0.06, nova: 0.3, beam: 1.3, harpoon: 3, spring: 0.03, arc: 0.05 } as Partial<Record<DeliveryId, number>> } as const;
/** half the fan in radians at its widest and its narrowest, seconds for one way across it, how far off the line it still finds somebody */
export const SWEEP = { half: Math.PI / 3, least: 0.2, time: 1.5, slice: 0.12, fast: 2 } as const;
/** a round looks for a tower this near to where it struck, and from there for an enemy */
export const WALLS = { most: 3, tower: 18, enemy: 14, harder: 2 } as const;
export const STORM = { barrels: 8, share: 0.3, each: 3 } as const;

export const PIT = { secs: 5, wide: 1.25, harder: 1.6, mass: 0.15 } as const;
/** bombs, metres of road they fall on, how wide and how hard each is against the whole shell, metres over the ground where it bursts */
export const RAIN = { bombs: 5, road: 15, wide: 0.75, share: 0.4, harder: 3.3, high: 6 } as const;
/** shells saved, how much harder they hit and how much on enemies held fast, how many small enemies held within `near` metres are worth it */
export const HOARD = { most: 5, /** no fewer at once */ least: 3, harder: 0.7, stuck: 1.2, held: 5, near: 4 } as const;
/** seconds on one enemy before a blow, seconds it is dark afterwards, how often the blow repeats what the beam has dealt since it began, at most so many seconds' worth */
export const LANCE = { gather: 4, dark: 1.2, times: 2.5, most: 10 } as const;
/** Crossed Beams: what it gains alone, and on top of that beside another */
export const ALONE = 1.25, CROSSED = 1.6;
/** metres to the other tower, seconds between two strokes, how hard against a zap, how near the wire */
export const WIRE = { reach: 14, every: 0.3, harder: 26, near: 1.4, most: 3 } as const;
/** a jump gains its own strength again over `metres` */
export const LEAP = { far: 2, metres: 2.5 } as const;
/** radius of the cloud, enemies it strikes at once, seconds between strokes, how fast it drifts, how far it looks for the next one, seconds until a new one gathers */
export const CLOUD = { harder: 6, wide: 6, most: 10, every: 0.4, speed: 7, next: 14, gather: 3, high: 11, few: 0.2, full: 8, /** what a Coil's rate is before runes: a slow one strikes as rarely from its cloud and its wires */ rate: 2 } as const;
/** what each harpoon in the enemy adds, and how many count */
export const BARBS = { each: 1 / 3, most: 4 } as const;
/** metres back for a big enemy and for a Warlord, how fast; each further pull on the same one is half as long */
export const WINCH = { far: 8, boss: 3, speed: 12, harder: 2 } as const;
/** how far apart the two may stand, seconds the chain holds, the share the other one suffers, seconds a small one lies that trips over it, how near the chain */
export const TIE = { reach: 14, secs: 12, share: 1.4, trip: 0.8, near: 1 } as const;
/** how hard it drags, and how much harder a pulse hits right at the tower than at its rim */
export const PULL = { every: 3, force: 3.2, close: 4.5, most: 3 } as const;
export const CHOIR = { each: 0.67, most: 3 } as const;
/** the great pulse: how much further and harder, seconds they lie, seconds of silence after it */
export const QUAKE = { every: 5, wide: 1.5, harder: 12, lie: 1.2, silent: 4 } as const;
/** metres a mine sees, how fast it runs, how much harder at most it hits for running all that way: this, and its own */
export const CRAWL = { reach: 14, speed: 9, harder: 4, /** in a Minefield, where a pack runs at once */ pack: 1, /** what is left of a mine when it runs on after its first blast */ again: 0.6, /** the most a run and a chain make of one mine together */ most: 6 } as const;
/** metres to the next mine, seconds until it goes, how much harder each is than the one before, and after how many it is at its strongest */
export const DAISY = { reach: 5, wait: 0.12, harder: 1.5, most: 4, row: 3, share: 0.75 } as const;
/** mines that lie, seconds they last, how much faster it lays them, metres from which they leap at a big one, how many of them, metres a second */
export const FIELD40 = { most: 40, life: 120, fast: 2, leap: 12, pack: 10, speed: 16 } as const;
/** metres round its post a familiar goes for somebody, seconds a small enemy stands to fight it, how long it lives and how much harder it bites there */
export const GUARD = { reach: 8, hold: 1, life: 26, harder: 3.5 } as const;
export const CARRION = { deaths: 2, reach: 14, life: 14, harder: 3 } as const;
/** a burst: metres, bites' worth and so much more for every bite it had left; metres to the next one, seconds until that goes */
export const KEG = { radius: 3, worth: 26, left: 1, next: 3, wait: 0.12 } as const;
/** metres of road they fall on, how wide and how hard each is against the whole one, seconds between two */
export const ROW = { road: 30, wide: 0.7, share: 0.62, gap: 0.12 } as const;
/** metres from the rock at which they stand, seconds a road stays free after one, how much harder this tower hits those who stand there */
export const ROCK = { secs: 5, reach: 2.6, free: 5, harder: 5 } as const;
/** how much wider each is than the one before; how many make a crowd, and how strong it gets on fewer */
export const AGAIN = { most: 4, wide: 0.12, crowd: 3, lone: 2 } as const;
/** share of the blow up to `weak` metres, and from `strong` metres on */
export const CHUTE = { weak: 10, soft: 0.8, strong: 25, hard: 4 } as const;
export const SNOW = { each: 0.12, most: 2.5 } as const;
export const SLIDE = { /** that many come back, each with this share of the blow on small enemies */ stones: 3, harder: 1.1, apart: 2.4, big: 0.3, slow: 0.15, tired: 6, kick: 17 };
/** how much further, how many */
/** how often a body is thrown on, and how much harder it falls each time */
export const PASS = { times: 2, harder: 1.1, slow: 0.05 } as const;
export const LEVER = { far: 2, few: 5, harder: 1.3 } as const;
/** the bomb a body is: metres, share of its fall's blow */
export const SHOT = { radius: 3, share: 0.75 } as const;
/** gain for every empty swing, and how many count */
export const IDLE = { each: 0.67, most: 3, /** the blow with all of them behind it: metres it shakes, and the share */ quake: 5, share: 0.6 } as const;
/** speed the ball keeps after a big one, how much harder it hits those, how much further it shoves them */
export const PLOUGH = { keep: 0.6, harder: 2, shove: 1.5, weight: 1.6 } as const;
/** gain in speed with every half round, at most; nearest and farthest way round, metres; how much harder it hits */
export const ROUND = { each: 0.15, most: 3, near: 5.5, far: 10, hard: 1.7 } as const;
/** Long Focus: gain for every metre from the gun to the Prism, and at most */
export const AFAR = { each: 0.05, most: 2 } as const;
/** seconds the crystal gathers a chord, gain for every further shot in it, and at most */
export const CHORD = { secs: 0.6, each: 0.06, most: 1.25 } as const;
export const STORE = { most: 100, fast: 5, each: 3 } as const;
export const CROWN = { ways: 3, share: 0.75 } as const;
/** what each further element does of the shot's damage, and how much harder the shot itself hits for each */
export const WHITE = { share: 0.5, each: 0.22 } as const;

export interface NewPath { name: string; icon?: string; blurb: string; /** the fine print, for the Field Guide only */ more?: string; /** what the card of one weapon says instead, where the general text would be wrong or speak of other weapons; `has`: the paths the tower has, where two of them change each other */ card?: (d: DeliveryId, has: readonly string[]) => string | undefined; apply: (s: TowerStats) => void; /** weapons it would do nothing for */ not?: DeliveryId[]; /** paths it would work against: a tower with one is not offered it */ against?: string[] }
const rule = (r: PathRules) => (s: TowerStats) => { s.path = { ...s.path, ...r }; };

// Cards are read in a fight: at most two short sentences and 26 words, 1.5× and never "half as much again", what it costs always on the card, and every
// number out of the rules above. What nobody needs for choosing goes into `more`.
const less = (k: number) => `${Math.round(100 * (1 - k))}%`, grown = (each: number) => +(1 + each * GIANT.most).toFixed(2);
const foes = (d: DeliveryId) => (GIANT.single.includes(d) ? 'enemies' : 'small enemies');
const BIG = `Crowd weapons gain only a quarter of the extra damage on big enemies.`;
export const NEW_PATHS: Record<string, NewPath> = {
  sharpshooter: { name: 'Lookout', blurb: `${LOOKOUT.range}× range, and the farther the shot, the harder it hits. It cannot aim at anyone within ${LOOKOUT.blind} m. ${less(LOOKOUT.slower)} slower.`, card: (d) => (d === 'nova' ? `${LOOKOUT.range}× range, and the farther the enemy, the harder the hit. ${less(LOOKOUT.slower)} slower.` : undefined), not: ['boulder', 'spring', 'wrecker'], apply: (s) => { s.range *= LOOKOUT.range; s.far += LOOKOUT.far; s.rate *= LOOKOUT.slower; rule({ blind: LOOKOUT.blind })(s); } },
  barrage: { name: 'Close Quarters', icon: '⚔', blurb: `${CLOSE.fast}× as fast while an enemy is within ${CLOSE.reach} m. ${less(CLOSE.range)} less range.`, card: (d) => `${CLOSE.by[d] ?? CLOSE.fast}× as fast while an enemy is within ${CLOSE.reach} m. ${less(CLOSE.range)} less range.`, apply: (s) => { s.range *= CLOSE.range; rule({ close: true })(s); } },
  ruin: { name: 'Vulture', icon: '⚚', blurb: `${VULTURE.harder}× damage to enemies another tower set on fire or froze. ${less(VULTURE.else)} less to everyone else.`, card: (d) => `${VULTURE.harder}× damage to ${foes(d)} another tower set on fire or froze. ${less(VULTURE.else)} less to everyone else.`, more: `${BIG} Its own burns, poison and chill add a little too.`, apply: (s) => { s.ail += VULTURE.ail; rule({ vulture: true })(s); } },
  tempest: { name: 'Ambush', icon: '⌛', blurb: `Charges while nobody is in reach, up to ${AMBUSH.most} seconds. Then it attacks ${AMBUSH.fast}× as fast and hits harder until that runs out.`, more: `While charged it deals ${AMBUSH.harder}× damage. ${BIG}`, apply: rule({ ambush: true }) },
  apotheosis: { name: 'Lone Giant', icon: '☖', blurb: `Grows for a minute of battle, up to ${grown(GIANT.further)}× range and ${grown(GIANT.harder)}× damage to small enemies. Only while no tower stands within ${GIANT.alone} m.`, card: (d) => `Grows for a minute of battle, up to ${grown(GIANT.further)}× range and ${GIANT.single.includes(d) ? `${grown(GIANT.lone)}× damage` : `${grown(GIANT.harder)}× damage to small enemies`}. Only while no tower stands within ${GIANT.alone} m.`, more: `A Focus Lens or Harpoon Gun grows to ${grown(GIANT.lone)}× damage to everyone.`, against: ['resonantpulse'], apply: (s) => { s.slow += GIANT.slow; rule({ giant: true })(s); } },
  cataclysm: { name: 'Cataclysm Engine', blurb: `Every ${TOLLS.deaths} deaths in its range call a meteor onto the biggest crowd on the map.`, card: (d) => `Every ${TOLLS.deaths} deaths in its range call a meteor onto the ${GIANT.single.includes(d) ? 'strongest enemy' : 'biggest crowd'} on the map.`, more: `It does not matter who killed them. At most one meteor every ${TOLLS.wait} seconds. A Focus Lens or Harpoon Gun calls it onto the strongest enemy.`, apply: (s) => { s.slow += GIANT.slow; rule({ tolls: true })(s); } },
  beltfed: { name: 'Sweep', icon: '⌔', blurb: `${SWEEP.fast}× as fast, but it stops aiming. It sprays from side to side over everyone in front of it.`, more: 'It covers up to a third of a circle. It aims again while it fires through a Prism.', apply: rule({ sweep: true }) },
  ricochet: { name: 'Ricochet Rounds', blurb: `Bullets bounce off your other towers to a new enemy, up to ${WALLS.most} times. Each bounce doubles their damage.`, apply: rule({ walls: WALLS.most }) },
  steelstorm: { name: 'Storm of Steel', blurb: `Shoots ${STORM.barrels} barrels at enemies all around. Each bullet deals ${STORM.share}× damage.`, more: `No more than ${STORM.each} barrels shoot at the same enemy.`, apply: (s) => { s.damage *= STORM.share; s.projectiles += STORM.barrels - 1; s.own += STORM.barrels - 1; rule({ ring: true })(s); } },
  heavyshot: { name: 'Crater', icon: '◡', blurb: `Shells leave a pit for ${PIT.secs} seconds. It slows enemies to half speed, and small ones in it take ${PIT.harder}× damage from this tower.`, more: 'The wider its blast, the harder it hits.', apply: (s) => { s.mass += PIT.mass; rule({ pit: PIT.secs })(s); } },
  clustershell: { name: 'Cluster Shells', blurb: `The shell bursts in the air and drops ${RAIN.bombs} bombs along the road.`, apply: rule({ rain: RAIN.bombs }) },
  lens: { name: 'Weld', icon: '⚭', blurb: 'Follows its target out to 2× range, and gets up to 3× as hot.', apply: rule({ weld: 2 }) },
  prism: { name: 'Crossed Beams', icon: '✕', blurb: `${ALONE}× damage, or ${ALONE * CROSSED}× while another Focus Lens burns the same enemy.`, more: 'It heats up twice as fast.', apply: (s) => { s.damage *= ALONE; rule({ cross: true })(s); } },
  solarlance: { name: 'Solar Lance', blurb: `After ${LANCE.gather} seconds on one enemy it strikes for ${LANCE.times}× all it has dealt so far. Then it goes dark for a moment.`, apply: rule({ lance: true }) },
  overvolt: { name: 'Live Wire', icon: '⌇', blurb: `Strings wires to the nearest ${WIRE.most} towers within ${WIRE.reach} m. Enemies that cross one are struck hard.`, more: 'Its own lightning also jumps to 2 more enemies.', apply: (s) => { s.chain += 2; rule({ wire: WIRE.reach })(s); } },
  conductor: { name: 'Long Arc', blurb: `Its current jumps ${LEAP.far}× as far. The longer the jump, the harder it hits.`, more: 'It goes to the farthest enemy it can find, even on another road.', apply: rule({ leap: LEAP.far }) },
  thunderhead: { name: 'Thunderhead', blurb: 'A storm cloud follows the biggest crowd and strikes it. The bigger the crowd, the harder it strikes.', apply: rule({ cloud: true }) },
  barbs: { name: 'Barbs', blurb: `Each harpoon stuck in an enemy makes the next hit a third harder, up to ${BARBS.most} harpoons.`, more: 'Harpoons from other Harpoon Guns count too.', apply: rule({ barbs: true }) },
  winch: { name: 'Winch', blurb: `Drags a big enemy ${WINCH.far} m back, a Warlord ${WINCH.boss} m. After that it deals ${WINCH.harder}× damage to them.`, more: 'Each further pull on the same enemy is half as long.', apply: rule({ winch: WINCH.far }) },
  whaler: { name: 'Whaler', blurb: `Chains two big enemies together. Damage to one also hits the other, ${TIE.share}× as hard.`, more: 'Small enemies trip over the chain.', apply: rule({ tie: true }) },
  widepulse: { name: 'Undertow', icon: '⊚', blurb: `Every third pulse drags small enemies in. The closest take up to ${PULL.most}× damage.`, more: BIG, apply: (s) => { rule({ pull: PULL.every })(s); } },
  resonantpulse: { name: 'Chorus', blurb: `Pulses faster for every other tower in its range, up to 3× with ${CHOIR.most}.`, against: ['apotheosis'], apply: rule({ choir: true }) },
  heartquake: { name: 'Heartquake', blurb: `Every fifth pulse is an earthquake: ${QUAKE.harder}× damage, ${QUAKE.wide}× range, and small enemies fall over. Then it rests ${QUAKE.silent} seconds.`, apply: rule({ quake: QUAKE.every }) },
  shapedcharge: { name: 'Crawlers', icon: '⁂', blurb: `Mines run into the crowd and explode twice. The farther they ran, the harder they hit, up to ${1 + CRAWL.harder}×.`, card: (_, has) => has.includes('minefield') ? `Mines run into the crowd and explode once. The farther they ran, the harder they hit, up to ${1 + CRAWL.pack}×.` : undefined, apply: rule({ crawl: CRAWL.reach }) },
  clustermine: { name: 'Daisy Chain', icon: '⚯', blurb: `Lays ${DAISY.row} smaller mines at a time. Each one sets off the next, ${DAISY.harder}× as strong.`, more: `Each mine deals ${DAISY.share}× damage by itself and sets off those within ${DAISY.reach} m. The chain stops getting stronger after ${DAISY.most} mines.`, apply: (s) => { s.projectiles += DAISY.row - 1; s.damage *= DAISY.share; rule({ daisy: true })(s); } },
  minefield: { name: 'Minefield', blurb: `Lays mines ${FIELD40.fast}× as fast, even with nobody there, up to ${FIELD40.most}. When a big enemy comes, ${FIELD40.pack} of them leap at it.`, card: (_, has) => has.includes('shapedcharge') ? `Makes mines ${FIELD40.fast}× as fast, even with nobody there. Up to ${FIELD40.most} wait at the tower and run when a crowd comes near.` : undefined, apply: (s) => { s.rate *= FIELD40.fast; rule({ field: FIELD40.most })(s); } },
  pack: { name: 'Guard Post', icon: '⛨', blurb: `Familiars guard the road beside the Kiln. Small enemies have to stop and fight them, and take ${GUARD.harder}× damage.`, more: 'Familiars on guard live twice as long.', apply: rule({ guard: true }) },
  brood: { name: 'Carrion', icon: '☠', blurb: `Every second enemy that dies within ${CARRION.reach} m rises as a familiar with ${CARRION.harder}× damage.`, more: 'It does not matter who killed it.', apply: rule({ carrion: CARRION.deaths }) },
  alpha: { name: 'Powder Kegs', icon: '✹', blurb: 'Familiars explode when they die, and set off the others nearby.', apply: rule({ keg: true }) },
  starfall: { name: 'Starfall', blurb: 'Drops 6 smaller meteors in a row along the road instead of one.', more: `Each deals ${ROW.share}× damage. The row is ${ROW.road} m long.`, apply: rule({ row: 6 }) },
  crater: { name: 'Standing Stone', icon: '▲', blurb: `The meteor stays as a rock and stops small enemies for ${ROCK.secs} seconds. The next meteor hits them ${ROCK.harder}× as hard.`, more: `A road has one rock at a time, and none for ${ROCK.free} seconds after it.`, apply: rule({ rock: ROCK.secs }) },
  extinction: { name: 'Extinction Event', blurb: `Meteors keep hitting the same place while enemies are there, each one stronger, up to ${AGAIN.most}×.`, more: `On fewer than ${AGAIN.crowd} enemies it stops at ${AGAIN.lone}×.`, against: ['starfall'], apply: rule({ again: AGAIN.most }) },
  longchute: { name: 'Long Chute', blurb: `Weak at first, but hits ${CHUTE.hard}× as hard after ${CHUTE.strong} m of rolling.`, more: 'From then on small enemies cannot slow it.', apply: rule({ run: true }) },
  ironbound: { name: 'Snowball', icon: '❄', blurb: `Every small enemy it crushes makes it bigger and stronger, up to ${SNOW.most}×.`, apply: rule({ snow: true }) },
  landslide: { name: 'Landslide', blurb: `When the boulder stops, ${SLIDE.stones} more roll back over the road.`, more: 'They hit small enemies as hard as the first one did.', apply: (s) => { s.slow += SLIDE.slow; rule({ back: SLIDE.harder })(s); } },
  longlever: { name: 'Long Lever', blurb: `Throws ${LEVER.far}× as far, but only ${LEVER.few} enemies at a time.`, apply: (s) => { s.speed *= LEVER.far; s.damage *= LEVER.harder; rule({ few: LEVER.few })(s); } },
  counterweight: { name: 'Human Cannonballs', icon: '✹', blurb: 'Enemies it throws explode where they land.', apply: rule({ shot: true }) },
  twinplates: { name: 'Relay', icon: '⇉', blurb: 'Small enemies are thrown on two more times, and land harder each time.', apply: (s) => { s.slow += PASS.slow; rule({ relay: true })(s); } },
  flywheel: { name: 'Flywheel', blurb: `Every swing that hits nothing makes the next hit stronger, up to 3×. At full strength it also strikes everyone nearby.`, apply: rule({ idle: true }) },
  deadweight: { name: 'Dead Weight', blurb: `Big enemies no longer stop the ball. They take ${PLOUGH.harder}× damage and are knocked back.`, apply: (s) => { s.weight *= PLOUGH.weight; rule({ plough: true })(s); } },
  twinballs: { name: 'Full Circle', icon: '◯', blurb: `The ball circles the crane, up to ${ROUND.most}× as fast. The faster it is, the harder it hits. Big enemies slow it down.`, apply: (s) => { s.orbit = true; rule({ round: true })(s); } },
  beamsplitter: { name: 'Beamsplitter', blurb: 'Every shot also fires a full copy at a second enemy.', apply: rule({ twins: true }) },
  longfocus: { name: 'Long Focus', blurb: `Towers can fire through it from any distance. The farther away they are, the harder they hit, up to ${AFAR.most}×.`, more: 'Its own range is 1.35× as long.', apply: (s) => { s.range *= 1.35; rule({ afar: true })(s); } },
  choir: { name: 'Choir', blurb: 'Shots that come in together leave as one big shot. Great against armour, but it hits only one enemy.', apply: rule({ sing: true }) },
  afterimage: { name: 'Afterimage', blurb: `Without a target it stores ${STORE.fast} copies a second, up to ${STORE.most}. Every shot then takes ${STORE.each} along.`, apply: rule({ store: STORE.most }) },
  spectrumcrown: { name: 'Spectrum Crown', blurb: `Shots from another Prism split towards ${CROWN.ways} enemies, each with ${CROWN.share}× damage.`, apply: rule({ crown: CROWN.ways }) },
  whitelight: { name: 'White Light', blurb: 'Shots carry the elements of all towers that feed it, and hit harder for each one.', apply: rule({ white: true }) },
  siegebreaker: { name: 'The Big One', blurb: `Saves up to ${HOARD.most} shells and fires them together at small enemies that are slowed or stopped.`, more: `It waits for at least ${HOARD.least} shells. With ${HOARD.most} saved it fires at anyone, but each shell is weaker.`, apply: rule({ hoard: HOARD.most }) },
};
