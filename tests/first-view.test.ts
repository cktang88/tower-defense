// A new player looks where the battle starts out (`look` of a level): the first fight has to happen there, not below the edge of the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { LEVELS } = await import('../src/game/levels');
const { enrol, firstView, unlockEverything } = await import('../src/game/stages');
const { STEP } = await import('../src/game/clock');
const { OPENING, openingCamera: view, sightOf } = await import('../src/render/opening');
const { heightAt, pathPoint } = await import('../src/sim/map');

/** share of the first wave that falls in view at 16:9, with towers on the spots the level offers */
function fallsInView(id: string): { share: number; n: number; towers: number } {
  const g = new Game(); enrol(g.meta, false); g.newRun(1, { level: id });
  const l = g.level!, w = g.world, cam = view(g.map, l.look!);
  const spots = [...l.hints.flatMap((h) => (h.when === 'placing' && h.spot ? [h.spot] : [])), ...(l.sites ?? [])];
  if (!spots.length) { // open ground: beside the road, a little before the gate, as in the first siege
    const p = g.map.paths[0].pts, k = Math.floor((p.length / 2) * 0.8), x = p[k * 2], z = p[k * 2 + 1];
    for (let r = 6; r < 16 && !spots.length; r += 2) for (let a = 0; a < 6.28; a += 0.5) if (g.canPlace(x + Math.cos(a) * r, z + Math.sin(a) * r)) { spots.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); break; }
  }
  for (const [k, [x, z]] of spots.entries()) g.placeTower(g.run.blueprints[k % g.run.blueprints.length], x, z);
  let n = 0, seen = 0; const v = new THREE.Vector3(), push = w.events.push.bind(w.events);
  w.events.push = (...es) => { for (const e of es) if (e.t === 'death') { v.set(e.x, e.y, e.z).project(cam); n++; if (Math.abs(v.x) < 0.97 && v.y > -0.94 && v.y < 0.86) seen++; } return push(...es); };
  g.startWave(); for (let t = 0; t < 200 && g.run.phase === 'wave'; t += STEP) g.runSteps(1, STEP);
  return { share: seen / Math.max(1, n), n, towers: w.towers.length };
}

test('in every opening battle the first wave falls where the player looks', () => {
  for (const l of LEVELS) { const r = fallsInView(l.id); assert.ok(r.n > 0 && r.share >= 0.8, `${l.id}: ${Math.round(r.share * 100)}% of ${r.n} fall in view`); }
});

test('no glowing spot of an opening battle hides under the wave ribbon, the hint below it or the towers on the left', () => {
  for (const l of LEVELS) {
    const g = new Game(); enrol(g.meta, false); g.newRun(1, { level: l.id }); const cam = view(g.map, l.look!), v = new THREE.Vector3();
    for (const [x, z] of [...(l.sites ?? []), ...l.hints.flatMap((h) => (h.spot ? [h.spot] : []))]) {
      v.set(x, heightAt(g.map, x, z), z).project(cam); const px = (v.x + 1) * 640, py = (1 - v.y) * 360;
      assert.ok(py > 178 || py > 0 && Math.abs(px - 640) > 180 && px > 200, `${l.id}: ${x},${z} at ${px.toFixed()},${py.toFixed()}`);
    }
  }
});

test('the first siege starts out over the road its first wave takes: from the last bend to where the towers beside it reach', () => {
  for (let layout = 0; layout < 8; layout++) {
    const g = new Game(); enrol(g.meta, false); g.newRun(3, { layout }); const at = firstView(g); if (!at) continue;
    const road = g.map.paths[g.run.plan.lanes.find((q) => q.bodies > 0)!.path], cam = view(g.map, at), q = { x: 0, z: 0, tx: 0, tz: 0 }, v = new THREE.Vector3();
    for (let d = 30; d <= 58; d += 4) { pathPoint(road, road.length - d, q); v.set(q.x, heightAt(g.map, q.x, q.z), q.z).project(cam); assert.ok(Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95, `layout ${layout}, ${d} m before the gate: ${v.x.toFixed(2)}, ${v.y.toFixed(2)}`); }
  }
});

