// Stone arch bridges over the gorge: flagstone deck, parapets with a few broken gaps, voussoir arches,
// tall tapered piers dropping into the abyss, lantern posts. All blocks merged into one mesh.
import * as THREE from 'three/webgpu';
import { CHASM_FLOOR } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import { runNow } from '../../perf/scheduler';
import type { Layout, BridgeSpan } from './layout';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, mixRGB, scaleRGB, type RGB } from './geo';

/** the dressed stone of each land, for everything built over the roads */
export const bridgeStone = (S: BiomeStyle) => ({
  stone: hex(S.id === 'inferno' ? 0xbe8f6f : S.id === 'frost' ? 0x8a8c94 : 0x948a78),
  stoneDark: hex(S.id === 'inferno' ? 0x7b5b46 : S.id === 'frost' ? 0x50545e : 0x5a5246),
  trim: hex(S.id === 'inferno' ? 0xc1926a : S.id === 'frost' ? 0xa0a4ac : 0xaa9e88),
  iron: hex(0x2b2b30), glow: scaleRGB(hex(S.torch), 1.6),
});

export interface LanternSpot { pos: THREE.Vector3 }

export interface Bridges { geo: THREE.BufferGeometry; lanterns: THREE.Vector3[] }
export function buildBridgesGeometry(L: Layout, S: BiomeStyle, seed: number): Bridges { return runNow(bridgesJob(L, S, seed)); }

