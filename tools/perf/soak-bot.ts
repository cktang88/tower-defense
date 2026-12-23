// The player of soak.mjs: runs inside the page, buys and builds like the balance bot's `smart`, and looks at towers and foes now and then.
import { Spammer } from '../balance/spammer.mts';
import { DELIVERIES } from '../../src/sim/components';
import { TOTAL_WAVES } from '../../src/sim/waves';

interface Page { app: any; soak: { done: boolean; waves: number; looks: number } }
const W = window as unknown as Page, S = (W.soak = { done: false, waves: 0, looks: 0 });

/** begins to play the run that is on screen; `rest` is the break before each wave in seconds of play */
export function play(rest: number, lookEvery: number): void {
  const a = W.app, g = a.game, bot = new Spammer(g, 'smart'), byReach = new Map<number, { x: number; z: number; s: number }[]>();
  const spots = (reach: number) => {
    let out = byReach.get(reach);
    if (!out) {
      out = [];
      for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
        if (!g.canPlace(x, z)) continue;
        let s = 0;
        for (const p of g.map.paths) for (let k = 0; k < p.pts.length; k += 6) { const d = (p.pts[k] - x) ** 2 + (p.pts[k + 1] - z) ** 2; if (d < reach * reach && d > 16) s++; }
        if (s > 0) out.push({ x, z, s });
      }
      byReach.set(reach, out.sort((p, q) => q.s - p.s));
    }
    return out;
  };
  let left = rest, ticks = 0, foe = false;
  setInterval(() => {
    const r = g.run, w = g.world, busy = a.busy || !a.ui;
    ticks++;
    if (busy || S.done) return;
    // the break before the last wave is the end: a won siege has no save to compare with
    if (r.phase === 'victory' || r.phase === 'defeat' || (r.phase === 'build' && r.wave >= TOTAL_WAVES - 1)) { S.done = true; return; }
    w.lives = w.maxLives; // the siege has to last
    if (r.phase === 'build' && r.keystoneOffer) return void bot.keystone();
    if (r.phase === 'draft') return void bot.draft();
    if (r.phase === 'build') {
      if (left === rest) { bot.build((d) => spots(Math.min(15, DELIVERIES[d].range * 0.9)) as never); a.ui.render(); }
      if ((left -= 0.5) <= 0) { left = rest; g.startWave(); S.waves++; a.ui.render(); }
    } else if (ticks % 4 === 0) for (const p of g.abilities) if (r.mana >= p.cost) {
      let i = 0; for (let n = 0; n < 40 && !w.eAlive[i]; n++) i = Math.floor(Math.random() * w.eCount);
      if (w.eAlive[i]) g.castAbility(p, w.eX[i], w.eZ[i]);
      break;
    }
    // look at a tower, then a foe, each for a few seconds, and move the camera about
    const at = ticks % (lookEvery * 2), st = a.ui.state;
    if (at === 0) { const t = w.towers[(S.looks++ * 7) % Math.max(1, w.towers.length)]; if (t) { st.selected = t.id; a.rig.glide = { x: t.x, z: t.z }; a.rig.wantDist = 30 + Math.random() * 90; a.ui.render(); } }
    if (at === 8) { st.selected = null; a.ui.render(); }
    if (at === lookEvery) { for (let n = 0; n < 60; n++) { const i = Math.floor(Math.random() * w.eCount); if (w.eAlive[i]) { a.inspectFoe(i); foe = true; break; } } }
    if (at === lookEvery + 8 && foe) { a.inspector.close(); foe = false; }
    if (g.paused && !a.inspector.open) g.paused = false;
  }, 500);
}

