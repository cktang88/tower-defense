# What a walk through the whole game found

Played in a real browser with mouse and keyboard, from the first click to the end of a siege. Ranked by how much a player
would mind. What was repaired on the way is in the commits, not here.

## Open

From the last three opening battles, played by mouse on their own advice, and from the three new weapons:

1. **"Keep one storm for his ward" is easily missed.** In The Warlord two storms cast at once, before he raises his ward, and too few
   towers lose the battle at 20 lives: one step of his through the gate is the end. The line is there; whoever follows it wins with 20 of 20.
2. **The Spring Plate says how far it throws, not where to.** *Done:* "Throws back and to the west. Small enemies land 9 m back, Tusk Brutes 4 m back."

## Between two runs, after the third loss

Seen as a player with two short runs behind them who has just lost at wave 8, and set beside Slay the Spire, Balatro and Hades.
Slay the Spire adds the score of a lost run to a bar that opens new cards and relics. Balatro shows in its collection what is still to
be opened and how. In Hades a death leads home, where what the run brought is spent at once. In all three the next run is a different one.
Drawn with `/tools/ui/preview.html?s=defeat&save=third`. Biggest gap first; all five are repaired.

1. **The best news was hidden.** A gift (a new Master, a new rune) stood behind a small "Open gift", on a page of statistics, and a new
   Master could be played only by way of the main menu and the Foundry. *Now* the gifts lie open on the first page with what they do, and a new Master is one click from the next run.
2. **Nothing said "further than last time".** Wave 8 looked the same after a best of 7 and after a best of 15. *Now* the wave and the kills stand beside your best.
3. **Nothing near to aim for.** As soon as something was won, the closest goals moved to Details, and nothing said what Essence buys.
   *Now* the two nearest goals with their prizes are always there, and Essence that pays for a Keepsake says so.
4. **"Try again" was the same run again:** the same waves and the same cards. *Now* it is the same battlefield with a new horde and new cards,
   and the line below says where and as whom. A Daily Rite stays the same for everybody.
5. **All battlefields looked alike after any number of runs.** *Now* each shows your record on it: best wave, won, or the highest Danger won at.

## Is everything new explained?

| New | Where one meets it | In the moment, before | Now |
|---|---|---|---|
| Spring Plate, Boulder Cradle, Wrecking Ball | a gift, then the tower bar | T was named only while placing | one line after the first is built; the page says how to turn it and shows it |
| The Two Gates | the battlefield | a sign with a price, no word that they change over | one line before the first wave |
| Danger | battlefield screen | the steps, not what they are for | "Press + for a harder run that pays more"; the word opens its page |
| Meteors break wards | first battles | only there | one line when a ward is up and there is mana for the storm |
| Green fire, steam | two grounds meet | a message without the colour, or that towers cannot see | both are said |
| The chasm | the first fall | nothing | one line |
| Companies | wave 9, once they are switched on | nothing | one line, only while they are on |
| New rune rules | cards | the card's own text | one line and a page, only while `RUNES2` is on |

The lines are in `src/game/firsts.ts`: once in a lifetime, one a wave at most, never pausing. Those marked `late` reach old hands too, who until now
were told nothing. The Field Guide has eleven moving drawings (`src/ui/book-drawings.ts`), which stand still when less motion is asked for.

Two agents who knew nothing of the game put ten situations to the search in their own words. For the first, the preview page never loaded the
search's word list (a fault of the tool, repaired), so its clicks do not count; its complaints about the texts led to most rewrites. For the second the right page came first in 9 of 10, and the tenth took
one click: a shaman whom that save had not met yet is a riddle. Five pages answered in full and four in part; those four were rewritten afterwards and not tried again.

## The first hour of a new player

From an empty save to the end of the first siege. Minutes come from `tools/balance/hour.mts` (a sloppy beginner, 20 s for a break); an agent who knew
nothing of the game then played it in the browser from pictures alone. **Bold**: more than two new things at once.

