// What each shader of the real game binds, against the limits every browser guarantees. Nothing is drawn: Dawn's null
// backend checks shaders and pipelines as a browser does, without a graphics card.
//   node --import tsx tools/lightrender/limits.mts [--json out.json]     prints the table (tests/limits.test.ts fails on it)
import fs from 'node:fs';
import { create } from 'webgpu';
import { installGlobals, fakeCanvas } from './env.mts';

export interface Use {
  label: string;
  /** fragment and vertex stage */
  textures: number; vTextures: number; samplers: number; vSamplers: number; uniforms: number; vUniforms: number; storage: number;
  varyings: number; buffers: number; attributes: number; targets: string[]; bytes: number; samples: number; chars: number;
}
/** WebGPU's guaranteed minimums (three asks for no more), or WebGL2's where that is less */
export const LIMITS: [keyof Use, number, string][] = [
  ['textures', 16, 'textures in the fragment shader'], ['vTextures', 16, 'textures in the vertex shader'], ['samplers', 16, 'samplers in the fragment shader'], ['vSamplers', 16, 'samplers in the vertex shader'],
  ['uniforms', 12, 'uniform buffers in the fragment shader'], ['vUniforms', 12, 'uniform buffers in the vertex shader'], ['storage', 8, 'storage buffers'],
  ['varyings', 15, 'values passed from vertex to fragment shader'], ['buffers', 8, 'vertex buffers'], ['attributes', 16, 'vertex attributes'], ['bytes', 32, 'bytes per pixel over all targets'],
];
const BYTES: Record<string, number> = { rgba16float: 8, rgba8unorm: 8, bgra8unorm: 8, 'rgba8unorm-srgb': 8, 'bgra8unorm-srgb': 8, rg16float: 4, r16float: 2, r8unorm: 1, rg8unorm: 2, rg11b10ufloat: 8, rgba32float: 16, r32float: 4 };

