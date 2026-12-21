# Readability and rendering: what we took, and why

Owner: rendering. Code: `src/render/engine.ts` and `src/render/post/` (`stack.ts`, `ink.ts`, `road.ts`, `grade.ts`).

## 1. What the reference projects do

**3d-fps (Ironline)** is three + postprocessing + N8AO.
- *One look for everything* (`docs/QUALITY_BAR.md`, `docs/ART_PIPELINE.md` §2): every lit material passes through one "unify" patch that clamps albedo and roughness to a band, applies shared weathering and adds ground contact. "A single colour grade as the final glue."
- *Grounding* (`ART_PIPELINE.md` §3): contact blobs under every prop, plus N8AO (`src/render/Renderer.js`). It runs at half resolution with depth-aware upsampling, `aoRadius .58`, `intensity 2.1` and a warm-black AO colour `#0d0a08`. Maps can widen it (`src/world/Level.js`, `aoRadius 1.6`) so that "cars, kiosks, benches no longer float". `ContactAtlas.js` and `ActorShadows.js` bake contact and actor shadow casters.
- *Pass order* (`Renderer.js`): world → AO → HDR bloom, which is deliberately tight ("the wide radius laid a milky veil over distant silhouettes") → camera response + vignette (0.32) → SMAA. The camera response (`CameraGrade.js`, `docs/CAMERA_COLOR.md`) is a measured filmic curve. It gives more midtone contrast, pulls strong chroma back, adds a small shadow-colour recovery and keeps neutral grey neutral.
- *Atmosphere*: height fog coloured from the horizon, thick near the ground and thinning with height.

**super-shot** is three 0.187 WebGPU/TSL + three-gtvbao, so it is closest to our stack.
- `src/pipeline.js` uses one TSL graph for both WGSL and GLSL. It derives normals from depth once, then applies GTVBAO with a spatial denoise. Visibility is `mix(.33, 1, coverage)` on the whole lit colour. It adds a one-bounce indirect term at ⅓–½ resolution with edge-aware upsampling, so a bright pixel never bleeds onto a foreground figure.
- `src/print.js` adds *depth-discontinuity ink*. It compares log-distance in four neighbours, draws strokes on the near side of a depth step, and fades them with distance so far geometry does not turn to noise. FXAA runs last.
- `src/atmosphere.js` reconstructs world position from depth in post to drive world-anchored haze.

**What transfers:** AO for grounding, applied before bloom. A single grade at the end. Depth-aware ink that is suppressed where it would be noise. World-space reconstruction in post. Tight bloom. Normals reconstructed from depth, which avoids an extra G-buffer. **What does not transfer:** first-person photographic metering, SSR and lens dirt. Our camera is a 35–40° perspective view 40–90 m above a battlefield, and the player is reading a crowd, not a photograph.

## 2. What the readability literature says

