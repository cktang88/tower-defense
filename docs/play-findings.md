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
