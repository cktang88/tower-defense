// Offline retarget + animation pass + bone-matrix bake for the instanced horde.
//   tools/anim/fetch.sh <folder with the UAL zips>      (once; sources go to tools/anim/.cache, never committed)
//   node --import tsx tools/anim/bake.mjs [kind ...]
// The militia, who are no enemies, have their own: tools/anim/militia.mjs
// Output: public/assets/anim/<kind>.bin (RGBA16F rows, see src/render/horde/anim/README.md) + manifest.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Matrix4, Quaternion, Vector3, DataUtils } from 'three';
import { TYPES, RIGS, LOCO_FRAMES, ONESHOT_FPS } from './config.mjs';
import { openSource, Target, retargetPose, legIK, transformCanon, lerpCanon } from './lib/rig.mjs';
import { GAIT, targetStrideN } from '../../src/render/horde/anim/gait.ts';
import { ENEMY_TYPES, ENEMY_INDEX } from '../../src/sim/enemies.ts';
import { RENDER_SCALE } from '../../src/render/horde/scale.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.ANIM_OUT ?? path.resolve(HERE, '../../public/assets/anim');
fs.mkdirSync(OUT, { recursive: true });

const sources = new Map();
const src = (spec) => {
  const key = `${spec.file}|${spec.clip ?? ''}`;
  if (!sources.has(key)) sources.set(key, openSource(spec));
  return sources.get(key);
};
const targets = new Map();
const target = (id) => { if (!targets.has(id)) { const r = RIGS[id]; targets.set(id, new Target(r.file, r.map, r.tpose)); } return targets.get(id); };

const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Zv = new Vector3(0, 0, 1);
const footH = (p, s) => Math.min(p[`foot${s}`].p.y, p[`toe${s}`].p.y);

/** Contacts of the source over [t0, t1]: per side, booleans at 120 Hz, plus left/right heel strikes. */
function contacts(s, t0, t1, quad) {
  const hz = 120, n = Math.floor((t1 - t0) * hz);
  const pa = s.pose(t0), pb = s.pose(t1);
  const vb = Math.hypot(pb.hips.p.x - pa.hips.p.x, pb.hips.p.z - pa.hips.p.z) / Math.max(1e-3, t1 - t0);
  const P = []; for (let k = 0; k <= n; k++) P.push(s.pose(t0 + k / hz));
  const out = {};
  for (const sd of ['L', 'R']) {
    const end = (p) => {
      const f = p[`foot${sd}`].p, o = p[`toe${sd}`].p, hd = p[`hand${sd}`].p;
      const e = f.y < o.y ? f : o;
      return quad && hd.y < e.y ? hd : e;
    };
    const h = P.map((p) => end(p).y), lo = Math.min(...h);
    const spd = P.map((p, k) => { const a = end(P[Math.max(0, k - 2)]), b = end(P[Math.min(n, k + 2)]); return Math.hypot(b.x - a.x, b.z - a.z) * hz / (Math.min(n, k + 2) - Math.max(0, k - 2)); });
    const vz = P.map((p, k) => { const a = end(P[Math.max(0, k - 2)]), b = end(P[Math.min(n, k + 2)]); return (b.z - a.z) * hz / (Math.min(n, k + 2) - Math.max(0, k - 2)); });
    const back = Math.max(...vz.map((v) => -v));
    // floor drifts in some trials: compare against the rolling minimum over ±0.8 s
    const W8 = Math.round(0.8 * hz);
    const rmin = h.map((_, k) => { let m = Infinity; for (let q = Math.max(0, k - W8); q <= Math.min(n, k + W8); q++) m = Math.min(m, h[q]); return m; });
    void lo;
    const c = h.map((v, k) => (vb > 0.15 ? v < rmin[k] + 0.07 && spd[k] < 0.3 * vb : v < rmin[k] + 0.07 && vz[k] < -0.25 * back));
    // debounce: drop contact runs/gaps shorter than 60 ms
    for (let pass = 0; pass < 2; pass++) {
      let k = 0;
      while (k <= n) { let e = k; while (e <= n && c[e] === c[k]) e++; if (e - k < 7 && k > 0 && e <= n) for (let q = k; q < e; q++) c[q] = !c[k]; k = e; }
    }
    const strikes = [];
    for (let k = 1; k <= n; k++) if (c[k] && !c[k - 1]) strikes.push(t0 + k / hz);
    out[sd] = { c, strikes, at: (t) => c[Math.max(0, Math.min(n, Math.round((t - t0) * hz)))] };
  }
  return out;
}

