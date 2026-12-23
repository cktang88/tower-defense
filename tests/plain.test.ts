// Far rock goes plain without a jump: the scan fades out first, then the cheap material takes over (src/render/environment/plain.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals } from '../tools/lightrender/env.mts';
installGlobals();
const THREE = await import('three/webgpu'), { plainFor, PLAIN } = await import('../src/render/environment/plain.ts'), { propMaterial, farOf } = await import('../src/render/environment/propMat.ts'), { BIOMES } = await import('../src/render/environment/biomes.ts');

/** `d` metres from the ground in the middle of the picture, looking down by `pitch` */
const view = (d: number, pitch = 0.98) => { const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); c.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return plainFor(c); };

test('near things keep their stone, far ones are plain, and it comes on slowly in between', () => {
  for (const d of [15, 40, 62, 78]) assert.equal(view(d), 0, `${d} m`);
  for (const d of [95, 120, 200]) assert.equal(view(d), 1, `${d} m`);
  let was = 0; for (let d = PLAIN[0]; d <= PLAIN[1]; d += 0.25) { const p = view(d); assert.ok(p >= was && p - was < 0.05, `${d} m: ${was} to ${p}`); was = p; }
});
test('looking along the ground nothing near the eye is plain', () => { assert.equal(view(120, 0.06), 0); assert.equal(view(60, 0.02), 0); });
test('the far material stands in the same place and needs no shadow shader of its own', () => {
  for (const S of Object.values(BIOMES)) {
    const m = propMaterial(S, { instanced: true, scan: { id: 'Rock023', size: 2.6, tint: 0x8a8474 }, drifts: true }), f = farOf(m)!;
    assert.ok(f); assert.equal((f as any).positionNode, m.positionNode); assert.equal(f.side, m.side); assert.equal(farOf(propMaterial(S)), null);
  }
});
