// Everything one can press in the battle view explains itself: a tooltip with a plain sentence. The real UI class draws
// into a stand-in for the page that only keeps the markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
/* eslint-disable @typescript-eslint/no-explicit-any */
const G = globalThis as any, store: Record<string, string> = {};
class El {
  id = ''; className = ''; innerHTML = ''; textContent = ''; dataset: any = {}; kids: El[] = [];
  style: any = { setProperty() {} };
  classList = { add() {}, remove() {}, toggle() {}, contains: () => true };
  appendChild(e: El) { this.kids.push(e); return e; }
  append(...e: El[]) { this.kids.push(...e); } prepend() {} insertBefore() {} remove() {} setAttribute() {} addEventListener() {} focus() {}
  contains() { return false; } closest() { return null; } getContext() { return new Proxy({}, { get: () => () => ({}) }); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  querySelector(): El | null { return null; }
  querySelectorAll(q: string) { return q === '[data-v]' ? [...this.innerHTML.matchAll(/data-v="([^"]+)"/g)].map((m) => Object.assign(new El(), { dataset: { v: m[1] } })) : []; }
}
G.localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
G.document ??= { baseURI: 'http://localhost/', createElement: () => new El(), createElementNS: () => new El(), body: new El(), documentElement: new El(), activeElement: null, addEventListener() {}, querySelector: () => null, getElementById: () => null };
G.window ??= G; G.addEventListener ??= () => {}; G.innerWidth ??= 1280; G.innerHeight ??= 720; G.devicePixelRatio ??= 1;
G.matchMedia ??= () => ({ matches: false, addEventListener() {} }); G.requestAnimationFrame ??= () => 0;

const { Game } = await import('../src/game/game');
const { UI } = await import('../src/ui/ui');
const { barTip, barTipHTML, TIP_KEYS } = await import('../src/ui/bartips');

const words = (s: string) => s.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
async function markup(g: InstanceType<typeof Game>) {
  const root = new El(), ui = new UI(g, root as unknown as HTMLElement);
  await ui.fetchScreens(); ui.state.screen = 'game'; ui.render();
  return { ui, html: markupOf(ui, root) };
}
const roots = new WeakMap<object, El>();
function markupOf(ui: object, r?: El) {
  if (r) roots.set(ui, r);
  const root = roots.get(ui)!;
  const all: El[] = [], walk = (e: El) => { all.push(e); e.kids.forEach(walk); }; walk(root);
  return all.filter((e) => !['modal', 'tip', 'towerpanel'].includes(e.id)).map((e) => e.innerHTML).join('\n');
}

test('every button in the battle view has a tooltip with a sentence', async () => {
  const g = new Game(); g.newRun(3); g.meta.runs = 5; g.world.gold = 5000;
  const build = (await markup(g)).html;
  g.startWave(); g.world.spawnQueue.length = 0;
  const wave = (await markup(g)).html, u = (await markup(g)).ui; u.toggleMenu(true); u.render();
  const menu = markupOf(u);
  const seen = new Set<string>();
  for (const m of (build + wave + menu).matchAll(/<(button|div|span)[^>]*\sdata-act="([^"]*)"[^>]*>/g)) {
    const tag = m[0], tip = tag.match(/data-tip="bar:([^"]+)"/)?.[1], title = tag.match(/title="([^"]+)"/)?.[1];
    seen.add(tip ?? m[2]);
    if (tip) { const t = barTip(g, tip); assert.ok(t, `no words for ${tip}`); assert.ok(words(t.what) >= 5 && /[.!]$/.test(t.what), `${tip}: ${t.what}`); }
    else assert.ok(title && words(title) >= 5, `no tooltip: ${tag}`);
  }
  for (const k of ['smelter', 'barricade', 'zero', 'tower0', 'tower5', 'pause', 'speed', 'start', 'early', 'forge', 'menu', 'guide', 'roads', 'more', 'chronicle', 'cam']) assert.ok(seen.has(k), `${k} was looked at`);
  for (const k of ['heart', 'mana', 'purse', 'foes']) assert.ok(build.includes(`data-tip="bar:${k}"`), k);
});

test('tooltips are short, plain and in the same form', () => {
  const g = new Game(); g.newRun(3); g.world.gold = 60;
  for (const k of [...TIP_KEYS, 'tower0', 'tower4', 'speed0.5']) {
    const t = barTip(g, k)!;
    assert.ok(words(t.what) <= 32, `${k}: ${t.what}`); assert.ok(!t.when || words(t.when) <= 20, `${k}: ${t.when}`);
    assert.doesNotMatch(barTipHTML(t), /undefined|NaN|integrity|cataclysm|charge/i, k);
  }
  const s = barTip(g, 'smelter')!;
  assert.equal(s.what, 'A building that pays you gold after every wave.'); assert.equal(s.when, 'Build early. It pays for itself in 4 waves.');
  assert.match(barTipHTML(s), /180 gold\. <b>120 more gold needed/); assert.equal(s.how, 'Click open ground. Hold Shift for several.');
  assert.equal(barTip(g, 'zero')!.no, 'Only during a wave');
});

test('nothing that floats over the battlefield swallows a click: panels take the mouse by a rule without weight', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const css = readdirSync('src/ui').filter((f) => f.endsWith('.css')).map((f) => readFileSync(`src/ui/${f}`, 'utf8')).join('\n');
  assert.doesNotMatch(css, /^#ui > \* \{[^}]*pointer-events/m); assert.match(css, /:where\(#ui > \*\) \{ pointer-events: auto/);
  for (const q of ['#stack', '#routetip', '#say', '#banner', '\\.tip']) assert.match(css, new RegExp(`^${q} \\{[^}]*pointer-events: none`, 'm'), q);
});

test('resting the mouse on a tower works when no won rune is waiting', async () => {
  const { hoverFit } = await import('../src/ui/runes.ts');
  const g = new Game(); g.toast = () => {}; g.newRun(3); g.world.gold = 5000; g.fresh = null;
  let t; for (let x = -30; x < 30 && !t; x += 3) for (let z = -30; z < 30 && !t; z += 3) if (g.canPlace(x, z)) t = g.placeTower(g.run.blueprints[0], x, z);
  assert.equal(hoverFit(g, g.world.towers[0]), '');
});

test('what a path would do to the bars is gone once nothing under the cursor offers it: the next tower is not judged by it', async () => {
  const g = new Game(); g.newRun(3, { layout: 2 }); g.world.gold = 1e4;
  const ui = new UI(g, new El() as any) as any, t = g.placeTower(g.run.blueprints[0], 6, -39)!;
  await ui.fetchScreens(); ui.state.screen = 'game'; ui.state.selected = t.id;
  const was = G.document.elementFromPoint, shown: string[] = [];
  try {
    ui.showTry = (to: string) => { ui.tried = to; shown.push(to); };
    ui.tried = '28,9,30';
    G.document.elementFromPoint = () => ({ closest: () => null });
    ui.render();
    assert.deepEqual(shown, ['']);
    ui.tried = '28,9,30'; ui.last.towerpanel = '';
    G.document.elementFromPoint = () => ({ closest: () => ({ dataset: { try: '29,9,30' } }) });
    ui.render();
    assert.equal(shown.at(-1), '29,9,30');
  } finally { G.document.elementFromPoint = was; }
});

test('the Upgrade button says what every number would become, and that is what buying it gives', async () => {
  const { specTier } = await import('../src/game/stages'), { DELIVERY_IDS } = await import('../src/sim/components') as any;
  const g = new Game(); g.newRun(3); g.world.gold = 1e6; const at: [number, number][] = [];
  for (let x = -60; x < 60; x += 5) for (let z = -60; z < 60; z += 5) if (g.canPlace(x, z)) at.push([x, z]);
  let n = 0;
  for (const delivery of (DELIVERY_IDS ?? ['bolt', 'cannon', 'arc', 'beam', 'nova', 'prism']) as string[]) {
    const p = at.find(([x, z]) => g.canPlace(x, z)); if (!p) break;
    const t = g.placeTower({ ...g.run.blueprints[0], delivery, mods: [], trigger: undefined } as any, ...p)!, key = `level${t.id}`, was = JSON.stringify(t.stats);
    for (let k = 0; k < 3; k++) {
      const tip = barTip(g, key)!, html = barTipHTML(tip), next = g.world.levelled(t), choose = specTier(g, t) < 0; assert.ok(tip.rows!.length >= 1, `${delivery}: no gain shown`); assert.doesNotMatch(html, /NaN|undefined|Infinity/);
      if (!k) assert.equal(JSON.stringify(t.stats), was, 'looking changes nothing');
      g.buyLevel(t.id); assert.ok(Math.abs(t.stats.damage - next.stats.damage) <= 1e-6 * t.stats.damage && Math.abs(g.world.effectiveRange(t) - next.range) < 1e-6, delivery);
      if (choose) assert.equal(!!tip.when, specTier(g, t) >= 0, `${delivery}: a path at level ${t.level}`); n++;
    }
  }
  assert.ok(n >= 12); const t = g.world.towers[0]; g.world.gold = 0; assert.match(barTip(g, `level${t.id}`)!.no!, /more gold needed/); t.level = 10; assert.equal(barTip(g, `level${t.id}`)!.name, 'Top level');
});

test('taking gold instead of a card says how much, and pays that', () => {
  const g = new Game(); g.newRun(3); g.run.wave = g.run.spoilWave = 4; g.run.phase = 'draft'; g.run.draft = [{ kind: 'gold', amount: 1 } as any];
  const ui = new UI(g, new El() as any) as any, pay = g.skipPay(), had = g.world.gold; assert.ok(pay > 0); assert.match(ui.draftHTML(), new RegExp(`skipdraft">Take <i class="coin"></i>${pay} gold`)); g.skipDraft(); assert.equal(g.world.gold - had, pay);
});

test('the shut gate asks before it takes gold; shutting it again does not', async () => {
  const { LAYOUTS } = await import('../src/sim/map');
  const g = new Game(); g.newRun(3, { layout: LAYOUTS.findIndex((l) => l.gates) }); g.world.gold = 500; const ui = new UI(g, new El() as any) as any; ui.state.screen = 'game'; const first = g.world.gate, c = g.gateCost();
  ui.askGate(); assert.ok(ui.gateAsk); assert.equal(g.world.gate, first); assert.equal(g.world.gold, 500); assert.match(ui.gateHTML(), new RegExp(`${c} gold`));
  ui.answerGate(false); assert.ok(!ui.gateAsk); assert.equal(g.world.gate, first);
  ui.askGate(); ui.answerGate(true); assert.equal(g.world.gate, 1 - first); assert.equal(g.world.gold, 500 - c);
  ui.askGate(); assert.ok(!ui.gateAsk); assert.equal(g.world.gate, first); assert.equal(g.world.gold, 500);
  g.world.gold = 0; ui.askGate(); assert.ok(!ui.gateAsk, 'too poor: it only says so'); assert.equal(g.world.gate, first);
});