- **Value comes first.** "Most readability failures are value failures: a detailed background painted in the same mid-tones as the actors swallows them." Contrast only works if something else is quieter ([bugnet](https://bugnet.io/blog/readable-game-art-why-clarity-beats-detail), [Ice Wyrm, *Reducing visual confusion*](https://icewyrmgames.github.io/research/reducing-visual-confusion-in-your-game)).
- **Tempest Tower**, a top-down TD, caps background contrast against a greyscale value chart, so "the background never has too much attention-grabbing contrast, while characters and enemies are allowed to stand out". It uses an artist rim independent of the key light ([Unity blog](https://unity.com/blog/half-past-yellow-creating-enemy-visuals-tempest-tower)).
- **Dead Cells**: enemies and their projectiles get "high levels of saturation, contrast and brightness" over a quieter world ([Game Developer](https://gamedeveloper.com/production/art-design-deep-dive-giving-back-colors-to-cryptic-worlds-in-i-dead-cells-i-)).
- **Valve (TF2)**: a strict value and colour hierarchy over three read distances, silhouette first ([Game Developer](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay)). **Sable** (GDC 2022): a flat-shaded world loses depth cues, so you need edges and value structure to read space ([Game Developer](https://www.gamedeveloper.com/marketing/how-shedworks-refined-the-art-of-sable-in-pursuit-of-readability)).
- **Diablo III/IV**: legibility is "the most important principle" (Lichtner, GDC 2012). D4 removes or adds detail to suit the iconic camera, and "silhouettes need to stand out" ([Blizzard, *Peeling back the varnish*](https://news.blizzard.com/en-us/article/23964183/iv), [Game Developer](https://gamedeveloper.com/design/gdc-2012-diablo-iii-s-art-director-shows-off-design-process)). Our art bible §1 already records D4's "darkness is shaped" and its black-floor rule.
- **Outlines are a patch, not the fix.** Get the hierarchy right first, then use ink to separate actors from each other and from the floor. Thronefall relies on two-tone, minimal shapes ([PC Gamer](https://pcgamer.com/this-smart-yet-simple-kingdom-survival-game-might-be-my-next-strategy-fix)). They Are Billions shows that 20k-unit hordes stay readable through massing and value, not per-unit detail ([Numantian](https://numantiangames.com/TheyAreBillions/)).
- **The three-value read**: in greyscale the board should split into three bands. Background is mid-dark, the road is a lighter band, and actors are the extremes, with dark ink and bright tells. Aerial perspective (far equals lower contrast and saturation, toward the fog colour) adds depth without adding detail.

## 3. What we implemented (`src/render/post/`)

```
scene pass, MRT: output | emissive | mask(ink, lit)
  → GTAO (½ res, 12 samples, normals from depth) → denoise (½ res)
  → HDR composite:
      AO × (colour − emissive) + emissive      (lit draws only; lava, eyes and crystals stay bright)
      road framing (world position from depth → road/height texture)
      readability grade: background sat ×0.8 and value ×0.93; actors sat ×1.1 and value ×1.08
      aerial perspective: 85–320 m, toward scene.fog.color, actors only 25%
      ink: 8-tap silhouette on the outside of actors and on near-over-far actor overlaps
  → rollshade look (shockwaves, zoom, chroma) + bloom 0.55 / 0.35 / thr 0.85 + finish (flash, impact frames, vignette)
  → ACES → display grade (lift tinted to the biome shadow colour, gain, S-curve 0.18) → FXAA
```

- **Actor mask.** `markInk(object, weight)` tags a subtree; enemies are 1.0, allies 0.85, structures 0.7. A per-draw uniform writes the weight into the `mask` attachment. Transparent materials write `vec4(0)`, and under MaterialBlending that leaves the attachment unchanged, so smoke never erases an actor. Terrain and props have no ink, so the ground gets no noisy lines (super-shot fades its ink with distance for the same reason).
- **MRT for fragmentNode materials.** Our FX shaders set `fragmentNode`, which bypasses three's MRT. That gives WebGL2 the error "missing fragment shader outputs" and drops the draw. `patchFragmentNodeMRT()` routes their colour through `output`.
- **AO choice.** True indirect-only AO (`builtinAOContext`) needs a second geometry pre-pass, which doubles vertex cost for 10k skinned-in-shader units. We apply AO to reflected light in post and exclude emissive, which is the same trade-off N8AO and GTVBAO make in both reference games. Ultra (`?quality=ultra`) runs AO at full resolution with 16 samples.
- **Rollshade.** We keep its FXPost: its pipelines are rebuilt around our composite, so `engine.fx.update/shake/feel`, waves, flashes and `setBloom` are unchanged. Without rollshade (`?nofx=1`) the stack runs its own TSL bloom and vignette. `?fast=1` (quality low) and `?post=0` skip the stack entirely.
- **Grade per biome** is in `grade.ts` (art bible §3.2 shadow tints). `engine.setWorld(map, biome)` is called on world build and on act change.

## 4. Road readability spec (for `src/render/environment`)

Post already lifts the road and draws a 1–2 px kerb with a darker shoulder. That treatment rides on top of the terrain, so the road surface itself must carry the read:

1. **Value band.** In greyscale the road surface should be 15–25% lighter (L\*) than the ground within 4 m of it, in every biome. Barrows: packed tan dirt `#8a7a5c` against grass ≤ `#4a5a32`. Frost: trodden dark slush `#5a6170` against snow `#c8d2de`; the road is darker there, and post draws a dark kerb. Inferno: pale ash `#6e5e52` against basalt `#2a2224`; never lava-coloured.
2. **Low frequency only.** Keep road texture contrast at ≤ 0.08 of its mean luminance at gameplay distance: ruts along the direction of travel, no high-contrast pebbles. The road should read as a band, not as detail.
3. **Edges.** Blend the edge over 0.8–1.2 m (it is currently `smoothstep(2.6, 4.2)` in `map.ts`, which is fine). Add a 0.5 m verge of darker, more saturated material (grass tufts, rubble, snow banks or embers), and place props along the verge, not on the road.
4. **Nothing taller than 0.4 m on the road**, apart from bridges and barricades. Trees and rocks must not overhang the road at the gameplay pitch.
5. **Biome accents.** Optional, ≤ 3% of the road area: tiny emissive way-markers (rune stones, braziers) every 25–35 m along the path, at intensity < 1, so they stay below the bloom threshold.
6. **Fog.** Keep the near field (< 80 m) clear of height mist over the road. Post adds aerial perspective from 85 m.
