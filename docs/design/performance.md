# Performance: how the game stays smooth

Goal: a steady 60 frames a second on a mid-range laptop with 10,000 foes on the board and every element firing, with no
visible hitches. That leaves 16.7 ms per frame; the main thread should use 8 ms or less of it.

## The rules
1. **The battle never depends on the frame rate.** The sim runs in fixed steps of 1/40 s (`src/game/clock.ts`), the same
   step the balance bot uses. What is drawn is a blend of the last two steps: foes, shots, beams, turrets and
   militia from the same moment. Anything that jumped (spawned, rewound, blinked, burrowed) is not blended.
2. **A slow frame may not make the next one slower.** At most 14 ms of sim per frame. Past that the battle runs slower, the
   speed buttons say so ("running at 2.1x"), and the outcome is unchanged.
3. **The camera moves by real time, first thing in the frame** (`src/render/camera.ts`), so picking, culling and detail all
   use the view that is about to be drawn.
4. **Nobody pays for what nobody sees.** Foes out of view get no instance, shadow, signs or animation
   (`src/render/horde/cull.ts`). A margin keeps shadows, tall marks and fast turns from popping.
5. **Detail follows size on screen**: full mesh, crowd mesh, far mesh, then a flat picture baked from the crowd mesh
   (`src/render/horde/impostor.ts`). Each richer level also has a cap (`LEVEL_CAP`: 16, 160, 400 foes); the nearest keep it.
   Levels after the first are lit per vertex or from a few shared colours (`crowdlight.ts`), not by the full light list.
6. **Never cause a shader rebuild in play**: no adding or removing lights, no switching shadows, multisampling or render
   targets. Change sizes, rates, counts and uniforms instead.
