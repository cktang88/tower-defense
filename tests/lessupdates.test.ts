// lessUpdates() must leave every value as three's own way does, with far fewer visits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { lessUpdates } from '../src/render/lessupdates';
const X = THREE as any; (globalThis as any).ImageBitmap ??= class {};

function run(less: boolean) {
  const log: string[] = [], frame = new X.NodeFrame(); let visits = 0;
  const un = frame.updateNode; frame.updateNode = function (n: any) { visits++; un.call(this, n); };
  const u = (type: 'Object' | 'Render' | 'Frame', name: string) => { const n = X.TSL.uniform(0); n[`on${type}Update`]((f: any) => { log.push(`${name} ${f.object.name}`); return f.object.k; }); return n; };
  const tex = new THREE.Texture(), node = X.TSL.texture(tex, X.TSL.vec2(0)); node._flipYUniform = X.TSL.uniform(false); node.updateType = 'object';
  let ready = false; const late = new X.Node('float'); late.updateType = 'render'; late.update = (f: any) => { log.push(`late ${f.object.name}`); if (!ready) { ready = true; return false; } return true; };
  const light = { bias: 0 }, bias = X.TSL.reference('bias', 'float', light), depth = X.TSL.materialReference('m', 'float'), mine = X.TSL.reference('k', 'float'); for (const n of [bias, depth, mine]) { n.reference = n.object ?? { m: 0, k: 0 }; n.setNodeType('float'); }
  const st = { updateNodes: [u('Object', 'own'), u('Render', 'pass'), u('Frame', 'frame'), node, late, bias, depth, mine] };
  const nodes: any = { getNodeFrameForRender(o: any) { frame.object = o.object; frame.material = o.material; return frame; }, updateForRender(o: any) { const f = this.getNodeFrameForRender(o); for (const n of o.getNodeBuilderState().updateNodes) f.updateNode(n); } };
  if (less) lessUpdates({ _nodes: nodes });
  const A = { m: 1 }, B = { m: 2 }, values: unknown[] = [];
  let k = 0;
  for (let fr = 1; fr <= 3; fr++) for (let pass = 0; pass < 2; pass++) {
    frame.frameId = fr; frame.renderId = fr * 10 + pass;
    light.bias = frame.renderId;
    if (pass) (tex as any).isRenderTargetTexture = fr === 2; // a setting changed between passes
    for (const m of [A, A, A, B, B, A]) { k++; nodes.updateForRender({ object: { name: `o${k}`, k }, material: m, getNodeBuilderState: () => st }); values.push(st.updateNodes.slice(0, 3).map((n: any) => n.value), node._flipYUniform.value, bias.node.value, depth.node.value, mine.node.value); }
  }
  return { log, values, visits };
}

test('the same values and the same updates, fewer visits', () => {
  const a = run(false), b = run(true);
  assert.deepEqual(b.values, a.values); assert.deepEqual(b.log, a.log);
  assert.ok(b.visits < a.visits * 0.75, `${b.visits} of ${a.visits} visits`);
});
test('three still has what it builds on', async () => {
  assert.equal(typeof X.NodeFrame.prototype._getMaps, 'function'); assert.equal(typeof X.TextureNode.prototype.updateReference, 'function'); assert.equal(THREE.REVISION.split('.')[0], '186', 'look at NodeManager.updateForRender again');
});

// What a shader reads at a draw is what counts. three shares nodes between shaders (one for every material's opacity), and a shadow or a
// reflection is drawn in the middle of another pass: so random draws of shaders that share nodes, with passes inside passes.
test('every draw reads what it would read the usual way, whatever was drawn in between', () => {
  const play = (less: boolean): unknown[] => {
    let r = 11; const rnd = (n: number): number => (r = (r * 16807) % 2147483647) % n;
    const frame = new X.NodeFrame(), read: unknown[] = [];
    const cam = X.TSL.uniform(0).onRenderUpdate((f: any) => f.camera), time = X.TSL.uniform(0).onFrameUpdate((f: any) => f.frameId), own = X.TSL.uniform(0).onObjectUpdate((f: any) => f.object.k);
    const mats = [{ opacity: 1 }, { opacity: 0.5 }, { opacity: 0.2 }], opacity = X.TSL.materialReference('opacity', 'float'), fixed = X.TSL.materialReference('opacity', 'float', mats[2]), all = [cam, time, own, opacity, fixed];
    opacity.reference = mats[0]; opacity.setNodeType('float'); fixed.setNodeType('float');
    const states = [all, [cam, opacity], [time, own, opacity], [cam, own, fixed]].map((updateNodes) => ({ updateNodes }));
    const nodes: any = { getNodeFrameForRender(o: any) { frame.object = o.object; frame.material = o.material; return frame; }, updateForRender(o: any) { const f = this.getNodeFrameForRender(o); for (const n of o.getNodeBuilderState().updateNodes) f.updateNode(n); } };
    if (less) lessUpdates({ _nodes: nodes });
    let calls = 0, k = 0;
    const pass = (depth: number): void => {
      const was = [frame.renderId, frame.camera]; frame.renderId = ++calls; frame.camera = calls * 100;
      for (let d = 0; d < 12; d++) {
        if (depth < 2 && rnd(6) === 0) pass(depth + 1);
        const s = states[rnd(4)], m = mats[rnd(3)]; if (rnd(20) === 0) m.opacity = rnd(100) / 100;
        nodes.updateForRender({ object: { k: ++k }, material: m, getNodeBuilderState: () => s });
        read.push(s.updateNodes.map((n: any) => (n.node ?? n).value).join());
      }
      [frame.renderId, frame.camera] = was;
    };
    for (let fr = 1; fr <= 40; fr++) { frame.frameId = fr; pass(0); pass(0); }
    return read;
  };
  assert.deepEqual(play(true), play(false));
});
