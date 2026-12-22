// The route guide on a real land. LR_LAYOUT, LR_BIOME, LR_DIST, LR_TARGET, LR_CAM as in environment.mts, and
//   LR_FLYERS=west,south,east counts (default none)   LR_HOVER=<road index>   LR_PHASE=0..6 how far the flow is
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { scene, camera, env, map } = await ((await import('./environment.mts')).default as any)(THREE);
  const { RouteGuide } = await import('../../../src/render/routes/guide.ts');
  const { jobs } = await import('../../../src/perf/scheduler.ts');
  const el = (): any => ({ style: { setProperty() {} }, classList: { toggle() {} }, appendChild() {}, prepend() {}, addEventListener() {}, replaceChildren() {}, querySelectorAll: () => [] });
  (globalThis as any).document.createElement = el;
  (globalThis as any).innerWidth = 1280; (globalThis as any).innerHeight = 720;
  const g = new RouteGuide(scene, el(), () => null), fly = (process.env.LR_FLYERS ?? '').split(',').map(Number);
  const plan = { lanes: map.paths.map((_: unknown, i: number) => ({ path: i, bodies: 100 + (fly[i] || 0), fliers: fly[i] || 0, main: i === Number(process.env.LR_MAIN ?? 0) })) } as any;
  g.hoverRow = Number(process.env.LR_HOVER ?? -1);
  const f = { map, bridges: env.bridges, plan, phase: 'build', setting: 'build', open: true, at: null, camera, dt: 0.5, zoom: 1 } as any;
  g.frame(f); while (jobs.pending.length) { jobs.frame('menu', 100); await new Promise((r) => setTimeout(r, 0)); }
  for (let i = 0; i < 12; i++) g.frame(f);
  f.dt = Number(process.env.LR_PHASE ?? 0.5) * 1.5; g.frame(f);
  return { scene, camera };
};