| Minute | Moment | New, before | New, now |
|---|---|---|---|
| 1 | First Light | Gatling, goblins; upgrades in its third wave | the same |
| 3 | Black Wings | Lightning, the Forge, imps | the same |
| 7 | The Last Shelf | Siege Orb, barricade | the same |
| 11 | The Old Mine | **Tesla Coil, frost, two towers that work together**; then five minutes without a new tool | the same; winning it now keeps the Tesla Coil |
| 16 | the prize | the siege, while the orange button said "Next: Goblin Tide" | Goblin Tide: runes. Its prize is the siege, and its one orange button begins it |
| 21 | siege, waves 1 to 3 | **shaman, Specialise, Tesla Coil, reward cards, Smelter, a second road** | shaman, Specialise, reward cards with the second road |
| 27 | waves 4 to 7 | **runes, Harpoon Gun, Keystones, Freeze, the Warlord, three roads to choose from** | Harpoon Gun, then the Warlord; then the three roads |
| 34 | waves 8 to 14 | **slots 1 to 8, Militia, Meteor Storm, bonus effects, Tempest, Collapse: one every wave** | Freeze (9), three slots (11), Meteor Storm (13) |
| 38 | the end | **four gifts, two Goals, the Foundry, battlefields, Greed, Crossroads** | one proposal, and the Foundry |

The three worst moments for that player, and what was done. Nothing was explained more; everything was cut, merged or put off:

1. *Two new things on top of each other in the first breaks.* One card a break, none in a break with a new road, and it waits while a tower or the Forge is open.
2. *Something new in every wave from 8 to 13:* "I stopped reading and stopped building", with 5,700 gold unspent. A first siege now has a card every second
   wave at most (`SIEGE` in `src/game/stages.ts`). Smelter, Keystones, bonus effects, two spells and the rest come in the second one (`SECOND`) or from the battles
   on the road. A tower takes one rune, then three; all slots once everything is open or the last battle is won.
3. *The wave panel grew off the screen.* One who still learns sees the four toughest kinds, one warning and no Report.

After a first lost siege the screen proposes one thing: the next battle on the road, with the tool it gives for the next siege. Gifts won meanwhile are kept
for later, Goals and Danger too. The Foundry shows only what can be had, what is for sale first.

The horde is unchanged. The careless beginner of `FRESH=1 bot.mts <seed> novice` reached wave 10.8 on average before and 12.0 after (seeds 1 to 6).

### Played again in the new order

A second agent who knew nothing played it from pictures (23 December, 365 commands): all five battles won at the first try, Goblin Tide with 16 of 20 lives and called
the best battle, then the siege, lost in wave 12.

- **Runes were understood.** "You keep the rune" was read as "for good, in every tower, paying gold each time", which is right. In the siege too.
- **The one proposal after the lost siege works:** "a good screen". But 54 Essence had no button; the way to the Foundry was found by chance. *Now:* Spend Essence, on the
  shelf where something can be bought.
- **The siege took lives and never said where.** Only the end screen named the road. *Now:* the wave panel says "Wave 9 cost you 20 lives, mostly on the South road."
- **The Hollow Road's two relics came without their names,** one of them Bloodmoon Pact, which makes the horde 25% tougher. *Now:* both are named, and that one is never given.
- **"You get Tesla Coil", and the next battle had none.** *Now:* the card adds "It waits for you in the Long Siege" when that is so.
- The damage report opened by itself in wave 3 and was switched off with its own box. That stays: it opens after every wave of a siege, for everybody.
- **The third path was cut off** in a low window between waves. *Now:* all three show down to 615 pixels.
- **The ground did not show where one may build.** *Now:* with a tower or smelter in hand, a quiet hatch lies on everything it cannot stand on, 25 m round the pointer
  (`src/render/environment/nobuild.ts`, picture `docs/screenshots/no-build-hatch.webp`). Not on the live-computed ground, which already reads 16 pictures.
- **Begin wave moved while a tower was in hand.** *Now:* the same spot, whatever is in hand or looked at.
- **The first road offered mana and Keystones** before either had been seen. *Now:* from the second siege on.

A tower in the hand now slides to the nearest good place within 3 m (`Game.spotNear`): two in five of the places that said "On road" or "Too steep" have one.

## Hours two to five: sieges 2 to 7 on one save

`tools/balance/career.mts` plays sieges one after another on the same save and opens, buys and chooses between them as a player would. Three careers of six or seven sieges, played by bots
that grow from careless to competent; end screens, wave report and the start of a siege looked at in pictures. No person has played these hours yet.

