# Loading

What the game loads, when, and what it costs. The code is in `src/load/` (steps, screen, downloads), `src/perf/` (scheduler, stutter monitor) and `src/render/warm.ts` (shaders ahead of time).

## Rules
1. **Only the map and biome being played are ever fetched, built, uploaded or compiled.** The title screen shows the map of the saved run, or of the next run, so *Continue* and *Random* start without a wait. `tests/loading.test.ts` fails if one biome asks for another's files.
2. **Nothing long runs in one piece.** Work is a generator that yields every few milliseconds. `jobs.frame(mode)` runs slices within a budget: 2.5 ms a frame in a fight, 6 ms while building, 8 ms in menus, 14 ms at a time behind the loading screen.
3. **Loading never touches the sim.** When a slice runs depends on the computer, so a job must not read or write anything the sim uses.
4. **The bar is honest.** Each step owns a share equal to its measured cost and reports real counts. It never goes back.
5. **What isn't here yet has a stand-in.** Plain monster bodies, plain masonry, a flat ground colour, the inspector's glyph.
6. **The set of lights and the fog node never change** (`sky.ts`). three rebuilds every shader on screen when they do. Lamps are 8 fixed slots.

7. **Shaders: written one by one, compiled side by side.** Writing one is JavaScript; the graphics driver then works on up to 24 at once (`write`, `room` in `warm.ts`). The land's are written before the fortress is built, so the two overlap.
8. **One material, one shader.** three writes a shader for every `InstancedMesh`, even with the same material. Use `ScatterMesh` with a `placed()` material (`src/render/instances.ts`) for shapes that share one. `tests/shader-count.test.ts` fails above 36 before the title.
9. **A pool with nothing in it is not drawn and not built** (`src/render/sleep.ts`). It gets its shader on the title screen, or stays hidden until it is ready.
10. **Players see what is being made, not internals.** No counts of shaders or slices.

## When things load

| When | What |
|---|---|
| Behind the title's loading screen | Code, ground pictures of one biome, 12 kit pieces, rocks, the map, the fortress, shaders of everything visible |
| On the title screen, in idle time | 22 kit pieces for towers, the militia, monsters of waves 1 to 5, map thumbnails, effect shaders, card art, pictures of collections, portrait shaders |
| Behind a new run's loading screen | The new map and its shaders, unless it stands already. Then all the battle can show: effects, the four spells, every monster of an opening battle (of a siege: wave 1) and up to four close-ups. 12 s at most, 3.5 s before the very first battle; what is left is made between waves. No loading screen when nothing is missing |
| During a run | Monster kinds 4 waves ahead, room in the buffers for the coming wave, the next act's land from 3 waves before it |
| When asked for | Close-up models of other kinds (3 to 4 MB each), homeland pages |
| Never | 55 of the 89 kit pieces, which nothing draws |

Music is streamed and starts after the title is up; the war calls come from a worker that is loaded later. Most other sounds are made by code.

## Measured

Same page, same options (`?seed=3&quality=low&nofx=1&noshadows=1&post=0`, a tiny window), same machine: 4 processors shared with other work and no graphics card, so **times are several times longer than on a player's computer and only the ratios mean anything**. Script time is what JavaScript used. The rest of a long task was software drawing. Measured with `tools/perf/loadtrace.mjs`.

| | Before | After |
|---|---|---|
| Downloaded when the title shows | 10.8 MB, 156 files | 4.3 MB, 75 files |
| Downloaded at the first playable frame | 14.0 MB, 209 files | 8.7 MB, 167 files |
| Longest script block, whole session | 17 900 ms | 480 ms |
| Script blocked before the title | 25 000 ms in 2 blocks | about 12 000 ms in slices, screen moving throughout |
| New run on another map, longest script block | 10 000 to 13 900 ms | 145 ms, behind the loading screen |
| Next act's land appears, script in that frame | not measured: built and compiled in one frame | 90 ms (frost), 48 ms (inferno) |
| Shapes in memory after 3 more runs | 182, 226, 260, 293 | 157, 157, 157 |
| Shapes / pictures through all three acts | not measured | 153/25, 152/23, 153/23 |

### 23 December: with the paintings
`.github/workflows/loadtrace.yml` measures the commits named in `tools/perf/loadtrace.json` in turn on one GitHub machine (processor slowed
4 times, 20 Mbit/s, no drawing, first battle). Middle of three runs; compare only within a run of the workflow.

| Commit | Title | Click to battle | Downloaded at the title |
|---|---|---|---|
| Run A: `7d45a83`, before the first painting | 25.6 s | 19.8 s, it built another land first | 4.17 MB |
| Run A: `1517a2a`, all paintings | 22.7 s | 1.9 s | 4.64 MB |
| Run B: `f44ced1`, first title painting only | 21.6 s | 1.0 s | 4.59 MB |
| Run B: `4e82bf4`, title in 4K | 21.7 s | 1.2 s | 4.60 MB |
| Run B: `1517a2a`, all paintings | 23.3 s | 1.5 s | 4.64 MB |

