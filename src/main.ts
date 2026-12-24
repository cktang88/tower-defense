import { uiZoom } from './ui/scale';
import { FoeTag } from './ui/foetag';
import { STALL, livesOf, ogreAtGate, wardStalls } from './game/warnings';
import "./ui/style.css";
// self-hosted OFL fonts (no CDN needed)
import "@fontsource/cinzel/500.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/cinzel/900.css";
import "./ui/routes.css";
// Cataclysm Foundry — entry point: wires engine, game, renderers, camera and input.
import * as THREE from 'three/webgpu';
import { closeSatchel, hoverFit, offerFresh, runeAct, runeState } from './ui/runes';
import { createEngine, type Engine } from './render/engine';
import { markInk, INK } from './render/post/ink';
import { buildEnvironment, type EnvironmentHandle } from './render/environment';
import { Warmer, traceShaders } from './render/warm';
import { health } from './render/health';
import { Sleeper } from './render/sleep';
import { manageKit } from './render/structures/kit';
import { breathe, inSlices, runSteps as load, stepTimes } from './load/loader';
import { LoadingScreen } from './load/screen';
import { loadingPicture } from './load/pictures';
import { net } from './load/net';
import { CODE_SHARE } from './load/share';
import { bootSteps, runSteps, readySteps, afterTitle, planAhead, blueprints, newWorldPlans, wantKind, worldKey, warmHidden } from './load/steps';
import { HordeRenderer } from './render/horde';
import { TowerRenderer, buildFortress } from './render/structures';
import { FxRenderer, fxAhead } from './render/fx';
import { fxNoiseTexture } from './render/fx/noise';
import { panelAhead } from './render/fx/spring';
import { ballAhead, rockAhead } from './render/structures/stone';
import { ElementFx } from './render/elements';
import { MUZZLE } from './sim/muzzles';
import { AFFIX, ENEMY_TYPES } from './sim/enemies';
import { StrataGreybox } from './render/strata/greybox';
import { nearGate } from './render/environment/gates';
import { BarricadeRenderer } from './render/barricades';
import { saveMeta } from './game/run';
import { Heatmap, heatMarkers } from './render/heat';
import { reportFor, lastWave } from './game/towerstats';
import { ReachRenderer } from './render/routes/reach';
import { ArcRenderer } from './render/routes/arc';
import { reachOf, type Plate } from './sim/spring';
import type { ElementId } from './sim/components';
import { RouteGuide, type GuideFrame, type RouteSetting } from './render/routes/guide';
import type { WavePlan } from './sim/waves';
import type { BarSetting } from './render/horde/bars';
import { MilitiaRenderer } from './render/militia';
import { Looks } from './render/looks';
import { dangerPick, prog } from './game/meta';
import { EconomyRenderer } from './render/economy';
import { CameraRig, TILT, wheelZoom } from './render/camera';
import { newerBuild, reloadTo } from './build';
import { Game } from './game/game';
import { UI } from './ui/ui';
import type { Inspector } from './ui/inspector';
import { hideHomeland, homelandOpen, homelandPicture, noInspector, screensHere } from './ui/late';
import { InspectView } from './render/inspect-view';
import { pickEnemy, pickTower, notableEnemies, type Ray } from './game/inspect';
import { STEP } from './game/clock';
import { steadySounds } from './game/steady-sounds';
import { showNoBuild } from './render/environment/nobuild';
import type { CraneGhost } from './render/fx/wrecker';
import { drawRoute, ghostRoutes, resolvePick } from './ui/circuit';
import { ghostAir } from './ui/air';
import { absorbCard, aimLabel, handTag, placeLabel } from './ui/powerbar';
import { previewAbsorb } from './game/absorb';
import { towerName } from './game/circuit-text';
import { spotWhy, clickSlack, drop, handKey, handLine, handThrow, handWays, holding, stepBack, takePower, turnWay, useAt, useOn } from './game/hand';
import { aimAt, type Aim } from './game/powers';
import { enrol, open, firstView } from './game/stages';
import { OPENING, openingCamera, sightOf } from './render/opening';
import { AimRenderer } from './render/aim';
import { drawnX, drawnZ } from './render/horde/place';
import { lieOn, MarkerRenderer, RING_CLEAR } from './render/markers';
import { towerMarkers, type Marker } from './game/markers';
import { LEVEL_BY_ID, nextLevel, ringsOf } from './game/levels';
import { isRoutable } from './sim/refraction';
import { flags } from './flags';
import { heightAt, floorAt, floorOf, overAt, mapAhead, FORTRESS, MAP_HALF, pathPoint, layoutIndex, roadAt } from './sim/map';
import { heightReach } from './sim/recipe';
import type { Recipe } from './sim/components';
import type { Tower } from './sim/types';
import { Sfx } from './audio';
import { sceneOf } from './music/director';
import { WarCalls } from './warcall/player';
import { ENEMY_INDEX } from './sim/enemies';
import { jobs, PRI, budgetFor, type Mode } from './perf/scheduler';
import { perf } from './perf/monitor';
import { mountPerf } from './perf/readout';
import { mountRows } from './perf/rows';
import { Quality } from './perf/quality';
import { QUALITIES, type QualityId } from './perf/governor';

declare global { interface Window { __ready?: boolean; game?: Game; app?: App } }

export class App {
  engine!: Engine;
  game = new Game();
  ui!: UI;
  inspector: Inspector | typeof noInspector = noInspector;
  inspectView!: InspectView;
  /** for tools/perf */
  readonly jobs = jobs;
  env: EnvironmentHandle | null = null;
  horde!: HordeRenderer;
  towers!: TowerRenderer;
  fx!: FxRenderer;
  /** picture settings: the chosen one, and Auto's search for a steady frame rate */
  quality!: Quality;
  private get wanted(): QualityId { if (flags.bench) return 'high'; const q = (flags.quality || this.game.meta.settings.quality) as QualityId; return QUALITIES.includes(q) ? q : 'auto'; }
  /** did the sim advance in this frame? */
  private stepped = false;
  elements!: ElementFx;
  palisades!: BarricadeRenderer;
  militia!: MilitiaRenderer;
  /** boss spawn serial -> time first noticed (or -1 once its intro card has played) */
  private bossSeen = new Map<number, number>();
  private frenzyShown = false;
  private foeTag: FoeTag | null = null;
  private gateWarned = -1;
  private extraShake = 0;
  economy!: EconomyRenderer;
  aim!: AimRenderer;
  markers!: MarkerRenderer;
  fortress: ReturnType<typeof buildFortress> | null = null;
  private looks = new Looks();
  rig!: CameraRig;
  sfx = new Sfx();
  /** the horns and drums of the army when a wave begins */
  private calls = new WarCalls(this.sfx, {
    side: (road) => { const p = this.game.map.paths[road % this.game.map.paths.length].spawn, right = this.tmpV.setFromMatrixColumn(this.engine.camera.matrixWorld, 0); return Math.max(-1, Math.min(1, ((p.x - this.rig.target.x) * right.x + (p.z - this.rig.target.z) * right.z) / 60)); },
    beat: (road, k) => { const p = this.game.map.paths[road % this.game.map.paths.length].spawn; this.fx.hillDust(p.x, heightAt(this.game.map, p.x, p.z), p.z, 30 + 90 * k); },
  });
  mouse = new THREE.Vector2();
  ground = new THREE.Vector3();
  groundValid = false;
  drag: { button: number; x: number; y: number; yaw: number; pitch: number; tx: number; tz: number; moved: boolean; /** a press on a gun or Prism that may become a drawn route */ route: number | null } | null = null;
  lastBiome = '';
  lastPhase = '';
  hover: number | null = null;
  clock = new THREE.Timer();
  frames = 0;
  /** the loading screen; it is on the page before any script (index.html, src/boot.ts) */
  screen = window.__screen ?? new LoadingScreen();
  warmer!: Warmer;
  sleeper!: Sleeper;
  /** the loading screen is up and the world behind it is not ready: nothing is simulated or drawn */
  busy = true;
  /** ?fast=1 (tests, software rendering): shaders are built when first drawn, and a new run loads on the spot */
  readonly quick = flags.fast;
  /** the map standing in `env` */
  private standing = '';
  /** the seed the next run gets unless it asks for one: the title screen already shows its map, so it starts at once */
  private nextSeed = 0;
  /** measurements for docs/design/loading.md and tools/perf/loadtrace.mjs */
  get loadTimes() { return { steps: stepTimes, bytes: net.bytes, files: net.log }; }
  tmpV = new THREE.Vector3();

  async start() {
    if (flags.bench) { // a speed test of an old build misleads: fetch the newest once
      const v = await newerBuild();
      if (v && !location.search.includes(`build=${v.slice(0, 8)}`)) { reloadTo(v); return; }
    }
    this.screen.say('Heating the forge', 'Graphics card');
    manageKit();
    await breathe();
    this.engine = await createEngine(document.getElementById('app')!, this.wanted);
    await breathe();
    this.warmer = new Warmer(this.engine);
    health.usePlainGround = () => this.env?.plainGround();
    health.save = () => { if (this.ui?.state.screen === 'game') this.game.autosave(); };
    this.sleeper = new Sleeper(this.engine.scene, this.warmer, (o) => jobs.add(`shader: ${o.name || o.parent?.name || o.type}`, () => this.warmer.warm(o), { priority: PRI.now }));
    if (flags.perf) traceShaders(this.engine);
    this.rig = new CameraRig(this.engine.camera);
    // a background world for the main menu: the saved run's, or the next one's
    const saved = flags.skipMenu ? null : this.game.savedWorld();
    // the title screen's players meet the tools one at a time; ?fast, ?play and tests have everything
    if (flags.fresh || !flags.skipMenu) enrol(this.game.meta, !!saved);
    this.nextSeed = flags.seed || rollSeed();
    // who still has opening battles ahead most likely plays the next one: its land is the one behind the title, so it starts at once
    const ahead = saved || flags.skipMenu || flags.seed || flags.layout !== undefined ? null : nextLevel(this.game.meta), at = saved ?? ahead;
    await inSlices(mapAhead(at?.seed ?? this.nextSeed, 'barrows', at?.layout ?? flags.layout, ahead?.roads));
    this.game.newRun(at?.seed ?? this.nextSeed, { layout: at?.layout ?? flags.layout, roads: ahead?.roads, startWave: flags.wave || undefined, idle: true });
    if (at) this.game.biome = at.biome;
    await breathe();
    await load(bootSteps(this, this.renderers(), flags.skipMenu), this.screen, CODE_SHARE);
    this.bindInput();
    this.busy = false;
    if (flags.skipMenu) { await this.ui.fetchScreens(); this.beginRun({ seed: this.nextSeed }); }
    else {
      this.ui.state.screen = 'menu'; this.game.paused = false; this.rig.dist = this.rig.wantDist = 150;
      void newerBuild().then((v) => { if (v) { this.ui.newBuild = v; this.ui.render(); } }); // offered on the title screen only
    }
    this.ui.render();
    this.engine.renderer.setAnimationLoop((t) => this.frame(t));
    if (flags.bench) void import('./perf/bench').then((m) => m.runBench(this));
  }

