// Procedural prop geometries (one BufferGeometry per prop family, instanced by props.ts).
import * as THREE from 'three/webgpu';
import { mulberry32 } from '../../sim/rng';
import { LEAF, LeafBuilder } from './foliage';
import { GeoBuilder, hex, mixRGB, scaleRGB, trs, type RGB } from './geo';
import type { BiomeStyle } from './biomes';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Conifer: trunk + layered tiers of drooping branch clumps (no cones). ~8 m tall at scale 1. */
export function pineGeo(S: BiomeStyle, seed: number, dead = false, full = true, /** the same outline from fewer, wider boughs, for afar */ far = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const bark = hex(S.bark);
  gb.swayPerY = 1 / 8.5;
  gb.color = bark;
  gb.lathe([[0.26, -0.4], [0.2, 1.2], [0.12, 4.8], [0.04, 8.2]], 6);
  const frost = S.id === 'frost', needleA = hex(S.hour ? (frost ? 0x1c2a24 : 0x18281a) : frost ? 0x2e4034 : 0x2a4226), needleB = hex(S.hour ? (frost ? 0x33463a : 0x33492a) : frost ? 0x4a6050 : 0x587a3c); // against a low sun firs are dark shapes
  if (dead) {
    for (let i = 0; i < 12; i++) {
      const y = 1.6 + i * 0.5;
      const a = rnd() * Math.PI * 2, l = (1 - i / 14) * 1.9 + 0.3;
      gb.tube([V(0, y, 0), V(Math.cos(a) * l * 0.6, y - 0.1, Math.sin(a) * l * 0.6), V(Math.cos(a) * l, y - 0.4, Math.sin(a) * l)], [0.07, 0.04, 0.01], 4);
    }
    return gb.identity().build();
  }
  const rich = full && !!S.hour; // Low keeps the plainer tree: fewer corners
  // whorls of drooping boughs round a dark cone, each a folded card with a painted fir bough
  const lb = new LeafBuilder(); lb.swayPerY = 1 / 8.5;
  lb.color = bark; lb.lathe([[0.28, -0.4], [0.2, 1.2], [0.1, 5]], 6); lb.bark(9);
  lb.color = scaleRGB(needleA, 0.6); lb.lathe(rich ? [[0.75, 1.5], [0.55, 4], [0.05, 7.6]] : [[0.5, 1.3], [0.3, 3.6], [0.02, 7.2]], 6); lb.solid();
  // under a low sun, tiers as in the battle paintings: more of them, closer, hanging further, each dark within and pale only at its hem
  const tiers = far ? 6 : rich ? 13 : 10, up = V(0, 1, 0), hang = rich ? 0.16 : 0;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1), y = 1.75 + f * 5.9 + (rnd() - 0.5) * 0.12, len = 2.25 * (1 - f) ** (rich ? 0.68 : 0.85) * (rich && !far && i % 2 ? 0.84 : 1) + (rich ? 0.34 : 0.42), n = Math.round(far ? 5.4 - f * 2.4 : 8 - f * 4), a0 = rnd() * 6.28;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.4, l = len * (0.82 + rnd() * 0.36), droop = 0.34 - f * (0.55 - hang) + rnd() * 0.18 + hang;
      const u = V(Math.cos(a), -droop, Math.sin(a)).multiplyScalar(l), v = V(-Math.sin(a), (rnd() - 0.5) * 0.3, Math.cos(a)).multiplyScalar((l * 0.62 + 0.25) * (far ? 1.65 : 1)), c = mixRGB(needleA, needleB, 0.2 + f * 0.4 + rnd() * 0.35);
      const from = V(0, y + (far ? l * 0.12 : 0), 0), lit = (p: THREE.Vector3): THREE.Vector3 => V(p.x, 0.75 + f * 0.3, p.z).normalize();
      lb.card(LEAF.BOUGH, from, u, v, up, l * (rich ? 0.24 : 0.13), lit, (s0) => scaleRGB(c, rich ? 0.3 + 1.05 * s0 * s0 : 0.6 + 0.72 * s0), far);
    }
  }
  for (let k = 0; k < 3; k++) { const a = k * 2.1; lb.card(LEAF.BOUGH, V(0, 7.2, 0), V(0, 1.25, 0), V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.5), up, 0, (p) => V(p.x, 0.8, p.z).normalize(), () => needleB); }
  return lb.build();
}

/** Gnarled dead tree (oak-like silhouette) with recursive bent branches. ~7 m. */
export function deadTreeGeo(S: BiomeStyle, seed: number, bleached = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const bark = bleached ? hex(0xa08c74) : hex(S.id === 'frost' ? 0x5a524a : 0x4a3e34);
  gb.swayPerY = 1 / 16;
  const branch = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const pts: THREE.Vector3[] = [p.clone()];
    const radii: number[] = [rad];
    const d = dir.clone();
    const n = 4;
    let cur = p.clone();
    for (let i = 1; i <= n; i++) {
      d.x += (rnd() - 0.5) * 0.7; d.z += (rnd() - 0.5) * 0.7; d.y += (rnd() - 0.4) * 0.3;
      d.normalize();
      cur = cur.clone().addScaledVector(d, len / n);
      pts.push(cur);
      radii.push(rad * (1 - (i / n) * 0.7));
    }
    gb.color = bleached ? scaleRGB(bark, 0.8 + rnd() * 0.4) : scaleRGB(bark, 0.85 + rnd() * 0.3);
    gb.tube(pts, radii, depth === 0 ? 7 : 5);
    gb.emissive = [0, 0, 0];
    if (depth < 3) {
      const kids = depth === 0 ? 4 : 2 + (rnd() < 0.5 ? 1 : 0);
      for (let k = 0; k < kids; k++) {
        const at = Math.floor(n * (0.45 + rnd() * 0.5));
        const nd = d.clone().add(V((rnd() - 0.5) * 1.8, rnd() * 0.6 + 0.1, (rnd() - 0.5) * 1.8)).normalize();
        branch(pts[Math.min(at, pts.length - 1)], nd, len * (0.55 + rnd() * 0.2), radii[Math.min(at, radii.length - 1)] * 0.62, depth + 1);
      }
    }
  };
  // root flare
  gb.color = bark;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd();
    gb.tube([V(0, 0.9, 0), V(Math.cos(a) * 0.8, 0.15, Math.sin(a) * 0.8), V(Math.cos(a) * 1.4, -0.25, Math.sin(a) * 1.4)], [0.25, 0.14, 0.04], 4);
  }
  branch(V(0, -0.3, 0), V(0.1, 1, 0.05), 3.4, 0.45, 0);
  return gb.identity().build();
}

