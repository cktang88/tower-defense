# Balance runs

Whole games played by the planning player (`tools/balance/synergy.mts`): it picks fitting parts on purpose, tries its next steps on a copy of the siege, and has no permanent upgrades. Newest first. Ranges are 95% (Wilson). Per map and per plan there are only eight games or fewer, so read those rows as hints.

**Target:** this player wins 50 to 60% over all maps, and between 35 and 75% on each. Nine of ten games survive act I, and most losses come in waves 12 to 21. The median win has 25 to 45 lives left. No wave in acts II and III is free. Boss fights last 25 to 45 s in mid-game and 60 to 90 s in wave 21.

## 19 games on commit 2925c3e: "strong", with RUNES2 of 1eeb130

GitHub run 51201144921, stopped after 25 of 48 games. Six of them crashed on Halo (repaired in d940714) and are not counted; Halo is one of the best runes, so the others are probably a little weaker than usual. Like "plus", but companies at size 1.25, health ×1 / 1.35 / 1.7, bosses ×1 / 1.9 / 2.1.

**Won: 11 of 19, 58% (36-77).** Plague 3 of 7, shatter 4 of 6, rift 3 of 4, livewire 1 of 2; focus and hunters had not been played. The median win had 70 lives left, from 22 to 100.

| lost in wave | 8 | 15 | 17 | 18 | 21 |
|--|--|--|--|--|--|
| games | 1 | 2 | 2 | 1 | 2 |

What the logs of "plus" and of the first 15 "strong" games say together:

- **A Heart of 70 lives** would have left 19 of 38 games won instead of 23, with 50 lives at the median. This is arithmetic, not play.
- **Most lost games were worn down first:** two waves before the end only 3 of 15 still had 80 lives or more. But 13 of the 15 had at least one wave that took 30 lives or more.
- **The Warlord of wave 7** got through in 9 of 38 games, usually with about a third of his health left, and in 7 of those he alone took the lives.

## 23 games on commit 229e527: "plus", with the first RUNES2

GitHub run 51194616084, stopped after 23 of 48 games because the new runes changed once more (1eeb130). Like "companies", but companies 15% bigger, health ×1 / 1.2 / 1.45, and a pack of fast burrowers in waves 3 to 6. The four relics that do something were on. The Siege Orb, the Spring Plate and the Boulder Cradle were new as well, so the difference to "companies" is not the horde's alone.

**Won: 15 of 23, 65% (45-81).** Plague 6 of 8, shatter 5 of 8, rift 3 of 5, livewire 1 of 2; focus and hunters had not been played. The median win had 58 lives left.

| lost in wave | 11 | 17 | 18 | 20 | 21 |
|--|--|--|--|--|--|
| games | 1 | 1 | 1 | 1 | 4 |

- **Ogres and burrowers take the lives**, in wave 18 (12 on average) and wave 21 (15).
- **Boss fights, median:** 21 s in wave 7, 14 s in wave 14, 42 s in wave 21. The last two are too short.

## 28 games on commit 25f0dc8: "companies", with the old runes

GitHub run 51184203471, stopped after 28 of 48 games because the new runes (`RUNES2`) were ready and go live with the harder horde. Four companies a wave on each road from wave 8, health ×1 / 1.1 / 1.25 by act, bosses ×1 / 1.15 / 1.5, walkers 5% and 12% faster in acts II and III.

**Won: 23 of 28, 82% (64-92).** Plague 6 of 8, shatter 7 of 8, rift 5 of 6, livewire 4 of 5, focus 1 of 1; hunters had not been played. The median win had 70 lives left.

- **The wall is gone.** The five losses came in waves 15, 19, 20, 20 and 21.
- **The last two maps look hardest:** The Descent and The Braid were won in 1 of 3 games each, all others together in 21 of 22. Three games a map are only a hint.
- **Free waves:** 3 to 6 and 9 cost less than half a life on average.

## 20 games on commit 6769922: harder2, too hard

GitHub run 51173543274, stopped after 20 of 48 games. Two companies a wave on each road from wave 9 at size 1.4, health ×1 / 1.7 / 2.5 by act, bosses ×1.2 / 1.3 / 1.6, walkers 5% and 12% faster in acts II and III.

**Won: 2 of 20, 10% (3-30).** Plague 2 of 7, shatter 0 of 7, rift 0 of 5, livewire 0 of 1; focus and hunters had not been played. The wins had 18 and 35 lives left.

| lost in wave | 12 | 14 | 15 | 16 | 17 | 19 | 20 | 21 |
|--|--|--|--|--|--|--|--|--|
| games | 1 | 1 | 6 | 1 | 4 | 1 | 2 | 2 |

- **Waves 15 to 17 are a wall**, and ogres are most of it. Act III's extra health and the ogres of the companies start together.
- **Bosses still fall too fast.** The median fight was 20 s in wave 7, 19 s in wave 14 and 40 s in wave 21 (8 bosses).

## 128 games on commit 48cd6b7: today's game, and the four rune changes

