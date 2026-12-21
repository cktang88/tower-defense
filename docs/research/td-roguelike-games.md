# Cataclysm Foundry: competitive research on tower-defense, horde and roguelike-builder games

Researched 2026-12-21. Sources are listed at the bottom, and each game section names the ones it relies on.
**Tags used below:** **[src]** means the number or rule is documented in a cited source.
**[design]** means it is our own proposed tuning value, set by analogy and still to be playtested.
Many fan-wiki numbers vary between game versions. Where sources conflict, the conflict is noted.

---

## 1. Game-by-game: what to borrow

### Bloons TD 6 (Ninja Kiwi)
- **Targeting modes** [src]: First, Last, Close and Strong. Ties on Strong fall back to First. "Last" means closest to the entrance by
  track distance. Targeting respects line of sight. Some special attacks are locked to Strong or Close.
  Sniper "Elite" works like Strong but prefers multi-layered non-blimps, and switches to First once enemies pass 75% of the track.
- **Crosspath rule** [src]: each tower has 3 upgrade paths. Only 2 paths can be used, with at most one at tier 3-5 and
  the other capped at tier 2 (written as "5-2-0"). Only one copy of each tier-5 upgrade can exist per player.
- **Modes**: CHIMPS (no Continues, Hearts lost, Income, Monkey Knowledge, Powers or Selling) gives a separate medal.
  A "continued" win earns a lesser medal than a clean one [src].
- Borrow: per-tower targeting dropdown, the crosspath constraint applied to *modifier slots*, a unique-capstone limit,
  and medals per map and difficulty.

### Kingdom Rush series (Ironhide)
- **Call wave early** [src]: tapping the incoming-wave skull gives gold equal to the seconds remaining before the wave
  would have arrived, plus some spell-cooldown reduction. (Sources conflict on whether tower abilities also recharge.)
- **Stars** [src]: a win gives 3 stars with 18 or more lives left of 20, 2 stars with 6-17, and 1 star otherwise. Heroic and Iron challenges are
  one life, one star each. Iron allows a single (long) wave and restricted towers.
- **Heroes** [src]: a controllable unit, levels 1-10 earned *within* a level by attacking. **Reinforcements** spell: 2
  temporary soldiers. Rain of Fire style meteor spell on cooldown.
- **Encyclopedia** of every enemy and tower, with stats and descriptions, unlocked on first encounter.
- Borrow: early-call gold, star ratings, challenge modes, the codex, and two global spells with cooldowns.

### Rogue Tower (Die of Death Games)
- **Expanding path** [src]: each level the player picks the direction the path grows in, and the path can split. Over 400
  upgrade and unlock cards, with XP-based meta unlocks between runs. Enemies heal, sprint, or spawn more enemies.
- 20-30 minute runs are cited as the appeal.
- Borrow: route choice as a draft decision (each N waves, choose 1 of 2-3 path extensions with previewed terrain).

### Thronefall (Grizzly Games)
- **Day/night loop** [src]: economy buildings pay gold each morning *only if they survived the night*, and destroyed buildings are
  rebuilt free the next day. Perks are picked before a level (up to 5, stackable). **Mutators** raise difficulty
  for a score multiplier.
- Borrow: "income structures that must survive the wave to pay out", and mutators as a score multiplier.

### They Are Billions (Numantian)
- **Scheduled mega-waves** [src]: 10 swarms per survival map. Regular waves are announced 8 in-game hours ahead, and the
  final wave 24 hours ahead. The final wave comes from *all* directions.
- **Noise** [src]: actions have a noise radius that pulls wandering zombies, and loud weapons attract more of them.
- Borrow: an announced "Cataclysm" wave countdown, an all-sides final wave, and a *noise/aggro* stat on towers (loud towers
  pull flankers off-path).

### Defense Grid: The Awakening (Hidden Path)
- **Core theft** [src]: enemies don't damage you on arrival. They *pick up* cores and try to carry them back to an exit.
  When a carrier dies, the core drops and slowly floats home. Lives are lost only when a core leaves the map.
- Borrow: replace a "leak = -1 life" rule with "leak = steal one Foundry Shard". Shards can then be recovered on the way out,
  which creates comebacks.

### Orcs Must Die 3 / Deathtrap (Robot Entertainment)
- **Combo scoring** [src]: a combo counts the unique effects inflicted on an enemy in the last 2 seconds, and pays out
  only at 3 or more effects. Trap *ordering* for combos is the endgame skill.
  Skull ratings per level and difficulty.
