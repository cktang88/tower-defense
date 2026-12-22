// The five homelands as little 3D sets, dressed with the game's own kit pieces, rock scans and horde. See bake.mts.
import * as THREE from 'three/webgpu';
import { positionWorld, normalWorld, vec2, vec3, vec4, mix, cameraViewMatrix, float, texture } from 'three/tsl';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GeoBuilder, T, box, cyl, cone, sphere, torus, rng, chamferBox, cog, darken, chain, lathe, v3, type Paint } from '../../src/render/structures/geo';
import { kitAdd, type KitId } from '../../src/render/structures/kit';
import { structureMaterial } from '../../src/render/structures/materials';
import { provideSurface, surf, planar, triplanar, toPalette, type SetId } from '../../src/render/environment/surfaces';
import { provideRockShapes, rockShapes } from '../../src/render/environment/models';
import { propMaterial } from '../../src/render/environment/propMat';
import { BIOMES } from '../../src/render/environment/biomes';
import { deadTreeGeo, pineGeo, spikeGeo, standingStoneGeo, gravesGeo } from '../../src/render/environment/propGeo';
import { col, nz, ss, type N } from '../../src/render/environment/tsl';
import { useNodeAssets } from '../structures-scenes/node-assets.mts';
import { loadHordeAssetsNode } from '../horde/assets-node.mts';
import { ENEMY_TYPES, type EnemyKind } from '../../src/sim/enemies';
import { MAX_ENEMIES } from '../../src/sim/types';

const ROOT = path.resolve(import.meta.dirname, '../..');
type V3 = [number, number, number];
export interface Unit { kind: EnemyKind; x: number; z: number; yaw: number; y?: number; s?: number; walk?: number; affix?: number }
export interface Smoke { at: V3; r: number; h: number; lean: number; color: string; density: number; lit?: string }
export interface Glow { at: V3; r: number; color: string; k: number; flame?: number }
export interface Set3 {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; cuts: [number, number];
  smoke: Smoke[]; glows: Glow[]; look: Record<string, unknown>;
}

// ------------------------------------------------------------------------------------------ assets and helpers
function decode(file: string, srgb: boolean): THREE.Texture {
  const tmp = path.join(os.tmpdir(), `hl-${process.pid}-${file}.rgba`);
  const [w, h] = execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGBA")\nopen(sys.argv[2],"wb").write(im.tobytes())\nprint(im.width,im.height)',
    path.join(ROOT, 'public/assets/textures/env', file), tmp]).toString().trim().split(' ').map(Number);
  const t = new THREE.DataTexture(new Uint8Array(fs.readFileSync(tmp)), w, h, THREE.RGBAFormat);
  fs.unlinkSync(tmp);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

function hash2(x: number, z: number) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z), f = x - xi, g = z - zi, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash2(xi, zi) * (1 - u) + hash2(xi + 1, zi) * u) * (1 - v) + (hash2(xi, zi + 1) * (1 - u) + hash2(xi + 1, zi + 1) * u) * v;
}
function fbm(x: number, z: number, oct = 5) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x, z); x = x * 2.03 + 17.1; z = z * 2.03 - 9.2; a *= 0.5; } return s; }
function ridge(x: number, z: number, oct = 5) { let a = 0.55, s = 0, w = 1; for (let i = 0; i < oct; i++) { const n = (1 - Math.abs(vnoise(x, z) * 2 - 1)) ** 2; s += a * n * w; w = Math.min(1, n * 1.6); x = x * 2.07 + 5.3; z = z * 2.07 + 11.9; a *= 0.5; } return s; }
/** smoothstep; a > b runs downwards */
const st = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface GroundLook { a: SetId; b: SetId; ta: number; tb: number; rock: number; snow?: number; snowColor?: number; lava?: number; wet?: number; size?: number; rough?: number }
function groundMaterial(g: GroundLook): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const P: N = positionWorld, n: N = normalWorld;
  const sa = surf(g.a, g.size ?? 3.2), sb = surf(g.b, (g.size ?? 3.2) * 1.2), sr = surf('Rock023', 6);
  const A = planar(sa, P.xz), B = planar(sb, P.xz), R = triplanar(sr, P, n, 5);
  const big: N = nz(P.xz, 31, 0.6).x, mid: N = nz(P.xz, 9, 1.4).x;
  const k: N = ss(0.42, 0.6, big.mul(0.55).add(mid.mul(0.45)).add(A.h.sub(0.5).mul(0.2)));
  let c: N = mix(toPalette(sa, A.c, col(g.ta), 1.1), toPalette(sb, B.c, col(g.tb), 1.1), k);
  const cliff: N = ss(0.86, 0.68, n.y);
  c = mix(c, toPalette(sr, R.c, col(g.rock), 1.15), cliff).mul(big.mul(0.35).add(0.82));
  let rough: N = float(g.rough ?? 0.92);
  if (g.snow) {
    const s: N = ss(0.62, 0.86, n.y.add(mid.sub(0.5).mul(0.35))).mul(ss(1 - g.snow, 1.12 - g.snow, big.mul(0.5).add(mid.mul(0.5)).add(0.25)));
    c = mix(c, col(g.snowColor ?? 0xe8f2ff).mul(mid.mul(0.12).add(0.92)), s); rough = mix(rough, float(0.7), s);
  }
  if (g.wet) { const w: N = ss(0.56, 0.4, mid.mul(0.6).add(big.mul(0.4))).mul(ss(0.95, 0.99, n.y)).mul(g.wet); c = c.mul(mix(float(1), float(0.45), w)); rough = mix(rough, float(0.12), w); }
  if (g.lava) {
    const e: N = nz(P.xz, 13, 0.4).y.min(nz(P.xz, 19, 1.9).y), where: N = ss(0.35, 0.6, nz(P.xz, 47, 2.2).x);
    const crack: N = ss(0.055, 0.0, e).mul(where), halo: N = ss(0.2, 0.0, e).mul(where);
    m.emissiveNode = col(0xff4a10).mul(crack.mul(9 * g.lava).add(halo.mul(halo).mul(0.7 * g.lava)));
  }
  m.colorNode = c; m.roughnessNode = rough;
  const t: N = mix(A.t, B.t, k), dn: N = vec3(t.x, 0, t.y).mul(0.9);
  m.normalNode = cameraViewMatrix.mul(vec4(n.add(mix(dn, R.dn, cliff)).normalize(), 0)).xyz.normalize();
  return m;
}

class Builder {
  scene = new THREE.Scene();
  smoke: Smoke[] = [];
  glows: Glow[] = [];
  units: Unit[] = [];
  b: GeoBuilder;
  r: () => number;
  constructor(public h: (x: number, z: number) => number, seed: number, private rocks: Map<string, THREE.BufferGeometry>) {
    this.b = new GeoBuilder(seed); this.b.aoBase = -999; this.r = rng(seed);
  }
  rr(a: number, b: number) { return a + (b - a) * this.r(); }
  ground(look: GroundLook, size = 420, seg = 420, cz = -90) {
    const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
    const p = g.getAttribute('position') as THREE.BufferAttribute, half = size / 2;
    for (let i = 0; i < p.count; i++) { // finer rows and columns near the set, coarser towards the mountains
      const x = Math.sign(p.getX(i)) * (Math.abs(p.getX(i)) / half) ** 1.6 * half, z = cz + half - ((half - p.getZ(i)) / size) ** 1.5 * size;
      p.setXYZ(i, x, this.h(x, z), z);
    }
    g.computeVertexNormals();
    return this.mesh(g, groundMaterial(look));
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, ry = 0, s: number | V3 = 1) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry;
    if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(...s);
    o.castShadow = o.receiveShadow = true; this.scene.add(o); return o;
  }
  rock(name: string, m: THREE.Material, x: number, z: number, s: number, ry = this.r() * 6, sink = 0.15) {
    const g = this.rocks.get(name); if (!g) throw new Error('no rock ' + name);
    return this.mesh(g, m, x, this.h(x, z) - sink * s, z, ry, s);
  }
  kit(id: string, x: number, z: number, ry: number, h: number) { if (!kitAdd(this.b, id as KitId, x, this.h(x, z) - 0.1, z, ry, { h })) console.warn('missing kit', id); }
  part(g: THREE.BufferGeometry, x: number, y: number, z: number, p: Paint, rx = 0, ry = 0, rz = 0, s: number | V3 = 1) {
    const [a, b, c] = typeof s === 'number' ? [s, s, s] : s;
    this.b.add(g, T(x, y, z, rx, ry, rz, a, b, c), p);
  }
  light(at: V3, color: number, power: number, dist = 40) {
    const l = new THREE.PointLight(color, power, dist, 1.7); l.position.set(...at); this.scene.add(l); return l;
  }
  glow(at: V3, r: number, color: string, k: number, flame?: number) { this.glows.push({ at, r, color, k, flame }); }
  /** logs in a ring of stones, a light, and a flame for the painter */
  fire(x: number, z: number, s: number, power: number) {
    const y = this.h(x, z);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; this.part(cyl(0.12 * s, 0.16 * s, 1.5 * s, 6), x + Math.sin(a) * 0.35 * s, y + 0.5 * s, z + Math.cos(a) * 0.35 * s, { c: 0x2a1a10 }, -0.6, a, 0); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; this.part(sphere(0.24 * s, 0), x + Math.cos(a) * 0.95 * s, y + 0.08, z + Math.sin(a) * 0.95 * s, { c: 0x4a4440 }); }
    this.light([x, y + 1.6 * s, z], 0xff8a30, power, 60);
    this.glow([x, y + 0.3 * s, z], 5 * s, '#ff8a30', 1, 2.2 * s);
  }
  /** sharpened log palisade between two points */
  palisade(x0: number, z0: number, x1: number, z1: number, hgt = 3.6, c = 0x6a4a2e) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.62);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, H = hgt * this.rr(0.85, 1.15), y = this.h(x, z) - 0.3, l = this.rr(-0.06, 0.06);
      this.b.push(T(x, y, z, l, 0, l * 0.7));
      this.b.add(cyl(0.27, 0.32, H, 7), T(0, H / 2, 0), { c: darken(c, this.rr(0.7, 1.15)), j: 0.15 });
      this.b.add(cone(0.28, 0.75, 7), T(0, H + 0.36, 0), { c: darken(0xb89262, this.rr(0.75, 1)), j: 0.12 });
      this.b.pop();
    }
  }
}

