# Spellcraft / Horde-TD Research for Cataclysm Foundry

Purpose: mine comparable games for mechanics, numbers, UI and meta structure, then turn them into
codeable rules for our Delivery + Element + Modifiers + Trigger tower recipes (`src/sim/components.ts`).

Confidence tags: **[src]** number confirmed by a source linked here; **[mem]** from well-known game
knowledge, not re-verified this session, so treat as a tuning starting point only.
Status tags in the build list: **HAVE** (already in components.ts), **EXTEND** (we have it, rule should change),
**NEW** (not in our component list).

---

## 0. "Sir we have a problem" = **Sir, We Have an Orc Problem** (Mumpitz Games, 28 Jul 2026)

This is the most likely match: a recent, very popular incremental tower defense. Two developers made it in
four months, it earned about $361k in its first 24 hours, and it was inspired by *Outhold*.
- **Horde as fluid.** Physics-simulated orcs flow like liquid. Counts run from about 400 on level 1 to about 2,000 on level 2, and later maps send 100,000+. Explosions push orcs onto other, undefended paths [src].
- **Turrets sweep, they don't track.** Each turret has a firing *arc* that you aim by dragging. In the build phase the arc is drawn on the ground. Repositioning between attempts is free, and layouts are saved per level [src].
- **Towers and roles** [src]: Gunner (machine gun: worse accuracy up close, better at range), Cannon (slow, pierces lines; the "Power Shot" perk makes every 5th shot bigger with extra penetration), Laser (endless pierce, bounces, best along edges), Tesla (fires in all directions and chains), Flamethrower (burn; orcs take **+30% damage** from other towers), Grenade Launcher (heavy slow plus a vulnerability debuff), Mortar (aims at a zone, low damage, endless pierce, strong knockback; accuracy drops with distance from the zone), Sniper, Missiles.
- **Active abilities.** Strafing run, orbital laser and nuke. The nuke has visible travel time, so it can be wasted. Later levels assume you will use them [src].
- **Meta.** Crystals are paid on every run, win or lose. There is a big tech tree with no respec. A separate "super perk" currency is earned only by clearing a level at **100% health**; one super perk adds +5 bullets/s to machine guns. There is no tower cap. The suggested buy order is new turret types, then copies, then stats, then economy [src].
- **Why it lands.** The spectacle of mass death (blood, corpses, visible physics pushback), constant re-optimising after each upgrade (it plays like a puzzle), and short 7–10 h completion [src].
- **Borrow:** physics knockback that re-routes the horde, aimable sweep arcs, the "flawless clear" bonus currency, per-map saved layouts, and active abilities with travel time.

Sources: https://store.steampowered.com/app/4594150 ·
https://www.gamingonlinux.com/2026/08/sir-we-have-an-orc-problem-is-a-satisfying-incremental-style-tower-defense-with-enemies-flowing-like-waves/ ·
https://www.slashskill.com/sir-we-have-an-orc-problem-best-turrets-upgrade-order-and-tips-to-beat-the-horde/ ·
https://prodigygamers.com/2026/07/31/sir-we-have-an-orc-problem-strategy-guide-best-towers-archetypes/ ·
https://www.gamesradar.com/games/strategy/two-devs-made-a-game-in-4-months-now-its-made-usd360-000-in-24-hours-as-steams-15th-best-selling-game-still-a-bit-unbelievable/

---

## 1. Noita: wand building (the gold standard for "programmable" spells)

**Mechanics**
- A wand has these stats: Cast Delay (between casts), Recharge Time (after the last spell in the deck), Mana Max, Mana Charge Speed, Capacity (slots), Spells/Cast (draw count), Spread, Shuffle (yes/no). Example values are 0.17 s delay, 0.48 s recharge, 900 mana, 700 mana/s [src].
- **Modifiers** grab the next spell and stack onto it. Multicast ("Double/Triple Spell") draws N following spells and fires them together. **Trigger** projectiles cast a payload spell on hit. **Timer** projectiles cast it after a fixed lifetime. Each payload acts like a miniature wand [src].
- **Wrapping.** When a draw reaches the end of the deck, it wraps to the start, but never re-draws a spell that is already in this cast [src].
- **Divide By N** copies the next spell N times, with a damage penalty and an *iteration limit* counter shared by all Divides in the chain. Past the limit, a Divide acts as ÷1. The maximum is 800 copies [src].

