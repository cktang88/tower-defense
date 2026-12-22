# War calls: every wave begins with the horns and drums of an army

An army, heard from afar across a valley, coming nearer. **Horns and drums only: no voice, no grunt, no single monster.** (The first version had them, synthesised; the player's verdict
was plain.) Every sound is a recording of real instruments, listed in `docs/research/assets.md`.

**Form.** A horn far away; an answer from the other side; drums that fall into step and come nearer; one blow with all horns on it; the valley. 8 to 15 s, then the music is back. A host that
returns has a shorter call and another of its three. The bigger the wave, the more throats and drums, and up to 3.5 dB more. Its second force answers with its own horn from its own road; champions
are one, two or three timpani strokes before the blow. A wave called early, or a repeat at speed 3, gets one short horn and one blow; a third within 14 s nothing.

| Force | Horn | Drums |
| --- | --- | --- |
| Goblins | one shrill (ram's horn and hunting horn, A4) | light tenor drums at a run, 144 to 160 a minute |
| Brutes | the long horns of Bhutan, D2 | drums as tall as a man, 60 to 72 |
| Bone legion | dry cow's horn, A3 | rope drums, a slow march, 70 to 82 |
| Imps | very high and far, D5 over A4 | none: a cymbal and a timpani roll |
| Ogres | the long horns a fourth lower | one blow, nothing, one blow |
| Delve maws | none | only the ground: rolls and irregular blows |
| Shamans | ram's horn, D4 | frame drums, 84 to 100 |
| Wraiths | alphorns, a horn that sinks | one distant roll |
| Juggernaut | short blasts of low brass | march, 58 to 70 |
| Warlord | all of them | all of them, a roll, nothing, the strike |

Horns stay on D, G, A and C, bare fifths without a third, so they sit with any music in a minor key and never sound cheerful.

**How.** `plan.ts` reads the hosts off the wave plans (pure, tested). `score.ts` says which recording sounds when, how near and from which side (pure, tested). `render.ts` plays it into memory with an
`OfflineAudioContext` while the player builds: distance is a low-pass and more valley, the valley is calculated (six cliffs, a tail that darkens). The result leaves at -19 to -15.5 LUFS (loudest 3 s).
`player.ts` starts, holds and ends it, and has the music step back with `Sfx.duck`. It follows the effects volume; at zero nothing is loaded. If the recordings cannot be had, the wave begins without a call.

**Check without ears.** `node --import tsx tools/warcalls/render.mts <dir>` writes every call as the game makes it, alone and through the game's bus. What decided: loudness, peak, onsets, pitch, and
an audio tagger (YAMNet), which has to hear brass and drums. On the final calls it hears no animal, burp, scream or
speech. For a moment it may put "vehicle", "foghorn" or "siren" at 0.1 to 0.2; the untouched recordings of real horns give it "foghorn" up to 0.7 and "siren" 0.2. Clips and notes well above that
range in the wrong class were rebuilt (low brass at D2: "vehicle" 0.6; the second long-horn phrase on its own: "chant" 0.4). Nobody has judged it by ear yet. `tools/warcalls/bank.py` builds the recordings from the raw files.
