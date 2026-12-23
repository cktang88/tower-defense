// The great stone of the Boulder Cradle: one shape for the one waiting in the cradle and the one rolling down the road.
import * as THREE from 'three/webgpu';

const wave = (x: number, y: number, z: number) => Math.sin(x * 2.1 + 1.3) * Math.sin(y * 2.7 + 0.4) * Math.sin(z * 2.3 + 2.1);
/**
 * A stone of radius 1: round enough to roll, hewn into flat faces, chipped here and there. Colours are shades of grey to
 * multiply with, darker in the chips and seams.
 */
export function stoneGeo(detail = 5): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position') as THREE.BufferAttribute, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
  // the mason's flats: directions spread evenly, each cut a little deeper or shallower
  const cuts: { d: THREE.Vector3; at: number }[] = [];
  for (let k = 0; k < 34; k++) { const y = 1 - (2 * k + 1) / 34, r = Math.sqrt(1 - y * y), a = k * 2.39996; cuts.push({ d: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), at: 0.955 + 0.03 * Math.sin(k * 5.3) }); }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1.03, second = 1.03;
    for (const c of cuts) { const q = v.dot(c.d); if (q > 0.2) { const e = c.at / q; if (e < r) { second = r; r = e; } else if (e < second) second = e; } }
    const seam = Math.max(0, 1 - (second - r) * 22), chip = Math.max(0, wave(v.x * 2.2, v.y * 2.2, v.z * 2.2) - 0.35) * 0.16;
    r -= chip + seam * 0.006;
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
    const s = 0.86 + 0.16 * wave(v.x * 3.1 + 2, v.y * 3.7, v.z * 3.3) - chip * 3.2 + seam * 0.16;
    col[i * 3] = s; col[i * 3 + 1] = s * 0.985; col[i * 3 + 2] = s * 0.95;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** directions spread over a sphere, none of them quite where it should be */
const spread = (n: number, seed: number, off: number) => Array.from({ length: n }, (_, k) => {
  const y = 1 - (2 * k + 1) / n, r = Math.sqrt(1 - y * y), a = k * 2.39996;
  return new THREE.Vector3(Math.cos(a) * r + (hash(k + seed) - 0.5) * off, y + (hash(k + seed + 50) - 0.5) * off, Math.sin(a) * r + (hash(k + seed + 90) - 0.5) * off).normalize();
});
let ready: THREE.BufferGeometry | null = null;
/** made ahead in a slice of its own; the next rockGeo() is it */
export function rockAhead(): void { ready = rockGeo(); }
let ball: THREE.BufferGeometry | null = null;
/** half of that work, to be done first */
export function ballAhead(): void { ball = new THREE.IcosahedronGeometry(1, 26); }
/**
 * The same stone once it rolls and is looked at for its own sake: broken off in great flakes, lumps missing from its outline, split by deep cracks.
 * `color`: shades to multiply with, pale on the broken ridges and nearly black down in the cracks. `aCrack`: how far a point is from the nearest crack
 * (0 in it), so that the material can fill it with whatever its element is, as narrow or as wide as it likes.
 */
