// One message at a time over the battlefield, the most important first (src/ui/voice.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
const { Game } = await import('../src/game/game'); const { speak } = await import('../src/ui/voice'); const { Notifier } = await import('../src/game/notify');
const game = () => { const g = new Game(); g.notifier = new Notifier(); return g; };
const say = (g: InstanceType<typeof Game>, now: number, o = {}) => speak(g, now, { reading: false, busy: false, refusal: '', card: '', tip: '', plaque: () => '', ...o });

test('an answer beats a warning, a warning beats a tip, a tip beats news', () => {
  const g = game();
  g.notifier.push('A bridge is new', 'good', 1, 0); assert.equal(say(g, 0)!.by, 'news');
  assert.equal(say(g, 10, { tip: 'Build' })!.by, 'tip');
  g.notifier.push('They fear your fire', 'bad', 2, 2500); const w = say(g, 2500, { tip: 'Build' })!; assert.equal(w.by, 'warn'); assert.match(w.html, /fear your fire/);
  g.notifier.push('Not enough gold', 'bad', 'feedback', 2600); assert.equal(say(g, 2600, { tip: 'Build' })!.by, 'act');
  assert.match(say(g, 2700, { refusal: 'No ground here' })!.html, /No ground/);
  assert.match(say(g, 2700, { card: '<i>New tool</i>' })!.html, /Not enough gold/, 'an answer to a click comes before a card');
});
test('while something is open nothing shows, and a waiting warning is still there afterwards', () => {
  const g = game();
  g.notifier.push('They fear your fire', 'bad', 2, 0);
  for (let t = 0; t <= 60000; t += 250) assert.equal(say(g, t, { reading: true, tip: 'Build' }), null);
  assert.equal(say(g, 60250)!.by, 'warn'); assert.equal(say(g, 66000), null, 'and it goes by itself');
});
test('on the heatmap only an answer to a click shows; a goal keeps until there is room', () => {
  const g = game(); let asked = 0; const plaque = () => { asked++; return 'goal'; };
  g.notifier.push('They fear your fire', 'bad', 2, 0); assert.equal(say(g, 10, { busy: true, plaque }), null);
  g.notifier.push('Not enough gold', 'bad', 'feedback', 20); assert.equal(say(g, 30, { busy: true, plaque })!.by, 'act');
  assert.equal(say(g, 3000, { busy: true, plaque }), null); assert.equal(say(g, 3100, { plaque })!.by, 'warn'); assert.equal(asked, 0);
  assert.equal(say(g, 9000, { plaque })!.html, 'goal');
});
test('never two at once, however much happens', () => {
  const g = game(); for (let k = 0; k < 9; k++) g.notifier.push(`event ${k}`, k % 2 ? 'bad' : 'epic', k % 3 ? 2 : 3, k);
  for (let t = 10; t < 40000; t += 200) { say(g, t); assert.ok(g.notifier.visible.length <= 1); }
});
