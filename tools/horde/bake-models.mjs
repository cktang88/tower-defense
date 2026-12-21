// Horde model bake: CC0 KayKit characters -> public/assets/models/horde/<kind>.glb
//
//   bash tools/horde/fetch.sh            # sources into tools/horde/.cache
//   node tools/horde/bake-models.mjs     # all types   (or: node tools/horde/bake-models.mjs goblin ogre)
//
// Per type: merges every part of the character (skinned parts, rigid parts parented to a joint, weapons on the
// hand slots) into ONE indexed primitive in the rig's bind space; samples the palette texture into vertex
// colour (KayKit textures are flat palette swatches, so this is lossless and removes the texture fetch);
// recolours (goblin skin green, imp red...), writes `_mat` = (roughness, metalness, emissive) per vertex and
// `_variant` (kit visibility, see material.ts); remaps JOINTS_0 to the joint order of the baked animation
// texture (public/assets/anim/manifest.json); and writes a decimated LOD1 for distant units (meshoptimizer).
// Output glbs have no skin node: the horde renderer skins from the anim texture itself.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readGlb, readAccessor, viewBytes, worldMatrices, inv4, mul4, xfPoint, xfDir } from './glb.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const C = path.join(HERE, '.cache');
const SK = path.join(C, 'kaykit-skeletons/addons/kaykit_character_pack_skeletons');
const AD = path.join(C, 'kaykit-adventurers/addons/kaykit_character_pack_adventures');
const MY = path.join(C, 'mystery');
// the shipped horde models are the sculpts from tools/monsters/build.mjs; this KayKit bake writes elsewhere
const OUT = process.env.KAYKIT_OUT ?? path.join(ROOT, 'tools/horde/.kaykit-out');
const MANIFEST = path.join(ROOT, 'public/assets/anim/manifest.json');

const skChar = (n) => path.join(SK, `Characters/gltf/${n}.glb`);
const skAsset = (n) => path.join(SK, `Assets/gltf/${n}.gltf`);
const adChar = (n) => path.join(AD, `Characters/gltf/${n}.glb`);
const adAsset = (n) => path.join(AD, `Assets/gltf/${n}.gltf`);
const my = (n) => path.join(MY, `${n}.glb`);

// ---- recolour helpers (linear rgb in, linear rgb out)
const hsv = ([r, g, b]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx > 0 ? d / mx : 0, mx];
};
const rgb = ([h, s, v]) => {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
};
/** Rule: pixels whose hue is in [h0,h1] and saturation >= s0 get hue `to`, saturation × sm, value × vm. */
const shift = (h0, h1, to, sm = 1, vm = 1, s0 = 0.12) => (c) => {
  const [h, s, v] = hsv(c);
  if (s < s0 || h < h0 || h > h1) return null;
  return rgb([to, Math.min(1, s * sm), Math.min(1, v * vm)]);
};
const grade = (sm = 1, vm = 1) => (c) => { const [h, s, v] = hsv(c); return rgb([h, Math.min(1, s * sm), v * vm]); };

