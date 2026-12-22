// Keystone drop rates and pity, the toast budget, and meta-progression persistence.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; }, clear: () => { for (const k in store) delete store[k]; } };
(globalThis as any).performance ??= { now: () => Date.now() };

const { rollKeystoneDrop, rollKeystoneOffer, KEYSTONE_MAX_PER_WAVE, KEYSTONE_STARTER, CORE_BY_ID, CORES, keystoneTouches, turnRecipe } = await import('../src/sim/cores');
const { mulberry32 } = await import('../src/sim/rng');
const { Notifier, TOAST_GAP_MS, MAX_VISIBLE, classifyAnnouncement } = await import('../src/game/notify');
const { loadMeta, saveMeta } = await import('../src/game/run');
const { openGift } = await import('../src/game/goals');
const meta = await import('../src/game/meta');
const { Game } = await import('../src/game/game');

test('Keystones: at most the cap per wave from elites, however many elites die', () => {
  const rnd = mulberry32(5);
  const st = { keystonePity: 0, keystonesThisWave: 0 };
  for (const elites of [5, 30, 150, 400]) {
    st.keystonesThisWave = 0;
    let n = 0;
    for (let k = 0; k < elites; k++) if (rollKeystoneDrop(st, rnd(), false)) n++;
    assert.ok(n <= KEYSTONE_MAX_PER_WAVE, `${elites} elites gave ${n}`);
  }
});

test('Keystones: the pity timer guarantees a find within a bounded number of elite kills', () => {
  // the chance ramps linearly, so even the worst roll succeeds once BASE + STEP*k >= 1
  const st = { keystonePity: 0, keystonesThisWave: 0 };
  let k = 0;
  while (!rollKeystoneDrop(st, 0.999999, false)) k++;
  assert.ok(k < 260, `worst case ${k} kills`);
  assert.equal(st.keystonePity, 0, 'pity resets on a find');
  // a boss always yields one, even above the elite cap
  st.keystonesThisWave = KEYSTONE_MAX_PER_WAVE;
  assert.equal(rollKeystoneDrop(st, 0.999, true), true);
});

test('Keystones: about one find per wave over a typical run (was 10-60 cores a wave)', () => {
  const rnd = mulberry32(11);
  const st = { keystonePity: 0, keystonesThisWave: 0 };
  let total = 0;
  const elitesPerWave = [3, 5, 8, 10, 14, 18, 25, 30, 40, 50, 60, 80, 100, 120, 140, 150, 160, 170, 180, 190, 200];
  for (const e of elitesPerWave) { st.keystonesThisWave = 0; for (let k = 0; k < e; k++) if (rollKeystoneDrop(st, rnd(), false)) total++; }
  assert.ok(total >= 10 && total <= 21, `found ${total} over ${elitesPerWave.length} waves`);
});

test('Keystone offers: distinct, from the pool, at most one Law, never a Law already sworn', () => {
  for (let s = 1; s < 60; s++) {
    const offer = rollKeystoneOffer(mulberry32(s), KEYSTONE_STARTER, ['hydralaw'], 3);
    assert.equal(new Set(offer).size, offer.length);
    assert.equal(offer.length, 3);
    for (const id of offer) assert.ok(KEYSTONE_STARTER.includes(id) && id !== 'hydralaw');
    assert.ok(offer.filter((id) => CORE_BY_ID[id].kind === 'law').length <= 1);
  }
  // every Keystone states what it costs: no free stat sticks
  for (const k of CORES) assert.ok(k.price.length > 8, `${k.id} has a price`);
});

test('toasts: at most one new toast per gap, one on screen, repeats merge into a count', () => {
  const n = new Notifier();
  for (let k = 0; k < 10; k++) n.push(`event ${k}`, 'epic', 2, 0 + k * 10);
  assert.equal(n.pump(100).length, 1, 'ten major notices in 100 ms: one shows, the rest queue');
  let t = 100;
  for (; t < 100 + TOAST_GAP_MS * 5; t += 100) n.pump(t);
  assert.ok(n.visible.length <= MAX_VISIBLE);
  assert.ok(n.shown <= 1 + 5, `shown ${n.shown}`);
  const m = new Notifier();
  for (let k = 0; k < 5; k++) m.push('A bridge collapses!', 'bad', 2, 1000 + k, 'bridge');
  assert.equal(m.pump(1010).length, 1);
  assert.equal(m.visible[0].count, 5, 'five collapses read ×5');
  // log-tier notices never toast; critical ones skip the gap
  const c = new Notifier();
  c.push('Wave cleared', 'good', 0, 0);
  assert.equal(c.pump(0).length, 0);
  c.push('first', 'epic', 2, 0);
  c.push('Keystone found', 'epic', 3, 10, 'keystone');
  assert.deepEqual(c.pump(20).map((t) => t.key), ['keystone'], 'the great moment takes the place of the news');
});

