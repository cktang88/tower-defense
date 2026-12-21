# A New Dimension for Cataclysm Foundry

**The challenge:** stop borrowing (Diablo affixes, Kingdom Rush barracks, BTD farms, GemCraft amplifiers) and add a
pillar the genre does not have. It should make the game richer in a new direction, not add another number to tune.

**The decision (revised 2026-12-21):** **A. Refraction Circuits** is built and stays, as a deep crafting layer: it
makes the forge spatial. It is *not* a new idea in tower defense (see "Correction" below), so it cannot be the answer to
this challenge by itself. **B. Corpse Strata** becomes the headline pillar, and Refraction becomes the tool that lets
the player choose *where* the horde dies.

Confidence tags: **[src]** means checked against a source this session (links at the end). **[mem]** means well-known
game knowledge that was not re-verified.

---

## What the genre already does (the bar to clear)

| Game | Closest thing to "towers interacting in space" | What it is not |
|---|---|---|
| Command & Conquer: Red Alert 2 (Prism Tower) | Prism Towers forward a beam to the next Prism; the last one fires a shot that grows with chain length [src] | Same tower type only, damage only. The shot is never transformed, and the player never routes it |
| GemCraft | Amplifiers boost the stats of adjacent gems; Lanterns apply a gem's effect in a radius [src] | A static aura. No shot ever moves between structures |
| Bloons TD 6 | Alchemist brews and Overclock buff a tower; the "Projectile-Go-Round" upgrade lets a tower's main projectile be fired by other towers [src] | Buffs and projectile hand-off; nothing is composed |
| Dungeon Defenders (Series EV) | Reflect Beams bounce *enemy* projectiles back, and DD2 nodes detonate as projectiles pass [src] | Defensive reflection of enemy fire |
| Mindustry / Factorio | Overdrive projectors, coolant and ammo types feed turrets [src] | Logistics feeds a turret; the shot is still the turret's own |
| Creeper World | Terrain-flooding fluid enemy and terrain editing [mem] | The enemy is the fluid; the shots are plain |
| Noita / Magicraft | Wand slots compose modifiers and payloads in an *inventory* [mem] | It is a menu, not geography |
| Opus Magnum | Spatial programming of machines on a hex board [mem] | A puzzle, not combat |
| Kingdom Rush, Defense Grid, Orcs Must Die, Rogue Tower, Thronefall, They Are Billions, Sir We Have an Orc Problem | Mazing, traps, barracks, height bonuses, physics hordes and sweep arcs (docs/research/spellcraft-games.md) [src/mem] | No tower ever *changes another tower's shot* |

### Correction: shot routing already exists in tower defense

The first version of this document said that no tower defense lets one tower change another tower's shot. That was
wrong. A second search found three games that do:

| Game | What it already does | Source |
|---|---|---|
| Lethal Laser (2017) | One directional laser; reflection towers steer it, split towers fork it, colour towers convert it to a laser with a special effect, and colours combine | [src] Steam page |
| Anx Defense (2023) | *Projectiles*, not only beams: mirrors turn them 90 degrees, and gates on their way add damage, speed, piercing or mana | [src] RAWG listing |
| Lumenkeep (demo out, release planned March 2027) | A roguelite tower defense about routing coloured beams through mirrors, splitters, combiners, prisms and filters; crossing colours blend into new effects | [src] Steam page |

So routing a shot, splitting it, recolouring it and stacking modifiers on it all have precedents. We make no "first"
claim for it anywhere in the game or the README. We also take nothing from those games: no names, looks, optics list or
levels. Ours came from our own forge and keeps its own rules.

**What is still ours in Refraction** (as far as the search shows; absence of evidence, not proof):
- The thing being routed is a full crafted recipe. A lobbed shell, a bolt stream, a chain zap and a ramping beam all
  bend, and each keeps its trigger, bonus cast, crits, reactions and kill credit.
- A lens is itself a forged tower with an element, modifiers, a targeting mode, levels and sockets. It aims.
- There is no optics board: guns and lenses stand in open 3D terrain, lenses re-aim at a moving horde, and a circuit
  with no target falls back to direct fire.
- It runs through a horde of 10,000 units.

That is a good crafting layer. It is a variation on a known idea, not a new dimension.

---

## Candidate pillars

### A. Refraction Circuits: the battlefield is the wand

