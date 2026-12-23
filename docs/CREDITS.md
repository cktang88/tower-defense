# Credits

Third-party code, techniques and assets used in Cataclysm Foundry. Add your entry when you port or adapt something.

## Spell VFX (`src/render/fx/`)

Techniques adapted (rewritten in TSL for instancing; no files copied verbatim):

- **VFX Shots 2 / VFXPlayground2Gen2ThreeJS** — MIT, © 2026 mohamedachrefelouafi.
  "Event Horizon" black hole (photon-ring fresnel rim, Keplerian-sheared accretion disc bands, infall streaks),
  "Tempest Crown" lightning (branching growth, crossed-strip ribbons), ground decals and shockwave ideas.
  Used in `fields.ts`, `lightning.ts`, `ribbons.ts`, `decals.ts`.
- **spell-vfx-pack** — MIT, © 2026 Techartist. Closed-form "age formula" GPU particles (drag + gravity, no
  simulation), camera-facing glow cores with halos and star rays, torn shockwave rings.
  Used in `particles.ts`, `sprites.ts`, `decals.ts`.
- **VFX Forge** (https://github.com/kevintngo/vfx-forge) — MIT, © 2026 Kevin Ngo. `tools/fxbake/gas.c` adapts its gas and fire
  solver, volume marching and explosion recipe; the flipbooks in `public/assets/textures/fx/` are recorded with it.
- **rollshade** 0.6 — MIT, © 2026 tsuyatt (npm dependency). Big cinematic casts (`cast` events) are played through
  `engine.fx`; includes psrdnoise (MIT, Stefan Gustavson and Ian McEwan).
- **tslfx** — MIT, © 2024 Verekia. Reference for TSL shape/SDF patterns.

## Music (`public/assets/music/`, `src/music/`)

Music by **Lennart Hassels**, [freemusicarchive.org/music/lennart-hassels](https://freemusicarchive.org/music/lennart-hassels/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shortened and looped, loudness adjusted (`tools/music/bake.py`).

- From *Musica Immortalium I*: [Musica Immortalium](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/musica-immortalium/), [These Forlorn Lands](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/these-forlorn-lands/), [Ancestries & Origins](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/ancestries-origins/), [The Iron Vow](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/the-iron-vow/), [The Broken](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/the-broken/), [Safe Haven](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/safe-haven/)
- From *Musica Immortalium II*: [The Ragged Coast](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/the-ragged-coast/), [Caravan](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/caravan/), [Ancient Monolith](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/ancient-monolith/), [False Overseer](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/false-overseer/), [Betrayal](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/betrayal/), [New Beginnings](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/new-beginnings-2/)

Nobody has confirmed whether the pieces are registered with YouTube's Content ID, so a video of the game could be claimed.

## Fonts

- **Cinzel** (Natanael Gama), **Alegreya Sans** (Huerta Tipográfica), **IM Fell English italic** (Igino Marini) —
  SIL Open Font License 1.1, bundled via the `@fontsource/*` npm packages.

## Structure kit meshes (`src/render/structures/`, `public/assets/models/structures/`)

- **KayKit Medieval Hexagon Pack 1.0, Dungeon Remastered 1.0, Halloween Bits 1.0** — CC0 1.0, Kay Lousberg
- **Kenney Castle Kit** — CC0 1.0, Kenney (kenney.nl; fetched from the OpenGameArt mirror)
  (www.kaylousberg.com). Fetched/optimised by `tools/structures-kit.mjs`; piece list in `docs/research/assets.md`.
- **Poly Haven** Rock Wall 08, Worn Planks, Rusty Metal 02 — CC0 1.0 PBR scans, packed into the structure detail
  atlas by `tools/structures-textures.py`.

## Horde character models (`src/render/horde/`, `public/assets/models/horde/`)

- **Sculpted horde (all ten types)**: original work for this project, CC0 1.0. Signed-distance sculpts in
  `tools/monsters/types/*.mjs`, polygonised, skinned, painted (AO, cavity, edge wear) and decimated to two LODs by
  `tools/monsters/build.mjs`; each type has its own rig (`tools/monsters/rigs/`) that the mocap bake targets.
  No third-party meshes or textures are used. The militia are made the same way.
- (Retired) KayKit character packs by Kay Lousberg (CC0 1.0) were the previous horde models; their baker
  `tools/horde/bake-models.mjs` now writes outside `public/`. KayKit Skeletons clips are still animation sources.

## Ideas from other people's shaders

No files or code were copied; the shaders here are our own.

- [norio/three-gtvbao](https://github.com/norio/three-gtvbao) (MIT): contact shading that keeps the distance beside the result and reads it back by depth (`src/render/post/contact.ts`). The sampling follows McGuire, Mara and Luebke, "Scalable Ambient Obscurance" (2012).
- [gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies) (MIT): what makes lake ice look deep, and a snow crust that glitters (`src/render/environment/terrain.ts`, `terrainBake.ts`).

## Battlefield terrain surfaces (`src/render/environment/`, `public/assets/textures/env/`)

- **ambientCG** (Lennart Demes), CC0 1.0 PBR scans, 1K-JPG sources packed by `tools/pack-surfaces.py` into
  `<Set>_c.webp` (colour × softened AO, 1024) and `<Set>_n.webp` (NormalGL xy + displacement, 512):
  [Ground037](https://ambientcg.com/a/Ground037), [Grass004](https://ambientcg.com/a/Grass004),
  [Ground080](https://ambientcg.com/a/Ground080), [Ground067](https://ambientcg.com/a/Ground067), [Ground103](https://ambientcg.com/a/Ground103),
  [Gravel040](https://ambientcg.com/a/Gravel040), [Rock023](https://ambientcg.com/a/Rock023),
  [PavingStones070](https://ambientcg.com/a/PavingStones070),
  [Snow006](https://ambientcg.com/a/Snow006). Ground037 and Gravel040s (a copy of Gravel040) are half that size: they are seen only in the painting of the ground. Scans are used as detail ratios over the biome palette.
- **Poly Haven** CC0 1.0 photoscanned rocks — [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01),
  [Boulder 01](https://polyhaven.com/a/boulder_01), [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02),
  [Rock 07](https://polyhaven.com/a/rock_07), [Rock 09](https://polyhaven.com/a/rock_09), [Stone 01](https://polyhaven.com/a/stone_01).
  Simplified to 500–1000 triangles with baked AO by `tools/env-rocks.mjs` into `public/assets/models/env/rocks.glb`
  (geometry only; surfaced at runtime with the Rock023 triplanar scan).
- The carved landmarks (stone king, giant's sword, dragon skull), `public/assets/models/env/landmark-*.bin`: own work, made by `tools/landmarks/sculpt.mts`, CC0

## War horns and drums (`public/assets/warcalls/`)

Changed from the originals (cut, slowed, layered, filtered); details per file in `docs/research/assets.md`.

- "[Dungchen Festival Horns - Bhutan](https://freesound.org/people/RTB45/sounds/192680/)" by RTB45, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- "240815 FR Alphorns in Metzeral" [1](https://freesound.org/people/kevp888/sounds/755354/), [2](https://freesound.org/people/kevp888/sounds/755422/) and [4](https://freesound.org/people/kevp888/sounds/755817/) by kevp888 (Kevin Luce), www.freesound.org, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Low brass: [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html), free for any use.
- Cow horn (craigsmith), shofar (Sonicsheep), hunting horn (kkkdrekkk), from Freesound; drums, timpani and cymbal from VSCO 2 Community Edition and VCSL (Versilian Studios): CC0 1.0.
