// Floating combat text on a single 2D canvas overlay (one fillText per visible number, no DOM churn).
// Pooled entries; new numbers merge into a young number of the same element/crit nearby, so hundreds of hits
// per second stay readable. Crits: 1.6x, gold stroke, punch-in pop (art-bible §9).
import * as THREE from 'three/webgpu';
import type { ElementId } from '../../sim/components';
import { LOOK } from './palette';

interface Num {
  active: boolean; x: number; y: number; z: number; amount: number; crit: boolean; css: string; gold: boolean;
  age: number; life: number; pop: number; dx: number; text: string; lastAmount: number;
}

/** screen px at the top kept free of numbers (boss bar, wave header) */
const BAR_BAND = 150;

const FONT = "'Alegreya Sans SC', 'Alegreya Sans', 'Trebuchet MS', system-ui, sans-serif";

function fmt(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e4) return Math.round(n / 1e3) + 'k';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.max(1, Math.round(n)));
}

export class DamageNumbers {
  readonly canvas: HTMLCanvasElement;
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
    this.ctx = this.canvas.getContext('2d')!;
    for (let i = 0; i < capacity; i++) {
      this.pool.push({ active: false, x: 0, y: 0, z: 0, amount: 0, crit: false, css: '#fff', gold: false, age: 0, life: 1, pop: 0, dx: 0, text: '', lastAmount: -1 });
    }
  }

  /** many enemies alive: only crits, gold and the top ~10% of hits get a number */
  crowded = false;
  /** hard cap on numbers visible at once */
  static readonly MAX_VISIBLE = 24;
  private q90 = 10; // running 90th-percentile estimate of hit size

  spawn(x: number, y: number, z: number, amount: number, crit: boolean, element: ElementId | null, gold = false) {
    const css = gold ? '#FFC93C' : element ? LOOK[element].css : '#E8E0D0';
    // running p90 of hit sizes (stochastic quantile estimate, multiplicative so it tracks any scale)
    if (!gold) this.q90 *= amount > this.q90 ? 1 + 0.9 * 0.04 : 1 - 0.1 * 0.04;
    // merge per enemy: any young number (<0.3 s) at the same spot absorbs the hit, crit upgrades it
    let best: Num | null = null, bestD = (crit ? 2.2 : 1.6) ** 2;
    let free: Num | null = null, weakest: Num | null = null, activeN = 0;
    for (const n of this.pool) {
      if (!n.active) { if (!free) free = n; continue; }
      activeN++;
      if (!n.crit && !n.gold && (!weakest || n.amount < weakest.amount || (n.amount === weakest.amount && n.age > weakest.age))) weakest = n;
      if (n.gold !== gold || n.age > 0.3) continue;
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
    if (this.crowded && !crit && !gold && amount < this.q90) return;
    if (!crit && !gold && activeN >= cap * 0.75 && amount < this.q90) return;
    let n = free;
    if (activeN >= cap) {
      // full: replace the smallest plain number, only if this one matters more
      if (!weakest || (!crit && !gold && amount <= weakest.amount)) return;
      n = weakest;
    }
    if (!n) return;
    n.active = true; n.x = x; n.y = y; n.z = z; n.amount = amount; n.crit = crit; n.css = css; n.gold = gold;
    n.age = 0; n.life = crit ? 1.15 : gold ? 1.1 : 0.85; n.pop = 1; n.dx = (Math.random() - 0.5) * 2; n.lastAmount = -1;
  }

  frame(dt: number, camera: THREE.PerspectiveCamera) {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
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
    // draw normal first, crits on top
    for (let pass = 0; pass < 2; pass++) {
      for (const n of this.pool) {
        if (!n.active) continue;
        if (pass === 0) { n.age += dt; n.pop = Math.max(0, n.pop - dt * 6); if (n.age >= n.life) { n.active = false; continue; } }
        if ((pass === 1) !== (n.crit || n.gold)) continue;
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
        const size = (n.crit ? 19 : n.gold ? 15 : 13) * mag * punch * zoomK;
        // keep the boss-bar band at the top of the screen clear
        if (sy < BAR_BAND - 30) continue;
        const band = Math.min(1, (sy - (BAR_BAND - 30)) / 30);
        const alpha = (f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3) * band;
        ctx.globalAlpha = alpha;
        ctx.font = `${n.crit ? 900 : 800} ${size.toFixed(1)}px ${FONT}`;
        const text = n.crit ? n.text + '!' : n.text;
        ctx.lineWidth = n.crit ? 5 : 3.2;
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
