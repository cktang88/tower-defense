// Battlefield environment: terrain, gorge + abyss, bridges, roads, props, portals, sky, lights and fog.
// Usage: const env = buildEnvironment(engine, map); scene already contains env.group; call env.update(dt, t).
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { BiomeId, MapData } from '../../sim/map';
import { BIOMES } from './biomes';
import { computeLayout } from './layout';
import { buildTerrainGeometry, buildSkirtGeometry, buildTerrainMaterial, fillRoadMask } from './terrain';
import { buildSky } from './sky';
import { buildChasm } from './chasm';
import { buildBridgesGeometry } from './bridges';
import { propMaterial } from './propMat';
import { layElementsOnDeck } from '../elements/ground';
import { applyBridgeDamage } from './bridgeDamage';
import { buildProps } from './props';
import { buildPortals } from './portals';
import { envTime } from './tsl';

export interface EnvironmentHandle {
  group: THREE.Group;
  terrain: THREE.Mesh; // raycast target for tower placement
  update(dt: number, time: number): void;
  setBiome(b: BiomeId): void; // runtime switch (rebuilds the environment)
  spawnPortals: THREE.Vector3[]; // one per map path spawn, for the game to attach effects
  /** extra: hide decorative props (trees, rocks, ruins, grass...) within r metres, e.g. under a new tower */
  clearArea(x: number, z: number, r: number): void;
  /** bridge damage, indexed like map.bridges: broken > 0 = collapsed centre span, crack 0..1 = 1 - hp/max */
  setBridgeState(index: number, broken: number, crack: number): void;
  /** fit the sun's shadow map to a square of half-size `radius` m around (x, z); call each frame with the
   *  camera rig target (~90 m). Cheap when unchanged; snapped to shadow texels so edges don't crawl. */
  setShadowFocus(x: number, z: number, radius: number): void;
}

interface Built {
  objects: THREE.Object3D[];
  terrain: THREE.Mesh;
  spawnPortals: THREE.Vector3[];
  update: (dt: number, time: number) => void;
  clearArea: (x: number, z: number, r: number) => void;
  setBridgeState: (i: number, broken: number, crack: number) => void;
  setShadowFocus: (x: number, z: number, r: number) => void;
  dispose: () => void;
}

function build(engine: Engine, map: MapData): Built {
  const S = BIOMES[map.biome] || BIOMES.barrows;
  const L = computeLayout(map);
  const objects: THREE.Object3D[] = [];
  const disposers: (() => void)[] = [];
  const updaters: ((dt: number, t: number) => void)[] = [];
  const clearers: ((x: number, z: number, r: number) => void)[] = [];
  const simState: [number, number][] = [];

  // terrain
  const tGeo = buildTerrainGeometry(L);
  fillRoadMask(tGeo, map);
  const tMat = buildTerrainMaterial(S, map.seed, L.hubs);
  const terrain = new THREE.Mesh(tGeo, tMat);
  terrain.name = 'terrain';
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  objects.push(terrain);
  const skirt = new THREE.Mesh(buildSkirtGeometry(L, map, S), tMat);
  skirt.name = 'terrain-skirt';
  skirt.receiveShadow = true;
  objects.push(skirt);
  disposers.push(() => { tGeo.dispose(); skirt.geometry.dispose(); tMat.dispose(); });

  // gorge
  const chasm = buildChasm(L, map, S);
  objects.push(...chasm.objects);
  disposers.push(() => chasm.dispose());

  // bridges
  // dressed stone (bridges, spawn gates): modelled colours carry a triplanar rock scan, no flat 'box' faces
  const stoneScan = { id: 'Rock023' as const, size: 1.8, contrast: 0.75 };
  const stoneMat = propMaterial(S, { grain: 1, coverage: 0.35, scan: stoneScan }); // light dusting: full snow caps read as white boxes from above
  const bridges = buildBridgesGeometry(L, S, map.seed);
  const bridgeMat = propMaterial(S, { grain: 1, coverage: 0.8, scan: stoneScan });
  const damage = applyBridgeDamage(bridgeMat, S);
  layElementsOnDeck(bridgeMat);
  const bridgeMesh = new THREE.Mesh(bridges.geo, bridgeMat);
  bridgeMesh.name = 'bridges';
  bridgeMesh.castShadow = bridgeMesh.receiveShadow = true;
  objects.push(bridgeMesh);
  disposers.push(() => { bridges.geo.dispose(); stoneMat.dispose(); bridgeMat.dispose(); });

  // spawn gates (3 real lights) + props (remaining light budget)
  const portals = buildPortals(L, map, S);
  const gateMesh = new THREE.Mesh(portals.stoneGeo, stoneMat);
  gateMesh.name = 'portal-gates';
  gateMesh.castShadow = gateMesh.receiveShadow = true;
  objects.push(gateMesh, ...portals.objects, ...portals.lights);
  disposers.push(() => portals.dispose());
  const shadows = engine.renderer.shadowMap.enabled;
  const props = buildProps(L, map, S, bridges.lanterns, shadows, Math.max(0, 8 - portals.lights.length));
  objects.push(...props.objects);
  disposers.push(() => props.dispose());
  updaters.push((dt, t) => props.update(dt, t));
  clearers.push((x, z, r) => props.clearArea(x, z, r));

  // sky, lights, fog
  const sky = buildSky(engine, S);
  objects.push(sky.group);
  disposers.push(() => sky.dispose());
  updaters.push(() => sky.update(engine.camera));

  const spawnPortals = portals.positions;

  return {
    objects, terrain, spawnPortals,
    setShadowFocus: sky.setShadowFocus,
    update(dt, t) { for (const u of updaters) u(dt, t); },
    clearArea(x, z, r) { for (const c of clearers) c(x, z, r); },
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
  const group = new THREE.Group();
  group.name = 'environment';
  engine.scene.add(group);
  let cur = build(engine, map);
  let curBiome: BiomeId = map.biome;
  const cleared: [number, number, number][] = [];
  const bridgeState: [number, number][] = [];
  let shadowFocus: [number, number, number] | null = null;
  group.add(...cur.objects);
  const handle: EnvironmentHandle = {
    group,
    terrain: cur.terrain,
    spawnPortals: cur.spawnPortals,
    update(dt, time) {
      envTime.value = time;
      cur.update(dt, time);
    },
    clearArea(x, z, r) {
      cleared.push([x, z, r]);
      cur.clearArea(x, z, r);
    },
    setBridgeState(i, broken, crack) {
      bridgeState[i] = [broken, crack];
      cur.setBridgeState(i, broken, crack);
    },
    setShadowFocus(x, z, r) {
      shadowFocus = [x, z, r];
      cur.setShadowFocus(x, z, r);
    },
    setBiome(b) {
      if (b === curBiome) return; // main.ts calls this right after building with the same biome
      curBiome = b;
      group.remove(...cur.objects);
      // defer GPU disposal: the renderer / post chain may still reference last frame's draws
      const old = cur;
      setTimeout(() => old.dispose(), 3000);
      cur = build(engine, { ...map, biome: b });
      group.add(...cur.objects);
      handle.terrain = cur.terrain;
      handle.spawnPortals = cur.spawnPortals;
      for (const [x, z, r] of cleared) cur.clearArea(x, z, r);
      bridgeState.forEach((v, i) => v && cur.setBridgeState(i, v[0], v[1]));
      if (shadowFocus) cur.setShadowFocus(...shadowFocus);
    },
  };
  return handle;
}

export { BIOMES } from './biomes';
