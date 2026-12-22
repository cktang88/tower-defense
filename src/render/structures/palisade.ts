// The barricade across a road: sharpened trunks set in a bank of earth, lashed and strapped to rails, propped from
// behind, with a row of stakes towards the foe. One merged geometry per damage stage, drawn with the shared structure
// material, so a barricade is one draw whatever its state. +z is the side the foes come from; 10 m wide, ground at y = 0.
import * as THREE from 'three/webgpu';
import { runNow } from '../../perf/scheduler';
import { GeoBuilder, T, box, chamferBox, cyl, darken, rng, sphere, type Paint } from './geo';

/** 0 whole, 4 nearly down */
export const STAGES = 5;
export const VARIANTS = 3;
/** the stage shown at a share of full health */
export const stageAt = (f: number): number => (f > 0.86 ? 0 : f > 0.62 ? 1 : f > 0.38 ? 2 : f > 0.16 ? 3 : 4);

const BARK = [0x6e5842, 0x7f664a, 0x5e4a37, 0x8a7454], HEART = [0xc2a87c, 0xa88e66, 0xb59a6e], ROPE = 0xa8946a, IRON = 0x5a5c62, EARTH = 0x5a5148;
const lin = (h: number): THREE.Color => new THREE.Color(h);
const WALL = 18, HALF = 4.95;

/** Tapered trunk along +y with furrowed bark, a slight bow, pale places where the bark is off, and an axe-cut point (or a
 *  torn top). Smooth normals along the bark, hard ones at the cut. */
