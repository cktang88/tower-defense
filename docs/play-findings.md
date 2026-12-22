# What a walk through the whole game found

Played in a real browser with mouse and keyboard, from the first click to the end of a siege. Ranked by how much a player
would mind. What was repaired on the way is in the commits, not here.

## Open

1. **The battlefield pictures stand on their head.** *Choose the Battlefield*: the pictures show the gate at the bottom and the
   roads coming from the top. In the battle the gate is at the top and the horde comes from below, so "left road" on the picture is not
   the left road in the game. Where: the map pictures (`tools/ui/bake.py`, step `maps`; `tools/maps`). New Run, then compare with the view after loading.
2. **The Descent's picture is out of date**: it still shows zigzags in the plain, the map is now one mountain with two viaducts. Same place.
3. **The first 16 seconds of every early battle are empty.** Begin wave in any of the ten battles: after 16 seconds not one enemy is in the
   picture, only the arrow at the lower edge. A new player's first press of the button seems to do nothing. Where: the start of the road in
   `src/sim` and the levels' waves (`src/game/levels.ts`); a first company that starts nearer would do.
4. **The Forge is hard to read on a phone.** Held sideways (844x390) everything fits and can be pressed, but the Forge's words are 8 px high. It
   is drawn as one 1280x720 picture and shrunk; a phone needs its steps one below the other. Where: `src/ui/forge.css`, `--mz` in `applyScale`.
5. **The rings of the glowing building spots are cut by the ground** on slopes (The Old Mine, Three Fronts). Where: the markers in `src/render`.
6. **Settings still look a little like a web page**: the switches and the row of sizes. Where: `src/ui/settings.css`; the brass plates of the
   Foundry (`collection.css`) would fit.
7. **Searching the Field Guide for "boulder" opens Rarity**, because the boulder is still switched off. Where: `src/ui/book.ts`.
