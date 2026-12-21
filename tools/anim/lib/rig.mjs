// Rig abstraction shared by sources (glTF clips, BVH mocap) and the bake target (a glTF skin).
// Everything works in model space: Y up, +Z forward, +X = the character's left.
import { Quaternion, Vector3, Matrix4 } from 'three';
import fs from 'node:fs';
import { readGltf, sampleLocal, worldMatrices } from './gltf.mjs';
import { readBvh, bvhLocal, bvhWorld } from './bvh.mjs';

/** Canonical humanoid joints the retarget maps between rigs. */
export const CANON = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];

export const MAPS = {
  // KayKit Rig_Medium (Skeletons, Adventurers, Character Animations)
  kaykit: { hips: 'hips', spine: 'spine', chest: 'chest', head: 'head', armL: 'upperarm.l', foreL: 'lowerarm.l', handL: 'wrist.l', armR: 'upperarm.r', foreR: 'lowerarm.r', handR: 'wrist.r',
    thighL: 'upperleg.l', shinL: 'lowerleg.l', footL: 'foot.l', toeL: 'toes.l', thighR: 'upperleg.r', shinR: 'lowerleg.r', footR: 'foot.r', toeR: 'toes.r' },
  // Quaternius Universal Animation Library (UE-style mannequin)
  ual: { hips: 'pelvis', spine: 'spine_01', chest: 'spine_03', neck: 'neck_01', head: 'Head', clavL: 'clavicle_l', armL: 'upperarm_l', foreL: 'lowerarm_l', handL: 'hand_l',
    clavR: 'clavicle_r', armR: 'upperarm_r', foreR: 'lowerarm_r', handR: 'hand_r', thighL: 'thigh_l', shinL: 'calf_l', footL: 'foot_l', toeL: 'ball_l', thighR: 'thigh_r', shinR: 'calf_r', footR: 'foot_r', toeR: 'ball_r' },
  // CMU BVH (Hahne 2010 MotionBuilder-friendly release)
  cmu: { hips: 'Hips', spine: 'Spine', chest: 'Spine1', neck: 'Neck', head: 'Head', clavL: 'LeftShoulder', armL: 'LeftArm', foreL: 'LeftForeArm', handL: 'LeftHand',
    clavR: 'RightShoulder', armR: 'RightArm', foreR: 'RightForeArm', handR: 'RightHand', thighL: 'LeftUpLeg', shinL: 'LeftLeg', footL: 'LeftFoot', toeL: 'LeftToeBase',
    thighR: 'RightUpLeg', shinR: 'RightLeg', footR: 'RightFoot', toeR: 'RightToeBase' },
};

/** A pose of canonical joints in model space: rotation + position (positions normalised so hip height = 1). */
function canonFromWorld(names, map, Wfn, hipH) {
  const out = {};
  for (const c of CANON) {
    const n = map[c];
    if (!n) continue;
    const i = names.indexOf(n);
    if (i < 0) continue;
    const m = Wfn(i);
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    m.decompose(p, q, s);
    out[c] = { p: p.multiplyScalar(1 / hipH), q };
  }
  return out;
}

/**
 * Source of motion. `pose(t)` returns canonical joints at time t (s), T-pose in `tpose`.
 * kind: 'gltf' (file + clip name) or 'bvh' (file).
 */
export function openSource(spec) {
  if (spec.kind === 'bvh') {
    const b = readBvh(spec.file);
    const names = b.joints.map((j) => j.name);
    const map = MAPS.cmu;
    const W0 = bvhWorld(b, bvhLocal(b, 0));
    const hipH = new Vector3().setFromMatrixPosition(W0[names.indexOf(map.hips)]).y - Math.min(
      new Vector3().setFromMatrixPosition(W0[names.indexOf(map.toeL)]).y, new Vector3().setFromMatrixPosition(W0[names.indexOf(map.footL)]).y);
    const floor = Math.min(new Vector3().setFromMatrixPosition(W0[names.indexOf(map.toeL)]).y, new Vector3().setFromMatrixPosition(W0[names.indexOf(map.footL)]).y);
    const at = (W) => (i) => W[i].clone().premultiply(new Matrix4().makeTranslation(0, -floor, 0));
    const tpose = canonFromWorld(names, map, at(W0), hipH);
    const fps = 1 / b.frameTime;
    const cache = new Map();
    const frame = (f) => {
      f = Math.max(1, Math.min(b.frames - 1, f));
      if (!cache.has(f)) cache.set(f, canonFromWorld(names, map, at(bvhWorld(b, bvhLocal(b, f))), hipH));
      return cache.get(f);
    };
    return {
      name: spec.file.split('/').pop(), duration: (b.frames - 2) / fps, fps, tpose,
      pose: (t) => lerpCanon(frame(Math.floor(1 + t * fps)), frame(Math.floor(1 + t * fps) + 1), (t * fps) % 1),
    };
  }
  const g = spec.gltf ?? readGltf(spec.file);
  const map = MAPS[spec.map];
  const names = g.nodes.map((n) => n.name);
  const anim = g.animations.find((a) => a.name === spec.clip);
  if (!anim) throw new Error(`clip ${spec.clip} not in ${spec.file}`);
  const tposeAnim = g.animations.find((a) => a.name === (spec.tpose ?? 'T-Pose'));
  const W0 = worldMatrices(g, sampleLocal(g, tposeAnim, 0));
  const hipH = new Vector3().setFromMatrixPosition(W0[names.indexOf(map.hips)]).y;
  const tpose = canonFromWorld(names, map, (i) => W0[i], hipH);
  return {
    name: spec.clip, duration: anim.duration, fps: 30, tpose,
    pose: (t) => { const W = worldMatrices(g, sampleLocal(g, anim, Math.max(0, Math.min(anim.duration, t)))); return canonFromWorld(names, map, (i) => W[i], hipH); },
  };
}

