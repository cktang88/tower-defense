// The wave panel: one sentence, the faces, and Begin wave. How many walk each road, their gear, menace and greed sit
// behind the sentence: hover it or click it. At most one warning is said out loud, and only one the player can act on.
import { todoHTML } from './voice';
import { whoGotThrough } from '../game/through';
import type { Game } from '../game/game';
import { gentle, open } from '../game/stages';
import { ENEMY_TYPES, ENEMY_INDEX, type EnemyKind } from '../sim/enemies';
import { roadName } from '../sim/map';
import { partKey } from '../game/run';
import { flyerRoads, recipeAir } from '../sim/air';
import { TOTAL_WAVES, LANE_THEMES, laneResists, menaceMul, menaceCards, menaceReroll, answersTo, type WavePlan } from '../sim/waves';
import { TRAITS, ELEMENT_WORD } from '../sim/surface';
import { flyerLines } from './air';
import { foePic } from './art';
import { FOR_ONE } from './jobs';
import { ELEMENTS, DELIVERIES, type ElementId } from '../sim/components';
import { DEAR, livesOf } from '../game/warnings';
import { AFFIX } from '../sim/enemies';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const num = (n: number) => (n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : n.toLocaleString('en'));

/** "71 enemies, most from the west." */
export function waveSentence(g: Game, plan: WavePlan): string {
  const lanes = plan.lanes.filter((l) => l.bodies > 0).sort((a, b) => b.bodies - a.bodies), all = lanes.reduce((s, l) => s + l.bodies, 0);
  const from = (p: number) => { const r = g.map.paths[p]; return r ? roadName(r).toLowerCase() : ''; };
  const n = `${plan.total.toLocaleString('en')} ${plan.total === 1 ? 'enemy' : 'enemies'}`;
  const where = !lanes.length ? '' : lanes.length === 1 ? ` from the ${from(lanes[0].path)}` : lanes[0].bodies > all * 0.45 ? `, most from the ${from(lanes[0].path)}` : ` on ${lanes.length === 2 ? 'both' : `all ${lanes.length}`} roads`;
  return `${n}${where}.${plan.elites ? ` ${plan.elites} ${plan.elites === 1 ? 'is a champion' : 'are champions'}.` : ''}`;
}

