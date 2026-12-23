# Wrecking Ball

A tall crane beside the road with an iron ball on a chain. It never stops swinging. `WRECKER=0` / `?wrecker=0` leaves it out. Unlocked by the second level of Stonebearer (12 Keystones).
Sim `src/sim/wrecker.ts`, drawing `src/render/fx/wrecker.ts`, tests `tests/wrecker.test.ts` and its job in `tests/jobs.test.ts`.

**How it moves.** A real pendulum: `angle'' = -w² sin(angle)`, integrated step by step. The tower's rate is the passes a second, so Hasten and Overcharge change the
beat itself. Every body it strikes takes swing out of it by weight; a light one a little, an ogre half, and from a Warlord it bounces back. The winch puts the
swing back over about three passes. Damage and throw go with the speed at the moment of the blow, so a tired ball is a soft one.

**What it does.** Whoever it meets at body height is struck once a pass. Light ones are knocked a few metres aside or back, brutes stumble, ogres and heavier
ones are shoved a step (never less than a fifth). Before every throw the landing is worked out; if it lay nearer to the gate, the body goes to the other side, back up the
road, or only up.

**Its job: the narrow place.** Whoever is knocked away strikes up to five others where he comes down (0.9 of the blow, more from a heavy body), so a tight pack hurts itself.
Beside a drop it sends 2.6 a second over the edge at most, four at once; everybody else is caught at the brink, takes the blow four times and is flung back into the pack.
Every such landing shows a small ring, chips and a number of its own, also over a crowd whose other numbers are added up.
Measured by `tools/balance/physics.mts` on three such spots and three open ones.

**What you choose.** Where the crane stands and, with T, the line it swings along: across the road (all of its width, a narrow band), along it (a long strip, fewer
abreast) or slanting. The arc is drawn beforehand, with the strip on the ground where it strikes. The crane leans its boom so that the ball passes clear of its mast; where
a cliff or another tower is in the way it swings less far, and the drawing shows that too.

**Unlike the Spring Plate.** The plate waits, goes off once in seven seconds and sends a whole group far back: a burst that you aim. The ball is a beat that never waits:
short knocks, damage every pass, best where a tight pack must walk through it for a long time, and worn out by a queue. You choose a place and a rhythm, not a target.
**Unlike the Boulder** it stays in one place; **unlike the Siege Orb** it reaches nothing outside its strip.

**What shows it.** The streak behind the ball is as strong as the ball is fast, so a tired one is seen at a glance; the shade under it and the arc in the hand show where it comes.
A line is marked red only where an ordinary blow carries a goblin over an edge.

**Runes.** Best: Volley (three balls), Event Horizon, Colossus (weight); on ogres Residue and Serrated. On a boss not even the best reach a fifth of a Focus Lens for the same gold.
Spin-Up: every pass that strikes somebody makes the next faster, one that strikes nobody ends it. Rail Slug does nothing (there is no barrel) and is not offered as if it did.

**Cost.** Ten cranes among 300 enemies are not measurable beside the rest of a step. One crane is about 14,000 triangles (mast 9,900, ball, chain and boom 4,600), between a Harpoon Gun
and a Tesla Coil; everything that hangs is seven instanced meshes and one strip for all cranes. See-through are only the shade and the streak, a few square metres each.

**Weak against** ogres and bosses (they stop it), quick ones between two passes, flyers.
