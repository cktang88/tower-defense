// The three bags a siege begins with, and the blank stones their runes are cut in: models lit and rendered here, in Node, for src/ui/first-runes.css.
//   node --import tsx tools/ui/satchels.mts [out dir, default public/assets/ui] [samples a picture, default 36] [only: leather|pouch|box|stones] [frames, e.g. 0,4]
// Every picture is the mean of many: the lamp on the left and the sky are drawn from another point each time, so the shadows are as soft as
// in a room, and the camera moves by a part of a pixel. Colour goes through the game's tone curve. Needs python3 with Pillow (as bake.py)
// and the CC0 scans of ambientCG that bake.py uses, kept in ~/.cache/cf-ui.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { aces } from '../lightrender/aces.mts';
import { PNG } from 'pngjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

installGlobals();
const [OUT = 'public/assets/ui', N = '36', ONLY = '', FRAMES = ''] = process.argv.slice(2);
const THREE = await import('three/webgpu'), TSL = await import('three/tsl');
type V3 = InstanceType<typeof THREE.Vector3>; type Geo = InstanceType<typeof THREE.BufferGeometry>; type Mat = InstanceType<typeof THREE.MeshPhysicalNodeMaterial>; type Group = InstanceType<typeof THREE.Group>;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), lerp = (a: number, b: number, k: number) => a + (b - a) * k, clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'satchels-')), cache = path.join(os.homedir(), '.cache/cf-ui');
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ------------------------------------------------------------------ materials
function scan(asset: string, kind: string, size = 1024) {
  const dir = path.join(cache, asset);
  if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); const zip = path.join(tmp, `${asset}.zip`); execFileSync('curl', ['-fsSL', '-o', zip, `https://ambientcg.com/get?file=${asset}_1K-JPG.zip`]); execFileSync('python3', ['-I', '-m', 'zipfile', '-e', zip, dir]); }
  const png = path.join(tmp, `${asset}-${kind}.png`);
  execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGBA").resize((int(sys.argv[3]),)*2,Image.LANCZOS).save(sys.argv[2])', path.join(dir, `${asset}_1K-JPG_${kind}.jpg`), png, String(size)]);
  const im = PNG.sync.read(fs.readFileSync(png)), t = new THREE.DataTexture(new Uint8Array(im.data), size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false;
  if (kind === 'Color') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
/** a scan as a material. `wear`: how far its brightness wanders in patches; `lift`: contrast of the scan itself */
function surface(asset: string, tint: number, o: { rough?: number; metal?: number; bump?: number; wear?: number; env?: number; sheen?: number; flat?: number; clear?: number } = {}): Mat {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: o.metal ?? 0, roughness: o.rough ?? 0.7 }) as any;
  const c = TSL.texture(scan(asset, 'Color'), TSL.uv()).rgb, grey = c.dot(TSL.vec3(0.3, 0.6, 0.1)), n = TSL.mx_fractal_noise_float(TSL.positionLocal.mul(2.1), 4), fine = TSL.mx_fractal_noise_float(TSL.positionLocal.mul(9), 3);
  const base = TSL.mix(grey.div(TSL.texture(scan(asset, 'Color'), TSL.vec2(0.5)).level(TSL.float(9)).rgb.dot(TSL.vec3(0.3, 0.6, 0.1)).max(0.02)), TSL.float(1), TSL.float(o.flat ?? 0));
  m.colorNode = TSL.color(tint).mul(base).mul(n.mul(o.wear ?? 0.3).add(fine.mul((o.wear ?? 0.3) * 0.5)).add(1));
  m.roughnessNode = TSL.float(o.rough ?? 0.7).add(fine.mul(0.16)).clamp(0.08, 1);
  m.normalMap = scan(asset, 'NormalGL'); m.normalScale = new THREE.Vector2(o.bump ?? 1, o.bump ?? 1); m.envMapIntensity = o.env ?? 0.25;
  if (o.sheen) { m.sheen = o.sheen; m.sheenRoughness = 0.45; m.sheenColor = new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.35); }
  if (o.clear) { m.clearcoat = o.clear; m.clearcoatRoughness = 0.4; }
  return m;
}
const glow = (hex: number, k: number) => { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }) as any; m.colorNode = TSL.color(hex).mul(k); return m; };

/** light from the bottom of an open bag: strongest in the middle, nothing at the sides */
const ember = (hex: number, k: number) => { const m = glow(hex, 0), d = TSL.uv().sub(0.5).length().mul(2); m.colorNode = TSL.color(hex).mul(d.mul(d).mul(-3.2).exp().mul(k).add(0.03)); return m; };

// ------------------------------------------------------------------ shapes
type Fn = (u: number, w: number) => V3;
/** a sheet of nu × nw faces over [0,1]²; normals come from the surface itself, so a closed one has no seam. `size`: texture tiles per unit of length */
function sheet(fn: Fn, nu: number, nw: number, size = 0.5, flip = false): Geo {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ix: number[] = [], e = 1e-3, rowLen: number[] = [];
  let along = 0;
  for (let j = 0; j <= nw; j++) {
    let across = 0;
    if (j) along += fn(0.3, j / nw).distanceTo(fn(0.3, (j - 1) / nw));
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, w = j / nw, p = fn(u, w); if (i) across += p.distanceTo(fn((i - 1) / nu, w));
      const n = fn(u + e, w).sub(fn(u - e, w)).cross(fn(u, w + e).sub(fn(u, w - e))).normalize().multiplyScalar(flip ? -1 : 1);
      if (!Number.isFinite(n.x) || !n.lengthSq()) n.set(0, 1, 0);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(across * size, along * size);
    }
    rowLen.push(across);
  }
  for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) ix.push(a, c, b, b, c, d); else ix.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