- Physics deaths (springs into lava) are the signature feel.
- Borrow directly for our physics plan: environmental kills (chasm, cliff, lava, black hole) score a bonus, and an "effects
  in 2s" combo multiplier.

### Dungeon Defenders (Trendy)
- **Build phase / combat phase** [src]. Upgrading a defense up to 5 times costs 100, 200, 400, 700 and 1220 mana. Repairs and upgrades
  are much faster in the build phase. Defenses have HP and can be attacked.
- Borrow: towers with HP that ogres and giants can smash, and repairs that are cheap between waves but slow during them.

### GemCraft: Frostborn Wrath (Game in a Bottle)
- **Combine 2 same-grade gems into grade+1** (series rule). Gems get stronger as the *mana pool levels up* (Poolbound).
- **Enrage** [src]: socket a gem into the enrage slot to make all upcoming waves tougher in exchange for more XP.
  **Battle traits** [src]: stackable per-battle difficulty modifiers that multiply XP and rewards.
- **Wraiths** [src]: each one cuts damage to everything on the field by 15%, up to 90%. This is a "kill-priority" enemy design.
- Borrow: Enrage maps onto our planned *Greed* mechanic. Battle traits are our Ascension/Heat system. Wraith-style aura
  enemies force target-priority play.

### Element TD / Gem TD (Warcraft 3 lineage)
- **Element TD** [src]: 6 elements; pairs make 15 duals and adding a third makes 20 triples. Higher tower tiers need killing more
  Elemental Guardians of the matching element. **Interest**: 2% of unspent gold every 15s. Leaked creeps return to the path start.
- **Gem TD** [src]: each round you place 5 random gems and keep 1. The other 4 become rocks, so you build your maze out of
  rejects. Flyers come every 4th round and ignore the maze. You may not fully block the path.
- **Wintermaul**: mazing and a shared lane (community knowledge; not separately sourced here).
- Borrow: an element combination table for *Tower Grafting*, interest as an optional relic, flyers every 4th wave, and the
  "kill a Guardian to unlock tier" idea as a boss reward.

### Legion TD 2 (AutoAttack Games)
- Workers cost 50 gold and each produces 1 mythium per 10s [src]. Mythium sends mercenaries at the opponent and *raises your income*.
- Borrow: the Greed send. Spending to add enemies to your *own* next wave raises permanent income.

### Mindustry (Anuke)
- Wave countdown and a skip-wave option. Flying waves spawn instantly. "Guardian" (boss-shielded) units appear in waves.
- Borrow: a "Guardian" tag (shield that must be broken first) on boss waves.

### Creeper World 4 (Knuckle Cracker)
- A fluid enemy on 3D terrain. Elevation matters: it is slower to climb, and high ground is defensive [src, partly community].
- Borrow: elevation rules (we already have "+range from height"). Add that ground enemies move slower uphill.

### Isle of Arrows (Gridpop)
- **Draw a tile, place it, call the wave** [src]. Draws are random but *guaranteed*: a set number of towers, paths and buildings
  every X tiles (pity system). Reviewers' complaints were RNG and *missing target modes*.
- Borrow: pity/guarantee rules on our draft so a run can't be bricked by RNG.

### Tower Tactics: Liberation / Tower Tactics 2
- TD combined with Slay-the-Spire deckbuilding, trinkets, and procedural node maps [src]. Criticized for rough UI and grind.
- Borrow: a branching **run map** (nodes: battle, elite, shop, forge, event, boss). Lesson: UI polish is what separates it from a demo.

### Nordhold (StunForge, 2025)
- The map grows each wave. The hero arrives around wave 5. Spells use energy, which refills per wave.
  **Oracle** [src]: a recurring choice like "5 waves of stronger enemies with higher rewards, OR 5 waves of cheaper towers".
- Borrow: Oracle-style multi-wave contracts, which map onto our Greed and Adaptive systems.

### Ball x Pit (Kenny Sun / Devolver, 2025)
- 60+ balls. Two specific level-3 balls **evolve** into a named stronger ball (a recipe). **Fusion** merges two balls to free a slot.
  Multi-evolutions use evolved balls as ingredients. Base-building with blueprints found in runs is the meta [src].
- Borrow: Tower Grafting via *named recipes* (discoverable, recorded in a codex) **plus** a generic fallback fusion.
  Graft requires both towers at max level.

### Magicraft (2024-25)
- Wand slots fire left-to-right. Modifiers affect spells to their right. Triggers cast payload spells on hit or expire [src].
- This is the closest analogue to our component crafting (delivery/element/modifier/trigger). Borrow: *slot order matters* and
  a visible cast-order preview.

