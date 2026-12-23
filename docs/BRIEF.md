# Cataclysm Foundry — build brief for contributors

A 3D roguelike horde tower-defense in the browser. The player is a mad magical engineer who crafts towers
from modular spell components (Delivery + Element + Modifiers + Trigger) and defends a gothic fortress against
armies of hundreds to tens of thousands. Discovering broken combos is the point.

## Look

Stylized-realistic dark fantasy. Primary references (inspiration, never copies): **Cataclismo** (painterly
stylized-realistic medieval castles and hordes, soft warm light, rich detail), **Diablo IV** (gothic, desaturated
earth, warm torchlight vs cold ambient, heavy atmosphere), **Path of Exile 2**, **Grim Dawn**, **Kingdom Rush Vengeance**
(readable silhouettes), **Thronefall** (clean low-poly readability), D&D Monster Manual creatures.
Monsters, towers' moving parts, land and effects are our own, made by code; masonry comes from CC0 kits (KayKit, Kenney), motion from motion
capture. All of it must be *detailed*: bevelled stone, trims, rivets, cloth, layered armour, emissive runes.
Readability from a high 3/4 camera (35 to 120 m away, FOV 38) matters more than tiny detail: strong silhouettes,
value contrast, saturated element colours reserved for magic. No board is dark or maroon.
Palettes and rubric: `docs/research/art-bible.md`. The measure for light and land is the paintings in `docs/art/`
(`node --import tsx tools/keyart/pair.mts <out> shelf|winter own,62` puts the game beside one).

## Tech

- three **0.186**, `import * as THREE from 'three/webgpu'` and TSL from `'three/tsl'` (node materials:
  `MeshStandardNodeMaterial`, `MeshBasicNodeMaterial`, `SpriteNodeMaterial`, `positionNode`, `colorNode`,
  `emissiveNode`, `instanceIndex`, `attribute()`, `time`/uniforms, `mx_noise_float`, `mx_fractal_noise_float`, etc.).
  Never import from plain `'three'` (it would load a second copy). Addons: `three/addons/...`.
- `WebGPURenderer` falls back to WebGL2 (that's what runs in headless tests here). No raw GLSL ShaderMaterial.
- rollshade 0.6 (`import { FXSystem, effect } from 'rollshade'`) is available for big cinematic casts
  (see `node_modules/rollshade/README.md`). The engine owns the FXSystem (`engine.fx`, null in fast mode).
- Vite 8 + TypeScript strict. `npx tsc --noEmit` must pass.
- Scale: 1 unit = 1 metre. Map spans x,z ∈ [-100,100]. Goblin ≈ 1.1 m tall, ogre ≈ 3.8 m, boss ≈ 7.5 m,
  towers ≈ 4–9 m tall, fortress ≈ 30 m wide and up to ~25 m tall.
- Performance: thousands of enemies → InstancedMesh / merged geometry, few draw calls, no per-enemy Object3D.
  Animate in the vertex shader (TSL) where possible. Avoid per-frame allocations.

## Where to look first

- `docs/TODO.md`: what is open, and what waits for the owner. Balance is paused: no numbers of waves, prices, damage or rewards change until they ask.
- `src/sim/`: the battle. `components.ts` (weapons, elements, runes), `specs.ts` and `paths.ts` (specialisation), `enemies.ts`, `map.ts`, `types.ts`.
  Pure and deterministic, in fixed steps of 1/40 s; nothing in it may read the clock, the screen or a job's progress.
- `src/game/`: a run (`game.ts`), the ten opening battles (`levels.ts`), Danger, goals, saves.
- `src/render/engine.ts`: `Engine` { renderer, scene, camera, fx, quality, time }.
- `src/load/steps.ts`: what is loaded when. **A new effect, monster or spell must be ready before the battle opens**, or its first use stops the game.
- `docs/design/`: one page for each part. `docs/design/wording.md` holds the words players read.

## Rules that came from the owner

- No enemy resists more than 80% of anything. Huge damage comes only from specialisations that work with the right runes, and cards never name those runes.
- Crowd weapons (Gatling, Siege Orb, Tesla Coil) stay bad at bosses. Different weapons want different runes.
- The camera never moves by itself. Paths of enemies and flyers are drawn quietly. No tints or flashing over monsters' skins.
- Stray shots leave a small mark, not a cloud. No effect shows the edge of its quad (`tests/quad-edges.test.ts`).
- The tower report opens after every wave, before the reward cards.

## Testing here (no graphics card: software rendering, slow)

The rules for checks, commits and cheap pictures are in `CLAUDE.md`. In short: maths first, then one part drawn in Node
(`tools/lightrender/shot.mts`), the whole game in a browser only at the end.

- `tools/test.sh --changed` runs the tests a change touches. GitHub runs all of them, and plays the game (`play.yml`), on every push to main.
- Slow frames: `tools/perf/freezes.mjs` plays an opening battle and says what each one was busy with. Two versions against each other: `framecost.yml`.
- Pushing to main puts the game online; `version.json` on the site names the commit that is live.
- Commit small and often on `main` with `tools/commit.sh`, then `tools/push.sh`. Never commit node_modules or raw motion capture.
