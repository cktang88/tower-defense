// Before each draw three (0.186) goes through every value its shader reads, about a hundred a draw and 12,000 a frame here. Most need no look:
// what is worked out once a pass was so at the first draw, and what belongs to a texture or a light cannot differ between two draws of it.
// Here a shader's list is gone through whole at its first draw in a pass, whenever the material changes, and again when another pass was drawn in
// between (a shadow or a reflection inside a pass leaves its own camera in the shared nodes). Between those only the values that may differ: the
// object's, and the material's, whose nodes (one for every opacity) three shares between shaders. A node with an update or a reference of its own is left to three's way.
// by name: `import * as THREE` read as a table keeps all of three in the download (+37 kB)
import { Node, TextureNode, ReferenceNode } from 'three/webgpu';

type N = { updateType: string; update: unknown; updateReference(f: Frame): object; isTextureNode?: boolean; object?: object | null };
interface Maps { renderId: number; frameId: number }
interface Frame { renderId: number; frameId: number; updateMap: WeakMap<object, Maps>; updateNode(n: N): void; _getMaps(m: WeakMap<object, Maps>, ref: object): Maps }
interface Drawn { material: object; getNodeBuilderState(): State }
interface State { updateNodes: N[] }
interface Nodes { getNodeFrameForRender(o: Drawn): Frame; updateForRender(o: Drawn): void }
interface Split { nodes: N[]; length: number; own: N[]; run: number; material: object | null }

const proto = (c: unknown): N => (c as { prototype: N }).prototype;
const plain = proto(Node).updateReference, texUpdate = proto(TextureNode).update, texRef = proto(TextureNode).updateReference;
const refUpdate = proto(ReferenceNode).update, refRef = proto(ReferenceNode).updateReference;
/** done for all once its first draw in a pass is? */
const settled = (n: N): boolean => (n.isTextureNode === true && n.update === texUpdate && n.updateReference === texRef)
  || (n.update === refUpdate && n.updateReference === refRef && !!n.object) // a value of a light
  || ((n.updateType === 'render' || n.updateType === 'frame') && n.updateReference === plain);

export function lessUpdates(renderer: { _nodes?: unknown }): void {
  const m = renderer._nodes as Nodes, of = new WeakMap<State, Split>();
  let render = -1, frame = -1, run = 0; // a run: draws of one pass with no other pass in between
  m.updateForRender = function (o) {
    const f = this.getNodeFrameForRender(o), st = o.getNodeBuilderState(), all = st.updateNodes;
    if (f.renderId !== render || f.frameId !== frame) { render = f.renderId; frame = f.frameId; run++; }
    let s = of.get(st);
    if (!s || s.nodes !== all || s.length !== all.length) of.set(st, (s = { nodes: all, length: all.length, own: all.filter((n) => !settled(n)), run: -1, material: null }));
    if (s.run === run && s.material === o.material) { const own = s.own; for (let i = 0; i < own.length; i++) f.updateNode(own[i]); return; }
    let done = true;
    for (let i = 0; i < all.length; i++) {
      const n = all[i]; f.updateNode(n);
      // an update that says "not yet" (returns false) is asked again at the next draw
      if (n.updateType === 'render') done &&= f._getMaps(f.updateMap, n.updateReference(f)).renderId === f.renderId;
      else if (n.updateType === 'frame') done &&= f._getMaps(f.updateMap, n.updateReference(f)).frameId === f.frameId;
    }
    s.run = done ? run : -1; s.material = o.material;
  };
}