interface Ring { y: number; a: number; b: number; n?: number; z?: number }
/** a body from rings: half width a, half depth b, corners by n (2 round, 6 boxy); smooth in between. `change` moves the finished point */
function loft(rings: Ring[], change?: (p: V3, u: number, w: number) => V3): Fn {
  const at = (q: (r: Ring) => number, w: number) => { const t = clamp(w) * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(t)), f = t - i, g = (k: number) => q(rings[clamp(k, 0, rings.length - 1)]), p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2); return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); };
  return (u, w) => { const t = -u * Math.PI * 2 + Math.PI / 2, c = Math.cos(t), s = Math.sin(t), n = at((r) => r.n ?? 2, w), k = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n);
    const p = v(c * k * at((r) => r.a, w), at((r) => r.y, w), s * k * at((r) => r.b, w) + at((r) => r.z ?? 0, w)); return change ? change(p, u, w) : p; };
}
const add = (g: Group, geo: Geo, m: any, p?: V3, r?: [number, number, number]) => { const o = new THREE.Mesh(geo, m); if (p) o.position.copy(p); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const rope = (pts: V3[], r: number, closed = false, seg = pts.length * 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), seg, r, 10, closed);
/** stitches along a line: short thread capsules lying on it */
function stitches(g: Group, pts: V3[], m: any, len = 0.085, gap = 0.06, r = 0.013) {
  const c = new THREE.CatmullRomCurve3(pts), n = Math.floor(c.getLength() / (len + gap)), geo = new THREE.CapsuleGeometry(r, len - 2 * r, 3, 8), up = v(0, 1, 0);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, o = add(g, geo, m, c.getPointAt(t)); o.quaternion.setFromUnitVectors(up, c.getTangentAt(t)); }
}
/** a block with worn, rounded edges */
function block(w: number, h: number, d: number, r = 0.04, size = 0.5): Geo {
  const g = new THREE.BoxGeometry(w, h, d, 14, 14, 8), p = g.attributes.position, nn = g.attributes.normal, q = v(0, 0, 0), i0 = v(w / 2 - r, h / 2 - r, d / 2 - r), uv = g.attributes.uv;
  const snap = (x: number, half: number, inner: number) => { const t = x / half; return Math.sign(t) * (Math.abs(t) > 0.999 ? half : Math.min(inner, Math.abs(x) * 1.0)); };
  for (let i = 0; i < p.count; i++) {
    const n0 = v(nn.getX(i), nn.getY(i), nn.getZ(i)); q.fromBufferAttribute(p, i);
    // the last row of every face goes to the rounding
    const grid = (x: number, half: number, seg: number, inn: number) => { const k = Math.round((x / half) * seg / 2 + seg / 2); return k === 0 ? -half : k === seg ? half : k === 1 ? -inn : k === seg - 1 ? inn : lerp(-inn, inn, (k - 1) / (seg - 2)); };
    q.set(Math.abs(n0.x) > 0.5 ? snap(q.x, w / 2, i0.x) : grid(q.x, w / 2, 14, i0.x), Math.abs(n0.y) > 0.5 ? snap(q.y, h / 2, i0.y) : grid(q.y, h / 2, 14, i0.y), Math.abs(n0.z) > 0.5 ? snap(q.z, d / 2, i0.z) : grid(q.z, d / 2, 8, i0.z));
    const u = Math.abs(n0.x) > 0.5 ? [q.z, q.y] : Math.abs(n0.y) > 0.5 ? [q.x, q.z] : [q.x, q.y]; uv.setXY(i, u[0] * size, u[1] * size);
    const c = v(clamp(q.x, -i0.x, i0.x), clamp(q.y, -i0.y, i0.y), clamp(q.z, -i0.z, i0.z)), dir = q.clone().sub(c); if (dir.lengthSq() < 1e-9) dir.copy(n0); dir.normalize();
    c.addScaledVector(dir, r); p.setXYZ(i, c.x, c.y, c.z); nn.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return g;
}
const shift = (g: Geo) => { const uv = g.attributes.uv, a = rnd(), b = rnd(); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + a, uv.getY(i) + b); return g; };
const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
/** a sheet of leather or cloth with two faces */
const bothSides = (g: Group, fn: Fn, nu: number, nw: number, thick: number, m: any, inner = m, size = 0.5) => {
  const e = 1e-3, off: Fn = (u, w) => fn(u, w).addScaledVector(fn(u + e, w).sub(fn(u - e, w)).cross(fn(u, w + e).sub(fn(u, w - e))).normalize(), -thick);
  add(g, sheet(fn, nu, nw, size), m); add(g, sheet(off, nu, nw, size, true), inner);
};