**Rule.** A new delivery, the **Prism Lens**, never fires. It holds an Element and Modifiers like any tower. A tower
that is *routed* into a Prism fires at the lens instead of the horde. The shot enters the lens and is **refracted**:
- It takes the lens's element. A shot remembers the last two elements it touched.
- It gains the lens's modifiers.
- It gets +20% damage (Focus), or +50% if the lens shares its element (Attuned).
- It leaves aimed at the lens's own target, with the lens's range.

A Prism can be routed into another Prism, so a circuit is a path through the map. Several towers can feed one lens
(convergence), and a lens with Fracture fans one shot out into three (dispersal).

**Novelty check.** Red Alert 2 forwards a beam between identical towers for damage. GemCraft amplifiers are auras.
Ours *composes the spell across space*:
- The order of lenses on the path is the order of the modifiers, like Noita's wand order, but laid out in terrain.
- It works on four different deliveries (bolts, orbs, zaps, beams).
- The player authors the route.

Lethal Laser, Anx Defense and Lumenkeep also transform a shot in flight; see "Correction" above for what differs.

**Fantasy.** "I am an engineer of light. My gatling is just a power source; the real weapon is the crooked path I
built for it."

**30-second example.**
1. A plain fire Gatling (9 bolts/s, 7 damage, no modifiers) sits behind the walls, safe from siege.
2. A frost Prism with Fracture stands on the ridge. You route the Gatling into it.
3. Every bolt now arcs up to the ridge, flashes white-blue, and leaves as three frost-fire shards. Fire meets frost,
   so each target takes Steam (+30% damage).
4. You route the ridge Prism into a second Prism by the bridge, holding Detonator and Lightning. The shards now
   explode, chain, and stun.
5. You built no new gun, and the one gatling now covers two kill zones.

**Risks.**
- *Readability.* Shots fly *away* from enemies first. Mitigation:
  - Draw route lines.
  - Flash the lens on each refraction.
  - Recolour the shot to its new element.
  - Show a "Circuit" panel in the tower inspector that lists every lens and its net effect.
- *Power creep.* Lens modifiers stack on top of the source's. Mitigation: a lens costs a whole tower plot and gold,
  routing is limited to 4 lenses deep, and there is no own damage. "Nothing is nerfed" is the house rule anyway.
- *Performance.* Only routed shots test their single target lens: O(1) per shot, no spatial search.
- *UI cost.* Routing needs a click-to-link flow. We reuse the Graft click-another-tower pattern, and auto-link on
  placement so the default just works.

### B. Corpse Strata: the battlefield's history becomes its geography

**Rule.** With 10k–50k units, the dead stay as **strata**, a heightfield of corpse mass on a coarse grid that is part
of the sim:
- Mounds raise the ground. Enemies walk up them, so a mound against a palisade becomes a ramp over it. A tower on a
  mound gains height range.
- Mass can be **ignited** (fire: a burning field), **frozen** (frost: a slippery, slowing glacier), **raised** (a
  necrotic part spends mass to spawn thralls), **harvested** (Smelters render it into gold), or **blasted** (big
  explosions turn a mound into a landslide that buries the foes downhill).

**Novelty check.**
- Kingdom Rush corpses only feed a Necromancer tower [src].
- The 7 Days to Die community has asked for "dead zeds become terrain", but the game does not do it [src].
- They Are Billions and Sir We Have an Orc Problem draw corpses as decals [mem].

- **Starship Troopers: Extermination** already has bodies that stack and become ramps over base walls [src]. It is a
  shooter, but it is base defence, so the ramp idea is taken. The full list is in the Corpse Strata section below.

**Fantasy.** "By wave 15 the killing field is a hill of my own making, and I am building towers on it."

**30-second example.**
1. A chokepoint palisade holds while 3,000 skeletons die against it.
2. Their bones pile into a 2 m ramp, and the next wave climbs it and spills over.
3. You drop a fire meteor on the mound. It burns for 20 s, and the climbers die in the fire.
4. Later you build a Sky Anchor on top of the cooled mound for +6 m of height range.

**Risks.**
- The sim has to keep the heightfield coherent with path following and bridges.
- The renderer has to deform the ground and draw piles cheaply at 50k.
- Players can soft-lock the map by burying their own towers. Mitigation: mass decays, there is a cap per cell, and
  the Heart's gate is always clear.

### C. Echoes: your history fights with you

**Rule.** The sim records each wave's tower shots as compact events. In later waves, translucent **echoes** of past
towers replay their shots at the same spots on the same timeline. A variant: the *horde* learns from the echoes and
walks around old kill zones.