| Spell | Copies | Mana | +Cast delay | Proj dmg | Expl radius | Iter limit |
|---|---|---|---|---|---|---|
| Divide By 2 | 2 | 35 | +0.33 s | −5 | −5 | 4 |
| Divide By 3 | 3 | 50 | +0.58 s | −10 | −10 | 3 |
| Divide By 4 | 4 | 70 | +0.83 s | −15 | −20 | 3 |
| Divide By 10 | 10 | 200 | +1.33 s | −37.5 | −40 | 2 |

- **Always Cast.** Some wands have a permanently attached spell that is added to every cast [mem].
- **Greek letters.** Alpha recasts the first spell, Omega casts all spells, Gamma casts the last. They are capped by a recursion limit [src mention].
- **Requirement spells.** "If enemies nearby / If HP < 50% / every Nth cast" gate the next spell [src: noita.wiki.gg/wiki/Requirement].

**Why it feels broken.** Multiplication stacks multiplicatively (Divide × multicast × trigger payload × split), and the player *discovers* the interaction rather than reading it off a tooltip. Hard limits (the iteration counter and recursion cap) stop the game from crashing without killing the fantasy.

**UI.** A horizontal slot row read left to right. Hovering a spell shows its stats plus the "modifies next" relation. An inventory grid sits beside it, and you drag and drop between them.

Sources: https://noita.wiki.gg/wiki/Guide_To_Wand_Mechanics · https://noita.wiki.gg/wiki/Divide_By_10 · https://noita.wiki.gg/wiki/Requirement

---

## 2. Magicraft (Noita-like spell slots in a top-down roguelite, 1.0 in 2024–25)

- A wand has slots, a mana pool, a cast interval and a recharge time. Each spell costs mana, and **enhancement** spells modify the spell to their right [src: dood.gg guide index].
- **Boundary Stone.** Every slot to the right of a Boundary Stone becomes a *charging slot*. Those spells are not cast; they *power* the wand. This was added because players wanted "charge the wand via rear slots" builds [src].
- **Grim combo.** A Grim takes 40% of the wand's recharge, so a high-regen wand plus two Grims plus a summon gives fast summon spam. Some summon spells bypass wand capacity, and the tentacle summon has no cap [src: steamah, kosgames].
- **Relics.** Rarity tiers. Epic relics cost **max HP** to equip, which turns power into risk. Mirror of Vision gives +1 wand slot and flight [src].
- **Meta.** Talent upgrades between runs, chapter floors with room choices, and a Wand Charm that can remove curses [src].
- **Borrow:** a "power slot" region where components feed stats instead of casting; relics paid in core HP; summons that bypass the tower's projectile cap.

Sources: https://dood.gg/ko/magicraft/guides · https://rpggamers.com/news/version-1.0-of-magicraft-now-available-worldwide ·
https://steamah.com/magicraft-beginner-tips-and-tricks/ · https://kosgames.com/?p=47478 · https://cheerza.pages.dev/posts/the-strongest-relics-in-magicraft

---

## 3. GemCraft (Chasing Shadows → Frostborn Wrath): the deepest TD crafting economy

