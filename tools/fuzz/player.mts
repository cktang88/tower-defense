// Plays whole runs at random through the functions the interface itself uses (hand.ts, fitting.ts, Game), legal moves and
// illegal ones alike, and checks after every step that nothing was lost, doubled or broken. Then plays the same run again,
// closing and continuing it in awkward places: the result has to be the same.
//   node --import tsx tools/fuzz/player.mts [seeds=4] [steps=250] [first seed=1] [late=0] [map]     late: endless lives, from wave 12 on (or from the wave given, if over 1), with Kiln, Halo, Catalyst and what goes with them; map: always this one
//   the word `all` anywhere: any master, danger, relics, Keystones and laws, 13 towers at level 9 in late rounds, mana for the war powers, the gates; begin after wave 21 for endless mode
//   the word `oldpaths` anywhere (or PATHS2=0): the tower paths from before 23 December 2026 (`paths2`: the new ones, as without a word). In late rounds the towers of the start then stand for every weapon with
//   every triple of paths and every Evolution in turn, and the end of the output says which were reached at level 9
// A short version runs in tests/player-fuzz.test.ts.
import { fileURLToPath } from 'node:url';
import type { Recipe } from '../../src/sim/components';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../../src/game/game');
const { previewAbsorb } = await import('../../src/game/absorb');
const Fit = await import('../../src/game/fitting');
const Hand = await import('../../src/game/hand');
const { CORES } = await import('../../src/sim/cores');
const { MASTERS, KEEPSAKES } = await import('../../src/game/meta');
const { unlockEverything } = await import('../../src/game/stages');
const { POWERS } = await import('../../src/game/powers');
const { mulberry32 } = await import('../../src/sim/rng');
const { RELICS, RELIC_BY_ID } = await import('../../src/game/run');
const { SPEC_BY_ID, pendingSpecTier, specsForTier } = await import('../../src/sim/specs');
const { PATHS } = await import('../../src/sim/paths');
const { EVOLUTIONS, evolutionOf } = await import('../../src/game/run');
const C = await import('../../src/sim/components');
const { LAYOUTS } = await import('../../src/sim/map');
// a ninth map with all a road can do: a fork, and a deck that another road runs under
const GATE: [number, number][] = [[0, -50], [0, -58], [0, -66]], IN: [number, number][] = [[-80, 98], [-74, 88], [-68, 78], [-60, 68]], OUT: [number, number][] = [[-20, -18], [-14, -28], [-8, -36], ...GATE];
LAYOUTS.push({ name: 'Fuzz', blurb: '', jitter: 0, hpMul: 1, forks: [{ road: 0, way: [...IN, [-56, 40], [-50, 15], [-36, -6], ...OUT] }],
  roads: [[...IN, [-30, 50], [0, 40], [18, 32, 6, 1], [32, 18, 6, 1], [20, 4, 6, 1], [0, 0], ...OUT], [[80, 98], [60, 70], [44, 40], [24, 18], [10, 12], [14, -12], [6, -38], ...GATE]] });
type G = InstanceType<typeof Game>;
type Step = { error?: string };

/** what the towers of the runs were at level 9, and fought as: weapon and path, Evolutions. And the most there was of all that can run away */
export const reached = new Map<string, Set<string>>(), most: Record<string, number> = {};
const ALL = C.ALL_DELIVERIES.length;
let endless = 0, lost = 0;
/** what was done, and how often it did something */
const done: Record<string, number> = {};
/** the n-th tower to try: every weapon in turn, each time with other paths. The first 27 rounds hold every triple once, any three in a row every path */
function wanted(n: number) {
  const delivery = C.ALL_DELIVERIES[n % ALL], q = (Math.floor(n / ALL) * 13 + (n % ALL)) % 27, paths: string[] = [];
  for (const tier of [0, 1, 2]) { const can = specsForTier(tier, delivery, paths); paths.push(can[Math.floor(q / 3 ** tier) % can.length].id); }
  return { delivery, paths };
}
/** a recipe for this weapon that is an Evolution, another one each time */
function evolved(n: number, delivery: Recipe['delivery'], rnd: () => number): Recipe {
  const by = new Map<string, Recipe>(), any = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  for (let k = 0; k < 3000; k++) {
    const r: Recipe = { delivery, element: any(C.ALL_ELEMENTS), mods: [any(C.ALL_MODS), any(C.ALL_MODS), any(C.ALL_MODS)].slice(0, 1 + (k % 3)), ...(k % 2 ? { when: any(C.ALL_WHEN), what: any(C.ALL_WHAT) } : { when: 'none', what: 'nova' }) }, two = any(C.ALL_ELEMENTS);
    if (k % 5 === 0 && two !== r.element) r.element2 = two;
    const e = evolutionOf(r); if (e && !by.has(e.id)) by.set(e.id, r);
  }
  const all = [...by.keys()].sort(); return all.length ? by.get(all[n % all.length])! : { delivery, element: any(C.ALL_ELEMENTS), mods: [any(C.ALL_MODS), any(C.ALL_MODS)], when: 'none', what: 'nova' };
}