**Novelty check.**
- Braid, The Misadventures of P.B. Winterbottom and Super Time Force have time-clone *platforming* [mem].
- In TD, replay exists only as spectating.

**Fantasy.** "My ghosts from wave 3 are still holding the west road."

**30-second example.** At wave 10 the ghost of the cluster cannon you sold in wave 4 fires on the same road. Its
shells land where the horde *used to* be, so you shape the waves to march into your history.

**Risks.**
- Echoes that shoot where nothing stands feel wasted.
- Recording at 9 shots/s × 60 towers × 21 waves is fine as numbers, but the payoff is hard to read.
- The "horde learns" variant duplicates the existing adaptive resistance.

### D. Nemesis Warbands: the horde remembers you

**Rule.** Champions that leak or survive a wave are **promoted**. They keep a name, a scar from the element that
nearly killed them (a resistance), and a grudge against the tower that hurt them most. They return in later waves at
the head of their own warband, and they target that tower first.

**Novelty check.**
- Shadow of Mordor's Nemesis system is the ancestor (action RPG) [mem].
- TD hordes adapt globally (ours already does, through adaptive resistance), never per individual.

**Fantasy.** "Grashnak the Twice-Burnt escaped my fire gatling at wave 6. At wave 11 he is back with a frost-proof
pack, heading for that gatling."

**30-second example.**
1. A leaked orc champion appears in the post-wave report as "Grashnak, scarred by Ember".
2. Wave 11 announces his warband.
3. His escort carries fire resistance, and he beelines for the tower that burned him.

**Risks.**
- It mostly adds *story* on top of existing systems; it does not change how you build.
- It fits the monster inspector work, so it should be developed with that agent.

### E. Horde as Ammunition

**Rule.** Gravity and catapult towers *capture* enemies and fire them as projectiles. A captured ogre is a heavy
orb; a captured imp bursts into fire.

**Novelty check.** The Bloons TD 6 Sun Avatar does not do this; OMD launch traps fling enemies but do not *load* them
[mem].

**Risks.** It overlaps B (the dead as material) and Gravity's existing throws. It is a smaller idea than a pillar.

---

## Scoring

| | Novelty | Depth with our forge | Fits 10k–50k horde | Cost to build | Readability |
|---|---|---|---|---|---|
| **A. Refraction** | **low to medium** (three TD precedents) | **very high**: reuses every element, modifier and reaction | O(1) per routed shot | medium | needs route lines |
| **B. Strata** | medium to high (corpse ramps exist; the horde-as-water part is not known elsewhere) | high (fire, frost, gravity and gold all act on mass) | **made for it** | high (terrain, pathing, render) | naturally visible |
| C. Echoes | medium | low | fine | medium | weak |
| D. Nemesis | medium in TD | low (story) | fine | medium | strong |
| E. Ammo | low | medium | fine | low | strong |

**A was built first** because it multiplies the system players already love (the forge) and reuses every part we have. It also
answers "make stuff that seeks out different monsters" and "make a wide range of stuff":
- One plain gun plus three lenses is a sniper, a shotgun, or a chain storm, depending on the *route*.

**B is the headline** because it is the strongest candidate left, it only makes sense with a horde this large, and it
builds on the crowd behaviour that is already the most distinctive part of the game. It touches pathing, terrain and
rendering all at once, which is why it was not built first.

**Why they belong together.** Once the dead reshape the ground, *where* you kill matters as much as how fast. Refraction
moves a gun's killing zone without moving the gun. One decides the place; the other makes the place matter.

---

## A, as built

### Rules (src/sim/refraction.ts, src/sim/world.ts)

**What can be routed**
- **Prism Lens** (`delivery: 'prism'`, 85 gold, 18 m range) never shoots.
- A Gatling, Siege Orb, Tesla Coil or Focus Lens can be **routed** into a Prism within its own range.
- A Prism can be routed into another Prism within the first Prism's range.
- Routes form a forest: no cycles, and at most 4 lenses deep.
- Pulse, mines, familiars and meteors are not directed shots, so they cannot be routed.

**When a routed tower fires**
- The *head* of the route is the lens's own target. The lens picks a target with its own targeting mode, and you can
  set that mode.
- If the circuit has no target, the source fires directly as usual. Routing never leaves a gun idle.

