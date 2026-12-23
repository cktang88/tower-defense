// "Go to his village": a full-screen visit to a monster's homeland. Three painted layers of a baked 3D set
// (tools/keyart/homes.py) slide against each other with the pointer, embers or snow drift through, and its people wait below.
import { foePic } from './art';
import { ASSET_ROOT } from './assets';
import { picture, type PaintingName } from './painting';
import { PAINTINGS } from './paintings';
import './homeland.css';
import type { Game } from '../game/game';
import { ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import { LORE, HOMELANDS, HOMELAND_ORDER, homelandOf, type HomelandId } from '../game/lore';
import { prog, noteHomeland } from '../game/meta';
import { saveMeta } from '../game/run';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const KIND_ICON: Record<EnemyKind, string> = {
  goblin: 'skull', orc: 'armour', skeleton: 'skull', imp: 'e-fire', ogre: 'm-giant', burrower: 'h-warrens', shaman: 'c-shielded', boss: 'crown', wraith: 'e-frost', juggernaut: 'h-anvilwrack',
};
const layer = (id: string, i: number) => { const n = `home-${id}` as PaintingName, [top, h, move] = PAINTINGS[n].layers[i]; return `<div class="hl-layer" data-k="${move}" style="top:${top}%;height:${h}%">${picture(n, i)}</div>`; };

/** small flat picture for the Codex and the Lore tab */
/** the file of the small painting, for a loader; homelandThumb is the same for a style sheet */
export const homelandFile = (id: string) => `${ASSET_ROOT}assets/ui/key/home-${id}-small.webp`;
/** where this kind comes from, behind its portrait */
export const homelandPicture = (k: EnemyKind) => homelandFile(homelandOf(k).id);
export const homelandThumb = (id: string) => `url('${homelandFile(id)}')`;

/** what drifts through the air: colour, count, fall (+) or rise (-) and sideways drift in screen heights per second */
const AIR: Record<HomelandId, { c: string; n: number; vy: number; vx: number; size: number; glow: boolean }> = {
  warrens: { c: '150,255,120', n: 46, vy: -0.012, vx: 0.006, size: 1.7, glow: true },
  tuskhold: { c: '255,160,70', n: 60, vy: -0.05, vx: 0.022, size: 1.5, glow: true },
  barrow: { c: '225,238,255', n: 130, vy: 0.045, vx: 0.03, size: 1.7, glow: false },
  hellgate: { c: '255,110,40', n: 110, vy: -0.075, vx: 0.012, size: 1.8, glow: true },
  anvilwrack: { c: '255,150,60', n: 90, vy: -0.06, vx: 0.04, size: 1.6, glow: true },
};

let el: HTMLElement | null = null;
let froze = false;
let raf = 0;
let who: EnemyKind | null = null;
const aim = { x: 0, y: 0 }, at = { x: 0, y: 0 };

export const homelandOpen = () => !!el?.classList.contains('open');

/** Travel to a homeland. The battle holds its breath until you come back. */
export function showHomeland(id: HomelandId | string, game: Game) {
  const H = HOMELANDS[id as HomelandId];
  if (!H) return;
  if (noteHomeland(game.meta, H.id)) saveMeta(game.meta);
  if (!el) {
    el = document.createElement('div');
    el.id = 'homeland';
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('[data-hl]') as HTMLElement | null;
      if (!b) return;
      const [a, arg] = b.dataset.hl!.split(':');
      if (a === 'close') hideHomeland(game);
      else if (a === 'go') showHomeland(arg, game);
      else if (a === 'meet') meet(arg as EnemyKind, game);
    });
    for (const ev of ['click', 'pointerup', 'wheel', 'mousemove', 'contextmenu']) el.addEventListener(ev, stop);
    el.addEventListener('pointermove', (e) => { aim.x = (e.clientX / innerWidth) * 2 - 1; aim.y = (e.clientY / innerHeight) * 2 - 1; });
    (document.getElementById('ui') ?? document.body).appendChild(el);
  }
  if (!homelandOpen()) { froze = !game.paused; game.paused = true; }
  who = null;
  const nav = HOMELAND_ORDER.map((h) => `<button class="tog ${h === H.id ? 'on' : ''}" data-hl="go:${h}" title="${esc(HOMELANDS[h].name)}">${icon('h-' + h)}</button>`).join('');
  el.style.setProperty('--hc', H.color);
  el.innerHTML = `<div class="hl-portal"><div class="hl-world">
        ${[0, 1, 2].map((i) => layer(H.art, i)).join('')}
      </div><canvas class="hl-air"></canvas><div class="hl-shade"></div></div>
    <div class="hl-rim"></div>
    <div class="hl-nav">${nav}</div>
    <div class="hl-name"><small>The homeland of ${esc(H.people)}</small><h1>${esc(H.name)}</h1></div>
    <div class="hl-page panel ornate">
      <div class="hl-text">${H.vignette.map((t, k) => `<p class="${k === 0 ? 'first' : ''}">${esc(t)}</p>`).join('')}<p class="lore hl-motto">“${esc(H.motto)}”</p></div>
      <button class="btn primary" data-hl="close">${icon('swords')} Return to battle</button>
    </div>
    <div class="hl-folk"></div>`;
  folk(H.id, game);
  el.classList.remove('open', 'here');
  void el.offsetWidth; // replay the arrival on every trip
  el.classList.add('open');
  // the rift opens once the picture is ready, never onto a half-loaded one
  const page = el.firstElementChild, ready = Promise.all([...el.querySelectorAll<HTMLImageElement>('.hl-layer img')].map((i) => i.decode().catch(() => {})));
  Promise.race([ready, new Promise((done) => setTimeout(done, 4000))]).then(() => { if (el!.firstElementChild === page) el!.classList.add('here'); });
  cancelAnimationFrame(raf);
  drift(H.id);
}

