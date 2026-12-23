// The end of a run. First page: what happened, four numbers, the best tower, what was won, one orange button. Everything
// else waits behind Details. Pure strings; ui.ts puts it up, reward.ts counts the numbers up (data-recap, data-count).
import { painting } from './painting';
import type { Game } from '../game/game';
import { TOTAL_WAVES } from '../sim/waves';
import { LADDER } from '../game/danger';
import { ALL_ELEMENTS, MODS, type ElementId } from '../sim/components';
import { ELEMENT_WORD } from '../sim/surface';
import { ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import { LAYOUT_NAMES, roadName } from '../sim/map';
import { reportFor, type TowerRow } from '../game/towerstats';
import { spendTab } from './meta';
import { MASTER_BY_ID, dangerOpen, dangerPick, keepsakeInReach, prog, rewardInfo } from '../game/meta';
import { STEPS, everything, met } from '../game/stages';
import { nextLevel } from '../game/levels';
import { GIFT_LINE } from '../game/gifts';
import { giftChoices, rewardKey, rewardOf, type Reward } from '../game/goals';
import { nudge } from '../game/nudge';
import { goalState, goalsEarnedHTML, goalsNextHTML, rewardPic } from './goals';
import { foePic, partTile, towerPic } from './art';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const plural = (s: string) => (s.endsWith('y') ? `${s.slice(0, -1)}ies` : `${s}s`);
const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const big = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(0)}k` : Math.round(n).toLocaleString('en'));
const pc = (x: number) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const ELC: Record<ElementId, string> = { fire: '#ff8a3a', frost: '#7fd8ff', lightning: '#a8b8ff', gravity: '#a88aff', poison: '#8ce03c', arcane: '#d98bff', gold: '#ffc93c' };

/** who got through in the last wave, the dearest kinds first, and the road most of them took (empty when it was no one road) */
export function whoGotThrough(g: Game): { foes: { kind: EnemyKind; name: string; n: number; lives: number }[]; road: string } {
  const by = new Map<number, { n: number; lives: number }>(), roads = new Map<number, number>(); let all = 0;
  for (const q of g.world.through) {
    const b = by.get(q.type) ?? { n: 0, lives: 0 }; b.n += q.n; b.lives += q.lives; by.set(q.type, b);
    roads.set(q.path, (roads.get(q.path) ?? 0) + q.lives); all += q.lives;
  }
  const top = [...roads].sort((a, b) => b[1] - a[1])[0], path = top && top[1] > all * 0.6 ? g.map.paths[top[0]] : undefined;
  return { foes: [...by].map(([t, b]) => ({ kind: ENEMY_TYPES[t].kind, name: ENEMY_TYPES[t].name, ...b })).sort((a, b) => b.lives - a.lives || b.n - a.n).slice(0, 3), road: path && g.map.rifts > 1 ? roadName(path) : '' };
}

const KIND: Partial<Record<Reward['kind'], [string, string]>> = { part: ['rune', 'runes'], keystone: ['Keystone', 'Keystones'], master: ['Master', 'Masters'], keepsake: ['Keepsake', 'Keepsakes'], rule: ['new rule', 'new rules'], title: ['title', 'titles'], banner: ['banner', 'banners'], finish: ['tower metal', 'tower metals'], page: ['Codex page', 'Codex pages'], essence: ['Essence prize', 'Essence prizes'] };
/** the best thing first: what changes the next run most */
const WORTH: Reward['kind'][] = ['master', 'keystone', 'part', 'rule', 'keepsake', 'finish', 'banner', 'title', 'page', 'essence'];
export function unlockWords(rs: readonly Reward[]): string {
  const xs = WORTH.map((k) => [k, rs.filter((r) => r.kind === k).length] as const).filter(([, n]) => n);
  const say = xs.slice(0, 3).map(([k, n]) => `${n} ${KIND[k]?.[n > 1 ? 1 : 0] ?? k}`), rest = xs.slice(3).reduce((a, [, n]) => a + n, 0);
  if (rest) say.push(`${rest} more`);
  return say.length < 2 ? say.join('') : `${say.slice(0, -1).join(', ')} and ${say[say.length - 1]}`;
}
/** a gift to open is the best thing on this screen: it is chosen here, and a new Master can be played at once */
function giftCardHTML(g: Game): string {
  const p = prog(g.meta), c = giftChoices(p), what = (r: Reward) => esc(r.kind === 'master' ? rewardInfo(r).text : rewardInfo(r).text.replace(/ It can now appear.*$/, ''));
  if (goalState.got) {
    const r = rewardOf(goalState.got), x = rewardInfo(r), plays = p.master === r.id;
    return `<div class="en-card en-won en-got"><span class="en-best">${rewardPic(r)}</span><div><small>${esc(x.type)}</small><b>${esc(x.name)}</b><span>${what(r)}</span>${r.kind === 'master' ? `<button class="btn small ${plays ? 'on' : ''}" data-act="master" data-arg="${esc(r.id)}" ${plays ? 'disabled' : ''}>${plays ? 'Plays your next run' : 'Use in the next run'}</button>` : r.kind === 'part' || r.kind === 'keystone' ? '<span class="en-soon">Comes up early in your next run</span>' : ''}</div></div>`;
  }
  const n = p.waiting.length, count = ['', 'a gift', 'two gifts', 'three gifts'][n] ?? `${n} gifts`;
  return c.length ? `<div class="en-card en-gift"><b>You won ${count}</b>${n > 1 ? '<small>Pick one to try first. The rest come in your next runs.</small>' : ''}<div>${c.map((r) => `<button data-act="gift" data-arg="${esc(rewardKey(r))}">${rewardPic(r)}<span><small>${esc(rewardInfo(r).type)}</small><b>${esc(rewardInfo(r).name)}</b><span>${esc(GIFT_LINE[rewardKey(r)] ?? '')}</span></span></button>`).join('')}</div></div>` : '';
}
/** the first win is one moment: what it opens, and one new tool. The looks and tales of the same evening are named in a line */
function firstWinHTML(g: Game): string {
  const r = g.run, p = prog(g.meta), n = r.danger + 1, up = dangerOpen(g.meta) >= n, gift = goalState.got ? undefined : giftChoices(p)[0], x = gift && rewardInfo(gift), more = p.waiting.length - (gift ? 1 : 0);
  const count = (...ks: string[]) => r.recap!.gains.filter((w) => ks.includes(w.reward.kind)).length, looks = count('title', 'banner', 'finish'), tales = count('page');
  const news = [looks ? `${looks} look${looks > 1 ? 's' : ''}` : '', tales ? `${tales} tale${tales > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
  return `<div class="en-cards en-first">${up ? `<div class="en-card en-won"><span class="en-best"><span class="art f-build">${icon('ascension')}</span></span><div><small>Your win opens</small><b>Danger ${n}</b><span>A harder siege that pays more. ${esc(LADDER[n - 1].blurb)}</span></div></div>` : ''}${
    gift ? `<div class="en-card en-won en-gift1"><span class="en-best">${rewardPic(gift)}</span><div><small>${esc(x!.type)}</small><b>${esc(x!.name)}</b><span>${esc(GIFT_LINE[rewardKey(gift)] ?? '')}</span><button class="btn small" data-act="gift" data-arg="${esc(rewardKey(gift))}">Take it</button></div></div>` : goalState.got ? giftCardHTML(g) : ''}</div>
    <p class="en-quiet">${more > 0 ? `${more} more gift${more > 1 ? 's' : ''} come${more > 1 ? '' : 's'} in your next sieges. ` : ''}${news ? `<button data-act="collection">New in your collection: ${news}</button>` : ''}</p>`;
}
function unlocksHTML(g: Game): string {
  const card = giftCardHTML(g); if (card) return card;
  const rs = (g.run.recap?.gains ?? []).map((w) => w.reward).sort((a, b) => WORTH.indexOf(a.kind) - WORTH.indexOf(b.kind));
  if (!rs.length) return '';
  const most = 9, first = rs[0], x = first && rewardInfo(first);
  return `<div class="en-card en-won"><span class="en-best">${rewardPic(first)}</span><div><small>You unlocked ${esc(unlockWords(rs))}</small><b>${esc(x.name)}</b><span class="en-rest">${rs.slice(1, most).map((r, i) => rewardPic(r).replace('<span ', `<span style="--i:${i}" `)).join('')}${rs.length > most ? `<em>+${rs.length - most}</em>` : ''}</span></div></div>`;
}