async function placeHorde(B: Builder) {
  const { HordeRenderer } = await import('../../src/render/horde/index');
  const horde = new HordeRenderer({ scene: B.scene, camera: new THREE.PerspectiveCamera(), quality: 'high' } as never, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models as never, a.anim as never);
  const v: any = { eCount: B.units.length };
  for (const k of ['eAlive', 'eType', 'eAir', 'eBuried', 'ePhase']) v[k] = new Uint8Array(MAX_ENEMIES);
  v.eAffix = new Uint16Array(MAX_ENEMIES);
  for (const k of ['eX', 'eY', 'eZ', 'eYaw', 'eHp', 'eMaxHp', 'eScale', 'eAnim', 'eSpin', 'eFlash', 'eFrozen', 'eChill', 'eBurn', 'ePoison', 'eShield', 'eDying', 'eVuln', 'eShock', 'eGrav']) v[k] = new Float32Array(MAX_ENEMIES);
  const dt = 1 / 30, steps = 80, R = rng(5);
  B.units.forEach((u, i) => {
    v.eAlive[i] = 1; v.eType[i] = ENEMY_TYPES.findIndex((d) => d.kind === u.kind); v.eScale[i] = (u.s ?? 1) * (0.94 + R() * 0.12);
    v.eHp[i] = v.eMaxHp[i] = 100; v.eYaw[i] = u.yaw; v.eAffix[i] = u.affix ?? 0;
  });
  // walk everyone into place so the gait has settled
  for (let s = 0, time = 0; s <= steps; s++) {
    B.units.forEach((u, i) => {
      const back = (u.walk ?? 0) * (steps - s) * dt;
      v.eX[i] = u.x - Math.sin(u.yaw) * back; v.eZ[i] = u.z - Math.cos(u.yaw) * back; v.eY[i] = u.y ?? B.h(v.eX[i], v.eZ[i]);
      v.eAnim[i] += dt * (1 + (i % 7) * 0.2);
    });
    time += dt; horde.update(v, dt, time);
  }
  // keep the contact shadows, drop the gameplay rings under elites and bosses
  B.scene.traverse((o) => { const q = (o as THREE.Mesh).geometry?.getAttribute?.('iSz') as THREE.BufferAttribute | undefined; if (q && q.itemSize === 4) { for (let i = 0; i < q.count; i++) q.setZ(i, 0); q.needsUpdate = true; } });
}

function camera(aspect: number, fov: number, pos: V3, look: V3) {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.3, 3000); c.position.set(...pos); c.lookAt(...look); c.updateMatrixWorld(); return c;
}
function sun(B: Builder, dir: V3, color: number, k: number, span = 58, at: V3 = [0, 0, -25]) {
  const s = new THREE.DirectionalLight(color, k); s.position.set(at[0] + dir[0] * 120, at[1] + dir[1] * 120, at[2] + dir[2] * 120); s.target.position.set(...at);
  s.castShadow = true; s.shadow.mapSize.set(4096, 4096); const c = s.shadow.camera; c.left = c.bottom = -span; c.right = c.top = span; c.near = 1; c.far = 320; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.06;
  B.scene.add(s, s.target);
}

// ------------------------------------------------------------------------------------------ the five places
type Rocks = Map<string, THREE.BufferGeometry>;
type Make = (aspect: number, rocks: Rocks) => { B: Builder; camera: THREE.PerspectiveCamera; cuts: [number, number]; look: Record<string, unknown> };

/** High war camp at dusk: palisade, hide tents, totems, a sparring ring, an ogre's cave under the peaks. */
const tuskhold: Make = (aspect, rocks) => {
  const h = (x: number, z: number) => {
    const side = st(16, 52, Math.abs(x + 4)) * (14 + 10 * fbm(x * 0.05, z * 0.05)) * st(20, -20, z);
    const far = st(-52, -190, z) * (8 + 62 * ridge(x * 0.0115 + 3.3, z * 0.0115 + 1.7, 6)) * (0.55 + 0.45 * st(10, 90, Math.abs(x + 25)));
    return side * (0.6 + 0.8 * ridge(x * 0.05, z * 0.05, 4)) + far + fbm(x * 0.12, z * 0.12) * 1.4 - 0.6 + st(-6, -46, z) * 3.5;
  };
  const B = new Builder(h, 11, rocks), S = BIOMES.barrows, bone = 0xe6dcc4;
  B.ground({ a: 'Ground103', b: 'Ground067', ta: 0x6a5640, tb: 0x7e6648, rock: 0x6a6872, snow: 0.38, snowColor: 0xdfe8f8, wet: 0.7 });
  const rockM = propMaterial(S, { scan: { id: 'Rock023', size: 4, tint: 0x746e6a }, coverage: 0.25 });
  B.palisade(-30, -14, -17, -25); B.palisade(-17, -25, -9.4, -27); B.palisade(-2.6, -27, 8, -24); B.palisade(8, -24, 24, -12);
  for (const x of [-9.4, -2.6]) { // gate towers
    const z = -27, y = h(x, z);
    for (const a of [-0.8, 0.8]) for (const c of [-0.8, 0.8]) B.part(cyl(0.22, 0.3, 8.5, 7), x + a, y + 4, z + c, { c: 0x5a4028, j: 0.12 });
    B.part(box(3, 0.25, 3), x, y + 6.2, z, { c: 0x7a5836 });
    for (let i = 0; i < 4; i++) B.part(box(3.1, 0.7, 0.14), x + Math.sin(i * 1.571) * 1.5, y + 6.8, z + Math.cos(i * 1.571) * 1.5, { c: 0x65482c }, 0, i * 1.571);
    B.part(cone(2.7, 2.2, 6), x, y + 9.5, z, { c: 0x7e4228, j: 0.2 }); B.part(sphere(0.4, 1), x, y + 10.8, z, { c: bone });
  }
  B.part(box(8.4, 0.5, 0.6), -6, h(-6, -27) + 5.4, -27, { c: 0x5a4028 });
  for (let i = -3; i <= 3; i++) B.part(sphere(0.38, 1), -6 + i * 1.05, h(-6, -27) + 4.75 - Math.abs(i) * 0.06, -26.7, { c: bone });
  const tent = (x: number, z: number, s: number, c: number, ry: number) => {
    B.b.push(T(x, h(x, z), z, 0, ry, 0, s));
    for (let i = 0; i < 9; i++) { const a = (i + 0.5) / 9 * 6.283; B.b.add(cyl(0.05, 0.07, 4.9, 5), T(Math.sin(a) * 0.9, 2.15, Math.cos(a) * 0.9, -0.46, a), { c: 0x5a4028 }); }
    for (let i = 0; i < 9; i++) { if (i === 0) continue; // the door gap
      const g = new THREE.CylinderGeometry(0.16, 2.1, 3.6, 3, 2, true, (i - 0.5) / 9 * 6.283, 6.283 / 9 * 1.02), k = darken(c, B.rr(0.72, 1.12));
      B.b.add(g, T(0, 1.75, 0), { c: k, j: 0.08 }); const inn = g.toNonIndexed().scale(0.97, 1, 0.97), p = inn.getAttribute('position') as THREE.BufferAttribute;
      for (let q = 0; q < p.count; q += 3) { const bx = p.getX(q), by = p.getY(q), bz = p.getZ(q); p.setXYZ(q, p.getX(q + 1), p.getY(q + 1), p.getZ(q + 1)); p.setXYZ(q + 1, bx, by, bz); }
      B.b.add(inn, T(0, 1.75, 0), { c: darken(c, 0.6) }); }
    for (const y of [0.7, 1.5]) B.b.add(torus(2.13 - y * 0.55, 0.05, 4, 18, 5.4), T(0, y, 0, Math.PI / 2, 0, -1.1), { c: 0x8a3422 });
    B.b.add(sphere(0.22, 1), T(0, 0.5, 0.2), { c: 0xffa040, e: 5, ec: 0xff8020 }); B.b.pop();
    B.light([x + Math.sin(ry) * s * 1.2, h(x, z) + s, z + Math.cos(ry) * s * 1.2], 0xff9a40, 10 * s, 9);
  };
  tent(-15, -14, 1.5, 0xb08e60, 0.6); tent(-22, -7, 1.7, 0x9e6a44, 1.0); tent(5, -17, 1.4, 0xb8966a, -0.3); tent(13, -10, 1.8, 0x925c3e, -0.6); tent(-12, -20.5, 1.1, 0xa4885c, 0.3); tent(20, -3, 1.7, 0xa88058, -0.9); tent(1, -21.5, 1.05, 0x9a7048, 0);
  const totem = (x: number, z: number, H: number, k: number, ry = 0) => {
    B.b.push(T(x, h(x, z) - 0.2, z, 0, ry)); const cs = [0xa03422, 0xd0a044, 0x3f7a6a, 0x6e482a], n = Math.round(H / 1.5), eye: Paint = { c: 0xffc040, e: 4, ec: 0xffa020 };
    for (let i = 0; i < n; i++) {
      const c = cs[(i + k) % 4], y = i * 1.45;
      B.b.add(chamferBox(1.35, 1.4, 1.25, 0.18), T(0, y + 0.7, 0, 0, i % 2 ? 0.1 : -0.1), { c, j: 0.1 });
      B.b.add(box(1.0, 0.18, 0.3), T(0, y + 1.16, 0.62), { c: darken(c, 0.55) }); B.b.add(cone(0.18, 0.5, 4), T(0, y + 0.82, 0.75), { c: darken(c, 1.15) });
      for (const s of [-1, 1]) { B.b.add(sphere(0.15, 1), T(s * 0.32, y + 0.96, 0.62), eye); B.b.add(cone(0.09, 0.4, 5), T(s * 0.25, y + 0.5, 0.72), { c: 0xe8dcc0 }); }
      B.b.add(box(0.85, 0.2, 0.2), T(0, y + 0.34, 0.6), { c: 0x1a100a });
      if (i === n - 2) for (const s of [-1, 1]) for (let f = 0; f < 5; f++) B.b.add(box(2.7 - f * 0.4, 0.34, 0.1), T(s * (1.75 - f * 0.12), y + 1.45 - f * 0.3, 0, 0, 0, s * (0.42 - f * 0.12)), { c: f % 2 ? 0xe0cfa0 : darken(c, 1.05) });
    }
    const y = n * 1.45; B.b.add(sphere(0.75, 2), T(0, y + 0.55, 0), { c: bone }); B.b.add(box(0.8, 0.42, 0.5), T(0, y + 0.1, 0.42), { c: 0xd8ccb0 });
    for (const s of [-1, 1]) { B.b.add(sphere(0.2, 1), T(s * 0.28, y + 0.58, 0.6), { c: 0x120a08 }); B.b.add(lathe([[0.24, 0], [0.16, 0.8], [0, 1.7]], 6), T(s * 0.6, y + 0.8, 0, 0, 0, -s * 0.8), { c: 0xd8caa0 }); }
    B.b.pop();
  };
  totem(-10.5, -9.5, 8.5, 0, 0.3); totem(6.5, -7.5, 6.5, 2, -0.2); totem(-26, -2, 6, 1, 0.5);
  B.fire(-4.2, -8.5, 1.7, 420); B.fire(16.5, -5.5, 0.8, 60); B.fire(-18.5, -10, 0.8, 70); B.light([-6, 6, -29], 0xff9040, 90);
  B.smoke.push({ at: [-4.2, 4, -8.5], r: 1.1, h: 24, lean: 8, color: '#4a4048', density: 0.42, lit: '#ff9a50' }, { at: [16.5, 3, -5.5], r: 0.6, h: 14, lean: 5, color: '#4a4048', density: 0.35 });
  for (const [n, x, z, s] of [['boulder', 34, -34, 9], ['rock09', 42, -30, 11], ['boulder', 21, -40, 9], ['mossy_4', 31, -46, 14], ['rock07', -34, -24, 9], ['mossy_4', -42, -34, 14]] as const) B.rock(n, rockM, x, z, s);
  B.part(sphere(3.6, 2), 27, h(27, -29) + 2.2, -30, { c: 0x050304, r: 1 }, 0, -0.5, 0, [1, 1, 0.4]); B.light([26, h(26, -27) + 3, -27], 0xff7a30, 60, 22);
  for (let i = 0; i < 24; i++) { const x = B.rr(-34, 34), z = B.rr(-34, 9); if (Math.abs(x + 1) < 14 && z > -22) continue; B.rock(['mossy_1', 'mossy_2', 'stone', 'rock07'][i % 4], rockM, x, z, B.rr(0.5, 1.8)); }
  B.kit('weaponrack', -8.5, -14, 0.5, 2); B.kit('weaponrack', 2.6, -13.5, -0.5, 2); B.kit('target', 9, -14, -0.7, 2.4);
  for (const [x, z, k] of [[-12.5, -6, 0], [-13.3, -5, 1], [10.6, -4, 0], [11.4, -4.6, 0], [10.9, -3.1, 1], [-19, -13, 0]] as const) B.kit(k ? 'crate' : 'barrel', x, z, B.r() * 6, 1.3);
  for (const [x, z] of [[-8, 3.4], [8.6, 1.8], [-16.5, 1], [17.5, 2]] as const) B.kit('h_post_skull', x, z, B.rr(-0.4, 0.4), 2.8);
  const pine = propMaterial(S, { grain: 0.3, coverage: 0.4, rough: 0.95 }), pines = [30, 31, 32, 33].map((s) => pineGeo(S, s));
  for (let i = 0; i < 60; i++) { const x = (i % 2 ? 1 : -1) * B.rr(24, 62) - 4, z = B.rr(-75, -16); if (h(x, z) > 32) continue; B.mesh(pines[i % 4], pine, x, h(x, z) - 0.3, z, B.r() * 6, B.rr(1.1, 2)); }
  B.mesh(pines[0], pine, -15.5, h(-15.5, 7), 7, 1, 1.3); B.mesh(pines[1], pine, 17.5, h(17.5, 7), 7, 2, 1.5);
  for (let i = 0; i < 15; i++) { const a = -2.7 + i / 15 * 5.2 + B.rr(-0.1, 0.1), x = 1.6 + Math.sin(a) * B.rr(5.4, 6.6), z = -3.6 - Math.cos(a) * B.rr(4.4, 5.4); if (Math.hypot(x + 4.2, z + 8.5) > 2.6) B.units.push({ kind: 'orc', x, z, yaw: Math.atan2(1.6 - x, -3.6 - z) }); }
  B.units.push({ kind: 'orc', x: 0.1, z: -3.4, yaw: 1.3, walk: 2.4 }, { kind: 'orc', x: 3.3, z: -3.5, yaw: -1.4, walk: 2.4 },
    { kind: 'shaman', x: -6.9, z: -6.2, yaw: 1.4 }, { kind: 'shaman', x: -5.6, z: -11.8, yaw: 0.5 }, { kind: 'shaman', x: -8.0, z: -8.8, yaw: 1.2 },
    { kind: 'ogre', x: 20, z: -21, yaw: -0.6, walk: 1.2, s: 1.35 }, { kind: 'ogre', x: -12, z: 0.4, yaw: 0.75, walk: 1, s: 1.15 },
    { kind: 'orc', x: -4.6, z: -23, yaw: 0.1, walk: 2 }, { kind: 'orc', x: -7.2, z: -25, yaw: 0.05, walk: 2 }, { kind: 'orc', x: -5.4, z: -20, yaw: 0.2, walk: 2 }, { kind: 'orc', x: -8.4, z: -20, yaw: 0.2, walk: 2 }, { kind: 'orc', x: 12, z: 0.5, yaw: -1.4, walk: 1.5 });
  sun(B, [-0.72, 0.3, -0.35], 0xffa060, 2.6); B.scene.add(new THREE.HemisphereLight(0x8a9ad8, 0x5a4030, 1.5));
  return { B, camera: camera(aspect, 44, [-1, 7.4, 17], [2.4, 3.9, -14]), cuts: [17, 52],
    look: { sky: ['#1c2350', '#7a5a86', '#ff9a58'], sun: [0.2, 0.05, '#ffd0a0', 0.04], clouds: ['#3a3560', '#ff9468', 0.62], fog: '#a07896', fogNear: 26, fogFar: 230, fogMax: 0.86, low: 0.3, exposure: 1.15, tint: ['#1a1838', '#ffd8a8'], sat: 1.12, stars: 0.25 } };
};