const answers = (g: Game, plan: WavePlan, l: WavePlan['lanes'][number]) => answersTo(plan, l, (e) => g.run.unlocked.has(partKey('element', e)) && !g.run.banned.includes(partKey('element', e)));
function gearLine(g: Game, plan: WavePlan, l: WavePlan['lanes'][number], tag: 'small' | 'div' = 'small'): string {
  const { element: el, count } = l.equipped!, use = answers(g, plan, l);
  return `<${tag} class="gearwarn" data-tip="kw:trait:${el}">${icon(`e-${el}`)}<span>${count.toLocaleString('en')} × ${esc(TRAITS[el].name)}: <b>${ELEMENT_WORD[el]} barely hurts them.</b> ${use.length ? `Use ${use.map((e) => ELEMENT_WORD[e]).join(' or ')}.` : 'Find another element.'}</span></${tag}>`;
}
/** a kind that comes in force within two waves, and how its last ones fared: facts only, the answer is the player's to find */
export function gatherLine(g: Game, plan: WavePlan): string {
  const q = plan.gathers?.[0]; if (!q) return '';
  const d = ENEMY_TYPES[ENEMY_INDEX[q.kind]]; // no count: Menace and greed can still change it
  let tail = '';
  for (const w of [...g.world.led.waves].reverse()) {
    const f = w.kinds?.find((k) => k[0] === ENEMY_INDEX[q.kind]); if (!f) continue;
    if (f[3] > 0) tail = ` <b>Last time ${f[3].toLocaleString('en')} of ${f[1].toLocaleString('en')} got through the gate.</b>`;
    else if (f[2] >= 85) tail = ' <b>The last ones fell just before the gate.</b>';
    break;
  }
  return `<div class="gearwarn">${icon('warning')}<span>Many ${esc(d.name)}s come in wave ${q.wave}, a few already now.${tail}</span></div>`;
}
/** what the wave just fought cost, and on which road: that is where the next tower belongs */
export function lostLine(g: Game): string {
  const n = Math.round(g.world.through.reduce((s, q) => s + q.lives, 0)), road = n >= 3 ? whoGotThrough(g).road : '';
  const air = g.world.through.reduce((s, q) => s + (q.path < 0 ? q.lives : 0), 0) > n * 0.6; // they follow no road
  return n < 3 ? '' : `<p class="wp-lost">Wave ${g.run.wave} cost you <b>${n} lives</b>${air ? ', mostly to <b>flyers</b>' : road ? `, mostly on the <b>${esc(road)} road</b>` : ''}.</p>`;
}
/** fewer than this get by the way */
const FLOCK = 4;
/** flyers that no tower will reach: weapons that cannot hit them, or towers beside another road */
export function airGap(g: Game, plan: WavePlan): string {
  const w = g.world, guns = w.towers.filter((t) => t.recipe.delivery !== 'prism'), fly = plan.lanes.reduce((s, l) => s + l.fliers, 0);
  if (!guns.length || !fly) return '';
  if (groundOnly(g)) return airWarn(`${fly === 1 ? 'One of them flies' : `${fly.toLocaleString('en')} of them fly`}. <b>None of your towers can hit flyers.</b>`);
  const free = unmet(g, plan);
  return free.n ? airWarn(`${free.n.toLocaleString('en')} flyers come from the ${free.from}. <b>No tower of yours reaches them there.</b>`) : '';
}
const airWarn = (text: string) => `<div class="gearwarn">${icon('air-no')}<span>${text}</span></div>`;
const groundOnly = (g: Game) => g.world.towers.every((t) => t.recipe.delivery === 'prism' || recipeAir(t.recipe, t.stats).level === 'no');
/** flyers of a wave whose way no tower reaches, and where they come from */
function unmet(g: Game, plan: WavePlan): { n: number; from: string } {
  const free = flyerRoads(g.map, plan, g.world.towers, (t) => g.world.effectiveRange(t)).filter((q) => !q.near && q.flyers >= FLOCK && g.map.paths[q.path]).sort((a, b) => b.flyers - a.flyers);
  return { n: free.reduce((s, q) => s + q.flyers, 0), from: free.map((q) => roadName(g.map.paths[q.path]).toLowerCase()).join(' and the ') };
}
/** a wave that comes mostly through the air ends runs even where towers meet it: its kind, and what hurts that kind less */
const FLOCKS = 100;
function flock(n: number, plan: WavePlan): string {
  const by = new Map<EnemyKind, number>();
  for (const q of plan.groups) if (ENEMY_TYPES[ENEMY_INDEX[q.kind]].flying) by.set(q.kind, (by.get(q.kind) ?? 0) + q.count);
  const top = [...by].sort((x, y) => y[1] - x[1])[0]; if (!top || top[1] < FLOCKS || top[1] < plan.total * 0.2) return '';
  const d = ENEMY_TYPES[ENEMY_INDEX[top[0]]], less = (Object.entries(d.resist) as [ElementId, number][]).filter(([, v]) => v >= 0.3).map(([e]) => ELEMENTS[e].name);
  return airWarn(`Wave ${n} comes through the air: about ${top[1].toLocaleString('en')} ${esc(d.name)}s.${less.length ? ` <b>${less.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${less.length > 1 ? 'hurt' : 'hurts'} them less.</b>` : ''}`);
}
/** so many flyers that nothing meets are worth a word one wave earlier, while there is gold to come for a tower */
const SWARM = 15;
const later = new WeakMap<object, { wave: number; plan: WavePlan }>(); // the panel is drawn often, a plan is not free
export function airSoon(g: Game): string {
  const r = g.run, n = g.nextWaveNumber + 1;
  if (r.level || r.phase !== 'build' || (n > TOTAL_WAVES && !r.endless) || !g.world.towers.some((t) => t.recipe.delivery !== 'prism')) return '';
  let q = later.get(r); if (q?.wave !== n) later.set(r, q = { wave: n, plan: g.planFor(n, r.seed) });
  const free = unmet(g, q.plan);
  if (free.n < SWARM) return flock(n, q.plan);
  return airWarn(`Wave ${n} brings about ${free.n.toLocaleString('en')} flyers from the ${free.from}. <b>${groundOnly(g) ? 'None of your towers can hit flyers' : 'No tower of yours reaches them there yet'}.</b>`);
}
/** the one thing worth saying aloud before this wave */
export function waveWarning(g: Game, plan: WavePlan): string {
  const big = plan.groups.reduce((n, q) => n + (q.kind === 'juggernaut' ? q.count : 0), 0); // what ends most late runs
  const lords = plan.groups.reduce((n, q) => n + (q.kind === 'boss' ? q.count : 0), 0);
  // one very tough enemy: the weapons for a crowd hardly scratch it, so say which of the player's weapons do
  const mine = FOR_ONE.filter((d) => g.run.unlocked.has(partKey('delivery', d))), built = g.world.towers.some((t) => FOR_ONE.includes(t.recipe.delivery));
  const who = lords ? (lords > 1 ? `${lords} Warlords come.` : 'A Warlord comes.') : big > 1 ? `${big} juggernauts come.` : 'A juggernaut comes.';
  const quiet = built && g.nextWaveNumber % 7 > 0; // in the late waves juggernauts are nothing new to who has the weapon
  const heavy = (!lords && !big) || quiet ? '' : `<div class="gearwarn${built ? ' met' : ''}">${icon('j-one')}<span>${who} <b>${lords + big > 1 ? 'They take' : 'It takes'} a weapon for one tough enemy${built ? '.</b> You have one.' : mine.length ? `:</b> ${mine.map((d) => DELIVERIES[d].name).join(' or ')}.` : '.</b>'}</span></div>`;
  const geared = plan.lanes.filter((l) => l.equipped).sort((a, b) => b.equipped!.count - a.equipped!.count)[0];
  const soon = gatherLine(g, plan);
  if (geared) { const gear = gearLine(g, plan, geared, 'div'); return gentle(g) ? (built ? gear : heavy || gear) : heavy + gear + soon; } // one who still learns hears one thing
  return gentle(g) ? heavy || soon : heavy + soon;
}

/** `live`: numbers that change without a redraw */
const BEGIN = `<button class="btn primary" data-act="start" data-tip="bar:start">${icon('begin')} Begin wave</button>`;
/** the panel's last row. It stands alone, on the same spot, while a tower is in hand or looked at */
export const goHTML = (g: Game): string => `<div class="ts-go">${g.world.led.waves.length && open(g, 'report') && (!gentle(g) || g.meta.settings.quietReport) ? '<button class="btn" data-act="rp-open" data-tip="bar:report">Report</button>' : ''}${BEGIN}</div>`;
export function wavePanelHTML(g: Game, s: { more: boolean; tab: boolean }): { html: string; live: Record<string, string> } {
  const r = g.run, w = g.world, plan = r.plan, inWave = r.phase === 'wave';
  const counts = new Map<string, number>();
  for (const gr of plan.groups) counts.set(gr.kind, (counts.get(gr.kind) ?? 0) + gr.count);
  const kinds = [...counts.entries()].map(([k, n]) => ({ k: k as EnemyKind, n, d: ENEMY_TYPES[ENEMY_INDEX[k as EnemyKind]] })).sort((a, b) => b.d.hp - a.d.hp); // worst first
  // whoever takes many lives says so; champions of the kind take twice as many
  const cost = (k: EnemyKind) => { const n = livesOf(w, k), c = plan.groups.some((q) => q.kind === k && (q.affix ?? 0) & AFFIX.champion) ? livesOf(w, k, true) : n; return n <= DEAR ? '' : `<em title="costs ${c > n ? `${n} to ${c}` : n} lives"><span>costs ${c > n ? `${n} to ${c}` : n} lives</span><u>−${c}<i class="gi gi-heart"></i></u></em>`; };
  const few = gentle(g) && !s.more && !inWave && kinds.length > 5, foes = (few ? kinds.slice(0, 4) : kinds)
    .map(({ k, n, d }) => `<span class="foe ${d.hp >= 1000 ? 'big' : ''}" title="${n.toLocaleString('en')} ${esc(d.name)}">${foePic(k)}<b>${num(n)}</b><small>${esc(d.name.split(' ').pop()!)}</small>${cost(k)}</span>`).join('') + (few ? `<span class="foe rest"><b>+${kinds.length - 4}</b><small>kinds</small></span>` : '');
  const hillLine = (path: number) => { // Corpse Strata: what lies on the road, and the torch
    const q = g.hillNews(path);
    return !q ? '' : `<small class="hill ${q.undead ? 'rise' : ''}">${icon('skull')} ${esc(q.text)}${r.phase === 'build' && w.strata.torches > 0 ? ` <button class="btn small" data-act="torch" data-arg="${path}" title="One torch a wave, for all roads. Burn this road now, or keep the torch and blow up one hill during the wave by clicking it.">Burn</button>` : ''}</small>`;
  };
  // what marches down which road: themed roads make the element of the towers beside them a decision
  const most = Math.max(1, ...plan.lanes.map((l) => l.bodies)), FROM: Record<string, string> = { West: '◀', East: '▶', South: '▼' };
  const lanes = `<div class="lanes">${[...plan.lanes].sort((a, b) => (g.map.paths[a.path]?.spawn.x ?? 0) - (g.map.paths[b.path]?.spawn.x ?? 0)).map((l) => {
    const resists = laneResists(l), road = g.map.paths[l.path];
    const tip = `${l.main ? 'The main thrust. ' : ''}${l.theme ? `${l.name}: ${LANE_THEMES[l.theme].verb}` : 'A mixed host.'} ${l.bodies.toLocaleString('en')} enemies on this road.${l.fliers ? ` ${l.fliers.toLocaleString('en')} of them fly straight for the gate, along the winged arc.` : ''}`;
    return `<div class="lane ${l.theme ? 'themed' : ''} ${l.main ? 'main' : ''}" data-road="${l.path}" style="--rc:var(--road-${l.path}, #a32a1a)" title="${esc(tip)}"><b><i>${road ? FROM[roadName(road)] ?? '' : ''}</i>${road ? roadName(road) : ''}</b><span class="host"><i style="width:${Math.max(3, (l.bodies / most) * 100).toFixed(0)}%"></i></span><span class="cnt">${l.bodies.toLocaleString('en')}</span>${resists.length ? `<em title="They shrug off ${resists.join(' and ')}">${resists.map((e) => `<i>${icon(`e-${e}`)}</i>`).join('')}</em>` : ''}${l.theme ? `<small class="theme">${esc(l.headline)}</small>` : ''}${l.equipped ? gearLine(g, plan, l) : ''}${l.bulwarks
      ? `<small data-tip="kw:trait:wall">${icon('shield')} ${l.bulwarks.toLocaleString('en')} shield-bearers: blasts from the front die on them</small>` : ''}${l.censers
      ? `<small data-tip="kw:trait:smoke">${icon('warning')} ${l.censers.toLocaleString('en')} censer-bearers: towers further than 8 m cannot see into their smoke</small>` : ''}${hillLine(l.path)}</div>`;
  }).join('')}${flyerLines(g, plan)}${plan.companies ? `<small class="companies">${icon('warning')} Mixed companies come down every road at the same moment.</small>` : ''}</div>`;
  const live = { left: num(w.aliveCount + w.spawnQueue.length) };
  if (inWave) return { live, html: `
    <button class="wp-tab" data-act="wavetab" data-tip="bar:wavetab"><b>Wave ${r.wave}</b><span><span data-v="left"></span> left</span><i class="v">${s.tab ? '▼' : '▲'}</i></button>
    ${g.resumed ? `<p class="wp-back">You are back at the moment you called this wave early.</p><button class="btn primary" data-act="pause">${icon('begin')} Fight on <kbd>SPACE</kbd></button>` : ''}${todoHTML(g)}${s.tab ? `<div class="foes-list">${foes}</div>${lanes}` : ''}${g.resumed || !g.canCallEarly() ? '' : `<button class="btn wp-early" data-act="early" data-tip="bar:early">${icon('early')} Call next wave <b><i class="coin"></i>+${g.earlyGold}</b></button>`}` };
  const menace = r.menace > 0 ? `<div class="menace" data-tip="kw:menace">${icon('skull')}<span><b>Menace ${r.menace}</b>: ${menaceMul(r.menace).toFixed(1)}× ogres and champions. Pays ${r.menace} Essence${menaceCards(r.menace) ? ', a 4th reward card' : ''}${menaceReroll(r.menace) ? ', a free reroll' : ''}.</span></div>` : '';
  const greed = !open(g, 'greed') ? '' : `<div class="greed"><span data-tip="kw:greed">Greed</span><span class="step"><button class="btn small" data-act="greed" data-arg="-1" data-tip="bar:less" aria-label="Less greed">−</button><b>${r.greed}</b><button class="btn small" data-act="greed" data-arg="1" data-tip="bar:more" aria-label="More greed">+</button></span><small>${r.greed ? `+${r.greed * 25}% enemies<br>+${r.greed * 50}% gold` : 'More enemies, more gold'}</small></div>`;
  const stone = r.keystoneOffer ? `<button class="wp-stone" data-act="stone" data-tip="bar:stone">${icon('core')} <span>Keystone: <b>choose one</b></span></button>` : '';
  const air = airGap(g, plan) || airSoon(g);
  return { live, html: `
    <div class="wp ${s.more ? 'open' : ''}">
    <div class="wp-head"><h3>Next: Wave ${g.nextWaveNumber}${plan.label.startsWith('Wave') || r.level ? '' : `: ${esc(plan.label)}`}</h3></div>
    <div class="foes-list">${foes}</div>
    <div class="wp-more">${lanes}${menace}${greed}</div>
    <button class="wp-say" data-act="wavemore" data-tip="bar:roads" aria-expanded="${s.more}"><span>${waveSentence(g, plan)}${r.menace > 0 ? ` <b data-tip="kw:menace">Menace ${r.menace}: ${menaceMul(r.menace).toFixed(1)}× ogres and champions.</b>` : ''}${r.greed ? ` <b>Greed ${r.greed}.</b>` : ''}</span><i class="v">${s.more ? '▼' : '▲'}</i></button>
    ${lostLine(g)}${air}${gentle(g) && air ? '' : waveWarning(g, plan)}${stone}${todoHTML(g)}
    ${goHTML(g)}</div>` };
}