/** w(u): retime warp; a > 0 slows around the two heel strikes (u = 0, 0.5) → longer stance, heavier plant. */
const warp2 = (u, a) => u - (a * Math.sin(4 * Math.PI * u)) / (4 * Math.PI);
/** one-shot slow-in/slow-out */
const warp1 = (u, a) => u - (a * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);

function quantise(u, jerk) {
  if (!jerk) return u;
  const n = jerk * 2, k = Math.floor(u * n), f = u * n - k;
  // hold for 70% of each slot, snap in the last 30% (stiff, jerky)
  return (k + Math.min(1, Math.max(0, (f - 0.7) / 0.3))) / n;
}

/** Rotate a target joint's world rotation by `q` (pre-multiplied), keeping children attached. */
function addWorldRot(T, L, i, q) {
  const W = T.fk(L);
  T.setWorldRot(L, W, i, q.clone().multiply(W.q[i]));
}

export function bakeLoco(kind, role, cfg, T) {
  const t = ENEMY_INDEX[kind], g = GAIT[t];
  const inplace = cfg.loop === 'inplace';
  const s0 = src(cfg.src);
  // in-place loops (KayKit/UAL): wrap time so a left-to-left cycle can straddle the clip end
  const s = inplace ? { ...s0, duration: s0.duration * 3, pose: (t) => s0.pose(((t % s0.duration) + s0.duration) % s0.duration) } : s0;
  const [w0, w1] = cfg.window ?? (inplace ? [0, s0.duration * 2.5] : [0, s.duration]);
  const C = contacts(s, w0, Math.min(w1, s.duration), cfg.quad);
  // cycle: the left heel strike pair nearest the middle of the window
  const mid = (w0 + w1) / 2;
  const sl = C.L.strikes;
  if (sl.length < 2) throw new Error(`${kind}/${role}: no full cycle in ${s.name} [${w0},${w1}]`);
  let best = 0;
  // prefer the steadiest full cycle: most straight-line travel among plausible cycle times (mocap), else nearest the middle
  const trav = (k) => { const a = s.pose(sl[k]).hips.p, b = s.pose(sl[k + 1]).hips.p; return Math.hypot(b.x - a.x, b.z - a.z); };
  let bestScore = -Infinity;
  for (let k = 0; k < sl.length - 1; k++) {
    const dt = sl[k + 1] - sl[k];
    const score = inplace ? -Math.abs((sl[k] + sl[k + 1]) / 2 - mid) : (dt > 0.35 && dt < 2.6 ? trav(k) : -1) - 0.02 * Math.abs((sl[k] + sl[k + 1]) / 2 - mid);
    if (score > bestScore) { bestScore = score; best = k; }
  }
  const t0 = sl[best], Tc = sl[best + 1] - t0;
  const p0 = s.pose(t0), p1 = s.pose(t0 + Tc);
  const travel = new Vector3(p1.hips.p.x - p0.hips.p.x, 0, p1.hips.p.z - p0.hips.p.z);
  const yaw = inplace ? 0 : -Math.atan2(travel.x, travel.z);
  const strideSrc = inplace ? 0 : travel.length(); // hip-height units
  // the source pose at output phase u (in place, heading +Z), seam-blended with the previous cycle
  const origin = p0.hips.p.clone(); origin.y = 0;
  const srcAt = (ts, u) => {
    const R = new Quaternion().setFromAxisAngle(Y, yaw);
    const off = origin.clone().applyQuaternion(R).negate().add(new Vector3(0, 0, -strideSrc * u));
    const a = transformCanon(s.pose(ts), yaw, off);
    const blend = Math.max(0, (u - 0.75) / 0.25);
    if (blend <= 0) return a;
    const offB = origin.clone().applyQuaternion(R).negate().add(new Vector3(0, 0, -strideSrc * (u - 1)));
    const b = transformCanon(s.pose(ts - Tc), yaw, offB);
    return lerpCanon(a, b, blend * blend * (3 - 2 * blend));
  };
  // retime to the type's duty factor (bisection on the warp amount); duty measured on the left foot
  const dutyOf = (a) => { let n = 0; for (let k = 0; k < 64; k++) if (C.L.at(t0 + Tc * warp2(k / 64, a))) n++; return n / 64; };
  const dutySrc = dutyOf(0);
  let a = 0;
  if (g.duty > 0 && !cfg.noRetime) {
    let lo = -0.75, hi = 0.75;
    for (let it = 0; it < 24; it++) { const m = (lo + hi) / 2; if (dutyOf(m) < g.duty) lo = m; else hi = m; }
    a = (lo + hi) / 2;
  }
  if (cfg.plant !== undefined) a = cfg.plant; // authored override: >0 heavy plant (slow-in at contact), <0 snappy
  const N = LOCO_FRAMES;
  // one bake pass: output phase u → pass-1 phase wOut(u) → source time; `forced` overrides the detected contacts
  const pass = (wOut, forced) => {
    const N = LOCO_FRAMES;
    const frames = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const uq = quantise(wOut(u), g.jerk);
      const ts = t0 + Tc * warp2(uq % 1 === 0 && uq > 0 ? 1 : uq, a);
      const sp = srcAt(ts, u);
      frames.push(retargetPose(T, s.tpose, sp));
    }
    // ---- animation pass on the target: ground, stride warp, deeper CoM drop, lean, foot locking + leg IK
    const H = T.height;
    const iH = T.idx.hips, iFL = T.idx.footL, iFR = T.idx.footR;
    let W = frames.map((L) => T.fk(L));
    const minAnkle = Math.min(...W.map((w) => Math.min(w.p[iFL].y, w.p[iFR].y)));
    const lift = T.ankleH - minAnkle;
    const hy = W.map((w) => w.p[iH].y + lift);
    const yMax = Math.max(...hy), yMin = Math.min(...hy);
    let strideM0 = strideSrc * T.hipH; // model units per cycle before warp
    if (inplace) {
      // in-place clip: stride = stance-foot backward sweep speed (source, hip units) × cycle time
      let sum = 0, n = 0;
      for (let k = 0; k < 64; k++) {
        const u = k / 64, ta = t0 + Tc * u, tb = ta + Tc / 64;
        for (const sd of ['L', 'R']) {
          if (!C[sd].at(ta) || !C[sd].at(tb)) continue;
          const za = s.pose(ta)[`foot${sd}`].p.z, zb = s.pose(tb)[`foot${sd}`].p.z;
          sum += (za - zb) / (Tc / 64); n++;
        }
      }
      strideM0 = n ? Math.max(0, (sum / n) * Tc) * T.hipH : 0;
    }
    const want = targetStrideN(t, role, T.hipH / H) * H * (cfg.strideK ?? 1); // strideK < 1: shorter, quicker steps (skittering)
    const kStride = strideM0 > 0 ? Math.max(0.75, Math.min(cfg.kMax ?? 1.3, want / strideM0)) : 1;
    const stride = strideM0 * kStride; // model units per cycle (distance matching uses this)
    const bobWant = g.bob * T.hipH;
    const bobK = yMax - yMin > 1e-4 ? Math.max(cfg.bobMin ?? 1, Math.min(2.6, bobWant / (yMax - yMin))) : 1;
    const lean = new Quaternion().setFromAxisAngle(X, g.lean + (cfg.lean ?? 0));
    // pre-IK ankle goals in root space (stride-warped)
    const goals = { L: [], R: [] };
    for (let i = 0; i <= N; i++) for (const [sd, fi] of [['L', iFL], ['R', iFR]]) { const v = W[i].p[fi].clone(); v.y += lift; v.z *= kStride; if (cfg.wide) v.x += Math.sign(v.x || (sd === 'L' ? 1 : -1)) * cfg.wide * T.hipH; goals[sd].push(v); } // cfg.wide: feet set wider apart (× hip height)
    // output-space contacts from the goal trajectories: low and (nearly) still in the world frame
    const cyc = (sd) => {
      const G = goals[sd], wz = (i) => G[i].z + stride * (i / N);
      const lo = Math.min(...G.map((v) => v.y));
      const c = [];
      for (let i = 0; i < N; i++) c.push(G[i].y < lo + 0.12 * T.hipH && (inplace || Math.abs(wz(i + 1) - wz(i)) * N < 0.6 * stride + 1e-6)); // keyframed in-place clips: height only
      // debounce (cyclic): fill 1-frame gaps, drop 1-frame contacts
      for (let i = 0; i < N; i++) { const p = c[(i + N - 1) % N], q = c[(i + 1) % N]; if (p && q) c[i] = true; }
      for (let i = 0; i < N; i++) { const p = c[(i + N - 1) % N], q = c[(i + 1) % N]; if (!p && !q) c[i] = false; }
      return c;
    };
    const contact = forced ?? { L: cyc('L'), R: cyc('R') };
    if (process.env.ANIM_DEBUG === kind + '/' + role) for (let i = 0; i <= N; i++) console.log(i, ['L', 'R'].map((sd) => `${contact[sd][i % N] ? sd : '.'} y ${goals[sd][i].y.toFixed(3)} wz ${(goals[sd][i].z + stride * i / N).toFixed(3)}`).join(' | '), 'stride', stride.toFixed(3));
    // foot locking: each contact run holds the world position of its middle frame (blend 2 frames at the ends)
    for (const sd of ['L', 'R']) {
      const c = contact[sd], G = goals[sd];
      if (c.every(Boolean) || !c.some(Boolean)) continue;
      let st = c.findIndex((v, i) => v && !c[(i + N - 1) % N]);
      const seen = new Set();
      while (!seen.has(st)) {
        seen.add(st);
        let len = 0; while (c[(st + len) % N] && len < N) len++;
        const mid = st + Math.floor(len / 2);
        const lock = G[mid % N].clone(); lock.z += stride * (mid / N); // world (unwrapped)
        for (let k = -2; k < len + 4; k++) {
          const i = st + k, im = ((i % N) + N) % N;
          const w = k < 0 ? (k + 3) / 3 : k >= len ? (len + 4 - k) / 5 : 1;
          const rz = lock.z - stride * (i / N); // root-space z that keeps the world position fixed (i unwrapped)
          const tgt = new Vector3(lock.x, Math.max(T.ankleH, Math.min(G[im].y, lock.y + 0.02 * T.hipH)), rz);
          G[im].lerp(tgt, w);
        }
        // next run
        let nx = (st + len) % N; let g2 = 0; while (!c[nx] && g2 < N) { nx = (nx + 1) % N; g2++; }
        st = nx;
      }
      G[N] = G[0].clone();
    }
    let slipMax = 0;
    const ankles = [];
    for (let i = 0; i <= N; i++) {
      const L = frames[i];
      const w = W[i];
      const hp = w.p[iH].clone();
      hp.y = hy[i] - (yMax - hy[i]) * (bobK - 1); // keep the peaks (straight stance leg), deepen the "down" position
      hp.y -= (cfg.crouch ?? 0) * T.hipH; // heavy: bent-knee, low-slung carriage (IK keeps the feet)
      hp.z *= kStride;
      T.setWorldPos(L, T.fk(L), iH, hp);
      if (T.idx.spine !== undefined) addWorldRot(T, L, T.idx.spine, lean);
      for (const sd of ['L', 'R']) slipMax = Math.max(slipMax, legIK(T, L, sd, goals[sd][i]));
      const wf = T.fk(L);
      // cfg.skitter: legs sculpted splayed sideways (insects) barely move under a sagittal thigh swing (it spins the
      // leg about its own axis), so also yaw each thigh with its foot's fore-aft offset: the leg tips sweep forward
      // and back in the visible alternating skitter (after the ankle metrics, which stay those of the IK solve)
      if (cfg.skitter && stride > 0) for (const sd of ['L', 'R']) {
        const dz = Math.max(-1, Math.min(1, (goals[sd][i].z - hp.z) / (stride * 0.5)));
        addWorldRot(T, L, sd === 'L' ? T.idx.thighL : T.idx.thighR, new Quaternion().setFromAxisAngle(Y, (sd === 'L' ? -1 : 1) * cfg.skitter * dz));
      }
      // cfg.hexapod: six-legged bodies walk on their own leg_{f,m,r}_{l,r} / shin_* joints in an alternating tripod: each tip
      // sweeps back at ground speed while planted (60 % of the cycle), then lifts, folds at the knee and reaches forward
      if (cfg.hexapod) for (const [k, ph] of [['f', 0], ['m', 0.5], ['r', 0]]) for (const [sd, sg] of [['l', 1], ['r', -1]]) {
        const hip = T.names.indexOf(`leg_${k}_${sd}`), shin = T.names.indexOf(`shin_${k}_${sd}`), u = (i / N + ph + (sg < 0 ? 0.5 : 0)) % 1, duty = 0.6;
        const amp = Math.min(0.7, Math.asin(Math.min(0.9, (stride * duty) / 2 / (0.5 * H)))); // tips stand about half a body height out from the hip
        const v = (u - duty) / (1 - duty), sweep = u < duty ? 1 - (2 * u) / duty : -Math.cos(Math.PI * v), up = u < duty ? 0 : Math.sin(Math.PI * v);
        addWorldRot(T, L, hip, new Quaternion().setFromAxisAngle(Y, -sg * amp * sweep).multiply(new Quaternion().setFromAxisAngle(Zv, sg * 0.3 * up)));
        addWorldRot(T, L, shin, new Quaternion().setFromAxisAngle(Zv, sg * 0.28 * up));
      }
      ankles.push([wf.p[iFL].x / H, wf.p[iFL].y / H, wf.p[iFL].z / H, wf.p[iFR].x / H, wf.p[iFR].y / H, wf.p[iFR].z / H]);
    }
    W = frames.map((L) => T.fk(L));
    const cL = [...contact.L.map(Number), Number(contact.L[0])], cR = [...contact.R.map(Number), Number(contact.R[0])];
    const strikes = [];
    for (let i = 0; i < N; i++) { const p = (i + N - 1) % N; if (cL[i] && !cL[p]) strikes.push(+(i / N).toFixed(4)); if (cR[i] && !cR[p]) strikes.push(+(i / N).toFixed(4)); }
    strikes.sort((x, y) => x - y);
    // slide metric: world ankle drift during contact (root z + stride·u), as a fraction of stride
    let drift = 0;
    if (stride > 0) for (const [ci, o] of [[cL, 2], [cR, 5]]) {
      for (let i = 0; i < N; i++) {
        if (!ci[i] || !ci[i + 1]) continue;
        const d = Math.abs(ankles[i + 1][o] * H + stride * ((i + 1) / N) - (ankles[i][o] * H + stride * (i / N)));
        drift = Math.max(drift, d / stride);
      }
    }
    return {
      frames: W, meta: {
        role, loop: true, frames: N + 1, cycle: true, source: s.name, credit: cfg.src.credit,
        strideN: +(stride / H).toFixed(4), cycleSrc: +Tc.toFixed(3), dutySrc: +dutySrc.toFixed(2), duty: +(cL.slice(0, N).reduce((x, y) => x + y, 0) / N).toFixed(2), retime: +a.toFixed(3),
        kStride: +kStride.toFixed(3), bobK: +bobK.toFixed(2), slip: +(slipMax / H).toFixed(4), drift: +drift.toFixed(4),
        footfalls: strikes, contactL: cL, contactR: cR, ankles: ankles.map((a6) => a6.map((v) => +v.toFixed(4))),
      },
    };
  };
  const first = pass((u) => u, null);
  if (!cfg.duty) return first;
  return retimeDuty(first, pass, cfg.duty, N);
}