const label = (t: TowerRow) => `${esc(t.name)}`;
function bestHTML(g: Game, rows: TowerRow[]): string {
  const t = rows[0]; if (!t || t.dealt <= 0) return '';
  const r = t.info.recipe, level = g.world.towerById(t.id)?.level;
  return `<div class="en-card en-tower"><span class="art f-${r.element}">${towerPic(r)}</span><div><small>Your best tower</small><b>${label(t)}</b><span>${level ? `Level ${level}, ` : ''}${pc(t.share)} of all damage</span><span class="en-parts">${r.mods.slice(0, 6).map((m) => `<span title="${esc(MODS[m].name)}">${partTile('mod', m)}</span>`).join('')}</span></div></div>`;
}

function detailsHTML(g: Game, rows: TowerRow[]): string {
  const s = g.world.stats, r = g.run, total = ALL_ELEMENTS.reduce((a, e) => a + s.damageByElement[e], 0) || 1;
  const els = ALL_ELEMENTS.map((e) => ({ e, f: s.damageByElement[e] / total })).filter((x) => x.f > 0).sort((a, b) => b.f - a.f);
  const top = Math.max(1, rows[0]?.dealt ?? 1);
  const list = rows.filter((t) => t.dealt > 0).slice(0, 3).map((t) => `<div class="en-row"><span class="art f-${t.info.recipe.element}">${towerPic(t.info.recipe)}</span><span><b>${label(t)}</b> <small>level ${g.world.towerById(t.id)?.level ?? 1}</small><i class="en-bar"><i style="width:${(t.dealt / top) * 100}%"></i></i></span><b>${big(t.dealt)}</b></div>`).join('');
  const facts = ([['Biggest hit', big(s.biggestHit), s.biggestHit], ['Thrown into the chasm', big(s.fellToDeath), s.fellToDeath], ['Frozen, then shattered', big(s.shatters), s.shatters], ['Bridges broken', big(g.world.stats2.bridgesBroken), g.world.stats2.bridgesBroken], ['Gold earned', big(s.goldEarned), s.goldEarned]] as const).filter((f) => f[2] > 0).slice(0, 4);
  const say = els[0]?.f >= 0.7 ? `Nearly all of it was ${ELEMENT_WORD[els[0].e].toLowerCase()}. Enemies bring gear against an element you lean on.` : '';
  const m = MASTER_BY_ID[r.master], lore = r.recap?.lore;
  return `<div class="en-details"><div>
      <h3>Towers by damage</h3>${list || '<p>No tower dealt damage.</p>'}${g.world.led.waves.length ? '<button class="btn small" data-act="rp-open" data-arg="-1">See every tower, wave by wave</button>' : ''}
      ${els.length ? `<h3>Damage by element</h3>` : ''}<div class="en-strip" aria-hidden="true">${els.map((x) => `<i style="flex:${x.f};background:${ELC[x.e]}"></i>`).join('')}</div>
      <div class="en-legend">${els.slice(0, 5).map((x) => `<span>${icon(`e-${x.e}`)}${ELEMENT_WORD[x.e]} <b>${pc(x.f)}</b></span>`).join('')}</div>${say ? `<p>${say}</p>` : ''}
      <div class="en-facts">${facts.map((f) => `<span>${f[0]} <b>${f[1]}</b></span>`).join('')}</div>
      <small class="en-seed">${esc(m?.name ?? '')} · ${esc(LAYOUT_NAMES[r.layout] ?? '')}${r.danger ? ` · Danger ${r.danger}` : ''} · Seed ${r.seed}</small>${lore ? `<div class="en-lore"><b>${esc(lore.title)}</b><p>${esc(lore.text)}</p></div>` : ''}</div>
    <div>${r.recap && met(g.meta, 'goals') ? goalsEarnedHTML(g.meta, r.recap) + goalsNextHTML(r.recap) : ''}</div></div>`;
}

