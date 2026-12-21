# Horde animation: contract for the horde renderer

Owner: animation. The horde renderer (`src/render/horde/*.ts`) consumes this folder; it does not edit it.
Everything here is pure TS except `skin.ts` and `loader.ts` (three/webgpu + TSL).

## Pipeline

```
tools/anim/fetch.sh <folder with the UAL zips>   # sources -> tools/anim/.cache (gitignored, never committed)
node --import tsx tools/anim/bake.mjs [kind..]   # retarget + animation pass + bake -> public/assets/anim/
node --import tsx tools/lightrender/shot.mts tools/anim/preview.mts out.png 520 700   # gait preview, no browser
npm test                                          # tests/anim.test.ts: gait maths + no-slide on the baked clips
```

1. **Sources** (licences in `docs/research/assets.md`): CMU mocap BVH (walks, jog, heavyset walk, limp), KayKit
   Rig_Medium clips (attacks, hits, deaths, jumps; CC0), Quaternius UAL 1/2 (crouch, zombie idle/scratch; CC0).
2. **Retarget** (`tools/anim/lib/rig.mjs`, Node, no Blender): rest-delta world-rotation transfer between T-poses
   through a canonical humanoid map (`MAPS.kaykit | ual | cmu`); hips translation scaled by hip-height ratio.
   Any humanoid glTF works once its bone names are added to `MAPS`.
3. **Animation pass per type** (`bake.mjs`): pick the steadiest left-to-left mocap cycle, rotate to +Z, make it
   in place against the *output* phase (so the residual surge is kept), seam-blend the loop, retime toward the
   type's duty factor (slow around the plants for heavies, snappy for light units), quantise poses for the undead
   shamble, stride-warp toward the Froude target, deepen the CoM "down" position for heavies, lean the spine,
   **foot-lock** every contact run and solve two-bone leg IK, then measure stride, contacts, footfalls and drift.
4. **Bake**: skin matrices `jointWorld × inverseBind` per frame → RGBA16F texture rows.

## Bake format (`public/assets/anim/`)

- `manifest.json` → `AnimManifest` (`format.ts`). Per type: `rig`, `bin`, `joints`, `rows`, `width = joints × 3`,
  `jointNames` (= the glb skin's joint order, so `JOINTS_0` indexes directly), `modelHeight` (rest height in glTF
  units: scale the mesh by `renderHeight / modelHeight`), `hipFrac`, `renderHeight` (sim height × RENDER_SCALE),
  and `clips[role] = { start, frames, loop, duration?, strideN?, footfalls?, contactL/R?, ankles? }`.
- `<kind>.bin`: little-endian float16, `rows × width × 4`. Row = one frame. Texel `3j + r` = row `r` of joint `j`'s
  3×4 skin matrix (model space of the glb: Y up, +Z forward, +X left). Loops repeat their first pose as the last
  row, so `floor(row)` / `floor(row) + 1` never crosses a clip.
- Rig baked now: `rig_medium` for all ten types (KayKit Skeletons/Adventurers/Werewolf/Golem etc. re-bound onto
  the Skeleton_Minion 1.0 bind pose: same 41 joints and inverse binds, verified). The `ual_mannequin` target
  (Quaternius UAL, realistic proportions) is still in `tools/anim/config.mjs: RIGS` if a type ever gets a
  realistic-proportion body. Rigid attachments (helmets, weapons): pre-transform to model space and skin them
  with weight 1 to their parent joint.
- Rig_Medium has short (chibi) legs: hip at 0.175 of the model height. Froude is computed on that real leg
  length, so a 4.2 m ogre on these legs has L ≈ 0.73 m. Heavy weight therefore comes from the authored pass
  (long-stride slow-walk mocap, slow-in plant retime, 1.6–2× deeper CoM drop, lean, slow turns, crossfades).

## Clip roles

`walk`, `run` (phase-aligned locomotion cycles: phase 0 ≈ left heel strike), `idle`, `attack`, `hit`, `stun`,
`air` (thrown; add your eSpin tumble on top), `death` (one-shot, holds the last pose). Flyers (imp, wraith) have a
flight/float cycle in `walk` and no foot plants.

## Runtime API

```ts
import { HordeAnimator, loadHordeAnim, animSkin, clipRow, gaitPlayback } from './anim';
const { manifest, textures } = await loadHordeAnim();          // fetches manifest + bins, makes DataTextures
const anim = new HordeAnimator(manifest);                       // per-slot SoA state machine (pure TS)
// per type material:   const sk = animSkin(textures[kind]);   // TSL: sk.position / sk.normal in glb model space
//                      positionNode = instanceTransform(sk.position * renderHeight / modelHeight)
// per frame:           anim.sizeJitter[i] = yourRenderJitter;  // optional, keeps strides matched to drawn size
//                      anim.update(world, dt, attackWeight);  // optional Float32Array per slot (or (i) => w)
//                      anim.lod[i] = 0 | 1 | 2;  // optional: full update every 1 / 2 / 4 frames (far, off-screen)
//                      iAnim[i] = (anim.rowA[i], anim.rowB[i], anim.blend[i], anim.flinch[i]);
//                      use anim.yaw[i] (rate-limited turning), anim.pitch[i]/roll[i] (lean, rad, about the feet)
//                      footfalls: anim.events[0 .. anim.eventCount*4) = (x, z, strength, type), ground y in
//                      anim.eventY[e] -> dust / shake. Only steps with impact x scale >= anim.minFootfall (0.2):
//                      heavies (ogre, juggernaut, warlord); orc steps no longer crowd the 256-event buffer.
```

