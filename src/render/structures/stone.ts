// The great stone of the Boulder Cradle: one shape for the one waiting in the cradle and the one rolling down the road.
import * as THREE from 'three/webgpu';

const wave = (x: number, y: number, z: number) => Math.sin(x * 2.1 + 1.3) * Math.sin(y * 2.7 + 0.4) * Math.sin(z * 2.3 + 2.1);
/**
 * A stone of radius 1: round enough to roll, hewn into flat faces, chipped here and there. Colours are shades of grey to
 * multiply with, darker in the chips and seams.
 */
export function stoneGeo(detail = 5): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position') as THREE.BufferAttribute, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
  // the mason's flats: directions spread evenly, each cut a little deeper or shallower
  const cuts: { d: THREE.Vector3; at: number }[] = [];
  for (let k = 0; k < 34; k++) { const y = 1 - (2 * k + 1) / 34, r = Math.sqrt(1 - y * y), a = k * 2.39996; cuts.push({ d: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), at: 0.955 + 0.03 * Math.sin(k * 5.3) }); }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1.03, second = 1.03;
    for (const c of cuts) { const q = v.dot(c.d); if (q > 0.2) { const e = c.at / q; if (e < r) { second = r; r = e; } else if (e < second) second = e; } }
    const seam = Math.max(0, 1 - (second - r) * 22), chip = Math.max(0, wave(v.x * 2.2, v.y * 2.2, v.z * 2.2) - 0.35) * 0.16;
    r -= chip + seam * 0.006;
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
    const s = 0.86 + 0.16 * wave(v.x * 3.1 + 2, v.y * 3.7, v.z * 3.3) - chip * 3.2 + seam * 0.16;
    col[i * 3] = s; col[i * 3 + 1] = s * 0.985; col[i * 3 + 2] = s * 0.95;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