/**
 * Duty-factor pass (heavies): each foot stays planted from its heel strike for `duty` of the cycle. The pass-1 clip
 * (already slowed around the plants by `plant`) is kept; the planted foot is held in the world past the mocap's own
 * lift-off by the foot lock + leg IK, then released into a shorter, faster swing: long stance, heavy plant.
 */
function retimeDuty(first, pass, duty, N) {
  const strike = (c) => {
    // start of the longest contact run (cyclic)
    let best = { s: 0, len: -1 };
    for (let i = 0; i < N; i++) {
      if (!c[i] || c[(i + N - 1) % N]) continue;
      let len = 0; while (c[(i + len) % N] && len < N) len++;
      if (len > best.len) best = { s: i, len };
    }
    return best.s;
  };
  const cL = first.meta.contactL.slice(0, N), cR = first.meta.contactR.slice(0, N);
  const sL = strike(cL), sR = strike(cR), len = Math.round(duty * N);
  const forced = { L: new Array(N).fill(false), R: new Array(N).fill(false) };
  for (let k = 0; k < len; k++) { forced.L[(sL + k) % N] = true; forced.R[(sR + k) % N] = true; }
  if (process.env.ANIM_DEBUG) console.log('duty pass', cL.map(Number).join(''), cR.map(Number).join(''), '->', forced.L.map(Number).join(''), forced.R.map(Number).join(''));
  const out = pass((u) => u, forced);
  out.meta.dutyWant = duty;
  return out;
}

