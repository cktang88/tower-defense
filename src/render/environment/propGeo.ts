// Procedural prop geometries (one BufferGeometry per prop family, instanced by props.ts).
import * as THREE from 'three/webgpu';
import { mulberry32 } from '../../sim/rng';
import { GeoBuilder, hex, mixRGB, scaleRGB, trs, type RGB } from './geo';
import type { BiomeStyle } from './biomes';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Conifer: trunk + layered tiers of drooping branch clumps (no cones). ~8 m tall at scale 1. */
export function pineGeo(S: BiomeStyle, seed: number, dead = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const bark = hex(S.bark);
  gb.swayPerY = 1 / 8.5;
  gb.color = bark;
  gb.lathe([[0.26, -0.4], [0.2, 1.2], [0.12, 4.8], [0.04, 8.2]], 6);
  const needleA = hex(S.id === 'frost' ? 0x2e4034 : 0x2a4226), needleB = hex(S.id === 'frost' ? 0x4a6050 : 0x587a3c);
  if (dead) {
    for (let i = 0; i < 12; i++) {
      const y = 1.6 + i * 0.5;
      const a = rnd() * Math.PI * 2, l = (1 - i / 14) * 1.9 + 0.3;
      gb.tube([V(0, y, 0), V(Math.cos(a) * l * 0.6, y - 0.1, Math.sin(a) * l * 0.6), V(Math.cos(a) * l, y - 0.4, Math.sin(a) * l)], [0.07, 0.04, 0.01], 4);
    }
    return gb.identity().build();
  }
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const y = 1.5 + f * 5.9;
    const len = 2.0 * (1 - f * 0.75) + 0.3;
    const n = Math.max(4, Math.round(8 - f * 4));
    const a0 = rnd() * 6.28;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const l = len * (0.8 + rnd() * 0.35);
      const droop = 0.25 + rnd() * 0.2;
      gb.color = mixRGB(needleA, needleB, 0.25 + f * 0.35 + rnd() * 0.3);
      // clump centred half-way out, pitched down, flattened like a fir bough
      const m = trs(Math.cos(a) * l * 0.5, y - l * droop * 0.5, Math.sin(a) * l * 0.5, 0, -a, -droop, [l * 0.55, 0.32 + (1 - f) * 0.12, 0.36 + (1 - f) * 0.1]);
      gb.setMatrix(m);
      gb.blob(1, 0, 0.18, rnd, 1, false);
    }
    // inner fill so the tier reads solid
    gb.color = scaleRGB(needleA, 0.85);
    gb.setMatrix(trs(0, y - 0.1, 0, 0, rnd() * 6, 0, [len * 0.45, 0.55, len * 0.45]));
    gb.blob(1, 0, 0.15, rnd, 1, false);
  }
  gb.color = needleB;
  gb.setMatrix(trs(0, 8.0, 0, 0, 0, 0, [0.22, 0.7, 0.22]));
  gb.blob(1, 0, 0.1, rnd, 1, false);
  return gb.identity().build();
}

/** Gnarled dead tree (oak-like silhouette) with recursive bent branches. ~7 m. */
export function deadTreeGeo(S: BiomeStyle, seed: number, charred = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const bark = charred ? hex(0x161210) : hex(S.id === 'frost' ? 0x5a524a : 0x4a3e34);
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
    gb.color = charred ? scaleRGB(bark, 0.8 + rnd() * 0.4) : scaleRGB(bark, 0.85 + rnd() * 0.3);
    if (charred && depth === 0) gb.emissive = scaleRGB(hex(0xff3a08), 0.35);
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

/** Broadleaf tree with clumped foliage (autumnal for barrows). ~8 m. */
export function leafyTreeGeo(S: BiomeStyle, seed: number, birch = false): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const bark = birch ? hex(0xd8d4c8) : hex(S.bark);
  const trunkH = birch ? 7 : 4.2;
  gb.swayPerY = 1 / 12;
  const pts = [V(0, -0.3, 0), V(0.15, trunkH * 0.4, 0.05), V(-0.1, trunkH * 0.75, 0.1), V(0.1, trunkH, -0.05)];
  gb.tube(pts, birch ? [0.2, 0.17, 0.13, 0.08] : [0.42, 0.34, 0.28, 0.2], 7,
    birch ? (i) => (i % 2 ? hex(0x2a2622) : bark) : undefined);
  if (birch) {
    // dark lenticel bands
    for (let i = 0; i < 6; i++) {
      gb.color = hex(0x2a2622);
      gb.setMatrix(trs(0, 0.8 + i * 1.1 + rnd() * 0.3, 0, 0, rnd() * 6, 0));
      gb.box(0.2, 0.04, 0.2, 0, 0, rnd);
    }
    gb.identity();
  }
  // limbs
  const tips: THREE.Vector3[] = [];
  const limbs = birch ? 5 : 6;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + rnd() * 0.6;
    const y = trunkH * (0.55 + rnd() * 0.4);
    const l = birch ? 1.4 + rnd() : 2.2 + rnd() * 1.2;
    const tip = V(Math.cos(a) * l, y + 1.2 + rnd() * 0.8, Math.sin(a) * l);
    gb.color = birch ? bark : scaleRGB(hex(S.bark), 0.9);
    gb.tube([V(0, y, 0), V(Math.cos(a) * l * 0.5, y + 0.7, Math.sin(a) * l * 0.5), tip], [birch ? 0.08 : 0.16, 0.08, 0.03], 4);
    tips.push(tip);
  }
  tips.push(V(0, trunkH + 1.4, 0));
  gb.identity();
  canopy(gb, tips, hex(S.leafA), hex(S.leafB), rnd, birch);
  return gb.identity().build();
}