/** An army buried in ranks: snow barrows with stone doors, the column forming up under the moon. */
const barrow: Make = (aspect, rocks) => {
  const mounds: [number, number, number, number][] = [[-21, -20, 11, 7], [-6, -37, 12, 8.4], [15, -27, 12, 7.6], [30, -12, 10, 6], [-36, -4, 11, 7], [-28, -48, 15, 9.5], [12, -58, 17, 11], [40, -46, 16, 10], [-55, -30, 16, 10]];
  const h = (x: number, z: number) => {
    let y = fbm(x * 0.09, z * 0.09) * 1.3 - 0.5;
    for (const [mx, mz, r, H] of mounds) { const d = Math.hypot(x - mx, z - mz) / r; if (d < 1) y = Math.max(y, H * (1 - d * d) ** 0.8 + 0.3 * fbm(x * 0.4, z * 0.4)); }
    return y + st(-75, -210, z) * (7 + 52 * ridge(x * 0.012 + 8, z * 0.012, 6));
  };
  const B = new Builder(h, 23, rocks), F = BIOMES.frost;
  B.ground({ a: 'Snow006', b: 'Gravel040', ta: 0xbfd0e6, tb: 0x5a6676, rock: 0x59626f, snow: 0.95, snowColor: 0xd5e4fa, rough: 0.8 });
  const stoneM = propMaterial(F, { grain: 1, coverage: 0.7 }), rockM = propMaterial(F, { scan: { id: 'Rock023', size: 4, tint: 0x6d7886 }, coverage: 0.7 }), wood = propMaterial(F, { grain: 0.5, coverage: 0.5 });
  for (const [mx, mz, r, H] of mounds.slice(0, 5)) { // dressed-stone doors with a cold light inside
    const a = Math.atan2(-1 - mx, 12 - mz), dx = Math.sin(a), dz = Math.cos(a), px = mx + dx * r * 0.76, pz = mz + dz * r * 0.76, y = h(mx + dx * (r + 1), mz + dz * (r + 1)) - 0.2, k = H / 7;
    B.b.push(T(px, y, pz, 0, a, 0, k)); const p: Paint = { c: 0x8a95a6, j: 0.14, r: 0.9 };
    for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) B.b.add(chamferBox(1.35, 1.12, 1.7, 0.1), T(s * 2.1, 0.56 + i * 1.1, 0.3, 0, s * 0.03 * i), p); B.b.add(chamferBox(1, 2.4, 4.6, 0.12), T(s * 3.2, 1, 1.3, 0, s * 0.35), { ...p, c: 0x748090 }); }
    B.b.add(chamferBox(6.6, 1.3, 2, 0.14), T(0, 5.05, 0.35), p); B.b.add(chamferBox(4.6, 1, 1.7, 0.12), T(0, 6.1, 0.2), p);
    B.b.add(box(2.9, 4.4, 0.3), T(0, 2.2, -0.9), { c: 0x02060c, e: 0.6, ec: 0x1a5a90 });
    B.b.add(sphere(0.42, 1), T(0, 5.1, 1.42), { c: 0xa8f0ff, e: 5, ec: 0x60d0ff }); B.b.add(torus(0.7, 0.1, 5, 14), T(0, 5.1, 1.38), { c: 0x4a5564 });
    for (let i = 0; i < 4; i++) B.b.add(chamferBox(4.6 + i * 0.5, 0.22, 0.8, 0.05), T(0, 0.35 - i * 0.12, 1.5 + i * 0.8), { ...p, c: 0x929dad });
    B.b.pop(); B.light([px + dx * 2.2 * k, y + 2.4 * k, pz + dz * 2.2 * k], 0x58c8ff, 60 * k, 26); B.glow([px + dx, y + 2.6 * k, pz + dz], 6 * k, '#5ac8ff', 0.55);
  }
  const stones = [101, 102, 103].map((s) => standingStoneGeo(F, s));
  for (let i = 0; i < 8; i++) { const z = 2 - Math.floor(i / 2) * 8.2, x = -1.5 + (i % 2 ? 1 : -1) * (6.6 + (i % 3)); B.mesh(stones[i % 3], stoneM, x, h(x, z) - 0.2, z, B.rr(-0.4, 0.4), B.rr(1.15, 1.5)); }
  for (const [x, z] of [[-9.5, 6.5], [9.5, 3], [13, -6], [-14, -5], [17, 4]] as const) B.mesh(gravesGeo(F, 40 + Math.round(x)), stoneM, x, h(x, z), z, B.rr(-0.4, 0.4), 1.25);
  for (const [x, z, s] of [[-14.5, 5.5, 1.9], [17, 4, 2.1], [24, -22, 1.6], [-33, -20, 1.8], [2.4, -50, 1.8], [-13, -29, 1.3]] as const) B.mesh(deadTreeGeo(F, 60 + Math.round(x)), wood, x, h(x, z) - 0.3, z, B.r() * 6, s);
  for (let i = 0; i < 22; i++) { const x = B.rr(-38, 38), z = B.rr(-50, 9); if (Math.abs(x + 1) < 7) continue; B.rock(['mossy_1', 'stone', 'rock07', 'slab'][i % 4], rockM, x, z, B.rr(0.5, 1.6)); }
  for (const [x, z] of [[-5.4, 1.5], [3.6, 1.2], [-6.4, -12], [3.3, -13]] as const) { const y = h(x, z); B.part(cyl(0.11, 0.16, 3.6, 6), x, y + 1.7, z, { c: 0x4a4648 }); B.part(box(1.1, 0.14, 0.14), x + 0.45, y + 3.4, z, { c: 0x4a4648 }); kitAdd(B.b, 'h_lantern', x + 0.85, y + 2.1, z, 0, { h: 1.2 });
    B.part(sphere(0.2, 1), x + 0.85, y + 2.55, z, { c: 0xa8f0ff, e: 5, ec: 0x60d0ff }); B.light([x + 0.85, y + 2.4, z + 0.5], 0x7ad8ff, 12, 13); B.glow([x + 0.85, y + 2.6, z], 1.7, '#7ad8ff', 0.7); }
  B.kit('h_arch_gate', -3.2, -22, 0, 7); B.kit('h_fence', -10, -22, 0, 2.4); B.kit('h_fence', 3.8, -22, 0, 2.4);
  for (let r = 0; r < 13; r++) for (let c = 0; c < 4; c++) { const z = 3.5 - r * 2.35, bend = Math.max(0, -z - 14) * 0.16; B.units.push({ kind: 'skeleton', x: -3.2 + c * 1.45 - bend + B.rr(-0.1, 0.1), z: z + B.rr(-0.12, 0.12), yaw: 0.02 + (bend > 0 ? 0.16 : 0), walk: 2.2 }); }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) B.units.push({ kind: 'skeleton', x: 13.5 + c * 1.5 - r * 0.5, z: -15 + r * 1.8, yaw: -0.5 }, { kind: 'skeleton', x: -20 + c * 1.5 + r * 0.4, z: -9.5 + r * 1.8, yaw: 0.55 });
  B.units.push({ kind: 'skeleton', x: 4.7, z: -2.6, yaw: -0.6, s: 1.3, affix: 1 });
  for (const [x, y, z, yaw] of [[-9.2, 2.2, -1.5, 0.5], [8.8, 3.2, -9, -0.5], [-14, 6.5, -17, 0.6], [20, 5, -19, -0.6], [3, 7, -30, -0.1], [9.6, 2.0, 1.4, -0.6]]) B.units.push({ kind: 'wraith', x, y, z, yaw, walk: 1 });
  sun(B, [0.42, 0.62, -0.62], 0x9ec4ff, 2.7); B.scene.add(new THREE.HemisphereLight(0x5a80c8, 0x243040, 1.4));
  B.smoke.push({ at: [-14, 1, -14], r: 6, h: 5, lean: 14, color: '#8fb8dc', density: 0.2 }, { at: [8, 1, -20], r: 7, h: 6, lean: 12, color: '#8fb8dc', density: 0.2 });
  return { B, camera: camera(aspect, 44, [1.6, 6.8, 17.5], [0.9, 3.8, -14]), cuts: [16, 48],
    look: { sky: ['#050b1e', '#16305a', '#4f86b4'], sun: [0.3, 0.42, '#eef6ff', 0.034], clouds: ['#122244', '#7fb0d8', 0.42], fog: '#5f8fbe', fogNear: 20, fogFar: 190, fogMax: 0.85, low: 0.5, exposure: 1.2, tint: ['#081430', '#dcefff'], sat: 1.05, stars: 1, aurora: '#5affc8' } };
};

