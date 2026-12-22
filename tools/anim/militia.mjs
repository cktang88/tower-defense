// The militiaman's moves: public/assets/models/units/militia.bin (rows as in the horde's) + militia.json (clips).
//   node --import tsx tools/anim/militia.mjs         after tools/monsters/build.mjs militia
// Body: the horde's retarget and foot planting with the orc's gait (a man of the same height). On top, the weapon and the
// shield are aimed by hand: a spear grounded at rest, sloped on the march, levelled at the foe in the thrust.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Quaternion, Vector3, Matrix4, Euler, DataUtils } from 'three';
import { cmu, kk, ual2 } from './config.mjs';
import { bakeLoco, bakeOneShot } from './bake.mjs';
import { Target } from './lib/rig.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = process.env.MONSTER_OUT ?? path.join(ROOT, 'public/assets/models/units');
const T = new Target(path.join(ROOT, 'tools/monsters/rigs/militia.json'), 'ual', null);
const rot = (x, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const walk = { src: cmu('35_01'), window: [0.5, 2.8], loop: 'mocap' }, run = { src: cmu('35_17'), window: [0.05, 1.38], loop: 'mocap' };
// Where the hands are (metres on the bind pose, carried along by the chest), how the haft leans (0 upright, + forward) and,
// for the halberdier, how far along the haft his left hand holds it. A row per key: [phase, x, y, z, lean].
const SPEAR = [-0.37, 1.13, 0.16, 0.04], SHIELD = [0.25, 1.12, 0.34], HALBERD = [-0.27, 1.02, 0.27, -0.06];
const key = (keys, u) => {
  if (!Array.isArray(keys[0])) return keys;
  let k = 0; while (k < keys.length - 2 && u > keys[k + 1][0]) k++;
  const a = keys[k], b = keys[k + 1], t = ease(a[0], b[0], u);
  return a.slice(1).map((v, c) => v + (b[c + 1] - v) * t);
};
const guard = { src: ual2('Idle_Shield_Loop'), loop: true };
const CLIPS = {
  walk: [bakeLoco, walk, { right: [-0.27, 1.17, 0.2, -0.3], left: [0.29, 1.02, 0.24] }],
  run: [bakeLoco, run, { right: [-0.3, 1.02, 0.16, 1.05], left: [0.23, 1.12, 0.32] }],
  idle: [bakeOneShot, guard, { right: SPEAR, left: SHIELD, ground: true }],
  rest: [bakeOneShot, guard, { right: HALBERD, haft: 0.3, ground: true }],
  // drawn back past the hip, then the whole arm and the lunge behind the point
  attack: [bakeOneShot, { src: kk('1H_Melee_Attack_Stab'), rate: 1.6 }, { right: [[0, ...SPEAR], [0.18, -0.36, 1.1, -0.2, 1.42], [0.33, -0.17, 1.24, 0.58, 1.52], [0.5, -0.17, 1.22, 0.54, 1.52], [0.75, -0.33, 1.1, 0.12, 1.2], [1, ...SPEAR]], left: [[0, ...SHIELD], [0.3, 0.32, 1.12, 0.2], [0.6, 0.32, 1.12, 0.2], [1, ...SHIELD]] }],
  // over the shoulder and down
  chop: [bakeOneShot, { src: kk('2H_Melee_Attack_Chop'), rate: 1.6 }, { right: [[0, ...HALBERD], [0.3, -0.24, 1.56, 0.1, -0.75], [0.48, -0.1, 1.12, 0.52, 1.55], [0.66, -0.1, 1.05, 0.5, 1.7], [1, ...HALBERD]], haft: [[0, 0.3], [0.28, -0.34], [0.7, -0.34], [1, 0.3]] }],
  hit: [bakeOneShot, { src: kk('Hit_A'), rate: 1.1 }, { right: [[0, ...SPEAR], [0.3, -0.38, 1.12, 0.1, 0.3], [1, ...SPEAR]], left: [[0, ...SHIELD], [0.3, 0.16, 1.2, 0.28], [1, ...SHIELD]] }],
  death: [bakeOneShot, { src: kk('Death_A'), rate: 1.1 }, { right: SPEAR, left: SHIELD, drop: true }],
};
const at = (n) => T.names.indexOf(n), weapon = at('weapon_r'), shield = at('shield_l'), chest = at('spine_03');
const ONE = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0), rest = T.restW;
const basis = (d, p) => { const n = d.clone().cross(p).normalize(), e = n.clone().cross(d).normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(d, e, n)); };

