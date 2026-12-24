// A pixel that holds more light than it can, or no number at all, must stay where it is: through the glow it once blackened the screen for a frame.
//   node --import tsx tools/lightrender/overflow.mts [out.png]     prints, per kind of bad pixel, the share of the picture that went dark
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const W = 320, H = 180;
installGlobals();
const g = globalThis as any, store: Record<string, string> = {};
g.localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: () => null, appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
const THREE: any = await import('three/webgpu'), { uniform, vec3, select, float }: any = await import('three/tsl');
const { createEngine } = await import('../../src/render/engine.ts');
const engine: any = await createEngine(g.document.body, 'high'), { renderer, camera, scene } = engine;
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x8a8f78 })));
// kind 1: more light than a pixel holds; kind 2: 0 / 0
const kind = uniform(0), m = new THREE.MeshBasicNodeMaterial({ side: 2, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const zero = kind.sub(kind); // worked out by the card, so no compiler folds it
m.colorNode = select(kind.lessThan(1.5), vec3(float(1e9)), vec3(zero.div(zero)));
const bad = new THREE.InstancedMesh(new THREE.PlaneGeometry(3, 3), m, 40); for (let i = 0; i < 40; i++) bad.setMatrixAt(i, new THREE.Matrix4()); bad.frustumCulled = false; bad.position.set(0, 3, 0); scene.add(bad);
camera.position.set(0, 50, 34); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const shot = async (): Promise<Uint8Array> => { engine.render(); const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) o.set(px.subarray(y * row, y * row + W * 4), y * W * 4); return o; };
const lum = (o: Uint8Array, i: number): number => o[i] + o[i + 1] + o[i + 2], strip = new PNG({ width: W * 3, height: H }), out: Record<string, number> = {};
bad.visible = false; await shot(); const plain = await shot(); bad.visible = true;
for (const [k, name] of ['plain', 'infinite', 'no number'].entries()) {
  kind.value = k; const o = k ? (await shot(), await shot()) : plain; let dark = 0;
  for (let i = 0; i < o.length; i += 4) { if (lum(o, i) < lum(plain, i) * 0.6) dark++; o[i + 3] = 255; }
  for (let y = 0; y < H; y++) strip.data.set(o.subarray(y * W * 4, (y + 1) * W * 4), (y * W * 3 + k * W) * 4);
  if (k) out[name] = dark / W / H;
}
console.log(JSON.stringify(out)); if (process.argv[2]) fs.writeFileSync(process.argv[2], PNG.sync.write(strip)); process.exit(0);