| Siege | New | What the end screen gave to aim for, before | A reason to build differently? |
|---|---|---|---|
| 1 (lost, wave 7 to 10) | the Pyrewright, two runes won | the next battle on the road | |
| 2 (lost, 9 to 11) | a new Master to play, a rune after wave 3 | combinations, 25 waves | yes: the Pyrewright has no frost |
| 3 (lost, 9 to 12) | Sky Anchor and the Tinkerer won, back to the Engineer | 12,000 gold, 5 Keystones, 1,000 champions: a tale each | **no** |
| 4 (lost, 8 to 16) | the Tinkerer, no Siege Orb | 50 waves, 9 waves without a loss: a title, a tale | the Master, nothing else |
| 5 (won twice, lost in 21) | 11 or 12 goals at once, 7 or 8 of them looks and tales | three bars, most of them full already | **no** |
| 6, 7 (two won, two lost) | Danger 1, five to nine goals | bars that were full already | Danger asks for more, not for other |

**The dullest stretch is siege 3 to 5.** Goals, Foundry and Danger did not pull in different directions, they were one list that ticked itself: waves, gold, kills, champions,
Keystones and damage rise whatever one builds. The goals that do ask for another way (Prisms, frost, three effects at once) pay the Lenswright, the Rimewarden and three Keystones, and were never named,
because the end screen showed what was nearest and they stood at nothing. The Rimewarden came once in three careers, by luck; the Lenswright never.

- *Now* one such goal is proposed at a time, with how to do it and what it brings: "Try another way" on the end screen, one line as the siege begins, a bar in the wave report. "Something else"
  shows the next (`src/game/aims.ts`). A bot that built what was proposed won the Lenswright in siege 3 and the Rimewarden in siege 4. It also plays better than the one in
  the table, so this shows that the way is open, not how much faster it is.
- *A full bar as an aim:* a goal rises one level a run, so what was passed twice stood there at 100% with nothing left to do. *Now* it is not shown among the aims.
- *Danger could stay shut after a win,* waiting behind Masters and runes among the gifts, one or two a siege. *Now* the first win opens it.
- *Mind the Gap was out of reach:* 0 to 56 falls up to wave 14 against 500 for the first level and 1,500 for the Voidwright. *Now* 120, 400, 1,000, 3,000, 8,000.

**Open.** The first win still brings 11 or 12 goals in one evening; the tools among them are handed out two a siege, up to ten waiting. The Foundry's starting runes are there in every run from
the first wave, which makes runs start alike and a little stronger each time; the satchels on trial answer that. Throwing enemies into the chasm on purpose hardly works before wave 14.

## A whole siege on High, played with the mouse by a returning player (two runs, The Quarry)

Defeat in wave 14 (9,154 killed), then in wave 16 (15,214 killed). Enemies in waves 11 to 16: 1,426, 2,323, 737, 1,786, 2,276, 3,217, with Menace up to 3.

- Fixed: a spell's click could land on "Call next wave"; the monster's portrait had black behind it; a path's numbers stayed on the bars and were shown for the
  next tower; Menace, which rises by itself after flawless waves, was named only behind the wave panel's arrow.
- Lives go to very few bodies: three ogres took the last 18 lives while 3,000 imps took none. What killed the run was missing single-target damage.
- A warded champion lived for 90 s in wave 15 beside nine towers, its ward growing back as fast as it was worn down. *Now* it grows back to 25% of its health only after
  4 s without any hit, burning and poison included, and twice in its life. It lies over the health bar as a blue layer; the first one that stands for 15 s under fire says why.
  **Balance numbers:** strength measured before the commit "A champion's ward is no stalemate" (23 December 2026) still has the ward that came back every 4 to 6 s.
  `quick.mts` with only the old rule put back: horde 634.3, boss 1326.9; with the new one 633.6 and 1349.2, no difference it could see.
- The wave panel says what a dear enemy costs ("costs 4 to 8 lives"), and the first ogre on the last fifth of its road gets a title like the Warlord's, once a wave.

## A siege on High without a Bolt Gatling (one run, The Quarry, build 2395477)

Defeat in wave 17 of 21. The two sieges with Gatlings ended in waves 14 and 16: three single runs with different cards, so this shows it is possible, not that it is stronger.
Nine towers at the end: three Siege Orbs, four Tesla Coils, two Harpoons, one Smelter. No Prism Lens was tried.

