// Shared node materials for towers and the fortress. One material serves every tower: per-object
// state (heat, disabled, firing flash, selection) is read from `mesh.userData.st` via onObjectUpdate,
// so 80 towers share one shader program and differ only in uniforms.
import { shine } from '../lamps';
import * as THREE from 'three/webgpu';
import {
  attribute, vertexColor, normalWorld, uniform, float, vec3, mix, sin, cos, positionLocal, normalView,
  positionViewDirection, fwidth, mx_noise_float, smoothstep, max, min, abs, atan, fract, length, step, pow, frontFacing,
  texture, vec2, normalLocal, transformNormalToView, dFdx, dFdy, renderGroup } from 'three/tsl';
import { ss } from '../fx/tslutil';
import { assetUrl } from './kit';

// CC0 Poly Haven detail atlas (stone | wood | metal; R = luminance detail, GB = normal xy), packed by
// tools/structures-textures.py. Sampled triplanar in object space on every structure surface.
let detailTex: THREE.Texture | null = null;
/** Supply the detail atlas directly (plain Node has no image decoder: tools/lightrender passes a DataTexture). */
export function setDetailTexture(tex: THREE.Texture) { detailTex = tex; }
function detailTexture(): THREE.Texture {
  if (detailTex) return detailTex;
  detailTex = new THREE.TextureLoader().load(assetUrl('assets/textures/structures/detail.webp'));
  detailTex.colorSpace = THREE.NoColorSpace;
  detailTex.anisotropy = 4;
  detailTex.generateMipmaps = true;
  detailTex.minFilter = THREE.LinearMipmapLinearFilter;
  return detailTex;
}
/** Strength of the PBR detail layer (0 = off). */
export const uDetail = uniform(1);

/** Strength of the shadow fill term (1 = default). */
export const uFill = uniform(1);
/** Global structure time (seconds). Advanced by TowerRenderer.sync / fortress.update. */
export const uTime = uniform(0).setGroup(renderGroup);

/** The metal finish won with Goals (render/looks.ts): its colour, and 1 when one is worn. Towers only. */
export const uFinish = uniform(new THREE.Vector4(0, 0, 0, 0));

/** Per-object state read by the shared materials. Assign the same object to every mesh of a tower. */
export interface StructState {
  heat: number; // 0..1
  over: number; // 0/1 overclock
  disabled: number; // 0/1
  fire: number; // 0..1 firing pulse
  sel: number; // 0 none, 0.5 hover, 1 selected
  phase: number; // per-instance random phase
  lv: number; // emissive boost (towers: grows with level; 0 = neutral)
  dmg: number; // 0..1 siege damage: cracks + scorch
  wreck: number; // 0/1 wrecked: upper body collapses onto a smouldering stump, glow dies
  cut: number; // local height of the wrecked stump top (only read while wreck = 1)
  outline: number; // 0..1 silhouette rim (towers) so shapes read against the ground at game distance
}
export const newState = (): StructState => ({ heat: 0, over: 0, disabled: 0, fire: 0, sel: 0, phase: Math.random() * 10, lv: 0, dmg: 0, wreck: 0, cut: 1e4, outline: 0 });

type Frame = { object?: THREE.Object3D | null };
const st = (k: keyof StructState) =>
  uniform(0).onObjectUpdate((f: Frame) => ((f.object?.userData.st as StructState | undefined)?.[k] ?? 0));

const sHeat = st('heat'), sOver = st('over'), sDis = st('disabled'), sFire = st('fire'), sSel = st('sel'), sPhase = st('phase'), sLv = st('lv');
const sDmg = st('dmg'), sWreck = st('wreck'), sCut = st('cut'), sOutline = st('outline');

const aMat = attribute('mat', 'vec4');
const aE = attribute('ecol', 'vec4');

function rim(power = 3) {
  return float(1).sub(abs(normalView.dot(positionViewDirection))).max(0).pow(power);
}

let structMat: THREE.MeshStandardNodeMaterial | null = null;
let wreckMat: THREE.MeshStandardNodeMaterial | null = null;
/** The one opaque material for all merged structure geometry. `wrecked` = the variant a wrecked tower
 *  swaps to (same draw calls): everything above a jagged break line is cut away, leaving an open,
 *  double-sided broken shaft whose charred inside smoulders. */