// ------------------------------------------------------------------ a worn leather satchel. k: 0 shut, 1 flap thrown back
function leather(k: number): { g: Group; light: [number, V3, number] } {
  const g = new THREE.Group(), hide = surface('Leather026', 0x6b4527, { rough: 0.56, bump: 1.6, wear: 0.55, clear: 0.1 }), flapHide = surface('Leather026', 0x7a4f2b, { rough: 0.5, bump: 1.6, wear: 0.6, clear: 0.14 }), dark = surface('Leather026', 0x3d1f10, { rough: 0.5, bump: 1, wear: 0.4, clear: 0.15 }), suede = surface('Leather026', 0x9a6a41, { rough: 0.95, bump: 0.6 }), brass = surface('Metal035', 0xd9a441, { metal: 1, rough: 0.3, bump: 0.35, wear: 0.35, env: 1.25, flat: 0.6 }), thread = surface('Fabric026', 0xe3c491, { rough: 0.9, bump: 0.3, flat: 0.7 });
  const H = 2.05, sag = (p: V3) => { p.y -= 0.05 * Math.cos(p.x * 1.05) * sm(1.2, H, p.y); p.z += 0.035 * Math.sin(p.x * 3.1 + p.y * 2.3) + 0.02 * Math.sin(p.x * 7 - p.y * 5); return p; };
  const body = loft([{ y: 0.1, a: 1.3, b: 0.42, n: 4 }, { y: 0.0, a: 1.46, b: 0.6, n: 4 }, { y: 0.14, a: 1.6, b: 0.74, n: 4 }, { y: 0.6, a: 1.66, b: 0.82, n: 3.8 }, { y: 1.15, a: 1.6, b: 0.76, n: 3.8 }, { y: 1.65, a: 1.52, b: 0.62, n: 4 }, { y: H, a: 1.47, b: 0.52, n: 4 }], sag);
  add(g, sheet(body, 120, 60, 0.55), hide);
  add(g, sheet(loft([{ y: H, a: 1.47, b: 0.52, n: 4 }, { y: H + 0.03, a: 1.44, b: 0.49, n: 4 }, { y: H, a: 1.41, b: 0.46, n: 4 }, { y: 1.3, a: 1.4, b: 0.5, n: 4 }, { y: 1.0, a: 0.5, b: 0.2, n: 3 }], sag), 100, 24, 0.55), suede);
  // the seam between front and side, piped in dark leather
  for (const s of [-1, 1]) for (const f of [1, -1]) { const u = f > 0 ? 0.5 + s * 0.405 : 0.5 + s * 0.095, w = Array.from({ length: 26 }, (_, i) => body((u + 1) % 1, 0.24 + i * 0.0304)); add(g, rope(w, 0.038), dark); }
  // the flap, one long piece from the back edge
  const L = 2.78, shut = (s: number) => s < 1.1 ? lerp(86, -6, sm(0.02, 0.4, s)) : lerp(-5, -80, sm(1.1, 1.55, s)) - 3 * sm(1.5, 2.6, s), open = (s: number) => lerp(88, 158, sm(0, 1.1, s)) + 62 * sm(0.9, L, s);
  const steps = 160, line: [number, number][] = [[-0.6, H - 0.03]]; for (let i = 1; i <= steps; i++) { const s = (i / steps) * L, a = THREE.MathUtils.degToRad(lerp(shut(s), open(s), k)), d = L / steps, q = line[i - 1]; line.push([q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d]); }
  const spine = (w: number) => { const t = clamp(w) * steps, i = Math.min(steps - 1, Math.floor(t)), f = t - i; return [lerp(line[i][0], line[i + 1][0], f), lerp(line[i][1], line[i + 1][1], f)]; };
  const half = (w: number) => 1.6 * (w < 0.62 ? 1 : Math.sqrt(Math.max(0.0004, 1 - ((w - 0.62) / 0.385) ** 2.6))) ** 0.8;
  const flap = (lift: number): Fn => (u, w) => { const [z, y] = spine(w), [z2, y2] = spine(Math.min(1, w + 0.004)), [z1, y1] = spine(Math.max(0, w - 0.004)), l = Math.hypot(z2 - z1, y2 - y1) || 1, nz = -(y2 - y1) / l, ny = (z2 - z1) / l, x = (u * 2 - 1) * half(w), h = lift - 0.1 * sm(0.75, 1.6, Math.abs(x)) + 0.012 * Math.sin(x * 4 + w * 9); return v(x, y + ny * h, z + nz * h); };
  const top = flap(0.035);
  bothSides(g, (u, w) => top(1 - u, w), 60, 90, 0.05, flapHide, suede, 0.5);
  const rim = (inset: number, lift: number) => { const F = flap(lift), pts: V3[] = [], w0 = 0.05, end = 1 - inset / L; for (let i = 0; i <= 44; i++) { const w = lerp(w0, end, (i / 44) ** 0.75); pts.push(F(0.5 - 0.5 * Math.max(0, 1 - inset / half(w) * (w > 0.9 ? 0.75 : 1)), w)); } const m = pts[pts.length - 1].x; for (const f of [0.66, 0.33, 0]) pts.push(F(0.5 - 0.5 * f * Math.min(1, Math.abs(m) / half(end)), end)); return [...pts, ...pts.slice(0, -1).reverse().map((p) => v(-p.x, p.y, p.z))]; };
  add(g, rope(rim(0, 0.012), 0.042), dark); stitches(g, rim(0.13, 0.043), thread);
  // two straps with brass buckles, sewn to the flap
  for (const x of [-0.78, 0.78]) {
    const S = (lift: number, wide: number): Fn => (u, w) => { const at = lerp(0.42, 0.955, w), q = flap(lift)(0.5 + (x + (0.5 - u) * wide) / (2 * half(at)), at); return q; };
    bothSides(g, S(0.075, 0.3), 8, 50, 0.04, dark); for (const e of [-0.12, 0.12]) stitches(g, Array.from({ length: 20 }, (_, i) => S(0.082, 1)(0.5 + e, i / 30)), thread, 0.06, 0.05, 0.01);
    const c = S(0.12, 1), m = c(0.5, 0.8), a = c(0.5, 0.86).sub(c(0.5, 0.74)).normalize(), n = v(1, 0, 0).cross(a).multiplyScalar(1).normalize(), P = (dx: number, dy: number, dz = 0) => m.clone().add(v(dx, 0, 0)).addScaledVector(a, dy).addScaledVector(n, dz);
    const frame: V3[] = []; for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2, C = Math.cos(t), Q = Math.sin(t), e = (Math.abs(C) ** 6 + Math.abs(Q) ** 6) ** (-1 / 6); frame.push(P(C * e * 0.235, Q * e * 0.185)); }
    add(g, rope(frame, 0.036, true, 120), brass); add(g, rope([P(-0.235, 0), P(0, 0), P(0.235, 0)], 0.024), brass); add(g, rope([P(0, 0, 0.02), P(0, -0.1, 0.05), P(0, -0.2, 0.035)], 0.021), brass);
    const loop: Fn = (u, w) => { const t = S(0.115 + 0.012 * Math.sin(w * Math.PI), 0.38)(u, 0.36 + w * 0.09); return t; }; bothSides(g, loop, 8, 6, 0.05, flapHide);
  }
  // rings at the sides, and the shoulder strap lying beside the bag
  for (const s of [-1, 1]) { const at = v(s * 1.56, 1.62, -0.02); add(g, block(0.07, 0.42, 0.3, 0.03), dark, v(s * 1.555, 1.42, -0.02), [0, 0, s * 0.1]); add(g, new THREE.TorusGeometry(0.15, 0.032, 14, 40), brass, at.clone().add(v(s * 0.09, 0.03, 0)), [0, Math.PI / 2 - s * 0.35, 0]); }
  const run = new THREE.CatmullRomCurve3([v(1.66, 1.6, 0), v(1.93, 1.15, 0.05), v(1.98, 0.5, 0.2), v(1.95, 0.08, 0.6), v(1.62, 0.05, 1.12), v(1.05, 0.05, 1.2), v(0.98, 0.06, 0.98), v(1.3, 0.05, 0.9)]);
  const band: Fn = (u, w) => { const t = clamp(w), p = run.getPointAt(t), d = run.getTangentAt(t), side = v(0, 1, 0).cross(d).normalize().lerp(v(0, 0, 1), 1 - sm(0.25, 0.5, t)).normalize(); return p.addScaledVector(side, (0.5 - u) * 0.24); };
  bothSides(g, band, 8, 90, 0.045, dark, dark);
  add(g, new THREE.CircleGeometry(1, 48), ember(0xffa040, 1.5 * k), v(0, 1.4, 0), [-Math.PI / 2, 0, 0]).scale.set(1.36, 0.46, 1);
  return { g, light: [0xffa040, v(0, 1.75, 0.05), 7 * k] };
}

