import test from 'node:test';
import assert from 'node:assert/strict';
import { fitZoom, smallForge, upright, ROOM } from '../src/ui/scale';

test('the interface keeps the size the player chose wherever it fits, and always has the room it is laid out for', () => {
  for (const z of [0.85, 1, 1.15, 1.3]) for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) assert.equal(fitZoom(z, w, h), z, `${w}x${h} at ${z}`);
  for (const [w, h] of [[844, 390], [667, 375], [932, 430], [1024, 768], [390, 844]]) for (const z of [0.85, 1.3]) {
    const f = fitZoom(z, w, h);
    assert.ok(w / f >= ROOM.w - 0.01 && h / f >= ROOM.h - 0.01, `${w}x${h}: ${w / f} x ${h / f}`);
  }
  assert.equal(fitZoom(1, 3840, 2160), 1.5);
});

test('only a narrow screen held upright is asked to turn', () => {
  assert.ok(upright(390, 844));
  for (const [w, h] of [[844, 390], [768, 1024], [1280, 720]]) assert.ok(!upright(w, h));
});

test('the Forge on a phone: words of 15 px are at least 12 on the screen, and a computer keeps the usual page', () => {
  const at = (w: number, h: number) => { const z = fitZoom(1, w, h); return smallForge(w, h, z * Math.min(1, w / z / 1280, h / z / 720)); };
  for (const [w, h] of [[844, 390], [932, 430], [896, 414], [812, 375]]) assert.ok(at(w, h) * 15 >= 12 - 0.01, `${w}x${h}: ${(at(w, h) * 15).toFixed(1)}`);
  for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 768]]) assert.equal(at(w, h), 0, `${w}x${h}`);
});