/** Broadleaf tree: a forked trunk with bark under a crown of leaf clumps. ~8 m. */
export function leafyTreeGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new LeafBuilder(), bark = hex(S.bark), trunkH = 4.2;
  gb.swayPerY = 1 / 12; gb.color = scaleRGB(bark, 1.25);
  gb.tube([V(0, -0.3, 0), V(0.15, trunkH * 0.4, 0.05), V(-0.1, trunkH * 0.75, 0.1), V(0.1, trunkH, -0.05)], [0.46, 0.33, 0.27, 0.18], 7);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd() * 0.7; gb.tube([V(0, 0.8, 0), V(Math.cos(a) * 0.45, 0.2, Math.sin(a) * 0.45), V(Math.cos(a) * 0.95, -0.25, Math.sin(a) * 0.95)], [0.24, 0.16, 0.05], 4); }
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.6, y = trunkH * (0.55 + rnd() * 0.4), l = 1.9 + rnd() * 1.2, tip = V(Math.cos(a) * l, y + 1.1 + rnd() * 1.1, Math.sin(a) * l);
    gb.color = bark; gb.tube([V(0, y, 0), V(Math.cos(a) * l * 0.5, y + 0.6, Math.sin(a) * l * 0.5), tip], [0.17, 0.1, 0.04], 4);
    tips.push(tip);
  }
  tips.push(V(0.2, trunkH + 2.3, -0.1), V((rnd() - 0.5) * 2, trunkH + 1.6, (rnd() - 0.5) * 2)); gb.bark(5);
  const mid = tips.reduce((a, t) => a.add(t), V(0, 0, 0)).divideScalar(tips.length), R = Math.max(...tips.map((t) => t.distanceTo(mid))) + 1.1;
  for (const t of tips) gb.puff(t, 1.15 + rnd() * 0.5, 17, mixRGB(hex(S.leafA), hex(S.leafB), 0.3 + rnd() * 0.45), rnd, mid, R, hex(S.leafB));
  return gb.build();
}

/** Undergrowth: two leaf clumps on the ground and a fern. */
export function bushGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new LeafBuilder(), mid = V(0, 0.1, 0);
  gb.swayPerY = 0.25;
  const la = hex(S.id === 'barrows' ? 0x3a5222 : S.leafA), lb = hex(S.id === 'barrows' ? 0x6a6a2a : S.leafB);
  for (let k = 0; k < 2; k++) { const a = k * 2.1 + rnd(); gb.puff(V(Math.cos(a) * 0.55, 0.3 + rnd() * 0.3, Math.sin(a) * 0.55), 0.65 + rnd() * 0.25, 11, mixRGB(la, lb, rnd()), rnd, mid, 1.5); }
  // a fern beside it: fronds that rise from one root and arch over
  const root = V(Math.cos(5.2) * 0.95, -0.05, Math.sin(5.2) * 0.95), fern = S.id === 'barrows' ? hex(0x47591f) : lb;
  for (let k = 0; k < 9; k++) {
    const a = k * 0.698 + rnd() * 0.3, l = 0.95 + rnd() * 0.35, rise = 0.5 + rnd() * 0.3, c = scaleRGB(fern, 0.85 + rnd() * 0.3), out = V(Math.cos(a), 0, Math.sin(a));
    const u = out.clone().multiplyScalar(l).setY(l * rise), v = V(-out.z, 0, out.x).multiplyScalar(l * 0.5), up = V(-out.x * rise, 1, -out.z * rise).normalize();
    gb.card(LEAF.BOUGH, root, u, v, up, l * 0.12, () => V(out.x * 0.35, 0.95, out.z * 0.35).normalize(), (s0) => scaleRGB(c, 0.5 + 0.7 * s0));
  }
  return gb.build();
}

/** Boulder: displaced icosahedron, half-buried. */
export function boulderGeo(S: BiomeStyle, seed: number, cluster = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const base = hex(S.id === 'inferno' ? 0x9b785e : S.id === 'frost' ? 0x6a707a : 0x7a7466);
  const n = cluster ? 4 : 1;
  for (let i = 0; i < n; i++) {
    gb.color = scaleRGB(base, 0.8 + rnd() * 0.35);
    const s = i === 0 ? 1 : 0.35 + rnd() * 0.35;
    gb.setMatrix(trs(i === 0 ? 0 : (rnd() - 0.5) * 2.6, -0.25 * s, i === 0 ? 0 : (rnd() - 0.5) * 2.6, rnd() * 0.4, rnd() * 6, rnd() * 0.4, [s * 1.2, s * 0.8, s]));
    gb.blob(1, 1, 0.35, rnd, 1);
  }
  return gb.identity().build();
}

/** The same shape with its corners shared and its triangles the other way round. What is built from the ground up is then drawn from the top down:
 *  seen from above, the upper tiers come first and nothing is spent on what they hide. The picture is the same. */
