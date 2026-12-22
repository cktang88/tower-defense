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

