// Goals: ladders of five levels, each about double the last, and one-off feats. All tables, so anything can be moved.
// Calibration (a first full win is level I on most ladders, II on a few) is written down in docs/goals.md and tested in
// tests/goals.test.ts. Standing rule: no reward is a permanent stat boost. New runes, Keystones, Masters and rules come
// on levels I to III; IV and V give looks, titles and pages.
//
// How a run counts:
//   * Game.tally() describes the run so far. `withTally` adds it to the lifetime Deeds without storing anything, so the same
//     sum serves the plaque in a run and the end of it.
//   * after every wave the tally is kept in prog.open; an abandoned run is folded in when the next one starts.
//   * a goal rises at most one level a run. What is over the mark is kept and counts for the next run.
//   * looks, pages and Essence are given at once. New tools (runes, Keystones, Masters, rules) wait in prog.waiting: the
//     player opens one after a run, and the next comes after wave 3 of the next one.
import type { Meta } from './run';
import { EVOLUTIONS } from './run';
import { SPRING_ON, WRECKER_ON } from '../sim/components';
import { COMBO_IDS } from '../sim/combos';
import { clampDanger, pactPoints, stepOfAscension, stepOfBoth, stepOfPoints } from './danger';
import type { MetaProg } from './meta';

// ------------------------------------------------------------------------------------------------ what is counted
/** one run, so far or finished */
export interface Tally {
  gold: number; kills: number; damage: number; shatters: number; refractions: number; fell: number; combos: number;
  champions: number; warlords: number; waves: number; keystones: number; melee: number; streak: number;
  win: boolean; danger: number; master: string; layout: string; feats: string[];
}
const SUMS = ['gold', 'kills', 'fell', 'combos', 'champions', 'warlords', 'waves', 'keystones', 'melee'] as const;
const BESTS = ['damage', 'shatters', 'refractions', 'streak'] as const;
type Sum = (typeof SUMS)[number]; type Best = (typeof BESTS)[number];

/** a lifetime: totals over all runs, the best single run, and the lists some goals ask for */
export interface Deeds extends Record<Sum | Best, number> {
  wins: number;
  topWin: number; // highest Danger won at
  danger: number; // highest Danger the first act was held at: it opens the next (dangerOpen)
  masters: string[]; // held the first act as
  layouts: string[]; // held the first act on
  feats: string[];
}
export const blankDeeds = (): Deeds => ({
  gold: 0, kills: 0, fell: 0, combos: 0, champions: 0, warlords: 0, waves: 0, keystones: 0, melee: 0,
  damage: 0, shatters: 0, refractions: 0, streak: 0, wins: 0, topWin: 0, danger: 0, masters: [], layouts: [], feats: [],
});
export const blankTally = (): Tally => ({
  gold: 0, kills: 0, damage: 0, shatters: 0, refractions: 0, fell: 0, combos: 0, champions: 0, warlords: 0, waves: 0, keystones: 0,
  melee: 0, streak: 0, win: false, danger: 0, master: 'engineer', layout: '', feats: [],
});
/** waves in the act a Master, a battlefield or Danger has to hold to count */
export const ACT_ONE = 7;
const add = (a: string[], ...b: string[]) => [...new Set([...a, ...b.filter(Boolean)])];

/** `d` with this run added; `booked` is the part of it that was counted before (endless play after a win) */
export function withTally(d: Deeds, t: Tally, booked?: Tally | null): Deeds {
  const o: Deeds = { ...d };
  for (const k of SUMS) o[k] += Math.max(0, t[k] - (booked?.[k] ?? 0));
  for (const k of BESTS) o[k] = Math.max(o[k], t[k]);
  if (t.win && !booked?.win) { o.wins++; o.topWin = Math.max(o.topWin, t.danger); }
  if (t.waves >= ACT_ONE) { o.danger = Math.max(o.danger, t.danger); o.masters = add(o.masters, t.master); o.layouts = add(o.layouts, t.layout); }
  o.feats = add(o.feats, ...t.feats);
  return o;
}