let kept = { key: '', rows: [] as TowerRow[] };
/** the ranking of a finished run cannot change, so it is worked out once */
function ranked(g: Game): TowerRow[] { const key = `${g.run.seed}|${g.run.wave}|${g.run.phase}|${g.world.towers.length}`; if (kept.key !== key) kept = { key, rows: reportFor(g, -1)?.rows ?? [] }; return kept.rows; }

/** after a first siege one thing is proposed and nothing else competes with it: the next battle on the road, and the tool it gives. Gifts and Goals wait for the siege after it */
function tryNext(g: Game): { id: string; name: string; card: string } | null {
  const l = everything(g.meta) || g.run.daily ? undefined : nextLevel(g.meta); if (!l) return null;
  const id = l.gives.find((s) => !met(g.meta, s) && STEPS[s].line), s = id && STEPS[id];
  return { id: l.id, name: l.name, card: `<div class="en-card en-won en-next"><span class="en-best"><span class="art f-${s ? s.field : 'gold'}">${s ? (s.card ? towerPic(s.card) : icon(s.ico)) : icon('swords')}</span></span><div><small>Try this next: a short battle</small><b>${esc(l.name)}</b><span>${s ? `Win it, and you have the ${esc(s.name.replace(/^The /, ''))} in your next siege. ${esc(s.line)}` : `${esc(l.teaches)}.`}</span></div></div>` };
}