**What happens at each lens**
1. **Element.** The shot takes the lens's element, and its old element becomes the second element, so a shot carries
   the last two elements it touched. Mixed elements trigger the existing reactions (Steam, Gauss, Combustion and
   Midas Rot).
2. **Focus.** +20% damage per lens. If the lens has the shot's own element, it is +50% instead (Attuned).
3. **Lens modifiers add to the shot:**
   - Detonator: blast.
   - Lance Tip: +3 pierce.
   - Ricochet: +3 bounces.
   - Conductor: +2 chain.
   - Seeker: homing.
   - Residue: field.
   - Ramjet: acceleration.
   - Colossus: ×2 size, ×1.4 damage and knockback.
   - Overcharge: ×1.8 damage.
   - Hasten: ×1.6 shot speed.
   - Swell: growing.
   - **Fracture: the shot fans out into 3 at the lens, each at a different target.**
   - **Volley: +2 copies at the lens.**
   - **Mitosis: 25% chance of a twin.**
4. **Aim.** The shot leaves the lens aimed at the lens's target, or at the next lens on the route.

**What lenses never do**
- They have no Trigger. The source tower's Trigger still fires on every hit.
- Halo, Boomerang, Brittle Hex and Event Horizon do nothing in a lens. The forge says so.
- Resonance Crystal on a lens still works as an aura.

**Other rules**
- **Credit.** Kills, XP and damage belong to the source. The lens earns XP per refraction and levels up; each level
  adds +3% Focus.
- **Zaps** (Tesla) relay instantly: tower → lens → target, transformed the same way.
- **Beams** bend: the beam runs tower → lens → target, and the second segment carries the lens's element and Focus.

### UI
- **Forge:**
  - The Prism has its own sentence and flow ("Bends routed shots: +fire, +Detonator, +20% Focus").
  - Warnings for inert modifiers and triggers.
  - A "Lens" callout.
- **Tower panel:**
  - A **Route** button: click a Prism to route into it, or click the tower itself to fire directly.
  - Lens towers show the towers feeding them and their net effect.
- **Tutorial:** when you own a Prism, the tutorial line explains routing.
- **Render:**
  - A prism spire with a floating cut crystal.
  - Faint route light-lines from each source to its lens.
  - A refraction flash and a shot recolour at every lens.

### Run integration
- The Prism Lens is a rare rune. It is in the draft pool from the start (not sealed), so most runs can find it.
- **Evolution: Spectral Engine.** A Prism with Fracture and a second modifier.
- **Keystone Law: Law of Refraction.** Every lens grants Focus twice. The price: towers that are not routed deal
  25% less.
- **Meta (src/game/meta.ts):**
  - **Master: The Lenswright.** Starts with the Prism Lens and 2 lens blueprints. Pulse Obelisks are forbidden.
  - **Goal "Bent Light"** (refract 2,000 shots in one run) unlocks the Lenswright and the Law of Refraction.

---

## B, Corpse Strata (headline pillar): design v1

**In one line.** The dead stay where they fall and become the ground the next rank walks on, so the place you kill is
the map you fight on next.

Status: design only, not built. Numbers are starting points for tuning.

### What already exists

| Game | What it does | Consequence for us |
|---|---|---|
| **Starship Troopers: Extermination** (2024, base-defence shooter) | Bodies persist and stack, block sight and movement, and become **ramps over base walls**; explosives clear them [src: store description and several reviews] | "Corpses ramp over your wall" is **not new**. It is the closest precedent and we do not claim it |
| World War Z (2019) | *Living* zombies climb each other up a wall; explosives scatter the pile [src] | Climbing piles are known |
| Diplomacy Is Not an Option | Corpses spread disease and must be buried [src] | Corpses as an upkeep problem are known |
| They Pile Up (jam game) | Corpses block the player's path [src] | Corpses as obstacles are known |
| Kingdom Rush, Undead Horde, Diablo and others | Corpses are fuel for a raise or an explosion [src/mem] | A corpse as ammunition is known |
| Ultimate Epic Battle Simulator 2 | Said to have hills of dead that units climb; only a weak source | Unconfirmed |

The search covered Steam, wikis and reviews, and a longer look may find more. **We do not advertise any of this as a
first.** What we did not find together anywhere is the part this design leans on:
- a horde that behaves like water against the pile (it goes round, backs up, then bursts through);
- a pile the player *authors* through where the towers kill, then spends, burns, throws or packs;
- a broken bridge that the dead refill.

### The rules

