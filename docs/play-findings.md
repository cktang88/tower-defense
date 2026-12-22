# What a walk through the whole game found

Played in a real browser with mouse and keyboard, from the first click to the end of a siege. Ranked by how much a player
would mind. What was repaired on the way is in the commits, not here.

## Open

1. **The battlefield pictures stand on their head.** *Choose the Battlefield*: the pictures show the gate at the bottom and the
   roads coming from the top. In the battle the gate is at the top and the horde comes from below, so "left road" on the picture is not
   the left road in the game. Where: the map pictures (`tools/ui/bake.py`, step `maps`; `tools/maps`). New Run, then compare with the view after loading.
2. **The Descent's picture is out of date**: it still shows zigzags in the plain, the map is now one mountain with two viaducts. Same place.
