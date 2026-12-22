# Interface: colour, light and one thing at a time

The look is iron, leather, stone and ember light. Words: `docs/design/wording.md`.

## Surfaces, dark to light
| Name | Use |
|---|---|
| `--ink` `#0b0d10` | wells, tiles and lists: where most text lies |
| `--slab` `#181b1f` | tooltips |
| `--panel` `#30343a` | panels |
| `--edge` `#9a9d9f` | the edge of anything you can press |
| `--paper` `#e9dab4` | the one light surface: the wave panel, with `--inkbrown` and `--ink2` for words |

A thing never lies on its own colour. A brown icon gets a coloured field (`.art.f-*`, `.sock.f-*`), a dark one a light rim.

## Colour means something
- Orange button: the one next step. One per screen.
- Gold: chosen, new, or money.
- Green gain, red loss, amber heed. Each also has a sign, a word or a shape, because colour alone fails some players.
- Too dear: a red price and a lock.
- The fields behind icons group by job: element colours for elements, one colour for each kind of modifier.

## Floors
- Text 4.5:1, large text (24 px, or 18.5 px bold) 3:1, icons and control edges 3:1.
- Letters 13 px or more at 1280×720. Things to press 28 px or more. Focus is always visible.
- Sentences are in mixed case; capitals are for titles and buttons.
- With reduced motion, things appear in place.

## One thing at a time
- A screen asks one question. Everything that does not help to answer it waits behind More or Details.
- Never rank the player's choices for them. Lists keep a fixed order, and resting on a choice shows what changes on the tower's own bars.
- Text at the cursor is not repeated elsewhere.

## Checks
- `tests/readable.test.ts`: the palette, the smallest letters, and rules that set both letter and ground. No browser.
- `tools/ui/contrast.cjs`: every text on every screen against the pixels behind it. Needs `npx vite`.
- `tools/ui/preview.html?s=<screen>`: any screen in a known state, without the 3D game.
