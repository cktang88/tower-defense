// Battlefield environment: terrain, gorge + abyss, bridges, roads, props, portals, sky, lights and fog.
// Usage: const env = buildEnvironment(engine, map); scene already contains env.group; call env.update(dt, t).
// The game builds it in slices (environmentJob) and calls env.enter() when it is ready to be seen. Only the biome being
// played exists; env.prepareJob() builds the next act's beside it, and setBiome() then swaps them in one frame.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import { heightAt, MAP_HALF, type BiomeId, type MapData } from '../../sim/map';
import { BIOMES } from './biomes';
import { layoutJob, type BridgeSpan, type Layout } from './layout';
import { farWoodsJob } from './farWoods';
import { atHour, hourOf } from './hours';
import { buildTerrainGeometry, skirtJob, buildTerrainMaterial, buildBakedMaterial, fillRoadMask, shadowGround, groundDetail, requestGround } from './terrain';
import { bakeGrain, bakeGround, paintOnly, type BakedGround } from './terrainBake';
import { coverJob } from './cover';
import { buildSky, LAMPS } from './sky';
import { buildChasm } from './chasm';
import { bridgesJob } from './bridges';
import { landmarksJob } from './landmarks';
import { buildGates } from './gates';
import { applyDeckFade, footMaterial, decksJob, type DeckSpan } from './decks';
import { propMaterial } from './propMat';
import { layElementsOnDeck } from '../elements/ground';
import { applyBridgeDamage } from './bridgeDamage';
import { propsJob } from './props';
import { RowCull } from './rows';
import { FarShapes, SHADOW_ONLY } from '../far';
import { buildPortals } from './portals';
import { breeze } from './wind';
import { envTime } from './tsl';
import { markQuick } from '../post/ink';
import { health } from '../health';
import { trackSurfaces, releaseSurfaces, surfaceTextures, textureReady } from './surfaces';
import { runNow } from '../../perf/scheduler';

export interface EnvironmentHandle {
  group: THREE.Group;
  terrain: THREE.Mesh; // raycast target for tower placement
  update(dt: number, time: number): void;
  setBiome(b: BiomeId): void; // runtime switch: swaps in the prepared world, or builds it on the spot
  readonly biome: BiomeId;
  /** the biome built and waiting beside the one on screen */
  readonly prepared: BiomeId | null;
  /** build another biome of this map in slices, without showing it */
  prepareJob(b: BiomeId): Generator<unknown, void, any>;
  /** what a warm-up has to draw or upload before a world is shown: the prepared one, else the one on screen */
  warmables(): { objects: THREE.Object3D[]; textures: THREE.Texture[] };
  /** resolves when a picture from warmables() can be uploaded */
  textureReady(t: THREE.Texture): Promise<unknown>;
  /** the prepared world's shaders are built too (set by whoever warmed them) */
  landReady: boolean;
  /** a new run on the same map: the grass and trees cleared for the last one's towers stand again */
  regrow(): void;
  /** put a world made by environmentJob into the scene */
  enter(): void;
  /** take it out and free its geometry, shaders and pictures (pictures `next` also uses are kept) */
  leave(next?: EnvironmentHandle): void;
  spawnPortals: THREE.Vector3[]; // one per map path spawn, for the game to attach effects
  /** extra: hide decorative props (trees, rocks, ruins, grass...) within r metres, e.g. under a new tower */
  /** with `eye`: nothing hides this circle of ground from there either */
  clearArea(x: number, z: number, r: number, eye?: THREE.Vector3): void;
  /** the stone bridges as drawn: their arched decks stand a little above the sim's flat strip */
  bridges: readonly BridgeSpan[];
  /** bridge damage, indexed like map.bridges: broken > 0 = collapsed centre span, crack 0..1 = 1 - hp/max */
  setBridgeState(index: number, broken: number, crack: number): void;
  /** a deck goes see-through (1) where the road below passes, or solid (0) */
  setDeckClear(deck: number, clear: number): void;
  /** where a road passes under each deck, in the order of setDeckClear */
  readonly deckSpans: readonly DeckSpan[];
  /** which way round the fork its gate shuts (World.gate) */
  setGate(shut: number, asks?: boolean): void;
  /** swap the ground for the plain one (render/health.ts) */
  plainGround(): void;
  /** fit the sun's shadow map to a square of half-size `radius` m around (x, z); call each frame with the
   *  camera rig target (~90 m). Cheap when unchanged; snapped to shadow texels so edges don't crawl. */
  setShadowFocus(x: number, z: number, radius: number): void;
}

