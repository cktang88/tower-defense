// The campaign map: the whole land seen from the sky, one road through it, a pin for every opening level and the castle
// of the Long Siege. A level is chosen here, and here everything can be opened at once. And the card at a level's end.
import './campaign.css';
import type { Game } from '../game/game';
import type { Meta } from '../game/run';
import { prog } from '../game/meta';
import { type LevelDef, LEVELS, LEVEL_BY_ID, NEXT, SIEGE_AFTER, bell, levelOpen, nextLevel, wonWith } from '../game/levels';
import { STEPS, everything, met, type StepId } from '../game/stages';
import { towerPic } from './art';
import { mistMask, painting } from './painting';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** where the places lie on the picture, in percent (tools/keyart/land.py, STOPS) */
export const PINS: Record<string, [number, number]> = { light: [10.3, 73.7], wings: [21.2, 57.0], shelf: [32.3, 62.6], hand: [43.0, 48.8], siege: [54.8, 60.3], tide: [63.2, 52.3], lean: [72.8, 48.7], winter: [64.5, 32.4], fronts: [79.1, 36.1], drop: [86.6, 53.3], warlord: [90.1, 33.6] };
export const SIEGE_ID = 'siege';
export const campaign: { at: string; /** the question before everything opens */ sure: boolean } = { at: '', sure: false };

/** the pin the map opens on: the next battle, but the first siege as soon as it is won, and the siege again once all ten are */
export const nextStop = (m: Meta): string => { const l = nextLevel(m); return !l || !everything(m) && siegeOpen(m) && !prog(m).sieges && LEVELS.indexOf(l) >= SIEGE_AFTER ? SIEGE_ID : l.id; };
/** how far along the road: said on the title and over the map */
export const roadSoFar = (m: Meta): string => `${LEVELS.filter((l) => wonWith(m, l.id) !== undefined).length} of ${LEVELS.length} battles won`;
const siegeOpen = (m: Meta) => met(m, 'siege');
const stopOpen = (m: Meta, id: string) => (id === SIEGE_ID ? siegeOpen(m) : levelOpen(m, LEVELS.findIndex((l) => l.id === id)));
const STOPS = [...LEVELS.slice(0, SIEGE_AFTER).map((l) => l.id), SIEGE_ID, ...LEVELS.slice(SIEGE_AFTER).map((l) => l.id)];
/** arrow keys walk the road; a closed battle says what opens it */
export function stepStop(d: number): void { const id = STOPS[STOPS.indexOf(campaign.at) + d]; if (id) campaign.at = id; }

const art = (id: StepId) => { const s = STEPS[id]; return `<span class="art f-${s.field}">${s.card ? towerPic(s.card) : icon(s.ico)}</span>`; };

const teaches = (l: LevelDef) => `<div class="cp-teach">${esc(l.teaches)}</div>`;

