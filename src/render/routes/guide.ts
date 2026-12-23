// The route guide: which way will they come? Between waves arrows flow along every road the next wave takes, from rift to
// gate, and flyers get their own winged arc overhead. It decides what is shown and when; plan.ts lays it out, mesh.ts draws.
//
//   calm       few, small, slow and faint until a road is pointed at: the guide is there to be looked up, not to be looked at
//   strength   shown while building, gone once the wave has started; P shows or hides it at any time
//   the link   the wave panel marks its road rows with data-road="<path>". Hovering such a row (or clicking it, which pins
//              it) brings out that road, and hovering a road on the map gives its row the class `road-lit`
import * as THREE from 'three/webgpu';
import { floorAt, pathSeg, roadName, type MapData } from '../../sim/map';
import type { WavePlan } from '../../sim/waves';
import type { BridgeSpan } from '../environment/layout';
import { jobs, PRI, type Task } from '../../perf/scheduler';
import { flightLines } from '../fx/flight';
import { GATE_AT } from '../environment/gates';
import { KIND, planJob, roadsAt, type RoutePlan, type Slot } from './plan';
import { glyphJob } from './glyphs';
import { RouteMesh, ROAD_COLOUR, FLYER_COLOUR } from './mesh';

/** strength of a road nobody points at: the most dangerous one, and the others */
const CALM_MAIN = 0.42, CALM = 0.32;
/** seconds an arrow takes for one step */
const BEAT = 3;
export type RouteSetting = 'build' | 'always' | 'off';
export interface GuideFrame {
  map: MapData; bridges: readonly BridgeSpan[]; plan: WavePlan; phase: string;
  setting: RouteSetting; /** the board is what the player looks at (no menu, Forge or draft over it) */ open: boolean;
  /** ground point under a free cursor, or null */ at: { x: number; y: number; z: number } | null;
  /** ways round a fork that are closed (World.shut) */ shut: Uint8Array;
  /** the gates can be swung now (Game.swingGates), at a price */ gate?: { cost: number; swung: boolean; swing: () => void } | null;
  camera: THREE.PerspectiveCamera; dt: number; /** interface size */ zoom: number;
}
/** `at`: the places it may stand (x, y, z each); it takes the first that is well in view and stays while that one is */
interface Label { el: HTMLElement; at: number[]; k: number; road: number }

/** winged signs along the arcs and their shadows underneath */
export function flightSlots(map: MapData, plan: Pick<WavePlan, 'lanes'>): Slot[] {
  const out: Slot[] = [], segs = flightLines(map, plan);
  segs.forEach((s, i) => {
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0) || 1, dx = (s.x1 - s.x0) / len, dz = (s.z1 - s.z0) / len, m = 1 << s.road;
    const a = 0.55 + 0.45 * s.I, first = segs[i - 1]?.road !== s.road, last = segs[i + 1]?.road !== s.road;
    const base = { ax: s.x0, az: s.z0, bx: s.x1, bz: s.z1, adx: dx, adz: dz, bdx: dx, bdz: dz, aa: first ? 0 : a, ba: last ? 0 : a, j: i, ma: m, mb: m, n: 0 };
    const g0 = floorAt(map, s.x0, s.z0), g1 = floorAt(map, s.x1, s.z1);
    if (Math.min(g0, g1) > -6) out.push({ ...base, kind: KIND.SHADOW, ay: g0, by: g1, size: 1.3 });
    out.push({ ...base, kind: KIND.WINGS, ay: s.y0, by: s.y1, size: 1.3 + 0.3 * s.I });
  });
  return out;
}

/** the roads a wave uses, most dangerous first */
export const roadOrder = (plan: Pick<WavePlan, 'lanes'>): number[] => plan.lanes.filter((l) => l.bodies > l.fliers).sort((a, b) => Number(b.main) - Number(a.main) || b.bodies - a.bodies || a.path - b.path).map((l) => l.path);

export class RouteGuide {
  private art: RouteMesh | null = null;
  private ready = false;
  private task: Task | null = null;
  private shownFor: WavePlan | null = null; private map: MapData | null = null;
  private laid: { key: string; map: MapData; plan: RoutePlan } | null = null;
  private main = -1; private used = 0; private shut = '';
  private labels: Label[] = [];
  private box = document.createElement('div');
  private flow = 0;
  private want: [number, number, number] = [1, 1, 1];
  /** P: turned over for the rest of this phase */
  private flipped = false; private phase = '';
  /** a road picked in the panel: by hovering, or pinned by a click */
  hoverRow = -1; pinned = -1;
  private litMask = 0; private lookAt = 0;
  /** signs on the map have been seen (for the one-time hint) */
  get visible(): boolean { return !!this.art?.mesh.visible; }
  get isOn(): boolean { return this.on; }
  private on = false;