// ------------------------------------------------------------------------------------------------ rewards
export type RewardKind = 'part' | 'keystone' | 'master' | 'rule' | 'keepsake' | 'title' | 'banner' | 'finish' | 'page' | 'essence';
export interface Reward { kind: RewardKind; id: string }
/** new tools: opened one at a time. Everything else is simply yours */
export const isTool = (r: Reward) => r.kind === 'part' || r.kind === 'keystone' || r.kind === 'master' || r.kind === 'keepsake' || r.kind === 'rule';
export const rewardKey = (r: Reward) => `${r.kind}:${r.id}`;
export const rewardOf = (key: string): Reward => { const i = key.indexOf(':'); return { kind: key.slice(0, i) as RewardKind, id: key.slice(i + 1) }; };
/** a reward in one string: 'part:mod:vortex', 'title:gatekeeper' */
const R = rewardOf;

export const TITLES: Record<string, string> = {
  gatekeeper: 'Gatekeeper', wall: 'The Wall', gravedigger: 'Gravedigger', hoarder: 'Hoarder', dragon: 'Dragon of the Foundry',
  headhunter: 'Headhunter', kingslayer: 'Kingslayer', averter: 'Cataclysm’s End', climber: 'Climber', summit: 'Above the Clouds', madengineer: 'Mad Engineer',
  collector: 'Keeper of Keystones', manyfaced: 'Many-Faced', glutton: 'Glutton for Ruin', doomed: 'Gladly Doomed', winter: 'Winter Itself', opticist: 'Bender of Light', ledge: 'The Ledge',
  storm: 'Stormcaller', sergeant: 'Sergeant', captain: 'Captain of the Gate', untouched: 'Untouched', spotless: 'Spotless', host: 'Generous Host', ruin: 'Engine of Ruin',
  barehands: 'Bare Hands', onetrade: 'Master of One Trade', sevenfold: 'Sevenfold', few: 'The Few', overkill: 'Excessive Force', thread: 'By a Thread', wanderer: 'Wanderer of Roads', impatient: 'The Impatient',
};
/** cloth on the fortress and the militia's posts (src/render/looks.ts) */
export const BANNERS: Record<string, { name: string; cloth: string }> = {
  oxblood: { name: 'Oxblood Banner', cloth: '#6e1212' }, bone: { name: 'Bone Banner', cloth: '#a89878' }, frost: { name: 'Frostbound Banner', cloth: '#1f5f8e' },
  void: { name: 'Chasm Banner', cloth: '#4a1f86' }, moss: { name: 'Gravemoss Banner', cloth: '#3c5a1c' }, ember: { name: 'Ember Banner', cloth: '#b8480e' },
  night: { name: 'Night-Watch Banner', cloth: '#1a2038' }, gold: { name: 'Cloth-of-Gold Banner', cloth: '#b07c14' }, prism: { name: 'Lenswright’s Banner', cloth: '#2f8f8a' },
  dawn: { name: 'Dawnwatch Banner', cloth: '#c0705a' }, ash: { name: 'Ashen Banner', cloth: '#4a4644' },
};
/** the metal on every tower */
export const FINISHES: Record<string, { name: string; metal: string }> = {
  forged: { name: 'Forged Metal', metal: '' }, gilded: { name: 'Gilded Towers', metal: '#e8b23c' }, obsidian: { name: 'Obsidian Towers', metal: '#4b3a86' },
  silver: { name: 'Silvered Towers', metal: '#c9d6e4' }, verdigris: { name: 'Verdigris Towers', metal: '#3f9a80' }, bloodsteel: { name: 'Bloodsteel Towers', metal: '#a8322a' },
  runesteel: { name: 'Runesteel Towers', metal: '#5b78d8' }, starmetal: { name: 'Starmetal Towers', metal: '#8fd0e8' },
};
/** Codex pages: short tales, each about the goal it is won with */
export const PAGES: Record<string, { title: string; text: string }> = {
  ledger: { title: 'The First Ledger', text: 'Income: coins, teeth, one wedding ring. Expenses: arrows. The clerk has underlined “profit” twice and then, on the next line, died.' },
  gravesong: { title: 'What the Diggers Sing', text: 'They sing to keep the shovels together. The verses count upward. Nobody has ever heard the last one, because nobody has ever been allowed to stop.' },
  ruin: { title: 'Notes on a Crater', text: 'The survey was to measure the hill. There is no hill. The surveyor asks whether he will be paid for the hole.' },
  bounty: { title: 'A Notice, Nailed to the Gate', text: 'WANTED: the big one with the glowing eyes. Payment by weight. Bring the part with the eyes.' },
  sockets: { title: 'On the Setting of Keystones', text: 'Heat the socket until it hums. Set the stone. If it hums back, step away. If it says your name, you have set it correctly and must never do so again.' },
  masks: { title: 'The Seven Coats', text: 'Seven coats hang in the kiln room and all of them fit you. This was funny until somebody checked the names sewn into the collars.' },
  winter: { title: 'Glass Season', text: 'A frozen orc weighs the same as an orc. It is only that afterwards you can sweep it.' },
  lenses: { title: 'The Lenswright’s Apology', text: 'I aimed the light at the wall to see where it would go. I am sorry about the wall, the granary and the bishop.' },
  elements: { title: 'Burning, Frozen, Struck by Lightning', text: 'The physician was asked which of the three killed him. She said it had been a team effort.' },
  spear: { title: 'Standing Orders for the Militia', text: 'Hold the spear by the wooden end. Stand next to a friend. When the road goes dark with them, remember that you are also standing next to a very large cannon.' },
  unbroken: { title: 'The Quiet Week', text: 'Nothing reached the gate for seven days. The guards found this more frightening than the other thing.' },
  oaths: { title: 'Two Vows', text: 'One vow is a promise. Two vows are an argument, and you are standing in the middle of it.' },
  morning: { title: 'The Morning After', text: 'The gate stood open and nothing came through it. Somebody swept the road. By noon the sweeping had become an argument about whose turn it was, and that is how we knew we had won.' },
  crowd: { title: 'A Census of the Road', text: 'Goblins: yes. Orcs: yes. Room to fall over: none.' },
};

