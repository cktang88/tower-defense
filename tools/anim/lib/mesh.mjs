// Merge a glb's skinned primitives into flat arrays (bind space) for previews: position, normal, skinIndex, skinWeight, colour.
import { readGltf } from './gltf.mjs';

const PART_COLOURS = [
  [/Head|Jaw/i, [0.86, 0.8, 0.66]], [/Eyes/i, [1.6, 0.55, 0.1]], [/Cloak|Cape/i, [0.32, 0.08, 0.06]],
  [/Arm/i, [0.8, 0.74, 0.6]], [/Leg/i, [0.72, 0.66, 0.54]], [/Body/i, [0.78, 0.72, 0.58]],
];

export function skinnedArrays(file) {
  const g = readGltf(file);
  const P = [], Nn = [], J = [], Wt = [], C = [], I = [];
  for (const n of g.nodes) {
    if (n.mesh === undefined || n.skin === undefined) continue;
    const col = (PART_COLOURS.find(([re]) => re.test(n.name)) ?? [null, [0.7, 0.7, 0.7]])[1];
    for (const pr of g.json.meshes[n.mesh].primitives) {
      const base = P.length / 3;
      const pos = g.accessor(pr.attributes.POSITION).data, nor = g.accessor(pr.attributes.NORMAL).data;
      const jo = g.accessor(pr.attributes.JOINTS_0).data, we = g.accessor(pr.attributes.WEIGHTS_0).data;
      for (let k = 0; k < pos.length; k++) { P.push(pos[k]); Nn.push(nor[k]); }
      for (let k = 0; k < jo.length; k++) { J.push(jo[k]); Wt.push(we[k]); }
      for (let k = 0; k < pos.length / 3; k++) C.push(...col);
      const idx = pr.indices !== undefined ? g.accessor(pr.indices).data : Array.from({ length: pos.length / 3 }, (_, k) => k);
      for (const v of idx) I.push(base + v);
    }
  }
  return { position: new Float32Array(P), normal: new Float32Array(Nn), skinIndex: new Uint16Array(J), skinWeight: new Float32Array(Wt), color: new Float32Array(C), index: new Uint32Array(I) };
}
