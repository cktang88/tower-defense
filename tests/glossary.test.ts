// The glossary (src/ui/glossary.ts): what gets marked, that marking never breaks the HTML, and that its numbers are the game's own.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CLASHES, TERM, TERMS, forgeTip, gloss, liveOf, placeTip, termHTML, termsIn, type Live } from '../src/ui/glossary';
import { ICON_NAMES } from '../src/ui/icon-names';
import { ABILITIES, RELICS } from '../src/game/run';
import { MODS, ELEMENTS } from '../src/sim/components';
import { CORES } from '../src/sim/cores';
import { planWave } from '../src/sim/waves';
import { Game } from '../src/game/game';
import { AFFLICT, CROWD, SPIN, railKeep } from '../src/sim/recipe';
import './css-stub.mjs';

const { rewardCardHTML } = await import('../src/ui/reward');

const plain = (h: string) => h.replace(/<span class="gl"[^>]*>([^<]*)<\/span>/g, '$1');
/** every tag closed, in order */
function balanced(h: string) {
  const open: string[] = [];
  for (const [, end, tag, self] of h.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi)) {
    if (self || /^(br|img|hr|input)$/i.test(tag)) continue;
    if (!end) open.push(tag); else if (open.pop() !== tag) return false;
  }
  return !open.length;
}

describe('marking words', () => {
  it('marks whole words, the longest first, once per text', () => {
    assert.deepEqual(termsIn('Bonus effects fire; every bonus effect fires'), ['bonus']);
    assert.ok(!gloss('ventilate the chainsaw').includes('gl'));
    assert.equal(gloss('frozen, frozen, frozen').match(/class="gl"/g)!.length, 1);
  });
  it('knows the fire rate from the element', () => {
    assert.deepEqual(termsIn('+20% fire rate'), []);
    assert.deepEqual(termsIn('Fire is forbidden'), ['el:fire']);
  });
  it('leaves tags, controls and things with their own tooltip alone', () => {
    const h = '<p title="frozen gold">Gold <button>Greed</button> <b data-tip="x">relic</b> &amp; relics<br>frozen</p>';
    const out = gloss(h);
    assert.equal(plain(out), h);
    assert.ok(out.includes('<button>Greed</button>'));
    assert.ok(out.includes('<b data-tip="x">relic</b>'));
    assert.deepEqual(termsIn(h), ['goldcoin', 'relic', 'freeze']);
  });
  it('shares one set of marks over a card and never marks a term inside its own explanation', () => {
    const seen = new Set<string>();
    gloss('gold', { seen });
    assert.equal(gloss('gold', { seen }), 'gold');
    for (const x of TERMS) assert.ok(!gloss(x.text, { self: x.id }).includes(`kw:${x.id}"`));
  });
  it('never breaks the HTML of any card', () => {
    for (const r of [...RELICS, ...CORES, ...Object.values(MODS)]) {
      const h = rewardCardHTML({ tier: 1, act: 'draft', arg: 0, type: 'Relic', name: r.name, ico: '<i class="gi"></i>', gain: r.blurb, price: '-10% damage & "gold"', chips: [{ label: 'Burn', tip: 'kw:burn' }] }, 0);
      assert.equal(balanced(h), true, r.name);
      assert.doesNotMatch(h, /="[^"]*<span/);
    }
  });
});

describe('the terms', () => {
  it('have an icon that exists, a text, and no word claimed twice', () => {
    const icons = new Set<string>(ICON_NAMES);
    for (const x of TERMS) { assert.equal(icons.has(x.icon), true, `${x.id}: ${x.icon}`); assert.ok(x.text.length > 15, x.id); assert.doesNotMatch(x.text, /undefined|NaN|\.\./, x.id); }
    assert.deepEqual(CLASHES, []);
    assert.equal(new Set(TERMS.map((x) => x.id)).size, TERMS.length);
  });
  it('cover every spell, element, relic and Keystone', () => {
    for (const a of ABILITIES) assert.ok(TERM[`ab:${a.id}`].text.includes(String(a.cost)));
    for (const e of Object.keys(ELEMENTS)) assert.ok(TERM[`el:${e}`]);
    for (const r of RELICS) assert.equal(TERM[`relic:${r.id}`].text, r.blurb);
  });
});

