# What a walk through the whole game found

Played in a real browser with mouse and keyboard, from the first click to the end of a siege. Ranked by how much a player
would mind. What was repaired on the way is in the commits, not here.

## Open

1. **The long siege, too, begins on an empty road.** The ten opening battles now show their first enemy 4 to 7 s after Begin wave
   (`Game.marchOn`). In a siege the first one takes 26 to 75 s to come into the opening view, and longer on the Knot. There the time is a player's
   building time, so it is a choice of the rules, not a repair. Where: `src/game/game.ts` `startWave`.
2. **A tree can stand in front of a building spot** (The Drop, the lower spot): its sign is seen, half of its ring is not. Where:
   `src/render/environment`, which could keep crowns away from a level's `sites`.
3. **On a phone held sideways the smallest words of the battle itself are 10 px** (the key letters on the buttons, which a phone does not need).
4. **Fire can cover most of the ground** (The Last Shelf, two Siege Orbs and a Gatling, all fire, from wave 2): the road and the foes' feet are gone
   under flames. Where: `src/render/fx` and `src/render/elements`.
5. **One thing, two names.** In Goblin Tide the card announces "Modifiers", the text on it and all advice say "rune", and the button says "Runes".
   The wording rules want it so (`tests/wording.test.ts`: a rune is any part you win, a Modifier what goes in that slot), but whoever meets it there first cannot know.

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
