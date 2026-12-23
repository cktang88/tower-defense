import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { trimThree } from '../tools/three-trim.mjs';

test('the renderer is built without headset support, and still gets the answers it asks for', () => {
  const src = fs.readFileSync('node_modules/three/build/three.webgpu.js', 'utf8'), out = trimThree(src);
  assert.ok(src.length - out.length > 30000);
  const body = /class XRManager extends EventDispatcher \{[\s\S]*?\n\}\n/.exec(out)![0];
  const xr = new (new Function('EventDispatcher', `return ${body}`)(class {}))();
  assert.equal(xr.enabled, false); assert.equal(xr.isPresenting, false); assert.equal(xr.getEnvironmentBlendMode(), undefined);
  assert.throws(() => trimThree(src.replace('this.xr.isPresenting', 'this.xr.somethingNew')), /somethingNew/);
  for (const f of fs.readdirSync('src', { recursive: true }) as string[]) if (f.endsWith('.ts')) assert.ok(!/\.xr\b/.test(fs.readFileSync(`src/${f}`, 'utf8')), `${f} uses the headset support that tools/three-trim.mjs leaves out`);
});
