// Trees and bushes: painted leaf cards round dark cores, on trunks with bark. One small picture (made here, no file) holds a
// spray of broad leaves, a fir bough and bark, so a whole tree is one shape, one material and one texture read a pixel.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, float, fract, mix, normalViewGeometry, normalWorldGeometry, positionLocal, positionWorld, step, texture, uv, vec3, vertexColor } from 'three/tsl';
import { mulberry32 } from '../../sim/rng';
import { GeoBuilder, mixRGB, scaleRGB, type RGB } from './geo';
import type { BiomeStyle } from './biomes';
import { nz, col, ss, type N } from './tsl';
import { placed } from '../instances';
import { blown } from './wind';
import { runNow } from '../../perf/scheduler';

const CELL = 256;
/** the picture's four squares: where each begins, 0..1 */
export const LEAF = { SPRAY: [0, 0], BOUGH: [0.5, 0], BARK: [0, 0.5], SOLID: [0.5, 0.5] } as const;
type Cell = readonly [number, number];

let cached: THREE.DataTexture | null = null;
/** rgb: how much lighter or darker than the tree's own colour (128 = as it is), a: distance into the leaf (128 = its edge) */
export function foliageTexture(): THREE.DataTexture { return cached ?? runNow(foliageJob()); }
/** the same in slices, before anything asks for it */
export function* foliageJob(): Generator<void, THREE.DataTexture> {
  if (cached) return cached;
  const S = CELL * 2, d = new Uint8Array(S * S * 4), rnd = mulberry32(77);
  for (let i = 0; i < S * S; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 90; }
  /** one leaf from its stalk (x, y in pixels of the square), over what is there already */
  const leaf = (cell: Cell, x: number, y: number, a: number, len: number, wid: number, tint: RGB, point = 1.4): void => {
    const ca = Math.cos(a), sa = Math.sin(a), cx = x + (ca * len) / 2, cy = y + (sa * len) / 2, R = len / 2 + 7;
    for (let py = Math.max(2, Math.floor(cy - R)); py < Math.min(CELL - 2, cy + R); py++) for (let px = Math.max(2, Math.floor(cx - R)); px < Math.min(CELL - 2, cx + R); px++) {
      const v = (py - y) * ca - (px - x) * sa; if (v > wid + 6 || v < -wid - 6) continue; // too far to the side, whatever its shape there
      const u = ((px - x) * ca + (py - y) * sa) / len; if (u * len < -6 || (u - 1) * len > 6) continue;
      const half = wid * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, u)) ** 0.8)), point);
      const over = u < 0 ? -u * len : u > 1 ? (u - 1) * len : 0, dist = half - Math.abs(v) - over; // pixels inside
      if (dist < -6) continue;
      const o = ((cell[1] * S + py) * S + cell[0] * S + px) * 4, al = Math.max(0, Math.min(255, 128 + dist * 20));
      if (dist > -0.5) { // its own shade: light toward the tip, a dark rib, one half darker than the other, a dark rim
        const k = (0.72 + 0.4 * u) * (Math.abs(v) < 1 ? 0.8 : v > 0 ? 1.08 : 0.92) * (dist < 1.2 ? 0.78 : 1);
        for (let c = 0; c < 3; c++) d[o + c] = Math.min(255, 128 * k * tint[c]);
      }
      d[o + 3] = Math.max(d[o + 3], al);
    }
  };
  const hue = (): RGB => { const v = 0.72 + rnd() * 0.6, w = (rnd() - 0.5) * 0.3; return [v * (1 + w), v, v * (1 - w * 0.6)]; };
  // a spray: leaves pointing outward, the outer ones first so that they lie underneath
  for (let ring = 0; ring < 5; ring++) for (let i = 0, n = 15 - ring * 2.4; i < n; i++) {
    const a = (i / n) * 6.283 + rnd() * 0.5 + ring, r = CELL * (0.29 - ring * 0.062) * (0.8 + rnd() * 0.35);
    leaf(LEAF.SPRAY, CELL / 2 + Math.cos(a) * r, CELL / 2 + Math.sin(a) * r, a + (rnd() - 0.5) * 1.1, CELL * (0.15 + rnd() * 0.05), CELL * 0.042, hue());
    if (i % 5 === 4) yield;
  }
  // a bough: trunk at the left, twigs swept toward the tip, needles as slim blades on both sides of each
  for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 10; i++) for (const side of [-1, 1]) {
    const f = i / 9, x = CELL * (0.03 + f * 0.83), reach = CELL * (0.4 * (1 - f) ** 0.75 + 0.09) * (layer ? 0.72 : 1) * (0.72 + rnd() * 0.42), a = side * (0.95 - f * 0.45) + (rnd() - 0.5) * 0.12;
    const k = (layer ? 1.12 : 0.8) * (0.9 + rnd() * 0.2);
    for (let j = 0; j < 7; j++) for (const s2 of [-1, 1]) {
      const q = j / 7, tx = x + Math.cos(a) * reach * q, ty = CELL / 2 + Math.sin(a) * reach * q;
      leaf(LEAF.BOUGH, tx, ty, a + s2 * 0.5, CELL * 0.1, CELL * 0.011, [k, k, k], 0.8);
    }
    leaf(LEAF.BOUGH, x, CELL / 2, a, reach * 1.08, CELL * 0.014, [k * 0.85, k * 0.8, k * 0.8], 0.6);
    yield;
  }
  leaf(LEAF.BOUGH, 2, CELL / 2, 0, CELL * 0.96, CELL * 0.02, [0.8, 0.75, 0.7], 0.5);
  // bark: long plates with dark gaps, the same on the left as on the right edge
  const ridge = (x: number, y: number): number => { let v = 0; for (const [n, s, p] of [[5, 2, 0.3], [9, 5, 1.7], [17, 9, 4.1]] as const) v += Math.abs(Math.sin(x * n * Math.PI + Math.sin(y * s * 6.283 + p) * 0.9 + p)) / n; return v * 3; };
  for (let y = 0; y < CELL; y++) { if (y % 32 === 31) yield; for (let x = 0; x < CELL; x++) {
    const o = ((CELL + y) * S + x) * 4, v = ridge(x / CELL, y / CELL), k = 0.45 + 0.62 * Math.min(1, v) + (rnd() - 0.5) * 0.12;
    d[o] = 128 * k; d[o + 1] = 128 * k; d[o + 2] = 126 * k; d[o + 3] = 255;
    const q = ((CELL + y) * S + CELL + x) * 4; d[q] = d[q + 1] = d[q + 2] = 128; d[q + 3] = 255; // the last square: plain
  } }
  if (cached) return cached; // somebody could not wait
  const t = (cached = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType));
  t.name = 'foliage'; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

