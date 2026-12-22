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
5. You built no new gun, and the one gatling now covers two kill zones: the furthest lens that sees a foe fires.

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
- The furthest lens that sees a foe fires. If none does, the source fires directly as usual, so routing never leaves a gun idle.

**What happens at each lens**
1. **Element.** The shot takes the lens's element, and its old element becomes the second element, so a shot carries
   the last two elements it touched. Mixed elements trigger the existing reactions (Steam, Gauss, Combustion and
   Midas Rot).
2. **Focus.** +20% damage per lens. If the lens has the shot's own element, it is +50% instead (Attuned).
   - In a chain, a lens focuses harder the more the shot already carries: +15% per different modifier earlier lenses gave
     it, and +25% when it brings an element the shot has not worn. So a varied chain beats a repeated one, and the lens
     with the most modifiers belongs first.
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

**Level-up paths.** A Prism has two of its own at each tier, and none of the generic ones: Beamsplitter (half of all
shots leave with a twin) or Long Focus (+35% range); Choir (+10% Focus per kind of tower feeding it) or Afterimage
(charges while idle, then echoes up to 20 shots); Spectrum Crown (doubles the +15%) or White Light (+50% damage).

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

## B, Corpse Strata (failed its headline gate): design v3

**In one sentence.** Your kills build a dam, and you choose when it breaks.

Status: a prototype behind `?strata=1`, with grey-box hills (`src/render/strata/greybox.ts`), rules in `src/sim/strata.ts`
and tuning in `STRATA`. v2 failed its review at 6/10: "burn everything, every time" was within 1 to 4% of the best play, so
there was no choice. v3 keeps the hold and the burst, and rebuilds the choice.

### What already exists

| Game | What it does | Consequence for us |
|---|---|---|
| **Starship Troopers: Extermination** (2024, base-defence shooter) | Bodies persist and stack, block sight and movement, and become **ramps over base walls**; explosives clear them [src: store description and several reviews] | "Corpses ramp over your wall" is **not new**. It is the closest precedent and we do not claim it |
| World War Z (2019) | *Living* zombies climb each other up a wall; explosives scatter the pile [src] | Climbing piles are known |
| Diplomacy Is Not an Option | Corpses spread disease and must be buried [src]; the undead use rows of bodies as walls [mem, from the design judge] | Corpses as an upkeep problem are known |
| They Pile Up (jam game) | Corpses block the player's path [src] | Corpses as obstacles are known |
| Battle Bruise | You fight on top of a mountain of corpses [src] | Corpse hills are known |
| OTTTD (tower defense) | Corpses pile up, only visually [mem, from the design judge] | Piles in a TD are known, as decoration |
| Kingdom Rush, Undead Horde, Diablo and others | Corpses are fuel for a raise or an explosion [src/mem] | A corpse as ammunition is known |
| Ultimate Epic Battle Simulator 2 | Said to have hills of dead that units climb; only a weak source | Unconfirmed |

The search covered Steam, wikis and reviews, and a longer look may find more. **We do not advertise any of this as a
first.** What we did not find together anywhere is the part this design leans on: a pile the player *authors* through where the
towers kill, that holds the horde back and then lets it all through at once, and that helps against one kind of enemy
and arms another.

### The rules

1. **Heap.** Bodies tumble onto the tallest heap within 10 m, so a kill zone builds one hill with a crest, about 16 m long and
   5 m high when full. What a full hill cannot take is trampled. A road builds about the same hill whether 60 or 6,000
   marched. Mass lives in `Surface.corpse`, one byte per 2 m cell; a quarter rots between waves; hills do not move.
2. **Hold, then burst.** A hill of 2.2 m or more stops the column for 6 to 8 s, by height. It bulges and cracks glow through it;
   in the last 0.6 s the crowd falls still. Then two fifths of the hill slides 10 m down the road in 0.7 s, the front rows are
   thrown with it, and everyone behind runs through the gap. A bigger crowd breaks through harder. Heavies wade through.
3. **An undead road raises its hill.** Only roads whose host is undead (Bone Legion, Shield-wall, Hex Coven), never a mixed
   one. The legion walks over the hill and calls up what lay there when the wave began, not its own fresh dead. The preview
   says how many: "about 90 more skeletons". Nothing rises in act 1.