- Nearly every life went to flyers. The Siege Orb cannot hit them, and in waves 1 to 8 the Teslas stood where the flyers do not pass: 80 lives lost, 30 of them in wave 8,
  where a new Tesla in the west never had a target because the rest came from the east.
- With a Harpoon and a Tesla on the east side as well, 625 imps (wave 10) and five Juggernauts with 64 ogres (wave 16) cost nothing.
- The end was one wave: 1,777 wraiths in wave 17. Fourteen got through and took 28 lives.
- Fixed: that no tower reaches one side's flyers stood only behind the wave panel's arrow. It is said in the open part now, and lives lost to flyers are named as such.
- Three pictures taken in battle (waves 15 and 17, all nine towers standing): no grey dust over the road or the enemies. The frost Orb leaves one small pale puff.

## Flyers, from the sim (23 December 2026)

Plans of 150 seeds on every map, a returning player, no Danger or Greed. Flyers, median (9 in 10 plans have at most), all sides together:

| Wave | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Three Roads | 5 (6) | 10 (11) | 24 (27) | 9 (10) | 1 (3) | 5 (47) | 35 (36) | 66 (79) |
| Crossing, Coil | 5 (6) | 10 (12) | 37 (39) | 9 (10) | 1 (3) | 2 (79) | 35 (36) | 62 (67) |
| the other five | 5 (6) | 10 (12) | 1 (2) | 9 (10) | 1 to 2 (3) | 1 (3) | 35 (36) | 62 to 66 (67 to 79) |

- Lives lost to flyers with two to five towers placed for the road alone (72 battles a wave, no spells, no shopping): over 15 in wave 7 in every battle with Siege Orbs only and in 13 of 48
  with mixed weapons; in wave 8 in all 24 and in 24 of 48. In waves 3 and 6 only on the Three Roads, the Crossing and the Coil, nearly always with Orbs only.
- The same gold with the newest tower placed for the flyers: mixed weapons never lose more than 15 in waves 3, 6 and 7. So the counts stay, and the panel now names a swarm of 15 or more
  that no tower meets one wave earlier ("Wave 7 brings about 35 flyers from the west and the east"). Before, nothing was said ahead of the wave itself.
- Not solved by that: wave 8 still costs more than 15 in 20 of 48 battles with mixed weapons, and Orbs only need two new towers by wave 7.
- A late wave with one theme on every road (Rime Host, Black Wings) puts 3,200 to 3,600 of about 4,500 lives in the air in wave 17; any other wave 17 puts 130 to 230 there.

## A siege on High with two Focus Lenses, no Bolt Gatling (The Quarry, one run)

Defeat in wave 10. The Lens is a reward card; for this test it was given at the start. One Siege Orb, two Lenses, one Tesla, one Harpoon, everything but Orb and Harpoon with Lightning.

- Until wave 9 the best run so far: 9 lives lost to flyers in waves 1 and 2, none after the second Lens stood (it covers one side each), where the run before had lost 80 by wave 8.
- Wave 10 was a host of 253 Rime Wraiths from both sides. 38 got through and took all 75 lives. The panel had said "At least 2 of your 5 towers can hit them", which sounds like enough, and nothing said that
  Lightning hurts wraiths less. Replayed in the sim without spells: 333 lives lost with Lightning, 146 with Arcane on the same towers. About one wave 10 in five is such a flock (87 of 400 plans).
  *Now* the panel says it one wave earlier: "Wave 10 comes through the air: about 251 Rime Wraiths. Frost, Poison and Lightning hurt them less." The count is unchanged; the fight is still hard.
- The new light: the crowd burnt out to white by its sun edge (fixed by 9734f53, seen right afterwards). Road and enemies read well before a battle.
- Open: scorch marks. With one fire Siege Orb the whole land between the towers is black by the end of a wave and the road can no longer be seen, only its pale kerb (waves 7 and 8, Barrows and snow).
- Open: Rime Wraiths, pale blue, are hard to see against snow. Imps and burning wraiths are easy.
- No grey dust over the road. In wave 8 a few round white puffs and one bright "Steam" cloud covered an ogre and part of a tower for a moment (Siege Orb and Harpoon fire on wet or frozen foes).