// ------------------------------------------------------------------ a mage's pouch of velvet, sewn with gold. k: 0 drawn shut, 1 its mouth wide open
function pouch(k: number): { g: Group; light: [number, V3, number] } {
  const g = new THREE.Group(), velvet = surface('Fabric026', 0x33205f, { rough: 0.8, bump: 0.55, wear: 0.35, sheen: 1, flat: 0.45 }), lining = surface('Fabric026', 0x9c7a35, { rough: 0.6, bump: 0.5, sheen: 0.6, flat: 0.4 }), gold = surface('Metal035', 0xe6b24a, { metal: 1, rough: 0.36, bump: 0.5, env: 1.2, flat: 0.6 }), cord = surface('Fabric026', 0xc4902f, { rough: 0.55, bump: 1, sheen: 0.5, flat: 0.3 }), gem = new THREE.MeshPhysicalNodeMaterial({ color: 0x2a7dff, roughness: 0.08, metalness: 0, clearcoat: 1, emissive: 0x1238a0, emissiveIntensity: 0.6, envMapIntensity: 1.5 });
  const neck = lerp(0.42, 1.0, k), mouth = lerp(0.95, 1.36, k), yN = lerp(1.95, 1.78, k), yM = lerp(2.5, 2.12, k);
  const rings: Ring[] = [{ y: 0.06, a: 0.7, b: 0.62 }, { y: 0, a: 1.05, b: 0.95 }, { y: 0.22, a: 1.42, b: 1.24 }, { y: 0.7, a: 1.56, b: 1.36 }, { y: 1.2, a: 1.32, b: 1.18 }, { y: lerp(1.62, 1.52, k), a: lerp(0.8, 1.14, k), b: lerp(0.74, 1.04, k) }, { y: yN, a: neck, b: neck * 0.94 }, { y: lerp(yN, yM, 0.55), a: lerp(neck, mouth, 0.55), b: lerp(neck, mouth, 0.52) }, { y: yM, a: mouth, b: mouth * 0.92 }];
  const fold = (p: V3, u: number, w: number, out = 0) => { const f = sm(0.45, 0.75, w), t = u * Math.PI * 2, r = 1 + f * lerp(0.13, 0.05, k) * Math.sin(t * 13 + 0.7 * Math.sin(t * 2)) + 0.018 * Math.sin(t * 5 + w * 7) + f * 0.03 * Math.sin(t * 5 + 1); p.x *= r + out; p.z *= r + out; p.y += sm(0.8, 1, w) * 0.07 * Math.sin(t * 13 + 2) + sm(0.8, 1, w) * 0.05 * Math.sin(t * 3); return p; };
  const skin = loft(rings, (p, u, w) => fold(p, u, w)), inside = loft(rings, (p, u, w) => fold(p, u, w, -0.045));
  add(g, sheet(skin, 260, 90, 0.7), velvet); add(g, sheet((u, w) => inside(u, 0.4 + 0.6 * w), 200, 50, 0.7, true), lining);
  const on = (u: number, w: number, h = 0.012) => { const e = 1e-3, p = skin(u, w), n = skin(u + e, w).sub(skin(u - e, w)).cross(skin(u, w + e).sub(skin(u, w - e))).normalize(); return p.addScaledVector(n, h); };
  add(g, rope(Array.from({ length: 160 }, (_, i) => on(i / 160, 0.995, 0)), 0.026, true, 480), gold);
  // embroidery: drawn flat on the front, laid on the cloth. x, y in units of the bag, the middle at u 0
  const lay = (x: number, y: number, h?: number) => on((x / 8.6 + 1) % 1, 0.385 + y * 0.215, h);
  const thread = (pts: [number, number][], r = 0.017, closed = true) => add(g, rope(pts.map(([x, y]) => lay(x * 0.86, y * 0.86 - 0.12)), r, closed, pts.length * 5), gold);
  const circle = (R: number, r?: number) => thread(Array.from({ length: 48 }, (_, i) => [Math.cos((i / 48) * 6.2832) * R, Math.sin((i / 48) * 6.2832) * R]), r);
  circle(0.72, 0.022); circle(0.63, 0.013);
  const star = (cx: number, cy: number, n: number, R: number, q: number, r: number, a0 = 0) => { const pts: [number, number][] = []; for (let i = 0; i < n * 2; i++) { const p = (j: number) => { const a = a0 + (j / (2 * n)) * 6.2832 + 1.5708, m = j % 2 ? q : R; return [cx + Math.cos(a) * m, cy + Math.sin(a) * m] as [number, number]; }, A = p(i), B = p(i + 1); for (let s = 0; s < 6; s++) pts.push([lerp(A[0], B[0], s / 6), lerp(A[1], B[1], s / 6)]); } thread(pts, r); };
  star(0, 0, 8, 0.58, 0.25, 0.02); star(0, 0, 8, 0.36, 0.17, 0.012, 0.39);
  add(g, new THREE.SphereGeometry(0.115, 32, 20), gem, lay(0, -0.12, 0.02)).scale.set(1, 1, 0.65); add(g, new THREE.TorusGeometry(0.125, 0.025, 12, 40), gold, lay(0, -0.12, 0.03));
  for (const s of [-1, 1]) { const c = s * 1.16; thread([...Array.from({ length: 20 }, (_, i) => { const a = 0.9 + (i / 19) * 4.5; return [c + s * -Math.cos(a) * 0.25, Math.sin(a) * 0.25] as [number, number]; }), ...Array.from({ length: 16 }, (_, i) => { const a = 5.2 - (i / 15) * 4.1; return [c + s * (-0.1 - Math.cos(a) * 0.19), Math.sin(a) * 0.19] as [number, number]; })], 0.017); star(s * 1.72, 0.18, 4, 0.16, 0.05, 0.013); star(s * 1.62, -0.42, 4, 0.12, 0.04, 0.012); star(s * 0.86, 0.72, 4, 0.11, 0.035, 0.011); }
  for (const [y, r] of [[-1.12, 0.02], [-1.36, 0.02]]) add(g, rope(Array.from({ length: 200 }, (_, i) => on(i / 200, 0.385 + y * 0.215)), r, true, 500), gold);
  add(g, rope(Array.from({ length: 240 }, (_, i) => on(i / 240, 0.385 + (-1.24 + 0.085 * Math.sin((i / 240) * 6.2832 * 24)) * 0.215)), 0.014, true, 1200), gold);
  // the cord round the neck: two strands twisted, its ends with tassels in front
  const twist = (curve: (t: number) => V3, r: number, turns: number, n: number, closed: boolean) => { for (const ph of [0, Math.PI]) { const pts: V3[] = []; for (let i = 0; i < n; i++) { const t = i / n, p = curve(t), d = curve(t + 0.002).sub(curve(t - 0.002)).normalize(), a = v(0, 1, 0).cross(d); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize(); const b = d.clone().cross(a); pts.push(p.addScaledVector(a, Math.cos(t * turns * 6.2832 + ph) * r).addScaledVector(b, Math.sin(t * turns * 6.2832 + ph) * r)); } add(g, rope(pts, r * 1.02, closed, n * 3), cord); } };
  const wN = 0.75, R = neck * 1.1 + 0.05; for (const dy of [0, 0.1]) twist((t) => v(Math.sin(t * 6.2832) * R, yN + dy - 0.05, Math.cos(t * 6.2832) * R * 0.95), 0.036, 34, 420, true); void wN;
  for (const s of [-1, 1]) {
    const z = R * 0.95 + 0.06, foot = v(s * lerp(0.62, 0.86, k), lerp(1.5, 1.32, k), lerp(1.06, 1.13, k)), c = new THREE.CatmullRomCurve3([v(s * 0.03, yN, z), v(s * 0.16, yN - 0.12, z + 0.16), v(s * lerp(0.4, 0.55, k), lerp(yN, foot.y, 0.45) - 0.03, lerp(z, foot.z, 0.7) + 0.06), foot]);
    twist((t) => c.getPoint(clamp(t)), 0.03, 11, 120, false);
    add(g, new THREE.SphereGeometry(0.085, 24, 16), gold, foot); add(g, lathe([[0.02, 0], [0.085, -0.03], [0.095, -0.1], [0.06, -0.14]]), gold, foot);
    for (let i = 0; i < 46; i++) { const a = i * 2.4, q = Math.sqrt(i / 46), dx = Math.cos(a) * q, dz = Math.sin(a) * q; add(g, rope([foot.clone().add(v(dx * 0.05, -0.12, dz * 0.05)), foot.clone().add(v(dx * 0.1, -0.3, dz * 0.08 + 0.02)), foot.clone().add(v(dx * 0.13, -0.5 - 0.02 * Math.sin(i * 7), dz * 0.09 + 0.03))], 0.013, false, 8), cord); }
  }
  add(g, new THREE.SphereGeometry(0.1, 24, 16), gold, v(0, yN - 0.02, R * 0.95 + 0.07));
  add(g, new THREE.CircleGeometry(neck * 0.92, 48), ember(0xb48aff, 2 * k), v(0, yN - 0.35, 0), [-Math.PI / 2, 0, 0]);
  return { g, light: [0xa070ff, v(0, yN + 0.02, 0), 7 * k] };
}