/** both bones of an arm so that its fist is at `to`, the elbow down and out; w blends from the recorded arm */
function reach(W, sd, to, w) {
  const s = sd === 'r' ? -1 : 1, up = at(`upperarm_${sd}`), lo = at(`lowerarm_${sd}`), ha = at(`hand_${sd}`), tip = sd === 'r' ? weapon : shield;
  const S = W.p[up], a = rest.p[lo].distanceTo(rest.p[up]), b = rest.p[tip].distanceTo(rest.p[lo]);
  const d = to.clone().sub(S), D = Math.min(d.length(), (a + b) * 0.995); d.normalize();
  const pole = new Vector3(s * 0.55, -1, -0.35).addScaledVector(d, -new Vector3(s * 0.55, -1, -0.35).dot(d)).normalize();
  const c = (a * a + D * D - b * b) / (2 * a * D), E = S.clone().addScaledVector(d, a * c).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - c * c)));
  const R = basis(new Vector3(s, 0, 0), new Vector3(0, 0, -1)).invert(), turn = (v) => basis(v.normalize(), pole.clone().addScaledVector(v, -pole.dot(v)).normalize()).multiply(R);
  const q1 = W.q[up].clone().slerp(turn(E.clone().sub(S)), w), q2 = W.q[lo].clone().slerp(turn(S.clone().addScaledVector(d, D).sub(E)), w), q3 = W.q[ha].clone().slerp(q2, w);
  const step = (from, i, j, q) => from.clone().add(rest.p[j].clone().sub(rest.p[i]).applyQuaternion(q));
  W.q[up] = q1; W.m[up].compose(S, q1, ONE);
  W.p[lo] = step(S, up, lo, q1); W.q[lo] = q2; W.m[lo].compose(W.p[lo], q2, ONE);
  W.p[ha] = step(W.p[lo], lo, ha, q2); W.q[ha] = q3; W.m[ha].compose(W.p[ha], q3, ONE);
  W.p[tip] = step(W.p[ha], ha, tip, q3);
}
const clips = {}, rows = [];
for (const [name, [bake, cfg, w]] of Object.entries(CLIPS)) {
  const { frames, meta } = bake('orc', name === 'run' ? 'run' : name, cfg, T), n = frames.length - 1;
  frames.forEach((W, i) => {
    const u = i / n, k = w.drop ? 1 - ease(0.05, 0.45, u) : 1, carried = W.p[chest].clone().sub(rest.p[chest]);
    const [x, y, z, lean] = key(w.right, u);
    if (w.ground || !cfg.loop) { carried.x *= 0.6; if (w.ground) carried.y = 0; }
    reach(W, 'r', new Vector3(x, y, z).add(carried), k);
    const flat = name === 'chop' ? 1 - ease(0, 0.15, u) + ease(0.8, 1, u) : name === 'rest' ? 1 : name === 'run' || name === 'attack' ? 0.35 : 0.8; // how far the blade shows its side
    const q = rot(lean + (1 - k) * 1.5, 0, name === 'walk' ? -0.06 : 0).multiply(rot(0, -1.1 * flat)), p = W.p[weapon].clone(), along = UP.clone().applyQuaternion(q);
    if (w.ground) p.addScaledVector(along, 1.125 - p.y); // the butt stands on the ground
    if (w.drop) p.y = Math.max(p.y * k, 0.05);
    W.m[weapon].compose(p, q, ONE);
    if (w.haft !== undefined) reach(W, 'l', W.p[weapon].clone().addScaledVector(along, typeof w.haft === 'number' ? w.haft : key(w.haft, u)[0]), k);
    else reach(W, 'l', new Vector3(...key(w.left, u)).add(carried), k);
    // the shield is on the forearm but keeps its face to the foe
    W.m[shield].compose(W.p[shield], rot(-0.08, 0.2, 0.04).slerp(W.q[at('lowerarm_l')], 1 - k), ONE);
    if (process.env.ANIM_DEBUG && i % 6 === 0) console.log(name, u.toFixed(2), 'fist', W.p[weapon].toArray().map((v) => v.toFixed(2)).join(' '), 'wanted', new Vector3(x, y, z).add(carried).toArray().map((v) => v.toFixed(2)).join(' '));
  });
  clips[name] = { ...meta, start: rows.length };
  for (const W of frames) rows.push(T.skinRows(W));
}
const J = T.skin.joints.length, half = new Uint16Array(rows.length * J * 12);
rows.forEach((r, i) => { for (let k = 0; k < r.length; k++) half[i * J * 12 + k] = DataUtils.toHalfFloat(r[k]); });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'militia.bin'), Buffer.from(half.buffer));
for (const c of Object.values(clips)) for (const k of ['ankles', 'contactL', 'contactR', 'footfalls']) delete c[k];
fs.writeFileSync(path.join(OUT, 'militia.json'), JSON.stringify({ rows: rows.length, width: J * 3, modelHeight: +T.height.toFixed(4), clips }));
console.log(`militia rows ${rows.length} joints ${J} ${(half.byteLength / 1024).toFixed(0)} KB, stride ${clips.walk.strideN} / ${clips.run.strideN}`);