export function topFirst(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index) return g;
  const all = Object.entries(g.attributes) as [string, THREE.BufferAttribute][], n = g.attributes.position.count, seen = new Map<string, number>(), keep: number[] = [], index = new Uint32Array(n);
  for (let t = n / 3 - 1, o = 0; t >= 0; t--) for (let c = 0; c < 3; c++, o++) {
    const i = t * 3 + c; let k = ''; for (const [, a] of all) for (let q = 0; q < a.itemSize; q++) k += `${a.array[i * a.itemSize + q]},`;
    let s = seen.get(k); if (s === undefined) { seen.set(k, (s = keep.length)); keep.push(i); } index[o] = s;
  }
  for (const [name, a] of all) {
    const S = a.itemSize, out = new (a.array.constructor as new (n: number) => Float32Array)(keep.length * S); keep.forEach((i, k) => { for (let q = 0; q < S; q++) out[k * S + q] = a.array[i * S + q]; });
    g.setAttribute(name, new THREE.BufferAttribute(out, S, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(index, 1)); return g;
}

/**
 * Broken beds of stone on a slope of 45 degrees that runs down to +z through the origin: about 5 m along x, 4 m high. Each bed looks out of the hill
 * in the middle and runs into it at both ends, so nothing hangs in the air. Its corners carry light and dark alone: the colour comes from the scan.
 */
export function outcropGeo(seed: number, far = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), shade = (k: number): void => { gb.color = [k, k * 0.95, k * 0.88]; }, BEDS = 6, n = 6, UP = V(0, 1, 0), RIM = V(0, 0.45, 0.9).normalize();
  let y = -2.1;
  for (let b = 0; b < BEDS; b++) {
    const h = (b % 3 === 1 ? 1.05 : 0.38) * (0.75 + rnd() * 0.6), mid = 1 - Math.abs(b - (BEDS - 1) / 2) / BEDS, wide = (1.3 + 1.6 * mid) * (0.6 + rnd() * 0.6), off = (rnd() - 0.5) * 2.4, out = 0.15 + 0.85 * mid * rnd() + (b % 3 === 1 ? 0.25 : 0), low: THREE.Vector3[] = [], top: THREE.Vector3[] = [], rim = Array.from({ length: n + 1 }, () => 0.14 + rnd() * 0.3);
    // the broken front from left to right, corner by corner; its ends lie under the ground
    for (let i = 0; i <= n; i++) {
      const end = i % n === 0, u = i / n * 2 - 1, x = off + wide * (u + (end ? 0 : (rnd() - 0.5) * 0.3)), z = end ? -0.75 : out * (1 - u * u * 0.6) + (rnd() - 0.5) * 0.5, up = end ? h * 0.8 : h * (0.8 + rnd() * 0.4);
      low.push(V(x, y - 0.3, z - y - (b ? 0.1 : 0.9))); top.push(V(x + (rnd() - 0.5) * 0.12, y + up, z - y - 0.12));
    }
    if (far) { // seen from afar and for shadows: the same outline from every second corner, each step one slab
      for (let i = 0; i < n; i += 2) {
        const back = -y - h - 0.7, a = top[i], c = top[i + 2]; shade((rnd() + rnd()) * 0.13 + 0.36); rnd(); rnd(); gb.quad(low[i], low[i + 2], c, a);
        shade(0.56); const d = V(c.x, y + h * 1.02 + 0.06, back), e = V(a.x, y + h * 1.02 + 0.06, back); gb.tri(a, c, d, UP, UP, UP); gb.tri(a, d, e, UP, UP, UP);
      }
    } else for (let i = 0; i < n; i++) {
      shade(0.36 + rnd() * 0.26); gb.quad(low[i], low[i + 1], top[i + 1], top[i]);
      // the step: a slanted rim that stays bare, and behind it a cushion of moss or snow
      const back = -y - h - 0.7, a = top[i], c = top[i + 1], in0 = V(a.x * 0.97, a.y + 0.1, a.z - rim[i]), in1 = V(c.x * 0.97, c.y + 0.1, c.z - rim[i + 1]);
      shade(0.54 + rnd() * 0.16); gb.tri(a, c, in1, RIM, RIM, UP); gb.tri(a, in1, in0, RIM, UP, UP); gb.quad(in0, in1, V(c.x, y + h * 1.02 + 0.06, back), V(a.x, y + h * 1.02 + 0.06, back));
    }
    shade(0.45); const k = -y - h - 0.7, a = top[0], c = top[n]; gb.quad(V(c.x, y - 0.6, k), V(a.x, y - 0.6, k), V(a.x, y + h * 1.02, k), V(c.x, y + h * 1.02, k)); // its back, where it stands over a crest, and what throws its shadow
    y += h * 0.95;
  }
  return gb.build();
}

/** Jagged rock spike / shard (gorge walls, sun-baked sandstone in inferno, ice in frost). Height ~5. */
export function spikeGeo(S: BiomeStyle, seed: number, kind: 'rock' | 'obsidian' | 'ice'): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  if (kind === 'rock') { // a crag at the foot of the gorge's wall: broad broken slabs side by side, sunk deep
    const tone = hex(S.id === 'inferno' ? 0x9b7356 : S.id === 'frost' ? 0x5c6270 : 0x6a6458);
    for (let i = 0; i < 4; i++) {
      const h = i === 0 ? 4 : 1.4 + rnd() * 2, r = 0.9 + h * 0.2, a = rnd() * 6.3, d = i === 0 ? 0 : 1.1 + rnd() * 0.8, bits = Array.from({ length: 40 }, () => 0.72 + rnd() * 0.5);
      gb.color = scaleRGB(tone, 0.62 + rnd() * 0.3);
      gb.setMatrix(trs(Math.cos(a) * d, 0, Math.sin(a) * d, (rnd() - 0.5) * 0.35, rnd() * 6, (rnd() - 0.5) * 0.35));
      gb.lathe([[r * 1.5, -5], [r * 1.35, -0.4], [r * 1.2, h * 0.3], [r * 0.82, h * 0.42], [r * 0.74, h * 0.78], [r * 0.42, h * 0.9], [r * 0.3, h], [0, h * 0.96]], 7, (ai, ri, rr) => rr * bits[(Math.round(ai * 7 / (Math.PI * 2)) % 7 + ri * 7 * 5 + 40) % 40], false);
    }
    return gb.identity().build();
  }
  const n = 5;
  for (let i = 0; i < n; i++) {
    const h = (i === 0 ? 5 : 1.8 + rnd() * 2.6);
    const r = h * (kind === 'ice' ? 0.16 : 0.24);
    const seg = kind === 'ice' ? 6 : 7;
    if (kind === 'obsidian') gb.color = scaleRGB(hex(0xa8764e), 0.8 + rnd() * 0.45);
    else if (kind === 'ice') gb.color = mixRGB(hex(0x9fd8f0), hex(0xd8f4ff), rnd());
    else gb.color = scaleRGB(hex(S.id === 'inferno' ? 0x9b7356 : S.id === 'frost' ? 0x5c6270 : 0x6a6458), 0.75 + rnd() * 0.4);
    gb.emissive = kind === 'obsidian' ? scaleRGB(hex(0xffa030), rnd() < 0.3 ? 0.08 : 0) : kind === 'ice' ? scaleRGB(hex(0x6fe8ff), 0.08) : [0, 0, 0];
    const ox = i === 0 ? 0 : (rnd() - 0.5) * 2.4, oz = i === 0 ? 0 : (rnd() - 0.5) * 2.4;
    gb.setMatrix(trs(ox, -0.5, oz, (rnd() - 0.5) * 0.5, rnd() * 6, (rnd() - 0.5) * 0.5));
    const ph = rnd() * 9;
    gb.lathe([[r, 0], [r * 0.75, h * 0.45], [r * 0.3, h * 0.85], [0.0, h]], seg,
      (ai, ri, rr) => rr * (0.7 + 0.5 * Math.abs(Math.sin(ai * 2.3 + ph + ri))), false);
  }
  gb.emissive = [0, 0, 0];
  return gb.identity().build();
}

/** Standing stone with glowing rune channels. ~3.6 m. */
export function standingStoneGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0xb8917f : S.id === 'frost' ? 0x98a1b0 : 0xb3ac9c); // pale: they stand against the light
  gb.color = stone;
  gb.setMatrix(trs(0, 1.6, 0, 0.04, 0, 0.03));
  gb.box(0.7, 2.0, 0.42, 0.14, 0.06, rnd, 0.72);
  // rune glyph strips carved on the front (+z) face
  gb.emissive = scaleRGB(hex(S.rune), 3.2);
  gb.color = hex(S.rune);
  const glyphs = 5;
  for (let i = 0; i < glyphs; i++) {
    const y = 0.7 + i * 0.52;
    const w = 0.12 + rnd() * 0.2;
    gb.setMatrix(trs((rnd() - 0.5) * 0.2, y, 0.44 - i * 0.012, 0, 0, (rnd() - 0.5) * 1.2));
    gb.box(w, 0.035, 0.03, 0, 0, rnd);
    if (rnd() < 0.7) {
      gb.setMatrix(trs((rnd() - 0.5) * 0.3, y + 0.12, 0.44 - i * 0.012, 0, 0, 0));
      gb.box(0.03, 0.11, 0.03, 0, 0, rnd);
    }
  }
  gb.emissive = [0, 0, 0];
  // base rubble
  gb.color = scaleRGB(stone, 0.8);
  for (let i = 0; i < 3; i++) {
    gb.setMatrix(trs((rnd() - 0.5) * 1.8, 0.05, (rnd() - 0.5) * 1.4, rnd(), rnd() * 6, rnd()));
    gb.box(0.25, 0.18, 0.3, 0.06, 0.05, rnd);
  }
  return gb.identity().build();
}

