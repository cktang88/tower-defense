// Gait maths and baked-clip checks for the horde animation (no rendering).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GAIT, gaitPlayback, froude, froudeStride, legLength, setBakedStride, bakedStride, wingbeatHz } from '../src/render/horde/anim/gait';
import { HordeAnimator } from '../src/render/horde/anim/animator';
import type { AnimManifest } from '../src/render/horde/anim/format';
import { ENEMY_TYPES, ENEMY_INDEX } from '../src/sim/enemies';
import { RENDER_SCALE } from '../src/render/horde/scale';
import { MAX_ENEMIES } from '../src/sim/types';

const MAN = 'public/assets/anim/manifest.json';
const manifest: AnimManifest | null = fs.existsSync(MAN) ? JSON.parse(fs.readFileSync(MAN, 'utf8')) : null;
if (manifest) for (const [kind, ta] of Object.entries(manifest.types)) {
  const w = ta.clips.walk; if (!w) continue;
  setBakedStride(ENEMY_INDEX[kind as keyof typeof ENEMY_INDEX], { walk: w.strideN ?? 0, run: (ta.clips.run ?? w).strideN ?? 0 });
}

test('Alexander stride: stride × cadence = ground speed, cadence ∝ √(g/L) at equal Froude', () => {
  for (const L of [0.4, 0.9, 1.9, 3.9]) for (const v of [0.8, 2, 4.6]) {
    const s = froudeStride(v, L), f = v / s;
    assert.ok(Math.abs(s * f - v) < 1e-9);
  }
  // dynamic similarity: 4× the leg length at the same Fr → half the cadence
  const L1 = 0.5, L2 = 2, fr = 0.3;
  const v1 = Math.sqrt(fr * 9.81 * L1), v2 = Math.sqrt(fr * 9.81 * L2);
  const c1 = v1 / froudeStride(v1, L1), c2 = v2 / froudeStride(v2, L2);
  assert.ok(Math.abs(c1 / c2 - 2) < 1e-6, `cadence ratio ${c1 / c2}`);
  assert.ok(Math.abs(froude(v1, L1) - fr) < 1e-9);
});

test('speed-matched playback: stride × cadence within 5% of ground speed for every walker, size and speed', () => {
  for (let t = 0; t < ENEMY_TYPES.length; t++) {
    const g = GAIT[t];
    if (g.loco === 'fly' || g.loco === 'float') continue;
    for (const k of [0.5, 0.8, 1, 1.6]) for (const scale of [0.92, 1, 1.08, 1.5]) {
      const v = ENEMY_TYPES[t].speed * k;
      const st = { phase: 0, run: 0 };
      let out = gaitPlayback(t, v, 1 / 60, 0.3, scale, st);
      for (let n = 0; n < 120; n++) out = gaitPlayback(t, v, 1 / 60, 0.3, scale, st); // let the run blend settle
      assert.ok(out.stride > 0, `${g.kind} stride`);
      const err = Math.abs(out.stride * out.rate - v) / v;
      assert.ok(err < 0.05, `${g.kind} ×${k} s${scale}: stride ${out.stride.toFixed(2)} × cadence ${out.rate.toFixed(2)} vs ${v.toFixed(2)}`);
    }
  }
});

test('heavy units step slower than light ones; light units skitter', () => {
  const cadence = (kind: string) => {
    const t = ENEMY_INDEX[kind as keyof typeof ENEMY_INDEX];
    const st = { phase: 0, run: 0 };
    let o = gaitPlayback(t, ENEMY_TYPES[t].speed, 1 / 60, 0, 1, st);
    for (let n = 0; n < 120; n++) o = gaitPlayback(t, ENEMY_TYPES[t].speed, 1 / 60, 0, 1, st);
    return o.rate * 2; // steps per second
  };
  for (const heavy of ['ogre', 'juggernaut', 'boss']) for (const light of ['goblin', 'orc', 'skeleton']) {
    assert.ok(cadence(heavy) < cadence(light), `${heavy} ${cadence(heavy).toFixed(2)} steps/s should be slower than ${light} ${cadence(light).toFixed(2)}`);
  }
  assert.ok(cadence('boss') < 1.6, `warlord cadence ${cadence('boss')}`);
  assert.ok(cadence('goblin') > 3.5, `goblin cadence ${cadence('goblin')}`);
  for (const t of ['ogre', 'juggernaut', 'boss']) assert.ok(GAIT[ENEMY_INDEX[t as 'ogre']].turn < GAIT[ENEMY_INDEX.goblin].turn / 4);
});

test('wingbeat frequency falls with size (Pennycuick, isometric f ∝ h^-1/2)', () => {
  assert.ok(wingbeatHz(0.5) > wingbeatHz(1.5) && wingbeatHz(1.5) > wingbeatHz(6));
  assert.ok(Math.abs(wingbeatHz(1.5) - 2.4) < 1e-9);
});

