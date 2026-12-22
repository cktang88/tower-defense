import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DataUtils } from 'three';

// The imp carries its fire in its hands: through the whole wingbeat both must be out to the sides and in front, never behind the head.
test('a flying imp holds its burning hands beside and in front of its head in every frame', () => {
  const m = JSON.parse(fs.readFileSync('public/assets/anim/manifest.json', 'utf8')).types.imp, b = fs.readFileSync(`public/assets/anim/${m.bin}`);
  const rig = JSON.parse(fs.readFileSync('tools/monsters/rigs/imp.json', 'utf8')).joints as { name: string; pos: number[] }[];
  const h = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2), c = m.clips.walk;
  const at = (row: number, name: string) => {
    const j = m.jointNames.indexOf(name), p = rig.find((q) => q.name === name)!.pos, o = (row * m.joints + j) * 12;
    return [0, 1, 2].map((r) => p.reduce((s, v, k) => s + v * DataUtils.fromHalfFloat(h[o + r * 4 + k]), DataUtils.fromHalfFloat(h[o + r * 4 + 3])));
  };
  for (let i = 0; i < c.frames; i++) {
    const head = at(c.start + i, 'Head'), chest = at(c.start + i, 'spine_03');
    for (const [name, s] of [['hand_l', 1], ['hand_r', -1]] as const) {
      const hand = at(c.start + i, name), say = `frame ${i} ${name} ${hand.map((v) => v.toFixed(2))}, head ${head.map((v) => v.toFixed(2))}`;
      assert.ok(s * (hand[0] - head[0]) > 0.2, `beside the head: ${say}`);
      assert.ok(hand[2] > chest[2] + 0.05, `in front of the chest: ${say}`);
      assert.ok(hand[1] < head[1] + 0.05, `below the brow: ${say}`);
    }
  }
});
