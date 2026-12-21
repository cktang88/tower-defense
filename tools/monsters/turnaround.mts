// Lightrender scene: bind-pose (or animated) turnaround of sculpted horde models, using the real horde
// skinned material and the baked anim texture when present.
//   KIND=goblin [CLIP=walk PHASE=0.1] [LOD=0] [DIR=public/assets/models/horde] \
//   node --import tsx tools/lightrender/shot.mts tools/monsters/turnaround.mts out.png 400 520
// VIEWS: comma list of yaw angles in degrees (default 0,40,90,180). CLIP=bind renders the rest pose (no anim).
import type * as T from 'three/webgpu';
import fs from 'node:fs';
import path from 'node:path';

export default async (THREE: typeof T, TSL: any) => {
  const ROOT = path.resolve(import.meta.dirname, '../..');
  const { parseHordeGlb, makeSkinnedMaterial } = await import('../../src/render/horde/skinned.ts');
  const { makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { getModel } = await import('../../src/render/horde/models.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const kinds = (process.env.KIND ?? 'goblin').split(',');
  const dir = process.env.DIR ?? path.join(ROOT, 'public/assets/models/horde');
  const animDir = process.env.ANIMDIR ?? path.join(ROOT, 'public/assets/anim');
  const clip = process.env.CLIP ?? 'bind';
  const lod = Number(process.env.LOD ?? 0);
  const views = (process.env.VIEWS ?? '0,40,90,180').split(',').map((v) => (Number(v) * Math.PI) / 180);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(process.env.BG ? Number(process.env.BG) : 0x3a3f46);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3e30, 1.1));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8); sun.position.set(4, 10, 7); scene.add(sun);
  const back = new THREE.DirectionalLight(0x9fb8ff, 0.9); back.position.set(-5, 4, -6); scene.add(back);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshStandardNodeMaterial({ color: Number(process.env.GROUND ?? 0x5a4a38), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const man = fs.existsSync(path.join(animDir, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(animDir, 'manifest.json'), 'utf8')) : { types: {} };
  const meshes: { ib: any; data: Float32Array; c: any }[] = [];
  let x = 0, maxH = 0;
  const gap = Number(process.env.GAP ?? 0.25);
  for (const kind of kinds) {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === kind);
    const buf = fs.readFileSync(path.join(dir, `${kind}.glb`));
    const m = parseHordeGlb(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, kind);
    const ta = man.types[kind];
    const H = ENEMY_TYPES[t].height;
    let tex: any;
    if (ta && clip !== 'bind') {
      const b = fs.readFileSync(path.join(animDir, ta.bin));
      tex = makeAnimTexture(ta.rows, ta.width, new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2));
    } else {
      // identity skin: one row of 3x4 identity matrices for every joint
      const J = 80, d = new Uint16Array(J * 3 * 4 * 2);
      const one = 0x3c00;
      for (let row = 0; row < 2; row++) for (let j = 0; j < J; j++) for (let r = 0; r < 3; r++) d[row * J * 12 + (j * 3 + r) * 4 + r] = one;
      tex = makeAnimTexture(2, J * 3, d);
    }
    const spec = { ...getModel(t).spec, headK: 1, weaponK: 1, hover: Number(process.env.HOVER ?? 0) };
    const geo = m.lods[lod].geom;
    for (const yaw of views) {
      const g = new THREE.InstancedBufferGeometry();
      for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(geo.index); g.instanceCount = 1;
      const data = new Float32Array([x, 0, 0, yaw, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.37, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      const ib = new THREE.InstancedInterleavedBuffer(data, 28, 1);
      ['iPos', 'iMot', 'iSt', 'iTint', 'iElite', 'iX', 'iAnim'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
      const mesh = new THREE.Mesh(g, makeSkinnedMaterial({ spec, modelHeight: m.height, height: H, anim: tex, twoClips: false }));
      mesh.frustumCulled = false; scene.add(mesh);
      meshes.push({ ib, data, c: ta && clip !== 'bind' ? ta.clips[clip] ?? ta.clips.walk : null });
      x += H * (Number(process.env.SPACING ?? 0.9)) + gap;
    }
    console.log(kind, 'tris', m.lods.map((l) => l.tris).join('/'), 'h', m.height.toFixed(3));
    maxH = Math.max(maxH, H);
  }
  x -= gap;
  const cx = (x - maxH * 0.9) / 2;
  const camera = new THREE.PerspectiveCamera(Number(process.env.FOV ?? 30), Number(process.env.ASPECT ?? 1), 0.05, 500);
  const fitW = x + maxH * 0.4, fitH = maxH * 1.25;
  const fov = (camera.fov * Math.PI) / 180;
  const dist = Math.max(fitH / 2 / Math.tan(fov / 2), fitW / 2 / Math.tan(fov / 2) / camera.aspect) * 1.05 * Number(process.env.FIT ?? 1); // FIT > 1 backs off for long, low bodies (burrower)
  if (process.env.CAM === 'game') { const d = Number(process.env.DIST ?? 120); camera.position.set(cx, d * Math.sin(0.98), d * Math.cos(0.98)); camera.lookAt(cx, 0, 0); camera.fov = Number(process.env.FOV ?? 50); camera.updateProjectionMatrix(); }
  else { camera.position.set(cx, maxH * 0.55 + dist * 0.12, dist); camera.lookAt(cx, maxH * 0.48, 0); }
  const phases = (process.env.PHASE ?? '0.1').split(',').map(Number);
  const frames = phases.map((u) => ({ t: u, before: () => { for (const q of meshes) { if (!q.c) continue; const r = clipRow(q.c, u); q.data.set([r, r, 0, 0], 24); q.ib.needsUpdate = true; } } }));
  return { scene, camera, frames };
};