test('baked clips: planted feet do not slide under distance-matched playback (manifest)', { skip: !manifest }, () => {
  for (const [kind, ta] of Object.entries(manifest!.types)) {
    for (const role of ['walk', 'run'] as const) {
      const c = ta.clips[role];
      if (!c?.ankles || !c.strideN || !c.contactL) continue;
      const N = c.frames - 1;
      const duty = c.contactL.slice(0, N).reduce((x: number, y: number) => x + y, 0) / N;
      assert.ok(duty > 0.15, `${kind}/${role}: left foot planted only ${(duty * 100).toFixed(0)}% of the cycle`);
      for (const scale of [0.92, 1.08]) {
        const H = ta.renderHeight * scale;
        const stride = c.strideN * H;
        // walk 3 cycles at the type speed; track the world position of each foot while in contact
        const t = ENEMY_INDEX[kind as keyof typeof ENEMY_INDEX];
        const v = ENEMY_TYPES[t].speed;
        let x = 0, phase = 0, worst = 0;
        const lock: (number | null)[] = [null, null];
        for (let n = 0; n < 600; n++) {
          const dt = 1 / 120;
          x += v * dt;
          phase = (phase + (v / stride) * dt) % 1;
          const f = phase * N, i0 = Math.floor(f), a = f - i0, i1 = Math.min(N, i0 + 1);
          for (const [side, cs, o] of [[0, c.contactL, 2], [1, c.contactR!, 5]] as const) {
            if (!cs[i0] || !cs[i1]) { lock[side] = null; continue; }
            const az = (c.ankles[i0][o] * (1 - a) + c.ankles[i1][o] * a) * H;
            const wz = x + az;
            if (lock[side] === null) lock[side] = wz;
            else worst = Math.max(worst, Math.abs(wz - lock[side]!) / stride);
          }
        }
        assert.ok(worst < 0.05, `${kind}/${role} scale ${scale}: planted foot drifts ${(worst * 100).toFixed(1)}% of stride`);
      }
    }
  }
});

test('heavy units stand on each foot ≥ 60% of the cycle (duty factor)', { skip: !manifest }, () => {
  for (const kind of ['ogre', 'juggernaut', 'boss']) {
    const c = manifest!.types[kind].clips.walk!;
    const N = c.frames - 1;
    for (const cs of [c.contactL!, c.contactR!]) {
      const duty = cs.slice(0, N).reduce((x: number, y: number) => x + y, 0) / N;
      assert.ok(duty >= 0.6, `${kind}: duty ${duty.toFixed(2)}`);
    }
    // both feet down together for part of the cycle (double support), never both in the air
    let both = 0;
    for (let i = 0; i < N; i++) { if (c.contactL![i] && c.contactR![i]) both++; assert.ok(c.contactL![i] || c.contactR![i], `${kind}: flight phase at frame ${i}`); }
    assert.ok(both / N >= 0.2, `${kind}: double support ${(both / N).toFixed(2)}`);
  }
});

test('baked manifest: every type has the core roles and rows fit the texture', { skip: !manifest }, () => {
  for (const d of ENEMY_TYPES) {
    const ta = manifest!.types[d.kind];
    assert.ok(ta, `${d.kind} baked`);
    for (const r of ['walk', 'attack', 'hit', 'death', 'air', 'stun'] as const) assert.ok(ta.clips[r], `${d.kind} has ${r}`);
    for (const c of Object.values(ta.clips)) assert.ok(c!.start + c!.frames <= ta.rows);
    assert.equal(ta.width, ta.joints * 3);
    const bytes = fs.statSync(`public/assets/anim/${ta.bin}`).size;
    assert.equal(bytes, ta.rows * ta.width * 4 * 2);
    assert.ok(Math.abs(ta.renderHeight - d.height * (RENDER_SCALE[ENEMY_INDEX[d.kind]] ?? 1)) < 1e-2);
  }
});

