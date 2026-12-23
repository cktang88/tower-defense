// What a run is asked to try. Most ladders count whatever one builds (waves, gold, kills): they are no reason to build differently.
// These are the goals that ask for another kind of siege, each with how to go about it. One is proposed at a time, on the end screen,
// when a siege begins and in the wave report; the player may ask for another. Nothing here changes a rule or a number of the game.
import type { Meta } from './run';
import { GOAL_BY_ID, isTool, owned, standing, withTally, blankDeeds, goalText, type Standing, type Tally } from './goals';
import { dangerOpen, dangerPick, MASTER_BY_ID, prog, rewardInfo } from './meta';

type Way = { id: string; how: (m: Meta) => string; /** can the player do it in the next siege, as the Master they have chosen? */ can?: (m: Meta) => boolean };
const master = (m: Meta) => MASTER_BY_ID[prog(m).master] ?? MASTER_BY_ID.engineer;
const allows = (m: Meta, part: string) => !master(m).bans?.includes(part);
/** a Prism lies ready from the first wave */
const hasPrism = (m: Meta) => { const b = master(m).blueprints; return allows(m, 'delivery:prism') && (!b || b.some((r) => r.delivery === 'prism')); };
/** a Master the player owns and has not held an act with; the one chosen for the next run first */
const untried = (m: Meta) => { const p = prog(m), xs = p.masters.filter((x) => !p.deeds.masters.includes(x)); return xs.includes(p.master) ? p.master : xs[0]; };

// Mind the Gap is not among them: in eleven sieges hardly anyone fell into the chasm before wave 14 (docs/goals.md), so it cannot be done on purpose yet
export const WAYS: Way[] = [
  { id: 'masters', how: (m) => `Play as ${MASTER_BY_ID[untried(m) ?? 'engineer'].name}.`, can: (m) => !!untried(m) && prog(m).masters.length > prog(m).deeds.masters.length && prog(m).masters.length > 1 },
  { id: 'prisms', how: () => 'Build a few guns that shoot through one Prism.', can: hasPrism },
  { id: 'shatters', how: () => 'Freeze them with frost, then break them with heavy hits.', can: (m) => allows(m, 'element:frost') },
  { id: 'combos', how: () => 'Set fire, frost and lightning on the same stretch of road.', can: (m) => allows(m, 'element:fire') && allows(m, 'element:frost') && allows(m, 'element:lightning') },
  { id: 'danger', how: (m) => `Choose Danger ${prog(m).deeds.danger + 1} before the siege.`, can: (m) => dangerOpen(m) > prog(m).deeds.danger },
  { id: 'evolutions', how: () => 'Try runes and towers together that you have not combined before.' },
  { id: 'melee', how: () => 'Put a militia post beside the road your towers cover.' },
  { id: 'few', how: () => 'Raise the levels of a few towers instead of building more.' },
  { id: 'greed', how: () => 'Raise Greed in the wave panel before you begin a wave.' },
  { id: 'early', how: () => 'Call the next wave while the last one is still dying.' },
  { id: 'sevenfold', how: () => 'Build one tower of each element.' },
  { id: 'onetrade', how: () => 'Choose one weapon and give it different elements and runes.' },
  { id: 'barehands', how: () => 'Leave your spells alone and let the towers do it.' },
];

/** every proposal that can be made now: those that bring a new tool first, then the goals that have risen least */
export function aims(m: Meta): Standing[] {
  const p = prog(m), tool = (s: Standing) => { const r = s.goal.rewards[s.level]; return isTool(r) && !owned(m, p, r); };
  return WAYS.filter((w) => !w.can || w.can(m)).map((w) => standing(GOAL_BY_ID[w.id], m, p)).filter((s) => !s.done && !s.due)
    .sort((a, b) => Number(tool(b)) - Number(tool(a)) || a.level - b.level);
}
/** the one proposed now */
export function aimOf(m: Meta): Standing | undefined { const xs = aims(m); return xs.find((s) => s.goal.id === prog(m).aim) ?? xs[0]; }
/** another one, please */
export function nextAim(m: Meta): void { const xs = aims(m), k = xs.indexOf(xs.find((s) => s.goal.id === aimOf(m)?.goal.id)!); if (xs.length) prog(m).aim = xs[(k + 1) % xs.length].goal.id; }
export const aimHow = (m: Meta, s: Standing): string => WAYS.find((w) => w.id === s.goal.id)?.how(m) ?? '';
/** what this run alone has done for it, or for a goal over all runs the whole count */
export function aimNow(m: Meta, s: Standing, t: Tally): number { return Math.min(s.max, s.goal.value(s.goal.span === 'run' ? withTally(blankDeeds(), t) : withTally(prog(m).deeds, t), m)); }
/** said once as a siege begins */
export function aimLine(m: Meta): string {
  const s = aimOf(m); if (!s) return '';
  const r = s.goal.rewards[s.level], d = prog(m).deeds, late = s.goal.id === 'danger' ? dangerPick(m) <= d.danger : s.goal.id === 'masters' && d.masters.includes(prog(m).master); // that choice is behind us now
  return late ? '' : `Worth a try: ${goalText(s.goal, s.level).replace(/^./, (c) => c.toLowerCase())}. It brings you ${rewardInfo(r).name}`;
}
/** a siege is over. What it hardly tried makes room for another proposal, so nobody reads the same one again and again */
export function turnAim(m: Meta, had: Standing | undefined, t: Tally): void {
  if (!had) return;
  const p = prog(m), now = aims(m).find((s) => s.goal.id === had.goal.id && s.level === had.level);
  p.aim = had.goal.id;
  if (!now) { delete p.aim; return; }
  const run = had.goal.span === 'run', did = run ? aimNow(m, had, t) : now.cur - had.cur;
  if (did < (had.max - (run ? 0 : had.cur)) / 4) nextAim(m);
}
