// The big paintings (tools/keyart): title, campaign map, victory, defeat. The browser takes the width it needs: 1920 at least on
// a desktop, 2560 and 3840 where the screen has the pixels, 1280 on a phone. The title comes in layers that live: mist, embers,
// firelight and a hint of depth when the mouse moves. All of it is transforms and opacity, and one small canvas for the embers.
import './painting.css';
import { ASSET_ROOT } from './assets';
import { PAINTINGS } from './paintings';
import { widthsFor } from '../load/pictures';

export type PaintingName = keyof typeof PAINTINGS;
const src = (n: string, i: number, w: number, t = 'avif') => `${ASSET_ROOT}assets/ui/key/${n}-${i}-${w}.${t}`;
/** as wide as the picture is drawn when it covers the window */
export const COVER = 'max(100vw, 177.7vh)';

/** what loads first is never wider than 1920; the sharper file takes its place once it is decoded (sharpen) */
const FIRST = `(min-resolution: 1.9dppx) 960px, (min-resolution: 1.2dppx) 1280px, min(${COVER}, 1920px)`;

/** gets the 1280 files and nothing else */
export const PHONE = '(max-width: 900px), (max-height: 480px)';

const files = (n: string, i: number, ws: readonly number[]) => widthsFor(ws).map((w) => `${src(n, i, w)} ${w}w`).join(', ');

/** `at`: the share of the width that stays in view when the window is narrower than the picture; `light`: the 1280 files first, whatever the screen (sharpen brings the others) */
export function painting(name: PaintingName, at = 50, between: (layer: number) => string = () => '', light = false): string {
  const p = PAINTINGS[name];
  return `<div class="pt pt-${name}" aria-hidden="true" style="--at:${at}%"><div class="pt-in">${p.layers.map(([top, h, move], i) => `<picture class="pt-l" style="top:${top}%;height:${h}%;--move:${move}">
      <source type="image/avif" media="${PHONE}" srcset="${src(name, i, 1280)}">
      <source type="image/avif" data-set="${files(name, i, p.widths)}" ${light ? `srcset="${src(name, i, 1280)}"` : `srcset="${files(name, i, p.widths)}" sizes="${FIRST}"`}>
      <img src="${src(name, i, 1920, 'webp')}" alt="" decoding="async" draggable="false"></picture>${between(i)}`).join('')}</div></div>`;
}

/** one layer of a painting on its own, for a page that moves it itself */
export const picture = (name: PaintingName | string, i = 0, sizes = COVER): string => { const p = (PAINTINGS as Record<string, { widths: readonly number[] }>)[name]; return `<picture><source type="image/avif" media="${PHONE}" srcset="${src(name, i, 1280)}"><source type="image/avif" srcset="${files(name, i, p.widths)}" sizes="${sizes}"><img src="${src(name, i, 1920, 'webp')}" alt="" draggable="false"></picture>`; };

/** the title: mist drifts between the ridges, the fires flicker, sparks rise */
export const titlePainting = (): string => painting('title', 72, (i) => (i === 0 ? '<i class="pt-mist far"></i>' : i === 1 ? '<i class="pt-fire maw"></i><i class="pt-mist mid"></i>' : i === 2 ? '<i class="pt-fire blast"></i><i class="pt-mist low"></i>' : '<i class="pt-fire beam"></i><i class="pt-fire ice"></i><i class="pt-fire torch a"></i><i class="pt-fire torch b"></i><i class="pt-mist front"></i>'), true) + '<div class="pt pt-turns" aria-hidden="true"></div><canvas class="pt-embers" aria-hidden="true"></canvas>';

/** the map's mist lies over every place that is still closed and opens along the road: a small mask, drawn once per map */
export function mistMask(stops: [number, number, boolean][]): string {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas'), W = (c.width = 192), H = (c.height = 108), g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out';
  const clear = (x: number, y: number, r: number, k: number) => { const px = (x / 100) * W, py = (y / 100) * H, s = g.createRadialGradient(px, py, 0, px, py, r); s.addColorStop(0, `rgba(0,0,0,${k})`); s.addColorStop(0.45, `rgba(0,0,0,${k * 0.8})`); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(px - r, py - r, 2 * r, 2 * r); };
  stops.forEach(([x, y, open], i) => {
    if (!open) return;
    for (let k = 0; k < 7; k++) clear(x + Math.cos(k * 2.4 + i) * k * 0.95, y + Math.sin(k * 2.4 + i) * k * 1.35, 15 + ((k * 7 + i * 3) % 6), 0.62); // a ragged clearing, not a disc
    const n = stops[i - 1]; if (n?.[2]) for (let k = 1; k < 6; k++) clear(n[0] + ((x - n[0]) * k) / 6, n[1] + ((y - n[1]) * k) / 6, 12 + ((k * 5 + i) % 5), 0.6);
  });
  return c.toDataURL();
}