export function lerpCanon(a, b, w) {
  const o = {};
  for (const k of Object.keys(a)) {
    if (!b[k]) { o[k] = a[k]; continue; }
    o[k] = { p: a[k].p.clone().lerp(b[k].p, w), q: a[k].q.clone().slerp(b[k].q, w) };
  }
  return o;
}

/** Rotate a canonical pose about Y (yaw) and translate. */
export function transformCanon(c, yaw, off) {
  const R = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  const o = {};
  for (const k of Object.keys(c)) o[k] = { p: c[k].p.clone().applyQuaternion(R).add(off), q: R.clone().multiply(c[k].q) };
  return o;
}

/**
 * Bake target: a glTF with one skin. Holds the T-pose local TRS for every node; `fk` gives world rot/pos.
 */
export class Target {
  constructor(file, mapName = 'kaykit', tposeClip = 'T-Pose') {
    // `file` is a glTF path, or a sculpted-rig json (tools/monsters/rigs/<kind>.json: T-pose joint positions,
    // identity rest rotations, UAL joint names, mesh height)
    const def = typeof file === 'string' && file.endsWith('.json') ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    this.g = def ? rigFromDef(def) : readGltf(file);
    this.map = MAPS[mapName];
    const g = this.g;
    this.names = g.nodes.map((n) => n.name);
    this.skin = g.skins[0];
    const tp = g.animations.find((a) => a.name === tposeClip);
    this.rest = sampleLocal(g, tp, 0);
    // topological order
    this.order = [];
    const visit = (i) => { this.order.push(i); for (const c of g.nodes[i].children) visit(c); };
    for (const n of g.nodes) if (n.parent < 0) visit(n.index);
    this.idx = {};
    for (const c of CANON) { const n = this.map[c]; if (n) { const i = this.names.indexOf(n); if (i >= 0) this.idx[c] = i; } }
    const W = this.fk(this.restPose());
    this.restW = W;
    const hp = W.p[this.idx.hips];
    this.floor = Math.min(W.p[this.idx.toeL].y, W.p[this.idx.footL].y) - 0.0;
    this.hipH = hp.y - this.floor;
    this.ankleH = W.p[this.idx.footL].y;
    // model height: top of the skinned mesh in rest (vertex max y over skinned primitives)
    let top = def ? def.height : 0;
    if (!def) for (const n of g.nodes) if (n.mesh !== undefined) for (const pr of g.json.meshes[n.mesh].primitives) { const a = g.json.accessors[pr.attributes.POSITION]; const wy = W.m[n.index] ? new Vector3(0, a.max[1], 0).applyMatrix4(W.m[n.index]).y : a.max[1]; top = Math.max(top, wy); }
    this.height = top;
  }
  restPose() { return { T: this.rest.T.map((v) => v.clone()), R: this.rest.R.map((q) => q.clone()), S: this.rest.S.map((v) => v.clone()) }; }
  fk(L) {
    const n = this.names.length, p = new Array(n), q = new Array(n), m = new Array(n);
    for (const i of this.order) {
      const pa = this.g.nodes[i].parent;
      const lm = new Matrix4().compose(L.T[i], L.R[i], L.S[i]);
      m[i] = pa < 0 ? lm : m[pa].clone().multiply(lm);
      p[i] = new Vector3().setFromMatrixPosition(m[i]);
      q[i] = pa < 0 ? L.R[i].clone() : q[pa].clone().multiply(L.R[i]);
    }
    return { p, q, m };
  }
  /** set node i's world rotation (given current parent world) */
  setWorldRot(L, W, i, wq) {
    const pa = this.g.nodes[i].parent;
    L.R[i].copy(pa < 0 ? wq : W.q[pa].clone().invert().multiply(wq));
  }
  setWorldPos(L, W, i, wp) {
    const pa = this.g.nodes[i].parent;
    L.T[i].copy(pa < 0 ? wp : wp.clone().applyMatrix4(W.m[pa].clone().invert()));
  }
  /** skinning matrices (joint world × inverse bind) for each skin joint, as 3×4 row-major rows */
  skinRows(W) {
    const out = new Float32Array(this.skin.joints.length * 12);
    this.skin.joints.forEach((ni, j) => {
      const m = W.m[ni].clone().multiply(this.skin.ibm[j]).elements; // column-major
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[j * 12 + r * 4 + c] = m[c * 4 + r];
    });
    return out;
  }
}

