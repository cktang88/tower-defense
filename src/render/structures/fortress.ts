// The Foundry citadel: a grim gothic foundry-fortress. Octagonal flanking towers with needle spires and
// iron fire-beacons, buttressed curtain walls, a pointed-arch gatehouse with iron-banded doors, two
// brick forge chimneys belching smoke, and a buttressed gothic keep crowned by the Foundry Heart.
// Static masonry is merged into one mesh (shared structure material; banners sway in the vertex shader).
// Damage is shown with geometry swaps (intact ↔ broken variants per stage: crumbled merlons, a wall
// breach, a collapsed tower top, a snapped spire), licking fire billboards and noise-textured smoke.
import { Lamp } from '../lamps';
import * as THREE from 'three/webgpu';
import {
  uniform, float, vec3, mix, sin, positionLocal, mx_noise_float, abs, smoothstep, normalView, positionViewDirection,
} from 'three/tsl';
import type { Engine } from '../engine';
import {
  GeoBuilder, T, chamferBox, box, cyl, cone, sphere, torus, octa, lathe, crystal, stoneRing, stoneWall,
  shingleRoof, corbelRing, banner, glyph, chain, v3, darken, type Paint,
} from './geo';
import { structureMaterial, uTime, newState } from './materials';
import { SpritePool } from './particles';
import { FarShapes } from '../far';
import { loadKit, kitAdd, kitReady, kitWorldVersion, kit, type KitId } from './kit';
import { runNow } from '../../perf/scheduler';
import { IRON, IRON_HI, WOOD, WOOD_DK } from './style';

// weathered, desaturated stone: cool grey for the outer works, warmer ochre-grey for the keep
const WA = 0x8a877f, WB = 0x77746d, WC = 0x625f59;
const KA = 0x8f887d, KB = 0x7b756b;
const BRICK = 0x5c3a2d, BRICK2 = 0x4a2f25;
const ROOF = 0x4e4a44, ROOF2 = 0x45413c, FLASH = 0x8a857c;
const CLOTH = 0x6e1212;
const OLDGOLD = 0x9a7434;
const HEART = 0xffa53a;
const sP = (alt = 0, keep = false): Paint => ({ c: keep ? (alt === 0 ? KA : alt === 1 ? KB : WC) : alt === 0 ? WA : alt === 1 ? WB : WC, r: 0.9, j: 0.14 });
const ironP: Paint = { c: IRON, r: 0.55, m: 0.85 };
const ironHiP: Paint = { c: IRON_HI, r: 0.45, m: 0.85 };
const goldP: Paint = { c: OLDGOLD, r: 0.35, m: 1 };
const woodP: Paint = { c: WOOD, r: 0.85, j: 0.18 };
const woodDkP: Paint = { c: WOOD_DK, r: 0.9, j: 0.15 };
const charP: Paint = { c: 0x6a645c, r: 1, j: 0.2 };
const RUB = [0x9a958c, 0x8a857c, 0x7e7a72, 0x9e978b, 0x86827b]; // ≥ 0.25 value after the ground AO bake
const rubP = (r: number): Paint => (r < 0.18 ? charP : { c: RUB[Math.floor(r * 97) % RUB.length], r: 0.95, j: 0.22 });
const emberP: Paint = { c: 0x1a0800, r: 1, e: 1.6, ec: 0xff4a10 };
const winP: Paint = { c: 0x2a1406, r: 0.5, e: 2.0, ec: 0xff9a3a, j: 0.05 };
const slitP: Paint = { c: 0x0b0806, r: 1 };
const bannerOpts = { cloth: CLOTH, trim: OLDGOLD, pole: IRON, emblem: { c: 0x2a1406, e: 2.6, ec: HEART, r: 0.4 } };

/** Overall build scale: keeps the citadel the hero without swallowing the frame. Terrain-bound
 * dimensions (cliff line, drop to the road) are divided by it so they stay true in world metres. */
const SCALE = 0.86;
const HALF = 9.6; // curtain wall half-size
const WALL_H = 6.5;
const WALL_T = 1.7;

/** Builders for damage stages: static, then [intact, broken] for stage 1 (≤66% lives) and stage 2 (≤33%). */
interface Bs { s: GeoBuilder; i1: GeoBuilder; b1: GeoBuilder; i2: GeoBuilder; b2: GeoBuilder }
type FireSpot = { p: THREE.Vector3; stage: 0 | 1 | 2; size: number };

// ------------------------------------------------------------------ helpers

function merlons(b: GeoBuilder, x0: number, x1: number, y: number, z: number, h = 0.9, spikes = true) {
  const len = x1 - x0;
  const n = Math.max(1, Math.round(len / 1.15));
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * (len / n);
    b.add(chamferBox(len / n * 0.56, h, 0.55, 0.07), T(x, y + h / 2, z), sP(b.r() < 0.5 ? 0 : 1));
    b.add(chamferBox(len / n * 0.62, 0.12, 0.62, 0.03), T(x, y + h + 0.04, z), sP(2));
    if (spikes && i % 2 === 0) b.add(cone(0.07, 0.55, 4), T(x, y + h + 0.36, z), ironP);
  }
}

/** Irregular stone chunk (squashed icosahedron or skewed block), base resting at y=0 of `m`. */
function chunk(b: GeoBuilder, x: number, y: number, z: number, s: number, p: Paint) {
  const k = b.r();
  // mostly broken ashlar blocks (bevelled, odd proportions, tumbled) so debris reads as masonry, plus a few shards
  if (k < 0.65) b.add(chamferBox(s * (0.8 + b.r() * 0.6), s * (0.45 + b.r() * 0.3), s * (0.6 + b.r() * 0.4), s * 0.12), T(x, y + s * 0.22, z, (b.r() - 0.5) * 0.7, b.r() * 3, (b.r() - 0.5) * 0.7), p);
  else if (k < 0.85) b.add(sphere(s * 0.55, 0), T(x, y + s * 0.25, z, b.r() * 3, b.r() * 3, b.r() * 3, 1 + b.r() * 0.5, 0.55 + b.r() * 0.3, 0.8 + b.r() * 0.4), p);
  else b.add(octa(s * 0.6), T(x, y + s * 0.22, z, b.r() * 0.6, b.r() * 3, b.r() * 0.6, 1.2 + b.r() * 0.4, 0.45 + b.r() * 0.25, 0.9 + b.r() * 0.4), p);
}

/** Smouldering rubble filling a broken top: stone chunks with a few glowing embers between them. */
function emberRubble(b: GeoBuilder, m: THREE.Matrix4, r: number) {
  b.push(m);
  const n = Math.round(10 + r * 8);
  for (let i = 0; i < n; i++) {
    const a = b.r() * Math.PI * 2, u = Math.sqrt(b.r()) * r;
    const sz = 0.3 + b.r() * 0.35;
    chunk(b, Math.sin(a) * u, (1 - u / r) * 0.35, Math.cos(a) * u, sz, b.r() < 0.3 ? charP : rubP(0.2 + b.r() * 0.8));
  }
  for (let i = 0; i < Math.round(4 + r * 3); i++) {
    const a = b.r() * Math.PI * 2, u = Math.sqrt(b.r()) * r * 0.8;
    b.add(octa(0.12 + b.r() * 0.1), T(Math.sin(a) * u, 0.12, Math.cos(a) * u, b.r(), b.r(), 0, 1.4, 0.6, 1), emberP);
  }
  b.pop();
}

/**
 * A settled rubble heap: a low irregular mound with chunks lying on its surface (never floating).
 * Footprint is an ellipse (rx, rz) around (cx, cz) at ground y0; `keep` rejects positions (e.g. over a cliff).
 */
function rubbleHeap(b: GeoBuilder, cx: number, y0: number, cz: number, rx: number, rz: number, hMax: number, n: number, keep: (x: number, z: number) => boolean = () => true) {
  const surf = (u: number) => hMax * Math.pow(Math.max(0, 1 - u), 1.6);
  for (let i = 0; i < n; i++) {
    const a = b.r() * Math.PI * 2, u = Math.sqrt(b.r());
    const x = cx + Math.sin(a) * rx * u, z = cz + Math.cos(a) * rz * u;
    if (!keep(x, z)) continue;
    const s = 0.25 + b.r() * 0.5 * (1.2 - u * 0.6);
    // dense packing: chunks fill the heap volume up to its surface, so each one rests on others
    chunk(b, x, y0 + Math.max(0, surf(u) * Math.sqrt(b.r()) - s * 0.35), z, s, rubP(b.r()));
  }
}

/** Crumbled merlons: stubs of random height, a few fallen blocks on the wall walk, scorch. */
function brokenMerlons(b: GeoBuilder, x0: number, x1: number, y: number, z: number, h = 0.9, fallY = y) {
  const len = x1 - x0;
  const n = Math.max(1, Math.round(len / 1.15));
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * (len / n);
    const k = b.r();
    if (k < 0.3) continue;
    const hh = h * (0.25 + b.r() * 0.6);
    b.add(chamferBox(len / n * 0.56, hh, 0.55, 0.07), T(x, y + hh / 2, z, (b.r() - 0.5) * 0.2, 0, (b.r() - 0.5) * 0.3), k < 0.42 ? charP : sP(2));
  }
  for (let i = 0; i < n; i++) {
    const s = 0.25 + b.r() * 0.3;
    chunk(b, x0 + b.r() * len, fallY - s * 0.1, z - 0.6 - b.r() * 0.6, s, rubP(b.r()));
  }
}

/** One straight run of curtain wall in local x ∈ [x0,x1] (outer face +z). Merlons go to `mb` (may be a stage builder). */
/** Set while the masonry is rebuilt from CC0 kit tiles (see rebuildWithKit in buildFortress). */
let KIT_ON = false;
/** Tile kit wall piece `id` along x over [x0, x1] at y0..y0+h, `thick` deep, centred on z; stretched to fit. */
function kitTiles(b: GeoBuilder, id: KitId, x0: number, x1: number, y0: number, h: number, thick: number, z = 0, tileW = 4, tileH = 4): boolean {
  const k = kit(id);
  if (!k) return false;
  const nx = Math.max(1, Math.round((x1 - x0) / tileW)), ny = Math.max(1, Math.round(h / tileH));
  const w = (x1 - x0) / nx, hh = h / ny;
  const cx = (k.box.min.x + k.box.max.x) / 2, cz = (k.box.min.z + k.box.max.z) / 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    b.push(T(x0 + (i + 0.5) * w, y0 + j * hh, z, 0, (i + j) % 2 ? Math.PI : 0, 0, w / k.size.x * 1.002, hh / k.size.y, thick / k.size.z));
    b.add(k.geo, T(-cx, -k.box.min.y, -cz), { c: 0xffffff, vc: true, smooth: true, j: 0.04, r: 0.9 });
    b.pop();
  }
  return true;
}

