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
/** the painted road from the place before to each place, x y in percent (the same file, ROAD): it shows through the fog as a dotted trail */
const TRAIL: Record<string, string> = { wings: '10.3 73.7 11.1 72.5 12.1 70.6 15.0 67.4 16.1 65.6 16.6 65.8 17.3 64.7 18.6 61.4 19.5 59.0 19.8 57.8 20.3 57.3 21.2 57.0', shelf: '21.2 57.0 21.9 56.5 22.3 56.0 23.1 57.7 24.1 59.1 24.9 60.1 25.6 61.6 26.7 62.4 28.2 62.9 29.6 63.2 30.9 62.5 32.2 62.6', hand: '32.2 62.6 33.2 62.1 34.1 62.5 35.0 60.9 35.9 57.6 36.9 56.4 38.0 55.6 38.9 53.6 40.0 50.9 40.7 49.9 41.7 49.3 42.9 48.8', siege: '42.9 48.8 43.9 48.8 45.1 49.4 45.8 51.2 47.1 52.4 49.1 53.9 49.5 56.0 49.4 58.5 51.3 60.0 53.7 61.1 53.9 60.5 54.8 60.3', tide: '54.8 60.3 55.5 60.0 55.9 58.7 56.2 57.3 57.2 57.0 58.3 57.0 59.2 56.0 60.1 54.7 61.2 53.4 61.7 52.8 62.4 52.4 63.2 52.3', lean: '63.2 52.3 64.0 51.6 65.7 50.5 66.9 49.9 68.2 50.7 69.5 51.3 70.1 51.1 69.5 50.7 70.2 50.4 71.6 49.6 72.5 49.2 72.8 48.7', winter: '72.8 48.7 72.9 47.8 72.5 47.0 71.6 45.4 70.3 43.8 68.8 42.3 68.3 39.2 67.6 36.8 66.0 35.5 64.9 34.1 64.5 33.1 64.5 32.4', fronts: '64.5 32.4 64.8 31.9 65.2 31.0 65.7 30.5 68.3 32.1 70.2 32.6 70.8 31.5 72.7 32.7 74.5 34.6 76.6 35.0 78.0 35.5 79.1 36.1', drop: '79.1 36.1 79.7 37.0 80.6 37.8 81.5 38.6 82.0 39.9 82.6 41.3 83.7 42.6 85.2 44.9 85.6 47.7 85.9 49.3 86.5 50.3 86.6 53.1', warlord: '86.6 53.1 87.0 54.9 88.8 53.0 90.8 53.4 93.3 48.6 94.6 45.4 94.3 42.7 93.6 40.3 93.1 38.7 91.9 36.6 90.9 34.8 90.1 33.6' };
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

const trail = (m: Meta) => `<svg class="cp-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${STOPS.slice(1).map((id) => `<g class="${stopOpen(m, id) ? 'walked' : ''}"><polyline points="${TRAIL[id]}"/><polyline points="${TRAIL[id]}"/></g>`).join('')}</svg>`;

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
  return `<div class="cp" data-screen><div class="cp-box" style="--mist:url(${mistMask(STOPS.map((id) => [...PINS[id], stopOpen(m, id)]))})">${painting('map', 50, (i) => (i ? '<i class="pt-shade"></i><i class="pt-mist"></i>' : ''))}<i class="cp-land"></i>${trail(m)}${STOPS.map((id) => pin(id)).join('')}</div>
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
