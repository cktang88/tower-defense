# Goals: the ladders and how they were set

Tables: `src/game/goals.ts`. Tests: `tests/goals.test.ts`. Pictures: `bake.py medals`, `src/ui/goals.ts`.

- A goal rises **one level a run** at most; the rest of the count is kept for the next run.
- Looks, pages and Essence are given at once. **Tools** (runes, Keystones, Masters, rules) wait: the player opens one after a run, a second comes after wave 3 of the next run. An opened rune is in the next draft, an opened Keystone in the next offer.
- No reward is a stat boost. Tools sit on levels I to III.
- Every finished wave is kept, so an abandoned run counts too. The opening levels (`run.level`) never count.

## Measured
| Run | Gold | Slain | Damage | Shatters | Into the chasm | Combos | Champions | Biggest hit | Most alive |
|---|---|---|---|---|---|---|---|---|---|
| The player's first win | 35,900 | 44,992 | 32.7M | 478 | ? | ? | ? | ? | ? |
| Bot smart, seed 2, won | 13,645 | 32,478 | 14.1M | 0 | 100 | 1,955 | 1,560 | 1,582 | 1,179 |
| Bot naive, seed 2, won | 14,003 | 32,824 | 15.0M | 88 | 56 | 1,668 | 1,580 | 5,059 | 1,594 |
| Bot novice, seed 3, won | 13,279 | 33,674 | 17.7M | 1,016 | 0 | 2,279 | 1,547 | 7,427 | 705 |
| Bot all frost, seed 5, lost at 14 | 5,578 | 7,196 | 5.4M | 1,244 | 11 | 68 | 160 | 158,713 | 495 |

Earlier bot wins: 28 to 1,047 thrown into the chasm (4,905 with only gravity), up to 8,779 shatters with frost.
These are from before the cut to about 6 Keystones a run and the change against single-element play.
Until December 2026 Combos also counted the reaction callouts, about as many again as the kills, and Damage counted overkill
(about a tenth). Neither does now, so the marks of Perfect Storm were halved. Gold now includes smelters, interest and spoils.

Mind the Gap, measured again in December 2026: eleven sieges, ten of them with plans that throw. Up to wave 14 it is 0 to 56 falls,
in sieges that got to wave 18 or further 8, 40, 125 and 660. The marks were 500, 1,500, 3,000, 6,000, 12,000, so its rune, Master and Keystone were out of reach; they are now a quarter to two thirds of that.

## What the game proposes
Most ladders fill whatever one builds, so they are no reason to build differently. `src/game/aims.ts` lists the goals that are: another Master, Prisms, frost,
three effects at once, Danger, combinations, and the feats. One at a time is proposed on the end screen ("Try another way", with how to go about it and what it brings),
said once as the siege begins, and counted in the wave report. "Something else" proposes the next. What was hardly tried makes room for another by itself.
Only what the chosen Master allows is proposed. A goal whose mark is passed already is never shown as one to aim for.

## How a reward arrives
- **The first win** raises 11 or 12 goals at once, 7 or 8 of them looks and tales. The end screen makes one moment of it: what the win opens (Danger 1) and one new tool. The other tools keep coming one at a time, one after a run and one after wave 3. Details still lists everything that rose.
- **Looks and tales** (titles, banners, tower metals, pages) make no plaque in a battle. They wait in "Your collection" on the Goals tab, marked New until the player has looked (`prog.newLooks`). They are given at once, as before; an old save's own looks are not called new.