**Mass.** Each 2 m ground cell holds a mass from 0 to 255 (the byte reserved in the element grid). A ground foe adds
mass where it dies, by its size. The amount per body shrinks as waves grow, so a focused kill zone builds roughly one
tall mound a wave at wave 3 and at wave 20. A cell that is too steep sheds into its lowest neighbour, like sand.

| Height | Name | What it does to walkers |
|---|---|---|
| under 0.8 m | Litter | nothing |
| 0.8 to 2 m | **Mound** | slower up, faster down; light foes prefer lower ground beside it |
| 2 to 3 m | **Barrow** | light foes will not climb it while there is a way round |

Mass stays between waves and loses a quarter each time. The fire, ice and plague on top still reset, as the element
rules say.

**The horde is water.**
1. **Part.** Each foe compares its own cell with the lower of the two cells beside the one ahead, and drifts there.
   A mound on one side of the road squeezes the column onto the other: you have drawn a choke.
2. **Back up.** When the whole width is Barrow, the column stops finding a way round and packs behind it.
3. **Burst.** The more bodies press on a barrow, the sooner it **gives way**: its hold time is 2.5 s / (1 + 0.15 × bodies
   in the cell behind), the same smooth function a fire line uses. A fixed press count would be a cliff: with no towers
   almost no cell holds 8 bodies before wave 14, and most do by wave 19. A spent delay budget also bursts it. It
   collapses 6 m down the road and the packed crowd rides it as one surge. The dam always breaks, and what it held
   arrives together.
4. **Trample.** Every crossing wears a cell down, so a pile with no fresh dead disappears.
5. **Heavies plough.** Mass 6 and up walk straight through and push the pile ahead of them, towards your walls.

**Walls.** When the pile within 3 m of a palisade is as tall as the palisade, foes walk over it. The wall is not
broken, just useless until the pile is dealt with.

**Broken bridges fill.** Bodies that die at a broken edge, or are thrown in beside it, fill that gap. A full gap can be
crossed even though the span is down. Throwing the horde into the chasm still pays double, but now it has a cost.

**Raising.** Shamans on the undead lane raise skeletons out of a Mound or Barrow, eating it. The preview names the
undead lane, so you know before the wave starts which piles are ammunition for the enemy.

### What the player decides

