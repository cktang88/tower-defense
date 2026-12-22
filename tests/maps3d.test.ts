// Maps whose roads run above each other, through a hill, or part and meet again (docs/design/maps.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, floorAt, heightAt, levelAt, overAt, pathPoint, pathSeg, roadAt, sightFrom, LAYOUTS, CHASM_FLOOR, DECK_THICK, type MapData } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_TYPES, ENEMY_INDEX } from '../src/sim/enemies';
import { planWave, launchWave } from '../src/sim/waves';

const NEW = LAYOUTS.flatMap((l, i) => (l.rev ? [i] : [])), SEEDS = [3, 11, 42];
const made = new Map<string, MapData>();
const map = (l: number, seed = 3) => { const k = `${l}/${seed}`; if (!made.has(k)) made.set(k, generateMap(seed, 'barrows', l)); return made.get(k)!; };
const each = (f: (m: MapData, name: string) => void) => { for (const l of NEW) for (const s of SEEDS) f(map(l, s), `${LAYOUTS[l].name} (seed ${s})`); };
const xz = { x: 0, z: 0, tx: 0, tz: 0 };
/** where a deck stands over a road: [point on the deck, point below] */
function crossings(m: MapData): { x: number; z: number; top: number; low: number; up: [number, number]; down: [number, number] }[] {
  const out: ReturnType<typeof crossings> = [];
  for (const p of m.paths) for (let a = 0; a < p.y.length; a++) {
    if (!p.lvl[a]) continue;
    for (const q of m.paths) for (let b = 0; b < q.y.length; b++) if (!q.lvl[b] && Math.hypot(p.pts[a * 2] - q.pts[b * 2], p.pts[a * 2 + 1] - q.pts[b * 2 + 1]) < 0.8 && p.y[a] - q.y[b] > 4 && !out.some((o) => Math.hypot(o.x - p.pts[a * 2], o.z - p.pts[a * 2 + 1]) < 8)) out.push({ x: p.pts[a * 2], z: p.pts[a * 2 + 1], top: p.y[a], low: q.y[b], up: [p.id, p.cum[a]], down: [q.id, q.cum[b]] });
  }
  return out;
}
const put = (w: World, kind: string, [path, s]: [number, number]) => { const i = w.spawn(ENEMY_INDEX[kind as 'orc'], path, 0, 50, s); w.eLane[i] = 0; pathPoint(w.map.paths[path], s, xz); w.eX[i] = xz.x; w.eZ[i] = xz.z; w.eY[i] = w.map.paths[path].y[pathSeg(w.map.paths[path], s)]; return i; };
const run = (w: World, sec: number, f: () => void = () => {}) => { for (let k = 0; k < sec * 30; k++) { w.tick(1 / 30); w.drain(); f(); } };

test('every road of the rebuilt maps reaches the gate on slopes a foe can walk, without a step', () => each((m, name) => {
  for (const p of m.paths) {
    const n = p.y.length; assert.ok(p.pts[n * 2 - 1] < -64, name);
    for (let k = 1; k < n; k++) {
      if (p.pts[k * 2 + 1] < -52) break; // the fortress plateau
      assert.ok(Math.abs(p.y[k] - p.y[k - 1]) < 1.1, `${name}: a step of ${(p.y[k] - p.y[k - 1]).toFixed(1)} m on road ${p.id} at ${p.pts[k * 2].toFixed(0)}, ${p.pts[k * 2 + 1].toFixed(0)}`);
      if (k > 6) assert.ok(Math.abs(p.y[k] - p.y[k - 6]) / (p.cum[k] - p.cum[k - 6]) < 0.45, `${name}: too steep on road ${p.id} at ${p.pts[k * 2].toFixed(0)}, ${p.pts[k * 2 + 1].toFixed(0)}`);
      if (!p.lvl[k]) assert.ok(heightAt(m, p.pts[k * 2], p.pts[k * 2 + 1]) > CHASM_FLOOR + 10, `${name}: road ${p.id} hangs over the gorge`);
    }
  }
}));

test('the tallest foe fits under every deck', () => {
  const tall = Math.max(...ENEMY_TYPES.map((d) => d.height)) * 1.08;
  each((m, name) => { for (const c of crossings(m)) assert.ok(c.top - DECK_THICK - c.low >= tall, `${name}: ${(c.top - DECK_THICK - c.low).toFixed(1)} m at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}, needs ${tall.toFixed(1)}`); });
});

test('one storey stays as it was: no second surface, and the same answer from every helper', () => {
  for (let l = 0; l < LAYOUTS.length; l++) {
    const m = map(l); if (m.over) continue;
    for (let i = 0; i < 200; i++) { const x = ((i * 37) % 190) - 95, z = ((i * 53) % 190) - 95; assert.equal(floorAt(m, x, z, 3), heightAt(m, x, z)); assert.equal(levelAt(m, x, z), 0); assert.ok(Number.isNaN(overAt(m, x, z))); }
    assert.ok(m.paths.every((p) => p.lvl.every((v) => v === 0)));
  }
});

test('stone stands between the storeys: a blast, a freeze and a chain stay on their own', () => {
  for (const l of NEW) { const m = map(l), c = crossings(m)[0]; if (!c) continue;
    for (const top of [true, false]) {
      const w = new World(m, 3), a = put(w, 'orc', c.up), b = put(w, 'orc', c.down); w.tick(1 / 60);
      const hit = w.nearAt(c.x, (top ? c.top : c.low) + 1, c.z, 6);
      assert.equal(hit.includes(a), top, `${LAYOUTS[l].name}: the one on the deck`); assert.equal(hit.includes(b), !top, `${LAYOUTS[l].name}: the one below`);
      assert.equal(w.eLvl[a], 1); assert.equal(w.eLvl[b], 0);
    }
  }
});