// Each type: body parts (glb + optional mesh-name filters) + weapons attached to a joint.
// kit: instance kit bits (0..3) that show the part (default: every instance). See material.ts variant 10+mask.
const TYPES = {
  goblin: {
    parts: [{ file: my('Caveman'), skin: [shift(5, 45, 84, 0.95, 0.55), shift(46, 60, 75, 0.9, 0.7)] }],
    weapons: [
      { file: adAsset('dagger'), joint: 'handslot.r', kit: 0b0011 },
      { file: adAsset('axe_1handed'), joint: 'handslot.r', kit: 0b0100, scale: 0.85 },
      { file: skAsset('Skeleton_Blade'), joint: 'handslot.r', kit: 0b1000, scale: 0.8 },
    ],
    lod1: 0.18,
  },
  orc: {
    parts: [{ file: adChar('Barbarian'), skin: [shift(10, 40, 100, 0.9, 0.62)], post: grade(1.05, 0.92) }],
    weapons: [
      { file: adAsset('axe_2handed'), joint: 'handslot.r', kit: 0b0111 },
      { file: adAsset('shield_round_barbarian'), joint: 'handslot.l', kit: 0b1000 },
      { file: adAsset('axe_1handed'), joint: 'handslot.r', kit: 0b1000 },
    ],
    lod1: 0.15,
  },
  skeleton: {
    parts: [{ file: skChar('Skeleton_Warrior') }],
    weapons: [
      { file: skAsset('Skeleton_Blade'), joint: 'handslot.r', kit: 0b0111 },
      { file: skAsset('Skeleton_Axe'), joint: 'handslot.r', kit: 0b1000 },
      { file: skAsset('Skeleton_Shield_Small_A'), joint: 'handslot.l', kit: 0b0011 },
      { file: skAsset('Skeleton_Shield_Large_B'), joint: 'handslot.l', kit: 0b0100 },
    ],
    lod1: 0.15,
  },
  imp: {
    parts: [{ file: my('Tiefling'), skin: [shift(140, 260, 8, 1.1, 0.35)], post: grade(1.25, 0.85) }],
    weapons: [],
    lod1: 0.18,
  },
  ogre: {
    parts: [{ file: my('Werewolf_Wolf'), skin: [shift(0, 360, 28, 0.55, 0.75, 0.0)] }],
    weapons: [{ file: adAsset('axe_2handed'), joint: 'handslot.r', scale: 1.4 }],
    lod1: 0.18,
  },
  burrower: {
    parts: [{ file: my('Werewolf_Wolf'), post: grade(0.6, 0.55) }],
    weapons: [],
    lod1: 0.18,
  },
  shaman: {
    parts: [{ file: my('Necromancer') }],
    weapons: [{ file: skAsset('Skeleton_Staff'), joint: 'handslot.r' }],
    lod1: 0.18,
  },
  boss: {
    parts: [{ file: my('BlackKnight') }],
    weapons: [{ file: adAsset('sword_2handed'), joint: 'handslot.r', scale: 1.5 }],
    lod1: 0.25,
  },
  wraith: {
    parts: [{ file: skChar('Skeleton_Rogue'), post: grade(0.4, 1.05) }],
    weapons: [{ file: skAsset('Skeleton_Blade'), joint: 'handslot.r' }],
    lod1: 0.18,
  },
  juggernaut: {
    parts: [{ file: my('Skeleton_Golem') }],
    weapons: [],
    lod1: 0.2,
  },
};

const srgb2lin = (u) => { const c = u / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

function loadImage(g, file, texIndex) {
  const tex = g.json.textures?.[texIndex];
  if (!tex) return null;
  const im = g.json.images[tex.source];
  const bytes = im.bufferView !== undefined ? viewBytes(g, im.bufferView) : fs.readFileSync(path.join(path.dirname(file), decodeURIComponent(im.uri)));
  return PNG.sync.read(Buffer.from(bytes));
}
function sample(img, u, v) {
  const x = Math.min(img.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * img.width)));
  const y = Math.min(img.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * img.height)));
  const o = (y * img.width + x) * 4;
  return [srgb2lin(img.data[o]), srgb2lin(img.data[o + 1]), srgb2lin(img.data[o + 2])];
}

