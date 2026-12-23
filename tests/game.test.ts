// Run-layer regressions: act/wave counters after the run ends, autosave semantics, save round-trips.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
(globalThis as any).localStorage.clear ??= () => { for (const k of Object.keys(store)) delete store[k]; };
const { Game } = await import('../src/game/game');
const { TOTAL_WAVES } = await import('../src/sim/waves');
const { pathPoint } = await import('../src/sim/map');

const SAVE_KEY = 'cataclysm-foundry-run-v1';
function fresh(seed = 11) {
  localStorage.removeItem(SAVE_KEY);
  const g = new Game();
  g.toast = () => {};
  g.newRun(seed);
  return g;
}

test('defeat on the final wave does not advance the act or wave counters', () => {
  const g = fresh();
  g.run.wave = TOTAL_WAVES - 1;
  g.startWave();
  assert.equal(g.run.wave, TOTAL_WAVES);
  g.world.lives = 0;
  g.update(0.05);
  assert.equal(g.run.phase, 'defeat');
  assert.equal(g.act, 3, 'still Act III, not ∞');
  assert.equal(g.run.wave, TOTAL_WAVES);
});

test('going to the menu after the run ended does not resurrect it as a save', () => {
  const g = fresh();
  g.startWave();
  g.world.lives = 0;
  g.update(0.05);
  assert.equal(g.run.phase, 'defeat');
  assert.equal(g.hasSave(), false);
  g.autosave(); // ui.onMenu / Esc
  assert.equal(g.hasSave(), false, 'a finished run cannot be continued');
});

test('saving mid-wave does not count the wave as survived', () => {
  const g = fresh();
  g.world.gold = 0;
  g.startWave();
  for (let k = 0; k < 40; k++) g.update(0.05);
  g.autosave(); // Esc mid-wave
  const g2 = new Game();
  g2.toast = () => {};
  assert.ok(g2.loadSave());
  assert.equal(g2.run.wave, 0, 'wave 1 must be replayed');
  assert.equal(g2.run.phase, 'build');
});

test('a posted bounty and a sealed pact survive save and load', () => {
  const g = fresh();
  g.run.wave = 3;
  g.run.phase = 'draft';
  g.run.draft = [{ kind: 'event', id: 'bounty' }];
  g.chooseDraft(0);
  const elites = g.run.plan.elites;
  const g2 = new Game(); g2.toast = () => {};
  assert.ok(g2.loadSave());
  assert.equal(g2.run.bounty, 6);
  assert.equal(g2.run.plan.elites, elites);
  g.run.phase = 'draft';
  g.run.draft = [{ kind: 'event', id: 'pact' }];
  g.chooseDraft(0);
  const g3 = new Game(); g3.toast = () => {};
  assert.ok(g3.loadSave());
  assert.equal(g3.run.greed, 3);
});

test('continuing into endless plans wave 22, not the Twin Warlords again', () => {
  const g = fresh();
  g.run.wave = TOTAL_WAVES - 1;
  g.startWave();
  g.world.spawnQueue.length = 0;
  for (let i = 0; i < g.world.eCount; i++) if (g.world.eAlive[i]) g.world.hurt(i, 1e12, 'arcane', 0, false, 9);
  g.update(0.05);
  assert.equal(g.run.phase, 'victory');
  assert.equal(g.act, 3);
  g.continueEndless();
  assert.equal(g.run.plan.number, TOTAL_WAVES + 1);
  assert.equal(g.run.plan.boss, false);
});

test('the Hollow Road gives two relics, never the one that strengthens the horde', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Game(); g.newRun(seed); (g as any).takeRoad('hollow');
    assert.equal(new Set(g.run.relics).size, 2); assert.ok(!g.run.relics.includes('bloodmoon'), `seed ${seed}`);
  }
});

test('on the Hollow Road a cleared wave returns to the build phase (once)', () => {
  const g = fresh();
  g.run.road = 'hollow';
  g.run.wave = 8;
  g.startWave();
  g.world.spawnQueue.length = 0;
  for (let i = 0; i < g.world.eCount; i++) if (g.world.eAlive[i]) g.world.hurt(i, 1e12, 'arcane', 0, false, 9);
  g.update(0.05);
  const gold = g.world.gold, lives = g.world.lives;
  assert.equal(g.run.phase, 'build');
  for (let k = 0; k < 20; k++) g.update(0.05);
  assert.equal(g.world.gold, gold, 'the wave is not re-finished every frame');
  assert.equal(g.world.lives, lives);
});

