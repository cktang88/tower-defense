// Before each draw three (0.186) goes through every value its shader reads, about a hundred a draw and 12,000 a frame here. Most need no look:
// what is worked out once a pass was so at the first draw, and what belongs to a texture, a light or the material cannot differ between two draws of it.
// Here a shader's list is gone through whole at its first draw in a pass and whenever the material changes; between those only the values that belong to
// the object. A node with an update or a reference of its own is left to three's way.
// by name: `import * as THREE` read as a table keeps all of three in the download (+37 kB)
import { Node, TextureNode, ReferenceNode, MaterialReferenceNode } from 'three/webgpu';

type N = { updateType: string; update: unknown; updateReference(f: Frame): object; isTextureNode?: boolean; isMaterialReferenceNode?: boolean; object?: object | null };
interface Maps { renderId: number; frameId: number }
interface Frame { renderId: number; frameId: number; updateMap: WeakMap<object, Maps>; updateNode(n: N): void; _getMaps(m: WeakMap<object, Maps>, ref: object): Maps }
interface Drawn { material: object; getNodeBuilderState(): State }
interface State { updateNodes: N[] }
interface Nodes { getNodeFrameForRender(o: Drawn): Frame; updateForRender(o: Drawn): void }
interface Split { nodes: N[]; length: number; own: N[]; render: number; frame: number; material: object | null }

const proto = (c: unknown): N => (c as { prototype: N }).prototype;
const plain = proto(Node).updateReference, texUpdate = proto(TextureNode).update, texRef = proto(TextureNode).updateReference;
const refUpdate = proto(ReferenceNode).update, refRef = proto(ReferenceNode).updateReference, matRef = proto(MaterialReferenceNode).updateReference;
/** done for all once its first draw in a pass is? */
const settled = (n: N): boolean => (n.isTextureNode === true && n.update === texUpdate && n.updateReference === texRef)
  || (n.update === refUpdate && ((n.updateReference === refRef && !!n.object) || n.updateReference === matRef)) // a value of a light, or of the material 
  || ((n.updateType === 'render' || n.updateType === 'frame') && n.updateReference === plain);

export function lessUpdates(renderer: { _nodes?: unknown }): void {
  const m = renderer._nodes as Nodes, of = new WeakMap<State, Split>();
  m.updateForRender = function (o) {
    const f = this.getNodeFrameForRender(o), st = o.getNodeBuilderState(), all = st.updateNodes;
    let s = of.get(st);
    if (!s || s.nodes !== all || s.length !== all.length) of.set(st, (s = { nodes: all, length: all.length, own: all.filter((n) => !settled(n)), render: -1, frame: -1, material: null }));
    if (s.render === f.renderId && s.frame === f.frameId && s.material === o.material) { const own = s.own; for (let i = 0; i < own.length; i++) f.updateNode(own[i]); return; }
    let done = true;
    for (let i = 0; i < all.length; i++) {
      const n = all[i]; f.updateNode(n);
      // an update that says "not yet" (returns false) is asked again at the next draw
      if (n.updateType === 'render') done &&= f._getMaps(f.updateMap, n.updateReference(f)).renderId === f.renderId;
      else if (n.updateType === 'frame') done &&= f._getMaps(f.updateMap, n.updateReference(f)).frameId === f.frameId;
    }
    s.render = done ? f.renderId : -1; s.frame = f.frameId; s.material = o.material;
  };
}
