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
- **rollshade** 0.6 — MIT, © 2026 tsuyatt (npm dependency). Big cinematic casts (`cast` events) are played through
  `engine.fx`; includes psrdnoise (MIT, Stefan Gustavson and Ian McEwan).
- **tslfx** — MIT, © 2024 Verekia. Reference for TSL shape/SDF patterns.

## Fonts

- **Cinzel** (Natanael Gama), **Alegreya Sans SC** (Huerta Tipográfica), **IM Fell English SC** (Igino Marini) —
  SIL Open Font License 1.1, bundled via the `@fontsource/*` npm packages.

## Structure kit meshes (`src/render/structures/`, `public/assets/models/structures/`)

- **KayKit Medieval Hexagon Pack 1.0, Dungeon Remastered 1.0, Halloween Bits 1.0** — CC0 1.0, Kay Lousberg
  (www.kaylousberg.com). Fetched/optimised by `tools/structures-kit.mjs`; piece list in `docs/research/assets.md`.
- **Poly Haven** Rock Wall 08, Worn Planks, Rusty Metal 02 — CC0 1.0 PBR scans, packed into the structure detail
  atlas by `tools/structures-textures.py`.
