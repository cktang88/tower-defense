// The Foundry citadel: curtain walls, four round corner towers with slate cones, a twin-towered
// gatehouse facing +z, and a gothic keep crowned by the Foundry Heart crystal reactor.
// Static masonry is merged into a single mesh (shared structure material, banners sway in the
// vertex shader); the Heart, its containment rings and the brazier fires are the only extra draws.
import * as THREE from 'three/webgpu';
import {
  uniform, float, vec3, mix, sin, positionLocal, mx_noise_float, abs, smoothstep, normalView, positionViewDirection,
} from 'three/tsl';
import type { Engine } from '../engine';
import {
  GeoBuilder, T, chamferBox, box, cyl, cone, sphere, torus, octa, lathe, crystal, stoneRing, stoneWall,
  shingleRoof, corbelRing, crenelRing, banner, glyph, chain, v3, type Paint,
} from './geo';
import { structureMaterial, uTime, newState } from './materials';
import { SpritePool } from './particles';
import { IRON, IRON_HI, WOOD, WOOD_DK, GOLD } from './style';

const STONE = 0x8f877a, STONE2 = 0x7a7368, STONE3 = 0x6a645b;
const ROOF = 0x2f3a48, ROOF2 = 0x262f3b;
const CLOTH = 0x8e1b1b;
const HEART = 0xffa53a;
const sP = (alt = 0): Paint => ({ c: alt === 0 ? STONE : alt === 1 ? STONE2 : STONE3, r: 0.88, j: 0.1 });
const ironP: Paint = { c: IRON, r: 0.55, m: 0.85 };
const goldP: Paint = { c: GOLD, r: 0.28, m: 1 };
const woodP: Paint = { c: WOOD, r: 0.85, j: 0.18 };
const woodDkP: Paint = { c: WOOD_DK, r: 0.9, j: 0.15 };
const winP: Paint = { c: 0x2a1406, r: 0.5, e: 1.9, ec: 0xffa040, j: 0.05 };

const HALF = 9.6; // curtain wall half-size
const WALL_H = 6.5;
const WALL_T = 1.7;

function merlons(b: GeoBuilder, len: number, y: number, z: number, h = 0.9) {
  const n = Math.round(len / 1.1);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * (len / n);
    b.add(chamferBox(len / n * 0.58, h, 0.5, 0.06), T(x, y + h / 2, z), sP(b.r() < 0.5 ? 0 : 1));
  }
}

/** Curtain wall segment along local x (outer face +z), from y=0. */
function curtain(b: GeoBuilder, m: THREE.Matrix4, len: number, opts: { gateGap?: number } = {}) {
  b.push(m);
  const gap = opts.gateGap ?? 0;
  const segs: [number, number][] = gap ? [[-len / 2, -gap / 2], [gap / 2, len / 2]] : [[-len / 2, len / 2]];
  for (const [x0, x1] of segs) {
    const L = x1 - x0, cx = (x0 + x1) / 2;
    // battered plinth
    b.add(chamferBox(L, 1.1, WALL_T + 0.6, 0.1), T(cx, 0.55, 0), sP(2));
    stoneWall(b, T(cx, 1.0, 0), { len: L, h: WALL_H - 1.0, thick: WALL_T, courses: 9, stone: STONE, stone2: STONE2 });
    // wall walk slab + parapet with merlons on the outside, low rail inside
    b.add(chamferBox(L, 0.25, WALL_T + 0.35, 0.05), T(cx, WALL_H + 0.12, 0.05), sP(1));
    for (let i = 0; i < Math.floor(L / 0.9); i++) b.add(chamferBox(0.32, 0.5, 0.45, 0.05), T(x0 + (i + 0.5) * (L / Math.floor(L / 0.9)), WALL_H - 0.2, WALL_T / 2 + 0.1, -0.35), sP(2));
    b.add(chamferBox(L, 0.55, 0.45, 0.05), T(cx, WALL_H + 0.5, WALL_T / 2), sP(0));
    b.push(T(cx, 0, 0));
    merlons(b, L, WALL_H + 0.77, WALL_T / 2, 0.85);
    b.pop();
    b.add(chamferBox(L, 0.45, 0.3, 0.05), T(cx, WALL_H + 0.45, -WALL_T / 2 + 0.1), sP(1));
    // inner timber hoarding posts every few metres
    for (let x = x0 + 1.5; x < x1 - 1; x += 3.2) {
      b.add(box(0.16, 1.2, 0.16), T(x, WALL_H + 0.85, -WALL_T / 2 + 0.1), woodDkP);
    }
    // arrow slits on the outer face
    for (let x = x0 + 1.8; x < x1 - 1.2; x += 3.2) {
      b.add(box(0.14, 1.0, 0.1), T(x, WALL_H * 0.55, WALL_T / 2 + 0.06), { c: 0x0b0806, r: 1 });
    }
  }
  b.pop();
}

