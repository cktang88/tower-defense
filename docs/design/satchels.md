# The first runes: three satchels

On trial behind `SATCHEL=1` (`?satchel=1` in the browser). Code: `src/game/satchels.ts`, screen: `src/ui/first-runes.ts`, checks: `tests/satchels.test.ts`.

![The choice before the first wave](../screenshots/first-runes.webp)

**Why.** In 42 balance games with RUNES2 every run began with the same six runes (Fracture, Volley, Lance Tip, Hasten, Conductor, Detonator) and won about four more. The six filled 73% of all sockets, though in the player's own trials a starting rune was the best next one no more often than chance (63% against 65%). Volley sat on 84% of the towers that could have it, Conductor on 77%.

**The start.** A long siege begins without runes. Before the first wave the player takes one of three satchels with three runes each. They come from `TRIOS`: sets of `rune-search.md` that are the best for one weapon or close to it, plus a few for Ricochet, Boomerang and Catalyst that were not searched as a whole. The three are for three different weapons, hold at most one of Volley, Conductor and Hasten each and none of those three twice, and one of them always holds a rune that alone makes a starting weapon a third stronger against a swarm. The screen says what each rune does, never what goes with what.

**Who.** Only sieges with every tool open. New players, levels and runs saved before keep what they had. The daily siege offers everyone the same three and leaves bought runes out.

**Bought runes.** A rune bought in the Foundry is no longer there at every start. On the same screen the player adds one of their own as a fourth; the one taken last lies ready, so nobody can forget it, and starting is still one click. Bought runes stay out of the satchels as far as there are enough without them, so with a few of them all can be added. In rewards they come up three times as often.

**The screen.** The leather satchel, the pouch, the iron-bound box and the blank stones are models, rendered by `tools/ui/satchels.mts` (36 light samples a picture, about 10 minutes for all). Each bag is a strip of five pictures from shut to open: pointing at it opens it, choosing shuts it and sends it to the Runes button.

**Rewards.** As many as before. The first two always show a rune that is new and works on a weapon the player owns; later ones do four times in five. Weapons that stand or are in the rack count three times. The rune cards of waves 1, 3 and 4 bring a second rune (`TWO_RUNES`), because a satchel start begins with three runes instead of six.

**Measuring.** `WIDE=1` lets the planning player of `tools/balance/synergy.mts` try runes in pairs and on towers it could buy; `SATCHEL=1` sets it too, and `BOUGHT=mod:giant,mod:hex` gives the player bought runes. Both sides of a comparison need it. The log line `TELL Owns after wave N` lists the runes of a run. Goal: no rune on more than half of the towers, and from wave 10 on no fewer runes than today.

**The same rune once per tower.** A second trial with its own switch, `ONCE=1` (`?once=1`), with or without satchels: a tower takes each rune once, in the Forge, when a reward is fitted, from a Mutation and for the planning player. Towers that already hold two keep them.
