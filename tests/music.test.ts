// The soundtrack: which piece when, how long it stays, that nothing starts twice or stops the game, and that every file is there and credited.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Director, HOLD, border, sceneOf, type Look } from '../src/music/director';
import { CUES, FILES, PARTS, at, barOf, part, type FileId, type PartId, type Scene } from '../src/music/pieces';
import { Music } from '../src/music/player';

const DIR = 'public/assets/music';
test('every file is there, small, whole frames without a reservoir, used and credited', () => {
  const files = fs.readdirSync(DIR), used = new Set(Object.values(CUES).flatMap((c) => c.parts).map((p) => part(p).file));
  assert.deepEqual(files.sort(), Object.keys(FILES).map((f) => `${f}.mp3`).sort());
  for (const f of files) {
    const b = fs.readFileSync(`${DIR}/${f}`), id = f.slice(0, -4) as FileId; assert.ok(b.length < 2.55e6, `${f} ${b.length}`); assert.ok(used.has(id), `${f} is never played`);
    // MPEG 1 layer III, 44.1 kHz; the first two bytes after the header say how far a frame reaches back into the ones before: never
    let i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]), n = 0; const kb = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128];
    for (; i + 6 < b.length; n++) { assert.equal(b[i], 0xff, `${f} frame ${n}`); assert.equal((b[i + 2] >> 2) & 3, 0); assert.equal((b[i + 4] << 1) | (b[i + 5] >> 7), 0, `${f} frame ${n} leans on another`); i += Math.floor((144000 * kb[b[i + 2] >> 4]) / 44100) + ((b[i + 2] >> 1) & 1); }
    const sec = (n * 1152) / 44100;
    for (const [k, p] of Object.entries(PARTS)) if (p.file === id) { const q = part(k as PartId); assert.ok(at(id, q.end) + (q.blend ?? 0) < sec, `${k} ends in its file`); assert.ok(at(id, q.enter) >= 0); if (q.back !== undefined) assert.ok(q.end - q.back >= 16, `${k}: a loop of ${q.end - q.back} bars`); }
  }
  assert.equal(new Set(files.map((f) => f.replace('-calm', ''))).size, 12, 'all twelve pieces');
  for (const doc of ['public/credits.txt', 'README.md', 'docs/CREDITS.md', 'docs/research/assets.md']) {
    const t = fs.readFileSync(doc, 'utf8'); assert.match(t, /Lennart Hassels/, doc); assert.match(t, /creativecommons\.org\/licenses\/by\/4\.0/, doc); assert.match(t, /freemusicarchive\.org\/music\/lennart-hassels/, doc); assert.match(t, /shortened/i, doc);
    for (const w of ['Musica Immortalium', 'These Forlorn Lands', 'The Ragged Coast', 'Ancestries & Origins', 'The Iron Vow', 'Caravan', 'Ancient Monolith', 'The Broken', 'False Overseer', 'Betrayal', 'New Beginnings', 'Safe Haven']) assert.ok(t.includes(w), `${doc}: ${w}`);
  }
});

const look = (o: Partial<Look>): Look => ({ screen: 'game', book: false, forge: false, phase: 'build', biome: 'barrows', boss: null, alive: 0, coming: 0, total: 200, lost: 0, ...o });
test('each moment has its music', () => {
  const s = (o: Partial<Look>, was: Scene | null = null) => sceneOf(look(o), was);
  assert.deepEqual([s({ screen: 'menu' }), s({ screen: 'menu', book: true }), s({ screen: 'settings' }), s({ screen: 'maps' }), s({ screen: 'campaign' })], ['title', 'guide', 'title', 'map', 'map']);
  assert.deepEqual([s({}), s({ biome: 'frost' }), s({ biome: 'inferno', phase: 'draft' }), s({ forge: true })], ['barrows', 'frost', 'inferno', 'forge']);
  const w = { phase: 'wave' };
  assert.equal(s({ ...w, coming: 150 }), 'light', 'nobody has come yet'); assert.equal(s({ ...w, alive: 50, coming: 100, forge: true }), 'light');
  assert.equal(s({ ...w, alive: 130, coming: 10 }), 'heavy'); assert.equal(s({ ...w, alive: 60, coming: 10 }, 'heavy'), 'heavy', 'it does not flicker'); assert.equal(s({ ...w, alive: 40, coming: 10 }, 'heavy'), 'light');
  assert.equal(s({ ...w, alive: 40, coming: 10, lost: 0.2 }), 'heavy', 'the Heart is being hit'); assert.equal(s({ ...w, alive: 12 }), 'last');
  assert.deepEqual([s({ ...w, boss: 'boss', alive: 1 }), s({ ...w, boss: 'juggernaut' }), s({ phase: 'victory' }), s({ phase: 'defeat' })], ['warlord', 'boss', 'victory', 'defeat']);
});