/** Leaves keep their crown's roundness: they are lit by the way the crown faces, not the card. */
export function foliageMaterial(S: BiomeStyle, sway = 0.6, instanced = true, outline = true): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); // no gloss: against a low sun it turned every leaf cream
  m.userData.noEdge = true; // cards seen edge on: a lit edge would be the whole leaf
  const t: N = texture(foliageTexture(), uv()), n: N = normalWorldGeometry, P: N = positionWorld;
  let c: N = vertexColor().mul(t.rgb.mul(2));
  const green: N = c, snow: N = S.snow > 0 ? ss(0.35, 0.75, n.y.add(nz(P.xz.add(P.y.mul(0.7)), 4.5, 0.3).x.sub(0.5).mul(0.7))).mul(Math.min(1, S.snow * 1.1) * 0.8) : null;
  if (snow) c = mix(c, col(S.snowColor).mul(t.g.mul(0.7).add(0.6)), snow);
  m.colorNode = c;
  m.maskNode = t.a.greaterThan(0.44);
  m.normalNode = normalViewGeometry; // the same from behind
  // the sun comes through the leaves on the far side of the crown, warm and green, so that side is not dead; not through bark (lower half of the picture) or snow
  const e = S.sunElevation, sun = vec3(Math.cos(S.sunAzimuth) * Math.cos(e), Math.sin(e), Math.sin(S.sunAzimuth) * Math.cos(e)), leaf: N = step(uv().y, 0.5);
  (m as N).emissiveNode = (snow ? green.mul(snow.oneMinus()) : green).mul(col(S.sunColor)).mul(vec3(1.15, 1.05, 0.5)).mul(ss(-0.7, 0.3, dot(n, sun)).oneMinus().mul(leaf).mul(S.sunIntensity * (S.hour ? 0.026 : 0.055)));
  // and a low sun behind it draws the crown's outline: the tips only, so that dark firs stand off dark hills
  if (S.hour && outline) {
    const V: N = (cameraPosition as N).sub(P).normalize(), out: N = float(1).sub(dot(n, V).abs()).max(0), to: N = dot(V, vec3(Math.cos(S.sunAzimuth), 0, Math.sin(S.sunAzimuth))).mul(-0.6).add(0.5).clamp(0, 1), tip: N = leaf.mul(ss(0.45, 0.95, fract(uv().x.mul(2))));
    (m as N).emissiveNode = (m as N).emissiveNode.add(col(S.sunColor).mul(vec3(1.1, 0.8, 0.5)).mul(t.g).mul(out.mul(out).mul(to).mul(tip).mul(S.sunIntensity * 0.036)));
  }
  // boughs are painted from the trunk (left) to the tip
  const p: N = positionLocal, sw: N = attribute('aSway', 'float');
  m.positionNode = p.add(blown(p, sw, sway, leaf.mul(fract(uv().x.mul(2)).mul(0.8).add(0.2))));
  return instanced ? placed(m) : m;
}

