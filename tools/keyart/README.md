# The big paintings

Title, campaign map, victory, defeat and the loading picture are path-traced from the game's own models (Blender's Cycles as a Python module)
and finished in numpy: sky, clouds, air, shafts of light, tone. Nothing is painted over by hand, so everything can be made again.

```
pip install bpy numpy pillow OpenEXR            # Python 3.13
export KEYART=<work folder>                     # models, textures and renders go here, not into the repository
node --import tsx tools/keyart/export.mts $KEYART/m      # the game's models, posed
python tools/keyart/textures.py                          # their pictures as PNG in $KEYART/tex
python tools/keyart/title.py $KEYART/title keep 3840 2160 20 0 6 4   # layer, size, samples, tile, tiles across and down
python tools/keyart/paint_title.py $KEYART/title 3840 2160 out.png 6 4
```
`Q=0.3` cuts the ground coarser for small studies. `python tools/keyart/publish.py` writes every width the page asks for.

Large pictures are rendered on GitHub's runners: say what in `job.json` and push it (`.github/workflows/keyart.yml`), then
`gh run download <run> -D <folder>` brings the tiles back. A runner builds everything from this repository, nothing else is fetched but Blender itself.

## What good title screens have in common
Looked at: Diablo II and IV, Warcraft III, Darksiders, Total War: Warhammer, Hades, Kingdom Rush Vengeance, They Are Billions.

- **One sentence.** Each says one thing: *he is coming*, *hold this place*. Ours: a giant walks towards our burning fortress, and his army has arrived.
- **Three values, squinted at.** Dark front, middle land, light air behind the subject. The brightest place and the darkest edge meet once, at the head
  that matters (Diablo IV, Darksiders). Everything else keeps its distance from both ends.
- **One sun.** It stands behind the subject, so shapes read as outlines with lit edges. Every other light is small, and has a cause: a torch, a furnace, a tower firing.
- **Air is the ruler.** What is further away loses contrast and takes the colour of the light. Without that a giant is a toy
  (Warhammer puts whole regiments between two sheets of mist).
- **Things of known size.** Firs, windows, a man with a torch: they make the big thing big.
- **Warm against cold, not against another warm.** Amber light, teal shadows, one small strange colour (our frost beam) that nothing else has.
- **A quiet side for the words.** Kingdom Rush and They Are Billions leave a third of the picture nearly empty and dark; ours is the ridge on the left.
- **Slow life.** Hades and Diablo move smoke, embers and light and leave the drawing alone.

Colour script: title, dusk, amber behind teal · campaign, first light, gold on green and snow · defeat, night, rain and ash, embers the only warmth · victory, the sun breaks through behind the held castle, pale gold on teal banners · homelands, one light each: lantern green, dusk and braziers, moon blue, bright sandstone and embers, furnace amber.

The homelands (`homes.py`) come in three layers for the page that visits them, and as one small picture that stands behind the monster's portrait. The Hellgate's small one is rendered without the Warlord (`EMPTY=1`), or he would stand behind himself; a new run of the runners overwrites it with him in it.
