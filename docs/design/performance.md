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
   (`src/render/horde/impostor.ts`). Each richer level also has a budget of triangles (`BUDGET` in `src/render/horde/levels.ts`); the nearest keep it, and a handful of foes are all drawn in detail.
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
Settings: Auto (default), Low, Medium, High, Ultra. `src/perf/governor.ts` holds two ladders. *picture* gives up what is extra first: rock relief,
detail of nearer rock and trees, stones and tufts, then contact shading and most glare passes; after that the shadow rate, and last of all
resolution, never under 0.7 pixels per CSS pixel. *load* is particles and the far-mesh distance. Auto steps down after a second of missed frames,
each step eased in over 1.5 s (`ease.ts`), and up only after a long steady stretch, one rung as a trial; a failed trial doubles the wait before the
next. Where it settles is remembered for the next visit. It never touches the sim, the number of foes, or their size and colours.
Edges are kept still by `src/render/post/steady.ts` (High and Ultra): the last picture, found again by depth, is mixed into this one
while the camera moves. It is one cheap pass and two targets of the picture's size; only the last picture rung goes without.
Ultra draws up to 4K, the others up to about 1440p.

## Measuring
- `tools/perf/frame.sh [9,15,19] [frames]`: the whole frame, part by part, on waves 9, 15 and 19 with 27 to 30 towers and a moving
  camera, bundled like the shipped game. Its last line is our own code without the submission. The build machine's speed drifts by a
  fifth from run to run: compare two commits only by turns, at least four runs each, and give the range. On a busy machine only the *mean* of the *cpu* column holds: that clock ticks every 4 ms.
  The software card draws only the first frames (`GPU=1`: all), or its threads take turns with what is measured. `PIPES=1` names shaders built mid-run,
  `DRAWS=1` lists draw calls, `ALLOC=1` lists garbage, `PROF=file` writes a profile for `tools/perf/top.mjs`.
- `node tools/perf/thick.mjs "<url>?webgl=1&seed=3&quality=high"`: the same in the real page, 29 towers, a tower's panel open: milliseconds by part and by function.
- `node --import tsx tools/perf/latesim.mts 19 200`: one sim step in the same battle, with a hash of the outcome.
- `STORY=1 ... frame.mts 19 325`: 600 foes at once, a boss, 2,000 deaths at once and a fast zoom, with the worst frame of each.
- `node --import tsx tools/lightrender/flicker.mts 62,120,120/0.5 out`: how much each part of the picture (grass, bridges, foes ...)
  shimmers under a slowly creeping camera, 0 to 255. Under 1 is calm. Compare runs of the same tool version only.
- `?bench=1` in the game: the speed test for a real computer. It prints its build, reloads once if a newer one is out, freezes
  the battle while it switches parts off, compares each part with the frames just before and after, and lists what the slowest
  tenth of frames spend extra time on. Its first lines say in words what is slow (graphics card, our own code, or waiting for
  neither) and the dearest parts; it names the quality step played with, contact shading, browser and card. Results are kept in [performance-runs.md](performance-runs.md).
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
Not built. Wait for a speed test from a player's computer (`?bench=1`) and do it only if `sim tick` is a large part of its slowest
frames. WebAssembly would mean rewriting about 10,000 lines of branches and neighbour searches that SIMD does not help, with sine and
powers matching bit for bit, and the step would still block drawing.

**What reads the World today.** 47 files in `src/render`, 22 in `src/ui` and 19 in `src/game` name it. Drawing reads some 60 of the 110
per-foe arrays and the towers, shots, beams, fields, posts, stones and events. The interface and picking also *ask* it things (`near`,
`canBarricade`, `routeBlock`, `effectiveRange`, `inspect`). Changes are fewer and sit together: nearly all in `game.ts` and `run.ts`
(gold, lives, relics, bonuses, building, selling, gates).

**The way round rewriting 88 files:** the page keeps an ordinary `World` as a *mirror*. The worker owns the true one and sends each
finished step; the mirror takes the arrays over and brings towers up to date by id. Readers and questions stay as they are. Only
changes become orders, which the worker carries out between two steps and answers.

