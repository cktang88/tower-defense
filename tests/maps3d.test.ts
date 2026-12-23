// Maps whose roads run above each other, or part and meet again (docs/design/maps.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, floorAt, heightAt, levelAt, overAt, pathPoint, pathSeg, roadAt, sightFrom, LAYOUTS, CHASM_FLOOR, DECK_THICK, type MapData } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_TYPES, ENEMY_INDEX } from '../src/sim/enemies';
import { planWave, launchWave } from '../src/sim/waves';
import { METEOR_BLAST, METEORS } from '../src/game/powers';

const L = Object.fromEntries(LAYOUTS.map((l, i) => [l.name, i]));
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

test('what lights up is what it hits: open road yes, through a deck no', () => {
  for (const l of NEW) { const m = map(l);
    for (const c of crossings(m)) {
      const on = sightFrom(m, c.x + 1, c.top + 3, c.z + 1), k = pathSeg(m.paths[c.down[0]], c.down[1]);
      assert.equal(on[c.down[0]][k], 0, `${LAYOUTS[l].name}: from above the deck nobody sees through it`);
    }
  }
});

test('thrown off a deck they land on the road below, and still find the gate', () => {
  for (const l of NEW) { const m = map(l), c = crossings(m)[0]; if (!c) continue;
    const w = new World(m, 3); const i = put(w, 'orc', c.up), p = m.paths[c.up[0]]; pathPoint(p, c.up[1], xz);
    w.eAir[i] = 1; w.eVy[i] = 6; w.eVx[i] = -xz.tz * 9; w.eVz[i] = xz.tx * 9;
    const hp = w.eHp[i]; run(w, 4);
    assert.ok(w.eAlive[i], 'the fall alone does not kill a strong one'); assert.ok(w.eHp[i] < hp, 'it hurts'); assert.equal(w.eAir[i], 0);
    assert.ok(w.eY[i] < c.top - 4, `${LAYOUTS[l].name}: it lies below, at ${w.eY[i].toFixed(1)}`);
    run(w, 260, () => { if (w.eAlive[i]) assert.ok(w.eY[i] > CHASM_FLOOR + 6); }); assert.equal(w.stats.leaked, 1, `${LAYOUTS[l].name}: and walks on`);
  }
});

test('foes keep to the storey they are on all the way, and nobody is lost', () => {
  for (const l of NEW) { const w = new World(map(l), 5); w.waveNo = 5; launchWave(w, planWave(5, 5, 0, w.map.rifts, w.map.sharedRoad));
    let worst = 0;
    run(w, 320, () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && !w.eAir[i] && w.ePath[i] >= 0) { const p = w.map.paths[w.ePath[i]]; if (p.pts[w.eSegB[i] * 2 + 1] > -50 && !w.map.bridges.some((b) => Math.hypot(b.x - w.eX[i], b.z - w.eZ[i]) < 26)) worst = Math.max(worst, Math.abs(w.eY[i] - p.y[w.eSegB[i]])); } });
    assert.ok(worst < 4.5, `${LAYOUTS[l].name}: ${worst.toFixed(1)} m off its road`); assert.equal(w.stats.fellToDeath, 0, `${LAYOUTS[l].name}: nobody walks off an edge`); assert.equal(w.aliveCount, 0, `${LAYOUTS[l].name}: everybody arrives`);
  }
});

test('the same seed plays the same game on every rebuilt map', () => {
  for (const l of NEW) { const [a, b] = [0, 1].map(() => { const w = new World(map(l), 9); w.waveNo = 4; launchWave(w, planWave(4, 9, 0, w.map.rifts, w.map.sharedRoad)); run(w, 40); let h = 0; for (let i = 0; i < w.eCount; i++) h += w.eX[i] * 3 + w.eZ[i] + w.eY[i] + w.ePath[i]; return h; }); assert.equal(a, b); }
});

test('good ground to build on beside every crossing', () => each((m, name) => {
  for (const c of crossings(m)) { let n = 0; for (let x = -16; x <= 16; x += 2) for (let z = -16; z <= 16; z += 2) if (Math.hypot(x, z) < 16 && canBuild(m, c.x + x, c.z + z)) n++; assert.ok(n >= 10, `${name}: ${n} places near ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`); }
  for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (canBuild(m, x, z)) { const o = overAt(m, x, z); assert.ok(!(o > heightAt(m, x, z) + 1) && roadAt(m, x, z) < 0.5); }
}));

const BRAID = L['The Braid'], fork = () => map(BRAID).forks[0];
/** a good place for a wall on route k, some metres past the fork */
const wallAt = (w: World, k: number, past = 30) => { const p = w.map.paths[k]; for (let s = fork().s + past; s < p.length - 40; s += 2) { pathPoint(p, s, xz); const y = p.y[pathSeg(p, s)]; if (w.canBarricade(xz.x, xz.z, y + 1)) return { x: xz.x, z: xz.z, y: y + 1 }; } throw new Error('no place for a wall'); };
const wave = (w: World, f: () => void, sec = 90) => { w.waveNo = 5; launchWave(w, planWave(5, 7, 0, w.map.rifts, w.map.sharedRoad)); run(w, sec, f); };