## Ladders
| Goal | Counts | I | II | III | IV | V |
|---|---|---|---|---|---|---|
| **Hold the Line**: Clear n waves | all runs | 5: The Pyrewright **(tool)** | 25: Sky Anchor **(tool)** | 50: Gatekeeper | 100: Night-Watch Banner | 200: The Wall |
| **Warlord’s Bane**: Slay n Warlords | all runs | 1: Danger **(tool)** | 5: Singularity **(tool)** | 10: Siege Mentality **(tool)** | 20: Kingslayer | 40: Bloodsteel Towers |
| **Mad Engineer**: Find n combinations (Evolutions and what towers do together, see `src/game/combos.ts`) | all runs | 1: Resonance Crystal **(tool)** | 3: Mitosis **(tool)** | 6: The Tinkerer **(tool)** | 12: Mad Engineer | all 35: Verdigris Towers |
| **The Hoard**: Earn n gold | all runs | 12,000: The First Ledger | 30,000: Midas Ingot **(tool)** | 60,000: The Usurer **(tool)** | 125,000: Hoarder | 250,000: Dragon of the Foundry |
| **Gravedigger**: Slay n enemies | all runs | 25,000: What the Diggers Sing | 60,000: Familiar Kiln **(tool)** | 125,000: Brood Law **(tool)** | 250,000: Gravedigger | 500,000: Bone Banner |
| **Headhunter**: Slay n champions | all runs | 1,000: A Notice, Nailed to the Gate | 2,500: Gambler’s Eye **(tool)** | 5,000: Usurer’s Ring **(tool)** | 10,000: Headhunter | 20,000: Cloth-of-Gold Banner |
| **Engine of Ruin**: Deal n damage in one run | best run | 10 million: Notes on a Crater | 18 million: Storm Covenant **(tool)** | 30 million: Ember Banner | 60 million: Engine of Ruin | 120 million: Obsidian Towers |
| **Brittle Season**: Shatter n frozen enemies in one run | best run | 1,000: On Shatter **(tool)** | 2,000: The Rimewarden **(tool)** | 4,000: Glass Season | 8,000: Frostbound Banner | 16,000: Winter Itself |
| **Bent Light**: Bend n shots through Prisms in one run | best run | 1,500: The Lenswright **(tool)** | 4,000: Law of Refraction **(tool)** | 10,000: The Lenswright’s Apology | 20,000: Lenswright’s Banner | 40,000: Bender of Light |
| **Mind the Gap**: Throw n enemies into the chasm | all runs | 120: Event Horizon **(tool)** | 400: The Voidwright **(tool)** | 1,000: Horizon Shard **(tool)** | 3,000: The Ledge | 8,000: Chasm Banner |
| **Perfect Storm**: Slay n enemies while three effects hold them | all runs | 750: Burning, Frozen, Struck by Lightning | 2,500: Infinite Regress **(tool)** | 5,000: Homeward Seal **(tool)** | 10,000: Stormcaller | 20,000: Silvered Towers |
| **Shield Wall**: Slay n enemies with the militia | all runs | 100: Standing Orders for the Militia | 300: Sergeant | 800: 40 Essence | 2,000: Gravemoss Banner | 4,000: Captain of the Gate |
| **Not One Step**: Clear n waves in a row without losing a life | best run | 5: 20 Essence | 9: The Quiet Week | 13: 40 Essence | 17: Untouched | 21: Dawnwatch Banner |
| **Stonebearer**: Take n Keystones | all runs | 5: On the Setting of Keystones | 12: Wrecking Ball **(tool)** | 25: 40 Essence | 50: Keeper of Keystones | 100: Runesteel Towers |
| **Many Hands**: Hold the first act as n different Masters | all runs | 2: Purist’s Creed **(tool)** | 3: Keystone Crucible **(tool)** | 4: The Seven Coats | 5: 50 Essence | 7: Many-Faced |
| **Glutton for Ruin**: Hold the first act at Danger n or more | best run | 1: Spring Plate **(tool)** | 2: Second Keepsake **(tool)** | 4: Glutton for Ruin | 8: Ashen Banner | 16: Gladly Doomed |
| **The Last Wave**: Win n runs | all runs | 1: The Morning After | 2: 40 Essence | 4: Cataclysm’s End | 8: 80 Essence | 16: Gilded Towers |
| **The Long Climb**: Win at Danger n or more | best run | 1: 40 Essence | 2: Climber | 4: Starmetal Towers | 8: 100 Essence | 16: Above the Clouds |

## Feats
| Feat | What | Gives |
|---|---|---|
| **Bare Hands** | Win without casting a spell | Bare Hands |
| **One Trade** | Win with a single kind of weapon; Prisms do not count | Master of One Trade |
| **Sevenfold** | Fight a wave with towers of all seven elements | Sevenfold |
| **Not a Scratch** | Clear a whole act without losing a life | Spotless |
| **The Few** | Hold two acts with 8 towers or fewer | The Few |
| **Overkill** | Land one hit of 500,000 damage | Excessive Force |
| **Standing Room Only** | Face 2,000 enemies at once and win the wave | A Census of the Road |
| **By a Thread** | Win with 7 lives or fewer left | By a Thread |
| **Two Vows** | Carry two Keystones that rule the whole run | Two Vows |
| **Come One, Come All** | Clear a wave at Greed 5 | Generous Host |
| **No Patience** | Call 10 waves early in one run | The Impatient |
| **All Roads** | Hold the first act on all eight battlefields | Wanderer of Roads |
