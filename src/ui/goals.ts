// Goals as things on a wall: medallions, their next prize, the gift the player opens, the plaque during a run and the
// part of the end screen that says what was won. Tables and rules: src/game/goals.ts. Styles: goals.css; the metal rings
// are baked by tools/ui/bake.py (medals).
import './goals.css';
import type { Game } from '../game/game';
import type { Meta } from '../game/run';
import { partCategory } from '../game/run';
import { MASTER_BY_ID, KEEPSAKE_BY_ID, prog, rewardInfo, standings, titleOf, wear, type Recap } from '../game/meta';
import {
  GOAL_BY_ID, GOALS, NUMERAL, TITLES, BANNERS, FINISHES, PAGES, giftChoices, goalText, isLadder, isTool, markText, openGift, owned, rewardKey, rewardOf, standing,
  type Goal, type Reward, type Standing,
} from '../game/goals';
import { CORE_BY_ID } from '../sim/cores';
import { gloss } from './glossary';
import { partTile, foePic, towerPic } from './art';
import type { EnemyKind } from '../sim/enemies';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export const goalState = { sel: '', finished: false, wardrobe: false };

// ------------------------------------------------------------------------------------------------ pictures
function goalPic(g: Goal): string {
  const [kind, a, b] = g.pic.split(':');
  return `<span class="gm-art s-${g.scene} p-${kind}">${kind === 'tower' ? towerPic({ delivery: a.replace(/-.*/, ''), element: b, mods: a.endsWith('-spin') ? ['spinup'] : a.endsWith('-long') ? ['longshot'] : [] }) : kind === 'foe' ? foePic(a as EnemyKind) : icon(a)}</span>`;
}
/** the goal's picture in the metal of its level: iron, bronze, silver, gold, amethyst, legendary */
export function medal(g: Goal, level: number, cls = ''): string {
  const rank = isLadder(g) ? level : level ? 3 : 0;
  return `<span class="gm-med m${rank} ${cls}">${goalPic(g)}<i class="gm-ring"></i></span>`;
}
const pips = (g: Goal, level: number) => isLadder(g) ? `<span class="gm-pips">${NUMERAL.map((_, k) => `<i class="${k < level ? `on m${k + 1}` : ''}"></i>`).join('')}</span>` : '';

/** what a goal pays, as a picture; its name is in the tooltip */
export function rewardPic(r: Reward, cls = ''): string {
  let art = '';
  switch (r.kind) {
    case 'part': { const cat = partCategory(r.id); art = partTile(cat, r.id.slice(cat.length + 1)); break; }
    case 'keystone': { const k = CORE_BY_ID[r.id]; art = `<span class="art gm-key" style="--f:${k?.color};--f2:#241a30">${icon(k?.ico ?? 'core')}</span>`; break; }
    case 'master': { const k = MASTER_BY_ID[r.id]; art = `<span class="art gm-master" style="--f:${k?.color};--f2:#20140c">${icon(k?.ico ?? 'forge')}</span>`; break; }
    case 'keepsake': art = `<span class="art f-gold">${icon(KEEPSAKE_BY_ID[r.id]?.ico ?? 'treasure')}</span>`; break;
    case 'rule': art = `<span class="art f-build">${icon(r.id === 'pacts' ? 'ev-pact' : r.id === 'keepsakes' ? 'core' : 'ascension')}</span>`; break;
    case 'title': art = `<span class="art f-golem">${icon('achievement')}</span>`; break;
    case 'banner': art = `<span class="art gm-dark"><i class="gm-flag" style="--cloth:${BANNERS[r.id]?.cloth}"></i></span>`; break;
    case 'finish': art = `<span class="art gm-dark gm-finish" style="--metal:${FINISHES[r.id]?.metal || '#8a7a5c'}">${towerPic({ delivery: 'cannon', element: 'fire' })}</span>`; break;
    case 'page': art = `<span class="art f-when">${icon('codex')}</span>`; break;
    case 'essence': art = `<span class="art f-gravity">${icon('essence')}</span>`; break;
  }
  return `<span class="gm-rw k-r-${r.kind} ${cls}" data-tip="reward:${esc(rewardKey(r))}">${art}</span>`;
}