**Gems.** Frostborn Wrath cut the gem types from 9 to 6 [src]: Red = **Bleeding** (target takes more damage from all sources for a duration) [src]; Purple = Armor Tearing (permanently strips armor per hit) [src]; Yellow = Critical Hit [src]; Orange = Mana Leech (hits give mana) [src]; Green = Poison (damage over time ignoring armor) [src]; Blue = Slowing [src: tvtropes, series-wide]. Frostborn Wrath turned Poolbound and Bloodbound into passive gem properties [src]. Bloodbound grows a gem's damage with its kill count [mem].
- **Combining.** Two grade‑n gems make grade n+1, and the cost roughly doubles per grade plus a combine fee [src: wurb + forums]. Mixing colours gives dual/triple gems; each special is diluted, but the gem carries all of them [mem]. *Bracket order matters*: g+g+g+g in sequence gives a stronger-than-normal grade 2 at twice the cost, while g+g+(g+g) gives a standard grade 3 [src]. An 8-combine of a supergem costs about 7× the gem price [src]. Community "spec" recipes (16/32/64 combines) are a whole meta-game [src].
- **Placement types.** *Tower*: full damage and normal special. *Trap* (on the path): weaker hits, **amplified special effect**, hits everything walking over it [mem]. *Amplifier*: gives a % of its gem's damage, range and special to every adjacent tower/trap (8-neighbourhood) [mem]. *Lantern* (FW): hits all monsters in range [mem]. *Gem bomb*: throw a gem away to detonate it (one-shot AoE plus its special) [mem].
- **Enraging (wave stones).** Drop a gem on the upcoming wave stone (or an "enraging slot" that affects all waves [src: Steam page]). That wave gets more HP, armor and count, scaled by gem grade, and pays more mana/XP. This is an opt-in risk/reward dial per wave [mem].
- **Call waves early** for bonus mana [mem]. **Mana is both currency and HP**: monsters that reach the Orb banish themselves at a mana cost and respawn [mem].
- **Battle traits** (FW, about 15): pre-level toggles, each with ranks, that make the level harder (e.g. Haste, Overcrowd, Adaptive Carapace, Giant Domination, Swarmling Domination, Strength in Numbers, Ritual, Hatred, Insulation, Thick Air, Dark Masonry, Vital Link, Awakening, Corrupted Banishment, Swarmling Parasites) for multiplicative XP [mem].
- **Meta.** Skill points from XP; talismans (a jigsaw of property fragments that edge-match) [src]; strike spells (Freeze/Whiteout/Ice Shards) charged by mana [mem]; field tokens.
- **Why it feels broken.** Exponential grade growth: one g20+ gem one-shots a wave. Enrage + mana leech + kill-scaling gems form a self-feeding loop.
- **Borrow:** enrage-for-reward, amplifier adjacency, trap variants of any recipe, throwing a tower as a bomb, battle-trait difficulty multipliers, and combine-to-upgrade.

Sources: https://store.steampowered.com/app/1106530 · https://gemcraft.fandom.com/wiki/Gemcraft:_Frostborn_Wrath ·
https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/GemCraft · https://steamcommunity.com/app/296490/discussions/0/405692224222977181/ ·
https://armorgames.com/community/thread/12309682/gemcraft-cs-semi-optimal-combining-method-for-mana-gems-and-amps?page=5

---

## 4. Path of Exile: support gems and triggers (the rulebook for trigger safety)

- **Cast on Critical Strike** has a **0.15 s cooldown** (about 0.165 s in practice because of server ticks) [src]. It ignores the triggered spell's cast time [src]. Cooldown recovery is the scaling lever: going from 0.15 s to 0.10 s gives +50% triggers/s [src]. It must link an attack and a spell [src].
- **Hard rules** [src]: a skill can have only **one** trigger source (two disables it); one trigger fires **one** supported skill; cooldown is **shared across all copies**; triggered spells deal "less damage" (a scaling penalty) [mem].
- **Cast when Damage Taken** fires after a cumulative damage threshold [mem]. Cast on Death, Arcanist Brand (periodic), and Spellslinger use an *energy* model [mem].
- **PoE2 meta-gems (energy model)** [mem]: each event (crit, dodge, kill) adds energy; at 100% energy the socketed spell casts; energy gain scales with the event's size. This is self-balancing because bigger hits charge faster, without a flat % proc.
- **Support gem multipliers** [mem]: Greater Multiple Projectiles (+projectiles, *less* damage); Chain (+chains, less damage); Fork (splits on first hit); Pierce; Return; Spell Echo (repeat, more cast speed, less damage); Unleash (stores "seals" and releases them as extra casts).
- **Borrow:** shared internal cooldowns per trigger, a trigger energy meter, "one trigger per spell" to make choices meaningful, and explicit damage tax on triggered and copied casts.