  /** everything that draws, one constructor at a time (load/steps.ts) */
  private renderers(): (() => void)[] { return [
    () => {
    this.horde = new HordeRenderer(this.engine, {
      lazy: true,
      sculpt: flags.procedural ? [] : flags.sculpt === 'all' ? ENEMY_TYPES.map((d) => d.kind) : flags.sculpt ? flags.sculpt.split(',') : undefined,
    });
    this.horde.onMissing = (t) => wantKind(this, t, 0);
    },
    () => { this.towers = new TowerRenderer(this.engine); this.towers.later = true; this.towers.rack = () => this.game.run?.blueprints ?? []; },
    () => { this.palisades = new BarricadeRenderer(this.engine); this.militia = new MilitiaRenderer(this.engine, false); this.economy = new EconomyRenderer(this.engine); this.aim = new AimRenderer(this.engine); this.markers = new MarkerRenderer(this.engine.scene); },
    () => { fxNoiseTexture(); }, ballAhead, rockAhead, panelAhead, ...fxAhead,
    () => { this.fx = new FxRenderer(this.engine); },
    () => { this.elements = new ElementFx(this.engine); },
    () => {
    this.elements.attach(this.horde); this.elements.callouts.gate.learnt = () => saveMeta(this.game.meta);
    if (!this.quick) { this.elements.warm = 0; this.elements.ghosts.auto = false; } // load/steps.ts builds these shaders one by one
    markInk(this.horde.group, INK.enemy); markInk(this.towers.group, INK.structure);
    this.fx.towerLookup = (id) => this.game.world.towers.find((t) => t.id === id);
    this.fx.foeAt = (i, serial, o) => {
      const w = this.game.world;
      if (!w.eAlive[i] || (serial >= 0 && w.eSerial[i] !== serial)) return false;
      const d = ENEMY_TYPES[w.eType[i]]; o.x = drawnX(w, i); o.y = w.hitY(i); o.z = drawnZ(w, i); o.r = d.radius * w.eScale[i] * 0.7;
      return true;
    };
    this.fx.groundAt = (x, z) => floorAt(this.game.map, x, z); // familiar hounds walk on the ground
    this.fx.paved = (x, z) => Math.min(1, roadAt(this.game.map, x, z) * 1.5);
    },
    () => {
    this.ui = new UI(this.game, document.getElementById('ui')!);
    this.guide = new RouteGuide(this.engine.scene, this.ui.root, (m) => (this.quick ? null : this.warmer.warm(m)));
    this.reach = new ReachRenderer(this.engine.scene); this.arc = new ArcRenderer(this.engine.scene);
    this.heatmap = new Heatmap(this.engine.scene, (m) => (this.quick ? null : this.warmer.warm(m)));
    this.inspectView = new InspectView(this.engine);
    this.inspectView.wears(...this.horde.worn, this.elements.marks.pool.mesh, this.elements.statues.pool.mesh);
    if (flags.fast) this.inspectView.prewarm = false;
    else {
      this.inspectView.canMark = (o) => { if (this.warmer.isWritten(o)) return true; if (!this.warmer.isReady(o)) void this.warmer.warm(o); return false; };
      this.horde.warmShadow = (m) => this.warmer.warmShadow(m);
      // a close-up model comes in small steps, each in its own frame: three pictures, its shader for the battle, its shader for the portrait
      this.horde.warm = async (m, maps) => {
        for (const t of maps) await jobs.add('close-up: picture', () => this.warmer.upload(t), { priority: PRI.now }).done;
        await this.warmer.warm(m); await this.inspectView.ensureWarm(m);
      };
    }
    this.ui.onScreens = (screens) => { // they come in after the title (ui/late.ts)
      this.ui.fx.onSting = (k) => this.sfx.uiSting(k); // reward reveals and picks (ui/reward.ts)
      this.inspector = new screens.Inspector(this.game, document.getElementById('ui')!);
      this.inspector.onBook = (id) => this.ui.guide(id);
      this.inspector.picked = () => { const id = this.ui.state.selected, t = id === null ? undefined : this.game.world.towerById(id); return t && t.recipe.delivery !== 'prism' ? t : null; };
      this.inspector.onJump = (x, z) => { this.rig.glide = { x, z }; };
      this.inspector.onRift = (path) => {
        const paths = this.game.map.paths, p = pathPoint(paths[path] ?? paths[0], 4, { x: 0, z: 0, tx: 0, tz: 0 });
        this.inspector.follow = false;
        this.rig.glide = { x: p.x, z: p.z };
        this.rig.wantDist = Math.min(this.rig.wantDist, 60);
      };
      this.ui.report.onTower = (id) => {
        const t = this.game.world.towerById(id); if (!t) return;
        drop(this.ui.state); this.ui.state.selected = id;
        this.rig.glide = { x: t.x, z: t.z }; this.rig.wantDist = Math.min(this.rig.wantDist, 60);
      };
    };
    this.ui.onGlide = (x, z) => { this.rig.glide = { x, z }; };
    this.ui.onOutcome = (o) => { if (o.did === 'refused') { if (o.why) this.sfx.play('resist'); } else if (o.did === 'cast') this.sfx.play('cataclysm'); else if (o.did === 'absorbed') this.sfx.play('levelup'); else if (o.did === 'built') this.sfx.play('build'); };
    this.ui.onStart = (o) => this.openRun(o);
    this.quality = new Quality({ engine: this.engine, horde: this.horde, fx: this.fx }, flags.fast ? 'high' : this.wanted);
    this.ui.onQuality = (q) => this.quality.set(q);
    this.ui.onMenu = () => { this.game.paused = true; this.game.autosave(); };
    this.ui.onCam = (what) => this.camButton(what);
    perf.where = () => { const r = this.game.run; return `${this.mode()}${this.ui.state.screen === 'game' ? `, wave ${r.wave}` : ''}, ${this.game.world.aliveCount} enemies, ${this.game.world.towers.length} towers`; };
    if (flags.perf && !flags.bench) { mountPerf(); mountRows({ game: this.game, engine: this.engine, horde: this.horde, quality: this.quality }); }
    window.game = this.game;
    window.app = this;
    } ];
  }

  /** a run asked for from the menus: behind the loading screen, unless its map is the one standing there already */
  private async openRun(o: { continue?: boolean; seed?: number; daily?: string; layout?: number; land?: number; level?: string; help?: number }) {
    if (this.busy) return;
    if (!o.continue && o.seed === undefined && !o.daily) o = { ...o, seed: this.nextSeed };
    const lv = o.level ? LEVEL_BY_ID[o.level] : undefined;
    const at: { seed: number; layout?: number; biome: string; roads?: number[] } | null = lv ?? (o.continue ? this.game.savedWorld() : { seed: o.land ?? o.seed!, layout: o.daily ? undefined : o.layout ?? flags.layout, biome: 'barrows' });
    if (!this.quick && at && this.standing !== worldKey(at.seed, at.layout ?? layoutIndex(at.seed), at.biome, at.roads)) {
      this.busy = true;
      await this.screen.open(loadingPicture(o.level, at.biome, at.seed + this.game.meta.runs)); // covered first: making the run's map takes a moment too
      await inSlices(mapAhead(at.seed, lv?.biome ?? 'barrows', at.layout ?? undefined, at.roads));
      this.busy = false;
    }
    this.beginRun(o);
  }

  beginRun(o: { continue?: boolean; seed?: number; daily?: string; layout?: number; land?: number; level?: string; help?: number }) {
    if (!screensHere()) { this.ui.bring(() => this.beginRun(o)); return; }
    const g = this.game;
    this.inspector.close(false);
    if (o.continue && g.loadSave()) { /* loaded */ } else g.newRun(o.seed ?? (flags.seed || undefined), { level: o.level, help: o.help, startWave: flags.wave || undefined, danger: o.daily ? 0 : dangerPick(g.meta), daily: o.daily, layout: o.daily ? undefined : o.layout ?? flags.layout, land: o.land });
    g.paused = flags.paused || g.resumed;
    g.speed = flags.speed;
    this.ui.state.screen = 'game';
    drop(this.ui.state); this.ui.state.selected = null; this.ui.state.slot = 0;
    this.nextSeed = flags.seed || rollSeed();
    this.enterWorld();
    if (this.quick) this.towers.prewarmBlueprints(g.run.blueprints); else blueprints(this);
    this.rig.giveBack();
    const look = g.level?.look ?? firstView(g) ?? OPENING;
    this.rig.target.set(look[0], 0, look[1]); this.rig.wantDist = look[2];
    const opens = sightOf(openingCamera(g.map, look, this.engine.camera.aspect)); // the player may look elsewhere now: whatever is in either picture is not skipped
    g.sight = (x, y, z) => opens(x, y, z) || sightOf(this.engine.camera)(x, y, z);
    if (flags.demo) {
      this.demo(flags.demo);
      const ts = this.game.world.towers;
      if (ts.length && ts.every((t) => Number.isFinite(t.x + t.z))) {
        let x = 0, z = 0;
        for (const t of ts) { x += t.x; z += t.z; }
        this.rig.target.set(x / ts.length, 0, z / ts.length);
        this.rig.dist = this.rig.wantDist = ts.length > 4 ? 70 : 48;
      }
    }
    if (!this.busy) this.clearBuilt();
    if (flags.cam) {
      const [x, y, z, tx, ty, tz] = flags.cam.split(',').map(Number);
      const off = new THREE.Vector3(x - tx, y - ty, z - tz);
      this.rig.target.set(tx, ty, tz);
      this.rig.dist = this.rig.wantDist = off.length();
      this.rig.yaw = Math.atan2(off.x, off.z);
      this.rig.pitch = Math.asin(off.y / off.length());
    }
    this.ui.levelBegun();
    this.ui.render();
  }

  private strataBox: StrataGreybox | null = null;
  /** no trees or rocks where things are built */
  private clearBuilt() {
    for (const t of this.game.world.towers) this.env?.clearArea?.(t.x, t.z, 3.2);
    for (const m of this.game.world.smelters) this.env?.clearArea?.(m.x, m.z, 4.5);
    const l = this.game.level;
    if (!l) return;
    const eye = openingCamera(this.game.map, l.look ?? OPENING).position;
    for (const [x, z] of ringsOf(l)) this.env?.clearArea?.(x, z, RING_CLEAR, eye); // nor in front of a ring, as the battle opens
  }