test('a fork: both ways about as long, and the horde goes half and half', () => {
  each((m, name) => { for (const f of m.forks) { const [a, b] = f.routes.map((k) => m.paths[k].length); assert.ok(Math.abs(a - b) / f.join < 0.16, `${name}: ${a.toFixed(0)} m and ${b.toFixed(0)} m`); } });
  const w = new World(map(BRAID), 7), n = [0, 0], seen = new Set<number>();
  wave(w, () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0 && !seen.has(i)) { seen.add(i); n[w.ePath[i] >= w.map.rifts ? 1 : 0]++; } });
  assert.ok(n[0] + n[1] > 60 && n[0] / (n[0] + n[1]) > 0.4 && n[0] / (n[0] + n[1]) < 0.6, n.join(' and '));
});

test('a wall across one way sends everybody down the other; across both, they break through', () => {
  for (const shut of [0, 1]) {
    const w = new World(map(BRAID), 7), at = wallAt(w, shut ? w.map.rifts : 0), b = w.placeBarricade(at.x, at.z, 1e6, at.y);
    let wrong = 0, right = 0;
    wave(w, () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0 && w.eS[i] > fork().s + 12 && w.eS[i] < fork().s + 60) { if ((w.ePath[i] >= w.map.rifts ? 1 : 0) === shut) wrong++; else right++; } });
    assert.ok(right > 100 && wrong === 0, `way ${shut} shut: ${right} right, ${wrong} wrong`); assert.equal(b.hp, 1e6);
  }
  // what the barricade says before it is placed
  const q = new World(map(BRAID), 7), west = wallAt(q, 0), east = wallAt(q, q.map.rifts), trunk = pathPoint(q.map.paths[0], fork().s - 20, xz);
  assert.equal(q.barsWay(trunk.x, trunk.z, NaN), 'none'); assert.equal(q.barsWay(west.x, west.z, west.y), 'turns'); assert.equal(q.barsWay(east.x, east.z, east.y), 'turns');
  q.placeBarricade(west.x, west.z, 1e6, west.y); q.tick(1 / 30); q.drain(); assert.equal(q.barsWay(east.x, east.z, east.y), 'last');
  const w = new World(map(BRAID), 7); for (const k of [0, w.map.rifts]) { const at = wallAt(w, k); w.placeBarricade(at.x, at.z, 60, at.y); }
  wave(w, () => {}, 200); assert.equal(w.barricades.length, 0, 'both walls fall'); assert.ok(w.stats.leaked > 0);
});

test('off the high ledge of The Braid it goes into the gorge', () => {
  const m = map(BRAID), p = m.paths[m.rifts]; const deep = Array.from(p.lvl.keys()).filter((q) => p.lvl[q] && heightAt(m, p.pts[q * 2], p.pts[q * 2 + 1]) < CHASM_FLOOR + 5), k = deep[deep.length >> 1];
  const w = new World(m, 3); const i = put(w, 'orc', [p.id, p.cum[k]]); pathPoint(p, p.cum[k], xz);
  w.eAir[i] = 1; w.eVy[i] = 4; w.eVx[i] = -xz.tz * 13; w.eVz[i] = xz.tx * 13; run(w, 6);
  assert.equal(w.eAlive[i], 0); assert.equal(w.stats.fellToDeath, 1);
});

test('towers only scratch a bridge; a cast of Meteors on it brings it down', () => {
  const m = map(BRAID), w = new World(m, 3), br = m.bridges[0], blast = (id: number, n: number, r: number) => { for (let k = 0; k < n; k++) w.explode(br.x, 0, br.z, r, 0, 'fire', id, 1, 0, false); };
  let at: { x: number; z: number } | null = null; for (let x = -60; x < 60 && !at; x += 3) for (let z = -40; z < 60 && !at; z += 3) if (canBuild(m, x, z)) at = { x, z };
  const t = w.placeTower({ delivery: 'cannon', element: 'fire', mods: [], when: 'none', what: 'nova' }, at!.x, at!.z)!;
  blast(t.id, 200, 5); assert.equal(w.bridgeDown[0], 0, 'two hundred orbs'); assert.ok(w.bridgeHp[0] < w.bridgeMax[0]);
  w.mendBridges(); assert.equal(w.bridgeHp[0], w.bridgeMax[0], 'whole again for the next wave');
  blast(0, METEORS, METEOR_BLAST); assert.ok(w.bridgeDown[0] > 0, 'the power');
});

