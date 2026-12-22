// Bake configuration: which mocap / clip feeds each role of each monster type, and the per-type
// animation pass (retime, exaggeration). Gait physics (Froude stride, duty, bob, lean) comes from
// src/render/horde/anim/gait.ts so runtime and bake agree.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CACHE = process.env.ANIM_CACHE ?? path.join(HERE, '.cache');
const KK = path.join(CACHE, 'kaykit-skeletons/addons/kaykit_character_pack_skeletons/Characters/gltf');
const UAL1 = path.join(CACHE, 'ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb');
const UAL2 = path.join(CACHE, 'ual/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb');
export const cmu = (t) => ({ kind: 'bvh', file: path.join(CACHE, `cmu/data/${t.split('_')[0].padStart(3, '0')}/${t}.bvh`), credit: `CMU mocap ${t}` });
export const kk = (clip) => ({ kind: 'gltf', file: path.join(KK, 'Skeleton_Minion.glb'), map: 'kaykit', clip, tpose: 'T-Pose', credit: `KayKit ${clip}` });
export const ual1 = (clip) => ({ kind: 'gltf', file: UAL1, map: 'ual', clip, tpose: 'A_TPose', credit: `Quaternius UAL1 ${clip}` });
export const ual2 = (clip) => ({ kind: 'gltf', file: UAL2, map: 'ual', clip, tpose: 'A_TPose', credit: `Quaternius UAL2 ${clip}` });

/** Bake targets. KayKit Rig_Medium: every KayKit character (Skeletons, Adventurers) shares joints and inverse binds. */
export const RIGS = {
  rig_medium: { file: path.join(KK, 'Skeleton_Minion.glb'), map: 'kaykit', tpose: 'T-Pose' },
  // Quaternius UAL mannequin (UE-style naming, realistic proportions: hip at 0.49 h) for the big, heavy bodies
  ual_mannequin: { file: UAL1, map: 'ual', tpose: 'A_TPose' },
};