export function structureMaterial(wrecked = false): THREE.MeshStandardNodeMaterial {
  if (!wrecked && structMat) return structMat;
  if (wrecked && wreckMat) return wreckMat;
  const m = new THREE.MeshStandardNodeMaterial();
  const p = positionLocal;
  // cloth sway (ecol.w = weight)
  const t = uTime.add(sPhase);
  const sway = vec3(
    sin(t.mul(2.1).add(p.y.mul(2.3)).add(p.x)).mul(0.6).add(0.35),
    0,
    cos(t.mul(1.7).add(p.y.mul(1.9)).add(p.z)).mul(0.5),
  ).mul(aE.w);
  m.positionNode = p.add(sway);
  // wrecked break line: jagged, with a few deep notches
  const jc = sCut.add(mx_noise_float(vec3(p.x.mul(1.6), 0, p.z.mul(1.6))).mul(0.8)).add(mx_noise_float(vec3(p.x.mul(5), 3, p.z.mul(5))).mul(0.25));
  // painterly surface breakup: two octaves of noise on the albedo
  const n1 = mx_noise_float(p.mul(1.7));
  const n2 = mx_noise_float(p.mul(7.3));
  const grime = float(0.9).add(n1.mul(0.16)).add(n2.mul(0.07));
  const soot = mix(float(1), float(0.45), max(sDis, sWreck.mul(0.7)));
  // weathering on non-metals: large warm/cool stone patches, vertical rain/soot streaks, damp moss at the foot
  const stoneK = float(1).sub(aMat.y).mul(float(1).sub(aMat.z.min(1)));
  const big = mx_noise_float(p.mul(0.21)).mul(0.5).add(0.5);
  const tint = mix(vec3(0.94, 0.96, 1.0), vec3(1.03, 1.0, 0.95), big);
  const streak = smoothstep(0.2, 0.75, mx_noise_float(vec3(p.x.mul(3.1), p.y.mul(0.22), p.z.mul(3.1)))).mul(0.24);
  const moss = ss(1.6, 0.2, p.y).mul(smoothstep(0.0, 0.5, n1)).mul(0.55);
  const weathered = mix(vertexColor().mul(tint).mul(float(1).sub(streak)), vec3(0.16, 0.2, 0.1), moss.mul(aMat.x.greaterThan(0.8).select(1, 0)));
  const w0 = mix(vertexColor(), weathered, stoneK);
  const lum = w0.x.mul(0.3).add(w0.y.mul(0.55)).add(w0.z.mul(0.15));
  const desat = mix(w0, vec3(lum.mul(1.02), lum, lum.mul(0.96)), stoneK.mul(0.3));
  // siege damage: thin dark cracks in the masonry and broad scorch patches
  const dmgK = max(sDmg, sWreck);
  const ridge = float(1).sub(abs(mx_noise_float(vec3(p.x.mul(2.4), p.y.mul(1.2), p.z.mul(2.4)))));
  const crack = smoothstep(0.93, 0.98, ridge).mul(dmgK.mul(0.8)).mul(stoneK.max(0.3));
  // scorch: soot streaks running up the masonry (stretched vertically)
  const scorch = smoothstep(0.05, 0.55, mx_noise_float(vec3(p.x.mul(1.1), p.y.mul(0.16), p.z.mul(1.1)).add(sPhase))).mul(dmgK).mul(0.65);
  // ---- PBR detail (triplanar, object space, ~1.4 m tiles): stone | wood | metal cell picked per vertex
  const vc = vertexColor();
  const woodK = smoothstep(0.45, 0.6, vc.x.sub(vc.z).div(vc.x.add(0.01)));
  const cell = aMat.y.greaterThan(0.5).select(2, woodK.greaterThan(0.5).select(1, 0));
  const dq = p.mul(0.72);
  const nl = normalLocal;
  const wN = pow(abs(nl), vec3(4));
  const wT = wN.div(wN.x.add(wN.y).add(wN.z).add(0.0001));
  const dTex = detailTexture();
  const samp = (uvp: ReturnType<typeof vec2>) => {
    const u = fract(uvp.x).add(cell).div(3);
    return texture(dTex, vec2(u, fract(uvp.y))).grad(dFdx(uvp).mul(vec2(1 / 3, 1)), dFdy(uvp).mul(vec2(1 / 3, 1)));
  };
  const sX = samp(vec2(dq.z, dq.y)), sY = samp(vec2(dq.x, dq.z)), sZ = samp(vec2(dq.x, dq.y));
  // from afar, where a pixel is wider than a chisel mark, grain and mirrors only glitter: metal goes dull and stone smooth (nothing changes up to zoom 70 or so)
  const afar = smoothstep(0.05, 0.075, length(fwidth(p)).mul(0.7)).mul(step(0.001, sOutline));
  const dK = uDetail.mul(afar.oneMinus()).mul(float(1).sub(aMat.z.min(1)));
  const dLum = sX.x.mul(wT.x).add(sY.x.mul(wT.y)).add(sZ.x.mul(wT.z)).sub(0.5).mul(2.2).mul(dK);
  const tX = sX.yz.mul(2).sub(1), tY = sY.yz.mul(2).sub(1), tZ = sZ.yz.mul(2).sub(1);
  const pert = vec3(0, tX.y, tX.x).mul(wT.x).add(vec3(tY.x, 0, tY.y).mul(wT.y)).add(vec3(tZ.x, tZ.y, 0).mul(wT.z));
  m.normalNode = transformNormalToView(nl.add(pert.mul(dK.mul(0.85))).normalize());
  // worn finish: the metal parts keep their light and dark, in the colour of the new metal
  const vLum = desat.x.mul(0.3).add(desat.y.mul(0.55)).add(desat.z.mul(0.15));
  const finK = uFinish.w.mul(smoothstep(0.3, 0.6, aMat.y)).mul(step(0.001, sOutline));
  const metalled = mix(desat, uFinish.xyz.mul(vLum.mul(2).add(0.75).min(1.4)), finK.mul(0.9));
  // pale marble of the high levels keeps its shape: in the sun it would sit at the top of the tone curve, and any light beside it would make it white
  const pale = metalled.x.mul(0.3).add(metalled.y.mul(0.55)).add(metalled.z.mul(0.15)), calm = mix(float(1), min(pale, pale.sub(0.26).mul(0.3).add(0.26)).div(pale.max(0.01)), stoneK);
  const albedo = metalled.mul(calm).mul(grime).mul(soot).mul(float(1).sub(crack.mul(0.85))).mul(float(1).sub(scorch)).mul(float(1).add(dLum));
  m.colorNode = albedo;
  m.roughnessNode = aMat.x.add(n2.mul(0.06)).sub(dLum.mul(0.25)).clamp(mix(0.2, 0.7, afar), 1);
  m.metalnessNode = aMat.y.mul(float(1).sub(finK.mul(0.45))); // a worn finish shows its own colour, not only the sky's
  // emissive: runes/crystals pulse softly; firing flashes; disabled sputters
  const pulse = float(0.82).add(sin(uTime.mul(2.4).add(p.y.mul(1.6)).add(sPhase)).mul(0.18));
  const sputter = max(0, sin(uTime.mul(23)).mul(sin(uTime.mul(7.3)))).mul(0.5).add(0.06);
  const alive = mix(float(1), sputter, sDis);
  const boost = float(1).add(sFire.mul(1.3)).add(sOver.mul(0.35)).add(sLv);
  const eRaw = aE.xyz.mul(aMat.z).mul(pulse).mul(alive).mul(boost).mul(float(1).sub(sWreck));
  // crystals/crowns: keep the hue (push pale glows toward their element colour) and cap the peak
  // channel at ~2.2 so bright parts bloom as coloured crackle, never a white blob
  const ePeak = max(max(eRaw.x, eRaw.y), max(eRaw.z, 0.0001));
  const eLum = eRaw.x.mul(0.3).add(eRaw.y.mul(0.55)).add(eRaw.z.mul(0.15));
  const eSat = max(mix(vec3(eLum), eRaw, 1.35), vec3(0));
  const eBase = eSat.mul(float(2.2).div(ePeak).min(1));
  // a few dull embers along the broken rim of a wrecked stump (low, not a flame)
  const rimK = ss(0.45, 0.0, jc.sub(p.y)).mul(sWreck);
  const embers = smoothstep(0.45, 0.8, mx_noise_float(vec3(p.x.mul(4.1), p.y.mul(4.1), p.z.mul(4.1).add(uTime.mul(0.3)))));
  const eSmoulder = vec3(1.0, 0.28, 0.05).mul(rimK.mul(embers)).mul(float(0.45).add(sin(uTime.mul(3.1).add(p.x.mul(5))).mul(0.15)));
  // red-hot vents
  const h = sHeat.mul(sHeat);
  const hotCol = mix(vec3(0.9, 0.08, 0.01), vec3(1.0, 0.55, 0.12), sHeat);
  const flick = float(0.8).add(mx_noise_float(vec3(p.x.mul(3), p.y.mul(3).sub(uTime.mul(2)), p.z.mul(3))).mul(0.4));
  const eHeat = hotCol.mul(aMat.w).mul(h).mul(flick).mul(4).add(hotCol.mul(aMat.y).mul(h).mul(0.25));
  // selection rim
  const eSel = vec3(1.0, 0.78, 0.38).mul(rim(2.5)).mul(sSel).mul(0.9);
  // soft fill (sky from above, warm forge/torch bounce from below) so masonry in shadow keeps its form
  // at game distance; kept well below the bloom threshold
  const ny = normalWorld.y;
  const fill = mix(vec3(0.085, 0.078, 0.068), vec3(0.065, 0.07, 0.08), ny.mul(0.5).add(0.5)).mul(float(1).sub(aMat.y.mul(0.7)));
  // faint rim light on masonry so silhouettes (and rubble) separate from the ground in dim light
  const eRim = albedo.mul(rim(3)).mul(stoneK).mul(0.22).mul(uFill).mul(afar.oneMinus())
    // towers: a cool-warm silhouette rim (kept well under the bloom threshold) to cut the shape out of the ground
    .add(mix(vec3(0.75, 0.8, 0.9), vec3(1.0, 0.9, 0.75), normalWorld.y.mul(0.5).add(0.5)).mul(smoothstep(0.45, 0.95, rim(1.5))).mul(sOutline).mul(0.32).mul(afar.mul(0.6).oneMinus())); // on a hundred facets smaller than a pixel it is only speckle
  m.emissiveNode = eBase.mul(shine as any).add(eHeat).add(eSmoulder).add(eSel).add(eRim).add(albedo.mul(fill).mul(uFill));
  if (wrecked) {
    m.side = THREE.DoubleSide;
    m.alphaTest = 0.5;
    m.opacityNode = p.y.greaterThan(jc).select(0, 1);
    // the inside of the shell is charred black
    m.colorNode = mix(vec3(0.045, 0.04, 0.036), vec3(albedo), frontFacing.select(1, 0));
    wreckMat = m;
  } else structMat = m;
  return m;
}

