// Menace rises by itself after flawless waves. The wave panel says so in its visible line, not only behind the arrow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { wavePanelHTML } = await import('../src/ui/wave');

test('the visible line names Menace once there is any', () => {
  const g = new Game(); g.newRun(3, { layout: 2 });
  const line = () => /class="wp-say"[\s\S]*?<\/button>/.exec(wavePanelHTML(g, { more: false, tab: false }).html)![0];
  assert.doesNotMatch(line(), /Menace/);
  g.run.menace = 3;
  assert.match(line(), /Menace 3: 1\.\d× ogres and champions/);
});
