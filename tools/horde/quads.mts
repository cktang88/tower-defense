// The zoomed-out crowd as meshes (left) and as quads (right), a real wave on the real ground.
//   DIST=200 WAVE=19 node --import tsx tools/lightrender/shot.mts tools/horde/quads.mts out.png 960 720       ATLAS=1: the atlas itself
import type * as T from 'three/webgpu';
import { stage } from '../lightrender/stage.mts';
export default async (THREE: typeof T) => {
  const s = await stage(THREE, { wave: Number(process.env.WAVE ?? 19), seed: 3, seconds: Number(process.env.SEC ?? 24), dist: Number(process.env.DIST ?? 200), w: 960, h: 720, env: process.env.ENV !== '0' });
  const h = s.horde as any, eng = h.engine;
  const show = (quad: number, far: number) => (_: number, renderer: any) => {
    eng.renderer = renderer;
    for (let k = 0; k < 14; k++) { h.quadSize = 99; s.draw(1e-4, []); }
    h.quadSize = quad; h.farSize = far; s.draw(1e-4, []);
    console.log('near/crowd/far/quads', h.lodCount.join(' / '));
  };
  if (process.env.ATLAS) {
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 10); cam.position.z = 5;
    const m = new THREE.MeshBasicNodeMaterial(); const { texture, uv, vec2 } = (await import('three/tsl')) as any; const a = texture(h.far.colour.texture, uv()); m.colorNode = a.rgb.mul(a.rgb);
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m)); void vec2;
    return { scene, camera: cam, frames: [{ t: 0, before: show(99, 3.4) }] };
  }
  return { scene: s.scene, camera: s.camera, frames: [{ t: 0, before: show(0, 1.55) }, { t: 1, before: show(Number(process.env.QUAD ?? 2.8), 4.4) }] };
};
