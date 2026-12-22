// Lightrender scene: a horde crowd at the gameplay camera on a biome's ground, lit with that biome's sun/hemi and
// with the horde material's biome uniforms (fill, cool rim) set as HordeRenderer.setBiome does.
//   BIOME=barrows|frost|inferno KIND=goblin,orc,... [DIR=..] [ANIMDIR=..] [CLIP=walk] [N=4 (N=1: contrast.py's h is then one unit's height)] [DIST=85] [FOV=38] [EXPO=1.0]  (defaults = the agreed review command: game light intensities, exposure 1.0)
//   node --import tsx tools/lightrender/shot.mts tools/monsters/biome.mts out.png 1280 720
// Measures what players see: the game's ACES curve and exposure (LR_ACES=0 switches them off) and the low-ground lift of a
// road at y = 1 (LIFT=0..1, default 0.83, as HordeRenderer computes it). RIMK, FILL, VALUE try other presets.
// Frames: t=0 renders the empty ground (units sunk below it), t=1 the crowd, so contrast can be measured by diffing.
import type * as T from 'three/webgpu';
import fs from 'node:fs';
import path from 'node:path';
import { aces } from '../lightrender/aces.mts';

/** The road foes walk on, as players see it (tools/lightrender/road-tone.mts, median of the road). Update it when a road or
 *  the light of a land changes. */
export const BIOME_ROAD: Record<string, number> = { barrows: 0x5d4d41, frost: 0x46474e, inferno: 0x5e4a3a };
/** Unlit ground that comes out of the tone curve in exactly that colour, whatever the sun of the scene is set to. */
export function roadMaterial(THREE: any, biome: string, exposure: number): any {
  const hex = Number(process.env.GROUND ?? BIOME_ROAD[biome]), want = [hex >> 16, (hex >> 8) & 255, hex & 255], c = [0.05, 0.05, 0.05], o = [0, 0, 0];
  const lin = (v: number): number => ((v / 255 + 0.055) / 1.055) ** 2.4;
  if (process.env.LR_ACES === '0') return new THREE.MeshBasicNodeMaterial({ color: hex });
  for (let k = 0; k < 60; k++) { aces(c[0], c[1], c[2], exposure, o); for (let i = 0; i < 3; i++) c[i] *= Math.sqrt(lin(want[i]) / Math.max(1e-4, lin(o[i]))); }
  const m = new THREE.MeshBasicNodeMaterial(); m.color.setRGB(c[0], c[1], c[2]); return m;
}

