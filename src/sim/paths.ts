// The second set of tower paths: every one changes how the tower is used (where it stands, what stands beside it, when it pays off).
// Off until all weapons have theirs: PATHS2=1 for tests and balance runs, ?paths2=1 in the browser. Every id is an old one, so a save
// simply gets the new path of that name. What a path does lives in World (look for `path.`); what it needs is on `stats.path`.
import type { TowerStats } from './recipe';
import type { DeliveryId } from './components';

export const PATHS = { on: (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PATHS2 === '1' || (typeof location !== 'undefined' && /[?&]paths2=1/.test(location.search ?? '')) };

/** the behaviours a tower has from its paths */
export interface PathRules {
  /** Lookout: metres round the tower where it cannot aim */ blind?: number;
  /** Close Quarters: faster with an enemy at its feet, slower without */ close?: boolean;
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
  /** The Big One: shells it saves for a crowd that cannot run */ hoard?: number;
}
export const NO_PATH: Readonly<PathRules> = Object.freeze({});
/** paths that make a tower faster never do so more than this many times together */
export const FASTEST = 4;
export const LOOKOUT = { blind: 10, range: 1.5 } as const;
export const CLOSE = { reach: 4, fast: 2, slow: 0.5 } as const;
export const VULTURE = 2;
export const AMBUSH = { most: 10, fast: 3 } as const;
/** `step` seconds of battle make it grow once, `most` times; each time its hits gain `harder` and its reach `further` */
export const GIANT = { alone: 12, step: 20, most: 5, harder: 0.3, further: 0.1 } as const;
/** how often a Lone Giant has grown after so many seconds */
export const giantStage = (grown = 0) => Math.min(GIANT.most, Math.floor(grown / GIANT.step + 1e-9));
/** the meteor does what the tower does in `worth` seconds */
export const TOLLS = { deaths: 50, worth: 8, radius: 7 } as const;
/** half the fan in radians, seconds for one way across it, how far off the line it still finds somebody */
export const SWEEP = { half: Math.PI / 3, time: 1.5, slice: 0.12, fast: 2 } as const;
/** a round looks for a tower this near to where it struck, and from there for an enemy */
export const WALLS = { most: 3, tower: 10, enemy: 12, harder: 2 } as const;
export const STORM = { barrels: 8, share: 1 / 3 } as const;

export const PIT = { secs: 5, wide: 0.75 } as const;
/** bombs, metres of road they fall on, how wide and how hard each is against the whole shell, metres over the ground where it bursts */
export const RAIN = { bombs: 5, road: 15, wide: 0.75, share: 0.4, high: 6 } as const;
/** shells saved, how much harder they hit, how many small enemies held within `near` metres are worth it */
export const HOARD = { most: 6, harder: 2, held: 5, near: 4 } as const;
/** seconds on one enemy, seconds it is dark afterwards */
export const LANCE = { gather: 5, dark: 3 } as const;
export const CROSSED = 2;
/** metres to the other tower, seconds between two strokes, how hard against a zap, how near the wire */
export const WIRE = { reach: 14, every: 0.5, harder: 2, near: 1.1 } as const;
/** a jump gains its own strength again over `metres` */
export const LEAP = { far: 2, metres: 8 } as const;
/** radius of the cloud, enemies it strikes at once, seconds between strokes, how fast it drifts, how far it looks for the next one, seconds until a new one gathers */
export const CLOUD = { wide: 5, most: 6, every: 0.5, speed: 7, next: 14, gather: 3, high: 11 } as const;
/** what each harpoon in the enemy adds, and how many count */
export const BARBS = { each: 0.5, most: 5 } as const;
/** metres back for a big enemy and for a Warlord, how fast; each further pull on the same one is half as long */
export const WINCH = { far: 8, boss: 3, speed: 12 } as const;
/** how far apart the two may stand, seconds the chain holds, the share the other one suffers, seconds a small one lies that trips over it, how near the chain */
export const TIE = { reach: 14, secs: 8, share: 0.5, trip: 0.8, near: 1 } as const;

export interface NewPath { name: string; icon?: string; blurb: string; apply: (s: TowerStats) => void; /** weapons it would do nothing for */ not?: DeliveryId[]; /** paths it would work against: a tower with one is not offered it */ against?: string[] }
const rule = (r: PathRules) => (s: TowerStats) => { s.path = { ...s.path, ...r }; };

export const NEW_PATHS: Record<string, NewPath> = {
  sharpshooter: { name: 'Lookout', blurb: `Reaches half as far again, but cannot aim at anyone closer than ${LOOKOUT.blind} m.`, not: ['boulder', 'spring', 'wrecker'],
    apply: (s) => { s.range *= LOOKOUT.range; rule({ blind: LOOKOUT.blind })(s); } },
  barrage: { name: 'Close Quarters', icon: '⚔', blurb: `Attacks twice as fast while an enemy is within ${CLOSE.reach} m, and half as fast while none is.`, apply: rule({ close: true }) },
  ruin: { name: 'Vulture', icon: '⚚', blurb: 'Hits twice as hard on an enemy that another tower has set on fire or frozen.', apply: rule({ vulture: true }) },
  tempest: { name: 'Ambush', icon: '⌛', blurb: `Every second with nobody in reach stores a second of triple speed, up to ${AMBUSH.most}.`, apply: rule({ ambush: true }) },
  apotheosis: { name: 'Lone Giant', icon: '☖', blurb: `Grows in battle while no other tower stands within ${GIANT.alone} m. After ${GIANT.step * GIANT.most} seconds it is a giant that reaches half as far again and hits two and a half times as hard.`, against: ['resonantpulse'], apply: rule({ giant: true }) },
  cataclysm: { name: 'Cataclysm Engine', blurb: `Every ${TOLLS.deaths}th enemy that dies in its reach, whoever killed it, calls a meteor onto the thickest crowd on the map.`, apply: rule({ tolls: true }) },
  beltfed: { name: 'Sweep', icon: '⌔', blurb: 'Stops aiming. It sprays from side to side over a third of a circle, at twice the rate.', apply: rule({ sweep: true }) },
  ricochet: { name: 'Ricochet Rounds', blurb: `Rounds bounce off other towers and fly on at a new enemy, twice as strong after each bounce, up to ${WALLS.most} times.`, apply: rule({ walls: WALLS.most }) },
  steelstorm: { name: 'Storm of Steel', blurb: `Shoots with ${STORM.barrels} barrels at once, all round, each at an enemy of its own. Each round does a third of its damage.`,
    apply: (s) => { s.damage *= STORM.share; s.projectiles += STORM.barrels - 1; s.own += STORM.barrels - 1; rule({ ring: true })(s); } },
  heavyshot: { name: 'Crater', icon: '◡', blurb: `Each shell leaves a pit for ${PIT.secs} seconds. Whoever is in it moves at half speed.`, apply: rule({ pit: PIT.secs }) },
  clustershell: { name: 'Cluster Shells', blurb: `The shell bursts in the air and drops ${RAIN.bombs} bombs along ${RAIN.road} m of road.`, apply: rule({ rain: RAIN.bombs }) },
  lens: { name: 'Weld', icon: '⚭', blurb: 'Once it has an enemy, it follows it out to twice its normal reach.', apply: rule({ weld: 2 }) },
  prism: { name: 'Crossed Beams', icon: '✕', blurb: 'Burns twice as hot while another Focus Lens burns the same enemy.', apply: rule({ cross: true }) },
  solarlance: { name: 'Solar Lance', blurb: `After ${LANCE.gather} seconds on one enemy, deals all that damage again in one blow, then goes dark for ${LANCE.dark} seconds.`, apply: rule({ lance: true }) },
  overvolt: { name: 'Live Wire', icon: '⌇', blurb: `Strings a wire to the nearest tower within ${WIRE.reach} m. Whoever crosses it is struck.`, apply: rule({ wire: WIRE.reach }) },
  conductor: { name: 'Long Arc', blurb: 'Its current jumps twice as far, from one road to the next. The longer the jump, the harder it hits.', apply: rule({ leap: LEAP.far }) },
  thunderhead: { name: 'Thunderhead', blurb: 'A storm cloud gathers over the thickest crowd in reach and goes with it down the road, striking those under it.', apply: rule({ cloud: true }) },
  barbs: { name: 'Barbs', blurb: `Each harpoon stuck in an enemy, from any gun, makes the next hit half again as hard, up to ${BARBS.most}.`, apply: rule({ barbs: true }) },
  winch: { name: 'Winch', blurb: `Drags a big enemy ${WINCH.far} m back up the road, a Warlord ${WINCH.boss} m. Each further pull on the same enemy is half as long.`, apply: rule({ winch: WINCH.far }) },
  whaler: { name: 'Whaler', blurb: `Chains two big enemies together: half of what one suffers, the other suffers too. Small ones trip over the chain.`, apply: rule({ tie: true }) },
  siegebreaker: { name: 'The Big One', blurb: `Saves up to ${HOARD.most} shells until small enemies are held, slowed or stopped. Then it fires them all where most of them stand, each twice as strong.`, apply: rule({ hoard: HOARD.most }) },
};
