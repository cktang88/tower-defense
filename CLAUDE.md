# Cataclysm Foundry: notes for agents

3D roguelike horde tower defense. Vite + TypeScript (strict) + three 0.186 imported as `three/webgpu`, with TSL from `three/tsl`.
Never import plain `three`. The sim (`src/sim`) is pure, deterministic TS. Renderers live in `src/render/*`, the DOM UI in `src/ui`.

## Checks before every commit
- `npx tsc --noEmit` is clean and `npm test` passes.
- `node --import tsx tools/balance/bot.mts 2 smart` still wins when you touched gameplay.
- Commit small and often. Stage only your own files, because other agents keep uncommitted work in the tree.
- The git index is shared, so another agent's staged files can land in your commit. Commit through a private index instead:
  `export GIT_INDEX_FILE=$(mktemp -u); git read-tree HEAD; git add <your files>` (or `git apply --cached your.patch`), then `git commit`, and run `unset GIT_INDEX_FILE` before you pull or push. Afterwards, run `git reset -q -- <your files>` in the normal index so those files no longer show as changed.

## Verify visuals cheaply: the ladder (machine has 4 CPUs and ~15 GB RAM shared by many agents)
Climb only as far as you need. **Never start with a full-game Chromium screenshot.**

1. **Maths first, no rendering.** Use `tools/lightrender/metrics.mts` from a test or script:
   - `projectedPx(obj, gameplayCamera())` gives on-screen size; a unit should be ≥ 25 px tall at the gameplay camera.
   - `aimError(pivot, barrelDir, target)` checks that the muzzle points at the target.
   - `contrast(actorColour, groundColour)` checks readability; aim for ≥ 3:1.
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