/** how many things every list, map and set reachable from the app holds: what grows with time shows up by name */
export function lists(min = 40): Record<string, number> {
  const seen = new Set<object>(), out: Record<string, number> = {}, q: [object, string, number][] = [[W.app, 'app', 0]];
  for (let k = 0; k < q.length && k < 2e6; k++) {
    const [o, path, depth] = q[k];
    if (seen.has(o) || depth > 14 || o instanceof Node || o === window || ArrayBuffer.isView(o)) continue;
    seen.add(o);
    const put = (n: number) => { if (n >= min) out[path] = (out[path] ?? 0) + n; };
    const go = (v: unknown, name: string) => { if (v && typeof v === 'object') q.push([v as object, name, depth + 1]); };
    if (Array.isArray(o)) { put(o.length); if (typeof o[0] === 'object') for (const v of o) go(v, `${path}[]`); }
    else if (o instanceof Map) { put(o.size); for (const v of o.values()) go(v, `${path}{}`); }
    else if (o instanceof Set) { put(o.size); for (const v of o) go(v, `${path}()`); }
    else { const keys = Object.keys(o); if (keys.length >= min) put(keys.length); const many = keys.length >= 30 && o.constructor === Object; for (const key of keys) { let v: unknown; try { v = (o as Record<string, unknown>)[key]; } catch { continue; } go(v, many ? `${path}.*` : `${path}.${key}`); } }
  }
  return out;
}
/** what a shape was first drawn for: remembered here, because the thing itself may be long gone */
const first = new WeakMap<object, string>();
const called = (o: any): string => { const names: string[] = []; for (let p = o; p && names.length < 3; p = p.parent) if (p.name) names.push(p.name); return (names.reverse().join('/') || o?.type || '?').replace(/\d+/g, '#'); };
{
  const G = W.app.engine.renderer._geometries, init = G.initGeometry;
  G.initGeometry = function (ro: any) { const at = (new Error().stack ?? '').split('\n').map((l) => /at (?:async )?(\S+)/.exec(l)?.[1] ?? '').filter((f) => f && !/^(Error|_?render|compile|get|update|new|init|drawF|http|G\.|a\.frame|<anon)/i.test(f)).slice(0, 5).join('<'); first.set(ro.geometry, `${called(ro.object)} [${at}]`); return init.call(this, ro); };
}
/** what the renderer still holds, by the name of the thing it was drawn for: shapes, pictures, and draws in the last frame */
export function held(): Record<string, number> {
  const r = W.app.engine.renderer, out: Record<string, number> = {}, name = new Map<object, string>();
  for (const o of r._objects._renderObjects ?? []) if (o?.geometry) name.set(o.geometry, called(o.object));
  const inScene = new Set<object>();
  W.app.engine.scene.traverse((o: any) => { if (o.geometry) { inScene.add(o.geometry); if (!name.has(o.geometry)) name.set(o.geometry, called(o)); } });
  for (const g of r._geometries._geometryDisposeListeners.keys()) { const k = `shape ${inScene.has(g) ? '' : '(not in scene) '}${first.get(g) ?? name.get(g) ?? `${g.name || 'unnamed'} ${Object.keys(g.attributes).join()} ${g.attributes.position?.count ?? ''}`}`; out[k] = (out[k] ?? 0) + 1; }
  // megabytes by group; places shared between shapes count once
  const mb = new Map<string, number>(), counted = new Set<object>();
  for (const g of r._geometries._geometryDisposeListeners.keys()) {
    const k = (first.get(g) ?? name.get(g) ?? 'unnamed').replace(/ \[.*/, '').replace('Shadow Map', '').split('/').filter((q) => q && !/^ *\[/.test(q))[0] ?? '?';
    for (const a of [...Object.values(g.attributes) as any[], g.index]) { const d = a?.data ?? a; if (!d?.array || counted.has(d.array.buffer)) continue; counted.add(d.array.buffer); mb.set(k, (mb.get(k) ?? 0) + d.array.byteLength / 1e6); }
  }
  for (const [k, v] of mb) if (v > 0.1) out[`MB ${k}`] = +v.toFixed(1);
  let all = 0, seen = 0; W.app.engine.scene.traverse(() => { all++; }); W.app.engine.scene.traverseVisible(() => { seen++; });
  out['scene objects'] = all; out['scene objects visible'] = seen; out['draws'] = r.info.render.drawCalls;
  return out;
}
/** what two seconds of calm cost: draws and uploads a frame, by the thing drawn and by the values that changed */
export async function calm(): Promise<Record<string, number>> {
  const a = W.app, r = a.engine.renderer, b = r.backend, B = r._bindings, G = r._geometries, out: Record<string, number> = {};
  const add = (k: string, n = 1) => { out[k] = (out[k] ?? 0) + n; };
  let ro: any = null, changed: string[] = [], calls = 0;
  const who = () => ro ? `${called(ro.object)} ${ro.material.name || ro.material.type}` : 'nobody';
  const keep = { draw: b.draw, binding: b.updateBinding, attribute: b.updateAttribute, bind: B.updateForRender, geo: G.updateForRender };
  b.draw = function (o: any, info: any) { add(`draw ${called(o.object)} ${o.material.name || o.material.type}`); return keep.draw.call(this, o, info); };
  B.updateForRender = function (o: any) { ro = o; try { return keep.bind.call(this, o); } finally { ro = null; } };
  G.updateForRender = function (o: any) { ro = o; try { return keep.geo.call(this, o); } finally { ro = null; } };
  let proto: any = null, byType: any = null;
  for (const o of r._objects._renderObjects ?? []) for (const g of o?._bindings ?? []) for (const q of g.bindings) if (!proto && q.updateByType) { proto = q; while (!Object.prototype.hasOwnProperty.call(proto, 'updateByType')) proto = Object.getPrototypeOf(proto); }
  if (proto) { byType = proto.updateByType; proto.updateByType = function (u: any) { const hit = byType.call(this, u); if (hit) changed.push(u.nodeUniform?.node?.name || u.nodeUniform?.node?.scope || u.nodeUniform?.node?.type || u.name); return hit; }; }
  b.updateBinding = function (q: any) { add(`block ${q.name} | ${who()} | ${changed.slice(0, 5).join()}${changed.length > 5 ? ` +${changed.length - 5}` : ''}`); changed = []; return keep.binding.call(this, q); };
  b.updateAttribute = function (q: any) {
    const at = q.data ?? q, names = Object.entries(ro?.geometry?.attributes ?? {}).filter(([, v]: any) => (v.data ?? v) === at || v === q).map(([k]) => k).join();
    add(`list ${names || (ro?.geometry?.index === q ? 'index' : 'storage')} | ${who()}`); return keep.attribute.call(this, q);
  };
  const P = WebGL2RenderingContext.prototype, sub = P.bufferSubData;
  (P as any).bufferSubData = function (...q: any[]) { calls++; return (sub as any).apply(this, q); };
  const L = (window as any).__ms, f0 = L.length;
  await new Promise((q) => setTimeout(q, 2000));
  b.draw = keep.draw; b.updateBinding = keep.binding; b.updateAttribute = keep.attribute; B.updateForRender = keep.bind; G.updateForRender = keep.geo; P.bufferSubData = sub; if (proto) proto.updateByType = byType;
  const n = Math.max(1, L.length - f0);
  for (const k in out) out[k] = +(out[k] / n).toFixed(2);
  out['uploads'] = +(calls / n).toFixed(1); out['paused'] = Number(!!a.game.paused); out['all draws'] = +Object.entries(out).filter(([k]) => k.startsWith('draw ')).reduce((x, [, v]) => x + v, 0).toFixed(0);
  return out;
}
Object.assign(W.soak, { play, lists, held, calm });
