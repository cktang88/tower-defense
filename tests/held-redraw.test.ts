// A panel is not redrawn while the mouse button is down on it. When it is drawn after that, its live numbers must be found again:
// they used to stay with the old markup, so gold, prices and what is ready froze until something else changed the panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
/* eslint-disable @typescript-eslint/no-explicit-any */
const { UI } = await import('../src/ui/ui');
const { uiZoom } = await import('../src/ui/scale');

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

test('a refusal is said where the click was, whatever the scale of the interface', () => {
  const said = (w: number, h: number, x: number, y: number) => {
    const e: any = { style: { setProperty() {} }, setAttribute() {}, remove() {}, offsetWidth: 136, offsetHeight: 30 };
    Object.assign(globalThis as any, { innerWidth: w, innerHeight: h, window: { setTimeout: () => 0 }, document: { activeElement: null, createElement: () => e } });
    const ui: any = Object.assign(Object.create(UI.prototype), { root: { append() {} }, spotEl: null, game: { meta: { settings: {} } } });
    ui.spot('Not on the road', { x, y });
    const z = uiZoom({}); return { z, x: parseFloat(e.style.left) * z, y: parseFloat(e.style.top) * z };
  };
  for (const [w, h] of [[844, 390], [1280, 720], [2560, 1440]]) {
    const at = said(w, h, w * 0.6, h * 0.5);
    assert.ok(Math.abs(at.x - w * 0.6) < 1 && Math.abs(at.y - h * 0.5) < 1, `${w}x${h}: ${JSON.stringify(at)}`);
    assert.ok(said(w, h, w - 2, h * 0.5).x <= w - 68 * at.z, 'and stays on the screen');
  }
});