### Sir, We Have an Orc Problem (Mumpitz, 2026)
- Tens of thousands of tiny orcs. During build you set each tower's **angle and range**. Emergency calls: artillery, airstrike,
  orbital laser, tactical nuke. Resources are kept on loss and spent in a big skill tree [src]. It sold 100k in 5 days.
- Borrow: the readable massive-horde look, per-tower firing-arc control, and a skill tree that always progresses, even after a loss.

### Dome Keeper (Bippinbits)
- A visible wave timer; mine, then defend. A wave-timer-reduction upgrade removes dead time.
  Relic choice: pick 1 of 2 devices or scrap it for currency [src].
- Borrow: an always-on **"scrap for gold"** option on every draft card.

### The Riftbreaker (EXOR)
- About 20 species x 3 subspecies plus boss variants, with an in-game bestiary recording weaknesses on first encounter [src].
- Borrow: resistance values in the codex are revealed only after N kills of that type.

### Diablo IV / Path of Exile 2 (elite affixes and loot feel)
- D4 affixes [src: Maxroll]: Frozen (orbs explode after 3s, 8s cd), Fire Enchanted (death explosion after 6s), Teleporter (8s cd),
  Waller (U-walls 7s/12s cd), Suppressor (bubble blocks projectiles from outside), Shielded (brief immunity), Vampiric
  (heals from damage dealt), Splitter (splits into 2 non-elites on death), Summoner (up to 6 adds, 20s cd),
  Berserker (below 50% HP: bigger and stronger), Frenzied (faster), Life Link (shared HP), Reprisal (barrier = 25% max HP),
  Soul Drinker (buffs from nearby deaths), Veiled (invisible), Gilded (drops lots of gold), Physical / Non-Physical Resistance.
  Elites carry up to 4 affixes.
- PoE: rarity tiers (Normal/Magic/Rare/Unique) are colour-coded. Filters control drop colour, beam, icon and **sound** [src].
- Borrow: the affix pool below (section 2, items 20-23) and rarity-coloured loot beams with distinct sounds.

---

## 2. Prioritized feature checklist (precise, implementable rules)

P0 = must have for a release. P1 = strongly differentiating. P2 = polish or stretch. All numbers are [design] unless tagged [src].

### P0: core combat and readability
1. **Targeting modes per tower**: First, Last, Strong (max current HP), Weak, Close, Elite-first (affixed, then boss, then First),
   Flyer-first. Default First. Measure progress as path distance travelled, not straight-line distance. Ties go to First.
   *Beat BTD6*: add "Sticky" (keep target until it dies or leaves range) and show the chosen target with a thin line on hover.
2. **Line of sight from elevation**: towers can't target through terrain. Range = base x (1 + 0.08 x heightTiles), capped at +40%.
   Show the actual reachable range ring after occlusion (computed once on placement as a coverage mask).
3. **Wave preview panel**: the next 2 waves listed as enemy icons x count, with affix icons and "FLYING" / "BOSS" badges, plus a
   threat number = Σ(HP x speed factor). Enemy spawn arrows pulse on the path entrances that will be used.
4. **Call wave early**: bonus gold = ceil(secondsRemaining x 1 x waveIndexScale) [src rule, KR], and global spell cooldowns
   tick down by the same seconds x 0.5. Waves may overlap. Cap: at most 2 live waves.
5. **Speed controls**: 1x, 2x and 3x (also 0.5x for accessibility), plus pause (Space). In pause you can place, upgrade, sell and change targeting
   (pause-building like BTD6/KR). The simulation runs a fixed-timestep loop at 30 Hz with N substeps per frame at high speed.
6. **Sell refund**: 70% of total invested during combat, 100% if sold in the same build phase it was placed (undo-friendly).
7. **Lives as Foundry Shards (Defense Grid twist)**: 20 shards. A leaking enemy steals 1 shard (bosses steal 3-5) and walks back
   toward the entrance carrying it. Kill the carrier and the shard flies home over 4s. Shards are lost only when a carrier exits.
   This is better than flat lives because comebacks become possible.
8. **Damage numbers**: pooled DOM-free sprites (instanced quads with a glyph atlas). Merge hits on the same enemy within 100ms into one number.
   Crits are larger and yellow, elemental hits are tinted, and DoT ticks are small and grey. Global cap 150 on screen, oldest recycled.
   Toggle in settings.
9. **Hit feedback**: a white flash on the hit enemy for 60ms. Hit-stop *only* for boss kills, graft completion and overclock
   explosions (40-80ms global timescale of 0.05; keep it under 150ms). Never on ordinary kills with thousands of enemies.
