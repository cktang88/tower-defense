// Clouds of blasts never fog the picture: a cap for all of them, one per place, and fragments or blasts that hit nobody make none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { FlipPool } from '../src/render/fx/flip';
import { FLIPS, type FlipName } from '../src/render/fx/flips';
import { Murk, murk } from '../src/render/fx/murk';
import { setFxView } from '../src/render/fx/view';

const camera = (zoom: number) => { const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); c.position.set(0, Math.sin(0.98) * zoom, Math.cos(0.98) * zoom); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };
const SMOKE = [0.09, 0.08, 0.08], SOIL = [0.11, 0.07, 0.04], SLIME = [0.12, 0.25, 0.01], NONE = [0, 0, 0];
const rnd = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
/** what the clouds of a pool cover, counted anew on a fine grid with what the shader leaves of each */
function cover(f: FlipPool, c: THREE.PerspectiveCamera, now: number): number {
  const [P, S, C, , , T] = (f as any).arrays as Float32Array[], N = Object.keys(FLIPS) as FlipName[], W = 96, H = 54, open = new Float32Array(W * H).fill(1), v = new THREE.Vector3();
  for (let o = 0; o < f.count * 4; o += 4) {
    const k = (now - P[o + 3]) / S[o + 1]; if (k < 0 || k >= 1 || T[o + 2] < 0) continue;
    const F = FLIPS[N[Math.floor(T[o + 3])]], y = P[o + 1] + F.look * S[o] / F.view * 0.6, d = c.position.distanceTo(v.set(P[o], y, P[o + 2])), r = S[o] * 0.33 / d / Math.tan(19 * Math.PI / 180) * H / 2, a = Math.min(1, C[o + 3]) * 0.75 * (1 - k) * murk.keep(k); v.project(c);
    const X = (v.x + 1) / 2 * W, Y = (1 - v.y) / 2 * H; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (Math.hypot(i + 0.5 - X, j + 0.5 - Y) < r) open[j * W + i] *= 1 - a;
  }
  return 1 - open.reduce((n, q) => n + q, 0) / open.length;
}

test('sixty blasts a second of every kind cover at most 8 % of the picture, at every zoom', () => {
  for (const zoom of [40, 62, 120]) {
    const f = new FlipPool(), c = camera(zoom); let t = 10, most = 0, shown = 0; f.ready = true;
    for (let k = 0; k < 240; k++) {
      t += 1 / 60; setFxView(c); murk.begin(c); f.begin(t);
      const x = (rnd() - 0.5) * zoom * 1.1, z = (rnd() - 0.5) * zoom * 0.8, R = 3 + rnd() * 2;
      if (k % 3 === 0) f.add('blast', x, 0, z, R, SMOKE, 0.62, SMOKE, 1.5, 1.7); else f.add(k % 3 === 1 ? 'dust' : 'puff', x, 0, z, R, k % 2 ? SOIL : SLIME, 0.8, NONE, 0, 1.2);
      f.end(); const n = cover(f, c, t); if (k > 20) most = Math.max(most, n); shown += n;
    }
    assert.ok(most <= 0.085, `zoom ${zoom}: ${(most * 100).toFixed(1)} % at most`); assert.ok(shown / 240 > 0.02, `zoom ${zoom}: and yet there is something to see, ${(shown / 2.4).toFixed(1)} %`);
  }
});

test('a second blast on the same spot refreshes the cloud there instead of adding one; another element gets its own', () => {
  const f = new FlipPool(), c = camera(62); let t = 10; f.ready = true; const step = (dt: number) => { t += dt; setFxView(c); murk.begin(c); f.begin(t); };
  step(0.1); f.add('dust', 0, 0, 0, 4, SOIL, 0.5, NONE, 0); f.add('dust', 0.5, 0, 0, 4, SOIL, 0.5, NONE, 0); assert.equal(f.count, 1, 'young: it stays');
  step(1); f.add('dust', 0.5, 0, 0, 4, SOIL, 0.5, NONE, 0); assert.equal(f.count, 1, 'old: the new one takes its place'); assert.ok(Math.abs((f as any).arrays[0][3] - t) < 1e-3);
  f.add('dust', 0.5, 0, 0, 4, SLIME, 0.5, NONE, 0); assert.equal(f.count, 2);
});

test('over the cap the oldest go first, and slowly come back', () => {
  const m = new Murk(), c = camera(62); for (let k = 0; k < 40; k++) { m.begin(c); for (let i = 0; i < 30; i++) m.put((i % 6 - 2.5) * 8, 0, (Math.floor(i / 6) - 2) * 7, 5, 0.3, i / 30); m.settle(1 / 60); }
  assert.ok(m.keep(0.1) > 0.9 && m.keep(0.9) < 0.05, `young ${m.keep(0.1)}, old ${m.keep(0.9)}`); assert.ok(m.cover <= 0.08);
  m.begin(c); m.settle(1 / 60); assert.ok((m.cut.value as number) < 0.9); for (let k = 0; k < 300; k++) { m.begin(c); m.settle(1 / 60); } assert.ok(m.keep(0.95) > 0.9);
});
