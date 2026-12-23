// Lightrender scene: face close-ups as the monster inspector shows them (same portrait camera, game lights).
//   KIND=goblin[,orc] [LOD=0|1|hero] [BIOME=barrows] [YAW=0] [CLIP=walk PHASE=0.1] [ZOOM=1] [DIR=..] [TEXDIR=..] \
//   node --import tsx tools/lightrender/shot.mts tools/monsters/portrait.mts out.png 640 400
// One frame per kind (side by side). LOD=hero uses the textured close-up model (tools/monsters/hero.mjs); TEXDIR
// holds the unpacked PNG maps that bake leaves in tools/monsters/_scratch/hero.
import type * as T from 'three/webgpu';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

export default async (THREE: typeof T) => {
  const ROOT = path.resolve(import.meta.dirname, '../..');
  const { parseHordeGlb, makeSkinnedMaterial } = await import('../../src/render/horde/skinned.ts');
  const { makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { getModel } = await import('../../src/render/horde/models.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { RENDER_SCALE } = await import('../../src/render/horde/scale.ts');
  const { BIOMES } = await import('../../src/render/environment/biomes.ts');
  const { applyHordeBiome } = await import('../../src/render/horde/material.ts');
  const { portraitPose } = await import('../../src/render/inspect-view.ts');
  const biome = process.env.BIOME ?? 'barrows', B: any = (BIOMES as any)[biome];
  applyHordeBiome(biome);
  const kinds = (process.env.KIND ?? 'goblin').split(',');
  const hero = process.env.LOD === 'hero';
  const dir = process.env.DIR ?? path.join(ROOT, 'public/assets/models/horde', hero ? 'hero' : '');
  const texDir = process.env.TEXDIR ?? path.join(ROOT, 'tools/monsters/_scratch/hero');
  const animDir = path.join(ROOT, 'public/assets/anim');
  const man = JSON.parse(fs.readFileSync(path.join(animDir, 'manifest.json'), 'utf8'));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(B.fogColor);
  scene.add(new THREE.HemisphereLight(B.hemiSky, B.hemiGround, B.hemiIntensity * 1.6));
  const sun = new THREE.DirectionalLight(B.sunColor, B.sunIntensity);
  sun.position.set(0.55, 0.75, 0.6).multiplyScalar(50); // units march toward the sun side of the camera; keep the face lit
  scene.add(sun);
  const back = new THREE.DirectionalLight(B.backColor, B.backIntensity); back.position.set(-30, 20, -30); scene.add(back);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardNodeMaterial({ color: 0x5a4a38, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const map = (f: string, srgb: boolean) => {
    const p = PNG.sync.read(fs.readFileSync(f));
    const t = new THREE.DataTexture(new Uint8Array(p.data), p.width, p.height, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  const camera = new THREE.PerspectiveCamera(30 / Number(process.env.ZOOM ?? 1), Number(process.env.ASPECT ?? 2.05), 0.1, 140);
  const frames = kinds.map((kind, n) => {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === kind), d = ENEMY_TYPES[t];
    const buf = fs.readFileSync(path.join(dir, `${kind}.glb`));
    const m = parseHordeGlb(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, kind);
    const ta = man.types[kind], b = fs.readFileSync(path.join(animDir, ta.bin));
    const tex = makeAnimTexture(ta.rows, ta.width, new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2));
    const geo = m.lods[hero ? 0 : Number(process.env.LOD ?? 0)].geom;
    const g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(geo.index); g.instanceCount = 1;
    const R = RENDER_SCALE[t], row = clipRow(ta.clips[process.env.CLIP ?? 'walk'] ?? ta.clips.walk, Number(process.env.PHASE ?? 0.1));
    const yaw = Number(process.env.YAW ?? 0), x = n * 60;
    const data = new Float32Array([x, 0, 0, yaw, R, 0, 0, 0, 0, Number(process.env.SEED ?? (process.env.CREST && kind === 'skeleton' ? 0.12 : 0.37)), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, row, row, 0, 0]);
    const ib = new THREE.InstancedInterleavedBuffer(data, 24, 1);
    ['iPos', 'iMot', 'iSt', 'iElite', 'iX', 'iAnim'].forEach((q, i) => g.setAttribute(q, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
    const maps = hero ? { color: map(path.join(texDir, `${kind}_c.png`), true), normal: map(path.join(texDir, `${kind}_n.png`), false), orm: map(path.join(texDir, `${kind}_m.png`), false) } : undefined;
    const spec = { ...getModel(t).spec, headK: 1, weaponK: 1, hover: 0, ghost: false };
    const mesh = new THREE.Mesh(g, makeSkinnedMaterial({ spec, modelHeight: m.height, height: d.height, anim: tex, twoClips: false, ...(maps ? { maps } : {}) } as any));
    mesh.frustumCulled = false; scene.add(mesh);
    console.log(kind, geo.index!.count / 3, 'tris');
    return { t: n, before: () => {
      const p = portraitPose({ x, y: 0, z: 0, yaw, h: d.height * R, r: d.radius * R, lift: 0, type: t });
      camera.position.set(p.px, p.py, p.pz); camera.near = p.near; camera.far = p.dist + Math.max(d.height * R, d.radius * R * 2) * 1.6; camera.lookAt(p.tx, p.ty, p.tz); camera.setViewOffset(100, 100, 6, p.rise, 100, 100); // as InspectView.aim()
      camera.aspect = Number(process.env.ASPECT ?? 2.05); // setViewOffset made it 1
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    } };
  });
  return { scene, camera, frames };
};
