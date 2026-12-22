// Builds shaders and uploads textures before something is first drawn, one object at a time (perf/scheduler.ts, lane 'gpu').
// Without it the first frame that shows a new material stalls while its shader is written and compiled.
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { perf } from '../perf/monitor';

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry; isInstancedMesh?: boolean; isLight?: boolean };
type R = any; // renderer internals (three 0.186): see passContext

export class Warmer {
  /** material -> the kinds of geometry it is ready for */
  private ready = new WeakMap<THREE.Material, Set<string>>();
  constructor(private engine: Engine) {}

  /** what three keys a shader on: instanced meshes have one each, others share by vertex layout */
  private key(o: Drawn): string {
    const g = o.geometry;
    return `${o.isInstancedMesh ? o.uuid : o.type}|${g ? Object.keys(g.attributes).sort().join() : ''}|${o.receiveShadow}`;
  }
  private mats(o: Drawn): THREE.Material[] { return !o.material ? [] : Array.isArray(o.material) ? o.material : [o.material]; }
  isReady(o: THREE.Object3D): boolean { return this.mats(o as Drawn).every((m) => this.ready.get(m)?.has(this.key(o as Drawn))); }
  private mark(o: Drawn): void { for (const m of this.mats(o)) { let s = this.ready.get(m); if (!s) this.ready.set(m, (s = new Set())); s.add(this.key(o)); } }

  /** drawable objects under `root` whose shaders have not been built, one per shader; `hidden` includes invisible ones */
  pending(root: THREE.Object3D = this.engine.scene, hidden = true): THREE.Object3D[] {
    const out: THREE.Object3D[] = [], seen = new Set<string>();
    const visit = (q: THREE.Object3D): void => {
      const o = q as Drawn;
      if (!hidden && !o.visible) return;
      if (o.material && !this.isReady(o)) {
        const k = this.mats(o).map((m) => m.uuid).join() + this.key(o);
        if (!seen.has(k)) { seen.add(k); out.push(o); }
      }
      for (const c of o.children) visit(c);
    };
    visit(root);
    return out;
  }

  /**
   * The post stack draws the scene from inside its own full-screen draw, and three keeps shaders per nesting depth;
   * compileAsync only knows the top level. So the state the scene is really drawn with is looked up from the first real frame.
   */
  private passContext(): unknown {
    const pass = this.engine.post?.scenePass, all = (this.engine.renderer as R)._renderContexts?._renderContexts as Record<string, { mrt: unknown }> | undefined;
    const mrt = pass?.getMRT?.();
    return mrt && all ? Object.values(all).find((c) => c.mrt === mrt) ?? null : null;
  }

  /** Build one object's shaders for the main view. Resolves when they are ready; the page keeps running meanwhile. */
  async warm(obj: THREE.Object3D): Promise<void> {
    const o = obj as Drawn, { renderer, scene, camera, post } = this.engine, r = renderer as R;
    if (this.isReady(o)) return;
    this.mark(o);
    const vis = o.visible, cull = o.frustumCulled, rt = r.getRenderTarget(), mrt = r.getMRT(), kids = o.children;
    const ctxs = r._renderContexts, get = ctxs?.get, ctx = this.passContext();
    let p: Promise<unknown> | undefined;
    try {
      // compileAsync gathers its draw list before it first waits: this state only has to hold until then
      o.visible = true; o.frustumCulled = false; o.children = [];
      const pass = post?.scenePass;
      if (pass) { r.setRenderTarget(pass.renderTarget); r.setMRT(pass.getMRT?.() ?? null); }
      if (ctx) ctxs.get = () => ctx;
      p = r.compileAsync(o, camera, scene);
    } finally {
      if (ctx) ctxs.get = get;
      r.setRenderTarget(rt); r.setMRT(mrt);
      o.visible = vis; o.frustumCulled = cull; o.children = kids;
    }
    await p;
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