export function endHTML(g: Game, details: boolean): string {
  const r = g.run, s = g.world.stats, win = r.phase === 'victory', rows = ranked(g), who = win ? null : whoGotThrough(g);
  const say = win ? `You held the Foundry for all ${TOTAL_WAVES} waves${r.recap?.before.wins === 0 && !r.daily ? ', for the first time' : ''}.` : who!.foes.length ? `These got through in wave ${r.wave}${who!.road ? `, mostly on the ${who!.road} road` : ''}` : `The gate fell in wave ${r.wave}.`;
  const hint = win ? '' : nudge(g, rows);
  const foes = who?.foes.length ? `<div class="en-foes">${who.foes.map((f) => `<span>${foePic(f.kind)}<span><b>${f.n.toLocaleString('en')} ${esc(f.n > 1 ? plural(f.name) : f.name)}</b><small>${f.lives} ${f.lives === 1 ? 'life' : 'lives'} lost</small></span></span>`).join('')}</div>` : '';
  const num = (v: string, name: string, count?: number, more = '') => `<div><b ${count === undefined ? '' : `data-count="${count}"`}>${v}</b><small>${name}</small>${more}</div>`;
  const was = r.recap?.was, record = (now: number, before = 0) => (!before ? '' : now > before ? `<small class="en-rec">Your best yet, was ${before.toLocaleString('en')}</small>` : `<small class="en-was">Your best: ${before.toLocaleString('en')}</small>`);
  const buy = met(g.meta, 'foundry') && keepsakeInReach(g.meta) ? '<button class="btn small en-buy" data-act="keepsakes">Buy a Keepsake</button>' : '';
  const next = r.daily ? `Daily Rite, ${esc(MASTER_BY_ID[r.master]?.name ?? '')}` : [esc(LAYOUT_NAMES[r.layout] ?? ''), esc(MASTER_BY_ID[prog(g.meta).master]?.name ?? ''), dangerPick(g.meta) ? `Danger ${dangerPick(g.meta)}` : ''].filter(Boolean).join(' · ');
  const up = win && !r.daily && dangerOpen(g.meta) > r.danger;
  const step = win ? null : tryNext(g);
  const first = win && !r.daily && r.recap?.before.wins === 0;
  const main = step ? `<button class="btn primary" data-act="level-go" data-arg="${step.id}" autofocus>Play ${esc(step.name)}</button>` : win ? (up ? `<button class="btn primary" data-act="nextdanger">Next: Danger ${r.danger + 1}</button>` : '<button class="btn primary" data-act="newrun">New run</button>') : '<button class="btn primary" data-act="retry">Try again</button>';
  return `<div class="mt-end ${win ? 'won' : 'lost'} ${details ? 'more' : ''}" data-screen data-recap="${r.seed}-${r.wave}-${r.phase}">${painting(win ? 'victory' : 'defeat')}<div class="en-in">
    <h1 class="end-title ${win ? '' : 'fall'}">${win ? 'Cataclysm averted' : 'The Foundry falls'}</h1>
    ${details ? detailsHTML(g, rows) : `<p class="en-say">${say}</p>${foes}${hint ? `<p class="en-nudge">${hint}</p>` : ''}${r.recap?.opened && !first ? `<p class="en-danger">${icon('ascension')} <b>Danger ${r.recap.opened} is open.</b> ${esc(LADDER[r.recap.opened - 1].blurb)}</p>` : ''}
    <div class="en-nums">${num(`${r.wave}${win ? '' : `<em> of ${TOTAL_WAVES}</em>`}`, win ? 'waves held' : 'wave reached', undefined, record(r.wave, was?.wave))}${num(s.kills.toLocaleString('en'), 'enemies killed', s.kills, record(s.kills, was?.kills))}${step ? num(r.essence.toLocaleString('en'), 'Essence, to spend in the Foundry', r.essence) : num(big(s.damage), 'damage dealt') + num(r.essence.toLocaleString('en'), 'Essence earned', r.essence, buy)}</div>
    ${first ? firstWinHTML(g) : step ? `<div class="en-cards">${step.card}</div>` : `<div class="en-cards">${bestHTML(g, rows)}${unlocksHTML(g)}</div>${goalsNextHTML(r.recap, r.daily ? undefined : g.meta)}`}`}
    <div class="en-go">${main}${win || step ? '' : `<small class="en-with">${next}</small>`}<div class="btnrow">${step ? '<button class="btn small" data-act="retry">Try the siege again</button>' : ''}${step && spendTab(g) ? '<button class="btn small en-buy" data-act="spend">Spend Essence</button>' : ''}${win ? '<button class="btn small" data-act="endless">Keep going: endless</button>' : ''}<button class="btn small" data-act="enddetails" aria-expanded="${details}">${details ? 'Back' : 'Details'}</button>${win && !up || step ? '' : `<button class="btn small" data-act="newrun">${win ? 'New run' : 'Other battlefield'}</button>`}<button class="btn small" data-act="tomenu">Main menu</button></div></div></div></div>`;
}