/**
 * Ruined wall with a broken pointed arch: ashlar courses of varying height and block length, ragged
 * crumbling top, half-collapsed arch, toppled column drums and a rubble spill. Damp/mossy base tones.
 */
export function ruinWallGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0xc08f6e : S.id === 'frost' ? 0x7e828c : 0x8a8272);
  const damp = hex(S.id === 'inferno' ? 0x7b5b46 : S.id === 'frost' ? 0x5a606c : 0x5a6048);
  const LEN = 3.6;
  // arch opening: pointed, centred slightly off-middle
  const ax = (rnd() - 0.5) * 1.2, aw = 0.95 + rnd() * 0.3, ah = 2.3 + rnd() * 0.5;
  const inArch = (x: number, y: number) => {
    const u = Math.abs(x - ax) / aw;
    if (u >= 1) return false;
    const spring = ah * 0.55;
    if (y < spring) return true;
    // pointed arch: two arcs meeting at the crown
    const k = Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.6)));
    return y < spring + (ah - spring) * k;
  };
  // ragged ruined profile along the wall (higher at one end, collapsed at the other)
  const tall = rnd() < 0.5 ? -1 : 1;
  const topAt = (x: number) => 1.1 + (x * tall / LEN + 1) * 1.5 + Math.sin(x * 2.3 + seed) * 0.35 + Math.sin(x * 5.1 + seed * 3) * 0.2;
  const archBroken = rnd() < 0.6 ? (rnd() < 0.5 ? -1 : 1) : 0;
  let y = 0, row = 0;
  while (y < 4.6) {
    const ch = 0.34 + rnd() * 0.34;
    let x = -LEN - rnd() * 0.5;
    while (x < LEN) {
      const bl = 0.45 + rnd() * 0.95;
      const cx = x + bl / 2, cy = y + ch / 2;
      x += bl + 0.02;
      if (cy > topAt(cx) + (rnd() - 0.5) * 0.5) continue;
      if (inArch(cx, cy) || inArch(cx - bl * 0.35, cy) || inArch(cx + bl * 0.35, cy)) continue;
      const nearTop = cy > topAt(cx) - ch * 1.5;
      const base = mixRGB(damp, stone, Math.min(1, 0.35 + cy / 2.2));
      gb.color = scaleRGB(base, 0.74 + rnd() * 0.36);
      const shove = nearTop ? (rnd() - 0.5) * 0.18 : (rnd() - 0.5) * 0.05;
      gb.setMatrix(trs(cx, cy - 0.3 + (nearTop ? -rnd() * 0.06 : 0), shove,
        nearTop ? (rnd() - 0.5) * 0.25 : (rnd() - 0.5) * 0.03, (rnd() - 0.5) * (nearTop ? 0.3 : 0.04), nearTop ? (rnd() - 0.5) * 0.2 : 0));
      gb.box(bl / 2 - 0.03, ch / 2 - 0.02, 0.4 + rnd() * 0.06, 0.05 + rnd() * 0.04, 0.035, rnd);
    }
    y += ch;
    row++;
  }
  // arch voussoirs (wedge blocks along the pointed arc), one flank broken away
  const vN = 11;
  for (let i = 0; i < vN; i++) {
    const t = (i + 0.5) / vN; // 0 left foot .. 1 right foot
    const side = t < 0.5 ? -1 : 1;
    if (archBroken === side && Math.abs(t - 0.5) < 0.38 && rnd() < 0.8) continue;
    const u = side * (1 - Math.abs(t - 0.5) * 2); // -1..1 -> 0 at crown
    const uu = 1 - Math.abs(u);
    const spring = ah * 0.55;
    const k = Math.sqrt(Math.max(0, 1 - Math.pow(uu, 1.6)));
    const vx = ax + side * uu * aw, vy = spring + (ah - spring) * k - 0.3;
    const ang = Math.atan2(side * uu * aw, (ah - spring) * k + 0.01);
    gb.color = scaleRGB(stone, 0.85 + rnd() * 0.25);
    gb.setMatrix(trs(vx + side * 0.12, vy + 0.18, 0.02, 0, 0, -ang * 0.8));
    gb.box(0.17, 0.26, 0.46, 0.04, 0.02, rnd);
  }
  // engaged column drums flanking the arch, one toppled into the rubble
  for (const sd of [-1, 1]) {
    const px = ax + sd * (aw + 0.35);
    const n = sd === archBroken ? 1 : 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      gb.color = scaleRGB(mixRGB(damp, stone, 0.5 + i * 0.2), 0.85 + rnd() * 0.2);
      gb.setMatrix(trs(px + (rnd() - 0.5) * 0.04, -0.3 + i * 0.62, 0.42, (rnd() - 0.5) * 0.04, rnd(), 0));
      gb.lathe([[0.3, 0], [0.28, 0.3], [0.3, 0.6]], 9, (ai, _ri, r) => r * (ai % 2 ? 0.92 : 1), true);
    }
  }
  for (let i = 0; i < 2; i++) {
    gb.color = scaleRGB(mixRGB(damp, stone, 0.6), 0.8 + rnd() * 0.2);
    gb.setMatrix(trs(ax + (rnd() - 0.5) * 3, -0.02, 1.2 + rnd() * 1.2, (rnd() - 0.5) * 0.2, rnd() * 6, Math.PI / 2 + (rnd() - 0.5) * 0.2));
    gb.lathe([[0.3, -0.3], [0.28, 0], [0.3, 0.3]], 9, (ai, _ri, r) => r * (ai % 2 ? 0.92 : 1), true);
  }
  // rubble spill: mixed sizes, half sunk, biased to the collapsed side
  for (let i = 0; i < 16; i++) {
    const big = rnd() < 0.3;
    gb.color = scaleRGB(mixRGB(damp, stone, rnd()), 0.65 + rnd() * 0.35);
    const rx = (rnd() - 0.5 + tall * -0.25) * 6.5, rz = (rnd() - 0.3) * (big ? 2.2 : 3.2);
    gb.setMatrix(trs(rx, big ? -0.08 : -0.12, rz, rnd() * 0.8, rnd() * 6, rnd() * 0.8));
    if (rnd() < 0.5) gb.box(big ? 0.4 : 0.16 + rnd() * 0.12, big ? 0.24 : 0.1, big ? 0.32 : 0.14, 0.05, 0.05, rnd);
    else gb.blob(big ? 0.35 : 0.14 + rnd() * 0.1, 0, 0.25, rnd, 0.7, true);
  }
  return gb.identity().build();
}