**Cost of a step's message**, measured at 4,756 foes: all 110 foe arrays 1.8 MB, 0.15 ms to copy, and that copy is made in the worker
(the page gets the buffer itself and sends the old one back, so GitHub Pages' missing shared memory does not matter). Copying 27
towers 0.19, 69 shots 0.23, the rest measured 0.1 ms. Posts, stones and the underground are not measured. Allow 1 ms a step on the page.

**Steps, each a commit that leaves the game working:**
1. Every change goes through one list of orders, still on the page. Test: orders replayed from the list give the same hash.
2. A step is packed and unpacked into the mirror, still on the page, behind a switch. Test: the mirror equals the World.
3. `?worker=1`: the worker runs the wave, the page has the true World between waves. Test: the same hash with and without.
4. On by default. No worker, or one that dies: back to the start-of-wave save and today's way.

**What is delicate.** Building in a wave is answered a step later (25 ms), so the button must show it at once. Gold is spent on the page
and earned in the worker: the worker decides. A save made in a wave, inspecting and hit-stop need the worker's answer. Waves called
early overlap, so the handover needs the whole World, not only what a save holds. Determinism is safe: same code, same steps, and an
order's step number is kept with it.

**Gain, an estimate:** of today's 10 ms at 4,850 foes the sim is about 4.5, so about 6 to 6.5 ms are left, and the slowest twentieth
falls from 15 to about 9 to 10. More foes and 3x speed gain more, as the step is what grows. **It does not help** the submission to the card
(about 8 ms more here), the card itself, crowd and spell drawing, or a computer with two cores; and drawing runs one step (25 ms) later.

**Effort, an estimate:** three to five hours for one agent, most of it testing, and half of it step 1. Step 1 clashes with everybody who works in
`game.ts`, so it wants a quiet hour there.

## Long play: does a siege creep up?

`node tools/perf/soak.mjs "<url>?webgl=1&seed=3&quality=high" --minutes 20 --speed 3` lets a bot play a whole siege, prints memory, card objects and frame time each minute, then opens the last save in a fresh page and lists what the old page holds more of.
Measured on WebGL2 with software drawing. At normal speed (47 minutes, before the fixes) the script's own objects, textures, sounds and page elements stayed flat. Shapes and their buffers grew at every break.

| End of a siege, 14 towers, 3x speed | Before the model fix | Now | Fresh page, same save |
|---|---|---|---|
| Tower models | 72 MB | 40 MB | 0.3 to 5 MB |
| Shapes on the card | 780 | 543 | 399 to 445 |
| Buffers in memory | 399 MB | 360 MB | 347 to 367 MB |

- Tower models: up to 60 old levels were kept. Now what stands, the next level, the first level of the hand and a few more (`trim` in `towers.ts`).
- WebGL2 vertex arrays were never freed and kept deleted buffers alive (`vaos.ts`). WebGPU has none.
- A tower struck by a heavy foe trembled for the rest of the siege (`hitT` was never counted down) and sent all its parts to the card in every frame. With that fixed, and with both pages at normal speed (the first comparison left the old page at 3x), the old page sends 53.5 uploads a frame and a fresh one 53.7. A calm frame takes 5.1 against 4.6 ms.
- What lies on the ground stays in the picture while the player chooses a card after a wave, because time stands still then. That is not growth.

## The thick of it in the real page (December 2026)
An earlier form of `thick.mjs`, about 5,450 foes on the build machine, old and new by turns, four runs each, mean. A frame there holds about two sim steps, because the machine only manages 25 to 35 frames a second.

| ms a frame | before | after |
|---|---|---|
| whole frame | 28.6 | 25.7 |
| sim | 12.5 | 10.0 |
| three's own work (`render`) | 8.2 | 7.9 |
| browser and driver | 6.6 | 6.5 |
| crowd data (`update`) | 3.2 | 3.2 |
| interface, a tower's panel open | 0.4 | 0.4 |

- Damage sums by element were written to a record by a changing name on every hit. They lie in a list now (`dmgRecord`), and `hurt()` costs half.
- Every foe a black hole threw looked along its whole road from the start. It starts from its own place now (`roadNextTo`, same result, `tests/road-next-to.test.ts`).
- The damage numbers read the size of the page in every frame, which makes the browser lay it out first.
- The interface is not worth more work: with the panel shut it costs the same.

## The script's side of a frame, today against yesterday (23 December 2026)
`node tools/perf/thick.mjs "<url>?webgl=1&seed=3&quality=high"` keeps 1,000, 2,500 and 4,600 foes of wave 16 alive before 28 towers, one sim step
a frame, with nothing drawn (`--short 1` one line each, `--prof f` a profile, `--alloc 1` garbage, `--whole 1` a real wave and its slow frames).
Unminified builds by turns, four runs each, mean ms a frame. Runs of one build lie up to 60% apart, so differences under 2 ms prove little.

| foes | 22 Dec (4277cd0) | 23 Dec, morning (8202fe4) | after this round (5c06359) |
|---|---|---|---|
| 1,000 | 15.5 | 13.8 | 13.7 |
| 2,500 | 17.4 | 18.0 | 16.5 |
| 4,600 | 21.0 | 23.2 | 19.7 |
| 4,600: sim | 4.7 | 7.4 | 6.4 |
| 4,600: three's own work | 8.9 | 8.0 | 6.5 |

- The sim got dearer with c525114 (roads run straight over bridges): 6.4 to 8.2 ms a step in Node, best of six. Its code only shapes the map, so the
  battle differs: the profile grows where black holes and burning ground hurt whoever stands in them.
- three went through about 100 values before every draw, 12,000 a frame. `render/lessupdates.ts` looks at what belongs to the pass, a light, a
  texture once per shader and pass. The first version (1307f98, which the table shows) did the same for the material and could draw with another
  material's opacity, or another pass's camera; corrected in 35eeda9. Corrected, it saves about 0.7 of 8.8 ms of drawing at 2,500 foes (four runs
  each by turns, ranges overlap). The picture is the same to the last bit: WebGL2 in the game (wave 16), WebGPU in `tools/lightrender/world.mts`
  (battle and shots, two zooms; `LR_THREE=1` draws three's own way).
- Garbage at 4,600 foes: 2,060 to 1,800 KiB a frame, the horde's drawing 498 to 200. Collecting it costs 0.1 to 0.2 ms a frame, so the rest (the sim,
  about 600) is left: mostly numbers handed from one function to another.
- Tried and dropped: one loop per row of the grid in `near()`. No faster.

### What a tower's path costs
`node --import tsx tools/perf/pathcost.mts` (23 Dec): ms a sim step for one level 9 tower with a path, over the same tower without. Four runes that make many hits
(multishot, chain, split, explosive), each battle three times over with each step's best time. A bare step is 3 to 4 ms at 2,500 foes, 5 to 7 at 5,000.

- No path of any weapon costs 1 ms. The dearest is Storm of Steel: 0.56 and 0.74 ms at 2,500 and 5,000 foes, now 0.28 and 0.50, because a lightning jump finds the
  nearest foe in one pass (`nearestExcept`; same hashes in 117 path battles and six others). Most others stay under 0.2; where a run said more, a second one mostly did not.
- Fourteen towers with fourteen different paths at 5,000 foes, 1,200 steps, three sets: 7.0 to 7.2 ms a step, the slowest single one 13.4. Each step's best of four:
  in a single playing the slowest was 27.8, and what the machine did meanwhile is in that.

### Hitches in a whole wave
Wave 16 to the card after it. Let the calm before the wave finish first: a tool that starts at once sees shaders being built that a player never waits for.

| | before | after |
|---|---|---|
| wave start: where the ground bends, worked out in one go | 105 ms | 36 ms |
| a boss's war cry: two beams nobody had made ahead | 85 ms | under 30 ms |
| the report after the wave: drawn twice, laid out on the spot | 64 to 76 ms | 48 ms |
| in the calm after it: a boss's shape and shadow shader for the next wave | 80 to 105 ms | under 30 ms in three runs of four, 35 in one |

three has one material for all shadows and lends it each object's shape while drawing, so `compileAsync` cannot build a shadow shader by itself.
`Warmer.warmShadow` builds it from a copy (`shadowCopy`). Every value of the copy is in three's key, null and false apart: one wrong and the shader
is written again in the frame. After an update of three, `tests/hitches.test.ts` says whether that still holds.

## The new light against the day before, on GitHub (December 2026)
`.github/workflows/framecost.yml` compares the commits named in `tools/perf/framecost.json` by turns on one quiet machine: processor time of
the software card, middle value, spread at most 4%. It ranks two versions; it says nothing about milliseconds on a real card. Here
e623f46 against 0621e14 on High, zoom 62 and 120 (run 51272595028).

| cpu ms | 62 before | 62 after | | 120 before | 120 after | |
|---|---|---|---|---|---|---|
| land, 320 x 180 | 7247 | 5003 | -31% | 6879 | 3933 | -43% |
| wave 16, 600 foes in both | 12353 | 7806 | -37% | 9886 | 5560 | -44% |
| the same, 960 x 540 | 27134 | 24120 | -11% | 20315 | 17354 | -15% |
| wave 16 as each build plays it, 960 x 540 | 26624 | 32669 | +23% | 20110 | 18984 | -6% |

- The last row does not compare like with like: wave 16 left 613 foes before and 3,305 after, 71 and 358 of them in view at zoom 62.
- What fell is shapes: land in rows, simpler shapes for towers and buildings in the shadow map. **A pixel got about 10% dearer at 62 and 13% at 120**
  (the difference between the two picture sizes), so whatever is added to the look now has to be paid for per pixel.
- The bench redraws the shadow map every time; the game does so every second frame from the play camera.

## After the new rocks, roads and firs (23 December 2026)
The same workflow, 0621e146a (before rock banks and tall firs) against 3d1afcd, High, run 51394903991. In between it had been 17 to 22% dearer at zoom 120.

| | zoom 62 | zoom 120 |
|---|---|---|
| 960 x 540, whole wave | +1% | +1% |
| 960 x 540, 600 foes in both | 0% | 0% |
| 320 x 180, whole wave | +5% | +1% |
| 320 x 180, land without foes | +15% | +3% |
| 320 x 180, land without foes, Low | -13% | -13% |

- Beyond 80 to 94 m rock has a cheaper material with one picture read, in the same colours: this and noise filtered 4 instead of 16 times saved most.
- A bridge without cracks no longer reads the five pictures that draw them.
- "Low" in all runs before 51350876530 was really High: the bench ignored `Q=low`.
- Not in it: the shaders that stop the game when they are built in a fight. See [loading.md](loading.md).