// ------------------------------------------------------------------ an iron-bound box. k: 0 shut, 1 lid thrown back
function box(k: number): { g: Group; light: [number, V3, number] } {
  const g = new THREE.Group(), wood = surface('Wood049', 0x42291a, { rough: 0.6, bump: 1.4, wear: 0.4, clear: 0.08 }), wood2 = surface('Wood049', 0x4d3120, { rough: 0.6, bump: 1.4, wear: 0.45, clear: 0.08 }), iron = surface('Metal053C', 0x4a505a, { metal: 0.9, rough: 0.56, bump: 1.1, wear: 0.4, env: 1.15, flat: 0.4 }), brass = surface('Metal035', 0xd9a441, { metal: 1, rough: 0.28, bump: 0.3, env: 1.25, flat: 0.6 }), black = new THREE.MeshStandardNodeMaterial({ color: 0x080504, roughness: 1 }), cloth = surface('Fabric026', 0x64191f, { rough: 0.85, bump: 0.6, sheen: 0.7, flat: 0.4 });
  const W = 3.1, D = 1.9, H = 1.34, T = 0.13, stud = lathe([[0.062, 0], [0.058, 0.022], [0.036, 0.046], [0, 0.054]], 20), nail = (o: Group, p: V3, r: [number, number, number], m = iron, s = 1) => { add(o, stud, m, p, r).scale.setScalar(s); };
  const rows = 3, rh = (H - 0.06) / rows;
  for (let i = 0; i < rows; i++) { const y = 0.05 + rh * (i + 0.5); for (const z of [1, -1]) add(g, shift(block(W, rh - 0.022, T, 0.028, 0.42)), i % 2 ? wood : wood2, v(0, y, z * (D / 2 - T / 2))); for (const x of [1, -1]) add(g, shift(block(T, rh - 0.022, D - 0.05, 0.028, 0.42)), i % 2 ? wood2 : wood, v(x * (W / 2 - T / 2), y, 0)); }
  add(g, block(W - 0.1, 0.1, D - 0.1, 0.03), wood, v(0, 0.07, 0)); add(g, block(W - 0.34, 0.04, D - 0.34, 0.01), cloth, v(0, H - 0.5, 0));
  for (const z of [1, -1]) add(g, block(W - 0.26, H - 0.2, 0.03, 0.01), cloth, v(0, H / 2 + 0.05, z * (D / 2 - T - 0.02))); for (const x of [1, -1]) add(g, block(0.03, H - 0.2, D - 0.26, 0.01), cloth, v(x * (W / 2 - T - 0.02), H / 2 + 0.05, 0));
  for (const z of [1, -1]) add(g, new THREE.BoxGeometry(W - 0.16, H - 0.1, 0.02), black, v(0, H / 2, z * (D / 2 - 0.09))); for (const x of [1, -1]) add(g, new THREE.BoxGeometry(0.02, H - 0.1, D - 0.16), black, v(x * (W / 2 - 0.09), H / 2, 0)); // nothing shines through between the boards
  // iron: bands down the front, corners, rails round foot and mouth
  const F = D / 2, bx = 0.92;
  for (const y of [0.13, H - 0.1]) { for (const z of [1, -1]) add(g, shift(block(W + 0.09, 0.17, 0.055, 0.018)), iron, v(0, y, z * (F + 0.018))); for (const x of [1, -1]) add(g, shift(block(0.055, 0.17, D + 0.09, 0.018)), iron, v(x * (W / 2 + 0.018), y, 0)); }
  for (const x of [-bx, bx]) { add(g, shift(block(0.27, H - 0.03, 0.05, 0.018)), iron, v(x, H / 2, F + 0.034)); for (const y of [0.13, 0.46, 0.86, H - 0.1]) nail(g, v(x, y, F + 0.055), [Math.PI / 2, 0, 0], y > 0.3 && y < 1 ? brass : iron); }
  for (const x of [-1, 1]) { add(g, shift(block(0.2, H, 0.06, 0.02)), iron, v(x * (W / 2 - 0.06), H / 2, F + 0.026)); add(g, shift(block(0.06, H, 0.24, 0.02)), iron, v(x * (W / 2 + 0.026), H / 2, F - 0.08)); for (const y of [0.13, 0.67, H - 0.1]) nail(g, v(x * (W / 2 - 0.06), y, F + 0.052), [Math.PI / 2, 0, 0]);
    // a handle at each side
    add(g, block(0.05, 0.22, 0.5, 0.02), iron, v(x * (W / 2 + 0.03), 0.8, -0.1)); add(g, rope([v(x * (W / 2 + 0.08), 0.8, -0.3), v(x * (W / 2 + 0.2), 0.66, -0.31), v(x * (W / 2 + 0.24), 0.52, -0.2), v(x * (W / 2 + 0.24), 0.52, 0), v(x * (W / 2 + 0.2), 0.66, 0.11), v(x * (W / 2 + 0.08), 0.8, 0.1)], 0.045), iron); }
  for (const x of [-0.45, 0, 0.45]) if (x) nail(g, v(x, 0.13, F + 0.044), [Math.PI / 2, 0, 0], iron, 0.8);
  // the lock
  const lock = (x: number, y: number) => new THREE.Vector2(x, y), sh = new THREE.Shape([lock(-0.27, 0.24), lock(0.27, 0.24), lock(0.29, -0.02), lock(0.17, -0.24), lock(0, -0.36), lock(-0.17, -0.24), lock(-0.29, -0.02)]), ex = (s: any, d: number) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 4, curveSegments: 24 });
  add(g, ex(sh, 0.05), brass, v(0, H - 0.36, F + 0.05)); add(g, new THREE.TorusGeometry(0.095, 0.02, 12, 36), brass, v(0, H - 0.36, F + 0.13)); add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.02, 24), black, v(0, H - 0.34, F + 0.124), [Math.PI / 2, 0, 0]); add(g, block(0.04, 0.13, 0.02, 0.004), black, v(0, H - 0.41, F + 0.124)); for (const [x, y] of [[-0.21, 0.17], [0.21, 0.17], [0, -0.28]]) nail(g, v(x, H - 0.36 + y, F + 0.122), [Math.PI / 2, 0, 0], brass, 0.5);
  // the lid: a flat barrel of boards, turning on its back edge
  const lid = new THREE.Group(); lid.position.set(0, H + 0.012, -F); lid.rotation.x = -THREE.MathUtils.degToRad(104) * k; g.add(lid);
  const rise = 0.52, R = (F * F + rise * rise) / (2 * rise), a0 = Math.asin(F / R), arc = (a: number, r: number, x: number) => v(x, Math.cos(a) * r - (R - rise), F + Math.sin(a) * r), boards = 5;
  for (let i = 0; i < boards; i++) { const A = lerp(-a0, a0, i / boards) + 0.007, B = lerp(-a0, a0, (i + 1) / boards) - 0.007, e = 0.022;
    const plank: Fn = (u, w) => { const t = ((u % 1) + 1) % 1, x = lerp(-W / 2, W / 2, w), q = t * 4, f = q % 1, i4 = Math.floor(q), rr = [R, R, R - T, R - T, R], aa = [A, B, B, A, A]; const soft = Math.min(f, 1 - f), r = lerp(rr[i4], rr[i4 + 1], f) - (i4 === 0 ? e * (1 - sm(0, 0.07, soft)) : 0); return arc(lerp(aa[i4], aa[i4 + 1], f), r, x); };
    add(lid, shift(sheet(plank, 80, 20, 0.42)), i % 2 ? wood : wood2); }
  for (const x of [-1, 1]) { const end = new THREE.Shape(); end.moveTo(-F, 0); for (let i = 0; i <= 30; i++) { const a = lerp(-a0, a0, i / 30); end.lineTo(Math.sin(a) * (R - 0.02), Math.cos(a) * (R - 0.02) - (R - rise)); } end.lineTo(F, 0); add(lid, ex(end, 0.06), wood, v(x * (W / 2 - 0.05) - 0.03, 0, F), [0, -Math.PI / 2, 0]).position.x += 0.06; }
  const hoop = (x: number, wide: number, lift = 0.03): Fn => (u, w) => arc(lerp(-a0 * 0.97, a0 * 0.97, w), R + lift - 0.012 * (1 - sm(0, 0.12, Math.min(u, 1 - u))), x + (u - 0.5) * wide);
  for (const [x, wd] of [[-bx, 0.27], [bx, 0.27], [-W / 2 + 0.06, 0.2], [W / 2 - 0.06, 0.2]]) { bothSides(lid, hoop(x, wd), 16, 50, 0.05, iron); for (const a of [-0.75, -0.3, 0.3, 0.75, 0.9]) { const p = arc(a * a0, R + 0.028, x); nail(lid, p, [a * a0, 0, 0], Math.abs(a) < 0.5 && wd > 0.25 ? brass : iron); }
    for (const e of [-1, 1]) add(lid, rope(Array.from({ length: 24 }, (_, i) => arc(lerp(-a0 * 0.97, a0 * 0.97, i / 23), R + 0.012, x + e * wd / 2)), 0.016), iron); }
  for (const z of [0, 2 * F]) add(lid, shift(block(W + 0.09, 0.13, 0.055, 0.018)), iron, v(0, 0.065, z + (z ? 0.018 : -0.018))); for (const x of [1, -1]) add(lid, block(0.055, 0.13, D + 0.09, 0.018), iron, v(x * (W / 2 + 0.018), 0.065, F));
  const hasp = new THREE.Group(); hasp.position.set(0, 0.1, 2 * F + 0.07); lid.add(hasp); add(hasp, block(0.24, 0.52, 0.05, 0.02), brass, v(0, -0.12, 0)); add(hasp, block(0.36, 0.1, 0.08, 0.03), brass, v(0, 0.1, 0)); nail(hasp, v(0, 0.02, 0.026), [Math.PI / 2, 0, 0], brass, 0.7);
  add(lid, sheet((u, w) => arc(lerp(-a0, a0, w), R - T - 0.02, lerp(-W / 2 + 0.1, W / 2 - 0.1, u)), 20, 20), cloth);
  add(g, new THREE.PlaneGeometry(W - 0.4, D - 0.4), ember(0xffb850, 1.6 * k), v(0, H - 0.46, 0), [-Math.PI / 2, 0, 0]);
  return { g, light: [0xffb050, v(0, H - 0.05, 0.1), 4.5 * k] };
}

