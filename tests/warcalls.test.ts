import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import { LANE_THEMES, planWave, type WavePlan } from '../src/sim/waves';
import { LEVELS, levelPlan } from '../src/game/levels';
import { callFor, presence, type Call } from '../src/warcall/plan';
import { BAR, HIT, HOSTS, LOUD, NEEDS, render, renderAnswer, type Rendered } from '../src/warcall/score';
import { SR, loudness } from '../src/warcall/synth';
import { WarCalls } from '../src/warcall/player';

const KINDS = ENEMY_TYPES.map((d) => d.kind);
const siege = (seed: number, n: number) => Array.from({ length: n }, (_, i) => planWave(i + 1, seed));
const call = (host: EnemyKind, o: Partial<Call> = {}): Call => ({ host, second: null, road: 0, road2: 0, bars: 2, size: 0.6, variant: 0, marks: 0, first: true, boss: host === 'boss', seed: 9, ...o });
/** energy in 0.1 s steps */
const steps = (r: Rendered) => { const N = SR / 10, e: number[] = []; for (let i = 0; i + N <= r.L.length; i += N) { let s = 0; for (let j = i; j < i + N; j++) s += r.L[j] ** 2 + r.R[j] ** 2; e.push(Math.sqrt(s / N)); } return e; };

test('every kind of enemy has three calls and a sign, and every recording they name is there', () => {
  for (const k of KINDS) { assert.equal(HOSTS[k].calls.length, 3, k); for (const n of NEEDS[k]) assert.ok(fs.existsSync(`public/assets/warcalls/${n}.mp3`), `${k}: ${n}`); }
  const files = fs.readdirSync('public/assets/warcalls'), used = new Set(Object.values(NEEDS).flat());
  for (const f of files) assert.ok(used.has(f.replace('.mp3', '')), `${f} is used by nobody`);
  const kb = files.reduce((s, f) => s + fs.statSync(`public/assets/warcalls/${f}`).size, 0) / 1024;
  assert.ok(kb < 1024, `${kb.toFixed(0)} kB of recordings`);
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
  const a = render(call('orc'), {}), b = render(call('orc'), {}); assert.deepEqual(a.L.slice(90000, 91000), b.L.slice(90000, 91000));
});

for (const k of KINDS) test(`${k}: heard at once, a heavy blow in the first 2 to 4 s, neither too loud nor too long, no clicks`, () => {
  for (const variant of [0, 1, 2] as const) {
    const r = render(call(k, { variant, bars: 3 }), {}), e = steps(r), top = Math.max(...e), lk = loudness(r.L, r.R); // coded parts alone: what plays when no recording has loaded
    assert.ok(r.L.length / SR <= 5 * BAR + 1 && r.L.length / SR <= r.end + 1, 'length');
    let p = 0, jump = 0; for (const x of [r.L, r.R]) for (let i = 1; i < x.length; i++) { assert.ok(Number.isFinite(x[i])); p = Math.max(p, Math.abs(x[i])); if (i < 200 || i > x.length - 200) jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); }
    assert.ok(p <= LOUD.peak + 0.001, `peak ${p}`); assert.ok(jump < 0.05, `starts and ends without a click (${jump})`);
    assert.ok(lk <= LOUD.large + 0.5 && lk > LOUD.small - 2, `${lk.toFixed(1)} LUFS`);
    assert.ok(Math.max(...e.slice(0, 5)) > top * 0.01, `variant ${variant} says nothing in its first half second`);
    const near = Math.max(...e.slice(HIT * 10, HIT * 10 + 10)), before = e.slice(0, HIT * 10 - 3).reduce((a, b) => a + b, 0) / (HIT * 10 - 3);
    assert.ok(near > before * 1.5, `variant ${variant}: the blow at ${HIT} s stands out (${(near / before).toFixed(1)}x)`);
    assert.ok(e[e.length - 1] < top * 0.1, 'dies away');
  }
  const s = renderAnswer(call(k), {}); assert.ok(s.L.length / SR < 4 && loudness(s.L, s.R) < LOUD.large);
});