Of the 1.6 s between the last two titles, about 1.2 s is the step that builds the land, which holds no painting.

That step is won back. In Node, one build per process, middle of seven, The Three Roads, all four measured in turns on the same machine:

| Building the land | In all | Longest slice |
|---|---|---|
| `7d45a83`, 22 December | 1597 ms | 135 ms |
| `f44ced1`, 23 December, early | 1716 ms | 82 ms |
| `0093174`, before this change | 2166 ms | 117 ms |
| After it | 1433 ms | 43 ms |

In the browser on GitHub (processor slowed four times, three runs in turns, middle one): the land step 5725 to 4443 ms, the title 19.4 to 18.5 s, the first
playable frame 24.0 to 23.0 s. The longest slice left in that step is about 210 ms there (some 50 ms at full speed): the ground painting's first draw builds its shader.

What had grown: every try at placing a tree was compared with everything placed so far, and the dense woods made that thousands of tries against hundreds
of trees; the far fir woods were built in one piece. Those are fixed, and the foot of the cliffs, the road distances and the shape builder are faster too.
`tools/perf/landbench.mts` prints the steps and a hash of the map and of all that stands on it: 48 lands (8 maps, 3 biomes, 2 seeds) came out the same as before.

### What each step costs
| Step | Script, ms | Longest slice, ms |
|---|---|---|
| Code starts (three, rollshade and the game are evaluated) | 480 | 480, can't be split |
| Map for the title | 180 | 180 |
| Stone patterns (noise texture) | 350 | 36 |
| Building pieces | 590 | 63 |
| Renderers | 370 | 108 |
| The land | 1600 | 99 |
| Ground pictures | 140 | 29 |
| Fortress | 1600 | 146 |
| Shaders | 12 800 with waiting | 367 |
| First light | 20 000 with waiting, nearly all software drawing | 58 |

### Blocks in the old game
| Block | Script, ms | Cause |
|---|---|---|
| Page start | 7200 | Fortress 2200, land 1900, noise 500 twice, ten monster bodies 500, effects 650 |
| First frame | 17 900 | Every shader on screen, written and compiled inside one frame |
| Pieces arrive | 2000, twice | The fortress built again from the real pieces |
| New run | 10 000 to 13 900 | Another fortress and land. New lights and fog made every shader on screen new as well |