  constructor(private scene: THREE.Object3D, private ui: HTMLElement, private warm: (m: THREE.Mesh) => Promise<void> | null) {
    this.box.id = 'routelabels'; ui.prepend(this.box); // under every panel
    const row = (e: Event): number => { const r = (e.target as HTMLElement).closest?.<HTMLElement>('[data-road]'); return r ? Number(r.dataset.road) : -1; };
    ui.addEventListener('mousemove', (e) => { this.hoverRow = row(e); });
    ui.addEventListener('mouseleave', () => { this.hoverRow = -1; });
    ui.addEventListener('click', (e) => { const r = row(e); if (r >= 0 && !(e.target as HTMLElement).closest('[data-act]')) this.pinned = this.pinned === r ? -1 : r; });
  }

  /** P */
  toggle(): void { this.flipped = !this.flipped; }

  private *build(o: GuideFrame): Generator<unknown, void, any> {
    if (!this.art) this.art = new RouteMesh(yield* glyphJob());
    if (!this.art.mesh.parent) { // not in the scene before its shader is there; a new wave plan may cut this short, so each build looks again
      yield this.warm(this.art.mesh) ?? undefined;
      this.scene.add(this.art.mesh);
    }
    const order = roadOrder(o.plan), key = `${order.join()}/${this.shut}`;
    if (this.laid?.map !== o.map || this.laid.key !== key) this.laid = { key, map: o.map, plan: yield* planJob(o.map, order, o.bridges, o.shut) };
    yield;
    const signs = this.laid.plan.slots, disc = (s: Slot) => s.kind === KIND.BADGE;
    this.art.set([...signs.filter((s) => !disc(s)), ...flightSlots(o.map, o.plan), ...signs.filter(disc)]); // numbers on top
    this.main = order[0] ?? -1;
    this.used = order.reduce((m, r) => m | (1 << r), 0) | o.plan.lanes.reduce((m, l) => m | (l.fliers ? 1 << l.path : 0), 0);
    o.map.paths.slice(0, o.map.rifts).forEach((p, i) => {
      const c = ROAD_COLOUR[roadName(p)];
      this.art!.colours[i]?.value.setHex(c);
      this.ui.style.setProperty(`--road-${i}`, `#${c.toString(16)}`); // for the wave panel's rows
    });
    this.label(o);
    this.ready = true;
  }

  /** how the horde divides at a fork, said on each way out of it: every strand of The Braid splits at the same place, so once is enough */
  private shares(o: GuideFrame, add: (cls: string, text: string, colour: number, at: number[], road: number) => void): void {
    const f = o.map.forks[0]; if (!f) return;
    const open = f.routes.filter((k) => !o.shut[k]).length;
    for (const k of f.routes) {
      const p = o.map.paths[k], s = f.s + (o.map.gates ? GATE_AT : 26), seg = pathSeg(p, s), up = o.map.gates ? 5.4 : 3; // on the gate itself, where there is one
      if (o.map.gates && o.gate && o.shut[k] && open > 0) { add('rl-fork rl-gate', o.gate.swung ? 'Shut. Swing back' : `Shut. Open for ${o.gate.cost} gold`, 0xffffff, [p.pts[seg * 2], p.y[seg] + up, p.pts[seg * 2 + 1]], f.road); this.labels[this.labels.length - 1].el.onclick = o.gate.swing; continue; }
      add('rl-fork', open === 0 ? 'Blocked: they break through' : o.shut[k] ? (o.map.gates ? 'Shut: nobody comes' : 'Blocked: nobody comes') : open === 1 ? 'All go this way' : 'Half go this way', 0xffffff, [p.pts[seg * 2], p.y[seg] + up, p.pts[seg * 2 + 1]], f.road);
    }
  }

  /** a name at each rift, and how many fly on each arc */
  private label(o: GuideFrame): void {
    this.box.replaceChildren(); this.labels = [];
    const add = (cls: string, text: string, colour: number, at: number[], road: number): void => {
      const el = document.createElement('div');
      el.className = cls; el.textContent = text; el.style.setProperty('--road', `#${colour.toString(16).padStart(6, '0')}`);
      this.box.appendChild(el); this.labels.push({ el, at, k: 0, road });
    };
    for (const s of this.laid!.plan.slots) if (s.kind === KIND.RIFT) { const r = Math.log2(s.ma), n = roadName(o.map.paths[r]); add('rl-road', `${n} road`, ROAD_COLOUR[n], [s.ax, s.ay + 2.6, s.az], r); }
    this.shares(o, add);
    const segs = flightLines(o.map, o.plan);
    for (const l of o.plan.lanes) {
      const mine = segs.filter((s) => s.road === l.path); if (!mine.length) continue;
      add('rl-air', `Flyers: ${l.fliers.toLocaleString()}`, FLYER_COLOUR, mine.slice(2, -2).flatMap((s) => [s.x0, s.y0 + 2.2, s.z0]), l.path);
    }
  }