const X = new THREE.Vector3(), Y = new THREE.Vector3();
/** a GeoBuilder whose corners also know their place in the picture */
export class LeafBuilder extends GeoBuilder {
  uv: number[] = [];
  /** what was added since the last call gets plain colour */
  solid(): void { while (this.uv.length < this.vertexCount * 2) this.uv.push(0.75, 0.75); }
  /** ... or bark, wrapped round the stem that starts at (x, z); the bark is as long as `tall` */
  bark(tall: number, x = 0, z = 0): void {
    for (let i = this.uv.length / 2; i < this.vertexCount; i++) {
      const a = Math.abs(Math.atan2(this.pos.a[i * 3 + 2] - z, this.pos.a[i * 3] - x)) / Math.PI;
      this.uv.push(0.02 + a * 0.46, 0.52 + 0.46 * Math.min(1, Math.max(0, this.pos.a[i * 3 + 1] / tall)));
    }
  }
  /** One card: from `from` along `u`, `v` to its side, bent by `fold` along the middle. `lit` gives the normal at a corner. */
  card(cell: Cell, from: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, up: THREE.Vector3, fold: number, lit: (p: THREE.Vector3) => THREE.Vector3, tone: (s: number, t: number) => RGB, /** two triangles instead of a folded four, for afar */ flat = false): void {
    const at = (s: number, t: number): THREE.Vector3 => new THREE.Vector3().copy(from).addScaledVector(u, s).addScaledVector(v, t - 0.5).addScaledVector(up, (0.25 - (t - 0.5) ** 2) * 4 * fold);
    const c: [number, number][] = [[0, 0], [1, 0], [1, 0.5], [0, 0.5], [0, 1], [1, 1]], pt = c.map(([s, t]) => at(s, t));
    for (const f of flat ? [[0, 1, 5], [0, 5, 4]] : [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4]]) {
      const [a, b, e] = f; this.solid();
      this.tri(pt[a], pt[b], pt[e], lit(pt[a]), lit(pt[b]), lit(pt[e]), [tone(...c[a]), tone(...c[b]), tone(...c[e])]);
      for (const i of f) this.uv.push(cell[0] + 0.004 + c[i][0] * 0.492, cell[1] + 0.004 + c[i][1] * 0.492);
    }
  }
  /** Leaves round a point: a dark ball so nothing shines through, and cards that stand off it at every angle. */
  puff(at: THREE.Vector3, r: number, cards: number, color: RGB, rnd: () => number, crown: THREE.Vector3, crownR: number, turned = color): void {
    const shade = (p: THREE.Vector3): number => { const q = Math.min(1, p.distanceTo(crown) / crownR), low = Math.min(1, Math.max(0, (crown.y - p.y) / crownR)); return (0.42 + 0.68 * q) * (1 - 0.45 * low) * (0.86 + 0.22 * Math.max(-1, Math.min(1, (p.y - at.y) / r))); };
    const lit = (p: THREE.Vector3): THREE.Vector3 => p.clone().sub(at).normalize().multiplyScalar(0.6).add(X.copy(p).sub(crown).normalize().multiplyScalar(0.55)).add(Y.set(0, 0.25, 0)).normalize();
    this.color = scaleRGB(color, 0.34 * (0.6 + 0.6 * shade(at)));
    this.matrix.makeScale(r * 0.66, r * 0.56, r * 0.66).setPosition(at); this.blob(1, 0, 0.2, rnd, 1, false); this.identity(); this.solid();
    for (let i = 0; i < cards; i++) {
      // evenly round the ball, none straight below
      const y = 1 - ((i + 0.5) / cards) * 1.6, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4 + rnd() * 0.7, out = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      const face = out.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.3)).normalize();
      const u = new THREE.Vector3(-out.z, 0.15, out.x).cross(face).normalize(), v = new THREE.Vector3().crossVectors(face, u), s = r * (1.15 + rnd() * 0.45), spin = rnd() * 6.283;
      const u2 = u.clone().multiplyScalar(Math.cos(spin)).addScaledVector(v, Math.sin(spin)), v2 = new THREE.Vector3().crossVectors(face, u2);
      const mid = at.clone().addScaledVector(out, r * (0.5 + rnd() * 0.42)), from = mid.clone().addScaledVector(u2, -s / 2), k = 0.82 + rnd() * 0.36, own = mixRGB(color, turned, rnd() * 0.55);
      this.card(LEAF.SPRAY, from, u2.multiplyScalar(s), v2.multiplyScalar(s), face, s * 0.12, lit, (a1, b1) => { const p = from.clone().addScaledVector(u2, a1).addScaledVector(v2, b1 - 0.5); return scaleRGB(own, k * shade(p)); });
    }
  }
  override build(): THREE.BufferGeometry { this.solid(); const g = super.build(); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); return g; }
}