/**
 * Clustered foliage canopy: many small jittered icosahedron lobes per limb tip. Per-vertex AO darkens
 * lobes towards the canopy core and underside; normals bend outward from the canopy centre so the
 * mass shades as one crown while each lobe still breaks the silhouette.
 */
function canopy(gb: GeoBuilder, tips: THREE.Vector3[], la: RGB, lb: RGB, rnd: () => number, birch: boolean) {
  const ctr = new THREE.Vector3();
  for (const t of tips) ctr.add(t);
  ctr.divideScalar(tips.length);
  let crownR = 0;
  for (const t of tips) crownR = Math.max(crownR, t.distanceTo(ctr));
  crownR += birch ? 0.8 : 1.2;
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const ip = ico.attributes.position;
  const lobe = (c: THREE.Vector3, r: number, base: RGB) => {
    const ph = [rnd() * 10, rnd() * 10, rnd() * 10];
    const cache = new Map<string, THREE.Vector3>();
    const vs: THREE.Vector3[] = [];
    for (let i = 0; i < ip.count; i++) {
      const k = `${ip.getX(i).toFixed(3)},${ip.getY(i).toFixed(3)},${ip.getZ(i).toFixed(3)}`;
      let v = cache.get(k);
      if (!v) {
        v = new THREE.Vector3(ip.getX(i), ip.getY(i), ip.getZ(i));
        const d = 1 + 0.28 * Math.sin(v.x * 4.1 + ph[0]) * Math.sin(v.y * 3.7 + ph[1]) * Math.sin(v.z * 4.3 + ph[2]) + (rnd() - 0.5) * 0.3;
        v.multiplyScalar(r * d);
        v.y *= 0.82;
        v.add(c);
        cache.set(k, v);
      }
      vs.push(v);
    }
    const nrm = (v: THREE.Vector3) => {
      const lob = v.clone().sub(c).normalize();
      const out = v.clone().sub(ctr).normalize();
      return lob.multiplyScalar(0.45).add(out.multiplyScalar(0.55)).normalize();
    };
    const shade = (v: THREE.Vector3): RGB => {
      const rel = v.clone().sub(ctr);
      const radial = Math.min(1, rel.length() / crownR); // 0 core .. 1 outer shell
      const under = Math.max(0, -rel.y / crownR); // underside
      const ao = (0.45 + 0.55 * radial) * (1 - 0.45 * Math.min(1, under * 1.6));
      const lobeTop = (v.y - c.y) / r; // highlight upper side of each lobe
      return scaleRGB(base, ao * (0.92 + 0.12 * lobeTop));
    };
    for (let i = 0; i < vs.length; i += 3) {
      const a = vs[i], b = vs[i + 1], cc = vs[i + 2];
      gb.tri(a, b, cc, nrm(a), nrm(b), nrm(cc), [shade(a), shade(b), shade(cc)]);
    }
  };
  for (const t of tips) {
    const n = birch ? 4 : 6;
    for (let k = 0; k < n; k++) {
      const base = mixRGB(la, lb, rnd() * (birch ? 1 : 0.8));
      const r = (birch ? 0.42 : 0.62) * (0.7 + rnd() * 0.6);
      const sp = birch ? 1.0 : 1.5;
      lobe(new THREE.Vector3(t.x + (rnd() - 0.5) * sp, t.y + (rnd() - 0.35) * sp * 0.7, t.z + (rnd() - 0.5) * sp), r, base);
    }
  }
  ico.dispose();
}