/** All triangles of one source file in the rig's bind space. Returns per-vertex arrays + joint NAMES. */
function extract(file, opts, jointWorldBind) {
  const g = readGlb(file);
  const { W, parent } = worldMatrices(g);
  const skin = g.json.skins?.[0];
  const jointNodes = skin ? skin.joints : [];
  // rebind to the rig: C_j = rigBindWorld_j * inverseBind_src_j (identity for KayKit medium characters; large-rig
  // characters get their body re-seated on the medium skeleton so the medium-rig animation texture drives them)
  const IBs = skin ? readAccessor(g, skin.inverseBindMatrices) : null;
  const corr = new Map();
  if (skin) skin.joints.forEach((ni, k) => corr.set(g.json.nodes[ni].name, mul4(jointWorldBind(g.json.nodes[ni].name), Array.from(IBs.subarray(k * 16, k * 16 + 16)))));
  const jointName = (ni) => g.json.nodes[ni].name;
  const out = { pos: [], nrm: [], col: [], mat: [], jn: [], jw: [], idx: [] };
  const images = new Map();
  g.json.nodes.forEach((node, ni) => {
    if (node.mesh === undefined) return;
    if (opts.exclude && opts.exclude.test(node.name ?? '')) return;
    const mesh = g.json.meshes[node.mesh];
    // rigid parts: nearest ancestor joint, transformed by their rest world matrix
    let rigidJoint = null, M = null;
    if (node.skin === undefined) {
      let p = parent[ni];
      while (p >= 0 && !jointNodes.includes(p)) p = parent[p];
      rigidJoint = p >= 0 ? jointName(p) : (opts.joint ?? 'root');
      M = p >= 0 ? mul4(jointWorldBind(rigidJoint), mul4(inv4(W[p]), W[ni])) : W[ni];
      if (opts.attachTo) M = mul4(jointWorldBind(opts.attachTo), mul4(opts.local ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], W[ni]));
    }
    for (const prim of mesh.primitives) {
      const P = readAccessor(g, prim.attributes.POSITION);
      const Nn = readAccessor(g, prim.attributes.NORMAL);
      const UV = prim.attributes.TEXCOORD_0 !== undefined ? readAccessor(g, prim.attributes.TEXCOORD_0) : null;
      const J = prim.attributes.JOINTS_0 !== undefined && node.skin !== undefined ? readAccessor(g, prim.attributes.JOINTS_0, false) : null;
      const Wt = prim.attributes.WEIGHTS_0 !== undefined && node.skin !== undefined ? readAccessor(g, prim.attributes.WEIGHTS_0) : null;
      const mat = g.json.materials?.[prim.material ?? -1] ?? {};
      const pbr = mat.pbrMetallicRoughness ?? {};
      const texI = pbr.baseColorTexture?.index;
      let img = null;
      if (texI !== undefined) { if (!images.has(texI)) images.set(texI, loadImage(g, file, texI)); img = images.get(texI); }
      const base = (pbr.baseColorFactor ?? [1, 1, 1, 1]).slice(0, 3);
      const ef = mat.emissiveFactor ?? [0, 0, 0];
      const emis = /glow/i.test(mat.name ?? '') || Math.max(...ef) > 0.5 ? 1 : 0;
      // KayKit ships roughness 0.5: too glossy from the top-down camera (sky reflections wash dark armour pale)
      const rough = Math.max(0.85, pbr.roughnessFactor ?? 1), metal = pbr.metallicFactor ?? 0;
      const v0 = out.pos.length / 3;
      const nv = P.length / 3;
      for (let i = 0; i < nv; i++) {
        let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = [Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]];
        if (M) { p = xfPoint(M, ...p); n = xfDir(M, ...n); }
        else if (J && Wt) {
          const q = [0, 0, 0], m = [0, 0, 0];
          for (let k = 0; k < 4; k++) {
            const w = Wt[i * 4 + k]; if (!w) continue;
            const Cj = corr.get(jointName(jointNodes[J[i * 4 + k]]));
            const a = xfPoint(Cj, ...p), b = xfDir(Cj, ...n);
            for (let c = 0; c < 3; c++) { q[c] += a[c] * w; m[c] += b[c] * w; }
          }
          p = q; n = m;
        }
        const nl = Math.hypot(...n) || 1;
        out.pos.push(...p); out.nrm.push(n[0] / nl, n[1] / nl, n[2] / nl);
        let c = img && UV ? sample(img, UV[i * 2], UV[i * 2 + 1]) : [srgb2lin(base[0] * 255), srgb2lin(base[1] * 255), srgb2lin(base[2] * 255)];
        if (img) c = [c[0] * base[0], c[1] * base[1], c[2] * base[2]];
        if (emis && img) c = c.map((x) => Math.max(x, 0.05));
        for (const rule of opts.skin ?? []) { const r = rule(c); if (r) { c = r; break; } }
        if (opts.post) c = opts.post(c);
        out.col.push(...c);
        out.mat.push(rough, metal, emis);
        if (J && Wt) {
          for (let k = 0; k < 4; k++) { out.jn.push(jointName(jointNodes[J[i * 4 + k]])); out.jw.push(Wt[i * 4 + k]); }
        } else {
          out.jn.push(rigidJoint, rigidJoint, rigidJoint, rigidJoint); out.jw.push(1, 0, 0, 0);
        }
      }
      const I = prim.indices !== undefined ? readAccessor(g, prim.indices, false) : Uint32Array.from({ length: nv }, (_, i) => i);
      for (let i = 0; i < I.length; i++) out.idx.push(I[i] + v0);
    }
  });
  return out;
}