/** Round tower with conical slate roof. */
function roundTower(b: GeoBuilder, x: number, z: number, r: number, h: number, roofH: number, seed: number) {
  b.push(T(x, 0, z));
  b.add(cyl(r + 0.25, r + 0.55, 1.2, 18), T(0, 0.6, 0), sP(2));
  stoneRing(b, { r, rTop: r * 0.94, y0: 1.0, h: h - 1.0, courses: Math.round(h * 1.4), blocks: Math.round(r * 7), depth: 0.4, stone: STONE, stone2: STONE2 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    for (const yy of [h * 0.45, h * 0.75]) {
      b.push(T(Math.sin(a) * (r * 0.97), yy, Math.cos(a) * (r * 0.97), 0, a));
      b.add(box(0.2, 1.0, 0.1), T(0, 0, 0), yy > h * 0.6 && i % 2 ? winP : { c: 0x0b0806, r: 1 });
      b.add(chamferBox(0.42, 0.14, 0.2, 0.03), T(0, 0.56, 0.02), sP(1));
      b.pop();
    }
  }
  corbelRing(b, { r: r * 0.98, y: h + 0.1, count: Math.round(r * 8), size: 0.34, stone: STONE2 });
  b.add(cyl(r + 0.35, r * 0.95, 0.4, 24), T(0, h + 0.4, 0), sP(1));
  crenelRing(b, { r: r + 0.35, y: h + 0.6, count: Math.round(r * 4.5), mh: 0.8, thick: 0.4, stone: STONE, stone2: STONE2, wallH: 0.5 });
  // roof sits inside the crenels on a short drum
  b.add(cyl(r * 0.92, r * 0.92, 1.0, 20), T(0, h + 1.1, 0), sP(1));
  shingleRoof(b, T(0, h + 1.6, 0), { r: r + 0.15, h: roofH, rows: 9, seg: 16, color: ROOF, color2: ROOF2, overhang: 0.25 });
  b.add(cyl(0.06, 0.08, 1.6, 6), T(0, h + 1.6 + roofH + 0.4, 0), goldP);
  b.add(sphere(0.16, 1), T(0, h + 1.6 + roofH + 0.1, 0), goldP);
  b.add(cone(0.1, 0.5, 6), T(0, h + 1.6 + roofH + 1.35, 0), goldP);
  // dormer
  const da = seed * 1.7;
  b.push(T(Math.sin(da) * (r * 0.75), h + 1.6 + roofH * 0.18, Math.cos(da) * (r * 0.75), 0, da));
  b.add(chamferBox(0.7, 0.9, 0.7, 0.04), T(0, 0.3, 0), sP(1));
  b.add(box(0.3, 0.5, 0.1), T(0, 0.3, 0.36), winP);
  b.add(cone(0.6, 0.7, 4), T(0, 1.1, 0, 0, Math.PI / 4), { c: ROOF2, r: 0.7 });
  b.pop();
  b.pop();
}

function brazier(b: GeoBuilder, x: number, y: number, z: number, s = 1) {
  b.push(T(x, y, z, 0, 0, 0, s));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(cyl(0.04, 0.05, 1.1, 5), T(Math.sin(a) * 0.22, 0.5, Math.cos(a) * 0.22, Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25), ironP);
  }
  b.add(lathe([[0.05, 0], [0.4, 0.08], [0.5, 0.3], [0.44, 0.32]], 12), T(0, 1.0, 0), { ...ironP, h: 0.6 });
  for (let i = 0; i < 9; i++) b.add(octa(0.1 + b.r() * 0.05), T((b.r() - 0.5) * 0.5, 1.28, (b.r() - 0.5) * 0.5, b.r(), b.r()), { c: 0x200800, e: 3.5, ec: 0xff6a10 });
  b.pop();
}

function gothicWindow(b: GeoBuilder, m: THREE.Matrix4, w: number, h: number) {
  b.push(m);
  b.add(box(w, h, 0.12), T(0, 0, 0), winP);
  b.add(cone(w * 0.72, w * 0.9, 4), T(0, h / 2 + w * 0.3, 0, 0, Math.PI / 4, 0, 1, 1, 0.2), winP);
  // tracery mullion + frame
  b.add(box(0.07, h + w * 0.4, 0.16), T(0, w * 0.2, 0.04), sP(1));
  b.add(box(w, 0.07, 0.16), T(0, h * 0.15, 0.04), sP(1));
  for (const sx of [-1, 1]) b.add(chamferBox(0.18, h + 0.1, 0.3, 0.04), T(sx * (w / 2 + 0.09), 0, 0.06), sP(1));
  for (let k = 0; k < 7; k++) {
    const a = (k / 6) * Math.PI;
    b.add(chamferBox(0.22, 0.18, 0.3, 0.03), T(Math.cos(a) * (w / 2 + 0.09), h / 2 + Math.sin(a) * (w * 0.75), 0.06, 0, 0, a - Math.PI / 2), sP(1));
  }
  b.add(chamferBox(w + 0.5, 0.16, 0.4, 0.04), T(0, -h / 2 - 0.08, 0.1), sP(0));
  b.pop();
}