function trunk(o: { h: number; r: number; seed: number; sides: number; rings: number; tip: number; torn?: boolean; /** sawn end closed (logs that lie about) */ butt?: boolean; /** point hardened in the fire */ burnt?: boolean; bark: number; heart: number }): THREE.BufferGeometry {
  const R = rng(o.seed), pos: number[] = [], nor: number[] = [], col: number[] = [];
  const bark = lin(o.bark), heart = lin(o.heart), n = o.sides, bow = (R() - 0.5) * 0.14, bow2 = (R() - 0.5) * 0.1, ph = R() * 6;
  const body = o.h - o.tip, furrow = Array.from({ length: n }, (_, i) => 1 + (i % 2 ? -0.07 : 0.03) + (R() - 0.5) * 0.09);
  const knot = R() * 6.28, ky = body * (0.35 + R() * 0.4);
  const axis = (y: number): [number, number] => [Math.sin((y / o.h) * 3.1) * bow, Math.sin((y / o.h) * 3.1 + 0.6) * bow2];
  const P = (i: number, y: number, k = 1): THREE.Vector3 => {
    const a = (i / n) * Math.PI * 2, t = y / o.h, [ax, az] = axis(y);
    const swell = 0.05 * Math.sin(y * 2.3 + ph) + 0.16 * Math.exp(-((y - ky) ** 2) / 0.03) * Math.max(0, Math.cos(a - knot));
    const r = o.r * (1.1 - 0.24 * t + swell) * furrow[i % n] * k;
    return new THREE.Vector3(Math.cos(a) * r + ax, y, Math.sin(a) * r + az);
  };
  const v = (p: THREE.Vector3, q: THREE.Vector3, c: THREE.Color, k: number): void => { pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); col.push(c.r * k, c.g * k, c.b * k); };
  const N = (i: number, y: number): THREE.Vector3 => { const du = P((i + 1) % n, y).sub(P((i + n - 1) % n, y)), dy = P(i, Math.min(body, y + 0.2)).sub(P(i, Math.max(0, y - 0.2))); return dy.cross(du).normalize(); };
  // where an axe has taken the bark off: one or two long pale strips
  const bald = [R() * n, R() * n], span = [body * R() * 0.5, body * (0.35 + R() * 0.45)];
  // an axe-cut point: each stroke bites to its own depth, lowest in its middle, so the bark ends in scallops, not in a ring
  const cuts = 4 + Math.floor(R() * 2), rot = R() * 6, deep = Array.from({ length: cuts }, () => 0.25 + R() * 0.75);
  const stroke = (i: number): number => ((((i % n) + rot) % n) / n) * cuts;
  const low = Array.from({ length: n }, (_, i) => { const q = stroke(i), u = Math.abs((q % 1) - 0.5) * 2; return o.torn ? body : Math.max(body * 0.5, body - o.tip * deep[Math.floor(q) % cuts] * (1 - u * u)); });
  for (let j = 0; j < o.rings; j++) {
    const top = j === o.rings - 1, y0 = (body * 0.92 * j) / o.rings;
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n, y1 = top ? low[i] : (body * 0.92 * (j + 1)) / o.rings, y2 = top ? low[i1] : y1, a = P(i, Math.min(y0, y1)), b = P(i1, Math.min(y0, y2)), c = P(i1, y2), d = P(i, y1);
      const off = bald.some((q, m) => Math.abs(((i - q + n * 1.5) % n) - n / 2) < 0.8 && y1 > span[m] && y1 < span[m] + body * 0.42);
      const cc = off ? heart : bark, k = (off ? 0.62 : 1) * (0.82 + R() * 0.36);
      const g0 = (q: number): number => k * (q % 2 ? 0.72 : 1.12); // furrows darker than the ridges between them
      v(a, N(i, y0), cc, g0(i)); v(d, N(i, y1), cc, g0(i)); v(c, N(i1, y1), cc, g0(i1));
      v(a, N(i, y0), cc, g0(i)); v(c, N(i1, y1), cc, g0(i1)); v(b, N(i1, y0), cc, g0(i1));
    }
  }
  const flat = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, k: number, heart = lin(o.heart)): void => { const q = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); v(a, q, heart, k); v(b, q, heart, k); v(c, q, heart, k); };
  const [tx, tz] = axis(body);
  if (o.butt) for (let i = 0; i < n; i++) flat(P((i + 1) % n, 0).setY(0), new THREE.Vector3(...axis(0)).setY(0).setZ(axis(0)[1]), P(i, 0).setY(0), 0.6);
  if (o.torn) { // splinters round a hollow, some long
    for (let i = 0; i < n; i++) {
      const a = P(i, body), b = P((i + 1) % n, body), m = a.clone().add(b).multiplyScalar(0.5), up = o.tip * (0.25 + R() ** 2 * 1.1);
      const s = new THREE.Vector3(m.x + (m.x - tx) * 0.12, body + up, m.z + (m.z - tz) * 0.12), inn = new THREE.Vector3(tx + (m.x - tx) * 0.35, body - 0.06, tz + (m.z - tz) * 0.35);
      flat(b, a, s, 0.8 + R() * 0.3); flat(a, inn, s, 0.55); flat(inn, b, s, 0.55); flat(a, new THREE.Vector3(tx, body - 0.1, tz), inn, 0.4); flat(inn, new THREE.Vector3(tx, body - 0.1, tz), b, 0.4);
    }
  } else { // four or five broad axe strokes meeting off centre, each stroke one plane, ending at its own height
    const apex = new THREE.Vector3(tx + (R() - 0.5) * o.r * 0.7, o.h, tz + (R() - 0.5) * o.r * 0.7), tone = Array.from({ length: cuts }, () => 0.66 + R() * 0.44);
    const char = new THREE.Color(0x3a322b), fresh = lin(o.heart), up = o.burnt ? fresh.clone().lerp(char, 0.5) : fresh, end = o.burnt ? char : fresh;
    const mid = (p: THREE.Vector3): THREE.Vector3 => p.clone().lerp(apex, 0.55).add(new THREE.Vector3((p.x - tx) * 0.1, 0, (p.z - tz) * 0.1));
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n, k = tone[Math.floor(stroke(i + 0.5)) % cuts], a = P(i, low[i]), b = P(i1, low[i1]), ma = mid(P(i, body)), mb = mid(P(i1, body));
      flat(b, a, ma, k, up); flat(b, ma, mb, k, up); flat(mb, ma, apex, k * 0.86, end);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** `far`: rounder logs, no lashings, nails or chips */
export const palisadeGeometry = (variant: number, stage: number, far = false): THREE.BufferGeometry => runNow(palisadeJob(variant, stage, far));
/** the same in slices of a millisecond or two */
export function* palisadeJob(variant: number, stage: number, far = false): Generator<void, THREE.BufferGeometry> {
  const b = new GeoBuilder(100 + variant * 7 + stage), R = rng(977 * (variant + 1)), D = rng(31 * (variant + 1)); // D: damage only, so stages share one wall
  b.aoBase = -0.1; b.aoHeight = 1.1;
  const wood: Paint = { c: 0xffffff, vc: true, smooth: true, r: 0.78, j: 0.05, e: 0.07, ec: 0x9a7a58 }; // the trace of glow keeps the shaded side from going black on dark roads
  const sides = far ? 6 : 10, rings = far ? 1 : 4;
  // ---- how each log ends up, decided once per variant: the order they go in, and how
  const order = Array.from({ length: WALL }, (_, i) => ({ i, q: D() + 0.35 * Math.abs(i / (WALL - 1) - 0.42) })).sort((p, q) => q.q - p.q).map((p) => p.i);
  const lost = [0, 2, 6, 11, 15][stage], hurt = [0, 3, 4, 4, 3][stage];
  const fate = new Array<number>(WALL).fill(0); // 0 stands, 1 broken off, 2 split at the top, 3 gone
  order.forEach((i, k) => { if (k < lost) fate[i] = (k * 7 + variant) % 3 === 0 ? 3 : 1; else if (k < lost + hurt) fate[i] = 2; });
  const loose = stage / (STAGES - 1);
  const at: { x: number; z: number; r: number; lean: number }[] = [];
  for (let i = 0; i < WALL; i++) {
    const r = 0.27 + R() * 0.13, x = -HALF + (i / (WALL - 1)) * HALF * 2 + (R() - 0.5) * 0.1, z = (R() - 0.5) * 0.16, h = 3.5 + R() * 0.95 + (R() < 0.2 ? 0.35 : 0) + 0.5;
    const lean = 0.07 + (R() - 0.5) * 0.1, tilt = (R() - 0.5) * 0.09, yaw = R() * 6.28, seed = 1 + Math.floor(R() * 1e6), bark = BARK[Math.floor(R() * 4)], heart = HEART[Math.floor(R() * 3)], tip = 0.6 + R() * 0.65, burnt = R() < 0.3;
    const d1 = D(), d2 = D(), d3 = D();
    at.push({ x, z, r, lean });
    if (fate[i] === 3) continue;
    if (i % 3 === 2) yield;
    const torn = fate[i] === 1 || fate[i] === 2, hh = fate[i] === 1 ? 1.0 + d1 * 1.5 : fate[i] === 2 ? h * (0.72 + d1 * 0.12) : h;
    const g = trunk({ h: hh, r, seed, sides, rings: fate[i] === 1 ? Math.min(rings, 2) : rings, tip: torn ? 0.75 : tip, torn, burnt, bark, heart });
    const push = loose * (d2 - 0.62) * 0.55, side = loose * (d3 - 0.5) * 0.34; // battered backwards, away from the foe
    b.add(g, T(x, -0.5, z, lean + push, 0, tilt + side).multiply(T(0, 0, 0, 0, yaw)), wood);
    if (fate[i] === 1 && stage >= 2 && (k3(i) || !far)) { // what broke off lies behind the wall
      const L = 1.3 + d3 * 1.2, a = (d2 - 0.5) * 2.2;
      if (d1 > 0.35) b.add(trunk({ h: L, r: r * 0.85, seed: seed + 5, sides: Math.min(sides, 8), rings: 1, tip: Math.min(0.6, tip), butt: true, burnt, bark, heart }), T(x + (d1 - 0.5) * 0.8, r * 0.7, -0.9 - d2 * 1.1, Math.PI / 2 - 0.06, a, 0).multiply(T(0, -L / 2, 0)), wood);
    }
  }
  // ---- rails: half trunks lashed across, one behind near the top, one in front below it; each gives way with the logs it holds
  const holds = (x0: number, x1: number): boolean => { let n = 0, s = 0; for (let i = 0; i < WALL; i++) if (at[i].x >= x0 && at[i].x <= x1) { n++; if (fate[i] === 0 || fate[i] === 2) s++; } return s >= Math.max(1, n * 0.45); };
  const zAt = (y: number, i: number): number => at[i].z + Math.tan(at[i].lean) * y;
  const railUp = new Map<number, [number, number][]>([[1, []], [-1, []]]); // what still hangs, per side, for the lashings
  const rail = (y: number, face: number, x0: number, x1: number, r: number, seed: number): void => {
    const whole = holds(x0, x1), L = x1 - x0, z = Math.tan(0.07) * y + face * (0.33 + r);
    const g = trunk({ h: whole ? L : L * 0.6, r, seed, sides: far ? 5 : 8, rings: far ? 1 : 3, tip: whole ? 0.12 : 0.5, torn: !whole, butt: true, bark: BARK[(seed + 2) % 4], heart: HEART[1] });
    if (whole) { b.add(g, T(x0, y, z, 0, 0, -Math.PI / 2 + 0.012), wood); railUp.get(face)!.push([x0, x1]); }
    else b.add(g, T(x0 + L * 0.2, face > 0 ? 0.42 : 0.16, face * (1.05 + r), 0.0, face * 0.16, -Math.PI / 2 - face * 0.03), wood); // torn off: it lies along the bank
  };
  rail(2.55, -1, -5.15, 0.35, 0.16, 11 + variant); rail(2.62, -1, -0.2, 5.15, 0.15, 12 + variant); rail(1.35, 1, -5.1, 0.1, 0.17, 13 + variant); rail(1.28, 1, -0.4, 5.1, 0.17, 14 + variant);
  const hung = (x: number, face: number): boolean => railUp.get(face)!.some(([p, q]) => x > p && x < q);
  yield;
  // ---- iron straps spiked across the upper logs, foe side
  const strap = (i0: number, y: number): void => {
    for (let i = i0; i < i0 + 4 && i < WALL; i++) {
      const up = (q: number): boolean => q >= i0 && q < i0 + 4 && q < WALL && fate[q] % 2 === 0;
      if (!up(i) || !(up(i - 1) || up(i + 1))) continue;
      const w = 0.62;
      b.add(chamferBox(w, 0.17, 0.05, 0.02), T(at[i].x, y, zAt(y, i) + at[i].r * 0.98 + 0.02, 0.07, 0, (i % 2 ? 1 : -1) * 0.03), { c: IRON, m: 0.75, r: 0.5, j: 0.12 });
      if (!far) b.add(sphere(0.055, 0), T(at[i].x, y, zAt(y, i) + at[i].r + 0.06), { c: darken(IRON, 1.5), m: 0.8, r: 0.4 });
    }
  };
  strap(1 + variant, 2.45); strap(11 + (variant % 2) * 2, 2.6); if (!far) strap(6 + variant, 2.05);
  // ---- rope: turns of hemp round log and rail together
  if (!far) for (let i = 1; i < WALL; i += 2) {
    const low = i % 4 === 1, y = low ? 1.32 : 2.58;
    if (fate[i] % 2 || !hung(at[i].x, low ? 1 : -1)) continue;
    const front = low ? 0.33 + 0.34 : at[i].r, rear = low ? at[i].r : 0.33 + 0.32, zc = zAt(y, i) + (front - rear) / 2, rz = (front + rear) / 2 + 0.03, rx = at[i].r + 0.05;
    for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(1, 0.13, 4, 12), T(at[i].x, y, zc, 0.04, 0, s * 0.42).multiply(T(0, 0, 0, Math.PI / 2, 0, 0, rx, rz, 0.34)), { c: ROPE, r: 0.92, j: 0.22, smooth: true });
    b.add(cyl(0.022, 0.012, 0.42 + 0.2 * R(), 4), T(at[i].x + 0.12, y - 0.3, zAt(y, i) + (low ? front + 0.03 : at[i].r + 0.04), 0, 0, 0.12), { c: ROPE, r: 0.9 }); // loose end
  }
  yield;
  // ---- props behind, footed against pegs
  for (const [k, x] of [-3.5, -0.2 + variant * 0.25, 3.4].entries()) {
    const down = stage >= 3 && k !== variant % 3, L = 3.35;
    if (down) { b.add(trunk({ h: L, r: 0.15, seed: 40 + k, sides: far ? 5 : 8, rings: 1, tip: 0.4, torn: true, butt: true, bark: BARK[1], heart: HEART[0] }), T(x + 0.4, 0.12, -1.6, Math.PI / 2 - 0.03, 0.9 - k * 0.6, 0).multiply(T(0, -L / 2, 0)), wood); continue; }
    b.add(trunk({ h: L, r: 0.17, seed: 40 + k + variant, sides: far ? 5 : 8, rings: far ? 1 : 2, tip: 0.1, bark: BARK[(k + variant) % 4], heart: HEART[0] }), T(x, 0.02, -2.15, 0.66, (k - 1) * 0.12, 0), wood);
    b.add(chamferBox(0.26, 0.62, 0.2, 0.04), T(x, 0.16, -2.38, -0.2, 0, 0.06), { c: BARK[0], r: 0.8, j: 0.2 });
  }
  // ---- stakes towards the foe, out of the bank
  const stakes = 9;
  for (let k = 0; k < stakes; k++) {
    const x = -4.5 + (k / (stakes - 1)) * 9 + (R() - 0.5) * 0.45, L = 2.3 + R() * 0.6, a = 0.86 + (R() - 0.5) * 0.24, yw = (R() - 0.5) * 0.5, seed = 60 + k, q = D();
    if (q < loose * 0.8) { if (q < loose * 0.4) continue; b.add(trunk({ h: 1.15, r: 0.12, seed, sides: far ? 5 : 7, rings: 1, tip: 0.45, torn: true, bark: BARK[k % 4], heart: HEART[k % 3] }), T(x, -0.2, 0.25, a, yw, 0), wood); continue; }
    b.add(trunk({ h: L, r: 0.165, seed, sides: far ? 5 : 7, rings: far ? 1 : 2, tip: 0.75, bark: BARK[k % 4], heart: HEART[k % 3] }), T(x, -0.3, 0.05, a, yw, 0), wood);
  }
  yield;
  // ---- the bank: packed earth, higher where it meets the logs, with stones in it
  bank(b, variant, far);
  if (!far) for (let k = 0; k < 13; k++) {
    const x = -5 + R() * 10, f = R() < 0.6 ? 1 : -1, s = 0.13 + R() * 0.17;
    b.add(sphere(1, 0), T(x, 0.14, f * (0.62 + R() * 0.4), R() * 3, R() * 3, 0, s, s * 0.7, s * 0.9), { c: [0x6a655c, 0x5a564f, 0x7a7264][k % 3], r: 0.78, j: 0.12 });
  }
  if (!far && stage > 0) for (let k = 0; k < stage * 9; k++) { // chips and splinters on the ground
    const L = 0.18 + D() * 0.5;
    b.add(box(0.05 + D() * 0.06, 0.035, L), T(-4.8 + D() * 9.6, 0.05 + D() * 0.05, (D() < 0.65 ? -1 : 1) * (0.8 + D() * 1.3), (D() - 0.5) * 0.3, D() * 6.3), { c: HEART[k % 3], r: 0.75, j: 0.25 });
  }
  return yield* b.buildJob();
}
const k3 = (i: number): boolean => i % 3 === 0;

function bank(b: GeoBuilder, variant: number, far: boolean): void {
  const R = rng(500 + variant), nx = far ? 10 : 26, prof: [number, number][] = [[1.25, -0.25], [0.9, 0.1], [0.48, 0.42], [0, 0.55], [-0.45, 0.4], [-0.8, 0.12], [-1.1, -0.25]];
  const grid: THREE.Vector3[][] = [];
  for (let i = 0; i <= nx; i++) {
    const t = i / nx, x = -5.5 + t * 11, end = Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 3.2 + 0.05), lump = 0.8 + R() * 0.4;
    grid.push(prof.map(([z, y], j) => new THREE.Vector3(x + (R() - 0.5) * 0.18, y < 0 ? y : y * end * lump + (R() - 0.5) * 0.09 - (1 - end) * 0.3, z * (0.6 + 0.4 * end) * (0.9 + R() * 0.24) + (j % 2 ? 0.03 : -0.03))));
  }
  const pos: number[] = [], idx: number[] = [], m = prof.length;
  for (const row of grid) for (const p of row) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < nx; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, c = a + m; idx.push(a, c, a + 1, c, c + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  b.add(g, null, { c: EARTH, r: 0.79, j: 0.12, smooth: true });
}
