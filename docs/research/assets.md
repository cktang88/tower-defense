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
| [Leather 026](https://ambientcg.com/a/Leather026), [Fabric 026](https://ambientcg.com/a/Fabric026), [Metal 035](https://ambientcg.com/a/Metal035), [Wood 049](https://ambientcg.com/a/Wood049) | ambientCG | CC0 1.0 | the three bags of the first choice (`tools/ui/satchels.mts`), with Metal 053 C and Rock 030 |
| [Rock 030](https://ambientcg.com/a/Rock030) | ambientCG | CC0 1.0 | hotbar console, socket wells |
| [Paper 005](https://ambientcg.com/a/Paper005) | ambientCG | CC0 1.0 | burnt parchment |
| [Fabric 026](https://ambientcg.com/a/Fabric026) | ambientCG | CC0 1.0 | wave banner cloth |
| [game-icons.net](https://game-icons.net) ([SVGs](https://github.com/game-icons/icons)) | Lorc, Delapouite, Skoll, Guard13007, Willdabeast, Sbed, Carl Olsen, Caro Asercion | CC BY 3.0 | 147 icons (map in `tools/ui/icons.json`) |
| game-icons.net | Zeromancer | CC0 | heart-plus (repair) |
| [Pirata One](https://fonts.google.com/specimen/Pirata+One) | Rodrigo Fuenzalida, Nicolas Massi | SIL OFL 1.1 | banners, logo |
| [IM Fell English italic](https://fonts.google.com/specimen/IM+Fell+English) | Igino Marini | SIL OFL 1.1 | flavour and lore text |

## Paintings (`public/assets/ui/key/`)
Rendered for this game with `tools/keyart/` (Blender's Cycles as a Python module, GPL, a tool only: nothing of it ships) from our own
monster models, the kit pieces and surfaces listed on this page, and geometry built in code. No picture from elsewhere is in them. The shaping
and lighting of the clouds (`tools/keyart/clouds.py`) follow the solid clouds of [VFX Forge](https://github.com/kevintngo/vfx-forge),
MIT License, Copyright (c) 2026 Kevin Ngo; the licence text stands in that file.

## Sound effects (`public/assets/sounds/`)

Three short mono MP3s, built by `tools/sounds/wrecker.py` (which names every take, its pitch and level). Licences read on the source pages on 22 December 2026.

| Source | Author | Licence | What was done to it |
| --- | --- | --- | --- |
| [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | rubberduck | CC0 | slams and blows, slowed, filtered and laid over each other: `ball-hit`, `ball-stop`; one creak in `ball-swing` |
| [Chain Winch Sounds](https://opengameart.org/content/chain-winch-sounds) | bart | CC0 | one take, slowed and filtered: `ball-swing` |

## War calls (`public/assets/warcalls/`)

23 short mono MP3s, about 0.53 MB, built by `tools/warcalls/bank.py` (which names the exact file, start, length, pitch and level of every take). Licences read
on the source pages on 22 December 2026. Freesound files are its public MP3 previews. Each clip is several takes laid over each other, dry; valley and
distance are added in the game. Nothing here is a voice.

| Source | Author | Licence | What was done to it |
| --- | --- | --- | --- |
| [Dungchen Festival Horns, Bhutan](https://freesound.org/people/RTB45/sounds/192680/) (192680) | RTB45 | CC BY 4.0 | `long`, `long2`: four phrases of the monks' long horns, slowed by 15 to 18 % from F to D, two at a time, filtered |
| Alphorns in Metzeral, [1](https://freesound.org/people/kevp888/sounds/755354/) (755354), [2](https://freesound.org/people/kevp888/sounds/755422/) (755422), [4](https://freesound.org/people/kevp888/sounds/755817/) (755817) | kevp888 (Kevin Luce) | CC BY 4.0 | `alp`: three held fifths of eight players, slowed by 30 % to G and D, laid over each other |
| [Blowing Note on Cow Horn](https://freesound.org/people/craigsmith/sounds/479998/) (479998) | craigsmith (USC optical effects) | CC0 1.0 | `dry`: slowed to A, with the next two |
| [Shofar blast, two tone](https://freesound.org/people/Sonicsheep/sounds/479310/) (479310) | Sonicsheep | CC0 1.0 | `ram`, `shrill`, `dry`: slowed to D and A |
| [Hunting horn in a distance](https://freesound.org/people/kkkdrekkk/sounds/882943/) (882943) | kkkdrekkk | CC0 1.0 | `far`, `shrill`, `dry`: brought to D and A |
| [Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html) | University of Iowa Electronic Music Studios (Lawrence Fritts) | "may be downloaded and used for any projects, without restrictions" | `host`, `iron`: fortissimo notes of tenor and bass trombone, horn and tuba, ten players on D and A, held by crossfades, each a little out of tune and time |
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) | Versilian Studios | CC0 1.0 | great drum, bass drum, tenor drum and timpani in `great`, `war`, `field`, `light`, `timp`, `roll`, `quake`; three to five drums per stroke |
| [Versilian Community Sample Library](https://github.com/sgossner/VCSL) | Versilian Studios | CC0 1.0 | bass drum, toms, rope drum, frame drums and cymbal in `war`, `field`, `light`, `frame`, `quake`, `cym` |

Measured and left out (an audio tagger, YAMNet, heard the wrong thing): single blowing horns slowed by half (392180, 539956, 704440, 856540: "siren"), a conch (78974: "cow", "roar"),
tuba and bass trombone at D2 and below in a group ("vehicle", "aircraft"), 1930s film recordings of marching armies (480434, 480656, 480675, 675075: "explosion", "boat", "rain"), stadium crowds (voices).
Left out for their terms: Buddha Horns (217228, non-commercial), Philharmonia samples (not as single samples), Sonniss (no redistribution of raw files). The outdoor impulse responses
of OpenAIR were not used because their pages, with the licence of each place, could not be opened; the valley is calculated (`src/warcall/render.ts`).

## Music (`public/assets/music/`)

Twelve pieces by Lennart Hassels, from [Musica Immortalium I](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/) and
[II](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/), all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), read on
the source pages on 22 December 2026. Shortened and looped, loudness adjusted by `tools/music/bake.py`; what plays when is in `src/music/pieces.ts`.
Whether they are registered with YouTube's Content ID is unknown.

| Piece | Used for | Kept |
| --- | --- | --- |
| [Musica Immortalium](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/musica-immortalium/) | title | 0:00 to 3:15 |
| [These Forlorn Lands](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/these-forlorn-lands/) | building, Barrows | all |
| [Ancestries & Origins](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/ancestries-origins/) | building, Frost; Field Guide | all |
| [The Iron Vow](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/the-iron-vow/) | building, Frost; defeat (from 2:07) | all, evened out |
| [The Broken](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/the-broken/) | wave, a crowd on the field | 0:15 to 3:22 |
| [Safe Haven](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-i/safe-haven/) | victory | from 2:24 |
| [The Ragged Coast](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/the-ragged-coast/) | building, Barrows | 0:00 to 2:55, evened out |
| [Caravan](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/caravan/) | building, canyon | 0:00 to 3:16 |
| [Ancient Monolith](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/ancient-monolith/) | wave (from 0:50); the last enemies (the calm beginning) | 0:00 to 0:48 and 0:50 to 3:47, two files |
| [False Overseer](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/false-overseer/) | Juggernaut | all |
| [Betrayal](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/betrayal/) | Warlord | 0:00 to 2:13 |
| [New Beginnings](https://freemusicarchive.org/music/lennart-hassels/musica-immortalium-ii/new-beginnings-2/) | campaign map, Forge; after victory (from 1:40) | all |

## Shader ideas, no files taken (22 December 2026)

[norio/three-gtvbao](https://github.com/norio/three-gtvbao) and [gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies), both MIT:
what each gave is in [CREDITS.md](../CREDITS.md). [lovisdotio/living-trees](https://github.com/lovisdotio/living-trees) has no licence: looked at,
nothing copied. The wind (`src/render/environment/wind.ts`) is our own.
