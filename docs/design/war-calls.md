# War calls: every wave begins with the sound of who is coming

With closed eyes a player should know after a few waves **who** comes, **how many** and **from which side**, and get goosebumps.

**Why such sounds frighten** (each point is in the calls)
- *Roughness.* Screams and alarms flutter 30 to 150 times a second, and that is what reaches the brain's fear centre [(Arnal 2015)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4562283). All horns, throats and shrieks here flutter at 26 to 110 Hz. Aztec skull whistles are heard as "scary", half voice and half thing [(Frühholz 2024)](https://pmc.ncbi.nlm.nih.gov/articles/PMC11555264): the wraiths.
- *One will.* Footsteps in step, or a crowd chanting together, make a group seem bigger and stronger [(UCLA)](https://newsroom.ucla.edu/releases/in-sync-and-in-control), [(football chants, Oxford)](https://ora.ox.ac.uk/objects/uuid:94174e53-a7d4-444d-af89-c0edaac099e3/files/rjd472z165). Helm's Deep used 25,000 cricket fans [(TheOneRing)](https://theonering.net/torwp/2002/02/16/22715-spy-report-from-tt-sound-test-at-nz-cricket-match-2). Brutes and shields strike within 25 ms.
- *Coming closer.* What grows louder and clearer is judged nearer than it is [(looming, PNAS 2017)](https://www.cmu.edu/dietrich/psychology/shinn/publications/pdfs/2017/2017pnas_baumgartner.pdf). The first bar is far away and dull, the blow is here.
- *Each its own sign.* Left 4 Dead gives every special enemy its own few notes, and players act on them [(PC Gamer)](https://www.pcgamer.com/great-moments-in-pc-gaming-dont-startle-the-witch). The [carnyx](https://www.nms.ac.uk/explore/stories/scottish-history-and-archaeology/deskford-carnyx/), a bronze boar's head on a pole, was heard over whole armies.
- *Silence.* The ogres' empty beat and the music that stops for the call do as much as the blow.

| Host | Call |
| --- | --- |
| Goblins | a cracked little horn, laughter, pots and bones beaten far too fast |
| Brutes | hide drums in step, a grunted "hrum, ga, ha", an ox horn |
| Bone legionaries | bronze carnyx, shields struck as one, bones; never a voice |
| Imps | shrieks from cliff to cliff, wings passing over from ear to ear; no beat |
| Ogres | one enormous blow, nothing, a breath, a blow |
| Delve maws | the ground rolls, stones run, teeth bite; no horn |
| Shamans | one throat singing two notes, rattles, whispers, a hollow bone |
| Wraiths | a breathing choir that sinks, wind, skull whistles, then nothing |
| Juggernaut | chains, a siege drum on an anvil, an iron horn |
| Warlord | his great horn alone; then all his host answers it |

**Form.** Bars of 3 s (80 beats a minute, D, a hard E flat), as in the wave's music. Far signal in bar 1, the blow at 3.0 s, then the music's first
bar falls on the call's end: 6, 9 or 12 s, 15 s for a boss. The first call of a host is long, its third and later ones are short. Three calls per host,
never the same twice running, small details from the run's seed. A second host answers with its *sign* from its own road; one, two or three clear strokes on iron count the
champions; more foes are up to 3.5 dB louder. An early wave, or a repeat at speed 3, gives only the sign (3.6 s), over the music.

**How.** `plan.ts` picks the hosts from the wave plans (pure, tested). `synth.ts` holds the instruments, `score.ts` the calls; both are plain sums run in a worker while the
player builds, so a wave's start costs one buffer source. Recordings (`public/assets/warcalls`, about 0.65 MB, only those of the hosts at hand) lie under the coded
parts; without them the coded parts play alone, without a worker the old horn. `player.ts` starts, holds (pause, hidden page) and ends a call and silences the music
(`Sfx.hush`). It sits under the effects volume; at zero nothing is even loaded. To see: only a puff of dust at the gate on the heavy blows. Never the camera, never a flash.

**Check without ears.** `tools/warcalls/render.mts` writes every call to WAV with loudness and peak; `tools/warcalls/ingame.html` plays them through the game's own bus.

**Tried and left out.** Eldritch Grim's "War Horns" and "Call to Battle" and StumpyStrust's "Their Coming" (all CC0): finished pieces in their own key and pace, and the same for every host.
"Ghostly humming" (a tune), "Goblin feast" and "Orc voice" (eating; English words), Freesound (originals need an account), Wikimedia Commons (search refused us). One long
trombone, tuba and horn note bent by code can be any horn, in tune and in time.