Sources: https://poewiki.net/wiki/CoC · https://poe2wiki.net/wiki/Cast_on_Critical_Strike · https://www.pathofexile.com/forum/view-thread/2686966 ·
https://www.pathofexile.com/forum/view-thread/2777959 · https://poedb.tw/us/Cast_On_Critical_Strike_Support

---

## 5. Horde survivors: Vampire Survivors, Brotato, Halls of Torment, BALL x PIT

**Vampire Survivors** [mem]
- **Evolution**: weapon at max level (usually 8) + the matching passive held (any level) + open a boss chest (chests can evolve after 10:00). **Union**: two max weapons merge into one, freeing a slot.
- **Arcanas**: global rule-changers picked at fixed times (0, 11, 21 min). Examples: projectiles bounce, crits on gems, weapon size scales with level.
- **Curse** stat: more enemies, more speed and more HP in exchange for more drops. **Limit Break**: past max level, each level-up gives +small stat. Skip, Banish and Reroll are charged resources.
- Why fun: the screen-filling evolved visual is the payoff, and the evolution chart is a collectible.

**Brotato** [mem]
- Every item is +X/−Y (tradeoffs). **Stat-wide scaling**: an "Elemental Damage" stat scales every elemental weapon, so builds commit to a lane.
- Two identical weapons of the same tier merge into the next tier (I→IV). The shop has lock/reroll, and the reroll cost rises each wave. Harvesting gives interest-like income. Danger levels 0–5 stack modifiers.

**Halls of Torment** [mem]
- An ability levels up through **trait picks**, each a branch with tag synergies (e.g. "+1 projectile, −10% damage"). Equipment slots, wells of blessing (meta stats), and "Agony" difficulty.

**BALL x PIT** (2025) [src]
- **Fusion**: two special balls at **max level 3** fuse into a named evolution. Fused balls can't fuse again. Evolutions show up as level-up options alongside Fusion and Fission.
- Recipes [src]: Burn+Iron = **Bomb** (150–300 AoE). Burn+Light = **Sun**. **Sun+Dark = Black Hole** (multi-evolution). Freeze+Lightning (or Wind) = **Blizzard** (freezes everything in radius). Laser‑V + Laser‑H = **Holy Laser** (24–36 dmg to whole row + column). Bomb+Poison = **Nuclear Bomb**. Incubus+Succubus = **Satan**. Passives fuse too: four elemental daggers make Deadeye's Cross.
- Why fun: a named, *recipe-book* discovery. "Two things I like make a third, better thing" is readable without reading numbers.

Sources: https://games.gg/ball-x-pit/guides/ball-x-pit-evolution-combos/ · https://www.pcgamesn.com/ball-x-pit/evolutions-tier-list ·
https://progameguides.com/ball-x-pit/all-ball-x-pit-evolutions/

---

## 6. Action spellcasters: Wizard of Legend, Ravenswatch, new 2025–26 spellcrafters

- **Wizard of Legend** [mem]: 4 arcana slots (Basic, Dash, Standard, Signature). Hits fill a **Signature gauge**. When full, the signature becomes *empowered* (bigger, different behaviour) for one cast. Fire, water/ice, lightning, earth, wind and chaos have interactions (frozen enemies shatter for bonus damage; burn plus wind spreads). Relics pass-through-buff entire elements.
- **Ravenswatch** [mem]: talents that upgrade per hero, magical objects with set-like synergies, and a **day/night cycle** that alters hero powers and enemy strength every few minutes.
- **Spellsmith** (Early Access 2026) [src]: spell = **shape + carried elements + modifiers that chain in order**. Its scale is 7 shapes, 4 elements, 6 *mixes* and 17 modifiers ("100 billion spells"). Elements **mix**: fire+water = steam. Bolts split, bounce, seek and chain. There is no skill tree; the spellbook *is* the progression. This is the closest analogue to our design.
- **Arcane Ligature** [src]: runes placed on a five-position board where **order matters**.
- **Shardbreakers** [src]: you combine magical shards into a "spell engine". **Rules of Alchemy** [src]: a spell-combo roguelike with thousands of items. **An Amazing Wizard** [src]: spell fusing with Dead Cells-style combat. **Echoes of Mystralia** (EA Aug 2026) [src]: spellcrafting ARPG roguelite.

