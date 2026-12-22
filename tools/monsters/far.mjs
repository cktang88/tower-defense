// The far-crowd mesh (LOD2): the crowd mesh cut to about a third of its triangles, for foes too small on screen to show
// more. build.mjs adds it to every .glb it writes; run this file to add or refresh it in existing ones:
//   node tools/monsters/far.mjs [kind...]
// Gear-kit parts are cut on their own (their vertices collapse when the kit is off, so they must never share a triangle
// with the body), every vertex keeps its paint, and the shader follows its strongest joint only.
import { MeshoptSimplifier } from 'meshoptimizer';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readGlb, writeGlb } from '../horde/glb.mjs';

const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
/** share of the crowd mesh's triangles that are kept, and the fewest a kind is cut to */
export const FAR = { share: 0.34, least: 150 };

/** needs `await MeshoptSimplifier.ready` first */
export function farMesh(name, attributes, indices) {
  const pos = Float32Array.from(attributes.POSITION.array), nv = pos.length / 3, col = attributes.COLOR_0.array, nrm = attributes.NORMAL.array;
  const cn = N[attributes.COLOR_0.type], kit = attributes._VARIANT.array, kn = N[attributes._VARIANT.type];
  const attr = new Float32Array(nv * 6);
  for (let v = 0; v < nv; v++) for (let c = 0; c < 3; c++) { attr[v * 6 + c] = nrm[v * 3 + c]; attr[v * 6 + 3 + c] = col[v * cn + c] / 255; }
  const groups = new Map();
  for (let t = 0; t < indices.length; t += 3) { const k = kit[indices[t] * kn]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(indices[t], indices[t + 1], indices[t + 2]); }
  const total = indices.length / 3, target = Math.max(FAR.least, total * FAR.share), out = [];
  for (const ix of groups.values()) {
    const src = Uint32Array.from(ix), want = Math.min(ix.length / 3, Math.max(6, Math.round((target * src.length) / indices.length))) * 3;
    let r = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attr, 6, [0.05, 0.05, 0.05, 0.25, 0.25, 0.25], null, want, 1.0, [])[0];
    if (r.length > want * 1.25) r = MeshoptSimplifier.simplifySloppy(src, pos, 3, null, want, 1.0)[0]; // many small closed pieces: merge them
    for (const i of r) out.push(i);
  }
  const map = new Int32Array(nv).fill(-1); let n = 0;
  for (const i of out) if (map[i] < 0) map[i] = n++;
  const pick = (a, c) => { const o = new a.constructor(n * c); for (let i = 0; i < nv; i++) if (map[i] >= 0) for (let k = 0; k < c; k++) o[map[i] * c + k] = a[i * c + k]; return o; };
  const attrs = Object.fromEntries(Object.entries(attributes).map(([k, a]) => [k, { ...a, array: pick(a.array, N[a.type]) }]));
  // strongest joint first: the far shader reads only that one
  const J = attrs.JOINTS_0.array, W = attrs.WEIGHTS_0.array;
  for (let v = 0; v < n; v++) { let b = 0; for (let k = 1; k < 4; k++) if (W[v * 4 + k] > W[v * 4 + b]) b = k; if (b) { const j = J[v * 4], w = W[v * 4]; J[v * 4] = J[v * 4 + b]; W[v * 4] = W[v * 4 + b]; J[v * 4 + b] = j; W[v * 4 + b] = w; } }
  return { name, attributes: attrs, indices: Uint16Array.from(out, (i) => map[i]) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.resolve(import.meta.dirname, '../../public/assets/models/horde');
  const kinds = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
  const TY = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  await MeshoptSimplifier.ready;
  for (const kind of kinds) {
    const file = path.join(dir, `${kind}.glb`), g = readGlb(file), J = g.json;
    const raw = (i) => { const a = J.accessors[i], n = N[a.type], b = g.bufs[0], bv = J.bufferViews[a.bufferView], T = TY[a.componentType], o = b.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      if (bv.byteStride && bv.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error(`${kind}: interleaved`);
      return { array: new T(b.buffer.slice(o, o + a.count * n * T.BYTES_PER_ELEMENT)), type: a.type, ...(a.normalized ? { normalized: true } : {}) }; };
    const meshes = J.meshes.slice(0, 2).map((m) => ({ name: m.name, attributes: Object.fromEntries(Object.entries(m.primitives[0].attributes).map(([k, i]) => [k, raw(i)])), indices: raw(m.primitives[0].indices).array }));
    const far = farMesh(`${kind}_lod2`, meshes[1].attributes, meshes[1].indices), was = fs.statSync(file).size;
    writeGlb(file, [...meshes, far], J.extras);
    console.log(`${kind.padEnd(11)} crowd ${meshes[1].indices.length / 3} -> far ${far.indices.length / 3} tris, ${far.attributes.POSITION.array.length / 3} verts, file ${(was / 1024).toFixed(0)} -> ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
}