10. **Screen shake with trauma**: trauma += k per event (clamp 0-1), shake = maxOffset x trauma², decaying at 1.5/s.
    Use Perlin noise rather than random noise. Off or reduced is a setting.
11. **Kill counter and run HUD**: kills, gold, shards, wave X/Y, run timer, DPS meter per tower (the last 10s rolling), and the
    "most used element" indicator that feeds the adaptive waves (so the player understands why enemies resist).
12. **Health bars**: shown only when damaged or affixed. Bosses get a full-width top bar with affix names (Diablo-style).
13. **Tower info panel**: DPS, total damage, kills, level and XP, targeting, components shown in slot order, heat, and sell value.
14. **Placement UX**: ghost preview with a range ring coloured by height bonus, invalid placement shown red with a reason
    ("blocks path", "too steep"), and a keyboard hotkey per tower in the hotbar.
15. **Path validity**: if mazing is allowed, any placement that blocks all routes is rejected (Gem TD rule) [src].
    Re-route enemies live using a flow field (one BFS per goal). Flyers ignore it.

### P0: enemies and waves
16. **Enemy roster roles**: Goblin (fast, low HP, swarms), Orc (baseline), Skeleton (resists Physical 50%, weak to Holy/Fire),
    Imp (flyer: ignores the path and the maze, arrives every 4th wave [src, Gem TD]), Ogre/Giant (attacks towers in a 2-tile
    reach, slow, knockback-immune), Burrower (untargetable while underground for 3s, surfaces every 5s), Shaman (heals allies 5%
    max HP/s in a 4-tile radius; target priority), Boss.
17. **Wave composition generator**: budget(w) = 40 x 1.12^w points. Enemy costs are Goblin 1, Orc 3, Skeleton 3, Imp 4,
    Burrower 5, Shaman 8, Ogre 15. Every 5th wave is a themed wave, every 10th a boss. Flyers every 4th.
    Seeded RNG per run, so a seed shared between players reproduces the same run.
18. **HP scaling**: hp(w) = base x (1 + 0.15w + 0.004w²). Speed is capped at +30%. Armor flat-reduces Physical only.
19. **Adaptive resistance (our signature)**: track damage share per element over the last 3 waves. Any element above 40% share
    grants all enemies +10% resistance to it per wave, capped at 50%. It decays by 10% per wave once usage drops.
    Must be shown in the HUD and the wave preview ("Orcs adapted: Fire -30%"). *Better than Element TD's static armor*,
    because it pushes the player to diversify, and it is readable.
20. **Elite affixes**: elites roll 1 affix on waves 5-14, 2 on waves 15-29, 3 on wave 30 and later, and 4 on bosses at Ascension 5 and above [src, D4: up to 4].
    Elite chance per spawn = 2% + 0.3% x w. Elites have 3x HP, x1.1 size and a coloured outline, and drop gold x3.
21. **Affix pool adapted to TD** (inspired by D4 [src]):
    - *Shielded*: immune for 2s whenever HP crosses 75/50/25%.
    - *Suppressor*: a 3-tile bubble; projectiles from outside it are blocked; beams and AoE still work.
    - *Vampiric*: heals 25% of tower damage it absorbs into nearby allies.
    - *Splitter*: splits into 2 non-elite copies on death.
    - *Summoner*: spawns 2 goblins every 8s, max 6 alive.
    - *Frenzied*: +40% speed.
    - *Teleporter*: blinks 3 tiles forward along the path every 8s.
    - *Waller*: raises a rock wall that blocks one tower's line of sight for 7s (12s cd).
    - *Fire Enchanted*: death explosion after 1.5s that damages nearby *towers* (heat +20).
    - *Frozen*: on death, freezes towers within 2 tiles for 2s.
    - *Berserker*: below 50% HP, +50% speed.
    - *Life Link*: HP is shared among linked pack mates (draw the link beams).
    - *Reprisal*: a barrier worth 25% max HP once per life.
    - *Veiled*: untargetable for 2s every 6s unless a Reveal modifier is in range.
    - *Gilded*: x5 gold, flees at +20% speed.
    - *Resistant (Phys / Elemental)*: 50% resistance.
    - *Soul Drinker*: +5% damage resistance per nearby death, max 40%, decaying.
22. **Boss design**: 3 phases at 66% and 33% HP. Each phase adds one affix and a telegraphed attack on towers (a red ground decal
    for 1.5s, then the hit). Bosses steal 5 shards. The boss intro shows a name card and a slow-mo 0.6x for 1s.