/** Broken round watchtower: a ring of coursed blocks, half fallen on one side (+z), its foot sunk 4 m for steep ground. ~6.5 m high, 2.4 m radius. */
export function watchtowerGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), R = 2.2, N = 13;
  const stone = hex(S.id === 'inferno' ? 0xc08f6e : S.id === 'frost' ? 0x7e828c : 0x8a8272), damp = scaleRGB(stone, 0.62);
  const topAt = (a: number) => 4.1 - 2.7 * Math.sin(a) + Math.sin(a * 5 + seed) * 0.35;
  for (let y = -4, row = 0; y < 7; row++) {
    const low = y < -0.6, h = low ? 0.85 : 0.5 + rnd() * 0.12, r = R + (y < 0 ? 0.22 : 0);
    for (let k = 0; k < N; k++) {
      const a = ((k + (row % 2) * 0.5) / N) * Math.PI * 2, top = topAt(a);
      if (y + h > top + (rnd() - 0.5) * 0.5) continue;
      if (y > 2.4 && y < 3.6 && k % 4 === 1) continue; // arrow slits
      const loose = y + h * 2 > top ? 0.16 : 0.03;
      gb.color = scaleRGB(mixRGB(damp, stone, Math.min(1, 0.45 + Math.max(0, y) / 3)), 0.8 + rnd() * 0.3);
      gb.setMatrix(trs(Math.cos(a) * r, y + h / 2, Math.sin(a) * r, (rnd() - 0.5) * loose, -a + Math.PI / 2 + (rnd() - 0.5) * loose, (rnd() - 0.5) * loose));
      gb.box((Math.PI * r) / N - 0.02, h / 2 - 0.02, 0.36 + rnd() * 0.06, 0.05, 0.03, rnd);
    }
    y += h;
  }
  gb.color = scaleRGB(damp, 0.6); // the earth inside
  gb.setMatrix(trs(0, 0.1, 0)); gb.lathe([[R, -3], [R - 0.2, 0], [0.4, 0.35]], 12, undefined, true);
  for (let i = 0; i < 9; i++) { // what fell out of it lies down the slope
    const d = 2.9 + rnd() * 2.2, a = Math.PI / 2 + (rnd() - 0.5) * 1.5;
    gb.color = scaleRGB(stone, 0.7 + rnd() * 0.35);
    gb.setMatrix(trs(Math.cos(a) * d, 0.1 - (d - 2.2) * 0.75, Math.sin(a) * d, rnd() * 0.9, rnd() * 6, rnd() * 0.9));
    gb.box(0.42 + rnd() * 0.15, 0.26, 0.34, 0.06, 0.05, rnd);
  }
  return gb.identity().build();
}

/** Dressed blocks as they left the quarry: a stack on sleepers, one split, wedges still in it. About 4 x 2.6 m, 2.4 m high. */
export function cutBlocksGeo(S: BiomeStyle, seed: number, taken = 0): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), stone = hex(S.id === 'inferno' ? 0xc79a78 : S.id === 'frost' ? 0x8e929c : 0xa39a86), wood = hex(0x4a3626);
  for (const x of [-1.3, 0, 1.3]) { gb.color = scaleRGB(wood, 0.8 + rnd() * 0.4); gb.setMatrix(trs(x, 0.02, 0, 0, (rnd() - 0.5) * 0.1, 0)); gb.box(0.12, 0.14, 1.35, 0.03, 0.02, rnd); }
  for (const [x, y, z, a, b] of [[-0.95, 0.6, -0.55, 0.9, 0.5], [0.95, 0.6, -0.5, 0.92, 0.52], [-0.9, 0.6, 0.6, 0.95, 0.5], [1.0, 0.58, 0.62, 0.8, 0.5], [-0.2, 1.5, -0.3, 0.95, 0.55], [0.3, 1.48, 0.75, 0.7, 0.42], [3.1, 0.3, 0.4, 0.8, 0.5], [2.9, 0.28, -0.9, 0.45, 0.4]].slice(0, 8 - taken * 2)) {
    gb.color = scaleRGB(stone, 0.78 + rnd() * 0.32); gb.setMatrix(trs(x, y, z, 0, (rnd() - 0.5) * 0.18, 0)); gb.box(a, 0.44, b, 0.05, 0.025, rnd);
  }
  return gb.identity().build();
}

/** Treadwheel crane: a mast on cross beams, a boom reaching out to +z with a block on its rope, a man-high wheel. ~8 m. */
export function craneGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), wood = hex(S.id === 'frost' ? 0x5a4a3c : 0x6b4e33), iron = hex(0x2c2a2a), stone = hex(S.id === 'inferno' ? 0xc79a78 : S.id === 'frost' ? 0x8e929c : 0xa39a86);
  const beam = (a: [number, number, number], b: [number, number, number], w: number) => { // from a to b
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), ry = Math.atan2(d[0], d[2]), rx = -Math.asin(d[1] / l);
    gb.color = scaleRGB(wood, 0.75 + rnd() * 0.4); gb.setMatrix(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))); gb.box(w, w, l / 2, 0.03, 0.02, rnd);
  };
  beam([-1.9, 0.1, 0], [1.9, 0.1, 0], 0.2); beam([0, 0.12, -2.4], [0, 0.12, 1.6], 0.2); beam([0, -0.5, 0], [0, 6.2, 0], 0.22);
  for (const [x, z] of [[1.7, 0], [-1.7, 0], [0, -2], [0, 1.4]]) beam([x, 0.2, z], [0, 2.6, 0], 0.11);
  beam([0, 4.2, -1.5], [0, 7.9, 4.6], 0.17); beam([0, 6.1, 0], [0, 7.2, 3.4], 0.08);
  gb.color = iron; gb.setMatrix(trs(0, 5.35, 4.55)); gb.box(0.035, 2.45, 0.035, 0.01, 0, rnd); // the rope
  gb.color = stone; gb.setMatrix(trs(0, 2.5, 4.55, 0, 0.5, 0)); gb.box(0.75, 0.45, 0.5, 0.05, 0.02, rnd);
  for (const x of [-0.42, 0.42]) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2, R = 1.45; beam([x, 1.65 + Math.sin(a) * R, -1.7 + Math.cos(a) * R], [x, 1.65 + Math.sin(b) * R, -1.7 + Math.cos(b) * R], 0.075); if (i % 3 === 0) beam([x, 1.65, -1.7], [x, 1.65 + Math.sin(a) * R, -1.7 + Math.cos(a) * R], 0.05); }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; beam([-0.42, 1.65 + Math.sin(a) * 1.4, -1.7 + Math.cos(a) * 1.4], [0.42, 1.65 + Math.sin(a) * 1.4, -1.7 + Math.cos(a) * 1.4], 0.045); }
  return gb.identity().build();
}