7. **No garbage in per-frame or per-tick code.** Reuse arrays; garbage collection is a hitch.
8. **Effects may hide at most a third of the foes in a packed lane** (`tools/lightrender/coverage.mts` for signs on foes,
   `shot-coverage.mts` for towers' shots). `crowd.packedNear()` shrinks them over a dense lane.

9. **Effects have a budget of screen area** (`src/render/fx/view.ts`): nothing off screen or under a pixel or two, and each
   layer may cover only its share. Over it, the same pieces stay out every frame, so nothing flickers. Noise in effect shaders
   comes from one small texture (`fx/noise.ts`), never from computed octaves.
10. **Send only what changed.** Never mark an attribute `DynamicDrawUsage`: three then sends all of it in every pass. Give shared
   uniforms (time, sun) `.setGroup(renderGroup)`, or three writes them once per object. A mesh with nothing in it gets
   `visible = false`. An `InstancedMesh` of up to 1,024 is sent whole each frame: size it with `src/render/instances.ts`.
11. **Slow work is a job** (`src/perf/scheduler.ts`), in slices, or `when: 'calm'` if it cannot be sliced. That includes shaders:
   `kindJob` also builds each monster's shadow shader and its picture before it is needed.

## Quality
Settings: Auto (default), Low, Medium, High, Ultra. `src/perf/governor.ts` holds two ladders, *picture* (shadow rate, contact
shading and, last, resolution, never under one pixel per CSS pixel) and *load* (particles, far-mesh distance). Auto steps down after two seconds of missed frames, and up
only after a long steady stretch, one rung as a trial; a failed trial doubles the wait before the next. Where it settles is
remembered for the next visit. It never touches the sim, the number of foes, or their size and colours.
Edges are kept still by `src/render/post/steady.ts` (High and Ultra): the last picture, found again by depth, is mixed into this one
while the camera moves. It is one cheap pass and two targets of the picture's size; only the last picture rung goes without.
Ultra draws up to 4K, the others up to about 1440p.

## Measuring
- `tools/perf/frame.sh [9,15,19] [frames]`: the whole frame, part by part, on waves 9, 15 and 19 with 27 to 30 towers and a moving
  camera, bundled like the shipped game. Its last line is our own code without the submission. The build machine's speed drifts by a
  fifth from run to run: compare two commits only by turns, at least four runs each, and give the range. On a busy machine only the *mean* of the *cpu* column holds: that clock ticks every 4 ms.
  The software card draws only the first frames (`GPU=1`: all), or its threads take turns with what is measured. `PIPES=1` names shaders built mid-run,
  `DRAWS=1` lists draw calls, `ALLOC=1` lists garbage, `PROF=file` writes a profile for `tools/perf/top.mjs`.
- `node --import tsx tools/perf/latesim.mts 19 200`: one sim step in the same battle, with a hash of the outcome.
- `STORY=1 ... frame.mts 19 325`: 600 foes at once, a boss, 2,000 deaths at once and a fast zoom, with the worst frame of each.
- `node --import tsx tools/lightrender/flicker.mts 62,120,120/0.5 out`: how much each part of the picture (grass, bridges, foes ...)
  shimmers under a slowly creeping camera, 0 to 255. Under 1 is calm. Compare runs of the same tool version only.
- `?bench=1` in the game: the speed test for a real computer. It prints its build, reloads once if a newer one is out, freezes
  the battle while it switches parts off, compares each part with the frames just before and after, and lists what the slowest
  tenth of frames spend extra time on. Results are kept in [performance-runs.md](performance-runs.md).
- In the game: `?perf=1`, then "Copy report".

## What one round of thrift bought (December 2026)
Wave 19 in `tools/perf/frame.mts` (about 4,840 foes, 27 towers, 500 frames), *cpu* milliseconds a frame. Old and new ran in turns on
the same busy build machine, two runs each, averaged; "before" is `78df1e9`. Other people's commits of those hours are in "after" too.

| part | before | after |
|---|---|---|
| sim tick | 7.4 | 6.0 |
| horde | 3.4 | 2.7 |
| towers | 0.8 | 0.8 |
| spell effects | 3.9 | 2.8 |
| element effects | 0.6 | 0.5 |
| environment | 1.3 | 0.6 |
| **our own work together** | **17.3** | **13.4** |
| garbage collection | 1.1 | 0.8 |

Garbage fell from about 4,400 to 3,100 KiB a frame. The goal was 7 ms and this is not it: the sim step alone takes 6, spread
thinly over the crowd's pushing, walking and damage, so what is left there is the worker below, which would bring the rest to about 7.

What helped, and what to keep to:
- **Give number fields a fraction from the start** (`asFractions`, `src/sim/fmath.ts`). A field that held only whole numbers
  changes the shape of its object at its first fraction, and every hot function that touched it is thrown away and compiled again.
- **Keep rare branches out of hot functions**: the first time one runs, the whole compiled function is dropped. Hence the small steps
  `wear`, `stride`, `tread` ... in `world.ts`.
- **Fractions handed to a function that is not inlined are garbage**, one object each. In loops over all foes write them into a typed array.
- **What the eye cannot follow is drawn every other frame**: lamps' pools, ground layers, weather in the air, signs on small foes.
- `Math.hypot` is slow and makes garbage; effects use `fx/hypot.ts`. The sim keeps its own, because its results must not change by a bit.
- The interface redraws five times a second (`Game.uiTick`), and only what changed.

**The round after it.** With 4,850 foes on the build machine (467b735 and now by turns, four runs each, middle of the four): our own code 12.0 ms (11.1 to
13.6) to 10.0 ms (9.2 to 11.2) in a middling frame, 19.8 to 15.2 ms for the slowest twentieth. The goal of 7 ms is not reached.
Over 1,000 foes a sim step is cut in three (`World.part`) and spread over the frames up to it.
What is left has no large single item (the largest function takes half a millisecond); half of it is the sim, hence the next point.

## Next big step for the processor: the sim in a worker, not WebAssembly
Not built; this is the recommendation. One 1/40 s step with about 9,200 foes costs 10 to 12 ms of processor time on the build
machine, and it lands whole in two frames of three at 60 fps. At 3x speed there are two steps in every frame.

- **WebAssembly with SIMD** means rewriting about 7,300 lines of sim. A step is mostly branches, neighbour searches and damage
  in strict order, which SIMD does not help, so a rewrite buys perhaps 1.5 to 2x (an estimate, not measured). Sine, cosine and
  powers would have to match JavaScript bit for bit, or saved runs and daily seeds change. The step would still block drawing.
- **A worker** runs the same code unchanged, so results stay identical, and takes the whole step off the drawing thread. Per
  step it sends the foe arrays that drawing reads (around 0.5 MB), plus shots, fields, towers and events. GitHub Pages cannot
  set the headers shared memory needs, so buffers are passed back and forth, which is enough. The cost is in the game code:
  10 files outside the sim read or change `world` directly (about 320 places). Those need a read-only copy for drawing and a
  list of commands for building and selling. Drawing already blends the last two steps, so it adds at most one
  step (25 ms) of delay.

Do it only if a speed test shows `sim tick` among the slowest frames' extra time.