/**
 * Rest-delta retarget: for each mapped joint, world rotation = (source world · source T-pose⁻¹) · target T-pose world.
 * Hips position = source hips (hip-height normalised) × target hip height. Returns target local pose.
 */
export function retargetPose(T, srcT, src) {
  const L = T.restPose();
  let W = T.fk(L);
  const inv = {};
  for (const c of Object.keys(T.idx)) if (src[c] && srcT[c]) inv[c] = srcT[c].q.clone().invert();
  const byNode = {};
  for (const [c, i] of Object.entries(T.idx)) byNode[i] = c;
  for (const i of T.order) {
    const c = byNode[i];
    if (c && inv[c]) {
      const wq = src[c].q.clone().multiply(inv[c]).multiply(T.restW.q[i]);
      T.setWorldRot(L, W, i, wq);
      if (c === 'hips') {
        const hp = src.hips.p.clone().multiplyScalar(T.hipH);
        hp.y += T.floor;
        T.setWorldPos(L, W, i, hp);
      }
      W = T.fk(L); // cheap enough (≈50 nodes)
    }
  }
  return L;
}

/** Analytic two-bone IK: rotate thigh and shin so the ankle reaches `goal`, keeping the knee in its current plane and the foot's world rotation. */
export function legIK(T, L, side, goal) {
  const a = T.idx[`thigh${side}`], b = T.idx[`shin${side}`], c = T.idx[`foot${side}`];
  let W = T.fk(L);
  const footQ = W.q[c].clone();
  const A = W.p[a], B = W.p[b], C = W.p[c];
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const toGoal = goal.clone().sub(A);
  let d = toGoal.length();
  const reach = (l1 + l2) * 0.9995;
  let slip = 0;
  if (d > reach) { slip = d - reach; d = reach; }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-4);
  const dir = toGoal.clone().normalize();
  // knee plane: pole = current knee offset from the A→goal line
  const pole = B.clone().sub(A);
  pole.sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (pole.lengthSq() < 1e-10) pole.set(0, 0, 1);
  pole.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const knee = A.clone().add(dir.clone().multiplyScalar(Math.cos(ang) * l1)).add(pole.clone().multiplyScalar(Math.sin(ang) * l1));
  const q1 = new Quaternion().setFromUnitVectors(B.clone().sub(A).normalize(), knee.clone().sub(A).normalize());
  T.setWorldRot(L, W, a, q1.multiply(W.q[a]));
  W = T.fk(L);
  const end = A.clone().add(dir.clone().multiplyScalar(d));
  const q2 = new Quaternion().setFromUnitVectors(W.p[c].clone().sub(W.p[b]).normalize(), end.clone().sub(W.p[b]).normalize());
  T.setWorldRot(L, W, b, q2.multiply(W.q[b]));
  W = T.fk(L);
  T.setWorldRot(L, W, c, footQ);
  return slip;
}

/** A readGltf-shaped skeleton from a rig json: nodes with T-pose translations, identity rotations, one skin. */
export function rigFromDef(def) {
  const byName = new Map(def.joints.map((j, i) => [j.name, i]));
  const nodes = def.joints.map((j, i) => {
    const pa = j.parent ? byName.get(j.parent) : -1;
    const pp = pa >= 0 ? def.joints[pa].pos : [0, 0, 0];
    return { index: i, name: j.name, children: [], parent: pa, t: new Vector3(j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2]), r: new Quaternion(), s: new Vector3(1, 1, 1) };
  });
  for (const n of nodes) if (n.parent >= 0) nodes[n.parent].children.push(n.index);
  const ibm = def.joints.map((j) => new Matrix4().makeTranslation(-j.pos[0], -j.pos[1], -j.pos[2]));
  return { json: { meshes: [] }, nodes, skins: [{ joints: nodes.map((n) => n.index), ibm }], animations: [] };
}
