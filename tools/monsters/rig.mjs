// Adult humanoid rigs for the sculpted horde, named like the Quaternius UAL mannequin (MAPS.ual in
// tools/anim/lib/rig.mjs) so every mocap source retargets onto them. Rest pose = T-pose with identity joint
// rotations: only positions define the skeleton, so a hunched spine or long arms are just landmark choices.

/**
 * Landmarks (metres, +X = left, +Z = forward); right side is mirrored from the left.
 *   pelvis, spine01, spine02, spine03, neck, head: [x,y,z]
 *   clav, shoulder, elbow, wrist, hand (fingertip-ish end, not a joint): left side
 *   hip, knee, ankle, ball: left side
 *   extra: [{ name, parent, pos }] additional bones (tails, wings, jaw, cape), positions absolute
 */
export function humanoid(L) {
  const J = [];
  const add = (name, parent, pos) => { J.push({ name, parent, pos: pos.map((v) => +v.toFixed(5)) }); };
  const m = (p) => [-p[0], p[1], p[2]];
  add('root', null, [0, 0, 0]);
  add('pelvis', 'root', L.pelvis);
  add('spine_01', 'pelvis', L.spine01);
  add('spine_02', 'spine_01', L.spine02);
  add('spine_03', 'spine_02', L.spine03);
  add('neck_01', 'spine_03', L.neck);
  add('Head', 'neck_01', L.head);
  for (const [s, f] of [['l', (p) => p], ['r', m]]) {
    add(`clavicle_${s}`, 'spine_03', f(L.clav));
    add(`upperarm_${s}`, `clavicle_${s}`, f(L.shoulder));
    add(`lowerarm_${s}`, `upperarm_${s}`, f(L.elbow));
    add(`hand_${s}`, `lowerarm_${s}`, f(L.wrist));
  }
  for (const [s, f] of [['l', (p) => p], ['r', m]]) {
    add(`thigh_${s}`, 'pelvis', f(L.hip));
    add(`calf_${s}`, `thigh_${s}`, f(L.knee));
    add(`foot_${s}`, `calf_${s}`, f(L.ankle));
    add(`ball_${s}`, `foot_${s}`, f(L.ball));
  }
  for (const e of L.extra ?? []) add(e.name, e.parent, e.pos);
  return J;
}

/** Joint world position by name. */
export const jp = (rig, name) => { const j = rig.find((q) => q.name === name); if (!j) throw new Error(`no joint ${name}`); return j.pos; };