export interface Fortress {
  group: THREE.Group;
  update(dt: number, time: number, livesFrac: number): void;
  gate: THREE.Vector3;
}

export function buildFortress(engine: Engine, x: number, y: number, z: number): Fortress {
  const group = new THREE.Group();
  group.name = 'fortress';
  group.position.set(x, y, z);
  const b = new GeoBuilder(7);
  b.aoHeight = 2.5;
  const shadows = engine.renderer.shadowMap.enabled;

  // ---------------- ground works: courtyard paving and rubble apron
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    if (Math.abs(i) < 4 && Math.abs(j) < 4) continue; // under the keep
    const w = 0.95 + b.r() * 0.1;
    b.add(chamferBox(w * 1.05, 0.14, w, 0.04), T(i * 1.05 + (b.r() - 0.5) * 0.05, 0.05 + b.r() * 0.03, j * 1.05, 0, (b.r() - 0.5) * 0.04), { c: b.r() < 0.5 ? 0x6d675e : 0x5e5951, r: 0.92, j: 0.12 });
  }
  // road through the gate and outer rubble
  for (let k = 0; k < 7; k++) b.add(chamferBox(3.4, 0.14, 0.95, 0.04), T((b.r() - 0.5) * 0.1, 0.05, HALF + 1.3 + k * 1.0), { c: 0x625c53, r: 0.92, j: 0.15 });
  for (let i = 0; i < 70; i++) {
    const a = b.r() * Math.PI * 2, rr = HALF * 1.45 + b.r() * 2.5;
    if (Math.cos(a) > 0.93) continue;
    const s = 0.2 + b.r() * 0.45;
    b.add(chamferBox(s * 1.3, s * 0.8, s, 0.06), T(Math.sin(a) * rr, s * 0.25, Math.cos(a) * rr, b.r(), b.r() * 3, b.r()), { c: b.r() < 0.5 ? STONE3 : 0x55504a, r: 0.95, j: 0.2 });
  }

  // ---------------- curtain walls (gate gap on +z)
  curtain(b, T(0, 0, HALF), HALF * 2 - 3, { gateGap: 6.4 });
  curtain(b, T(0, 0, -HALF, 0, Math.PI), HALF * 2 - 3);
  curtain(b, T(HALF, 0, 0, 0, Math.PI / 2), HALF * 2 - 3);
  curtain(b, T(-HALF, 0, 0, 0, -Math.PI / 2), HALF * 2 - 3);
  // corner towers
  roundTower(b, HALF, HALF, 2.3, 9.0, 5.2, 1);
  roundTower(b, -HALF, HALF, 2.3, 9.0, 5.2, 2);
  roundTower(b, HALF, -HALF, 2.5, 10.0, 6.0, 3);
  roundTower(b, -HALF, -HALF, 2.5, 10.0, 6.0, 4);

  // ---------------- gatehouse: twin D-towers, arch, portcullis, drawbridge
  const GZ = HALF;
  for (const sx of [-1, 1]) {
    b.push(T(sx * 3.6, 0, GZ + 0.4));
    b.add(cyl(1.95, 2.25, 1.1, 18), T(0, 0.55, 0), sP(2));
    stoneRing(b, { r: 1.75, rTop: 1.65, y0: 1.0, h: 7.0, courses: 10, blocks: 13, depth: 0.38, stone: STONE, stone2: STONE2 });
    corbelRing(b, { r: 1.66, y: 8.1, count: 14, size: 0.3, stone: STONE2 });
    b.add(cyl(2.0, 1.66, 0.35, 18), T(0, 8.3, 0), sP(1));
    crenelRing(b, { r: 2.0, y: 8.45, count: 9, mh: 0.75, thick: 0.38, stone: STONE, stone2: STONE2, wallH: 0.45 });
    b.add(cyl(1.5, 1.5, 0.8, 16), T(0, 8.9, 0), sP(1));
    shingleRoof(b, T(0, 9.3, 0), { r: 1.85, h: 3.6, rows: 7, seg: 14, color: ROOF, color2: ROOF2, overhang: 0.2 });
    b.add(cyl(0.05, 0.06, 1.2, 6), T(0, 13.3, 0), goldP);
    b.add(box(0.2, 0.9, 0.1), T(sx * -0.5, 5.4, 1.62, 0, sx * -0.3), winP);
    b.pop();
  }
  // gate block over the arch
  b.push(T(0, 0, GZ + 0.2));
  stoneWall(b, T(0, 4.6, 0), { len: 4.4, h: 3.8, thick: 2.4, courses: 6, stone: STONE, stone2: STONE2 });
  for (const sx of [-1, 1]) stoneWall(b, T(sx * 1.95, 0, 0, 0, 0), { len: 0.9, h: 4.6, thick: 2.4, courses: 7, stone: STONE, stone2: STONE2 });
  // arch voussoirs
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI;
    b.add(chamferBox(0.55, 0.36, 0.5, 0.05), T(Math.cos(a) * 1.65, 3.2 + Math.sin(a) * 1.4, 1.25, 0, 0, a - Math.PI / 2), sP(k === 5 ? 0 : 1));
  }
  b.add(chamferBox(0.6, 0.6, 0.55, 0.05), T(0, 4.75, 1.3), goldP);
  // glowing passage + portcullis
  b.add(box(3.0, 4.2, 0.2), T(0, 2.1, -0.6), { c: 0x2a1406, e: 1.2, ec: 0xff9a40 });
  for (let k = -3; k <= 3; k++) b.add(box(0.09, 3.0, 0.09), T(k * 0.42, 3.0, 0.9), ironP);
  for (let k = 0; k < 4; k++) b.add(box(3.0, 0.08, 0.09), T(0, 1.8 + k * 0.7, 0.9), ironP);
  for (let k = -3; k <= 3; k++) b.add(cone(0.06, 0.25, 4), T(k * 0.42, 1.4, 0.9, Math.PI), ironP);
  // crenellated top + machicolation
  b.add(chamferBox(4.8, 0.3, 2.8, 0.05), T(0, 8.5, 0), sP(1));
  merlons(b, 4.6, 8.65, 1.2, 0.8);
  for (let k = 0; k < 6; k++) b.add(chamferBox(0.35, 0.6, 0.5, 0.05), T(-2 + k * 0.8, 8.1, 1.3, -0.4), sP(2));
  // heraldic shield above the arch
  b.add(chamferBox(1.0, 1.2, 0.15, 0.05), T(0, 6.5, 1.25), { c: CLOTH, r: 0.6 });
  b.add(box(0.12, 1.0, 0.05), T(0, 6.5, 1.34), goldP);
  b.add(box(0.8, 0.12, 0.05), T(0, 6.7, 1.34), goldP);
  b.pop();
  // drawbridge
  b.push(T(0, 0.2, GZ + 2.6, 0.06));
  for (let k = -4; k <= 4; k++) b.add(chamferBox(0.36, 0.14, 3.6, 0.03), T(k * 0.37, 0, 0), b.r() < 0.5 ? woodP : woodDkP);
  for (const zz of [-1.2, 0, 1.2]) b.add(box(3.4, 0.05, 0.12), T(0, 0.09, zz), ironP);
  b.pop();
  for (const sx of [-1, 1]) chain(b, v3(sx * 1.6, 0.4, GZ + 4.2), v3(sx * 1.6, 6.2, GZ + 1.4), 0.6, 0.22, { c: IRON_HI, r: 0.45, m: 0.9 });
  // braziers flanking the gate
  brazier(b, -2.8, 0.1, GZ + 4.6, 1.2);
  brazier(b, 2.8, 0.1, GZ + 4.6, 1.2);

  // ---------------- the keep
  const K = 4.0, KH = 14.5;
  b.add(chamferBox(K * 2 + 1.2, 1.2, K * 2 + 1.2, 0.12), T(0, 0.6, 0), sP(2));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    stoneWall(b, T(Math.sin(a) * K, 1.0, Math.cos(a) * K, 0, a), { len: K * 2, h: KH - 1, thick: 1.0, courses: 19, stone: STONE, stone2: STONE2, faces: 1 });
    b.push(T(Math.sin(a) * (K + 0.45), 0, Math.cos(a) * (K + 0.45), 0, a));
    // gothic windows: two tall lancets per face, rose window on the front
    if (i === 0) {
      gothicWindow(b, T(-2.2, 4.2, 0.05), 0.9, 2.6);
      gothicWindow(b, T(2.2, 4.2, 0.05), 0.9, 2.6);
      // rose window
      b.push(T(0, 9.2, 0.12));
      b.add(cyl(1.35, 1.35, 0.1, 24), T(0, 0, -0.05, Math.PI / 2), winP);
      b.add(torus(1.4, 0.16, 6, 28), T(), sP(1));
      b.add(torus(0.55, 0.09, 5, 20), T(0, 0, 0.05), sP(1));
      for (let k = 0; k < 8; k++) b.add(box(0.08, 1.4, 0.12), T(0, 0, 0.05, 0, 0, (k / 8) * Math.PI), sP(1));
      b.add(sphere(0.3, 1), T(0, 0, 0.1), { c: 0x2a1406, e: 2.4, ec: HEART, smooth: true });
      b.pop();
    } else {
      gothicWindow(b, T(-1.8, 5.0, 0.05), 0.8, 2.4);
      gothicWindow(b, T(1.8, 5.0, 0.05), 0.8, 2.4);
      gothicWindow(b, T(0, 9.6, 0.05), 0.7, 1.6);
    }
    // stepped buttresses between windows
    for (const bx of [-K + 0.2, 0, K - 0.2]) {
      if (i === 0 && bx === 0) continue;
      for (let k = 0; k < 3; k++) {
        const hh = 3.0;
        const out = 0.9 - k * 0.25;
        b.add(chamferBox(0.6, hh, out, 0.06), T(bx, 1.0 + hh * (k + 0.5), out / 2), sP(k % 2 ? 1 : 0));
        b.add(chamferBox(0.66, 0.3, out + 0.1, 0.05), T(bx, 1.0 + hh * (k + 1) - 0.05, out / 2 + 0.05, -0.5), sP(2));
      }
    }
    // keep banners
    if (i !== 0) banner(b, T(0, 12.0, 0.25), { w: 1.3, h: 3.6, cloth: CLOTH, trim: GOLD, pole: IRON, emblem: { c: GOLD, r: 0.3, m: 1 } });
    b.pop();
  }
  // floors / roof of the keep
  b.add(chamferBox(K * 2 + 0.6, 0.4, K * 2 + 0.6, 0.05), T(0, KH + 0.2, 0), sP(1));
  // keep top: straight corbels, parapet, merlons
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    b.push(T(Math.sin(a) * (K + 0.45), KH, Math.cos(a) * (K + 0.45), 0, a));
    for (let k = 0; k < 10; k++) b.add(chamferBox(0.38, 0.7, 0.55, 0.05), T(-K + 0.4 + k * 0.82, -0.3, 0.05, -0.35), sP(2));
    b.add(chamferBox(K * 2 + 1.4, 0.55, 0.55, 0.05), T(0, 0.5, 0.15), sP(0));
    b.push(T(0, 0, 0)); merlons(b, K * 2 + 1.2, 0.77, 0.15, 0.9); b.pop();
    b.pop();
  }
  // gothic pinnacles along the keep parapet
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    for (const off of [-1.6, 1.6]) {
      const px = Math.sin(a) * (K + 0.5) + Math.cos(a) * off, pz = Math.cos(a) * (K + 0.5) - Math.sin(a) * off;
      b.add(chamferBox(0.42, 1.6, 0.42, 0.05), T(px, KH + 1.3, pz, 0, a), sP(1));
      b.add(cone(0.3, 1.5, 4), T(px, KH + 2.85, pz, 0, a + Math.PI / 4), sP(0));
      for (let k = 0; k < 3; k++) b.add(cone(0.07, 0.25, 4), T(px + Math.sin(a) * 0.18, KH + 2.3 + k * 0.38, pz + Math.cos(a) * 0.18, 0.9, a), sP(0));
      b.add(octa(0.09), T(px, KH + 3.7, pz, 0, 0, 0, 1, 1.5, 1), { c: 0x2a1406, e: 2.2, ec: HEART });
    }
  }
  // iron spikes on the curtain merlons (gothic menace)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    for (let k = -3; k <= 3; k++) {
      if (i === 0 && Math.abs(k) <= 1) continue;
      const px = Math.sin(a) * (HALF + WALL_T / 2) + Math.cos(a) * k * 2.3, pz = Math.cos(a) * (HALF + WALL_T / 2) - Math.sin(a) * k * 2.3;
      b.add(cone(0.08, 0.6, 4), T(px, WALL_H + 1.85, pz), ironP);
    }
  }
  // corner spires of the keep (corbelled turrets with tall cones)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const cx = Math.sin(a) * (K * 1.414 + 0.1), cz = Math.cos(a) * (K * 1.414 + 0.1);
    const front = cz > 0;
    const th = front ? 3.6 : 4.6, rh = front ? 5.0 : 6.5;
    b.push(T(cx, KH - 2.4, cz));
    for (let k = 0; k < 4; k++) b.add(cyl(1.15 - k * 0.12 + 0.12, 1.15 - k * 0.12, 0.45, 14), T(0, -k * 0.45, 0), sP(k % 2 ? 1 : 2));
    stoneRing(b, { r: 1.15, y0: 0.2, h: th, courses: 6, blocks: 9, depth: 0.3, stone: STONE, stone2: STONE2 });
    b.add(box(0.18, 0.8, 0.1), T(Math.sin(a) * 1.13, th * 0.55, Math.cos(a) * 1.13, 0, a), winP);
    b.add(cyl(1.35, 1.15, 0.3, 16), T(0, th + 0.35, 0), sP(1));
    shingleRoof(b, T(0, th + 0.5, 0), { r: 1.35, h: rh, rows: 9, seg: 12, color: ROOF, color2: ROOF2, overhang: 0.18 });
    b.add(cyl(0.05, 0.05, 1.4, 6), T(0, th + 0.5 + rh + 0.5, 0), goldP);
    b.add(octa(0.16), T(0, th + 0.5 + rh + 0.2, 0, 0, 0, 0, 1, 1.6, 1), { c: 0x2a1406, e: 2.5, ec: HEART });
    b.pop();
  }
  // reactor pedestal on the keep roof
  const PY = KH + 0.4;
  b.add(lathe([[2.4, 0], [2.4, 0.4], [2.0, 0.6], [1.7, 1.2], [1.4, 1.4], [1.6, 1.6], [1.2, 1.7], [0.2, 1.7]], 16), T(0, PY, 0), sP(1));
  b.add(torus(2.0, 0.09, 4, 32), T(0, PY + 0.62, 0, Math.PI / 2), goldP);
  b.add(torus(1.58, 0.07, 4, 28), T(0, PY + 1.62, 0, Math.PI / 2), goldP);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    glyph(b, T(Math.sin(a) * 1.92, PY + 0.85, Math.cos(a) * 1.92, -0.45, a), 0.4, 300 + k, { c: 0x1a0a04, e: 2.2, ec: HEART });
  }
  // four brass claws holding the crystal
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    b.push(T(0, PY + 1.6, 0, 0, a));
    b.add(chamferBox(0.3, 0.3, 1.3, 0.05), T(0, 0.2, 1.1, 0.5), { c: 0x8a5a2a, r: 0.35, m: 1, h: 0.5 });
    b.add(chamferBox(0.26, 2.6, 0.26, 0.05), T(0, 1.6, 1.6, -0.1), { c: 0x8a5a2a, r: 0.35, m: 1, h: 0.5 });
    b.add(cone(0.16, 1.1, 4), T(0, 3.2, 1.35, -0.55), goldP);
    b.add(sphere(0.18, 1), T(0, 0.3, 1.6), goldP);
    b.pop();
  }

  // ---------------- courtyard dressing: forge sheds, barrels, crates, well
  const shed = (sx: number, sz: number, yaw: number, w: number, d: number) => {
    b.push(T(sx, 0.1, sz, 0, yaw));
    b.add(chamferBox(w, 1.8, d, 0.05), T(0, 0.9, 0), { c: 0xbfae8e, r: 0.95, j: 0.06 });
    for (const xx of [-w / 2, 0, w / 2]) b.add(box(0.18, 1.9, 0.18), T(xx, 0.95, d / 2), woodDkP);
    b.add(box(w + 0.2, 0.16, 0.18), T(0, 1.8, d / 2), woodDkP);
    b.add(box(0.12, 1.9, 0.1), T(-w / 4, 0.95, d / 2 + 0.03, 0, 0, 0.75), woodDkP);
    b.add(chamferBox(w + 0.5, 0.12, d + 0.8, 0.03), T(0, 2.25, 0.1, -0.35), { c: 0x5a3a2a, r: 0.8, j: 0.2 });
    b.add(box(0.5, 0.7, 0.08), T(w / 4, 0.6, d / 2 + 0.02), { c: 0x2a1406, e: 1.4, ec: 0xff8a30 });
    b.pop();
  };
  shed(-6.4, -7.3, 0, 4.2, 1.8);
  shed(6.6, -7.3, 0, 3.2, 1.8);
  shed(-7.4, 2.5, Math.PI / 2, 4.5, 1.6);
  shed(7.4, 1.0, -Math.PI / 2, 3.8, 1.6);
  for (let i = 0; i < 14; i++) {
    const px = (b.r() < 0.5 ? -1 : 1) * (5.0 + b.r() * 2.8), pz = -3 + b.r() * 9;
    if (b.r() < 0.5) {
      b.add(lathe([[0.3, 0], [0.38, 0.4], [0.3, 0.8]], 10), T(px, 0.1, pz), woodP);
      b.add(torus(0.36, 0.03, 3, 12), T(px, 0.3, pz, Math.PI / 2), ironP);
      b.add(torus(0.36, 0.03, 3, 12), T(px, 0.6, pz, Math.PI / 2), ironP);
    } else b.add(chamferBox(0.7, 0.7, 0.7, 0.05), T(px, 0.45, pz, 0, b.r()), woodP);
  }
  // well
  b.push(T(-5.4, 0.1, 6.2));
  stoneRing(b, { r: 0.8, y0: 0, h: 0.8, courses: 2, blocks: 9, depth: 0.25, stone: STONE, stone2: STONE2 });
  b.add(cyl(0.6, 0.6, 0.05, 12), T(0, 0.6, 0), { c: 0x0a1418, r: 0.1 });
  for (const sx of [-1, 1]) b.add(box(0.14, 1.6, 0.14), T(sx * 0.75, 1.3, 0), woodDkP);
  b.add(cone(1.1, 0.8, 4), T(0, 2.4, 0, 0, Math.PI / 4), { c: ROOF2, r: 0.7 });
  b.pop();
  // braziers on the wall corners (inside)
  const braz: THREE.Vector3[] = [v3(-2.8, 0.1 + 1.2 * 1.25, GZ + 4.6), v3(2.8, 0.1 + 1.2 * 1.25, GZ + 4.6)];
  for (const [bx, bz] of [[-5.5, 5.2], [5.5, 5.2]] as const) { brazier(b, bx, 0.1, bz, 1); braz.push(v3(bx, 0.1 + 1.25, bz)); }
  // banners on the gatehouse
  for (const sx of [-1, 1]) banner(b, T(sx * 3.6, 7.4, GZ + 2.2), { w: 1.0, h: 3.0, cloth: CLOTH, trim: GOLD, pole: IRON, emblem: { c: GOLD, r: 0.3, m: 1 } });

  const geo = b.build();
  const mat = structureMaterial();
  const st = newState();
  st.phase = 0;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.st = st;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  group.add(mesh);

  // ---------------- Foundry Heart (own material: pulse, cracks, damage flicker)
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
    const glow = col.mul(float(0.8).add(veins.mul(2.2)).add(fres.mul(1.2))).mul(pulse).mul(float(1).sub(flick).max(0.15));
    heartMat.emissiveNode = mix(glow, vec3(0.02, 0.005, 0.0), cracks.mul(0.92));
  }
  const heart = new THREE.Group();
  heart.position.set(0, PY + 4.6, 0);
  heart.scale.setScalar(1.3);
  group.add(heart);
  const hb = new GeoBuilder(11); hb.aoBase = -100;
  hb.add(crystal(1.05, 4.6, 6, 0.32), T(0, -2.0, 0), { c: 0xffffff, r: 0.15, smooth: false });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    hb.add(crystal(0.38, 1.8 + (k % 2) * 0.6, 6, 0.35), T(Math.sin(a) * 0.55, -1.7, Math.cos(a) * 0.55, Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55), { c: 0xffffff, r: 0.15 });
  }
  const heartMesh = new THREE.Mesh(hb.build(), heartMat);
  heart.add(heartMesh);
  // containment rings (spin), rune shards orbit
  const rings: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const rb = new GeoBuilder(20 + k); rb.aoBase = -100;
    const rr = 2.3 - k * 0.35;
    rb.add(torus(rr, 0.09, 6, 48), T(0, 0, 0, Math.PI / 2), { c: k === 1 ? 0x8a5a2a : GOLD, r: 0.3, m: 1 });
    rb.add(torus(rr, 0.03, 3, 48), T(0, 0.12, 0, Math.PI / 2), { c: 0x2a1406, e: 2.6, ec: HEART });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      rb.add(chamferBox(0.26, 0.4, 0.26, 0.05), T(Math.sin(a) * rr, 0, Math.cos(a) * rr, 0, a), { c: 0x8a5a2a, r: 0.35, m: 1 });
      rb.add(octa(0.1), T(Math.sin(a) * (rr + 0.18), 0, Math.cos(a) * (rr + 0.18), 0, a), { c: 0x2a1406, e: 3, ec: HEART });
    }
    const m = new THREE.Mesh(rb.build(), mat);
    m.userData.st = st;
    m.castShadow = shadows;
    m.rotation.set(0.35 * (k - 1), 0, 0.25 * (k === 2 ? -1 : 1));
    heart.add(m);
    rings.push(m);
  }
  const light = new THREE.PointLight(HEART, 120, 45, 1.6);
  light.position.set(0, PY + 4, 0);
  group.add(light);

  // ---------------- fires: braziers always, damage fires as lives drop
  const flames = new SpritePool(500, true, 0.7);
  flames.gravity = -2.5; flames.drag = 0.8;
  const smoke = new SpritePool(220, false, 0.95);
  smoke.gravity = -0.8; smoke.drag = 0.9;
  group.add(flames.sprite, smoke.sprite);
  const dmgFires = [v3(5.6, WALL_H + 0.3, HALF), v3(-2.6, KH + 0.6, -2.6), v3(6.6, 2.3, -7.3), v3(-HALF, WALL_H + 0.3, 1.5), v3(HALF - 0.6, 12.3, -HALF + 0.6), v3(-HALF + 0.5, 11.4, HALF - 0.5)];
  const cFlame = new THREE.Color(), cSmoke = new THREE.Color(0.08, 0.07, 0.065);
  const acc = new Float32Array(braz.length + dmgFires.length + 1);
  const wp = new THREE.Vector3();

  // damage-state rubble: scorched, broken masonry heaped around the burning spots
  const rubble = [0, 1].map((stage) => {
    const rb = new GeoBuilder(90 + stage);
    const spots = stage === 0 ? dmgFires.slice(0, 3) : dmgFires.slice(3);
    for (const p of spots) {
      for (let i = 0; i < 26; i++) {
        const a = rb.r() * Math.PI * 2, rr = rb.r() * 1.4;
        const sz = 0.25 + rb.r() * 0.4;
        rb.add(chamferBox(sz * 1.3, sz, sz, 0.05), T(p.x + Math.sin(a) * rr, p.y - 0.4 + sz * 0.3 + rb.r() * 0.3, p.z + Math.cos(a) * rr, rb.r() * 2, rb.r() * 3, rb.r()), { c: rb.r() < 0.6 ? 0x3a3532 : STONE3, r: 0.95, j: 0.25 });
      }
      for (let i = 0; i < 4; i++) rb.add(box(0.12, 0.12, 1.6), T(p.x + (rb.r() - 0.5) * 2, p.y, p.z + (rb.r() - 0.5) * 2, rb.r(), rb.r() * 3, 0), { c: 0x1a1210, r: 1, e: 0.8, ec: 0xff4a10 });
    }
    const m = new THREE.Mesh(rb.build(), mat);
    m.userData.st = st;
    m.visible = false;
    m.castShadow = shadows;
    group.add(m);
    return m;
  });

  const gate = new THREE.Vector3(x, y, z + GZ + 4.8);

  const update = (dt: number, time: number, livesFrac: number) => {
    uTime.value = time;
    const lf = Math.max(0, Math.min(1, livesFrac));
    uLives.value = lf;
    uDmg.value = 1 - lf;
    heart.position.y = PY + 4.6 + Math.sin(time * 1.1) * 0.15;
    heartMesh.rotation.y = time * 0.15;
    const wob = (1 - lf) * 0.25;
    rings.forEach((r, k) => {
      r.rotation.y = time * (0.5 + k * 0.3) * (k % 2 ? -1 : 1);
      r.rotation.x = 0.35 * (k - 1) + Math.sin(time * 3.1 + k) * wob;
    });
    const fl = 0.85 + 0.15 * Math.sin(time * 9.0) * Math.sin(time * 5.3);
    const dmg = 1 - lf;
    light.intensity = (80 + 50 * Math.sin(time * 1.8)) * fl * (dmg > 0.5 ? (Math.random() < dmg * 0.25 ? 0.3 : 1) : 1);
    light.color.setRGB(1, 0.62 - dmg * 0.45, 0.25 - dmg * 0.2);
    const r = Math.random;
    const emitFire = (p: THREE.Vector3, i: number, rate: number, size: number) => {
      acc[i] += rate * dt;
      while (acc[i] >= 1) {
        acc[i] -= 1;
        wp.copy(p);
        cFlame.setRGB(1, 0.35 + r() * 0.35, 0.08).multiplyScalar(3.5);
        flames.emit(wp.x + (r() - 0.5) * 0.4 * size, wp.y, wp.z + (r() - 0.5) * 0.4 * size, (r() - 0.5) * 0.3, 1.0 + r() * 0.8, (r() - 0.5) * 0.3, 0.5 + r() * 0.35, 0.45 * size, cFlame, -0.7);
        if (r() < 0.12 * size) smoke.emit(wp.x, wp.y + 0.6 * size, wp.z, (r() - 0.5) * 0.4, 1.4 + 0.3 * size, (r() - 0.5) * 0.4, 2.5 + size * 0.6, 0.5 * size, cSmoke, 3.5);
      }
    };
    braz.forEach((p, i) => emitFire(p, i, 26, 1));
    // damage states: 66% → first fires, 33% → more fires, heavier smoke
    rubble[0].visible = dmg > 0.34;
    rubble[1].visible = dmg > 0.67;
    const nf = dmg > 0.66 ? dmgFires.length : dmg > 0.33 ? 3 : 0;
    for (let i = 0; i < nf; i++) emitFire(dmgFires[i], braz.length + i, 55, 5);
    if (dmg > 0.5) emitFire(wp.set(0, PY + 1.8, 0), acc.length - 1, 12 * dmg, 1.3);
    flames.update(dt);
    smoke.update(dt);
  };
  update(0, 0, 1);
  engine.scene.add(group);
  return { group, update, gate };
}