test('what lights up is what it hits: open road yes, through a deck no, inside a hill never', () => {
  for (const l of NEW) { const m = map(l);
    for (const p of m.paths) for (let k = 0; k < p.y.length; k += 5) if (p.lvl[k] && p.y[k] < heightAt(m, p.pts[k * 2], p.pts[k * 2 + 1]) - 2) assert.equal(sightFrom(m, p.pts[k * 2], heightAt(m, p.pts[k * 2], p.pts[k * 2 + 1]), p.pts[k * 2 + 1])[p.id][k], 0, 'in the dark');
    for (const c of crossings(m)) {
      const on = sightFrom(m, c.x + 1, c.top + 3, c.z + 1), k = pathSeg(m.paths[c.down[0]], c.down[1]);
      assert.equal(on[c.down[0]][k], 0, `${LAYOUTS[l].name}: from above the deck nobody sees through it`);
    }
  }
});

test('thrown off a deck they land on the road below, and still find the gate', () => {
  for (const l of NEW) { const m = map(l), c = crossings(m)[0]; if (!c) continue;
    const w = new World(m, 3); w.heroEnabled = false; const i = put(w, 'orc', c.up), p = m.paths[c.up[0]]; pathPoint(p, c.up[1], xz);
    w.eAir[i] = 1; w.eVy[i] = 6; w.eVx[i] = -xz.tz * 9; w.eVz[i] = xz.tx * 9;
    const hp = w.eHp[i]; run(w, 4);
    assert.ok(w.eAlive[i], 'the fall alone does not kill a strong one'); assert.ok(w.eHp[i] < hp, 'it hurts'); assert.equal(w.eAir[i], 0);
    assert.ok(w.eY[i] < c.top - 4, `${LAYOUTS[l].name}: it lies below, at ${w.eY[i].toFixed(1)}`);
    run(w, 260, () => { if (w.eAlive[i]) assert.ok(w.eY[i] > CHASM_FLOOR + 6); }); assert.equal(w.stats.leaked, 1, `${LAYOUTS[l].name}: and walks on`);
  }
});

test('foes keep to the storey they are on all the way, and nobody is lost', () => {
  for (const l of NEW) { const w = new World(map(l), 5); w.heroEnabled = false; w.waveNo = 5; launchWave(w, planWave(5, 5, 0, w.map.rifts, w.map.sharedRoad));
    let worst = 0;
    run(w, 320, () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && !w.eAir[i] && w.ePath[i] >= 0) { const p = w.map.paths[w.ePath[i]]; if (p.pts[w.eSegB[i] * 2 + 1] > -50 && !w.map.bridges.some((b) => Math.hypot(b.x - w.eX[i], b.z - w.eZ[i]) < 26)) worst = Math.max(worst, Math.abs(w.eY[i] - p.y[w.eSegB[i]])); } });
    assert.ok(worst < 4.5, `${LAYOUTS[l].name}: ${worst.toFixed(1)} m off its road`); assert.equal(w.stats.fellToDeath, 0, `${LAYOUTS[l].name}: nobody walks off an edge`); assert.equal(w.aliveCount, 0, `${LAYOUTS[l].name}: everybody arrives`);
  }
});

test('the same seed plays the same game on every rebuilt map', () => {
  for (const l of NEW) { const [a, b] = [0, 1].map(() => { const w = new World(map(l), 9); w.waveNo = 4; launchWave(w, planWave(4, 9, 0, w.map.rifts, w.map.sharedRoad)); run(w, 40); let h = 0; for (let i = 0; i < w.eCount; i++) h += w.eX[i] * 3 + w.eZ[i] + w.eY[i] + w.ePath[i]; return h; }); assert.equal(a, b); }
});

test('the golem walks up a ramp onto a deck, and past below it', () => {
  for (const l of NEW) { const m = map(l), c = crossings(m).at(-1); if (!c) continue;
    for (const [y, at] of [[c.top, c.up], [c.low, c.down]] as const) {
      const w = new World(m, 3); pathPoint(m.paths[at[0]], at[1], xz); assert.ok(w.golemRoute(c.x, c.z, y), `${LAYOUTS[l].name}: a way to ${y.toFixed(1)} m`);
      w.commandHero(c.x, c.z, y); run(w, 70); assert.ok(Math.hypot(w.hero.x - c.x, w.hero.z - c.z) < 3, `${LAYOUTS[l].name}: he is there`); assert.ok(Math.abs(w.hero.y - y) < 1.5, `${LAYOUTS[l].name}: at ${w.hero.y.toFixed(1)}, wanted ${y.toFixed(1)}`);
    }
  }
});

test('good ground to build on beside every crossing', () => each((m, name) => {
  for (const c of crossings(m)) { let n = 0; for (let x = -16; x <= 16; x += 2) for (let z = -16; z <= 16; z += 2) if (Math.hypot(x, z) < 16 && canBuild(m, c.x + x, c.z + z)) n++; assert.ok(n >= 10, `${name}: ${n} places near ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`); }
  for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (canBuild(m, x, z)) { const o = overAt(m, x, z); assert.ok(!(o > heightAt(m, x, z) + 1) && roadAt(m, x, z) < 0.5); }
}));
