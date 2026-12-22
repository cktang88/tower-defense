# Cataclysm Foundry: notes for agents

3D roguelike horde tower defense. Vite + TypeScript (strict) + three 0.186 imported as `three/webgpu`, with TSL from `three/tsl`.
Never import plain `three`. The sim (`src/sim`) is pure, deterministic TS. Renderers live in `src/render/*`, the DOM UI in `src/ui`.

## Checks before every commit
- `npx tsc --noEmit` is clean and `npm test` passes.
- `node --import tsx tools/balance/bot.mts 2 smart` still wins when you touched gameplay.
- Commit small and often. Stage only your own files, because other agents keep uncommitted work in the tree.
- The git index is shared and main moves under you, so commit only with the script:
  `tools/commit.sh -F msg.txt file...` for whole files, or `-p my.patch` when a file also holds someone else's hunks.
  Do not hand-roll `git read-tree` + `git commit`: a commit landing in between gets silently undone.
- Before committing from an old worktree, update it to origin/main first; pass `-b <the commit you started from>` and the script refuses files that changed on main since.
- While working, run only the tests near your change: `tools/test.sh tests/x.test.ts`. The full `npm test` waits its turn, so run it once, right before pushing.
- Never use `git stash`: worktrees share one stash list, so `pop` can hand you another agent's work. Save a patch file instead.
- Before you push, read the printed file list. A file you did not touch means you are about to undo someone's work.

## Effects never show their quad
- Everything see-through must be exactly nothing in the outer 3% of its quad, colour and cover. `exp(-4 r)` is not. Multiply glows and smoke by `rim(r)`,
  drawn shapes by `hem(r)` or `pane(c)`, and draw shapes that fill their quad on one `PAD` larger (all in `src/render/fx/tslutil.ts`).
- Haze goes only through `haze()` (`src/render/haze.ts`): three's own `fog()` adds haze colour to the empty part of every additive or premultiplied quad.
- Constant `smoothstep` edges go up; for the other way use `ss()`. In a fragment shader the mesh's own coordinates are `positionGeometry`: `positionLocal` has already been moved by `positionNode`.
- `tests/quad-edges.test.ts` fails for a new see-through material until it is listed in `tools/lightrender/edges.mts`; that tool also draws every kind of every effect:
  `node --import tsx tools/lightrender/edges.mts --only marks --sheet out.png`.

## Verify visuals cheaply: the ladder (machine has 4 CPUs and ~15 GB RAM shared by many agents)
Climb only as far as you need. **Never start with a full-game Chromium screenshot.**

1. **Maths first, no rendering.** Use `tools/lightrender/metrics.mts` from a test or script:
   - `projectedPx(obj, gameplayCamera())` gives on-screen size; a unit should be ≥ 25 px tall at the gameplay camera.
   - `aimError(pivot, barrelDir, target)` checks that the muzzle points at the target.
   - `contrast(actorColour, groundColour)` checks readability; aim for ≥ 3:1.
   - Judge brightness only with `LR_ACES=1` on `shot.mts` (the game's tone curve; `tools/monsters/biome.mts` sets it and the low-ground lift itself): without it bleached colours look fine.
   - Assert bounding boxes, muzzle and emitter positions, path curvature and lengths, gait maths (stride × cadence ≈ ground speed) in `tests/*.test.ts`.
2. **Render just your part, in Node, no browser** (about 1 s and 200 MB):
   `node --import tsx tools/lightrender/shot.mts <scene-module.mts> out.png [W] [H]`
   - The scene module default-exports `async (THREE, TSL) => ({ scene, camera, frames? })`.
   - `frames: [{ t, before(t) }]` renders a strip side by side, for damage states, animation phases or levels.
   - Example: `tools/lightrender/examples/barricade.mts`.
   - It runs three's WebGPURenderer on Dawn (npm `webgpu`) with SwiftShader Vulkan from `/opt/pw-browsers`, set up in `tools/lightrender/env.mts`.
   - Render targets get no tone mapping or output transform beyond the sRGB encode at readback, so the full post chain is not represented.
3. **Full game, only for final integration:** one at a time, with `?fast=1` unless you are judging post or lighting.
   - Build: `npx vite build --outDir <scratch>/dist --emptyOutDir`
   - Serve: `npx vite preview --outDir <scratch>/dist --port <yours> --strictPort --bypass-lock &`
   - Shoot: `PRE="<js>" timeout 590 node scripts/shot.mjs "http://localhost:<port>/?seed=3&fast=1" out.png 6000 1280 720`
   - `window.app` exposes `beginRun({seed})`, `game.startWave()`, `advance(sec)`, `focusHorde(dist)`, `rig` and `?demo=showcase|gatling|cluster|frost|blackhole|lighthouse`.
   - Kill only the servers you start.
4. **Offline DCC work** (retargeting, model clean-up): prefer scripted, headless tools such as `@gltf-transform/cli`, `pip install bpy`, or Baku (headless Blender with a JS API, CLI and MCP; GPL; Linux x86_64). Commit only baked outputs.

## Assets
CC0, or attribution licences recorded in README credits and `docs/research/assets.md`. Never commit raw Mixamo, Rokoko or CMU BVH files; commit baked, retargeted clips only.