test('save at the start of a wave and load: the next wave plays out identically', () => {
  const g = fresh(5);
  g.world.gold = 5000;
  const recipes: any[] = [
    { delivery: 'cannon', element: 'fire', mods: ['split'], when: 'hit', what: 'nova' },
    { delivery: 'bolt', element: 'lightning', mods: ['chain'], when: 'kill', what: 'chain' },
    { delivery: 'arc', element: 'frost', mods: [], when: 'kill', what: 'nova' },
  ];
  let placed = 0;
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const path of g.map.paths) for (let s = 30; s < path.length - 20 && placed < 12; s += 14) {
    pathPoint(path, s, P);
    for (const off of [7, -7, 9, -9]) { const x = P.x - P.tz * off, z = P.z + P.tx * off; if (g.canPlace(x, z) && g.placeTower(recipes[placed % 3], x, z)) { placed++; break; } }
  }
  for (let wave = 0; wave < 3; wave++) {
    g.startWave();
    while (g.run.phase === 'wave') g.update(0.05);
    if (g.run.phase === 'draft') g.chooseDraft(0);
    for (let k = 0; k < 7; k++) g.update(0.05); // a little build time
    for (const t of g.world.towers.slice(0, 2)) g.buyLevel(t.id);
  }
  g.sellTower(g.world.towers[1].id);
  assert.equal(g.run.phase, 'build', `phase ${g.run.phase} wave ${g.run.wave} lives ${g.world.lives}`);
  g.startWave(); // autosaves the pre-wave state
  const b = new Game(); b.toast = () => {};
  assert.ok(b.loadSave());
  b.startWave();
  const sig = (q: InstanceType<typeof Game>) => {
    const w = q.world;
    let h = 0;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) h = (h * 31 + Math.round(w.eX[i] * 10) + Math.round(w.eHp[i])) % 1e9;
    return `${w.stats.kills} ${Math.round(w.gold)} ${w.lives} ${w.aliveCount} ${h} ${w.towers.map((t) => `${t.id}:${t.level}:${t.xp}`).join(',')}`;
  };
  for (let k = 0; k < 1200 && g.run.phase === 'wave'; k++) {
    g.update(0.05); b.update(0.05);
    if (k % 50 === 0) assert.equal(sig(b), sig(g), `diverged after ${(k * 0.05).toFixed(1)} s`);
  }
  assert.equal(sig(b), sig(g));
});

test('a save from before a battlefield was rebuilt still loads: its towers step off the new roads, walls that stood on them are paid back', async () => {
  const { LAYOUTS, canBuild } = await import('../src/sim/map');
  for (let layout = 0; layout < LAYOUTS.length; layout++) if (LAYOUTS[layout].rev) {
    localStorage.removeItem(SAVE_KEY);
    const g = new Game(); g.toast = () => {}; g.newRun(5, { layout }); g.world.gold = 500; g.autosave();
    const s = JSON.parse(localStorage.getItem(SAVE_KEY)!), p = g.map.paths[0], at = { x: 0, z: 0, tx: 0, tz: 0 };
    s.rev = 0; s.towers = [];
    for (const d of [60, 62, 120, 180]) { pathPoint(p, d, at); s.towers.push({ recipe: { delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, x: at.x, z: at.z, level: 3, xp: 0, kills: 7, specs: [] }); }
    s.barricades = [{ x: 90, z: -90, hp: 100 }];
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    const b = new Game(), said: string[] = []; b.toast = (t: string) => { said.push(t); };
    assert.ok(b.loadSave(), LAYOUTS[layout].name);
    assert.equal(b.world.towers.length, 4); assert.ok(b.world.towers.every((t) => t.level === 3 && canBuild(b.map, t.x, t.z)), 'on open ground');
    for (const t of b.world.towers) for (const o of b.world.towers) if (o !== t) assert.ok(Math.hypot(t.x - o.x, t.z - o.z) > 3.5);
    assert.equal(b.world.barricades.length, 0); assert.ok(b.world.gold > 500); assert.ok(said.some((t) => /rebuilt/.test(t)));
  }
});