interface Built {
  objects: THREE.Object3D[];
  terrain: THREE.Mesh;
  spawnPortals: THREE.Vector3[];
  deckSpans: DeckSpan[];
  update: (dt: number, time: number) => void;
  clearArea: (x: number, z: number, r: number, eye?: THREE.Vector3) => void;
  setBridgeState: (i: number, broken: number, crack: number) => void;
  /** a deck goes see-through (1) where the road below passes, or solid (0) */
  setDeckClear: (deck: number, clear: number) => void;
  setGate: (shut: number, now?: boolean, asks?: boolean) => void;
  setShadowFocus: (x: number, z: number, r: number) => void;
  dispose: () => void;
  activate: () => void;
  regrow: () => void;
  files: Set<string>;
}

/** half the side of the far mountains' square (skirtJob) */
const SKIRT_HALF = 460;

/** what every biome of one map shares */
interface Shared { L: Layout; tGeo: THREE.BufferGeometry }
function* sharedJob(map: MapData, broken: boolean): Generator<void, Shared> {
  const L = yield* layoutJob(map, broken);
  const tGeo = buildTerrainGeometry(L);
  fillRoadMask(tGeo, map);
  return { L, tGeo };
}

/** yields the name of the part it goes on to */
/** `bake`: paint the ground ahead, this many tiles at a time; 0: it is worked out live */
function* buildJob(engine: Engine, map: MapData, { L, tGeo }: Shared, bake: number, files: Set<string>): Generator<unknown, Omit<Built, 'files'>, any> {
  const S = atHour(BIOMES[map.biome] || BIOMES.barrows, hourOf(map.biome, map.layout));
  const objects: THREE.Object3D[] = [];
  const disposers: (() => void)[] = [];
  const updaters: ((dt: number, t: number) => void)[] = [];
  const clearers: ((x: number, z: number, r: number, eye?: THREE.Vector3) => void)[] = [];
  const simState: [number, number][] = [];

  // terrain
  yield 'Hills and roads';
  const skirtGeo = yield* skirtJob(L, map, S);
  const woods = yield* farWoodsJob(map, S, skirtGeo, SKIRT_HALF);
  if (woods.mesh) objects.push(woods.mesh);
  disposers.push(() => woods.dispose());
  // gorge
  yield 'The gorge';
  const chasm = buildChasm(L, map, S);
  objects.push(...chasm.objects);
  disposers.push(() => chasm.dispose());

  yield 'Bridges';
  // bridges
  // dressed stone (bridges, spawn gates): modelled colours carry a triplanar rock scan, no flat 'box' faces
  const stoneScan = { id: 'Rock023' as const, size: 1.8, contrast: 0.75 };
  const stoneMat = propMaterial(S, { grain: 1, coverage: 0.35, scan: stoneScan }); // light dusting: full snow caps read as white boxes from above
  const bridges = yield* bridgesJob(L, S, map.seed);
  const bridgeMat = propMaterial(S, { grain: 1, coverage: S.snow > 0 ? 0.12 : 0.8, scan: stoneScan }); // swept of snow like the road
  const damage = applyBridgeDamage(bridgeMat, S);
  layElementsOnDeck(bridgeMat);
  const bridgeMesh = new THREE.Mesh(bridges.geo, bridgeMat);
  bridgeMesh.name = 'bridges';
  bridgeMesh.castShadow = bridgeMesh.receiveShadow = true;
  objects.push(bridgeMesh);
  const bridgeFar = new FarShapes(0.3);
  yield* bridgeFar.addJob(bridgeMesh);
  updaters.push(() => bridgeFar.look(engine.camera, engine.renderer.domElement?.height || 1080));
  disposers.push(() => { bridgeFar.dispose(); bridges.geo.dispose(); stoneMat.dispose(); bridgeMat.dispose(); });

  // viaducts, on maps with a second storey
  const decks = yield* decksJob(map, L, S);
  let fade: ((deck: number, clear: number) => void) | null = null;
  if (decks.geo) {
    const mat = propMaterial(S, { grain: 1, coverage: S.snow > 0 ? 0.12 : 0.3, scan: stoneScan });
    layElementsOnDeck(mat);
    fade = applyDeckFade(mat, decks.spans);
    const mesh = new THREE.Mesh(decks.geo, mat);
    mesh.name = 'decks'; mesh.castShadow = mesh.receiveShadow = true;
    objects.push(mesh);
    const far = new FarShapes(0.3);
    yield* far.addJob(mesh);
    updaters.push(() => far.look(engine.camera, engine.renderer.domElement?.height || 1080));
    if (decks.foot) { const m = footMaterial(), foot = new THREE.Mesh(decks.foot, m); foot.name = 'deck-feet'; foot.renderOrder = 1; objects.push(foot); disposers.push(() => { decks.foot!.dispose(); m.dispose(); }); }
    disposers.push(() => { far.dispose(); decks.geo!.dispose(); mat.dispose(); });
  }

  const marks = yield* landmarksJob(map, L, S);
  objects.push(...marks.objects);
  updaters.push((dt) => { marks.update(dt); marks.look(engine.camera, engine.renderer.domElement?.height || 1080); });
  disposers.push(() => marks.dispose());
  const gates = buildGates(map, S, map.seed);
  objects.push(...gates.objects);
  let asks = false; updaters.push((dt) => gates.update(dt, asks));
  disposers.push(() => gates.dispose());

  // spawn gates (3 real lights) + props (remaining light budget)
  yield 'Rift gates';
  const portals = buildPortals(L, map, S);
  const gateMesh = new THREE.Mesh(portals.stoneGeo, stoneMat);
  gateMesh.name = 'portal-gates';
  gateMesh.castShadow = gateMesh.receiveShadow = true;
  objects.push(gateMesh, ...portals.objects);
  disposers.push(() => portals.dispose());
  const shadows = engine.renderer.shadowMap.enabled;
  yield 'Trees, rocks and ruins';
  const cover = yield* coverJob(L, map);
  const props = yield* propsJob(L, map, S, [...bridges.lanterns, ...decks.lanterns], shadows, Math.max(0, LAMPS - portals.lights.length), cover);
  cover.done();
  objects.push(...props.objects);
  disposers.push(() => { props.dispose(); cover.dispose(); });
  updaters.push((dt, t) => { props.update(dt, t); props.see(engine.camera); });
  clearers.push((x, z, r, eye) => props.clearArea(x, z, r, eye));

  // the ground, now that what stands on it is known
  let tMat: THREE.Material | null = null, sMat: THREE.Material | null = null;
  if (bake && !health.plainGround) {
    yield 'Painting the ground';
    const baked: BakedGround[] = [];
    try {
      requestGround(S.id);
      for (const t of surfaceTextures(files)) yield textureReady(t);
      const k = engine.quality === 'low' ? 0.5 : 1, common = { style: S, seed: map.seed, hubs: L.hubs, burst: bake };
      const grain = yield* bakeGrain(engine, S.id), only = paintOnly.at;
      disposers.push(() => { for (const b of baked) b.dispose(); grain.dispose(); });
      baked.push(yield* bakeGround(engine, { ...common, grain, cover, geo: tGeo, half: MAP_HALF, size: 4096 * k, ...only }));
      baked.push(yield* bakeGround(engine, { ...common, grain, geo: skirtGeo, half: SKIRT_HALF, size: only ? 512 : 2048 * k }));
      tMat = buildBakedMaterial(S, baked[0], only?.half ?? MAP_HALF, only?.x, only?.z, shadows); sMat = buildBakedMaterial(S, baked[1], SKIRT_HALF, 0, 0, shadows);
      props.growOn(baked[0], only?.half ?? MAP_HALF, only?.x, only?.z);
    } catch (e) {
      console.warn('[terrain] could not be baked, so it is drawn live', e);
      tMat = sMat = null;
    }
  }
  tMat ??= buildTerrainMaterial(S, map.seed, L.hubs, cover); sMat ??= tMat;
  const terrain = new THREE.Mesh(tGeo, tMat);
  terrain.renderOrder = 50; // after everything that stands on it, so the ground they hide costs nothing
  terrain.name = 'terrain';
  terrain.receiveShadow = true;
  const low = new THREE.Mesh(shadowGround(L, tGeo), tMat);
  low.name = 'terrain-far'; low.castShadow = low.receiveShadow = true; low.layers.set(SHADOW_ONLY); low.renderOrder = 50;
  terrain.add(low);
  objects.push(terrain);
  const rows = new RowCull(); rows.add(terrain, MAP_HALF); updaters.push(() => rows.look(engine.camera)); yield;
  const skirt = new THREE.Mesh(skirtGeo, sMat);
  skirt.renderOrder = 60;
  skirt.name = 'terrain-skirt';
  skirt.receiveShadow = true;
  objects.push(skirt); rows.add(skirt, SKIRT_HALF, MAP_HALF - 8); if (woods.mesh) rows.add(woods.mesh, SKIRT_HALF, MAP_HALF - 8);
  disposers.push(() => { low.geometry.dispose(); skirt.geometry.dispose(); tMat.dispose(); sMat.dispose(); });


  yield 'Sky and weather';
  // sky, lights, fog
  const sky = buildSky(engine, S, (x, z) => heightAt(map, x, z));
  objects.push(sky.group);
  disposers.push(() => sky.dispose());
  updaters.push(() => sky.update(engine.camera));
  updaters.push(() => {
    const c = engine.camera.position, up = c.y - Math.max(-4, heightAt(map, c.x, c.z));
    groundDetail.value = Math.max(0, Math.min(1, (75 - up) / 35)); breeze.value = Math.max(0, Math.min(1, (150 - up) / 50));
  });

  // the scene's lamp slots play this world's gates and braziers
  const lamps = [...portals.lights, ...props.lights];
  const place = () => sky.lights.forEach((slot, i) => {
    const l = lamps[i];
    if (!l) { slot.intensity = 0; return; }
    slot.position.copy(l.position); slot.color.copy(l.color); slot.distance = l.distance; slot.decay = l.decay; slot.intensity = l.intensity;
  });
  updaters.push(() => sky.lights.forEach((slot, i) => { slot.intensity = lamps[i]?.intensity ?? 0; }));
  updaters.push(() => sky.field.update(engine.scene));

  const spawnPortals = portals.positions;

  return {
    objects, terrain, spawnPortals, deckSpans: decks.spans,
    setShadowFocus: sky.setShadowFocus,
    activate() { sky.activate(); place(); sky.field.ground = (x, z) => heightAt(map, x, z); },
    regrow() { props.regrow(); },
    update(dt, t) { for (const u of updaters) u(dt, t); },
    clearArea(x, z, r, eye) { for (const c of clearers) c(x, z, r, eye); },
    setDeckClear: (i, c) => fade?.(i, c),
    setGate: (k, now, call) => { asks = !!call; gates.set(k, now); },
    setBridgeState: (i, b, c) => {
      // several sim bridges can share one rendered span: show the worst state among them
      simState[i] = [b, c];
      const o = L.bridgeOwner[i];
      if (o === undefined) return;
      let bb = 0, cc = 0;
      L.bridgeOwner.forEach((oo, k) => { if (oo === o && simState[k]) { bb = Math.max(bb, simState[k][0]); cc = Math.max(cc, simState[k][1]); } });
      damage.setState(o, bb, cc);
    },
    dispose() { for (const d of disposers) d(); },
  };
}