export async function measure(): Promise<{ uses: Use[]; errors: string[]; THREE: any }> {
  installGlobals();
  const store: Record<string, string> = {};
  (globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  (globalThis as any).getComputedStyle ??= () => ({ getPropertyValue: () => '' });
  const gpu = create(['backend=null']), adapter = (await gpu.requestAdapter())!, device = await adapter.requestDevice({ requiredFeatures: adapter.features.has('core-features-and-limits' as never) ? ['core-features-and-limits' as never] : [] });
  const uses: Use[] = [], errors: string[] = [], D = device as any;
  const entries = new Map<any, any[]>(), groups = new Map<any, any[]>(), code = new Map<any, string>();
  const wrap = (fn: string, f: (d: any, made: any) => void): void => { const real = D[fn].bind(device); D[fn] = (d: any) => { const copy = snap(fn, d), made = real(d); f(copy, made); return made; }; };
  // three clears its descriptors straight after the call
  const snap = (fn: string, d: any): any => (fn === 'createBindGroupLayout' ? { entries: d.entries.map((e: any) => ({ ...e })) } : fn === 'createPipelineLayout' ? { bindGroupLayouts: [...d.bindGroupLayouts] } : { ...d, vertex: d.vertex && { ...d.vertex }, fragment: d.fragment && { ...d.fragment }, multisample: { ...d.multisample } });
  wrap('createBindGroupLayout', (d, m) => entries.set(m, d.entries));
  wrap('createPipelineLayout', (d, m) => groups.set(m, d.bindGroupLayouts.flatMap((l: any) => entries.get(l) ?? [])));
  wrap('createShaderModule', (d, m) => code.set(m, d.code));
  const seen = (d: any): void => {
    const all = groups.get(d.layout) ?? [], count = (stage: number, f: (e: any) => boolean): number => all.filter((e) => e.visibility & stage && f(e)).length;
    const vs = code.get(d.vertex.module) ?? '', fs = d.fragment ? code.get(d.fragment.module) ?? '' : '', targets = [...(d.fragment?.targets ?? [])].map((t: any) => t.format as string);
    const tex = (e: any): boolean => !!e.texture, smp = (e: any): boolean => !!e.sampler, uni = (e: any): boolean => !!e.buffer && (e.buffer.type ?? 'uniform') === 'uniform';
    const buffers = [...(d.vertex.buffers ?? [])].filter(Boolean);
    uses.push({
      label: d.label, textures: count(2, tex), vTextures: count(1, tex), samplers: count(2, smp), vSamplers: count(1, smp), uniforms: count(2, uni), vUniforms: count(1, uni),
      storage: Math.max(count(1, (e) => !!e.buffer && !uni(e)), count(2, (e) => !!e.buffer && !uni(e))),
      varyings: (/struct VaryingsStruct \{([^}]*)\}/.exec(vs)?.[1].match(/@location/g) ?? []).length, buffers: buffers.length, attributes: buffers.reduce((s: number, b: any) => s + [...b.attributes].length, 0),
      targets, bytes: targets.reduce((s, f) => s + (BYTES[f] ?? 16), 0), samples: d.multisample?.count ?? 1, chars: fs.length,
    });
  };
  wrap('createRenderPipeline', seen); wrap('createRenderPipelineAsync', seen);

  const THREE: any = await import('three/webgpu');
  THREE.setConsoleFunction((type: string, message: string, ...rest: unknown[]) => { if (type === 'error') errors.push([message, ...rest.filter((x) => typeof x === 'string')].join(' ')); });
  const canvas: any = fakeCanvas(640, 360);
  canvas.getContext = () => ({ configure() {}, unconfigure() {}, getCurrentTexture: () => D.createTexture({ size: [640, 360], format: 'bgra8unorm', usage: 0x17 }) });
  const renderer = new THREE.WebGPURenderer({ canvas, device, antialias: false });
  renderer.shadowMap.enabled = true; renderer.setSize(640, 360, false);
  await renderer.init();

  const { gameplayCamera } = await import('./metrics.mts');
  const { generateMap } = await import('../../src/sim/map.ts');
  const { buildEnvironment } = await import('../../src/render/environment/index.ts');
  const { PostStack, POST_QUALITY } = await import('../../src/render/post/stack.ts');
  const { TowerRenderer } = await import('../../src/render/structures/index.ts');
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  const scene = new THREE.Scene(), camera = gameplayCamera(new THREE.Vector3(), 62);
  const engine: any = { scene, camera, renderer, quality: 'high', time: { value: 0 }, fx: null, post: null };
  const parts: [string, () => unknown][] = [
    ['towers', () => new TowerRenderer(engine)],
    ['horde', async () => { const h = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); h.useAssets(a.models, a.anim); }],
    ['elements', async () => { const { ElementFx } = await import('../../src/render/elements/index.ts'); new ElementFx(engine); }],
    ['effects', async () => { const { FxRenderer } = await import('../../src/render/fx/index.ts'); new FxRenderer(engine); }],
    ['hero', async () => { const { HeroRenderer } = await import('../../src/render/hero.ts'); new HeroRenderer(engine); }],
    ['militia', async () => { const { MilitiaRenderer } = await import('../../src/render/militia.ts'); new MilitiaRenderer(engine, false); }],
    ['barricades', async () => { const { BarricadeRenderer } = await import('../../src/render/barricades.ts'); new BarricadeRenderer(engine); }],
    ['economy', async () => { const { EconomyRenderer } = await import('../../src/render/economy.ts'); new EconomyRenderer(engine); }],
  ];
  for (const [name, make] of parts) try { await make(); } catch (e) { errors.push(`could not build ${name}: ${(e as Error).message}`); }
  const post = new PostStack(renderer, scene, camera, POST_QUALITY.ultra, null);
  let env: any = null;
  for (const biome of ['barrows', 'frost', 'inferno'] as const) {
    const next: any = buildEnvironment(engine, generateMap(3, biome));
    env?.leave(next); env = next;
    env.setShadowFocus(0, 0, 90); env.update(0.016, 1);
    scene.traverse((o: any) => { if (o.material) { o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh) o.count = Math.max(1, o.count); if (o.geometry?.isInstancedBufferGeometry) o.geometry.instanceCount = Math.max(1, Math.min(4, o.geometry.instanceCount)); } });
    post.render();
    await new Promise((r) => setTimeout(r, 50));
  }
  env.plainGround?.();
  const { health } = await import('../../src/render/health.ts');
  Object.defineProperty(health, 'plainGround', { get: () => true }); env.plainGround?.();
  post.render();
  await device.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 100));
  return { uses, errors, THREE };
}
export const over = (u: Use): string[] => LIMITS.filter(([k, max]) => (u[k] as number) > max).map(([k, max, what]) => `${u.label}: ${u[k]} ${what}, the limit is ${max}`);

if (process.argv[1]?.endsWith('limits.mts')) {
  const t0 = performance.now(), { uses, errors } = await measure();
  if (process.argv[2] === '--json') { fs.writeFileSync(process.argv[3], JSON.stringify({ uses, errors })); process.exit(0); }
  const best = new Map<string, Use>();
  for (const u of uses) { const k = u.label.replace(/_\d+$/, ''), b = best.get(k); if (!b || u.textures > b.textures || (u.textures === b.textures && u.varyings > b.varyings)) best.set(k, u); }
  console.log(`${uses.length} pipelines in ${((performance.now() - t0) / 1000).toFixed(1)} s. Largest of each name: fragment textures/samplers/uniform buffers | vertex | storage | varyings | buffers/attributes | bytes per pixel | samples | shader length`);
  for (const [k, u] of [...best].sort((a, b) => b[1].textures - a[1].textures)) console.log(`${k.padEnd(44)} ${u.textures}/${u.samplers}/${u.uniforms} | ${u.vTextures}/${u.vSamplers}/${u.vUniforms} | ${u.storage} | ${u.varyings} | ${u.buffers}/${u.attributes} | ${u.bytes} | x${u.samples} | ${(u.chars / 1000).toFixed(0)}k ${u.targets.join()}`);
  const bad = uses.flatMap(over); console.log(bad.length ? `OVER:\n${bad.join('\n')}` : 'all within the limits'); if (errors.length) console.log(`errors:\n${errors.map((e) => e.slice(0, 500)).join('\n')}`);
  process.exit(0);
}