/** The wound in the sky: a black glass plain, a cathedral's bones, and the gate the Warlord walks out of. */
const hellgate: Make = (aspect, rocks) => {
  const h = (x: number, z: number) => st(17, 9, Math.hypot(x + 3, (z + 34) * 1.05)) * 4.2 + fbm(x * 0.1, z * 0.1) * 1.8 - 0.9
    + st(24, 60, Math.abs(x + 3)) * (7 + 16 * ridge(x * 0.04, z * 0.04, 4)) * st(14, -14, z) + st(-85, -200, z) * (6 + 62 * ridge(x * 0.013 + 2, z * 0.013 + 6, 6) ** 1.25);
  const B = new Builder(h, 37, rocks), I = BIOMES.inferno;
  B.ground({ a: 'Rock023', b: 'Ground103', ta: 0x3a3034, tb: 0x40322c, rock: 0x463634, lava: 1, wet: 0.8, size: 5, rough: 0.55 });
  const obs = propMaterial(I, { grain: 0.25, rough: 0.2, coverage: 0.1, emberCracks: true, metal: 0.1 }), rockM = propMaterial(I, { scan: { id: 'Rock023', size: 4, tint: 0x4a3a36 }, coverage: 0.3 }), charred = propMaterial(I, { grain: 0.5, emberCracks: true, rough: 0.9 });
  const gx = -3, gz = -36, gy = h(gx, gz) + 9.6;
  for (let i = 0; i < 30; i++) { // broken ring
    if (i === 6 || i === 7) continue; const a = i / 30 * 6.283 + 0.1, R = 10.4 + B.rr(-0.25, 0.35), k = B.rr(0.85, 1.25), s = Math.sin(a), c = Math.cos(a);
    B.part(chamferBox(2.75, 2.4 * k, 2.8 * k, 0.2), gx + s * R, gy + c * R, gz, { c: darken(0x665048, B.rr(0.7, 1.2)), j: 0.12 }, 0, 0, -a);
    if (i % 3 === 0) { B.part(chamferBox(0.4, 1.5, 0.3, 0.05), gx + s * R, gy + c * R, gz + 1.65, { c: 0xff7030, e: 5, ec: 0xff3a08 }, 0, 0, -a); B.part(cone(0.85, 4.4 * k, 5), gx + s * (R + 2.8), gy + c * (R + 2.8), gz, { c: 0x30242a, r: 0.35 }, 0, 0, -a); }
  }
  { // the burning vortex
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), P: N = positionWorld, p: N = P.xy.sub(vec2(gx, gy)), r: N = p.length().div(9.6), sw: N = p.y.atan(p.x).add(r.mul(4.6));
    const q: N = vec2(sw.cos(), sw.sin()).mul(r.mul(9).add(3)), f: N = nz(q, 11, 0.3).x.mul(0.6).add(nz(q, 4.3, 1.1).x.mul(0.4));
    const hot: N = mix(col(0x5a0a04).mul(0.7), col(0xff5a14).mul(2.6), ss(0.44, 0.62, f)), core: N = ss(0.55, 0.0, r);
    m.colorNode = mix(hot, col(0xffd890).mul(5), core.mul(core).mul(0.9)).add(col(0xff3a08).mul(ss(0.8, 1.0, r)).mul(2));
    B.mesh(new THREE.CircleGeometry(9.7, 64), m, gx, gy, gz - 0.3).castShadow = false;
  }
  for (let i = 0; i < 9; i++) B.part(chamferBox(11 - i * 0.55, 0.62, 1.5, 0.06), gx + 0.2, h(gx, gz + 17) - 0.15 + i * 0.5, gz + 18.4 - i * 1.35, { c: darken(0x6a5650, B.rr(0.85, 1.1)), j: 0.08 });
  const rib = (z: number, W: number, H: number, bl: number, br: number) => { // cathedral arches, some broken
    for (const s of [-1, 1]) {
      const keep = s < 0 ? bl : br, n = 20, x0 = gx + s * W, y0 = Math.min(h(x0, z), 6) - 0.5;
      const at = (t: number): [number, number] => { const u = Math.max(0, (t - 0.45) / 0.55); return [x0 - s * W * u ** 1.5, y0 + H * (t < 0.45 ? t * 1.3 : 0.585 + 0.415 * Math.sin(u * 1.5))]; };
      for (let i = 0; i < n; i++) {
        const t = i / n; if (t > keep) break; const [ax, ay] = at(t), [cx, cy] = at((i + 1) / n), sz = 1.9 - t * 0.7;
        B.part(chamferBox(sz, Math.hypot(cx - ax, cy - ay) * 1.12, sz * 1.1, 0.12), (ax + cx) / 2, (ay + cy) / 2, z, { c: darken(0x5c4a48, B.rr(0.7, 1.15)), j: 0.1 }, 0, 0, -Math.atan2(cx - ax, cy - ay));
      }
      B.part(chamferBox(2.9, 0.5, 3, 0.1), x0, y0 + H * 0.55, z, { c: 0x6e5852 });
      B.part(chamferBox(2.8, 1.6, 2.8, 0.2), x0, y0 + 0.6, z, { c: 0x544442 });
      const bx = x0 + s * 4.4, by = Math.min(h(bx, z), 9) - 0.6, bh = H * B.rr(0.8, 1.15);
      B.part(chamferBox(2, bh, 2, 0.16), bx, by + bh / 2, z, { c: darken(0x524444, B.rr(0.8, 1.1)), j: 0.08 }); for (const a of [-0.8, 0.8]) for (const c of [-0.8, 0.8]) B.part(cone(0.5, 2, 4), bx + a, by + bh + 0.9, z + c, { c: 0x40343a });
      B.part(cone(1.3, bh * 0.5, 4), bx, by + bh * 1.25, z, { c: 0x3c3036, r: 0.5 }, 0, Math.PI / 4);
    }
  };
  rib(-3, 11.5, 17, 0.5, 1); rib(-12.5, 11.5, 18.5, 1, 1); rib(-22, 12, 20, 1, 0.62);
  B.glow([gx, gy, gz], 21, '#ff5a1e', 1); B.light([gx, gy, gz + 7], 0xff6020, 950, 95); B.light([gx, 5, gz + 21], 0xff7a30, 170, 40);
  const spikes = [90, 91, 92, 93, 94, 95].map((s) => spikeGeo(I, s, 'obsidian'));
  for (let i = 0; i < 30; i++) { const x = gx + (i % 2 ? 1 : -1) * B.rr(17, 52), z = B.rr(-66, 4); B.mesh(spikes[i % 6], obs, x, h(x, z) - 0.4, z, B.r() * 6, B.rr(0.9, 3)); }
  B.mesh(spikes[5], obs, -13.5, h(-13.5, 7) - 0.4, 7.5, 1, 1.2); B.mesh(spikes[2], obs, 13.6, h(13.6, 6) - 0.4, 7, 4, 1.3);
  for (let i = 0; i < 26; i++) { const x = B.rr(-24, 20), z = B.rr(-26, 8); if (Math.abs(x - gx) < 7) continue; B.rock(['stone', 'rock07', 'boulder'][i % 3], rockM, x, z, B.rr(0.5, 1.7)); }
  for (const [x, z] of [[-14, -9], [11, -17], [14, 1]] as const) B.mesh(deadTreeGeo(I, 20 + Math.round(x), true), charred, x, h(x, z) - 0.2, z, B.r() * 6, 1.6);
  for (const [x, z] of [[-9.4, 1.5], [4.4, 1.2], [-9.4, -8], [4.2, -8]] as const) {
    const y = h(x, z), ir: Paint = { c: 0x342a2a, m: 0.6, r: 0.5 }; B.part(cyl(0.12, 0.16, 2.6, 6), x, y + 1.2, z, ir); B.part(lathe([[0.3, 0], [0.95, 0.5], [1.05, 0.85]], 9), x, y + 2.4, z, ir); B.part(sphere(0.7, 1), x, y + 3, z, { c: 0xffa040, e: 5, ec: 0xff6a18 }, 0, 0, 0, [1, 0.5, 1]);
    B.light([x, y + 4, z], 0xff7a28, 50, 22); B.glow([x, y + 3.1, z], 3, '#ff8a3a', 0.9, 1.7);
  }
  for (let i = 0; i < 30; i++) { const a = B.rr(0, 6.28), R = B.rr(4, 20); B.units.push({ kind: 'imp', x: gx + Math.cos(a) * R, y: Math.max(1.5, gy - 7 + Math.sin(a) * R * 0.55), z: B.rr(-32, -4), yaw: B.rr(-0.9, 0.9), walk: 5 }); }
  B.units.push({ kind: 'boss', x: gx + 0.2, z: -13.6, yaw: 0.16, s: 1.45, walk: 1.4 }, { kind: 'imp', x: -8.4, y: 3.2, z: 4, yaw: 0.8, walk: 4 }, { kind: 'imp', x: 5.2, y: 4.2, z: 3, yaw: -0.8, walk: 4 }, { kind: 'imp', x: -11.8, y: 6.4, z: 0, yaw: 0.6, walk: 4 });
  sun(B, [0.5, 0.62, -0.5], 0xff8a60, 0.9); B.scene.add(new THREE.HemisphereLight(0x6a5a9c, 0x4a2a2c, 1.7)); const rim = new THREE.DirectionalLight(0xb8a8ff, 1.1); rim.position.set(-20, 14, 30); B.scene.add(rim);
  B.smoke.push({ at: [gx - 15, 12, -52], r: 6, h: 55, lean: -18, color: '#1c1014', density: 0.7, lit: '#ff5a20' }, { at: [gx + 19, 10, -56], r: 6, h: 58, lean: 16, color: '#1c1014', density: 0.7, lit: '#ff5a20' });
  return { B, camera: camera(aspect, 46, [-0.6, 4.6, 18.5], [0.8, 7.2, -14]), cuts: [15.5, 45],
    look: { sky: ['#12060c', '#5a1614', '#ff6a24'], clouds: ['#1c0a10', '#ff5a22', 0.78], fog: '#74302a', fogNear: 26, fogFar: 220, fogMax: 0.8, low: 0.35, exposure: 1.15, tint: ['#160a24', '#ffe6c4'], sat: 1.0, stars: 0 } };
};

