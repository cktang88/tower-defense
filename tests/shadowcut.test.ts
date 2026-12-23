import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { solid, solidShadows } from '../src/render/shadowcut';

test('the shadow map leaves the colour of solid materials out, and only of those', () => {
  const asked: unknown[] = [], r = { _getShadowNodes: (m: any) => { asked.push(m.colorNode); return m; } };
  solidShadows(r as any);
  const m = new THREE.MeshStandardNodeMaterial(), c = (m.colorNode = vec3(1, 0, 0) as any);
  r._getShadowNodes(m);
  assert.equal(asked[0], null); assert.equal(m.colorNode, c, 'the material keeps its colour');
  m.alphaTest = 0.5; assert.ok(!solid(m)); r._getShadowNodes(m); assert.equal(asked[1], c);
  m.alphaTest = 0; m.transparent = true; assert.ok(!solid(m));
});

test('three still asks where we listen', () => assert.equal(typeof (THREE.WebGPURenderer.prototype as any)._getShadowNodes, 'function'));

test('who cuts holes inside its colour says so to the shadow map too', () => {
  for (const f of readdirSync('src/render', { recursive: true }) as string[]) if (f.endsWith('.ts')) {
    const s = readFileSync(`src/render/${f}`, 'utf8');
    if (/\bDiscard\(\)/.test(s)) assert.match(s, /maskShadowNode/, `${f}: Discard() without a maskShadowNode (render/shadowcut.ts)`);
  }
});
