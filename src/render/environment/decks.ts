// The second storey in stone: viaducts where one road crosses above another. The sim's decks (MapData.over) are flat strips; this gives them flags, parapets, arches, buttresses and footings.
// A deck opens (you see through it) while foes are under it and none on it: `clear` per deck, 0 solid to 1 gone.
import * as THREE from 'three/webgpu';
import { Fn, Discard, If, abs, attribute, max, min, smoothstep, uniformArray, vec2 } from 'three/tsl';
import { CHASM_FLOOR, DECK_THICK, heightAt, type Deck, type MapData } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { Layout } from './layout';
import type { BiomeStyle } from './biomes';
import { bridgeStone } from './bridges';
import { GeoBuilder, hex, mixRGB, scaleRGB, type RGB } from './geo';
import type { N } from './tsl';

const MAX_DECKS = 8;

export interface DeckSpan { x: number; z: number; r: number; /** metres along the deck where the road below passes */ a: number; b: number; /** half length and half width of the opening in the paving */ hl: number; hw: number }
export interface Decks { geo: THREE.BufferGeometry | null; /** dark ground where stone stands on it: a strip with its own opacity */ foot: THREE.BufferGeometry | null; lanterns: THREE.Vector3[]; spans: DeckSpan[] }

/** a deck's middle line by metres along it */
function lineOf(d: Deck) {
  const n = d.pts.length / 3, cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(d.pts[i * 3] - d.pts[i * 3 - 3], d.pts[i * 3 + 1] - d.pts[i * 3 - 2]));
  const at = (t: number) => {
    let k = 0; while (k < n - 2 && cum[k + 1] < t) k++;
    const f = (t - cum[k]) / (cum[k + 1] - cum[k] || 1), P = d.pts, l = (o: number) => P[k * 3 + o] + (P[k * 3 + 3 + o] - P[k * 3 + o]) * f;
    const a = Math.max(0, k - 1) * 3, b = Math.min(n - 1, k + 2) * 3, dx = P[b] - P[a], dz = P[b + 1] - P[a + 1], q = Math.hypot(dx, dz) || 1;
    return { x: l(0), z: l(1), y: l(2), dx: dx / q, dz: dz / q };
  };
  return { at, len: cum[n - 1] };
}

