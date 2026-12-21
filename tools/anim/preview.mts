// Gait preview (lightrender, no browser): every monster type walking left→right at its sim speed on a grid floor,
// with footprints stamped at each baked heel strike. Feet that sit on their prints across frames = no foot sliding.
//   node --import tsx tools/lightrender/shot.mts tools/anim/preview.mts out.png 640 900
//   env: ANIM_TYPES=goblin,ogre  ANIM_FRAMES=4  ANIM_DT=0.12  ANIM_SPEED=1 (× sim speed)  ANIM_VIEW=side|three
//        ANIM_ROLE=death (one-shot strip: frames evenly over the clip, in place)  ANIM_DIR=<dir with manifest.json + bins>
import type * as TW from 'three/webgpu';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');

export default async (THREE: typeof TW, TSL: typeof import('three/tsl')) => {
  const { animSkin, makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { clipRow } = await import('../../src/render/horde/anim/format.ts');
  const { gaitPlayback, setBakedStride, GAIT } = await import('../../src/render/horde/anim/gait.ts');
  const { ENEMY_TYPES, ENEMY_INDEX } = await import('../../src/sim/enemies.ts');
  const { skinnedArrays } = await import('./lib/mesh.mjs');
  const { RIGS } = await import('./config.mjs');
  const DIR = process.env.ANIM_DIR ?? path.join(ROOT, 'public/assets/anim');
  const ROLE = process.env.ANIM_ROLE;
  const man = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
  const kinds: string[] = (process.env.ANIM_TYPES ?? 'goblin,orc,skeleton,shaman,burrower,ogre,juggernaut,boss,imp,wraith').split(',');
  const NF = Number(process.env.ANIM_FRAMES ?? 4), DT = Number(process.env.ANIM_DT ?? 0.12), SPK = Number(process.env.ANIM_SPEED ?? 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x24262c);
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x3a3028, 1.4));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(-6, 14, 10); scene.add(sun);
  // grid floor: 1 m lines
  const { vec3, fract, positionWorld, step, max, mix, float } = TSL as any;
  const fm = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const gx = fract(positionWorld.x), gz = fract(positionWorld.z);
  const line = max(step(0.97, gx), step(0.97, gz));
  fm.colorNode = mix(vec3(0.2, 0.19, 0.17), vec3(0.42, 0.4, 0.36), line.mul(float(1)));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), fm); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const geoms = new Map<string, any>();
  const rigGeo = (rig: string) => {
    if (!geoms.has(rig)) geoms.set(rig, skinnedArrays(RIGS[rig].file));
    return geoms.get(rig);
  };
  type Inst = { t: number; kind: string; mesh: TW.Mesh; anim: Float32Array; attr: TW.BufferAttribute; st: { phase: number; run: number }; z: number; scale: number; y: number; x0: number };
  const insts: Inst[] = [];
  let zLane = 0;
  const printMat = new THREE.MeshBasicNodeMaterial({ color: 0xff4a1a });
  for (const kind of kinds) {
    const ta = man.types[kind];
    if (!ta) continue;
    const t = ENEMY_INDEX[kind as keyof typeof ENEMY_INDEX];
    const walk = ta.clips.walk, run = ta.clips.run ?? walk;
    setBakedStride(t, { walk: walk.strideN ?? 0, run: run.strideN ?? 0 });
    const bin = fs.readFileSync(path.join(DIR, ta.bin));
    const half = new Uint16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const tex = makeAnimTexture(ta.rows, ta.width, half);
    const a = rigGeo(ta.rig);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(a.color, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(a.skinWeight, 4));
    const anim = new Float32Array(a.position.length / 3 * 4);
    const attr = new THREE.BufferAttribute(anim, 4);
    g.setAttribute('iAnim', attr); // per-vertex copy of the per-instance value (preview only; the game uses instanced attributes)
    g.setIndex(new THREE.BufferAttribute(a.index, 1));
    const sk = animSkin(tex);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, vertexColors: true });
    m.positionNode = sk.position; m.normalNode = sk.normal;
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    const H = ta.renderHeight, scale = H / ta.modelHeight;
    mesh.scale.setScalar(scale);
    mesh.rotation.y = Math.PI / 2; // model +Z → world +X
    const fly = GAIT[t].loco === 'fly' || GAIT[t].loco === 'float';
    const y = fly ? H * 0.5 : 0;
    zLane -= Math.max(2.2, H * 0.55);
    mesh.position.set(0, y, zLane);
    scene.add(mesh);
    insts.push({ t, kind, mesh, anim, attr, st: { phase: 0, run: 0 }, z: zLane, scale: 1, y, x0: 0 });
    zLane -= Math.max(2.2, H * 0.55);
  }
  // simulate: distance-matched gait from t = 0; stamp a footprint at each heel strike (planted ankle world xz)
  const step60 = 1 / 60;
  const states = insts.map((I) => ({ x: 0, prev: 0 }));
  const sampleAt: Record<number, { x: number; row: number[] }[]> = {};
  const T0 = 1.0;
  const times = Array.from({ length: NF }, (_, f) => T0 + f * DT);
  const tEnd = times[times.length - 1] + 1e-6;
  insts.forEach((I, k) => {
    const ta = man.types[I.kind];
    const walk = ta.clips.walk, run = ta.clips.run ?? walk;
    const v = ENEMY_TYPES[I.t].speed * SPK;
    let x = 0, tt = 0, prevPhase = 0, fi = 0;
    sampleAt[k] = [];
    while (tt <= tEnd) {
      const o = gaitPlayback(I.t, v, step60, 0, 1, I.st);
      x += v * step60; tt += step60;
      // heel strikes crossed this step → footprint at the planted ankle (root offset + body x)
      for (const ff of walk.footfalls ?? []) {
        const crossed = prevPhase <= o.phase ? ff > prevPhase && ff <= o.phase : ff > prevPhase || ff <= o.phase;
        if (!crossed || !walk.ankles) continue;
        const fr = Math.round(ff * (walk.frames - 1));
        const an = walk.ankles[fr];
        const side = walk.contactL[fr] && !walk.contactL[(fr + walk.frames - 2) % (walk.frames - 1)] ? 0 : 3;
        const H = ta.renderHeight;
        const pm = new THREE.Mesh(new THREE.BoxGeometry(H * 0.09, 0.02, H * 0.05), printMat);
        pm.position.set(x + an[side + 2] * H, 0.01, I.z - an[side] * H);
        scene.add(pm);
      }
      prevPhase = o.phase;
      while (fi < times.length && tt >= times[fi]) {
        const rA = clipRow(walk, o.phase), rB = clipRow(run, o.phase);
        sampleAt[k].push({ x, row: [rA, rB, o.blend, 0] });
        fi++;
      }
    }
    void states;
    const clip = ROLE ? ta.clips[ROLE] : undefined;
    if (clip) sampleAt[k] = times.map((_t, f) => { const r = clipRow(clip, f / Math.max(1, NF - 1)); return { x: 0, row: [r, r, 0, 0] }; });
  });
  const view = process.env.ANIM_VIEW ?? (insts.length === 1 ? 'side' : 'three');
  const depth = -zLane, maxH = Math.max(...insts.map((I) => man.types[I.kind].renderHeight));
  // side view (one type): frame ~2.4 strides wide around the body; three-quarter view (many types): whole lineup
  const half = view === 'side' ? maxH * 0.75 : Math.max(depth * 0.5, maxH) * 0.62 + 1;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 800);
  const zc = zLane * 0.5, ty = (view === 'side' ? maxH * 0.55 : maxH * 0.3) + (insts.length === 1 ? insts[0].y : 0);
  const aim = (x: number) => { if (view === 'side') camera.position.set(x + maxH * 0.25, ty + maxH * 0.35, zc + 100); else camera.position.set(x - 25, ty + 60, zc + 90); camera.lookAt(x, ty, zc); };
  aim(0);
  const frames = times.map((tm, f) => ({
    t: tm,
    before: () => {
      insts.forEach((I, k) => {
        const s = sampleAt[k][f]; if (!s) return;
        I.mesh.position.x = s.x;
        for (let q = 0; q < I.anim.length; q += 4) { I.anim[q] = s.row[0]; I.anim[q + 1] = s.row[1]; I.anim[q + 2] = s.row[2]; I.anim[q + 3] = 0; }
        I.attr.needsUpdate = true;
      });
      // follow the horde: keep the camera centred on the mean body x
      const mx = insts.reduce((acc, _I, k) => acc + (sampleAt[k][f]?.x ?? 0), 0) / insts.length;
      aim(mx);
    },
  }));
  return { scene, camera, frames };
};