/** The Foundry's dark twin: chimneys, a molten river, an anvil the size of a church, and engines on the ramp. */
const anvilwrack: Make = (aspect, rocks) => {
  const riverX = (z: number) => 9.5 + Math.sin(z * 0.09) * 3.2 - (z + 10) * 0.12, climb = (z: number) => st(-20, -44, z) * 6;
  const h = (x: number, z: number) => fbm(x * 0.1, z * 0.1) * 1.1 - 0.5 - st(5.2, 2.8, Math.abs(x - riverX(z))) * 3 + climb(z)
    + st(30, 66, Math.abs(x)) * (6 + 14 * ridge(x * 0.05, z * 0.05, 4)) + st(-95, -210, z) * (5 + 46 * ridge(x * 0.012 + 5, z * 0.012 + 3, 6));
  const B = new Builder(h, 53, rocks);
  B.ground({ a: 'Gravel040', b: 'PavingStones070', ta: 0x4e4644, tb: 0x5c5250, rock: 0x504644, wet: 0.7, rough: 0.85 });
  {
    const g = new THREE.PlaneGeometry(9, 110, 12, 120); g.rotateX(-Math.PI / 2); const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i) - 40; p.setXYZ(i, p.getX(i) + riverX(z), -1.7 + climb(z), z); }
    g.computeVertexNormals(); const m = new THREE.MeshBasicNodeMaterial(), P: N = positionWorld, q: N = P.xz.mul(vec2(1, 0.45));
    m.colorNode = mix(col(0xffb040).mul(5.5), col(0x8a1c06).mul(0.9), ss(0.42, 0.66, nz(q, 6, 0.2).x.mul(0.65).add(nz(P.xz, 2.3, 1.1).x.mul(0.35)))); B.mesh(g, m).castShadow = false;
    for (const z of [6, -4, -14, -25, -36]) { const x = riverX(z), y = climb(z); B.light([x, y + 1.4, z], 0xff7020, 130, 28); B.glow([x, y - 1.2, z], 6, '#ff7a28', 0.5); }
  }
  const iron: Paint = { c: 0x56545a, m: 0.6, r: 0.45, j: 0.08 }, rust: Paint = { c: 0x7e4c30, m: 0.3, r: 0.7, j: 0.14 }, brick: Paint = { c: 0x5e4a44, j: 0.12, r: 0.9 };
  const hall = (x: number, z: number, w: number, H: number, d: number, mouths: number) => {
    const y = h(x, z) - 1, f = z + d / 2; B.part(chamferBox(w, H, d, 0.3), x, y + H / 2, z, brick);
    for (let i = 0; i <= 6; i++) B.part(chamferBox(0.9, H + 0.6, 0.9, 0.1), x - w / 2 + i * w / 6, y + H / 2, f + 0.2, iron);
    for (const k of [0.55, 0.78, 1]) B.part(chamferBox(w + 1, 0.6, d + 1, 0.1), x, y + H * k, z, rust);
    for (let i = 0; i < mouths; i++) { const mx = x - w / 2 + (i + 0.5) * w / mouths; B.part(cyl(1.7, 1.7, 0.5, 18), mx, y + 3.4, f + 0.15, { c: 0xffc060, e: 4.5, ec: 0xff7a1c }, Math.PI / 2); B.part(torus(1.85, 0.32, 6, 18), mx, y + 3.4, f + 0.45, iron); for (const k of [-0.8, 0, 0.8]) B.part(box(0.16, 3.4, 0.16), mx + k, y + 3.4, f + 0.6, iron); B.light([mx, y + 3.6, f + 2.6], 0xff7a28, 120, 30); B.glow([mx, y + 3.4, f + 0.6], 4.5, '#ff8a34', 0.8); }
    for (let i = 0; i < Math.round(w / 2.2); i++) B.part(box(0.9, 1.3, 0.2), x - w / 2 + 1.2 + i * 2.2, y + H * 0.89, f + 0.05, { c: 0xffb050, e: B.r() < 0.7 ? 2.4 : 0.1, ec: 0xff8a2a });
    for (let i = 0; i < 4; i++) B.part(new THREE.CylinderGeometry(w / 8 * 1.15, w / 8 * 1.15, d, 3, 1), x - w / 2 + (i + 0.5) * w / 4, y + H + w / 26, z, { c: 0x3a3236, m: 0.3, r: 0.6 }, Math.PI / 2, 0, 0);
  };
  hall(-12, -40, 26, 13, 12, 4); hall(26, -46, 20, 11, 11, 3); hall(-34, -30, 14, 9, 10, 2);
  for (const [x, z, H, r] of [[-20, -47, 34, 2.6], [-9, -50, 41, 3], [3, -49, 30, 2.3], [20, -54, 37, 2.8], [33, -53, 28, 2.4], [-36, -42, 26, 2.2], [-46, -60, 34, 3], [48, -66, 36, 3]]) {
    const y = h(x, z) - 1; for (let i = 0; i < 6; i++) { const t = i / 6, r0 = r * (1 - t * 0.38), r1 = r * (1 - (t + 1 / 6) * 0.38); B.part(cyl(r1, r0, H / 6 * 1.02, 14), x, y + H * (t + 1 / 12), z, { ...brick, c: darken(0x604a42, 1 - t * 0.3) }); B.part(torus(r0 * 1.02, 0.18, 5, 16), x, y + H * t + 0.3, z, rust, Math.PI / 2); }
    B.part(cyl(r * 0.8, r * 0.64, 1.6, 14), x, y + H + 0.6, z, iron); B.part(sphere(r * 0.55, 1), x, y + H + 1.2, z, { c: 0xff9040, e: 4, ec: 0xff5a14 });
    B.smoke.push({ at: [x, y + H + 1.5, z], r: r * 0.9, h: 44, lean: 26, color: '#231a1c', density: 0.8, lit: '#ff6a2a' }); B.glow([x, y + H + 1.6, z], r * 3.2, '#ff6a24', 0.6);
  }
  { // the great anvil on its plinth, the steam hammer raised over it
    const x = -5.5, z = -17, y = h(x, z) - 0.3, A: Paint = { c: 0x6a686e, m: 0.6, r: 0.34, j: 0.05 };
    B.part(chamferBox(11, 1.6, 7.5, 0.3), x, y + 0.6, z, { c: 0x6a5c56 }); B.part(chamferBox(8.6, 1.2, 5.8, 0.25), x, y + 1.9, z, { c: 0x5c504c });
    B.part(chamferBox(5.4, 1.1, 3.4, 0.3), x, y + 3, z, A); B.part(chamferBox(3.2, 2, 2, 0.35), x, y + 4.3, z, A); B.part(chamferBox(7.2, 1.7, 3, 0.28), x + 0.3, y + 6, z, A); B.part(cone(1.3, 4.6, 12), x - 5.4, y + 6.15, z, A, 0, 0, Math.PI / 2);
    B.part(chamferBox(4.4, 0.5, 1.7, 0.12), x + 0.4, y + 7, z, { c: 0xffb060, e: 5, ec: 0xff6a18 }); B.light([x + 0.4, y + 9, z + 2.5], 0xff7a28, 260, 34); B.glow([x + 0.4, y + 7.2, z], 5, '#ff8a30', 1);
    for (const s of [-1, 1]) { B.part(chamferBox(1.2, 17, 1.4, 0.15), x + s * 6.6, y + 8.4, z - 1.6, iron); for (let i = 0; i < 6; i++) B.part(box(1.5, 0.3, 1.7), x + s * 6.6, y + 1.4 + i * 2.9, z - 1.6, rust); }
    B.part(chamferBox(15.6, 1.8, 2, 0.2), x, y + 17.2, z - 1.6, iron); B.part(cyl(0.7, 0.7, 5.5, 10), x + 0.3, y + 14.4, z - 0.9, { ...iron, c: 0x7a787e }); B.part(chamferBox(4, 3.4, 3, 0.3), x + 0.3, y + 11.4, z - 0.6, { ...A, c: 0x5a585e });
    B.part(cog(2.8, 12, 0.7), x - 6.6, y + 15, z - 0.3, rust); B.part(cog(1.9, 10, 0.7), x - 2.6, y + 16.6, z - 0.3, { ...rust, c: 0x8e6038 }, 0, 0, 0.2); B.part(cog(2.8, 12, 0.7), x + 6.6, y + 15, z - 0.3, rust, 0, 0, 0.3);
    chain(B.b, v3(x - 6, y + 16, z), v3(-18, h(-18, -24) + 11, -24), 1.2, 0.6, iron); chain(B.b, v3(x + 6, y + 16, z), v3(17, h(17, -22) + 12, -22), 1.6, 0.6, iron);
  }
  for (const [x, s] of [[-18, 1], [18, -1]] as const) { const z = x < 0 ? -24 : -22, y = h(x, z), lx = x + s * 5; // ladle cranes
    B.part(chamferBox(1.6, 13, 1.6, 0.2), x, y + 6, z, iron); B.part(box(7, 0.8, 0.8), x + s * 2.5, y + 12.4, z, iron); B.part(cyl(0.08, 0.08, 3.2, 5), lx, y + 10.8, z, iron); B.part(lathe([[0.4, 0], [1.4, 0.4], [1.6, 2], [1.3, 2.2]], 12), lx, y + 7.2, z, iron); B.part(sphere(1.2, 1), lx, y + 9.2, z, { c: 0xffb050, e: 4, ec: 0xff6a18 }, 0, 0, 0, [1, 0.3, 1]); B.glow([lx, y + 9.3, z], 3.5, '#ff8a34', 0.7); }
  { const x = riverX(-8), y = h(x - 6.5, -8) + 0.4; B.part(chamferBox(12.5, 0.7, 4.4, 0.1), x, y, -8, { c: 0x5c4a40, m: 0.3 }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) B.part(cyl(0.1, 0.1, 1.5, 5), x - 5.5 + i * 2.2, y + 1, -8 + s * 2, iron); }
  for (const [id, x, z, H, ry] of [['crate', -15, -6, 1.6, 0.3], ['crate', -16.2, -7.6, 1.8, 0.9], ['barrel', -13.8, -4.6, 1.5, 0], ['d_keg', 16.8, -3, 2, 0.5], ['barrel', 17.6, -5, 1.5, 0], ['scaffolding', -24, -21, 7, 0.2], ['stone_pile', -20, -3.5, 2.2, 1], ['weaponrack', -10, -9.5, 2.1, 0.4], ['k_catapult', 23, -12, 4.6, -0.8], ['k_ballista', -23, -9, 4, 0.8]] as const) B.kit(id, x, z, ry, H);
  const rockM = propMaterial(BIOMES.inferno, { scan: { id: 'Rock023', size: 4, tint: 0x4a403e }, coverage: 0.3 });
  for (let i = 0; i < 24; i++) { const x = B.rr(-34, 34), z = B.rr(-34, 9); if (Math.abs(x - riverX(z)) < 5.5 || (Math.abs(x + 5.5) < 12 && z < -1)) continue; B.rock(['stone', 'rock07', 'boulder'][i % 3], rockM, x, z, B.rr(0.5, 1.8)); }
  B.kit('d_torch', -9.6, 3.2, 0.4, 2.6); B.light([-9.4, 4, 4], 0xff8a30, 26, 16); B.glow([-9.6, h(-9.6, 3.2) + 2.5, 3.2], 1.6, '#ff9a40', 0.8, 0.8);
  const juggs: Unit[] = [{ kind: 'juggernaut', x: -2.6, z: -4.2, yaw: 0.28, walk: 1, s: 1.15 }, { kind: 'juggernaut', x: -14, z: -13.6, yaw: 0.5, walk: 1, s: 1.05 }, { kind: 'juggernaut', x: 22, z: -17, yaw: -0.45, walk: 1, s: 1.1 }, { kind: 'juggernaut', x: -25, z: -14.5, yaw: 0.6, walk: 1 }];
  B.units.push(...juggs, { kind: 'goblin', x: -6.4, z: 1.6, yaw: 0.5, walk: 3 }, { kind: 'goblin', x: 1.8, z: 0.8, yaw: -0.3, walk: 3 }, { kind: 'orc', x: -10.6, z: -1, yaw: 0.9, walk: 1.5 });
  for (let i = 0; i < 28; i++) { const x = B.rr(-19, 3), z = B.rr(-30, -5); if ((Math.abs(x + 5.5) < 6.5 && Math.abs(z + 17) < 5) || juggs.some((j) => Math.hypot(j.x - x, j.z - z) < 4)) continue; B.units.push({ kind: 'goblin', x, z, yaw: B.rr(-1, 1), walk: B.rr(1, 3) }); }
  sun(B, [-0.55, 0.66, 0.35], 0xd8a890, 1.3); B.scene.add(new THREE.HemisphereLight(0xa08890, 0x6a4028, 1.6));
  return { B, camera: camera(aspect, 46, [0.8, 6.6, 17], [1.6, 6.4, -14]), cuts: [15.5, 38],
    look: { sky: ['#17131a', '#4a322e', '#d0713c'], clouds: ['#1e181c', '#c0623a', 0.8], fog: '#7a4a38', fogNear: 24, fogFar: 180, fogMax: 0.86, low: 0.4, exposure: 1.15, tint: ['#100e18', '#ffdcb0'], sat: 1.04, stars: 0 } };
};