**Where you kill** is set by things the player already controls: tower placement, targeting mode, palisades, gravity
and Refraction (a lens moves a gun's kill zone without moving the gun).

- **Wave 3.** One palisade, two guns, one road. Kill against the wall and the wall is topped by the end of the wave.
  Kill 8 m further up and the same bodies make a mound that squeezes the next column into your Siege Orb. The choice is
  where the second gun goes, or First against Closest targeting.
- **Wave 20.** Three themed lanes. On the living lane you want a Barrow across the road, just inside your best blast
  range: it packs the crowd, and you must kill what is packed before it bursts. On the undead lane the same Barrow is
  400 skeletons waiting for a shaman, so it must be burned first. On the heavy lane it is a plough blade aimed at your
  wall. You have fire for one of them.

| Want a pile | Fear a pile |
|---|---|
| on one side of a road, to squeeze the column | against your own palisade |
| across a road inside blast range, to pack the crowd | across a road you cannot clear before it bursts |
| dry, up the road, as fuel for the next front | anywhere on the undead lane |
| under a place you want a taller palisade | at a broken bridge you were counting on |

### Control: a pile is never just something that happens to you

| Verb | How | Result |
|---|---|---|
| **Build** | kill zone, targeting, gravity (drags bodies together before they die) | mass where you choose |
| **Burn** | any fire on it | a pyre: the best fuel in the game, burns three times as long, and the mass is used up |
| **Blast** | explosions and Siege Orbs | flattens it outwards; no gain, but it is gone |
| **Throw** | gravity force on a Mound or Barrow | a landslide down the slope that shoves and buries what it meets |
| **Pack** | frost on it | a glacier: does not wear or shed, and is slippery, until the ice goes |
| **Spend** | build a palisade on it | a bone wall: the pile becomes extra health and height for that wall |
| **Render** | a Smelter within 6 m | a trickle of gold, slowly eating the pile between waves |

### Fit with the element verbs

- **Balk and press (fire).** One nerve function decides both when a fire line breaks and when a barrow bursts. A fire
  line in front of a barrow is one stall, not two.
- **Statues (frost).** A statue on a pile holds it together; shattering it starts the collapse.
- **Shoves (gravity).** Uphill shoves are halved, downhill shoves are doubled.
- **Plague (venom).** A pile keeps a plague patch alive for twice as long, so it infects each new rank.
- **Flashfire.** A plagued pile that catches fire goes up at once.

### The delay limit

Piles are a kind of stall, so they share the per-foe `delayed` budget that the element rules are adding:
- Climbing slowly, looking for a way round and waiting behind a barrow all draw from it.
- When a foe's budget is spent it ignores piles: it goes over at normal speed, and counts as pressing.
- So a sealed road holds a foe for at most that budget, and then lets a packed crowd through. It is never a free win.
- Nothing here blocks a path for the "stuck" watchdog, because every state ends in movement.

### Scale, determinism and saving

- A kill is one addition. A foe reads three cells, one of which it reads already for the surface. Shedding works from a
  list of changed cells, at most 256 a tick.
- Budget: under 0.3 ms a tick at 10,000 walkers, measured in a test.
- Integers only and no random rolls, processed in cell order, so replays match.
- Saves happen at the start of a wave: the grid's mass bytes, run-length packed, plus one fill number per bridge.

### Look

- **A hill, not a heap of gore.** One smooth mound displaced from the ground, in the biome's own earth colour and about
  a fifth darker, with a pale rim along the crest. No blood, no limbs. Broken shields, spears and banners stick out,
  at most 1,500 of them on the whole map.
- **Live foes stay on top.** They are lifted to the pile's surface. At the gameplay camera a 3 m hill hides about 2 m of
  ground behind it, which is one cell.
- **Read the danger.** A palisade about to be topped shows a warning, and hovering a pile says its height, what it does
  and what it will do next.
- Checks: contrast between live foes and pile at least 3:1 in each biome, and the height scale visible at full zoom-out.

### Build order, with a gate

1. **Prototype, simulation only:** mass, height, part, back up, burst, trample, palisade topping. Then measure it with
   the same guns and gold in two layouts, killing at the wall and killing 8 m up the road.
   **If the two do not differ by at least 15% in leaks or in reach at waves 3, 10 and 20, the idea has failed its
   promise and we rethink it before drawing anything.** The better spot must also **change** between living, undead and
   heavy lanes, or between maps. If killing far up the road always wins, it is not a decision, and that is a failure too.
2. Mound rendering, hover text and the palisade warning.
3. Burn, blast, throw, pack; then bone walls and smelters.
4. Bridges and shamans.
5. One Law, one Master and one Goal.

### Open questions

- Is the surge fair when the player did not mean to build a dam? A visible crack and a sound one second before is the
  first idea.
- Does the smart bot still win without knowing about piles? It must, because a new player will not know either.

## Sources
- Starship Troopers: Extermination: https://www.pcgamer.com/games/fps/starship-troopers-extermination-review/ · https://www.xboxtavern.com/starship-troopers-extermination-review/ · World War Z: https://wccftech.com/world-war-z-interview-e3-2018 · Diplomacy Is Not an Option: https://store.steampowered.com/app/1272320/ · They Pile Up: https://itch.io/post/5922821/view-in-topic
- Lethal Laser: https://store.steampowered.com/app/669390 · Lumenkeep: https://store.steampowered.com/app/5320360 · Anx Defense: https://rawg.io/games/anx-defense
- Command & Conquer wiki, Prism Tower: https://cnc.fandom.com/wiki/Prism_tower_(Red_Alert_2) · Ares Prism Forwarding docs: https://ares-docs.readthedocs.io/zh-cn/latest/new/buildings/prismforwarding.html
- GemCraft amplifiers: https://armorgames.com/guide/gemcraft-labyrinth-strategy-guide · https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/GemCraft
- Bloons TD 6 Alchemist and Projectile-Go-Round: https://www.bloonswiki.com/Alchemist_(BTD6) · https://www.bloonswiki.com/Projectile-Go-Round
- Dungeon Defenders Reflect Beam: https://wiki.dungeondefenders2.com/wiki/Reflect_Beam
- Mindustry Overdrive: https://game-platform-web-5a2.pages.dev/en/mindustry/block/overdrive-projector
- Corpses as terrain (suggestion, not shipped): https://community.thefunpimps.com/goto/post?id=363968 · Kingdom Rush corpses: https://kingdomrushtd.fandom.com/wiki/Terrain
- Sir, We Have an Orc Problem and Noita notes: docs/research/spellcraft-games.md
