import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchBytes, net } from '../src/load/net';

const real = globalThis.fetch;
const answer = (f: (n: number) => Response | Error) => { let n = 0; globalThis.fetch = (async () => { const r = f(++n); if (r instanceof Error) throw r; return r; }) as typeof fetch; return () => n; };
test.after(() => { globalThis.fetch = real; });

test('a dropped connection is tried again, and the bytes are counted once', async () => {
  const tries = answer((n) => (n < 3 ? new TypeError('network') : new Response(new Uint8Array([1, 2, 3]))));
  const before = net.bytes;
  assert.deepEqual([...new Uint8Array(await fetchBytes('a', [1, 1, 1]))], [1, 2, 3]);
  assert.equal(tries(), 3); assert.equal(net.bytes - before, 3); assert.equal(net.active, 0);
});
test('a server error is tried again, a missing file is not, and giving up is remembered', async () => {
  let tries = answer((n) => (n < 2 ? new Response('', { status: 503 }) : new Response('ok')));
  await fetchBytes('b', [1]); assert.equal(tries(), 2);
  tries = answer(() => new Response('', { status: 404 }));
  await assert.rejects(fetchBytes('c', [1, 1]), /404/); assert.equal(tries(), 1);
  tries = answer(() => new TypeError('network'));
  await assert.rejects(fetchBytes('d', [1, 1])); assert.equal(tries(), 3);
  assert.deepEqual(net.failed, ['c', 'd']); assert.equal(net.active, 0);
});
test('a stream that breaks half way is not counted twice', async () => {
  answer((n) => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); if (n < 2) c.error(new Error('cut')); else c.close(); } })));
  const before = net.bytes;
  assert.equal((await fetchBytes('e', [1])).byteLength, 10); assert.equal(net.bytes - before, 10);
});