/** plays scenes on the director alone: [second, scene]; answers what began and when */
function play(plan: [number, Scene][], until: number) {
  const d = new Director(), out: [number, PartId, number][] = []; let began = 0, from = 0;
  for (let t = 0; t < until; t += 0.5) { const c = d.next(plan.filter((p) => p[0] <= t).at(-1)![1], t); if (c) { d.took(c, t, d.playing ? from + t - began : undefined); began = t; from = c.from; out.push([t, c.part, +c.from.toFixed(1)]); } }
  return out;
}
test('a scene stays for twenty seconds, unless a boss comes or the run ends; a building piece goes on where it was', () => {
  assert.deepEqual(play([[0, 'barrows'], [5, 'light'], [9, 'barrows']], 60).map((x) => x[1]), ['forlorn'], 'a wave of four seconds changes nothing');
  const a = play([[0, 'barrows'], [40, 'light'], [48, 'last'], [50, 'barrows']], 90);
  assert.deepEqual(a.map((x) => x[1]), ['forlorn', 'monolith', 'forlorn']); assert.equal(a[2][0], 40 + HOLD);
  const bars = (a[2][2] - at('these-forlorn-lands', 0)) / barOf('these-forlorn-lands'); assert.ok(a[2][2] > 25 && a[2][2] <= 40, `${a[2][2]}`); assert.ok(Math.abs(bars / 4 - Math.round(bars / 4)) < 0.02, 'on a phrase');
  assert.deepEqual(play([[0, 'light'], [3, 'warlord'], [6, 'defeat'], [9, 'title'], [11, 'barrows']], 20).map((x) => x[0]), [0, 3, 6, 9, 11], 'these do not wait');
  assert.deepEqual(play([[0, 'barrows'], [30, 'forge'], [33, 'barrows']], 60).length, 1, 'a look into the Forge');
});
test('two building pieces take turns, an ending is followed by silence or a calm piece, and borders lie on bars', () => {
  const d = new Director(), go = (c: ReturnType<Director['after']>, t: number) => d.took(c!, t);
  go(d.next('frost', 0), 0); assert.equal(d.playing, 'ancestries'); go(d.after(), 120); assert.equal(d.playing, 'vow'); go(d.after(), 240); assert.equal(d.playing, 'ancestries');
  go(d.next('victory', 300), 300); go(d.after(), 340); assert.equal(d.playing, 'beginningsDawn'); assert.equal(d.after(), null);
  go(d.next('defeat', 400), 400); assert.equal(d.after(), null);
  for (const p of Object.keys(PARTS) as PartId[]) for (const pos of [3, 20.2, 33]) { const f = part(p).file, b = border(p, pos + at(f, part(p).enter), 0.5), n = (b - at(f, 0)) / barOf(f); assert.ok(Math.abs(n - Math.round(n)) < 1e-6 && b >= pos + 0.5 + at(f, part(p).enter) - 1e-6 && b < pos + 0.5 + at(f, part(p).enter) + barOf(f) + 1e-6, p); }
});

/** the player on an audio clock without sound */
function stage(fail = false) {
  let voices = 0, asked = 0; const ctx = { currentTime: 0 } as Record<string, unknown> & { currentTime: number };
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, setValueCurveAtTime(_: unknown, t: number, d: number) { assert.ok(t >= 0 && d > 0); } });
  const node = () => { const n: Record<string, unknown> = { gain: param(), frequency: param(), Q: param(), connect: (x: unknown) => x, disconnect() {}, start(t: number, off: number, dur: number) { assert.ok(t >= ctx.currentTime && off >= 0 && dur > 0, `${t} ${off} ${dur}`); voices++; }, stop() {} }; return n; };
  Object.assign(ctx, { createGain: node, createBiquadFilter: node, createBufferSource: node });
  const m = new Music('/', () => { asked++; return { failed: fail, lastUse: 0, length: 200, loaded: Promise.resolve(), slice: async () => (fail ? null : {}) } as never; });
  m.attach(ctx as never, node() as never);
  const run = async (sec: number) => { for (let t = 0; t < sec; t += 0.12) { ctx.currentTime += 0.12; m.pump(); await null; await null; await null; } };
  return { m, run, voices: () => voices, asked: () => asked };
}
test('the player: one start per change, on time; a pause goes on from there; it goes round for ever', async () => {
  const s = stage(), parts = () => s.m.log.map((l) => l.part);
  s.m.set('barrows'); await s.run(30); assert.deepEqual(parts(), ['forlorn']); assert.ok(Math.abs(s.m.now!.pos - 30) < 0.6);
  s.m.set('light'); await s.run(6); assert.deepEqual(parts(), ['forlorn', 'monolith']);
  s.m.setQuiet(true); await s.run(1); s.m.setQuiet(false); await s.run(1); assert.equal(parts().length, 2, 'a short look away');
  const p = s.m.now!.pos; s.m.setQuiet(true); await s.run(10); assert.equal(s.m.now, null); const n = s.voices(); await s.run(20); assert.equal(s.voices(), n, 'paused: nothing is played');
  s.m.setQuiet(false); await s.run(2); assert.deepEqual(parts(), ['forlorn', 'monolith', 'monolith']); assert.ok(Math.abs(s.m.log[2].from - p) < 2.5, `${s.m.log[2].from} ${p}`);
  await s.run(600); assert.equal(parts().length, 3); assert.ok(s.m.now!.pos < 182);
  s.m.set('barrows'); await s.run(140); assert.deepEqual(parts().slice(3), ['forlorn', 'coast']); assert.ok(s.m.log[3].from > 15);
  s.m.set('defeat'); await s.run(90); assert.equal(s.m.now, null); assert.equal(parts().at(-1), 'vowEnd');
});
test('files that do not load: silence, no error, and nobody asks again every moment', async () => {
  const s = stage(true); for (const q of ['title', 'barrows', 'light', 'warlord', 'victory'] as Scene[]) { s.m.set(q); await s.run(25); }
  assert.equal(s.voices(), 0); assert.equal(s.m.now, null); assert.ok(s.asked() <= 8, `${s.asked()}`);
});