function wallRun(b: GeoBuilder, x0: number, x1: number, mb: GeoBuilder | null, brokenMb: GeoBuilder | null) {
  const L = x1 - x0, cx = (x0 + x1) / 2;
  b.add(chamferBox(L, 1.2, WALL_T + 0.8, 0.12), T(cx, 0.6, 0.05), sP(2));
  b.add(chamferBox(L, 0.3, 0.5, 0.06), T(cx, 1.3, WALL_T / 2 + 0.25, -0.6), sP(2));
  if (!(KIT_ON && kitTiles(b, 'd_wall', x0, x1, 1.1, WALL_H - 1.1, WALL_T)))
    stoneWall(b, T(cx, 1.1, 0), { len: L, h: WALL_H - 1.1, thick: WALL_T, courses: 8, stone: WA, stone2: WB });
  // machicolation corbels + parapet face
  const nc = Math.floor(L / 0.85);
  for (let i = 0; i < nc; i++) b.add(chamferBox(0.32, 0.6, 0.5, 0.05), T(x0 + (i + 0.5) * (L / nc), WALL_H - 0.2, WALL_T / 2 + 0.12, -0.35), sP(2));
  b.add(chamferBox(L, 0.25, WALL_T + 0.35, 0.05), T(cx, WALL_H + 0.12, 0.05), sP(1));
  b.add(chamferBox(L, 0.6, 0.55, 0.05), T(cx, WALL_H + 0.5, WALL_T / 2 + 0.05), sP(0));
  b.add(chamferBox(L, 0.45, 0.3, 0.05), T(cx, WALL_H + 0.45, -WALL_T / 2 + 0.1), sP(1));
  if (mb) merlons(mb, x0, x1, WALL_H + 0.8, WALL_T / 2 + 0.05, 0.95);
  if (brokenMb) brokenMerlons(brokenMb, x0, x1, WALL_H + 0.8, WALL_T / 2 + 0.05, 0.95, WALL_H + 0.25);
  // cross-shaped arrow slits between buttresses
  for (let x = x0 + 2.1; x < x1 - 1.3; x += 3.0) {
    b.add(box(0.14, 1.1, 0.12), T(x, WALL_H * 0.6, WALL_T / 2 + 0.05), slitP);
    b.add(box(0.5, 0.12, 0.12), T(x, WALL_H * 0.6 + 0.15, WALL_T / 2 + 0.05), slitP);
  }
}

/** Stepped gothic buttress against an outer face (local frame: face at z=0, grows +z). */
function buttress(b: GeoBuilder, m: THREE.Matrix4, h: number, depth: number, w = 0.75, keep = false) {
  b.push(m);
  const steps = 3;
  for (let k = 0; k < steps; k++) {
    const hh = h / steps;
    const out = depth * (1 - k / steps) + 0.2;
    b.add(chamferBox(w, hh, out, 0.06), T(0, hh * (k + 0.5), out / 2), sP(k % 2, keep));
    b.add(chamferBox(w + 0.08, 0.35, out + 0.1, 0.05), T(0, hh * (k + 1) - 0.08, out / 2 + 0.03, -0.55), sP(2, keep));
  }
  b.pop();
}

/** Polygonal masonry tower body (apothem a), faces built from coursed blocks with corner quoins. */
function polyTower(b: GeoBuilder, o: { sides: number; a: number; aTop?: number; y0: number; h: number; courses: number; A: number; B: number }) {
  const { sides, a } = o;
  const aTop = o.aTop ?? a;
  const am = (a + aTop) / 2;
  const face = 2 * am * Math.tan(Math.PI / sides);
  const circ = am / Math.cos(Math.PI / sides);
  b.add(cyl(circ * 0.93 * aTop / am, circ * 0.93 * a / am, o.h, sides), T(0, o.y0 + o.h / 2, 0, 0, Math.PI / sides), { c: darken(o.B, 0.5), r: 0.95, j: 0.03 });
  const lean = Math.atan2(a - aTop, o.h);
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    b.push(T(Math.sin(ang) * (am - 0.3), o.y0, Math.cos(ang) * (am - 0.3), 0, ang));
    if (KIT_ON && kit('d_wall_half')) { b.push(T(0, 0, 0, -lean)); kitTiles(b, 'd_wall_half', -face * 0.5, face * 0.5, 0, o.h, 0.6, 0, 2, 4); b.pop(); }
    else stoneWall(b, T(0, 0, 0, -lean), { len: face * 0.96, h: o.h, thick: 0.6, courses: o.courses, stone: o.A, stone2: o.B, faces: 1 });
    b.pop();
    // quoins at the corners
    const ca = ang + Math.PI / sides;
    const ch = o.h / o.courses;
    for (let k = 0; k < o.courses; k += 1) {
      const t = (k + 0.5) / o.courses;
      const rr = (a + (aTop - a) * t) / Math.cos(Math.PI / sides) - 0.12;
      const big = k % 2 === 0;
      b.add(chamferBox(big ? 0.55 : 0.4, ch * 0.92, 0.42, 0.06), T(Math.sin(ca) * rr, o.y0 + ch * (k + 0.5), Math.cos(ca) * rr, 0, ca + (big ? 0.35 : -0.35)), { c: b.r() < 0.5 ? o.A : o.B, r: 0.9, j: 0.12 });
    }
  }
}

/** Gothic needle spire: steep octagonal slate cone with crockets up the arrises, lucarnes and a finial. */
function needleSpire(b: GeoBuilder, m: THREE.Matrix4, r: number, h: number) {
  b.push(m);
  shingleRoof(b, T(0, 0, 0, 0, Math.PI / 8), { r, h, rows: 12, seg: 8, color: ROOF, color2: ROOF2, rough: 0.8, flashing: FLASH, overhang: 0.15 });
  // crockets on the 8 arrises
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    for (let k = 1; k < 6; k++) {
      const t = k / 6.5;
      const rr = r * (1 - t) * (1 - 0.18 * Math.sin(t * Math.PI)) + 0.05;
      b.add(cone(0.07, 0.3, 4), T(Math.sin(a) * rr, h * t, Math.cos(a) * rr, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9), sP(1));
    }
  }
  // lucarnes (little gabled windows) on 4 faces
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    b.push(T(Math.sin(a) * r * 0.62, h * 0.2, Math.cos(a) * r * 0.62, 0, a));
    b.add(chamferBox(0.55, 0.8, 0.5, 0.04), T(0, 0.25, 0), sP(1));
    b.add(box(0.22, 0.45, 0.08), T(0, 0.25, 0.27), winP);
    b.add(cone(0.42, 0.8, 4), T(0, 0.95, 0, 0, Math.PI / 4, 0, 1, 1, 0.8), { c: ROOF2, r: 0.8 });
    b.pop();
  }
  b.add(sphere(0.16, 1), T(0, h + 0.05, 0), goldP);
  b.add(cyl(0.04, 0.06, 1.4, 6), T(0, h + 0.7, 0), ironP);
  for (const s of [-1, 1]) b.add(box(0.5, 0.06, 0.06), T(0, h + 0.9, 0, 0, s > 0 ? 0 : Math.PI / 2), ironP);
  b.add(octa(0.14), T(0, h + 1.5, 0, 0, 0, 0, 1, 1.6, 1), { c: 0x2a1406, e: 2.6, ec: HEART });
  b.pop();
}

/** Broken stump of a spire with a jagged top. */
function snappedSpire(b: GeoBuilder, m: THREE.Matrix4, r: number, h: number) {
  b.push(m);
  const hh = h * 0.3;
  shingleRoof(b, T(0, 0, 0, 0, Math.PI / 8), { r, h: hh, rows: 4, seg: 8, color: ROOF, color2: ROOF2, rough: 0.8, flashing: FLASH, overhang: 0.15 });
  const rt = r * 0.68;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const l = 0.3 + b.r() * 1.1;
    b.add(box(0.14, l, 0.1), T(Math.sin(a) * rt, hh - 0.2 + l / 2, Math.cos(a) * rt, (b.r() - 0.5) * 0.6, a, (b.r() - 0.5) * 0.6), i % 3 ? charP : woodDkP);
  }
  emberRubble(b, T(0, hh - 0.3, 0), rt);
  b.pop();
}

/** Iron fire beacon on a short pedestal (flames are particles). Returns the flame point. */
function beacon(b: GeoBuilder, x: number, y: number, z: number, s = 1): THREE.Vector3 {
  b.push(T(x, y, z, 0, 0, 0, s));
  b.add(chamferBox(1.1, 0.5, 1.1, 0.06), T(0, 0.25, 0), sP(1));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.add(chamferBox(0.1, 1.2, 0.1, 0.02), T(Math.sin(a) * 0.45, 1.05, Math.cos(a) * 0.45, Math.cos(a) * -0.25, 0, Math.sin(a) * 0.25), ironP);
  }
  b.add(lathe([[0.05, 0], [0.55, 0.12], [0.72, 0.45], [0.66, 0.5]], 8), T(0, 1.5, 0), { ...ironP, h: 0.6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(cone(0.05, 0.45, 4), T(Math.sin(a) * 0.7, 2.1, Math.cos(a) * 0.7, Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2), ironP);
  }
  for (let i = 0; i < 10; i++) b.add(octa(0.14 + b.r() * 0.08), T((b.r() - 0.5) * 0.8, 1.88, (b.r() - 0.5) * 0.8, b.r(), b.r()), { c: 0x200800, e: 3.5, ec: 0xff6a10 });
  b.pop();
  return v3(x, y + 1.95 * s, z);
}

function brazier(b: GeoBuilder, x: number, y: number, z: number, s = 1): THREE.Vector3 {
  b.push(T(x, y, z, 0, 0, 0, s));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(cyl(0.04, 0.05, 1.1, 5), T(Math.sin(a) * 0.22, 0.5, Math.cos(a) * 0.22, Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25), ironP);
  }
  b.add(lathe([[0.05, 0], [0.4, 0.08], [0.5, 0.3], [0.44, 0.32]], 10), T(0, 1.0, 0), { ...ironP, h: 0.6 });
  for (let i = 0; i < 7; i++) b.add(octa(0.1 + b.r() * 0.05), T((b.r() - 0.5) * 0.5, 1.28, (b.r() - 0.5) * 0.5, b.r(), b.r()), { c: 0x200800, e: 3.5, ec: 0xff6a10 });
  b.pop();
  return v3(x, y + 1.3 * s, z);
}

/** Lancet window with pointed head and tracery mullion, facing +z. */
function gothicWindow(b: GeoBuilder, m: THREE.Matrix4, w: number, h: number, keep = true) {
  b.push(m);
  b.add(box(w, h, 0.12), T(0, 0, 0), winP);
  b.add(cone(w * 0.72, w * 1.1, 4), T(0, h / 2 + w * 0.4, 0, 0, Math.PI / 4, 0, 1, 1, 0.2), winP);
  b.add(box(0.07, h + w * 0.5, 0.16), T(0, w * 0.2, 0.04), sP(1, keep));
  b.add(box(w, 0.07, 0.16), T(0, h * 0.15, 0.04), sP(1, keep));
  for (const sx of [-1, 1]) b.add(chamferBox(0.2, h + 0.1, 0.32, 0.04), T(sx * (w / 2 + 0.1), 0, 0.06), sP(1, keep));
  // pointed hood mould
  for (const sx of [-1, 1]) b.add(chamferBox(0.2, w * 1.05, 0.32, 0.04), T(sx * w * 0.28, h / 2 + w * 0.42, 0.06, 0, 0, sx * 0.62), sP(0, keep));
  b.add(chamferBox(w + 0.5, 0.16, 0.42, 0.04), T(0, -h / 2 - 0.08, 0.1), sP(0, keep));
  b.pop();
}