/** Low shrub / bush clump. */
export function bushGeo(S: BiomeStyle, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  gb.swayPerY = 0.25;
  const la = hex(S.id === 'barrows' ? 0x3a5222 : S.leafA), lb = hex(S.id === 'barrows' ? 0x6a6a2a : S.leafB);
  for (let k = 0; k < 4; k++) {
    gb.color = mixRGB(la, lb, rnd());
    gb.setMatrix(trs((rnd() - 0.5) * 1.4, 0.3 + rnd() * 0.3, (rnd() - 0.5) * 1.4, rnd(), rnd() * 6, 0));
    gb.blob(0.7 + rnd() * 0.3, 2, 0.25, rnd, 0.75, false);
  }
  return gb.identity().build();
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

/** Jagged rock spike / shard (gorge walls, sun-baked sandstone in inferno, ice in frost). Height ~5. */
export function spikeGeo(S: BiomeStyle, seed: number, kind: 'rock' | 'obsidian' | 'ice'): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const gb = new GeoBuilder();
  const n = kind === 'rock' ? 3 : 5;
  for (let i = 0; i < n; i++) {
    const h = (i === 0 ? 5 : 1.8 + rnd() * 2.6);
    const r = h * (kind === 'ice' ? 0.16 : 0.24);
    const seg = kind === 'ice' ? 6 : kind === 'obsidian' ? 7 : 5;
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
  const stone = hex(S.id === 'inferno' ? 0x9b786a : S.id === 'frost' ? 0x6a7280 : 0x6e6a60);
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
  const stone = hex(S.id === 'inferno' ? 0xa68166 : S.id === 'frost' ? 0x7a7e88 : 0x7e7a6e);
  for (let i = 0; i < 6; i++) {
    const gx = (i % 3) * 1.6 - 1.6 + (rnd() - 0.5) * 0.4, gz = Math.floor(i / 3) * 2.0 - 1 + (rnd() - 0.5) * 0.4;
    const lean = (rnd() - 0.5) * 0.35, lean2 = (rnd() - 0.5) * 0.2;
    gb.color = scaleRGB(stone, 0.7 + rnd() * 0.35);
    const kind = rnd();
    if (kind < 0.55) {
      gb.setMatrix(trs(gx, 0.45, gz, lean, (rnd() - 0.5) * 0.3, lean2));
      gb.box(0.36, 0.55, 0.1, 0.05, 0.015, rnd);
      gb.setMatrix(trs(gx, 0.98, gz, lean + Math.PI / 2, (rnd() - 0.5) * 0.3, lean2));
      gb.lathe([[0.36, -0.1], [0.36, 0.1]], 8, undefined, true);
    } else if (kind < 0.85) {
      gb.setMatrix(trs(gx, 0.6, gz, lean, (rnd() - 0.5) * 0.4, lean2));
      gb.box(0.07, 0.75, 0.07, 0.02, 0, rnd);
      gb.setMatrix(trs(gx, 0.95, gz, lean, (rnd() - 0.5) * 0.4, lean2));
      gb.box(0.32, 0.06, 0.07, 0.02, 0, rnd);
    } else {
      // sunken slab
      gb.setMatrix(trs(gx, 0.08, gz, 0.05, rnd(), 0.04));
      gb.box(0.45, 0.1, 0.9, 0.05, 0.02, rnd);
    }
    // grave mound
    gb.color = hex(S.id === 'frost' ? 0xd8dee8 : S.id === 'inferno' ? 0x70513e : 0x3e3424);
    gb.setMatrix(trs(gx, -0.05, gz + 0.8, 0, 0, 0, [0.45, 0.2, 0.75]));
    gb.blob(1, 0, 0.1, rnd, 1);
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
  gb.color = hex(S.id === 'inferno' ? 0xbd926e : S.id === 'frost' ? 0x8a8e96 : 0x9a917e);
  gb.setMatrix(trs(0, 0.06, 0, 0, 0, 0));
  gb.box(0.32, 0.17, 0.22, 0.06, 0.03, rnd);
  return gb.identity().build();
}

/** Grass tuft: crossed tapered blades; aSway 0 at root, 1 at tip. */
export function tuftGeo(seed: number): THREE.BufferGeometry {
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
    gb.lathe([[1.25, 0], [1.1, 0.8], [1.0, H + 1.0], [1.15, H + 1.1], [1.15, H + 1.5]], 12, (ai, ri, r) => (ri >= 3 && ai % 3 === 0 ? r * 0.8 : r), true);
  }
  return gb.identity().build();
}