/** Burnt-out cottage, 6 x 4.4 m, door to +z: coursed walls broken off at different heights, one gable still standing, charred rafters. */
export function cottageGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), X = 3, Z = 2.2;
  const stone = hex(S.id === 'inferno' ? 0xc08f6e : S.id === 'frost' ? 0x7e828c : 0x8f8674), damp = scaleRGB(stone, 0.6), coal = hex(0x241d18);
  const walls: [number, number, number, number, (u: number) => number][] = [ // from x, z to x, z, and how high it stands along the way
    [-X, Z, X, Z, (u) => 1.5 + 0.5 * Math.sin(u * 9 + seed) - u * 0.6], [X, Z, X, -Z, (u) => 0.9 + 1.2 * u], [X, -Z, -X, -Z, (u) => 2.1 + 0.45 * Math.sin(u * 7 + seed * 2)], [-X, -Z, -X, Z, (u) => 2.4 + 1.9 * (1 - Math.abs(u * 2 - 1))],
  ];
  for (const [ax, az, bx, bz, top] of walls) {
    const len = Math.hypot(bx - ax, bz - az), ry = -Math.atan2(bz - az, bx - ax);
    for (let y = -1.2, row = 0; y < 4.4; row++) {
      const h = 0.36 + rnd() * 0.08;
      for (let q = row % 2 ? -0.35 : 0; q < len; ) {
        const l = Math.min(0.55 + rnd() * 0.5, len - q + 0.2), u = (q + l / 2) / len; q += l;
        if (y + h > top(u) + (rnd() - 0.5) * 0.35) continue;
        if (az === Z && bz === Z && Math.abs(u - 0.42) < 0.11 && y < 1.7 && y > -0.2) continue; // the door
        if (az === -Z && bz === -Z && Math.abs(u - 0.6) < 0.09 && y > 0.7 && y < 1.6) continue; // a window
        gb.color = scaleRGB(mixRGB(damp, stone, Math.min(1, 0.4 + Math.max(0, y) / 2)), 0.8 + rnd() * 0.3);
        gb.setMatrix(trs(ax + (bx - ax) * u, y + h / 2, az + (bz - az) * u, 0, ry + (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.04));
        gb.box(l / 2 - 0.02, h / 2 - 0.015, 0.27 + rnd() * 0.04, 0.04, 0.025, rnd);
      }
      y += h;
    }
  }
  // the roof fell in: the gable end still carries its rafters and some slates, the rest hangs down or lies inside
  const wood = mixRGB(coal, hex(0x5a4330), 0.55), ridge = 4.25, wall = 2.15, up = Math.atan2(ridge - wall, Z), long = Math.hypot(ridge - wall, Z);
  const timber = (x: number, y: number, z: number, rx: number, ry: number, rz: number, l: number, w = 0.09): void => { gb.color = scaleRGB(wood, 0.75 + rnd() * 0.5); gb.setMatrix(trs(x, y, z, rx, ry, rz)); gb.box(w, w * 1.25, l, 0.02, 0.02, rnd); };
  timber(-1.75, ridge, 0, 0, Math.PI / 2, 0, 1.35, 0.11);
  for (const [k, x] of [-2.85, -2.05, -1.25, -0.45].entries()) for (const side of [-1, 1]) { // from the wall up to the ridge
    const whole = k < 2 || (k === 2 && side < 0) ? 1 : 0.45 + rnd() * 0.2, l = long * whole; // the last ones are broken off
    timber(x, wall + Math.sin(up) * l / 2, side * (Z - Math.cos(up) * l / 2), side * up, 0, 0, l / 2);
  }
  for (let r = 0; r < 5; r++) for (let q = 0; q < 5; q++) { // slates on the far side of the gable, fewer towards the hole
    if (rnd() < 0.12 + q * 0.17) continue;
    const f = (r + 0.5) / 5 * long; gb.color = scaleRGB(mixRGB(damp, hex(0x3f454e), 0.75), 0.75 + rnd() * 0.45);
    gb.setMatrix(trs(-2.85 + q * 0.5, wall + Math.sin(up) * f + 0.14, -(Z - Math.cos(up) * f), -up - 0.08, (rnd() - 0.5) * 0.08, 0)); gb.box(0.26, 0.035, long / 10 + 0.07, 0.01, 0.01, rnd);
  }
  timber(1.35, 0.75, 0.5, 0.28, 1.1, 0, 1.7); timber(1.9, 0.35, -0.8, -0.1, 0.3, 0, 1.3);
  for (let i = 0; i < 12; i++) { // rubble, most of it where the walls are gone
    gb.color = scaleRGB(stone, 0.65 + rnd() * 0.35); gb.setMatrix(trs(1.2 + (rnd() - 0.4) * 4.2, 0.02, (rnd() - 0.4) * 5, rnd(), rnd() * 6, rnd())); gb.box(0.22 + rnd() * 0.2, 0.16, 0.2, 0.05, 0.05, rnd);
  }
  return gb.identity().build();
}

/** Broken gothic pillar on a plinth. ~4 m. */
export function pillarGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0xbd8e71 : S.id === 'frost' ? 0x8a8e98 : 0x968e7c);
  gb.color = scaleRGB(stone, 0.85);
  gb.box(0.95, 0.3, 0.95, 0.08, 0.02, rnd);
  gb.setMatrix(trs(0, 0.45, 0));
  gb.box(0.8, 0.15, 0.8, 0.06, 0, rnd);
  const drums = 3 + Math.floor(rnd() * 4);
  for (let i = 0; i < drums; i++) {
    gb.color = scaleRGB(stone, 0.8 + rnd() * 0.3);
    gb.setMatrix(trs((rnd() - 0.5) * 0.06, 0.6 + i * 0.75, 0, (rnd() - 0.5) * 0.05, rnd(), 0));
    gb.lathe([[0.52, 0], [0.5, 0.36], [0.52, 0.72]], 10, (ai, _ri, r) => r * (ai % 2 ? 0.93 : 1), true);
  }
  // fallen drum
  gb.color = scaleRGB(stone, 0.75);
  gb.setMatrix(trs(1.4, 0.48, 0.6, 0, rnd() * 3, Math.PI / 2));
  gb.lathe([[0.5, -0.36], [0.5, 0.36]], 10, undefined, true);
  return gb.identity().build();
}

