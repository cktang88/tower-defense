// How much of the enemies the player sees on a battlefield: a real wave is drawn with and without the land (ground, trees, bridges), and
// the enemies' pixels are counted in both. Bridges stay shut here unless OPEN=1; in the game they open over those who walk below while nobody is on top.
//   LAYOUT=6 node --import tsx tools/maps/seen.mts [seconds=45,75,105]        one line per moment and zoom (62, 120), looking at the thickest crowd
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
installGlobals();
const THREE = await import('three/webgpu');
const { stage } = await import('../lightrender/stage.mts');
const W = 960, H = 540, times = (process.argv[2] ?? '45,75,105').split(',').map(Number);
const s = await stage(THREE, { wave: 9, seed: 3, seconds: times[0], w: W, h: H }), { w, scene, camera, horde } = s, h = horde as any;
w.lives = w.maxLives = 1e6;
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await renderer.init();
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
s.fx.group.visible = false; for (const k of ['blobs', 'bars', 'shield', 'dust']) h[k].mesh.visible = false; h.status.pool.mesh.visible = false;
const crowd = h.group as { visible: boolean }, land = scene.children.filter((o) => !(o as any).isLight && o !== h.group && o.name !== 'LampField' && o.type !== 'LampField');
const shoot = async () => { renderer.setRenderTarget(rt); renderer.render(scene, camera); return (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H)) as Uint8Array; };
const count = async () => { crowd.visible = true; const a = await shoot(); crowd.visible = false; const b = await shoot(); crowd.visible = true; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++; return n; };
const { heightAt } = await import('../../src/sim/map.ts');
if (process.env.OPEN) for (let i = 0; i < 4; i++) (s as any).env?.setDeckClear(i, 1);
let now = times[0];
for (const t of times) {
  if (t > now) { for (let k = 0; k < (t - now) * 30; k++) { s.game.update(1 / 30); w.drain(); } now = t; }
  const cell = new Map<string, number[]>(); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0 && Math.max(Math.abs(w.eX[i]), Math.abs(w.eZ[i])) < 80) { const k = `${Math.floor(w.eX[i] / 9)},${Math.floor(w.eZ[i] / 9)}`, c = cell.get(k) ?? [0, 0, 0]; c[0]++; c[1] += w.eX[i]; c[2] += w.eZ[i]; cell.set(k, c); }
  const best = [...cell.values()].sort((a, b) => b[0] - a[0])[0]; if (!best) break;
  const x = best[1] / best[0], z = best[2] / best[0], y = Math.max(0, heightAt(s.game.map, x, z)), kept = land.map((o) => o.visible);
  for (const d of [62, 120]) {
    camera.position.set(x, y + Math.sin(0.98) * d, z + Math.cos(0.98) * d); camera.lookAt(x, y, z); camera.updateMatrixWorld(); s.draw(1 / 60, []); 
    s.fx.group.visible = false; for (const k of ['blobs', 'bars', 'shield', 'dust']) h[k].mesh.visible = false; h.status.pool.mesh.visible = false;
    const seen = await count(); land.forEach((o) => { o.visible = false; }); const all = await count(); land.forEach((o, k) => { o.visible = kept[k]; });
    console.log(`layout ${s.game.map.layout} ${t} s zoom ${d} at ${x.toFixed(0)},${z.toFixed(0)}: ${seen} of ${all} enemy pixels seen, ${((100 * seen) / Math.max(1, all)).toFixed(0)}%`);
  }
}
