# Maps with two storeys

Six of the eight battlefields have roads that cross above each other, wind round a mountain or into a pit, or part and meet again. The Three Roads
and The Ring are flat, and the opening levels keep the old versions of The Crossing, The Coil, The Descent and The Braid (`LayoutDef.classic`).

All six are in the game.

## What other games teach

| Game | What it does | What we take, or avoid |
| --- | --- | --- |
| Bloons TD 6 | Walls and bridge sides block a tower's sight. *Tunnels* hides the bloons for a while, *Ravine* parts the track, *X Factor* and *Mesa* have so many lanes that players no longer see which is which ([line of sight](https://bloonswiki.com/Line_of_sight), [Ravine](https://bloonswiki.com/Ravine), [Mesa](https://bloonswiki.com/Mesa), [difficulty](https://bloons.fandom.com/wiki/Advanced_Difficulty)) | Blocked sight must show before you pay. Never more than two crossings a map |
| Kingdom Rush | Hand-made levels: each is one idea, seen in the choke points ([campaign design](https://www.gamedeveloper.com/design/kingdom-rush---the-wonderful-campaign-level-design)) | One question per map |
| Defense Grid | Block a path and the aliens take another ([design notes](https://en.wikipedia.org/wiki/Defense_Grid:_The_Awakening)) | A barricade steers the horde at a fork, but never locks it out |
| Rogue Tower | The path keeps splitting; high ground is scarce and worth more ([store page](https://store.steampowered.com/app/1843760)) | High ground beside a deck is the prize |

Nothing useful turned up in print for Sanctum, Dungeon Defenders, Orcs Must Die, GemCraft or Fieldrunners.

## Rules

- **What lights up is what it hits.** Bridges are stone. While you hold a tower, the stretches of road it can hit light up. Hills never block.
- A blast, an ice field or a chain stays on its storey. Stone lies between.
- What is thrown off a deck falls on the road below, gets hurt and walks on from there. Between the rims of the gorge it is gone.
- At a fork every foe picks a way at birth, half each. Bar one way (barricade, broken bridge) and whoever has not passed the fork takes the other. Bar both and they break through.
- A deck stands at least 8 m clear of the road below, enough for the Abyssal Warlord, and no ramp up to one is steeper than about 17 degrees.
- Flyers go over everything.

In the sketches the rifts are at the top and the gate is at the bottom. A black outline is a deck, the red ring is a fork.

## Which two come next

![All eight maps before the rework, zoom 120](../screenshots/maps-side-by-side.jpg)

The Three Roads and The Funnel are the same picture: three bridges side by side on flat ground. The Serpent is flat as well, its folded legs are all it has.
The Three Roads stays plain on purpose: it is the first siege of every new player, and five opening levels are played on it. So the other two are rebuilt:

- **The Funnel became [The Quarry](#the-quarry).** Both hosts start at the rim and wind down two ramps into the pit, one crossing over the way out. You build
  on rims and terraces and look down; the pit floor sees everybody, but only for a moment.
- **The Serpent became [The Two Gates](#the-two-gates).** One way through a street, one over a rampart, one of them shut. After every wave they change over;
  for gold you swing them once more.

## Landmarks

Every map is known by one big thing, not by its road, and has a gorge of its own. Pictures: `docs/screenshots/map-*.webp`, zoom 120 and 62.

| Map | Landmark | The gorge |
|---|---|---|
| [The Three Roads](../screenshots/map-three-roads.webp) | a stone king as tall as the cliffs, between two bridges | straight, as it was |
| [The Two Gates](../screenshots/map-two-gates.webp) | a walled town: keep, ramparts, towers, ruined houses | a moat with water |
| [The Quarry](../screenshots/map-quarry.webp) | pale steps cut along every wall, cranes, stone floor | a flooded pit that ends in the rock on both sides |
| [The Crossing](../screenshots/map-crossing.webp) | the bones of a dragon | slanting |
| [The Coil](../screenshots/map-coil.webp) | a windmill that turns | a lake |
| [The Ring](../screenshots/map-ring.webp) | a giant's sword | a bow |
| [The Descent](../screenshots/map-descent.webp) | the mountain with its broken crown | as it was |
| [The Braid](../screenshots/map-braid.webp) | a great tree | slanting the other way |

Water is ice floes in the frost and lava in the last act. It is only a picture: whoever falls below the rims is gone as before.
The king, the sword and the skull are carved: `tools/landmarks/sculpt.mts` builds them from distance functions, chips and cracks them, simplifies them to 5,000 to 11,500 triangles and bakes their shade.
To look at one alone: `LR_ACES=1 LM=king D=62 node --import tsx tools/lightrender/shot.mts tools/lightrender/examples/landmark.mts out.png 1280 720`. Courses of stone on towers and walls are drawn by the material (`carved.ts`).
Landmarks are data (`landmarks`, `walls`, `chasm` in `LAYOUTS`), drawn by `landmarks.ts` and `water.ts`. In the gorge they take no ground from the towers.
A map whose gorge or landmark changes gets a new `rev`, so towers of a saved run move to free ground.

The cards on "Choose the Battlefield" are made by `node --import tsx tools/ui/maps.mts <dir> [layouts]` and then `MAPS=<dir> python3 tools/ui/bake.py maps`. Run both when a map changes.

## The Two Gates

![The Two Gates](maps/two-gates.svg)

![The gorge with rampart and bridge, zoom 120](../screenshots/map-two-gates.webp)

**Towers that work every wave, or half of them that work twice as hard?** Three hosts meet at one paved place. Behind it stand two gates, one open, one shut.
The street runs west, dips under the rampart, crosses the gorge on the bridge and dips under it again. The rampart runs east and swings over the gorge on stone.
They meet again before the Heart. After every wave the gates change over.

- **A**, the hill between the gates: 39 m of the street and 40 m of the rampart within reach. The first place to build.
- **B**, the hill in the middle of the southern loop, beside the gorge: 36 and 37 m, and the long throws end in the gorge.
- **C**, the last hill: 44 and 47 m, the best seat for both ways, and the last.
- **D**, outside the eastern bend: 30 and 30 m, away from the crowd.

About three in ten useful places see both ways; everywhere else a tower rests every other wave. Swinging the gates back costs 40 gold and 8 more per wave, and
is free to undo before the wave starts. So a player who builds on one way only can do it, but pays for it every other wave.

Rules: the gates move only between waves. A barricade in the open way does not open the shut gate, they break through it. A broken bridge does not either.
Whoever is still on the road when the next wave is called early and has passed the gates goes on as before.

## Measured

| | The Coil | The Quarry | The Two Gates |
| --- | --- | --- | --- |
| Draws and triangles, zoom 62 | 141, 0.60M | 147, 0.50M | 149, 0.55M |
| Draws and triangles, zoom 120 | 148, 0.67M | 154, 0.58M | 158, 0.63M |
| Enemy pixels seen at 50 s (The Coil at 45 s), zoom 62 / 120 | 99 / 91% | 96 / 97% | 71 / 84%, the crowd is just under the rampart |
| Road within 16 m of the 24 best places | 38 m | 48 m | 51 m |

The simple bot (`smart`, a weak player) reached wave 8, 19, 21, 21 and 21 on The Two Gates and lost each time.

## The Coil

![The Coil](maps/coil.svg)

**One tower in the middle, or two at the ends?** The west road winds up round a mound and leaves over its own head, and does it again
south of the gorge. The east road walks straight in, short and undefended.

- **A**, the mound: sees the whole first winding, both storeys. Everything in the west passes it twice.
- **B**, the small mound: the same again in a tighter turn, so a short-ranged tower is enough.
- **C**, between the second winding and the east road: the only spot that serves both hosts, and the worst seat for either.

## The Crossing

![The Crossing](maps/crossing.svg)

**Up or down?** Two roads change places twice. Whoever walks the viaduct at the first crossing walks through the gate at the second.

- **A** and **C**, knolls at deck height beside each crossing: level with the viaduct, and they look down into the cut beyond it. Under the deck itself they see nothing.
- **B**, inside the last turns: both roads bend round it on the way to the gate. Safe, but late.
- Gravity towers beside a viaduct drop one host onto the other.

## The Braid

![The Braid](maps/braid.svg)

**Which way do you want them?** Three hosts become one road, which parts at the gorge and meets again just before the gate. Half go each way.

- **The west way** is wide and low, with the best building ground on the map beside it. Send them all there and your towers work the whole way.
- **The east way** is a narrow ledge high over the gorge. Whoever is thrown off it is gone. It is the way for gravity.
- A barricade or a broken bridge shuts a way, and the arrows and the words at the fork say so at once.
- **C** and **A**, at the fork, catch the whole horde before it parts. **B**, between the two ways where they meet, sees everybody, but late.

Measured with nine plain area towers against wave 15: all nine at B stop 51% with the east way shut, five and four along the west way 53%.

## The Descent

![The Descent](maps/descent.svg)

![Wave 11 on the upper turn: both viaducts, the turn below them, and the bridge to the gate](../screenshots/map-descent.jpg)

**How high up do you stand?** Both hosts come over viaducts to a mountain top, meet there, and wind down round it as one, once round
and under both viaducts. Then one bridge, one bend, and the gate. A tower sees one storey well or two storeys in part, never all of it.

- **A**, round and on the terraces of the crag on top: seats that see much of the upper turn, and one on its very tip, beside the fallen watchtower, for a tower that shoots far. Whoever
  comes by the west viaduct passes them longest.
- **B**, a walled bastion between the turns on the east side: both storeys and both hosts, the best place on the map, with room for two or three towers.
- **C**, at the head of the west viaduct: level with those on the bridge, above those who pass under it, and blind to the upper turn's far side.
- **D**, in the last bend: about half as much road, on flat ground with room for many towers. What gets past it is at the gate.
- Past the gorge the road goes by a burnt-out village before the last bend.
- Throw them off the top: it is a fall of up to 16 m. Whoever lives runs back up the mountain first, so it is never a short cut.

Measured beside The Coil, on the Barrows, wave 9 to 10:

| | The Descent | The Coil |
| --- | --- | --- |
| Draws and triangles, zoom 62 | 145, 0.60M | 141, 0.60M |
| the same, zoom 120 | 155, 0.72M | 148, 0.67M |
| Enemy pixels seen at 45 s, zoom 62 and 120 | 94 %, 93 % | 99 %, 91 % |
| the same at 80 s, in the thick of the crossings | 77 %, 86 % | 72 %, not measured |

The Coil's triangles are from just before the viaducts got a far shape, which takes a little off both. The seen share
counts bridges as shut (`tools/maps/seen.mts`); in the game the paving opens over foes below while nobody is on top.

The first plan was a tunnel: both roads into one hill, a meeting in the dark, one way out. It is gone. In there the player
would have watched a number over a hill, and no tower could have hit anybody there.

## The Quarry

![The Quarry](maps/quarry.svg)

![The pit: two ramps, the way out under the bridge](../screenshots/map-quarry.webp)

**Do you build up or down?** The Descent turned inside out: the hosts are in the hole, you stand round it. Each comes down half a turn of ramp, one behind the
other, they meet on the floor and leave through a cutting, under the east ramp's bridge. High ground makes shots go further, so
the rim, far from everything, still reaches both ramps; the floor sees everybody, but only as they rush through.

- **A**, the bench in the wall west of the way out, and its twin on the east side: half way up, over the meeting of the two, next to the bridge. Little room.
- **B**, the rim behind the bridge: the longest reach on the map, over the pit on one side and the bridge over the gorge on the other. Much room.
- **C**, the floor between the ramps: both hosts pass on three sides, on the same level, good for short arms, fire and ice.
- **D**, inside the last bend: everything that got through, on flat ground.

## How it is built

`src/sim/map.ts`: a control point is `[x, z, rise, storey]`. Points with `storey` 1 leave the ground alone
and are carried by a deck. `MapData.over` holds that second surface; it is null on flat maps, and every check is skipped there.
`floorAt(map, x, z, y)` is the one answer to "what is under this", `World.nearAt` finds foes without stone in between, and
`World.canHit(tower, foe)` is the sight rule. `tools/maps/sketch.mts` draws the sketches.

## Rock and firs in the banks

The battle paintings are the measure: `docs/screenshots/land-paintings.webp` (painting, the land one stage earlier, the land now; through the painting's lens and at zoom 62; made with `tools/keyart/pair.mts`).
All of this is drawn only, and only from Medium up. The sim's heights, roads, building places and lines of fire do not change.

- `ledges.ts` breaks steep banks into beds of 2.4 m, by 1.1 m at most. Roads stay within 1 cm, building places within 10 cm, but for a few slivers narrower than a cell.
  The land's grid is 78 cm wide, so this alone still looks soft: the sharp edges come from the beds of rock.
- `beds.ts` lays them as beds of rock along the contour lines of the drawn ground: every face goes down into the ground under it, and on cliffs one piece goes on into the next. Ready-made pieces set into the banks looked like brackets on a wall from the side, so look from the side too (`LR_PITCH=0.3`).
  On steeper walls (the gorge too) it is drawn out upwards instead of tipped, so its steps stay level. One that would hide a road is set deeper into the hill, then tried smaller; on a round hill it sinks until its ends are covered.
  Each step has a slanted rim that stays bare and a cushion of moss or snow behind it (`drifts` in `propMat.ts`: bluer where thin): flat white steps looked like torn paper. A tower clears only the rock that rises above its foot.
- Firs stand where nothing can be built, each as tall as it can be without hiding a road from the usual side. Turned or tipped so that one would hide a road or a standing tower, it draws back,
  and so do the woods' own tall trees (`veilOf` in `props.ts`, `cull.ts`). Only a look along the ground, under 12 degrees, leaves them all standing.
- A landmark that hides more than 8 % of the road in the picture goes see-through (`seeThrough.ts`): a fixed pattern of dots, its shadow stays.
- Towers on slopes stand on a square plinth built for the spot (`structures/plinth.ts`). A round one always shows a crescent that ends in a point, and the tower seems to hover.
- `tools/maps/hidden.mts` measures by rays what trees, outcrops and landmarks hide, on every map at eight turns: at the low angles (0.4 and 0.5) 2 to 8 % of the road, at zoom 62 0.5 to 3 %.

## Faults and cost, by maths

- `node --import tsx tools/maps/audit.mts [maps] [lands] [seeds]` lists what is wrong on a map: feet off the road, ways through walls or
  under ground, flyers in hills or towers, building places that hang, sink or lie in scenery, shots that hit their own hill.
  `tests/map-faults.test.ts` keeps the eight maps free of them.
- Ground, mountain rim and far woods are one draw each, but only their rows in view are drawn (`src/render/environment/rows.ts`). Whatever
  is added to them must lie in rows from north to south, or the rows save nothing.
- From 88 m on, scenery uses its coarse shape, a blade of grass is one triangle, and what is no higher than 1.3 m casts no shadow.
- The castle's shadow comes from a shape of its own on a 60 cm grid (31,000 triangles instead of 87,000), and is left out while the ground it falls on is out
  of the picture (`shadowBoxes` in `sky.ts`).
- Triangles of a whole empty map, shadows included: 0.48 to 0.63 million at zoom 62 and 0.47 to 0.60 at 120, in 138 to 159 draws
  (`LR_LAYOUT=<map> DRAWS=20 node --import tsx tools/perf/pixelbench.mts 62/0.98/0/0/20` lists the dearest).
