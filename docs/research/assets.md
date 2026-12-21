# Structure assets (towers, fortress)

All third-party meshes used by `src/render/structures/` are CC0. They are fetched and optimised by
`node tools/structures-kit.mjs` (shallow `git clone` of the packs, then
`gltf-transform optimize --texture-compress webp --texture-size 1024 --compress false --instance false`) into
`public/assets/models/structures/<id>.glb`. At runtime `src/render/structures/kit.ts` flattens each piece and
bakes its palette-atlas colour into vertex colours, so kit pieces merge into the shared structure geometry and
keep one material and the same draw calls.

| Pack | Author | Licence | Source | Pieces (ids) |
| --- | --- | --- | --- | --- |
| Medieval Hexagon Pack 1.0 | Kay Lousberg (KayKit) | CC0 1.0 | [KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0) | castle, tower_a, tower_b, tower_base, tower_catapult, blacksmith, mine, barracks, church, archery, well, windmill, wall, wall_gate, wall_corner_a/b, wall_corner_gate, destroyed, scaffolding, fence_wood, fence_stone, boulder, barrel, crate, flag, weaponrack, target, stone_pile, rock_a/b/c |
| Dungeon Remastered 1.0 | Kay Lousberg (KayKit) | CC0 1.0 | [KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) | d_wall, d_wall_broken, d_wall_cracked, d_wall_arched, d_wall_window, d_wall_gated, d_wall_corner, d_wall_half, d_wall_pillar, d_pillar, d_pillar_deco, d_column, d_stairs, d_rubble, d_rubble_half, d_torch, d_barrier, d_barrier_col, d_chest, d_keg, d_banner, d_banner_thin |
| Halloween Bits 1.0 | Kay Lousberg (KayKit) | CC0 1.0 | [KayKit-Game-Assets/KayKit-Halloween-Bits-1.0](https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0) | h_shrine, h_crypt, h_arch_gate, h_pillar, h_lantern, h_post_skull, h_fence |

## PBR detail textures

`node`-free packer: `python3 tools/structures-textures.py` downloads the 1k JPEG scans through the Poly Haven
API and packs `public/assets/textures/structures/detail.webp` (1536 × 512; cells stone | wood | metal;
R = normalised luminance detail, G/B = OpenGL normal x/y). The structure material samples it triplanar in
object space (~1.4 m tiles), picking the cell per vertex (metalness → metal, brown hue → wood, else stone).

| Scan | Author | Licence | Cell |
| --- | --- | --- | --- |
| [Rock Wall 08](https://polyhaven.com/a/rock_wall_08) | Poly Haven | CC0 1.0 | stone |
| [Worn Planks](https://polyhaven.com/a/worn_planks) | Poly Haven | CC0 1.0 | wood |
| [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) | Poly Haven | CC0 1.0 | metal |

Evaluated but not shipped (yet): Quaternius Modular Medieval / Fantasy Props, Kenney Castle Kit and Tower
Defense Kit (CC0; their download pages were not reachable from the build sandbox).