test('animator state machine: walk → air → stun → attack → death, flinch on hit, heavy turns slowly', () => {
  const n = 4;
  const z = (C: any) => new C(MAX_ENEMIES);
  const v: any = { eCount: n, eAlive: z(Uint8Array), eType: z(Uint8Array), eX: z(Float32Array), eY: z(Float32Array), eZ: z(Float32Array), eYaw: z(Float32Array), eHp: z(Float32Array), eMaxHp: z(Float32Array), eScale: z(Float32Array), eAnim: z(Float32Array), eAir: z(Uint8Array), eSpin: z(Float32Array), eFlash: z(Float32Array), eFrozen: z(Float32Array), eChill: z(Float32Array), eBurn: z(Float32Array), ePoison: z(Float32Array), eShield: z(Float32Array), eAffix: z(Uint16Array), eBuried: z(Uint8Array), eDying: z(Float32Array), eStun: z(Float32Array) };
  for (let i = 0; i < n; i++) { v.eAlive[i] = 1; v.eScale[i] = 1; v.eX[i] = i * 5; }
  v.eType[1] = ENEMY_INDEX.ogre;
  const A = new HordeAnimator(manifest ?? undefined);
  const dt = 1 / 60;
  const step = (k = 1) => { for (let s = 0; s < k; s++) { for (let i = 0; i < n; i++) v.eZ[i] += ENEMY_TYPES[v.eType[i]].speed * dt * (v.eAir[i] || v.eStun[i] || v.eDying[i] || still[i] ? 0 : 1); A.update(v, dt); } };
  const still = [0, 0, 0, 0];
  step(30);
  assert.equal(A.state[0], 0, 'walking');
  // heavy turns slowly
  v.eYaw[1] = Math.PI / 2; v.eYaw[0] = Math.PI / 2; step(12);
  assert.ok(Math.abs(A.yaw[0] - Math.PI / 2) < 1e-3 && A.yaw[1] < 0.3, `goblin ${A.yaw[0]} ogre ${A.yaw[1]}`);
  v.eAir[0] = 1; step(2); assert.equal(A.state[0], 6, 'airborne'); assert.ok(A.blend[0] > 0.5, 'crossfading');
  v.eAir[0] = 0; v.eStun[0] = 1; step(2); assert.equal(A.state[0], 5, 'stunned');
  v.eStun[0] = 0; still[0] = 1; step(40); assert.equal(A.state[0], 3, 'stalled in place → attacking');
  v.eFlash[2] = 1; step(1); assert.ok(A.flinch[2] > 0.8, 'flinch');
  v.eFlash[1] = 1; step(1); assert.ok(A.flinch[1] < 0.5, 'heavy barely flinches');
  { // steady fire: a light one reels from side to side and comes upright again by itself; an ogre does not
    let left = 0, right = 0, ogre = 0; const was = A.roll[1];
    for (let k = 0; k < 90; k++) { if (k % 6 === 0) { v.eFlash[2] = v.eFlash[1] = 1; } else v.eFlash[2] = v.eFlash[1] = 0.5; step(1); left = Math.min(left, A.roll[2]); right = Math.max(right, A.roll[2]); ogre = Math.max(ogre, Math.abs(A.roll[1] - was)); }
    assert.ok(left < -0.15 && right > 0.15 && left > -0.4 && right < 0.4, `reels ${left} to ${right}`); assert.ok(ogre < 0.1, `ogre ${ogre}`);
    v.eFlash[2] = 0; step(40); assert.ok(Math.abs(A.roll[2]) < 0.05, 'upright again');
  }
  v.eAlive[3] = 0; v.eDying[3] = 0.9; step(1); assert.equal(A.state[3], 7, 'dying');
  if (manifest) {
    const d = A.clip(0, 'death')!;
    const r0 = A.rowA[3]; step(30); assert.ok(A.rowA[3] > r0 && A.rowA[3] <= d.start + d.frames - 1 + 1e-3, 'death plays forward and holds');
  }
});

test('animator LOD stagger keeps the gait in step; footfalls carry ground height', () => {
  const n = 64;
  const z = (C: any) => new C(MAX_ENEMIES);
  const mk = (): any => ({ eCount: n, eAlive: z(Uint8Array), eType: z(Uint8Array), eX: z(Float32Array), eY: z(Float32Array), eZ: z(Float32Array), eYaw: z(Float32Array), eScale: z(Float32Array), eAir: z(Uint8Array), eFlash: z(Float32Array), eFrozen: z(Float32Array), eDying: z(Float32Array) });
  const v = mk();
  for (let i = 0; i < n; i++) { v.eAlive[i] = 1; v.eScale[i] = 1; v.eX[i] = i * 4; v.eY[i] = 2 + i * 0.01; v.eType[i] = i % ENEMY_TYPES.length; }
  const full = new HordeAnimator(manifest ?? undefined), lod = new HordeAnimator(manifest ?? undefined);
  for (let i = 0; i < n; i++) lod.lod[i] = 1 + (i & 1);
  const dt = 1 / 60;
  let heavyEvents = 0;
  const a0 = new Float32Array(n), b0 = new Float32Array(n);
  for (let f = 0; f < 240; f++) {
    if (f === 180) { a0.set(full.rowA.subarray(0, n)); b0.set(lod.rowA.subarray(0, n)); }
    for (let i = 0; i < n; i++) v.eZ[i] += ENEMY_TYPES[v.eType[i]].speed * dt;
    full.update(v, dt); lod.update(v, dt);
    for (let e = 0; e < full.eventCount; e++) {
      const k = full.events[e * 4 + 3], x = full.events[e * 4];
      const i = Math.round(x / 4);
      assert.equal(full.eventY[e], v.eY[i], 'footfall y is the unit ground height');
      assert.ok(ENEMY_TYPES[k].mass >= 8, 'only heavy steps are emitted');
      heavyEvents++;
    }
  }
  if (manifest) assert.ok(heavyEvents > 0, 'heavies stomp');
  // once at speed, the staggered slots advance their cycle exactly as fast (distance-matched: no foot sliding)
  for (let i = 0; i < n; i++) {
    const w = full.clip(v.eType[i], 'walk');
    const N = w ? w.frames - 1 : 1;
    const adv = (now: number, then: number) => (((now - then) % N) + N) % N;
    const d = Math.abs(adv(full.rowA[i], a0[i]) - adv(lod.rowA[i], b0[i]));
    assert.ok(Math.min(d, N - d) < 0.1, `slot ${i}: lod advanced ${adv(lod.rowA[i], b0[i])} vs full ${adv(full.rowA[i], a0[i])}`);
  }
});