export function* decksJob(map: MapData, L: Layout, S: BiomeStyle): Generator<void, Decks> {
  const out: Decks = { geo: null, foot: null, lanterns: [], spans: [] };
  if (!map.over) return out;
  const gb = new GeoBuilder(), rnd = mulberry32(map.seed * 13 + 5), { stone, stoneDark, trim, iron, glow } = bridgeStone(S);
  const sc = (c: RGB, v = 0.22) => scaleRGB(c, 1 - v / 2 + rnd() * v), ranges: [number, number, number][] = [];
  /** paving that may open: vertices from, to, and the deck they belong to; and the strips of the contact shadow */
  const paving: [number, number, number][] = [], footPos: number[] = [], footA: number[] = [];
  const M = new THREE.Matrix4(), R = new THREE.Matrix4(), E = new THREE.Euler();
  type At = ReturnType<ReturnType<typeof lineOf>['at']>;
  /** a box `s` metres to the side of the line at `o`, standing at height y, turned with the road */
  const put = (g: GeoBuilder, o: At, s: number, y: number, rx = 0, ry = 0, rz = 0) => {
    M.makeBasis(new THREE.Vector3(o.dz, 0, -o.dx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(o.dx, 0, o.dz));
    M.multiply(R.makeRotationFromEuler(E.set(rx, ry, rz, 'YXZ')));
    M.setPosition(o.x + o.dz * s, y, o.z - o.dx * s);
    g.setMatrix(M);
  };
  const lantern = (o: At, s: number, y: number) => {
    gb.color = iron; put(gb, o, s, y); gb.box(0.2, 0.05, 0.2, 0.02, 0, rnd);
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) { put(gb, { ...o, x: o.x + o.dx * cz * 0.16, z: o.z + o.dz * cz * 0.16 }, s + cx * 0.16, y + 0.28); gb.box(0.025, 0.26, 0.025, 0, 0, rnd); }
    put(gb, o, s, y + 0.58); gb.box(0.24, 0.05, 0.24, 0.02, 0, rnd, 0.6);
    gb.emissive = glow; gb.color = hex(0xffd080); put(gb, o, s, y + 0.28); gb.box(0.12, 0.2, 0.12, 0.02, 0, rnd); gb.emissive = [0, 0, 0];
    out.lanterns.push(new THREE.Vector3(o.x + o.dz * s, y + 0.3, o.z - o.dx * s));
  };

  for (let di = 0; di < map.over.decks.length; di++) {
    const d = map.over.decks[di], { at, len } = lineOf(d), v0 = gb.vertexCount;
    const W = d.half - 0.35, BW = d.half + 0.25;
    const ground = (o: At, s: number) => L.hAt(o.x + o.dz * s, o.z - o.dx * s);
    // where the lower road (its whole width) runs under the deck: the great arch stands there
    let a = len, b = 0;
    for (let t = 0; t <= len; t += 0.25) { const o = at(t); for (const s of [-W, 0, W]) if (L.roadDistAt(o.x + o.dz * s, o.z - o.dx * s) < 3.9 && o.y - ground(o, s) > 4) { a = Math.min(a, t); b = Math.max(b, t); } }
    const over = b > a, id = over ? out.spans.length : MAX_DECKS - 1;
    if (over) { const c = at((a + b) / 2); out.spans.push({ x: c.x, z: c.z, r: (b - a) / 2 + d.half, a, b, hl: (b - a) / 2 + 0.6, hw: W - 0.1 }); }
    // smaller arches in the long walls either side
    const arches: { a: number; b: number; great: boolean }[] = over ? [{ a, b, great: true }] : [];
    // over the gorge: tall piers, an arch from each to the next
    let ga = len, gb1 = 0;
    for (let t = 0; t <= len; t += 0.25) if (ground(at(t), 0) < CHASM_FLOOR + 11) { ga = Math.min(ga, t); gb1 = Math.max(gb1, t); }
    if (gb1 > ga) { ga = Math.max(1.5, ga - 1); gb1 = Math.min(len - 1.5, gb1 + 1); const n = Math.max(1, Math.round((gb1 - ga) / 11)), step = (gb1 - ga) / n; for (let i = 0; i < n; i++) arches.push({ a: ga + i * step + (i ? 1.35 : 1.6), b: ga + (i + 1) * step - (i < n - 1 ? 1.35 : 1.6), great: true }); }
    if (over) for (const dir of [-1, 1]) for (let e = dir < 0 ? a - 2.4 : b + 2.4; dir < 0 ? e - 4.6 > 1.5 : e + 4.6 < len - 1.5; e += dir * (map.gates ? 5.8 : 6.6)) {
      const m = at(e + dir * 2.3), h = m.y - Math.max(ground(m, W), ground(m, -W));
      if (h < (map.gates ? 3.4 : 5.4)) break; // the rampart over a road that is used stands on slim piers: the crowd is seen through it
      if (arches.some((q) => q !== arches[0] && q.great && q.a < Math.max(e, e + dir * 4.6) + 1 && q.b > Math.min(e, e + dir * 4.6) - 1)) continue; // it would cut through a pier of the gorge
      arches.push(dir < 0 ? { a: e - 4.6, b: e, great: false } : { a: e, b: e + 4.6, great: false });
    }
    const vault = (t: number): number => { // underside of the stone at t; far below where it is solid
      for (const q of arches) if (t > q.a && t < q.b) {
        const half = (q.b - q.a) / 2, u = Math.abs(t - (q.a + q.b) / 2) / half, crown = at(t).y - DECK_THICK - (q.great ? 0 : 0.7);
        return crown - (q.great ? Math.min(6.5, half) : half * 1.2) * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(u, q.great ? 2.8 : 2))));
      }
      return -99;
    };

    /** the lowest ground under a block: `s0`..`s1` to the side, half a length `l` along */
    const low = (t: number, s0: number, s1: number, l: number): number => { let g = 1e9; for (const q of [-l, 0, l]) { const o = at(t + q); for (const s of [s0, (s0 + s1) / 2, s1]) g = Math.min(g, ground(o, s)); } return g; };
    /** stone goes dark towards the ground it stands on */
    const damp = (y: number, g: number) => 0.5 + 0.5 * Math.min(1, Math.max(0, (y - g) / 2.2));
    // flags, over a dark bed
    const bed = gb.vertexCount;
    for (let t = 0, row = 0; t < len; row++) {
      if (row % 4 === 3) yield;
      const rl = Math.min(len - t, 0.85 + rnd() * 0.75), o = at(t + rl / 2), pitch = -Math.atan2(at(t + rl).y - at(t).y, rl || 1);
      gb.color = sc(stoneDark); put(gb, o, 0, o.y - DECK_THICK / 2 - 0.08, pitch); gb.box(BW, DECK_THICK / 2 - 0.04, rl / 2 + 0.06, 0.05, 0.02, rnd);
      for (let s = -W + rnd() * 0.5 - (row % 2) * 0.35; s < W - 0.2;) {
        const s0 = Math.max(-W, s), wd = Math.min(W - s0, 0.65 + rnd() * 1.3), odd = rnd();
        const tone = odd < 0.08 ? mixRGB(stoneDark, stone, 0.3) : odd > 0.93 ? mixRGB(trim, stone, 0.3) : mixRGB(stone, trim, rnd() * 0.6);
        gb.color = sc(scaleRGB(tone, 0.35), 0.42); // trodden dark like the road, between pale parapets: foes stand out on it
        put(gb, o, s0 + wd / 2, o.y - 0.03 + (rnd() - 0.5) * 0.05, pitch + (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.04);
        gb.box(wd / 2 - 0.04, 0.07, rl / 2 - 0.04, 0.04, 0.015, rnd);
        s = s0 + wd;
      }
      t += rl;
    }
    paving.push([bed, gb.vertexCount, id]);
    // walls: courses of stone from the vault, or from the ground, up to the deck. Two faces and a dark core, not solid
    for (let t = 0.5; t < len; t += 1) {
      const o = at(t), top = o.y - DECK_THICK - 0.05, v = vault(t);
      for (const side of [-1, 1]) {
        const g = low(t, side * (BW - 1.2), side * (BW + 0.1), 0.65), foot = Math.max(v, g - 0.9);
        let y = foot, course = 0;
        while (y < top - 0.05) {
          const h = Math.min(top - y, (0.6 + rnd() * 0.3) * (top - y > 4.5 ? 2.3 : 1)); // great blocks at the foot of a high wall
          gb.color = sc(scaleRGB(mixRGB(stone, stoneDark, 0.15 + rnd() * 0.5 + (y < foot + 1 ? 0.2 : 0)), damp(y + h / 2, ground(o, side * BW))), 0.32);
          put(gb, { ...o, x: o.x + o.dx * ((course % 2) * 0.3 - 0.15), z: o.z + o.dz * ((course % 2) * 0.3 - 0.15) }, side * (BW - 0.55), y + h / 2);
          gb.box(0.55, h / 2 - 0.02, 0.5 + rnd() * 0.1, 0.06, 0.03, rnd);
          y += h; course++;
        }
      }
      if (v < -50 || v < top - 0.3) { // the inside of a pier and of the haunches
        const foot = Math.max(v, low(t, -BW, BW, 0.6) - 0.9);
        if (top - foot > 0.1) { const q = gb.vertexCount; gb.color = sc(stoneDark, 0.1); put(gb, o, 0, (top + foot) / 2); gb.box(BW - 1, (top - foot) / 2, 0.52, 0, 0, rnd); if (over && t > a - 0.6 && t < b + 0.6) paving.push([q, gb.vertexCount, id]); }
      }
      if (Math.floor(t) % 6 === 5) yield;
    }
    // rings of cut stones round each arch, a keystone on the great one
    for (const q of arches) {
      const n = Math.max(9, Math.round((q.b - q.a) * 1.7));
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n, t = (q.a + q.b) / 2 - Math.cos(f * Math.PI) * (q.b - q.a) / 2, o = at(t), y = vault(t);
        if (y < ground(o, 0) - 1) continue;
        const e = 0.05, ang = Math.atan2(vault(Math.min(q.b - 0.01, t + e)) - vault(Math.max(q.a + 0.01, t - e)), 2 * e), key = q.great && Math.abs(f - 0.5) < 0.5 / n + 0.001;
        for (const side of [-1, 1]) { gb.color = sc(i % 2 ? trim : mixRGB(trim, stone, 0.5), 0.15); put(gb, o, side * (BW - 0.4), y + 0.3, -ang); gb.box(key ? 0.75 : 0.62, key ? 0.7 : 0.45, ((q.b - q.a) / n) * 0.62, 0.07, 0.02, rnd); }
      }
      yield;
    }
    // buttresses either side of the great arch
    if (over) for (const t of [a - 1.2, b + 1.2]) { if (t < 1 || t > len - 1) continue; const o = at(t); for (const side of [-1, 1]) {
      const g = low(t, side * (BW - 0.3), side * (BW + 1.6), 1.1), foot = g - 0.7, top = o.y - 0.9, mean = ground(o, side * (BW + 0.6));
      // a footing wider than the pier, let into the slope
      const n = Math.max(1, Math.round((mean + 0.35 - foot) / 0.75)), hh = (mean + 0.35 - foot) / n;
      for (const [y0, y1, grow] of [...Array.from({ length: n }, (_, k) => [foot + k * hh, foot + (k + 1) * hh - 0.03, 0.42 - 0.06 * (k % 2)]), [mean + 0.35, mean + 0.85, 0.2]]) { gb.color = sc(scaleRGB(mixRGB(trim, stoneDark, 0.55), damp((y0 + y1) / 2, mean)), 0.15); put(gb, o, side * (BW + 0.45), (y0 + y1) / 2); gb.box(0.75 + grow, (y1 - y0) / 2, 0.85 + grow, 0.08, 0.03, rnd); }
      for (let y = mean + 0.8, k = 0; y < top; k++) { const h = Math.min(top - y, 0.9 + rnd() * 0.3), w = 0.75 - 0.4 * ((y - mean) / (top - mean || 1)); gb.color = sc(scaleRGB(mixRGB(trim, stoneDark, 0.2 + rnd() * 0.4), damp(y + h / 2, mean))); put(gb, o, side * (BW + w * 0.6), y + h / 2); gb.box(w, h / 2 - 0.02, 0.85, 0.08, 0.03, rnd); y += h; }
    } }
    // parapets, posts and lanterns
    for (const side of [-1, 1]) {
      const s = side * (W + 0.32), gap = 3 + rnd() * (len - 6);
      for (let t = 0.3; t < len - 0.3; t += 1.1) {
        const o = at(t + 0.55), fallen = Math.abs(t + 0.55 - gap) < 0.8, h = fallen ? 0.3 + rnd() * 0.2 : 0.8;
        gb.color = sc(mixRGB(stone, stoneDark, 0.2 + rnd() * 0.25)); put(gb, o, s, o.y + h / 2 - 0.05); gb.box(0.28, h / 2, 0.54, 0.05, 0.02, rnd);
        if (!fallen) { gb.color = sc(trim, 0.12); put(gb, o, s, o.y + 0.82); gb.box(0.37, 0.08, 0.57, 0.04, 0.01, rnd); }
      }
      for (const t of over ? [0.6, a - 1.2, b + 1.2, len - 0.6] : [0.6, ...arches.map((q) => q.a - 0.9), len - 0.6]) {
        if (t < 0.5 || t > len - 0.5) continue;
        const o = at(t), end = t < 1 || t > len - 1;
        gb.color = sc(trim, 0.1); put(gb, o, s, o.y + 0.75); gb.box(0.42, 0.8, 0.42, 0.06, 0, rnd); put(gb, o, s, o.y + 1.6); gb.box(0.5, 0.1, 0.5, 0.05, 0, rnd);
        if (end) lantern(o, s, o.y + 1.72); else { put(gb, o, s, o.y + 1.85); gb.box(0.2, 0.18, 0.2, 0.05, 0, rnd, 0.4); }
      }
      yield;
    }
    // the shadow that lies round the foot of every wall: darkest at the stone, nothing 2.4 m away
    const strip = (line: [At, number, number][]) => { // [point of the line, side of the stone's face, which way is out], out sideways
      const rows = [0, 0.35, 0.9, 1.6, 2.4], tone = [0.72, 0.56, 0.3, 0.1, 0];
      for (let k = 0; k + 1 < line.length; k++) for (let q = 0; q + 1 < rows.length; q++) {
        const v = (n: number, r: number) => { const [o, s0, dir] = line[n], s = s0 + dir * rows[r], x = o.x + o.dz * s, z = o.z - o.dx * s, e = Math.min(n, line.length - 1 - n); footPos.push(x, L.hAt(x, z) + 0.07, z); footA.push(tone[r] * Math.min(1, e / 2)); };
        v(k, q); v(k, q + 1); v(k + 1, q); v(k + 1, q); v(k, q + 1); v(k + 1, q + 1);
      }
    };
    for (const side of [-1, 1]) {
      let line: [At, number, number][] = [];
      const close = () => { if (line.length > 4) strip(line); line = []; };
      for (let t = 0; t <= len; t += 0.7) { const o = at(t), g = ground(o, side * BW); if (vault(t) < g + 0.3 && o.y - g > 1 && g > CHASM_FLOOR + 11) line.push([o, side * (BW - 0.15), side]); else close(); }
      close();
    }
    // round the three open sides of each footing
    if (over) for (const t of [a - 1.2, b + 1.2]) if (t > 1 && t < len - 1) for (const side of [-1, 1]) {
      const o = at(t), mid = { ...o, x: o.x + o.dz * side * (BW + 0.45), z: o.z - o.dx * side * (BW + 0.45) }, line: [At, number, number][] = [];
      // the line turns round the block: each point looks out along its own direction
      for (let q = 0; q <= 16; q++) { const f = -Math.PI * 0.62 + (q / 16) * Math.PI * 1.24, c = Math.cos(f), s = Math.sin(f), r = 1.05 / Math.max(Math.abs(c), Math.abs(s)), X = o.dz * side * c + o.dx * s, Z = -o.dx * side * c + o.dz * s; line.push([{ ...mid, dz: X, dx: -Z }, r, 1]); }
      strip(line);
    }
    // and inside the great arch, along the faces the road runs between
    if (over) for (const [t, out] of [[a, 1], [b, -1]]) {
      const o = at(t), turned = { ...o, dx: o.dz, dz: -o.dx }, line: [At, number, number][] = [];
      for (let s = -BW - 1; s <= BW + 1; s += 0.7) line.push([{ ...turned, x: o.x + o.dz * s, z: o.z - o.dx * s }, 0, -out]);
      strip(line);
    }
    ranges.push([v0, gb.vertexCount, id]);
  }

  if (!gb.vertexCount) return out;
  gb.identity(); yield;
  const geo = gb.build(), id = new Float32Array(geo.getAttribute('position').count);
  for (const [p, q, i] of ranges) id.fill(i, p, q);
  geo.setAttribute('aDeck', new THREE.BufferAttribute(id, 1));
  // the paving over the lower road knows where it lies in its opening: metres along and across from the middle
  const P = geo.getAttribute('position'), cut = new Float32Array(P.count * 2).fill(99);
  for (const [p, q, i] of paving) {
    const sp = out.spans[i]; if (!sp) continue;
    const d = map.over.decks.map(lineOf).find((o) => { const c = o.at((sp.a + sp.b) / 2); return Math.hypot(c.x - sp.x, c.z - sp.z) < 0.01; })!;
    const c = d.at((sp.a + sp.b) / 2);
    for (let v = p; v < q; v++) { const x = P.getX(v) - c.x, z = P.getZ(v) - c.z; cut[v * 2] = x * c.dx + z * c.dz; cut[v * 2 + 1] = x * c.dz - z * c.dx; }
  }
  geo.setAttribute('aCut', new THREE.BufferAttribute(cut, 2));
  if (footA.length) { out.foot = new THREE.BufferGeometry(); out.foot.setAttribute('position', new THREE.Float32BufferAttribute(footPos, 3)); out.foot.setAttribute('aShade', new THREE.Float32BufferAttribute(footA, 1)); }
  out.geo = geo;
  return out;
}

