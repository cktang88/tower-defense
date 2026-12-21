// Horde animation: gait physics, baked mocap clips (bone-matrix textures) and the per-instance state machine.
// Contract: README.md in this folder.
export { GAIT, gaitPlayback, froude, froudeStride, legLength, wingbeatHz, bakedStride, setBakedStride, CLIP_ROLES, type ClipRole, type GaitDef, type GaitOut, type GaitState } from './gait';
export { clipRow, type AnimManifest, type TypeAnim, type ClipMeta } from './format';
export { HordeAnimator, MAX_FOOTFALLS, CLIP_IDS, type HordeViewExtra } from './animator';
export { animSkin, makeAnimTexture } from './skin';
export { loadHordeAnim, type LoadedAnim } from './loader';
