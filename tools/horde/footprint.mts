// How wide each monster is actually drawn: ground footprint (top view) of the skinned crowd mesh over its walk and
// run clips, in metres at eScale 1. src/sim/crowd.ts takes its body radii from this table.
//   node --import tsx tools/horde/footprint.mts
import { loadHordeAssetsNode } from './assets-node.mts';
import { ENEMY_TYPES } from '../../src/sim/enemies';
import { RENDER_SCALE } from '../../src/render/horde/scale';
import * as THREE from 'three/webgpu';

/** rasterised top view of a kind: [x, z] samples of its surface, metres in body space (z forward), weighted by area */
export async function footprints(clips = ['walk', 'run'], phases = 6) {
  const { models, anim } = await loadHordeAssetsNode();
  const half = THREE.DataUtils.fromHalfFloat;
  return ENEMY_TYPES.map((d, t) => {
    const md = models[d.kind], ta = anim.manifest.types[d.kind], g = md.lods[md.lods.length - 1].geom, data = anim.textures[d.kind].image.data as Uint16Array;
    const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index;
    const k = (d.height / md.height) * RENDER_SCALE[t];
    const frames: { p: Float32Array; tri: number[] }[] = [];
    for (const c of clips) {
      const cl = ta.clips[c]; if (!cl) continue;
      for (let f = 0; f < phases; f++) {
        const row = (cl.row ?? cl.start ?? 0) + Math.floor((f / phases) * (cl.frames - 1));
        const p = new Float32Array(pos.count * 3);
        for (let v = 0; v < pos.count; v++) {
          const q = [pos.getX(v), pos.getY(v), pos.getZ(v), 1];
          for (let b = 0; b < 4; b++) {
            const w = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)][b], j = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)][b];
            if (w > 0) for (let r = 0; r < 3; r++) for (let e = 0; e < 4; e++) p[v * 3 + r] += k * w * half(data[(row * ta.width + j * 3 + r) * 4 + e]) * q[e];
          }
        }
        frames.push({ p, tri: ix.array });
      }
    }
    return { kind: d.kind, frames };
  });
}

if (process.argv[1]?.endsWith('footprint.mts')) {
  for (const f of await footprints()) {
    // occupancy grid of the silhouette from above, averaged over the frames
    const C = 0.05, N = 240, sum = new Float32Array(N * N);
    for (const { p, tri } of f.frames) {
      const occ = new Uint8Array(N * N);
      for (let q = 0; q < tri.length; q += 3) {
        const [a, b, c] = [tri[q] * 3, tri[q + 1] * 3, tri[q + 2] * 3];
        for (let i = 0; i <= 8; i++) for (let j = 0; i + j <= 8; j++) {
          const u = i / 8, v = j / 8, w = 1 - u - v;
          const x = p[a] * w + p[b] * u + p[c] * v, z = p[a + 2] * w + p[b + 2] * u + p[c + 2] * v;
          const gx = Math.floor(x / C) + N / 2, gz = Math.floor(z / C) + N / 2;
          if (gx >= 0 && gz >= 0 && gx < N && gz < N) occ[gz * N + gx] = 1;
        }
      }
      for (let i = 0; i < sum.length; i++) sum[i] += occ[i] / f.frames.length;
    }
    let area = 0, cx = 0, cz = 0; const r: [number, number][] = [], ax: number[] = [], az: number[] = [];
    for (let i = 0; i < sum.length; i++) if (sum[i] > 0.5) { // covered at least half the time: trunk, not a swinging arm
      const x = ((i % N) + 0.5 - N / 2) * C, z = (((i / N) | 0) + 0.5 - N / 2) * C;
      area += C * C; cx += x; cz += z; r.push([x, z]); ax.push(x); az.push(z);
    }
    const n = r.length; cx /= n; cz /= n; ax.sort((a, b) => a - b); az.sort((a, b) => a - b);
    const q = (l: number[], u: number) => l[Math.floor(u * (l.length - 1))].toFixed(2);
    console.log(f.kind.padEnd(11), 'equal-area radius', Math.sqrt(area / Math.PI).toFixed(2), ' centre', cx.toFixed(2), cz.toFixed(2), ' x', q(ax, 0.02), q(ax, 0.98), ' z', q(az, 0.02), q(az, 0.98));
  }
}
