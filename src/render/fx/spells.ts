// What the game's spells need of rollshade. The library makes everything for all of its moves; the game uses five of them.
// Measured by playing every spell the game casts and recording what was in use at once.
import type * as THREE from 'three/webgpu';

type Counts = Record<string, number>;
/** rollshade's one-of-a-kind meshes, each with its own shader: none unless a spell below asks */
const NONE: Counts = { arc: 0, ribbon: 0, bolt: 0, beam: 0, shield: 0, void: 0, lathe: 0, latheSmoke: 0, helix: 0, plate: 0, slab: 0, spear: 0, chain: 0, shell: 0 };
/** counted while all of the game's spells ran at once: one piece too few is built in the frame that wants it.
 * The four in the spell bar: Meteor Storm, Collapse, Tempest, Freeze; and the two beams of a boss's war cry, which held up its frame for 60 ms */
export const SPELL_BAR: Counts = { ...NONE, ribbon: 6, lathe: 5, latheSmoke: 1, bolt: 64, helix: 12, beam: 2 };
/** a tower that calls meteors, by element */
export const METEOR = (element: string): Counts => ({ ...NONE, ribbon: 8, void: element === 'gravity' ? 1 : 0, beam: element === 'gold' ? 2 : 0 });

interface Rollshade { root: THREE.Object3D; spikes?: { meshes: THREE.Object3D[] }; prims?: { batches: Record<string, { mesh: THREE.Object3D }> }; loop(...a: unknown[]): unknown; prewarm(counts: Counts): Promise<void> }

/** out of the scene: pools no spell of ours ever fills */
export function trimSpells(fx: unknown): void {
  const rs = fx as Rollshade | null;
  if (!rs?.root) return;
  rs.root.remove(...(rs.spikes?.meshes ?? []), ...['crescent', 'lines', 'hitmark'].map((k) => rs.prims?.batches[k]?.mesh).filter((m): m is THREE.Object3D => !!m));
}

/** make these meshes and their shaders ahead (load/steps.ts replaces rollshade's own `compile`) */
export async function prewarmSpells(fx: unknown, counts: Counts): Promise<void> {
  const rs = fx as Rollshade | null;
  if (!rs) return;
  // it would also build its thirteen standing effects (portals, campfires), which the game never places
  const loop = rs.loop, none = { group: { traverse() {}, visible: false, children: [] }, finish() {} };
  rs.loop = () => none;
  let done: Promise<void>;
  try { done = rs.prewarm(counts); } finally { rs.loop = loop; }
  await done;
}