`gaitPlayback(type, groundSpeed, dt, instanceSeed, scale?, state?) -> { clip, phase, rate, blend, stride, fr }` is
the pure single-instance version (distance-matched: `phase += groundSpeed·dt / stride`, so stride × cadence =
ground speed and feet don't slide). The animator reads `eStun`/`eHeld` from World when present.

State machine: walk ⇄ run (Froude blend, ±0.08 hysteresis) ⇄ idle (< 0.15 m/s) ⇄ attack (your weight, else
stalled < 20% speed for 0.3 s) ⇄ stun (eStun/eHeld) ⇄ air (eAir) → death (eDying; compressed to 85% of the
dying window). Crossfades 0.15 s (0.3 s heavy). Hit flinch on the rising edge of eFlash: light units blend 55% of
the `hit` clip; heavies (mass ≥ 8) only get `flinch` 0.35. Frozen units pause.

Cost: ~0.6 ms per frame at 8k units (`node --import tsx tools/anim/bench.mts 8000`), ~0.5 ms with `lod`. With
`lod` set, a light walker between its staggered full updates only advances its phase at its last rate (feet stay
planted); spawns, deaths, hits, throws, stuns, crossfades and heavies always get the full update, and the state
machine, speed and yaw catch up with the accumulated dt.

Death window: the sim keeps a corpse for `DEATH_WINDOW[kind]` (src/sim/enemies.ts: 0.9 s light, ogre 1.6,
juggernaut 1.8, warlord 2.0; render-only, kills and wave clear are unaffected). Death clips are baked to about
0.85 × that window.

## Gait table (`gait.ts`, rendered size, sim speed)

L = hipFrac × rendered height. Fr = v²/(gL). Target stride λ = 2.3·Fr^0.3·L (Alexander). Cadence = v / baked stride.

| Type | Rig | Loco | v | Gait | Source | Duty target | Bob (×L) | Lean | Turn (rad/s) | Footfall |
|---|---|---|---|---|---|---|---|---|---|---|
| goblin | rig_medium | biped | 4.6 | scurry-run, jittered | CMU 35_01 / 35_17 (snappy retime) | 0.36 | 0.14 | 0.38 | 14 | – |
| orc | rig_medium | biped | 3.0 | heavy jog | CMU 35_01 / 35_17 | 0.45 | 0.11 | 0.21 | 6 | 0.08 |
| skeleton | rig_medium | biped | 3.4 | jerky shamble, in step | KayKit Walking_D_Skeletons / Running_B, 6 poses/step | 0.5 | 0.06 | 0.09 | 8 | – |
| imp | rig_medium | fly | 5.2 | wingbeat 2.4 Hz × size^-½, 60% downstroke | procedural on KayKit Jump_Idle | – | – | 0.26 | 10 | – |
| ogre | rig_medium | biped | 1.9 | heavy walk, slow-in plant, CoM drop ×1.7 | CMU 08_11 (slow long stride) | 0.7 | 0.09 | 0.17 | 1.05 | 0.55 |
| burrower | rig_medium | biped (low) | 3.2 | crouched stalk | UAL Crouch_Fwd_Loop | 0.55 | 0.07 | 0.17 | 5 | 0.05 |
| shaman | rig_medium | biped | 2.6 | hobble | CMU 77_19 (limp) | 0.58 | 0.05 | 0.14 | 6 | – |
| warlord | rig_medium | biped | 1.3 | stately heavy walk, plant ×0.65, CoM drop ×2 | CMU 08_11 | 0.75 | 0.09 | −0.05 | 0.52 | 1.0 |
| wraith | rig_medium | float | 4.0 | glide, robe sway 0.6 Hz | procedural on KayKit Idle | – | 0.11 | 0.17 | 8 | – |
| juggernaut | rig_medium | biped | 1.4 | ram walk, CoM drop ×1.6 | CMU 08_05 (walk/stride) | 0.72 | 0.07 | 0.12 | 0.8 | 0.8 |

Measured results (stride, achieved duty, drift) are printed by `bake.mjs` and stored per clip in the manifest.

## Credits

CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu; BVH conversion by B. Hahne): free for use, may be
included in products; we ship only retargeted, baked matrices. KayKit Character Pack: Skeletons (Kay Lousberg,
CC0). Quaternius Universal Animation Library 1 and 2 (CC0).