// Loco clip spec: { src, window?: [t0, t1] seconds to search for a clean left-to-left cycle, loop: 'mocap' | 'inplace' }
// One-shot spec: { src, t0?, t1?, rate (playback speed multiplier, <1 = slower/heavier), ease (slow-in/out amount), loop? }
export const TYPES = {
  goblin: {
    rig: 'rig_medium',
    walk: { src: cmu('35_01'), window: [0.5, 2.8], loop: 'mocap' }, // walk, retimed and hunched
    run: { src: cmu('35_17'), window: [0.05, 1.38], loop: 'mocap', plant: -0.35 }, // jog, retimed to a snappy skitter
    idle: { src: kk('Idle_B'), loop: true, rate: 1.3 },
    attack: { src: kk('1H_Melee_Attack_Stab'), rate: 1.35, ease: 0.15 },
    hit: { src: kk('Hit_A'), rate: 1.2 },
    stun: { src: ual2('Zombie_Idle_Loop'), loop: true, rate: 1.3 },
    air: { src: kk('Jump_Idle'), loop: true, rate: 1.6 },
    death: { src: kk('Death_A'), rate: 1.0 },
  },
  orc: {
    rig: 'rig_medium',
    walk: { src: cmu('35_01'), window: [0.5, 2.8], loop: 'mocap' },
    run: { src: cmu('35_17'), window: [0.05, 1.38], loop: 'mocap' },
    idle: { src: kk('2H_Melee_Idle'), loop: true },
    attack: { src: kk('2H_Melee_Attack_Chop'), rate: 0.9, ease: 0.35 },
    hit: { src: kk('Hit_B'), rate: 1.0 },
    stun: { src: ual2('Zombie_Idle_Loop'), loop: true },
    air: { src: kk('Jump_Idle'), loop: true, rate: 1.3 },
    death: { src: kk('Death_B'), rate: 1.1 },
  },
  skeleton: {
    rig: 'rig_medium',
    walk: { src: kk('Walking_D_Skeletons'), loop: 'inplace' }, // stiff undead walk, quantised into a jerky shamble
    run: { src: kk('Running_B'), loop: 'inplace' },
    idle: { src: kk('Skeleton_Inactive_Standing_Pose'), loop: true, fallback: kk('Idle') },
    attack: { src: kk('1H_Melee_Attack_Slice_Diagonal'), rate: 1.0, ease: 0.2, jerk: 10 },
    hit: { src: kk('Hit_A'), rate: 1.0, jerk: 10 },
    stun: { src: kk('Idle_B'), loop: true, jerk: 8 },
    air: { src: kk('Jump_Idle'), loop: true, rate: 1.4 },
    death: { src: kk('Death_C_Skeletons'), rate: 1.2 }, // collapses into a bone pile
  },
  imp: {
    rig: 'rig_medium',
    fly: { base: kk('Jump_Idle'), wing: 1.05, down: 0.6, legs: 0.55, pitch: 0.26 },
    idle: { src: kk('Jump_Idle'), loop: true },
    attack: { src: ual2('Zombie_Scratch'), rate: 1.4, ease: 0.1 }, // claw/bite lunge
    hit: { src: kk('Hit_A'), rate: 1.3 },
    stun: { src: kk('Jump_Idle'), loop: true },
    air: { src: kk('Jump_Idle'), loop: true, rate: 1.6 },
    death: { src: kk('Death_A'), rate: 1.2 },
  },
  ogre: {
    rig: 'rig_medium',
    walk: { src: cmu('08_11'), loop: 'mocap', kMax: 1.6, plant: 0.45, duty: 0.7, bobMin: 1.7, crouch: 0.22, lean: 0.35 }, // slow walk, long stride: chibi legs need lunging steps to keep a heavy cadence
    idle: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.7 },
    attack: { src: kk('2H_Melee_Attack_Chop'), rate: 0.62, ease: 0.55 }, // long anticipation, slam, hold
    hit: { src: kk('Hit_B'), rate: 0.7, amp: 0.4 },
    stun: { src: ual2('Zombie_Idle_Loop'), loop: true, rate: 0.7 },
    air: { src: kk('Jump_Idle'), loop: true, rate: 0.8 },
    // stagger, buckle to the knees, collapse (settles at ~1.8 s); baked to 0.85 x DEATH_WINDOW.ogre (1.6 s)
    death: { src: kk('Death_B'), t1: 1.95, rate: 1.43, ease: 0.2 },
  },
  burrower: {
    rig: 'rig_medium',
    walk: { src: ual1('Crouch_Fwd_Loop'), loop: 'inplace' }, // low crouched stalk: a digger that never stands up
    idle: { src: ual1('Crouch_Idle_Loop'), loop: true },
    attack: { src: ual2('Zombie_Scratch'), rate: 1.1, ease: 0.25 },
    hit: { src: kk('Hit_B'), rate: 1.1 },
    stun: { src: ual2('Zombie_Idle_Loop'), loop: true },
    air: { src: kk('Jump_Idle'), loop: true },
    death: { src: kk('Death_A'), rate: 0.9 },
  },
  shaman: {
    rig: 'rig_medium',
    walk: { src: kk('Walking_C'), loop: 'inplace', plant: 0.2, kMax: 1.1 }, // slow deliberate walk: the staff-bearing elder
    idle: { src: kk('Spellcasting'), loop: true, rate: 0.6 },
    attack: { src: kk('Spellcast_Shoot'), rate: 0.9, ease: 0.2 },
    hit: { src: kk('Hit_A'), rate: 1.0 },
    stun: { src: ual2('Zombie_Idle_Loop'), loop: true },
    air: { src: kk('Jump_Idle'), loop: true, rate: 1.3 },
    death: { src: kk('Death_A'), rate: 0.85 },
  },
  boss: {
    rig: 'rig_medium',
    walk: { src: cmu('08_11'), loop: 'mocap', kMax: 1.7, plant: 0.5, duty: 0.75, bobMin: 2.0, crouch: 0.14, lean: 0.12 },
    idle: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.5 },
    attack: { src: kk('2H_Melee_Attack_Chop'), rate: 0.45, ease: 0.6 },
    hit: { src: kk('Hit_B'), rate: 0.5, amp: 0.25 },
    stun: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.4 },
    air: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.5 },
    death: { src: kk('Death_B'), t1: 1.95, rate: 1.15, ease: 0.3 }, // fills 0.85 x 2.0 s window
  },
  wraith: {
    rig: 'rig_medium',
    float: { base: kk('Idle'), legs: 0.75, reach: 0.9, sway: 0.1 },
    idle: { src: kk('Idle'), loop: true, rate: 0.6 },
    attack: { src: ual2('Zombie_Scratch'), rate: 1.0, ease: 0.25 },
    hit: { src: kk('Hit_A'), rate: 1.0 },
    stun: { src: kk('Idle'), loop: true, rate: 0.5 },
    air: { src: kk('Jump_Idle'), loop: true },
    death: { src: kk('Death_A'), rate: 0.8 },
  },
  juggernaut: {
    rig: 'rig_medium',
    walk: { src: cmu('08_05'), loop: 'mocap', kMax: 1.6, plant: 0.45, duty: 0.72, bobMin: 1.6, crouch: 0.24, lean: 0.45 }, // long-stride walk: ramming lunges
    idle: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.5 },
    attack: { src: kk('2H_Melee_Attack_Stab'), rate: 0.55, ease: 0.5 }, // ram thrust
    hit: { src: kk('Hit_B'), rate: 0.6, amp: 0.3 },
    stun: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.5 },
    air: { src: kk('2H_Melee_Idle'), loop: true, rate: 0.5 },
    death: { src: kk('Death_B'), t1: 1.95, rate: 1.27, ease: 0.25 }, // fills 0.85 x 1.8 s window
  },
};

// Sculpted horde bodies (tools/monsters): each type has its own adult-proportioned rig (UAL joint names). When a
// type's rig json exists it becomes the bake target for that type.
import fs from 'node:fs';
const SCULPT_RIGS = path.resolve(HERE, '../monsters/rigs');
for (const kind of Object.keys(TYPES)) {
  const f = path.join(SCULPT_RIGS, `${kind}.json`);
  if (!fs.existsSync(f) || process.env.ANIM_KAYKIT) continue;
  RIGS[`sculpt_${kind}`] = { file: f, map: 'ual', tpose: null };
  TYPES[kind].rig = `sculpt_${kind}`;
  // per-clip overrides from the sculpt (adult legs need less crouch than the chibi bodies did)
  const over = JSON.parse(fs.readFileSync(f, 'utf8')).anim ?? {};
  const SRC = { cmu, kk, ual1, ual2 }; // 'cmu:35_01' / 'kk:Idle' / 'ual2:Zombie_Scratch' shorthands in the json
  const src = (v) => (typeof v === 'string' ? SRC[v.split(':')[0]](v.slice(v.indexOf(':') + 1)) : v);
  for (const [clip, o] of Object.entries(over)) {
    const oo = { ...o };
    for (const k of ['src', 'base']) if (k in oo) oo[k] = src(oo[k]);
    TYPES[kind][clip] = o.replace ? oo : { ...(TYPES[kind][clip] ?? {}), ...oo };
    delete TYPES[kind][clip].replace;
  }
}

export const LOCO_FRAMES = 32; // frames per locomotion cycle (plus one duplicated seam frame)
export const ONESHOT_FPS = 30;
