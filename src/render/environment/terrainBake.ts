// The ground, painted once per map. Working it out takes some sixty texture reads a pixel (terrain.ts, groundNodes), and it
// covers most of the screen, so that is done one time, looking straight down, into two pictures of the whole map:
//   look   rgb: colour (its square root), a: how much road or plaza
//   form   rg: world normal x and z, b: 0..0.5 bare ground (no grass), 0.5..1 lava heat (square root), or where there is no lava standing water and ice, a: road mask
// and once per land the grain that is laid over it close up: three small tiles, rg: slope, b: brightness against the
// surroundings (0.4 = the same), a: height, or for `earth` the brightness of the road's stones
// Tiles go through a small scratch target, so one shader writes both and nothing holds up a frame for long.
import * as THREE from 'three/webgpu';
import type { Cover } from './cover';
import { attribute, dot, float, fract, outputStruct, select, sin, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Engine } from '../engine';
import type { BiomeStyle } from './biomes';
import type { Hub } from './layout';
import { groundNodes, SETS } from './terrain';
import { MEAN, surf, type SetId } from './surfaces';
import type { N } from './tsl';

export interface Grain { turf: THREE.Texture; earth: THREE.Texture; rock: THREE.Texture; dispose(): void }
export interface BakedGround { look: THREE.Texture; form: THREE.Texture; grain: Grain; dispose(): void }
/** for tools that look at one place on a slow machine: paint only this square, and wait as long as it takes */
export const paintOnly: { at: { x: number; z: number; half: number; size: number } | null } = { at: null };

export interface BakeJob {
  geo: THREE.BufferGeometry; style: BiomeStyle; seed: number; hubs: Hub[];
  /** where each ground belongs (cover.ts); none for the far mountains */
  cover?: Cover;
  grain: Grain;
  /** the middle of the square that is painted */
  x?: number; z?: number;
  /** half the side of the square that is painted, metres */
  half: number;
  /** pixels along a side of `look`; `form` has half as many. Less on a card that would take seconds over it */
  size: number;
  /** most tiles sent to the card before waiting for it: 1 beside a battle */
  burst: number;
}
/** the whole painting should not take longer than about this, ms */
const PATIENCE = 2500;

/** when the card has finished everything it was given (no promise if there is no way to tell) */
function cardDone(r: THREE.WebGPURenderer): Promise<unknown> {
  const b = r.backend as N;
  if (b.device?.queue) return b.device.queue.onSubmittedWorkDone();
  const gl = b.gl as WebGL2RenderingContext | undefined, sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!gl || !sync) return Promise.resolve();
  gl.flush();
  return new Promise<void>((ok) => { const look = (): void => { if (gl.isContextLost() || gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED) { gl.deleteSync(sync); ok(); } else setTimeout(look, 3); }; setTimeout(look, 0); });
}

/** Yields promises: while the shader is built, and until the card has caught up after every few tiles, so the page never freezes. */
export function* bakeGround(engine: Engine, o: BakeJob): Generator<unknown, BakedGround, any> {
  const r = engine.renderer;
  const scratch = new THREE.RenderTarget(64, 64, { type: THREE.UnsignedByteType, count: 2 });
  for (const t of scratch.textures) { t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; }
  const make = (size: number): THREE.RenderTarget => {
    const t = new THREE.RenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    t.texture.anisotropy = 4;
    return t;
  };
  // ---- the ground from above
  const g = groundNodes(o.style, o.seed, o.hubs, float(55), o.cover, true), mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'terrain-paint'; mat.fog = false; mat.blending = THREE.NoBlending;
  (mat as N).fragmentNode = outputStruct(
    vec4(g.color.clamp(0, 1).sqrt(), g.road.clamp(0, 1)),
    vec4(g.normal.x.mul(0.5).add(0.5), g.normal.z.mul(0.5).add(0.5), select(g.heat.greaterThan(0.002), g.heat.sqrt().mul(0.5).add(0.5), g.bare.mul(0.5)), (attribute('aMisc', 'vec4') as N).x),
  );
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(o.geo, mat), aim = (x: number, z: number, n: number): void => {
    const w = (o.half * 2) / n;
    cam.left = cam.bottom = -w / 2; cam.right = cam.top = w / 2; cam.updateProjectionMatrix();
    cam.position.set((o.x ?? 0) - o.half + (x + 0.5) * w, 500, (o.z ?? 0) - o.half + (z + 0.5) * w);
    cam.lookAt(cam.position.x, 0, cam.position.z); cam.updateMatrixWorld();
  };
  mesh.frustumCulled = false; scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 900);
  cam.up.set(0, 0, -1);
  // ---- a tile onto its place in the big pictures
  const sheet = new THREE.Scene(), flat = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const copies = scratch.textures.map((t) => {
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.fog = false; m.blending = THREE.NoBlending;
    (m as N).fragmentNode = texture(t, vec2((uv() as N).x, (uv() as N).y.oneMinus()));
    return m;
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(), copies[0]);
  quad.frustumCulled = false; sheet.add(quad);
  /** use the renderer and leave it as it was */
  const aside = <T>(target: THREE.RenderTarget, clear: boolean, f: () => T): T => {
    const was = [r.getRenderTarget(), r.getMRT(), r.autoClear] as const;
    r.setRenderTarget(target); r.setMRT(null); r.autoClear = clear;
    try { return f(); } finally { r.setRenderTarget(was[0]); r.setMRT(was[1]); r.autoClear = was[2]; }
  };
  let look: THREE.RenderTarget | null = null, form: THREE.RenderTarget | null = null;
  try {
    yield aside(scratch, true, () => r.compileAsync(scene, cam));
    // How fast is this card? The tile grows until painting one takes long enough to measure (a small one only shows how long
    // the card takes to answer). While it paints one, a slow computer can do nothing else, so a tile is never a long wait
    // Every tile also costs the processor something, however small it is: on a slow one that share looked like a slow card, and
    // the ground was painted in hundreds of tiny tiles. The first tile measured shows it, and only what comes on top counts.
    let size = o.size, tile = 64, ms = 0, idle = 0;
    for (let first = true; ; first = false) {
      aim(0, 0, size / tile);
      const from = performance.now();
      aside(scratch, true, () => r.render(scene, cam));
      yield cardDone(r);
      if (first) continue; // building the shader was in that one
      ms = performance.now() - from;
      if (tile === 64) idle = ms;
      if (tile === 512 || ms > 100 || ms - idle * 0.75 > 25) break;
      tile *= 2; scratch.setSize(tile, tile);
    }
    while (!paintOnly.at && (tile === 64 ? ms : ms - idle * 0.75) * (size / tile) ** 2 > PATIENCE && size > 1024) size /= 2;
    look = make(size); form = make(size / 2);
    const n = size / tile, big = [look, form];
    quad.scale.set(1 / n, 1 / n, 1);
    let burst = 1, sent = 0;
    for (let k = 0; k < n * n; k++) {
      const x = k % n, z = Math.floor(k / n);
      aim(x, z, n);
      aside(scratch, true, () => r.render(scene, cam));
      quad.position.set((x + 0.5) / n, 1 - (z + 0.5) / n, 0);
      big.forEach((t, i) => {
        t.texture.generateMipmaps = k === 0 || k === n * n - 1; // the first time makes room for them, the last time fills them
        quad.material = copies[i];
        aside(t, k === 0, () => r.render(sheet, flat));
      });
      if (++sent < burst && k < n * n - 1) continue;
      const t = performance.now();
      yield cardDone(r);
      const took = performance.now() - t;
      burst = took < 16 ? Math.min(o.burst, burst * 2) : took > 60 ? Math.max(1, burst >> 1) : burst; sent = 0;
      yield; // the loading bar moves
    }
  } catch (e) { look?.dispose(); form?.dispose(); throw e; } finally {
    scratch.dispose(); mat.dispose(); quad.geometry.dispose(); for (const c of copies) c.dispose();
  }
  const a = look!, b = form!;
  return { look: a.texture, form: b.texture, grain: o.grain, dispose() { a.dispose(); b.dispose(); } };
}