test('the side a host comes from is heard', () => {
  const side = (s: number) => { const r = render(call('orc'), {}, s); let l = 0, q = 0; for (let i = 0; i < r.L.length; i++) { l += r.L[i] ** 2; q += r.R[i] ** 2; } return 10 * Math.log10(q / l); };
  assert.ok(side(1) > 3 && side(-1) < -3);
});

// ------------------------------------------------------------------ when it plays
function stage(o: { volume?: number; make?: () => Promise<Rendered | null> } = {}) {
  const started: number[] = [], stopped: number[] = [], horns: string[] = [], hushes: number[] = []; let made = 0;
  const node = () => ({ gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, pan: { value: 0 }, connect(x: unknown) { return x; }, disconnect() {}, start(_t: number, from: number) { started.push(from); }, stop() { stopped.push(1); }, onended: null, buffer: null });
  const ctx = { currentTime: 0, createGain: node, createStereoPanner: node, createBufferSource: node };
  const sfx = { ctx, volume: o.volume ?? 0.6, warBus: {}, play: (k: string) => horns.push(k), hush: (t: number) => hushes.push(t) };
  (globalThis as { AudioBuffer?: unknown }).AudioBuffer = class { duration: number; constructor(q: { length: number }) { this.duration = q.length / SR; } copyToChannel() {} };
  const calls = new WarCalls(sfx as never, { side: () => 0, beat() {} }, async () => { made++; return o.make ? o.make() : { L: new Float32Array(SR * 10), R: new Float32Array(SR * 10), end: 9, hits: [3] }; });
  const plans = new Map<number, WavePlan>(), planFor = (n: number) => plans.get(n) ?? plans.set(n, planWave(n, 3)).get(n)!;
  const g = { run: { seed: 3, level: null as string | null, phase: 'build', wave: 0, greed: 0, endless: false, plan: planFor(1) }, map: { rifts: 3 }, level: undefined, speed: 1, paused: false, resumed: false, planFor, get nextWaveNumber() { return this.run.wave + 1; } };
  const go = async (sec: number) => { for (let t = 0; t < sec; t += 0.1) { ctx.currentTime += 0.1; calls.frame(g as never, true, 0.1); await null; await null; await null; await null; } };
  const wave = (n: number) => { g.run.phase = 'wave'; g.run.wave = n; g.run.plan = planFor(n); };
  return { g, go, wave, started, stopped, horns, hushes, made: () => made };
}
test('it starts within 0.3 s of the wave, the music waits for its end, and an early wave gets the short answer without silencing the music', async () => {
  const s = stage(); await s.go(3); assert.equal(s.started.length, 0); assert.equal(s.made(), 2, 'made ahead, while building');
  s.wave(1); await s.go(0.3); assert.deepEqual(s.started, [0]); assert.equal(s.hushes.length, 1); assert.equal(s.horns.length, 0);
  await s.go(8); s.wave(2); await s.go(0.4); assert.equal(s.started.length, 2, 'the next one overlaps'); assert.ok(s.hushes.at(-1)! < 12, 'and the band comes back at once');
});
test('a pause holds it and it goes on where it was; a wave won early ends it', async () => {
  const s = stage(); await s.go(2); s.wave(1); await s.go(4); s.g.paused = true; await s.go(5); assert.equal(s.started.length, 1); assert.equal(s.stopped.length, 1);
  s.g.paused = false; await s.go(0.3); assert.equal(s.started.length, 2); assert.ok(Math.abs(s.started[1] - 3.9) < 0.3, `${s.started[1]}`);
  s.g.run.phase = 'build'; await s.go(0.2); assert.equal(s.stopped.length, 2);
});
test('muted: nothing is loaded, made or played; without a worker the old horn sounds', async () => {
  const s = stage({ volume: 0 }); await s.go(3); s.wave(1); await s.go(2); assert.equal(s.made() + s.started.length + s.horns.length, 0);
  const q = stage({ make: async () => null }); await q.go(2); q.wave(1); await q.go(1); assert.deepEqual(q.horns, ['horn']); assert.equal(q.started.length, 0);
});
