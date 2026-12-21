// Grey-box clip of one Corpse Strata dam filling and bursting (src/sim/strata.ts): real sim, no art.
//   FROM=20 TO=34 STEP=0.25 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/strata.mts strip.png 640 360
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

  // pile height at a point: the sim's own height for the nearest metre of road, falling away to the road's edge
  const samples: { x: number; z: number; s: number }[] = [];
  for (let q = 0; q < p.length; q += 1) { const o = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, q, o); samples.push({ x: o.x, z: o.z, s: q }); }
  const near = (x: number, z: number) => { let b = samples[0], bd = 1e9; for (const o of samples) { const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < bd) { bd = d; b = o; } } return { s: b.s, u: Math.sqrt(bd) }; };
  let bulge = 0, bulgeAt = 0;
  const hAt = (s: number, u: number) => {
    if (u > 5.2) return 0;
    const k = s / 2 - 0.5, i = Math.floor(k), f = k - i, h = w.strata.height(path, i) * (1 - f) + w.strata.height(path, i + 1) * f;
    const d = Math.abs(s - bulgeAt);
    return Math.max(0, h * (1 + (d < 5 ? bulge * (1 - d / 5) : 0)) * (1 - (u / 5.2) ** 3));
  };
  const lift = (x: number, z: number) => { const o = near(x, z); return hAt(o.s, o.u); };

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x30333a);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4038, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-18, 22, 9); scene.add(sun);
  const G = new THREE.PlaneGeometry(76, 76, 152, 152); G.rotateX(-Math.PI / 2);
  const pos = G.attributes.position, base = new Float32Array(pos.count), pu = new Float32Array(pos.count), ps = new Float32Array(pos.count), col = new Float32Array(pos.count * 3);
  const { roadAt } = await import('../../../src/sim/map.ts');
  for (let i = 0; i < pos.count; i++) { base[i] = heightAt(map, pos.getX(i) + c.x, pos.getZ(i) + c.z); const o = near(pos.getX(i) + c.x, pos.getZ(i) + c.z); pu[i] = o.u; ps[i] = o.s; }
  G.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(G, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })); ground.position.set(c.x, 0, c.z); scene.add(ground);
  for (const t of w.towers) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 5, 8), new THREE.MeshStandardNodeMaterial({ color: 0x9aa0ac, roughness: 0.8 })); m.position.set(t.x, t.y + 2.5, t.z); scene.add(m); }
  const cap = (kind: 'goblin' | 'orc', colour: number) => { const d = ENEMY_TYPES[ENEMY_INDEX[kind]], m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(d.radius * 0.75, d.height * 0.6, 2, 6), new THREE.MeshStandardNodeMaterial({ color: colour, roughness: 0.8 }), 1500); m.frustumCulled = false; scene.add(m); return { m, d, type: ENEMY_INDEX[kind] }; };
  const caps = [cap('goblin', 0xc9d08a), cap('orc', 0xd9a066)];
  const chunk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.35, 0.5), new THREE.MeshStandardNodeMaterial({ color: 0xe9dcc0, roughness: 0.9 }), 400); chunk.frustumCulled = false; scene.add(chunk);
  const chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; t: number }[] = [];
  // fill ring over the holding pile: how much of its time is gone
  const ring = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicNodeMaterial({ color: 0xffd23f }), 40); ring.frustumCulled = false; scene.add(ring);
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 500);
  let simT = 0, focus = { x: c.x, z: c.z };
  let hold: { s: number; f: number; h: number } | null = null;
  let bursts = 0; const seen = new Set<number>();
  const step = (to: number) => {
    while (simT < to) {
      w.tick(1 / 30); simT += 1 / 30;
      w.drain();
      const D = w.strata.dams.filter((d) => d.held > 5).sort((a, b) => b.held - a.held)[0];
      if (w.strata.bursts > bursts && hold) { // the crest goes: chunks of it fly ahead of the flood
        const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, hold.s, q);
        const gy = heightAt(map, q.x, q.z);
        for (let k = 0; k < 130; k++) { const r = (a: number) => { const v = Math.sin((k + 1) * a * 12.9898) * 43758.5453; return v - Math.floor(v); }, u = (r(31) - 0.5) * 8, v = 6 + r(53) * 11; chunks.push({ x: q.x - q.tz * u, y: gy + 0.5 + r(17) * hold.h, z: q.z + q.tx * u, vx: q.tx * v - q.tz * u * 0.5, vy: 4 + r(71) * 8, vz: q.tz * v + q.tx * u * 0.5, r: r(13) * 6, t: 0 }); }
      }
      hold = D ? { s: D.s, f: D.t / D.hold, h: D.h } : null;
      bulge = hold ? 0.25 * hold.f : bulge * 0.8; if (hold) bulgeAt = hold.s;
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
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + c.x, z = pos.getZ(i) + c.z, h = hAt(ps[i], pu[i]), r = roadAt(map, x, z);
      pos.setY(i, base[i] + h);
      const g = r > 0.3 ? 0.3 : 0.16, k = Math.min(1, h / 0.9), n = 0.85 + 0.3 * (((i * 7919) % 13) / 13); // the dead: bone-red, apart from every ground colour
      col[i * 3] = g * (1 - k) + 0.42 * k * n; col[i * 3 + 1] = g * 0.92 * (1 - k) + 0.13 * k * n; col[i * 3 + 2] = g * 0.8 * (1 - k) + 0.1 * k * n;
    }
    pos.needsUpdate = true; G.attributes.color.needsUpdate = true; G.computeVertexNormals();
    for (const q of caps) {
      let n = 0;
      for (let i = 0; i < w.eCount && n < 1500; i++) if (w.eAlive[i] && w.eType[i] === q.type) {
        Q.setFromAxisAngle(ax, w.eAir[i] ? w.eSpin[i] : w.eStun[i] > 0 ? 1.4 : 0);
        M.compose(V.set(w.eX[i], w.eY[i] + (w.eAir[i] ? 0 : lift(w.eX[i], w.eZ[i])) + q.d.height * 0.5, w.eZ[i]), Q, one); q.m.setMatrixAt(n++, M);
      }
      q.m.count = n; q.m.instanceMatrix.needsUpdate = true;
    }
    let b = 0; for (const o of chunks) { if (o.t > 3 || b >= 400) continue; Q.setFromAxisAngle(ax, o.r + o.t * 9 * (o.t < 1.2 ? 1 : 0)); M.compose(V.set(o.x, o.y, o.z), Q, one); chunk.setMatrixAt(b++, M); }
    chunk.count = b; chunk.instanceMatrix.needsUpdate = true;
    let k = 0;
    if (hold) { const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, hold.s, q); const y = heightAt(map, q.x, q.z) + hold.h * 1.25 + 2.6; for (; k < Math.round(40 * hold.f); k++) { const a = (k / 40) * Math.PI * 2; M.makeTranslation(q.x + Math.sin(a) * 2.6, y, q.z + Math.cos(a) * 2.6); ring.setMatrixAt(k, M); } }
    ring.count = k; ring.instanceMatrix.needsUpdate = true;
  };
  const from = Number(E.FROM ?? 20), to = Number(E.TO ?? 34), st = Number(E.STEP ?? 0.25), frames = [];
  for (let t = from; t <= to + 1e-6; t += st) frames.push({ t, before: () => { step(t); draw(); } });
  return { scene, camera, frames };
};