  frame(o: GuideFrame): void {
    if (o.phase !== this.phase) { this.phase = o.phase; this.flipped = false; this.pinned = -1; }
    const base = o.setting === 'always' || (o.setting === 'build' && o.phase === 'build');
    const on = this.on = o.open && (o.phase === 'build' || o.phase === 'wave') && base !== this.flipped;
    const shut = o.map.forks.length ? o.shut.join('') + (o.gate ? o.gate.cost + (o.gate.swung ? 'b' : 'a') : '') : '';
    if (on && (this.shownFor !== o.plan || this.map !== o.map || this.shut !== shut)) {
      this.shownFor = o.plan; this.shut = shut;
      if (this.map !== o.map) { this.map = o.map; this.ready = false; if (this.art) this.art.show.value = 0; }
      this.task?.cancel();
      this.task = jobs.add('enemy routes', () => this.build(o), { priority: PRI.soon });
    }
    const art = this.art;
    if (!art) return;
    const goal = on && this.ready ? (o.phase === 'wave' ? 0.7 : 1) : 0, s = art.show.value;
    art.show.value = Math.abs(goal - s) < 0.01 ? goal : s + (goal - s) * (1 - Math.exp(-o.dt * 5));
    const seen = art.show.value > 0;
    if (art.mesh.visible !== seen) { art.mesh.visible = seen; this.box.classList.toggle('on', seen); if (!seen) this.light(0); }
    if (!seen) return;

    this.flow = (this.flow + o.dt / BEAT) % 12;
    art.phase.value = this.flow;
    const cam = o.camera, g = art.gain.value;
    g.w = (2 * Math.tan((cam.fov * Math.PI) / 360)) / innerHeight;
    // one road picked out: from the panel first, else the one under the cursor (looked up ten times a second)
    const pick = this.hoverRow >= 0 ? 1 << this.hoverRow : this.pinned >= 0 ? 1 << this.pinned : 0;
    this.lookAt -= o.dt;
    if (this.lookAt <= 0) { this.lookAt = 0.1; this.light(o.at && this.laid ? roadsAt(this.laid.plan, o.at.x, o.at.z, undefined, o.at.y) : 0); }
    const mask = (pick || this.litMask) & this.used, some = mask !== 0;
    for (let r = 0; r < 3; r++) this.want[r] = some ? (mask & (1 << r) ? 1 : 0.14) : r === this.main ? CALM_MAIN : CALM;
    const e = 1 - Math.exp(-o.dt * 12);
    g.x += (this.want[0] - g.x) * e; g.y += (this.want[1] - g.y) * e; g.z += (this.want[2] - g.z) * e;
    this.place(cam, g, art.show.value, o.zoom);
  }

  private rowsLit = -1;
  /** mark the rows of the roads under the cursor; the panel may have been redrawn since */
  private light(mask: number): void {
    this.litMask = mask;
    const m = mask === this.used ? 0 : mask;
    if (!m && !this.rowsLit) return;
    this.rowsLit = m;
    this.ui.querySelectorAll<HTMLElement>('[data-road]').forEach((r) => r.classList.toggle('road-lit', !!(m & (1 << Number(r.dataset.road)))));
  }

  /** is a label's k-th place in the clear middle of the view? leaves it projected in `v` */
  private spot(l: Label, k: number, cam: THREE.PerspectiveCamera): boolean {
    this.v.set(l.at[k * 3], l.at[k * 3 + 1], l.at[k * 3 + 2]).project(cam);
    return this.v.z < 1 && Math.abs(this.v.x) < 0.62 && this.v.y < 0.7 && this.v.y > -0.6;
  }
  private v = new THREE.Vector3(); private seenFrom = 0;
  private place(cam: THREE.PerspectiveCamera, g: THREE.Vector4, show: number, zoom: number): void {
    const w = innerWidth, h = innerHeight;
    const e = cam.matrixWorld.elements, at = e[12] + e[13] * 1.7 + e[14] * 2.3 + e[8] * 911 + e[0] * 577 + w * 3 + h * 7 + zoom * 97;
    const moved = Math.abs(at - this.seenFrom) > 1e-3; if (moved) this.seenFrom = at;
    for (const l of this.labels) {
      const a = (l.road === 0 ? g.x : l.road === 1 ? g.y : g.z) > 0.2 ? show : show * 0.3, o = a.toFixed(2);
      if (l.el.style.opacity !== o) l.el.style.opacity = o;
      if (!moved && l.el.style.transform) continue;
      let off = !this.spot(l, l.k, cam);
      for (let k = 0, n = l.at.length / 3; off && k < n; k++) { const q = (k + (n >> 2)) % n; if (this.spot(l, q, cam)) { l.k = q; off = false; } }
      if (off && l.at.length === 3) off = this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05;
      l.el.style.transform = off ? 'translate(-999px,-999px)' : `translate(${((this.v.x + 1) / 2 * w / zoom).toFixed(1)}px,${((1 - this.v.y) / 2 * h / zoom).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
}
