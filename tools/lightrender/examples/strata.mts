// Grey-box clip of one Corpse Strata dam filling and bursting (src/sim/strata.ts): real sim, no art.
//   FROM=20 TO=34 STEP=0.25 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/strata.mts strip.png 640 360
// BLOW=1 sets the torch to the first hill that holds 40, at 80% of its time, instead of letting it burst.
// Prints when each dam starts holding and bursts. SCAN=1 only runs the sim and prints that log.
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { generateMap, heightAt, pathPoint, canBuild } = await import('../../../src/sim/map.ts');
  const { World } = await import('../../../src/sim/world.ts');
  const { ENEMY_INDEX, ENEMY_TYPES } = await import('../../../src/sim/enemies.ts');
  const E = process.env, seed = Number(E.SEED ?? 2), at = Number(E.AT ?? 0.55), wave = 20, n = Number(E.N ?? 1300);
  const map = generateMap(seed), w = new World(map, seed), path = Math.min(1, map.paths.length - 1), p = map.paths[path], c = { x: 0, z: 0, tx: 0, tz: 0 };
  w.strata.on = true; w.heroEnabled = false; w.lives = w.maxLives = 1e9; w.waveNo = wave;
  pathPoint(p, p.length * at, c);
  const R = (delivery: any, element: any, mods: any[]) => ({ delivery, element, mods, when: 'none', what: 'nova' }) as any;
  const kit = [R('cannon', 'arcane', ['explosive']), R('bolt', 'lightning', ['chain']), R('nova', 'arcane', []), R('cannon', 'arcane', ['split']), R('bolt', 'arcane', ['pierce']), R('arc', 'lightning', ['multishot'])];
  const spots: { x: number; z: number; d: number }[] = [];
  for (let x = -26; x <= 26; x += 2) for (let z = -26; z <= 26; z += 2) if (canBuild(map, c.x + x, c.z + z)) spots.push({ x: c.x + x, z: c.z + z, d: Math.hypot(x, z) });
  spots.sort((a, b) => a.d - b.d);
  const got: typeof spots = [];
  for (const q of spots) if (got.length < 6 && got.every((g) => Math.hypot(g.x - q.x, g.z - q.z) >= 4)) got.push(q);
  got.forEach((q, i) => { const t = w.placeTower(kit[i], q.x, q.z); t.level = 8; w.recompile(t); });
  // PRE waves march and die first, so the clip opens on ground that has a history
  for (let k = Number(E.PRE ?? 1); k >= 0; k--) {
    w.beginWave(seed + k, wave);
    const t0 = w.spawnClock, orders = Array.from({ length: n }, (_, i) => ({ type: i % 5 < 3 ? ENEMY_INDEX.goblin : ENEMY_INDEX.orc, path, affix: 0, at: t0 + 1 + (i / n) * 62, hpMul: Number(E.HP ?? 10) }));
    w.strata.beginWave(wave, orders);
    w.spawnQueue = orders.reverse();
    if (k) while (w.waveActive()) { w.tick(1 / 30); w.drain(); }
  }
  w.strata.bursts = w.strata.surged = w.strata.biggest = 0;

  const { StrataGreybox } = await import('../../../src/render/strata/greybox.ts');
  const box = new StrataGreybox(w); for (let i = 0; i < 30; i++) box.update(1 / 30);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x30333a);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4038, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-18, 22, 9); scene.add(sun);
  const G = new THREE.PlaneGeometry(76, 76, 152, 152); G.rotateX(-Math.PI / 2);
  const pos = G.attributes.position, col = new Float32Array(pos.count * 3);
  const { roadAt } = await import('../../../src/sim/map.ts');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + c.x, z = pos.getZ(i) + c.z, g = roadAt(map, x, z) > 0.3 ? 0.3 : 0.16;
    pos.setY(i, heightAt(map, x, z)); col[i * 3] = g; col[i * 3 + 1] = g * 0.92; col[i * 3 + 2] = g * 0.8;
  }
  G.computeVertexNormals();
  G.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(G, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })); ground.position.set(c.x, 0, c.z); scene.add(ground); scene.add(box.mesh);
  for (const t of w.towers) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 5, 8), new THREE.MeshStandardNodeMaterial({ color: 0x9aa0ac, roughness: 0.8 })); m.position.set(t.x, t.y + 2.5, t.z); scene.add(m); }
  const cap = (kind: 'goblin' | 'orc', colour: number) => { const d = ENEMY_TYPES[ENEMY_INDEX[kind]], m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(d.radius * 0.75, d.height * 0.6, 2, 6), new THREE.MeshStandardNodeMaterial({ color: colour, roughness: 0.8 }), 4000); m.frustumCulled = false; scene.add(m); return { m, d, type: ENEMY_INDEX[kind] }; };
  const caps = [cap('goblin', 0xc9d08a), cap('orc', 0xd9a066)];
  const chunk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.35, 0.5), new THREE.MeshStandardNodeMaterial({ color: 0xe9dcc0, roughness: 0.9 }), 400); chunk.frustumCulled = false; scene.add(chunk);
  const chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; t: number }[] = [];
  const flash = new THREE.PointLight(0xffa050, 0, 40, 1.4); scene.add(flash);
  let lit = 0;
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 500);
  let simT = 0, focus = { x: c.x, z: c.z };
  let hold: { s: number; f: number; h: number; n: number } | null = null;
  let bursts = 0; const seen = new Set<number>();
  const step = (to: number) => {
    while (simT < to) {
      w.tick(1 / 30); simT += 1 / 30;
      w.drain();
      const D = w.strata.dams.filter((d) => d.held > 5).sort((a, b) => b.held - a.held)[0];
      const r = (k: number, q: number) => { const v = Math.sin((k + 1) * q * 12.9898) * 43758.5453; return v - Math.floor(v); };
      const crestAt = (at: number) => { const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, at, q); return { ...q, y: heightAt(map, q.x, q.z) }; };
      if (w.strata.bursts > bursts && hold) { // the hill goes: bodies ride the slide down the road, more of them the bigger the crowd behind it
        const q = crestAt(hold.s), n = Math.min(260, 70 + hold.n);
        for (let k = 0; k < n; k++) { const u = (r(k, 31) - 0.5) * 8, v = 5 + r(k, 53) * 12; chunks.push({ x: q.x - q.tz * u + q.tx * r(k, 7) * 4, y: q.y + 0.5 + r(k, 17) * hold.h, z: q.z + q.tx * u + q.tz * r(k, 7) * 4, vx: q.tx * v - q.tz * u * 0.4, vy: 1.5 + r(k, 71) * 7, vz: q.tz * v + q.tx * u * 0.4, r: r(k, 13) * 6, t: 0 }); }
      }
      if (E.BLOW && !w.strata.blown && D && D.held >= 40 && D.t > D.hold * 0.8) {
        const h = w.strata.hills(path).find((o) => o.k0 <= D.k && o.k1 >= D.k)!, q = crestAt(h.s), a0 = w.aliveCount;
        w.strata.blow(h); lit = 1; flash.position.set(q.x, q.y + 5, q.z);
        console.log(`${simT.toFixed(1)}s BLOWN: ${w.strata.blownHits} hit, ${a0 - w.aliveCount} dead at once, ${D.held} were held`);
        for (let k = 0; k < 320; k++) { const a = r(k, 31) * 6.283, v = 3 + r(k, 53) * 13; chunks.push({ x: q.x + Math.sin(a) * 2, y: q.y + 0.5 + r(k, 17) * h.h, z: q.z + Math.cos(a) * 2, vx: Math.sin(a) * v * 0.7 - q.tx * 5, vy: 6 + r(k, 71) * 12, vz: Math.cos(a) * v * 0.7 - q.tz * 5, r: r(k, 13) * 6, t: 0 }); }
      }
      box.update(1 / 30); lit *= 0.86;
      hold = D && w.strata.dams.includes(D) ? { s: D.s, f: D.t / D.hold, h: D.h, n: D.held } : null;
      for (const o of chunks) { o.t += 1 / 30; const g = heightAt(map, o.x, o.z) + 0.15; if (o.y > g || o.vy > 0) { o.vy -= 20 / 30; o.x += o.vx / 30; o.y += o.vy / 30; o.z += o.vz / 30; } else o.y = g; }
      for (const d of w.strata.dams) if (d.held >= 10 && !seen.has(d.id)) { seen.add(d.id); const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, d.s, q); console.log(`${simT.toFixed(1)}s dam at ${d.s.toFixed(0)} m (${q.x.toFixed(0)}, ${q.z.toFixed(0)}) ${d.h.toFixed(1)} m high, holds ${d.hold.toFixed(1)}s`); }
      if (w.strata.bursts > bursts) { bursts = w.strata.bursts; console.log(`${simT.toFixed(1)}s BURST, ${w.strata.surged} thrown so far, biggest ${w.strata.biggest}, alive ${w.aliveCount}`); }
    }
  };
  if (E.SCAN) { step(110); console.log(`leaked ${w.stats.leaked}, kills ${w.stats.kills}`); process.exit(0); }
  if (E.LOOK) { const [x, z] = E.LOOK.split(',').map(Number); focus = { x, z }; }
  const D = Number(E.DIST ?? 40), yaw = Number(E.YAW ?? 0.6), gy = heightAt(map, focus.x, focus.z);
  camera.position.set(focus.x + Math.sin(yaw) * D * 0.62, gy + D * 0.72, focus.z + Math.cos(yaw) * D * 0.62); camera.lookAt(focus.x, gy + 1, focus.z);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0), one = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  const draw = () => {
    for (const q of caps) {
      let n = 0;
      for (let i = 0; i < w.eCount && n < 4000; i++) if (w.eAlive[i] && w.eType[i] === q.type) {
        Q.setFromAxisAngle(ax, w.eAir[i] ? w.eSpin[i] : w.eStun[i] > 0 ? 1.4 : 0);
        M.compose(V.set(w.eX[i], w.eY[i] + q.d.height * 0.5, w.eZ[i]), Q, one); q.m.setMatrixAt(n++, M);
      }
      q.m.count = n; q.m.instanceMatrix.needsUpdate = true;
    }
    let b = 0; for (const o of chunks) { if (o.t > 3 || b >= 400) continue; Q.setFromAxisAngle(ax, o.r + o.t * 9 * (o.t < 1.2 ? 1 : 0)); M.compose(V.set(o.x, o.y, o.z), Q, one); chunk.setMatrixAt(b++, M); }
    chunk.count = b; chunk.instanceMatrix.needsUpdate = true;
    flash.intensity = lit * 900;
  };
  const from = Number(E.FROM ?? 20), to = Number(E.TO ?? 34), st = Number(E.STEP ?? 0.25), frames = [];
  for (let t = from; t <= to + 1e-6; t += st) frames.push({ t, before: () => { step(t); draw(); } });
  return { scene, camera, frames };
};