export function bakeOneShot(kind, role, cfg, T) {
  const s = src(cfg.src);
  const t0 = cfg.t0 ?? 0, t1 = Math.min(cfg.t1 ?? s.duration, s.duration);
  const dur = Math.max(t1 - t0, 0);
  const N = Math.max(1, Math.round(dur * ONESHOT_FPS));
  const frames = [];
  const jerk = cfg.jerk ?? 0;
  const p0 = s.pose(t0);
  const origin = p0.hips.p.clone(); origin.y = 0;
  for (let i = 0; i <= N; i++) {
    let u = i / N;
    if (jerk) u = Math.round(u * jerk * dur) / Math.max(1, jerk * dur);
    const ts = t0 + dur * warp1(u, cfg.ease ?? 0);
    const sp = transformCanon(s.pose(ts), 0, origin.clone().negate());
    if (cfg.amp !== undefined) { // heavy units: damp the reaction toward the first frame (barely flinch)
      const b = transformCanon(p0, 0, origin.clone().negate());
      frames.push(retargetPose(T, s.tpose, lerpCanon(b, sp, cfg.amp)));
    } else frames.push(retargetPose(T, s.tpose, sp));
  }
  // cfg.sweep (rad): the weapon hand turns over about the side axis through the middle of the clip, so a staff held
  // butt-first swings overhead and points its head at the target, then returns
  if (cfg.sweep) {
    const hr = T.names.indexOf('hand_r'), e = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    frames.forEach((L, i) => { const u = i / N; addWorldRot(T, L, hr, new Quaternion().setFromAxisAngle(X, cfg.sweep * e(0.04, 0.34, u) * e(0.98, 0.66, u))); });
  }
  const W = frames.map((L) => T.fk(L));
  return { frames: W, meta: { role, loop: !!cfg.loop, frames: N + 1, duration: +(dur / (cfg.rate ?? 1)).toFixed(3), source: s.name, credit: cfg.src.credit } };
}