// ------------------------------------------------------------------ three blank rune stones: grey slate, worn round, a groove cut along the rim
function stone(i: number): { g: Group; light: [number, V3, number] } {
  const g = new THREE.Group(), rock = surface('Rock030', [0x3a3836, 0x34353a, 0x3d3833][i], { rough: 0.6, bump: 0.75, wear: 0.4, env: 0.5, clear: 0.1, flat: 0.45 }), wob = (t: number) => 1 + 0.035 * Math.sin(t * 2 + i * 2.1) + 0.03 * Math.sin(t * 3 + i * 4) + 0.018 * Math.sin(t * 5 + i), n = [3.0, 2.6, 3.4][i];
  const prof = (w: number): [number, number] => { const s = clamp(w); // from the middle of the face outwards, over the edge, to the back
    if (s < 0.72) { const r = (s / 0.72) * 0.92, cut = Math.exp(-(((r - 0.79) / 0.03) ** 2)); return [r, 0.3 + 0.035 * (1 - r * r) - 0.05 * cut]; } const a = ((s - 0.72) / 0.28) * Math.PI; return [0.92 + 0.13 * Math.sin(a), 0.147 + 0.153 * Math.cos(a)]; };
  const chip = (x: number, y: number) => 0.012 * Math.sin(x * 9 + i) * Math.sin(y * 8 + i * 3) + 0.01 * Math.sin(x * 17 + y * 13);
  add(g, sheet((u, w) => { const t = u * 6.28318, [r, z] = prof(1 - w), c = Math.cos(t), s = Math.sin(t), k = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n) * wob(t); const x = c * k * r, y = s * k * r * 1.04; return v(x, y, z + chip(x, y)); }, 180, 130, 0.45), rock); const geo = (g.children[0] as InstanceType<typeof THREE.Mesh>).geometry, P = geo.attributes.position; for (let j = 0; j < P.count; j++) geo.attributes.uv.setXY(j, P.getX(j) * 0.4 + i * 0.37, P.getY(j) * 0.4 + P.getZ(j) * 0.4 + i * 0.21); // the scan lies flat on the face
  g.rotation.x = -Math.PI / 2 + 0.95; g.position.y = 0.62; const h = new THREE.Group(); h.add(g); return { g: h, light: [0xffffff, v(0, 0, 0), 0] };
}

