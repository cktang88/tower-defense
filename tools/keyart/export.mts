// Hands the game's own models to Blender for the big paintings (title, campaign map, victory, defeat; see README.md here).
//   node --import tsx tools/keyart/export.mts <out-dir>
// Writes one <name>.bin + an entry in models.json each: posed close-up monsters, towers, buildings, trees.
import { installGlobals } from '../lightrender/env.mts';
import fs from 'node:fs';
import path from 'node:path';

installGlobals();
const ROOT = path.resolve(import.meta.dirname, '../..'), out = process.argv[2];
if (!out) { console.error('usage: export.mts <out-dir>'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const THREE = await import('three/webgpu');
const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
await useNodeAssets(THREE);
type Geo = InstanceType<typeof THREE.BufferGeometry>;
const index: Record<string, unknown> = {};

/** float32 blocks one after the other: position 3, normal 3, then what `extra` names; uint32 indices last */
function write(name: string, n: number, blocks: Record<string, [Float32Array, number]>, idx: Uint32Array, meta: object = {}) {
  const parts: Buffer[] = [], layout: Record<string, [number, number]> = {}; let off = 0;
  for (const [k, [a, size]] of Object.entries(blocks)) { layout[k] = [off, size]; parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); off += a.byteLength; }
  layout.index = [off, idx.length]; parts.push(Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength));
  fs.writeFileSync(path.join(out, `${name}.bin`), Buffer.concat(parts)); index[name] = { n, layout, ...meta };
}
const floats = (g: Geo, k: string, size: number): Float32Array | null => {
  const a = g.getAttribute(k); if (!a) return null;
  const o = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) o[i * size + c] = c < a.itemSize ? a.getComponent(i, c) : 1;
  return o;
};
const indices = (g: Geo) => g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: g.getAttribute('position').count }, (_, i) => i);

// ---- monsters: the inspector's model, bent into a pose of the baked animation
const { parseHordeGlb } = await import('../../src/render/horde/skinned.ts');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/anim/manifest.json'), 'utf8'));
const half = THREE.DataUtils.fromHalfFloat;
/** kind → clip and share of the clip, as many poses as the crowd needs to not look copied */
const POSES: Record<string, [string, number][]> = {
  boss: [['idle', 0.1], ['walk', 0.1], ['walk', 0.35], ['walk', 0.6], ['attack', 0.2], ['attack', 0.35], ['attack', 0.5], ['death', 1]],
  orc: [['walk', 0], ['walk', 0.25], ['walk', 0.5], ['walk', 0.75], ['run', 0.1], ['run', 0.6], ['attack', 0.3], ['attack', 0.5], ['death', 1], ['attack', 0.1], ['attack', 0.2], ['attack', 0.4], ['death', 0.12], ['death', 0.25], ['death', 0.4], ['run', 0.35], ['run', 0.85], ['hit', 0.3], ['hit', 0.6], ['stun', 0.2], ['stun', 0.6], ['air', 0.2], ['air', 0.7], ['attack', 0.65], ['attack', 0.8]],
  goblin: [['walk', 0], ['walk', 0.3], ['run', 0], ['run', 0.3], ['run', 0.6], ['attack', 0.4], ['death', 1], ['attack', 0.2], ['death', 0.15], ['death', 0.35], ['attack', 0.6], ['hit', 0.4], ['stun', 0.4], ['air', 0.2], ['air', 0.7]],
  skeleton: [['walk', 0], ['walk', 0.3], ['walk', 0.6], ['run', 0.2], ['attack', 0.4], ['death', 1]],
  ogre: [['walk', 0.05], ['walk', 0.35], ['walk', 0.7], ['attack', 0.3], ['attack', 0.15], ['attack', 0.45]],
  juggernaut: [['walk', 0.1], ['walk', 0.5], ['attack', 0.35]],
  imp: [['walk', 0.1], ['walk', 0.6]], shaman: [['walk', 0.2], ['idle', 0.4]], wraith: [['walk', 0.1], ['walk', 0.6]],
};
for (const [kind, poses] of Object.entries(POSES)) {
  const buf = fs.readFileSync(path.join(ROOT, `public/assets/models/horde/hero/${kind}.glb`));
  const g = parseHordeGlb(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, kind).lods[0].geom, ta = manifest.types[kind];
  const raw = fs.readFileSync(path.join(ROOT, 'public/assets/anim', ta.bin)), tex = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const P = floats(g, 'position', 3)!, N = floats(g, 'normal', 3)!, U = floats(g, 'uv', 2)!, V = floats(g, 'variant', 1), J = floats(g, 'skinIndex', 4)!, W = floats(g, 'skinWeight', 4)!, idx = indices(g), n = P.length / 3;
  poses.forEach(([clip, at], k) => {
    const c = ta.clips[clip], row = c.start + Math.round(at * (c.frames - 1)), p = new Float32Array(n * 3), q = new Float32Array(n * 3), m = new Float64Array(12);
    for (let i = 0; i < n; i++) {
      m.fill(0);
      for (let w = 0; w < 4; w++) { const wt = W[i * 4 + w]; if (wt > 0) for (let e = 0; e < 12; e++) m[e] += wt * half(tex[(row * ta.width + J[i * 4 + w] * 3) * 4 + e]); }
      for (let r = 0; r < 3; r++) {
        p[i * 3 + r] = m[r * 4] * P[i * 3] + m[r * 4 + 1] * P[i * 3 + 1] + m[r * 4 + 2] * P[i * 3 + 2] + m[r * 4 + 3];
        q[i * 3 + r] = m[r * 4] * N[i * 3] + m[r * 4 + 1] * N[i * 3 + 1] + m[r * 4 + 2] * N[i * 3 + 2];
      }
    }
    write(`${kind}-${k}`, n, { position: [p, 3], normal: [q, 3], uv: [U, 2], ...(V ? { variant: [V, 1] } : {}) } as never, idx, { height: ta.modelHeight, tall: ta.renderHeight, clip, at });
  });
}