export function rockGeo(detail = 26): THREE.BufferGeometry {
  if (ready) { const g = ready; ready = null; return g; }
  const src = ball && detail === 26 ? ball : new THREE.IcosahedronGeometry(1, detail), from = src.getAttribute('position'), at = new Map<number, number>(), index: number[] = [], pts: THREE.Vector3[] = [];
  for (let i = 0; i < from.count; i++) { // one point for all triangles that meet in it, or every one would be its own flat face
    const v = new THREE.Vector3().fromBufferAttribute(from, i).normalize(), key = (Math.round(v.x * 4000) + 4096) * 67108864 + (Math.round(v.y * 4000) + 4096) * 8192 + Math.round(v.z * 4000) + 4096;
    let k = at.get(key); if (k === undefined) { at.set(key, k = pts.length); pts.push(v); } index.push(k);
  }
  src.dispose(); ball = null;
  const flakes = spread(26, 3, 0.7).map((d, k) => ({ d, at: 0.8 + 0.17 * hash(k + 7) })), cells = spread(15, 40, 0.8), n = pts.length, rad = new Float32Array(n), crack = new Float32Array(n), wob = new THREE.Vector3();
  const rough = (v: THREE.Vector3, f: number) => Math.sin(v.x * f + 1.7 * Math.sin(v.y * f * 0.8 + 2)) * Math.sin(v.y * f * 1.1 + 1.3 * Math.sin(v.z * f * 0.9)) * Math.sin(v.z * f * 0.95 + 1.9 * Math.sin(v.x * f * 0.7 + 1));
  for (let i = 0; i < n; i++) {
    const v = pts[i]; let r = 1.06;
    for (const c of flakes) { const q = v.dot(c.d); if (q > 0.2) r = Math.min(r, c.at / q); }
    wob.set(v.x + 0.13 * rough(v, 5.3), v.y + 0.13 * rough(v, 6.1), v.z + 0.13 * rough(v, 4.7)).normalize();
    let a = 9, b = 9; for (const c of cells) { const d = wob.distanceTo(c); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    crack[i] = b - a;
    rad[i] = r - 0.07 * Math.max(0, rough(v, 3.1) - 0.25) + 0.016 * rough(v, 11) + 0.01 * rough(v, 23) - 0.075 * (1 - smooth(0, 0.09, b - a));
  }
  // what stands out against its neighbours is a broken ridge and pale, what lies deeper is a hollow and dark
  const near = new Float32Array(n), of = new Float32Array(n);
  for (let k = 0; k < index.length; k += 3) for (let e = 0; e < 3; e++) { const a = index[k + e], b = index[k + (e + 1) % 3]; near[a] += rad[b]; of[a]++; }
  let mean = near.map((s, i) => s / of[i]);
  for (let pass = 0; pass < 3; pass++) { near.fill(0); for (let k = 0; k < index.length; k += 3) for (let e = 0; e < 3; e++) near[index[k + e]] += mean[index[k + (e + 1) % 3]]; mean = near.map((s, i) => s / of[i]); }
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = pts[i], out = rad[i] - mean[i], s = Math.max(0.12, (0.78 + 0.16 * rough(v, 4.1) + Math.max(0, out) * 34 + Math.min(0, out) * 16) * (0.25 + 0.75 * smooth(0.01, 0.1, crack[i])));
    pos.set([v.x * rad[i], v.y * rad[i], v.z * rad[i]], i * 3); col.set([s, s * 0.97, s * 0.92], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aCrack', new THREE.BufferAttribute(crack, 1));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** what grows on it or goes round it, in the stone's own measure: `spikes` of ice standing off the crust, or `chips` of rock held in the air */
export function crownGeo(kind: 'spikes' | 'chips'): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], one = new THREE.Vector3(1, 1, 1), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const put = (g: THREE.BufferGeometry) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); pos.push(...f.getAttribute('position').array); nor.push(...f.getAttribute('normal').array); };
  if (kind === 'spikes') spread(24, 11, 0.5).forEach((d, k) => { for (let j = 0; j < 3; j++) { // clusters: one long, two short, each leaning its own way
    const h = (j ? 0.24 : 0.5) * (0.7 + 0.7 * hash(k * 3 + j)), lean = d.clone().add(new THREE.Vector3(hash(k + j * 9) - 0.5, hash(k + j * 9 + 4) - 0.5, hash(k + j * 9 + 8) - 0.5).multiplyScalar(j ? 0.9 : 0.35)).normalize(), c = new THREE.ConeGeometry(0.05 + h * 0.16, h, 5, 1); c.translate(0, h / 2, 0);
    put(c.applyMatrix4(m.compose(d.clone().multiplyScalar(0.84), q.setFromUnitVectors(Y, lean), one)));
  } });
  else for (let k = 0; k < 13; k++) { const a = k * 2.4, r = 1.3 + 0.35 * hash(k + 60), s = 0.09 + 0.14 * hash(k + 70), c = new THREE.DodecahedronGeometry(s, 0); put(c.applyMatrix4(m.compose(new THREE.Vector3(Math.cos(a) * r, (hash(k + 80) - 0.5) * 0.9, Math.sin(a) * r), q.setFromAxisAngle(new THREE.Vector3(hash(k), hash(k + 1), hash(k + 2)).normalize(), k), new THREE.Vector3(1, 0.7, 1.35)))); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
