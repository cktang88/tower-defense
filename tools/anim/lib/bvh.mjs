// BVH (Biovision) reader: hierarchy + per-frame local rotations and root translation.
import fs from 'node:fs';
import { Quaternion, Vector3, Matrix4, Euler } from 'three';

export function readBvh(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const tok = txt.split(/\s+/).filter(Boolean);
  let p = 0;
  const joints = [];
  const stack = [];
  let chanCount = 0;
  while (tok[p] !== 'MOTION') {
    const t = tok[p++];
    if (t === 'ROOT' || t === 'JOINT') {
      const j = { name: tok[p++], parent: stack.length ? stack[stack.length - 1] : -1, offset: null, channels: [], chanOff: 0, end: null };
      joints.push(j);
      stack.push(joints.length - 1);
    } else if (t === 'End') {
      p++; // Site
      p++; // {
      p++; // OFFSET
      const e = new Vector3(+tok[p++], +tok[p++], +tok[p++]);
      joints[stack[stack.length - 1]].end = e;
      p++; // }
    } else if (t === 'OFFSET') {
      joints[stack[stack.length - 1]].offset = new Vector3(+tok[p++], +tok[p++], +tok[p++]);
    } else if (t === 'CHANNELS') {
      const n = +tok[p++];
      const j = joints[stack[stack.length - 1]];
      j.chanOff = chanCount;
      for (let k = 0; k < n; k++) j.channels.push(tok[p++]);
      chanCount += n;
    } else if (t === '}') stack.pop();
  }
  p++; // MOTION
  p++; const frames = +tok[p++]; // Frames:
  p += 2; const frameTime = +tok[p++]; // Frame Time:
  const data = new Float32Array(frames * chanCount);
  for (let i = 0; i < frames * chanCount; i++) data[i] = +tok[p++];
  return { joints, frames, frameTime, chanCount, data };
}

const AX = { X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1) };

/** Local rotation + translation of each joint at frame f (integer). */
export function bvhLocal(b, f) {
  const R = [], T = [];
  const q = new Quaternion();
  for (const j of b.joints) {
    const r = new Quaternion();
    const t = j.offset.clone();
    for (let c = 0; c < j.channels.length; c++) {
      const ch = j.channels[c], v = b.data[f * b.chanCount + j.chanOff + c];
      if (ch.endsWith('rotation')) { q.setFromAxisAngle(AX[ch[0]], v * Math.PI / 180); r.multiply(q); }
      else if (ch === 'Xposition') t.x = v; else if (ch === 'Yposition') t.y = v; else if (ch === 'Zposition') t.z = v;
    }
    R.push(r); T.push(t);
  }
  return { R, T };
}

export function bvhWorld(b, L) {
  const W = [];
  for (let i = 0; i < b.joints.length; i++) {
    const m = new Matrix4().compose(L.T[i], L.R[i], new Vector3(1, 1, 1));
    const pa = b.joints[i].parent;
    W.push(pa < 0 ? m : W[pa].clone().multiply(m));
  }
  return W;
}
void Euler;
