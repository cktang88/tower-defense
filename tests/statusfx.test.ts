// Status VFX budget and scaling (no rendering): the biggest-on-screen units get the full set, a warlord gets
// more flame points than a goblin (not bigger ones), and the sprite count stays capped with a whole horde burning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StatusFx, FULL_UNITS, CUE_UNITS, SPRITE_CAP, SFX } from '../src/render/horde/statusfx';
import { MAX_ENEMIES } from '../src/sim/types';

function view() {
  const f = () => new Float32Array(MAX_ENEMIES);
  return { eBurn: f(), eChill: f(), eFrozen: f(), ePoison: f(), eShock: f(), eGrav: f(), eVuln: f(), eBleedN: new Uint8Array(MAX_ENEMIES), eCurse: f(), ePhase: new Uint8Array(MAX_ENEMIES), eY: f() } as any;
}
const kinds = (st: StatusFx, k: number) => { let n = 0; for (let s = 0; s < st.pool.count; s++) if (st.pool.data[s * 12 + 6] === k) n++; return n; };

test('a burning warlord gets more flame points than a burning goblin, at the same flame size', () => {
  const v = view();
  const st = new StatusFx();
  const sizes: number[] = [];
  for (const [i, H] of [[0, 2.4], [1, 8.6]] as const) {
    v.eBurn[i] = 2;
    st.begin(0, 50); st.step(v, i, 0.1);
    st.consider(i, 0, 0, 0, 0, H, 1, 40);
    st.end(v, 1);
    sizes.push(kinds(st, SFX.FLAME));
    v.eBurn[i] = 0;
  }
  assert.ok(sizes[1] >= sizes[0] * 2, `flames goblin ${sizes[0]} warlord ${sizes[1]}`);
});

test('full effects go to the biggest-on-screen units; the horde stays inside the sprite cap', () => {
  const v = view();
  const st = new StatusFx();
  st.begin(0, 0);
  for (let i = 0; i < 8000; i++) {
    v.eBurn[i] = 2; v.eShock[i] = 0.3; v.ePoison[i] = 4;
    st.step(v, i, 0.1);
    // unit 7777 is a huge, near warlord
    const near = i === 7777;
    st.consider(i, i % 90, 0, Math.floor(i / 90), 0, near ? 8.6 : 2.4, near ? 3 : 1, near ? 20 : 60 + (i % 50));
  }
  st.end(v, 1);
  assert.equal(st.stats.full, FULL_UNITS);
  assert.ok(st.stats.cue <= CUE_UNITS);
  assert.ok(st.pool.count <= SPRITE_CAP, `sprites ${st.pool.count}`);
  // the warlord is in the full set: its flames carry its own seed range (many flames near x=7777%90)
  let near = 0;
  for (let s = 0; s < st.pool.count; s++) { const d = st.pool.data; if (d[s * 12 + 6] === SFX.FLAME && Math.abs(d[s * 12] - 7777 % 90) < 3 && Math.abs(d[s * 12 + 2] - Math.floor(7777 / 90)) < 3) near++; }
  assert.ok(near >= 8, `warlord flames ${near}`);
});

test('every status has a cue at the gameplay camera wide enough to see: the body itself carries none', () => {
  const need: [string, number, number][] = [['eBurn', 3, SFX.FLAME], ['eChill', 4, SFX.CRYSTAL], ['ePoison', 4, SFX.VAPOUR], ['eShock', 0.5, SFX.ARC]];
  for (const [key, val, kind] of need) for (const [H, R] of [[2.7, 1.1], [8.6, 3]]) {
    const v = view(), st = new StatusFx(); v[key][0] = val;
    for (let k = 0; k < 20; k++) st.step(v, 0, 0.1);
    const dist = 62, pxPerM = 720 / (2 * Math.tan((38 * Math.PI) / 360) * dist);
    st.begin(0, 50); st.consider(0, 0, 0, 0, 0, H, R, dist); st.end(v, 1);
    let widest = 0;
    for (let q = 0; q < st.pool.count; q++) if (st.pool.data[q * 12 + 6] === kind) widest = Math.max(widest, st.pool.data[q * 12 + 4]);
    const bar = kind === SFX.CRYSTAL ? 5 : 9;
    assert.ok(widest * pxPerM >= bar, `${key} on a ${H} m foe is ${(widest * pxPerM).toFixed(1)} px wide`);
  }
});

test('rime follows the chill stacks', () => {
  const v = view();
  const st = new StatusFx();
  v.eChill[1] = 5;
  for (let k = 0; k < 30; k++) st.step(v, 1, 0.1);
  assert.ok(st.rime[1] > 0.9);
});

test('bleed drips grow with the stacks and a curse is one mark over the head', () => {
  const v = view(), st = new StatusFx();
  const run = (bleed: number, curse: number) => {
    v.eBleedN[0] = bleed; v.eCurse[0] = curse;
    st.begin(0, 50);
    if (st.active(v, 0)) st.consider(0, 0, 0, 0, 0, 2.4, 1, 40);
    st.end(v, 1);
    return [kinds(st, SFX.BLOOD), kinds(st, SFX.HEX), st.pool.count];
  };
  assert.deepEqual(run(0, 0), [0, 0, 0], 'nothing drawn on a healthy foe');
  assert.ok(run(10, 0)[0] > run(1, 0)[0], 'more stacks, more drops');
  assert.deepEqual(run(0, 10).slice(1), [1, 1], 'one small mark, whatever the stacks');
  const d = st.pool.data;
  assert.ok(d[1] > 2.4 && d[1] < 4.2 && d[4] < 1, 'above the head, under a metre wide');
});
