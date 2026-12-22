// Interface pictures end before their own border, or they show a cut line or a faint box. Whatever fills its box on
// purpose is named here with the reason; a new picture that reaches its border fails until it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const FILLS: [RegExp, string][] = [
  [/^(btn|bar|tile|socket|stone|frame|plaque|card-r|notice|console|trough|banner|rail|rod|gem|orb)[^/]*$/, 'a panel, a bar or a round part that fills its box; the page cuts or stretches it by its frame'],
  [/^(card-back|forge-stage|tex-|scene-|foil|vignette)|^maps\//, 'fills the panel it lies in'],
  [/^(art-|campaign)/, 'victory, defeat and the campaign map: paintings that fill the whole screen'],
  [/^key\//, 'the big paintings and their layers, as wide as the screen'],
  [/^homelands\//, 'layers as wide as the screen'],
  [/^burn-/, 'the burning edge of a card, as wide as the card'],
  [/^cursor/, 'the tip of the arrow is at the corner'],
  [/^foes/, 'shown through a round window (.fp in panels.css)'],
];
/** pictures of many cells: columns, rows, which channel is seen */
const SHEETS: Record<string, [number, number, string]> = { towers: [15, 7, 'A'], callouts: [1, 5, 'G'] };
const PY = `
import glob, json, os, sys
from PIL import Image
sheets = json.loads(sys.argv[1]); out = {}
for f in glob.glob('public/assets/ui/**/*', recursive=True):
    if not f.endswith(('.webp', '.png')): continue
    n = os.path.relpath(f, 'public/assets/ui').rsplit('.', 1)[0]; c, r, ch = sheets.get(n.replace('@2x', ''), (1, 1, 'A'))
    a = Image.open(f).convert('RGBA').getchannel(ch); h, w = a.height // r, a.width // c; m = 0
    for y in range(r):
        for x in range(c):
            l, t, R, B = x * w, y * h, x * w + w, y * h + h
            for box in ((l, t, R, t + 1), (l, B - 1, R, B), (l, t, l + 1, B), (R - 1, t, R, B)): m = max(m, a.crop(box).getextrema()[1])
    out[n] = m
print(json.dumps(out))`;

test('interface pictures are empty at their border', () => {
  const edge: Record<string, number> = JSON.parse(execFileSync('python3', ['-c', PY, JSON.stringify(SHEETS)], { encoding: 'utf8' }));
  assert.ok(Object.keys(edge).length > 300 && 'icons/e-fire@2x' in edge, 'the pictures were not found');
  const bad = Object.entries(edge).filter(([n, v]) => v > 12 && !FILLS.some(([re]) => re.test(n))).map(([n, v]) => `${n}: ${v} of 255 at the border`);
  assert.deepEqual(bad, [], 'fade the picture out before its border (tools/ui/bake.py: cell_edge)');
});