/** Flight / float cycles for flyers on the humanoid rig: wings = arms, legs trail, procedural with authored curves. */
/** The pose a kind already carries in its baked idle (row `start`): lets a flight be re-baked without the animation sources. */
function bakedPose(kind, T, clip) {
  const b = fs.readFileSync(path.join(OUT, `${kind}.bin`)), h = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2), J = T.skin.joints.length, L = T.restPose(), W = [];
  T.skin.joints.forEach((ni, j) => {
    const v = Array.from(h.subarray((clip.start * J + j) * 12, (clip.start * J + j + 1) * 12), DataUtils.fromHalfFloat);
    W[ni] = new Matrix4().set(...v, 0, 0, 0, 1).multiply(T.skin.ibm[j].clone().invert());
  });
  for (const i of T.order) { const pa = T.g.nodes[i].parent; (pa < 0 ? W[i] : W[pa].clone().invert().multiply(W[i])).decompose(L.T[i], L.R[i], L.S[i]); }
  return L;
}

function bakeFlight(kind, cfg, T, mode, base) {
  const s = base ? null : src(cfg.base);
  const N = LOCO_FRAMES;
  const frames = [];
  const sh = { L: T.idx.armL, R: T.idx.armR }, th = { L: T.idx.thighL, R: T.idx.thighR }, kn = { L: T.idx.shinL, R: T.idx.shinR };
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const L = base ? { T: base.T.map((v) => v.clone()), R: base.R.map((q) => q.clone()), S: base.S.map((v) => v.clone()) } : retargetPose(T, s.tpose, s.pose(0));
    if (mode === 'fly') {
      const wl = T.names.indexOf('wing_l'), wr = T.names.indexOf('wing_r'), winged = wl >= 0 && wr >= 0;
      // downstroke takes `down` of the cycle: stroke angle +wing (up) → −wing (down), asymmetric
      const d = cfg.down;
      const st = u < d ? Math.cos(Math.PI * u / d) : -Math.cos(Math.PI * (u - d) / (1 - d));
      for (const sd of ['L', 'R']) {
        const sgn = sd === 'L' ? 1 : -1;
        if (!winged) addWorldRot(T, L, sh[sd], new Quaternion().setFromAxisAngle(Zv, -sgn * st * cfg.wing).multiply(new Quaternion().setFromAxisAngle(Y, sgn * 0.35)));
        addWorldRot(T, L, th[sd], new Quaternion().setFromAxisAngle(X, cfg.legs + 0.12 * Math.sin(2 * Math.PI * (u + 0.25))) /* + = trail behind */);
        addWorldRot(T, L, kn[sd], new Quaternion().setFromAxisAngle(X, 0.4));
      }
      addWorldRot(T, L, T.idx.hips, new Quaternion().setFromAxisAngle(X, cfg.pitch + 0.06 * st));
      // sculpted flyers with real wing bones: the wings take the stroke alone; the arms hold the fire out to the sides and
      // forward (upper arm and forearm aimed in body space, riding a little against the wingbeat)
      if (winged) {
        for (const [sd, wi] of [['L', wl], ['R', wr]]) {
          const sgn = sd === 'L' ? 1 : -1;
          const fore = sd === 'L' ? T.idx.foreL : T.idx.foreR, hand = sd === 'L' ? T.idx.handL : T.idx.handR;
          for (const [i, j, d] of [[sh[sd], fore, cfg.upper], [fore, hand, cfg.fore]]) {
            const W = T.fk(L), aim = new Vector3(sgn * d[0], d[1] + 0.1 * st, d[2]).normalize();
            T.setWorldRot(L, W, i, new Quaternion().setFromUnitVectors(W.p[j].clone().sub(W.p[i]).normalize(), aim).multiply(W.q[i]));
          }
          L.R[hand].copy(T.rest.R[hand]);
          addWorldRot(T, L, wi, new Quaternion().setFromAxisAngle(Zv, -sgn * (st * (st < 0 ? cfg.wingUp ?? cfg.wing : cfg.wing) * 0.9 + (cfg.wingBias ?? 0))).multiply(new Quaternion().setFromAxisAngle(Y, sgn * -0.25)));
        }
      }
      for (let k = 1; k <= 4; k++) {
        const ti = T.names.indexOf(`tail_0${k}`);
        if (ti >= 0) addWorldRot(T, L, ti, new Quaternion().setFromAxisAngle(Y, 0.25 * Math.sin(2 * Math.PI * (u - k * 0.12))).multiply(new Quaternion().setFromAxisAngle(X, 0.15 * k * 0.3)));
      }
    } else {
      const sw = Math.sin(2 * Math.PI * u);
      for (const sd of ['L', 'R']) {
        const sgn = sd === 'L' ? 1 : -1;
        // trailing wave: thigh swings, the shin follows a quarter-cycle later (tatters / shroud whip behind)
        const tr = cfg.trail ?? 0.08;
        addWorldRot(T, L, th[sd], new Quaternion().setFromAxisAngle(X, cfg.legs + tr * sw * sgn));
        addWorldRot(T, L, kn[sd], new Quaternion().setFromAxisAngle(X, (cfg.knee ?? 0.5) + (cfg.trail ? tr * 0.9 * Math.sin(2 * Math.PI * (u - 0.25)) * sgn : 0)));
        // arms hang in the base pose: a small outward swing, then the reach pitches them forward (a large outward swing
        // first left the arm along X, where the forward pitch does nothing: a T-pose scarecrow)
        addWorldRot(T, L, sh[sd], new Quaternion().setFromAxisAngle(X, -cfg.reach + 0.12 * Math.sin(2 * Math.PI * (u + 0.2 * sgn))).multiply(new Quaternion().setFromAxisAngle(Zv, sgn * (cfg.spread ?? 0.3))));
      }
      addWorldRot(T, L, T.idx.hips, new Quaternion().setFromAxisAngle(Zv, cfg.sway * sw));
      addWorldRot(T, L, T.idx.spine, new Quaternion().setFromAxisAngle(X, 0.15 + 0.05 * Math.sin(2 * Math.PI * (u - 0.15))));
    }
    frames.push(L);
  }
  return { frames: frames.map((L) => T.fk(L)), meta: { role: 'walk', loop: true, frames: N + 1, cycle: true, source: `procedural ${mode} over ${s ? s.name : cfg.base.clip}`, credit: cfg.base.credit, strideN: 0, footfalls: [] } };
}

