// Small moving drawings for the Field Guide: what a thing does, where a tower, an arrow and three goblins would not say it.
// A stage of 340 by 150 px seen from the side, the ground 100 px down; the pictures are the game's own. book-drawings.css
// moves them with transform and opacity only, and holds each at a telling moment when less motion is asked for.
import type { EnemyKind } from '../sim/enemies';
import { foePic, towerPic } from './art';

const put = (cls: string, x: number, y: number, size: number, html = '') => `<span class="dr ${cls}" style="left:${x}px;top:${y}px;--s:${size}px">${html}</span>`;
const foe = (k: EnemyKind, cls: string, x: number, size = 34) => put(cls, x, 102 - size, size, foePic(k));
const tower = (d: string, element: string, x: number, size = 62, y = 100 - size) => put('dr-tower', x, y, size, towerPic({ delivery: d, element }));
/** the key, pressed halfway through */
const T = '<kbd class="dr-key">T</kbd>';
const lines = (html: string) => `<svg class="dr-lines" viewBox="0 0 340 150" aria-hidden="true">${html}</svg>`;

const FLAME = '<svg viewBox="0 0 40 52" aria-hidden="true"><path fill="#43c81f" d="M20 0C24 12 37 18 37 35A17 17 0 0 1 3 35C3 25 9 23 10 12C15 16 17 8 20 0Z"/><path fill="#d9ff5c" d="M21 20C23 28 30 30 30 39A10 11 0 0 1 10 39C10 32 14 32 15 26C18 28 20 25 21 20Z"/></svg>';

/** by page; the words beside it say the same, so it is hidden from screen readers */
export const DRAWINGS: Record<string, string> = {
  'part:delivery:spring': lines('<path class="dr-dash dr-a" d="M170 92Q110 -34 50 92"/><path class="dr-dash dr-b" d="M170 92Q230 -34 290 92"/>')
    + put('dr-plate', 140, 97, 60) + foe('goblin', 'dr-toss', 136) + foe('goblin', 'dr-toss dr-later', 158) + T,
  'part:delivery:boulder': lines('<path class="dr-dash dr-a" d="M206 116H318m-12-7 12 7-12 7"/><path class="dr-dash dr-b" d="M134 116H22m12-7-12 7 12 7"/>') + tower('boulder', 'fire', 139)
    + put('dr-stone', 151, 58, 40) + foe('goblin', 'dr-bowl dr-r', 226, 32) + foe('goblin', 'dr-bowl dr-r dr-later', 272, 32) + foe('goblin', 'dr-bowl dr-l', 82, 32) + foe('goblin', 'dr-bowl dr-l dr-later', 36, 32) + T,
  // seen from above: only from there can the line be seen to turn
  'part:delivery:wrecker': lines('<rect class="dr-road" x="-200" y="48" width="740" height="60"/><g class="dr-line"><path class="dr-dash" d="M170 14V142"/></g>') + put('dr-swing', 170, 78, 0, '<i class="dr-ball"></i>')
    + put('dr-knock', 112, 62, 32, foePic('goblin')) + put('dr-knock dr-later', 206, 62, 32, foePic('goblin')) + T,
  twogates: lines('<path class="dr-way" d="M-200 75H70Q100 75 120 48T170 26H240Q270 26 290 50T340 75H540M70 75Q100 75 120 102T170 124H240Q270 124 290 100T340 75"/>')
    + put('dr-leaf dr-up', 176, 8, 36) + put('dr-leaf dr-low', 176, 106, 36) + put('dr-walk', 0, 58, 32, foePic('goblin')) + put('dr-walk dr-next', 0, 58, 32, foePic('goblin')),
  // a barricade in one way: they all take the other
  fork: lines('<path class="dr-way" d="M-200 75H70Q100 75 120 48T170 26H240Q270 26 290 50T340 75H540M70 75Q100 75 120 102T170 124H240Q270 124 290 100T340 75"/>')
    + put('dr-wall', 176, 106, 36) + [0, 1, 2].map((k) => put(`dr-walk up n${2 * k}`, 0, 58, 32, foePic('goblin'))).join(''),
  chasm: put('dr-pit', 196, 87, 92) + tower('cannon', 'gravity', 20) + put('dr-orb', 66, 52, 14) + foe('goblin', 'dr-fall', 134) + put('dr-pay', 214, 24, 0, '<i class="gi gi-gold"></i><b>×2</b>'),
  ward: tower('bolt', 'lightning', 16) + put('dr-shot', 78, 66, 9) + put('dr-shot dr-later', 78, 66, 9) + foe('boss', 'dr-foe', 206, 74) + put('dr-bubble', 192, 14, 102) + put('dr-meteor', 190, 12, 40),
  flashfire: put('dr-soil', 60, 100, 220) + foe('goblin', 'dr-foe', 150) + foe('goblin', 'dr-foe', 226) + [0, 1, 2, 3, 4].map((k) => put(`dr-flame n${k}`, 62 + k * 45, 52, 40, FLAME)).join(''),
  steam: tower('bolt', 'arcane', 14) + put('dr-shot dr-lost', 78, 66, 9) + put('dr-soil ice', 180, 100, 120) + foe('goblin', 'dr-foe', 206) + foe('goblin', 'dr-foe', 248) + [0, 1, 2].map((k) => put(`dr-fog n${k}`, 168 + k * 36, 34, 74)).join(''),
  cover: tower('bolt', 'fire', 14) + put('dr-shot', 78, 66, 9) + put('dr-shot dr-later', 78, 66, 9) + foe('ogre', 'dr-foe', 176, 64) + foe('shaman', 'dr-foe dr-cast', 272, 44) + put('dr-bubble dr-lent', 164, 24, 88),
  turn: tower('spring', 'gravity', 139) + lines('<path class="dr-dash dr-a" d="M136 84Q90 0 44 92m-6-14 6 14 13-9"/><path class="dr-dash dr-b" d="M204 84Q250 0 296 92m6-14-6 14-13-9"/>') + T,
};
