// Floating combat text on a single 2D canvas overlay (one fillText per visible number, no DOM churn).
// A few enemies: one number each, hits close in time add up, crits are bigger with a gold stroke (art-bible §9).
// A crowd: one sum for each group of enemies. It counts up where they stand, then rises and fades; a few at a time, larger.
import * as THREE from 'three/webgpu';
import type { ElementId } from '../../sim/components';
import { LOOK } from './palette';

interface Num {
  active: boolean; x: number; y: number; z: number; amount: number; crit: boolean; css: string; gold: boolean;
  age: number; life: number; pop: number; dx: number; /** counts a group's damage: for how much longer, and its biggest single hit */ sum: boolean; counting: number; top: number; text: string; lastAmount: number;
}

/** screen px at the top kept free of numbers (boss bar, wave header) */
const BAR_BAND = 150;

const FONT = "'Alegreya Sans', 'Alegreya Sans', 'Trebuchet MS', system-ui, sans-serif";

/** the element's colour, two thirds of the way to white: orange on flames cannot be read */
const pale = (hex: string) => `#${[1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16); return Math.round(v + (255 - v) * 0.65).toString(16).padStart(2, '0'); }).join('')}`;

function fmt(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'k';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.max(1, Math.round(n)));
}

export class DamageNumbers {
  readonly canvas: HTMLCanvasElement;
  /** its size on the page, 0: to be read again */
  private wide = 0; private high = 0;
  private ctx: CanvasRenderingContext2D;
  private pool: Num[] = [];
  private v = new THREE.Vector3();
  cap = 220;
  private dpr = 1;

