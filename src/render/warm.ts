// Builds shaders and uploads textures before something is first drawn, one object at a time (perf/scheduler.ts, lane 'gpu').
// Without it the first frame that shows a new material stalls while its shader is written and compiled.
// Writing a shader is JavaScript and takes turns; the graphics driver compiles many at once (`write`, `room`).
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { perf } from '../perf/monitor';
import { empty } from './sleep';

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry; isInstancedMesh?: boolean; isLight?: boolean };
type R = any; // renderer internals (three 0.186): see passContext

export class Warmer {
  /** material -> the kinds of geometry it is ready for */
  private ready = new WeakMap<THREE.Material, Set<string>>();
  /** the same, once the shader text exists: drawing it no longer holds up a frame */
  private written = new WeakMap<THREE.Material, Set<string>>();
  constructor(private engine: Engine) { this.listen(); }

  /** what three keys a shader on: instanced meshes have one each, others share by vertex layout */
  private key(o: Drawn): string {
    const g = o.geometry;
    return `${o.isInstancedMesh ? o.uuid : o.type}|${g ? Object.keys(g.attributes).sort().join() : ''}|${o.receiveShadow}`;
  }
  private mats(o: Drawn): THREE.Material[] { return !o.material ? [] : Array.isArray(o.material) ? o.material : [o.material]; }
  isReady(o: THREE.Object3D): boolean { return this.mats(o as Drawn).every((m) => this.ready.get(m)?.has(this.key(o as Drawn))); }
  isWritten(o: THREE.Object3D): boolean { return this.mats(o as Drawn).every((m) => this.written.get(m)?.has(this.key(o as Drawn))); }
  private mark(o: Drawn, on = this.ready): void { for (const m of this.mats(o)) { let s = on.get(m); if (!s) on.set(m, (s = new Set())); s.add(this.key(o)); } }

  /** drawable objects under `root` whose shaders have not been built, one per shader; `hidden` includes invisible ones and empty pools */
  pending(root: THREE.Object3D = this.engine.scene, hidden = true): THREE.Object3D[] {
    const out: THREE.Object3D[] = [], seen = new Set<string>();
    const visit = (q: THREE.Object3D): void => {
      const o = q as Drawn;
      if (!hidden && !o.visible) return;
      if (o.material && !this.isReady(o) && (hidden || !empty(o))) {
        const k = this.mats(o).map((m) => m.uuid).join() + this.key(o);
        if (!seen.has(k)) { seen.add(k); out.push(o); }
      }
      for (const c of o.children) visit(c);
    };
    visit(root);
    return out;
  }

  /** the state each render target was last really drawn with */
  private contexts = new WeakMap<object, unknown>();
  /**
   * How deep in other draws the scene was first drawn. three keeps shaders per depth, so when the slowest computers' picture setting
   * left out the steadying pass, the scene moved up a level and every shader was written again: 1.8 s in one frame.
   * Only the scene: small targets of the same format share their state in three, and one drawn inside another must not get its depth.
   */
  private depth: number | undefined;
  /** where the driver's promises go while one of our shaders is being written */
  private sink: Promise<unknown>[] | null = null;
  /** the state `write` wants handed out, or undefined */
  private forced: unknown = undefined;
  /** one shader is written at a time: it is all JavaScript, and three's builder is not made for two at once */
  private turn: Promise<unknown> = Promise.resolve();
  /** shaders the graphics driver is still working on */
  private compiling = new Set<Promise<unknown>>();

  /**
   * Two things three keeps to itself (0.186), looked at from outside:
   * - The post stack draws the scene from inside its own full-screen draw, and three keeps shaders per nesting depth, but
   *   compileAsync only knows the top level. So the state a target is really drawn with is remembered from the first real frame.
   * - compileAsync waits for the driver after every shader. We take those promises, so the next one is written meanwhile.
   */
  private listen(): void {
    const r = this.engine.renderer as R, ctxs = r._renderContexts, pipes = r._pipelines;
    if (ctxs?.get) {
      const get = ctxs.get;
      ctxs.get = (target: object | null, mrt: unknown = null, depth = 0, ...rest: unknown[]) => {
        if (this.forced) return this.forced;
        if (target && target === this.engine.post?.scenePass?.renderTarget) depth = this.depth ??= depth;
        else if (target && depth > 0 && (target as THREE.RenderTarget).texture?.name === 'ShadowMap') { this.shadowMap = target as THREE.RenderTarget; this.caster = this.engine.scene.overrideMaterial ?? this.caster; depth = this.shadowDepth(target, depth); } // the crowd's shadow shaders too; nothing is drawn inside a shadow map
        const c = get.call(ctxs, target, mrt, depth, ...rest);
        if (target) this.contexts.set(target, c);
        return c;
      };
    }
    if (pipes?.getForRender) {
      const get = pipes.getForRender;
      pipes.getForRender = (ro: unknown, promises: Promise<unknown>[] | null = null) => get.call(pipes, ro, promises && this.sink ? this.sink : promises);
    }
  }

  private depths = new WeakMap<object, number>();
  private shadowDepth(map: object, depth: number): number { const had = this.depths.get(map); if (had === undefined) this.depths.set(map, depth); return had ?? depth; }

