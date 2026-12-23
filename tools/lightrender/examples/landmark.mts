// One carved landmark alone: LM=king|sword|skull [LR_BIOME=] [D=62] [YAW=] [PITCH=0.98] [AT=x,y,z]
import fs from 'node:fs';
export default async (THREE: any) => {
  const { surfaces } = await import('../../../src/render/environment/surfaces.ts') as any; void surfaces;
  const env = await import('./environment.mts') as any; await env.surfaces?.(THREE);
  const C = await import('../../../src/render/environment/carved.ts'), { BIOMES } = await import('../../../src/render/environment/biomes.ts'), { hex } = await import('../../../src/render/environment/geo.ts');
  const S = (BIOMES as any)[process.env.LR_BIOME || 'barrows'], name = (process.env.LM || 'king') as any, f = fs.readFileSync(new URL(`../../../public/assets/models/env/landmark-${name}.bin`, import.meta.url));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x39434a);
  const g = C.decodeCarving(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, C.carvedLook(S, hex(0x857d6c), hex(0xb3a88e))(name), new THREE.Matrix4()), m = new THREE.Mesh(g, C.landmarkMaterial(S)); scene.add(m);
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.2); sun.position.set(-30, 45, 25); scene.add(sun, new THREE.HemisphereLight(0x9db4d0, 0x4a4032, 1.3));
  const at = (process.env.AT || (name === 'skull' ? '0,1,0' : '0,28,0')).split(',').map(Number), D = Number(process.env.D || 62), p = Number(process.env.PITCH || 0.98), y = Number(process.env.YAW || 0);
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 500); camera.position.set(at[0] + Math.sin(y) * Math.cos(p) * D, at[1] + Math.sin(p) * D, at[2] + Math.cos(y) * Math.cos(p) * D); camera.lookAt(at[0], at[1], at[2]);
  return { scene, camera };
};
