// Does any see-through material of the game show the edge of the flat piece it is drawn on?
//
//   node --import tsx tools/lightrender/edges.mts [--sheet out.png] [--only name] [--json out.json]
//
// Every kind of every effect is drawn on its own, at several ages, seeds and strengths, one per cell of a sheet, straight
// from the material (its corners are only moved to the cell) and through haze. In the outer 3% of a piece it must leave
// nothing at all: no colour and no cover. The picture sheet shows each cell as it is, and beside it 40 times as strong.
//
// A new see-through material: add it to SEE_THROUGH below (tests/quad-edges.test.ts counts them per file) and, unless it is a
// solid shape, give it a sheet. A new kind in a list such as SFX or MARK is picked up by itself.
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';

type N = any;
/** pixels per cell; two of them are the outer 3% */
const CELL = 64, EDGE = 2;
/** a quarter of the smallest step a screen can show, on black */
const NOTHING = 8e-5;

/** see-through or cut-out materials per file, and what they are: a sheet's name, or why its edge may be seen */
export const SEE_THROUGH: Record<string, string[]> = {
  'aim.ts': ['solid: a disc of triangles, its ring fades out at the rim'],
  'barricades.ts': [],
  'elements/callouts.ts': ['picture: public/assets/ui/callouts.png, its border is checked by the interface art test'],
  'elements/ghosts.ts': ['solid: the body of a monster'],
  'elements/groundfx.ts': ['ground-sprites'],
  'elements/marks.ts': ['marks'],
  'elements/statues.ts': ['solid: a block of ice'],
  'environment/chasm.ts': ['abyss-mist', 'mist-sheets', 'gorge-mist', 'embers'],
  'environment/portals.ts': ['portal'],
  'environment/props.ts': ['brazier-flames', 'light-pools'],
  'fx/air.ts': ['solid: sheets of tiles that go on in the next tile; tests/ground-air.test.ts checks that one lies wherever something shows'],
  'fx/boil.ts': ['solid: balls and drops'],
  'fx/boulder.ts': ['ruts'],
  'fx/wrecker.ts': ['wrecker-shade', 'wrecker-streak'],
  'fx/decals.ts': ['decals-glow, decals-dark'],
  'fx/flip.ts': ['flipbooks'],
  'fx/fields.ts': ['solid: a ball that fades out towards its limb', 'singularity-disc', 'singularity-streaks'],
  'fx/particles.ts': ['particles-add', 'particles-alpha'],
  'fx/paths2.ts': ['solid: balls of cloud that fade out towards their limb'],
  'fx/patches.ts': ['ground-patches'],
  'fx/projectiles.ts': ['tracers', 'solid: a ball of flame that fades out towards its limb'],
  'fx/ribbons.ts': ['ribbons'],
  'fx/routes.ts': ['prism-lines'],
  'fx/sprites.ts': ['sprites'],
  'fx/walls.ts': ['walls'],
  'heat.ts': ['tower-heat'],
  'horde/impostor.ts': ['cut out: the far crowd, cells of its atlas are 2% apart'],
  'horde/material.ts': ['solid: the ghost monster'],
  'horde/overlays.ts': ['solid: the ward bubble', 'solid: a health bar is a rectangle', 'blobs', 'dust'],
  'horde/statusfx.ts': ['status'],
  'inspect-view.ts': ['inspect-ring', 'solid: the chevron is cut from triangles'],
  'markers.ts': ['tower-markers'],
  'routes/mesh.ts': ['route-signs'],
  'routes/reach.ts': ['solid: a strip along the road, its two sides fade out'],
  'routes/arc.ts': ['solid: a tube, and a low wall of light that fades out at its top'],
  'environment/decks.ts': ['solid: the shadow round a wall, laid as a strip whose outer row has no cover'],
  'structures/materials.ts': ['cut out: broken masonry', 'solid: the tower about to be placed', 'range-rings'],
  'structures/particles.ts': ['structure-sprites'],
};