### Changed after that: half on foot, and one side in waves 7 and 8

- At most half of what a wave can cost in lives comes through the air (`AIR` in `src/sim/waves.ts`, tested on every kind of map, 40 seeds, 21 waves). The rest of the flock walks with the same lives and health:
  a wraith becomes two legionaries, an imp a goblin. The Rime Host of wave 17 above: 1,120 wraiths instead of 1,773, and 1,306 more legionaries.
- In waves 7 and 8 all flyers come from one side, the same in both; the counts are unchanged. Battles (of 24 for each set) that lose more than 15 lives to flyers:

| | Orb + Gatling + Tesla | Orb + Tesla + Harpoon | Orbs only |
| --- | --- | --- | --- |
| Wave 7, towers for the road alone | 8, now 4 | 5, now 4 | 24, now 24 |
| Wave 7, newest tower for the flyers | 0, now 0 | 0, now 1 | 16, now 1 |
| Wave 8, towers for the road alone | 11, now 4 | 13, now 6 | 24, now 24 |
| Wave 8, newest tower for the flyers | 8, now 3 | 12, now 6 | 24, now 21 |

  Two sides instead of one were no better than all sides. `quick.mts`: 630.1 and 1354.2, before and after.

## Paused

Fracture on the Sky Anchor adds 3% at most (ten fights each, before and after the map fixes of 38bce73); the test had passed on two lucky fights. It needs stronger pieces, then comes off the list in `tests/rune-gains.test.ts`.

Balance work stopped on 23 December 2026, at the user's wish: the game is in a good place. No rule or number is waiting to go in, and nothing starts again until they ask.

**Two pairs of paths that should become good together** (found 23 December 2026; their cards tell the truth meanwhile)
- Crawlers and Minefield on a Mine Layer: up to 40 crawlers wait at the tower, hit at most twice as hard for the way they ran (five times without Minefield), and go off once, not twice. So the last path takes back much of the first.
- Starfall and Extinction Event on a Sky Anchor: the row of meteors never looks at Extinction, which did nothing (164 damage a second with it and without). It is not offered beside Starfall now. To bring it back, the whole row has to fall on the same stretch, each time stronger.

**What is known**

- Before the harder horde went live, the planning players won 24 of 48 games (50%). Since then 9 of 24 (38%), and of the other 24 games 15 finished before the batch was stopped (run 51241950868): 5 won (33%, margin 15 to 58%).
  The same 15 games gave 11 wins before. The aim was 45 to 62%. These games are older than "half on foot" (above) and than the earlier warnings about flyers, so today's game is probably somewhat easier than that; nobody has measured it.
- In those 15 games flyers took 80% of all lives lost (733 of 905), against 14% and 18% in the two sets before. Eight of the ten losses were mainly to flyers, in waves 10 to 20. A likely cause is that the Siege Orb no longer hits flyers; that is not proven.
  The user wants that rule, so it stays. Act III (health x1.7) is not the cause and stays.
- The wall is the first big flock. Flying health of a wave against the most in any wave before it, 16 sieges, two on every map, today's rules: a wave from 9 to 13 brings 5.5 to 8.5 times as much in 7 of them
  (wave 9 seed 19 on Descent, 86,000 health after 10,000; wave 11 seed 5 on Two Gates; wave 13 seed 53 on The Braid). The half that walks does not stop such a jump.

**Next steps, in this order**

1. Let the planning player read the panel's warning two waves ahead and buy for it. Written, type-checked, not yet seen to work in a game. Results after that compare only loosely with older batches.
2. The 24 games again on the then current main, and 8 of the same seeds with `ORBAIR=1` (the Orb hits flyers, for balance runs only) to learn whether the Orb rule is the cause.
3. Only if fewer than 45% are won, one at a time: a ceiling on how fast flying health may grow from the last flyer wave (not written), then the scouts (`PUSH.scouts` in `src/sim/waves.ts`, built, off).
4. The new tower paths (`PATHS2`, off) get their own batch after that, both sides on the same main.

**How to start again**

- The unfinished code is a patch in the session's scratch folder, which may be cleared: `/tmp/claude-0/s/688079601854/scratchpad/balance-paused/flyer-warning-and-orbair.patch`. Apply it with `git apply`.
  Without it: read `airSoon()` of `src/ui/wave.ts` in `tools/balance/synergy.mts`, add those flyers to `arena()`, and make `GROUND_ONLY` in `src/sim/air.ts` empty when `ORBAIR=1`.
