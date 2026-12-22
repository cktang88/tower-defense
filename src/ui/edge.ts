// Arrows at the edge of the screen: one for each road whose enemies are all out of view, with how many they are and who
// most of them are. A click glides the camera there; it never moves by itself. Counted four times a second.
import { uiZoom } from './scale';
import type { Game } from '../game/game';
import type { World } from '../sim/world';
import { ENEMY_TYPES } from '../sim/enemies';
import { roadName } from '../sim/map';
import { foePic } from './art';

export interface Group { /** -1: flyers, who follow no road */ road: number; n: number; type: number; x: number; y: number; z: number }
export interface Box { l: number; t: number; r: number; b: number }

const CELL = 12;
/** below this the bar at the bottom covers them */
const LOW = -0.75;
/** the hosts nobody can see. `m`: view-projection matrix, column by column. x, y, z: the middle of the thickest knot */
export function unseen(w: World, m: ArrayLike<number>, roads: number): Group[] {
  const out: Group[] = [];
  for (let road = -1; road < roads; road++) {
    const kinds = new Map<number, number>(), knots = new Map<number, { n: number; x: number; y: number; z: number }>();
    let n = 0, seen = false;
    for (let i = 0; i < w.eCount && !seen; i++) {
      if (!w.eAlive[i] || (w.ePath[i] < 0 ? -1 : w.eRift[i]) !== road) continue;
      const x = w.eX[i], y = w.eY[i], z = w.eZ[i], q = m[3] * x + m[7] * y + m[11] * z + m[15];
      const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / q;
      if (q > 0 && Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < q * 0.97 && v < 0.95 && v > LOW) { seen = true; break; }
      n++; kinds.set(w.eType[i], (kinds.get(w.eType[i]) ?? 0) + 1);
      const k = Math.floor(x / CELL) * 1000 + Math.floor(z / CELL), c = knots.get(k) ?? { n: 0, x: 0, y: 0, z: 0 };
      c.n++; c.x += x; c.y += y; c.z += z; knots.set(k, c);
    }
    if (seen || !n) continue;
    const most = <T>(es: Iterable<[T, number]>) => [...es].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const c = most([...knots.values()].map((k): [typeof k, number] => [k, k.n]));
    out.push({ road, n, type: most(kinds), x: c.x / c.n, y: c.y / c.n, z: c.z / c.n });
  }
  return out;
}

/** where on the glass the arrow goes: the free place nearest to where the line from the middle leaves the screen */
export function place(g: { x: number; y: number; z: number }, m: ArrayLike<number>, W: number, H: number, half: { w: number; h: number }, taken: readonly Box[]): { x: number; y: number; turn: number } | null {
  let q = m[3] * g.x + m[7] * g.y + m[11] * g.z + m[15], sx = m[0] * g.x + m[4] * g.y + m[8] * g.z + m[12], sy = m[1] * g.x + m[5] * g.y + m[9] * g.z + m[13];
  q = Math.max(1e-3, Math.abs(q)); sx = (sx / q) * (W / 2); sy = (-sy / q) * (H / 2); // behind the camera the sides are already the right way round before the divide
  const L = Math.hypot(sx, sy) || 1, ux = sx / L, uy = sy / L, hw = W / 2 - half.w - 8, hh = H / 2 - half.h - 8;
  const reach = Math.min(hw / Math.max(1e-6, Math.abs(ux)), hh / Math.max(1e-6, Math.abs(uy)));
  const ex = W / 2 + ux * reach, ey = H / 2 + uy * reach;
  let best: { x: number; y: number } | null = null, bd = Infinity;
  const look = (x: number, y: number) => {
    const d = (x - ex) ** 2 + (y - ey) ** 2;
    if (d < bd && !taken.some((b) => x + half.w > b.l && x - half.w < b.r && y + half.h > b.t && y - half.h < b.b)) { bd = d; best = { x, y }; }
  };
  look(ex, ey);
  if (!best) for (let x = W / 2 - hw; x <= W / 2 + hw; x += 16) for (let y = H / 2 - hh; y <= H / 2 + hh; y += 16) look(x, y);
  const at = best as { x: number; y: number } | null;
  return at && { ...at, turn: Math.atan2(uy, ux) };
}

/** what the arrows stay clear of */
const PANELS = '#blueprints, #wavepanel, #towerpanel, #topbar, #help, #help .pace, #bossbar, #fit, #satchel, #say, #stack, #abilities > *, .insp-wrap.open';
export class EdgeArrows {
  readonly root = document.createElement('div');
  readonly groups: Group[] = [];
  private age = 1; private pool: HTMLButtonElement[] = []; private drawn: string[] = []; private last = '';
  private gone = new Map<number, number>();
  constructor(private ui: HTMLElement) { this.root.id = 'edges'; ui.appendChild(this.root); }

  frame(dt: number, on: boolean, g: Game, matrix: () => ArrayLike<number>): void {
    if ((this.age += dt) < 0.25) return;
    this.age = 0;
    const m = matrix(), z = uiZoom(g.meta.settings), all = on ? unseen(g.world, m, g.map.rifts) : [];
    // gone at once, back only after half a second: a straggler walking along the edge must not make it flicker
    for (const k of this.gone.keys()) if (!all.some((q) => q.road === k)) this.gone.delete(k);
    for (const q of all) this.gone.set(q.road, (this.gone.get(q.road) ?? 0) + 1);
    this.groups.length = 0;
    for (const q of all) if (this.gone.get(q.road)! > 2) this.groups.push(q);
    if (!this.groups.length) { if (this.last) { this.last = ''; for (const b of this.pool) b.classList.remove('on'); } return; }
    this.last = 'on';
    const taken: Box[] = [];
    for (const e of this.ui.querySelectorAll<HTMLElement>(PANELS)) { const r = e.getBoundingClientRect(); if (r.width && r.height) taken.push({ l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 }); }
    this.pool.forEach((b, i) => { if (i >= this.groups.length) b.classList.remove('on'); });
    this.groups.forEach((q, i) => {
      let b = this.pool[i];
      if (!b) { b = this.pool[i] = document.createElement('button'); b.className = 'edge'; b.dataset.act = 'edge'; b.dataset.tip = 'bar:edge'; this.root.appendChild(b); }
      const d = ENEMY_TYPES[q.type], at = place(q, m, innerWidth, innerHeight, { w: 48 * z, h: 34 * z }, taken);
      b.classList.toggle('on', !!at);
      if (!at) return;
      taken.push({ l: at.x - 50 * z, t: at.y - 36 * z, r: at.x + 50 * z, b: at.y + 36 * z });
      const road = g.map.paths[q.road], html = `<i class="to"></i>${foePic(d.kind)}<b>${q.n < 1000 ? q.n : `${(q.n / 1000).toFixed(q.n < 9950 ? 1 : 0)}k`}</b>`, key = `${q.road}|${html}`;
      if (this.drawn[i] !== key) {
        this.drawn[i] = key; b.innerHTML = html; b.dataset.arg = String(q.road);
        b.setAttribute('aria-label', `${q.n} enemies out of view${road ? ` on the ${roadName(road).toLowerCase()} road` : ' in the air'}. Look at them`);
        b.style.setProperty('--rc', q.road < 0 ? '#5f7f9c' : `var(--road-${q.road}, #a32a1a)`);
      }
      b.style.transform = `translate(${Math.round(at.x / z)}px, ${Math.round(at.y / z)}px)`;
      b.style.setProperty('--turn', `${at.turn.toFixed(2)}rad`);
    });
  }
  /** where a click on it leads */
  at(road: number): Group | undefined { return this.groups.find((q) => q.road === road); }
}
