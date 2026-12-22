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
| KayKit Medieval Hexagon blacksmith and rocks | Kay Lousberg | CC0 1.0 | smelter forge, fortress boulders |

## Fire and smoke (`public/assets/textures/fx/`)

`flip-a.avif`, `flip-b.avif`, `flip-m.avif` are made by `tools/fxbake/bake.py` (nothing downloaded): a gas simulation adapted from
[VFX Forge](https://github.com/kevintngo/vfx-forge) (MIT, © 2026 Kevin Ngo; notice in `tools/fxbake/gas.c`), recorded from the game's camera.

## Horde animation (mocap and clips)

Baked by `tools/anim/bake.mjs` into `public/assets/anim/` (bone-matrix textures). Raw sources are fetched into the
gitignored `tools/anim/.cache` by `tools/anim/fetch.sh`; no raw BVH, FBX or Mixamo data is committed.

| Source | Author | Licence | Used for |
| --- | --- | --- | --- |
| [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) (BVH conversion by B. Hahne, mirrored at [meshula/cmu-mocap](https://github.com/meshula/cmu-mocap)) | Carnegie Mellon University | Free for any use; may be included in commercial products, not resold as data. Only retargeted, baked clips are shipped | 35_01 walk, 35_17 jog, 08_11 slow long-stride walk, 08_05 walk/stride, 77_19 limp |
| [KayKit Character Pack: Skeletons 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | Kay Lousberg | CC0 1.0 | Rig_Medium bake target; skeleton walk/run, attacks, hits, deaths, jump poses |
| Universal Animation Library 1 and 2 (Standard) | Quaternius | CC0 1.0 (`License.txt` in the zips) | Crouch walk/idle, zombie idle and scratch (optional UAL mannequin bake target) |

## Horde character models (`public/assets/models/horde/`)

Original procedural sculpts (CC0, made for this project; no third-party meshes). Each type module in
`tools/monsters/types/` is a signed-distance sculpt with bone and material ids on every primitive;
`node --import tsx tools/monsters/build.mjs [kind]` polygonises it (surface nets), blends and smooths skin weights,
paints vertex colour (material paint, baked AO, cavity dirt, edge wear, top-light gradient), decimates each part to
LOD0/LOD1 with meshoptimizer and writes the glb plus the rig json (`tools/monsters/rigs/<kind>.json`, UAL joint
names, T-pose). The anim bake (`tools/anim/bake.mjs`) retargets the mocap onto that rig. Style references
(not shipped): Warcraft III Reforged / WoW, Diablo IV, Total War: Warhammer.

The militia are made the same way (`tools/monsters/types/militia.mjs`, CC0): model, moves and clip list in
`public/assets/models/units/militia.{glb,bin,json}`. `node --import tsx tools/anim/militia.mjs` puts CMU 35_01 and 35_17, Quaternius
Idle_Shield_Loop and KayKit stab, chop, hit and death on their rig, and places both hands and the weapon itself. The barricade
(`src/render/structures/palisade.ts`) and the banner post (`muster.ts`) are built in code.

Close-up models (`public/assets/models/horde/hero/`, same sculpts, CC0): `node tools/monsters/hero.mjs [kind]`
(needs `pip install xatlas numpy Pillow`) adds face detail, decimates to ~16k triangles with extra budget on the head,
unwraps, and paints colour, tangent normal + occlusion, and roughness / metal / emissive maps from the distance field
(`tools/monsters/hero-paint.mjs`). The game loads one only when a monster of that kind is inspected and draws only that
unit with it; `tools/monsters/portrait.mts` renders them and `tools/monsters/face-frame.mts` measures the portrait framing.

| Type | Read |
| --- | --- |
| goblin | wiry hunched goblin, long clawed arms, cleaver / spear / club kits |
| orc | inverted-triangle brute, steel spiked pauldron, bearded axe / cleaver + shield |
| skeleton | open-ribcage legionary, galea with crest, scutum, spear / gladius |
| imp | gaunt horned imp, membrane wings on their own bones, whip tail, fire in both hands |
| ogre | hunched hide ogre, steel shoulder plate, skull chain, spiked club / stone maul |
| burrower | spider-crab: six three-segment legs, mantis scythes, mandibles, eye ring |
| shaman | lean troll, wolf-skull headdress, rune paint, skull staff with green flame |
| boss | warlord in faceted black plate, horned helm, flame crown, cape, molten cleaver |
| wraith | hooded spectre, ice-shard crown, skeletal reaching arms, trailing tatters |
| juggernaut | stitched abomination, ram-skull helm, bolted crest plates, war banner |

The previous KayKit horde (Kay Lousberg, CC0) is retired; its sources were [KayKit-Character-Pack-Skeletons-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) and
[KayKit-Character-Pack-Adventures-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) (`LICENSE.txt`: CC0).
The Mystery Series and Complete Collection v4 characters ([kaylousberg.itch.io/kaykit-series-4](https://kaylousberg.itch.io/kaykit-series-4),
[-series-5](https://kaylousberg.itch.io/kaykit-series-5); itch asset licence: CC0) are fetched from the CC0 mirror
[series-ai/jam-ready-assets](https://github.com/series-ai/jam-ready-assets), which keeps the licence file next to each pack.
`fetch.sh` saves those licence files next to the models.
Other candidates checked: Quaternius Ultimate Monsters (CC0, 43-joint rig, not on the shared Rig_Medium, so not used).
Grab3D creatures (labelled CC0, but 800k-poly AI-style meshes) were rejected.

## UI skin and icons

`RESVG_DIR=<dir with @resvg/resvg-js> python3 tools/ui/bake.py` bakes everything under `public/assets/ui/` (1x and
2x WebP) and generates `src/ui/skin.css` (bitmap variables and 9-slice insets) and `src/ui/icon-names.ts`. The skin is lit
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

## War calls (`public/assets/warcalls/`)

Short mono MP3s cut by `tools/warcalls/bank.sh` (which names the exact file, start and length of each). All CC0 1.0, read on the source
page on 22 December 2026. Tried and left out: see docs/design/war-calls.md.

| Source | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Versilian Community Sample Library](https://github.com/sgossner/VCSL) | Versilian Studios | CC0 1.0 | bass and frame drums, slit drum, gong, anvil, brake drum, cymbal, didgeridoo, shaker, vibraslap, ratchet |
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) | Versilian Studios | CC0 1.0 | trombone, French horn and tuba notes under the horns |
| [Goblins Sound Pack](https://opengameart.org/content/goblins-sound-pack) | artisticdude | CC0 1.0 | goblin laughter |
| [Monster Sound Pack, Volume 1](https://opengameart.org/content/monster-sound-pack-volume-1) | Ogrebane | CC0 1.0 | brute grunts |
| [80 CC0 creture SFX 2](https://opengameart.org/content/80-cc0-creture-sfx-2) | rubberduck | CC0 1.0 | a brute grunt |
| [Big scary troll sounds](https://opengameart.org/content/big-scary-troll-sounds) | darsycho | CC0 1.0 | ogres |
| [CC0 deep monster roar](https://opengameart.org/content/cc0-deep-monster-roar) | trazzz123 | CC0 1.0 | ogres, delve maws |
| [Bones rattle](https://opengameart.org/content/bones-rattle) | congusbongus, from a recording by blukotek | CC0 1.0 | bone legionaries, goblins |
| [Bat screeches](https://opengameart.org/content/bat-screeches) | AntumDeluge, from a recording by polymorpheva | CC0 1.0 | imps |
| [Creepy incoherent chanting](https://opengameart.org/content/creepy-incoherent-chanting) | OwlishMedia | CC0 1.0 | the shamans' whispers ("chanting gibberish", so no real language) |