test('no fall is a short cut: thrown onto a stretch nearer to the gate, they run back up the road and are no earlier', () => {
  let short = 0, seen = 0;
  for (const l of NEW) for (const p of map(l).paths) for (let k = 4; k < p.lvl.length - 4; k += 5) {
    if (!p.lvl[k] && !(l === L['The Descent'] && k % 2 && p.y[k] > 6)) continue; // and off the road round the mountain
    for (const side of [-1, 1]) {
      const w = new World(map(l), 3), i = put(w, 'orc', [p.id, p.cum[k]]), left = (): number => w.map.paths[w.ePath[i]].length - w.eS[i], from = left(), P = pathPoint(p, p.cum[k], { x: 0, z: 0, tx: 0, tz: 0 });
      w.eHp[i] = w.eMaxHp[i] = 1e6; w.eAir[i] = 1; w.eVy[i] = 7; w.eVx[i] = -P.tz * side * 9; w.eVz[i] = P.tx * side * 9;
      while (w.eAlive[i] && w.eAir[i]) { w.tick(1 / 30); w.drain(); }
      if (!w.eAlive[i]) continue; // into the gorge
      seen++; const won = from - left(); if (won <= 3) continue;
      // what counts is when it reaches the gate: on its way back, between two roads, it is counted now to one and now to the other
      short++; const t0 = w.time, x = w.eX[i], z = w.eZ[i], speed = w.eSpeed[i]; let moved = 0, still = 0;
      while (w.eAlive[i] && w.time - t0 < 150) { w.tick(1 / 30); w.drain(); moved = Math.max(moved, Math.hypot(w.eX[i] - x, w.eZ[i] - z)); if (moved < 1) still++; }
      assert.ok(still < 90, `${l}: stood still for ${(still / 30).toFixed(1)} s`);
      const late = w.time - t0 - from / speed; assert.ok(!w.eAlive[i], 'never got there');
      assert.ok(late > -2 - (0.1 * won) / speed, `${l} road ${p.id} at ${p.cum[k].toFixed(0)}: ${won.toFixed(0)} m won, at the gate ${(-late).toFixed(1)} s early`);
    }
  }
  assert.ok(seen > 20 && short > 0, `${seen} falls, ${short} of them ahead`);
});

test('a black hole throws nobody on towards the gate, and who has landed stands where its progress says', () => {
  for (const l of [L['The Coil'], L['The Descent'], L['The Braid']]) {
    let n = 0, ahead = 0, off = 0; const m = map(l), P = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const p of m.paths.slice(0, 2)) for (let at = 30; at < p.length - 40; at += 23) {
      const w = new World(m, 3), left = (i: number): number => m.paths[w.ePath[i]].length - w.eS[i], foes: number[] = [], from: number[] = [];
      for (let k = 0; k < 6; k++) { const i = put(w, 'goblin', [p.id, at - k * 1.5]); w.eHp[i] = w.eMaxHp[i] = 1e6; foes.push(i); from.push(left(i)); }
      pathPoint(p, at + 5, P); w.singularity(P.x, p.y[pathSeg(p, at + 5)] + 3.5, P.z, 9, 1.2, 0, 0); // it lies ahead of them, and drags them on
      const flew = new Uint8Array(6), done = new Uint8Array(6);
      for (let t = 0; t < 150; t++) {
        w.tick(1 / 30); w.drain();
        foes.forEach((i, k) => {
          if (done[k] || !w.eAlive[i]) return;
          if (w.eAir[i]) { flew[k] = 1; return; }
          if (!flew[k] || t < 40) return;
          done[k] = 1; n++;
          if (from[k] - left(i) > 4) ahead++; // it may have walked a step before it was seized
          const q = m.paths[w.ePath[i]]; pathPoint(q, w.eS[i], P);
          const d = Math.hypot(P.x - w.eX[i], P.z - w.eZ[i]); let best = 1e9;
          for (let r = 0; r < q.length; r++) { pathPoint(q, r, P); if (Math.abs(q.y[pathSeg(q, r)] - w.eY[i]) < 3) best = Math.min(best, Math.hypot(P.x - w.eX[i], P.z - w.eZ[i])); }
          if (d - best > 5) off++;
        });
      }
    }
    assert.ok(n > 60, `${l}: only ${n} thrown`);
    assert.ok(ahead <= n * 0.01, `${l}: ${ahead} of ${n} landed ahead`); assert.ok(off <= n * 0.02, `${l}: ${off} of ${n} landed away from where their progress says`);
  }
});

test('The Descent: from the usual camera no more than a twentieth of the road lies behind the mountain or under its viaducts', () => {
  const rise = Math.sin(0.98), back = Math.cos(0.98);
  for (const seed of SEEDS) { const m = map(L['The Descent'], seed); let n = 0, hill = 0, deck = 0;
    for (const p of m.paths) for (let k = 0; k < p.y.length; k++) {
      const x = p.pts[k * 2], z = p.pts[k * 2 + 1]; if (Math.max(Math.abs(x), Math.abs(z)) > 86 || z < -60) continue;
      n++;
      for (let t = 1; z + back * t < 100; t += 0.5) { const zz = z + back * t, y = p.y[k] + 1.1 + rise * t, o = overAt(m, x, zz); if (heightAt(m, x, zz) > y) { hill++; break; } if (t > 3 && o > y && o - DECK_THICK < y) { deck++; break; } }
    }
    assert.ok(hill / n < 0.05 && deck / n < 0.05, `seed ${seed}: ${((100 * hill) / n).toFixed(1)}% behind ground, ${((100 * deck) / n).toFixed(1)}% under a deck`);
  }
});
