// The pictures of the ten battles take turns with the title painting (menu), and stand behind the loading bar (load/screen.ts).
// The title always comes first and comes back between any two others, so there are never more than two pictures in memory.
import { COVER, PHONE, picture } from './painting';
import { battlePictures } from '../load/pictures';

/** how long each stays, how long the change takes, and how long before a change the next one is fetched */
const STAY = 20_000, FADE = 2000, AHEAD = 9000;
/** which part of a picture stays in view in a narrow window, in percent of its width */
const AT: Record<string, number> = { wings: 60, tide: 55, lean: 40, warlord: 30 };
let turn = 0, current: HTMLElement | null = null;
/** starts the change of pictures behind the menu in `root`, first the one of the battle that comes next; ends by itself when the menu is gone */
export function changePictures(root: HTMLElement, nextBattle = ''): void {
  const title = root.querySelector<HTMLElement>('.pt-title'), box = root.querySelector<HTMLElement>('.pt-turns');
  if (!title || !box || box === current) return; // the menu asks on every redraw
  current = box; const mine = ++turn;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const order = battlePictures().sort(() => Math.random() - 0.5).sort((a, b) => +(b === nextBattle) - +(a === nextBattle)); // the likely next battle first: its loading screen then has the picture already
  if (!order.length) return;
  const alive = () => mine === turn && box.isConnected;
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  /** nobody looks at a hidden tab: nothing is fetched or changed there */
  const seen = async () => { while (document.hidden && alive()) await wait(1000); };
  void (async () => {
    for (let k = 0; alive(); k++) {
      const name = order[k % order.length]; await wait(STAY - AHEAD); await seen(); if (!alive()) return;
      const slide = document.createElement('div'); slide.className = 'pt-turn'; slide.style.setProperty('--at', `${AT[name] ?? 50}%`);
      slide.innerHTML = `<div class="pt-in">${picture(`battle-${name}`, 0, matchMedia(PHONE).matches ? '1280px' : COVER)}</div><i class="pt-mist mid"></i><i class="pt-mist front"></i>`; const img = slide.querySelector('img')!; img.decoding = 'async';
      box.append(slide); const ok = await Promise.all([img.decode().then(() => true, () => false), wait(AHEAD)]).then(([v]) => v); await seen(); if (!alive()) return;
      if (!ok) { slide.remove(); continue; }
      slide.classList.add('in'); await wait(FADE + 100); title.classList.add('away'); // what lies under a full picture is not drawn
      await wait(STAY); await seen(); if (!alive()) return;
      title.classList.remove('away'); slide.classList.remove('in'); await wait(FADE + 100); slide.remove();
    }
  })();
}