Sources: https://store.steampowered.com/app/5463440/ · https://steambase.io/games/spellsmith/info ·
https://www.gamedeveloper.com/press-release/spell-crafting-arpg-roguelite-echoes-of-mystralia-launches-into-early-access-on-august-11-202 ·
https://www.pcgamesn.com/an-amazing-wizard/free-steam-demo · https://store.steampowered.com/app/3256040/Shardbreakers/ ·
https://gamedeveloper.com/design/creative-process-of-a-procedural-spell-crafting-system

---

## 7. Cross-game patterns

**What makes combos feel broken (and how to keep them shippable)**
1. **Multiplicative stacking across *different* axes**: copies × payloads × chains. Additive bonuses on one axis feel flat.
2. **Recursion with a visible cap.** Noita's iteration limit and PoE's single trigger and shared cooldown let recursion exist without crashing the frame budget. Show the cap in the UI ("Recursion 3/4").
3. **Payload inheritance.** A trigger carries the *rest of the recipe* (Noita), so one mod change cascades.
4. **Named discoveries.** BALL x PIT and VS evolutions make an emergent combo a *thing* with a name, an icon and a codex entry.
5. **Opt-in danger for opt-in power.** GemCraft enrage and battle traits, VS curse, and Magicraft HP-cost relics.
6. **Damage tax on copies.** Noita (−5 to −37.5 dmg) and PoE ("less damage") keep the count fantasy while protecting balance.

**Crafting-screen UI patterns**
- Use an ordered slot row read left to right (Noita, Magicraft, Spellsmith, Arcane Ligature). Show the **compiled result** live: DPS, projectiles per shot, recursion depth, and a mini preview.
- Draw relation arrows ("modifies next", "payload of") between chips.
- Keep a codex of discovered evolutions, with greyed-out silhouettes for undiscovered ones (VS, BALL x PIT).
- Give a test-dummy / range preview before committing (Orc Problem draws arcs in the build phase).
- Show tradeoff text in two colours (+green / −red, as in Brotato).

**Progression/meta structure**
- Pay out a currency every run, win or lose (Orc Problem). Pay a premium currency only for flawless or enraged clears.
- Unlock *new part types* first and stats later (Orc Problem buy order, Spellsmith "spellbook is progression").
- Pre-run difficulty toggles multiply rewards (GemCraft battle traits, Brotato danger, VS curse).

---

## 8. Prioritised mechanics to implement (34)

Format: **Name** [status] — precise rule. Default numbers are starting values to tune.

### P0: core "broken build" engine
1. **Payload inheritance for triggers** [EXTEND trigger `recast`] — A `recast` payload copies the tower's full compiled recipe (delivery, element, mods) at **50% damage**. It spawns at the trigger point, aimed at the nearest enemy. It increments `depth`. Nothing spawns if `depth ≥ RECURSION_CAP` (default 3, max 5 via upgrades). Show "depth n/cap" in the forge.
2. **Shared trigger internal cooldown** [EXTEND `TRIGGER_WHEN.cd`] — Every trigger has an ICD that is shared across all projectiles of the same tower (PoE rule). On Crit 0.15 s, On Hit 0.05 s, On Kill 0 s but max 20 procs/s per tower, On Shatter 0 s. A tower-level token bucket stops a trigger storm from exceeding the frame budget.
3. **Trigger energy mode** [NEW, alternative to `chance`] — Each event adds energy: hit = 4 × (hitDamage / towerBaseDamage), crit = 20, kill = 25. At 100 energy the payload fires and energy resets to 0. This replaces the flat 12% on-hit chance, so Gatling (many small hits) and Cannon (few big ones) both charge sensibly.
4. **Copy damage tax** [EXTEND split/multishot/duplicate] — Each multiplicative copy source applies a "less" multiplier: split child 50% (have), multishot extra projectiles ×0.75 each, duplicate twin ×0.6, trigger payload ×0.5. Multiply these, never add them. Display the final "per-projectile %".
5. **Global projectile budget** [NEW] — Cap live projectiles at 4,000. Past the cap, new copies *merge*: the spawn is skipped and its damage is added to its parent as a "+N% overflow" stack. The build keeps scaling and the frame doesn't die.
6. **Recursive split depth** [HAVE split; EXTEND] — Each extra Fracture adds +1 split generation. Generation g has a size of 0.6^g and damage of 0.5^g. When generation ≥ 3, children get `homing` for free so they don't scatter.
7. **Ordered modifiers** [NEW rule] — Modifiers apply left to right on the chip row. A mod placed *after* a trigger chip applies only to the payload (Noita "modifies next"). This makes order a decision without adding new parts.
8. **Always-cast relic slot** [NEW] — Rare relic: one mod chip is added to every tower's recipe (Noita Always Cast). Example: "All towers: +Chain."

