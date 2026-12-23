// Tools open one at a time for a new player, and never close for one who has played (game/stages.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem: Record<string, string> = {};
(globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
const { Game } = await import('../src/game/game');
const { ALL_STEPS, SECOND, SIEGE, enrol, give, open, siegeOver, siegeSteps, slotCap, unlockEverything, powerOpen, news, named, startRack, PLAIN_RELICS } = await import('../src/game/stages');
const { LEVELS, SIEGE_AFTER, winLevel } = await import('../src/game/levels');
const { MASTERS, prog } = await import('../src/game/meta');
const { evolutionOf } = await import('../src/game/run');
const { coach } = await import('../src/game/coach');
const { handKey, takePower } = await import('../src/game/hand');
type G = InstanceType<typeof Game>;

const wipe = () => { for (const k of Object.keys(mem)) delete mem[k]; };
const fresh = (): G => { wipe(); const g = new Game(); enrol(g.meta, false); g.newRun(3); return g; };
const hand = () => ({ placing: null, arming: null, routing: null, grafting: null, selected: null, slot: null }) as never;
/** walk through a siege without fighting it */
const clear = (g: G) => { g.startWave(); g.world.spawnQueue.length = 0; for (let i = 0; i < g.world.eCount; i++) g.world.eAlive[i] = 0; g.world.aliveCount = 0; for (let k = 0; k < 400 && g.run.phase === 'wave'; k++) g.update(0.05); };

test('without a first visit on record nothing is held back', () => {
  wipe(); const g = new Game(); g.newRun(3);
  for (const id of ALL_STEPS) assert.ok(open(g, id), id);
  assert.equal(g.run.blueprints.length, 6);
});

test('real progress keeps everything; page loads alone are not progress', () => {
  const m = () => { wipe(); return new Game().meta; };
  const opened = m(); opened.runs = 7; enrol(opened, false); assert.deepEqual(prog(opened).steps, []); assert.equal(opened.runs, 0);
  const played = m(); played.bestWave = 2; enrol(played, false); assert.deepEqual(prog(played).steps, ['all']);
  const saved = m(); enrol(saved, true); assert.deepEqual(prog(saved).steps, ['all']);
  const learnt = m(); enrol(learnt, false); learnt.bestWave = 5; enrol(learnt, false); assert.deepEqual(prog(learnt).steps, [], 'asked once only');
});

test('looking at the world behind the title is not a run', () => {
  wipe(); const g = new Game(); g.newRun(3, { idle: true }); g.newRun(4, { idle: true });
  assert.equal(new Game().meta.runs, 0);
  g.newRun(3); assert.equal(new Game().meta.runs, 1);
  g.autosave(); const h = new Game(); assert.ok(h.loadSave()); assert.equal(h.meta.runs, 1); assert.equal(new Game().meta.runs, 1);
});

test('a first siege starts plain: one tower, nothing to celebrate, no closed key answers', () => {
  const g = fresh();
  assert.equal(g.run.blueprints.length, 1); assert.equal(g.run.blueprints[0].mods.length, 0); assert.equal(evolutionOf(g.run.blueprints[0]), null);
  for (const id of ['forge', 'smelter', 'barricade', 'militia', 'zero', 'keystones', 'greed', 'aim', 'overclock'] as const) assert.ok(!open(g, id), id);
  assert.ok(open(g, 'upgrade')); assert.ok(open(g, 'move'));
  for (const k of ['b', 'm', 'k', 'g', 'z', 'x', 'c', 'v', 'r', 'h', 'l']) { const h = hand() as { arming: unknown; routing: unknown }; handKey(g, h as never, k); assert.equal(h.arming, null, k); assert.equal(h.routing, null, k); }
});

test('an evolution the game handed out is not a discovery', () => {
  wipe(); const g = new Game(); g.newRun(3); g.world.gold = 9999;
  const i = g.run.blueprints.findIndex((b) => evolutionOf(b)); assert.ok(i >= 0);
  let done = false;
  for (let x = -30; x < 30 && !done; x += 3) for (let z = -30; z < 30 && !done; z += 3) if (g.canPlace(x, z)) done = !!g.placeTower(g.run.blueprints[i], x, z);
  assert.ok(done); assert.equal(g.meta.evolutions.length, 0);
});

test('the schedule opens every tool once, and a tool stays open', () => {
  const g = fresh();
  for (let n = 2; n <= 30; n++) { // what has a card comes alone, so its card is the one shown in that break
    const had = ALL_STEPS.filter((s) => open(g, s)); g.run.opened = []; siegeSteps(g, n); assert.ok(g.run.opened.length <= 1, `wave ${n}: ${g.run.opened}`); for (const s of had) assert.ok(open(g, s)); }
  const inSiege = SIEGE.flatMap(([, s]) => s);
  assert.equal(new Set(inSiege).size, inSiege.length);
  for (const s of inSiege) assert.ok(open(g, s), s);
  assert.equal(slotCap(g, 8), 3, 'three runes a tower, not a row of empty rings'); winLevel(g.meta, LEVELS.at(-1)!, 12); assert.equal(slotCap(g, 8), 8);
  assert.ok(g.run.blueprints.length <= 6);
});

test('someone who won the battles before the siege has met every tool of a first siege when the last wave comes, and the Harpoon Gun before the first Warlord', () => {
  const g = fresh(); for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(g.meta, l, 12);
  for (let n = 2; n <= 21; n++) { g.run.opened = []; siegeSteps(g, n); if (n === 7) assert.ok(open(g, 'harpoon')); }
  for (const s of SIEGE.flatMap(([, q]) => q)) assert.ok(open(g, s), s);
});
test('a first siege keeps back what does not help there; the second one goes on, never with a card on top of a new road', () => {
  const g = fresh(), m = g.meta; for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(m, l, 12);
  const cards = (): number[] => { const at: number[] = []; for (let n = 2; n <= 21; n++) { g.run.opened = []; siegeSteps(g, n); if (g.run.opened.length) at.push(n); } return at; };
  const one = cards(); assert.ok(one.length <= 6, `${one}`); assert.ok(one.every((n) => n !== 3 && n !== 5 && n !== 7), `another road or a Warlord is enough: ${one}`);
  assert.ok(one.every((n, k) => !k || n - one[k - 1] >= 2), `a quiet break after each: ${one}`);
  for (const id of ['smelter', 'keystones', 'bonus', 'tempest', 'singularity', 'overclock', 'experiments'] as const) assert.ok(!open(g, id), id);
  prog(m).sieges = 1; const two = cards(); assert.ok(two.length > 4 && !two.includes(3) && !two.includes(5), `${two}`); for (const s of SECOND.flatMap(([, q]) => q)) assert.ok(open(g, s), s);
  g.run.opened = ['spec']; prog(m).steps = ['siege']; siegeSteps(g, 6); assert.deepEqual(g.run.opened, ['spec'], 'one card a break');
});
test('a card goes once its tool is used or named, and one with a button comes first', () => {
  const g = fresh(); give(g, ['aim', 'smelter', 'zero', 'spec']);
  assert.equal(news(g), 'spec'); assert.equal(g.run.opened.at(-1), 'aim');
  named(g, 'You have the mana for <b>Freeze</b>.'); assert.ok(!g.run.opened.includes('zero'));
  g.world.gold = 9999; for (let x = -40; x < 40 && !g.world.smelters.length; x += 4) g.placeSmelter(x, 20);
  assert.ok(g.world.smelters.length); news(g); assert.ok(!g.run.opened.includes('smelter'));
  g.startWave(); assert.deepEqual(g.run.opened, []);
});

test('between two waves at most one screen asks for something, and a won weapon asks nothing', () => {
  const g = fresh(); for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(g.meta, l, 12);
  g.newRun(3, { layout: 0 }); g.placeTower(g.run.blueprints[0], 0, 0);
  for (let n = 1; n <= 8; n++) {
    clear(g); let screens = 0;
    if (n === 3) g.run.draft![0] = { kind: 'part', id: 'delivery:beam' };
    while (g.run.phase === 'draft') { screens++; g.chooseDraft(0); }
    assert.ok(screens <= 1, `after wave ${n}: ${screens}`); assert.ok(g.run.opened.filter((id) => id !== 'spec').length <= 1, `after wave ${n}: ${g.run.opened}`);
    if (n === 3) { assert.equal(g.fresh, null); assert.ok(g.run.blueprints.some((b) => b.delivery === 'beam')); }
  }
});

/** the first open ground */
const build = (g: G, i = 0) => { for (let x = -30; x < 30; x += 3) for (let z = -40; z < 30; z += 3) if (g.canPlace(x, z)) return g.placeTower(g.run.blueprints[i], x, z); };
test('one tower and gold for a second: said once, in the first two waves only', () => {
  const g = fresh(), says = () => /second tower/.test(coach(g, hand())?.text ?? '');
  assert.ok(!says(), 'not before the first one'); g.world.gold = 500; build(g); assert.ok(says() && says(), 'it stays while it fits');
  g.world.gold = 5; assert.ok(!says()); g.world.gold = 500; g.startWave(); assert.ok(!says(), 'and not again in the next stretch');
  g.newRun(4); g.world.gold = 500; build(g); assert.ok(says()); build(g); assert.ok(!says(), 'two stand');
  g.newRun(5); g.world.gold = 500; build(g); g.run.wave = 2; assert.ok(!says(), 'from the third wave on it is too late to say');
  g.newRun(6); g.meta.runs = 9; g.meta.bestWave = 12; prog(g.meta).steps = ['all']; g.world.gold = 500; build(g); assert.ok(!says(), 'an old hand knows');
});

test('a Harpoon Gun alone: one line says what it is for, and no starting set leaves it alone', () => {
  const gun = { delivery: 'harpoon', element: 'fire', mods: [], when: 'none', what: 'nova' } as const;
  for (const old of [false, true]) {
    const g = fresh(); if (old) { unlockEverything(g.meta); g.meta.runs = 20; g.meta.bestWave = 21; g.newRun(3); }
    g.world.gold = 5000; g.run.blueprints[0] = { ...gun, mods: [] }; build(g); const says = () => /one tough enemy/.test(coach(g, hand())?.text ?? '');
    assert.ok(says()); g.startWave(); assert.ok(!says(), 'once');
    g.newRun(4); g.world.gold = 5000; build(g); assert.ok(!says(), 'any other first tower');
  }
  const crowd = (rack: { delivery: string }[], who: string) => { assert.ok(!['harpoon', 'prism'].includes(rack[0].delivery), `${who} starts with ${rack[0].delivery}`); assert.ok(rack.some((b) => ['bolt', 'cannon', 'arc', 'nova'].includes(b.delivery)), who); };
  for (const l of LEVELS) crowd(l.rack, l.id);
  for (let n = 0; n <= ALL_STEPS.length; n++) crowd(startRack(ALL_STEPS.slice(0, n)), `a siege after ${n} steps`);
  crowd(startRack(['harpoon']), 'only the Harpoon Gun learnt');
  wipe(); const g = new Game(); for (const m of MASTERS) { g.newRun(3, { loadout: { master: m.id, keepsakes: [] } }); crowd(g.run.blueprints, m.id); }
});

test('the first barricade is free, once', () => {
  const g = fresh(); give(g, ['barricade']);
  assert.ok(powerOpen(g, 'barricade')); assert.equal(g.barricadeCost(), 0);
  const h = hand(); g.world.gold = 0; takePower(g, h, 'barricade'); assert.equal((h as { arming: unknown }).arming, 'barricade');
  const p = g.map.paths[0].pts, i = Math.floor(p.length / 2 * 0.7) * 2, road = { x: p[i], z: p[i + 1] };
  assert.ok(g.placeBarricade(road.x, road.z), 'stands on the road'); assert.ok(g.barricadeCost() > 0);
});

test('early drafts hold only what has been met', () => {
  const g = fresh(); siegeSteps(g, 3); g.run.wave = 2;
  for (let k = 0; k < 12; k++) { g.run.seed = k + 1; for (const c of g.rollSpoils(0)) { assert.ok(!['event', 'ability'].includes(c.kind), c.kind); if (c.kind === 'relic') assert.ok(PLAIN_RELICS.includes(c.id), c.id); if (c.kind === 'part') assert.ok(!/^(mod|when|what):/.test(c.id), c.id); } }
});

test('the wave after which nothing is new still ends, and the game around the siege opens after it', () => {
  const g = fresh(); g.placeTower(g.run.blueprints[0], 0, 0); clear(g);
  assert.equal(g.run.phase, 'build', 'no draft after the first wave'); assert.ok(open(g, 'tesla'));
  const m = g.meta; siegeOver(m, false); assert.ok(prog(m).steps!.includes('foundry')); assert.ok(!prog(m).steps!.includes('all'));
  siegeOver(m, false); assert.ok(prog(m).steps!.includes('all'));
  const u = fresh(); unlockEverything(u.meta); for (const id of ALL_STEPS) assert.ok(open(u, id));
});

test('a spell that can be cast comes before every other hint', () => {
  const g = fresh(); give(g, ['zero']); g.startWave(); g.run.mana = 100;
  assert.match(coach(g, hand())!.text, /Freeze|Zero|mana/); g.run.cast = true; assert.doesNotMatch(coach(g, hand())?.text ?? '', /mana/);
});

test('a newcomer\'s first siege comes by one road and without flyers; the others open over the first waves', () => {
  const g = fresh(); g.newRun(3, { layout: 0 });
  const roads = (q: typeof g, n: number) => new Set(q.planFor(n, 3).groups.map((x) => x.path)).size;
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => roads(g, n)), [1, 1, 2, 2, 3]);
  for (const n of [1, 2, 3]) assert.ok(g.planFor(n, 3).lanes.every((l) => !l.fliers), `wave ${n} flies`);
  unlockEverything(g.meta); assert.equal(roads(g, 1), 3);
});

test('the first choice of road offers only what has been met: no mana, no Keystones; the second siege offers all five', async () => {
  const { rollRoads, ROADS } = await import('../src/game/run'), { Game } = await import('../src/game/game'), { prog } = await import('../src/game/meta');
  const offers = (sieges: number, steps: string[] | undefined) => { const seen = new Set<string>(); for (let seed = 1; seed <= 30; seed++) { const g = new Game() as any; prog(g.meta).steps = steps as any; prog(g.meta).sieges = sieges; g.newRun(seed); g.run.wave = 7; g.run.owed = [7]; g.run.phase = 'build';
    g.nextSpoil ? g.nextSpoil() : g.payOwed(); for (const c of g.run.draft ?? []) { assert.equal(c.kind, 'road'); seen.add(c.id); } } return [...seen].sort(); };
  assert.deepEqual(offers(0, ['upgrade', 'siege', 'drafts']), ['ember', 'forge', 'hollow']);
  assert.deepEqual(offers(1, ['upgrade', 'siege', 'drafts', 'keystones']), Object.keys(ROADS).sort());
  assert.deepEqual(offers(0, undefined), Object.keys(ROADS).sort());
  assert.deepEqual(rollRoads(3, 7).length, 3);
});
