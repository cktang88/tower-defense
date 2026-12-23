// What the game loads, in which order: the steps behind the loading screen, then everything that can wait.
//
//   title   bootSteps()       the world of the next run, the fortress, no monsters
//   run     runSteps()        only when the run is on another map than the one already standing
//   later   afterTitle()      pieces to build with, the first wave's monsters, shaders of effects, card art
//           planAhead()       every frame: monsters a few waves early, the next act's land from three waves before it
//
// Only the map and biome being played are ever built. Costs are measured (docs/design/loading.md).
import * as THREE from 'three/webgpu';
import type { App } from '../main';
import type { BiomeId } from '../sim/map';
import { ENEMY_INDEX } from '../sim/enemies';
import { WAVES_PER_ACT, planWave } from '../sim/waves';
import { LAYOUTS, FORTRESS } from '../sim/map';
import { LEVELS, levelPlan } from '../game/levels';
import { flags } from '../flags';
import { jobs, PRI, type Task } from '../perf/scheduler';
import { environmentJob, type EnvironmentHandle } from '../render/environment';
import { noiseJob } from '../render/environment/noiseTex';
import { foliageJob } from '../render/environment/foliage';
import { paintNoise } from '../render/engine';
import { requestGround } from '../render/environment/terrain';
import { bendJob } from '../render/elements/ground';
import { rockShapes } from '../render/environment/models';
import { fortressJob } from '../render/structures';
import { KIT_WORLD, KIT_BUILD, kitPieceJob, kitArrived } from '../render/structures/kit';
import { designTower } from '../render/structures/design';
import { markInk, INK } from '../render/post/ink';
import { METEOR, SPELL_BAR, prewarmSpells, trimSpells } from '../render/fx/spells';
import { puffJob } from '../render/fx/puffs';
import { shapesJob } from '../render/fx/paths3';
import { preloadArt } from './art';
import { say, about, part, type Step } from './loader';

const ACTS: BiomeId[] = ['barrows', 'frost', 'inferno'];
/** waves before an act ends when its successor's land is started */
const LAND_AHEAD = 3;
/** waves ahead that monster kinds are fetched */
const KINDS_AHEAD = 4;

export const worldKey = (seed: number, layout: number, biome: string, roads?: number[]): string => `${seed}/${layout}/${biome}${roads ? `/${roads.join('')}` : ''}`;

// ------------------------------------------------------------------ behind the loading screen
// Several steps share a title: what the player reads changes five times, the bar's shares stay exact.
const QUARRY = 'Quarrying stone and timber';
/** shaders the graphics driver may be building at once while more are written */
const IN_FLIGHT = 24;
/** whether shaders were built here before: browsers keep them, so a later visit is quicker */
const visited = { get yes() { try { return !!localStorage.getItem('foundry-visited'); } catch { return false; } }, set() { try { localStorage.setItem('foundry-visited', '1'); } catch { /* told again next time */ } } };
export function bootSteps(app: App, makeRenderers: (() => void)[], monsters: boolean): Step[] {
  let pieces: Task[] = [];
  return [
    { id: 'noise', cost: 480, label: QUARRY, *run() {
      // everything the next steps wait for is asked for now, so it arrives while the patterns are painted
      void rockShapes(); requestGround(app.game.biome);
      pieces = KIT_WORLD.map((id) => jobs.add(`piece: ${id}`, () => kitPieceJob(id), { priority: PRI.soon }));
      yield;
      let n = 0;
      for (const g of [paintNoise(), noiseJob(), foliageJob()]) while (!g.next().done) yield part(++n, 130, 'Stone patterns');
    } },
    { id: 'kit', cost: 500, label: QUARRY, *run() {
      for (let i = 0; i < pieces.length; i++) { yield pieces[i].done; yield say(i + 1, pieces.length, 'Building pieces'); }
      kitArrived('world');
    } },
    { id: 'make', cost: 470, label: QUARRY, *run() { for (let i = 0; i < makeRenderers.length; i++) { makeRenderers[i](); yield part(i + 1, makeRenderers.length, 'Towers, walls and spells'); } } },
    ...landSteps(app),
    { id: 'fortress', cost: 2100, label: 'Raising the fortress', *run() {
      let n = 0; const g = fortressJob(app.engine, FORTRESS.x, FORTRESS.h, FORTRESS.z);
      let r = g.next(); while (!r.done) { yield part(++n, 92, 'Walls and towers'); r = g.next(); }
      app.fortress = r.value;
      markInk(app.fortress.group, INK.structure);
    } },
    ...(monsters ? [monsterStep(app)] : []), // the title screen has none
    ...lastSteps(app),
  ];
}