export interface Sheet {
  name: string;
  /** what is drawn, with its material */
  obj: N;
  cells: string[];
  /** where a corner sits in its piece, 0..1; default: uv() */
  corner?: N;
  /** which cell; default: the instance */
  cell?: N;
  /** which sides must be empty: all four, a circle through the middles of the sides (round pieces), or only some */
  sides?: 'all' | 'round' | ('left' | 'right' | 'bottom' | 'top')[];
  /** why the other sides may show */
  why?: string;
}
export interface Verdict { sheet: string; cell: string; edge: number; peak: number; why?: string }

/** every sheet, on real materials */
export async function sheets(): Promise<Sheet[]> {
  const THREE: N = await import('three/webgpu'), TSL: N = await import('three/tsl');
  const { uv, attribute, positionGeometry, vec2, vertexIndex, uniform } = TSL;
  const out: Sheet[] = [];
  const real = Math.random; let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const AGES = [0.06, 0.3, 0.6, 0.9], SEEDS = [0.13, 0.47, 0.83], T = 7.3;
  const kinds = (o: Record<string, number>) => Object.entries(o);
  const name = (m: N) => { m.frustumCulled = false; m.visible = true; return m; };
  const warm: [number, number, number] = [1, 0.62, 0.3];

  { // ---- particles
    const { ParticlePool, ADD, ALPHA } = await import('../../src/render/fx/particles.ts');
    for (const [k, list] of [['add', ADD], ['alpha', ALPHA]] as const) {
      const p = new ParticlePool(512, k), cells: string[] = [];
      for (const [n, mode] of kinds(list)) for (const f of AGES) for (const s of SEEDS) {
        p.begin(20 - f); p.emit(0, 0, 0, 0.2, 1, 0, 1, 1, 1.5, 1, 1, ...warm, s > 0.5 ? 3 : 1, mode); cells.push(`${n} age ${f}`);
      }
      p.begin(20); p.end();
      out.push({ name: `particles-${k}`, obj: name(p.mesh), cells });
    }
  }
  { // ---- sprites
    const { SpritePool, SPR } = await import('../../src/render/fx/sprites.ts');
    const p = new SpritePool(256), cells: string[] = []; p.begin(T);
    for (const [n, k] of kinds(SPR)) for (const s of [...SEEDS, 0.31]) for (const I of [1, 3]) { p.add(0, 0, 0, 1, ...warm, I, k, k === SPR.STAR ? 4 + Math.round(s * 4) : s, 1, s); cells.push(`${n} x${I}`); }
    p.end(); out.push({ name: 'sprites', obj: name(p.mesh), cells });
  }
  { // ---- simulated fire and smoke: with pictures that are full to the rim, the material alone has to end them
    const { FlipPool } = await import('../../src/render/fx/flip.ts'), { FLIPS } = await import('../../src/render/fx/flips.ts');
    const p = new FlipPool(), cells: string[] = []; p.tidy = false; p.begin(0);
    p.use([[200, 200, 200, 255], [200, 200, 200, 255], [255, 0, 128, 255]].map((c) => new THREE.DataTexture(new Uint8Array(c), 1, 1)));
    for (const n of Object.keys(FLIPS) as (keyof typeof FLIPS)[]) for (const f of [0.02, ...AGES]) for (const turn of [0, 0.2, -0.2]) { p.add(n, 0, 0, 0, 1, [0.3, 0.3, 0.3], 1, warm, 1, 1, 1 - f * FLIPS[n].life, turn, FLIPS[n].life); cells.push(`${n} age ${f}`); }
    p.begin(1); p.end();
    out.push({ name: 'flipbooks', obj: name(p.mesh), cells });
  }
  { // ---- decals
    const { DecalPool, DGLOW, DDARK } = await import('../../src/render/fx/decals.ts');
    for (const [k, list] of [['glow', DGLOW], ['dark', DDARK]] as const) {
      const p = new DecalPool(256, k), cells: string[] = []; p.begin(T);
      for (const [n, kind] of kinds(list)) for (const f of AGES) for (const s of SEEDS) { p.add(0, 0, 0, 1, ...warm, s > 0.5 ? 2.5 : 1, kind, f, s * 3, s); cells.push(`${n} age ${f}`); }
      p.end(); out.push({ name: `decals-${k}`, obj: name(p.mesh), cells });
    }
  }
  { // ---- the rut a boulder leaves
    const { BoulderFx } = await import('../../src/render/fx/boulder.ts');
    const B: N = new BoulderFx(), cells: string[] = []; for (const f of AGES) for (const s of SEEDS) { B.press(s * 90, 0, s * 40, 1, 0, 1, 2, 100 - f * 14); cells.push(`rut age ${f}`); }
    B.frame([], 100); out.push({ name: 'ruts', obj: name(B.ruts), cells });
  }
  { // ---- the shade under a wrecking ball
    const { shadeMaterial, shadeGeo } = await import('../../src/render/fx/wrecker.ts'), S = [0.15, 0.35, 0.62], g = shadeGeo(), o = new THREE.InstancedMesh(g, shadeMaterial(), S.length);
    g.setAttribute('aShade', new THREE.InstancedBufferAttribute(new Float32Array(S), 1)); S.forEach((_, i) => o.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 9, 0, 0)));
    out.push({ name: 'wrecker-shade', obj: name(o), cells: S.map((v) => `shade ${v}`) });
    const { streakMaterial } = await import('../../src/render/fx/wrecker.ts'), q = new THREE.PlaneGeometry(1, 1), k = new THREE.InstancedMesh(q, streakMaterial(), S.length);
    q.setAttribute('aStreak', new THREE.InstancedBufferAttribute(new Float32Array(S.flatMap((v) => [...warm, v * 1.2])), 4)); S.forEach((_, i) => k.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 9, 0, 0)));
    out.push({ name: 'wrecker-streak', obj: name(k), cells: S.map((v) => `streak ${v}`) });
  }
  { // ---- burning, frozen, venomous ground: alone, and three that overlap
    const { PatchRenderer, GROUND } = await import('../../src/render/fx/patches.ts');
    const P: N = new PatchRenderer(), cells: string[] = []; P.begin(T, 0);
    let i = 0; for (const [, k] of kinds(GROUND)) for (const env of [0.4, 1]) for (const o of [[0], [0, 0.5, 0.9]]) { for (const x of o) P.add(k, i * 40 + x, 0, 0, 3, env); i++; }
    for (const q of P.merge()) cells.push(`${kinds(GROUND).find(([, v]) => v === q.kind)![0]} at ${q.env}`);
    P.end(); out.push({ name: 'ground-patches', obj: name(P.mesh), cells });
  }
  { // ---- shots
    const { ProjectileRenderer } = await import('../../src/render/fx/projectiles.ts');
    const P: N = new ProjectileRenderer({} as N, 64), t = P.tr, cells: string[] = [];
    const m = P.group.children.find((o: N) => o.geometry === t.geo);
    [1.3, 1.1, 0.6, 3].forEach((I, i) => { t.arrays[0].set([0, 0, 0, 0.4], i * 4); t.arrays[1].set([-2 - i, 0, 0.1, 0.3], i * 4); t.arrays[2].set([...warm, I], i * 4); cells.push(`tracer x${I}`); });
    t.geo.instanceCount = cells.length; for (const a of t.attrs) a.needsUpdate = true;
    out.push({ name: 'tracers', obj: name(m), cells });
  }
  { // ---- ribbons: four corners per strip, no instances
    const { RibbonPool, RIB } = await import('../../src/render/fx/ribbons.ts');
    const p = new RibbonPool(1024), cells: string[] = [], cam = new THREE.PerspectiveCamera(); cam.position.set(0, 5, 0); cam.updateMatrixWorld(); p.begin(T, cam);
    for (const [n, k] of kinds(RIB)) for (let i = 0; i < 8; i++) { const L = 2 + i * 5; p.strip(new Float32Array([i * 3, 0, 0, i * 3 + L, 0, 0]), 2, 1, ...warm, i % 2 ? 3 : 1, k); cells.push(`${n} ${L} m`); }
    p.end();
    const rU = attribute('rU', 'vec4');
    out.push({ name: 'ribbons', obj: name(p.mesh), cells, corner: vec2(rU.x.mul(0.5).add(0.5), rU.z), cell: vertexIndex.div(4).toFloat(), sides: ['left', 'right'], why: 'the ends sit in the muzzle and in the target' });
  }
  { // ---- walls of light
    const { WallPool, WALL } = await import('../../src/render/fx/walls.ts');
    const p = new WallPool(64), cells: string[] = []; p.begin(T);
    for (const [n, k] of kinds(WALL)) for (const f of AGES) for (const s of [0.2, 0.7]) { p.add(0, 0, 0, 1, 2, ...warm, s > 0.5 ? 2.5 : 1, k, f, s); cells.push(`${n} age ${f}`); }
    p.end(); const g = p.mesh.geometry as N, q = new THREE.PlaneGeometry(1, 1);
    for (const a of ['position', 'uv']) g.setAttribute(a, q.attributes[a]); g.setIndex(q.index);
    out.push({ name: 'walls', obj: name(p.mesh), cells, sides: ['top'], why: 'a cylinder: left meets right, and the foot stands in the ground' });
  }
  { // ---- the singularity
    const { FieldRenderer } = await import('../../src/render/fx/fields.ts') as N;
    const F: N = new FieldRenderer({} as N, {} as N); F.uTime.value = T;
    F.holes.forEach((h: N) => h.set(0, 2, 0, 2)); F.holeB.forEach((b: N, i: number) => b.set(1, i * 0.21, 1, 0));
    const at = (o: number) => F.group.children.find((m: N) => m.renderOrder === o);
    const st = at(32); st.geometry.instanceCount = 48;
    out.push({ name: 'singularity-streaks', obj: name(st), cells: Array.from({ length: 48 }, (_, i) => `streak ${i}`) });
    const d = at(31), g = d.geometry; g.instanceCount = 4;
    const r = new THREE.PlaneGeometry(1, 1), pos = r.attributes.position; // a square of the ring from the inner to the outer rim
    for (let i = 0; i < 4; i++) { const x = r.attributes.uv.getX(i), y = r.attributes.uv.getY(i), R = 1.15 + 2.25 * y, a = x * 0.05; pos.setXYZ(i, Math.cos(a) * R, 0, Math.sin(a) * R); }
    g.setAttribute('position', pos); g.setAttribute('uv', r.attributes.uv); g.setIndex(r.index);
    out.push({ name: 'singularity-disc', obj: name(d), cells: ['disc', 'disc', 'disc', 'disc'], corner: uv(), sides: ['bottom', 'top'], why: 'a ring: only its inner and outer rim are edges' });
  }
  { // ---- a prism's light lines
    const { RouteFx, LINE } = await import('../../src/render/fx/routes.ts');
    const R: N = new RouteFx(), cells: string[] = []; R.uTime.value = T;
    for (const [n, k] of kinds(LINE)) for (const I of [1, 3]) { R.line(0, 0, 0, 9, 1, 2, 0.4, warm, [0.3, 0.6, 1], I, 1, k); cells.push(`${n} x${I}`); }
    R.geo.instanceCount = R.n; for (const a of R.attrs) a.needsUpdate = true;
    out.push({ name: 'prism-lines', obj: name(R.mesh), cells, corner: vec2(positionGeometry.x, positionGeometry.y.mul(0.5).add(0.5)), sides: ['bottom', 'top'], why: 'the ends sit in the tower and in the lens' });
  }
  { // ---- what a foe wears
    const { statusFxMaterial, SFX } = await import('../../src/render/horde/statusfx.ts'), { hordeTime } = await import('../../src/render/horde/material.ts') as N;
    const { InstPool } = await import('../../src/render/horde/pool.ts');
    hordeTime.value = T;
    const p = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz', 'iDir'], statusFxMaterial(), 512), cells: string[] = [];
    for (const [n, k] of kinds(SFX)) for (let i = 0; i < 8; i++) { p.ensure(p.count); p.data.set([0, 0, 0, (i * 0.137 + 0.05) % 1, 1, 1, k, i % 2 ? 1.6 : 1, 0, 1, 0, k === SFX.SIGIL ? i % 2 : k === SFX.SPLAT ? i % 3 : 0.7], p.count++ * 12); cells.push(n); }
    p.commit(); out.push({ name: 'status', obj: name(p.mesh), cells });
    const { blobMaterial, dustMaterial } = await import('../../src/render/horde/overlays.ts');
    const b = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz'], blobMaterial(), 64), bc: string[] = [];
    for (let k = 0; k < 8; k++) for (const s of [0.55, 0.95]) { b.data.set([k, 0, 0, 0, 1, 0.5, k, s], b.count++ * 8); bc.push(`ring ${k} shadow ${s}`); }
    b.commit(); out.push({ name: 'blobs', obj: name(b.mesh), cells: bc });
    const d = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz'], dustMaterial(), 64), dc: string[] = [];
    for (const f of AGES) for (const s of SEEDS) { d.data.set([0, 0, 0, 0, 1, 1, f, s], d.count++ * 8); dc.push(`dust age ${f}`); }
    d.commit(); out.push({ name: 'dust', obj: name(d.mesh), cells: dc });
  }
  { // ---- signs and what stands on burning, sick and foggy ground
    const { Marks, MARK } = await import('../../src/render/elements/marks.ts'), { elementTime } = await import('../../src/render/elements/ground.ts') as N;
    elementTime.value = T;
    const m = new Marks(new THREE.Scene()), cells: string[] = []; m.begin();
    for (const [n, k] of kinds(MARK)) for (const f of k === MARK.RESIST ? [0.05, 0.16, 0.2, 0.3, 0.45, 0.6, 0.8] : AGES) for (const s of k === MARK.RESIST ? [0, 1, 2, 3, 4, 5, 6] : SEEDS) { m.add(k, 0, 0, 0, s, 1, 1, 1, 0.8, 0.6, 0.4, f); cells.push(`${n} age ${f}`); }
    m.commit(); out.push({ name: 'marks', obj: name(m.pool.mesh), cells });
    const { spriteMaterial, G } = await import('../../src/render/elements/groundfx.ts'), { InstPool } = await import('../../src/render/horde/pool.ts');
    const p = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz'], spriteMaterial(), 64), pc: string[] = [];
    for (const [n, k] of kinds(G)) for (let i = 0; i < 12; i++) { p.data.set([0, 0, 0, (i * 0.173 + 0.03) % 1, 1, 1, k, 1], p.count++ * 8); pc.push(n); }
    p.commit(); out.push({ name: 'ground-sprites', obj: name(p.mesh), cells: pc });
  }
  { // ---- marks of the towers
    const { MarkerRenderer } = await import('../../src/render/markers.ts'), M: N = new MarkerRenderer(new THREE.Scene()), cells: string[] = []; M.frame(T);
    for (const [k, n] of ['spec', 'fit', 'level'].entries()) for (const badge of [0, 1]) for (const phase of [0.4, 2.2]) { const i = cells.length * 4; M.a.set([0, 0, 0, badge], i); M.b.set([k, phase, 1, 0], i); cells.push(`${n} ${badge ? 'badge' : 'ring'}`); }
    M.geo.instanceCount = cells.length; for (const a of M.attrs) a.needsUpdate = true;
    out.push({ name: 'tower-markers', obj: name(M.mesh), cells, corner: positionGeometry.xy.mul(0.5).add(0.5) });
  }
  { // ---- the towers' heatmap
    const { MarkerBoard } = await import('../../src/render/heat.ts'), M = new MarkerBoard(), list: N[] = [];
    const at = { x: 0, y: 0, z: 0, size: 1, colour: [1, 0.5, 0.2] }; M.show.value = 1;
    list.push({ ...at, look: 'disc' }, { ...at, look: 'spot' }, ...['7', '#1', '68%', '100%', '9999', '#345', '20%', '#6'].map((text) => ({ ...at, look: 'badge', text })));
    M.set(list); out.push({ name: 'tower-heat', obj: name(M.mesh), cells: list.map((m) => `${m.look} ${m.text ?? ''}`), corner: positionGeometry.xy.mul(0.5).add(0.5) });
  }
  { // ---- signs on the roads
    const { RouteMesh } = await import('../../src/render/routes/mesh.ts'), { glyphJob } = await import('../../src/render/routes/glyphs.ts'), { KIND } = await import('../../src/render/routes/plan.ts');
    const j = glyphJob(); let r = j.next(); while (!r.done) r = j.next();
    const M = new RouteMesh(r.value), slots: N[] = [], cells: string[] = []; M.show.value = 1;
    const put = (n: string, kind: number, num = 0) => { slots.push({ kind, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 4, adx: 0, adz: 1, bdx: 0, bdz: 1, aa: 1, ba: 1, size: 1, j: 0, ma: 1, mb: 2, n: num }); cells.push(n); };
    for (const [n, k] of kinds(KIND)) if (k !== KIND.BADGE) put(n, k); for (let i = 1; i < 10; i++) put(`BADGE ${i}`, KIND.BADGE, i);
    M.set(slots); out.push({ name: 'route-signs', obj: name(M.mesh), cells, corner: positionGeometry.xy.mul(0.5).add(0.5) });
  }
  { // ---- towers' sparks and smoke, range rings, the ring under an inspected foe
    const { SpritePool } = await import('../../src/render/structures/particles.ts'), { ringMaterial, uTime } = await import('../../src/render/structures/materials.ts') as N;
    uTime.value = T;
    for (const mode of ['soft', 'smoke', 'flame'] as const) for (const add of [true, false]) {
      const p = new SpritePool(24, add, 0.7, mode), cells: string[] = [];
      for (let i = 0; i < 24; i++) { p.set(i, 0, 0, 0, 1, new THREE.Color(...warm), 1); cells.push(`${mode}${add ? ' add' : ''}`); }
      p.commit(24); out.push({ name: `structure-sprites ${mode}${add ? ' add' : ''}`, obj: name(p.sprite), cells });
    }
    for (const R of [2.5, 9, 30]) { const r = ringMaterial(new THREE.Color(...warm)); r.uRadius.value = R; out.push({ name: `range-rings ${R} m`, obj: name(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), r.material)), cells: [`ring ${R} m`], sides: [], why: 'the ring is a line along its own border, and thins out to nothing there' }); }
    const { InspectView } = await import('../../src/render/inspect-view.ts');
    const I: N = new InspectView({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {} } as N);
    out.push({ name: 'inspect-ring', obj: name(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), I.ring.material)), cells: ['ring'] });
  }
  { // ---- the world
    const { generateMap } = await import('../../src/sim/map.ts'), { computeLayout } = await import('../../src/render/environment/layout.ts'), { BIOMES } = await import('../../src/render/environment/biomes.ts');
    const { buildChasm } = await import('../../src/render/environment/chasm.ts'), { buildPortals } = await import('../../src/render/environment/portals.ts'), P = await import('../../src/render/environment/props.ts');
    const { envTime } = await import('../../src/render/environment/tsl.ts'); envTime.value = T;
    for (const b of ['barrows', 'inferno'] as const) {
      const map = generateMap(3, b), L = computeLayout(map), S = BIOMES[b];
      for (const o of buildChasm(L, map, S).objects as N[]) {
        if (o.name === 'lava') continue;
        if (o.isSprite) { o.count = 48; out.push({ name: `${o.name} ${b}`, obj: name(o), cells: Array.from({ length: 48 }, () => o.name) }); continue; }
        // a square metre of ribbon for each layer: across the gorge from left to right
        const n = Math.max(...o.geometry.attributes.aLayer.array) + 1, first = Math.min(...o.geometry.attributes.aLayer.array), g = new THREE.BufferGeometry(), pos: number[] = [], auv: number[] = [], lay: number[] = [], id: number[] = [];
        for (let k = first; k < n; k++) for (let i = 0; i < 4; i++) { const u = i % 2, v = i >> 1; pos.push(u * 30, -12, v * 30); auv.push(u, 0.2 + v * 0.6); lay.push(k); id.push(k - first); }
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(auv, 2)); g.setAttribute('aLayer', new THREE.Float32BufferAttribute(lay, 1)); g.setAttribute('aCell', new THREE.Float32BufferAttribute(id, 1));
        g.setIndex(id.filter((_, i) => i % 4 === 0).flatMap((_, k) => [0, 1, 2, 1, 3, 2].map((q) => q + k * 4)));
        const a = attribute('aUV', 'vec2');
        out.push({ name: `${o.name} ${b}`, obj: name(new THREE.Mesh(g, o.material)), cells: Array.from({ length: n - first }, (_, i) => `layer ${i}`), corner: vec2(a.x, a.y.sub(0.2).div(0.6)), cell: attribute('aCell', 'float'), sides: ['left', 'right'], why: 'a piece cut from the length of the gorge' });
      }
      const v = buildPortals(L, map, S).objects[0] as N;
      out.push({ name: `portal ${b}`, obj: name(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), v.material)), cells: ['portal'], sides: 'round' });
      const n = 12, at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(1), 4), f = new THREE.Sprite(P.brazierFlameMaterial(S, at)); (f as N).count = n;
      out.push({ name: `brazier-flames ${b}`, obj: name(f), cells: Array(n).fill('flame') });
      const pool = new THREE.PlaneGeometry(1, 1); pool.setAttribute('lit', new THREE.BufferAttribute(new Float32Array(8).fill(1), 2));
      out.push({ name: `light-pools ${b}`, obj: name(new THREE.Mesh(pool, P.lightPoolMaterial(S))), cells: ['pool'] });
    }
  }
  Math.random = real; void uniform;
  return out;
}

