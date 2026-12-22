# Loading

What the game loads, when, and what it costs. The code is in `src/load/` (steps, screen, downloads), `src/perf/` (scheduler, stutter monitor) and `src/render/warm.ts` (shaders ahead of time).

## Rules
1. **Only the map and biome being played are ever fetched, built, uploaded or compiled.** The title screen shows the map of the saved run, or of the next run, so *Continue* and *Random* start without a wait. `tests/loading.test.ts` fails if one biome asks for another's files.
2. **Nothing long runs in one piece.** Work is a generator that yields every few milliseconds. `jobs.frame(mode)` runs slices within a budget: 2.5 ms a frame in a fight, 6 ms while building, 8 ms in menus, 14 ms at a time behind the loading screen.
3. **Loading never touches the sim.** When a slice runs depends on the computer, so a job must not read or write anything the sim uses.
4. **The bar is honest.** Each step owns a share equal to its measured cost and reports real counts. It never goes back.
5. **What isn't here yet has a stand-in.** Plain monster bodies, plain masonry, a flat ground colour, the inspector's glyph.
6. **The set of lights and the fog node never change** (`sky.ts`). three rebuilds every shader on screen when they do. Lamps are 8 fixed slots.

## When things load

| When | What |
|---|---|
| Behind the title's loading screen | Code, ground pictures of one biome, 12 kit pieces, rocks, the map, the fortress, shaders of everything visible |
| On the title screen, in idle time | 22 kit pieces for towers, the militia knight, monsters of waves 1 to 5, map thumbnails, effect shaders, card art, Codex pictures, portrait shaders |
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

## Limits
- Code and styles: 860 kB compressed. The build fails above that (`CODE_LIMIT_KB` in `vite.config.ts`).
- Title models and ground 2700 kB, first wave's monsters 1800 kB, building pieces 1400 kB: `tests/loading.test.ts`.

## Tools
- `?perf=1` shows the worst frame and what caused it, and has a button that copies a report.
- `node tools/perf/loadtrace.mjs <url> [--play] [--waves n] [--acts] [--runs n] [--kbps n] [--shots dir]` gives the timeline.
- `node tools/perf/shaderlog.mjs <url> --play` lists the shaders that held up a frame.
- `node --import tsx tools/perf/loadbench.mts` gives processor time per job without a browser.