/** Under the cistern-towns: a cavern of drains, scrap shanties, a sump, and far too many goblins. */
const warrens: Make = (aspect, rocks) => {
  const lane = (z: number) => -3 + Math.sin(z * 0.1) * 3, sump = (x: number, z: number) => Math.hypot(x - 7.5, (z + 6) * 1.1);
  const h = (x: number, z: number) => {
    const d = Math.abs(x - lane(z));
    return fbm(x * 0.14, z * 0.14) * 1.4 - 0.7 + (st(8, 13, d) * 3.2 + st(17, 21, d) * 4.2) * st(14, 2, z) * st(4.8, 8, sump(x, z)) + st(22, 40, d) * 26 * (0.7 + 0.6 * ridge(x * 0.06, z * 0.06, 4))
      - st(5.6, 3.4, sump(x, z)) * 3.2 + st(-34, -46, z) * 5 + st(-56, -72, z) * 30;
  };
  const B = new Builder(h, 71, rocks), S = BIOMES.barrows;
  B.ground({ a: 'Ground103', b: 'Ground067', ta: 0x5c543a, tb: 0x6e5a3c, rock: 0x647058, wet: 1, rough: 0.85 }, 260, 380, -50);
  const rockM = propMaterial(S, { scan: { id: 'Rock023', size: 5, tint: 0x687460 }, coverage: 0.9 });
  { // the cavern roof, open over the old shaft
    const g = new THREE.PlaneGeometry(220, 160, 180, 130); g.rotateX(Math.PI / 2); g.translate(0, 0, -50); const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 31 - 13 * ridge(x * 0.05 + 9, z * 0.05, 5) - st(14, 40, Math.abs(x + 3)) * 9 + st(9.5, 6.5, Math.hypot(x + 7, z + 40)) * 60); }
    g.computeVertexNormals(); B.mesh(g, groundMaterial({ a: 'Rock023', b: 'Rock023', ta: 0x566050, tb: 0x566050, rock: 0x647058 }));
  }
  for (let i = 0; i < 46; i++) { const x = B.rr(-42, 40), z = B.rr(-70, -4), H = B.rr(4, 13); if (Math.hypot(x + 7, z + 40) < 11) continue; B.mesh(new THREE.ConeGeometry(H * 0.17, H, 7, 4), rockM, x, 26 - Math.abs(x + 3) * 0.1 - H / 2, z, B.r() * 6).rotation.x = Math.PI; }
  const eye: Paint = { c: 0xfff080, e: 6, ec: 0xffe040 };
  const drain = (x: number, y: number, z: number, r: number, ry: number, lit: boolean) => { // brick barrel mouths
    B.b.push(T(x, y, z, 0, ry));
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; for (const [q, d] of [[1, 0.6], [1.02, -0.8]]) B.b.add(chamferBox(r * 0.42, 0.7, 1.4, 0.08), T(Math.sin(a) * r * q, Math.cos(a) * r * q, d, 0, 0, -a), { c: darken(0x927e68, B.rr(0.7, 1.15)), j: 0.12 }); }
    B.b.add(cyl(r * 0.96, r * 0.96, 0.2, 20), T(0, 0, -0.5, Math.PI / 2), { c: 0x040604, e: lit ? 1.1 : 0, ec: 0x3a7a20 });
    if (lit) for (const k of [-0.5, 0.1, 0.55]) for (const e of [0, 0.38]) B.b.add(sphere(0.13, 1), T(k * r + e, -r * 0.35 + k * 0.4, 0.1), eye);
    B.b.pop(); if (lit) { B.light([x + Math.sin(ry) * 2.5, y, z + Math.cos(ry) * 2.5], 0x8aff50, 46, 20); B.glow([x, y, z], r * 1.9, '#8aff5a', 0.5); }
  };
  drain(-26, 11.5, -26, 3.4, 0.95, true); drain(-22.5, 7.6, -9, 2.4, 1.1, true); drain(20.5, 10.6, -24, 3.2, -0.85, true); drain(24, 9, -9, 2.5, -1.1, false); drain(-14, 15, -52, 3.6, 0.35, true); drain(8, 15, -55, 4.2, -0.2, true); drain(-3.5, 10, -57, 4.6, 0.03, true); drain(18, 18, -44, 2.6, -0.6, false);
  const shack = (x: number, z: number, s: number, ry: number, y = h(x, z)) => {
    B.b.push(T(x, y - 0.3, z, 0, ry, B.rr(-0.05, 0.05), s)); const W = B.rr(2.4, 3.2), H = B.rr(2.1, 2.8), D = 2.4, wood = [0x826242, 0x927048, 0x6e5a48, 0x5e6e5a];
    for (let i = 0; i < 7; i++) for (const f of [1, -1]) B.b.add(box(W / 7 * 0.94, H * B.rr(0.92, 1.1), 0.12), T(-W / 2 + (i + 0.5) * W / 7, H / 2, f * D / 2, 0, 0, B.rr(-0.03, 0.03)), { c: darken(wood[Math.floor(B.r() * 4)], B.rr(0.75, 1.15)), j: 0.1 });
    for (const f of [1, -1]) for (let i = 0; i < 5; i++) B.b.add(box(0.12, H, D / 5 * 0.94), T(f * W / 2, H / 2, -D / 2 + (i + 0.5) * D / 5), { c: darken(0x785a3a, B.rr(0.7, 1.15)), j: 0.1 });
    for (const f of [1, -1]) for (let i = 0; i < 4; i++) B.b.add(box(W / 4 * 1.25, 0.1, D * 0.78), T(-W / 2 + (i + 0.5) * W / 4, H + 0.5 + B.rr(-0.05, 0.08), f * D * 0.3, f * 0.55, 0, B.rr(-0.06, 0.06)), { c: darken([0x7a4e34, 0x86603c, 0x566656][i % 3], B.rr(0.8, 1.1)), j: 0.12 });
    B.b.add(box(0.72, 0.62, 0.1), T(-W * 0.2, H * 0.6, D / 2 + 0.09), { c: 0xffc860, e: 4, ec: 0xffa030 }); B.b.add(box(0.8, 0.09, 0.14), T(-W * 0.2, H * 0.6, D / 2 + 0.14), { c: 0x3a2a1a }); B.b.add(box(0.09, 0.7, 0.14), T(-W * 0.2, H * 0.6, D / 2 + 0.14), { c: 0x3a2a1a });
    B.b.add(box(0.85, 1.5, 0.1), T(W * 0.24, 0.75, D / 2 + 0.09), { c: 0x2a1c10 }); B.b.add(cyl(0.14, 0.14, 1.7, 7), T(W * 0.3, H + 1, -0.3, 0, 0, 0.12), { c: 0x5a5450, m: 0.5 }); B.b.add(cone(0.3, 0.3, 7), T(W * 0.24, H + 1.95, -0.3), { c: 0x5a5450, m: 0.5 });
    B.b.pop();
  };
  [[-13.6, -5, 1.15, 0.9], [-15, -13, 1.3, 0.8], [-14.4, -21, 1.25, 0.6], [-20.4, -17, 1.2, 0.8], [11.6, -14.6, 1.25, -0.7], [12.4, -22, 1.3, -0.6], [17.4, -17, 1.15, -0.8], [9.8, -30, 1.3, -0.4], [-13.4, -31, 1.4, 0.4], [15.8, -31, 1.3, -0.6], [-20.6, -28, 1.3, 0.7], [16.5, -3.4, 1.2, -1], [-8.6, -41, 1.4, 0.2], [2.6, -42, 1.4, -0.2]].forEach(([x, z, s, ry], i) => {
    shack(x, z, s, ry); if (i % 5 !== 3) shack(x + B.rr(-0.4, 0.4), z - 0.3, s * 0.78, ry + B.rr(-0.4, 0.4), h(x, z) + 3.4 * s);
    if (i % 2 === 0) B.light([x + Math.sin(ry) * 3.2, h(x, z) + 2.4, z + Math.cos(ry) * 3.2], 0xffa040, 22, 13);
  });
  { // rope bridge with lanterns
    const a: V3 = [-16.4, h(-16.4, -24) + 1, -25], c: V3 = [13.6, h(13.6, -25) + 1.4, -26], n = 44;
    for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (c[0] - a[0]) * t, z = a[2] + (c[2] - a[2]) * t, y = a[1] + (c[1] - a[1]) * t - 6 * t * (1 - t);
      B.part(box(0.6, 0.12, 2), x, y, z, { c: darken(0x826040, B.rr(0.7, 1.15)) }, 0, 0, B.rr(-0.06, 0.06)); for (const s of [-1, 1]) { B.part(box(0.72, 0.06, 0.06), x, y + 1.15, z + s, { c: 0x6a5034 }, 0, 0, (t - 0.5) * 0.4); if (i % 3 === 0) B.part(cyl(0.05, 0.05, 1.2, 4), x, y + 0.6, z + s, { c: 0x4a3622 }); }
      if (i % 9 === 4) { B.part(sphere(0.3, 1), x, y - 0.7, z, { c: 0xffd070, e: 5, ec: 0xffa838 }); B.light([x, y - 0.9, z], 0xffa840, 20, 14); B.glow([x, y - 0.7, z], 1.8, '#ffb050', 0.7); } }
  }
  { const m = new THREE.MeshStandardNodeMaterial({ color: 0x1c3a12, roughness: 0.06 }); m.emissiveNode = col(0x5aff28).mul(ss(0.5, 0.75, nz((positionWorld as N).xz, 5, 0.3).x).mul(0.9).add(0.18)); const w = B.mesh(new THREE.CircleGeometry(5.6, 40), m, 7.5, -1.25, -6); w.rotation.x = -Math.PI / 2; B.light([7.5, 0.6, -6], 0x7aff40, 120, 22); B.glow([7.5, -0.6, -6], 6.5, '#7aff4a', 0.8); }
  const shroom = (x: number, z: number, s: number, c: number) => { const y = h(x, z) - 0.1; B.part(lathe([[0.16, 0], [0.11, 0.6], [0.14, 1.2]], 8), x, y, z, { c: 0xc8c0a0 }, 0, 0, 0, s); B.part(lathe([[0.75, 0], [0.7, 0.22], [0.4, 0.5], [0, 0.6]], 12), x, y + 1.12 * s, z, { c, e: 0.85, ec: c }, 0, 0, 0, s); B.glow([x, y + 1.3 * s, z], 1.3 * s, '#' + new THREE.Color(c).getHexString(), 0.35); };
  for (let i = 0; i < 44; i++) { const z = B.rr(-34, 5), x = lane(z) + (i % 2 ? 1 : -1) * B.rr(6.4, 17); if (sump(x, z) < 5.8) continue; shroom(x, z, B.rr(0.5, 1.7), i % 3 ? 0x4affa0 : 0x9aff40); if (i % 7 === 0) B.light([x, h(x, z) + 2.4, z + 0.6], 0x5affa0, 14, 10); }
  shroom(-12, 4.6, 2.8, 0x4affa0); shroom(12.4, 4.2, 2.4, 0x4affa0); B.light([-11, 4, 6], 0x5affa0, 40, 16); B.light([11, 4, 6], 0x5affa0, 34, 16);
  for (let i = 0; i < 34; i++) { const z = B.rr(-46, 6), x = lane(z) + (i % 2 ? 1 : -1) * B.rr(8, 21); if (sump(x, z) < 6.5) continue; B.rock(['mossy_1', 'mossy_2', 'stone', 'boulder', 'rock07'][i % 5], rockM, x, z, B.rr(0.5, 2)); }
  for (const [id, x, z, H] of [['barrel', -9.6, -3, 1.3], ['crate', -10.4, -4.4, 1.2], ['crate', -9.4, 0.8, 1.1], ['d_chest', 3.6, -13, 1.1], ['d_keg', -10.2, -12.6, 1.5], ['barrel', 6.6, -14.4, 1.3], ['d_rubble', 5.4, -20, 1.4], ['stone_pile', -11.8, 1.5, 1.6]] as const) B.kit(id, x, z, B.r() * 6, H);
  for (const [x, z] of [[-9.2, -8], [3.0, -18], [-11.4, -22]] as const) { B.kit('d_torch', x, z, 0, 2.4); B.light([x, h(x, z) + 2.8, z], 0xff9a3a, 30, 16); B.glow([x, h(x, z) + 2.3, z], 2, '#ffa040', 0.8, 0.9); }
  for (let i = 0; i < 95; i++) { const z = 5 - i * 0.56 + B.rr(-0.6, 0.6), x = lane(z) + B.rr(-5.2, 4.6) * (z > -30 ? 1 : 0.8); if (sump(x, z) < 5.8 || Math.hypot(x + 1, z + 1.6) < 1.6) continue; B.units.push({ kind: 'goblin', x, z, yaw: Math.cos(z * 0.1) * 0.29 + B.rr(-0.35, 0.35), walk: B.rr(2.5, 4) }); }
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, z = B.rr(-34, 1), x = lane(z) + s * B.rr(13.2, 16.4); if (sump(x, z) < 8) continue; B.units.push({ kind: 'goblin', x, z, yaw: -s * B.rr(0.4, 1.8), walk: B.rr(0, 2) }); }
  B.units.push({ kind: 'goblin', x: -1, z: -1.6, yaw: 0.15, walk: 3, s: 1.35, affix: 1 }, { kind: 'burrower', x: 8, z: -7.4, yaw: -0.45, y: -1.5, walk: 0.8, s: 1.15 });
  const sp = new THREE.SpotLight(0xcfe8ff, 9000, 140, 0.2, 0.5, 1.6); sp.position.set(-7, 74, -40); sp.target.position.set(-6, 0, -34); sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048); sp.shadow.bias = -0.0005; B.scene.add(sp, sp.target);
  B.scene.add(new THREE.HemisphereLight(0x7a9a88, 0x3c4a2c, 1.3)); const key = new THREE.DirectionalLight(0xffd8a0, 0.7); key.position.set(-12, 16, 24); B.scene.add(key);
  B.smoke.push({ at: [7.5, 0, -6], r: 2.4, h: 9, lean: -2, color: '#4a7a3a', density: 0.22, lit: '#8aff50' });
  return { B, camera: camera(aspect, 50, [-0.6, 6.4, 15.5], [0.6, 4.6, -14]), cuts: [14.5, 40],
    look: { sky: ['#e8f6ff', '#d8f0ff', '#d8f0ff'], clouds: ['#d8f0ff', '#ffffff', 0], fog: '#4a7058', fogNear: 14, fogFar: 88, fogMax: 0.8, low: 0.3, exposure: 1.35, tint: ['#06140c', '#fff0c8'], sat: 1.12, stars: 0, shaft: [[-7, 34, -40], [-6, 3, -35], 7, '#cfeaff'] } };
};