/** a new run on another map: the fortress, the pieces and the effects are there already */
export const runSteps = (app: App): Step[] => [...landSteps(app), monsterStep(app), ...lastSteps(app, 1200), readyStep(app)];
/** the same map again, or the title's: its land stands, only what the battle will show may be missing. Empty: nothing worth a loading screen */
export const readySteps = (app: App): Step[] => app.quick || (app.warmer.pending().length < FEW && levelKinds(app).every((t) => app.horde.hasKind(t))) ? [] : [readyStep(app)];
const FEW = 4;
/** the longest the bar waits for what is only seen later, ms; the rest is prepared between the waves */
const READY_MS = 12000, /** and in front of the very first battle, which shows little and should start soon */ FIRST_MS = 3500;

function landSteps(app: App): Step[] {
  let next: EnvironmentHandle;
  return [
    { id: 'land', cost: 2100, label: 'Shaping the land', *run() {
      const g = app.game;
      let n = 0, part = 'Hills and roads', send: unknown;
      const job = environmentJob(app.engine, { ...g.map, biome: g.biome }, flags.terrain !== 'full');
      for (;;) {
        const r = job.next(send);
        if (r.done) { next = r.value; break; }
        if (typeof r.value === 'string') part = r.value;
        send = yield r.value instanceof Promise ? r.value : about(++n, 310, part);
      }
    } },
    { id: 'ground', cost: 900, label: 'Shaping the land', *run() {
      const t = next.warmables().textures;
      for (let i = 0; i < t.length; i++) { yield next.textureReady(t[i]); app.warmer.upload(t[i]); yield say(i + 1, t.length, 'Ground pictures'); }
      app.showWorld(next);
      // written now, so the graphics driver builds the land while the fortress goes up
      if (!app.quick) { emptyFrame(app); yield; yield* writeAll(app, app.warmer.pending(app.engine.scene, false), IN_FLIGHT, () => part(1, 1, 'Ground, trees and rocks')); }
    } },
  ];
}

function monsterStep(app: App): Step {
  return { id: 'monsters', cost: 450, label: 'Waking the horde', *run() {
    const kinds = kindsOf(app, 0);
    if (kinds.length) yield { frac: 0, detail: `Monster models, 0 of ${kinds.length}` };
    const tasks = kinds.map((t) => wantKind(app, t, PRI.now)); // all downloads at once
    for (let i = 0; i < kinds.length; i++) { yield tasks[i]?.done; yield say(i + 1, kinds.length, 'Monster models'); }
  } };
}

function lastSteps(app: App, shaders = 2200): Step[] {
  return [
    { id: 'shaders', cost: shaders, label: 'Painting the world', *run() {
      if (app.quick) return;
      emptyFrame(app);
      yield;
      const list = app.warmer.pending(app.engine.scene, false);
      const text = visited.yes ? 'Preparing materials for your graphics card' : 'Preparing materials for your graphics card. The first visit takes longest';
      yield part(0, 1, text);
      yield* writeAll(app, list, IN_FLIGHT, (n) => part(0.8 * n, list.length, text));
      for (let left = app.warmer.inFlight, most = Math.max(1, left); left; left = app.warmer.inFlight) { yield app.warmer.room(left - 1); yield part(1 - 0.2 * app.warmer.inFlight / most, 1, text); }
      visited.set();
    } },
    { id: 'gates', cost: 900, label: 'Opening the gates', *run() {
      if (app.quick) return;
      yield* unveil(app);
    } },
  ];
}

/** every kind an opening battle sends, its last wave's too, and whom a Warlord calls in; of a siege the first wave's */
function levelKinds(app: App): number[] {
  const l = app.game.level;
  if (!l) return kindsOf(app, 0);
  const out = new Set(l.waves.flatMap((w) => w.foes.map((f) => ENEMY_INDEX[f[0]])));
  if (out.has(ENEMY_INDEX.boss)) out.add(ENEMY_INDEX.wraith);
  return [...out];
}
/**
 * All a battle can show, finished before it opens. These shaders used to be written between the waves, and whoever began the first wave
 * at once got them in the middle of the fight: some forty stops of 50 to 400 ms on a slow computer, most of them in the busiest battle.
 */