test('toasts: a key that already showed stays quiet for its cooldown; feedback replaces feedback', () => {
  const n = new Notifier();
  n.push('War Cry!', 'bad', classifyAnnouncement('☠ Siege Juggernaut roars a War Cry!').tier, 0, 'warcry');
  assert.equal(n.pump(0).length, 1); n.pump(6000); // expired from screen
  n.push('War Cry!', 'bad', 2, 7000, 'warcry');
  assert.equal(n.pump(7000).length, 0, 'second juggernaut roar inside the cooldown is log-only');
  n.push('Not enough gold', 'bad', 'feedback', 8000);
  n.push('Cannot build there', 'bad', 'feedback', 8100);
  assert.equal(n.pump(8100).filter((v) => v.tier === 'feedback').length, 1);
  assert.equal(classifyAnnouncement('The Foundry golems have rebuilt a bridge').tier, 0);
});

test('a whole wave of game events stays within the toast budget', () => {
  const g = new Game();
  let now = 0;
  (globalThis as any).performance.now = () => now;
  g.newRun(3);
  g.startWave();
  for (let k = 0; k < 400; k++) { now += 50; g.world.announcements.push(k % 2 ? '⚠ A bridge collapses! 3 foes plunge into the abyss' : 'The Foundry golems have rebuilt a bridge'); g.update(0.05); }
  assert.ok(g.notifier.shown <= 2, `shown ${g.notifier.shown} for 400 bridge events in 20 s`);
  assert.ok(g.run.log.length >= 150, 'everything still reaches the Chronicle');
});

test('meta: goals unseal runes, Keystones and Masters, and survive save/load', () => {
  for (const k in store) delete store[k];
  const m = loadMeta();
  const p = meta.prog(m);
  assert.equal(p.master, 'engineer');
  assert.ok(!meta.partKnown(m, 'delivery:meteor'), 'Sky Anchor starts sealed');
  m.bestWave = 8; m.evolutions = ['stormgun', 'clustersun'];
  const recap = meta.recordRun(m, { wave: 8, win: false, heat: 0, master: 'engineer', keystones: 2, laws: 0, tally: { ...meta.blankTally(), waves: 7, warlords: 1, gold: 900, kills: 2000 } }, 40);
  assert.deepEqual(recap.gains.map((u) => u.id).sort(), ['evolutions', 'warlords', 'waves']);
  assert.ok(recap.lore, 'a Chronicle page is revealed');
  assert.equal(recap.next.length, 3);
  for (const k of ['master:pyre', 'rule:pacts', 'part:mod:resonator']) { p.openings = 1; assert.ok(openGift(m, k), k); } // three runs' worth of gifts
  assert.ok(meta.partKnown(m, 'mod:resonator'));
  assert.ok(meta.pactsOpen(m));
  meta.chooseMaster(m, 'pyre');
  meta.togglePact(m, 'hide');
  m.essence = 100;
  assert.ok(meta.buyKeepsake(m, 'die'));
  saveMeta(m);
  const back = loadMeta();
  const bp = meta.prog(back);
  assert.equal(bp.master, 'pyre');
  assert.deepEqual(bp.pacts, ['hide']);
  assert.deepEqual(bp.equipped, ['die']);
  assert.equal(back.essence, 40);
  assert.ok(bp.levels.warlords === 1 && bp.parts.includes('mod:resonator'));
  assert.equal(bp.lore, 1);
});

