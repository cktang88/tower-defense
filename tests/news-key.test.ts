// What's new comes up by itself over the title: Esc and Enter must put it away there too, not only its button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
/* eslint-disable @typescript-eslint/no-explicit-any */
(globalThis as any).localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { UI } = await import('../src/ui/ui');
const { newsDue } = await import('../src/ui/news');
const { loadMeta } = await import('../src/game/run');

test('Esc and Enter put away what is new', () => {
  for (const k of ['escape', 'enter']) for (const screen of ['menu', 'news']) {
    const meta: any = { ...loadMeta(), runs: 3, news: 0 }, ui: any = Object.assign(Object.create(UI.prototype), { game: { meta }, state: { screen }, render() {} });
    assert.ok(newsDue(meta));
    assert.equal(ui.newsKey('a'), false, 'other keys pass');
    assert.equal(ui.newsKey(k), true); assert.ok(!newsDue(meta), `${k} on ${screen}`); assert.equal(ui.state.screen, 'menu');
    assert.equal(ui.newsKey(k), false, 'and the title has its keys back');
  }
});
