// Where each monster's face really is while it walks: skins the sculpt's head centre and forward axis by the baked
// walk clip and averages the cycle. Prints the FACE table used by src/render/inspect-view.ts.
//   node --import tsx tools/monsters/face-frame.mts
// Row: [up, forward, radius, dirUp] = head centre height, forward reach and head radius over model height, and the
// sine of the pitch the face looks along (negative: looking down).
import fs from 'node:fs';
import { DataUtils } from 'three/webgpu';
import { ENEMY_TYPES } from '../../src/sim/enemies.ts';
// @ts-expect-error untyped tool module
import { HEAD } from './hero-paint.mjs';

const man = JSON.parse(fs.readFileSync('public/assets/anim/manifest.json', 'utf8'));
for (const d of ENEMY_TYPES) {
  const ta = man.types[d.kind], b = fs.readFileSync(`public/assets/anim/${ta.bin}`);
  const h = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const j = ta.jointNames.indexOf('Head'), c = ta.clips.walk, { c: hc, r } = HEAD[d.kind], H = ta.modelHeight;
  const acc = [0, 0, 0, 0, 0, 0], ys: number[] = [];
  for (let f = 0; f < c.frames - 1; f++) {
    const m = (k: number, q: number) => DataUtils.fromHalfFloat(h[((c.start + f) * ta.width + j * 3 + k) * 4 + q]);
    for (let k = 0; k < 3; k++) { const p = m(k, 0) * hc[0] + m(k, 1) * hc[1] + m(k, 2) * hc[2] + m(k, 3); acc[k] += p; if (k === 1) ys.push(p / H); acc[3 + k] += m(k, 2); }
  }
  const n = c.frames - 1, v = acc.map((x) => x / n), l = Math.hypot(v[3], v[4], v[5]);
  console.log(`  [${(v[1] / H).toFixed(3)}, ${(v[2] / H).toFixed(3)}, ${(r / H).toFixed(3)}, ${(v[4] / l).toFixed(2)}], // ${d.kind} (side ${(v[0] / H).toFixed(3)}, yaw ${(v[3] / l).toFixed(2)}, bob ${(Math.max(...ys) - Math.min(...ys)).toFixed(3)})`);
}