test('the first enemy of an opening battle comes into view 3 to 7 seconds after Begin wave, never in the middle of the picture', () => {
  for (const l of LEVELS) {
    const g = new Game(); enrol(g.meta, false); g.newRun(1, { level: l.id }); const w = g.world, cam = view(g.map, l.look!), v = new THREE.Vector3(); let at = -1;
    assert.equal(l.from.length, l.roads.length, l.id);
    g.startWave();
    for (let t = 0; t < 12 && at < 0; t += STEP) { g.runSteps(1, STEP); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { v.set(w.eX[i], w.eY[i] + 1, w.eZ[i]).project(cam); if (Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.93) { at = t; break; } } }
    assert.ok(at >= 3 && at <= 7, `${l.id}: seen after ${at.toFixed(1)} s`);
  }
});

test('the ring of a building spot lies on the slope: no part of its line is under the ground, and none hangs high above it', async () => {
  const { lieOn, RING_R } = await import('../src/render/markers');
  for (const l of LEVELS) {
    const g = new Game(); enrol(g.meta, false); g.newRun(1, { level: l.id });
    for (const [x, z] of l.sites ?? []) {
      const y = heightAt(g.map, x, z), t = lieOn((a, b) => heightAt(g.map, a, b), x, z);
      const airs: number[] = []; for (let a = 0; a < 6.28; a += 0.13) { const dx = Math.cos(a) * RING_R, dz = Math.sin(a) * RING_R, h = heightAt(g.map, x + dx, z + dz); if (h > y - RING_R) airs.push(y + 0.35 + t.up + dx * t.gx + dz * t.gz - h); }
      airs.sort((a, b) => a - b); // over the edge of the chasm it hangs free, and that is not counted
      assert.ok(airs[0] > 0.1 && airs[airs.length >> 1] < 2, `${l.id} ${x},${z}: ${airs[0].toFixed(2)} to ${airs[airs.length >> 1].toFixed(2)} m`);
    }
  }
});

/** seconds from Begin wave to the first enemy in the opening picture, with the unseen march or played out; and what had happened by then */
function firstSeen(layout: number, wave: number, towers: boolean, skip: boolean, learner = false) {
  const g = new Game(); if (learner) enrol(g.meta, false); else unlockEverything(g.meta); g.newRun(3, { layout }); g.run.wave = wave - 1; const w = g.world, sight = sightOf(view(g.map, firstView(g) ?? OPENING)); w.gold = 1e5;
  if (towers) for (const p of g.map.paths) for (const d of [30, 60, 110]) { const q = pathPoint(p, Math.max(8, p.length - d), { x: 0, z: 0, tx: 0, tz: 0 }); for (const r of [7, 9, 11]) if (g.placeTower(g.run.blueprints[0], q.x - q.tz * r, q.z + q.tx * r)) break; }
  if (skip) g.sight = sight;
  g.startWave(); const t0 = w.time;
  const seen = () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && sight(w.eX[i], w.eY[i] + 1, w.eZ[i])) return true; return false; };
  let real = 0; for (; real < 120 && !seen(); real += STEP) g.frame(STEP);
  return { real, world: w.time - t0, w, g };
}
test('in a siege the first enemy is in view 5 to 10 seconds after Begin wave, on every map', () => {
  for (let layout = 0; layout < 8; layout++) for (const [wave, learner] of [[1, true], [2, true], [4, true], [1, false], [9, false], [14, false], [19, false]] as [number, boolean][]) { const { real } = firstSeen(layout, wave, false, true, learner); assert.ok(real >= 5 && real <= 10, `map ${layout}, wave ${wave}${learner ? ', a first siege' : ''}: ${real.toFixed(1)} s`); }
});
test('the march nobody sees changes nothing: the same battle as when every second of it is waited for', () => {
  const sum = (w: { eCount: number; eAlive: Uint8Array; eX: Float32Array; eZ: Float32Array; eHp: Float32Array; gold: number; lives: number }) => { let s = w.gold * 7 + w.lives; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) s = (s * 31 + w.eX[i] * 3 + w.eZ[i] * 5 + w.eHp[i]) % 1e9; return s; };
  for (const [layout, wave] of [[0, 6], [3, 3], [7, 9]]) {
    const a = firstSeen(layout, wave, true, true), b = firstSeen(layout, wave, true, false), end = Math.max(a.w.time, b.w.time) + 20;
    assert.ok(b.real - a.real > 3, `map ${layout}: ${a.real.toFixed(1)} s in place of ${b.real.toFixed(1)}`);
    for (const g of [a.g, b.g]) while (g.world.time < end - STEP / 2) g.frame(STEP);
    assert.equal(a.w.time, b.w.time); assert.equal(sum(a.w), sum(b.w), `map ${layout}, wave ${wave}`); assert.equal(a.g.run.mana, b.g.run.mana);
  }
});