GitHub run 51148376980. Eight plans, eight seeds, each game once as it was ("before") and once with `SECOND`, `SLOTS`, `VOLLEY` and `LONGSHOT` ("after").

**The table has a gap.** 115 games are in. The other 13 were cut off at 35 minutes or were still playing on 22 December. The cut-off games are mostly long ones.

| | before | after |
|---|---|---|
| **all** | **49 of 58, 84% (73-92)** | **47 of 57, 82% (71-90)** |
| without The Coil | 48 of 50, 96% | 47 of 49, 96% |
| chainreaction | 8 of 8 | 5 of 6 |
| hunters | 7 of 8 | 7 of 8 |
| lenses | 2 of 4 | 4 of 5 |
| livewire | 5 of 7 | 5 of 7 |
| plague | 6 of 7 | 7 of 8 |
| rift | 7 of 8 | 7 of 8 |
| shatter | 7 of 8 | 6 of 8 |
| wildfire | 7 of 8 | 6 of 7 |
| Three Roads | 7 of 7 | 8 of 8 |
| Serpent | 7 of 7 | 7 of 7 |
| Funnel | 7 of 7 | 6 of 6 |
| Crossing | 7 of 7 | 6 of 6 |
| The Coil | 1 of 8 | 0 of 8 |
| The Ring | 8 of 8 | 7 of 8 |
| The Descent | 6 of 8 | 7 of 8 |
| The Braid | 6 of 6 | 6 of 6 |

What it says:

- **The game is too easy.** Off The Coil it is nearly always won, with 70 lives left at the median.
- **The four rune changes show no difference.** Of 53 pairs, 42 were won both ways, 8 lost both ways, 2 won only before and 1 only after. With this many wins a difference could hardly show, so this does not prove that they do nothing.
- **The Coil was the player's fault.** It built 40 m from the flight line of one road, so flyers passed out of reach. Since 689668f it avoids such ground. The Coil's row above says nothing about the map.
- **Quiet waves:** 5, 6, 11, 19 and 20 cost less than one life on average before the change.
- **Bosses fall about 70% of the way along the road.** The boss of wave 7 got through in 4 of 58 games before and 1 of 57 after. No boss of wave 21 did. Lengths of the fights were not recorded yet.

Average lives lost per wave ("before", all maps):

| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 |
|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|
| 1.4 | 1.1 | 3.4 | 0.4 | 0 | 0 | 6.2 | 2.4 | 3.7 | 1.6 | 0.3 | 0.7 | 1.0 | 4.5 | 1.6 | 3.3 | 2.0 | 0.9 | 0 | 0.3 | 2.5 |

Limits of this batch:

- Each map was played on one seed only, so a map's row is also that seed's row.
- The player chose rune cards from fixed lists. Which runes it used says nothing about the variety of runes.

## 48 games on commit 3b5e337: the harder horde with the finished runes

GitHub run 51207221336. Six plans, eight seeds, the plans and maps mixed.

| | won |
|---|---|
| **all** | **24 of 48, 50% (36-64)** |
| hunters | 7 of 8 |
| rift | 5 of 8 |
| shatter | 4 of 8 |
| livewire | 3 of 8 |
| plague | 3 of 8 |
| focus | 2 of 8 |
| Three Roads, Two Gates, Quarry, Crossing | 2 of 6, 4 of 6, 2 of 6, 4 of 6 |
| Coil, Ring, Descent, Braid | 2 of 6, 2 of 6, 4 of 6, 4 of 6 |

- Two games were lost before wave 8, eight in waves 14 to 18, fourteen in waves 20 and 21. The winners kept 50 lives at the median, of 70.
- The Warlord fight lasts 19 s in wave 7 and 56 s in wave 21 at the median.
- Focus buys Focus Lenses, which did about 17% of its damage. Hunters' damage comes from Bolts (44%), Siege Orbs (34%) and Harpoon Guns (18%).

Average lives lost per wave:

| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 |
|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|--|
| 0.1 | 0.8 | 0.8 | 0.1 | 0.3 | 0.6 | 4.7 | 0.6 | 1.8 | 0.7 | 0.8 | 2.0 | 2.0 | 3.4 | 7.5 | 6.2 | 3.8 | 5.4 | 3.2 | 5.7 | 15.7 |

These games had wave 14's boss at 1.9 times his old health. It went live at 2.4, together with a Meteor Storm that takes at least a tenth of any boss's health; the batch after this one checks both.

## 24 games on the live game: bba8d17 and again on 810ce46

GitHub runs 51225909829 and 51231032538: 24 of the 48 games above, played twice. **9 of 24 won, 38% (21-57).** Before the switch the same 24 games won 10.

- **The second run is no new evidence.** Every game came out the same to the last life. The corrected damage number of the Forge does not reach these players: they try towers out on a marching horde (`arena()` in `synergy.mts`). Kiln and Ricochet changed nothing in these games.
- Wave 14's boss, at 2.4 times his old health, never got through in 23 meetings. Waves 15 and 20 cost the most lives, 12 and 13.5 at the mean.
- focus and hunters won 3 of 4 each, livewire, plague and shatter 1 of 4, rift none of 4.