  /** the land for the run that has just begun: there already, or loaded behind the loading screen */
  private enterWorld() {
    const g = this.game, key = worldKey(g.map.seed, g.map.layout, g.biome, g.map.roads);
    newWorldPlans();
    const stands = this.standing === key && !!this.env, steps = stands ? readySteps(this) : [];
    if (stands) { this.env!.regrow(); this.dress(); this.frames = 0; if (!steps.length) return; }
    if (this.quick) { this.showWorld(buildEnvironment(this.engine, { ...g.map, biome: g.biome })); return; }
    this.busy = true;
    window.__ready = false;
    void (async () => {
      if (!this.screen.up) await this.screen.open(loadingPicture(g.level?.id, g.biome, g.map.seed));
      await load(stands ? steps : runSteps(this), this.screen);
      this.clearBuilt();
      this.frames = 0;
      this.busy = false;
    })();
  }

  /** put a finished land under the game and free the last one */
  showWorld(env: EnvironmentHandle) {
    const old = this.env;
    this.env = env;
    health.again();
    if (!env.group.parent) env.enter();
    old?.leave(env);
    const g = this.game;
    this.standing = worldKey(g.map.seed, g.map.layout, g.biome, g.map.roads);
    this.dress();
  }
  /** tell everything that stands on the land about it */
  private dress() {
    const g = this.game, map = g.map;
    this.elements.setWorld(map);
    this.rig.ground = (x, z) => heightAt(map, x, z);
    this.strataBox?.dispose(); this.strataBox = g.world.strata.on ? new StrataGreybox(g.world) : null;
    if (this.strataBox) this.engine.scene.add(this.strataBox.mesh);
    this.horde.setBiome(g.biome);
    this.lastBiome = g.biome;
    this.engine.setWorld(map, g.biome);
  }
  /** the next act's land takes over: at once when it was prepared (load/steps.ts), else as soon as it is */
  private turnLand() {
    const g = this.game, env = this.env;
    if (!env || g.biome === this.lastBiome || !(this.quick || (env.prepared === g.biome && env.landReady))) return;
    env.setBiome(g.biome); this.horde.setBiome(g.biome); this.engine.setWorld(g.map, g.biome); this.lastBiome = g.biome;
    this.standing = worldKey(g.map.seed, g.map.layout, g.biome, g.map.roads);
  }
  /** aim the camera and set the per-frame state once, so a first frame can be drawn before the loop runs */
  prime() { this.rig.update(0); this.env?.setShadowFocus(this.rig.target.x, this.rig.target.z, 90); }