// ------------------------------------------------------------------------------------------------ the goals
/** what the plaque shows: a tower ('tower:<weapon>:<element>'), a foe ('foe:<kind>') or an icon ('icon:<name>'), before a scene */
export type Pic = `tower:${string}:${string}` | `foe:${string}` | `icon:${string}`;
export interface Goal {
  id: string; name: string;
  /** what to do, for the mark in question */
  desc: (n: string) => string;
  pic: Pic; scene: 'forge' | 'peaks' | 'rift' | 'frost' | 'inferno';
  value: (d: Deeds, m: Meta) => number;
  /** marks to reach: five for a ladder, one for a feat */
  marks: number[];
  rewards: Reward[];
  /** counted over all runs, or in the best single one */
  span: 'all' | 'run';
}
const ladder = (id: string, name: string, desc: Goal['desc'], span: Goal['span'], pic: Pic, scene: Goal['scene'], value: Goal['value'], marks: number[], rewards: string): Goal =>
  ({ id, name, desc, span, pic, scene, value, marks, rewards: rewards.split(' ').map(R) });

export const LADDERS: Goal[] = [
  ladder('waves', 'Hold the Line', (n) => `Clear ${n} waves`, 'all', 'icon:shield', 'forge', (d) => d.waves,
    [5, 25, 50, 100, 200], 'master:pyre part:delivery:meteor title:gatekeeper banner:night title:wall'),
  ladder('warlords', 'Warlord’s Bane', (n) => `Slay ${n} Warlord${n === '1' ? '' : 's'}`, 'all', 'foe:boss', 'inferno', (d) => d.warlords,
    [1, 5, 10, 20, 40], 'rule:pacts part:what:singularity keystone:siegelaw title:kingslayer finish:bloodsteel'),
  ladder('evolutions', 'Mad Engineer', (n) => `Find ${n} combination${n === '1' ? '' : 's'}`, 'all', 'tower:bolt-spin:lightning', 'forge', (_d, m) => m.evolutions.length + ((m as Meta & { prog?: MetaProg }).prog?.found?.length ?? 0),
    [1, 3, 6, 12, COMBO_IDS.length + EVOLUTIONS.length], 'part:mod:resonator part:mod:duplicate master:tinker title:madengineer finish:verdigris'),
  ladder('gold', 'The Hoard', (n) => `Earn ${n} gold`, 'all', 'icon:treasure', 'rift', (d) => d.gold,
    [12e3, 30e3, 60e3, 125e3, 250e3], 'page:ledger part:element:gold master:usurer title:hoarder title:dragon'),
  ladder('kills', 'Gravedigger', (n) => `Slay ${n} enemies`, 'all', 'foe:skeleton', 'peaks', (d) => d.kills,
    [25e3, 60e3, 125e3, 250e3, 500e3], 'page:gravesong part:delivery:summon keystone:broodlaw title:gravedigger banner:bone'),
  ladder('champions', 'Headhunter', (n) => `Slay ${n} champions`, 'all', 'foe:orc', 'inferno', (d) => d.champions,
    [1000, 2500, 5000, 10e3, 20e3], 'page:bounty keystone:gambler keystone:usury title:headhunter banner:gold'),
  ladder('damage', 'Engine of Ruin', (n) => `Deal ${n} damage in one run`, 'run', 'tower:cannon:fire', 'inferno', (d) => d.damage,
    [10e6, 18e6, 30e6, 60e6, 120e6], 'page:ruin keystone:stormlaw banner:ember title:ruin finish:obsidian'),
  ladder('shatters', 'Brittle Season', (n) => `Shatter ${n} frozen enemies in one run`, 'run', 'tower:nova:frost', 'frost', (d) => d.shatters,
    [1000, 2000, 4000, 8000, 16e3], 'part:when:shatter master:rime page:winter banner:frost title:winter'),
  ladder('prisms', 'Bent Light', (n) => `Bend ${n} shots through Prisms in one run`, 'run', 'tower:prism:lightning', 'frost', (d) => d.refractions,
    [1500, 4000, 10e3, 20e3, 40e3], 'master:lenswright keystone:lenslaw page:lenses banner:prism title:opticist'),
  ladder('chasm', 'Mind the Gap', (n) => `Throw ${n} enemies into the chasm`, 'all', 'icon:e-gravity', 'peaks', (d) => d.fell,
    [120, 400, 1000, 3000, 8000], 'part:mod:vortex master:voidwright keystone:horizon title:ledge banner:void'),
  ladder('combos', 'Perfect Storm', (n) => `Slay ${n} enemies while three effects hold them`, 'all', 'icon:evolution', 'rift', (d) => d.combos,
    [750, 2500, 5000, 10e3, 20e3], 'page:elements keystone:regress keystone:homeward title:storm finish:silver'),
  ladder('melee', 'Shield Wall', (n) => `Slay ${n} enemies with the militia`, 'all', 'icon:militia', 'forge', (d) => d.melee,
    [100, 300, 800, 2000, 4000], 'page:spear title:sergeant essence:40 banner:moss title:captain'),
  ladder('streak', 'Not One Step', (n) => `Clear ${n} waves in a row without losing a life`, 'run', 'icon:heart', 'frost', (d) => d.streak,
    [5, 9, 13, 17, 21], `part:delivery:boulder page:unbroken essence:40 title:untouched banner:dawn`),
  ladder('keystones', 'Stonebearer', (n) => `Take ${n} Keystones`, 'all', 'icon:core', 'rift', (d) => d.keystones,
    [5, 12, 25, 50, 100], WRECKER_ON ? 'page:sockets part:delivery:wrecker essence:40 title:collector finish:runesteel' : 'page:sockets essence:30 essence:40 title:collector finish:runesteel'),
  ladder('masters', 'Many Hands', (n) => `Hold the first act as ${n} different Masters`, 'all', 'icon:swords', 'forge', (d) => d.masters.length,
    [2, 3, 4, 5, 7], 'keystone:purist keepsake:crucible page:masks essence:50 title:manyfaced'),
  ladder('danger', 'Glutton for Ruin', (n) => `Hold the first act at Danger ${n} or more`, 'run', 'icon:road-blood', 'inferno', (d) => d.danger,
    [1, 2, 4, 8, 16], `${SPRING_ON ? 'part:delivery:spring' : 'essence:20'} rule:keepsakes title:glutton banner:ash title:doomed`),
  ladder('wins', 'The Last Wave', (n) => `Win ${n === '1' ? 'a run' : `${n} runs`}`, 'all', 'icon:crown', 'peaks', (d) => d.wins,
    [1, 2, 4, 8, 16], 'page:morning essence:40 title:averter essence:80 finish:gilded'),
  ladder('ascension', 'The Long Climb', (n) => `Win at Danger ${n} or more`, 'run', 'icon:ascension', 'peaks', (d) => d.topWin,
    [1, 2, 4, 8, 16], 'essence:40 title:climber finish:starmetal essence:100 title:summit'),
];