// ---------------------------------------------------------------- main
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
// --flight re-bakes only the flight cycle of the named kinds, over the hover pose already baked in their idle: needs no animation sources
const flight = process.argv.includes('--flight'), only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const manifest = fs.existsSync(path.join(OUT, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')) : { version: 1, types: {} };
manifest.version = 1;
manifest.format = 'rgba16f rows: width = joints*3 texels (rows of the 3x4 skin matrix jointWorld*inverseBind), one texture row per frame';
for (const [kind, cfg] of Object.entries(TYPES)) {
  if (only.length && !only.includes(kind)) continue;
  const T = target(cfg.rig);
  if (flight) {
    if (!cfg.fly) continue;
    const m = manifest.types[kind], w = m.clips.walk, J = T.skin.joints.length, f = path.join(OUT, m.bin), b = fs.readFileSync(f), h = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2);
    const { frames } = bakeFlight(kind, cfg.fly, T, 'fly', bakedPose(kind, T, m.clips.idle));
    if (frames.length !== w.frames) throw new Error(`${kind}: ${frames.length} frames, the baked cycle has ${w.frames}`);
    frames.forEach((W, i) => T.skinRows(W).forEach((v, k) => { h[(w.start + i) * J * 12 + k] = DataUtils.toHalfFloat(v); }));
    fs.writeFileSync(f, b); console.log(`${kind}: flight re-baked`); continue;
  }
  const clips = {};
  const rows = [];
  const add = (name, res) => {
    clips[name] = { ...res.meta, start: rows.length };
    for (const w of res.frames) rows.push(T.skinRows(w));
  };
  const g = GAIT[ENEMY_INDEX[kind]];
  if (cfg.walk) add('walk', bakeLoco(kind, 'walk', cfg.walk, T));
  if (cfg.run) add('run', bakeLoco(kind, 'run', cfg.run, T));
  if (cfg.fly) add('walk', bakeFlight(kind, cfg.fly, T, 'fly'));
  if (cfg.float) add('walk', bakeFlight(kind, cfg.float, T, 'float'));
  if (!clips.run) clips.run = clips.walk;
  for (const role of ['idle', 'attack', 'hit', 'stun', 'air', 'death']) if (cfg[role]) add(role, bakeOneShot(kind, role, cfg[role], T));
  const J = T.skin.joints.length;
  const half = new Uint16Array(rows.length * J * 12);
  rows.forEach((r, i) => { for (let k = 0; k < r.length; k++) half[i * J * 12 + k] = DataUtils.toHalfFloat(r[k]); });
  fs.writeFileSync(path.join(OUT, `${kind}.bin`), Buffer.from(half.buffer));
  const d = ENEMY_TYPES[ENEMY_INDEX[kind]];
  manifest.types[kind] = {
    rig: cfg.rig, bin: `${kind}.bin`, joints: J, rows: rows.length, width: J * 3,
    jointNames: T.skin.joints.map((ni) => T.names[ni]),
    modelHeight: +T.height.toFixed(4), hipFrac: +(T.hipH / T.height).toFixed(4),
    gait: { loco: g.loco, duty: g.duty, bob: g.bob, lean: g.lean, jerk: g.jerk, frRun: Number.isFinite(g.frRun) ? g.frRun : null },
    renderHeight: +(d.height * (RENDER_SCALE[ENEMY_INDEX[kind]] ?? 1)).toFixed(3),
    clips,
  };
  const w = clips.walk, r = clips.run;
  console.log(`${kind.padEnd(10)} rows ${rows.length} ${(half.byteLength / 1024).toFixed(0)} KB  walk ${w.source} strideN ${w.strideN} duty ${w.dutySrc}->${w.duty} k ${w.kStride} bob ${w.bobK} drift ${w.drift} slip ${w.slip}` + (r !== w ? ` | run ${r.source} strideN ${r.strideN} duty ${r.duty} k ${r.kStride} drift ${r.drift}` : ''));
}
if (!flight) fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
}
