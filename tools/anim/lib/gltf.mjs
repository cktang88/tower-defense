// Minimal headless glTF/GLB reader: node graph, skins and sampled animations (no textures, no three loader).
import fs from 'node:fs';
import path from 'node:path';
import { Quaternion, Vector3, Matrix4 } from 'three';

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGltf(file) {
  const buf = fs.readFileSync(file);
  let json, bin = null;
  if (buf.readUInt32LE(0) === 0x46546c67) {
    let off = 12;
    while (off < buf.length) {
      const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
      const chunk = buf.subarray(off + 8, off + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')); else if (type === 0x004e4942) bin = chunk;
      off += 8 + len;
    }
  } else json = JSON.parse(buf.toString('utf8'));
  const buffers = (json.buffers || []).map((b, i) => {
    if (b.uri === undefined) return bin;
    if (b.uri.startsWith('data:')) return Buffer.from(b.uri.split(',')[1], 'base64');
    return fs.readFileSync(path.resolve(path.dirname(file), decodeURIComponent(b.uri)));
  });
  const accessor = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], B = buffers[bv.buffer];
    const C = COMP[a.componentType], n = NCOMP[a.type];
    const stride = bv.byteStride || n * C.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n);
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
    for (let k = 0; k < a.count; k++) {
      const src = new C(B.buffer.slice(B.byteOffset + base + k * stride, B.byteOffset + base + k * stride + n * C.BYTES_PER_ELEMENT));
      for (let c = 0; c < n; c++) {
        let v = src[c];
        if (a.normalized) v = C === Int8Array ? Math.max(v / 127, -1) : C === Uint8Array ? v / 255 : C === Int16Array ? Math.max(v / 32767, -1) : C === Uint16Array ? v / 65535 : v;
        out[k * n + c] = v;
      }
    }
    return { data: out, n, count: a.count, min: a.min, max: a.max };
  };
  const nodes = json.nodes.map((nd, i) => ({
    index: i, name: nd.name || `node${i}`, children: nd.children || [], parent: -1, mesh: nd.mesh, skin: nd.skin,
    t: new Vector3(...(nd.translation || [0, 0, 0])), r: new Quaternion(...(nd.rotation || [0, 0, 0, 1])), s: new Vector3(...(nd.scale || [1, 1, 1])),
    matrix: nd.matrix,
  }));
  for (const nd of nodes) {
    if (nd.matrix) { const m = new Matrix4().fromArray(nd.matrix); m.decompose(nd.t, nd.r, nd.s); }
    for (const c of nd.children) nodes[c].parent = nd.index;
  }
  const skins = (json.skins || []).map((s) => {
    const ibm = s.inverseBindMatrices !== undefined ? accessor(s.inverseBindMatrices).data : null;
    return { joints: s.joints, ibm: s.joints.map((_, j) => ibm ? new Matrix4().fromArray(ibm, j * 16) : new Matrix4()), skeleton: s.skeleton };
  });
  const animations = (json.animations || []).map((a) => {
    const channels = a.channels.map((ch) => {
      const smp = a.samplers[ch.sampler];
      const inp = accessor(smp.input), out = accessor(smp.output);
      return { node: ch.target.node, path: ch.target.path, times: inp.data, values: out.data, n: out.n, interp: smp.interpolation || 'LINEAR' };
    }).filter((c) => c.path !== 'weights');
    let dur = 0; for (const c of channels) dur = Math.max(dur, c.times[c.times.length - 1]);
    return { name: a.name, channels, duration: dur };
  });
  return { json, nodes, skins, animations, accessor };
}

/** Local TRS of every node at time t of animation `anim` (rest TRS where not animated). */
export function sampleLocal(g, anim, t) {
  const T = g.nodes.map((n) => n.t.clone()), R = g.nodes.map((n) => n.r.clone()), S = g.nodes.map((n) => n.s.clone());
  if (!anim) return { T, R, S };
  const q0 = new Quaternion(), q1 = new Quaternion();
  for (const ch of anim.channels) {
    const ts = ch.times, nk = ts.length, cs = ch.interp === 'CUBICSPLINE' ? 3 : 1, n = ch.n;
    let k = 0;
    while (k < nk - 1 && ts[k + 1] <= t) k++;
    const k1 = Math.min(nk - 1, k + 1);
    const span = ts[k1] - ts[k];
    const a = ch.interp === 'STEP' || span <= 0 ? 0 : Math.min(1, Math.max(0, (t - ts[k]) / span));
    const at = (i) => (i * cs + (cs === 3 ? 1 : 0)) * n;
    const v = ch.values;
    if (ch.path === 'rotation') {
      q0.fromArray(v, at(k)); q1.fromArray(v, at(k1));
      R[ch.node].copy(q0).slerp(q1, a).normalize();
    } else {
      const o0 = at(k), o1 = at(k1);
      const vec = new Vector3(v[o0] + (v[o1] - v[o0]) * a, v[o0 + 1] + (v[o1 + 1] - v[o0 + 1]) * a, v[o0 + 2] + (v[o1 + 2] - v[o0 + 2]) * a);
      (ch.path === 'translation' ? T : S)[ch.node].copy(vec);
    }
  }
  return { T, R, S };
}

/** World matrices for all nodes from local TRS. */
export function worldMatrices(g, L) {
  const W = new Array(g.nodes.length);
  const visit = (i, parentM) => {
    const m = new Matrix4().compose(L.T[i], L.R[i], L.S[i]);
    W[i] = parentM ? parentM.clone().multiply(m) : m;
    for (const c of g.nodes[i].children) visit(c, W[i]);
  };
  for (const n of g.nodes) if (n.parent < 0) visit(n.index, null);
  return W;
}

export const findNode = (g, name) => g.nodes.findIndex((n) => n.name === name);
