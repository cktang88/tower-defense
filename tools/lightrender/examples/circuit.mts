// Refraction Circuit part render: a gun (GUN=bolt|cannon|arc|beam) routed through one or two Prisms, running in the
// real sim and drawn with the real tower models, route lines, projectiles and refraction flashes.
//   node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/circuit.mts out.png 960 540
// GROUND=snow renders on a pale ground (contrast check), LENSES=2 chains a second Prism, DIST sets the camera, PICK=1 selects the gun,
// DRAG=ok|bad shows the route preview. TIMES are sim seconds.
import type * as T from 'three/webgpu';

export default async (THREE: typeof T) => {
  const g = globalThis as any;
  const noop: any = new Proxy(() => noop, { get: () => noop, apply: () => noop });
  const fakeEl = () => ({ style: {}, width: 1, height: 1, getContext: () => noop, appendChild() {}, addEventListener() {}, getRootNode() { return this; } });
  const origCreate = g.document.createElement;
  g.document.createElement = (tag: string) => (tag === 'canvas' ? fakeEl() : origCreate(tag));
  g.getComputedStyle = () => ({ position: 'relative' });
  const { generateMap, heightAt, pathPoint, canBuild } = await import('../../../src/sim/map.ts');
  const { World } = await import('../../../src/sim/world.ts');
  const { TowerRenderer } = await import('../../../src/render/structures/towers.ts');
  const { FxRenderer } = await import('../../../src/render/fx/index.ts');
  const { PRISM_LENS_Y } = await import('../../../src/sim/refraction.ts');
  const { useNodeAssets } = await import('../../structures-scenes/node-assets.mts');
  await useNodeAssets(THREE);
  const E = process.env, GUN = (E.GUN ?? 'bolt') as any, EL = (E.EL ?? 'fire') as any, LENSES = Number(E.LENSES ?? 2);
  let map: any, w: any, p: any; const pp = { x: 0, z: 0, tx: 0, tz: 0 };
  let towers: any[] = [], s0 = 0, road = 0;
  const R = (delivery: any, element: any, mods: any[] = []) => ({ delivery, element, mods, when: 'none', what: 'nova' }) as any;
  for (let seed = 3; seed < 12 && !towers.length; seed++) for (let k = 0; k < 3 && !towers.length; k++) { map = generateMap(seed); w = new World(map, seed); p = map.paths[k] ?? map.paths[0]; road = map.paths[k] ? k : 0; for (let s = 40; s < p.length - 25 && !towers.length; s += 2) for (const side of [1, -1]) {
    pathPoint(p, s, pp);
    const at = (along: number, off: number) => ({ x: pp.x + pp.tx * along - pp.tz * off * side, z: pp.z + pp.tz * along + pp.tx * off * side });
    const spots = [at(2, 21), at(-6, 13), at(6, 7.5)].slice(0, 1 + LENSES);
    if (LENSES === 1) spots[1] = at(4, 8);
    const Y = spots.map((q) => heightAt(map, q.x, q.z));
    if (!spots.every((q) => canBuild(map, q.x, q.z)) || Math.max(...Y) - Math.min(...Y) > 2.5) continue;
    towers = [w.placeTower(R(GUN, EL, (E.MODS ?? '').split(',').filter(Boolean)), spots[0].x, spots[0].z), w.placeTower(R('prism', E.EL1 ?? 'frost', ['split']), spots[1].x, spots[1].z)];
    if (LENSES > 1) { towers.push(w.placeTower(R('prism', E.EL2 ?? 'poison', ['explosive']), spots[2].x, spots[2].z)); w.route(towers[1].id, towers[2].id); }
    w.route(towers[0].id, towers[1].id);
    s0 = s; break;
  } }
  if (!towers.length) throw new Error('no spot');
  for (const t of towers) { t.level = Number(E.LEVEL ?? 3); w.recompile(t); }
  for (let k = 0; k < 40; k++) { const e = w.spawn(0, road, 0, 40, Math.max(0, s0 - 14 + k * 0.7)); w.eSpeed[e] = 0.4; w.eHp[e] = w.eMaxHp[e] = 4000; }

  const snow = E.GROUND === 'snow';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(snow ? 0x8fa6b8 : 0x2a2e36);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2e22, 1.3));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(20, 40, 12); scene.add(sun);
  const mid = towers.reduce((a, t) => ({ x: a.x + t.x / (towers.length + 1), z: a.z + t.z / (towers.length + 1) }), { x: pp.x / (towers.length + 1), z: pp.z / (towers.length + 1) });
  // a ground patch from the real height field
  const G = new THREE.PlaneGeometry(90, 90, 90, 90); G.rotateX(-Math.PI / 2);
  const pos = G.attributes.position; for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(map, pos.getX(i) + mid.x, pos.getZ(i) + mid.z)); G.computeVertexNormals();
  const ground = new THREE.Mesh(G, new THREE.MeshStandardNodeMaterial({ color: snow ? 0xdfe8ee : 0x5a4c3a, roughness: 1 })); ground.position.set(mid.x, 0, mid.z); scene.add(ground);
  const roadM = new THREE.MeshStandardNodeMaterial({ color: snow ? 0xb8b2a4 : 0x8a7a5e, roughness: 1 });
  for (let s = s0 - 40; s < s0 + 40; s += 1) { pathPoint(p, s, pp); const m = new THREE.Mesh(new THREE.CircleGeometry(2.6, 10), roadM); m.rotation.x = -Math.PI / 2; m.position.set(pp.x, heightAt(map, pp.x, pp.z) + 0.06, pp.z); scene.add(m); }

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 600);
  const D = Number(E.DIST ?? 34), gy = heightAt(map, mid.x, mid.z), yaw = Math.atan2(towers[0].x - mid.x, towers[0].z - mid.z) + Number(E.YAW ?? 0.9);
  camera.position.set(mid.x + Math.sin(yaw) * D * 0.62, gy + D * 0.78, mid.z + Math.cos(yaw) * D * 0.62); camera.lookAt(mid.x, gy + 2.5, mid.z);
  camera.updateMatrixWorld();
  const engine: any = { scene, camera, quality: 'high', fx: null, renderer: { shadowMap: { enabled: false }, domElement: { parentElement: fakeEl() } } };
  const tr = new TowerRenderer(engine), fx = new FxRenderer(engine);
  fx.towerLookup = (id: number) => w.towers.find((t: any) => t.id === id) as any;
  const capM = new THREE.MeshStandardNodeMaterial({ color: 0x6f7a55, roughness: 0.8 });
  const caps = Array.from({ length: 60 }, () => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 3, 8), capM); scene.add(m); return m; });
  if (E.PICK) { fx.routes.selected = towers[0].id; tr.setSelected(towers[0].id); }
  if (E.DRAG) {
    const a = towers[0], b = E.DRAG === 'ok' ? towers[1] : { x: a.x + 14, y: a.y - 4, z: a.z + 12, recipe: null };
    if (E.DRAG === 'ok') a.link = -1;
    fx.routes.preview = {
      lines: [{ x0: a.x, y0: a.y + 5, z0: a.z, x1: b.x, y1: b.y + PRISM_LENS_Y, z1: b.z, ok: E.DRAG === 'ok', from: EL, to: b.recipe?.element }],
      rings: towers.slice(1).map((t) => ({ x: t.x, y: t.y + PRISM_LENS_Y, z: t.z, hot: E.DRAG === 'ok' && t === b })),
    };
  }
  let simT = 0;
  const advance = (to: number) => {
    const dt = 1 / 60;
    while (simT < to) {
      w.tick(dt); simT += dt;
      const out = w.drain();
      tr.sync(w.towers, dt, simT);
      fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: [], dt, time: simT, alive: w.aliveCount, towers: w.towers });
    }
    if (E.DEBUG) console.log('routes', (fx.routes as any).n, 'rays', JSON.stringify((fx.routes as any).rays.slice(-3)), 'refractions', w.stats.refractions, 'gain', (fx as any).gainS);
    let c = 0;
    for (let i = 0; i < w.eCount && c < caps.length; i++) if (w.eAlive[i]) { caps[c].visible = true; caps[c++].position.set(w.eX[i], w.eY[i] + 0.8, w.eZ[i]); }
    for (; c < caps.length; c++) caps[c].visible = false;
  };
  return { scene, camera, frames: (E.TIMES ?? '3').split(',').map(Number).map((t) => ({ t, before: () => advance(t) })) };
};
