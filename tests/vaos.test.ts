import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeVaos } from '../src/render/vaos';

function fake() {
  const data = new WeakMap<object, any>(), dropped: unknown[] = []; let n = 0;
  const backend = {
    isWebGLBackend: true, vaoCache: {} as Record<string, unknown>, state: { currentVAO: null as unknown, resetVertexState() { this.currentVAO = null; } }, gl: { deleteVertexArray: (v: unknown) => dropped.push(v) },
    get(o: object) { let d = data.get(o); if (!d) data.set(o, (d = {})); return d; },
    _createVao: () => ({ vao: n++ }) as unknown, _getVaoKey(l: object[]) { return l.map((a) => ':' + this.get(a).id).join(''); }, destroyAttribute(a: object) { data.delete(a); },
  };
  let id = 0;
  const make = () => { const a = {}; backend.get(a).id = id++; return a; };
  const draw = (l: object[]) => { let v = backend.get(l).vaoGPU; if (!v) { const k = backend._getVaoKey(l); v = backend.vaoCache[k]; if (!v) { v = backend._createVao(l as never); backend.vaoCache[k] = v; backend.get(l).vaoGPU = v; } } backend.state.currentVAO = v; return v; };
  freeVaos({ backend }); return { backend, make, draw, dropped };
}

test('a vertex array goes when all it was made of has gone, and a shape drawn again gets a new one', () => {
  const { backend, make, draw, dropped } = fake(), a = make(), b = make(), list = [a, b], twin = [a, b], v = draw(list);
  assert.equal(draw(twin), v); assert.equal(backend.get(twin).vaoGPU, v, 'the second user remembers it too');
  backend.destroyAttribute(a); assert.equal(dropped.length, 0); assert.equal(draw(list), v);
  backend.destroyAttribute(b); assert.deepEqual(dropped, [v]); assert.equal(Object.keys(backend.vaoCache).length, 0); assert.equal(backend.state.currentVAO, null);
  backend.get(a).id = 90; backend.get(b).id = 91;
  assert.notEqual(draw(list), v); assert.notEqual(draw(twin), v);
});
test('shapes that share their places: letting one go leaves the other alone', () => {
  const { backend, make, draw, dropped } = fake(), shared = make(), one = [make(), shared], two = [make(), shared], v1 = draw(one), v2 = draw(two);
  for (const a of one) backend.destroyAttribute(a);
  assert.deepEqual(dropped, [v1]); assert.equal(draw(two), v2);
});
test('three still has the parts this leans on', () => {
  const s = readFileSync('node_modules/three/src/renderers/webgl-fallback/WebGLBackend.js', 'utf8');
  for (const part of ['_createVao( attributes )', '_getVaoKey( attributes )', 'this.vaoCache[ vaoKey ] = vaoGPU', 'attributesData.vaoGPU', 'destroyAttribute( attribute )']) assert.ok(s.includes(part), part);
});
