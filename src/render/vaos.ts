// three's WebGL2 way of drawing (0.186) keeps every vertex array object it ever made. Each one keeps its buffers alive, deleted or not, so
// tower models that were let go stayed on the card. Here one goes when everything it was made of has gone. Not sooner: shapes that share
// their places (instances.ts) go on being drawn from the old object after one of them is let go. WebGPU has no such objects.
interface Data { id?: number; vaoGPU?: unknown }
interface Backend {
  isWebGLBackend?: boolean; gl: { deleteVertexArray(v: unknown): void }; state: { currentVAO: unknown; resetVertexState(): void };
  vaoCache: Record<string, unknown>; get(o: object): Data;
  _createVao(attributes: object[]): unknown; _getVaoKey(attributes: object[]): string; destroyAttribute(a: object): void;
}
interface Vao { key: string; gpu: unknown; left: Set<number>; lists: object[][] }

export function freeVaos(renderer: { backend: unknown }): void {
  const b = renderer.backend as Backend;
  if (!b.isWebGLBackend) return;
  const using = new Map<number, Set<Vao>>(), byKey = new Map<string, Vao>();
  const key = b._getVaoKey, create = b._createVao, destroy = b.destroyAttribute;
  b._getVaoKey = function (list) {
    const k = key.call(this, list), v = byKey.get(k);
    // three looks the key up again in every draw for all but the first to use it: remembered, that text is written once
    if (v) { const d = this.get(list); if (d.vaoGPU === undefined) { d.vaoGPU = v.gpu; v.lists.push(list); } }
    return k;
  };
  b._createVao = function (list) {
    const gpu = create.call(this, list), v: Vao = { key: key.call(this, list), gpu, left: new Set(), lists: [list] };
    for (const a of list) { const id = this.get(a).id; if (id === undefined) continue; v.left.add(id); let s = using.get(id); if (!s) using.set(id, (s = new Set())); s.add(v); }
    byKey.set(v.key, v);
    return gpu;
  };
  b.destroyAttribute = function (a) {
    const id = this.get(a).id;
    destroy.call(this, a);
    const users = id === undefined ? undefined : using.get(id);
    if (!users) return;
    using.delete(id!);
    for (const v of users) {
      v.left.delete(id!);
      if (v.left.size) continue;
      if (this.state.currentVAO === v.gpu) this.state.resetVertexState();
      for (const l of v.lists) { const d = this.get(l); if (d.vaoGPU === v.gpu) d.vaoGPU = undefined; }
      this.gl.deleteVertexArray(v.gpu); delete this.vaoCache[v.key]; byKey.delete(v.key);
    }
  };
}