export function* bridgesJob(L: Layout, S: BiomeStyle, seed: number): Generator<void, Bridges> {
  const gb = new GeoBuilder();
  const lanterns: THREE.Vector3[] = [];
  const rnd = mulberry32(seed * 7 + 3);
  const { stone, stoneDark, trim, iron, glow } = bridgeStone(S);
  const sc = (base: RGB, v = 0.22) => scaleRGB(base, 1 - v / 2 + rnd() * v);

  const ranges: [number, number][] = [];
  for (const br of L.bridges) {
    const vStart = gb.vertexCount;
    const ux = br.dz, uz = -br.dx; // across
    const W = br.halfWidth;
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(br.dx, 0, br.dz));
    const M = new THREE.Matrix4();
    const place = (t: number, s: number, y: number, rx = 0, ry = 0, rz = 0) => {
      const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
      M.copy(basis).multiply(r);
      M.setPosition(br.x + br.dx * t + ux * s, y, br.z + br.dz * t + uz * s);
      gb.setMatrix(M);
    };
    const t0 = br.t0, t1 = br.t1, len = t1 - t0;
    const tm = (t0 + t1) / 2;
    const groundAt = (t: number, s: number) => L.hAt(br.x + br.dx * t + ux * s, br.z + br.dz * t + uz * s);

    // pier positions
    const pierT = [tm - len * 0.2, tm + len * 0.2];
    const pierHalf = 1.3;
    // arch spans: [a, b]
    const spans: [number, number][] = [[t0 + 1.0, pierT[0] - pierHalf], [pierT[0] + pierHalf, pierT[1] - pierHalf], [pierT[1] + pierHalf, t1 - 1.0]];
    const archY = (t: number): number => {
      for (const [a, b] of spans) {
        if (t >= a && t <= b) {
          const half = (b - a) / 2, mid = (a + b) / 2;
          const crown = br.deckY(mid) - 1.25;
          const rise = Math.min(half * 1.25, 9);
          const u = (t - mid) / half;
          // pointed (gothic) arch: two circle arcs meeting at the crown
          const k = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 1.6)));
          return crown - rise + rise * k;
        }
      }
      return br.deckY(t) - 0.6; // over piers/abutments: solid
    };

    // ---- deck slab + flagstones
    const BW = W + 0.75;
    // rows of varying length, each split into flagstones of varying width (ragged, never a grid);
    // every stone gets its own tone (hash-like jitter between stone / trim / dark, occasional odd stone)
    for (let t = t0, row = 0; t < t1; row++) {
      if (row % 3 === 2) yield;
      const rl = Math.min(t1 - t, 0.85 + rnd() * 0.75);
      const tc = t + rl / 2, y = br.deckY(tc);
      gb.color = sc(stoneDark);
      place(tc, 0, y - 0.45);
      gb.box(BW, 0.4, rl / 2 + 0.02, 0.05, 0.02, rnd);
      let s = -W + rnd() * 0.5 - (row % 2) * 0.35;
      while (s < W - 0.2) {
        const s0 = Math.max(-W, s);
        const wdt = Math.min(W - s0, 0.65 + rnd() * 1.3);
        if (rnd() > 0.04) { // a few missing / broken flagstones
          const odd = rnd();
          const tone = odd < 0.08 ? mixRGB(stoneDark, stone, 0.3) : odd > 0.93 ? mixRGB(trim, stone, 0.3) : mixRGB(stone, trim, rnd() * 0.6), worn = scaleRGB(tone, 0.42); // trodden dark like the road, between pale parapets: foes stand out on it
          gb.color = sc(worn, 0.42);
          const sub = rnd() < 0.3 ? 2 : 1; // some rows split lengthwise into two shorter stones
          for (let k = 0; k < sub; k++) {
            const sl = rl / sub, sc0 = t + sl * (k + 0.5);
            if (k) gb.color = sc(worn, 0.42);
            place(sc0 + (rnd() - 0.5) * 0.05, s0 + wdt / 2, br.deckY(sc0) - 0.03 + (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.04);
            gb.box(wdt / 2 - 0.04, 0.07, sl / 2 - 0.04, 0.04, 0.015, rnd);
          }
        }
        s = s0 + wdt;
      }
      t += rl;
    }

    // ---- spandrel masonry + voussoirs
    for (let t = t0 + 0.5; t < t1; t += 1.0) {
      const top = br.deckY(t) - 0.85;
      const bot = archY(t);
      if (bot >= top - 0.1) continue;
      let y = bot;
      let course = 0;
      while (y < top) {
        const hgt = Math.min(top - y, 0.55 + rnd() * 0.25);
        gb.color = sc(mixRGB(stone, stoneDark, 0.15 + rnd() * 0.55), 0.32);
        // irregular stagger and block length per course so the masonry never forms a grid
        const stag = (course % 2) * 0.25 + (rnd() - 0.5) * 0.3;
        place(t + stag - 0.12, 0, y + hgt / 2);
        gb.box(BW - 0.1, hgt / 2 - 0.02, 0.5 + rnd() * 0.12, 0.06, 0.03, rnd);
        y += hgt;
        course++;
      }
    }
    for (const [a, b] of spans) {
      const n = Math.max(6, Math.round((b - a) * 1.6));
      yield;
      for (let i = 0; i < n; i++) {
        const ta = a + ((i + 0.5) / n) * (b - a);
        const ya = archY(ta);
        const dy = archY(Math.min(b, ta + 0.05)) - archY(Math.max(a, ta - 0.05));
        const ang = Math.atan2(dy, 0.1);
        gb.color = sc(i % 2 ? trim : mixRGB(trim, stone, 0.5), 0.15);
        place(ta, 0, ya + 0.3, -ang);
        gb.box(BW + 0.12, 0.45, ((b - a) / n) / 2 - 0.03, 0.07, 0.02, rnd);
      }
    }

    // ---- piers into the abyss, tapered with stepped footings
    for (const pt of pierT) {
      yield;
      const yTop = archY(pt + pierHalf + 0.2) + 0.2;
      const ground = Math.min(groundAt(pt, 0), CHASM_FLOOR + 1);
      let y = yTop;
      let i = 0;
      while (y > ground - 1) {
        const h = 0.9 + rnd() * 0.3;
        const grow = 1 + (yTop - y) * 0.018;
        gb.color = sc(mixRGB(stone, stoneDark, 0.2 + rnd() * 0.3 + Math.min(0.4, (yTop - y) * 0.02)));
        place(pt + (i % 2 ? 0.08 : -0.08), 0, y - h / 2);
        gb.box((BW + 0.25) * grow, h / 2 - 0.02, pierHalf * grow, 0.08, 0.03, rnd);
        // cutwater buttresses on the outer faces
        if (i % 3 === 0) {
          for (const sgn of [-1, 1]) {
            place(pt, sgn * ((BW + 0.25) * grow + 0.35), y - h / 2);
            gb.box(0.45, h / 2, pierHalf * 0.6 * grow, 0.08, 0.02, rnd);
          }
        }
        y -= h;
        i++;
      }
      // pier capital ring
      gb.color = sc(trim);
      place(pt, 0, yTop + 0.1);
      gb.box(BW + 0.45, 0.2, pierHalf + 0.25, 0.06, 0, rnd);
    }

    // ---- abutments: masonry blocks down into the rim
    for (const te of [t0 + 0.6, t1 - 0.6]) {
      const top = br.deckY(te) - 0.85;
      const g = groundAt(te, 0);
      let y = top;
      while (y > Math.max(g - 6, CHASM_FLOOR)) {
        gb.color = sc(mixRGB(stone, stoneDark, 0.3 + rnd() * 0.3));
        place(te, 0, y - 0.4);
        gb.box(BW + 0.3, 0.38, 1.0, 0.06, 0.03, rnd);
        y -= 0.8;
      }
    }

    // ---- parapets with posts, coping and a couple of broken gaps
    const gapAt = tm + (rnd() - 0.5) * len * 0.5;
    const gapSide = rnd() < 0.5 ? -1 : 1;
    const inRoad = (t: number, s: number) => L.roadDistAt(br.x + br.dx * t + br.dz * s, br.z + br.dz * t - br.dx * s) < W - 0.2; // the road turns off at the bridge's end
    for (const side of [-1, 1]) {
      yield;
      const s = side * (W + 0.35);
      for (let t = t0 + 0.4; t < t1 - 0.4; t += 1.1) {
        const tc = t + 0.55;
        if (inRoad(tc, s)) continue;
        const y = br.deckY(tc);
        if (side === gapSide && Math.abs(tc - gapAt) < 1.4) {
          // rubble where the parapet fell
          gb.color = sc(stoneDark);
          place(tc, s, y + 0.15, rnd(), rnd() * 3, rnd());
          gb.box(0.25, 0.15, 0.35, 0.05, 0.05, rnd);
          continue;
        }
        const broken = side === gapSide && Math.abs(tc - gapAt) < 2.6;
        const hgt = broken ? 0.45 + rnd() * 0.3 : 0.85;
        gb.color = sc(mixRGB(stone, stoneDark, 0.2 + rnd() * 0.25));
        place(tc, s, y + hgt / 2 - 0.05);
        gb.box(0.28, hgt / 2, 0.53, 0.05, 0.02, rnd);
        if (!broken) {
          gb.color = sc(trim, 0.12);
          place(tc, s, y + 0.88);
          gb.box(0.36, 0.08, 0.56, 0.04, 0.01, rnd);
        }
      }
      // posts with lanterns: ends and over the piers
      for (const tp of [t0 + 0.7, pierT[0], pierT[1], t1 - 0.7]) {
        if (inRoad(tp, s)) continue;
        const y = br.deckY(tp);
        gb.color = sc(trim, 0.1);
        place(tp, s, y + 0.8);
        gb.box(0.42, 0.8, 0.42, 0.06, 0, rnd);
        place(tp, s, y + 1.68);
        gb.box(0.5, 0.1, 0.5, 0.05, 0, rnd);
        const isEnd = tp < t0 + 1 || tp > t1 - 1;
        if (isEnd) {
          // iron lantern cage with glowing glass
          gb.color = iron;
          place(tp, s, y + 1.82);
          gb.box(0.2, 0.05, 0.2, 0.02, 0, rnd);
          for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
            place(tp + cz * 0.16, s + cx * 0.16, y + 2.1);
            gb.box(0.025, 0.26, 0.025, 0, 0, rnd);
          }
          place(tp, s, y + 2.4);
          gb.box(0.24, 0.05, 0.24, 0.02, 0, rnd, 0.6);
          place(tp, s, y + 2.52);
          gb.box(0.08, 0.08, 0.08, 0.02, 0, rnd);
          gb.emissive = glow;
          gb.color = hex(0xffd080);
          place(tp, s, y + 2.1);
          gb.box(0.12, 0.2, 0.12, 0.02, 0, rnd);
          gb.emissive = [0, 0, 0];
          const p = new THREE.Vector3(br.x + br.dx * tp + ux * s, y + 2.1, br.z + br.dz * tp + uz * s);
          lanterns.push(p);
        } else {
          // finial
          gb.color = sc(trim, 0.1);
          place(tp, s, y + 1.95);
          gb.box(0.2, 0.18, 0.2, 0.05, 0, rnd, 0.4);
        }
      }
    }
    ranges.push([vStart, gb.vertexCount]);
  }
  gb.identity();
  yield;
  const geo = gb.build();
  yield;
  // per-vertex (bridge index, normalised position along the span) for damage / collapse in the shader
  const pos = geo.getAttribute('position');
  const ab = new Float32Array(pos.count * 2);
  ranges.forEach(([a, b], bi) => {
    const br = L.bridges[bi];
    for (let v = a; v < b; v++) {
      const t = (pos.getX(v) - br.x) * br.dx + (pos.getZ(v) - br.z) * br.dz;
      ab[v * 2] = bi;
      ab[v * 2 + 1] = (t - br.t0) / (br.t1 - br.t0);
    }
  });
  geo.setAttribute('aBridge', new THREE.BufferAttribute(ab, 2));
  return { geo, lanterns };
}

export type { BridgeSpan };