function folk(id: HomelandId, game: Game) {
  const p = prog(game.meta);
  el!.querySelector('.hl-folk')!.innerHTML = HOMELANDS[id].kinds.map((k) => {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === k), n = (p.bestiary[t] ?? 0) + (game.world?.killsByType?.[t] ?? 0);
    return `<button class="hl-kind ${who === k ? 'on' : ''}" data-hl="meet:${k}">${foePic(k)}<b>${esc(ENEMY_TYPES[t].name)}</b><small>${esc(who === k ? LORE[k].line : LORE[k].title)}</small><em>${n.toLocaleString()} slain</em></button>`;
  }).join('');
}

/** a word with one of the locals: its plate shows its saying, a second click puts it away */
function meet(k: EnemyKind, game: Game) { who = who === k ? null : k; folk(LORE[k].home, game); }

/** parallax and airborne motes; runs only while the page is open */
function drift(id: HomelandId) {
  const cv = el!.querySelector('canvas')!, g = cv.getContext('2d')!, A = AIR[id];
  const layers = [...el!.querySelectorAll<HTMLElement>('.hl-layer')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = (cv.width = Math.round(innerWidth / 2)), Hh = (cv.height = Math.round(innerHeight / 2));
  const motes = Array.from({ length: A.n }, () => ({ x: Math.random(), y: Math.random(), d: 0.35 + Math.random() ** 2 * 1.6, p: Math.random() * 9 }));
  let last = performance.now();
  const step = (now: number) => {
    if (!homelandOpen() || !cv.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
    last = now;
    const k = 1 - Math.exp(-dt * 4);
    at.x += (aim.x + (still ? 0 : Math.sin(t * 0.23) * 0.35) - at.x) * k;
    at.y += (aim.y * 0.6 + (still ? 0 : Math.sin(t * 0.31) * 0.2) - at.y) * k;
    for (const l of layers) { const m = Number(l.dataset.k) * innerWidth * 0.0125; l.style.transform = `translate3d(${(-at.x * m).toFixed(2)}px, ${(-at.y * m * 0.6).toFixed(2)}px, 0)`; }
    g.clearRect(0, 0, W, Hh);
    g.globalCompositeOperation = A.glow ? 'lighter' : 'source-over';
    for (const q of motes) {
      if (!still) {
        q.x += (A.vx + Math.sin(t * 0.8 + q.p) * 0.018) * q.d * dt; q.y += A.vy * q.d * dt * (0.8 + 0.4 * Math.sin(t + q.p));
        q.x -= Math.floor(q.x); q.y -= Math.floor(q.y);
      }
      const x = (q.x - at.x * 0.012 * q.d) * W, y = q.y * Hh, r = A.size * q.d * (Hh / 400);
      const a = (A.glow ? 0.35 + 0.45 * Math.sin(t * (2 + q.p * 0.3) + q.p) ** 2 : 0.7) * Math.min(1, q.d);
      const f = g.createRadialGradient(x, y, 0, x, y, r * 2.2);
      f.addColorStop(0, `rgba(${A.c},${a})`); f.addColorStop(0.35, `rgba(${A.c},${a * 0.55})`); f.addColorStop(1, `rgba(${A.c},0)`);
      g.fillStyle = f; g.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

/** Back to the battle. Returns false if no homeland was open. */
export function hideHomeland(game: Game) {
  if (!homelandOpen()) return false;
  el!.classList.remove('open');
  cancelAnimationFrame(raf);
  if (froze) game.paused = false;
  froze = false;
  return true;
}
