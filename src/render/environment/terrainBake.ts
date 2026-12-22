// The ground, painted once per map. Working it out takes some sixty texture reads a pixel (terrain.ts, groundNodes), and it
// covers most of the screen, so that is done one time, looking straight down, into two pictures of the whole map:
//   look   rgb: colour (its square root), a: how much road or plaza
//   form   rg: world normal x and z, b: lava heat (square root), a: road mask
// Tiles go through a small scratch target, so one shader writes both and nothing holds up a frame for long.
import * as THREE from 'three/webgpu';
import { attribute, float, outputStruct, texture, uv, vec2, vec4 } from 'three/tsl';
import type { Engine } from '../engine';
import type { BiomeStyle } from './biomes';
import type { Hub } from './layout';
import { groundNodes } from './terrain';
import type { N } from './tsl';

export interface BakedGround { look: THREE.Texture; form: THREE.Texture; dispose(): void }

export interface BakeJob {
  geo: THREE.BufferGeometry; style: BiomeStyle; seed: number; hubs: Hub[];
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
  const g = groundNodes(o.style, o.seed, o.hubs, float(55)), mat = new THREE.MeshBasicNodeMaterial();
  mat.name = 'terrain-paint'; mat.fog = false; mat.blending = THREE.NoBlending;
  (mat as N).fragmentNode = outputStruct(
    vec4(g.color.clamp(0, 1).sqrt(), g.road.clamp(0, 1)),
    vec4(g.normal.x.mul(0.5).add(0.5), g.normal.z.mul(0.5).add(0.5), g.heat.sqrt(), (attribute('aMisc', 'vec4') as N).x),
  );
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(o.geo, mat), aim = (x: number, z: number, n: number): void => {
    const w = (o.half * 2) / n;
    cam.left = cam.bottom = -w / 2; cam.right = cam.top = w / 2; cam.updateProjectionMatrix();
    cam.position.set(-o.half + (x + 0.5) * w, 500, -o.half + (z + 0.5) * w);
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
    let size = o.size, tile = 64, ms = 0;
    for (let first = true; ; first = false) {
      aim(0, 0, size / tile);
      const from = performance.now();
      aside(scratch, true, () => r.render(scene, cam));
      yield cardDone(r);
      if (first) continue; // building the shader was in that one
      ms = performance.now() - from;
      if (ms > 25 || tile === 512) break;
      tile *= 2; scratch.setSize(tile, tile);
    }
    while (ms * (size / tile) ** 2 > PATIENCE && size > 1024) size /= 2;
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
  return { look: a.texture, form: b.texture, dispose() { a.dispose(); b.dispose(); } };
}
