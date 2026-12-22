// The far-crowd mesh (LOD2) against the crowd mesh (LOD1), kind by kind: top row LOD1, bottom row LOD2, as the game's
// camera sees them from DIST metres (default 120, where the far mesh takes over).
//   DIST=120 node --import tsx tools/lightrender/shot.mts tools/horde/far.mts out.png 1920 1080
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { loadHordeAssetsNode } = await import('./assets-node.mts');
  const { makeSkinnedMaterial, animSourceFor } = await import('../../src/render/horde/skinned.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { getModel } = await import('../../src/render/horde/models.ts');
  const { RENDER_SCALE } = await import('../../src/render/horde/scale.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { models, anim } = await loadHordeAssetsNode();
  const D = Number(process.env.DIST ?? 120), scene = new THREE.Scene();
  scene.background = new THREE.Color(Number(process.env.BG ?? 0x241c18));
  scene.add(new THREE.HemisphereLight(0x7f9ccc, 0x2e2618, 1)); const sun = new THREE.DirectionalLight(0xffcf8a, 3); sun.position.set(-40, 60, 30); scene.add(sun);
  const kinds = ENEMY_TYPES.map((d) => d.kind), step = 7;
  kinds.forEach((kind, k) => {
    const md = models[kind], src = animSourceFor(anim.manifest.types, kind), ta = anim.manifest.types[src], t = k, big = ENEMY_TYPES[t].height * RENDER_SCALE[t] > 4;
    for (const lod of [1, 2]) {
      const base = md.lods[lod].geom, g = new THREE.InstancedBufferGeometry(), n = big ? 1 : 16, data = new Float32Array(n * 24);
      for (const a of Object.keys(base.attributes)) g.setAttribute(a, base.attributes[a]);
      g.setIndex(base.index); g.instanceCount = n;
      for (let i = 0; i < n; i++) {
        const r = clipRow(ta.clips.walk, (i * 0.618) % 1), o = i * 24, x = (k - (kinds.length - 1) / 2) * step + (big ? 0 : ((i % 4) - 1.5) * 1.4), z = (lod === 1 ? -7 : 7) + (big ? 0 : (Math.floor(i / 4) - 1.5) * 1.6);
        data.set([x, 0, z, 0.4, RENDER_SCALE[t], 0, 0, 0, 0, (i * 0.37) % 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, r, r, 0, 0], o);
      }
      const ib = new THREE.InstancedInterleavedBuffer(data, 24, 1);
      ['iPos', 'iMot', 'iSt', 'iElite', 'iX', 'iAnim'].forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
      const m = new THREE.Mesh(g, makeSkinnedMaterial({ spec: { ...getModel(t).spec, headK: 1, weaponK: 1 }, modelHeight: md.height, height: ENEMY_TYPES[t].height, anim: anim.textures[src], twoClips: false, far: lod === 2 }));
      m.frustumCulled = false; scene.add(m);
    }
  });
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900);
  camera.position.set(0, Math.sin(0.98) * D, Math.cos(0.98) * D); camera.lookAt(0, 0, 0);
  return { scene, camera };
};
