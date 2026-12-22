// What the bar's powers show while aimed (src/render/aim.ts), on the real land: smelter good and bad, palisade, militia,
// a spell's reach and the golem's order, each as a frame. AIM_REAL=1 puts the real thing beside its ghost.
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: () => {} };
  const { Game } = await import('../../../src/game/game.ts');
  const { aimAt } = await import('../../../src/game/powers.ts');
  const { AimRenderer } = await import('../../../src/render/aim.ts');
  const { EconomyRenderer } = await import('../../../src/render/economy.ts');
  const { loadKit } = await import('../../../src/render/structures/kit.ts');
  const { heightAt, roadAt, MAP_HALF } = await import('../../../src/sim/map.ts');
  await loadKit();
  const g = new Game(); g.newRun(3); g.world.gold = 1e6;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a3d44);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2e22, 1.4));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(30, 60, 20); scene.add(sun);
  const N = 220, geo = new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2, N, N); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), snow = process.env.SNOW;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(g.map, x, z)); const c = roadAt(g.map, x, z) > 0.5 ? (snow ? [0.55, 0.55, 0.6] : [0.3, 0.2, 0.12]) : snow ? [0.8, 0.85, 0.92] : [0.14, 0.18, 0.06]; col.set(c, i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })));
  const { HeroRenderer } = await import('../../../src/render/hero.ts');
  const engine = { scene } as any, hero = new HeroRenderer(engine), aim = new AimRenderer(engine, hero), eco = new EconomyRenderer(engine);
  const find = (id: any, ok: boolean, near = 0) => { let best: [number, number] = [0, 0], bd = 1e9; for (let z = -60; z < 60; z += 1) for (let x = -60; x < 60; x += 1) { const d = Math.hypot(x - near, z); if (d < bd && aimAt(g, id, x, z).ok === ok) { bd = d; best = [x, z]; } } return best; };
  const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 400);
  const look = (x: number, z: number, d: number) => { const y = heightAt(g.map, x, z); camera.position.set(x, y + d * 0.8, z + d * 0.6); camera.lookAt(x, y + 1, z); camera.updateMatrixWorld(); };
  const shot = (id: any, at: [number, number], d: number, before?: () => void) => ({ t: 0, before: () => { before?.(); const a = aimAt(g, id, ...at); aim.show(g.world, a); look(a.x, a.z, d); } });
  const good = find('smelter', true, 14);
  const frames = [
    shot('smelter', good, 24), shot('smelter', find('smelter', false, 14), 24), shot('barricade', find('barricade', true, 6), 28), shot('post', find('post', true, 6), 34), shot('meteorstorm', [0, 0], 62), shot('hero', [10, -20], 26),
  ];
  if (process.env.AIM_REAL) frames.splice(1, 5, { t: 0, before: () => { g.placeSmelter(...good); eco.update(g.world, 0); aim.show(g.world, null); look(...good, 24); } });
  return { scene, camera, frames };
};
