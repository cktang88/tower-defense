import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import { LANE_THEMES, planWave, type WavePlan } from '../src/sim/waves';
import { LEVELS, levelPlan } from '../src/game/levels';
import { callFor, presence, type Call } from '../src/warcall/plan';
import { CLIPS, HORNS, HOSTS, SIGN, needs, score, sign, type Clip } from '../src/warcall/score';
import { SR, loudness, valley } from '../src/warcall/render';
import { WarCalls, type Made } from '../src/warcall/player';

const KINDS = ENEMY_TYPES.map((d) => d.kind);
const siege = (seed: number, n: number) => Array.from({ length: n }, (_, i) => planWave(i + 1, seed));
const call = (host: EnemyKind, o: Partial<Call> = {}): Call => ({ host, second: null, road: 0, road2: 0, bars: host === 'boss' ? 5 : 4, size: 0.6, variant: 0, marks: 0, first: true, boss: host === 'boss', seed: 9, ...o });
const V = [0, 1, 2] as const, file = (n: string) => `public/assets/warcalls/${n}.mp3`;

test('only horns and drums, every recording there and used, and small enough to fetch in passing', () => {
  const files = fs.readdirSync('public/assets/warcalls').map((f) => f.replace('.mp3', '')).sort();
  assert.deepEqual(files, Object.keys(CLIPS).sort(), 'a voice or a creature among them would show here');
  const used = new Set<Clip>(KINDS.flatMap((k) => [...V.flatMap((variant) => needs(score(call(k, { variant, size: 1 })))), SIGN[k].clip])); assert.equal(used.size, files.length, files.filter((f) => !used.has(f as Clip)).join());
  assert.ok(files.reduce((s, f) => s + fs.statSync(file(f)).size, 0) < 1.5 * 1024 * 1024);
  const credits = fs.readFileSync('docs/research/assets.md', 'utf8'), src = fs.readFileSync('tools/warcalls/bank.py', 'utf8');
  for (const id of new Set([...src.matchAll(/fs\/(\d+)\.mp3/g)].map((m) => m[1]))) assert.ok(credits.includes(id), `Freesound ${id} has no line in docs/research/assets.md`);
});

test('the call is that of the wave\'s main host: the theme of a road that carries half the wave, the lord of a boss wave', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const plans = siege(seed, 21);
    plans.forEach((p, i) => {
      const c = callFor(plans.slice(0, i + 1), seed), main = p.lanes.find((l) => l.main);
      if (p.boss) assert.ok(c.host === 'boss' || c.host === 'juggernaut', `wave ${p.number}: ${c.host}`);
      else if (main?.theme) assert.ok(c.host in LANE_THEMES[main.theme].kinds || p.lanes.some((l) => l.kind === c.host && l.count > main.count / 3), `seed ${seed} wave ${p.number}: ${main.name}, but ${c.host} call`);
      assert.equal(c.host, presence(p)[0].kind);
      assert.notEqual(c.second, c.host);
    });
  }
  for (const l of LEVELS) for (let n = 1; n <= l.waves.length; n++) assert.ok(callFor(Array.from({ length: n }, (_, i) => levelPlan(l, i + 1)), l.seed).host, `${l.id} ${n}`);
});

test('the same run gives the same calls; a host that returns plays another and a shorter one', () => {
  const plans = siege(5, 21), all = plans.map((_, i) => callFor(plans.slice(0, i + 1), 5));
  assert.deepEqual(siege(5, 21).map((_, i, p) => callFor(p.slice(0, i + 1), 5)), all);
  const by = new Map<EnemyKind, Call[]>(); for (const c of all) by.set(c.host, [...(by.get(c.host) ?? []), c]);
  for (const [k, cs] of by) for (let i = 1; i < cs.length; i++) { assert.notEqual(cs[i].variant, cs[i - 1].variant, k); assert.ok(!cs[i].first); }
  assert.ok(all.filter((c) => c.bars <= 3).length >= 6, 'most calls late in a run are short ones');
  assert.deepEqual(score(call('orc')), score(call('orc')));
});

for (const k of KINDS) test(`${k}: a horn from afar, an army that comes nearer, one blow, 7 to 15 s`, () => {
  const heard = new Set<string>();
  for (const variant of V) for (const bars of [2, 4] as const) {
    const s = score(call(k, { variant, bars, boss: k === 'boss' })), T = Math.max(...s.hits), before = s.notes.filter((n) => n.t < T - 0.3), at = s.notes.filter((n) => Math.abs(n.t - T) < 0.06);
    assert.ok(s.end > 6 && s.end < 15 && s.length < 18, `music back at ${s.end.toFixed(1)}, silent at ${s.length.toFixed(1)}`);
    assert.ok(s.notes[0].t < 0.6, 'heard at once');
    if (k !== 'burrower') assert.ok(before.some((n) => HORNS.has(n.clip)) && at.some((n) => HORNS.has(n.clip)), 'horns first and last'); else assert.ok(!s.notes.some((n) => HORNS.has(n.clip)), 'the ground has no horn');
    assert.ok(Math.max(...at.map((n) => n.near)) > s.notes[0].near + 0.3, 'it comes nearer');
    for (const n of s.notes) assert.ok(n.gain > 0 && n.gain < 2.6 && n.rate > 0.6 && n.rate < 1.45 && n.t >= 0, JSON.stringify(n)); // no recording stretched into a cartoon
    if (bars === 4) heard.add(JSON.stringify(s.notes.map((n) => [n.clip, n.t.toFixed(1)])));
  }
  assert.equal(heard.size, 3);
  const small = score(call(k, { size: 0.1, boss: false })), big = score(call(k, { size: 1, boss: false })); assert.ok(big.notes.length > small.notes.length, 'a larger wave has more of everything');
  assert.ok(sign(call(k)).length < 9.5 && sign(call(k)).notes.filter((n) => HORNS.has(n.clip)).length <= 1);
});