export function campaignHTML(g: Game): string {
  const m = g.meta;
  if (!STOPS.includes(campaign.at)) campaign.at = nextStop(m);
  const at = campaign.at, l = LEVEL_BY_ID[at], done = (id: string) => wonWith(m, id) !== undefined;
  const pin = (id: string) => {
    const q = LEVEL_BY_ID[id], ok = stopOpen(m, id), name = q?.name ?? 'The Long Siege', here = id === nextStop(m), state = !ok ? 'locked' : id !== SIEGE_ID && done(id) ? 'won' : 'open';
    return `<button class="cp-pin ${state} ${id === at ? 'on' : ''} ${here ? 'here' : ''} ${id === SIEGE_ID ? 'big' : ''}" style="left:${PINS[id][0]}%;top:${PINS[id][1]}%" data-act="stop" data-arg="${id}" aria-label="${id === SIEGE_ID ? '' : `Battle ${LEVELS.indexOf(q) + 1}, `}${esc(name)}${ok ? (state === 'won' ? ', won' : '') : ', still closed'}">
      <i class="coin">${id === SIEGE_ID ? icon('swords') : `<b>${LEVELS.indexOf(q) + 1}</b>`}${ok ? '' : `<u>${icon('lock')}</u>`}${q && bell(m, q) ? '<em title="Won with three quarters of your lives"></em>' : ''}</i><span>${esc(name)}</span></button>`;
  };
  // the siege asks for every tool: until the levels before it are won, the next one is the better choice, never the only one
  const next = nextLevel(m), first = everything(m) ? undefined : next, early = !!first && LEVELS.indexOf(first) < SIEGE_AFTER;
  const gift = l ? STEPS[l.gives[0]] : null, best = l ? wonWith(m, l.id) : undefined;
  const before = LEVELS[(l ? LEVELS.indexOf(l) : SIEGE_AFTER) - 1];
  const card = !stopOpen(m, at) ? `<h2><small>${l ? `Battle ${LEVELS.indexOf(l) + 1} of ${LEVELS.length}` : '21 waves'}</small>${l ? esc(l.name) : 'The Long Siege'}</h2>${l ? teaches(l) : ''}
      <p class="cp-shut">${icon('lock')}<span>Opens when you have won <b>${esc(before.name)}</b>.</span></p>
      <div class="cp-go"><button class="btn primary" data-act="stop" data-arg="${next!.id}" autofocus>Go to ${esc(next!.name)}</button></div>`
    : l ? `<h2><small>Battle ${LEVELS.indexOf(l) + 1} of ${LEVELS.length}</small>${esc(l.name)}</h2>${teaches(l)}<p>${esc(l.line)}</p>
      <div class="cp-go">${best !== undefined ? `<div class="cp-best">${icon('shield')} Won with ${best} of ${l.hearts} lives</div>` : `<div class="cp-gift">${art(l.gives[0])}<span><small>Win it to get</small><b>${esc(gift!.name)}</b></span></div>`}
      <button class="btn primary" data-act="level-go" data-arg="${l.id}" autofocus>${best !== undefined ? 'Play again' : 'Play'}</button></div>`
    : `<h2><small>21 waves</small>The Long Siege</h2><p>The whole horde, three lands and three Warlords. ${early ? `<b>${esc(first!.name)}</b> is shorter, and winning it gives you a new tool: ${esc(STEPS[first!.gives[0]].name)}.` : 'You will lose some. Each one teaches you something.'}</p>
      <div class="cp-go">${g.hasSave() ? '<button class="btn primary" data-act="continue" autofocus>Continue</button>' : ''}${first ? `<button class="btn ${early && !g.hasSave() ? 'primary' : ''}" data-act="stop" data-arg="${first.id}">${early ? `${esc(first.name)} first` : esc(first.name)}</button>` : ''}<button class="btn ${g.hasSave() || early ? '' : 'primary'}" data-act="siege-go">Begin a siege</button></div>`;
  const all = everything(m) ? '' : campaign.sure
    ? `<div class="cp-all ask"><span>Open every tool and the Long Siege at once?</span><button class="btn small primary" data-act="open-all">Yes, open everything</button><button class="btn small" data-act="open-ask">No</button></div>`
    : `<div class="cp-all"><span>Played this before?</span><button class="btn small" data-act="open-ask">Unlock everything</button></div>`;
  return `<div class="cp" data-screen><div class="cp-box" style="--mist:url(${mistMask(STOPS.map((id) => [...PINS[id], stopOpen(m, id)]))})">${painting('map', 50, (i) => (i ? '<i class="pt-shade"></i><i class="pt-mist"></i>' : ''))}<i class="cp-land"></i>${STOPS.map((id) => pin(id)).join('')}</div>
    <h1>The Road to the Foundry<small>${roadSoFar(m)}</small></h1>
    <div class="cp-card panel parch">${card}</div>${all}
    <button class="btn small close" data-act="screen" data-arg="menu" title="Back to the title (Esc)" aria-label="Back to the title">${icon('close')}</button></div>`;
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
/** the end of a level: what was won, one sentence, one button. Lost: try again, tool in hand */
export function levelEndHTML(g: Game): string {
  const r = g.run, l = g.level!, win = r.phase === 'victory', lives = Math.max(0, Math.round(g.world.lives)), next = NEXT(l.id), losses = g.losses[l.id] ?? 0;
  if (!win) return `<div class="panel parch lv-end" data-screen><h1 class="end-title fall">The gate fell</h1>
      <p>Too many got in on wave ${r.wave} of ${l.waves.length}. ${l.lost}</p>
      ${losses >= 2 ? `<p class="lv-help">${icon('treasure')} This time you begin with 30% more gold.</p>` : ''}
      <div class="btnrow"><button class="btn primary" data-act="level-go" data-arg="${l.id}" ${losses >= 2 ? 'data-help="1"' : ''} autofocus>Try again</button><button class="btn" data-act="to-map">Map</button></div></div>`;
  const id = l.gives[0], s = STEPS[id], had = everything(g.meta);
  return `<div class="panel parch lv-end won" data-screen><h1 class="end-title">${esc(l.name)}: won</h1>
      <div class="lv-lives">${bell(g.meta, l) && lives >= l.hearts * 0.75 ? '<em class="lv-bell"></em>' : ''}${lives} of ${l.hearts} lives left</div>
      ${had ? '' : `<div class="lv-gift slab f-${s.field}">${art(id)}<div><small>You get</small><h2>${esc(s.name)}</h2><p>${esc(s.line || l.giftLine || '')}${next && !l.gives.includes('siege') && ![next.open, ...next.waves.map((w) => w.gives ?? [])].some((x) => x.includes(id)) ? ' <b class="lv-later">It waits for you in the Long Siege.</b>' : ''}</p></div></div>`}
      ${l.gives.includes('siege') && next ? `<p>${WORDS[LEVELS.length - LEVELS.indexOf(l) - 1]} more battles wait on the road, each with a new tool.</p>` : ''}
      <div class="btnrow"><button class="btn" data-act="to-map">Map</button>${l.gives.includes('siege') || !next ? `<button class="btn primary" data-act="siege-go" autofocus>Begin the Long Siege</button>` : `<button class="btn primary" data-act="level-go" data-arg="${next.id}" autofocus>Next: ${esc(next.name)}</button>`}</div></div>`;
}
