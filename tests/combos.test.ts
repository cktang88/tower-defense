// Every combination in the list happens in a real battle between real towers, and the player hears of it once.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { COMBO_IDS, COMBO_INDEX } = await import('../src/sim/combos');
const { COMBO_TEXT, EVO_TEXT, COMBO_COUNT, comboFound, comboName } = await import('../src/game/combos');
const { combos, togetherHTML, foundHTML } = await import('../src/ui/combos');
const { pageOf, knownTo } = await import('../src/ui/book-pages');
const { EVOLUTIONS, evolutionOf } = await import('../src/game/run');
const { prog } = await import('../src/game/meta');
const { Ledger } = await import('../src/sim/ledger');
const { STEP } = await import('../src/game/clock');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const { compileRecipe } = await import('../src/sim/recipe');
const { LIGHTHOUSE } = await import('../src/sim/world');
const { pathPoint } = await import('../src/sim/map');
const { speak, FOUND_MS } = await import('../src/ui/voice');
import type { ComboId } from '../src/sim/combos';
import { RUNES, type Recipe } from '../src/sim/components';
type G = InstanceType<typeof Game>;

const R = (delivery: string, element: string, mods: string[] = []) => ({ delivery, element, mods, when: 'none', what: 'nova' }) as Recipe;
/** the towers that do it, side by side at the road; `foe`: who comes; more: a wall, a path */
const SET: Record<ComboId, { t: Recipe[]; foe?: 'goblin' | 'imp' | 'orc'; wall?: boolean; ruin?: boolean }> = {
  steam: { t: [R('cannon', 'fire'), R('bolt', 'frost')] },
  flashfire: { t: [R('bolt', 'poison'), R('cannon', 'fire')] },
  shatter: { t: [R('bolt', 'frost'), R('cannon', 'fire')], foe: 'orc' },
  livewire: { t: [R('bolt', 'frost'), R('arc', 'lightning')] },
  grounding: { t: [R('bolt', 'gravity'), R('bolt', 'fire')], foe: 'imp' },
  gauss: { t: [R('cannon', 'gravity'), R('bolt', 'lightning')] },
  jolt: { t: [R('arc', 'lightning'), R('cannon', 'fire')] },
  packed: { t: [R('cannon', 'gravity', ['vortex']), R('cannon', 'fire')] },
  anvil: { t: [R('cannon', 'fire')], wall: true },
  bait: { t: [R('bolt', 'gold'), R('bolt', 'arcane')] },
  blackice: { t: [R('bolt', 'frost'), R('cannon', 'arcane')] },
  midair: { t: [R('cannon', 'gravity'), R('bolt', 'arcane')] },
  marked: { t: [R('bolt', 'arcane', ['hex']), R('bolt', 'fire')], foe: 'orc' },
  ailing: { t: [R('bolt', 'poison'), R('cannon', 'arcane')], ruin: true, foe: 'orc' },
  cashin: { t: [R('bolt', 'poison'), R('bolt', RUNES.catalyst ? 'fire' : 'arcane', ['catalyst'])], foe: 'orc' },
  glass: { t: [R('bolt', 'fire'), R('prism', 'frost')] },
  tune: { t: [R('bolt', 'fire', ['resonator']), R('bolt', 'arcane')] },
};
/** a wave of one kind down the first road, past the towers; returns the game once `id` has happened */
function fight(id: ComboId, g: G = new Game(), stop = true, seed = 3): G {
  const s = SET[id];
  g.newRun(seed, { layout: 0 });
  const w = g.world, P = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(g.map.paths[0], 60, P);
  w.lives = w.maxLives = 1e9;
  s.t.forEach((r, k) => { const t = w.placeTower(r, P.x + P.tz * 5.5 - P.tx * k * 4, P.z - P.tx * 5.5 - P.tz * k * 4); t.level = 3; if (s.ruin && k === 1) t.specs = ['barrage', 'ruin'] as never; w.recompile(t); });
  if (s.wall) w.placeBarricade(P.x, P.z, 1e6);
  g.startWave();
  for (let t = 0, n = 0; t < 40 && !(stop && g.met[id]); t += STEP) { if (n++ % 4 === 0 && t < 25) w.spawn(ENEMY_INDEX[s.foe ?? 'goblin'], 0, 0, 20, 30); g.runSteps(1, STEP); }
  return g;
}