- The 24 games are listed in `tools/balance/job.json` of commit fd4d71d. Pushing that file starts a batch on GitHub; only one can wait, a newer push replaces it.
- `node --import tsx tools/balance/quick.mts` tells in under a minute whether a change makes the game harder or easier. It does not tell how many sieges are won. Older batches: `docs/design/balance-runs.md`.

**The satchel start (`SATCHEL`, off) and each rune once in a tower (`ONCE`, off)**

- Run 51240360643, 24 games each, same plans, seeds and maps: 6 won with today's six starting runes, 5 with satchels. No difference that so few games could show.
- Towers that carry the rune, today and with satchels: Volley 88 and 61%, Conductor 76 and 21%, Hasten 61 and 33%; two of the three on one tower 82 and 34%. The aim, no rune on more than half of the towers, is missed by Volley only.
- Different runes held after wave 5: 8.3 and 9.3, after wave 10: 9.0 and 10.4, after wave 20: 11.3 and 12.4.
- The price is a harder start. Lives lost in waves 1 to 5: median 0 and 8, mean 2.8 and 11.5.
- Agreed before the stop, not begun: (1) gentler waves 1 to 5 with satchels: first runes that always give the starting weapon one that suits it and one that reaches a crowd, or a little more gold;
  tune it with short runs of waves 1 to 9, and let no text say which rune fits which weapon. (2) Volley loses 50% a shot instead of 40%, on its own, checked with `quick.mts`; card and Field Guide follow.
  (3) Then 24 games with both against today, and satchels go live only if no fewer are won and the start is gentle.
- `ONCE` was never measured: its batch (run 51261835885) was cancelled after a few games. It is still what `tools/balance/job.json` holds; the games of (3) are listed in that file at commit 7bcd2a8. Design: `docs/design/satchels.md`.

**The Wrecking Ball and the Spring Plate (nothing changed: ball 48, plate 170 with a throw every 7 s)**

- Whole waves, health taken a second per 1,000 gold, every weapon on the best of a few places tried for it, one seed. Late: waves 12 and 18, level 9 beside five towers without paths. Early: waves 5 and 8, level 3, two runes, alone.

  | | Late | Early |
  |---|---|---|
  | Sky Anchor | 5,183 | not measured |
  | Siege Orb | 3,662 | 1,118 |
  | Gatling | 3,542 | 1,251 |
  | Pulse Obelisk | 3,511 | 221 |
  | Mine Layer | 2,297 | 934 |
  | Tesla Coil | 1,183 | 612 |
  | Boulder Cradle (215, live since 30d4a16) | 2,830 | 918 |
  | Spring Plate | 923 | 133 |
  | Wrecking Ball | 585 | 338 |

- The Boulder at 190 made 2,671 there. 215 was chosen from a table that put it in a gun's place, where it looked weaker than it is.
- Same spot, level 5, three runes, against a Siege Orb there (narrow places / open road, wave 12): ball at 48 0.89 / 0.16, at 75 0.96 / 0.36, at 110 1.06 / 0.48, at 170 1.19 / 0.95.
  So the ball does its job in a narrow place already, and past about 100 it loses that role. At 75 the test's bound for open road (0.65, marching crowd) is just missed: 0.69.
- Plate, same comparison: today 0.58 / 0.48; 250 with a throw every 5 s 0.97 / 1.02; 420 with a throw every 5 s 1.26 / 1.68. It is no weapon for special places: it hardly ever has an edge to throw over.
  Building places from which it can: 7 of 233 on The Three Roads, 21 of 163 on The Ring, none on The Crossing and The Braid.
- More damage also reaches one big enemy: at 220 the ball did up to 1.26 of a Focus Lens. A share for Juggernauts and Warlords (`stout`) kept that as it is today.

Next steps: (1) ball 75 with `stout` 0.64, or leave it; (2) give the plate more edges before more damage, then try about 250 with a throw every 5 s; (3) run `quick.mts` and several bot seeds, which neither has had at these numbers;
(4) the whole-wave table of the new paths (they are on by default since 8670374) again with two seeds. The last one, on e90d9f4, had Cataclysm Engine far out of line; it is older than the retune.