  constructor(container: HTMLElement, capacity = 320) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '5' });
    const cs = getComputedStyle(container);
    if (cs.position === 'static') container.style.position = 'relative';
    container.appendChild(this.canvas);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { this.wide = 0; }).observe(this.canvas); // reading the size in every frame makes the browser lay out the page first
    this.ctx = this.canvas.getContext('2d')!;
    for (let i = 0; i < capacity; i++) {
      this.pool.push({ active: false, x: 0, y: 0, z: 0, amount: 0, crit: false, css: '#fff', gold: false, age: 0, life: 1, pop: 0, dx: 0, sum: false, counting: 0, top: 0, text: '', lastAmount: -1 });
    }
  }

  /** many enemies alive: sums for whole groups */
  crowded = false;
  /** how wide a group is, in metres: about a tenth of the screen, whatever the zoom */
  private reach = 9;
  /** hard cap on numbers visible at once */
  static readonly MAX_VISIBLE = 14;
  /** and sums over a crowd */
  static readonly MAX_SUMS = 8;
  /** a sum counts for this long, then goes, and the next hit starts a new one */
  static readonly COUNT = 1;
  private q90 = 10; // running 90th-percentile estimate of hit size

  spawn(x: number, y: number, z: number, amount: number, crit: boolean, element: ElementId | null, gold = false, dull = false, own = false) {
    const css = gold ? '#FFC93C' : dull ? '#A3A6AB' : element ? pale(LOOK[element].css) : '#E8E0D0';
    // running p90 of hit sizes (stochastic quantile estimate, multiplicative so it tracks any scale)
    if (!gold) this.q90 *= amount > this.q90 ? 1 + 0.9 * 0.04 : 1 - 0.1 * 0.04;
    if (this.crowded && !gold && !own) return this.add(x, y, z, amount, css);
    // merge per enemy: any young number (<0.3 s) at the same spot absorbs the hit, crit upgrades it
    let best: Num | null = null, bestD = (crit ? 2.2 : 1.6) ** 2;
    let free: Num | null = null, weakest: Num | null = null, activeN = 0;
    for (const n of this.pool) {
      if (!n.active) { if (!free) free = n; continue; }
      activeN++;
      if (!n.crit && !n.gold && (!weakest || n.amount < weakest.amount || (n.amount === weakest.amount && n.age > weakest.age))) weakest = n;
      if (n.gold !== gold || n.sum || n.age > 0.3) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2 + (n.y - y) ** 2 * 0.3;
      if (d < bestD) { bestD = d; best = n; }
    }
    if (best) {
      best.amount += amount; best.pop = 1; best.age = Math.min(best.age, 0.12);
      if (crit && !best.crit) { best.crit = true; best.life = 1.15; }
      if (!best.gold && !best.crit) best.css = css;
      return;
    }
    const cap = Math.min(DamageNumbers.MAX_VISIBLE, this.cap);
    if (!crit && !gold && activeN >= cap * 0.75 && amount < this.q90) return;
    let n = free;
    if (activeN >= cap) {
      // full: replace the smallest plain number, only if this one matters more
      if (!weakest || (!crit && !gold && amount <= weakest.amount)) return;
      n = weakest;
    }
    if (!n) return;
    n.active = true; n.x = x; n.y = y; n.z = z; n.amount = amount; n.crit = crit; n.css = css; n.gold = gold; n.sum = false;
    n.age = 0; n.life = crit ? 1.15 : gold ? 1.1 : 0.85; n.pop = 1; n.dx = (Math.random() - 0.5) * 2; n.lastAmount = -1;
  }

  private add(x: number, y: number, z: number, amount: number, css: string) {
    let near: Num | null = null, bd = this.reach ** 2, free: Num | null = null, least: Num | null = null, n = 0;
    for (const q of this.pool) {
      if (!q.active) { free ??= q; continue; }
      if (!q.sum) continue;
      n++; if (!least || q.amount < least.amount) least = q;
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (q.counting > 0 && d < bd) { bd = d; near = q; }
    }
    if (near) { // it stands over the middle of what it counts, and takes the colour of its biggest share
      const k = amount / (near.amount + amount) * 0.5;
      near.x += (x - near.x) * k; near.z += (z - near.z) * k; near.y = Math.max(near.y, y);
      near.amount += amount; if (amount > near.top) { near.top = amount; near.css = css; }
      near.pop = Math.max(near.pop, 0.35); near.age = 0;
      return;
    }
    if (n >= DamageNumbers.MAX_SUMS) { if (least!.amount >= amount) return; free = least; }
    if (!free) return;
    Object.assign(free, { active: true, sum: true, counting: DamageNumbers.COUNT, top: amount, x, y, z, amount, crit: false, gold: false, css, age: 0, life: 0.7, pop: 0.6, dx: 0, lastAmount: -1 });
  }

  frame(dt: number, camera: THREE.PerspectiveCamera) {
    this.reach = Math.max(4, Math.min(20, camera.position.y * 0.16));
    const c = this.canvas;
    if (!this.wide) { this.wide = c.clientWidth; this.high = c.clientHeight; }
    const w = this.wide, h = this.high;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr) || dpr !== this.dpr) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); this.dpr = dpr;
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // scale text with camera distance a little so zoomed-out battles do not drown in numbers
    const camY = camera.position.y;
    const zoomK = Math.max(0.75, Math.min(1.25, 70 / Math.max(20, camY)));
    // what is small beside the biggest sum is not worth reading
    let least = 0; for (const n of this.pool) if (n.active && n.sum) least = Math.max(least, n.amount * 0.08);
    // draw normal first, crits on top
    for (let pass = 0; pass < 2; pass++) {
      for (const n of this.pool) {
        if (!n.active) continue;
        if (pass === 0) { if (n.sum && n.counting > 0) { n.counting -= dt; n.age = 0; } else n.age += dt; n.pop = Math.max(0, n.pop - dt * 6); if (n.age >= n.life) { n.active = false; continue; } }
        if ((pass === 1) !== (n.crit || n.gold) || (n.sum && n.amount < least)) continue;
        const f = n.age / n.life;
        // pop-up arc: fast rise, ease, slight sideways drift
        const rise = (1 - Math.pow(1 - Math.min(1, f * 1.6), 3)) * (n.crit ? 2.4 : 1.6);
        this.v.set(n.x + n.dx * f * 0.6, n.y + 1.2 + rise, n.z).project(camera);
        if (this.v.z > 1 || this.v.z < -1) continue;
        const sx = (this.v.x * 0.5 + 0.5) * w, sy = (-this.v.y * 0.5 + 0.5) * h;
        if (sx < -50 || sx > w + 50 || sy < -50 || sy > h + 50) continue;
        if (n.lastAmount !== n.amount) { n.text = (n.gold ? '+' : '') + fmt(n.amount); n.lastAmount = n.amount; }
        const mag = Math.min(1.7, 0.85 + Math.log10(1 + n.amount) * 0.17);
        const punch = n.crit ? 1 + n.pop * 0.7 : 1 + n.pop * 0.25;
        const size = (n.crit ? 19 : n.sum ? 20 : n.gold ? 16 : 15) * mag * punch * zoomK;
        // keep the boss-bar band at the top of the screen clear
        if (sy < BAR_BAND - 30) continue;
        const band = Math.min(1, (sy - (BAR_BAND - 30)) / 30);
        const alpha = (f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3) * band;
        ctx.globalAlpha = alpha;
        ctx.font = `${n.crit ? 900 : 800} ${Math.round(size * 2) / 2}px ${FONT}`; // whole halves: the browser reads every new font text anew
        const text = n.crit ? n.text + '!' : n.text;
        ctx.lineWidth = n.crit || n.sum ? 5 : 3.2;
        ctx.strokeStyle = n.crit ? 'rgba(60,24,0,0.95)' : 'rgba(8,6,10,0.9)';
        ctx.strokeText(text, sx, sy);
        if (n.crit) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#FFC93C';
          ctx.strokeText(text, sx, sy);
          ctx.fillStyle = n.pop > 0.5 ? '#FFFFFF' : '#FFE9A8';
        } else {
          ctx.fillStyle = n.css;
        }
        ctx.fillText(text, sx, sy);
      }
    }
    ctx.globalAlpha = 1;
  }

  dispose() { this.canvas.remove(); }
}