/** tooltips: reward:<key> and goal:<id>; null when the tip is not ours */
export function goalTip(m: Meta, kind: string, id: string): { ico: string; name: string; type: string; body: string } | null {
  if (kind === 'reward') { const r = rewardOf(id), x = rewardInfo(r); return { ico: rewardPic(r), name: x.name, type: x.type, body: gloss(esc(x.text.trim())) }; }
  if (kind === 'goal' && GOAL_BY_ID[id]) {
    const g = GOAL_BY_ID[id], s = standing(g, m, prog(m)), r = g.rewards[Math.min(s.level, g.rewards.length - 1)], x = rewardInfo(r);
    return { ico: medal(g, s.level, 'xs'), name: g.name, type: s.done ? 'Done' : isLadder(g) ? `Level ${NUMERAL[s.level]} next` : 'Feat', body: `${gloss(esc(goalText(g, s.level)))}.<br>${esc(x.type)}: <b>${esc(x.name)}</b>` };
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ the wall
const count = (s: Standing) => {
  const big = s.max >= 1e6, f = (n: number) => (big ? `${+(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}` : Math.floor(n).toLocaleString('en-US'));
  return s.done ? 'Finished' : s.due ? 'Next run' : `${f(s.cur)} / ${f(s.max)}${big ? 'M' : ''}`;
};
const bar = (s: Standing, from?: number) => `<span class="gm-bar"><i style="--to:${(s.f * 100).toFixed(1)}%${from !== undefined ? `;--was:${(from * 100).toFixed(1)}%` : ''}"></i><b>${count(s)}</b></span>`;

function plaque(s: Standing, sel: boolean, fresh: boolean): string {
  const g = s.goal;
  return `<button class="gm-p ${sel ? 'sel' : ''} ${fresh ? 'fresh' : ''} ${s.done ? 'done' : ''}" data-act="goal" data-arg="${g.id}" aria-label="${esc(`${g.name}, level ${s.level} of 5. ${goalText(g, s.level)}. ${count(s)}`)}">
    ${medal(g, s.level)}${s.done ? '' : rewardPic(g.rewards[s.level], 'next')}${pips(g, s.level)}<span class="gm-n">${esc(g.name)}</span>${bar(s)}</button>`;
}

function detail(s: Standing, m: Meta, short = false): string {
  const g = s.goal, p = prog(m), ladder = isLadder(g);
  const from = short && ladder ? Math.min(s.level, 3) : 0; // under a gift there is room for two
  const steps = g.marks.map((_, k) => {
    if (k < from || (short && k > from + 1)) return '';
    const r = g.rewards[k], x = rewardInfo(r), won = k < s.level, waits = p.waiting.includes(rewardKey(r));
    return `<li class="${won ? 'won' : k === s.level ? 'now' : ''}"><i class="gm-num m${ladder ? k + 1 : 3}">${ladder ? NUMERAL[k] : icon('star')}</i>${rewardPic(r)}<span><b>${esc(x.name)}</b><small>${waits ? 'Waiting for you to open it' : ladder ? `${esc(markText(g.marks[k]))}${won ? ' · done' : isTool(r) && owned(m, p, r) ? ' · already yours' : ''}` : won ? 'Done' : esc(x.type)}</small></span></li>`;
  }).join('');
  return `<div class="gm-head">${medal(g, s.level, 'big')}<div><h2>${esc(g.name)}</h2><p>${gloss(esc(goalText(g, s.level)))}.</p>${ladder && !short ? `<small>${g.span === 'all' ? 'Counted over all your runs' : 'Your best single run counts'}</small>` : ''}</div></div>
    ${bar(s)}${s.due ? '<p class="gm-due">Mark passed. A goal rises one level a run, so this one comes with your next.</p>' : ''}<ol class="gm-steps">${steps}</ol>`;
}

/** the gifts that wait to be opened: at most one a run, the player says which first */
export function giftHTML(m: Meta): string {
  const p = prog(m), c = giftChoices(p);
  if (!c.length) return p.waiting.length ? `<div class="gm-gift later"><b>${p.waiting.length === 1 ? 'A gift waits' : `${p.waiting.length} gifts wait`}</b><span>The next one opens after wave 3 of your next run.</span></div>` : '';
  return `<div class="gm-gift"><b>${c.length === 1 ? 'A gift is ready' : 'Which gift first?'}</b><div>${c.map((r) => `<button data-act="gift" data-arg="${esc(rewardKey(r))}">${rewardPic(r)}<span>${esc(rewardInfo(r).name)}<small>${esc(rewardInfo(r).type)}</small></span></button>`).join('')}</div>${p.waiting.length > c.length ? `<span>${p.waiting.length - c.length} more waiting</span>` : ''}</div>`;
}

const LOOKS = [['title', 'Title', TITLES], ['banner', 'Banner', BANNERS], ['finish', 'Tower metal', FINISHES]] as const;
function wardrobe(m: Meta): string {
  const p = prog(m);
  return LOOKS.map(([kind, label, all]) => {
    const own = Object.keys(all).filter((id) => p.looks.includes(`${kind}:${id}`)), plain = kind === 'title' ? '' : kind === 'banner' ? 'oxblood' : 'forged';
    const it = (id: string) => `<button class="${p.worn[kind] === id ? 'on' : ''} ${kind === 'title' ? 'txt' : ''}" data-act="wear" data-arg="${kind}:${id}" ${kind === 'title' ? '' : `aria-label="${esc((all as Record<string, { name: string }>)[id].name)}"`}>${kind === 'title' ? esc(TITLES[id] ?? 'None') : rewardPic({ kind, id })}</button>`;
    return `<h3>${label} <small>${own.length} of ${Object.keys(all).length - (plain ? 1 : 0)}</small></h3><div class="gm-wear">${[plain, ...own.filter((x) => x !== plain)].map(it).join('')}</div>`;
  }).join('');
}

export function goalsTabHTML(g: Game): string {
  const m = g.meta, p = prog(m), all = standings(m);
  const ladders = all.filter((s) => isLadder(s.goal)), done = ladders.filter((s) => s.done), open = ladders.filter((s) => !s.done);
  const feats = GOALS.filter((q) => !isLadder(q)).map((q) => all.find((s) => s.goal === q)!);
  const shown = goalState.finished && done.length ? done : open.length ? open : done;
  const sel = all.find((s) => s.goal.id === goalState.sel) ?? shown[0];
  const wall = `<div class="gm-wall">${shown.map((s) => plaque(s, s === sel, p.unseen.includes(s.goal.id))).join('')}</div>
    <div class="gm-feats"><h3>Feats <small>${feats.filter((s) => s.done).length} of ${feats.length}</small></h3>${feats.map((s) => `<button class="gm-f ${s.done ? 'done' : ''} ${s === sel ? 'sel' : ''}" data-act="goal" data-arg="${s.goal.id}" data-tip="goal:${s.goal.id}" aria-label="${esc(s.goal.name)}">${medal(s.goal, s.level, 'sm')}</button>`).join('')}</div>`;
  const side = goalState.wardrobe ? wardrobe(m) : `${giftHTML(m)}${detail(sel, m, giftChoices(p).length > 0)}`;
  return `<div class="gm"><div>${wall}</div><aside class="gm-side">${side}<div class="gm-foot">
      ${done.length ? `<button class="btn small" data-act="goalsdone">${goalState.finished ? 'Goals under way' : `Finished (${done.length})`}</button>` : ''}
      <button class="btn small ${goalState.wardrobe ? 'on' : ''}" data-act="wardrobe">${goalState.wardrobe ? 'Back to goals' : 'Looks'}</button></div></aside></div>`;
}

// ------------------------------------------------------------------------------------------------ the end of a run
/**
 * The goals part of the victory and defeat screens: the levels won (best first, the rest folded together), the gift to
 * open, and the nearest goals with their bars filling. The host decides where it goes and how wide it is (300 px up).
 */
export function goalsEarnedHTML(m: Meta, rc: Recap): string {
  const p = prog(m), show = rc.gains.slice(0, 3), rest = rc.gains.slice(3);
  const won = show.map((w, i) => { const g = GOAL_BY_ID[w.id], x = rewardInfo(w.reward);
    return `<div class="gm-won ${i ? '' : 'first'}" style="--i:${i}">${medal(g, w.level)}<b>${esc(g.name)}${isLadder(g) ? ` ${NUMERAL[w.level - 1]}` : ''}</b><small>${esc(goalText(g, w.level - 1))}</small><span class="gm-pay">${rewardPic(w.reward)}${esc(x.name)}</span></div>`; }).join('');
  const more = rest.length ? `<div class="gm-more">${rest.slice(0, 9).map((w) => `<span data-tip="goal:${w.id}">${medal(GOAL_BY_ID[w.id], w.level, 'sm')}</span>`).join('')}<small>${rest.length} more went up</small></div>` : '';
  return `<div class="gm-end">${won ? `<h3>Goals reached</h3><div class="gm-podium">${won}</div>${more}` : ''}${p.waiting.length ? giftHTML(m) : ''}</div>`;
}
/** The other half for the end screen: the two goals nearest to their next level, bars filling from where they stood before the run. */
export function goalsNextHTML(rc: Recap | null | undefined): string {
  if (!rc?.next.length) return '';
  const next = rc.next.slice(0, 2).map((s) => { const g = s.goal, was = Math.min(s.f, (rc.before[g.id] ?? 0) / s.max);
    return `<div class="gm-next" data-tip="goal:${g.id}">${medal(g, s.level, 'sm')}<div><b>${esc(g.name)}${isLadder(g) ? ` ${NUMERAL[s.level]}` : ''}</b>${bar(s, was)}</div>${s.done ? '' : rewardPic(g.rewards[s.level])}</div>`; }).join('');
  return `<div class="gm-end"><h3>Nearly there</h3><div class="gm-nexts">${next}</div></div>`;
}

// ------------------------------------------------------------------------------------------------ during a run
const SHOW = 6000, REST = 25000;
let card: { html: string; until: number } | null = null, quietUntil = 0;
/** one small plaque at a time, a pause after each; what gathers meanwhile is one line */
export function goalPlaqueHTML(g: Game, now: number): string {
  const r = g.run;
  if (card && now < card.until) return card.html;
  card = null;
  if (!r?.news?.length || now < quietUntil || (r.phase !== 'wave' && r.phase !== 'build')) return '';
  const news = r.news.splice(0), gift = news.find((x) => x.kind === 'gift');
  const goals = news.flatMap((x) => (x.kind === 'goal' ? [x] : [])).sort((a, b) => b.level - a.level);
  let html = '';
  if (gift?.kind === 'gift') { const w = rewardOf(gift.key), x = rewardInfo(w); html = `${rewardPic(w)}<div><small>A gift from the Foundry</small><b>${esc(x.name)}</b><span>${w.kind === 'master' ? 'Play as them in your next run' : 'It can now appear in rewards'}</span></div>`; }
  else if (goals.length) { const x = goals[0], q = GOAL_BY_ID[x.id]; html = `${medal(q, x.level)}<div><small>Goal reached</small><b>${esc(q.name)}${isLadder(q) ? ` ${NUMERAL[x.level - 1]}` : ''}</b><span>${goals.length > 1 ? `and ${goals.length - 1} more` : esc(goalText(q, x.level - 1))}</span></div>`; }
  if (gift && goals.length) r.news.push(...goals);
  card = { html: `<div class="gm-plaque">${html}</div>`, until: now + SHOW };
  quietUntil = now + SHOW + REST;
  return card.html;
}

// ------------------------------------------------------------------------------------------------ codex and clicks
export function pagesHTML(m: Meta): string {
  const p = prog(m);
  return Object.entries(PAGES).map(([id, x]) => { const g = GOALS.find((q) => q.rewards.some((r) => r.kind === 'page' && r.id === id));
    return p.looks.includes(`page:${id}`) ? `<div class="codex-item"><b>${icon('codex')} ${esc(x.title)}</b><br><span class="lore">${esc(x.text)}</span></div>`
      : `<div class="codex-item unknown"><b>${icon('lock')} ???</b><br><span class="lore">Won with the goal ${esc(g?.name ?? '')}.</span></div>`; }).join('');
}
export const titleHTML = (m: Meta) => { const t = titleOf(m); return t ? `<small class="gm-title">${esc(t)}</small>` : ''; };

/** the player has looked at the wall: nothing on it is new any more */
export function goalsSeen(m: Meta) { const p = prog(m); if (!p.unseen.length) return false; p.unseen = []; return true; }

/** true when the click was ours; the caller saves */
export function handleGoalAct(m: Meta, act: string, arg: string): boolean {
  switch (act) {
    case 'goal': goalState.sel = arg; goalState.wardrobe = false; return true;
    case 'goalsdone': goalState.finished = !goalState.finished; goalState.sel = ''; return true;
    case 'wardrobe': goalState.wardrobe = !goalState.wardrobe; return true;
    case 'wear': wear(m, arg); return true;
    case 'gift': openGift(m, arg); return true;
  }
  return false;
}
