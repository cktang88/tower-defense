import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, heightAt, LAYOUTS, overEdge, roadHere, FORTRESS } from '../src/sim/map';
import { planWave } from '../src/sim/waves';
import { runNow } from '../src/perf/scheduler';
import { computeLayout } from '../src/render/environment/layout';
import { planJob, slotAt, surface, roadsAt, KIND, ARROW, GROW, type Slot } from '../src/render/routes/plan';
import { roadOrder, flightSlots } from '../src/render/routes/guide';
import { pattern } from '../src/render/routes/mesh';

const maps = LAYOUTS.flatMap((_, l) => [3, 11].map((seed) => generateMap(seed, 'barrows', l)));
const plans = maps.map((map) => ({ map, name: LAYOUTS[map.layout].name, plan: runNow(planJob(map, Array.from({ length: map.rifts }, (_, i) => i))) }));
const arrows = (s: Slot[]) => s.filter((q) => q.kind === KIND.ARROW);
const height = (s: Slot, f: number) => s.ay + (s.by - s.ay) * f;
const PHASES = [0, 0.2, 0.4, 0.6, 0.8, 0.999];

test('arrows run on the road and point the way the horde walks, all along every road', () => {
  for (const { map, name, plan } of plans) for (const s of arrows(plan.slots)) for (const f of PHASES) {
    const a = slotAt(s, f);
    assert.ok(roadHere(map, a.x, a.z, height(s, f) + 0.5) || overEdge(map, a.x, a.z) < -0.6, `${name}: an arrow is off the road at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`);
    // the nearest stretch of a road that goes this way
    let d = 9;
    for (const p of map.paths) for (let i = 1; i < p.cum.length; i++) {
      const dx = p.pts[i * 2] - p.pts[i * 2 - 2], dz = p.pts[i * 2 + 1] - p.pts[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      if ((dx * a.dx + dz * a.dz) / l > 0.7) d = Math.min(d, Math.hypot(p.pts[i * 2] - a.x, p.pts[i * 2 + 1] - a.z));
    }
    assert.ok(d < 1.1, `${name}: no road goes the arrow's way within ${d.toFixed(2)} m of it`);
  }
});

test('arrows going different ways never touch, wherever the flow is and however far the camera', () => {
  const reach = ARROW * GROW * Math.hypot(0.8, 0.74);
  for (const { name, plan } of plans) for (const f of PHASES) {
    const now = arrows(plan.slots).map((s) => ({ ...slotAt(s, f), y: height(s, f) })).filter((a) => a.a > 0.05);
    for (let i = 0; i < now.length; i++) for (let j = 0; j < i; j++) {
      const a = now[i], b = now[j], d = Math.hypot(a.x - b.x, a.z - b.z);
      if (a.dx * b.dx + a.dz * b.dz < 0.6 && Math.abs(a.y - b.y) < 3) assert.ok(d > 2 * reach - 0.35, `${name}: two arrows cross ${d.toFixed(2)} m apart at ${a.x.toFixed(0)}, ${a.z.toFixed(0)}`);
    }
  }
});

test('every road can be followed: no gap in the arrows is longer than a crossing needs', () => {
  for (const { map, name, plan } of plans) {
    const at = PHASES.flatMap((f) => arrows(plan.slots).map((s) => slotAt(s, f))).concat(plan.slots.filter((s) => s.kind !== KIND.ARROW).map((s) => slotAt(s, 0)));
    for (const p of map.paths) {
      let gap = 0;
      for (let i = 0; i < p.cum.length; i++) {
        const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
        if (p.cum[i] < 14 || z < FORTRESS.z + 21) continue;
        if (p.y[i] < heightAt(map, x, z) - 0.5) { gap = 0; continue; } // inside a hill
        if (at.some((a) => Math.hypot(a.x - x, a.z - z) < 2.2)) gap = 0; else gap += p.cum[i] - p.cum[i - 1];
        assert.ok(gap < 14, `${name}: road ${p.id} has no arrow for ${gap.toFixed(0)} m at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  }
});

test('numbers count along the way where a road meets itself', () => {
  const of = (l: number) => plans.find((p) => p.map.layout === l)!.plan.slots.filter((s) => s.kind === KIND.BADGE).map((s) => s.n).sort();
  assert.deepEqual(of(5), [1, 2], 'The Ring: round again, then out');
  // a road that passes above another one needs no numbers: the bridge shows which way it goes
  for (const l of [0, 1, 2, 3, 4, 6, 7]) assert.deepEqual(of(l), []);
});

test('only the roads a wave uses, the most dangerous one unbroken', () => {
  const map = generateMap(3, 'barrows', 0), lane = (path: number, bodies: number, main = false) => ({ path, bodies, fliers: 0, main });
  const order = roadOrder({ lanes: [lane(0, 10), lane(1, 90, true), lane(2, 0)] as never });
  assert.deepEqual(order, [1, 0]);
  const plan = runNow(planJob(map, order));
  assert.ok(plan.samples.every((s) => s.road !== 2));
  assert.ok(plan.samples.filter((s) => s.road === 1 && s.s > 20).every((s) => s.shown));
  assert.equal(roadsAt(plan, map.paths[1].pts[80], map.paths[1].pts[81]), 2);
});

test('flight signs only when something flies, on its own road, high above the hills', () => {
  const map = generateMap(3, 'barrows', 0);
  const lane = (path: number, fliers: number) => ({ path, bodies: 50, fliers, main: false });
  assert.equal(flightSlots(map, { lanes: [lane(0, 0), lane(1, 0)] as never }).length, 0);
  const s = flightSlots(map, { lanes: [lane(0, 0), lane(1, 40)] as never });
  assert.ok(s.length > 10 && s.every((q) => q.ma === 2 && q.kind !== KIND.ARROW));
  for (const q of s) if (q.kind === KIND.WINGS) assert.ok(q.ay > surface(map, [], q.ax, q.az) + 2);
});

test('it fits its buffers, and stands on the arched bridge decks', () => {
  for (const { map, plan, name } of plans) {
    assert.ok(plan.slots.length < 500, `${name}: ${plan.slots.length} signs`);
    if (map.seed !== 3) continue;
    const L = computeLayout(map), b = L.bridges[0];
    assert.ok(surface(map, L.bridges, b.x, b.z) >= b.deckY(0) - 1e-6);
  }
  for (let m = 0; m < 8; m++) { const v = pattern(m); assert.ok(Number.isInteger(v) && v < 4096); }
  const p = planWave(8, 3, 0, 3);
  assert.ok(roadOrder(p).length > 0);
});

test('shown while building, not drawn at all in a fight, P turns it over until the next phase', async () => {
  const { RouteGuide } = await import('../src/render/routes/guide');
  const { jobs } = await import('../src/perf/scheduler');
  const THREE = await import('three/webgpu');
  const el = (): any => ({ style: { setProperty() {} }, classList: { toggle() {} }, appendChild() {}, prepend() {}, addEventListener() {}, replaceChildren() {}, querySelectorAll: () => [] });
  const G = globalThis as any, had = [G.document, G.innerWidth, G.innerHeight];
  G.document = { createElement: el }; G.innerWidth = 1280; G.innerHeight = 720;
  try {
    const scene = new THREE.Scene(), g = new RouteGuide(scene, el(), () => null), map = generateMap(3, 'barrows', 5);
    const f: any = { map, bridges: [], plan: planWave(1, 3, 0, 3), phase: 'build', setting: 'build', open: true, at: null, camera: new THREE.PerspectiveCamera(), dt: 0.1, zoom: 1 };
    const run = () => { for (let i = 0; i < 40; i++) g.frame(f); return g.visible; };
    g.frame(f);
    while (jobs.pending.length) { jobs.frame('menu', 50); await new Promise((r) => setTimeout(r, 0)); }
    assert.equal(run(), true);
    const mesh = scene.children[0] as InstanceType<typeof THREE.Mesh>, a = mesh.geometry.getAttribute('rA') as InstanceType<typeof THREE.InstancedBufferAttribute>, v = a.version;
    run();
    assert.equal(a.version, v, 'nothing is uploaded from frame to frame');
    assert.equal(scene.children.length, 1);
    f.phase = 'wave'; assert.equal(run(), false);
    g.toggle(); assert.equal(run(), true);
    f.phase = 'build'; assert.equal(run(), true);
    g.toggle(); assert.equal(run(), false);
    f.phase = 'wave'; f.setting = 'always'; assert.equal(run(), true);
    f.setting = 'off'; assert.equal(run(), false);
  } finally { [G.document, G.innerWidth, G.innerHeight] = had; }
});