### P0: element reactions (Spellsmith mixes, Wizard of Legend combos)
9. **Element reactions on grafted or overlapping status** [NEW; uses `element2`] — When an enemy carries status A and is hit by element B, fire the reaction once, with a 0.5 s per-enemy reaction ICD.
   - Fire+Frost = **Steam**: 3 m cloud, enemies inside take +25% damage for 3 s, and the chill is consumed.
   - Lightning+Frost = **Superconduct**: the hit chains +3 and deals ×2 to frozen targets.
   - Fire+Poison = **Combust**: detonates the remaining poison, dealing (stacks × 8) in 2.5 m.
   - Gravity+Fire = **Stellar Collapse**: the pull centre becomes a 1.5 s burning core.
   - Gravity+Lightning = **Railgun**: lifted enemies hit by lightning are flung 8 m and take 15% max HP on landing.
   - Arcane+any = **Resonance**: +1 crit roll.
   - Gold+any = **Transmute**: kills under this status drop a +1 gold "shard" that briefly orbits the tower and deals damage.
10. **Shatter** [HAVE frost & mod; EXTEND] — Frozen enemies that die burst into N shards. A shard hitting another frozen enemy adds 2 chill stacks to it (a chain reaction). This feeds the On Shatter trigger.
11. **Vulnerability debuffs** [NEW, from Orc Problem & GemCraft Bleeding] — Fire burn applies **Scorched: +20% damage taken from all towers** for 3 s, non-stacking, refreshed on reapply. Poison at ≥10 stacks applies **Corroded: −armor 5 per stack**, permanent for that enemy (GemCraft armor tearing).

### P1: tower-defense structure (GemCraft)
12. **Amplifier socket** [NEW placement] — Any recipe can be placed as an *Amplifier*. It does not fire. Each orthogonally/diagonally adjacent tower gains 25% of the amp's damage, 15% of its range, its element as `element2` (if empty), and copies of the amp's mods at half strength.
13. **Trap variant** [NEW placement] — The same recipe is placed *on the path*. It hits everything that passes over it at 40% damage, with status/stack application ×2.5 and trigger chance ×1.5. It can't be targeted. Mines already behave similarly; this generalises the idea to all deliveries.
14. **Combine-to-grade** [NEW] — Fusing two towers with identical recipes gives Grade+1: ×1.9 damage, +8% range, +1 mod slot every 2 grades. The cost is the sum of both plus a 20% fee (GemCraft). Grades are shown as pips.
15. **Enrage the next wave** [NEW] — Drag a spare rune chip onto the wave timeline. That wave gets ×(1 + 0.35 × rarity+1) HP and +20% count, and pays ×(1.5 + 0.5 × rarity) gold plus 1 rare draft pick. The chip is consumed.
16. **Call wave early** [NEW] — Skipping the remaining countdown pays gold = 2 × seconds skipped × wave number (GemCraft).
17. **Throw tower as bomb** [NEW, GemCraft gem bomb] — Sell-alternative: dismantle a tower to drop a one-shot meteor of its recipe. Damage is 10 × its total DPS, and every trigger fires once at the impact point. The parts are lost.
18. **Battle traits / Cataclysm dials** [NEW meta] — 8–12 pre-run toggles, each with 1–5 ranks, that make the run harder and multiply meta currency. Examples: Haste (+10% enemy speed per rank), Overcrowd (+15% count), Carapace (enemies gain armor vs the last element that hit them), Giants (every 10th enemy is ×8 HP), Ritual (dead enemies heal nearby ones 5%). Reward ×(1 + 0.15 × total ranks).

