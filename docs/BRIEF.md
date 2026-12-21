# Cataclysm Foundry — build brief for contributors

A 3D roguelike horde tower-defense in the browser. The player is a mad magical engineer who crafts towers
from modular spell components (Delivery + Element + Modifiers + Trigger) and defends a gothic fortress against
armies of hundreds to tens of thousands. Discovering broken combos is the point.

## Look

Stylized-realistic dark fantasy. Primary references (inspiration, never copies): **Cataclismo** (painterly
stylized-realistic medieval castles and hordes, soft warm light, rich detail), **Diablo IV** (gothic, desaturated
earth, warm torchlight vs cold ambient, heavy atmosphere), **Path of Exile 2**, **Grim Dawn**, **Kingdom Rush Vengeance**
(readable silhouettes), **Thronefall** (clean low-poly readability), D&D Monster Manual creatures.
Everything is built procedurally in three.js code — math, not downloaded models — but must be *detailed*:
bevelled stone blocks, trims, rivets, cloth banners, layered armour, emissive runes, hand-placed-looking props.
Readability from a high 3/4 camera (35–110 m away, FOV 38) matters more than tiny detail: strong silhouettes,
value contrast, saturated element colours reserved for magic.
See `docs/research/art-bible.md` when it exists (another agent is writing it) for palettes and rubric.

## Tech

- three **0.186.1**, `import * as THREE from 'three/webgpu'` and TSL from `'three/tsl'` (node materials:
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

## Shared contracts (read these files, do not change their exported shapes without saying so)

- `src/sim/map.ts` — `generateMap(seed, biome)`, `heightAt`, `roadAt`, `pathPoint`, `canBuild`, `FORTRESS`,
  `CHASM_FLOOR`, `MapData` (heights grid, paths, roadMask, chasmZ, bridges).
- `src/sim/enemies.ts` — `ENEMY_TYPES` (index = type id), `AFFIX` flags.
- `src/sim/components.ts` — deliveries, elements (with colours), modifiers, triggers.
- `src/sim/types.ts` — `HordeView` SoA arrays, `Tower`, `Projectile`, `Field`, `FxEvent`, `BeamDraw`, `DamageNumber`.
- `src/render/engine.ts` — `Engine` { renderer, scene, camera, fx, quality, time }.

## Testing here (no GPU: SwiftShader software rendering, slow)

- Each module gets a standalone preview page `tools/preview-<name>.html` + `tools/preview-<name>.ts` that builds
  only that module on a small scene (and calls `window.__ready = true` once the first frame rendered).
- Start your own vite on your own port: `npx vite --port <PORT> --strictPort &` (kill it when done).
- Screenshot: `node scripts/shot.mjs "http://localhost:<PORT>/tools/preview-<name>.html" <scratch>/x.png 1500 960 540`.
  First load compiles shaders and can take 30–120 s; keep pages small; always run under `timeout 300`.
- Save final showcase screenshots to `docs/screenshots/<name>-*.png` (960x540 is fine).
- Commit small and often directly on `main` with clear messages, ending with the two trailer lines:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01BpmvtUPFqpwWPbAgd5PJrg`.
  Before each commit: `git pull --rebase -q origin main` (others commit in parallel), `npx tsc --noEmit`, then push
  `git push -q origin main`. Only `git add` your own files. Never commit node_modules.
