# Speed tests from real computers

`?bench=1` results, newest last. Milliseconds per frame, middle of all frames; 16.7 ms is 60 frames a second.
Add each new run here with its commit, so changes are judged on real hardware and not on this repo's software renderer.

## Run 1: Apple M2, Chrome 159, WebGPU

2219x1102 at ratio 1 (2.4 million pixels), 8,168 foes, 27 towers, 2026-12-22. Commit unknown (the test did not print it);
draw calls and triangles read 0 and the card timer read nonsense, so ignore both.

| Zoom 62 | whole | processor | waiting for the card |
|---|---|---|---|
| everything on | 283.8 (95%: 1766) | 14.5 | 269.9 |
| without crowd | 97.2 | 17.4 | 79.9 |
| without spell effects | 222.0 | 22.7 | 201.6 |
| without element effects | 270.4 | 24.0 | 247.6 |
| without towers | 268.3 | 25.6 | 242.9 |
| without scenery | 271.0 | 26.7 | 245.8 |
| without ground | 235.0 | 26.4 | 209.8 |
| without shadow redraw | 264.5 | 26.6 | 238.4 |
| everything on, again | 255.2 | 14.0 | 237.0 |

| Zoom 120 | whole | processor | waiting for the card |
|---|---|---|---|
| everything on | 178.3 | 9.6 | 168.7 |

| Zoom 200 | whole | processor | waiting for the card |
|---|---|---|---|
| everything on | 118.0 | 12.5 | 104.4 |
| without crowd | 114.8 | 7.2 | 104.5 |
| without spell effects | 908.7 | 40.5 | 868.2 |
| without element effects | 282.4 | 17.4 | 265.0 |
| without towers | 283.2 | 23.1 | 261.4 |
| without scenery | 283.4 | 25.4 | 258.0 |
| without ground | 240.7 | 23.8 | 220.3 |
| without shadow redraw | 286.5 | 21.1 | 265.9 |
| without contact shading | 288.2 | 25.1 | 263.4 |
| without all post effects | 223.9 | 22.6 | 203.0 |
| without interface | 215.9 | 25.1 | 190.9 |
| without battle (paused) | 215.4 | 29.6 | 187.6 |
| pixel ratio 1 (no change, it already was) | 214.6 | 25.9 | 189.0 |
| pixel ratio 0.5 | 117.7 | 23.3 | 93.9 |
| everything on, again | 215.8 | 26.5 | 189.9 |

What it says:
- **The card is the bottleneck,** 85 to 95% of every frame. The processor takes 10 to 30 ms, which also has to halve.
- **Zoom 62: the crowd is about two thirds of the frame** (187 of 284 ms). Without it the rest is still 97 ms, six times too slow.
- **Zoom 200, start of the test:** hiding the crowd saved nothing (118 to 115 ms), so about 105 ms is ground, light, post and pixels.
- **A quarter of the pixels halves the frame at zoom 200** (216 to 118 ms): roughly 130 ms scales with pixels, 85 ms does not.
- **The baseline drifted** at zoom 200, from 118 to 216-288 ms after the crowd was hidden and shown again, so the "saves" there
  cannot be compared with the first line. Either the test does not restore the crowd's cheap state or the computer heated up.

## Run 2: the same computer, still an old build, but a clean "before"

Reported as 6d2501f, but the page came from the browser's cache (GitHub Pages allows 10 minutes): the last line only prints when
the scene is multisampled, which 5b8b621 removed. So this is a build between 20c92df and 5b8b621. 9,054 foes, 89 s. The repeated
baselines agree within 5% at zoom 62 and 11% at zoom 200, so unlike run 1 the lines can be compared.

| Without... | zoom 62, whole (saves) | zoom 200, whole (saves) |
|---|---|---|
| nothing: everything on | 280.7 | 119.9 |
| crowd | 83.8 (196.9) | 118.1 (1.8) |
| spell effects | 223.3 (57.4) | 103.6 (16.3) |
| element effects | 296.6 (none) | 122.9 (none) |
| towers | 289.7 (none) | 119.6 (0.3) |
| scenery | 282.1 (none) | 116.5 (3.4) |
| ground | 240.5 (40.2) | 64.2 (55.7) |
| shadow redraw | 279.6 (1.1) | 131.0 (none) |
| contact shading | 279.7 (1.0) | 127.3 (none) |
| all post effects | 246.4 (34.3) | 114.5 (5.4) |
| battle (paused) | 292.6 (none) | 124.4 (none) |
| pixel ratio 0.5 | 166.2 (114.5) | 58.8 (61.1) |
| multisampling | not run | 90.2 (29.7) |
| nothing, again | 293.7 | 133.3 |

Zoom 120, everything on: 186.3 (processor 8.8, card 177.7).

What it says:
- **Zoom 62: crowd 197 ms, spell effects 57, ground 40, post 34.** Towers, scenery, shadows and the interface are not worth touching.
- **Zoom 200: ground 56 ms and multisampling 30 of 120.** Together they are most of the frame.
- Only about 40% of the zoom 62 frame scales with pixels: the rest of the crowd's cost is its geometry.
- The processor needs 9 to 15 ms and is fine for now.

## Run 3: the same computer, 72411d8 (private window, so no stale page), 42 s, 8,636 foes

| Everything on | run 2 | run 3 | faster | frames a second |
|---|---|---|---|---|
| zoom 62 | 280.7 | 32.2 (processor 6.9, card 25.0) | 8.7x | 31 |
| zoom 120 | 186.3 | 39.1 (7.6, 31.1) | 4.8x | 26 |
| zoom 200 | 119.9 | 43.0 (7.6, 35.1) | 2.8x | 23 |

| Without... | zoom 62, card (whole) | zoom 200, card (whole) |
|---|---|---|
| nothing | 25.0 (32.2) | 35.1 (43.0) |
| crowd | 23.2 (28.9) | 35.9 (47.4) |
| spell effects | 25.8 (31.6) | 36.1 (48.8) |
| ground | 13.7 (21.2) | 12.5 (21.3) |
| all post effects | 24.7 (31.8) | 35.6 (44.6) |
| pixel ratio 0.5 | 13.0 (19.3) | 19.1 (27.8) |
| nothing, again | 27.6 (34.4) | 39.1 (48.6) |

What it says:
- **The crowd went from 197 ms to 3, spell effects from 57 to about 0.** Both are done.
- **The ground is the biggest cost left:** 11 of 25 ms on the card at zoom 62, 23 of 35 at zoom 200, which is why far out is now the slowest view.
- **About 13 ms on the card remains without the ground,** at any zoom, and is not explained by crowd, effects, towers, scenery, shadows or post.
- The processor takes 7 to 9 ms. For 60 frames a second, card and processor together must fit 16.7 ms as measured here.
- The land check reports the ground missing although it is drawn. Draw calls, triangles and the card timer still read wrongly.