/** Small graveyard: a few gravestones and crosses, some leaning. */
export function gravesGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0xa68166 : S.id === 'frost' ? 0x959aa6 : 0xaaa494);
  for (let i = 0; i < 6; i++) {
    if (rnd() < 0.2) continue; // never dug, or gone
    const gx = (i % 3) * 1.6 - 1.6 + (rnd() - 0.5) * 0.7, gz = Math.floor(i / 3) * 2.0 - 1 + (rnd() - 0.5) * 0.7;
    const lean = (rnd() - 0.5) * 0.35, lean2 = (rnd() - 0.5) * 0.2;
    gb.color = scaleRGB(stone, 0.7 + rnd() * 0.35);
    const kind = rnd(), foot = trs(gx, 0, gz, lean, (rnd() - 0.5) * 0.4, lean2), up = (y: number, rx = 0) => foot.clone().multiply(trs(0, y, 0, rx)); // all of a stone leans as one
    if (kind < 0.55) {
      gb.setMatrix(up(0.45));
      gb.box(0.36, 0.55, 0.1, 0.05, 0.015, rnd);
      gb.setMatrix(up(0.98, Math.PI / 2));
      gb.lathe([[0.36, -0.1], [0.36, 0.1]], 8, undefined, true);
    } else if (kind < 0.85) {
      gb.setMatrix(up(0.6));
      gb.box(0.07, 0.75, 0.07, 0.02, 0, rnd);
      gb.setMatrix(up(0.95));
      gb.box(0.32, 0.06, 0.07, 0.02, 0, rnd);
    } else {
      // sunken slab
      gb.setMatrix(trs(gx, 0.08, gz, 0.05, rnd(), 0.04));
      gb.box(0.45, 0.1, 0.9, 0.05, 0.02, rnd);
    }
    // grave mound
    gb.color = hex(S.id === 'frost' ? 0xd8dee8 : S.id === 'inferno' ? 0x70513e : 0x3e3424);
    gb.setMatrix(trs(gx, -0.05, gz + 0.8, 0, 0, 0, [0.42, 0.17, 0.8]));
    gb.blob(1, 1, 0.1, rnd, 1, false);
  }
  return gb.identity().build();
}

/** Wooden fence segment (~4 m along local +x). */
export function fenceGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const wood = hex(S.id === 'inferno' ? 0x70482f : 0x5a4430);
  for (const px of [-2, 0, 2]) {
    gb.color = scaleRGB(wood, 0.8 + rnd() * 0.3);
    gb.setMatrix(trs(px, 0.55, 0, (rnd() - 0.5) * 0.12, rnd(), (rnd() - 0.5) * 0.12));
    gb.box(0.08, 0.75, 0.08, 0.02, 0.01, rnd);
  }
  for (const [y, sag] of [[0.5, 0.05], [0.95, 0.02]] as const) {
    for (const seg of [-1, 1]) {
      if (rnd() < 0.12) continue; // missing rail
      gb.color = scaleRGB(wood, 0.85 + rnd() * 0.3);
      gb.setMatrix(trs(seg, y - sag * rnd(), 0.07, 0, 0, (rnd() - 0.5) * 0.08));
      gb.box(1.05, 0.05, 0.035, 0.015, 0.01, rnd);
    }
  }
  return gb.identity().build();
}

/** Iron brazier on a stone plinth, coals emissive. ~1.6 m. */
export function brazierGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0x9b7356 : 0x6e6a62);
  gb.color = stone;
  gb.box(0.42, 0.25, 0.42, 0.06, 0.02, rnd);
  gb.setMatrix(trs(0, 0.55, 0));
  gb.box(0.25, 0.35, 0.25, 0.04, 0, rnd, 0.8);
  gb.color = hex(0x2b2b30);
  gb.setMatrix(trs(0, 0.9, 0));
  gb.lathe([[0.12, 0], [0.42, 0.28], [0.5, 0.42]], 10, undefined, false);
  gb.lathe([[0.48, 0.42], [0.1, 0.06]], 10, undefined, false);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    gb.setMatrix(trs(Math.cos(a) * 0.5, 1.38, Math.sin(a) * 0.5, 0, -a, 0));
    gb.box(0.03, 0.12, 0.03, 0, 0, rnd, 0.3);
  }
  gb.emissive = scaleRGB(hex(S.torch), 1.3); // glowing coals: orange, below the bloom clip
  gb.color = hex(0x401808);
  gb.setMatrix(trs(0, 1.28, 0, 0, 0, 0, [1, 0.35, 1]));
  gb.blob(0.38, 1, 0.25, rnd, 1);
  gb.emissive = [0, 0, 0];
  return gb.identity().build();
}

/** Road edge stone. */
export function edgeStoneGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  gb.color = hex(S.id === 'inferno' ? 0xbd926e : S.id === 'frost' ? 0x8a8e96 : 0x9a917e).map((c) => c * (S.hour ? 0.5 : 1)) as RGB;
  gb.setMatrix(trs(0, 0.06, 0, 0, 0, 0));
  gb.box(0.32, 0.17, 0.22, 0.06, 0.03, rnd);
  return gb.identity().build();
}

/** Grass tuft: crossed tapered blades; aSway 0 at root, 1 at tip. */
/** `plain`: blades of one triangle, for when a blade is thinner than a pixel */
/** Stones that lie together, round and half sunk: knee-high at most, so they may lie beside a road */
export function cobblesGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), base = hex(S.id === 'inferno' ? 0x9b785e : S.id === 'frost' ? 0x5f656f : 0x47443c);
  for (let i = 0; i < 6; i++) {
    const s = i === 0 ? 0.42 : 0.12 + rnd() * 0.2, a = i * 1.35 + rnd() * 0.6, r = i === 0 ? 0 : 0.45 + rnd() * 0.65;
    gb.color = scaleRGB(base, 0.75 + rnd() * 0.45);
    gb.setMatrix(trs(Math.cos(a) * r, s * 0.08, Math.sin(a) * r, rnd() * 0.3, rnd() * 6, rnd() * 0.3, [s * 1.35, s * 0.62, s])); gb.blob(1, i === 0 ? 1 : 0, 0.22, rnd, 1, false);
  }
  return gb.identity().build();
}

/** Long dry grass in a clump, waist-high: what the paintings have in front. Its own straw colour lies in the corners */
export function dryGeo(seed: number, snow = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed), gb = new GeoBuilder(), up = V(0, 1, 0), foot: RGB = snow ? [0.16, 0.13, 0.1] : [0.5, 0.42, 0.3], tip: RGB = snow ? [0.42, 0.33, 0.22] : [1.75, 1.35, 0.85];
  for (let i = 0; i < 15; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.32, h = 0.6 + rnd() * 0.65, w = 0.026 + rnd() * 0.018, out = 0.12 + rnd() * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r, b = rnd() * 3.1416, cx = Math.cos(b) * w, cz = Math.sin(b) * w;
    const mx = x + Math.cos(a) * out * 0.35, mz = z + Math.sin(a) * out * 0.35, half = mixRGB(foot, tip, 0.45), end = scaleRGB(tip, 0.75 + rnd() * 0.4);
    gb.swayPerY = 1 / h;
    const l = V(mx - cx, h * 0.6, mz - cz), q = V(mx + cx, h * 0.6, mz + cz);
    gb.tri(V(x - cx, -0.05, z - cz), V(x + cx, -0.05, z + cz), q, up, up, up, [foot, foot, half]); gb.tri(V(x - cx, -0.05, z - cz), q, l, up, up, up, [foot, half, half]);
    gb.tri(l, q, V(x + Math.cos(a) * out, h, z + Math.sin(a) * out), up, up, up, [half, half, end]);
  }
  return gb.identity().build();
}