/** Shape of a pointed (equilateral) arch opening, springing at ys, span s. */
function archShape(s: number, ys: number) {
  const sh = new THREE.Shape();
  sh.moveTo(-s / 2, 0);
  sh.lineTo(-s / 2, ys);
  sh.absarc(s / 2, ys, s, Math.PI, Math.PI * 2 / 3, true);
  sh.absarc(-s / 2, ys, s, Math.PI / 3, 0, true);
  sh.lineTo(s / 2, 0);
  sh.closePath();
  return sh;
}

function archVoussoirs(b: GeoBuilder, s: number, ys: number, z: number, keep: boolean) {
  for (const side of [-1, 1]) {
    const cx = -side * s / 2;
    const n = 6;
    for (let k = 0; k <= n; k++) {
      const a = side < 0 ? Math.PI - (k / n) * (Math.PI / 3) : (k / n) * (Math.PI / 3);
      const rr = s + 0.25;
      b.add(chamferBox(0.42, 0.62, 0.55, 0.05), T(cx + Math.cos(a) * rr, ys + Math.sin(a) * rr, z, 0, 0, a - Math.PI / 2), sP(k === n ? 0 : 1, keep));
    }
  }
}

// ------------------------------------------------------------------ the fortress

export interface Fortress {
  group: THREE.Group;
  update(dt: number, time: number, livesFrac: number): void;
  gate: THREE.Vector3;
}

export function buildFortress(engine: Engine, x: number, y: number, z: number): Fortress { return runNow(fortressJob(engine, x, y, z)); }