test('meta: a Master changes the run (rule, ban, blueprints), Pacts add heat, a Law bans parts mid-run', () => {
  for (const k in store) delete store[k];
  const g = new Game();
  g.toast = () => {};
  const p = meta.prog(g.meta);
  p.masters.push('pyre'); p.master = 'pyre'; p.rules.push('pacts'); p.pacts = ['hide', 'tithe'];
  g.newRun(5);
  assert.equal(g.run.master, 'pyre');
  assert.ok(g.run.relics.includes('pyre') && g.world.relics.pyre);
  assert.ok(!g.run.unlocked.has('element:frost') && g.run.banned.includes('element:frost'));
  assert.ok(g.run.blueprints.every((b) => b.element === 'fire'));
  assert.ok(g.planFor(2, 5).elites >= 2, 'Champion’s Tithe adds champions');
  // a Law: Siege Orbs become forbidden and blueprints are reworked so they stay buildable
  g.run.keystoneFinds = 1; g.run.keystoneOffer = ['hydralaw'];
  g.chooseKeystone(0);
  assert.ok(g.run.laws.includes('hydralaw'));
  assert.ok(!g.run.unlocked.has('delivery:cannon'));
  assert.ok(g.run.blueprints.every((b) => g.recipeUnlocked(b)));
  const t = g.world.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, 0, 0);
  assert.ok(t.stats.splitDepth >= 2, 'Hydra Doctrine fractures every bolt');
  // the draft never offers a banned or sealed rune
  for (let k = 0; k < 20; k++) { g.run.wave = k; const d = (g as any).rollSpoils(k); for (const c of d) if (c.kind === 'part') assert.ok(c.id !== 'delivery:cannon' && meta.partKnown(g.meta, c.id)); }
});

test('Keystone offers: two of the three change a tower you own, and a socket that fits always does something', () => {
  const kits = [['arc', 'lightning', ['multishot']], ['bolt', 'fire', ['rapid', 'pierce']], ['cannon', 'frost', ['explosive']], ['summon', 'poison', []], ['nova', 'gold', ['giant']]] as const;
  for (const [delivery, element, mods] of kits) {
    const own = [{ delivery, element, mods: [...mods], when: 'none', what: 'nova' }] as any[];
    for (let s = 1; s < 200; s++) {
      const offer = rollKeystoneOffer(mulberry32(s * 7), CORES.map((c: any) => c.id), [], 3, own);
      assert.ok(offer.filter((id: string) => keystoneTouches(CORE_BY_ID[id], own)).length >= 2, `${delivery}: ${offer}`);
    }
    for (const c of CORES) if (c.kind === 'socket' && (!c.fits || c.fits(own[0]))) assert.ok(keystoneTouches(c, own), `${c.id} fits a ${delivery} but does nothing`);
  }
  assert.ok(!CORE_BY_ID.splinter.fits!({ delivery: 'arc', element: 'fire', mods: [], when: 'none', what: 'nova' }), 'no Splinterheart on a Tesla');
});

test('Laws remake what you own of the part they forbid', () => {
  for (const k in store) delete store[k];
  const g = new Game();
  g.toast = () => {};
  g.newRun(5);
  const fire = g.world.placeTower({ delivery: 'cannon', element: 'fire', element2: 'frost', mods: ['explosive'], when: 'none', what: 'nova' }, 0, 0);
  g.run.keystoneFinds = 1; g.run.keystoneOffer = ['permafrost'];
  g.chooseKeystone(0);
  assert.equal(fire.recipe.element, 'frost');
  assert.equal(fire.recipe.element2, undefined, 'a graft of the same element merges');
  assert.ok(fire.stats.shatter, 'and it takes the covenant');
  assert.ok(g.run.blueprints.every((b) => b.element !== 'fire' && g.recipeUnlocked(b)));
  const r = { delivery: 'arc', element: 'gold', mods: [], when: 'none', what: 'nova' } as const;
  assert.equal(turnRecipe(CORE_BY_ID.permafrost, r as any), r, 'untouched recipes stay as they are');
});

test('Siege Mentality refunds the parts a Siege Orb cannot use, and Farsight never fits a Volley tower', () => {
  for (const k in store) delete store[k];
  const g = new Game();
  g.toast = () => {};
  g.newRun(5);
  const t = g.world.placeTower({ delivery: 'bolt', element: 'fire', mods: ['rail', 'explosive', 'pierce'], when: 'none', what: 'nova' }, 0, 0);
  const gold = g.world.gold;
  g.run.keystoneFinds = 1; g.run.keystoneOffer = ['siegelaw'];
  g.chooseKeystone(0);
  assert.equal(t.recipe.delivery, 'cannon');
  assert.deepEqual(t.recipe.mods, ['explosive']);
  assert.ok(g.world.gold - gold >= 85, 'Rail Slug (55) and Lance Tip (30) are paid back');
  assert.ok(!CORE_BY_ID.farsight.fits!({ delivery: 'arc', element: 'fire', mods: ['multishot'], when: 'none', what: 'nova' }));
});
