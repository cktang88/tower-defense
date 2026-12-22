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
| Behind a new run's loading screen | The new map, its shaders, monsters of wave 1 if they're missing. Skipped when the map is already standing |
| During a run | Monster kinds 4 waves ahead, room in the buffers for the coming wave, the next act's land from 3 waves before it |
| When asked for | Close-up models (3 to 4 MB for each kind), homeland pages |
| Never | 55 of the 89 kit pieces, which nothing draws |

Music and sounds are made by code, so there is nothing to fetch.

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

## Limits
- Code and styles: the goal is 945 kB compressed. Over it the build only warns, so that it never holds back a fix; over 1050 kB it stops (`CODE_GOAL_KB` and `CODE_STOP_KB` in `vite.config.ts`). The war calls' worker, 17 kB, is loaded later. rollshade's 39 spells and three elements the game never casts are cut at build time (`tools/rollshade-trim.mjs`); a new spell or element must be added to its lists, and a test says so. The same goes for the model loader's extensions (`tools/gltf-trim.mjs`).
- Title models and ground 2300 kB, first wave's monsters 1800 kB, building pieces 1400 kB: `tests/loading.test.ts`.

## Tools
- `?perf=1` shows the worst frame and what caused it, and has a button that copies a report.
- `node tools/perf/loadtrace.mjs <url> [--play] [--waves n] [--acts] [--runs n] [--kbps n] [--shots dir]` gives the timeline.
- `node tools/perf/shaderlog.mjs <url> --play` lists the shaders that held up a frame.
- `node tools/perf/shaderaudit.mjs <url> [--list] [--gl] [--idle 60]` lists every shader before the title on real browser WebGPU without a graphics card, with cost and duplicates. `drawaudit.mjs` does the same for the draws in a frame at two zooms.
- `node --import tsx tools/perf/loadbench.mts` gives processor time per job without a browser.