/** opens the paving where the road below passes: a clean hole with a pale stone edge that grows from the middle. Parapets, walls and arch stay */
export function applyDeckFade(m: THREE.MeshStandardNodeMaterial, spans: readonly DeckSpan[]): (deck: number, clear: number) => void {
  const clear: N = uniformArray(new Array(MAX_DECKS).fill(0), 'float'), half: N = uniformArray(Array.from({ length: MAX_DECKS }, (_, i) => new THREE.Vector2(spans[i]?.hl ?? 1, spans[i]?.hw ?? 1)), 'vec2');
  const base: N = m.colorNode, i: N = attribute('aDeck', 'float').add(0.5).toInt(), at: N = attribute('aCut', 'vec2');
  m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; // the cut shows the thickness of the stone
  /** how far open, and metres outside the hole */
  const hole = (): [N, N] => {
    const open: N = clear.element(i).toVar(), h: N = half.element(i), box: N = h.mul(open.clamp(0, 1)).toVar(), round: N = min(box.x, box.y).mul(0.6).toVar();
    const q: N = abs(at).sub(box).add(round);
    return [open, max(q, vec2(0)).length().add(min(max(q.x, q.y), 0)).sub(round).toVar()];
  };
  (m as N).maskShadowNode = Fn(() => { const [open, d] = hole(); return open.greaterThan(0.01).and(d.lessThan(0)).not(); })(); // light falls through it (shadowcut.ts)
  m.colorNode = Fn(() => {
    const [open, d] = hole();
    If(open.greaterThan(0.01).and(d.lessThan(0)), () => { Discard(); });
    const lip: N = smoothstep(0.24, 0.32, d).oneMinus().mul(smoothstep(0.01, 0.1, open));
    return base.rgb.mul(lip.mul(1.9).add(1));
  })();
  return (deck, v) => { clear.array[deck] = v; };
}

/** the ground round the foot of a wall */
export function footMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  m.opacityNode = attribute('aShade', 'float');
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  return m;
}