function readyStep(app: App): Step {
  return { id: 'ready', cost: 1500, label: 'Loading the cannons', *run() {
    if (app.quick) return;
    const end = performance.now() + (app.game.level === LEVELS[0] ? FIRST_MS : READY_MS), late = () => performance.now() > end, text = 'Spells, sparks and smoke';
    const kinds = levelKinds(app), tasks = kinds.map((t) => wantKind(app, t, PRI.now));
    for (const t of tasks) yield t?.done;
    yield* shapesJob();
    const list = app.warmer.pending();
    for (let i = 0; i < list.length && !late(); i++) {
      yield app.warmer.write(list[i]); yield app.warmer.inFlight > IN_FLIGHT ? app.warmer.room(IN_FLIGHT) : undefined;
      yield part(0.6 * i, list.length, text);
    }
    const wait = (p: Promise<unknown>) => Promise.race([p, new Promise((r) => setTimeout(r, Math.max(0, end - performance.now())))]);
    yield wait(app.warmer.room(0)); yield part(0.7, 1, text);
    if (spells) { for (const t of spellTasks) t.priority = PRI.now; spellsNow = true; yield wait(spells()); spellsNow = false; }
    yield part(0.85, 1, 'Faces of the horde');
    if (app.engine.quality !== 'low') { // a click on one of them shows its close-up without a stop
      const near = kinds.slice(0, CLOSE_UPS);
      for (const t of near) app.horde.prepareCloseUp(t);
      while (!late() && near.some((t) => app.horde.hasKind(t) && !app.horde.closeUpMesh(t))) yield new Promise((r) => setTimeout(r, 40));
    }
  } };
}
/** as many close-up models as the horde keeps (HordeRenderer.useCloseUp) */
const CLOSE_UPS = 4;

type Drawn = THREE.Object3D & { material?: THREE.Material };
/** hide everything that is drawn, but not the lights: a different set of lights would change every shader */
function veil(app: App): () => void {
  const was: [THREE.Object3D, number][] = [];
  app.engine.scene.traverse((o) => { if ((o as Drawn).material) { was.push([o, o.layers.mask]); o.layers.mask = 0; } });
  return () => { for (const [o, m] of was) o.layers.mask = m; };
}
/** draw nothing once: builds the lens itself, and tells the warmer in what state the scene is really drawn (render/warm.ts) */
function emptyFrame(app: App): void {
  app.sleeper.frame(false); // before the veil, which works through the same layers
  const restore = veil(app);
  try { app.prime(); app.engine.render(); } finally { restore(); }
}
/** draw the scene a few objects more at a time, so shapes, shadows and uploads are not all paid for in one frame */
function* unveil(app: App): Generator<unknown, void> {
  const was: [THREE.Object3D, number][] = [];
  app.engine.scene.traverseVisible((o) => { if ((o as Drawn).material) { was.push([o, o.layers.mask]); o.layers.mask = 0; } });
  try {
    let step = 3;
    for (let i = 0; i < was.length;) {
      for (const end = Math.min(was.length, i + step); i < end; i++) was[i][0].layers.mask = was[i][1];
      const t = performance.now();
      app.engine.render();
      const ms = performance.now() - t;
      if (ms > 400) step = was.length; else if (ms < 12) step = Math.min(24, step * 2); else if (ms > 60) step = Math.max(1, step >> 1); // software rendering: stop splitting
      yield part(i, was.length, 'First light');
    }
  } finally { for (const [o, m] of was) o.layers.mask = m; }
}