let ghostMat: THREE.MeshBasicNodeMaterial | null = null;
export const uGhostValid = uniform(1);
/** Translucent holographic material for the placement ghost. */
export function ghostMaterial(): THREE.MeshBasicNodeMaterial {
  if (ghostMat) return ghostMat;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const col = mix(vec3(1.0, 0.18, 0.12), vec3(0.35, 1.0, 0.6), uGhostValid);
  const scan = smoothstep(0.75, 1.0, fract(positionLocal.y.mul(2.5).sub(uTime.mul(1.2)))).mul(0.5);
  const r = rim(2);
  m.colorNode = col.mul(float(0.35).add(r.mul(1.6)).add(scan));
  m.opacityNode = float(0.22).add(r.mul(0.55)).add(scan.mul(0.4));
  ghostMat = m;
  return m;
}

/**
 * Flat ground ring (geometry: unit CircleGeometry in XZ, scaled to radius). Draws a rune-dashed edge,
 * soft inner falloff and slowly rotating ticks. `uRadius` must match the mesh scale.
 */
export function ringMaterial(color: THREE.Color, opts: { fill?: number; edge?: number; ticks?: number } = {}) {
  const uCol = uniform(color);
  const uRadius = uniform(10);
  const uAlpha = uniform(1);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.blending = THREE.AdditiveBlending;
  const p = positionLocal;
  const d = length(p.xy); // 0..1 in unit space
  const R = uRadius;
  const dw = d.mul(R); // metres from centre
  const w = float(opts.edge ?? 0.22);
  const edge = smoothstep(R.sub(w.mul(2.2)), R.sub(w), dw).mul(float(1).sub(smoothstep(R.sub(w.mul(0.3)), R, dw)));
  const inner = smoothstep(R.sub(w.mul(5)), R.sub(w.mul(4)), dw).mul(float(1).sub(smoothstep(R.sub(w.mul(3.6)), R.sub(w.mul(3.2)), dw)));
  const ang = atan(p.y, p.x);
  const ticks = float(opts.ticks ?? 1);
  const dashN = R.mul(1.1).floor().max(8);
  const dash = step(0.35, fract(ang.div(6.2832).mul(dashN).add(uTime.mul(0.15).mul(ticks))));
  const fill = pow(d, 4).mul(opts.fill ?? 0.18).mul(float(1).sub(smoothstep(R.sub(w), R, dw)));
  const a = edge.mul(0.9).add(inner.mul(dash).mul(0.6)).add(fill);
  m.colorNode = uCol.mul(a).mul(uAlpha);
  m.opacityNode = a.mul(uAlpha);
  return { material: m, uCol, uRadius, uAlpha };
}

let ringGeo: THREE.BufferGeometry | null = null;
/** Unit circle in the XZ plane (local xy before rotation), shared. */
export function unitDiscGeometry() {
  if (!ringGeo) {
    ringGeo = new THREE.CircleGeometry(1, 96);
  }
  return ringGeo;
}

export function makeRing(color: THREE.Color, opts?: { fill?: number; edge?: number; ticks?: number }) {
  const r = ringMaterial(color, opts);
  const mesh = new THREE.Mesh(unitDiscGeometry(), r.material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  return {
    mesh, ...r,
    set(radius: number) { mesh.scale.setScalar(radius); r.uRadius.value = radius; },
  };
}