// ------------------------------------------------------------------ the room, and the mean of many pictures
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(8, 8), antialias: false }); await renderer.init(); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const room = new THREE.Scene(); { const wall = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicNodeMaterial({ color: 0x1c140e, side: THREE.BackSide })); room.add(wall);
  const lamp = (x: number, y: number, z: number, w: number, h: number, c: number, k: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(c, k)); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  lamp(-9, 7, 6, 7, 6, 0xffcf90, 9); lamp(3, 11, 2, 9, 5, 0xffe8cc, 2.2); lamp(10, 3, 5, 3, 8, 0x86a8ff, 1.6); lamp(-2, 2, 12, 5, 3, 0xffc890, 1.1); lamp(0, -8, 3, 14, 10, 0x8a6a48, 0.5); }
const env = new THREE.PMREMGenerator(renderer as any).fromScene(room as any, 0.02).texture;

async function picture(make: { g: Group; light: [number, V3, number] }, W: number, H: number, cam: InstanceType<typeof THREE.PerspectiveCamera>, file: string, reach: number) {
  const scene = new THREE.Scene(); scene.environment = env; scene.add(make.g);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowNodeMaterial({ color: 0x2a1407, opacity: 0.8, transparent: true })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const lamp = (c: number, k: number, size: number) => { const l = new THREE.DirectionalLight(c, k); l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 30 }); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.target.position.set(0, reach * 0.3, 0); scene.add(l, l.target); return l; };
  const key = lamp(0xffd09a, 3.4, 2048), sky = lamp(0xc9c2d8, 1.9, 1024), rim = new THREE.DirectionalLight(0x9db8ff, 0.5); rim.position.set(6, 4, -5); scene.add(rim);
  const [hex, at, power] = make.light; if (power > 0) { const l = new THREE.PointLight(hex, power, 6, 1.6); l.position.copy(at); scene.add(l); }
  const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType }), sum = new Float32Array(W * H * 4), n = Number(N), half = THREE.DataUtils.fromHalfFloat; renderer.setClearColor(0x000000, 0);
  for (let s = 0; s < n; s++) {
    const r1 = (s + 0.5) / n, g1 = (s * 0.61803) % 1, g2 = (s * 0.75487) % 1, g3 = (s * 0.56984) % 1, a = g1 * 6.2832, q = Math.sqrt(r1);
    key.position.set(-8 + Math.cos(a) * q * 1.5, 11 + Math.sin(a) * q * 1.5, 7.5 + (g2 - 0.5) * 2.5);
    const b = g2 * 6.2832, e = Math.sqrt(g3) * 0.97; sky.position.set(Math.cos(b) * e * 14, Math.sqrt(1 - e * e) * 14 + 0.6, Math.sin(b) * e * 14 + 1); // the sky, the cosine already in the draw
    cam.setViewOffset(W, H, g2 - 0.5, g3 - 0.5, W, H); cam.updateProjectionMatrix();
    renderer.setRenderTarget(rt); renderer.render(scene, cam); const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint16Array, stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 8 / 256) * 128;
    for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) sum[y * W * 4 + x] += Math.min(6, half(px[y * stride + x])) / n;
  }
  const png = new PNG({ width: W, height: H }), c = [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, al = clamp(sum[o + 3]), edge = sm(0, 0.12, Math.min(x / W, 1 - x / W, y / H, 1 - y / H)); // the shadow is nothing at the border
    if (al > 0.002) aces(sum[o] / al, sum[o + 1] / al, sum[o + 2] / al, 1.15, c); else c.fill(0); for (let i = 0; i < 3; i++) png.data[o + i] = c[i]; png.data[o + 3] = Math.round(255 * al * (al > 0.985 ? 1 : edge)); }
  fs.writeFileSync(file, PNG.sync.write(png)); rt.dispose(); console.log(path.basename(file));
}
const webp = (from: string[], to: string, w: number, h: number) => execFileSync('python3', ['-I', '-c', `import sys
from PIL import Image
w,h=int(sys.argv[1]),int(sys.argv[2]);fs=sys.argv[4:]
for k,name in ((2,'@2x'),(1,'')):
    s=Image.new('RGBA',(w*k*len(fs),h*k))
    for i,f in enumerate(fs): s.paste(Image.open(f).resize((w*k,h*k),Image.LANCZOS),(w*k*i,0))
    s.save(sys.argv[3]+name+'.webp',quality=84,method=6)`, String(w), String(h), to, ...from]);

