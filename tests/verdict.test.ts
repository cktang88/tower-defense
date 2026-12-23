import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browser, verdict, type Seen } from '../src/perf/verdict.ts';

const at = (o: Partial<Seen>): string => verdict({ zoom: 62, gap: 33, gap95: 40, code: 7, card: 25, saves: [], ...o });
test('the speed test names what is slow: the card, our code, both, or waiting', () => {
  assert.match(at({}), /SLOW BECAUSE OF THE GRAPHICS CARD/);
  assert.match(at({ code: 30, card: 6 }), /SLOW BECAUSE OF OUR OWN CODE/);
  assert.match(at({ code: 28, card: 26 }), /SLOW BECAUSE OF BOTH/);
  assert.match(at({ code: 5, card: 6 }), /SLOW BECAUSE OF WAITING/);
  assert.match(at({ gap: 16.7, gap95: 17, code: 7, card: 9 }), /^ZOOM 62: 60 pictures a second.*fast enough/);
  assert.doesNotMatch(at({ gap: 0 }), /pictures a second|Infinity/, 'a hidden window shows no pictures: judged by card and code alone');
});
test('the dearest parts come first, and small ones are left out', () => {
  assert.match(at({ saves: [['sky', 0.2], ['bridges', 2], ['ground', 11]] }), /dearest parts: ground 11\.0, bridges 2\.0 ms/);
});
test('the browser by its short name', () => {
  assert.equal(browser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'), 'Chrome 159 on Mac');
  assert.equal(browser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0'), 'Edge 159 on Windows');
  assert.equal(browser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15'), 'Safari 26.1 on Mac');
});
