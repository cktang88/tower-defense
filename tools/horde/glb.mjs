// Minimal glTF 2.0 binary reader/writer for the horde model bake (no dependencies).
import fs from 'node:fs';

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function readGlb(file) {
  const b = fs.readFileSync(file);
  if (file.endsWith('.gltf')) {
    const json = JSON.parse(b.toString('utf8'));
    const bufs = json.buffers.map((bf) => bf.uri.startsWith('data:')
      ? Buffer.from(bf.uri.split(',')[1], 'base64')
      : fs.readFileSync(new URL(bf.uri, 'file://' + file).pathname));
    return { json, bufs };
  }
  if (b.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${file}: not a glb`);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const off = 20 + jl;
  const bl = b.readUInt32LE(off);
  return { json, bufs: [b.subarray(off + 8, off + 8 + bl)] };
}

export function viewBytes(g, bvi) {
  const bv = g.json.bufferViews[bvi];
  const buf = g.bufs[bv.buffer ?? 0];
  return buf.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
}

/** Accessor as a plain Float32Array (normalized ints scaled) of count × components. */
export function readAccessor(g, ai, asFloat = true) {
  const a = g.json.accessors[ai];
  const n = NC[a.type], T = CT[a.componentType];
  const bv = g.json.bufferViews[a.bufferView];
  const buf = g.bufs[bv.buffer ?? 0];
  const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const es = T.BYTES_PER_ELEMENT;
  const stride = bv.byteStride ?? n * es;
  const out = asFloat ? new Float32Array(a.count * n) : new Uint32Array(a.count * n);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const get = {
    5120: (o) => dv.getInt8(o), 5121: (o) => dv.getUint8(o), 5122: (o) => dv.getInt16(o, true), 5123: (o) => dv.getUint16(o, true),
    5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true),
  }[a.componentType];
  const k = a.normalized && asFloat ? 1 / NORM[a.componentType] : 1;
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = get(base + i * stride + c * es) * k;
  return out;
}

/** Accessor as it is stored, ready for writeGlb() again; what writeGlb() packs small (normals, texture places) comes back as floats. */
export function rawAccessor(g, ai) {
  const a = g.json.accessors[ai], bv = g.json.bufferViews[a.bufferView], T = CT[a.componentType], n = NC[a.type], b = g.bufs[bv.buffer ?? 0];
  if (bv.byteStride || T === Int8Array || (T === Uint16Array && a.normalized)) return { array: readAccessor(g, ai), type: a.type };
  const o = b.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return { array: new T(b.buffer.slice(o, o + a.count * n * T.BYTES_PER_ELEMENT)), type: a.type, ...(a.normalized ? { normalized: true } : {}) };
}

// ---- column-major mat4 helpers (glTF convention)
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul4(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export function trs(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
export function inv4(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ];
}
export const xfPoint = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
export const xfDir = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];

/** World matrices of every node in the default scene (rest pose). */
export function worldMatrices(g) {
  const W = new Array(g.json.nodes.length);
  const parent = new Array(g.json.nodes.length).fill(-1);
  g.json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => { parent[c] = i; }));
  const visit = (i, pm) => { W[i] = mul4(pm, trs(g.json.nodes[i])); for (const c of g.json.nodes[i].children ?? []) visit(c, W[i]); };
  const sc = g.json.scenes[g.json.scene ?? 0];
  for (const r of sc.nodes) visit(r, I4());
  return { W, parent };
}

/**
 * Write a glb. meshes: [{ name, attributes: { NAME: { array, type:'VEC3', componentType } }, indices }].
 * Attributes become one mesh per entry with one primitive (no skin node: the horde binds joints itself).
 */
export function writeGlb(file, meshes, extras = {}, picture = null) {
  const json = { asset: { version: '2.0', generator: 'cataclysm-foundry tools/horde/bake-models.mjs' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], extras };
  const chunks = [];
  let len = 0;
  const pushView = (arr, target) => {
    const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (len % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); len += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes); len += bytes.length;
    return json.bufferViews.length - 1;
  };
  const CTN = new Map([[Float32Array, 5126], [Uint8Array, 5121], [Uint16Array, 5123], [Uint32Array, 5125]]);
  meshes.forEach((m) => {
    const attrs = {};
    for (const [k, a] of Object.entries(m.attributes)) {
      const n = NC[a.type], floats = a.array instanceof Float32Array;
      if (floats && k === 'NORMAL') { // 4 bytes instead of 12: a third of a degree is plenty
        const q = new Int8Array((a.array.length / 3) * 4); for (let i = 0; i < a.array.length; i++) q[Math.floor(i / 3) * 4 + (i % 3)] = Math.round(Math.max(-1, Math.min(1, a.array[i])) * 127);
        json.bufferViews[pushView(q, 34962)].byteStride = 4; json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5120, count: a.array.length / 3, type: 'VEC3', normalized: true }); attrs[k] = json.accessors.length - 1; continue;
      }
      if (floats && k === 'TEXCOORD_0') { json.accessors.push({ bufferView: pushView(Uint16Array.from(a.array, (v) => Math.round(v * 65535)), 34962), componentType: 5123, count: a.array.length / 2, type: 'VEC2', normalized: true }); attrs[k] = json.accessors.length - 1; continue; }
      const acc = { bufferView: pushView(a.array, 34962), componentType: CTN.get(a.array.constructor), count: a.array.length / n, type: a.type };
      if (a.normalized) acc.normalized = true;
      if (k === 'POSITION') {
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < a.array.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], a.array[i + c]); mx[c] = Math.max(mx[c], a.array[i + c]); }
        acc.min = mn; acc.max = mx;
      }
      json.accessors.push(acc); attrs[k] = json.accessors.length - 1;
    }
    json.accessors.push({ bufferView: pushView(m.indices, 34963), componentType: CTN.get(m.indices.constructor), count: m.indices.length, type: 'SCALAR' });
    json.meshes.push({ name: m.name, primitives: [{ attributes: attrs, indices: json.accessors.length - 1, mode: 4 }] });
    json.nodes.push({ name: m.name, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  });
  if (picture) json.images = [{ bufferView: pushView(picture), mimeType: 'image/webp' }]; // one picture for all meshes
  const pad = (4 - (len % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); len += pad; }
  json.buffers.push({ byteLength: len });
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  const jp = (4 - (js.length % 4)) % 4; if (jp) js = Buffer.concat([js, Buffer.alloc(jp, 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF', 0, 'ascii'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + len, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8); bh.writeUInt32LE(len, 0); bh.writeUInt8(0x42, 4); bh.writeUInt8(0x49, 5); bh.writeUInt8(0x4e, 6); bh.writeUInt8(0x00, 7);
  fs.writeFileSync(file, Buffer.concat([head, jh, js, bh, ...chunks]));
}
