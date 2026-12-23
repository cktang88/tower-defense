// Ice stays low and shared: a frozen crowd must read as goblins with heads and shoulders, not as a field of blue spears.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { FEET, FOOT_R, Statues, WORN, statueGeometry } from '../src/render/elements/statues';
import { SFX, StatusFx } from '../src/render/horde/statusfx';
import { MAX_ENEMIES } from '../src/sim/types';

const H = 2.48, R = 1.1, N = 60;
/** sixty goblins, shoulder to shoulder on a road 8 m wide */
const crowd = (): [number, number][] => Array.from({ length: N }, (_, i) => [(i % 7) * 1.25 + Math.sin(i * 7.3) * 0.2, Math.floor(i / 7) * 1.25 + Math.cos(i * 5.1) * 0.2]);
const G = statueGeometry(), P = G.attributes.position, root = G.attributes.root;
/** height of one drawn piece, and its shards as circles on the ground: what the vertex shader does, for a full load */
function drawn(D: Float32Array, o: number): { top: number; shards: [number, number, number][]; r: number; worn: number } {
  const worn = Math.floor(D[o + 7] / 2), own = worn === WORN.ALONE || worn === WORN.CROWD, feet = worn === WORN.ALONE || worn === WORN.SHEET; let top = 0;
  for (let i = 0; i < P.count; i++) { const k = root.getW(i), y = P.getY(i); if (k === 1 && !own || k === 2 && !feet) continue; const ry = root.getY(i); top = Math.max(top, k === 1 ? ry + (y - ry) * 1.1 : k === 0 && worn === WORN.SHEET ? y * 0.1 : k === 0 && worn === WORN.FLYER ? y * 0.5 + 0.28 : y); }
  const shards = feet ? FEET.map(([a]) => [D[o] + Math.sin(a + D[o + 3]) * D[o + 4] * FOOT_R, D[o + 2] + Math.cos(a + D[o + 3]) * D[o + 4] * FOOT_R, 0.17 * D[o + 4]] as [number, number, number]) : [];
  return { top: top * D[o + 5], shards, r: D[o + 4], worn };
}
/** share of the smaller circle that lies in the other */
const lens = (d: number, a: number, b: number): number => { if (d >= a + b) return 0; const s = Math.min(a, b), l = Math.max(a, b); if (d <= l - s) return 1; const p = Math.acos((d * d + s * s - l * l) / (2 * d * s)), q = Math.acos((d * d + l * l - s * s) / (2 * d * l)); return (s * s * (p - Math.sin(2 * p) / 2) + l * l * (q - Math.sin(2 * q) / 2)) / (Math.PI * s * s); };

test('sixty frozen goblins in a clump: no ice above 0.6 of a body, no two pieces in each other, a few shards for all', () => {
  const st = new Statues(new THREE.Group()), at = crowd(); st.begin();
  at.forEach(([x, z], i) => st.add(x, 0, z, i, H, R, i % 3 === 0, 1.2, 3, 1)); st.commit();
  const D = st.pool.data, all = Array.from({ length: st.pool.count }, (_, i) => drawn(D, i * 8)), sheets = all.filter((q) => q.worn === WORN.SHEET), feet = all.flatMap((q) => q.shards);
  assert.ok(Math.max(...all.map((q) => q.top)) <= 0.6 * H, `highest ice ${(Math.max(...all.map((q) => q.top)) / H).toFixed(2)} of the body`);
  assert.ok(sheets.length >= 6 && sheets.length <= 16, `${sheets.length} sheets`); assert.ok(feet.length < N, `${feet.length} shards for ${N} goblins`);
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) { const c = lens(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]), all[i].r, all[j].r); assert.ok(c <= 0.15, `the crusts of ${i} and ${j} share ${(c * 100).toFixed(0)} %`); }
  for (let i = 0; i < feet.length; i++) for (let j = 0; j < i; j++) { const c = lens(Math.hypot(feet[i][0] - feet[j][0], feet[i][1] - feet[j][1]), feet[i][2], feet[j][2]); assert.ok(c <= 0.15, `two shards share ${(c * 100).toFixed(0)} %`); }
  const was = sheets.length && D[N * 8 + 3]; st.begin(); at.slice(1).forEach(([x, z], i) => st.add(x, 0, z, i, H, R, false, 0, 3, 1)); st.commit(); // one thaws: the sheet stays as it lay
  assert.equal(st.pool.data[(N - 1) * 8 + 3], was);
});

test('a chilled one: ice to its hips, wherever the camera is', () => {
  const f = () => new Float32Array(MAX_ENEMIES), v: any = { eBurn: f(), eChill: f(), eFrozen: f(), ePoison: f(), eShock: f(), eGrav: f(), eVuln: f(), eBleedN: new Uint8Array(MAX_ENEMIES), eCurse: f(), ePhase: new Uint8Array(MAX_ENEMIES), eY: f() };
  for (const dist of [30, 62, 120]) for (const h of [2.48, 5, 8.6]) {
    const st = new StatusFx(); v.eChill[0] = 5; for (let k = 0; k < 60; k++) st.step(v, 0, 0.05);
    st.begin(0, dist); st.consider(0, 0, 0, 0, 0, h, h * 0.4, dist); st.end(v, 1); let n = 0;
    for (let s = 0; s < st.pool.count; s++) { const o = s * 12, D = st.pool.data; if (D[o + 6] !== SFX.CRYSTAL) continue; n++; assert.ok(D[o + 1] + D[o + 5] * D[o + 9] <= 0.5 * h, 'above the hips'); }
    assert.ok(n >= 2, `${n} shards`);
  }
});

test('a flyer has no ground: nothing of its signs lies under it, and dragged down it wears what walkers wear', () => {
  const f = () => new Float32Array(MAX_ENEMIES), GROUND = new Set<number>([SFX.SHEET, SFX.SPLAT, SFX.SWIRL, SFX.SIGIL, SFX.TONGUE, SFX.BEAM]);
  for (const [name, val] of [['eBurn', 3], ['eChill', 4], ['eFrozen', 2], ['ePoison', 4], ['eShock', 2], ['eGrav', 2], ['eVuln', 2], ['eCurse', 5]] as const) for (const up of [true, false]) {
    const v: any = { eBurn: f(), eChill: f(), eFrozen: f(), ePoison: f(), eShock: f(), eGrav: f(), eVuln: f(), eBleedN: new Uint8Array(MAX_ENEMIES), eCurse: f(), ePhase: new Uint8Array(MAX_ENEMIES), eY: f(), aloft: () => up };
    v[name][0] = val; v.eY[0] = 6; const st = new StatusFx(); for (let k = 0; k < 40; k++) st.step(v, 0, 0.05);
    st.begin(0, 50); st.consider(0, 0, 6, 0, 0, 2.7, 1.2, 50); st.end(v, 1); let ground = 0;
    for (let s = 0; s < st.pool.count; s++) if (GROUND.has(st.pool.data[s * 12 + 6])) ground++;
    assert.ok(st.pool.count > 0, `${name} shows`); if (up) assert.equal(ground, 0, `${name} in the air`); else if (name === 'eGrav' || name === 'eChill') assert.ok(ground > 0, `${name} on the road`);
  }
});