/** the word `all`: see above */
export const ALL_OF_IT = { on: false };

/** every Keystone of the run, in the satchel or in a tower */
function stones(g: G) {
  const m: Record<string, number> = {};
  for (const [k, n] of Object.entries(g.run.cores)) if (n) m[k] = (m[k] ?? 0) + n;
  for (const t of g.world.towers) for (const c of t.cores ?? []) m[c] = (m[c] ?? 0) + 1;
  return m;
}
const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
/** everything about a run a player could notice */
export function sign(g: G) {
  const w = g.world, r = g.run;
  for (const t of w.towers) if (t.recipe.delivery === 'spring') w.plates.platesOf(t); // laid when first asked for
  return JSON.stringify({
    phase: r.phase, wave: r.wave, gold: w.gold, lives: [w.lives, w.maxLives], mana: r.mana, essence: r.essence, leaked: w.stats.leaked, tally: g.tally(), kinds: Array.from(w.killsByType),
    towers: w.towers.map((t) => [t.id, t.x, t.z, t.level, t.xp, t.kills, t.recipe, t.specs ?? [], t.cores ?? [], t.stats.damage, t.stats.rate, t.stats.range, t.link ?? -1, t.targetMode, g.invested(t), t.charge ?? 0, t.way ?? -2, t.recipe.delivery === 'spring' ? w.plates.platesOf(t).map((p) => [p.x, p.z, p.dx, p.dz]) : 0]),
    stones: stones(g), barricades: w.barricades.map((b) => [b.x, b.z, b.hp]), posts: w.posts.length, smelters: w.smelters.length,
    greed: r.greed, menace: r.menace, rerolls: r.rerolls, road: r.road, plan: [r.plan.total, r.plan.label], draft: r.draft, owed: r.owed, spoils: r.spoilWave, offer: r.keystoneOffer, finds: r.keystoneFinds, runes: [...r.unlocked].sort(), laws: r.laws, relics: r.relics,
  });
}
/** the paths of numbers that are no number */
function broken(o: object, path: string, out: string[], depth = 0) {
  if (depth > 5) return;
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(`${path}.${k} is ${v}`); }
    else if (v && typeof v === 'object' && !ArrayBuffer.isView(v) && !(v instanceof Map) && !(v instanceof Set)) broken(v, `${path}.${k}`, out, depth + 1);
  }
}