export async function run(only = '', sheet = ''): Promise<Verdict[]> {
  installGlobals();
  const THREE: N = await import('three/webgpu'), TSL: N = await import('three/tsl');
  const { haze, blendKind } = await import('../../src/render/haze.ts'), { useLampField } = await import('../../src/render/lamps.ts');
  const { uv, vec2, vec3, vec4, float, instanceIndex, floor } = TSL;
  const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(8, 8), antialias: false });
  useLampField(renderer); await renderer.init(); renderer.setClearColor(0x000000, 0);
  const list = (await sheets()).filter((s) => s.name.includes(only)), out: Verdict[] = [], strips: { name: string; w: number; h: number; px: Float32Array; add: boolean }[] = [];
  const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 900); cam.position.set(0, 40, 40); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  for (const s of list) {
    const m = s.obj.material, cols = Math.min(12, s.cells.length), rows = Math.ceil(s.cells.length / cols), W = cols * CELL, H = rows * CELL;
    const c = s.corner ?? uv(), i = s.cell ?? instanceIndex.toFloat(), cy = floor(i.add(0.5).div(cols)), cx = i.sub(cy.mul(cols));
    m.vertexNode = vec4(vec2(cx.add(c.x).div(cols).mul(2).sub(1), float(1).sub(cy.add(1).sub(c.y).div(rows).mul(2))), 0.5, 1);
    m.depthTest = false; m.side = THREE.DoubleSide; m.polygonOffset = false; m.name = m.name || s.name;
    const scene = new THREE.Scene(); scene.add(s.obj); scene.fogNode = haze(vec3(0.6, 0.55, 0.5), float(0.35));
    const rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
    // light that multiplies the ground is nothing over black: it is drawn over white, and what it changed there counts
    const times = m.blending === THREE.CustomBlending && m.blendSrc === THREE.DstColorFactor;
    renderer.setClearColor(times ? 0xffffff : 0x000000, times ? 1 : 0);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    const raw = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Float32Array, stride = raw.length === W * H * 4 ? W * 4 : Math.ceil(W / 16) * 64;
    const px = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) px.set(raw.subarray(y * stride, y * stride + W * 4), y * W * 4);
    if (times) for (let q = 0; q < px.length; q++) px[q] -= 1;
    rt.dispose();
    const add = blendKind(m) === 'add', sides = s.sides ?? 'all', on = (q: string) => sides === 'all' || (Array.isArray(sides) && sides.includes(q as N));
    s.cells.forEach((cell, k) => {
      const x0 = (k % cols) * CELL, y0 = Math.floor(k / cols) * CELL; let edge = 0, peak = 0;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
        const o = ((y0 + y) * W + x0 + x) * 4, v = Math.max(Math.abs(px[o]), Math.abs(px[o + 1]), Math.abs(px[o + 2]), add ? 0 : Math.abs(px[o + 3])), r = Math.hypot(x + 0.5 - CELL / 2, y + 0.5 - CELL / 2) / (CELL / 2);
        peak = Math.max(peak, v); // the first row of the picture is the top
        const rim = sides === 'round' ? r > 0.97 && r < 1 : (x < EDGE && on('left')) || (x >= CELL - EDGE && on('right')) || (y < EDGE && on('top')) || (y >= CELL - EDGE && on('bottom'));
        if (rim || v !== v) edge = Math.max(edge, v !== v ? 9 : v);
      }
      out.push({ sheet: s.name, cell, edge, peak, why: s.why });
    });
    strips.push({ name: s.name, w: W, h: H, px, add });
  }
  if (sheet) draw(strips, sheet);
  return out;
}