const still = typeof matchMedia === 'undefined' ? { matches: true } : matchMedia('(prefers-reduced-motion: reduce)');
let running: HTMLElement | null = null;
/** the sharp files, one layer after another, once the loading screen is away: they never compete with the game's own files */
async function sharpen(root: HTMLElement): Promise<void> {
  if (matchMedia(PHONE).matches) return;
  const all = [...root.querySelectorAll<HTMLSourceElement>('.pt source[data-set]')]; for (const s of all) { s.dataset.next = s.dataset.set; delete s.dataset.set; }
  while (all.length && all[0].isConnected && document.querySelector('#loading:not(.gone)')) await new Promise((r) => setTimeout(r, 250));
  for (const s of all) {
    if (!s.isConnected) return;
    const i = new Image(); i.fetchPriority = 'low'; i.sizes = COVER; i.srcset = s.dataset.next!;
    if (await i.decode().then(() => true, () => false)) { s.sizes = COVER; s.srcset = s.dataset.next!; } // no AVIF, or offline: what is there stays
  }
}

/** starts the parts that need a script once `root` shows a title, stops by itself when that is gone */
export function livePainting(root: HTMLElement): void {
  void sharpen(root);
  const c = root.querySelector<HTMLCanvasElement>('.pt-embers'), pt = root.querySelector<HTMLElement>('.pt-title');
  if (!c || !pt || running === pt || still.matches) return;
  running = pt;
  const g = c.getContext('2d')!, N = 76, NEAR = 12, s = new Float32Array(N * 5), W = 640, H = 360; c.width = W; c.height = H;
  const born = (k: number, anywhere: boolean) => { const o = k * 5; s[o] = 0.34 + Math.random() * 0.7; s[o + 1] = anywhere ? Math.random() : 1.02; s[o + 2] = 0.03 + Math.random() * 0.07; s[o + 3] = Math.random() * 6.28; s[o + 4] = k < NEAR ? 2 + Math.random() * 2.4 : 0.4 + Math.random() ** 3 * 1.5; if (k < NEAR) s[o + 2] *= 2.2; }; // a few near ones, large and quick
  for (let k = 0; k < N; k++) born(k, true);
  let mx = 0, my = 0, x = 0, y = 0, last = 0;
  const move = (e: PointerEvent) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; };
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', move, { passive: true });
  const frame = (t: number) => {
    if (!pt.isConnected) { removeEventListener('pointermove', move); if (running === pt) running = null; return; }
    requestAnimationFrame(frame); // the browser stops calling while the tab is hidden
    const dt = Math.min(0.05, (t - last) / 1000); if (dt < 0.03) return; last = t; // 30 a second is plenty for drifting sparks
    if (Math.abs(mx - x) + Math.abs(my - y) > 0.002) { x += (mx - x) * 0.09; y += (my - y) * 0.09; pt.style.setProperty('--mx', x.toFixed(4)); pt.style.setProperty('--my', y.toFixed(4)); }
    g.clearRect(0, 0, W, H);
    for (let k = 0; k < N; k++) {
      const o = k * 5; s[o + 1] -= s[o + 2] * dt; s[o + 3] += dt * 1.7; if (s[o + 1] < 0.05) born(k, false);
      const h = s[o + 1], px = (s[o] + Math.sin(s[o + 3]) * 0.006 - (1 - h) * 0.07) * W, r = s[o + 4];
      g.globalAlpha = Math.min(1, (h - 0.05) * 2.4) * (0.55 + 0.45 * Math.sin(s[o + 3] * 3.1)); g.fillStyle = r > 1.2 ? '#ffd08a' : '#ff9a3c'; if (k < NEAR) { g.globalAlpha *= 0.5; g.beginPath(); g.arc(px, h * H, r * 0.6, 0, 7); g.fill(); } else g.fillRect(px, h * H, r, r * 1.5);
    }
  };
  requestAnimationFrame(frame);
}
