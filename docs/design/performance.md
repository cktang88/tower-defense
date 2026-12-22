# Performance: how the game stays smooth

Goal: a steady 60 frames a second on a mid-range laptop with 10,000 foes on the board and every element firing, with no
visible hitches. That leaves 16.7 ms per frame; the main thread should use 8 ms or less of it.

## The rules
1. **The battle never depends on the frame rate.** The sim runs in fixed steps of 1/40 s (`src/game/clock.ts`), the same
   step the balance bot uses. What is drawn is a blend of the last two steps: foes, shots, beams, turrets, golem and
   militia from the same moment. Anything that jumped (spawned, rewound, blinked, burrowed) is not blended.
2. **A slow frame may not make the next one slower.** At most 14 ms of sim per frame. Past that the battle runs slower, the
   speed buttons say so ("running at 2.1x"), and the outcome is unchanged.
3. **The camera moves by real time, first thing in the frame** (`src/render/camera.ts`), so picking, culling and detail all
   use the view that is about to be drawn.
4. **Nobody pays for what nobody sees.** Foes out of view get no instance, shadow, signs or animation
   (`src/render/horde/cull.ts`). A margin keeps shadows, tall marks and fast turns from popping.
5. **Detail follows size on screen**: full mesh, crowd mesh, then the far mesh under about 24 px (`LOD2_SIZE_PER_100M`).
   `tools/monsters/build.mjs` writes all three.
6. **Never cause a shader rebuild in play**: no adding or removing lights, no switching shadows, multisampling or render
   targets. Change sizes, rates, counts and uniforms instead.
7. **No garbage in per-frame or per-tick code.** Reuse arrays; garbage collection is a hitch.
8. **Effects may hide at most a third of the foes in a packed lane** (`tools/lightrender/coverage.mts` for signs on foes,
   `shot-coverage.mts` for towers' shots). `crowd.packedNear()` shrinks them over a dense lane.

## Quality
Settings: Auto (default), Low, Medium, High, Ultra. `src/perf/governor.ts` holds two ladders, *picture* (shadow rate, contact
shading and, last, resolution, never under one pixel per CSS pixel) and *load* (particles, far-mesh distance). Auto steps down after two seconds of missed frames, and up
only after a long steady stretch, one rung as a trial; a failed trial doubles the wait before the next. Where it settles is
remembered for the next visit. It never touches the sim, the number of foes, or their size and colours.
Ultra draws up to 4K, the others up to about 1440p.

## Measuring
- `node --expose-gc --import tsx tools/perf/frame.mts [9,15,19] [frames]`: the whole frame, part by part, on waves 9, 15 and 19
  with 27 to 30 towers and a moving camera. Read the *cpu* column on a busy machine. `PIPES=1` names shaders built mid-run,
  `DRAWS=1` lists draw calls, `ALLOC=1` lists garbage, `PROF=file` writes a profile for `tools/perf/top.mjs`.
- `node --import tsx tools/perf/latesim.mts 19 200`: one sim step in the same battle, with a hash of the outcome.
- In the game: `?perf=1`, then "Copy report".