export function playRandom(seed: number, steps: number, reloads: boolean, late: boolean | number = false, layout = seed % LAYOUTS.length, /** a stored run to go on with instead of a new one */ from?: Record<string, string>): { errors: string[]; sign: string; wave: number; phase: string } {
  for (const k in store) delete store[k];
  const rnd = mulberry32(seed * 991 + 7), pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)], errors: string[] = [];
  const quiet = (g: G) => { g.toast = () => {}; return g; };
  let g = quiet(new Game());
  if (from) { Object.assign(store, from); g = quiet(new Game()); if (!g.loadSave()) return { errors: ['the stored run does not open'], sign: '', wave: 0, phase: 'menu' }; }
  else {
  unlockEverything(g.meta);
  g.newRun(seed * 37 + 2, { layout, startWave: late ? Math.max(12, Number(late)) : undefined, ...(ALL_OF_IT.on ? { danger: seed % 9, loadout: { master: MASTERS[seed % MASTERS.length].id, keepsakes: [KEEPSAKES[seed % KEEPSAKES.length].id] } } : { loadout: { master: 'engineer', keepsakes: seed % 3 ? [] : ['locket'] } }) });
  if (ALL_OF_IT.on) {
    for (const q of RELICS) if (rnd() < 0.3 && !g.run.relics.includes(q.id)) { g.run.relics.push(q.id); q.apply(g.world); }
    for (const c of CORES) if (c.kind === 'socket' && rnd() < 0.4) g.run.cores[c.id] = 1;
    const law = pick(CORES.filter((c) => c.kind === 'law')); if (rnd() < 0.5) { g.run.keystoneOffer = [law.id]; g.chooseKeystone(0); }
  }
  if (seed % 2) for (const [cat, ids] of [['mod', C.ALL_MODS], ['element', C.ALL_ELEMENTS], ['delivery', C.ALL_DELIVERIES], ['when', C.ALL_WHEN], ['what', C.ALL_WHAT]] as const) for (const id of ids) g.run.unlocked.add(`${cat}:${id}`);
  if (seed % 4 === 0) g.world.gold += 3000;
  if (late) { // the rules with the most moving parts, always there
    for (const p of ['mod:orbit', 'mod:catalyst', 'delivery:summon', 'element:poison', 'element:fire']) g.run.unlocked.add(p);
    for (const id of ['plague', 'twinsouls', 'pyre']) if (rnd() < 0.7) { g.run.relics.push(id); RELIC_BY_ID[id].apply(g.world); }
    g.run.cores.echo = 2;
  }
  }
  if (Number(late) > 21) g.run.endless = true; // after the siege is won
  if (late) g.world.lives = g.world.maxLives = 1e6;
  const h: Parameters<typeof Hand.takeTower>[1] = { placing: null, selected: null, arming: null, grafting: null, routing: null, moving: null };
  let undo: ReturnType<typeof Fit.applyFit> = null, began = ''; // the run as the wave that is on began
  const spot = (): [number, number] => { for (let k = 0; k < 60; k++) { const x = rnd() * 150 - 75, z = rnd() * 150 - 75; if (g.canPlace(x, z)) return [x, z]; } return [rnd() * 150 - 75, rnd() * 150 - 75]; };
  /** near a road, where a cradle or a plate can work */
  const beside = (): [number, number] => { for (let k = 0; k < 40; k++) { const [x, z] = road(), a = rnd() * 6.28, d = 4 + rnd() * 6, q: [number, number] = [x + Math.cos(a) * d, z + Math.sin(a) * d]; if (g.canPlace(...q)) return q; } return spot(); };
  const road = (): [number, number] => { const p = pick(g.map.paths).pts, q = Math.floor((rnd() * p.length) / 2); return [p[q * 2], p[q * 2 + 1]]; };
  const tower = () => pick(g.world.towers);
  const owned = <T extends string>(cat: string, all: readonly T[]) => all.filter((x) => g.run.unlocked.has(`${cat}:${x}`));
  /** after every step of the game: how full the world is. A picture never shows this much, and a browser would not hold it */
  const look = () => {
    const w = g.world, n = { shots: w.projectiles.length, fields: w.fields.length, events: w.events.length, beams: w.beams.length, stones: w.boulders.stones.length };
    for (const [k, v] of Object.entries(n)) most[k] = Math.max(most[k] ?? 0, v);
    if ((n.events > 40000 || n.shots > 8000 || n.stones > 500) && !errors.some((e) => e.startsWith('too much'))) errors.push(`too much at once: ${JSON.stringify(n)}`);
    w.events.length = 0; // the game reads and empties them with every frame
    for (const t of w.towers) if (t.recipe.delivery === 'spring') w.plates.platesOf(t); // and it draws the plates
  };
  const expect = (ok: boolean, what: string) => { if (!ok) errors.push(what); };
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  const acts: Record<string, () => void> = {
    build() { if (Hand.takeTower(g, h, Math.floor(rnd() * 7)).did === 'took') Hand.useAt(g, h, ...(rnd() < 0.6 ? beside() : spot()), rnd() < 0.3); Hand.drop(h); },
    plan() { const all = g.run.blueprints, m = owned('mod', C.ALL_MODS), d = owned('delivery', C.ALL_DELIVERIES), e = owned('element', C.ALL_ELEMENTS); if (all.length && d.length && e.length) all[Math.floor(rnd() * all.length)] = { delivery: rnd() < 0.5 && d.includes('spring') ? pick(['spring', 'boulder', 'cannon'] as const) : late && rnd() < 0.3 ? 'summon' : pick(d), element: pick(e), mods: m.length ? [late && rnd() < 0.5 ? pick(['orbit', 'catalyst'] as const) : pick(m), pick(m)].slice(0, Math.floor(rnd() * 3)) : [], ...(late && rnd() < 0.5 ? { when: pick(C.ALL_WHEN), what: pick(C.ALL_WHAT) } : { when: 'none' as const, what: 'nova' as const }) }; },
    turn() { const t = pick(g.world.towers.filter((t) => t.recipe.delivery === 'spring' || t.recipe.delivery === 'boulder')); if (t) g.cycleTarget(t.id); },
    sell() { const t = tower(); if (!t || rnd() > 0.4) return; const v = g.sellValue(t), paid = g.invested(t), gold = g.world.gold; g.sellTower(t.id); expect(near(g.world.gold - gold, v) && v <= paid / 2, `sold for ${v} of ${paid}`); },
    move() { const t = tower(); if (!t) return; h.selected = t.id; const cost = g.moveCost(t), gold = g.world.gold; if (Hand.takeMove(g, h).did === 'took') { const s = rnd() < 0.6 ? beside() : spot(), r = Hand.useAt(g, h, ...s, false); if (r?.did !== 'refused' && t.x === s[0]) expect(near(gold - g.world.gold, cost), 'moving took another price'); } Hand.drop(h); },
    level() { const t = tower(); if (t) for (let k = 0; k < 3; k++) g.buyLevel(t.id); },
    path() { const t = tower(); if (!t) return; const all = Object.values(SPEC_BY_ID), can = specsForTier(pendingSpecTier(t.level, t.specs), t.recipe.delivery, t.specs); g.chooseSpec(t.id, pick(can.length ? can : all).id); },
    fit() {
      const t = tower(); if (!t) return;
      const slot = pick(['mod:0', 'mod:1', 'mod:2', 'mod:3', 'element', 'when', 'what'] as const), f = rnd() < 0.25 ? Fit.takeOut(g, t, slot) : pick(Fit.optionsFor(g, t, slot)), gold = g.world.gold;
      const u = f && Fit.applyFit(g, t, f); if (!f || !u) return;
      undo = u; expect(near(gold - g.world.gold, f.cost - f.back), `${f.key} took another price`); expect(near(t.stats.damage, f.next!.damage), `${f.key} does other damage than its card`);
    },
    undo() { if (undo && Fit.undoFit(g, undo)) undo = null; },
    keystone() { const ids = Object.keys(g.run.cores).filter((k) => g.run.cores[k] > 0), t = tower(); if (ids.length && t) g.socketCore(t.id, pick(ids)); },
    absorb() {
      const a = tower(), b = tower(); if (!a || !b || a === b) return;
      const p = previewAbsorb(g, a.id, b.id)!.after; if (!g.graft(a.id, b.id)) return;
      for (const [k, v] of [['damage', a.stats.damage], ['dps', a.stats.dps * a.stats.rampMax], ['rate', a.stats.rate], ['range', g.world.effectiveRange(a)], ['level', a.level]] as const) expect(near(p[k], v), `Absorb showed ${k} ${p[k]} and gave ${v}`);
    },
    reforge() { const t = tower(), m = owned('mod', C.ALL_MODS); if (t) g.reforge(t.id, { ...t.recipe, mods: m.length ? [pick(m), pick(m)].slice(0, 1 + Math.floor(rnd() * 2)) : [], delivery: rnd() < 0.5 ? pick(owned('delivery', C.ALL_DELIVERIES)) : t.recipe.delivery, element: rnd() < 0.5 ? pick(owned('element', C.ALL_ELEMENTS)) : t.recipe.element }); },
    mutate() { const t = tower(); if (t && rnd() < 0.3) g.mutate(t.id); },
    route() { const a = tower(), b = pick(g.world.towers.filter((t) => t.recipe.delivery === 'prism')); if (a) g.routeTower(a.id, b && rnd() < 0.8 ? b.id : -1); },
    overclock() { const t = tower(); if (t) g.toggleOverclock(t.id); },
    target() { const t = tower(); if (t) g.cycleTarget(t.id); },
    post() { g.placePost(...road()); },
    barricade() { g.placeBarricade(...road()); },
    smelter() { if (rnd() < 0.4) g.placeSmelter(...spot()); },
    power() { if (ALL_OF_IT.on && rnd() < 0.5) g.run.mana = 200; if (Hand.takePower(g, h, pick(POWERS).id).did === 'took') Hand.useAt(g, h, ...road(), false); Hand.drop(h); },
    gates() { g.swingGates(); },
    greed() { g.setGreed(Math.floor(rnd() * 8) - 1); },
    cards() { if (g.run.phase !== 'draft') return; const k = rnd(); if (k < 0.2) g.skipDraft(); else if (k < 0.35) g.reroll(); else g.chooseDraft(Math.floor(rnd() * (g.run.draft!.length + 1))); },
    offer() { if (g.run.keystoneOffer) g.chooseKeystone(rnd() < 0.1 ? -1 : Math.floor(rnd() * 3)); },
    early() { g.callEarly(); },
    wave() { if (g.run.phase === 'build' && rnd() < 0.6) g.startWave(); },
    time() { for (let k = 0, n = 5 + Math.floor(rnd() * 60); k < n; k++) { g.update(0.05); look(); } },
  };
  if (late && !from) { g.world.gold += 9000; for (let k = 0; k < 14; k++) { acts.plan(); acts.build(); acts.level(); acts.path(); acts.fit(); acts.keystone(); } }
  if (late && !from && (PATHS.on || ALL_OF_IT.on)) {
    g.world.gold += 1e6;
    for (let k = 0; k < 13; k++) {
      const n = seed * 13 + k, { delivery, paths } = wanted(n), t = g.placeTower(evolved(seed + k, delivery, rnd), ...beside()); if (!t) continue;
      while (t.level < 9) g.buyLevel(t.id);
      for (const id of paths) g.chooseSpec(t.id, id);
    }
    g.world.gold = 9000;
  }
  const names = Object.keys(acts), close = mulberry32(seed * 7919);
  for (let s = 0; s < steps && errors.length < 6; s++) {
    if (g.run.phase === 'victory') { g.continueEndless(); endless++; }
    if (g.run.phase === 'defeat') { lost++; break; }
    let act = pick(names);
    if (g.run.phase === 'wave' && rnd() < 0.55) act = 'time';
    if (g.run.phase === 'draft' && rnd() < 0.5) act = 'cards';
    const had = stones(g), wave = g.run.wave, bad: string[] = [];
    const sums = [g.world.gold, g.run.mana, g.world.towers.length, g.run.phase].join();
    try { acts[act](); if (sums !== [g.world.gold, g.run.mana, g.world.towers.length, g.run.phase].join()) done[act] = (done[act] ?? 0) + 1; } catch (e) { errors.push(`step ${s} ${act}: ${(e as Error).stack}`); break; }
    const w = g.world, now = stones(g); look();
    if (!(w.gold >= 0)) bad.push(`gold ${w.gold}`);
    if (!(g.run.mana >= 0 && g.run.mana <= 300)) bad.push(`mana ${g.run.mana}`);
    broken(g.run, 'run', bad); broken(w.stats, 'stats', bad); for (const t of w.towers) broken(t, `tower ${t.id}`, bad);
    let alive = 0;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { alive++; if (!Number.isFinite(w.eX[i] + w.eY[i] + w.eZ[i] + w.eHp[i])) { bad.push(`enemy ${i} is nowhere`); break; } }
    if (alive !== w.aliveCount) bad.push(`${alive} enemies alive, ${w.aliveCount} counted`);
    if (act !== 'offer' && sum(now) !== sum(had)) bad.push(`Keystones ${JSON.stringify(had)} became ${JSON.stringify(now)}`);
    for (const t of w.towers) if (t.level >= 9 && t.specs?.length === 3 && (t.damageDealt > 0 || t.refracts)) for (const id of [...t.specs, ...(t.evolution ? [t.evolution] : [])]) {
      const key = t.evolution === id ? `evolution:${id}` : `${t.recipe.delivery}:${id}`; reached.set(key, (reached.get(key) ?? new Set()).add(`${seed}:${t.id}`));
    }
    if (new Set(w.towers.map((t) => t.id)).size !== w.towers.length) bad.push('two towers share an id');
    if (bad.length) errors.push(`step ${s} ${act}: ${bad.slice(0, 3).join('; ')}`);
    if (g.run.phase === 'wave' && (act === 'wave' || act === 'early') && g.run.wave !== wave) began = sign(g);
    else if (g.run.phase === 'wave' && began && close() < 0.08 && reloads) { // closed in the middle of a wave: it begins again, with stones and bodies wherever they were
      const kept = { ...store }, b = quiet(new Game()); if (!b.loadSave()) { errors.push(`step ${s}: the save does not load in a wave`); break; }
      if (b.run.phase === 'build') b.startWave();
      const after = sign(b); let i = 0; while (i < began.length && began[i] === after[i]) i++;
      Object.assign(store, kept); // this run goes on
      if (began !== after) errors.push(`step ${s} after ${act}, the wave begins otherwise: ${began.slice(Math.max(0, i - 60), i + 40)} <> ${after.slice(Math.max(0, i - 10), i + 40)}`);
    }
    if (close() < 0.12 && (g.run.phase === 'build' || g.run.phase === 'draft')) {
      undo = null; // it does not outlive the page
      if (!reloads) continue;
      const before = sign(g); g.autosave();
      const b = quiet(new Game());
      if (!b.loadSave()) { errors.push(`step ${s}: the save does not load`); break; }
      const after = sign(b); let i = 0; while (i < before.length && before[i] === after[i]) i++;
      if (before !== after) errors.push(`step ${s} after ${act}, a continued run differs: ${before.slice(Math.max(0, i - 60), i + 40)} <> ${after.slice(Math.max(0, i - 10), i + 40)}`);
      g = b;
    }
  }
  for (let n = 0; g.run.phase === 'wave' && n < 20 * 900; n++) { g.update(0.05); look(); } // whatever was done, the wave ends
  if (g.run.phase === 'wave') errors.push(`wave ${g.run.wave} never ends: ${g.world.aliveCount} alive, ${g.world.spawnQueue.length} to come`);
  return { errors, sign: sign(g), wave: g.run.wave, phase: g.run.phase };
}