4. **One torch a wave, for all roads.** Burn one road's dead before the wave, or keep the torch and **blow one hill** during it
   with a click. A blown hill hits everyone near it: harder the higher it is and the tighter they are packed, and light foes are
   thrown back up the road. It goes up in the element most of its dead died to, with that element's verb: a venom hill
   infects, a frost hill entombs, a gravity hill throws them off the bridge.

**The decision.** Three roads, one torch. The same bodies are a shield (leave them), a bomb (blow them) or the enemy's
reinforcements (burn them first). Which road, and which of the three, depends on who marches where.

**Why blowing shares the torch.** With free blowing, "set off every hill the moment five foes reach it" cut leaks from about 0.5 to
0.13 on nearly every road. That is a stronger version of "burn everything" and just as empty.

**Cut in v3:** the extra leak cost at the gate, ramps over palisades, creep between waves, heavies ploughing, building on hills.

**Near the gate** (within 30 m) and near a palisade a hill holds nobody. It can still be blown, and still be raised.

**Delay limit.** Holding charges `World.delay` every tick. A foe whose budget runs out goes over the top at once.

**Fire.** To be measured.

### Teaching (designed, not built)

- **Act 1: nothing.** Bodies fall and hills grow and hold. No torch, no text. The player sees a crowd stop at a hill and burst through
  it at least once before anything is asked of them.
- **Act 2 opens on a set piece.** Wave 8's main road is a living host (Goblin Tide), and a hill already stands on it, inside the range of
  the player's strongest guns. The other roads are bare.
- **One prompt.** When at least 15 foes are packed behind it the game drops to a quarter speed for up to 3 s, the hill pulses, and one
  line points at it: "Click the hill to blow it". Clicking, or waiting, ends the prompt. It never returns.
- **The second lesson comes from the wave panel.** The first undead road over a hill shows its red line, "The dead here will rise: about
  40 more skeletons", with the Burn button beside it. No pop-up.
- **The third is left to find:** one torch, two roads that want it.

### The gate, fixed before the run

Written and committed before any run on these seeds. Tuning used seeds 101-105, 201-205, 211-218 and 221-226 and is frozen.

- **Bench:** `HP=1.2 ROLLS=3 node --import tsx tools/balance/strata.mts 301 16 10`, at the game's 1/40 s step, with collision on. Real
  wave plans on every road, mixed roads included. Six guns per road; horde hp set per road so that about a quarter leaks
  with no hills, then 20% more. The two waves before build the hills and nobody tidies them.
- **Score:** share of the wave's lives that leaks, summed over roads. A road the guns cannot reach (over 70% leaks without hills)
  counts for nobody.
- **Options per road:** leave it, burn it, blow a hill as soon as five foes are at it, or blow it just before it bursts. One torch for
  all roads.
- **Fixed policies:** never use the torch, or always use it the same way on the same road: burn, blow early or blow late, on the main
  road, the road with the tallest hill, or the road whose hill is nearest the gate.
- **Managing rule:** if an undead road would raise 20 or more, burn the one that would raise most. Otherwise blow late on the living
  road with the tallest hill (the main road counts double), skipping fliers and hills within 30 m of the gate.
- **e (first; decides everything):** hindsight, choosing on two spawn seeds and scored on the third, beats the best fixed policy by 10%.
  Hindsight scored on rolls it has seen is the ceiling: if even that misses 10%, e has clearly failed.
- **b:** the managing rule beats never using the torch by 15%, and beats the best fixed policy.
- **d:** never using the torch leaks at most 10% more than the game without hills.
- If e passes: wave 20 on seeds 301-304.

**Result (run once, sim as of 18032bb): e fails.** Hindsight beat the best fixed policy ("always blow early on the main road") by
5.0%, where 10% was needed; resampling the 16 waves gives 11% better to 1% worse. The ceiling, on rolls it had seen, was 12.1%, so
this is a miss, not proof that no choice exists. On the same run b passed its main half (managing beat never using the torch by 18.3%)
but was only 1.7% better than the best fixed policy, and d passed (ignoring hills leaked 2.0% more than no hills).
30 simulated waves hit the 400 s limit and their survivors were counted as leaked. In the 11 logged so far it was one ogre standing
still, hills on or off: almost certainly besieging a bench tower, which has 1e9 hp. Fix that in the bench before the next run. Wave 20 was not run.
Until that changes, this is spectacle and a useful ability, not the headline.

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