23. **Aura "priority" enemies (GemCraft Wraith [src])**: the *Hexcaller* reduces all tower damage by 10% each, max 60%. It shows a
    global debuff icon, so players learn to focus it.

### P0: crafting, economy and run structure
24. **Component crafting with ordered slots (Magicraft [src])**: Delivery, then Element, then Modifiers[1-3], then Trigger. Modifiers apply
    to whatever sits to their right, and a Trigger casts a *payload component* on hit, on kill or on expire. Show a live
    "cast preview" diagram with DPS before confirming. *Beat Magicraft*: show computed DPS against the next wave, including adaptive resistances.
25. **Crosspath-style slot cap (BTD6 [src])**: max 3 modifiers; only one "Capstone" modifier per tower, and each Capstone is unique on
    the map (one copy max).
26. **Economy**: start with 200 gold. Kill bounty = enemy cost x 2. Wave clear bonus = 50 + 10w.
    Optional *Interest* relic: 2% of unspent gold, max +50, paid at wave end (adapted from Element TD's 2%/15s [src]).
27. **Draft between waves**: pick 1 of 3 (component unlock / relic / gold). **Reroll** costs 25, then x2 each time. **Scrap** any
    offer for 40 gold (Dome Keeper [src]). **Pity** (Isle of Arrows [src]): guarantee at least one Delivery or Element unlock every 3 drafts
    and one relic every 5.
28. **Run map (Tower Tactics / Slay the Spire)**: 3 acts x 8-10 nodes. Node types: Battle (5 waves), Elite battle (affix-heavy,
    better reward), Forge (graft or overclock at a discount), Shop, Event, Rest (repair shards +5), Boss.
    Each node shows its biome and enemy types on hover. **Route choice** = the player picks the path.
29. **Path extension choice (Rogue Tower [src])**: within a battle on endless and Cataclysm maps, every 5 waves pick 1 of 2
    path extensions. Each is previewed (cliff edges and chasms highlighted, which matters for the physics builds).

### P1: signature systems (where we must beat everyone)
30. **Overclocking**: toggle +50% fire rate. Heat +X per shot, and it dissipates 10/s. At 100 heat the tower *explodes*
    (deals 300% of its DPS-per-second as AoE to *enemies*, damages adjacent towers by 30% HP, and disables the tower for 10s,
    or destroys it in Hardcore). Heat bar on the tower, a red emissive pulse from 70 up, and an audio whine that rises in pitch.
    Readability rule: the player always has 2s of warning.
31. **Tower grafting (Ball x Pit evolutions + Element TD duals [src])**: both towers must be at max level and adjacent. **Named recipes**
    (e.g. Fire Bolt + Frost Nova = "Steam Lance"), each recorded in the codex once discovered. Every other pair produces a
    *generic graft*: union of components, each modifier at 75% strength, keeping the higher delivery. One graft per tower.
    Recipes are listed in the codex as silhouettes ("???") until discovered.
32. **Living towers**: XP = 1 per damage-dealt-unit/100 plus 5 per kill. Levels 1-10 with curve 100 x 1.35^L. Each level
    adds +4% damage, and levels 3, 6 and 9 offer a 1-of-2 perk (Kingdom Rush heroes level within a stage [src]).
    XP is shown as a ring under the tower.
33. **Greed (GemCraft Enrage + Legion TD sends + Nordhold Oracle [src])**: before a wave, sacrifice gold or press "Greed" for
    +25% enemies and an elite guarantee; rewards x1.5 gold and +1 draft option. The stack (max 5) persists for 3 waves.
    Show a Greed meter, and give a "Greedy" achievement tier.
34. **Physics kills (OMD [src])**: knockback is a vector force in physics units. Enemies pushed past a cliff edge or into a chasm
    die instantly ("Environmental Kill", 2x gold). Bosses and Ogres resist knockback 80-100%.
    A black hole pulls with force ∝ 1/d inside radius r, and on collapse flings enemies outward with ragdoll.
35. **Combo meter (OMD3 [src])**: an enemy hit by 3 or more *unique* effects within 2s pays combo gold = 2 x effects. Show a
    "COMBO x4" floater. This rewards diverse components and pushes back against the adaptive resistance.
36. **Global spells (Kingdom Rush / Sir We Have an Orc Problem [src])**: two slots. *Meteor* (AoE, 45s cd) and
    *Reinforcements / Golem* (2 blockers for 20s, 30s cd). More unlock through meta. Calling a wave early reduces their cooldowns.
37. **Ogres attack towers (Dungeon Defenders [src])**: towers have HP. Repairs are free and instant between waves, and in
    combat cost 1 gold/HP over 3s.

### P1: meta-progression and modes
38. **Meta currency "Cinders"**, earned win or lose (≈ waves cleared x 2 + bosses x 25), so even lost runs pay
    (Sir, We Have an Orc Problem / Ball x Pit [src]). It is spent in a **skill tree**: component unlocks, starting gold, extra reroll,
    spell slots, and new starting "Foundry" archetypes (each with a different starting kit).
39. **Ascension / Heat (GemCraft battle traits, Thronefall mutators [src])**: 10 stacking levels, each with a specific rule
    (e.g. A1 +10% enemy HP, A2 elites +1 affix, A3 shards 15, A4 adaptive cap 70%, A5 bosses 4 affixes...). Score multiplier
    per level. Plus free-pick **mutators** (Glass Foundry, Swarm, No Selling, Fog of War) each worth x1.1-x1.5 score.
40. **Endless mode**: after the final boss, waves continue with budget x 1.15^w. Leaderboard (local) by wave reached, and
    seed shown on screen.
41. **Daily seed run**: a fixed seed and mutators, one attempt counted, with a local results history.
42. **Star / medal rating per map (KR [src], BTD6 medals)**: 3 stars at 18 or more of 20 shards, 2 at 6-17, 1 otherwise.
    Separate medals per difficulty, and a "Flawless" medal for losing no shards.
43. **Challenge modes**: *Iron* (one mega-wave, restricted components), *Heroic* (1 shard), *CHIMPS-like Purist* (no selling,
    no greed, no spells).

### P2: juice, presentation and polish
44. **Loot feel (PoE/D4)**: relic and component drops from elites appear as coloured light beams by rarity (white, blue, yellow,
    orange, purple). Each rarity has a distinct drop sound. They are auto-collected at wave end so nothing needs clicking.
45. **Mass-death VFX budget**: instanced death particles (max 2k live), corpse dissolve over 1.5s, and gold-coin fly-to-HUD arcs batched
    one coin per 10 gold.
46. **Tower build animation**: rises from the ground over 0.4s with a dust ring. On upgrade, a ring burst plus a level number pop.
47. **Big-wave announcement**: a full-width banner ("CATACLYSM WAVE IN 30s") with a drum sting, and a final wave that
    spawns from all entrances (They Are Billions [src]).
48. **Noise / aggro stat**: loud towers (cannon, explosions) pull nearby flankers (Imps, Goblins) off-path toward them; silent
    towers (frost, arcane) don't (They Are Billions [src]). This is optional, at the Ascension or mutator level.
49. **Firing arc control (Sir, We Have an Orc Problem [src])**: optionally restrict a tower to a cone (drag handles) for +15%
    damage. This adds a reason to fine-position on 3D terrain.
50. **Photo mode and cinematic camera** for big moments, and a slow-mo replay of the final boss kill.

---

## 3. Adversarial judge: where ours must be strictly better

| Feature | Best-in-class reference | Their weakness | Our bar (must ship) |
|---|---|---|---|
| Spell crafting | Magicraft wand slots | Opaque cast order; you discover DPS by trial | Live cast-order diagram + DPS against the next wave incl. resistances |
| Combine/fuse | Ball x Pit evolutions, Element TD duals | Recipes need a wiki | In-game codex silhouettes, hints after 1 failed graft, generic fallback |
| Targeting | BTD6 | No "sticky"; no visual target line | 7 modes + sticky + hover target line |
| Leak rule | Defense Grid cores | Not in roguelikes | Shard carriers enable comebacks |
| Elites | Diablo IV | Built for an ARPG player, not TD | Each affix interacts with *towers* or *targeting*, not just HP |
| Adaptive waves | (rare in TD) | Not done in any surveyed TD | Visible, capped, decaying; shown in preview |
| Risk/reward | GemCraft Enrage, Nordhold Oracle | Separate menus | One "Greed" button in the wave panel, stacking, with HUD meter |
| RNG fairness | Isle of Arrows (pity) | Still criticised for RNG | Pity + reroll + scrap on every draft |
| Physics | OMD traps | Fixed trap spots | Any knockback on any terrain edge; preview cliff edges |
| Horde scale | Sir Orc Problem, They Are Billions | 2D dots or RTS camera | Instanced 3D with LOD, 5k+ at 60fps target |
| Progress on loss | Sir Orc Problem, Ball x Pit | — | Cinders always paid; a run summary shows what was unlocked |
| UI polish | Kingdom Rush | Tower Tactics was criticised for rough UI | KR-level clarity: icons, tooltips, hotkeys, no dead clicks |

Judge's verdict criteria for each system: (a) readable within 2s by a new player, (b) has a counter-play,
(c) has a codex entry, (d) has a test in /tests, (e) is persisted in saves, and (f) works at 3x speed with 3000 enemies.

---

## 4. Completeness checklist (to not feel like a demo)

**Front end**
- [ ] Title screen with animated 3D backdrop, Continue / New Run / Meta Tree / Codex / Challenges / Settings / Credits / Quit
- [ ] Run setup: Foundry archetype, Ascension level, mutators, seed entry (optional), difficulty (Story / Normal / Hard / Hardcore)
- [ ] Pause menu: resume, settings, restart battle (with confirm), abandon run (with confirm), keybinding reference

**Saving**
- [ ] Autosave at every node/wave boundary to localStorage (versioned schema + migration function), plus mid-wave save on tab close
- [ ] Separate meta save (unlocks, Cinders, codex, achievements, stats) from run save; export/import save as JSON file
- [ ] Corrupt-save recovery (keep last 2 good saves)

**Settings**
- [ ] Master / music / SFX / UI volume; mute when tab hidden
- [ ] Graphics: quality preset, shadows, particle density, render scale, FPS cap, damage numbers on/off, shake 0-100%, hit-stop on/off
- [ ] Accessibility: colorblind palettes (element colours also have icons), UI scale, reduced flashing, 0.5x speed, hold-to-confirm toggles
- [ ] Controls: rebindable hotkeys, edge-pan on/off, camera sensitivity, invert zoom

**Onboarding**
- [ ] Interactive tutorial battle (placement, targeting, crafting, call-early, draft) that is skippable and replayable
- [ ] Contextual first-time tips (first elite, first adaptive resistance, first overheat, first graft)
- [ ] Tooltips on every icon; keyword glossary (hover "Burn" shows the definition)

**Codex / encyclopedia**
- [ ] Enemies (stats revealed after first kill, resistances after 25 kills), affixes, components, relics, graft recipes (silhouettes),
      bosses, mechanics pages; "new" badges

**Progression and goals**
- [ ] Meta skill tree with respec; 30+ achievements (e.g. "Kill 10,000", "Environmental kill x100", "Win with 1 element",
      "Greed x5 boss", "Flawless Act 3", "Discover all grafts")
- [ ] Stars/medals per map and difficulty; Ascension 1-10; endless; daily seed; challenge modes
- [ ] Unlock pacing: something new in each of the first 10 runs

**Run end**
- [ ] Victory/defeat screen: waves, kills, damage by tower (bar chart), damage by element, best tower MVP, gold earned/spent,
      env kills, combos, Cinders gained, unlocks; "Copy seed" and "Retry same seed"
- [ ] Lifetime stats page (total kills per enemy type, runs, win rate per archetype, best endless wave)

**Audio/visual**
- [ ] Music: calm build-phase track crossfading to combat track and a boss track; layered intensity with enemy count
- [ ] Distinct SFX per element and per rarity; audio voice limiting (max 8 same-sound voices)
- [ ] Consistent art direction across biomes; day/night or weather per act

**Technical**
- [ ] Stable 60 fps at 3000 enemies on mid hardware (instancing, spatial hash, pooled projectiles, worker-friendly sim)
- [ ] Deterministic sim with seeded RNG (enables replays, daily runs and tests)
- [ ] Error boundary with "report bug" (copy save and log); loading screen with progress
- [ ] Window resize / fullscreen / focus loss handling; mobile-safe UI scale (optional)
- [ ] Automated tests: wave generator, economy, damage/resistance formulas, save migration, graft recipes

---

## 5. Sources
- Bloons targeting: https://www.bloonswiki.com/Targeting_option , https://bloons.fandom.com/wiki/Strong
- BTD6 upgrades/crosspath: https://www.bloonswiki.com/Upgrade , https://bloonswiki.com/Bloons_TD_6
- Kingdom Rush: https://kingdomrushtd.fandom.com/wiki/Kingdom_Rush , https://kingdomrushtd.fandom.com/wiki/Lives ,
  https://kingdomrushtd.fandom.com/wiki/Iron_Challenge , https://kingdomrushtd.fandom.com/wiki/Heroic_Challenge ,
  https://kingdomrushtd.fandom.com/wiki/Call_Reinforcements , https://www.gamedeveloper.com/design/kingdom-rush---the-wonderful-campaign-level-design ,
  https://www.levelwinner.com/kingdom-rush-5-alliance-beginners-guide/
- Rogue Tower: https://store.steampowered.com/app/1843760/Rogue_Tower , https://www.moddb.com/games/rogue-tower
- Thronefall: https://store.steampowered.com/app/2239150 , https://www.siliconera.com/review-thronefall-is-a-beautifully-simplistic-rts-game/
- They Are Billions: https://they-are-billions.fandom.com/wiki/File:Swarm-1.jpg , https://earlyguides.com/they-are-billions/beginners-guide
- Defense Grid: https://en.wikipedia.org/wiki/Defense_Grid:_The_Awakening , https://www.giantbomb.com/wd/3030-23311
- Orcs Must Die: https://orcsmustdie.fandom.com/wiki/Combo_(OMD3) , https://www.pcgamer.com/orcs-must-die-3-review/ ,
  https://www.destructoid.com/orcs-must-die-deathtrap-all-traps-ranked/
- Dungeon Defenders: https://dungeondefenders.fandom.com/wiki/Upgrade_Defense , https://wiki.dungeondefenders.com/en/guides/beginners_Guide
- GemCraft: https://store.steampowered.com/app/1106530 , https://www.tvtropes.org/pmwiki/pmwiki.php/VideoGame/Gemcraft
- Element TD: https://www.hiveworkshop.com/threads/125024 , https://store.steampowered.com/app/1018830 ,
  https://www.pcgamer.com/uk/element-td-2-is-an-artifact-from-the-golden-age-of-tower-defense
- Gem TD: https://kaweah.freedombox.rocks/kiwix/wikipedia_en_all_maxi_2023-10/Gem_Tower_Defense , https://github.com/nvs/gem/releases
- Legion TD 2: https://legiontd2.wiki.gg/wiki/Worker , https://gameplay.tips/guides/4670-legion-td-2.html
- Mindustry: https://www.speedrun.com/ar-EG/mindustry/guides/tpzof
- Creeper World 4: https://store.steampowered.com/app/848480/Creeper_World_4 , https://knucklecracker.com/blog/?p=1401
- Isle of Arrows: https://store.steampowered.com/app/1946970/_ , https://www.pcgamer.com/pincushion-little-raiders-in-a-tower-defense-from-the-director-of-hitman-go
- Tower Tactics: https://store.steampowered.com/app/1709900 , https://vaporlens.app/app/1709900/tower_tactics_liberation
- Nordhold: https://store.steampowered.com/app/3028310/Nordhold , https://www.pcgamer.com/games/strategy/nordhold-is-out-now-and-one-of-the-years-most-interesting-tower-defense-games , https://www.gamegrin.com/reviews/nordhold-review
- Ball x Pit: https://press-start.com.au/reviews/pc-reviews/2025/10/16/ball-x-pit-review-groin-grabbingly-good/ ,
  https://games.gg/ball-x-pit/guides/ball-x-pit-evolution-combos/ , https://www.engadget.com/gaming/ball-x-pits-deeply-satisfying-grind-keeps-me-coming-back-for-more-171000754.html
- Magicraft: https://rogueliker.com/magicraft-review/ , https://store.steampowered.com/app/2103140 , https://en.wikipedia.org/wiki/Magicraft
- Sir, We Have an Orc Problem: https://www.gamesmarket.global/sir-we-have-an-orc-problem/ , https://rogueliker.com/sir-we-have-an-orc-problem-out-now/
- Dome Keeper: https://en.wikipedia.org/wiki/Dome_Keeper , https://shacknews.com/article/132448/dome-keeper-review
- Riftbreaker: https://progameguides.com/the-riftbreaker/all-enemies-in-the-riftbreaker/
- Diablo IV affixes: https://maxroll.gg/d4/resources/elites-affixes , https://www.wowhead.com/news=337450/major-changes-to-suppressor-and-vampiric-affixes-in-patch-1-3-1-diablo-4
- PoE item filters: https://pathofexile.com/item-filter/about , https://www.pathofexile.com/forum/view-thread/3693141
- Game feel (trauma², hit-stop): https://dev.to/saltmire/godot-4-screen-shake-and-hit-stop-in-one-script-11eh , https://en.wikipedia.org/wiki/Game_feel
- 2025-26 roguelike TD lists: https://www.switchbladegaming.com/strategy-games/best-tower-defense-2026/ , https://choostgames.com/blog/best-tower-defense-roguelite-games/

Not covered in depth (searches returned little usable detail): Kingshunt (third-person hero action TD; heroes drive outcomes),
Riftbreaker resistance tables, Mindustry guardian shield numbers, Wintermaul specifics.
