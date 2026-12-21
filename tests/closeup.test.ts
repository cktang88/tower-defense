// Textured close-up monsters (tools/monsters/hero.mjs) and the inspector's portrait framing: no rendering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DataUtils } from 'three/webgpu';
import { parseHordeGlb } from '../src/render/horde/skinned';
import { portraitPose } from '../src/render/inspect-view';
import { ENEMY_TYPES } from '../src/sim/enemies';

const DIR = 'public/assets/models/horde/';
const man = JSON.parse(fs.readFileSync('public/assets/anim/manifest.json', 'utf8'));
const read = (f: string) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const baked = ENEMY_TYPES.map((d, t) => ({ d, t })).filter(({ d }) => fs.existsSync(`${DIR}hero/${d.kind}.glb`));

test('close-up models share the crowd model scale and rig, stay in budget and come with their maps', () => {
  assert.ok(baked.length > 0);
  for (const { d } of baked) {
    const crowd = parseHordeGlb(read(`${DIR}${d.kind}.glb`), d.kind), m = parseHordeGlb(read(`${DIR}hero/${d.kind}.glb`), d.kind);
    assert.equal(m.height, crowd.height, `${d.kind}: height`);
    const g = m.lods[0].geom, uv = g.attributes.uv, j = g.attributes.skinIndex;
    assert.ok(m.lods[0].tris < 32000, `${d.kind}: ${m.lods[0].tris} tris`);
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1, `${d.kind}: uv`);
    let mj = 0; for (let i = 0; i < j.array.length; i++) mj = Math.max(mj, j.array[i]);
    assert.ok(mj < man.types[d.kind].joints, `${d.kind}: joint ${mj}`);
    for (const s of ['c', 'n', 'm']) assert.ok(fs.statSync(`${DIR}hero/${d.kind}_${s}.avif`).size > 4000, `${d.kind}_${s}`);
  }
});

test('the portrait camera keeps the animated face near the middle of the frame through the walk', () => {
  ENEMY_TYPES.forEach((d, t) => {
    const ta = man.types[d.kind], h = new Uint16Array(read(`public/assets/anim/${ta.bin}`)), jt = ta.jointNames.indexOf('Head'), c = ta.clips.walk;
    const rig = JSON.parse(fs.readFileSync(`tools/monsters/rigs/${d.kind}.json`, 'utf8')), hp = rig.joints.find((q: { name: string }) => q.name === 'Head').pos;
    const p = portraitPose({ x: 0, y: 0, z: 0, yaw: 0, h: 1, r: 0.4, lift: 0, type: t });
    assert.ok(p.py > 0.05, `${d.kind}: camera above ground`);
    const dir = [p.tx - p.px, p.ty - p.py, p.tz - p.pz], l = Math.hypot(...dir);
    for (let f = 0; f < c.frames; f += 4) {
      const q = [0, 1, 2].map((k) => { const o = ((c.start + f) * ta.width + jt * 3 + k) * 4, v = (n: number) => DataUtils.fromHalfFloat(h[o + n]); return (v(0) * hp[0] + v(1) * hp[1] + v(2) * hp[2] + v(3)) / ta.modelHeight; });
      const e = [q[0] - p.px, q[1] - p.py, q[2] - p.pz], el = Math.hypot(...e);
      const ang = Math.acos(Math.min(1, (e[0] * dir[0] + e[1] * dir[1] + e[2] * dir[2]) / (el * l))) * 180 / Math.PI;
      assert.ok(ang < 12, `${d.kind} frame ${f}: head joint ${ang.toFixed(1)} deg off axis`); // half the 30 deg lens is 15
    }
  });
});
