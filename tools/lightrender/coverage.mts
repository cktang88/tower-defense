// The rule for every effect on a crowd: at zoom 62 in a packed late-wave lane, effects cover at most about a third of
// the monsters' visible area. Statues and bosses do not count: the first are ice by design, the second carry more.
//   node --import tsx tools/lightrender/coverage.mts [case,case]        exits 1 when a case is over LIMIT
// How: a real wave (stage.mts) is drawn twice on black, without and with every effect of ElementFx and StatusFx. The
// first picture gives the monster pixels; a pixel is covered when an effect moved it by more than 40 of 255.
import { installGlobals, fakeCanvas } from './env.mts';
installGlobals();
const THREE = await import('three/webgpu');
const { stage } = await import('./stage.mts');
const { PNG } = await import('pngjs'); const fs = await import('node:fs');

export const LIMIT = 0.36; // "about a third"
const W = 1280, H = 720, WAVE = Number(process.env.WAVE ?? 19);
const s = await stage(THREE, { wave: WAVE, seed: Number(process.env.SEED ?? 3), seconds: Number(process.env.SEC ?? 24), env: false, w: W, h: H });
const { w, horde, fx, scene, camera } = s, h = horde as any;
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await renderer.init();
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });

const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const near: number[] = [], t = new THREE.Vector3();
for (let i = 0; i < w.eCount; i++) {
  if (!w.eAlive[i]) { w.eDying[i] = 0; continue; }
  if (ENEMY_TYPES[w.eType[i]].mass >= 20 || w.eStatue[i]) { w.eAlive[i] = 0; continue; }
  t.set(w.eX[i], w.eY[i] + 1, w.eZ[i]).project(camera); if (Math.abs(t.x) < 1.05 && Math.abs(t.y) < 1.05) near.push(i);
}
const { crowd } = await import('../../src/render/horde/crowd.ts');
const FIELDS = ['eBurn', 'eChill', 'ePoison', 'eShock', 'eGrav', 'eBleedN', 'eCurse', 'eVuln', 'eTrait', 'eCarry', 'eFury', 'eRewound', 'eFrozen', 'eAffix'];
const all = (f: string, v: number, share = 1) => near.forEach((i, n) => { if ((n * 0.618034) % 1 < share) w[f][i] = v; });
const under = (f: (k: number) => void) => { for (const i of near) { const k = w.surface.cell(w.eX[i], w.eZ[i]); if (k >= 0) f(k); } };
const CASES: Record<string, () => void> = {
  // everything of one kind at once: worse than the game ever gets
  burn: () => { all('eBurn', 3); under((k) => w.surface.ignite(k, 1, 1)); },
  chill: () => { all('eChill', 5); under((k) => w.surface.glaze(k, 1)); },
  venom: () => { all('ePoison', 6); under((k) => w.surface.shed(k, 1, 9, 1)); },
  shock: () => all('eShock', 0.5),
  gravity: () => all('eGrav', 0.5),
  steam: () => under((k) => { w.surface.glaze(k, 1); w.surface.ignite(k, 1, 1); }),
  bleed: () => all('eBleedN', 8), curse: () => all('eCurse', 8),
  fury: () => all('eFury', 4), looters: () => all('eCarry', 20, 0.25), rewound: () => all('eRewound', 1),
  // half the road in gear is the most a wave carries; shields go to one in four
  ...Object.fromEntries(['wet-hide', 'grit-boots', 'insulated', 'chained', 'plague-doctor', 'anchored', 'tithe-taker'].map((n, k) => [n, () => all('eTrait', k + 1, 0.5)])),
  'shield-wall': () => all('eTrait', 8, 0.25),
  resist: () => all('eTrait', 1, 0.5), // gear and the cue that it held
  // one bearer in fourteen, smoke over 4 m round each
  smoke: () => { const S: any = w.surface; S.airOut();
    near.forEach((i, n) => { if (n % 14) return; w.eTrait[i] = 9; for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) if (x * x + z * z <= 16) { const k = S.cell(w.eX[i] + x, w.eZ[i] + z); if (k >= 0) { S.smoke[k] = S.smokeTick; S.smokeCells++; } } }); },
  // what a mixed defence does to a lane
  battle: () => { all('eBurn', 3, 0.35); all('eChill', 3, 0.3); all('ePoison', 4, 0.3); all('eShock', 0.4, 0.15); all('eTrait', 2, 0.35); all('eFury', 4, 0.1); all('eCarry', 10, 0.05); near.slice(0, near.length >> 2).forEach((i) => w.surface.ignite(w.surface.cell(w.eX[i], w.eZ[i]), 1, 1)); },
};
const clear = () => { w.surface.airOut(); for (const f of FIELDS) w[f].fill(0); for (const k of w.surface.active) w.surface.clearCell(k); w.surface.reset(); fx.setWorld(s.game.map); w.piles.length = 0; };
const shoot = async (effects: boolean) => {
  fx.group.visible = effects; h.status.pool.mesh.visible = effects && h.status.pool.count > 0;
  const gf = scene.getObjectByName('element-ground'); if (gf) gf.visible = effects;
  for (const p of [h.blobs, h.bars, h.shield, h.dust]) p.mesh.visible = false;
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  return (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H)) as Uint8Array;
};
const S = new Uint8Array(256).map((_, i) => { const v = i / 255; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
// cases that need events every tick: six foes a tick shrug off a blow, the most the sim reports
let tick = 0;
const EVENTS: Record<string, () => any[]> = { resist: () => Array.from({ length: 6 }, () => { const i = near[(tick += 7) % near.length]; return { t: 'resist', x: w.eX[i], y: w.eY[i] + 1.5, z: w.eZ[i], element: 'fire' }; }) };
const settle = (name: string) => { for (let k = 0; k < 40; k++) s.draw(k < 39 ? 1 / 30 : 1e-4, EVENTS[name]?.() ?? []); };
let bad = 0;
const pick = process.argv[2]?.split(',') ?? Object.keys(CASES);
for (const name of pick) {
  clear(); CASES[name](); settle(name);
  const A = (await shoot(false)).slice(), B = await shoot(true);
  let mon = 0, cov = 0;
  const png = process.env.OUT ? new PNG({ width: W, height: H }) : null;
  for (let q = 0; q < A.length; q += 4) {
    const on = A[q] + A[q + 1] + A[q + 2] > 3;
    if (on) { mon++; if (Math.max(Math.abs(S[A[q]] - S[B[q]]), Math.abs(S[A[q + 1]] - S[B[q + 1]]), Math.abs(S[A[q + 2]] - S[B[q + 2]])) > 40) cov++; }
    if (png) { for (let c = 0; c < 3; c++) png.data[q + c] = S[B[q + c]]; png.data[q + 3] = 255; }
  }
  if (png) fs.writeFileSync(`${process.env.OUT}-${name}.png`, PNG.sync.write(png));
  const r = cov / Math.max(1, mon), over = r > LIMIT; if (over) bad++;
  let pk = 0; for (const i of near) pk += crowd.packed(w.eX[i], w.eZ[i]) / near.length;
  console.log(`${over ? 'OVER' : 'ok  '} ${name.padEnd(14)} ${(100 * r).toFixed(1)}% of ${mon} px  (${near.length} foes in view, packed ${pk.toFixed(2)})`);
}
process.exit(bad ? 1 : 0);
