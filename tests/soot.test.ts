// Scorch marks: 200 hits on one spot and 200 along a road within 30 s never take more light from the ground than its share, and all is gone soon after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOOT, settle, soot, type Mark } from '../src/render/fx/soot';
import { BIOMES } from '../src/render/environment/biomes';
import { GroundLayers, BURNT } from '../src/render/elements/ground';
import { SURF, SURF_N } from '../src/sim/surface';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** how much of the ground's light is left at a point under all marks */
const left = (m: Mark[], out: Float32Array, x: number, z: number) => m.reduce((l, p, i) => l * (1 - out[i] * smooth(1, 0.35, Math.hypot(p.x - x, p.z - z) / p.r)), 1);
const hits = (n: number, at: (i: number) => [number, number], cap: number): Mark[] => Array.from({ length: n }, (_, i) => { const [x, z] = at(i); return { x, z, r: 2.4 + (i % 4), a: 0.8, cap }; });
const darkest = (m: Mark[]) => { const out = new Float32Array(m.length); settle(m, m.length, out); let l = 1; for (let x = -4; x < 64; x += 0.5) for (let z = -4; z <= 4; z += 0.5) l = Math.min(l, left(m, out, x, z)); return 1 - l; };

test('200 hits are no darker than the darkest one may be, on one spot and along the road', () => {
  for (const [where, at] of [['one spot', (i: number) => [Math.sin(i * 7) * 1.5, Math.cos(i * 5) * 1.5]], ['along the road', (i: number) => [(i * 0.3) % 60, Math.sin(i * 3) * 2]]] as [string, (i: number) => [number, number]][])
    for (const cap of [SOOT.dark, SOOT.road]) { const d = darkest(hits(200, at, cap)); assert.ok(d <= cap + 0.02, `${where}: ${d.toFixed(3)} of ${cap}`); assert.ok(d > cap * 0.4, `${where}: a hit still leaves a mark, ${d.toFixed(3)}`); }
  assert.ok(Math.abs(darkest(hits(1, () => [10, 0], SOOT.dark)) - SOOT.dark) < 0.02, 'one hit alone is as dark as it may be');
});
test('burnt grass, a fresh patch and the marks together stay within it too', () => {
  for (const road of [0, 0.5, 1]) for (const burnt of [0, 0.4, 1]) { const most = SOOT.dark + (SOOT.road - SOOT.dark) * road, f = SOOT.fresh * (1 - 0.65 * road); assert.ok(1 - (1 - f) * (1 - most * burnt) * (1 - soot(road, burnt, f)) <= most + 0.07); }
});
test('burnt land is itself again twelve seconds after the fire', () => {
  const g = new GroundLayers(), k = 40 * SURF_N + 40, S: any = { active: new Set([k]), kind: [], life: [], plagueT: [], fog: [], smoke: [], smokeTick: 1, smokeCells: 0 }; for (const a of ['kind', 'life', 'plagueT', 'fog', 'smoke']) S[a] = new Float32Array(SURF_N * SURF_N);
  S.kind[k] = SURF.FIRE; S.life[k] = 5; for (let t = 0; t < 30; t += 1 / 30) g.update(S, 1 / 30); assert.ok(g.v[BURNT][k] > 0.99);
  S.kind[k] = 0; for (let t = 0; t < SOOT.secs + 0.2; t += 1 / 30) g.update(S, 1 / 30); assert.equal(g.v[BURNT][k], 0);
});
test('scorched to the limit, the road still stands out as it does today, or by 1.5 to 1', () => {
  const lin = (h: number) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), L = (h: number) => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  for (const [name, b] of Object.entries(BIOMES)) {
    const land = (L(b.grassA) + L(b.grassB) + L(b.dirt)) / 3, road = (L(b.road) + L(b.roadDark)) / 2, foe = 0.45; // a foe in its own colours: tools/lightrender/road-tone.mts
    const was = ratio(land, road), now = ratio(land * (1 - SOOT.dark), road * (1 - SOOT.road)); assert.ok(now >= Math.min(1.5, was * 0.8), `${name}: ${was.toFixed(2)} -> ${now.toFixed(2)}`);
    assert.ok(ratio(foe, road * (1 - SOOT.road)) >= Math.max(3, ratio(foe, road)), name); // darker ground under a bright foe only helps
  }
});