export default async (THREE: typeof T, TSL: any) => {
  const ROOT = path.resolve(import.meta.dirname, '../..');
  const { parseHordeGlb, makeSkinnedMaterial } = await import('../../src/render/horde/skinned.ts');
  const { makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { getModel } = await import('../../src/render/horde/models.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { RENDER_SCALE } = await import('../../src/render/horde/scale.ts');
  const { BIOMES } = await import('../../src/render/environment/biomes.ts');
  const { applyHordeBiome, hordeFill, hordeValue, hordeDbg, hordeRimK } = await import('../../src/render/horde/material.ts');
  const biome = process.env.BIOME ?? 'barrows';
  const B: any = (BIOMES as any)[biome];
  applyHordeBiome(biome);
  process.env.LR_ACES ??= '1'; process.env.LR_EXPOSURE ??= String(B.exposure); // read by shot.mts after this module has run
  if (process.env.RIMK) (hordeRimK as any).value = Number(process.env.RIMK);
  if (process.env.FILL) (hordeFill as any).value = Number(process.env.FILL);
  if (process.env.VALUE) (hordeValue as any).value = Number(process.env.VALUE);
  if (process.env.DBG) (hordeDbg as any).value = Number(process.env.DBG); // switch off emissive terms (bits: see material.ts)
  const kinds = (process.env.KIND ?? 'goblin').split(',');
  const dir = process.env.DIR ?? path.join(ROOT, 'public/assets/models/horde');
  const animDir = process.env.ANIMDIR ?? path.join(ROOT, 'public/assets/anim');
  const clip = process.env.CLIP ?? 'walk';
  const N = Number(process.env.N ?? 4);
  const ex = Number(process.env.EXPO ?? 1.0);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(B.fogColor);
  scene.add(new THREE.HemisphereLight(B.hemiSky, B.hemiGround, B.hemiIntensity * ex * 1.6));
  const sun = new THREE.DirectionalLight(B.sunColor, B.sunIntensity * ex);
  sun.position.set(Math.sin(B.sunAzimuth) * Math.cos(B.sunElevation), Math.sin(B.sunElevation), Math.cos(B.sunAzimuth) * Math.cos(B.sunElevation)).multiplyScalar(50);
  scene.add(sun);
  const back = new THREE.DirectionalLight(B.backColor, B.backIntensity * ex);
  back.position.set(-sun.position.x, 20, -sun.position.z); scene.add(back);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), roadMaterial(THREE, biome, Number(process.env.LR_EXPOSURE)));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const man = JSON.parse(fs.readFileSync(path.join(animDir, 'manifest.json'), 'utf8'));
  const inst: { ib: any; data: Float32Array; c: any; u: number; y: number }[] = [];
  let x = 0;
  const xs: number[] = [];
  for (const kind of kinds) {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === kind);
    const buf = fs.readFileSync(path.join(dir, `${kind}.glb`));
    const m = parseHordeGlb(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, kind);
    const ta = man.types[kind];
    const b = fs.readFileSync(path.join(animDir, ta.bin));
    const tex = makeAnimTexture(ta.rows, ta.width, new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2));
    const H = ENEMY_TYPES[t].height;
    const R = H * (RENDER_SCALE[t as keyof typeof RENDER_SCALE] ?? 1);
    const spec = { ...getModel(t).spec, hover: 0 };
    const geo = m.lods[Number(process.env.LOD ?? 1)].geom;
    const g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(geo.index); g.instanceCount = N;
    const data = new Float32Array(N * 24);
    const cols = Math.ceil(Math.sqrt(N));
    const step = Math.max(1.2, R * 0.75);
    x += R * 0.5; // clear gap between kinds (contrast.py splits kinds at x gaps)
    for (let i = 0; i < N; i++) {
      const px = x + (i % cols) * step + ((i * 0.37) % 1) * 0.3, pz = Math.floor(i / cols) * step;
      data.set([px, 0, pz, 0.35 * Math.sin(i * 2.1), R / H, 0, 0, 0, 0, (i * 0.618 + 0.37) % 1, 0, 0], i * 24);
      data[i * 24 + 19] = Number(process.env.LIFT ?? 0.83);
      inst.push({ ib: null, data, c: ta.clips[clip] ?? ta.clips.walk, u: (i * 0.37) % 1, y: i * 24 + 1 });
    }
    const ib = new THREE.InstancedInterleavedBuffer(data, 24, 1);
    for (const q of inst) if (q.data === data) q.ib = ib;
    ['iPos', 'iMot', 'iSt', 'iElite', 'iX', 'iAnim'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
    const mesh = new THREE.Mesh(g, makeSkinnedMaterial({ spec, modelHeight: m.height, height: H, anim: tex, twoClips: false }));
    mesh.frustumCulled = false; scene.add(mesh);
    xs.push(x);
    x += (cols - 1) * step + R * 0.5 + 2.5;
  }
  const cx = x / 2 - 1;
  const dist = Number(process.env.DIST ?? 85);
  const camera = new THREE.PerspectiveCamera(Number(process.env.FOV ?? 38), Number(process.env.ASPECT ?? 16 / 9), 0.5, 2000);
  camera.position.set(cx, Math.sin(0.98) * dist, 2 + Math.cos(0.98) * dist);
  camera.lookAt(cx, 0, 2);
  const frames = [0, 1].map((t) => ({
    t,
    before: () => {
      for (const q of inst) {
        const r = clipRow(q.c, q.u);
        q.data[q.y] = t === 0 ? -1000 : 0;
        q.data.set([r, r, 0, 0], q.y - 1 + 20);
        q.ib.needsUpdate = true;
      }
    },
  }));
  return { scene, camera, frames };
};