const feat = (id: string, name: string, desc: string, pic: Pic, scene: Goal['scene'], reward: string, value?: Goal['value'], mark = 1): Goal =>
  ({ id, name, desc: () => desc, span: 'run', pic, scene, value: value ?? ((d) => (d.feats.includes(id) ? 1 : 0)), marks: [mark], rewards: [R(reward)] });
/** feats a run can prove (Game notes them after each wave); the marks are here so they sit beside the ladders */
export const FEAT = { few: 8, thread: 7, overkill: 500e3, crowd: 2000, early: 10, oaths: 2, greed: 5 };
export const FEATS: Goal[] = [
  feat('barehands', 'Bare Hands', 'Win without casting a spell', 'icon:mana', 'rift', 'title:barehands'),
  feat('onetrade', 'One Trade', 'Win with a single kind of weapon; Prisms do not count', 'tower:cannon:frost', 'forge', 'title:onetrade'),
  feat('sevenfold', 'Sevenfold', 'Fight a wave with towers of all seven elements', 'tower:beam:arcane', 'rift', 'title:sevenfold'),
  feat('cleanact', 'Not a Scratch', 'Clear a whole act without losing a life', 'icon:armour', 'frost', 'title:spotless'),
  feat('few', 'The Few', `Hold two acts with ${FEAT.few} towers or fewer`, 'tower:bolt-long:frost', 'peaks', 'title:few'),
  feat('overkill', 'Overkill', `Land one hit of ${FEAT.overkill.toLocaleString('en-US')} damage`, 'icon:x-meteor', 'inferno', 'title:overkill'),
  feat('crowd', 'Standing Room Only', `Face ${FEAT.crowd.toLocaleString('en-US')} enemies at once and win the wave`, 'foe:goblin', 'peaks', 'page:crowd'),
  feat('thread', 'By a Thread', `Win with ${FEAT.thread} lives or fewer left`, 'icon:r-heartstone', 'inferno', 'title:thread'),
  feat('oaths', 'Two Vows', 'Carry two Keystones that rule the whole run', 'icon:r-recursion', 'rift', 'page:oaths'),
  feat('greed', 'Come One, Come All', `Clear a wave at Greed ${FEAT.greed}`, 'icon:greed', 'inferno', 'title:host'),
  feat('early', 'No Patience', `Call ${FEAT.early} waves early in one run`, 'icon:early', 'forge', 'title:impatient'),
  feat('maps', 'All Roads', 'Hold the first act on all eight battlefields', 'icon:route', 'peaks', 'title:wanderer', (d) => d.layouts.length, 8),
];
export const GOALS: Goal[] = [...LADDERS, ...FEATS];
export const GOAL_BY_ID: Record<string, Goal> = Object.fromEntries(GOALS.map((g) => [g.id, g]));
export const isLadder = (g: Goal) => g.marks.length > 1;
export const NUMERAL = ['I', 'II', 'III', 'IV', 'V'];
/** 25,000 or 25 million: marks are round, so both read at a glance */
export const markText = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)} million` : Math.floor(n).toLocaleString('en-US'));
/** the goal in one line for level `lv` (0-based) */
export const goalText = (g: Goal, lv: number) => g.desc(markText(g.marks[Math.min(lv, g.marks.length - 1)]));
/** which goal, at which level, gives this ('delivery:meteor', 'broodlaw', 'rime')? */
export function goalFor(id: string): { goal: Goal; level: number; text: string } | undefined {
  for (const g of GOALS) { const k = g.rewards.findIndex((r) => r.id === id); if (k >= 0) return { goal: g, level: k, text: `${g.name}${isLadder(g) ? ` ${NUMERAL[k]}` : ''}: ${goalText(g, k)}` }; }
  return undefined;
}

// ------------------------------------------------------------------------------------------------ progress
export interface Standing {
  goal: Goal;
  level: number; // levels won
  cur: number; from: number; max: number; // towards the next one (the last one when finished)
  f: number; // 0..1 of the way there
  done: boolean;
  /** the next mark is passed already: the level comes with the next run */
  due: boolean;
}
export function standing(g: Goal, m: Meta, p: MetaProg, d: Deeds = p.deeds, level = p.levels[g.id] ?? 0): Standing {
  const done = level >= g.marks.length, k = Math.min(level, g.marks.length - 1);
  const v = g.value(d, m), max = g.marks[k], from = k ? g.marks[k - 1] : 0;
  return { goal: g, level, cur: done ? Math.max(v, max) : Math.min(v, max), from, max, f: done ? 1 : Math.max(0, Math.min(1, v / max)), done, due: !done && v >= max };
}
/** nearest to its next level first; finished ones at the end */
export const nearest = (a: Standing, b: Standing) => Number(a.done) - Number(b.done) || b.f - a.f || a.level - b.level;

/** the reward that a tool-hungry player wants first when nobody chooses: a Master, then runes, Keystones, rules */
const ORDER: RewardKind[] = ['master', 'part', 'keystone', 'rule', 'keepsake'];
const byWorth = (a: Reward, b: Reward) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind);

export function owned(m: Meta, p: MetaProg, r: Reward): boolean {
  switch (r.kind) {
    case 'part': return p.parts.includes(r.id) || m.unlocked.includes(r.id);
    case 'keystone': return p.keystones.includes(r.id);
    case 'master': return p.masters.includes(r.id);
    case 'rule': return p.rules.includes(r.id);
    case 'keepsake': return p.rules.includes(`keepsake:${r.id}`);
    case 'essence': return false;
    default: return p.looks.includes(rewardKey(r));
  }
}
/** hand a reward over for good */
function give(m: Meta, p: MetaProg, r: Reward) {
  if (r.kind === 'essence') { m.essence += Number(r.id); return; }
  if (owned(m, p, r)) return;
  switch (r.kind) {
    case 'part': p.parts.push(r.id); p.fresh.push(r.id); break;
    case 'keystone': p.keystones.push(r.id); p.fresh.push(r.id); break;
    case 'master': p.masters.push(r.id); break;
    case 'rule': p.rules.push(r.id); break;
    case 'keepsake': p.rules.push(`keepsake:${r.id}`); break;
    default: p.looks.push(rewardKey(r)); (p.newLooks ??= []).push(rewardKey(r));
  }
}
/** pay the reward of a level: looks at once, tools into the queue */
function pay(m: Meta, p: MetaProg, r: Reward) {
  if (!isTool(r)) give(m, p, r);
  else if (!owned(m, p, r) && !p.waiting.includes(rewardKey(r))) p.waiting.push(rewardKey(r));
}

/** a rune that became the reward of a level this save has won before: it waits like any other. True when there was one */
export function catchUp(m: Meta, p: MetaProg): boolean {
  const n = p.waiting.length;
  for (const g of LADDERS) for (let k = 0; k < (p.levels[g.id] ?? 0); k++) if (g.rewards[k]?.kind === 'part') pay(m, p, g.rewards[k]);
  return p.waiting.length > n;
}

export interface Gain { id: string; level: number; reward: Reward; tool: boolean }
/** raise every goal whose mark is reached: one level each, unless `all` (an old save). Best first. */
export function settle(m: Meta, p: MetaProg, all = false, paid: string[] = []): Gain[] {
  const out: Gain[] = [];
  for (const g of GOALS) {
    if (paid.includes(g.id)) continue; // this run has raised it already
    const v = g.value(p.deeds, m);
    let lv = p.levels[g.id] ?? 0;
    while (lv < g.marks.length && v >= g.marks[lv]) {
      const reward = g.rewards[lv];
      const tool = isTool(reward) && !owned(m, p, reward);
      pay(m, p, reward);
      p.levels[g.id] = ++lv;
      if (!p.unseen.includes(g.id)) p.unseen.push(g.id);
      out.push({ id: g.id, level: lv, reward, tool });
      if (!all) break;
    }
  }
  return out.sort((a, b) => Number(b.tool) - Number(a.tool) || b.level - a.level || byWorth(a.reward, b.reward));
}

// ------------------------------------------------------------------------------------------------ gifts
/** what the player may choose from now: nothing unless a finished run has earned an opening */
export function giftChoices(p: MetaProg, n = 3): Reward[] {
  if (p.openings <= 0) return [];
  const all = p.waiting.map(rewardOf).sort(byWorth), first = all.filter((r, i) => all.findIndex((q) => q.kind === r.kind) === i); // one of each kind before a second
  return [...first, ...all.filter((r) => !first.includes(r))].slice(0, n);
}
/** open one waiting gift; false when it may not be opened now */
export function openGift(m: Meta, key: string): boolean {
  const p = (m as { prog?: MetaProg }).prog;
  if (!p || p.openings <= 0 || !p.waiting.includes(key)) return false;
  p.openings--;
  p.waiting = p.waiting.filter((k) => k !== key);
  give(m, p, rewardOf(key));
  return true;
}
/** the gift that comes in the middle of a run: something this run can still use, so runes and Keystones before Masters */
export function midRunGift(m: Meta, p: MetaProg): Reward | null {
  const w = p.waiting.map(rewardOf);
  const r = w.find((x) => x.kind === 'part') ?? w.find((x) => x.kind === 'keystone') ?? w.sort(byWorth)[0];
  if (!r) return null;
  p.waiting = p.waiting.filter((k) => k !== rewardKey(r));
  give(m, p, r);
  return r;
}

// ------------------------------------------------------------------------------------------------ old saves
/** what each of the fifteen goals before the ladders used to open, beyond what the save lists itself */
const OLD_RULES: Record<string, string> = { reach8: 'pacts', heat3: 'keepsakes', masters3: 'keepsake:crucible' };
/**
 * A save from before the ladders. Everything it opened stays. Totals nobody counted then start from what is known:
 * the best run, the Bestiary, wins and the old achievements.
 */
export function adoptOldSave(m: Meta, p: MetaProg) {
  const d = p.deeds, b = p.best, was = (a: string) => m.achievements.includes(a);
  const wave = Math.max(m.bestWave, b.wave);
  for (const g of p.goals) if (OLD_RULES[g] && !p.rules.includes(OLD_RULES[g])) p.rules.push(OLD_RULES[g]);
  carryDanger(m, p);
  d.kills = Math.max(d.kills, m.totalKills, b.kills);
  d.gold = Math.max(d.gold, b.gold);
  d.waves = Math.max(d.waves, m.wins * 21, m.wins ? wave : wave - 1, 0);
  d.warlords = Math.max(d.warlords, m.wins * 4, wave > 14 ? 2 : wave > 7 ? 1 : 0);
  d.keystones = Math.max(d.keystones, p.takenKeystones);
  d.shatters = Math.max(d.shatters, b.shatters, was('Brittle Bones') ? 500 : 0);
  d.refractions = Math.max(d.refractions, b.refractions ?? 0);
  d.fell = Math.max(d.fell, was('Mind the Gap') ? 100 : 0);
  d.wins = Math.max(d.wins, m.wins);
  if (wave > ACT_ONE) d.masters = add(d.masters, ...p.mastersPlayed);
  settle(m, p, true);
  delete p.newLooks; // a whole shelf marked new says nothing
}

/**
 * A save from before Danger was one ladder: Ascension (opened by winning) and Pacts (points of Danger) become steps of it.
 * What was opened or won stays; the better of the two counts. docs/design/danger.md
 */
export function carryDanger(m: Meta, p: MetaProg) {
  if (p.danger !== undefined) return;
  const d = p.deeds as Deeds & { ascension?: number }, tier = m.ascension ?? 0; // tier n + 1 opened by winning at n
  d.topWin = Math.max(d.topWin, stepOfAscension(Math.max(d.ascension ?? 0, tier - 1)));
  d.danger = Math.max(stepOfPoints(Math.max(d.danger, p.best.heatWave >= ACT_ONE + 1 ? 3 : 0)), d.topWin, stepOfAscension(tier) - 1);
  delete d.ascension;
  if (tier > 0 && !p.rules.includes('pacts')) { p.rules.push('pacts'); p.waiting = p.waiting.filter((k) => k !== 'rule:pacts'); if (!p.waiting.length) p.openings = 0; }
  for (const t of [p.open?.tally, p.open?.booked] as ((Tally & { ascension?: number }) | null | undefined)[]) if (t) { t.danger = stepOfBoth(t.ascension, t.danger); delete t.ascension; }
  if ((p.levels.wins ?? 0) > 0) give(m, p, R('page:morning')); // what the first win gives now
  p.danger = p.rules.includes('pacts') ? clampDanger(stepOfBoth(m.asc, pactPoints(p.pacts)), Math.max(1, d.danger + 1)) : 0;
}