/** the grain of a land's ground, rock and road, from its scans */
export function* bakeGrain(engine: Engine, biome: string): Generator<unknown, Grain, any> {
  const r = engine.renderer, SS = SETS[biome] ?? SETS.barrows, L = vec3(0.2126, 0.7152, 0.0722), at: N = vec2((uv() as N).x, (uv() as N).y.oneMinus());
  const light = (id: SetId, lod: number): N => dot((texture(surf(id, 1).c, at) as N).level(lod).rgb, L);
  /** against the mean of the 10 cm around it: what is coarser is in the painting already */
  const fine = (id: SetId): N => { let m: N = float(0); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m = m.add(dot((texture(surf(id, 1).c, at.add(vec2(x, y).div(64))) as N).level(5).rgb, L)); return light(id, 0).div(m.mul(0.25)).mul(0.4); };
  const mean = (id: SetId): number => MEAN[id][0] * 0.2126 + MEAN[id][1] * 0.7152 + MEAN[id][2] * 0.0722;
  const form = (id: SetId): N => (texture(surf(id, 1).n, at) as N).level(0);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry()), sheet = new THREE.Scene(), flat = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);
  quad.frustumCulled = false; sheet.add(quad);
  const made: THREE.RenderTarget[] = [], draw = (node: N): THREE.Texture => {
    const t = new THREE.RenderTarget(1024, 1024, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    made.push(t); t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = 4;
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    m.fog = false; m.blending = THREE.NoBlending; (m as N).fragmentNode = node; quad.material = m;
    const was = [r.getRenderTarget(), r.getMRT()] as const;
    r.setRenderTarget(t); r.setMRT(null);
    try { r.render(sheet, flat); } finally { r.setRenderTarget(was[0]); r.setMRT(was[1]); m.dispose(); }
    return t.texture;
  };
  const top = SS.top ?? SS.ground, g = form(top[0]), e = form(SS.dirt[0]), k = form(SS.rock[0]);
  // a snow crust glitters: single grains, each on its own square of 2 cm (the tile is 3.2 m)
  const sq: N = at.mul(160), id: N = fract(sin(dot(sq.floor(), vec2(127.1, 311.7))).mul(43758.5453)), off: N = sq.fract().sub(0.5);
  const spark: N = SS.top ? smoothstep(0.975, 0.985, id).mul(smoothstep(0.08, 0.2, dot(off, off)).oneMinus()).mul(0.6) : float(0);
  yield;
  const turf = draw(vec4(g.xy, fine(top[0]).add(spark), g.z));
  yield;
  const earth = draw(vec4(e.xy, fine(SS.dirt[0]), light(SS.road[0], 0).div(mean(SS.road[0])).mul(0.4)));
  yield;
  const rock = draw(vec4(k.xy, light(SS.rock[0], 0).div(mean(SS.rock[0])).mul(0.4), k.z));
  quad.geometry.dispose();
  return { turf, earth, rock, dispose() { for (const t of made) t.dispose(); } };
}
