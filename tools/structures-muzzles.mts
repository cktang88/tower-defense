// Render-free table of the tower rigs: yaw pivot, pitch pivot and emitter (muzzle) per delivery x level,
// read from the real structure designs (src/render/structures/design.ts). For src/sim/muzzles.ts.
//   node --import tsx tools/structures-muzzles.mts [--json]
// Frame: tower origin at ground, +z = facing (aimYaw 0), aimPitch 0. headScale is already applied.
import { installGlobals } from './lightrender/env.mts';
installGlobals();
const THREE = await import('three/webgpu');
// with the CC0 kit loaded, as in the game (kit bodies change pivots: bolt ballista, summon portal)
const { useNodeAssets } = await import('./structures-scenes/node-assets.mts');
await useNodeAssets(THREE as never);
const { designTower } = await import('../src/render/structures/design.ts');
const { instantiate } = await import('../src/render/structures/towers.ts');
const D = ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor'] as const;
const LV = [1, 3, 5, 7, 9, 10];
const r2 = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].map((n) => Math.round(n * 100) / 100);
const out: Record<string, unknown[]> = {};
for (const d of D) {
  out[d] = [];
  for (const lv of LV) {
    const des = designTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' } as never, lv);
    const inst = instantiate(des, new THREE.MeshBasicMaterial(), false);
    inst.root.updateWorldMatrix(true, true);
    const w = (o: THREE.Object3D | null) => (o ? r2(o.getWorldPosition(new THREE.Vector3())) : null);
    const pitchW = inst.pitch ? inst.pitch.getWorldPosition(new THREE.Vector3()) : null;
    const mz = inst.muzzle.getWorldPosition(new THREE.Vector3());
    out[d].push({ lv, aims: des.aims, parent: des.muzzleParent, yawPivot: w(inst.head), pitchPivot: pitchW ? r2(pitchW) : null,
      barrel: pitchW && des.muzzleParent !== 'root' ? Math.round(mz.distanceTo(pitchW) * 100) / 100 : 0, muzzle: r2(mz), headScale: Math.round(des.headScale * 100) / 100 });
  }
}
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else for (const d of D) for (const e of out[d] as any[]) console.log(d.padEnd(7), `L${e.lv}`.padEnd(4), `aims=${e.aims ? 1 : 0}`, `parent=${e.parent.padEnd(6)}`, 'yaw', JSON.stringify(e.yawPivot), 'pitch', JSON.stringify(e.pitchPivot), 'barrel', e.barrel, 'muzzle', JSON.stringify(e.muzzle));
process.exit(0);
