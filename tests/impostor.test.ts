import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOD0_SIZE_PER_100M, LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M } from '../src/render/horde/levels';

test('a foe is a full mesh, a crowd mesh, a far mesh, then a quad as it gets smaller, and never a quad at the default zoom', () => {
  assert.ok(LOD0_SIZE_PER_100M > LOD2_SIZE_PER_100M && LOD2_SIZE_PER_100M > QUAD_SIZE_PER_100M);
  // the smallest foe with its size boost is about 1.3 m; a tall one 2 m
  assert.ok((2 * 100) / QUAD_SIZE_PER_100M > 45, "a foe is a mesh when the camera is close");
  assert.ok((2 * 100) / QUAD_SIZE_PER_100M < 120, 'everything common is a quad by zoom 120');
  assert.ok(fs.existsSync('src/render/horde/impostor.ts'));
});

test('no foe reaches the border of its cell in the crowd picture: it would be cut off, and its hand would show beside its neighbour', async () => {
  const { installGlobals, fakeCanvas } = await import('../tools/lightrender/env.mts'); installGlobals();
  const THREE: any = await import('three/webgpu'), { loadHordeAssetsNode } = await import('../tools/horde/assets-node.mts'), { HordeRenderer } = await import('../src/render/horde/index');
  const r = new THREE.WebGPURenderer({ canvas: fakeCanvas(64, 64), antialias: false }); await r.init();
  const h: any = new HordeRenderer({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: r, quality: 'high', time: { value: 0 } } as any, { assets: false });
  const a = await loadHordeAssetsNode(); h.useAssets(a.models, a.anim);
  assert.ok(h.far.pending > 5); while (h.far.pending) h.far.bake(r);
  const rt = h.far.colour, W = rt.width, H = rt.height, C = 56, px = await r.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
  h.far.dispose(); r.dispose(); r.backend.device.destroy(); // an open device keeps the process alive
  let drawn = 0; const cut = new Set<string>();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (px[y * row + x * 4 + 3] <= 107) continue; // less than that is a faint edge
    drawn++; const i = x % C, j = y % C;
    if (i === 0 || j === 0 || i === C - 1 || j === C - 1) { const c = Math.floor(x / C), l = Math.floor((H - 1 - y) / C); cut.add(`kind ${Math.floor(l / 20) * 4 + Math.floor(c / 16)}, heading ${c % 16}, row ${l % 20}`); } // read back upside down
  }
  assert.ok(drawn > 1e5, 'the picture is empty');
  assert.deepEqual([...cut], [], 'cells whose foe touches the border: widen SPAN in impostor.ts');
});
