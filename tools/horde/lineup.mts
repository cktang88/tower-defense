// Lightrender scene: every horde type (baked CC0 model + baked anim texture) in a lineup.
//   node --import tsx tools/lightrender/shot.mts tools/horde/lineup.mts /tmp/.../lineup.png 1400 420
// env: CLIP=walk|run|idle|attack|hit|death (default walk), LOD=0|1, CAM=side|game
import type * as T from 'three/webgpu';
import fs from 'node:fs';
import path from 'node:path';

export default async (THREE: typeof T) => {
  const ROOT = path.resolve(import.meta.dirname, '../..');
  const { parseHordeGlb, makeSkinnedMaterial, animSourceFor } = await import('../../src/render/horde/skinned.ts');
  const { makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { getModel } = await import('../../src/render/horde/models.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { RENDER_SCALE } = await import('../../src/render/horde/scale.ts');
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/anim/manifest.json'), 'utf8'));
  const clip = process.env.CLIP ?? 'walk', lod = Number(process.env.LOD ?? 0);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x5a6470);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.3));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(6, 14, 10); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 60), new THREE.MeshStandardNodeMaterial({ color: 0x6b5a44, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const order = (process.env.TYPES ?? 'goblin,imp,skeleton,orc,shaman,wraith,burrower,ogre,juggernaut,boss').split(',');
  let x = 0;
  const inst: { a: T.InstancedBufferAttribute; c: any }[] = [];
  for (const kind of order) {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === kind);
    const m = parseHordeGlb(fs.readFileSync(path.join(ROOT, `public/assets/models/horde/${kind}.glb`)).buffer as ArrayBuffer, kind);
    const src = animSourceFor(man.types, kind), ta = man.types[src];
    const buf = fs.readFileSync(path.join(ROOT, 'public/assets/anim', ta.bin));
    const tex = makeAnimTexture(ta.rows, ta.width, new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2));
    const spec = getModel(t).spec;
    const H = ENEMY_TYPES[t].height;
    const sc = RENDER_SCALE[t];
    const g = new THREE.InstancedBufferGeometry();
    const base = m.lods[lod].geom;
    for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
    g.setIndex(base.index); g.instanceCount = 1;
    const w = H * sc * 0.6 + 0.6; x += w;
    const data = new Float32Array([x, 0, 0, 0.5, sc, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.37, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const ib = new THREE.InstancedInterleavedBuffer(data, 28, 1);
    ['iPos', 'iMot', 'iSt', 'iTint', 'iElite', 'iX', 'iAnim'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
    const ia = { array: data.subarray(24, 28), set needsUpdate(v: boolean) { ib.needsUpdate = v; } } as any;
    const c = ta.clips[clip] ?? ta.clips.walk;
    inst.push({ a: ia, c });
    x += w;
    const mesh = new THREE.Mesh(g, makeSkinnedMaterial({ spec, modelHeight: m.height, height: H, anim: tex, twoClips: lod === 0 }));
    mesh.frustumCulled = false; scene.add(mesh);
    console.log(kind, 'anim from', src, 'tris', m.lods[lod].tris, 'h', m.height.toFixed(2), m.sources.join(','));
  }
  const cx = x / 2;
  const camera = new THREE.PerspectiveCamera(30, Number(process.env.ASPECT ?? 1400 / 420), 0.1, 500);
  if (process.env.CAM === 'game') { camera.position.set(cx, 40, 22); camera.lookAt(cx, 0, 0); }
  else { const d = Number(process.env.DIST ?? 30); camera.position.set(cx, d * 0.15, d); camera.lookAt(cx, Number(process.env.LOOKY ?? 1.6), 0); }
  const phases = (process.env.PHASES ?? '0.1').split(',').map(Number);
  const frames = phases.map((u) => ({ t: u, before: () => { for (const { a, c } of inst) { const r = clipRow(c, u); (a.array as Float32Array).set([r, r, 0, 0]); a.needsUpdate = true; } } }));
  return { scene, camera, frames };
};