/** Rest world matrix of a joint of the rig (inverse of its inverse-bind matrix). */
function rigBind(rigFile) {
  const g = readGlb(rigFile);
  const skin = g.json.skins[0];
  const IB = readAccessor(g, skin.inverseBindMatrices);
  const map = new Map();
  skin.joints.forEach((ni, k) => map.set(g.json.nodes[ni].name, inv4(Array.from(IB.subarray(k * 16, k * 16 + 16)))));
  return (name) => { const m = map.get(name); if (!m) throw new Error(`rig has no joint ${name}`); return m; };
}

async function bake(kind, manifest) {
  const cfg = TYPES[kind];
  // every horde model is on KayKit Rig_Medium; joint order follows the manifest's rig_medium entries
  const ta0 = manifest.types[kind];
  const ta = ta0?.rig === 'rig_medium' ? ta0 : Object.values(manifest.types).find((t) => t.rig === 'rig_medium');
  if (!ta) throw new Error(`manifest has no rig_medium type`);
  const jointIndex = new Map(ta.jointNames.map((n, i) => [n, i]));
  const bind = rigBind(skChar('Skeleton_Minion')); // rig_medium bind (identical across KayKit medium characters)
  const all = { pos: [], nrm: [], col: [], mat: [], jn: [], jw: [], idx: [], vis: [] };
  const add = (part, kitMask) => {
    const o = all.pos.length / 3;
    for (const k of ['pos', 'nrm', 'col', 'mat', 'jn', 'jw']) for (const x of part[k]) all[k].push(x);
    for (const i of part.idx) all.idx.push(i + o);
    const n = part.pos.length / 3;
    for (let i = 0; i < n; i++) all.vis.push(kitMask === undefined ? 0 : 10 + kitMask);
  };
  for (const p of cfg.parts) add(extract(p.file, p, bind), p.kit);
  for (const w of cfg.weapons) {
    const s = w.scale ?? 1;
    const local = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
    add(extract(w.file, { attachTo: w.joint, local, joint: w.joint, post: cfg.parts[0].post }, bind), w.kit);
  }
  const nv = all.pos.length / 3;
  const position = Float32Array.from(all.pos), normal = Float32Array.from(all.nrm);
  const color = Float32Array.from(all.col), mat = Float32Array.from(all.mat), variant = Float32Array.from(all.vis);
  const joints = new Uint8Array(nv * 4), weights = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    let s = 0;
    for (let k = 0; k < 4; k++) {
      const name = all.jn[i * 4 + k], w = all.jw[i * 4 + k];
      const j = jointIndex.get(name);
      if (j === undefined) { if (w > 0) throw new Error(`${kind}: joint ${name} not in anim manifest`); continue; }
      joints[i * 4 + k] = j; weights[i * 4 + k] = w; s += w;
    }
    for (let k = 0; k < 4; k++) weights[i * 4 + k] /= s || 1;
  }
  const index = Uint32Array.from(all.idx);
  // LOD1: sloppy-free attribute-aware simplification is overkill for palette colours: weld by position only
  await MeshoptSimplifier.ready;
  const target = Math.max(300, Math.floor((index.length * cfg.lod1) / 3) * 3);
  let lod1 = MeshoptSimplifier.simplify(index, position, 3, target, 0.05, ['LockBorder'])[0];
  if (lod1.length > target * 1.6) lod1 = MeshoptSimplifier.simplifySloppy(index, position, 3, null, target, 0.08)[0];
  // compact storage: colour / weights / material as normalized bytes (glTF allows these), variant as a byte
  const u8n = (a) => Uint8Array.from(a, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
  const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const pad4 = (a, c) => { const o = new Uint8Array((a.length / c) * 4); for (let i = 0; i < a.length / c; i++) for (let k = 0; k < c; k++) o[i * 4 + k] = a[i * c + k]; return o; };
  // weights: round to bytes summing to exactly 255
  const w8 = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) { let s = 0; for (let k = 1; k < 4; k++) { w8[i * 4 + k] = Math.round(weights[i * 4 + k] * 255); s += w8[i * 4 + k]; } w8[i * 4] = 255 - s; }
  const attrs = {
    POSITION: { array: position, type: 'VEC3' }, NORMAL: { array: normal, type: 'VEC3' },
    // colour stored sRGB-encoded in bytes (8-bit linear bands in the darks); the loader decodes to linear float
    COLOR_0: { array: pad4(u8n(Array.from(color, lin2srgb)), 3), type: 'VEC4', normalized: true },
    JOINTS_0: { array: joints, type: 'VEC4' }, WEIGHTS_0: { array: w8, type: 'VEC4', normalized: true },
    _MAT: { array: pad4(u8n(mat), 3), type: 'VEC4', normalized: true }, _VARIANT: { array: pad4(Uint8Array.from(variant), 1), type: 'VEC4' },
  };
  // compact LOD1 vertex set
  const remap = new Int32Array(nv).fill(-1); let n1 = 0;
  for (const i of lod1) if (remap[i] < 0) remap[i] = n1++;
  const pick = (a, c) => { const o = new a.constructor(n1 * c); for (let i = 0; i < nv; i++) if (remap[i] >= 0) for (let k = 0; k < c; k++) o[remap[i] * c + k] = a[i * c + k]; return o; };
  const attrs1 = Object.fromEntries(Object.entries(attrs).map(([k, a]) => [k, { ...a, array: pick(a.array, { VEC3: 3, VEC4: 4, SCALAR: 1 }[a.type]) }]));
  const index1 = Uint32Array.from(lod1, (i) => remap[i]);
  const small = (ix, n) => (n < 65536 ? Uint16Array.from(ix) : ix);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${kind}.glb`);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < position.length; i += 3) { minY = Math.min(minY, position[i]); maxY = Math.max(maxY, position[i]); }
  writeGlbOut(file, [
    { name: `${kind}_lod0`, attributes: attrs, indices: small(index, nv) },
    { name: `${kind}_lod1`, attributes: attrs1, indices: small(index1, n1) },
  ], { colorEncoding: 'srgb', kind, rig: ta.rig, joints: ta.jointNames.length, height: maxY - minY, sources: [...cfg.parts.map((p) => path.basename(p.file)), ...cfg.weapons.map((w) => path.basename(w.file))] });
  console.log(`${kind.padEnd(11)} lod0 ${(index.length / 3).toString().padStart(6)} tris ${nv} verts | lod1 ${(index1.length / 3).toString().padStart(5)} tris | h ${(maxY - minY).toFixed(2)} | ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

import { writeGlb as writeGlbOut } from './glb.mjs';

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const done = [];
for (const kind of Object.keys(TYPES)) if (!want.length || want.includes(kind)) { await bake(kind, manifest); done.push(kind); }
// glTF-Transform pass: weld identical vertices, then reorder for vertex-cache locality (npx @gltf-transform/cli)
if (!process.argv.includes('--no-transform')) {
  const { execFileSync } = await import('node:child_process');
  for (const kind of done) {
    const f = path.join(OUT, `${kind}.glb`), tmp = f + '.tmp.glb';
    try {
      execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'weld', f, tmp], { stdio: 'pipe' });
      execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'reorder', tmp, f], { stdio: 'pipe' });
      fs.rmSync(tmp, { force: true });
    } catch (e) { console.warn(`gltf-transform skipped for ${kind}: ${String(e).split('\n')[0]}`); fs.rmSync(tmp, { force: true }); }
  }
  console.log(`gltf-transform weld + reorder: ${done.length} files`);
}
