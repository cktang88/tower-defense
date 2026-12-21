// The element ground on the real battlefield: fire that has burnt outwards, a sheet of ice, water and plague, laid
// along a road by the real Surface and drawn by the real terrain. Env: everything environment.mts reads, plus
// LR_SIM=1.6,4 (seconds after the surfaces were laid, one frame each) and LR_SPRITES=0 (ground shader only).
import type * as T from 'three/webgpu';
import env from './environment.mts';

export default async (THREE: typeof T) => {
  const { generateMap, pathPoint } = await import('../../../src/sim/map.ts');
  const biome = (process.env.LR_BIOME || 'barrows') as 'barrows';
  const map0 = generateMap(Number(process.env.LR_SEED || 3), biome);
  const at = Number(process.env.LR_S ?? 70), p = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(map0.paths[0], at, p);
  const br = process.env.LR_BRIDGE ? map0.bridges[Number(process.env.LR_BRIDGE) - 1] : null; // LR_BRIDGE=1: on the deck of the first bridge
  if (br) { p.x = br.x; p.z = br.z; }
  process.env.LR_TARGET ??= `${p.x},${p.z}`;
  const base = await env(THREE);
  const { Surface } = await import('../../../src/sim/surface.ts');
  const { ground, elementTime } = await import('../../../src/render/elements/ground.ts');
  const S = new Surface(base.map);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const disc = (s: number, off: number, r: number, f: (k: number) => void) => {
    const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(base.map.paths[0], s, q);
    const x0 = q.x - q.tz * off, z0 = q.z + q.tx * off;
    for (let z = -r; z <= r; z += 1) for (let x = -r; x <= r; x += 1) if (x * x + z * z <= r * r) f(S.cell(x0 + x, z0 + z));
  };
  let sprites: { update: (...a: any[]) => void } | null = null;
  if (process.env.LR_SPRITES !== '0') {
    const m = await import('../../../src/render/elements/groundfx.ts').catch(() => null);
    if (m) sprites = new m.GroundFx(base.scene, base.map);
  }
  let t = 0;
  const run = (to: number) => { while (t < to) { S.update(1 / 30, rnd); t += 1 / 30; ground.update(S, 1 / 30, 1); } elementTime.value = 4 + t; sprites?.update(ground, base.camera, 1 / 30); };
  const deck = (u: number, r: number, f: (k: number) => void) => { const x0 = br!.x + Math.sin(br!.angle) * u, z0 = br!.z + Math.cos(br!.angle) * u; for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (x * x + z * z <= r * r) f(S.cell(x0 + x, z0 + z)); };
  const lay = () => {
    if (br) { deck(-8, 3.5, (k) => S.ignite(k, 9, 1)); deck(0, 3.5, (k) => S.glaze(k, 1)); deck(8, 3.5, (k) => S.shed(k, 5, 6, 1)); return; }
    disc(at - 24, 3, 4, (k) => S.ignite(k, 30, 1));
    disc(at - 6, 0, 5, (k) => S.glaze(k, 1));
    disc(at + 9, -1, 4.5, (k) => S.shed(k, 5, 6, 1));
    disc(at + 22, 2, 3.5, (k) => { S.glaze(k, 1); });
    disc(at + 22, 2, 2.5, (k) => { S.ignite(k, 5, 1); });
  };
  lay();
  const frames = (process.env.LR_SIM ?? '1.8').split(',').map(Number).map((s) => ({ t: s, before: () => run(s) }));
  return { scene: base.scene, camera: base.camera, frames };
};
