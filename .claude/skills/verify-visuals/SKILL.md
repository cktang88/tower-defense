---
name: verify-visuals
description: Check a visual change in Cataclysm Foundry cheaply, using maths checks and single-part Node renders before any full-game screenshot. Use whenever you change a model, effect, animation, UI layout or camera and need to see or prove the result.
---
# Verify visuals cheaply

The machine is small and shared, so pick the lowest rung that answers your question.

1. **Can maths answer it?** Use size on screen, aim alignment, contrast, positions or timing.
   `tools/lightrender/metrics.mts`: `gameplayCamera()`, `projectedPx()`, `aimError()`, `contrast()`. Put the assertion in `tests/` so it keeps holding.
2. **Do you need to see one part?** Write a scene module that builds just that part, with a ground plane, a hemisphere light and a sun, then run:
   `node --import tsx tools/lightrender/shot.mts my-scene.mts /tmp/.../out.png 512 384`
   Use `frames` for strips of states, levels or animation phases. Read the PNG with the Read tool.
3. **Do you need the whole game?** Only for final integration, one shot at a time, `?fast=1` unless you are judging post or lighting. See CLAUDE.md.

Pitfalls:
- three's WebGPU read-back pads rows to 256 bytes; `shot.mts` handles it.
- Modules that touch `document` or `window` at import time need the globals from `tools/lightrender/env.mts` (installed by `shot.mts`).
- Pass world-dependent renderers a real map from `generateMap(seed)`, as the barricade example does.
