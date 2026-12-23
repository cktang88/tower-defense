// Painted light from above, so that in a packed horde every head is a spot of its own: the head is the lightest part of a small
// foe, then shoulders and upper arms; belly, legs and feet sink into shadow. The same factors go into the paint of the crowd
// (crowd-paint.mjs) and the corner colours of the detailed model (build.mjs). How far each kind follows them: 0..1.
const FOLLOW = { goblin: 1, orc: 1, skeleton: 1.1, shaman: 0.8, imp: 0.6, ogre: 0.45 };
const PART = [[/^Head/, 1.32], [/^neck|^clavicle/, 1.12], [/^upperarm/, 1], [/^lowerarm/, 0.8], [/^hand|index|middle|ring|pinky|thumb/, 0.68], [/^spine_03/, 0.95], [/^spine_02/, 0.72], [/^spine_01/, 0.56], [/^pelvis/, 0.46], [/^thigh/, 0.4], [/^calf/, 0.32], [/^foot|^ball/, 0.26]];
// The two that fill the roads are lit once more from above, or as whole figures they sink below the others.
const LIT = { goblin: 1.2, skeleton: 1.22 }, TOP = /^Head|^neck|^clavicle|^upperarm|^spine_03/;
export const order = (kind, bone) => (1 + ((PART.find(([re]) => re.test(bone))?.[1] ?? 1) - 1) * (FOLLOW[kind] ?? 0)) * (TOP.test(bone) ? LIT[kind] ?? 1 : 1);