// ---- everything made of the structure kit: colour, roughness/metal/glow, glow colour per vertex
function merged(name: string, root: InstanceType<typeof THREE.Object3D>) {
  root.updateMatrixWorld(true);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], mat: number[] = [], ecol: number[] = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  root.traverse((o) => {
    const m = o as InstanceType<typeof THREE.Mesh>; if (!m.isMesh || !m.visible) return;
    const g = m.geometry, p = g.getAttribute('position'), c = floats(g, 'color', 3), a = floats(g, 'mat', 4), e = floats(g, 'ecol', 4), glow = floats(g, 'aEmissive', 3), kinds = floats(g, 'aKind', 1); if (!p || !c) return;
    nm.getNormalMatrix(m.matrixWorld);
    for (const i of indices(g)) {
      v.fromBufferAttribute(p as never, i).applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.getAttribute('normal') as never, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
      col.push(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); 
      const k = kinds ? kinds[i] : 0, G = glow ? Math.max(glow[i * 3], glow[i * 3 + 1], glow[i * 3 + 2]) : 0; // a landmark says what it is made of (carved.ts): 2 steel, 3 bronze
      mat.push(...(a ? [a[i * 4], a[i * 4 + 1], a[i * 4 + 2]] : k === 2 || k === 3 ? [0.45, 0.85, 0] : [0.85, 0, G > 0 ? 1 : 0]));
      ecol.push(...(e ? [e[i * 4], e[i * 4 + 1], e[i * 4 + 2]] : G > 0 ? [glow![i * 3] / G, glow![i * 3 + 1] / G, glow![i * 3 + 2] / G] : [0, 0, 0]));
    }
  });
  const f = (a: number[]) => new Float32Array(a), n = pos.length / 3;
  write(name, n, { position: [f(pos), 3], normal: [f(nor), 3], color: [f(col), 3], mat: [f(mat), 3], ecol: [f(ecol), 3] }, Uint32Array.from({ length: n }, (_, i) => i));
}
const { designTower } = await import('../../src/render/structures/design.ts');
const { instantiate, animateInst } = await import('../../src/render/structures/towers.ts');
const { ALL_DELIVERIES } = await import('../../src/sim/components.ts');
const EL: Record<string, string> = { beam: 'frost', arc: 'lightning', meteor: 'fire', nova: 'arcane', prism: 'arcane' };
for (const d of ALL_DELIVERIES) {
  const inst = instantiate(designTower({ delivery: d, element: EL[d] ?? 'fire', mods: [], when: 'none', what: 'nova' } as never, 4), undefined, false);
  inst.st.lv = 0.05; animateInst(inst, 1 / 30, 0.6, 0, 0.14, 0, true); merged(`tower-${d}`, inst.root);
}
const { GeoBuilder } = await import('../../src/render/structures/geo.ts');
const { kitAdd, KIT_IDS } = await import('../../src/render/structures/kit.ts');
for (const id of KIT_IDS) { const b = new GeoBuilder(5); b.aoBase = -999; if (!kitAdd(b, id, 0, 0, 0, 0, {})) continue; const o = new THREE.Object3D(); o.add(new THREE.Mesh(b.build())); merged(`kit-${id}`, o); }
// the big things each map is known by, as the game builds them: they face the viewer, their foot at 0
const { landmarksJob } = await import('../../src/render/environment/landmarks.ts');
const { BIOMES } = await import('../../src/render/environment/biomes.ts');
const { provideCarving } = await import('../../src/render/environment/carved.ts');
for (const n of ['king', 'sword', 'skull'] as const) { const b = fs.readFileSync(path.join(ROOT, `public/assets/models/env/landmark-${n}.bin`)); provideCarving(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
for (const kind of ['colossus', 'skeleton', 'mill', 'sword', 'tree', 'gatehouse']) {
  const job = landmarksJob({ seed: 7, layout: 0, landmarks: [{ kind, x: 0, z: 0, r: 0 }], walls: [] } as never, { hAt: () => 0 } as never, BIOMES.barrows);
  let r = job.next(); while (!r.done) r = job.next();
  await new Promise((ok) => setTimeout(ok, 0)); // the carved figure joins its landmark a moment later
  const o = new THREE.Object3D(); for (const q of r.value.objects) if (q.name !== 'landmark-leaves' && q.name !== 'landmark-far') o.add(q); merged(`lm-${kind}`, o);
}
fs.writeFileSync(path.join(out, 'models.json'), JSON.stringify(index));
console.log(Object.entries(index).map(([k, v]) => `${k}:${(v as { n: number }).n}`).join(' '));
process.exit(0);