// ------------------------------------------------------------------ what can wait
/** the kinds in the wave `ahead` waves from now (0: the one being fought or prepared), most numerous first */
export function kindsOf(app: App, ahead: number): number[] {
  const g = app.game, r = g.run, count = new Map<number, number>();
  const plan = ahead === 0 ? r.plan : g.level ? levelPlan(g.level, (r.phase === 'wave' ? r.wave : r.wave + 1) + ahead) : planWave((r.phase === 'wave' ? r.wave : r.wave + 1) + ahead, r.seed, 0, g.map.rifts, LAYOUTS[g.map.layout].sharedRoad);
  for (const q of plan.groups) { const t = ENEMY_INDEX[q.kind]; count.set(t, (count.get(t) ?? 0) + q.count); }
  return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

const kindTasks = new Map<number, Task>();
/** fetch a kind if nobody has, or hurry the request that is under way */
export function wantKind(app: App, t: number, priority: number): Task | null {
  if (app.horde.hasKind(t)) return null;
  const had = kindTasks.get(t);
  if (had && had.state !== 'done' && had.state !== 'failed') { had.priority = Math.min(had.priority, priority); return had; }
  if (had && app.horde.gaveUp(t)) return null;
  const task = jobs.add(`monster: ${app.horde.kindName(t)}`, () => app.horde.kindJob(t, app.quick || !app.settled ? undefined : (m) => app.warmer.warm(m)), { priority });
  kindTasks.set(t, task);
  // its afterimage is seen later than the monster itself
  if (!app.quick) void task.done.then(() => {
    const ghost = app.elements.ghosts.mesh(t);
    if (ghost) jobs.add(`shader: afterimage of a ${app.horde.kindName(t)}`, () => app.warmer.warm(ghost), { priority: PRI.idle, when: 'calm', lane: 'gpu' });
  });
  return task;
}

export function afterTitle(app: App): void {
  // the player may start building at once: pieces first
  const pieces = KIT_BUILD.map((id) => jobs.add(`piece: ${id}`, () => kitPieceJob(id), { priority: PRI.soon }));
  void Promise.all(pieces.map((p) => p.done)).then(() => { kitArrived('build'); blueprints(app); jobs.add('ghosts of what the bar builds', function* () { yield* app.aim.prepare(app.game.world); warmHidden(app); }, { priority: PRI.normal, when: 'calm' }); });
  app.palisades.prepare();
  jobs.add('militia', () => app.militia.load().then(() => warmHidden(app)), { priority: PRI.normal });
  app.fx.flip.load(app.engine.quality === 'low', app.quick ? undefined : (t) => app.warmer.upload(t));
  if (!app.quick) {
    trimSpells(app.engine.fx);
    jobs.add('picture of clouds', puffJob, { priority: PRI.soon, lane: 'gpu' }); // in slices, before the first shader wants it in one go
    warmHidden(app);
    spellShaders(app);
    jobs.add('portrait lens', () => app.inspectView.warmWorn(), { priority: PRI.idle + 1, when: 'calm', lane: 'gpu' });
  }
  preloadArt();
}

/** shaders of everything that exists but has not been seen: effects, rings, marks. A few at a time, never during a fight */
export function warmHidden(app: App): void {
  if (app.quick) return;
  for (const straight of [false, true]) jobs.add('where the ground bends', () => bendJob(straight), { priority: PRI.normal, when: 'calm' });
  jobs.add('shaders of effects', () => writeAll(app, app.warmer.pending(), 4), { priority: PRI.normal, when: 'calm', lane: 'gpu' });
}
/** Write these shaders one after another while the graphics driver builds the last few; `each` is told how many are written. */
function* writeAll(app: App, list: THREE.Object3D[], ahead: number, each?: (n: number) => unknown): Generator<unknown, void, any> {
  for (let i = 0; i < list.length; i++) { yield app.warmer.write(list[i]); yield app.warmer.inFlight > ahead ? app.warmer.room(ahead) : undefined; if (each) yield each(i + 1); }
}

/**
 * rollshade makes its spell meshes ahead and would then draw the whole scene once per batch through its own pass, which
 * wrote every shader in the game a second time (740 of them, in front of the player). Ours builds just the new meshes.
 */
let spells: (() => Promise<void>) | null = null, spellsNow = false;
const spellTasks = new Set<Task>();
function spellShaders(app: App): void {
  const rs = app.engine.fx as unknown as { compile?: (roots: THREE.Object3D[]) => Promise<void> } | null;
  if (!rs) return;
  if (app.engine.post) rs.compile = async (roots) => {
    // out of sight until they are ready, or the next frame would build all of them at once
    const shown: THREE.Object3D[] = [], list = roots.flatMap((q) => app.warmer.pending(q, false));
    for (const q of roots) q.traverse((o) => { if ((o as Drawn).material && o.visible) { shown.push(o); o.visible = false; } });
    await Promise.all(list.map((o) => { const t = jobs.add('shader: spells', () => app.warmer.warm(o), { priority: spellsNow ? PRI.now : PRI.idle, when: 'calm' }); spellTasks.add(t); void t.done.then(() => spellTasks.delete(t)); return t.done; }));
    for (const o of shown) o.visible = true; // rollshade puts them away itself, before the next frame
  };
  let made: Promise<void> | null = null;
  const all = spells = () => made ??= prewarmSpells(rs, SPELL_BAR);
  jobs.add('spell shaders', all, { priority: PRI.idle, when: 'calm', lane: 'gpu' });
}

const meteors = new Set<string>();
function meteorShaders(app: App): void {
  // a tower that calls meteors needs a few more spell meshes, by its element
  if (app.engine.fx && !app.quick) for (const r of app.game.run.blueprints) if ((r.delivery === 'meteor' || (r.when !== 'none' && r.what === 'meteor')) && !meteors.has(r.element)) {
    meteors.add(r.element);
    jobs.add(`shaders of a ${r.element} meteor`, () => prewarmSpells(app.engine.fx, METEOR(r.element)), { priority: PRI.idle, when: 'calm', lane: 'gpu' });
  }
}
/** the level-1 look of the blueprints in hand, so the first ghost under the cursor does not stall */
export function blueprints(app: App): void {
  meteorShaders(app);
  for (const r of app.game.run.blueprints) jobs.add('tower design', () => { designTower(r, 1); }, { priority: PRI.soon, when: 'calm' });
}

let planned: unknown = null, landTask: Task | null = null, landFor = '';
/** once a frame. Cheap: it only looks again when the wave plan changes */
export function planAhead(app: App): void {
  const g = app.game, r = g.run;
  if (!r) return;
  if (planned !== r.plan) {
    planned = r.plan;
    meteorShaders(app);
    for (const t of kindsOf(app, 0)) wantKind(app, t, PRI.now);
    // bosses, splitters and shamans call in others that are not in any plan
    for (const t of [ENEMY_INDEX.goblin, ...(r.plan.boss ? [ENEMY_INDEX.wraith] : [])]) wantKind(app, t, PRI.soon);
    for (let k = 1; k <= KINDS_AHEAD; k++) jobs.add('look ahead', () => { if (planned === r.plan) for (const t of kindsOf(app, k)) wantKind(app, t, k === 1 ? PRI.soon : PRI.normal + k); }, { priority: PRI.soon });
    reserve(app);
    // the close-up models a click is most likely to ask for: the wave's three commonest kinds, in the quiet before it
    if (!app.quick && app.engine.quality !== 'low') for (const t of kindsOf(app, 0).slice(0, 3)) jobs.add(`close-up: ${app.horde.kindName(t)}`, () => { if (planned === r.plan) app.horde.prepareCloseUp(t); }, { priority: PRI.idle + 2, when: 'calm' });
  }
  // the next act's land
  const env = app.env, left = WAVES_PER_ACT - (r.wave % WAVES_PER_ACT), act = Math.floor(r.wave / WAVES_PER_ACT);
  const want: BiomeId | null = g.biome !== app.lastBiome ? g.biome : r.wave > 0 && left <= LAND_AHEAD && act + 1 < ACTS.length ? ACTS[act + 1] : null;
  if (!env || !want || app.quick || env.biome === want || env.prepared === want) return;
  const id = `${want}@${env.group.uuid}`, urgent = g.biome === want;
  if (landFor === id && landTask && landTask.state !== 'failed' && landTask.state !== 'cancelled') { if (urgent) landTask.priority = PRI.now; return; }
  landFor = id;
  landTask = jobs.add(`next land: ${want}`, function* () { yield* env.prepareJob(want); yield* warmLand(app, env); }, { priority: urgent ? PRI.now : PRI.normal });
}
/** pictures and shaders of a land that is built but not shown */
function* warmLand(app: App, env: EnvironmentHandle): Generator<unknown, void, any> {
  if (!env.prepared) return;
  const { objects, textures } = env.warmables();
  for (const t of textures) { yield env.textureReady(t); app.warmer.upload(t); yield; }
  for (const root of objects) for (const o of app.warmer.pending(root)) yield jobs.add(`shader: ${o.name}`, () => app.warmer.warm(o), { priority: app.game.biome !== app.lastBiome ? PRI.now : PRI.normal, when: app.game.biome !== app.lastBiome ? 'any' : 'calm', lane: 'gpu' }).done;
  env.landReady = true;
}
/** room for the coming wave's bodies, so no buffer is regrown in the middle of it */
function reserve(app: App): void {
  const per = new Map<number, number>();
  for (const q of app.game.run.plan.groups) { const t = ENEMY_INDEX[q.kind]; per.set(t, (per.get(t) ?? 0) + q.count); }
  for (const [t, n] of per) jobs.add('room for the wave', () => app.horde.reserve(t, n), { priority: PRI.soon });
}
/** forget what was prepared for a run that is over */
export function newWorldPlans(): void { landTask?.cancel(); landTask = null; landFor = ''; planned = null; }
