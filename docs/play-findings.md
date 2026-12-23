# What a walk through the whole game found

Played in a real browser with mouse and keyboard, from the first click to the end of a siege. Ranked by how much a player
would mind. What was repaired on the way is in the commits, not here.

## Open

1. **On a phone held sideways the smallest words of the battle itself are 10 px** (the key letters on the buttons, which a phone does not need).
2. **Fire can cover most of the ground** (The Last Shelf, two Siege Orbs and a Gatling, all fire, from wave 2): the road and the foes' feet are gone
   under flames. Where: `src/render/fx` and `src/render/elements`.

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