test('every combination between towers really happens, and the battle counts who did it', () => {
  for (const id of COMBO_IDS) {
    let g = fight(id); if (!g.met[id]) g = fight(id, new Game(), true, 4); // a rare one (flashfire: one to six times a battle) may miss one battle, not two
    const c = g.world.led.combos().find((q) => q[0] === id);
    assert.ok(c && c[1] > 0, `${id} never happened`);
    assert.ok(Number.isFinite(c[2]) && c[2] >= 0, id);
    const rows = g.world.led.info.length; assert.ok(c[3] < rows && c[4] < rows && c[4] > 0, `${id}: struck by row ${c[4]}`);
  }
});
test('one tower alone is no combination of two', () => {
  for (const [id, r] of [['anvil', R('cannon', 'fire')], ['bait', R('bolt', 'gold')], ['midair', R('cannon', 'gravity')], ['marked', R('bolt', 'arcane', ['hex'])], ['glass', R('bolt', 'fire')], ['packed', R('cannon', 'gravity', ['vortex'])], ['shatter', R('bolt', 'frost')], ['cashin', R('bolt', 'poison', ['catalyst'])]] as [ComboId, Recipe][]) {
    const keep = SET[id]; SET[id] = { t: [r] };
    try { assert.equal(fight(id).met[id], undefined, id); } finally { SET[id] = keep; }
  }
});
test('it is noticed once, one name a wave, and the others wait', () => {
  for (const k in store) delete store[k];
  const g = fight('livewire'), p = prog(g.meta);
  while (g.run.phase === 'wave' && !g.found) g.runSteps(1, STEP); // a stray spark is not yet a find
  const first = g.found!.id;
  while (g.run.phase === 'wave') g.runSteps(1, STEP);
  const rec = g.world.led.waves[g.world.led.waves.length - 1];
  assert.deepEqual(rec.fresh, [first]); assert.equal(g.found!.id, first, 'only the first is announced');
  assert.deepEqual([...p.found].sort(), [...rec.fresh!].sort());
  assert.equal(new Set(p.found).size, p.found.length);
  const told = togetherHTML(rec, String, p.found); assert.match(told, /New/); assert.ok(told.includes(COMBO_TEXT[first].name));
  for (let k = 0; k < 6; k++) { const had = [...p.found]; g.found = null; fight('livewire', g); const f = (g.found as { id: string } | null)?.id; assert.ok(p.found.length <= had.length + 1); if (f) assert.ok(!had.includes(f as never), 'never the same twice'); }
  assert.ok(p.found.includes('livewire'));
});
test('the message shows once for a few seconds, below a warning and above a tip', () => {
  const g = fight('shatter'), say = (now: number, o = {}) => speak(g, now, { reading: false, busy: false, refusal: '', card: '', tip: 'Build', plaque: () => '', ...o });
  g.notifier.visible = []; g.notifier.queue = []; g.found = { id: 'shatter', at: -1 };
  assert.equal(say(100, { reading: true }), null, 'it waits while something is read');
  assert.equal(say(5000, { refusal: 'No' })!.by, 'act');
  assert.equal(say(9000)!.by, 'found'); assert.match(say(9100)!.html, /Shatter/);
  assert.equal(say(9000 + FOUND_MS + 1)!.by, 'tip'); assert.equal(say(20000)!.by, 'tip');
});
test('counting changes nothing: the same battle ends the same without the notes', () => {
  const end = () => { const s = fight('blackice', new Game(), false).world.stats; return [s.kills, s.damage, s.leaked, s.goldEarned]; }, combo = Ledger.prototype.combo, noted = end();
  Ledger.prototype.combo = () => {};
  try { assert.deepEqual(end(), noted); } finally { Ledger.prototype.combo = combo; }
});
test('every Evolution has a riddle and a tower that is it', () => {
  assert.deepEqual(Object.keys(EVO_TEXT).sort(), EVOLUTIONS.map((e) => e.id).sort());
  for (const e of EVOLUTIONS) assert.equal(evolutionOf(EVO_TEXT[e.id].ex)?.id, e.id, e.id);
});
test('the guide gets one entry each: short when found, a riddle without names when not', () => {
  for (const k in store) delete store[k];
  const g = new Game(), list = combos(), names = [...new Set([...COMBO_IDS.map((id) => COMBO_TEXT[id].name)])];
  assert.equal(list.length, COMBO_COUNT); assert.equal(new Set(list.map((c) => c.id)).size, COMBO_COUNT); assert.ok(list.every((c) => !c.found(g.meta)));
  const words = /\b(fire|frost|lightning|poison|gravity|arcane|gold|gatling|siege|orb|tesla|coil|prism|obelisk|kiln|anchor|lens|mine|volley|fracture|conductor|catalyst|resonance|barricade|militia|curse)\b/i;
  for (const c of list) {
    assert.ok(!words.test(c.riddle), `${c.id}: ${c.riddle}`); assert.ok(!c.riddle.toLowerCase().includes(c.name.toLowerCase()), c.id);
    const n = [c.says, ...(c.facts ?? []).map((f) => `${f[1]} ${f[2]}`)].join(' ').split(/\s+/).length; assert.ok(n <= 40, `${c.id}: ${n} words`);
    assert.equal(pageOf(c.id)!.riddle, c.riddle); assert.ok(!knownTo(pageOf(c.id)!, g), c.id);
  }
  prog(g.meta).found.push('shatter'); g.meta.evolutions.push('steam');
  assert.deepEqual(comboFound(g.meta), ['shatter', 'evo:steam']); assert.ok(knownTo(pageOf('shatter')!, g) && knownTo(pageOf('evo:steam')!, g) && !knownTo(pageOf('gauss')!, g)); assert.equal(comboName('evo:steam'), 'Steamworks');
  for (const id of COMBO_IDS) assert.ok(foundHTML(id).replace(/<[^>]*>/g, '').split(/\s+/).length <= 22, id);
  assert.equal(names.length, COMBO_IDS.length);
  const s = compileRecipe(R('bolt', 'fire'), 1); assert.ok(s && COMBO_INDEX.tune === COMBO_IDS.length - 1);
});

test('the named recipes say what they do, with the new rune rules and without', () => {
  const say = (id: string) => EVOLUTIONS.find((e) => e.id === id)!.blurb;
  const old = { ...RUNES } as Record<string, boolean>, set = (v: boolean) => { for (const k of ['halo', 'mitosis', 'ramjet']) (RUNES as any)[k] = v; };
  try {
    set(true); assert.match(say('lighthouse'), /second beam turns/); assert.doesNotMatch(say('hydrakiln'), /exponential/); assert.match(say('railgun'), /further/); assert.doesNotMatch(say('railgun'), /ramps/);
    set(false); assert.match(say('lighthouse'), /rotating/); assert.match(say('hydrakiln'), /exponential/); assert.match(say('railgun'), /ramps/);
  } finally { Object.assign(RUNES, old); }
  assert.equal(EVOLUTIONS.find((e) => e.id === 'lighthouse')!.name, LIGHTHOUSE);
});