![The loading screen while the land is built, with two files missing, near the end on a slow connection, and without the game's code](../screenshots/loading-screen.jpg)

Right: real loads with files blocked on purpose. Left: the same page with the bar and texts set by hand.

## Shaders, before and after (2026-12-22)
The user saw "Materials, N of 122". Reproduced at normal quality on any browser: 38 from rollshade (all its spells' debris), 34 scenery (11 rocks with one material were 11 shaders), 21 of our own effects, 29 towers, fortress, crowd and loot. They were built one after another, each waiting for the driver.

`tools/perf/shaderaudit.mjs`, seed 3, normal quality, small window, software graphics card on 4 shared processors. Counts and bytes are exact, times only compare with each other, and part of the gain is the lamp map and the painted ground.

| WebGPU | Before | After |
|---|---|---|
| Shaders built ahead of the title | 122 | 32 |
| Built inside a frame (shadows, lens, ground) | 49 | 31 |
| Shader text | 8.3 MB | 1.8 MB |
| Script time writing them | 8.3 s | 1.1 s |
| Shader step | 52 s | 1.9 s |
| Longest slice of that step | 1213 ms | 8 ms (82 ms in the ground step) |
| Title shown after | 60 s | 7 s |
| Built later, on the title screen | 308 | 205 |

On WebGL2 the count and text are the same (32, 1.7 MB) and writing fell from 28 s to 3 s. Total time there is software drawing and says nothing.

Keeping what three generates between visits was looked at and dropped: what it caches holds live buffers and textures, and depends on the browser and card. Browsers may keep compiled shaders themselves.

## A slow computer, before and after (2026-12-23)
Cold cache, 20 Mbit/s, processor 4 times slower, normal quality, WebGL2, draw calls left out (`--nocard`), so a real card's own time comes on top. Old (84ea0e4) and new (32005ee, which also holds other people's commits) in turns, two runs each; one old run of the first battle gave no result.

| | Before | After |
|---|---|---|
| Page opened to title | 31.9 to 33.3 s | 22.5 to 27.7 s |
| Click to first battle | 25.7 s | 1.2 to 1.4 s |
| Click to a siege (another land than the title's) | 29.6 to 32.2 s | 13.7 to 14.1 s |
| Longest freeze before the title | 2.2 s | 0.6 to 0.7 s |
| Longest freeze after the click | 0.7 to 1.2 s | 0.2 to 0.5 s |
| Longest freeze while playing on, acts included | 2.4 to 2.5 s | 0.3 to 0.4 s |
| Worst frame of a change of land | 78 to 1029 ms | 87 to 147 ms |
| Next land made ready during play (nobody waits) | 40 to 48 s, then 22 to 25 s | 45 to 47 s, then 19 to 20 s |

At full processor speed, one run each: title 8.8 to 7.7 s, siege 7.5 to 3.2 s, change of land 275 to 33 ms. Act 2's land took longer to get ready there, 7.2 to 9.7 s.

**Not reached:** no freeze over 100 ms. On the slow processor 21 to 32 remain before the title. The longest is the first empty frame (0.6 s): three writes the nested picture passes in one go. Most others are single shaders (0.1 to 0.4 s each), which can't be split either.

Later the engine start, the big effects and the fortress were cut into smaller slices. Three first visits each at 4x slowdown show no clear gain: 15 to 19 freezes over 100 ms before the title, 16 to 21 without the cuts.

Rules that came out of it:
- The title shows the land of the battle most likely to be next (`nextLevel`), so the first click finds it ready.
- Behind the loading screen, jobs of normal priority or lower wait until nothing the player needs has run for a second (`scheduler.ts`).
- The shadow map works out no colours (`shadowcut.ts`). A material that cuts holes in its shadow needs `maskShadowNode`.
- The scene keeps one draw depth (`warm.ts`): three writes every shader again when it changes.
- `mapAhead()` makes the next run's map in slices; `generateMap()` with the same arguments then returns it.

## Ready before the battle opens (23 December 2026)
Effect, spell and monster shaders used to be written only in the quiet between waves (`when: 'calm'`). Whoever began the first wave at once got
the rest, about forty, in the middle of the fight, one stop each. `readyStep` in `steps.ts` finishes them behind the bar.
`tools/perf/freezes.mjs`, wave 3 of The Warlord begun after a few seconds, old and new under the same load, nothing drawn, one run each:

| Longest gap between two frames in the wave | before | after |
|---|---|---|
| processor at full speed | 284 ms | 48 ms |
| three times slower | 844 ms | 150 ms |
| The bar, title to battle | 5.1 s | 11.2 s |

- Spell pools hold as many pieces as all spells at once use (`SPELL_BAR`, counted in the game). One too few is built in the frame that wants it.
- The march nobody sees at the start of an opening battle comes in slices of 11 ms (`Game.marchUnseen`), not up to 90 ms at once.
- Two slow-downs were on purpose and looked like a hung game: the beat when a Warlord falls (now 0.4 of the pace for 0.35 s, `BEAT` in `game.ts`) and the spell library's halt at every hit (`hitStopScale = 0`).
- Still built on first sight: shadow shaders of close-ups, boulders and props, 20 to 60 ms each.

## Limits
- Code and styles: the goal is 945 kB compressed. Over it the build only warns, so that it never holds back a fix; over 1050 kB it stops (`CODE_GOAL_KB` and `CODE_STOP_KB` in `vite.config.ts`). The war calls' worker, 17 kB, is loaded later. So are the Field Guide (`src/ui/guide.ts`, 34 kB), the speed test, and the screens and panels the title does without (`src/ui/screens.ts`, 73 kB: Forge, Foundry, goals, campaign, settings, rewards, report, end, enemy window, wave panel, and the styles of a run). These come in as soon as the title stands. Their functions are called through `src/ui/late.ts`, never imported directly (`tests/late-screens.test.ts`); a click before they are here waits in `UI.bring()`, and a download that fails says so and is tried again at the next click. What the title draws must not need their styles: only what the title waits for counts, and the loading bar fetches only that. Anything else nobody needs in the first minute belongs behind an `import()` too. rollshade's 39 spells and three elements the game never casts are cut at build time (`tools/rollshade-trim.mjs`); a new spell or element must be added to its lists, and a test says so. The same goes for the model loader's extensions (`tools/gltf-trim.mjs`).
- Title models and ground 2300 kB, first wave's monsters 1800 kB, building pieces 1400 kB: `tests/loading.test.ts`.

## Tools
- `?perf=1` shows the worst frame and what caused it, and has a button that copies a report.
- `node tools/perf/loadtrace.mjs <url> [--play] [--waves n] [--acts] [--runs n] [--kbps n] [--cpu n] [--nocard] [--level id] [--shots dir]` gives the timeline; `--cpu 4` slows the processor, `--nocard` leaves out drawing.
- `node tools/perf/freezes.mjs <battle> <seconds> <times slower> <url>` plays an opening battle and explains every slow frame.
- `node tools/perf/shaderlog.mjs <url> --play` lists the shaders that held up a frame.
- `node tools/perf/shaderaudit.mjs <url> [--list] [--gl] [--idle 60]` lists every shader before the title on real browser WebGPU without a graphics card, with cost and duplicates. `drawaudit.mjs` does the same for the draws in a frame at two zooms.
- `node --import tsx tools/perf/loadbench.mts` gives processor time per job without a browser.
- `node --import tsx tools/perf/landbench.mts [map] [land] [seed]` lists what building one land costs, step by step, its longest slices, and a hash to compare two versions by.