/** both ways; every complaint in one list */
export function check(seed: number, steps: number, late: boolean | number = false, layout?: number): Step & { wave: number; phase: string; errors: string[] } {
  const a = playRandom(seed, steps, false, late, layout), b = playRandom(seed, steps, true, late, layout), errors = [...a.errors, ...b.errors.filter((e) => !a.errors.includes(e))];
  if (a.sign !== b.sign) { let i = 0; while (a.sign[i] === b.sign[i]) i++; errors.push(`closing and continuing changed the run: ${a.sign.slice(Math.max(0, i - 60), i + 40)} <> ${b.sign.slice(Math.max(0, i - 10), i + 40)}`); }
  return { wave: a.wave, phase: a.phase, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); if (args.includes('paths2')) PATHS.on = true; if (args.includes('oldpaths')) PATHS.on = false; if (args.includes('all')) ALL_OF_IT.on = true;
  const [seeds = 4, steps = 250, first = 1, late = 0, layout] = args.filter((a) => !['paths2', 'oldpaths', 'all'].includes(a)).map(Number);
  let failed = 0;
  for (let s = first; s < first + seeds; s++) {
    const t0 = Date.now(), r = check(s, steps, late, layout);
    console.log(`seed ${s}: wave ${r.wave}, ${r.phase}, ${((Date.now() - t0) / 1000).toFixed(0)}s ${r.errors.length ? '' : 'ok'}`);
    for (const e of r.errors.slice(0, 6)) console.log('  ' + e.slice(0, 500));
    failed += Number(r.errors.length > 0);
  }
  console.log('most at once: ' + JSON.stringify(most));
  console.log(`endless ${endless}, lost ${lost}, done: ${JSON.stringify(done)}`);
  const of = (key: string) => reached.get(key)?.size ?? 0;
  for (const d of C.ALL_DELIVERIES) console.log(`level 9 ${d}: ` + [0, 1, 2].flatMap((tier) => specsForTier(tier, d)).map((q) => `${q.id} ${of(`${d}:${q.id}`)}`).join(', '));
  console.log('level 9 Evolutions: ' + EVOLUTIONS.map((e) => `${e.name} ${of(`evolution:${e.name}`)}`).join(', '));
  process.exitCode = failed ? 1 : 0;
}