/** The campaign map (src/ui/campaign.ts): the whole land seen from the sky, a place for every level along one road. */
export const CAMPAIGN_STOPS: Record<string, [number, number]> = { light: [-45, 15], wings: [-37, -7], shelf: [-20, 9], hand: [-9, -13], siege: [6, 6], p5: [17, -9], p6: [30, 7], p7: [21, -27], p8: [37, -13], p9: [47, 6], p10: [57, -17] };
const campaign: Make = (aspect, rocks) => {
  const stops = Object.values(CAMPAIGN_STOPS), road = new THREE.CatmullRomCurve3([[-62, 24], ...stops].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.6).getSpacedPoints(420);
  const off = (x: number, z: number) => { let d = 1e9; for (let i = 0; i < road.length; i += 3) d = Math.min(d, Math.hypot(road[i].x - x, road[i].z - z)); return d; };
  const rift = (z: number) => 46.5 + Math.sin(z * 0.09 + 1) * 5 + Math.sin(z * 0.31) * 1.2, river = (x: number) => -1.5 + Math.sin(x * 0.12) * 8 + Math.sin(x * 0.31) * 1.5;
  const snow = (x: number, z: number) => st(-14, -26, z + fbm(x * 0.09, z * 0.09) * 9 - 4) * st(40, 27, x) * st(-34, -8, x), ash = (x: number, z: number) => st(42, 50, x + fbm(x * 0.1, z * 0.1) * 8 - 4);
  const h = (x: number, z: number) => {
    const d = off(x, z), flat = st(2, 9, d), edge = Math.max(st(-22, -48, z), st(50, 74, Math.abs(x)), st(24, 40, z) * 0.5);
    const mount = edge * (5 + 17 * ridge(x * 0.05 + 3, z * 0.05, 5)) + st(3, 14, d) * 9 * Math.max(0, ridge(x * 0.045 + 9, z * 0.045 + 4, 4) - 0.42) + (fbm(x * 0.16, z * 0.16) - 0.5) * 2.2;
    const cut = st(3.2, 1.4, Math.abs(x - rift(z)) * (0.8 + 0.4 * vnoise(x, z * 0.6))) * 9;
    return mount * flat + 0.25 * fbm(x * 0.3, z * 0.3) - cut;
  };
  const B = new Builder(h, 77, rocks), S = BIOMES.barrows;
  const ground = B.ground({ a: 'Ground103', b: 'Ground067', ta: 0x6f8a3c, tb: 0x8d8a48, rock: 0x857a6c, size: 5 }, 260, 520, -30), gm = ground.material as THREE.MeshStandardNodeMaterial;
  { // snow in the north, ash and embers in the east, a dirt road through it all
    const bake = (f: (x: number, z: number) => number) => { const n = 256, a = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; a[k] = a[k + 1] = a[k + 2] = Math.max(0, Math.min(1, f((i / (n - 1) - 0.5) * 160, (j / (n - 1) - 0.5) * 160))) * 255; a[k + 3] = 255; } const t = new THREE.DataTexture(a, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    const uv: N = (positionWorld as N).xz.div(160).add(0.5), sn: N = texture(bake(snow), uv).x, as: N = texture(bake(ash), uv).x, rd: N = texture(bake((x, z) => st(1.9, 1.2, off(x, z))), uv).x, up: N = (normalWorld as N).y, ws: N = nz((positionWorld as N).xz, 2.2, 0.8).x;
    let c: N = gm.colorNode;
    c = mix(c, mix(col(0x4a3a36), col(0x6a4e42), ws), as.mul(0.9)); c = mix(c, col(0xeaf2ff).mul(ws.mul(0.14).add(0.88)), sn.mul(ss(0.5, 0.8, up)));
    c = mix(c, col(0xd8b070).mul(ws.mul(0.3).add(0.8)), rd.mul(0.92)); c = mix(c, col(0x1c1426), ss(-1.2, -4.5, (positionWorld as N).y));
    gm.colorNode = c;
    const crack: N = ss(0.07, 0, nz((positionWorld as N).xz, 7, 0.4).y.min(nz((positionWorld as N).xz, 11, 1.9).y)).mul(ss(0.75, 0.95, as)).mul(float(1).sub(rd));
    gm.emissiveNode = col(0xff5a14).mul(crack.mul(3.2)).add(col(0x7a3cff).mul(ss(-3, -7, (positionWorld as N).y)).mul(2.6));
  }
  { // the river from the snow to the west coast, stopped by the road
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x2c6a86, roughness: 0.12, metalness: 0.1 }); const w = B.mesh(new THREE.PlaneGeometry(200, 130), m, 0, -0.55, -10); w.rotation.x = -Math.PI / 2; void river;
  }
  const pine = propMaterial(S, { grain: 0.3, coverage: 0.35, rough: 0.95 }), pines = [30, 31, 32, 33].map((s) => pineGeo(S, s)), cold = propMaterial(BIOMES.frost, { grain: 0.3, coverage: 0.9, rough: 0.95 }), dead = propMaterial(BIOMES.inferno, { grain: 0.3, coverage: 0.2, rough: 0.95 }), stick = [5, 6, 7].map((s) => deadTreeGeo(BIOMES.inferno, s));
  const clear = (x: number, z: number) => off(x, z) < 2.6 || stops.some(([a, b]) => Math.hypot(a - x, b - z) < 5.4) || Math.abs(x - rift(z)) < 4.5;
  for (let i = 0; i < 1500; i++) {
    const x = B.rr(-68, 64), z = B.rr(-46, 28); if (clear(x, z) || fbm(x * 0.11 + 5, z * 0.11) < 0.5) continue; const y = h(x, z); if (y < 0.1 || y > 13) continue;
    const a = ash(x, z), s = B.rr(0.3, 0.52); if (a > 0.5) { if (i % 3 === 0) B.mesh(stick[i % 3], dead, x, y - 0.1, z, B.r() * 6, s * 1.1); } else B.mesh(pines[i % 4], snow(x, z) > 0.45 ? cold : pine, x, y - 0.1, z, B.r() * 6, s);
  }
  const rockM = propMaterial(S, { scan: { id: 'Rock023', size: 4, tint: 0x8a8072 }, coverage: 0.3 }), rockA = propMaterial(BIOMES.inferno, { scan: { id: 'Rock023', size: 4, tint: 0x54443e }, coverage: 0.1 });
  for (let i = 0; i < 90; i++) { const x = B.rr(-64, 62), z = B.rr(-40, 24); if (clear(x, z)) continue; B.rock(['stone', 'rock07', 'boulder'][i % 3], ash(x, z) > 0.5 ? rockA : rockM, x, z, B.rr(0.5, 1.7)); }
  const at = (k: string, dx = 0, dz = 0): [number, number] => [CAMPAIGN_STOPS[k][0] + dx, CAMPAIGN_STOPS[k][1] + dz];
  const put = (id: string, k: string, dx: number, dz: number, H: number, ry = 0) => { const [x, z] = at(k, dx, dz); B.kit(id, x, z, ry, H); };
  put('windmill', 'light', -3.5, -3, 5.2, 0.5); put('well', 'light', 3.2, -2, 1.5); put('blacksmith', 'light', 3.4, -4.4, 2.6, -0.4); put('fence_wood', 'light', -4, 1.6, 0.8);
  put('h_crypt', 'wings', -3.2, -3, 3.4, 0.5); put('h_post_skull', 'wings', 3, -2, 2.6); put('h_post_skull', 'wings', -1, -4.6, 2.6); put('tower_a', 'wings', 3.8, -4.4, 5);
  put('wall_gate', 'shelf', -0.5, -4, 3.6); put('tower_b', 'shelf', -4.8, -3.6, 5); put('tower_b', 'shelf', 4, -3.6, 5);
  put('mine', 'hand', -3.6, -2.8, 3.4, 0.6); put('scaffolding', 'hand', 3.4, -3, 3); put('barracks', 'hand', 0.4, -5.2, 3, 0);
  put('castle', 'siege', 0, -4.6, 11.5, 0); put('tower_a', 'siege', -6.4, -3.4, 6.4); put('tower_a', 'siege', 6.4, -3.4, 6.4); put('church', 'siege', 6, 2.4, 4.4, -0.7); put('flag', 'siege', -3.8, 0.6, 3); put('flag', 'siege', 3.8, 0.6, 3);
  put('archery', 'p5', -3.4, -2.6, 2.8, 0.4); put('windmill', 'p6', -3.2, -3, 4.6, -0.3); put('blacksmith', 'p6', 3, -3, 2.6); put('h_shrine', 'p7', 0.5, -4, 3.8); put('tower_a', 'p7', -4, -2.8, 5); put('barracks', 'p8', 0, -4, 3); put('destroyed', 'p10', -3.4, -3, 3.6); put('castle', 'p10', 1.4, -5, 8.4, -0.3);
  { const x = rift(3) - 0.5; for (let i = -6; i <= 6; i++) B.part(chamferBox(1.05, 0.4, 2.6, 0.08), x + i, 0.55, 3.2 + i * -0.02, { c: darken(0xb8a890, B.rr(0.8, 1.1)), j: 0.1 }); }
  for (const [k, c] of [['light', 0xffb060], ['siege', 0xffb060], ['p6', 0xffb060], ['p10', 0xff5a20], ['wings', 0xffa050]] as const) { const [x, z] = at(k, 0, -1.5); B.light([x, 3, z], c, 26, 14); }
  sun(B, [-0.6, 0.72, 0.42], 0xffe2b0, 3.3, 78, [0, 0, -8]); B.scene.add(new THREE.HemisphereLight(0xc8dcf4, 0x6a5c40, 1.7));
  return { B, camera: camera(aspect, 42, [0, 74, 62], [0, -1, -5]), cuts: [30, 60],
    look: { sky: ['#c8d8e8', '#d8e2ec', '#e8e8e4'], clouds: ['#c8d8e8', '#ffffff', 0], fog: '#d8d4c4', fogNear: 108, fogFar: 210, fogMax: 0.5, low: 0, exposure: 0.98, tint: ['#1a1420', '#fff0d0'], sat: 1.12, stars: 0 } };
};

const MAKERS: Record<string, Make> = { campaign, warrens, tuskhold, barrow, hellgate, anvilwrack };

export async function buildHomeland(id: string, aspect: number): Promise<Set3> {
  const make = MAKERS[id]; if (!make) throw new Error('unknown homeland ' + id);
  const dir = path.join(ROOT, 'public/assets/textures/env');
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.webp')) provideSurface(f, decode(f, f.endsWith('_c.webp')));
  const glb = fs.readFileSync(path.join(ROOT, 'public/assets/models/env/rocks.glb'));
  provideRockShapes(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer);
  const rocks = await rockShapes();
  await useNodeAssets(THREE);
  const { B, ...rest } = make(aspect, rocks);
  B.mesh(B.b.build(), structureMaterial());
  if (B.units.length) await placeHorde(B);
  return { scene: B.scene, smoke: B.smoke, glows: B.glows, ...rest };
}