const BAGS = { leather, pouch, box } as const, SHUT_TO_OPEN = [0, 0.18, 0.45, 0.75, 1], W = 360, H = 330;
for (const [name, make] of Object.entries(BAGS)) {
  if (ONLY && ONLY !== name) continue;
  const files: string[] = [], want = FRAMES ? FRAMES.split(',').map(Number) : SHUT_TO_OPEN.map((_, i) => i);
  for (const i of want) {
    seed = 11; const m = make(name === 'leather' && i === 3 ? 0.9 : SHUT_TO_OPEN[i]); m.g.rotation.y = { leather: 0.3, pouch: 0, box: -0.36 }[name]!; m.g.scale.setScalar(name === 'leather' ? 0.9 : 1); // the satchel's flap stands highest at 0.7 and needs the room above
    const cam = new THREE.PerspectiveCamera(20, W / H, 1, 60); cam.position.set(0, 6.1, 13.6); cam.lookAt(0, 1.5, 0);
    const f = path.join(tmp, `${name}${i}.png`); await picture(m, W * 2, H * 2, cam, f, 3.6); files.push(f);
  }
  webp(files, path.join(OUT, `satchel-${name}`), W, H);
}
if (!ONLY || ONLY === 'stones') {
  const files: string[] = []; for (let i = 0; i < 3; i++) { const cam = new THREE.PerspectiveCamera(16, 1, 1, 40); cam.position.set(0, 7.2, 7.4); cam.lookAt(0, 0.62, 0); const f = path.join(tmp, `stone${i}.png`); await picture(stone(i), 208, 208, cam, f, 1.8); files.push(f); }
  webp(files, path.join(OUT, 'rune-stones'), 104, 104);
}
fs.rmSync(tmp, { recursive: true }); process.exit(0);
