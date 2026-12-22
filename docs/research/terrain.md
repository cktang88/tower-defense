# Ground textures: how others do it, and what we do

Aim: grass that reads as grass at zoom 10 to 120, materials where they make sense, broken seams, no stretched cliffs, no more
texture reads per pixel in a frame than before.

## What others do

| Idea | Where | What we took |
| --- | --- | --- |
| **Height blending**: compare mask + height of both materials and blend only in a narrow band, so stones poke through grass | [Mishkinis, Advanced Terrain Texture Splatting](https://www.gamedeveloper.com/programming/advanced-terrain-texture-splatting), [Unity shader](https://github.com/unitycoder/TerrainHeightBlend-Shader). A soft mask used as height still fades softly: the height must come from the scan ([UE forum](https://forums.unrealengine.com/t/blending-landscape-material-by-height-and-by-splatmap/70816)) | `hblend()` for every seam: litter, earth, stones, rock, road |
| **Masks from the land** (height, slope, normal), with a fine tiled pattern over a coarse mask through Photoshop's *overlay*, which leaves 0 and 1 alone; reuse channels of textures that are read anyway | [Andersson, Terrain Rendering in Frostbite Using Procedural Shader Splatting, SIGGRAPH 2007](https://www.advances.realtimerendering.com/s2007/Andersson-TerrainRendering(Siggraph07)-CourseNotes.pdf), 5.2.3 and listing 2 | `cover.ts` and `overlay()` |
| **Undergrowth** placed from the same masks as the material, because a heightfield alone never looks natural up close | same, 5.5; [van Muijden, GPU-Based Procedural Placement in Horizon Zero Dawn, GDC 2017](https://www.guerrilla-games.com/read/gpu-based-procedural-placement-in-horizon-zero-dawn): density maps fed by slope, wear, water and distance to roads and objects | tufts read `Cover` |
| **Hiding tiles** in hexagons with random shift and turn; weights to the 7th power, and 0.6 of brightness in the weight, instead of histogram tables | [Mikkelsen, Practical Real-Time Hex-Tiling, JCGT 11(2) 2022](https://jcgt.org/published/0011/03/05/), after [Heitz and Neyret 2018](https://hal.archives-ouvertes.fr/LJK/hal-01824773v1). Cheaper: two shifted reads chosen by a slow noise ([Quilez, texture repetition](https://iquilezles.org/articles/texturerepetition/)) | `hexTile()`, in the painting, where its six reads are paid once |
| **Macro layer**: the same scan again, several times larger, because from far away everything in a tile falls into one colour | [Etienne, Large Scale Terrain Rendering in Call of Duty, SIGGRAPH 2023](https://advances.realtimerendering.com/s2023/index.html) | the grass scan at 4.5 times its size makes the clumps |
| **Paint once, read twice**: blend into a cache and read that in the frame (virtual texture) | same; [Widmark, Terrain in Battlefield 3, GDC 2012](https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/gdc12-terrain-in-battlefield3.pdf) | `terrainBake.ts` does so already; the map is small enough for one picture |
| **Steep faces** get a material of their own, chosen by slope, with the slope of the flat material's bumps damped before the choice | Gollent, [Landscape Creation and Rendering in REDengine 3, GDC 2014](https://www.gdcvault.com/play/1020394/Landscape-Creation-and-Rendering-in) (slides not readable here; from a [translation of its shader](https://forums.unrealengine.com/t/can-anyone-help-to-translate-this-shader-in-ue4-material/125528)) | rock breaks out by slope and by rock height |
| **Two projections, not three** | [Quilez, Biplanar mapping](https://iquilezles.org/articles/biplanar) | rock faces read one side, two only near a corner |
| **Grass blades**: clumps from a Voronoi pattern share height and lean; far away the normals of blades turn toward one common normal, which stops the glitter; the far ground carries painted grass | [Wohllaib, Procedural Grass in Ghost of Tsushima, GDC 2021](https://gdcvault.com/play/1027214/) (from [notes on the talk](https://gist.ly/youtube-summarizer/procedural-grass-systems-in-ghost-of-tsushima-achieving-art-direction)) | blades use the ground's normal and its colour |

In three.js, [three-landscape](https://github.com/nwpointer/three-landscape) blends splat maps with noise, triplanar and untiled reads, for WebGL
and live only. We found no TSL terrain that paints ahead.

## What we do

1. `cover.ts` works out four masks on the processor: worn earth (roads, footpaths to ruins and graves, braziers), stones (foot of
   cliffs, round boulders), lush (hollows), litter (under trees).
2. `groundNodes()` paints the map once: masks bent and broken by noise, then every seam decided by the scans' heights.
3. `bakeGrain()` packs three small tiles per land from the scans: slope, brightness against the surroundings, and one more value.
4. In the frame, flat ground reads the two paintings and, within about 75 m, two of the tiles; steep ground reads the rock tile from
   the side instead. Before, close up, every pixel read four scans. From further away it is the two paintings alone, as before.
5. Each tuft looks up colour and slope of the painting where it stands, so it cannot differ from the ground.

A trap: in TSL a `toVar()` made outside a branch is written into the branch that uses it first, and is zero in all the others. Make such
variables inside the `Fn`, or `property()` and assign.

## The road
Slabs of odd shapes, about a metre across (cells of the noise picture), so they still read as stones at zoom 62. Every slab has a height, and
earth has a level: where the level is higher, earth covers stone. It is low in the middle, higher in the ruts and at the sides, and wanders
along the road, so one rule gives filled gaps, muddy ruts, sunken slabs and ragged sides with grass coming in (`oldRoad`).
Torchlight goes toward pale yellow, not white: orange and white light on grey rock look pink beside blue shade.

## Frost and the canyon
Both use the same ground as the Barrows with their own scans, and one addition each.
- **Snow has a depth.** Wind, hollows, lee sides and slope set it, and tussocks, stones and ledges that stand higher look out of it. So the edge of
  the snow follows what lies under it. Drifts run across the wind; hollows hold blue ice with white cracks. The road is swept slate with grey
  trodden snow in the gaps.
- **Sandstone lies in beds** of cream, ochre and rust that follow the height, so they run round a hill like contour lines. The flat ground is wind-blown
  sand, with dry scrub where water gathers. The road is dark basalt, with sand coming in from the sides.