  /** scripted showcases for screenshots: ?demo=showcase|blackhole|gatling|cluster|frost|lighthouse|mine|summon|meteor|nova */
  demo(name: string) {
    const g = this.game, w = g.world;
    w.gold = 1e6;
    for (const k of ['delivery', 'element', 'mod', 'when', 'what']) void k;
    const all = new Set<string>();
    for (const id of ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor', 'harpoon', 'boulder', 'spring', 'wrecker', 'prism']) all.add('delivery:' + id);
    for (const id of ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold']) all.add('element:' + id);
    for (const id of ['split', 'multishot', 'pierce', 'bounce', 'chain', 'return', 'orbit', 'accelerate', 'homing', 'explosive', 'growing', 'overcharge', 'rapid', 'giant', 'lingering', 'duplicate', 'shatter', 'vortex']) all.add('mod:' + id);
    for (const id of ['none', 'hit', 'kill', 'crit', 'timer', 'shatter']) all.add('when:' + id);
    for (const id of ['recast', 'nova', 'singularity', 'meteor', 'chain', 'shards']) all.add('what:' + id);
    g.run.unlocked = all;
    const builds: Record<string, Recipe[]> = {
      showcase: [
        { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
        { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'multishot'], when: 'hit', what: 'recast' },
        { delivery: 'bolt', element: 'gravity', mods: ['vortex', 'explosive'], when: 'kill', what: 'singularity' },
        { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
        { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
        { delivery: 'meteor', element: 'fire', mods: ['split', 'lingering'], when: 'kill', what: 'meteor' },
        { delivery: 'summon', element: 'poison', mods: ['duplicate', 'multishot'], when: 'kill', what: 'nova' },
        { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
      ],
      blackhole: [{ delivery: 'bolt', element: 'gravity', mods: ['vortex', 'vortex', 'rapid'], when: 'kill', what: 'singularity' }],
      gatling: [{ delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'multishot'], when: 'kill', what: 'chain' }],
      cluster: [{ delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'split'], when: 'none', what: 'nova' }],
      frost: [{ delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' }],
      lighthouse: [{ delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'none', what: 'nova' }],
      // area towers: lobbed rune mines, a kennel pack (twins + a colossus), a splitting meteor dish, a swelling vortex obelisk
      mine: [{ delivery: 'mine', element: 'lightning', mods: ['multishot', 'explosive'], when: 'none', what: 'nova' }],
      summon: [
        { delivery: 'summon', element: 'fire', mods: ['duplicate', 'multishot'], when: 'none', what: 'nova' },
        { delivery: 'summon', element: 'frost', mods: ['giant'], when: 'none', what: 'nova' },
      ],
      meteor: [{ delivery: 'meteor', element: 'fire', mods: ['split', 'explosive', 'lingering'], when: 'none', what: 'nova' }],
      nova: [{ delivery: 'nova', element: 'gravity', mods: ['growing', 'vortex', 'orbit'], when: 'none', what: 'nova' }],
    };
    if (name === 'circuit') {
      // one plain fire Gatling behind two Prisms: the frost one splits it, the venom one makes the shards explode
      const guns: Recipe = { delivery: 'bolt', element: 'fire', mods: ['rapid'], when: 'none', what: 'nova' };
      const lens = (element: Recipe['element'], mods: Recipe['mods']): Recipe => ({ delivery: 'prism', element, mods, when: 'none', what: 'nova' });
      const road = g.map.paths[2], q = { x: 0, z: 0, tx: 0, tz: 0 };
      for (let s = 50; s < road.length - 30; s += 2) for (const side of [1, -1]) {
        pathPoint(road, s, q);
        const at = (along: number, off: number) => [q.x + q.tx * along - q.tz * off * side, q.z + q.tz * along + q.tx * off * side] as const;
        const A = at(2, 20), B = at(-6, 12.5), C = at(6, 7.5);
        if (![A, B, C].every(([x, z]) => g.canPlace(x, z))) continue;
        const gun = g.placeTower(guns, ...A)!, p1 = g.placeTower(lens('frost', ['split']), ...B)!, p2 = g.placeTower(lens('poison', ['explosive']), ...C)!;
        for (const t of [gun, p1, p2]) { t.level = 5; }
        w.recompileAll(); w.route(p1.id, p2.id); w.route(gun.id, p1.id);
        g.startWave();
        return;
      }
    }
    const list = builds[name] ?? builds.showcase;
    // place along the middle road, both sides
    const p = g.map.paths[2];
    let placed = 0;
    const pp = { x: 0, z: 0, tx: 0, tz: 0 };
    for (let s = 40; s < p.length - 20 && placed < list.length * 2; s += 7) {
      pathPoint(p, s, pp);
      const x = pp.x, z = pp.z;
      for (const off of [7, -7, 9, -9, 11]) {
        const tx = x + off, tz = z;
        if (g.canPlace(tx, tz)) { const t = g.placeTower(list[placed % list.length], tx, tz); if (t) { t.level = 5; w.recompile(t); } placed++; break; }
      }
    }
    g.run.mana = 300;
    g.startWave();
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    const dom = this.engine.renderer.domElement;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => this.sfx.unlock(), { capture: true }); // menus too
    // fingers: one is the left button, two draw the field nearer or push it away (without this the browser keeps both gestures for itself)
    dom.style.touchAction = 'none';
    const fingers = new Map<number, { x: number; y: number }>(), apart = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); };
    const lift = (e: PointerEvent) => { fingers.delete(e.pointerId); };
    dom.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId); if (!f) return;
      const was = fingers.size === 2 ? apart() : 0;
      f.x = e.clientX; f.y = e.clientY;
      if (was) this.rig.zoom(was / apart(), null);
    });
    addEventListener('pointerup', lift); addEventListener('pointercancel', (e) => { lift(e); this.drag = null; });
    dom.addEventListener('pointerdown', (e) => {
      if (fingers.size > 1) { this.drag = null; return; } // a second finger is no click
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); this.cx = e.clientX; this.cy = e.clientY; // a tap has no move before it
      this.drag = { button: e.button, x: e.clientX, y: e.clientY, yaw: this.rig.yaw, pitch: this.rig.pitch, tx: this.rig.target.x, tz: this.rig.target.z, moved: false, route: e.button === 0 ? this.routeSource() : null };
      this.sfx.unlock();
    });
    addEventListener('pointermove', (e) => { this.onField = e.target === dom; this.cx = e.clientX; this.cy = e.clientY; });
    this.ui.root.addEventListener('contextmenu', (e) => { e.preventDefault(); if (holding(this.ui.state)) { this.cancel(); return; } const id = this.ui.pageAt(e.target as Element); if (id !== undefined) this.ui.guide(id); });
    addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (d?.moved && d.route !== null && this.ui.state.routing === d.route) { this.dropRoute(); return; }
      if (!d || d.moved) return;
      if (d.button === 0 && e.target === dom) this.click();
      if (d.button === 2) { const id = holding(this.ui.state) || this.ui.state.screen !== 'game' ? undefined : this.pageUnder(dom); if (id) this.ui.guide(id); else this.cancel(); }
    });
    dom.addEventListener('pointermove', (e) => {
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      if (!e.buttons) this.drag = null; // let go outside the window, or in another one: the view must not follow the bare cursor
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > (d.route !== null ? 5 : clickSlack(this.ui.state))) {
        if (!d.moved && d.route !== null) { const st = this.ui.state; st.selected = st.routing = d.route; this.ui.render(); }
        d.moved = true;
      }
      if (d.moved && d.route !== null) return; // drawing a route: the ground stays put
      // right-drag: orbit (yaw) and tilt (pitch); left/middle-drag: grab-and-pan the ground
      if (d.button === 2) { this.rig.yawGoal = null; this.rig.yaw = d.yaw - dx * 0.0045 * this.rig.speed; this.rig.pitch = THREE.MathUtils.clamp(d.pitch + dy * 0.003 * this.rig.speed, TILT.min, TILT.max); }
      if (d.moved && (d.button === 1 || d.button === 0)) {
        this.rig.glide = null; this.rig.panned = true;
        const s = this.rig.dist * 1.25 / innerHeight;
        const fx = Math.sin(this.rig.yaw), fz = Math.cos(this.rig.yaw);
        this.rig.target.x = d.tx - (dx * fz + dy * fx) * s;
        this.rig.target.z = d.tz - (-dx * fx + dy * fz) * s;
      }
    });
    dom.addEventListener('wheel', (e) => {
      e.preventDefault(); // a pinch or a sideways swipe on a trackpad must not zoom or leave the page
      const f = wheelZoom(e.deltaY, e.deltaMode, e.ctrlKey, this.rig.speed);
      if (f === 1) return;
      if (f < 1) this.pick(); // zoom toward the cursor
      this.rig.zoom(f, f < 1 && this.groundValid ? this.ground : null);
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const k = /^Digit\d$/.test(e.code ?? '') ? e.code[5] : e.key.toLowerCase(); // Shift+1 is still 1
      if (homelandOpen()) { if (k === 'escape') hideHomeland(this.game); if (k === ' ' || k === 'tab') e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // Cmd+C copies, Ctrl+R reloads: neither is an order
      this.rig.keys.add(k);
      if (e.repeat) { if (k === ' ' || k === 'tab') e.preventDefault(); return; } // a held key moves the view; it does not flick a power on and off
      const g = this.game, st = this.ui.state;
      if (k === '?' || k === '/' || k === 'f1') { e.preventDefault(); this.rig.keys.delete(k); this.ui.guide(this.pageUnder(document.elementFromPoint(this.cx, this.cy))); this.ui.render(); return; }
      if (this.ui.campaignKey(k)) { this.rig.keys.delete(k); return; }
      if (this.ui.newsKey(k)) { e.preventDefault(); return; }
      if (st.screen !== 'game') { if (k === 'escape' && st.screen !== 'menu') { this.ui.back(); this.ui.render(); } return; }
      if (this.ui.report.key(k)) { this.rig.keys.delete(k); e.preventDefault(); this.ui.render(); return; }
      if (this.ui.menuOpen && k !== 'escape') { if (k === ' ' || k === 'tab') e.preventDefault(); return; } // nothing behind the menu hears a key
      if (g.run.phase === 'draft' && g.run.draft && !this.ui.report.holds && k >= '1' && k <= String(g.run.draft.length)) { g.chooseDraft(Number(k) - 1); this.ui.render(); return; }
      // a draft or the end-of-run screen is modal; the Forge only answers to F / Esc: keys must not reach the board behind them
      const ph = g.run.phase;
      if (ph === 'draft' || ph === 'victory' || ph === 'defeat') { if (k === ' ') e.preventDefault(); if (k === 'escape') { if (ph === 'draft') this.ui.toggleMenu(); else this.ui.leave(); /* as the button does: a battle of the road leads back to its map */ this.ui.render(); } return; }
      if (this.ui.gateAsk) { if (k === 'escape' || (k === 'enter' && (e.target as HTMLElement).tagName !== 'BUTTON')) this.ui.answerGate(k === 'enter'); return; } // Tab and Space work its two buttons
      if (this.ui.stone && k !== 'escape') { if (k === ' ' || k === 'tab') e.preventDefault(); return; }
      if (st.forge && k !== 'f' && k !== 'escape') { if (this.ui.forgeKey(k)) e.preventDefault(); return; }
      const o = handKey(g, st, k);
      if (o) this.ui.tell(o);
      else if (k === 'f' && open(g, 'forge')) { if (st.forge) st.forge = null; else this.ui.openForge(st.selected !== null ? { kind: 'tower', id: st.selected } : { kind: 'blueprint', index: st.placing ?? st.slot ?? 0 }); }
      else if (k === 'i' && open(g, 'forge') && (!g.level || open(g, 'modifier'))) { drop(st); runeAct(g, 'satchel', '', null); if (runeState.satchel) { st.selected = null; this.inspector.close(); } } // they would lie over each other
      else if (k === 'tab' && (g.fresh || runeState.satchel || st.selected !== null)) { if (this.ui.focusPanel()) e.preventDefault(); return; } // walk the open panel's buttons
      else if (k === 'tab') { e.preventDefault(); this.cycleElites(e.shiftKey ? -1 : 1); return; }
      else if (k === ' ') { g.paused = !g.paused; e.preventDefault(); }
      else if (k === 'enter' && this.inspector.open && this.inspector.enter()) { e.preventDefault(); return; } // into the enemy's window; Tab and Enter go on from there
      else if (k === 'enter' && holding(st)) this.click(); // what is in hand goes where the cursor is, or in the middle of the view without a mouse
      else if (k === 'enter') this.ui.begin();
      else if (k === 'escape') { if (this.ui.menuOpen) this.ui.toggleMenu(false); else if (this.ui.stone) this.ui.stone = false; else if (st.forge) st.forge = null; else if (holding(st) || st.selected !== null || g.fresh || runeState.satchel) this.cancel(); else if (this.inspector.open) this.inspector.close(); else this.ui.toggleMenu(true); }
      else if ((k === 'delete' || k === 'backspace') && runeState.slot && st.selected !== null) { runeState.slot = runeState.pick = null; e.preventDefault(); } // with a slot's list open the key is meant for the rune: it must not sell the tower
      else if (k === 'delete' || k === 'backspace') { if (st.selected !== null) { g.sellTower(st.selected); st.selected = null; drop(st); } }
      else if (k === 'o' && open(g, 'overclock') && st.selected !== null) g.toggleOverclock(st.selected);
      else if (k === 't' && turnWay(g, st, this.ground.x, floorOf(g.map, this.ground.x, this.ground.z), this.ground.z)) { /* the lit road turns */ }
      else if (k === 't' && st.selected !== null && (open(g, 'aim') || ['boulder', 'spring', 'wrecker'].includes(g.world.towerById(st.selected)?.recipe.delivery ?? ''))) this.ui.turnAim();
      else if (k === 'u' && open(g, 'upgrade') && st.selected !== null) g.buyLevel(st.selected);
      else if (k === 'p') this.guide.toggle();
      else if (k === 'y') this.ui.report.toggleHeat();
      this.ui.render();
    });
    addEventListener('keyup', (e) => this.rig.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.rig.keys.clear());
    // the picture may stand still while the page is away, so the music is told at once
    const front = (yes: boolean) => { this.away = !yes; if (this.settled) this.music(); };
    addEventListener('blur', () => front(false)); addEventListener('focus', () => front(true));
    addEventListener('pointerdown', () => front(true), { capture: true });
    document.addEventListener('visibilitychange', () => front(!document.hidden));
    // closing or reloading the page keeps what was built since the last wave (a wave itself starts over, as ever)
    const keep = () => { if (!this.busy && this.ui.state.screen === 'game') this.game.autosave(); };
    addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
  }

  /** aim the camera at the densest knot of living enemies (optionally only a given enemy kind index) */
  focusHorde(dist = 46, type = -1) {
    const w = this.game.world;
    const C = 12, cells = new Map<number, { n: number; x: number; z: number }>();
    for (let i = 0; i < w.eX.length; i++) {
      if (!w.eAlive[i] || (type >= 0 && w.eType[i] !== type)) continue;
      const k = Math.floor(w.eX[i] / C) * 1000 + Math.floor(w.eZ[i] / C);
      const c = cells.get(k) ?? { n: 0, x: 0, z: 0 };
      c.n++; c.x += w.eX[i]; c.z += w.eZ[i]; cells.set(k, c);
    }
    let best: { n: number; x: number; z: number } | null = null;
    for (const c of cells.values()) if (!best || c.n > best.n) best = c;
    if (!best) return 0;
    this.rig.target.set(best.x / best.n, 0, best.z / best.n);
    this.rig.dist = this.rig.wantDist = dist;
    return best.n;
  }

  /** test hook: fast-forward the simulation by `sec` seconds without rendering (keeps the last 0.5s of events for the FX) */
  advance(sec: number) {
    const w = this.game.world;
    const steps = Math.round(sec * 30);
    for (let k = 0; k < steps; k++) {
      this.game.update(1 / 30 / Math.max(1, this.game.speed));
      if (k < steps - 15) w.drain();
    }
  }

  cancel() {
    const st = this.ui.state;
    if (holding(st)) stepBack(st); // one step at a time: first what is in hand, then the open slot, the runes, the tower
    else if (runeState.slot) runeState.slot = null;
    else if (runeState.satchel) closeSatchel(this.game);
    else if (this.game.fresh) this.game.fresh = null; // keep it for later
    else st.selected = null;
    this.ui.render();
  }

  // ---- Refraction Circuits: draw a route by dragging tower to tower, or Route (L) and a click
  /** the tower under the cursor, picked by its whole height (the gem floats 5.6 m up, well off its ground point) */
  towerUnder(reach = 3.2): Tower | null {
    const t = pickTower(this.game.world.towers, this.mouseRay(), this.groundValid ? this.engine.camera.position.distanceTo(this.ground) : Infinity);
    if (t) return t;
    const id = this.groundValid ? this.towerAt(this.ground.x, this.ground.z, reach) : null;
    return id === null ? null : this.game.world.towerById(id) ?? null;
  }
  /** a press here may start a route: on a gun or Prism, with a free hand, once there is a Prism to route to */
  private routeSource(): number | null {
    const st = this.ui.state, w = this.game.world;
    if (st.screen !== 'game' || st.placing !== null || st.arming || st.grafting !== null || !w.towers.some((t) => t.recipe.delivery === 'prism')) return null;
    this.pick();
    const t = this.towerUnder();
    return t && isRoutable(t.recipe.delivery) ? t.id : null;
  }
  /** finish the route being drawn on the tower under the cursor; returns false when nothing was decided */
  private endRoute(dropped = false): boolean {
    const st = this.ui.state, g = this.game, from = st.routing === null ? null : g.world.towerById(st.routing);
    if (!from) { st.routing = null; return false; }
    this.pick();
    const p = resolvePick(g.world, from, this.towerUnder());
    const ok = p.kind === 'link' ? g.routeTower(p.src.id, p.lens.id) : p.kind === 'direct' && !dropped ? g.routeTower(from.id, -1) : false; // a shaky click on a tower must not unroute it
    if (ok) this.sfx.play('zap');
    return ok;
  }
  private dropRoute() { this.endRoute(true); this.ui.state.routing = null; this.ui.render(); }
  /** which way they will come: arrows on the roads, winged arcs for flyers (render/routes) */
  guide!: RouteGuide;
  /** the stretches of road a tower in the hand would hit (render/routes/reach.ts) */
  private reach!: ReachRenderer; private arc!: ArcRenderer;
  private craneGhost: CraneGhost | null = null;
  private plateGhost: { plates: Plate[]; x: number; y: number; z: number; element: ElementId } | null = null;
  private platesOf = (t: Tower) => this.game.world.plates.platesOf(t);
  /** a deck goes see-through while foes are under it and nobody is on it, so the horde is never lost from sight */
  private decks: number[] = []; private deckGoal: number[] = []; private deckHold: number[] = []; private deckLook = 0;
  private updateDecks(dt: number) {
    const spans = this.env?.deckSpans, w = this.game.world;
    if (!spans?.length) return;
    dt = Math.min(dt, 0.1); // a slow picture must not eat up the hold
    if ((this.deckLook -= dt) <= 0) {
      this.deckLook = 0.15;
      spans.forEach((s, i) => {
        let under = false, on = false;
        for (let k = 0; k < w.eCount && !on; k++) {
          if (!w.eAlive[k] || w.ePath[k] < 0) continue;
          const d = Math.hypot(w.eX[k] - s.x, w.eZ[k] - s.z);
          if (w.eLvl[k]) on = d < s.r + 6; else under ||= d < s.r; // closed again before anybody steps on it
        }
        if (on) { this.deckGoal[i] = 0; this.deckHold[i] = 1.2; }
        else if (under && !(this.deckHold[i] > 0 && !this.deckGoal[i])) { this.deckGoal[i] = 1; this.deckHold[i] = 1.2; }
      });
    }
    spans.forEach((_, i) => {
      // it stays as it is for a good second after the last foe that wanted it so, then eases over
      if ((this.deckHold[i] = Math.max(0, (this.deckHold[i] ?? 0) - dt)) === 0) this.deckGoal[i] = 0;
      const was = this.decks[i] ?? -1, goal = this.deckGoal[i] ?? 0, now = was < 0 ? goal : goal > was ? Math.min(goal, was + dt / 0.7) : Math.max(goal, was - dt / 0.7);
      if (now !== was) { this.decks[i] = now; this.env!.setDeckClear(i, now * now * (3 - 2 * now)); }
    });
  }
  private guideFrame = { open: false } as GuideFrame;
  private updateGuide(dt: number) {
    if (!this.settled || !this.env) return; // its shader is made after the title screen
    const st = this.ui.state, g = this.game, f = this.guideFrame, s = g.meta.settings;
    f.map = g.map; f.shut = g.world.shut; f.bridges = this.env.bridges; f.plan = g.run.plan; f.phase = g.run.phase; f.camera = this.engine.camera; f.dt = dt; f.zoom = uiZoom(s);
    f.gate = g.run.phase === 'build' && g.world.gate >= 0 ? { cost: g.gateCost(), swung: !!g.run.swung, swing: () => this.ui.askGate() } : null;
    f.setting = (s.routes ?? 'build') as RouteSetting;
    f.open = st.screen === 'game' && !homelandOpen();
    f.at = this.groundValid && st.placing === null && !st.arming && st.routing === null && !st.forge ? this.ground : null;
    this.guide.frame(f);
    if (this.guide.visible && g.worth) { g.toast(g.worth, 'info', 1); g.worth = ''; }
    if (this.guide.visible && !s.routesTold) { s.routesTold = true; saveMeta(g.meta); g.toast('Arrows show the roads the next wave takes. P shows or hides them', 'info', 1, 'routes'); }
  }
  private viewProj = new THREE.Matrix4();
  private tipLeft = ''; private tipTop = '';
  /** the towers coloured by how much they did in the last wave (ui/summary.ts switches it) */
  private heatmap!: Heatmap;
  private updateHeat(dt: number) {
    if (!this.settled || !this.env) return;
    const g = this.game, w = g.world, R = this.ui.report, on = R.heatOn && this.ui.state.screen === 'game' && !homelandOpen(), wave = on ? lastWave(g) : 0;
    this.heatmap.frame(on, on ? `${g.run.seed}|${wave}|${R.heatBy}|${w.towers.map((t) => `${t.id}@${t.x},${t.z}`).join()}` : '', () => {
      const rep = reportFor(g, wave), rec = w.led.waves.find((q) => q.wave === wave);
      return rep ? heatMarkers(rep, rec, R.heatBy, g.map, this.env!.bridges, (id) => { const t = w.towerById(id); return t ? { x: t.x, y: t.y, z: t.z, top: this.towers.topOf(id) } : null; }) : [];
    }, this.engine.camera, innerHeight, dt);
  }
  private routeTip = document.createElement('div');
  private tipH = 0; private tipW = 0;
  /** the cursor in pixels, also over the panels (this.mouse only follows it over the battlefield) */
  private cx = innerWidth / 2; private cy = innerHeight / 2; // until the mouse moves, what is in hand is in the middle, like its ghost
  private markAge = 1; private markTime = 0;
  /** marks over towers: looked at five times a second, moved on every frame (they pulse in real time, also while paused) */
  private updateMarkers(real: number) {
    const st = this.ui.state;
    this.markers.frame(this.markTime += real);
    if ((this.markAge += real) < 0.2) return;
    this.markAge = 0;
    const w = this.game.world;
    // a level's free building spots, and the place or the tower the advice talks about
    const g = this.game, spots = new Map<number, { x: number; z: number }>(), extra: Marker[] = [], hint = st.screen === 'game' ? this.ui.hint : null, over = g.run.phase === 'victory' || g.run.phase === 'defeat';
    if (st.screen === 'game' && !over && !st.arming) for (const [k, [x, z]] of (g.sites ?? []).entries()) if (g.canPlace(x, z) && (g.run.phase === 'build' || st.placing !== null)) { spots.set(-10 - k, { x, z }); extra.push({ id: -10 - k, meaning: 'fit' }); }
    if (hint?.spot) { spots.set(-1, hint.spot); extra.push({ id: -1, meaning: 'spec' }); }
    const at = (id: number) => { const s = spots.get(id); return s ? { x: s.x, y: heightAt(g.map, s.x, s.z), z: s.z, top: 0, lie: lieOn((x, z) => heightAt(g.map, x, z), s.x, s.z) } : null; };
    this.markers.set(st.screen !== 'game' || (this.ui.report.heatOn && !this.absorb) ? extra : [...extra, ...towerMarkers(this.game, { fits: this.ui.fits, hover: this.onField ? this.hover : null, busy: holding(st) || !!st.forge, absorb: this.absorb, away: (t) => { const v = this.tmpV.set(t.x, t.y, t.z).project(this.engine.camera); return v.z > 1 ? 1e3 : Math.hypot(v.x * innerWidth, v.y * innerHeight); } })], (id) => { if (id < 0) return at(id); const t = w.towerById(id); return t ? { x: t.x, y: t.y, z: t.z, top: this.towers.topOf(id), lie: lieOn((x, z) => heightAt(g.map, x, z), t.x, t.z) } : null; });
  }

  /** Absorb in hand: the two towers it is about, for the marks, and what would come of it (worked out when that changes, then twice a second) */
  private absorb: { keep: number | null; eat: number | null } | null = null;
  private absorbKey = ''; private absorbHtml = ''; private absorbAt = 0;
  private updateAbsorb(): string {
    const st = this.ui.state, g = this.game, first = st.arming === 'absorb';
    if (st.screen !== 'game' || (!first && st.grafting === null)) { this.absorb = null; this.absorbKey = ''; return ''; }
    const at = this.onField ? this.towerUnder()?.id ?? null : null, was = this.absorb;
    this.absorb = first ? { keep: at, eat: null } : { keep: st.grafting, eat: at === st.grafting ? null : at };
    if (was?.keep !== this.absorb.keep || was?.eat !== this.absorb.eat) this.markAge = 1; // the marks follow at once
    const { keep, eat } = this.absorb;
    if (keep === null || eat === null) { this.absorbKey = ''; return ''; }
    const key = `${keep}/${eat}`, now = performance.now();
    if (key !== this.absorbKey || now - this.absorbAt > 500) {
      if (key !== this.absorbKey) { this.absorbKey = key; st.seen = null; this.absorbSince = now; }
      const p = previewAbsorb(g, keep, eat), a = g.world.towerById(keep), b = g.world.towerById(eat);
      this.absorbAt = now; this.absorbHtml = p && a && b ? absorbCard(p, towerName(a), towerName(b)) : '';
    }
    if (this.absorbHtml && now - this.absorbSince > 300) st.seen = eat; // long enough on screen to have been noticed
    return this.absorbHtml;
  }
  private absorbSince = 0;

  /** what the power in hand would do; null: nothing to show */
  aimed: Aim | null = null;
  private aimAge = 0;
  /** is the cursor over the battlefield, not over a panel? */
  private onField = true;
  /** once a frame. Looks again only when the cursor moved, and a few times a second because foes do */
  private updateAim(over: boolean) {
    const st = this.ui.state, id = st.screen === 'game' && over ? st.arming : null;
    if (!id) { if (this.aimed) this.aim.show(this.game.world, this.aimed = null); return; }
    const { x, y, z } = this.ground, a = this.aimed;
    if (!a || a.id !== id || ++this.aimAge > 12 || !st.arming || x !== this.aimX || z !== this.aimZ || Math.abs(y - this.aimY) > 1) {
      this.aimAge = 0; this.aimX = x; this.aimY = y; this.aimZ = z;
      this.aimed = aimAt(this.game, id, x, z, this.ground.y);
    }
    this.aim.show(this.game.world, this.aimed);
  }
  /** a ward that keeps standing says why; an ogre on the last stretch gets the title a Warlord gets, once a wave */
  private warn(real: number) {
    const g = this.game, w = g.world, tag = this.foeTag ??= new FoeTag(this.ui.root), on = this.ui.state.screen === 'game' && g.run.phase === 'wave';
    if (on && !g.paused) {
      const i = wardStalls(g); if (i >= 0) tag.say(STALL.text, w.eSerial[i]);
      if (this.gateWarned !== g.run.wave) {
        const o = ogreAtGate(w);
        if (o >= 0) {
          this.gateWarned = g.run.wave;
          this.ui.banner(`${ENEMY_TYPES[w.eType[o]].name} near the gate`, `It costs ${livesOf(w, 'ogre', (w.eAffix[o] & AFFIX.champion) !== 0)} lives if it gets through`, 'boss');
          this.extraShake = Math.max(this.extraShake, 0.4);
        }
      }
    }
    if (tag.serial < 0) return;
    let at: { x: number; y: number } | null = null;
    if (on) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eSerial[i] === tag.serial) {
      const v = this.tmpV.set(w.eX[i], w.eY[i] + ENEMY_TYPES[w.eType[i]].height * w.eScale[i] + 1.6, w.eZ[i]).project(this.engine.camera), z = uiZoom(g.meta.settings);
      if (v.z < 1 && Math.abs(v.x) < 0.9 && v.y < 0.75 && v.y > -0.7) at = { x: ((v.x + 1) / 2 * innerWidth) / z, y: ((1 - v.y) / 2 * innerHeight) / z };
      break;
    }
    tag.frame(on ? real : 99, at);
  }
  /** the place a crane or a plate in the hand is about: the card at the cursor keeps off it */
  private willHit: THREE.Vector3 | null = null; private willHitAt = new THREE.Vector3();
  private aimX = NaN; private aimY = 0; private aimZ = NaN;

  /** every frame: the lines, rings and label for a route being drawn, or for what the build ghost would link */
  private updateRouting() {
    const st = this.ui.state, w = this.game.world, R = this.fx.routes, tip = this.routeTip;
    if (!tip.id) { tip.id = 'routetip'; tip.className = 'hidden'; this.ui.root.appendChild(tip); }
    R.selected = st.selected; this.fx.looked = [st.selected, this.hover];
    R.preview = null;
    let html = '', ok = true, aim = false;
    const merge = this.updateAbsorb();
    const from = st.screen === 'game' && st.routing !== null ? w.towerById(st.routing) : null;
    if (st.routing !== null && !from) st.routing = null;
    if (from) { const d = drawRoute(w, from, this.towerUnder(), this.groundValid ? this.ground : null); R.preview = d.preview; html = d.html; ok = d.ok; }
    else if (st.screen === 'game' && st.placing !== null && this.groundValid && this.onField) {
      const b = this.game.run.blueprints[st.placing], G = this.ground;
      const d = b && this.game.canPlace(G.x, G.z) ? ghostRoutes(this.game, b, G.x, floorOf(this.game.map, G.x, G.z), G.z) : null;
      if (d) { R.preview = d.preview; html = d.html; }
      if (b && this.game.canPlace(G.x, G.z)) html += (html ? '<br>' : '') + ghostAir(this.game, b, G.x, floorOf(this.game.map, G.x, G.z), G.z);
      else if (b) { html = placeLabel(this.game, G.x, G.z); ok = false; }
    } else if (merge) html = merge;
    else if (this.aimed && this.onField) { html = aimLabel(this.game, this.aimed); ok = this.aimed.ok; }
    if (!html && !holding(st) && this.onField && this.hover !== null && this.hover !== st.selected /* its panel says it, and may lie under this note */ && st.screen === 'game' && this.ui.fits) { const t = w.towerById(this.hover); if (t) html = hoverFit(this.game, t); }
    // what is in hand follows the cursor everywhere, so it is never a surprise that a click places something
    const full = this.groundValid && this.onField, tag = st.screen === 'game' && !merge && (full || !this.ui.tipOpen) ? handTag(this.game, st, (i) => this.ui.towerName(i), full) : '';
    if (merge) aim = true;
    if (tag) { html = full && html ? `${tag}<div class="more">${html}</div>` : tag; aim = true; }
    tip.classList.toggle('mini', !!tag && !full);
    this.ui.root.classList.toggle('tagged', !!merge || (!!tag && full)); // the line above the bar need not say it twice
    tip.classList.toggle('hidden', !html);
    if (!html) return;
    if (tip.dataset.h !== html) { tip.dataset.h = html; tip.innerHTML = html; this.tipH = tip.offsetHeight; this.tipW = tip.offsetWidth; }
    tip.classList.toggle('bad', !ok); tip.classList.toggle('aim', aim);
    const z = uiZoom(this.game.meta.settings), at = merge ? w.towerById(this.absorb!.eat!) : undefined;
    let mx = this.cx, my = this.cy;
    if (at) { // the card stands beside the tower it is about, on the side with room, clear of the bar
      const v = this.tmpV.set(at.x, at.y + 3, at.z).project(this.engine.camera), x = (v.x + 1) / 2 * innerWidth;
      mx = x + 44 + this.tipW * z < innerWidth - (st.selected === null ? 0 : 350 * z) ? x + 24 : x - 64 - this.tipW * z; my = (1 - v.y) / 2 * innerHeight - this.tipH * z / 2 - 18;
    }
    const v = tag && full && !at && this.willHit ? this.tmpV.copy(this.willHit).project(this.engine.camera) : null, aside = v !== null && (v.x + 1) / 2 * innerWidth > mx - 30 && mx - 30 - this.tipW * z > 200 * z, above = v !== null && (1 - v.y) / 2 * innerHeight > my - 30 && my - 30 - this.tipH * z > 100 * z;
    if (aside) mx -= 50 + this.tipW * z; if (above) my -= 48 + this.tipH * z;
    const left = Math.round(Math.min(mx + 20, innerWidth - 340 * z) / z) + 'px', top = Math.round(Math.max(8, tag && !full ? my - 58 * z : Math.min(my + 18, innerHeight - Math.max(150, this.tipH + (merge ? 130 : 12)) * z)) / z) + 'px';
    if (this.tipLeft !== left) tip.style.left = this.tipLeft = left;
    if (this.tipTop !== top) tip.style.top = this.tipTop = top;
  }

  /** the Field Guide's page about what is under the cursor: a piece of the interface, an enemy, a tower; '' for none */
  private pageUnder(el: Element | null): string {
    const ui = this.ui.pageAt(el); if (ui !== undefined || !this.onField || this.ui.state.screen !== 'game') return ui ?? '';
    const i = this.pickFoe(); if (i >= 0 && !this.towerHides(i)) return `foe:${ENEMY_TYPES[this.game.world.eType[i]].kind}`;
    const t = this.towerUnder(); return t ? t.recipe.delivery === 'prism' ? 'prism' : `part:delivery:${t.recipe.delivery}` : '';
  }
  /** the enemy under the cursor (or -1): stops at the ground so nothing behind a ridge is picked */
  pickFoe(): number { return pickEnemy(this.game.world, this.mouseRay(), this.groundValid ? this.engine.camera.position.distanceTo(this.ground) : Infinity); }
  private mouseRay(): Ray {
    this.caster.setFromCamera(this.mouse, this.engine.camera);
    const { origin: o, direction: d } = this.caster.ray;
    return { ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z };
  }
  private caster = new THREE.Raycaster();
  /** both are under the cursor: the tower has it when it stands in front, or when the cursor is on its foot */
  private towerHides(foe: number): boolean {
    const t = this.towerUnder(1.8), w = this.game.world, c = this.engine.camera.position;
    if (!t) return false;
    return (this.groundValid && this.towerAt(this.ground.x, this.ground.z, 1.8) !== null) || Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) < Math.hypot(w.eX[foe] - c.x, w.eY[foe] - c.y, w.eZ[foe] - c.z);
  }

  inspectFoe(i: number, jump = false) {
    const st = this.ui.state, w = this.game.world;
    st.selected = null; st.grafting = null; closeSatchel(this.game);
    this.inspector.inspect(i);
    this.inspectView.setBackdrop(homelandPicture(ENEMY_TYPES[w.eType[i]].kind));
    if (jump) { this.rig.glide = { x: w.eX[i], z: w.eZ[i] }; this.rig.wantDist = Math.min(this.rig.wantDist, 58); }
    this.ui.render();
  }

  /** Tab: walk the elites, heavies and bosses from the front of the horde backwards */
  cycleElites(dir: number) {
    const list = notableEnemies(this.game.world);
    if (!list.length) return;
    const at = list.indexOf(this.inspector.idx);
    this.inspectFoe(list[at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length], true);
  }

  /** the pointer rests on a monster: it shows its health, and its close-up is fetched and built before the click */
  private foresee(): void {
    if (this.frames % 6) return;
    const free = this.onField && this.ui.state.screen === 'game' && !holding(this.ui.state), i = free ? this.pickFoe() : -1;
    this.hoverFoe = i >= 0 && !this.towerHides(i) ? i : -1;
    if (this.quick || this.frames % 12 || !free || this.inspector.open) return;
    const t = i < 0 ? -1 : this.game.world.eType[i];
    if (t >= 0 && t === this.foreseen) this.horde.prepareCloseUp(t);
    this.foreseen = t;
  }
  private hoverFoe = -1;
  private foreseen = -1;

  /** per frame: live panel, marker, follow camera and portrait aim */
  /** the first frame has been shown */
  settled = false;
  private lastFrame = 1e9;
  private inspectSerial = 0;
  updateInspector(dt: number) {
    const I = this.inspector, st = this.ui.state, ph = this.game.run?.phase;
    if (I.open && (st.screen !== 'game' || st.selected !== null || st.forge || ph === 'draft' || ph === 'victory' || ph === 'defeat')) I.close(st.screen === 'game');
    this.ui.root.classList.toggle('inspecting', I.open);
    I.update(dt);
    const f = I.focus();
    if (this.rig.panned) { this.rig.panned = false; I.follow = false; }
    // its own body, dying included; once the slot belongs to a newcomer there is nothing left to show up close
    const body = f && (f.alive || !this.game.world.eAlive[I.idx]) ? I.idx : -1;
    this.horde.setCloseUp(body, body < 0 ? -1 : this.game.world.eType[body]);
    if (!f) { this.inspectView.mark(null); this.inspectSerial = 0; return; }
    if (I.follow && f.alive) this.rig.glide = { x: f.x, z: f.z };
    this.inspectView.mark(f, f.tone, floorAt(this.game.map, f.x, f.z, f.y));
    this.inspectView.aim(f, dt, this.inspectSerial !== I.serial, this.horde.closeUpHead);
    this.inspectSerial = I.serial;
  }

  click() {
    const g = this.game, st = this.ui.state;
    if (st.screen !== 'game') return;
    this.pick();
    if (st.routing !== null) { const t = this.towerUnder(); if (!t || this.endRoute()) st.routing = null; this.ui.render(); return; } // a refused pick stays armed
    if (st.arming === 'absorb' || st.grafting !== null) { this.ui.tell(useOn(g, st, this.towerUnder()?.id ?? null), undefined, { x: this.cx, y: this.cy }); this.ui.render(); return; }
    // a free hand on a hill of the dead blows it, whoever stands on it
    if (!holding(st) && this.groundValid && g.blowHill(this.ground.x, this.ground.z)) { this.sfx.play('cataclysm'); this.extraShake = Math.max(this.extraShake, 1); this.ui.render(); return; }
    // a free hand on a foe inspects it; placing, arming and grafting always come first
    const foe = holding(st) ? -1 : this.pickFoe();
    if (!this.groundValid) {
      const t = holding(st) ? null : this.towerUnder();
      if (foe >= 0 && !this.towerHides(foe)) this.inspectFoe(foe);
      else if (t) { st.selected = t.id; this.inspector.close(); this.ui.render(); }
      else if (holding(st)) { this.ui.tell({ did: 'refused', power: st.arming ?? undefined, slot: st.placing ?? undefined, why: 'No ground here' }, undefined, { x: this.cx, y: this.cy }); this.ui.render(); }
      return;
    }
    const { x, z } = this.ground;
    if (foe >= 0 && !this.towerHides(foe)) { this.inspectFoe(foe); return; }
    // a building still in hand never hides what is on the board: a click on a tower or an enemy puts it away and selects that
    if (st.arming === 'smelter' || st.arming === 'post' || st.arming === 'barricade' || (st.placing !== null && !g.canPlace(x, z))) {
      const on = this.towerUnder(2.4)?.id ?? null, seen = on === null ? this.pickFoe() : -1;
      if (on !== null || seen >= 0) {
        drop(st);
        if (on !== null) { st.selected = on; this.inspector.close(); this.ui.render(); } else this.inspectFoe(seen);
        return;
      }
    }
    const o = useAt(g, st, x, z, this.rig.keys.has('shift'), this.ground.y);
    if (o) {
      if (o.at) this.env?.clearArea?.(o.at.x, o.at.z, o.at.r);
      this.ui.tell(o, undefined, { x: this.cx, y: this.cy });
      this.ui.render();
      return;
    }
    const hit = this.towerUnder()?.id ?? null;
    if (g.fresh && !g.fresh.startsWith('delivery:') && hit !== null && !holding(st)) { // the tower's panel opens with the won rune picked; its button pays, a click on a tower never does
      offerFresh(g, g.world.towerById(hit)!); st.selected = hit; this.inspector.close();
      this.ui.render(); return;
    }
    if (hit === null && !holding(st) && g.world.gate >= 0 && nearGate(g.map, x, z)) { this.ui.askGate(); return; }
    st.selected = hit;
    this.inspector.close();
    this.ui.render();
  }

  towerAt(x: number, z: number, reach = 3.2): number | null {
    let best: number | null = null, bd = reach * reach;
    for (const t of this.game.world.towers) {
      const d = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d < bd) { bd = d; best = t.id; }
    }
    return best;
  }

  /** the ground under the cursor. A tower or a Smelter in the hand slides to the nearest place that takes it: from far above nobody sees where the road or a slope ends */
  pick() {
    this.pickGround();
    const st = this.ui.state, g = this.game;
    if (st.screen !== 'game' || !this.groundValid || (st.placing === null && st.moving == null && st.arming !== 'smelter')) return;
    const G = this.ground, at = g.canPlace(G.x, G.z, st.moving ?? -1) || this.towerUnder(2.4) ? null : g.spotNear(G.x, G.z, st.moving ?? -1); // a click on a tower is for the tower
    if (at) G.set(at[0], heightAt(g.map, at[0], at[1]), at[1]);
  }

  /** march the mouse ray over the heightfield */
  private pickGround() {
    const cam = this.engine.camera;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.mouse, cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    const map = this.game.map;
    let t = 0, prevAbove = true;
    this.groundValid = false;
    for (let i = 0; i < 700; i++) {
      t += i < 100 ? 0.5 : 1;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (Math.abs(x) > MAP_HALF || Math.abs(z) > MAP_HALF) { if (y < -30) break; continue; }
      const h = heightAt(map, x, z);
      if (map.over !== null) { // the top of a deck is there to click on too
        const q = overAt(map, x, z);
        if (q > h + 1 && y <= q && y > q - 1.5 && !this.seeThrough(x, z)) { const f = (q - y) / d.y; this.ground.set(x + d.x * f, q, z + d.z * f); this.groundValid = true; return; }
      }
      const above = y > h;
      if (!above && prevAbove) {
        // refine
        let a = t - (i < 100 ? 0.5 : 1), b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          const mx = o.x + d.x * m, my = o.y + d.y * m, mz = o.z + d.z * m;
          if (my > heightAt(map, mx, mz)) a = m; else b = m;
        }
        this.ground.set(o.x + d.x * b, 0, o.z + d.z * b);
        this.ground.y = heightAt(map, this.ground.x, this.ground.z);
        this.groundValid = true;
        return;
      }
      prevAbove = above;
    }
  }

  private seeThrough(x: number, z: number): boolean { return !!this.env?.deckSpans?.some((s, i) => (this.decks[i] ?? 0) > 0.5 && (s.x - x) ** 2 + (s.z - z) ** 2 < s.r * s.r); }

  // ------------------------------------------------------------------ music
  /** the boss that walks: looked for a few times a second */
  private bossWalks: 'boss' | 'juggernaut' | null = null;
  private bossScan = 0;
  private waveLives = 0;
  /** the page is hidden, or another window is in front */
  private away = false;
  /** tells the music what is on the screen (src/music/director.ts decides what that means) */
  private music() {
    const g = this.game, w = g.world, r = g.run, st = this.ui.state, S = g.meta.settings, inGame = st.screen === 'game';
    if (r?.phase !== 'wave') { this.bossWalks = null; this.waveLives = w.lives; }
    else if ((r.plan.boss || this.bossWalks) && ++this.bossScan % 15 === 0) {
      const B = ENEMY_INDEX.boss, J = ENEMY_INDEX.juggernaut; this.bossWalks = null;
      for (let i = 0; i < w.eCount && this.bossWalks !== 'boss'; i++) if (w.eAlive[i] === 1) { if (w.eType[i] === B) this.bossWalks = 'boss'; else if (w.eType[i] === J) this.bossWalks = 'juggernaut'; }
    }
    const M = this.sfx.music, vol = S.mute ? 0 : S.music ?? 0.6, looking = this.inspector.weFroze;
    const scene = sceneOf({
      screen: r || !inGame ? st.screen : 'menu', book: this.ui.book.open, forge: !!st.forge, phase: r?.phase ?? 'build', biome: g.biome, boss: this.bossWalks,
      alive: w.aliveCount, coming: w.spawnQueue.length, total: r?.plan.total ?? 0, lost: (this.waveLives - w.lives) / w.maxLives,
    }, M.director.scene);
    M.set(scene, r?.plan.boss ? (r.plan.groups.some((q) => q.kind === 'boss') ? 'warlord' : 'boss') : null, inGame && (r?.phase === 'draft' || looking || this.ui.book.open),
      r?.phase !== 'wave' ? null : w.lives < w.maxLives * 0.3 ? 'defeat' : r.wave === (g.level?.waves.length ?? 21) ? 'victory' : null);
    M.setQuiet(vol <= 0 || this.away || (inGame && g.paused && !looking && r?.phase !== 'victory' && r?.phase !== 'defeat'));
    this.sfx.setMusicVolume(vol);
    this.sfx.setLives(inGame && !g.paused && (r?.phase === 'wave' || r?.phase === 'build') ? w.lives / w.maxLives : 1);
  }

  // ------------------------------------------------------------------ frame
  /** the camera buttons of the menu, for hands without a wheel or a right button */
  private camButton(what: string) {
    const r = this.rig, base = r.yawGoal ?? r.yaw;
    switch (what) {
      case 'left': r.yawGoal = base + Math.PI / 4; break;
      case 'right': r.yawGoal = base - Math.PI / 4; break;
      case 'level': r.pitch = Math.max(TILT.min, r.pitch - 0.3); break;
      case 'above': r.pitch = Math.min(TILT.max, r.pitch + 0.3); break;
      case 'in': r.zoom(0.8); break;
      case 'out': r.zoom(1.25); break;
      case 'reset': r.yawGoal = Math.round(r.yaw / (2 * Math.PI)) * 2 * Math.PI; r.pitch = 0.98; r.wantDist = 85; break;
    }
  }

  /** what the player is doing: sets how much of a frame deferred work may take (perf/scheduler.ts) */
  mode(): Mode { return this.ui.state.screen !== 'game' ? 'menu' : this.game.run.phase === 'wave' && !this.game.paused ? 'combat' : 'build'; }

  frame(ms: number) {
    if (this.busy) { perf.skip(); this.lastFrame = ms; return; } // the loading screen is up (load/loader.ts runs the jobs)
    perf.frameStart();
    planAhead(this);
    jobs.frame(this.mode(), budgetFor(this.mode(), ms - this.lastFrame));
    this.lastFrame = ms;
    try { this.drawFrame(ms); } finally { perf.frameEnd(); }
  }

  private drawFrame(ms: number) {
    this.clock.update(ms);
    const real = this.clock.getDelta(), dt = Math.min(0.05, real);
    const g = this.game, w = g.world, st = this.ui.state;
    const running = st.screen === 'game' || st.screen === 'menu';
    const t0 = w.time;
    if (running) perf.time('sim', () => g.frame(dt, Math.min(1, real - dt)));
    this.stepped = w.time !== t0;
    g.blend.begin(w, g.clock.alpha); // from here to blend.end() everything reads the battlefield as it is drawn, between two sim steps
    const time = (this.engine.time.value += g.paused ? 0 : dt * g.speed);
    this.rig.yOff = st.screen === 'menu' ? 9 : 0;
    if (st.screen === 'menu') {
      // title backdrop: a slow orbit around the fortress, framed to the right of the menu column
      this.rig.drift(dt, 0.4);
      const right = this.tmpV.setFromMatrixColumn(this.engine.camera.matrixWorld, 0);
      right.y = 0; right.normalize();
      this.rig.target.lerp(right.multiplyScalar(-20).add({ x: FORTRESS.x, y: 4, z: FORTRESS.z + 10 } as THREE.Vector3), Math.min(1, dt * 2));
      this.rig.wantDist = 104;
    }
    // biome change between acts
    this.turnLand();
    if (g.run && g.run.phase !== this.lastPhase) {
      if (g.run.phase === 'victory' && !g.level) this.ui.banner('Victory', 'The Foundry endures');
      if (g.run.phase === 'defeat' && !g.level) this.ui.banner('The Heart Has Fallen');
      this.lastPhase = g.run.phase;
    }
    // the camera moves first, so everything below (picking, culling, detail, what faces the camera) uses this frame's view
    this.fx.calm(dt);
    this.rig.shake = g.meta.settings.shake ? Math.max(this.fx.shake, this.extraShake) : 0;
    this.rig.speed = this.game.meta.settings.camSpeed ?? 1; this.rig.update(dt);
    this.engine.camera.updateMatrixWorld();
    this.pick();
    // ghost & hover: only while the cursor is over the field, not over a panel
    const over = this.groundValid && this.onField && st.screen === 'game';
    showNoBuild(g.map, this.ground.x, this.ground.z, over && !g.sites && (st.placing !== null || st.moving != null || st.arming === 'smelter'), dt);
    if (st.placing !== null && over) {
      const r = g.run.blueprints[st.placing];
      const range = g.compile(r).range * heightReach(floorOf(g.map, this.ground.x, this.ground.z), r.delivery);
      const at = g.siteAt(this.ground.x, this.ground.z), gx = at?.[0] ?? this.ground.x, gz = at?.[1] ?? this.ground.z; // a level's building spot takes the tower
      const gy = floorOf(g.map, gx, gz);
      this.towers.showGhost(r, gx, gy, gz, !spotWhy(g, st, gx, gz), range);
      this.reach.show(g.map, this.env?.bridges ?? [], g.canPlace(gx, gz) && r.delivery !== 'spring' && r.delivery !== 'wrecker' ? { x: gx, y: gy, z: gz } : null, range, handWays(g, st, gx, gy, gz) ?? undefined);
    } else if (st.moving != null && over && w.towerById(st.moving)) {
      const t = w.towerById(st.moving)!, G = this.ground;
      const free = !spotWhy(g, st, G.x, G.z), range = t.stats.range * heightReach(floorOf(g.map, G.x, G.z), t.recipe.delivery);
      this.towers.showGhost(t.recipe, G.x, floorOf(g.map, G.x, G.z), G.z, free, range);
      this.reach.show(g.map, this.env?.bridges ?? [], free && t.recipe.delivery !== 'spring' && t.recipe.delivery !== 'wrecker' ? G : null, range, handWays(g, st, G.x, floorOf(g.map, G.x, G.z), G.z) ?? undefined);
    } else if (st.selected !== null && w.towerById(st.selected)?.recipe.delivery === 'boulder') { // the road of the cradle that is looked at
      const t = w.towerById(st.selected)!, B = w.boulders;
      this.towers.showGhost(null, 0, 0, 0, false, 0);
      this.reach.show(g.map, this.env?.bridges ?? [], t, t.stats.range, { all: B.waysOf(t), on: B.courseOf(t) });
    } else { this.towers.showGhost(null, 0, 0, 0, false, 0); this.reach.show(g.map, [], null); }
    { // the arc of a Spring Plate in the hand, or of the one that is looked at
      const G = this.ground, at = st.placing !== null && over ? g.siteAt(G.x, G.z) : null, x = at?.[0] ?? G.x, z = at?.[1] ?? G.z, y = floorOf(g.map, x, z);
      const held = (st.placing !== null && over && g.canPlace(x, z)) || (st.moving != null && this.groundValid && g.canPlace(x, z, st.moving)) ? handThrow(g, st, x, y, z) : null, t = held || st.placing !== null || st.moving != null || st.selected === null ? undefined : w.towerById(st.selected);
      const own = t?.recipe.delivery === 'spring' ? t : undefined, el = st.placing !== null ? g.run.blueprints[st.placing]?.element : own?.recipe.element ?? (st.moving != null ? w.towerById(st.moving)?.recipe.element : undefined);
      const canHold = (st.placing !== null && over && g.canPlace(x, z)) || (st.moving != null && this.groundValid && g.canPlace(x, z, st.moving)), hung = canHold ? handLine(g, st, x, y, z) : null, crane = t?.recipe.delivery === 'wrecker' ? w.wreckers.lineOf(t) : null;
      this.craneGhost = hung?.on ? { line: hung.on, stats: hung.stats, x, y, z, element: el ?? 'fire' } : null;
      if (hung?.on || crane) this.arc.swing((a, b) => heightAt(g.map, a, b), (hung?.on ?? crane)!, hung?.stats ?? t!.stats);
      else this.arc.show(g.map, (a, b) => heightAt(g.map, a, b), held?.throws ?? (own ? w.plates.throwsOf(own) : []), held?.reach ?? (own ? reachOf(own.stats) : 0));
      const hit = hung?.on ?? held?.throws[0]?.far; this.willHit = hit ? this.willHitAt.set(hit.x, y, hit.z) : null;
      this.plateGhost = held?.plates.length ? { plates: held.plates, x, y, z, element: el ?? 'fire' } : null;
    }
    this.updateAim(over);
    this.updateDecks(real);
    this.env?.setGate(this.game.world.gate, this.game.world.gate >= 0 && this.game.run?.phase === 'build' && this.ui.state.screen === 'game');
    const hov = this.towerUnder()?.id ?? null;
    if (hov !== this.hover) { this.hover = hov; this.towers.setHover(hov); }
    this.updateRouting();
    this.foresee();
    this.updateMarkers(real);
    this.updateGuide(real);
    this.updateHeat(real);
    this.ui.edge.frame(real, st.screen === 'game' && g.run?.phase === 'wave' && !st.forge && !homelandOpen(), g, () => this.viewProj.multiplyMatrices(this.engine.camera.projectionMatrix, this.engine.camera.matrixWorldInverse).elements);
    this.towers.setSelected(st.selected);
    this.towers.showRange(st.selected);

    // renderers
    const simDt = g.paused ? 0 : dt * g.speed;
    this.elements.beginFrame(simDt, time);
    { const R = this.horde.barRule, on = g.meta.settings.bars as BarSetting | undefined; R.setting = on ?? 'auto'; R.selected = this.inspector.idx; R.hovered = this.hoverFoe; this.horde.wall = dt; this.militia.bars = on !== 'never'; }
    perf.time('horde', () => this.horde.update(w, simDt, time));
    this.fx.jolt(this.horde.takeShake()); // heavy footfalls rumble the camera
    this.towers.map = g.map; perf.time('towers', () => this.towers.sync(w.towers, simDt, time));
    this.palisades.update(w, time);
    this.militia.update(w, time, this.engine.camera);
    this.economy.update(w, time);
    // projectiles leave from the modelled barrel, not a fixed height
    for (const t of w.towers) {
      if (MUZZLE[t.recipe.delivery]) continue; // rigged turrets: the sim computes the tip itself (src/sim/muzzles.ts)
      const m = this.towers.muzzleWorld(t.id, this.tmpV);
      if (m) t.muzzleY = Math.max(1.5, m.y - t.y);
    }
    const out = w.drain();
    this.sfx.consume(out.events, g.meta.settings.mute ? 0 : g.meta.settings.volume);
    { const on = steadySounds(g); this.sfx.rolling(on.roll); this.sfx.lens(on.lens); }
    this.calls.frame(g, st.screen === 'game', real);
    this.music();
    const bosses: { x: number; y: number; z: number; r: number }[] = [];
    if (g.run.phase === 'wave') {
      const cam = this.engine.camera;
      for (let i = 0; i < w.eCount; i++) {
        if (!w.eAlive[i]) continue;
        const d = ENEMY_TYPES[w.eType[i]];
        if (d.kind !== 'boss' && d.kind !== 'juggernaut') continue;
        if (bosses.length < 2) bosses.push({ x: w.eX[i], y: w.eY[i], z: w.eZ[i], r: d.radius * 1.6 });
        const serial = w.eSerial[i];
        const seen = this.bossSeen.get(serial);
        if (seen === undefined) this.bossSeen.set(serial, time);
        else if (seen >= 0) {
          // the intro card plays when the boss first comes into view (or after 8s, so it is never missed)
          this.tmpV.set(w.eX[i], w.eY[i] + d.height, w.eZ[i]).project(cam);
          const onScreen = Math.abs(this.tmpV.x) < 0.85 && Math.abs(this.tmpV.y) < 0.85 && this.tmpV.z < 1;
          if (onScreen || time - seen > 8) {
            this.bossSeen.set(serial, -1);
            this.ui.banner(d.name, `${d.kind === 'boss' ? '☠ ' : ''}${d.blurb}${onScreen ? '' : ' — it marches on your walls'}`, 'boss');
            this.extraShake = Math.max(this.extraShake, 0.6);
          }
        }
      }
    }
    this.warn(real);
    // rising edge (was frenzyT > 14.9: at 3x speed a slow frame eats more than 0.1 s and the banner/hit-stop never fired)
    if (w.frenzyT > 0 && !this.frenzyShown) { this.frenzyShown = true; g.hitStop = 0.35; this.extraShake = Math.max(this.extraShake, 1.4); this.ui.banner("The Heart's Last Stand", w.towers.length ? 'The Foundry erupts — every tower fires much faster for 15 seconds' : 'The Foundry erupts and throws them back', 'boss'); }
    if (w.frenzyT <= 0) this.frenzyShown = false;
    if (w.bossKills.length) { w.bossKills.length = 0; g.hitStop = 0.35; this.extraShake = Math.max(this.extraShake, 1); }
    if (g.run.phase !== 'wave') { this.bossSeen.clear(); this.gateWarned = -1; }
    perf.begin('effects');
    this.fx.frame({ platesOf: this.platesOf, ghost: this.plateGhost, cranes: { world: w, back: (1 - g.clock.alpha) * STEP, ghost: this.craneGhost }, stones: w.boulders.stones, projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: g.meta.settings.numbers ? out.numbers : [], dt: simDt, time, alive: w.aliveCount, bosses, towers: w.towers });
    this.strataBox?.update(simDt);
    this.elements.callouts.gate.made = prog(g.meta).words ??= {};
    this.elements.update(w, g.run.wave, simDt, out.events, dt);
    perf.end();
    this.fx.setBudget(w.aliveCount > 6000 || w.projectiles.length > 2500 ? 2 : w.aliveCount > 2500 || w.projectiles.length > 1200 ? 1 : 0);
    perf.time('world', () => this.env?.update(simDt, time));
    const setBridge = (this.env as unknown as { setBridgeState?: (i: number, broken: number, crack: number) => void } | null)?.setBridgeState;
    if (setBridge) for (let b = 0; b < w.bridgeDown.length; b++) setBridge.call(this.env, b, w.bridgeDown[b], 1 - w.bridgeHp[b] / w.bridgeMax[b]);
    if (g.run.phase !== 'wave') this.looks.apply(prog(g.meta).worn, this.fortress?.group ?? null);
    this.fortress?.update(simDt, time, Math.max(0, w.lives) / w.maxLives);
    this.extraShake = Math.max(0, this.extraShake - dt * 1.6);
    this.updateInspector(dt);
    // the shadow camera only moves with a redraw of its map: between the two, shadows would slide over the ground
    if (this.quality.frame(this.stepped)) this.env?.setShadowFocus(this.rig.target.x, this.rig.target.z, Math.min(110, Math.max(60, this.rig.dist * 0.9)));
    this.sleeper.frame(this.settled && !this.quick);
    perf.time('render', () => this.engine.render());
    if (!this.quick) health.frame(this.engine);
    this.inspector.setLive(perf.time('portrait', () => this.inspectView.render(this.inspector.portraitRect(), this.inspector.buried ? null : this.horde.closeUpMesh(this.inspector.type))));
    g.blend.end();
    if (++this.frames === 3) {
      const ready = () => { window.__ready = true; }; // for the tools: from here on beginRun() starts at once
      if (screensHere()) ready(); else void this.ui.fetchScreens().then(ready, ready);
      void this.screen.close();
      perf.reset();
      if (!this.settled) { this.settled = true; afterTitle(this); setTimeout(() => void this.ui.book.load().catch(() => {}), 2500); /* the Field Guide */ this.music(); setTimeout(() => this.sfx.music.prepare(), 1500); } else warmHidden(this);
    }
  }
}

/** any seed Game.newRun would roll itself */
function rollSeed(): number { return ((Math.random() * 1e6) | 0) + 2; }

const app = new App();
app.start().catch((e) => {
  console.error(e);
  app.screen.fail('The Foundry could not be lit', String(e?.message || e));
});