### P1: horde physics and spectacle (Orc Problem)
19. **Knockback re-routes the horde** [EXTEND giant/explosive/gravity] — Explosions apply an impulse = aoeDamage × 0.02 m/s, clamped at 12 m/s. Enemies are steering agents that rejoin the flow field, so they can be pushed onto longer paths or off ledges, taking fall damage of 10% max HP.
20. **Aimable sweep arc** [NEW option] — Bolt/beam towers can be set to *Sweep* mode: they fire continuously across a player-dragged arc (default 60°) without targeting, at +40% fire rate. Show the arc on the ground in build mode.
21. **Active cataclysms** [NEW] — Three charge-based player abilities that charge from kills: Orbital Lance (beam line, 2 s), Strafing Run (a 20-bolt line of the last-built tower's element), and Nuke (1.5 s visible travel time, 12 m radius). One charge per 150/300/600 kills.
22. **Flawless bonus currency** [NEW meta] — Clearing a stage with no core damage awards "Sigils", a premium currency for super perks (e.g. Gatling +5 bolts/s; Cannon "every 5th shot ×2 size, +3 pierce").

### P1: discovery layer (BALL x PIT, VS)
23. **Named evolutions** [NEW] — Specific recipe patterns unlock a named transform with a unique VFX and a +50% damage bonus, and are recorded in a codex. Silhouettes of undiscovered ones are shown. Seed list:
    - Bolt + Lightning + Rapid + Chain = **Stormgun** (every bolt is an arc)
    - Cannon + Fire + Split×2 = **Cluster Sun** (children split again on death)
    - Any + Gravity + Vortex + Growing = **Event Horizon** (black hole that grows by 0.2 m per enemy consumed)
    - Beam + Frost + Orbit = **Glacier Lighthouse**
    - Mine + Poison + Lingering = **Plague Field**
    - Summon + Duplicate + Gold = **Midas Swarm** (familiars made from gold)
    - Meteor + Split + Fire = **Armageddon** (meteor splits into 5 meteors)
    - Nova + Lightning + Overcharge = **Tesla Heart**
24. **Evolution requires mastery** [NEW] — An evolution only triggers once the tower has dealt ≥ 25 × wave-number × base damage total (VS "max level" analogue). A "ready" glow appears and you click to evolve.
25. **Codex/compendium screen** [NEW UI] — Lists every discovered evolution and reaction with its recipe and best recorded DPS. This drives replay.

### P2: run economy and drafting (Brotato, VS, Halls of Torment, Magicraft)
26. **Tradeoff parts** [EXTEND overcharge/rapid] — Every rarity ≥ 1 mod should have a visible minus (Brotato). For example, Giant already has −30% speed. Add a minus to Homing (−10% damage) and Pierce (−15% damage per pierce after the first).
27. **Shop lock and escalating reroll** [NEW] — Draft offers can be locked. Reroll cost = 5 + 3 × rerolls this wave, reset each wave.
28. **Banish / Skip charges** [NEW] — 3 banishes per run remove a part from the pool permanently, which focuses builds (VS).
29. **Element-wide scaling stats** [NEW] — Meta and draft relics like "+10% Fire potency" affect every fire tower and every fire reaction, so a build commits to an element lane.
30. **HP-cost relics** [NEW] — Cataclysmic relics cost −20% core max HP (Magicraft). Examples: "Triggers have no ICD for 1 s after a crit" and "All splits +1 generation".
31. **Power slots** [NEW, Magicraft Boundary Stone] — A tower's last mod slot can be marked *Power*. A mod chip there doesn't change behaviour; it converts to +25% damage and +15% fire rate per rarity tier.
32. **Day/Night phases** [NEW, Ravenswatch] — Every 5 waves the "Eclipse" flips. At night, gravity and arcane towers get +30% and fire −15%, and enemies are 10% faster. The run has rhythm, and element choice matters over time.
33. **Signature overdrive** [NEW, Wizard of Legend] — Each tower has an overdrive meter (+1 per hit, +10 per kill, 200 to fill). When full, its next shot is ×5 size with all trigger payloads guaranteed. Can be auto or manual.
34. **Requirement/conditional chips** [NEW, Noita Requirement] — Conditional modifiers: "If ≥10 enemies in range: +2 multishot", "Every 4th shot: Giant" (have, via vortex-like counter), "If target below 30% HP: guaranteed crit".

### Extra quick wins
35. **Kill-count growth** [NEW, GemCraft Bloodbound] — Each tower gains +0.5% damage per 100 kills, uncapped. Show the kill count on the tower tooltip.
36. **Combo damage numbers and labels** [NEW UI] — When a reaction or evolution procs, float a coloured label ("SUPERCONDUCT ×2") rather than only numbers.

---

## 9. Adversarial judge: our design vs the field

| Axis | Best in class | Ours today | Verdict / fix |
|---|---|---|---|
| Combinatorial depth | Noita (ordered, recursive) | 8×7×18 mods ×6×6, orderless | **Weaker**: add ordered mods (#7), payload inheritance (#1), reactions (#9) |
| Readability of combos | BALL x PIT named evos | Blurbs only | **Weaker**: add named evolutions + codex (#23–25) |
| Recursion safety | PoE ICD, Noita iteration caps | `recast` says "recursion allowed" with no stated cap | **Risky**: implement #1, #2, #5 before shipping |
| TD placement depth | GemCraft amps/traps | Towers only | **Weaker**: amplifier + trap variants (#12, #13) |
| Risk/reward | GemCraft enrage, battle traits | none | **Missing**: #15, #18 |
| Horde spectacle | Orc Problem (100k fluid, physics) | gravity lift/fling is a unique hook | **Potentially better**: lean into 3D lift/fling + knockback re-routing (#19); 3D vertical play is something no 2D competitor has |
| Element interplay | Spellsmith mixes, WoL shatter | single element + graft; frost shatter, poison spread | **Close**: reactions (#9) make graft meaningful |
| Meta progression | Orc Problem tree, VS unlocks | not yet defined | **Missing**: per-run payout + flawless currency (#22) + unlock-new-parts-first |
| Crafting UI | Noita slot row, Spellsmith Sigil | rune chips | Add live compiled stats, relation arrows, recursion meter, and a test range |

**Where we can beat them:** (1) 3D verticality (lift, fling, fall damage, meteors from the sky) that the 2D field lacks; (2) TD *placement* combined with Noita-grade *spell programming* (no competitor does both); (3) evolutions that emerge from free-form recipes rather than fixed 2-ingredient pairs.
**To avoid "just a demo":** ship the codex, the meta tree, enrage/battle traits and at least 12 named evolutions, all with a hard projectile budget and ICDs, so broken builds stay at 60 fps.

---

## 10. How others teach combinations without listing them

- **Magicka** teaches a handful of spells and leaves the rest to trying; finding one is the reward, and pages in the world name it afterwards.
- **Divinity: Original Sin 2** puts the two halves in the same room (oil beside a torch), so the first reaction happens almost by itself.
- **Into the Breach** and **Opus Magnum** hand over few pieces and a problem that no single piece solves; there is more than one answer.
- **Slay the Spire** never says which cards suit each other, but always offers three, and the fight answers at once.
- **Noita** explains nothing and loses many players there: a find that is not named is not remembered.

What we took: three levels in three kinds (Goblin Tide: gather, then strike; Dead of Winter: prepare, then break; Three Fronts: where things stand), each seen, done, then found alone; the Warlord accepts any combination; a find gets its name once, then a page; what is not found yet is a riddle that names no rune and no tower.
