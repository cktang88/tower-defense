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