/** every strip as it looks over dark ground, and beside it 40 times as strong */
function draw(strips: { w: number; h: number; px: Float32Array }[], file: string): void {
  const W = Math.max(...strips.map((s) => s.w)) * 2 + 8, H = strips.reduce((n, s) => n + s.h + 8, 0), png = new PNG({ width: W, height: H });
  png.data.fill(255);
  const enc = (v: number) => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
  let top = 0;
  for (const s of strips) {
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) for (const strong of [0, 1]) {
      const o = (y * s.w + x) * 4, q = ((top + y) * W + x + strong * (W / 2 + 4)) * 4, a = Math.min(1, s.px[o + 3]), grid = strong && (x % CELL === 0 || y % CELL === 0) ? 0.12 : 0;
      for (let k = 0; k < 3; k++) png.data[q + k] = enc(strong ? Math.max(grid, s.px[o + k] * 40) : s.px[o + k] + 0.02 * (1 - a));
      png.data[q + 3] = 255;
    }
    top += s.h + 8;
  }
  fs.writeFileSync(file, PNG.sync.write(png));
}

export const bad = (v: Verdict): boolean => v.edge > NOTHING;

if (process.argv[1]?.endsWith('edges.mts')) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? '' : process.argv[i + 1]; }, t0 = performance.now();
  const all = await run(arg('--only'), arg('--sheet'));
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(all));
  const worst = new Map<string, Verdict>();
  for (const v of all) { const k = `${v.sheet}: ${v.cell.replace(/ (age|x|shadow).*/, '')}`, w = worst.get(k); if (!w || v.edge > w.edge) worst.set(k, { ...v, peak: Math.max(v.peak, w?.peak ?? 0) }); else w.peak = Math.max(w.peak, v.peak); }
  for (const [k, v] of worst) console.log(`${bad(v) ? 'BOX ' : 'ok  '} ${k.padEnd(44)} edge ${v.edge.toExponential(1)}  brightest ${v.peak.toFixed(2)}`);
  console.log(`${all.length} cells, ${all.filter(bad).length} show their edge, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(0);
}