test('the valley answers and dies away, both ears alike in strength; loudness is measured as the standard says', () => {
  const [L, R] = valley(), e = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = Math.floor(a * SR); i < b * SR; i++) s += x[i] ** 2; return s; };
  assert.ok(e(L, 0, 1) > 10 * e(L, 2.2, 3.2)); const side = 10 * Math.log10(e(L, 0, 3.2) / e(R, 0, 3.2)); assert.ok(Math.abs(side) < 2, `${side}`);
  const sine = Float32Array.from({ length: SR * 4 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 997 * i) / SR)); assert.ok(Math.abs(loudness(sine, sine) - -20) < 0.2, `${loudness(sine, sine)}`); // both channels at -20 dBFS peak read -20 LUFS
});

// ------------------------------------------------------------------ when it plays
function stage(o: { volume?: number; make?: () => Promise<Made | null> } = {}) {
  const started: number[] = [], stopped: number[] = [], horns: string[] = [], ducks: [number, number, number][] = []; let made = 0;
  const node = () => ({ gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, pan: { value: 0 }, connect(x: unknown) { return x; }, disconnect() {}, start(_t: number, from: number) { started.push(from); }, stop() { stopped.push(1); }, onended: null, buffer: null });
  const ctx = { currentTime: 0, createGain: node, createStereoPanner: node, createBufferSource: node };
  const sfx = { ctx, volume: o.volume ?? 0.6, warBus: {}, called: 0, play: (k: string) => horns.push(k), duck: (a: number, s: number) => ducks.push([ctx.currentTime, a, s]) };
  const calls = new WarCalls(sfx as never, { side: () => 0, beat() {} }, async () => { made++; return o.make ? o.make() : { buf: { duration: 10 } as AudioBuffer, end: 9, hits: [3] }; });
  const plans = new Map<number, WavePlan>(), planFor = (n: number) => plans.get(n) ?? plans.set(n, planWave(n, 3)).get(n)!;
  const g = { run: { seed: 3, level: null as string | null, phase: 'build', wave: 0, greed: 0, endless: false, plan: planFor(1) }, map: { rifts: 3 }, level: undefined, speed: 1, paused: false, resumed: false, planFor, get nextWaveNumber() { return this.run.wave + 1; } };
  const go = async (sec: number) => { for (let t = 0; t < sec - 0.01; t += 0.1) { ctx.currentTime += 0.1; calls.frame(g as never, true, 0.1); await null; await null; await null; await null; } };
  const wave = (n: number) => { g.run.phase = 'wave'; g.run.wave = n; g.run.plan = planFor(n); };
  return { g, go, wave, started, stopped, horns, ducks, now: () => ctx.currentTime, made: () => made };
}
test('it starts within 0.3 s of the wave and the music steps back until its end', async () => {
  const s = stage(); await s.go(3); assert.equal(s.started.length, 0); assert.equal(s.made(), 2, 'made ahead, while building');
  s.wave(1); await s.go(0.3); assert.deepEqual(s.started, [0]); const t0 = s.now(); await s.go(12);
  const last = s.ducks.at(-1)!; assert.ok(s.ducks[0][1] >= 0.7 && s.ducks[0][0] <= t0); assert.ok(Math.abs(last[0] + last[2] - t0 - 9) < 0.8, 'and is back when the call is over'); assert.equal(s.horns.length, 0, 'the old synthetic horn is gone');
});
test('waves called one after another: one full call, one short horn, then nothing until it has been quiet', async () => {
  const s = stage(); await s.go(3); s.wave(1); await s.go(7); s.wave(2); await s.go(0.4); assert.equal(s.started.length, 2); assert.ok(s.ducks.at(-1)![1] < 0.5, 'the short one lowers the music only a little');
  await s.go(5); s.wave(3); await s.go(1); s.wave(4); await s.go(1); assert.equal(s.started.length, 2); await s.go(12); s.wave(5); await s.go(1); assert.equal(s.started.length, 3);
});
test('a pause holds it and it goes on where it was; a wave won early ends it', async () => {
  const s = stage(); await s.go(2); s.wave(1); await s.go(4); s.g.paused = true; await s.go(5); assert.equal(s.started.length, 1); assert.equal(s.stopped.length, 1); const n = s.ducks.length;
  await s.go(2); assert.equal(s.ducks.length, n, 'the music is free during a pause');
  s.g.paused = false; await s.go(0.3); assert.equal(s.started.length, 2); assert.ok(Math.abs(s.started[1] - 3.9) < 0.3, `${s.started[1]}`);
  s.g.run.phase = 'build'; await s.go(0.2); assert.equal(s.stopped.length, 2);
});
test('muted: nothing is loaded, made or played; where it cannot be made the wave begins without it', async () => {
  const s = stage({ volume: 0 }); await s.go(3); s.wave(1); await s.go(2); assert.equal(s.made() + s.started.length + s.horns.length, 0);
  const q = stage({ make: async () => null }); await q.go(2); q.wave(1); await q.go(1); assert.equal(q.horns.length + q.started.length, 0);
});