  /** Write one object's shaders for the main view and hand them to the graphics driver, without waiting for it: that is the array's promises. */
  write(obj: THREE.Object3D): Promise<Promise<unknown>[]> {
    const o = obj as Drawn;
    if (this.isReady(o)) return Promise.resolve([]);
    this.mark(o);
    const job = this.turn.then(async () => {
      const sink: Promise<unknown>[] = [];
      this.sink = sink;
      try { await this.compile(o); } finally { this.sink = null; this.mark(o, this.written); }
      for (const p of sink) { this.compiling.add(p); void p.finally(() => this.compiling.delete(p)); }
      return sink;
    });
    this.turn = job.catch(() => {});
    return job;
  }
  /** the sun's shadow map and the material three draws everything into it with, once one was drawn */
  private shadowMap: THREE.RenderTarget | null = null;
  private caster: THREE.Material | null = null;
  /**
   * Build the shader an object is drawn into the shadow map with, a slice at a time: the frame that first showed it took 80 ms and more.
   * three has one material for all shadows and lends it each object's shape while drawing, which a build spread over frames cannot use.
   * A copy that keeps the shape has the same key, so the real one finds the shader ready. Call what this returns once the object has
   * cast a shadow: until then the copy is all that holds the shader. Null: no shadow was ever drawn, nothing is built.
   */
  async warmShadow(o: THREE.Mesh): Promise<(() => void) | null> {
    const { renderer, scene } = this.engine, r = renderer as R, map = this.shadowMap, from = this.caster as R, m = o.material as R;
    const sun = scene.children.flatMap((c) => { const l: THREE.DirectionalLight[] = []; c.traverse((q) => { if ((q as THREE.DirectionalLight).isDirectionalLight && q.castShadow) l.push(q as THREE.DirectionalLight); }); return l; })[0];
    if (!map || !from || !sun || Array.isArray(m) || typeof r._getShadowNodes !== 'function' || !this.contexts.get(map)) return null;
    // as Renderer.renderObject() does for every shadow it draws (three 0.186)
    const own = new from.constructor().copy(from) as R, n = r._getShadowNodes(m);
    own.isShadowPassMaterial = true; own.name = from.name;
    own.positionNode = n.positionNode ?? m.positionNode ?? from.positionNode; own.colorNode = n.colorNode ?? from.colorNode; own.depthNode = n.depthNode ?? from.depthNode;
    for (const k of ['alphaTest', 'alphaMap', 'displacementMap', 'displacementScale', 'displacementBias']) own[k] = m[k];
    own.transparent = m.transparent; own.side = m.shadowSide ?? (m.side === THREE.FrontSide ? THREE.BackSide : m.side === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide);
    const job = this.turn.then(() => {
      const vis = o.visible, cull = o.frustumCulled, rt = r.getRenderTarget(), mrt = r.getMRT(), kids = o.children, camera = sun.shadow.camera, mask = o.layers.mask;
      try {
        o.visible = true; o.frustumCulled = false; o.layers.mask = camera.layers.mask; o.children = []; o.material = own;
        r.setRenderTarget(map); r.setMRT(null); this.forced = this.contexts.get(map);
        return r.compileAsync(o, camera, scene);
      } finally {
        this.forced = undefined; r.setRenderTarget(rt); r.setMRT(mrt);
        o.visible = vis; o.frustumCulled = cull; o.layers.mask = mask; o.children = kids; o.material = m;
      }
    });
    this.turn = job.catch(() => {});
    await job;
    return () => own.dispose();
  }
  /** Build one object's shaders for the main view. Resolves when they can be drawn; the page keeps running meanwhile. */
  async warm(obj: THREE.Object3D): Promise<void> { await Promise.all(await this.write(obj)); }

  /** how many the driver is still working on */
  get inFlight(): number { return this.compiling.size; }
  /** resolves when at most `n` are left with the driver */
  async room(n: number): Promise<void> { while (this.compiling.size > n) await Promise.race(this.compiling); }

  private compile(o: Drawn): Promise<unknown> {
    const { renderer, scene, camera, post } = this.engine, r = renderer as R, pass = post?.scenePass;
    const vis = o.visible, cull = o.frustumCulled, mask = o.layers.mask, rt = r.getRenderTarget(), mrt = r.getMRT(), kids = o.children;
    try {
      // compileAsync gathers its draw list before it first waits: this state only has to hold until then
      o.visible = true; o.frustumCulled = false; o.layers.mask = camera.layers.mask; o.children = [];
      if (pass) { r.setRenderTarget(pass.renderTarget); r.setMRT(pass.getMRT?.() ?? null); this.forced = this.contexts.get(pass.renderTarget); }
      return r.compileAsync(o, camera, scene);
    } finally {
      this.forced = undefined;
      r.setRenderTarget(rt); r.setMRT(mrt);
      o.visible = vis; o.frustumCulled = cull; o.layers.mask = mask; o.children = kids;
    }
  }

  /** send a texture to the graphics card now rather than in the frame that first uses it */
  upload(t: THREE.Texture): void { (this.engine.renderer as R).initTexture?.(t); }
}

/** ?perf=1: names the object whose shader or upload held up a frame */
export function traceShaders(engine: Engine): void {
  const r = engine.renderer as R;
  const wrap = (host: any, fn: string, what: string): void => {
    const f = host?.[fn];
    if (typeof f !== 'function') return;
    host[fn] = function (this: unknown, ro: any, ...rest: unknown[]) {
      const t = performance.now();
      const out = f.call(this, ro, ...rest);
      const ms = performance.now() - t;
      if (ms > 3) perf.add(`${what}: ${ro?.object?.name || ro?.object?.parent?.name || ro?.material?.type || 'something'}`, ms);
      return out;
    };
  };
  wrap(r._nodes, 'getForRender', 'writing the shader');
  wrap(r._pipelines, 'getForRender', 'compiling the shader');
  wrap(r._geometries, 'updateForRender', 'uploading the shape');
}