The tables come from `tools/balance/crowds.mts`; its first lines say how to call it: `SITES=4` tries places, `EARLY=1` plays the early waves, `SET=0` one set, `DMG=spring:250:0.2` another damage and rate. Falls count as damage.
`stout` is not on main: in `blow()` of `src/sim/wrecker.ts` the hit times 0.64 when it strikes a Juggernaut or Warlord, and the same for the slam and the fall in `src/sim/spring.ts` (0.3 was tried with 420).
With a stronger ball or plate the crowd of dummies in `tests/jobs.test.ts` misleads, as they all die at one blow: compare in a real wave (wave 5, same places, `play()` of `tools/balance/lens.mts`).

## Mind the Gap at 120: where the check stopped (23 December 2026)
All balance work was paused by the user at 06:05 UTC. Nothing was decided, and no goal number or rule was changed. One siege each, Danger 0:

| Plan | Battlefield | Got to wave | Falls | Thrown by |
|---|---|---|---|---|
| Throwers at a bridge | The Quarry | 21 | 12,488 | nearly all gravity Siege Orbs |
| Throwers at a bridge | The Three Roads | 18 | 6,208 | nearly all gravity Siege Orbs |
| Throwers at a bridge | The Crossing | 13 | 133 | gravity Siege Orbs |
| Throwers at a bridge | The Braid | 15 | 26 | gravity Siege Orbs |
| Focus Lenses, no throwers meant | The Braid | 18 | 97 | fire Siege Orbs |
| Livewire, no throwers meant | The Three Roads | 17 | 0 | |

- So far three of four thrower sieges pass 120. Neither of the other two does in one siege, but 97 comes close, and the goal counts over all runs.
- The bot was given gravity and the Spring Plate from the start, so the thrower rows are kinder than a real siege.
- Two more sieges without throwers (hunters, on The Quarry and The Crossing) were stopped unfinished.
- Open: whether falls from a plain blast should count. The marks stay at 120, 400, 1,000, 3,000 and 8,000.
- The proposal for the first five Danger steps (`docs/design/danger.md`) is written, not built and not measured. It waits too.

## The white column: mostly my own pictures (23 December 2026)
Seen twice in a staged late battle: a white column that bleached a tower and part of the road. It can be repeated with `tools/play/white-column.js`
(seed 3, The Quarry, wave 16, 14 towers at level 10 with their own three paths; what is where stands in the file). The horde reaches the road at about second 44.
"White" below is the share of the middle of the picture, without the panels, where every colour is above 215 of 255.

| How the pictures were taken | White |
|---|---|
| A second of battle skipped before each picture, 12 in a row from second 45 | 2 to 35%, most at 46, 47 and 52 |
| The game drawing frame after frame, 10 pictures in a row in the same battle | 0 to 4.4% |

- So the big white is mainly made by skipping (`app.advance()`, then a picture). The first two pictures of it were taken after skipping as well. A player who sees every frame gets a small bright spot where frost kegs burst.
- Not settled: a slow machine that drops frames may come closer to the first row. Only one stretch was compared.
- With the game slowed to 0.0001 the picture whitens by itself, 3% to 27% in 13 frames, and the additive sparks (`fx-add`) fill all 16,000 places. Something adds light per drawn frame and not per second. Which effect it is was not found.
- Ruled out: 40 frost explosions of Powder Kegs at one spot, on both drawing paths, leave the picture clear (0.1 and 1.7%).
- The Meteors on snow (orange-white for about 0.7 s, wave 8) were photographed in a similar way: look at them in a running game before changing anything.
- **Settled.** The trails of shots, sparks of homing and ricochet, lens bolts and rising sigils were let off per drawn frame; they go by the second now (`tests/persecond.test.ts`, `tools/perf/persecond.mts`). In the staged battle, slowed to a standstill, the sparks stay at 225 and the picture at 0.1% above 0.9 for 40 frames.
- The Meteors on snow were real: 25% of the picture above 0.9 in a running game. Large bright places are now held back and keep their colour (`GLARE` in `src/render/post/stack.ts`); lamps, gates and small fires keep their whole glow. `tests/glare.test.ts` holds it.
