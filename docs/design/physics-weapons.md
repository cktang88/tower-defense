# Weapons that push, roll and throw

Eight ideas. The Boulder Cradle, the Spring Plate and the Wrecking Ball (wrecking-ball.md) are built; the rest are for the user to choose from.

![The boulder and the best three of the others](physics-weapons.svg)

## What makes it fun elsewhere

Read, not replayed. Where a source is silent about something, it is not listed here.

- **The player brings the physics to the enemy.** Valve's first traps in Ravenholm left the player little to do; saw blades one could throw changed that. They also removed a small flinch because it
  promised damage that was not there: a false promise is worse than none. "Ragdoll magnets" pull falling bodies over ledges, where they look best. Impact sounds go by material, mass and force; rolling
  sounds were cut because they were never good enough. ([Half-Life 2 commentary](https://combineoverwiki.net/wiki/Developer_commentary/Half-Life_2))
- **Weight one can feel.** Rock of Ages is praised for a boulder that is "incredibly weighty" as it skips and crashes; what surrounds the rolling is what reviewers liked least.
  ([PC Gamer](https://www.pcgamer.com/uk/rock-of-ages-review/))
- **Edges turn a push into a kill, and heavier waves end that.** Dungeon Warfare players love pushing into pits, and complain that late enemies get so heavy that push, spring and harpoon traps all stop
  working. ([forum](https://steamcommunity.com/app/355980/discussions/0/3061868384744166926), [Dungeon Warfare 2](https://store.steampowered.com/app/698540))
- **A trap has its place.** In Orcs Must Die 2 the swinging mace belongs in narrow passages, the push trap at a chasm. Orcs Must Die 3 has a Bowling Boulder: the player lets it go, it knocks back what it
  hits, and hits never slow it. ([traps](https://www.gamepressure.com/orcsmustdie2/traps-p-2/z03d4e), [Bowling Boulder](https://orcsmustdie.fandom.com/wiki/Bowling_Boulder_(OMD3)))
- **One trigger rule.** In Sang-Froid a spike trap springs by itself once more than three stand on it. ([Giant Bomb](https://www.giantbomb.com/games/3030-39625/))
- **Failure must be funny and cheap.** Besiege ([PC Gamer](https://www.pcgamer.com/uk/besiege-review)), Totally Accurate Battle Simulator, where one body simulation serves every unit
  ([Landfall](https://www.gamedeveloper.com/design/how-landfall-games-finds-the-fun-in-physics-engines)).

Nothing useful turned up for Kingdom Rush, and for [Noita](https://gdcvault.com/play/1025695/Exploring-the-Tech-and-Design) only what the talk is about, not what it concludes.

**Our rules from this:** what will happen is drawn before you pay. The mass of a body counts, and is shown by what the weapon does to it. Heavy enemies always feel something, never everything. Thrown bodies
are the show, so the camera stays still. The result is the same every time for the same wave.

## The eight

Cost: *sim* and *drawing* with 2,000 enemies on the road. "Contacts" are found through the grid the game already has.

### 1. Boulder Cradle
- **You do:** put the cradle by a road, then turn through the ways the stone can take from there. The way lights up, up to where the stone gives out. It goes when enough enemies are on it.
- **First two seconds:** the chock flies out, a stone as high as a brute drops onto the road with a thud and gathers speed; goblins go under, brutes fly off to both sides.
- **Job:** crowd. **Weak against:** one enemy, ogres (it breaks on them), flyers, uphill roads, the long wait for the next stone.
- **New:** the only weapon whose place decides its strength, and the only one that works along the whole road, not in a circle. A Lance shot is straight and has no weight.
- **Runes:** Fracture: it breaks into three stones that roll on. Boomerang: spent, it rolls back to the cradle if the road falls that way. Colossus: slower, wider, needs two ogres to stop.
- **Maps:** The Descent, the ramps of The Coil, The Braid's east way (whoever is knocked aside there is gone).
- **Cost:** sim low (one query a stone a tick), drawing low (one stone mesh; dust from the pool). **Risk:** an own goal of bad placement; answered by the lit way.

### 2. Spring Plate
- **You do:** lay a plate *on* the road and turn its arrow. A circle shows where bodies come down. It snaps when enough weight stands on it, so a goblin or two pass, a pack or a brute sets it off.
- **First two seconds:** the plate slams up and eight enemies are a second in the air, turning over, on their way into the gorge.
- **Job:** crowd at an edge; elsewhere it holds, and serves enemies to other towers. **Weak against:** ogres and up (they hop a step), flyers, anything on a road without an edge or an ally in reach.
- **New:** you decide where enemies land. Gravity throws them back up the road, at random over an edge.
- **Runes:** Volley: three smaller plates in a row. Residue: the landing spot takes the element. Hasten: springs at half the weight, throws half as far.
- **Maps:** every bridge; The Coil (from the deck onto the road below and back a lap); The Braid's ledge.
- **Cost:** sim low, drawing low. **Risk:** too strong at a bridge: one plate must not empty a wave. A body may be thrown off an edge once, and the plate takes 6 seconds to wind down.

### 3. Wrecking Ball
- **You do:** set a mast beside the road and choose a long chain (slow, wide, heavy) or a short one (quick, narrow). It swings all the time, so you place it where enemies arrive in the right rhythm.
- **First two seconds:** an iron ball comes across the road at head height and sweeps the front rank sideways.
- **Job:** holds a line; on an ogre it does honest damage and turns it round for a moment. **Weak against:** quick ones between two swings, a long queue (each body takes swing out of it), flyers.
- **New:** strikes across the road, not along it, and slows with work. The Pulse Obelisk hits all round and never tires.
- **Runes:** Swell: the swing grows while nobody is hit. Halo: it goes round in a circle instead of to and fro. Conductor: a struck body knocks two more over.
- **Maps:** the ledge between the turns of The Descent, before the gate, both sides of The Coil's small mound.
- **Cost:** sim low, drawing low (ball, chain, mast). **Risk:** sweeping them into your own towers' blind spot; clipping at buildings, so it needs 5 m of free space.

### 4. Gibbet Crane
- **You do:** choose whom it grabs (Target) and turn the arrow to where it throws. It grabs one enemy and throws it at the others.
- **First two seconds:** a claw closes on a brute in mid-stride, lifts it over the horde, and lets go.
- **Job:** picks out one middle-sized enemy (shaman, brute, Delve Maw when it is up) and turns it into a blow against a crowd. **Weak against:** goblins (poor ammunition), juggernaut and boss (too heavy).
- **New:** the enemy is the ammunition: damage goes by ITS weight and health. Nothing else gets better with tougher enemies in the crowd.
- **Runes:** Ricochet: the body bounces on into two more groups. Catalyst: poison and burn on the body burst where it lands. Longshot: takes ogres, throws further, slow.
- **Maps:** all; with an edge it is a sure kill, so grabbing costs a longer wait there.
- **Cost:** sim low (one held body), drawing medium (a jointed arm). **Risk:** a body held for ever at the end of a wave: let go after 1.5 seconds, always.

### 5. Sluice
- **You do:** a water gate on high ground. Let it fill (a gauge) and it opens by itself when full, or when you click it. Water runs downhill along the road, never up.
- **First two seconds:** a brown wave as high as a goblin comes round the bend and takes them off their feet.
- **Job:** holds, over a long stretch; washes light ones back or over an edge. Little damage. **Weak against:** heavy ones, flat roads, the time to fill.
- **New:** a tool for a whole stretch that makes *other* weapons better: soaked enemies conduct lightning and freeze faster (the game's wet rules).
- **Runes:** Overcharge: fills longer, higher wave. Residue: puddles stay. Event Horizon: a whirlpool where the road is lowest.
- **Maps:** The Descent, The Coil. Dull on The Three Roads.
- **Cost:** sim medium (a band moving along the road, hundreds shoved at once), drawing high (believable water on a curved road). **Risk:** the look; looks cheap if not done well.

### 6. Portcullis
- **You do:** a gate across the road. It drops when the enemies you choose (Target) are beneath it.
- **First two seconds:** iron teeth come down, one is pinned, the horde behind piles up.
- **Job:** holds; one heavy blow to whoever is under it. It cuts a wave in two. **Weak against:** ogres lift it in seconds, flyers.
- **New:** *when* it shuts is the choice; a barricade stands there all the time.
- **Runes:** Colossus: twice as wide. Serrated: the teeth cause Bleed. Hasten: opens and falls more often.
- **Maps:** bridges, in front of The Braid's fork (the rest take the other way).
- **Cost:** low, low. **Risk:** jams; needs the barricade's rules for being beaten down.

### 7. Drag Chain
- **You do:** a winch that hooks one tough enemy and hauls it back through those behind it. You choose where the winch stands, and so which way it is dragged.
- **First two seconds:** the ogre is pulled off its feet and ploughs through its own people.
- **Job:** one enemy: time won, and a crowd behind it hurt. **Weak against:** a boss (two steps), enemies alone.
- **New:** only half: the Harpoon Gun already hooks and stops one.
- **Runes:** Conductor: takes the two beside it too. Serrated: Bleed by the metre. Volley: three small hooks.
- **Cost:** sim low, drawing low. **Risk:** drags them out of range of everything else.

### 8. Snowball
- **You do:** as the boulder, but it starts small and grows with every metre and every body stuck in it.
- **First two seconds:** little, which is the trouble; the fun comes at second five.
- **Job:** crowd at the *end* of a long road. **Weak against:** fire on the ground, short roads.
- **New:** hardly: the frost version of the boulder does just this, so it is built as that.
- **Runes:** Swell: grows twice as fast. Fracture: bursts into snowballs. Residue: leaves ice. **Cost:** low, low. **Risk:** two weapons nobody can tell apart.

## Ranking

| | Fun | Different | Cheap to build | Why |
| --- | --- | --- | --- | --- |
| Boulder Cradle | 5 | 5 | 4 | being built |
| 1. Spring Plate | 5 | 4 | 4 | the funniest second of all, and every bridge becomes a question. Needs a firm cap at edges |
| 2. Gibbet Crane | 5 | 5 | 2 | nothing like it anywhere here; the arm is real work |
| 3. Wrecking Ball | 4 | 4 | 4 | good to look at all the time, and the first that holds a line by force |
| 4. Sluice | 4 | 4 | 1 | strong with lightning and frost, but the water decides everything |
| 5. Portcullis | 3 | 3 | 4 | useful, plain. Better as a second kind of barricade than as a weapon |
| 6. Drag Chain | 3 | 2 | 4 | better as a path of the Harpoon Gun |
| 7. Snowball | 3 | 1 | 5 | it is the frost boulder |

**Old weapons in a new coat, honestly:** Snowball (boulder with frost), Drag Chain (Harpoon Gun with a winch), Portcullis (a barricade that hits once), a log ram (a Spring Plate lying down), a giant pendulum
(the Wrecking Ball with a blade), a trebuchet with stones (the Siege Orb, now that it is slow and throws them high).

**My choice after the boulder:** the Spring Plate, then the Wrecking Ball. They share the boulder's throwing code, so they cost about half of it each.

## Are they worth their price? (23 December)

`node --import tsx tools/balance/physics.mts`: health a marching crowd loses a second, for 1,000 gold. Good spots: two bridges and a bend by a drop; open ones: straight road without either. The set is the best of three with three runes at level 5.

| | bare, good | bare, open | set, good | set, open | what it is for |
|---|---|---|---|---|---|
| Siege Orb | 2,746 | 3,316 | 6,852 | 5,794 | crowds anywhere in its range |
| Wrecking Ball | 2,510 | 2,407 | 6,959 | 2,600 | the narrow place: level with an orb there with a good set, less than half of one on open road |
| Spring Plate | 2,096 | 2,197 | 4,249 | 4,152 | ogres on open road, and tough ones beside a drop |
| Boulder Cradle | 4,586 | 3,594 | 7,741 | 4,539 | long rows, tough ones too, and roads by a drop; a little ahead of an orb on open road (damage 215 to 190) |

## The Boulder Cradle in whole waves, after its throws were mended

Until b7e5aaa everybody a boulder threw aside began the road anew, so every table above flatters it. `tools/balance/crowds.mts`: one
tower at level 9 beside the same five others, waves 12 and 18 on four maps, best of three sets, health taken a second per 1,000 gold.

| Weapon | all | off heavy enemies |
|---|---|---|
| Gatling | 3,114 | 377 |
| Sky Anchor | 2,823 | 148 |
| Siege Orb | 2,388 | 155 |
| Mine Layer | 1,855 | 131 |
| Pulse Obelisk | 1,518 | 70 |
| Tesla Coil | 1,046 | 42 |
| Boulder Cradle, damage 190 | 1,517 | 91 |
| Boulder Cradle, damage 215 (now) | 1,846 | 123 |

The middle of the other six is about 2,120. At 205 it stays just under 0.8 of that, at 215 it is 0.87.