export function buildEnvironment(engine: Engine, map: MapData): EnvironmentHandle {
  const env = runNow(environmentJob(engine, map));
  env.enter();
  return env;
}

/**
 * The world of `map` in slices. Nothing changes on screen until enter(). `bake`: paint the ground once (terrainBake.ts)
 * instead of working it out for every pixel of every frame; the job then yields promises too.
 */
export function* environmentJob(engine: Engine, map: MapData, bake = false): Generator<unknown, EnvironmentHandle, any> {
  const group = new THREE.Group();
  group.name = 'environment'; markQuick(group, false); // its mist and pools of light stay where the land is
  const shared = yield* sharedJob(map, engine.quality !== 'low');
  const make = function* (biome: BiomeId, burst: number): Generator<unknown, Built, any> {
    const files = new Set<string>();
    return { ...(yield* trackSurfaces(buildJob(engine, { ...map, biome }, shared, burst, files), files)), files };
  };
  let cur = yield* make(map.biome, bake ? 8 : 0), curBiome: BiomeId = map.biome;
  let next: { biome: BiomeId; built: Built } | null = null;
  const cleared: [number, number, number, THREE.Vector3?][] = [];
  const bridgeState: [number, number][] = [];
  let shadowFocus: [number, number, number] | null = null, gate = -2, called = false;
  // GPU disposal waits: the renderer / post chain may still reference last frame's draws
  const later = (f: () => void) => { const t = setTimeout(f, 3000) as unknown as { unref?: () => void }; t.unref?.(); };
  let gone = false;
  const handle = {
    group,
    terrain: cur.terrain,
    spawnPortals: cur.spawnPortals, bridges: shared.L.bridges, deckSpans: cur.deckSpans,
    textureReady, landReady: false,
    regrow() { cleared.length = 0; cur.regrow(); },
    get biome() { return curBiome; },
    get prepared() { return next?.biome ?? null; },
    warmables() { const b = next?.built ?? cur; return { objects: b.objects, textures: surfaceTextures(b.files) }; },
    enter() { group.add(...cur.objects); engine.scene.add(group); cur.activate(); if (shadowFocus) cur.setShadowFocus(...shadowFocus); },
    leave(to?: EnvironmentHandle) {
      gone = true;
      engine.scene.remove(group);
      const all = next ? [cur, next.built] : [cur];
      const keep = (to as unknown as { files?: () => Set<string>[] } | undefined)?.files?.() ?? [];
      later(() => { for (const b of all) b.dispose(); shared.tGeo.dispose(); });
      releaseSurfaces(keep);
    },
    files: () => (next ? [cur.files, next.built.files] : [cur.files]),
    update(dt: number, time: number) {
      envTime.value = time;
      cur.update(dt, time);
    },
    plainGround() {
      for (const [b, biome] of [[cur, curBiome], ...(next ? [[next.built, next.biome]] : [])] as [Built, BiomeId][]) {
        const m = buildTerrainMaterial(atHour(BIOMES[biome] || BIOMES.barrows, hourOf(biome, map.layout)), map.seed);
        for (const o of b.objects) if (o.name.startsWith('terrain')) (o as THREE.Mesh).material = m;
      }
    },
    clearArea(x: number, z: number, r: number, eye?: THREE.Vector3) {
      cleared.push([x, z, r, eye]);
      cur.clearArea(x, z, r, eye);
    },
    setBridgeState(i: number, broken: number, crack: number) {
      bridgeState[i] = [broken, crack];
      cur.setBridgeState(i, broken, crack);
    },
    /** a deck goes see-through (1) where the road below passes, or solid (0) */
    setDeckClear(deck: number, clear: number) { cur.setDeckClear(deck, clear); },
    setGate(k: number, asks = false) { if (k !== gate || asks !== called) { cur.setGate(k, gate === -2, asks); gate = k; called = asks; } },
    setShadowFocus(x: number, z: number, r: number) {
      shadowFocus = [x, z, r];
      cur.setShadowFocus(x, z, r);
    },
    *prepareJob(b: BiomeId): Generator<unknown, void, any> {
      if (b === curBiome || next?.biome === b) return;
      if (next) { const old = next.built; next = null; old.dispose(); releaseSurfaces([cur.files]); }
      const built = yield* make(b, bake ? 1 : 0); // this runs beside a battle
      if (gone || b === curBiome) built.dispose(); else next = { biome: b, built };
    },
    setBiome(b: BiomeId) {
      if (b === curBiome) return; // main.ts calls this right after building with the same biome
      const built = next?.biome === b ? next.built : runNow(make(b, 0));
      const old = [cur, ...(next && next.biome !== b ? [next.built] : [])];
      next = null; handle.landReady = false;
      curBiome = b;
      group.remove(...cur.objects);
      later(() => { for (const o of old) o.dispose(); });
      cur = built;
      releaseSurfaces([cur.files]);
      group.add(...cur.objects);
      cur.activate();
      handle.terrain = cur.terrain;
      handle.spawnPortals = cur.spawnPortals;
      for (const [x, z, r, eye] of cleared) cur.clearArea(x, z, r, eye);
      bridgeState.forEach((v, i) => v && cur.setBridgeState(i, v[0], v[1]));
      if (shadowFocus) cur.setShadowFocus(...shadowFocus);
    },
  };
  return handle;
}

export { BIOMES } from './biomes';