describe('numbers come from the game', () => {
  const g = new Game(); g.newRun(3);
  it('shows what the player has', () => {
    g.world.gold = 321; g.run.mana = 47;
    const l = liveOf(g)!;
    assert.ok(TERM.goldcoin.now!(l).includes('321'));
    assert.ok(TERM.mana.now!(l).includes('47'));
    assert.ok(TERM.smelter.now!(l).includes(String(g.smelterCost())));
    assert.ok(TERM.militia.now!(l).includes(String(g.postCost())));
    assert.ok(termHTML('mana', l).includes('47'));
    for (const x of TERMS) assert.doesNotMatch(x.now?.(l) ?? '', /undefined|NaN/, x.id);
  });
  it('greed is worth what the glossary says', () => {
    const a = planWave(12, 5, 0).total, b = planWave(12, 5, 2).total;
    assert.ok(b / a > 1.4); assert.ok(b / a < 1.6);
    assert.ok(TERM.greed.now!({ greed: 2 } as Live).includes('+50%'));
  });
});

describe('where the tooltip goes', () => {
  const W = 1280, H = 720;
  it('beside the card, never over it, and on screen', () => {
    for (const left of [10, 500, 1000]) for (const top of [10, 400, 690]) {
      const card = { left, right: left + 264, top: 180, bottom: 616 }, word = { left: left + 40, right: left + 90, top, bottom: top + 20 };
      const p = placeTip(word, card, 300, 190, W, H);
      assert.equal(p.x >= card.right || p.x + 300 <= card.left, true);
      assert.ok(p.x >= 0); assert.ok(p.x + 300 <= W); assert.ok(p.y >= 0); assert.ok(p.y + 190 <= H);
    }
  });
  it('off the word when the text fills the screen', () => {
    const word = { left: 600, right: 660, top: 680, bottom: 700 };
    const p = placeTip(word, { left: 0, top: 0, right: W, bottom: H }, 300, 190, W, H);
    assert.ok(p.y + 190 <= word.top);
  });
});

describe('Forge tooltips', () => {
  it('are whole on the screen, and never on the rune', () => {
    for (const [W, H] of [[960, 540], [1280, 720]]) for (const h of [120, 370, 457]) for (let left = 20; left < W * 0.5; left += 60) for (let top = 10; top < H - 50; top += 40) {
      const b = { left, top, right: left + 56, bottom: top + 44 }, p = forgeTip(b, { left: W * 0.62, top: 60, right: W - 10, bottom: H - 60 }, 320, h, H), at = `${W}x${H}, ${h} high, rune at ${left}, ${top}`;
      assert.ok(p.x >= 0 && p.x + 320 <= W && p.y >= 0 && p.y + h <= H, `cut off: ${at}`);
      assert.ok(p.x >= b.right || p.x + 320 <= b.left || p.y >= b.bottom || p.y + h <= b.top, `on the rune: ${at}`);
    }
  });
});

describe('hover texts say what the sim does', () => {
  const has = (id: string, ...xs: (number | string)[]) => { for (const x of xs) assert.match(TERM[id].text, new RegExp(`(?<![\\d.])${String(x).replace('.', '\\.')}(?![\\d]|\\.\\d)`), `${id} should say ${x}: ${TERM[id].text}`); };
  it('Serrated, Hex, Catalyst, Spin-Up, Rail, Fracture', () => {
    const p = (x: number) => `${Math.round(x * 100)}%`;
    has('bleed', p(AFFLICT.bleed), AFFLICT.bleedMax, AFFLICT.bleedMoving, AFFLICT.bleedTime);
    has('curse', p(AFFLICT.curseAmp), AFFLICT.curseMax, AFFLICT.curseTime);
    has('detonate', AFFLICT.catalystMul, p(AFFLICT.catalystCurse), AFFLICT.catalystR);
    has('spin', SPIN.min, SPIN.max, SPIN.vent, SPIN.heatTime);
    has('rail', p(railKeep())); has('split', p(CROWD.fragment));
  });
  it('a card and its hover text never give two numbers for one thing', () => {
    for (const [mod, term] of [['serrated', 'bleed'], ['hex', 'curse'], ['rail', 'rail'], ['split', 'split'], ['spinup', 'spin']] as const) {
      const say = (x: string) => new Set(x.match(/\d+(\.\d+)?%/g) ?? []), card = say(MODS[mod].blurb), tip = say(TERM[term].text);
      if (card.size && tip.size) assert.ok([...card].some((n) => tip.has(n)), `${mod}: card says ${[...card]}, hover text ${[...tip]}`);
    }
  });
});
