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

Also shipped (fetched by `tools/structures-kit.mjs`, baked to vertex colour by `tools/structures-bake.py`):

| Pack | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Castle Kit](https://opengameart.org/content/castle-kit) (OpenGameArt mirror of kenney.nl) | Kenney | CC0 1.0 | bolt ballista, square / hexagonal tower storeys (bolt, beam, meteor), walls, gates, rocks (`k_*` pieces) |
| [KayKit Character Pack: Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | Kay Lousberg | CC0 1.0 | militia knights (`public/assets/models/units/knight.glb`, rigged, 10 bundled clips kept) |
| KayKit Halloween Bits fence, Medieval Hexagon blacksmith and rocks | Kay Lousberg | CC0 1.0 | barricade sections, smelter forge, golem hero boulders |

Evaluated but not shipped: Quaternius Animated Monster Pack (CC0, no golem in it); the OpenGameArt golems
found were CC-BY 3.0 / GPL, so the hero golem is assembled from CC0 kit rocks on the existing rig instead.

## Horde animation (mocap and clips)

Baked by `tools/anim/bake.mjs` into `public/assets/anim/` (bone-matrix textures). Raw sources are fetched into the
gitignored `tools/anim/.cache` by `tools/anim/fetch.sh`; no raw BVH, FBX or Mixamo data is committed.

| Source | Author | Licence | Used for |
| --- | --- | --- | --- |
| [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) (BVH conversion by B. Hahne, mirrored at [meshula/cmu-mocap](https://github.com/meshula/cmu-mocap)) | Carnegie Mellon University | Free for any use; may be included in commercial products, not resold as data. Only retargeted, baked clips are shipped | 35_01 walk, 35_17 jog, 08_11 slow long-stride walk, 08_05 walk/stride, 77_19 limp |
| [KayKit Character Pack: Skeletons 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | Kay Lousberg | CC0 1.0 | Rig_Medium bake target; skeleton walk/run, attacks, hits, deaths, jump poses |
| Universal Animation Library 1 and 2 (Standard) | Quaternius | CC0 1.0 (`License.txt` in the zips) | Crouch walk/idle, zombie idle and scratch (optional UAL mannequin bake target) |

## Horde character models (`public/assets/models/horde/`)

Baked by `tools/horde/bake-models.mjs` (sources fetched into the gitignored `tools/horde/.cache` by
`tools/horde/fetch.sh`). Every model is a KayKit character on Rig_Medium. Parts are merged into one primitive.
The palette texture is baked to vertex colour, and some types are recoloured. Weapons sit on the hand slots.
The models are skinned at runtime from the baked clips in `public/assets/anim/`. LOD1 comes from meshoptimizer,
then glTF-Transform weld and reorder.

| Type | Model (+ weapons) | Pack | Author | Licence |
| --- | --- | --- | --- | --- |
| goblin (Gutter Goblin) | Caveman, skin recoloured olive; dagger / 1H axe / bone blade kits | KayKit Mystery Series 5 (Feb 2025) + Adventurers 1.0 + Skeletons 1.0 | Kay Lousberg | CC0 1.0 |
| orc (Tusk Brute) | Barbarian, skin recoloured green-grey; 2H axe, or 1H axe + barbarian shield | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 |
| skeleton (Bone Legionary) | Skeleton_Warrior; bone blade / axe, small or large shield | KayKit Character Pack: Skeletons 1.0 | Kay Lousberg | CC0 1.0 |
| imp (Cinder Imp) | Tiefling, red grade, hair darkened | KayKit Mystery Series 5 (Jun 2025) | Kay Lousberg | CC0 1.0 |
| ogre (Mountain Ogre) | Werewolf_Wolf, fur re-tinted; 2H axe ×1.4 | KayKit Mystery Series 4 (Oct 2023) | Kay Lousberg | CC0 1.0 |
| burrower (Delve Maw) | Werewolf_Wolf, dark grade | KayKit Mystery Series 4 (Oct 2023) | Kay Lousberg | CC0 1.0 |
| shaman (Hex Shaman) | Necromancer; bone staff | KayKit Skeletons (Complete Collection v4) + Skeletons 1.0 | Kay Lousberg | CC0 1.0 |
| boss (Abyssal Warlord) | BlackKnight (large rig, re-seated on Rig_Medium); 2H sword ×1.5 | KayKit Mystery Series 5 (Sep 2024) + Adventurers 1.0 | Kay Lousberg | CC0 1.0 |
| wraith (Rime Wraith) | Skeleton_Rogue, desaturated, translucent; bone blade | KayKit Character Pack: Skeletons 1.0 | Kay Lousberg | CC0 1.0 |
| juggernaut (Siege Juggernaut) | Skeleton_Golem (large rig, re-seated on Rig_Medium) | KayKit Skeletons (Complete Collection v4) | Kay Lousberg | CC0 1.0 |

Sources: [KayKit-Character-Pack-Skeletons-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) and
[KayKit-Character-Pack-Adventures-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) (`LICENSE.txt`: CC0).
The Mystery Series and Complete Collection v4 characters ([kaylousberg.itch.io/kaykit-series-4](https://kaylousberg.itch.io/kaykit-series-4),
[-series-5](https://kaylousberg.itch.io/kaykit-series-5); itch asset licence: CC0) are fetched from the CC0 mirror
[series-ai/jam-ready-assets](https://github.com/series-ai/jam-ready-assets), which keeps the licence file next to each pack.
`fetch.sh` saves those licence files next to the models.
Other candidates checked: Quaternius Ultimate Monsters (CC0, 43-joint rig, not on the shared Rig_Medium, so not used).
Grab3D creatures (labelled CC0, but 800k-poly AI-style meshes) were rejected.

## UI skin and icons

`RESVG_DIR=<dir with @resvg/resvg-js> python3 tools/ui/bake.py` bakes everything under `public/assets/ui/` (1x and
2x WebP) and generates `src/ui/skin.css` (bitmap variables and 9-slice insets) and `src/ui/icons.css`. The skin is lit
offline in numpy: height maps for bevels, rivets, hammer dimples and filigree become normals, and a top-left key light
gives diffuse, specular and a fake environment reflection over albedo and normal maps from the scans below. Kenney's UI
Pack RPG Expansion was the first choice but kenney.nl was unreachable from the build machine, so every frame is baked here.

| Source | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Metal 053 C](https://ambientcg.com/a/Metal053C), [Metal 038](https://ambientcg.com/a/Metal038) | ambientCG | CC0 1.0 | hammered iron plate, frames, buttons, rails |
| [Metal 055 A](https://ambientcg.com/a/Metal055A) | ambientCG | CC0 1.0 | bronze streaks and grime |
| [Leather 037](https://ambientcg.com/a/Leather037) | ambientCG | CC0 1.0 | card backing |
| [Rock 030](https://ambientcg.com/a/Rock030) | ambientCG | CC0 1.0 | hotbar console, socket wells |
| [Paper 005](https://ambientcg.com/a/Paper005) | ambientCG | CC0 1.0 | burnt parchment |
| [Fabric 026](https://ambientcg.com/a/Fabric026) | ambientCG | CC0 1.0 | wave banner cloth |
| [game-icons.net](https://game-icons.net) ([SVGs](https://github.com/game-icons/icons)) | Lorc, Delapouite, Skoll, Guard13007, Willdabeast, Sbed, Carl Olsen, Caro Asercion | CC BY 3.0 | 147 icons (map in `tools/ui/icons.json`) |
| game-icons.net | Zeromancer | CC0 | heart-plus (repair) |
| [Pirata One](https://fonts.google.com/specimen/Pirata+One) | Rodrigo Fuenzalida, Nicolas Massi | SIL OFL 1.1 | banners, logo |
| [IM Fell English italic](https://fonts.google.com/specimen/IM+Fell+English) | Igino Marini | SIL OFL 1.1 | flavour and lore text |