/** The same, in slices (perf/scheduler.ts). It is added to the scene by the last one. With the kit already in, the masonry is built once. */
export function* fortressJob(engine: Engine, x: number, y: number, z: number): Generator<void, Fortress> {
  const group = new THREE.Group();
  group.name = 'fortress';
  group.position.set(x, y, z);
  group.scale.setScalar(SCALE);
  const mkB = (seed: number) => { const g = new GeoBuilder(seed); g.aoHeight = 2.5; return g; };
  let B: Bs = { s: mkB(7), i1: mkB(31), b1: mkB(32), i2: mkB(33), b2: mkB(34) };
  let b = B.s;
  const shadows = engine.renderer.shadowMap.enabled;
  const fires: FireSpot[] = [];
  const beacons: THREE.Vector3[] = []; // always-on flames
  const stage2Beacons: THREE.Vector3[] = []; // beacons that die with the stage-2 collapse
  const chimneys: THREE.Vector3[] = [];

  // Without the kit the masonry is built twice: procedurally at once, then again from CC0 kit tiles (KayKit
  // dungeon walls on the curtain and tower faces) when the kit has loaded. Same dimensions, so fire spots,
  // beacons and chimneys recorded by the first pass stay valid; the rerun's records are dropped.
  let PY = 0;
  const buildMasonry = function* (): Generator<void, void> {
    yield;
    // ---------------- ground works: courtyard paving, molten channels, rubble apron, road
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      if (Math.abs(i) < 5 && Math.abs(j) < 5) continue; // under the keep
      const w = 0.95 + b.r() * 0.1;
      const shade = b.r();
      b.add(chamferBox(w * 1.05, 0.14, w, 0.05), T(i * 1.05 + (b.r() - 0.5) * 0.05, 0.05 + b.r() * 0.04, j * 1.05, (b.r() - 0.5) * 0.03, (b.r() - 0.5) * 0.06), { c: shade < 0.4 ? 0x5f5a52 : shade < 0.8 ? 0x524e48 : 0x48443e, r: 0.92, j: 0.14 });
    }
    yield;
    // molten channels from the forges to the keep
    for (const sx of [-1, 1]) {
      yield;
      for (let k = 0; k < 6; k++) b.add(box(0.28, 0.06, 0.9), T(sx * 5.3, 0.14, -5.0 + k * 0.95), { c: 0x2a0a00, e: 2.2, ec: 0xff5a14 });
      b.add(box(0.6, 0.06, 0.28), T(sx * 5.0, 0.14, 0.6), { c: 0x2a0a00, e: 2.2, ec: 0xff5a14 });
    }
    for (let i = 0; i < 90; i++) {
      const a = b.r() * Math.PI * 2, rr = HALF * 1.42 + b.r() * 3;
      if (Math.cos(a) > 0.93 || (Math.abs(Math.sin(a) * rr) < 11 && Math.cos(a) * rr > 10.5)) continue; // keep the cliff approach clear
      const s = 0.2 + b.r() * 0.5;
      b.add(chamferBox(s * 1.3, s * 0.8, s, 0.06), T(Math.sin(a) * rr, s * 0.25, Math.cos(a) * rr, b.r(), b.r() * 3, b.r()), rubP(0.2 + b.r() * 0.8));
    }
    yield;
    // impaled stakes on the glacis (grim)
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + 0.1;
      const rr = HALF + 3.2 + (i % 2) * 0.5;
      if (Math.cos(a) > 0.9 || (Math.abs(Math.sin(a) * rr) < 11 && Math.cos(a) * rr > 10.5)) continue;
      b.add(cone(0.09, 1.3, 4), T(Math.sin(a) * rr, 0.5, Math.cos(a) * rr, Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55), woodDkP);
    }

    yield;
    // ---------------- curtain walls (gate gap on +z); runs are split where damage happens
    const curtain = function* (m: THREE.Matrix4, runs: { x0: number; x1: number; dmg?: 'merlons1' | 'breach1' | 'breach2' }[]): Generator<void, void> {
      b.push(m); B.i1.push(m); B.b1.push(m); B.i2.push(m); B.b2.push(m);
      for (const r of runs) {
        yield;
        if (r.dmg === 'breach1' || r.dmg === 'breach2') {
          // intact run lives in the stage's "intact" builder; broken variant is a jagged V-shaped gap with rubble
          const st2 = r.dmg === 'breach2';
          wallRun(st2 ? B.i2 : B.i1, r.x0, r.x1, st2 ? B.i2 : B.i1, null);
          const bb = st2 ? B.b2 : B.b1;
          const L = r.x1 - r.x0, cx = (r.x0 + r.x1) / 2;
          bb.add(chamferBox(L, 1.2, WALL_T + 0.8, 0.12), T(cx, 0.6, 0.05), sP(2));
          const cols = Math.round(L / 0.7);
          for (let k = 0; k < cols; k++) {
            const xx = r.x0 + (k + 0.5) * (L / cols);
            const t = Math.abs((xx - cx) / (L / 2));
            const hh = 1.2 + Math.pow(t, 1.6) * (WALL_H - 1.2) * (0.75 + bb.r() * 0.35);
            stoneWall(bb, T(xx, 1.1, 0), { len: L / cols + 0.02, h: Math.max(0.4, hh - 1.1), thick: WALL_T, courses: Math.max(1, Math.round((hh - 1.1) / 0.68)), stone: WA, stone2: WB });
            if (hh > 2) bb.add(chamferBox(L / cols * 0.9, 0.3, WALL_T * 0.9, 0.08), T(xx, hh + 0.05, 0, (bb.r() - 0.5) * 0.4, 0, (bb.r() - 0.5) * 0.5), t < 0.6 ? charP : sP(2));
          }
          yield;
          // settled rubble heaps spilling out of the breach on both sides
          rubbleHeap(bb, cx, 0, WALL_T / 2 + 1.6, L * 0.55, 2.2, 1.4, 90, st2 ? (_x, z) => z < 2.6 : undefined);
          rubbleHeap(bb, cx, 0, -WALL_T / 2 - 1.2, L * 0.45, 1.6, 1.0, 50);
          // charred beams leaning on the heap
          for (let k = 0; k < 4; k++) bb.add(box(0.16, 0.16, 2.4), T(cx + (k - 1.5) * L * 0.18, 0.75, WALL_T / 2 + 1.0, 0.45 + bb.r() * 0.2, (bb.r() - 0.5) * 0.8, 0), k % 2 ? charP : { ...charP, e: 0.9, ec: 0xff4a10 });
          // the wall walk is cut too: nothing above
          continue;
        }
        wallRun(b, r.x0, r.x1, r.dmg === 'merlons1' ? B.i1 : b, r.dmg === 'merlons1' ? B.b1 : null);
      }
      b.pop(); B.i1.pop(); B.b1.pop(); B.i2.pop(); B.b2.pop();
    };
    const L = HALF - 1.5;
    // stage 2 blows a breach through the gate-facing curtain beside the left gate tower
    yield* curtain(T(0, 0, HALF), [{ x0: -L, x1: -3.6, dmg: 'breach2' }, { x0: 3.6, x1: L, dmg: 'merlons1' }]);
    yield;
    fires.push({ p: v3(-6.0, 1.4, HALF + 1.6), stage: 2, size: 3.5 });
    yield* curtain(T(0, 0, -HALF, 0, Math.PI), [{ x0: -L, x1: -1.5 }, { x0: -1.5, x1: L, dmg: 'merlons1' }]);
    yield;
    yield* curtain(T(HALF, 0, 0, 0, Math.PI / 2), [{ x0: -L, x1: 2.0, dmg: 'merlons1' }, { x0: 2.0, x1: L }]);
    yield;
    yield* curtain(T(-HALF, 0, 0, 0, -Math.PI / 2), [{ x0: -L, x1: 0.6 }, { x0: 0.6, x1: 4.6, dmg: 'breach1' }, { x0: 4.6, x1: L }]);
    yield;
    fires.push({ p: v3(-HALF, 1.6, 2.6), stage: 1, size: 5 }, { p: v3(5.8, WALL_H + 1.0, HALF), stage: 1, size: 3 });
    yield;
    // buttresses on the outer faces of the curtain
    for (let i = 0; i < 4; i++) {
      yield;
      const a = i * Math.PI / 2;
      for (const off of [-5.6, -1.0, 4.0]) {
        if (i === 0) continue;
        if (i === 3 && off > 0 && off < 5) continue; // breach side
        const px = Math.sin(a) * (HALF + WALL_T / 2) + Math.cos(a) * off, pz = Math.cos(a) * (HALF + WALL_T / 2) - Math.sin(a) * off;
        buttress(b, T(px, 0, pz, 0, a), WALL_H - 0.6, 1.4, 0.8);
      }
    }
    yield;
    // long war banners hanging from the curtain parapet
    for (let i = 1; i < 4; i++) {
      const a = i * Math.PI / 2;
      for (const off of [-3.3, 1.5]) {
        if (i === 3 && off > 0) continue;
        const px = Math.sin(a) * (HALF + WALL_T / 2 + 0.4) + Math.cos(a) * off, pz = Math.cos(a) * (HALF + WALL_T / 2 + 0.4) - Math.sin(a) * off;
        banner(b, T(px, WALL_H + 0.3, pz, 0, a), { w: 1.0, h: 3.6, ...bannerOpts });
      }
    }
    banner(b, T(-6.2, WALL_H + 0.3, HALF + WALL_T / 2 + 0.4), { w: 1.0, h: 3.6, ...bannerOpts });

    yield;
    // ---------------- octagonal flanking towers
    const flankTower = function* (sx: number, sz: number, mode: 'spire' | 'beacon', dmg: 'collapse2' | 'snap2' | null): Generator<void, void> {
      const cx = sx * HALF, cz = sz * HALF;
      // no two alike: the one at the back right leads the skyline, so that the castle has a shape from low down and far away
      const a = 2.6, h = mode === 'beacon' ? 11.5 : sx > 0 ? 17 : 13, tall = sx > 0 ? 13 : 10;
      const yaw = Math.atan2(sx, sz);
      b.push(T(cx, 0, cz, 0, yaw));
      // battered spur base
      b.add(cyl(a * 1.12, a * 1.32, 1.6, 8), T(0, 0.8, 0, 0, Math.PI / 8), sP(2));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
        b.add(chamferBox(0.6, 2.4, 1.2, 0.06), T(Math.sin(ang) * a * 1.2, 1.1, Math.cos(ang) * a * 1.2, 0.35, ang), sP(1));
      }
      const split = dmg === 'collapse2' ? WALL_H : h;
      polyTower(b, { sides: 8, a, aTop: a - 0.12 * (split / h), y0: 1.6, h: split - 1.6, courses: Math.round((split - 1.6) * 1.35), A: WA, B: WB });
      const T2 = dmg === 'collapse2' ? B.i2 : b;
      yield;
      if (dmg === 'collapse2') {
        T2.push(T(cx, 0, cz, 0, yaw));
        polyTower(T2, { sides: 8, a: a - 0.07, aTop: a - 0.12, y0: split, h: h - split, courses: Math.round((h - split) * 1.35), A: WA, B: WB });
      }
      // windows: slits low, glowing lancets high
      for (let i = 0; i < 8; i += 2) {
        const ang = (i / 8) * Math.PI * 2 + (sz > 0 ? 0 : Math.PI / 4);
        b.push(T(Math.sin(ang) * (a + 0.02), 4.0, Math.cos(ang) * (a + 0.02), 0, ang));
        b.add(box(0.14, 1.0, 0.1), T(), slitP);
        b.pop();
        T2.push(T(Math.sin(ang) * (a - 0.05), 8.6, Math.cos(ang) * (a - 0.05), 0, ang));
        gothicWindow(T2, T(0, 0, 0.05), 0.42, 1.2, false);
        T2.pop();
      }
      yield;
      // machicolated parapet with merlons
      const top = h;
      const ca = a + 0.4;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        T2.add(chamferBox(0.36, 0.7, 0.6, 0.05), T(Math.sin(ang) * (a - 0.05), top - 0.25, Math.cos(ang) * (a - 0.05), -0.35, ang), sP(2));
      }
      T2.add(cyl(ca / Math.cos(Math.PI / 8), (a - 0.1) / Math.cos(Math.PI / 8), 0.45, 8), T(0, top + 0.25, 0, 0, Math.PI / 8), sP(1));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const fw = 2 * ca * Math.tan(Math.PI / 8);
        T2.push(T(Math.sin(ang) * (ca - 0.25), top + 0.45, Math.cos(ang) * (ca - 0.25), 0, ang));
        T2.add(chamferBox(fw, 0.55, 0.5, 0.05), T(0, 0.27, 0), sP(0));
        T2.add(chamferBox(fw * 0.42, 0.9, 0.5, 0.06), T(0, 1.0, 0), sP(T2.r() < 0.5 ? 0 : 1));
        T2.add(cone(0.07, 0.55, 4), T(0, 1.7, 0), ironP);
        T2.pop();
      }
      if (mode === 'spire') {
        const SP = dmg === 'snap2' ? B.i2 : T2;
        if (dmg === 'snap2') SP.push(T(cx, 0, cz, 0, yaw));
        // drum + pinnacles + needle spire
        SP.add(cyl(a * 0.92, a * 0.95, 1.4, 8), T(0, top + 1.0, 0, 0, Math.PI / 8), sP(1));
        needleSpire(SP, T(0, top + 1.7, 0), a * 1.02, tall);
        if (dmg === 'snap2') {
          SP.pop();
          B.b2.push(T(cx, 0, cz, 0, yaw));
          B.b2.add(cyl(a * 0.92, a * 0.95, 1.4, 8), T(0, top + 1.0, 0, 0, Math.PI / 8), sP(1));
          snappedSpire(B.b2, T(0, top + 1.7, 0), a * 1.02, tall);
          B.b2.pop();
          // the fallen spire tip lying along the back wall walk
          B.b2.push(T(cx + 3.0, WALL_H + 1.1, cz, 0.2, 0, -(Math.PI / 2 - 0.18)));
          shingleRoof(B.b2, T(0, 0, 0, 0, Math.PI / 8), { r: a * 0.55, h: 4.6, rows: 6, seg: 8, color: 0x7a756d, color2: 0x68635c, rough: 0.9, flashing: FLASH });
          B.b2.pop();
          fires.push({ p: v3(cx, top + 3.4, cz), stage: 2, size: 4.5 });
        }
      } else {
        const bp = beacon(T2, 0, top + 0.45, 0, 1.25);
        const wp = bp.clone().applyAxisAngle(v3(0, 1, 0), yaw).add(v3(cx, 0, cz));
        (dmg === 'collapse2' ? stage2Beacons : beacons).push(wp);
      }
      if (dmg === 'collapse2') {
        T2.pop();
        yield;
        // collapsed top: jagged ring of broken courses, charred beams, rubble cone below
        const bb = B.b2;
        bb.push(T(cx, 0, cz, 0, yaw));
        const n = 22;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          const hh = 0.3 + Math.pow(bb.r(), 1.5) * 3.2 * (0.5 + 0.5 * Math.cos(ang * 2 + 1));
          const ws = 2 * a * Math.tan(Math.PI / n) * 1.05;
          stoneWall(bb, T(Math.sin(ang) * (a - 0.3), split, Math.cos(ang) * (a - 0.3), 0, ang), { len: ws, h: hh, thick: 0.6, courses: Math.max(1, Math.round(hh * 1.35)), stone: WA, stone2: WB, faces: 1 });
          if (bb.r() < 0.5) bb.add(chamferBox(ws * 0.8, 0.3, 0.5, 0.06), T(Math.sin(ang) * (a - 0.3), split + hh + 0.1, Math.cos(ang) * (a - 0.3), bb.r() - 0.5, ang, bb.r() - 0.5), charP);
        }
        emberRubble(bb, T(0, split + 0.3, 0), a - 0.5);
        // charred floor beams: resting across the stump rim, a few tipped in
        for (let k = 0; k < 6; k++) {
          const ang = bb.r() * Math.PI;
          const tip = k < 3 ? 0 : 0.5 + bb.r() * 0.3;
          bb.add(box(0.22, 0.22, a * 2.1), T((bb.r() - 0.5) * 1.2, split + 0.35 + (k < 3 ? 0.2 : 0), (bb.r() - 0.5) * 1.2, tip, ang, 0), k % 2 ? charP : woodDkP);
        }
        yield;
        // debris heaped against the tower foot (inside the plateau, never over the cliff)
        const inside = (lx: number, lz: number) => {
          const wx = cx + lx * Math.cos(yaw) + lz * Math.sin(yaw), wz = cz - lx * Math.sin(yaw) + lz * Math.cos(yaw);
          return wz < 11.5 / SCALE - 2.0 && Math.hypot(wx, wz) < 15 / SCALE;
        };
        rubbleHeap(bb, 0, 0, a + 1.4, 2.6, 1.8, 1.6, 90, inside);
        rubbleHeap(bb, -a - 0.8, 0, 0, 1.6, 2.4, 1.2, 50, inside);
        rubbleHeap(bb, a + 0.8, 0, -0.5, 1.6, 2.0, 1.1, 45, inside);
        // fallen masonry also lies on the stump floor
        rubbleHeap(bb, 0, split + 0.3, 0, a * 0.7, a * 0.7, 0.8, 18);
        bb.pop();
        fires.push({ p: v3(cx, split + 1.0, cz), stage: 2, size: 6 });
      }
      b.pop();
    };
    yield* flankTower(1, 1, 'beacon', 'collapse2');
    yield;
    yield* flankTower(-1, 1, 'beacon', 'collapse2');
    yield;
    yield* flankTower(1, -1, 'spire', null);
    yield;
    yield* flankTower(-1, -1, 'spire', 'snap2');
    yield;

    yield;
    // ---------------- gatehouse: twin square towers with pyramid spires, pointed arch, iron-banded doors
    const GZ = HALF;
    const GS = 3.6, GYS = 3.2; // arch span / springing height
    for (const sx of [-1, 1]) {
      yield;
      const tx = sx * 3.9, tz = GZ + 0.6, tw = 1.75;
      b.push(T(tx, 0, tz));
      b.add(cyl(tw * 1.55, tw * 1.75, 1.4, 4), T(0, 0.7, 0, 0, Math.PI / 4), sP(2));
      polyTower(b, { sides: 4, a: tw, aTop: tw - 0.1, y0: 1.4, h: 9.2, courses: 13, A: WA, B: WB });
      // corner buttresses climbing to pinnacles
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        if (i === 0 || i === 3) continue; // not into the passage
        b.push(T(Math.sin(a) * tw * 1.25, 1.4, Math.cos(a) * tw * 1.25, 0, a));
        for (let k = 0; k < 3; k++) b.add(chamferBox(0.6, 2.6, 0.9 - k * 0.22, 0.06), T(0, 1.3 + k * 2.6, 0.2 - k * 0.11), sP(k % 2));
        b.add(chamferBox(0.42, 1.4, 0.42, 0.05), T(0, 8.6, 0.05), sP(1));
        b.add(cone(0.32, 1.6, 4), T(0, 10.1, 0.05, 0, Math.PI / 4), sP(0));
        b.pop();
      }
      // machicolation, parapet, pyramid spire
      const top = 10.6;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        b.push(T(Math.sin(a) * (tw - 0.05), top, Math.cos(a) * (tw - 0.05), 0, a));
        for (let k = 0; k < 5; k++) b.add(chamferBox(0.32, 0.65, 0.6, 0.05), T(-tw + 0.4 + k * (tw * 2 - 0.8) / 4, -0.3, 0.05, -0.35), sP(2));
        b.pop();
      }
      b.add(chamferBox(tw * 2 + 0.8, 0.5, tw * 2 + 0.8, 0.06), T(0, top + 0.2, 0), sP(1));
      const ring = (MB: GeoBuilder, broken: boolean) => {
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          MB.push(T(Math.sin(a) * (tw + 0.2), 0, Math.cos(a) * (tw + 0.2), 0, a));
          (broken ? brokenMerlons : merlons)(MB, -tw - 0.3, tw + 0.3, top + 0.45, 0, 0.85);
          MB.pop();
        }
      };
      if (sx > 0) ring(b, false);
      else for (const [MB, br] of [[B.i1, false], [B.b1, true]] as const) { MB.push(T(tx, 0, tz)); ring(MB, br); MB.pop(); }
      b.add(cyl(tw * 1.1, tw * 1.2, 0.6, 4), T(0, top + 0.75, 0, 0, Math.PI / 4), sP(1));
      {
        // the left gate spire snaps at stage 2: a charred stub on the tower, the tip toppled onto the gate apron
        const RB = sx < 0 ? B.i2 : b;
        if (sx < 0) RB.push(T(tx, 0, tz));
        shingleRoof(RB, T(0, top + 1.0, 0, 0, Math.PI / 4), { r: tw * 1.45, h: 5.4, rows: 9, seg: 4, color: ROOF, color2: ROOF2, rough: 0.8, flashing: FLASH, overhang: 0.2 });
        RB.add(cyl(0.04, 0.06, 1.3, 6), T(0, top + 6.9, 0), ironP);
        RB.add(octa(0.12), T(0, top + 7.5, 0, 0, 0, 0, 1, 1.6, 1), { c: 0x2a1406, e: 2.4, ec: HEART });
        if (sx < 0) {
          RB.pop();
          const bb = B.b2;
          bb.push(T(tx, 0, tz));
          const hh = 1.5;
          shingleRoof(bb, T(0, top + 1.0, 0, 0, Math.PI / 4), { r: tw * 1.45, h: hh * 1.9, rows: 3, seg: 4, color: 0x5e5952, color2: 0x524d47, rough: 0.9, flashing: FLASH, overhang: 0.2 });
          // splintered rafters sticking out of the jagged break, glowing embers inside
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2, rr = tw * 0.62;
            const l = 0.5 + bb.r() * 1.3;
            bb.add(box(0.16, l, 0.12), T(Math.sin(a) * rr, top + 1.0 + hh - 0.1 + l / 2, Math.cos(a) * rr, (bb.r() - 0.5) * 0.7, a, (bb.r() - 0.5) * 0.7), i % 3 ? charP : woodDkP);
          }
          emberRubble(bb, T(0, top + 1.0 + hh - 0.25, 0), tw * 0.62);
          bb.pop();
          // toppled spire tip lying on the breach rubble in front of the gate
          bb.push(T(tx - 1.3, 1.25, tz + 1.7, 0.1, 0.25, Math.PI / 2 + 0.22));
          shingleRoof(bb, T(0, 0, 0, 0, Math.PI / 4), { r: tw * 0.85, h: 3.4, rows: 6, seg: 4, color: 0x7a756d, color2: 0x68635c, rough: 0.9, flashing: FLASH });
          bb.pop();
          fires.push({ p: v3(tx, top + 2.3, tz), stage: 2, size: 3 });
        }
      }
      // glowing lancets facing out
      gothicWindow(b, T(0, 7.2, tw + 0.02), 0.5, 1.4, false);
      gothicWindow(b, T(sx * (tw + 0.02), 7.2, 0, 0, sx * Math.PI / 2), 0.5, 1.4, false);
      banner(b, T(0, 5.6, tw + 0.3), { w: 1.25, h: 4.2, ...bannerOpts });
      b.pop();
      if (sx < 0) fires.push({ p: v3(tx, top + 1.2, tz + 1), stage: 1, size: 2.5 });
    }
    // gate block with a pointed arch opening (extruded wall with an arch-shaped hole)
    {
      const W = 6.2, H = 9.6, D = 2.6;
      const outer = new THREE.Shape();
      outer.moveTo(-W / 2, 0); outer.lineTo(W / 2, 0); outer.lineTo(W / 2, H); outer.lineTo(-W / 2, H); outer.closePath();
      const hole = archShape(GS, GYS);
      outer.holes.push(new THREE.Path(hole.getPoints(24)));
      const g = new THREE.ExtrudeGeometry(outer, { depth: D, bevelEnabled: false, curveSegments: 12 });
      b.add(g, T(0, 0, GZ - D / 2 + 0.6), { c: WB, r: 0.92, j: 0.05 });
      // coursed facing above the arch
      stoneWall(b, T(0, GYS + GS * 0.87 + 0.6, GZ + 0.62 + 0.75), { len: W - 0.4, h: H - (GYS + GS * 0.87 + 0.6), thick: 1.5, courses: 6, stone: WA, stone2: WB, faces: 1 });
      for (const sx of [-1, 1]) stoneWall(b, T(sx * (GS / 2 + 0.6), 0, GZ + 0.62 + 0.75), { len: 1.0, h: GYS, thick: 1.5, courses: 5, stone: WA, stone2: WB, faces: 1 });
      archVoussoirs(b, GS, GYS, GZ + 1.75, false);
      b.add(chamferBox(0.6, 0.75, 0.6, 0.05), T(0, GYS + GS * 0.87 + 0.35, GZ + 1.8), goldP);
      // glowing forge-light passage behind (furnace glow from the courtyard)
      const pg = new THREE.ShapeGeometry(archShape(GS, GYS), 12);
      b.add(pg, T(0, 0, GZ - 0.5), { c: 0x2a1406, e: 1.3, ec: 0xff8a30 });
      // portcullis, raised: teeth showing under the arch
      for (let k = -3; k <= 3; k++) b.add(box(0.1, 2.2, 0.1), T(k * 0.48, GYS + 1.8, GZ + 1.15), ironP);
      for (let k = 0; k < 3; k++) b.add(box(GS, 0.09, 0.1), T(0, GYS + 1.0 + k * 0.7, GZ + 1.15), ironP);
      for (let k = -3; k <= 3; k++) b.add(cone(0.07, 0.35, 4), T(k * 0.48, GYS + 0.55, GZ + 1.15, Math.PI), ironP);
      // iron-banded oak doors swung open
      for (const sx of [-1, 1]) {
        b.push(T(sx * GS / 2, 0.1, GZ + 1.5, 0, sx * 1.25));
        const dw = GS / 2 - 0.05, dh = GYS + 0.9;
        b.add(chamferBox(dw, dh, 0.18, 0.03), T(-sx * dw / 2, dh / 2, 0), woodDkP);
        for (let k = 0; k < 5; k++) b.add(box(0.06, dh, 0.2), T(-sx * (0.18 + k * dw / 5), dh / 2, 0), woodP);
        for (const yy of [0.5, dh * 0.45, dh - 0.5]) {
          b.add(box(dw, 0.14, 0.24), T(-sx * dw / 2, yy, 0), ironP);
          for (let k = 0; k < 6; k++) b.add(sphere(0.04, 0), T(-sx * (0.12 + k * dw / 6), yy, 0.13), ironHiP);
        }
        b.add(torus(0.14, 0.03, 4, 10), T(-sx * (dw - 0.3), dh * 0.45, 0.2), ironHiP);
        b.pop();
      }
      // machicolation, parapet and merlons over the gate
      for (let k = 0; k < 8; k++) b.add(chamferBox(0.35, 0.6, 0.6, 0.05), T(-2.8 + k * 0.8, H - 0.3, GZ + 1.95, -0.4), sP(2));
      b.add(chamferBox(W + 0.4, 0.5, D + 0.8, 0.06), T(0, H + 0.2, GZ + 0.6), sP(1));
      merlons(b, -W / 2, W / 2, H + 0.45, GZ + 1.75, 0.85);
      // heraldic iron shield with the glowing Heart
      b.add(chamferBox(1.1, 1.3, 0.15, 0.05), T(0, GYS + GS * 0.87 + 1.6, GZ + 2.0), ironP);
      b.add(octa(0.32), T(0, GYS + GS * 0.87 + 1.6, GZ + 2.1, 0, 0, 0, 1, 1.4, 0.3), { c: 0x2a1406, e: 3, ec: HEART });
    }
    yield;
    // ---------------- cliff approach: the plateau ends ~5 m above the road just past the gate
    // (FORTRESS.h=6 vs road ≈1.1 at local z≈11.5). A buttressed bastion face retains the cliff,
    // a corbelled balcony carries the lowered drawbridge, and twin stair flights run down to the road.
    const CLIFF = 11.5 / SCALE, DROP = 4.9 / SCALE, BOT = -DROP - 1.2;
    const LZ0 = CLIFF - 0.4, LZ1 = CLIFF + 2.0; // balcony
    // bastion face (outer face +z at the cliff line), down below road level
    stoneWall(b, T(0, BOT, CLIFF - 0.6), { len: 19, h: -BOT, thick: 1.2, courses: 9, stone: WA, stone2: WB, faces: 1 });
    for (const bx of [-8.6, -2.6, 2.6, 8.6]) buttress(b, T(bx, BOT, CLIFF), -BOT - 0.4, 1.5, 0.9);
    // balcony: slab on deep corbels, parapet with merlons on its flanks
    b.add(chamferBox(5.4, 0.5, LZ1 - LZ0, 0.06), T(0, -0.15, (LZ0 + LZ1) / 2), sP(1));
    for (let k = 0; k < 6; k++) for (const zz of [LZ1 - 0.4]) b.add(chamferBox(0.45, 1.4, 1.0, 0.05), T(-2.3 + k * 0.92, -1.05, zz - 0.3, 0.5), sP(2));
    // lowered drawbridge from the gate onto the balcony, chains to the gate block
    b.push(T(0, 0.2, GZ + 2.1, 0.03));
    for (let k = -4; k <= 4; k++) b.add(chamferBox(0.38, 0.16, 2.6, 0.03), T(k * 0.39, 0, 0), b.r() < 0.5 ? woodP : woodDkP);
    for (const zz of [-0.8, 0.8]) b.add(box(3.6, 0.06, 0.14), T(0, 0.1, zz), ironP);
    b.pop();
    for (const sx of [-1, 1]) chain(b, v3(sx * 1.7, 0.4, GZ + 3.2), v3(sx * 1.7, 6.6, GZ + 2.0), 0.4, 0.24, { c: IRON_HI, r: 0.45, m: 0.9 });
    // twin flights down to the road, leaving the centre lane open for the road's end
    const NST = 12, TREAD = 0.72, RISE = DROP / NST, FW = 2.3, FX = 4.15;
    for (const sx of [-1, 1]) {
      yield;
      // upper landing linking the balcony to the flight
      b.add(chamferBox(FW + 0.4, -BOT, LZ1 - LZ0 + 0.2, 0.06), T(sx * FX, BOT / 2, (LZ0 + LZ1) / 2), sP(2));
      b.add(chamferBox(FW + 0.4, 0.2, LZ1 - LZ0 + 0.2, 0.04), T(sx * FX, 0.0, (LZ0 + LZ1) / 2), sP(1));
      for (let k = 0; k < NST; k++) {
        const top = -RISE * (k + 1);
        const zc = LZ1 + TREAD * (k + 0.5);
        b.add(chamferBox(FW, top - BOT, TREAD + 0.02, 0.05), T(sx * FX, (top + BOT) / 2, zc), sP(k % 3 === 0 ? 2 : b.r() < 0.5 ? 0 : 1));
        // outer parapet stepping down with the flight
        b.add(chamferBox(0.42, 1.0, TREAD + 0.04, 0.05), T(sx * (FX + FW / 2 + 0.21), top + 0.5, zc), sP(1));
        b.add(chamferBox(0.5, 0.12, TREAD + 0.08, 0.03), T(sx * (FX + FW / 2 + 0.21), top + 1.06, zc), sP(2));
        if (k % 4 === 1) b.add(cone(0.06, 0.45, 4), T(sx * (FX + FW / 2 + 0.21), top + 1.35, zc), ironP);
      }
      // newel piers with braziers: top of the flight and at the road
      const zBot = LZ1 + TREAD * NST + 0.4;
      b.add(chamferBox(0.9, 1.6, 0.9, 0.06), T(sx * (FX + FW / 2 + 0.25), -DROP + 0.8, zBot), sP(0));
      beacons.push(brazier(b, sx * (FX + FW / 2 + 0.25), -DROP + 1.6, zBot, 1.1));
      beacons.push(brazier(b, sx * 2.35, 0.1, LZ1 - 0.5, 1.2));
      banner(b, T(sx * 6.4, -0.4, CLIFF + 0.25), { w: 1.1, h: 3.4, ...bannerOpts });
    }

    yield;
    // ---------------- the keep
    const K = 4.2, KH = 15;
    b.add(chamferBox(K * 2 + 1.4, 1.2, K * 2 + 1.4, 0.12), T(0, 0.6, 0), sP(2, true));
    for (let i = 0; i < 4; i++) {
      yield;
      const a = i * Math.PI / 2;
      stoneWall(b, T(Math.sin(a) * K, 1.0, Math.cos(a) * K, 0, a), { len: K * 2, h: KH - 1, thick: 1.0, courses: 20, stone: KA, stone2: KB, faces: 1 });
      b.push(T(Math.sin(a) * (K + 0.45), 0, Math.cos(a) * (K + 0.45), 0, a));
      if (i === 0) {
        // front: great door, lancets and the rose window
        const dg = new THREE.ShapeGeometry(archShape(1.8, 1.6), 10);
        b.add(dg, T(0, 1.2, 0.02), { c: 0x2a1406, e: 1.5, ec: 0xff8a30 });
        archVoussoirs(b, 1.8, 2.8, 0.12, true);
        gothicWindow(b, T(-2.3, 5.4, 0.05), 0.85, 3.2);
        gothicWindow(b, T(2.3, 5.4, 0.05), 0.85, 3.2);
        b.push(T(0, 10.0, 0.12));
        b.add(cyl(1.45, 1.45, 0.1, 24), T(0, 0, -0.05, Math.PI / 2), winP);
        b.add(torus(1.5, 0.18, 6, 28), T(), sP(1, true));
        b.add(torus(0.6, 0.1, 5, 20), T(0, 0, 0.05), sP(1, true));
        for (let k = 0; k < 8; k++) b.add(box(0.09, 1.5, 0.12), T(0, 0, 0.05, 0, 0, (k / 8) * Math.PI), sP(1, true));
        for (let k = 0; k < 8; k++) { const ak = (k / 8) * Math.PI * 2; b.add(torus(0.36, 0.05, 4, 10), T(Math.cos(ak) * 1.0, Math.sin(ak) * 1.0, 0.05), sP(1, true)); }
        b.add(sphere(0.32, 1), T(0, 0, 0.1), { c: 0x2a1406, e: 2.6, ec: HEART, smooth: true });
        b.pop();
        // pointed gable over the rose window
        for (const sx of [-1, 1]) b.add(chamferBox(0.4, 3.4, 0.5, 0.05), T(sx * 1.1, 12.6, 0.15, 0, 0, sx * 0.85), sP(0, true));
        for (let k = 0; k < 4; k++) b.add(cone(0.08, 0.3, 4), T(-1.9 + k * 0.6, 11.3 + Math.min(k, 3 - k) * 0.85 + 0.6, 0.3, 0.6), sP(1, true));
      } else {
        gothicWindow(b, T(-2.0, 5.2, 0.05), 0.8, 2.8);
        gothicWindow(b, T(2.0, 5.2, 0.05), 0.8, 2.8);
        banner(b, T(0, 13.6, 0.3), { w: 1.5, h: 5.2, ...bannerOpts });
      }
      // stepped buttresses at the corners and between the windows
      for (const bx of [-K + 0.25, K - 0.25]) buttress(b, T(bx, 1.0, 0), 10.5, 1.3, 0.65, true);
      b.pop();
    }
    yield;
    // flying buttresses on the flanks: free-standing piers with pinnacles, arched flyers to the keep wall
    for (const sx of [-1, 1]) for (const fz of [-2.4, 2.4]) {
      yield;
      const px = sx * (K + 3.1);
      b.push(T(px, 0, fz));
      b.add(chamferBox(1.2, 1.0, 1.4, 0.08), T(0, 0.5, 0), sP(2, true));
      for (let k = 0; k < 3; k++) b.add(chamferBox(0.85 - k * 0.1, 3.0, 1.0 - k * 0.1, 0.06), T(0, 1.0 + k * 3.0 + 1.5, 0), sP(k % 2, true));
      b.add(chamferBox(0.5, 1.6, 0.5, 0.05), T(0, 11.0, 0), sP(1, true));
      b.add(cone(0.38, 2.0, 4), T(0, 12.8, 0, 0, Math.PI / 4), sP(0, true));
      for (let k = 0; k < 3; k++) for (const q of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) b.add(cone(0.05, 0.2, 4), T(Math.sin(q) * 0.2, 12.1 + k * 0.5, Math.cos(q) * 0.2, 0.9, q), sP(0, true));
      b.pop();
      // flyer: sloped coping + arched underside of voussoirs
      const x0 = px - sx * 0.45, y0 = 9.6, x1 = sx * (K + 0.3), y1 = 12.0;
      const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
      b.add(chamferBox(len, 0.55, 0.55, 0.06), T((x0 + x1) / 2, (y0 + y1) / 2 + 0.2, fz, 0, 0, ang), sP(0, true));
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const xx = x0 + (x1 - x0) * t, yy = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 1.3 - 0.4;
        b.add(chamferBox(0.42, 0.6, 0.5, 0.04), T(xx, yy, fz, 0, 0, ang + (t - 0.5) * 1.6 * sx), sP(1, true));
      }
    }
    b.add(chamferBox(K * 2 + 0.6, 0.4, K * 2 + 0.6, 0.05), T(0, KH + 0.2, 0), sP(1, true));
    yield;
    // keep top: corbels, parapet, merlons
    for (let i = 0; i < 4; i++) {
      yield;
      const a = i * Math.PI / 2;
      b.push(T(Math.sin(a) * (K + 0.45), KH, Math.cos(a) * (K + 0.45), 0, a));
      for (let k = 0; k < 10; k++) b.add(chamferBox(0.4, 0.75, 0.6, 0.05), T(-K + 0.4 + k * 0.85, -0.3, 0.1, -0.35), sP(2, true));
      b.add(chamferBox(K * 2 + 1.4, 0.6, 0.6, 0.05), T(0, 0.5, 0.2), sP(0, true));
      merlons(b, -K - 0.7, K + 0.7, 0.8, 0.2, 1.0);
      b.pop();
    }
    yield;
    // corner turrets of the keep: corbelled octagonal bartizans with needle spires
    for (let i = 0; i < 4; i++) {
      yield;
      const a = i * Math.PI / 2 + Math.PI / 4;
      const cx = Math.sin(a) * (K * 1.414 + 0.1), cz = Math.cos(a) * (K * 1.414 + 0.1);
      const front = cz > 0;
      const th = front ? 3.4 : cx < 0 ? 7.2 : 4.6, rh = front ? 5.0 : cx < 0 ? 10.5 : 7.0;
      const snap = front && cx < 0;
      b.push(T(cx, KH - 2.6, cz));
      for (let k = 0; k < 4; k++) b.add(cyl(1.2 - k * 0.14 + 0.14, 1.2 - k * 0.14, 0.5, 8), T(0, -k * 0.5, 0, 0, Math.PI / 8), sP(k % 2 ? 1 : 2, true));
      stoneRing(b, { r: 1.2, y0: 0.25, h: th, courses: Math.round(th * 1.5), blocks: 8, sides: 8, depth: 0.3, stone: KA, stone2: KB });
      b.add(box(0.2, 0.9, 0.1), T(Math.sin(a) * 1.12, th * 0.55, Math.cos(a) * 1.12, 0, a), winP);
      b.add(cyl(1.42, 1.2, 0.35, 8), T(0, th + 0.4, 0, 0, Math.PI / 8), sP(1, true));
      b.pop();
      if (snap) {
        B.i2.push(T(cx, KH - 2.6, cz)); needleSpire(B.i2, T(0, th + 0.55, 0), 1.4, rh); B.i2.pop();
        B.b2.push(T(cx, KH - 2.6, cz)); snappedSpire(B.b2, T(0, th + 0.55, 0), 1.4, rh); B.b2.pop();
        fires.push({ p: v3(cx, KH - 2.6 + th + 1.6, cz), stage: 2, size: 3.5 });
      } else {
        b.push(T(cx, KH - 2.6, cz)); needleSpire(b, T(0, th + 0.55, 0), 1.4, rh); b.pop();
      }
    }
    fires.push({ p: v3(2.6, KH + 0.9, 2.6), stage: 2, size: 3 });

    yield;
    // ---------------- reactor pedestal on the keep roof
    PY = KH + 0.4;
    b.add(lathe([[2.5, 0], [2.5, 0.4], [2.1, 0.6], [1.8, 1.2], [1.45, 1.4], [1.65, 1.6], [1.25, 1.7], [0.2, 1.7]], 8), T(0, PY, 0, 0, Math.PI / 8), sP(1, true));
    b.add(torus(2.1, 0.1, 4, 32), T(0, PY + 0.62, 0, Math.PI / 2), goldP);
    b.add(torus(1.62, 0.08, 4, 28), T(0, PY + 1.62, 0, Math.PI / 2), goldP);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      glyph(b, T(Math.sin(a) * 2.0, PY + 0.85, Math.cos(a) * 2.0, -0.45, a), 0.42, 300 + k, { c: 0x1a0a04, e: 2.4, ec: HEART });
    }
    // four iron claws gripping the crystal
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      b.push(T(0, PY + 1.6, 0, 0, a));
      b.add(chamferBox(0.34, 0.34, 1.3, 0.05), T(0, 0.2, 1.1, 0.5), { c: 0x3a3438, r: 0.45, m: 0.9, h: 0.5 });
      b.add(chamferBox(0.28, 2.8, 0.28, 0.05), T(0, 1.7, 1.65, -0.1), { c: 0x3a3438, r: 0.45, m: 0.9, h: 0.5 });
      b.add(cone(0.18, 1.3, 4), T(0, 3.5, 1.35, -0.6), ironHiP);
      b.add(sphere(0.2, 1), T(0, 0.3, 1.6), goldP);
      b.pop();
    }

    yield;
    // ---------------- the forges: furnace houses with towering brick chimneys (back of the courtyard)
    for (const sx of [-1, 1]) {
      yield;
      const fx = sx * 5.4, fz = -6.6;
      b.push(T(fx, 0.1, fz));
      stoneWall(b, T(0, 0, 0.9), { len: 3.6, h: 3.2, thick: 0.8, courses: 5, stone: KA, stone2: KB, faces: 1 });
      stoneWall(b, T(1.6, 0, -0.2, 0, Math.PI / 2), { len: 2.4, h: 3.2, thick: 0.8, courses: 5, stone: KA, stone2: KB, faces: 1 });
      stoneWall(b, T(-1.6, 0, -0.2, 0, -Math.PI / 2), { len: 2.4, h: 3.2, thick: 0.8, courses: 5, stone: KA, stone2: KB, faces: 1 });
      b.add(box(3.6, 3.2, 2.0), T(0, 1.6, -0.3), { c: 0x2a2420, r: 1 });
      // furnace mouth: pointed arch glowing white-orange
      b.add(new THREE.ShapeGeometry(archShape(1.1, 0.8), 8), T(0, 0.3, 1.32), { c: 0x401000, e: 3.6, ec: 0xff7a20 });
      archVoussoirs(b, 1.1, 1.1, 1.3, true);
      // sloped slate roof
      b.add(chamferBox(4.2, 0.18, 3.2, 0.04), T(0, 3.5, 0.1, -0.32), { c: ROOF, r: 0.7, j: 0.15 });
      // anvil + quench trough
      b.add(chamferBox(0.7, 0.5, 0.35, 0.04), T(1.0, 0.45, 2.1), ironHiP);
      b.add(chamferBox(0.35, 0.4, 0.3, 0.03), T(1.0, 0.2, 2.1), woodDkP);
      b.add(chamferBox(1.2, 0.5, 0.6, 0.04), T(-1.0, 0.25, 2.2), woodDkP);
      b.add(box(1.0, 0.04, 0.45), T(-1.0, 0.48, 2.2), { c: 0x10161a, r: 0.15 });
      // chimney
      const CH = 18.5;
      b.push(T(0, 0, -0.9));
      b.add(chamferBox(2.0, 1.4, 2.0, 0.08), T(0, 3.8, 0), sP(1, true));
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        const yb = 4.5, hb = CH - yb;
        b.push(T(Math.sin(a) * 0.78, yb, Math.cos(a) * 0.78, 0, a));
        stoneWall(b, T(0, 0, 0, -0.012), { len: 1.6, h: hb, thick: 0.4, courses: Math.round(hb * 2.4), blockLen: 0.42, stone: BRICK, stone2: BRICK2, faces: 1 });
        b.pop();
      }
      b.add(box(1.4, CH - 4.5, 1.4), T(0, (CH + 4.5) / 2, 0), { c: 0x2a1c16, r: 1 });
      for (let k = 0; k < 5; k++) {
        const yy = 6.5 + k * 2.6;
        b.add(chamferBox(1.82, 0.16, 1.82, 0.03), T(0, yy, 0), ironP);
        for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + Math.PI / 4; b.add(sphere(0.05, 0), T(Math.sin(a) * 1.25, yy, Math.cos(a) * 1.25), ironHiP); }
      }
      // flared crown with an ember-lit throat
      b.add(chamferBox(2.0, 0.35, 2.0, 0.05), T(0, CH + 0.1, 0), sP(2, true));
      for (let q = 0; q < 4; q++) {
        const a = q * Math.PI / 2;
        b.add(chamferBox(1.9, 0.5, 0.25, 0.04), T(Math.sin(a) * 0.85, CH + 0.5, Math.cos(a) * 0.85, 0, a), sP(1, true));
        b.add(cone(0.08, 0.6, 4), T(Math.sin(a + Math.PI / 4) * 1.15, CH + 0.8, Math.cos(a + Math.PI / 4) * 1.15), ironP);
      }
      b.add(box(1.3, 0.1, 1.3), T(0, CH + 0.35, 0), { c: 0x300a00, e: 3.2, ec: 0xff5a14 });
      b.pop();
      b.pop();
      chimneys.push(v3(fx, 0.1 + CH + 0.6, fz - 0.9));
      beacons.push(v3(fx, 0.5, fz + 1.4));
    }

    yield;
    // ---------------- courtyard dressing: well, barrels, crates, ore carts, braziers
    for (let i = 0; i < 14; i++) {
      const px = (b.r() < 0.5 ? -1 : 1) * (5.4 + b.r() * 2.4), pz = -2.5 + b.r() * 9;
      if (b.r() < 0.5) {
        b.add(lathe([[0.3, 0], [0.38, 0.4], [0.3, 0.8]], 8), T(px, 0.1, pz), woodP);
        b.add(torus(0.36, 0.03, 3, 10), T(px, 0.3, pz, Math.PI / 2), ironP);
        b.add(torus(0.36, 0.03, 3, 10), T(px, 0.6, pz, Math.PI / 2), ironP);
      } else b.add(chamferBox(0.7, 0.7, 0.7, 0.05), T(px, 0.45, pz, 0, b.r()), woodP);
    }
    for (const sx of [-1, 1]) {
      yield;
      b.push(T(sx * 6.6, 0.1, -3.2, 0, sx * 0.3));
      b.add(chamferBox(1.0, 0.55, 1.5, 0.05), T(0, 0.6, 0), woodDkP);
      for (const zz of [-0.5, 0.5]) for (const xs of [-1, 1]) b.add(cyl(0.22, 0.22, 0.08, 8), T(xs * 0.55, 0.25, zz, 0, 0, Math.PI / 2), ironP);
      for (let k = 0; k < 6; k++) b.add(octa(0.18), T((b.r() - 0.5) * 0.6, 0.95, (b.r() - 0.5) * 1.0, b.r(), b.r()), { c: 0x2a2228, r: 0.4, m: 0.6, e: k % 3 === 0 ? 1.8 : 0, ec: 0xff7a22 });
      b.pop();
    }
    b.push(T(-5.4, 0.1, 6.0));
    stoneRing(b, { r: 0.8, y0: 0, h: 0.8, courses: 2, blocks: 9, depth: 0.25, stone: WA, stone2: WB });
    b.add(cyl(0.6, 0.6, 0.05, 12), T(0, 0.6, 0), { c: 0x0a1418, r: 0.1 });
    for (const sx of [-1, 1]) b.add(box(0.14, 1.6, 0.14), T(sx * 0.75, 1.3, 0), woodDkP);
    b.add(cone(1.1, 0.8, 4), T(0, 2.4, 0, 0, Math.PI / 4), { c: ROOF2, r: 0.8 });
    b.pop();
    for (const [bx, bz] of [[-5.5, 5.2], [5.5, 5.2]] as const) beacons.push(brazier(b, bx, 0.1, bz, 1));
  };
  const kitted = kitReady();
  KIT_ON = kitted;
  try {
    // other code never runs with KIT_ON set: it is cleared for the pause between slices
    for (const g = buildMasonry(); !g.next().done;) { KIT_ON = false; yield; KIT_ON = kitted; }
  } finally { KIT_ON = false; }

  // ---------------- meshes
  const mat = structureMaterial();
  const st = newState();
  st.phase = 0;
  const mk = function* (g: GeoBuilder, visible = true): Generator<void, THREE.Mesh> {
    const m = new THREE.Mesh(yield* g.buildJob(), mat);
    m.userData.st = st;
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    m.visible = visible;
    group.add(m);
    return m;
  };
  yield;
  const statics = yield* mk(B.s);
  const intact1 = yield* mk(B.i1), broken1 = yield* mk(B.b1, false);
  const intact2 = yield* mk(B.i2), broken2 = yield* mk(B.b2, false);
  yield;
  // 240k triangles, twice with its shadow: far away and in the shadow map a third of them will do
  const far = new FarShapes(0.3, 0.6), shaped = [statics, intact1, broken1, intact2, broken2];
  for (const m of shaped) yield* far.addJob(m);
  /** Rebuild the masonry from kit tiles and swap the geometry of the five masonry meshes in place. */
  const rebuildWithKit = () => {
    const n = [fires.length, beacons.length, stage2Beacons.length, chimneys.length];
    B = { s: mkB(7), i1: mkB(31), b1: mkB(32), i2: mkB(33), b2: mkB(34) };
    b = B.s;
    KIT_ON = true;
    try { runNow(buildMasonry()); } finally { KIT_ON = false; }
    fires.length = n[0]; beacons.length = n[1]; stage2Beacons.length = n[2]; chimneys.length = n[3];
    for (const [m, g] of [[statics, B.s], [intact1, B.i1], [broken1, B.b1], [intact2, B.i2], [broken2, B.b2]] as const) {
      far.drop(m); m.geometry.dispose(); m.geometry = g.build(); far.add(m);
    }
  };

  // ---------------- CC0 kit dressing (KayKit): courtyard props, kit rubble in the breaches and at the
  // collapsed towers. Built once the kit has loaded: three extra meshes (static, stage-1, stage-2).
  void loadKit();
  let kitV = kitted ? kitWorldVersion() : -1;
  let kitMeshes: THREE.Mesh[] = [];
  const dressKit = () => {
    for (const m of kitMeshes) { far.drop(m); group.remove(m); m.geometry.dispose(); }
    const KS = mkB(71), K1 = mkB(72), K2 = mkB(73);
    // courtyard life: barrels, crates, kegs and a weapon rack inside the gate; a forge by the keep
    const props: [Parameters<typeof kitAdd>[1], number, number, number, number][] = [
      ['barrel', 5.4, 6.4, 0.3, 0.9], ['barrel', 6.2, 6.9, 1.2, 0.9], ['crate', 6.8, 5.9, 0.4, 0.8], ['d_keg', -6.0, 6.6, 0.8, 0.85],
      ['weaponrack', -5.2, 7.2, 0, 1.3], ['crate', -6.7, 5.7, 1.0, 0.75], ['stone_pile', 6.6, -6.4, 0.5, 1.6], ['barrel', -6.8, -6.0, 0.2, 0.9],
    ];
    for (const [id, x, z, ry, h] of props) kitAdd(KS, id, x, 0.15, z, ry, { h });
    // weathered rocks bedding the plateau foot outside the walls (inside the cliff line)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const rr = HALF + 2.6 + (i % 3) * 0.4;
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
      if (z > 11.5 / SCALE - 1.5 || (Math.abs(x) < 5 && z > 0)) continue;
      kitAdd(KS, (['rock_a', 'rock_b', 'rock_c'] as const)[i % 3], x, 0, z, a * 3, { w: 1.2 + (i % 4) * 0.35 });
    }
    // stage 1: spill of dressed masonry through the side breach
    kitAdd(K1, 'd_rubble', -HALF - 2.0, 0, 2.6, 0.4, { w: 3.6 });
    kitAdd(K1, 'd_rubble_half', -HALF + 1.6, 0, 2.2, 2.0, { w: 2.6 });
    kitAdd(K1, 'd_rubble_half', -HALF - 1.2, 0, 4.8, 1.1, { w: 2.0 });
    // stage 2: front breach + the two collapsed front corner towers
    kitAdd(K2, 'd_rubble', -6.6, 0, HALF + 1.6, 3.0, { w: 3.4 });
    kitAdd(K2, 'd_rubble_half', -7.4, 0, HALF - 1.6, 0.6, { w: 2.4 });
    for (const sx of [-1, 1]) {
      kitAdd(K2, 'd_rubble', sx * (HALF + 2.2), 0, HALF - 2.4, sx * 0.8, { w: 3.6 });
      kitAdd(K2, 'd_rubble_half', sx * (HALF - 2.6), 0, HALF - 3.4, sx * 2.1, { w: 2.4 });
    }
    const mkK = (g: GeoBuilder) => {
      const m = new THREE.Mesh(g.build(), mat);
      m.userData.st = st;
      m.castShadow = shadows; m.receiveShadow = shadows;
      group.add(m); far.add(m);
      return m;
    };
    kitMeshes = [mkK(KS), mkK(K1), mkK(K2)];
  };
  if (kitted) { dressKit(); yield; }

  // ---------------- Foundry Heart (own material: pulse, veins, cracks, damage flicker)
  const uLives = uniform(1);
  const uDmg = uniform(0);
  const heartMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0.1 });
  {
    const p = positionLocal;
    const healthy = vec3(1.0, 0.48, 0.1), hurt = vec3(1.0, 0.1, 0.03);
    const col = mix(hurt, healthy, uLives);
    const pulse = float(0.75).add(sin(uTime.mul(mix(float(6.0), float(1.8), uLives))).mul(0.25));
    const flick = mx_noise_float(vec3(uTime.mul(9), 0, 0)).mul(uDmg).mul(1.2);
    const veins = float(1).sub(smoothstep(0.0, 0.08, abs(mx_noise_float(p.mul(1.6).add(vec3(0, uTime.mul(0.3), 0))))));
    const cracks = float(1).sub(smoothstep(0.0, 0.05, abs(mx_noise_float(p.mul(2.7)).add(0.15)))).mul(smoothstep(0.1, 0.9, uDmg));
    const fres = float(1).sub(abs(normalView.dot(positionViewDirection))).pow(2);
    heartMat.colorNode = col.mul(0.6);
    const glow = col.mul(float(0.9).add(veins.mul(2.4)).add(fres.mul(1.4))).mul(pulse).mul(float(1).sub(flick).max(0.15));
    heartMat.emissiveNode = mix(glow, vec3(0.02, 0.005, 0.0), cracks.mul(0.92));
  }
  const heart = new THREE.Group();
  heart.position.set(0, PY + 4.8, 0);
  heart.scale.setScalar(1.35);
  group.add(heart);
  const hb = new GeoBuilder(11); hb.aoBase = -100;
  hb.add(crystal(1.05, 4.6, 6, 0.32), T(0, -2.0, 0), { c: 0xffffff, r: 0.15, smooth: false });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    hb.add(crystal(0.38, 1.8 + (k % 2) * 0.6, 6, 0.35), T(Math.sin(a) * 0.55, -1.7, Math.cos(a) * 0.55, Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55), { c: 0xffffff, r: 0.15 });
  }
  const heartMesh = new THREE.Mesh(hb.build(), heartMat);
  heart.add(heartMesh);
  // containment rings (spin)
  const rings: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const rb = new GeoBuilder(20 + k); rb.aoBase = -100;
    const rr = 2.3 - k * 0.35;
    rb.add(torus(rr, 0.09, 6, 48), T(0, 0, 0, Math.PI / 2), { c: k === 1 ? 0x3a3438 : OLDGOLD, r: 0.35, m: 1 });
    rb.add(torus(rr, 0.03, 3, 48), T(0, 0.12, 0, Math.PI / 2), { c: 0x2a1406, e: 2.6, ec: HEART });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      rb.add(chamferBox(0.26, 0.4, 0.26, 0.05), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), { c: 0x3a3438, r: 0.4, m: 1 });
      rb.add(octa(0.1), T(Math.sin(a) * (rr + 0.18), 0, Math.cos(a) * (rr + 0.18), 0, a), { c: 0x2a1406, e: 3, ec: HEART });
    }
    const m = new THREE.Mesh(rb.build(), mat);
    m.userData.st = st;
    m.castShadow = shadows;
    m.rotation.set(0.35 * (k - 1), 0, 0.25 * (k === 2 ? -1 : 1));
    heart.add(m);
    rings.push(m);
  }
  const light = new Lamp(HEART, 120, 48, 1.6);
  light.position.set(0, PY + 4, 0);
  group.add(light);

  // ---------------- particles: flame tongues, embers, smoke, heart glow
  const flames = new SpritePool(420, false, 0.7, 'flame');
  flames.gravity = -1.5; flames.drag = 0.8;
  const embers = new SpritePool(300, true, 0.6);
  embers.gravity = -0.6; embers.drag = 0.93;
  const smoke = new SpritePool(400, false, 0.95, 'smoke');
  smoke.gravity = -0.5; smoke.drag = 0.985; smoke.alpha = 0.75; smoke.windX = 1.1; smoke.windZ = -0.5;
  const glow = new SpritePool(4, true, 1.0);
  group.add(flames.sprite, embers.sprite, smoke.sprite, glow.sprite);
  group.userData.pools = { flames, embers, smoke };
  const cFlame = new THREE.Color(), cSmoke = new THREE.Color(), cGlow = new THREE.Color();
  for (const f of fires.slice()) {
    if (f.stage < 2) continue;
    const sz = f.size;
    f.size = sz * 0.45;
    for (let k = 0; k < 2; k++) {
      const a = k * 2.4 + f.p.x;
      fires.push({ p: v3(f.p.x + Math.sin(a) * 0.25 * Math.sqrt(sz), f.p.y - 0.15, f.p.z + Math.cos(a) * 0.25 * Math.sqrt(sz)), stage: 2, size: sz * 0.35 });
    }
  }
  const nAcc = beacons.length + stage2Beacons.length + fires.length + chimneys.length + 2;
  const acc = new Float32Array(nAcc);
  const sAcc = new Float32Array(nAcc);
  const wp = new THREE.Vector3();

  const gate = new THREE.Vector3(x, y - 4.9, z + (11.5 / SCALE + 2.0 + 0.72 * 12) * SCALE);

  const update = (dt: number, time: number, livesFrac: number) => {
    if (engine.camera) far.look(engine.camera, engine.renderer.domElement?.height || 1080);
    uTime.value = time;
    const lf = Math.max(0, Math.min(1, livesFrac));
    uLives.value = lf;
    const dmg = 1 - lf;
    uDmg.value = dmg;
    st.dmg = Math.min(1, Math.max(0, dmg - 0.3) * 1.6); // scorch + cracks spread over the masonry
    const stage = dmg > 0.67 ? 2 : dmg > 0.34 ? 1 : 0;
    if (kitReady() && kitWorldVersion() !== kitV) { kitV = kitWorldVersion(); rebuildWithKit(); dressKit(); }
    if (kitMeshes.length) { kitMeshes[1].visible = stage >= 1; kitMeshes[2].visible = stage >= 2; }
    intact1.visible = stage < 1; broken1.visible = stage >= 1;
    intact2.visible = stage < 2; broken2.visible = stage >= 2;
    heart.position.y = PY + 4.8 + Math.sin(time * 1.1) * 0.15;
    heartMesh.rotation.y = time * 0.15;
    const wob = dmg * 0.25;
    rings.forEach((r, k) => {
      r.rotation.y = time * (0.5 + k * 0.3) * (k % 2 ? -1 : 1);
      r.rotation.x = 0.35 * (k - 1) + Math.sin(time * 3.1 + k) * wob;
    });
    const fl = 0.85 + 0.15 * Math.sin(time * 9.0) * Math.sin(time * 5.3);
    light.intensity = (90 + 50 * Math.sin(time * 1.8)) * fl * (dmg > 0.5 ? (Math.random() < dmg * 0.25 ? 0.3 : 1) : 1);
    light.color.setRGB(1, 0.62 - dmg * 0.45, 0.25 - dmg * 0.2);
    // heart glow billboard (reads from far away, pulses, reddens with damage)
    cGlow.setRGB(1, 0.5 - dmg * 0.35, 0.12 - dmg * 0.08).multiplyScalar(0.28 + 0.08 * Math.sin(time * 1.8));
    glow.set(0, 0, heart.position.y + 0.4, 0, 11, cGlow, 1);
    cGlow.multiplyScalar(0.6);
    glow.set(1, 0, heart.position.y + 0.4, 0, 22, cGlow, 0.5);
    glow.commit(2);
    const r = Math.random;
    // fire: flame tongues + embers + a little smoke; size scales everything
    // fire: small orange flame tongues low in the debris + embers; damage fires (`column`) mostly
    // read as rising smoke columns rather than flames
    const emitFire = (p: THREE.Vector3, i: number, rate: number, size: number, smokeRate: number, column = false) => {
      acc[i] += rate * dt;
      const fs = column ? Math.min(1.1, 0.45 * Math.sqrt(size)) : Math.sqrt(size);
      while (acc[i] >= 1) {
        acc[i] -= 1;
        const sp = 0.35 * Math.sqrt(size);
        cFlame.setRGB(1, 0.3 + r() * 0.22, 0.05).multiplyScalar(0.8 + r() * 0.1);
        flames.emit(p.x + (r() - 0.5) * sp * 2, p.y + 0.2 * fs, p.z + (r() - 0.5) * sp * 2, (r() - 0.5) * 0.3, 0.9 + r() * 0.6, (r() - 0.5) * 0.3, 0.35 + r() * 0.3, (0.6 + r() * 0.4) * fs, cFlame, -0.45);
        if (r() < 0.35) {
          cFlame.setRGB(1, 0.45 + r() * 0.25, 0.12).multiplyScalar(1.2);
          embers.emit(p.x + (r() - 0.5) * sp, p.y + 0.4, p.z + (r() - 0.5) * sp, (r() - 0.5) * 1.6, 2 + r() * 2.5, (r() - 0.5) * 1.6, 1.2 + r(), 0.08 + r() * 0.05, cFlame, -0.3);
        }
      }
      sAcc[i] += smokeRate * dt;
      while (sAcc[i] >= 1) {
        sAcc[i] -= 1;
        const k = column ? 0.1 + r() * 0.08 : 0.07 + r() * 0.06;
        cSmoke.setRGB(k * 1.05, k, k * 0.95);
        if (column) smoke.emit(p.x + (r() - 0.5) * 0.6, p.y + 0.6, p.z + (r() - 0.5) * 0.6, (r() - 0.5) * 0.3, 2.2 + r() * 1.0, (r() - 0.5) * 0.3, 7 + r() * 3, 1.3 + 0.35 * Math.sqrt(size), cSmoke, 4.5);
        else smoke.emit(p.x + (r() - 0.5) * 0.8, p.y + 0.9 * Math.sqrt(size), p.z + (r() - 0.5) * 0.8, (r() - 0.5) * 0.6, 1.3 + r() * 0.8, (r() - 0.5) * 0.6, 5 + r() * 2.5, 1.0 * Math.sqrt(size), cSmoke, 4);
      }
    };
    let i = 0;
    for (const p of beacons) emitFire(p, i++, 14, 0.7, 0.4);
    for (const p of stage2Beacons) { if (stage < 2) emitFire(p, i, 14, 0.7, 0.4); i++; }
    for (const f of fires) { if (stage >= f.stage && f.stage > 0) emitFire(f.p, i, 5 * f.size, f.size, 5 * Math.sqrt(f.size), true); i++; }
    // forge chimneys: steady smoke plume + sparks; heavier as the fortress burns
    for (const p of chimneys) {
      sAcc[i] += (3.5 + dmg * 3) * dt;
      while (sAcc[i] >= 1) {
        sAcc[i] -= 1;
        const k = 0.13 + r() * 0.07;
        cSmoke.setRGB(k, k * 0.97, k * 0.95);
        smoke.emit(p.x + (r() - 0.5) * 0.5, p.y, p.z + (r() - 0.5) * 0.5, (r() - 0.5) * 0.3, 1.6 + r() * 0.6, (r() - 0.5) * 0.3, 6 + r() * 2, 1.3, cSmoke, 5);
      }
      acc[i] += 6 * dt;
      while (acc[i] >= 1) {
        acc[i] -= 1;
        cFlame.setRGB(1, 0.45 + r() * 0.3, 0.1).multiplyScalar(1.5);
        embers.emit(p.x + (r() - 0.5) * 0.6, p.y, p.z + (r() - 0.5) * 0.6, (r() - 0.5) * 1.2, 3 + r() * 2, (r() - 0.5) * 1.2, 1.5 + r(), 0.1, cFlame, -0.3);
      }
      i++;
    }
    // stage 2: the Heart itself spits fire
    if (dmg > 0.5) emitFire(wp.set(0, PY + 1.9, 0), i, 14 * dmg, 1.4, 0.8 * dmg);
    flames.update(dt);
    embers.update(dt);
    smoke.update(dt);
  };
  // pre-simulate a few seconds so chimney plumes and beacon fires exist on the first frame
  for (let k = 0; k <= 140; k++) { if (k % 20 === 0) yield; update(k ? 0.05 : 0, k * 0.05, 1); }
  engine.scene.add(group);
  return { group, update, gate };
}