export function tuftGeo(seed: number, plain = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const a = rnd() * Math.PI;
    const h = 0.35 + rnd() * 0.4;
    const w = 0.035 + rnd() * 0.02;
    const lean = (rnd() - 0.5) * 0.5;
    const ox = (rnd() - 0.5) * 0.3, oz = (rnd() - 0.5) * 0.3;
    const ca = Math.cos(a), sa = Math.sin(a);
    const b0 = V(ox - ca * w, 0, oz - sa * w), b1 = V(ox + ca * w, 0, oz + sa * w);
    const m0 = V(ox - ca * w * 0.7 + lean * 0.4 * sa, h * 0.55, oz - sa * w * 0.7 - lean * 0.4 * ca);
    const m1 = V(ox + ca * w * 0.7 + lean * 0.4 * sa, h * 0.55, oz + sa * w * 0.7 - lean * 0.4 * ca);
    const tip = V(ox + lean * sa, h, oz - lean * ca);
    const up = V(0, 1, 0);
    const shade = 0.55 + rnd() * 0.15;
    const dark: RGB = [shade * 1.1, shade * 1.1, shade * 1.1], light: RGB = [1.25, 1.25, 1.1];
    gb.sway.length; // (keep builder state)
    gb.swayPerY = 1 / h;
    if (plain) { const k = 0.25 * w; gb.tri(V(b0.x - ca * k, 0, b0.z - sa * k), V(b1.x + ca * k, 0, b1.z + sa * k), tip, up, up, up, [mixRGB(dark, light, 0.12), mixRGB(dark, light, 0.12), light]); continue; } // as much blade as the three
    gb.tri(b0, b1, m1, up, up, up, [dark, dark, mixRGB(dark, light, 0.6)]);
    gb.tri(b0, m1, m0, up, up, up, [dark, mixRGB(dark, light, 0.6), mixRGB(dark, light, 0.6)]);
    gb.tri(m0, m1, tip, up, up, up, [mixRGB(dark, light, 0.6), mixRGB(dark, light, 0.6), light]);
  }
  return gb.identity().build();
}

/**
 * Curtain wall around a raised island (The Ring): world-space geometry following the ground, dressed-stone
 * courses with crenellations, round bastions, a gate gap facing `gateAng` and a few breaches.
 */
export function ringWallGeo(S: BiomeStyle, seed: number, cx: number, cz: number, R: number, hAt: (x: number, z: number) => number, gateAng: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const stone = hex(S.id === 'inferno' ? 0xbf916e : S.id === 'frost' ? 0x8c909a : 0x9a917e);
  const SEG = 30, H = 1.7;
  const angDiff = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const breach = [rnd() * 6.28, rnd() * 6.28];
  for (let i = 0; i < SEG; i++) {
    const a = (i + 0.5) / SEG * Math.PI * 2;
    if (angDiff(a, gateAng) < 0.16) continue; // gate gap
    const broken = breach.some((b) => angDiff(a, b) < 0.1);
    const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
    const len = (2 * Math.PI * R) / SEG;
    const y = Math.min(hAt(x - Math.sin(a) * len * 0.5, z + Math.cos(a) * len * 0.5), hAt(x + Math.sin(a) * len * 0.5, z - Math.cos(a) * len * 0.5), hAt(x, z));
    const ry = -a + Math.PI / 2;
    const h = broken ? H * (0.35 + rnd() * 0.3) : H;
    gb.color = scaleRGB(stone, 0.78 + rnd() * 0.2);
    gb.setMatrix(trs(x, y + h / 2 - 0.4, z, 0, ry, 0));
    gb.box(len * 0.52, h / 2 + 0.4, 0.45, 0.07, 0.03, rnd);
    // darker plinth course
    gb.color = scaleRGB(stone, 0.6);
    gb.setMatrix(trs(x, y - 0.1, z, 0, ry, 0));
    gb.box(len * 0.53, 0.35, 0.58, 0.06, 0.02, rnd);
    if (!broken) {
      // walkway cap + two merlons on the outer face
      gb.color = scaleRGB(stone, 0.9);
      gb.setMatrix(trs(x, y + h + 0.05, z, 0, ry, 0));
      gb.box(len * 0.53, 0.08, 0.5, 0.03, 0, rnd);
      for (const off of [-0.25, 0.25]) {
        gb.color = scaleRGB(stone, 0.8 + rnd() * 0.2);
        const ox = Math.sin(a) * len * off, oz = -Math.cos(a) * len * off;
        gb.setMatrix(trs(x + ox + Math.cos(a) * 0.25, y + h + 0.4, z + oz + Math.sin(a) * 0.25, 0, ry, 0));
        gb.box(len * 0.14, 0.32, 0.17, 0.04, 0.02, rnd);
      }
    } else {
      // rubble spill
      for (let k = 0; k < 4; k++) {
        gb.color = scaleRGB(stone, 0.65 + rnd() * 0.25);
        gb.setMatrix(trs(x + (rnd() - 0.5) * 2, hAt(x, z) + 0.1, z + (rnd() - 0.5) * 2, rnd(), rnd() * 6, rnd()));
        gb.box(0.25 + rnd() * 0.2, 0.18, 0.2 + rnd() * 0.15, 0.05, 0.05, rnd);
      }
    }
  }
  // round bastions at the quarters (skip any that would sit in the gate)
  for (let q = 0; q < 4; q++) {
    const a = gateAng + Math.PI / 4 + q * Math.PI / 2;
    const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
    const y = hAt(x, z);
    gb.color = scaleRGB(stone, 0.85);
    gb.setMatrix(trs(x, y - 0.5, z, 0, rnd() * 6, 0));
    gb.lathe([[1.35, -0.4], [1.2, 0.8], [1.08, H + 0.9], [1.28, H + 1.15], [1.28, H + 1.3], [0.9, H + 1.3], [0.9, H + 1.0], [0, H + 1.0]], 12);
    for (let k = 0; k < 6; k++) { const b = (k / 6) * Math.PI * 2 + q; gb.color = scaleRGB(stone, 0.72 + rnd() * 0.25); gb.setMatrix(trs(x + Math.cos(b) * 1.09, y + H + 1.05, z + Math.sin(b) * 1.09, 0, -b + Math.PI / 2, 0)); gb.box(0.3, 0.3, 0.17, 0.04, 0.02, rnd); } // merlons round a floor one can stand on
  }
  return gb.identity().build();
}
