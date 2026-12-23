// A panel is not redrawn while the mouse button is down on it. When it is drawn after that, its live numbers must be found again:
// they used to stay with the old markup, so gold, prices and what is ready froze until something else changed the panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
/* eslint-disable @typescript-eslint/no-explicit-any */
const { UI } = await import('../src/ui/ui');

test('live numbers go on after a redraw that waited for the mouse button', () => {
  const drawn: any[] = [];
  let markup = '';
  const pressed = {}, el: any = {
    get innerHTML() { return markup; }, set innerHTML(h: string) { markup = h; drawn.length = 0; for (const m of h.matchAll(/data-v="([^"]+)"/g)) drawn.push({ dataset: { v: m[1] }, textContent: '', style: { setProperty() {} }, classList: { toggle() {} } }); },
    contains: (n: unknown) => n === pressed, querySelector: () => null,
    querySelectorAll: (q: string) => (q === '[data-v]' ? [...drawn] : []),
  };
  (globalThis as any).document = { activeElement: null };
  const ui: any = Object.assign(Object.create(UI.prototype), { els: { bar: el }, last: {}, liveNodes: {}, down: null, late: false });
  const now = () => drawn.map((n) => n.textContent);
  ui.setLive('bar', '<b data-v="gold"></b>', { gold: '10' }); assert.deepEqual(now(), ['10']);
  ui.down = pressed;
  ui.setLive('bar', '<i></i><b data-v="gold"></b>', { gold: '20' }); assert.deepEqual(now(), ['20'], 'the old markup still shows the gold of now');
  ui.down = null;
  ui.setLive('bar', '<i></i><b data-v="gold"></b>', { gold: '20' }); assert.deepEqual(now(), ['20'], 'and so does the new one, at once');
  ui.setLive('bar', '<i></i><b data-v="gold"></b>', { gold: '30' }); assert.deepEqual(now(), ['30']);
});
