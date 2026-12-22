// Preview: tower gallery + fortress. ?view=towers|fortress|game  ?fast=1  ?cam=x,y,z,tx,ty,tz
import * as THREE from 'three/webgpu';
import { createEngine } from '../src/render/engine';
import { flags } from '../src/flags';
import { TowerRenderer, buildFortress, buildTowerPreview } from '../src/render/structures';
import type { Recipe } from '../src/sim/components';
import { compileRecipe } from '../src/sim/recipe';
import type { Tower } from '../src/sim/types';
import { SpritePool } from '../src/render/structures/particles';
import { uTime, structureMaterial } from '../src/render/structures/materials';
import { loadKit, kit, KIT_IDS, setKitBase } from '../src/render/structures/kit';
import { GeoBuilder, T } from '../src/render/structures/geo';
import { mx_noise_float, positionWorld, vec3, mix, float } from 'three/tsl';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'towers';

const R = (delivery: Recipe['delivery'], element: Recipe['element'], mods: Recipe['mods'], when: Recipe['when'] = 'none', what: Recipe['what'] = 'nova', element2?: Recipe['element']): Recipe =>
  ({ delivery, element, element2, mods, when, what });

const GALLERY: { r: Recipe; level: number; heat?: number; over?: boolean; disabled?: boolean }[] = [
  { r: R('bolt', 'fire', ['rapid', 'multishot'], 'hit', 'recast'), level: 3 },
  { r: R('cannon', 'frost', ['split', 'explosive'], 'kill', 'nova'), level: 2 },
  { r: R('beam', 'arcane', ['orbit', 'homing'], 'crit', 'chain'), level: 5 },
  { r: R('arc', 'lightning', ['chain', 'bounce'], 'timer', 'chain'), level: 4 },
  { r: R('nova', 'poison', ['lingering', 'growing']), level: 1 },
  { r: R('mine', 'gold', ['explosive', 'duplicate'], 'kill', 'meteor'), level: 3 },
  { r: R('summon', 'fire', ['duplicate', 'giant']), level: 6 },
  { r: R('meteor', 'gravity', ['vortex', 'giant'], 'timer', 'singularity'), level: 7 },
  { r: R('bolt', 'gravity', ['pierce', 'accelerate', 'overcharge'], 'crit', 'singularity', 'arcane'), level: 10, heat: 92, over: true },
  { r: R('beam', 'frost', ['split', 'shatter'], 'shatter', 'shards'), level: 8 },
  { r: R('cannon', 'poison', ['lingering', 'return'], 'hit', 'nova', 'fire'), level: 4, disabled: true },
  { r: R('arc', 'arcane', ['rapid', 'overcharge'], 'none', 'nova'), level: 9, heat: 70, over: true },
];

// game-distance readability sheet: row 1 = the 8 deliveries (one element each), row 2 = level ladder,
// row 3 = evolutions at max level
const FAR: typeof GALLERY = [
  { r: R('bolt', 'fire', ['rapid']), level: 3 },
  { r: R('cannon', 'frost', ['explosive']), level: 3 },
  { r: R('beam', 'arcane', ['pierce']), level: 3 },
  { r: R('arc', 'lightning', ['chain']), level: 3 },
  { r: R('nova', 'poison', ['lingering']), level: 3 },
  { r: R('mine', 'gold', ['explosive']), level: 3 },
  { r: R('summon', 'fire', ['giant']), level: 3 },
  { r: R('meteor', 'gravity', ['resonator', 'resonator']), level: 3 },
  ...[1, 2, 4, 5, 7, 8, 9, 10].map((level) => ({ r: R('bolt', 'frost', ['multishot']), level })),
  { r: R('bolt', 'lightning', ['chain', 'rapid', 'bounce'], 'kill', 'chain'), level: 10 },
  { r: R('cannon', 'fire', ['split', 'split', 'multishot'], 'hit', 'recast'), level: 10 },
  { r: R('beam', 'arcane', ['orbit', 'multishot'], 'crit', 'shards'), level: 10 },
  { r: R('bolt', 'gravity', ['vortex', 'explosive'], 'kill', 'singularity'), level: 10 },
  { r: R('nova', 'frost', ['shatter', 'explosive'], 'shatter', 'nova'), level: 10 },
  { r: R('meteor', 'fire', ['split', 'lingering'], 'kill', 'meteor'), level: 10 },
  { r: R('summon', 'poison', ['duplicate', 'multishot'], 'kill', 'nova'), level: 10 },
  { r: R('arc', 'lightning', ['multishot', 'chain'], 'kill', 'chain'), level: 10 },
];

const SIGS: Record<string, string[]> = {
  bolt: ['beltfed', 'ricochet', 'steelstorm'], cannon: ['heavyshot', 'clustershell', 'siegebreaker'], beam: ['lens', 'prism', 'solarlance'],
  arc: ['overvolt', 'conductor', 'thunderhead'], nova: ['widepulse', 'resonantpulse', 'heartquake'], mine: ['shapedcharge', 'clustermine', 'minefield'],
  summon: ['pack', 'brood', 'alpha'], meteor: ['starfall', 'crater', 'extinction'],
};
function makeTower(id: number, g: typeof GALLERY[number], x: number, z: number, specs?: string[]): Tower {
  return {
    specs,
    id, recipe: g.r, stats: compileRecipe(g.r, g.level), x, y: 0, z, muzzleY: 4, level: g.level, xp: 0, kills: 0,
    damageDealt: 0, cooldown: 0, heat: g.heat ?? 10, overclock: !!g.over, disabled: g.disabled ? 999 : 0,
    aimYaw: 0, aimPitch: 0, firing: 0, orbitAngle: 0, shotCounter: 0, timer: 0, beamTarget: -1, beamRamp: 0, targetMode: 'first',
  };
}

async function main() {
  setKitBase('../');
  const engine = await createEngine(document.body);
  const { scene, camera, renderer } = engine;
  scene.background = new THREE.Color(0x1d2026);
  scene.fog = new THREE.Fog(0x1d2026, 70, 220);

  // ground
  const gmat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  const n = mx_noise_float(positionWorld.mul(0.15)).mul(0.5).add(mx_noise_float(positionWorld.mul(0.9)).mul(0.25));
  gmat.colorNode = mix(vec3(0.07, 0.065, 0.05), vec3(0.13, 0.12, 0.085), n.add(0.5).clamp(0, 1)).mul(float(1));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 1, 1), gmat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // lights: warm low key, cool fill
  const hemi = new THREE.HemisphereLight(0xa8b8d0, 0x3a2e20, 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdcb0, 3.4);
  sun.position.set(-40, 60, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const towersR = new TowerRenderer(engine);
  const towers: Tower[] = [];
  let fortress: ReturnType<typeof buildFortress> | null = null;

  const sheet = view === 'sheet';
  const far = view === 'far' || view === 'ladder';
  const LIST = far ? FAR : GALLERY; // view=one overwrites GALLERY entries
  if (far) {
    const withSpecs = q.get('specs') === '1';
    FAR.forEach((g, i) => towers.push(makeTower(i + 1, g, ((i % 8) - 3.5) * 8, (Math.floor(i / 8) - 1) * 10,
      withSpecs && i < 8 ? SIGS[g.r.delivery] : withSpecs && i >= 16 ? [['sharpshooter', 'barrage'][i % 2], ['ruin', 'tempest'][i % 2], ['apotheosis', 'cataclysm'][i % 2]] : undefined)));
  }
  if (view === 'one') {
    // ?view=one&d=nova&e=frost&mods=shatter,explosive&when=shatter&what=nova&lv=9,5,10&specs=a,b|c — one tower per level / spec set in a row
    const lvs = (q.get('lv') || '9').split(',').map(Number);
    const sets = (q.get('specs') || '').split('|').map((x) => (x ? x.split(',') : []));
    const n = Math.max(lvs.length, sets.length);
    for (let i = 0; i < n; i++) {
      const g = { r: R(q.get('d') as Recipe['delivery'] || 'nova', q.get('e') as Recipe['element'] || 'frost', (q.get('mods') || '').split(',').filter(Boolean) as Recipe['mods'], (q.get('when') || 'none') as Recipe['when'], (q.get('what') || 'nova') as Recipe['what']), level: lvs[Math.min(i, lvs.length - 1)] };
      GALLERY[i] = g;
      towers.push(makeTower(i + 1, g, (i - (n - 1) / 2) * 7, 0, sets[Math.min(i, sets.length - 1)]));
    }
  }
  if (view === 'towers' || view === 'game' || sheet) {
    const sp = sheet ? 30 : 7.5;
    GALLERY.forEach((g, i) => {
      const cx = (i % 4) - 1.5, cz = Math.floor(i / 4) - 1;
      towers.push(makeTower(i + 1, g, cx * sp, cz * sp));
    });
    towersR.setSelected(3);
    towersR.setHover(6);
    towersR.showRange(3);
  }
  if (view === 'fortress' || view === 'game') {
    const fz = view === 'game' ? -40 : 0;
    // plateau like the real map: the fortress stands 4.9 m above the road, cliff at local z≈11.5
    const PH = 4.9;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(60, PH, 41.5), gmat);
    plat.position.set(0, PH / 2, fz - 30 + 11.5 - 41.5 / 2 + 30);
    plat.receiveShadow = plat.castShadow = true;
    scene.add(plat);
    fortress = buildFortress(engine, 0, PH, fz);
    sun.target.position.set(0, 0, fz);
    (window as unknown as { __fortress: unknown }).__fortress = fortress;
  }
  // ?kit=1 (any view): wait for the CC0 kit pieces before building
  if (q.get('kit') === '1' || view === 'kit') await loadKit(KIT_IDS);
  if (view === 'kit') {
    // contact sheet of every kit piece, 8 per row, each scaled to ~4 m
    const b = new GeoBuilder(1);
    KIT_IDS.forEach((id, i) => {
      const k = kit(id);
      if (!k) return;
      const s = 4 / Math.max(k.size.x, k.size.y, k.size.z);
      const x = ((i % 8) - 3.5) * 7, z = (Math.floor(i / 8) - 3.5) * 7;
      b.add(k.geo, T(x, -k.box.min.y * s, z, 0, 0, 0, s), { c: 0xffffff, vc: true, smooth: true, j: 0 });
    });
    const m = new THREE.Mesh(b.build(), structureMaterial());
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    console.log('kit order', KIT_IDS.join(' '));
  }
  if (view === 'preview') {
    const p = buildTowerPreview(GALLERY[Number(q.get('i') || 0)].r, Number(q.get('lv') || 5));
    scene.add(p);
    (window as unknown as { __prev: THREE.Group }).__prev = p;
  }
  let fx: ((dt: number) => void) | null = null;
  if (view === 'smoke') {
    const sm = new SpritePool(300, false, 0.95, 'smoke');
    sm.gravity = -0.25; sm.drag = 0.95; sm.windX = 0.9;
    const fl = new SpritePool(300, true, 0.7, 'flame');
    fl.gravity = -1.5; fl.drag = 0.8;
    scene.add(sm.sprite, fl.sprite);
    const c = new THREE.Color();
    let acc = 0;
    fx = (dt) => {
      acc += dt * 60;
      const r = Math.random;
      while (acc >= 1) {
        acc -= 1;
        c.setRGB(1, 0.3 + r() * 0.3, 0.06).multiplyScalar(3);
        fl.emit((r() - 0.5) * 1.5, 0.5, (r() - 0.5) * 1.5, 0, 1.4 + r(), 0, 0.5 + r() * 0.3, 1.4, c, -0.45);
        if (r() < 0.12) { const k = Number(q.get('sk') || 0.08); c.setRGB(k, k, k); sm.emit((r() - 0.5), 2, (r() - 0.5), (r() - 0.5) * 0.4, 1.4, (r() - 0.5) * 0.4, 5, 1.6, c, 3.5); }
      }
      fl.update(dt); sm.update(dt);
    };
  }
  if (view === 'towers') {
    towersR.showGhost(R('meteor', 'arcane', ['orbit']), 0, 0, 16, true, 8);
  }

  // cameras
  if (flags.cam) {
    const [x, y, z, tx, ty, tz] = flags.cam.split(',').map(Number);
    camera.position.set(x, y, z); camera.lookAt(tx, ty, tz);
  } else if (view === 'towers') { camera.position.set(14, 26, 34); camera.lookAt(0, 1.5, 0); }
  else if (view === 'fortress') { camera.position.set(30, 34, 52); camera.lookAt(0, 6, 0); }
  else if (view === 'far') { camera.position.set(0, 70, 48); camera.lookAt(0, 0, 0); }
  else if (view === 'ladder') { camera.position.set(0, 22, 34); camera.lookAt(0, 3, 0); }
  else if (view === 'smoke') { camera.position.set(0, 9, 16); camera.lookAt(0, 4, 0); }
  else if (view === 'kit') { camera.position.set(0, 46, 40); camera.lookAt(0, 0, 0); }
  else if (view === 'preview') { camera.position.set(7, 7, 9); camera.lookAt(0, 2.8, 0); }
  else { camera.position.set(0, 80, 45); camera.lookAt(0, 0, -15); }

  const siege = q.get('siege') === '1';
  const applySiege = (tw: Tower, t: number) => {
    if (!siege) return;
    // ?siege=1: row 1 battered (30% hp), row 2 wrecked, row 3 taking blows
    const row = Math.floor((tw.id - 1) / 8);
    tw.maxHp = 100;
    tw.hp = row === 0 ? 30 : row === 1 ? 0 : 80;
    tw.wrecked = row === 1;
    const ph = (t * 1.4 + tw.id * 0.3) % 1;
    tw.hitT = row === 2 && ph < 0.15 ? 0.15 - ph : 0;
  };
  let t = Number(q.get('t') || 2);
  // warm-up: pre-simulate particles (software GL runs at a few fps; smoke lives for seconds)
  const warm = Number(q.get('warm') || 8);
  for (let k = 0; k < warm * 20; k++) {
    t += 0.05;
    if (fortress) fortress.update(0.05, t, Number(q.get('lives') || 1));
    if (fx) { uTime.value = t; fx(0.05); }
    for (const tw of towers) applySiege(tw, t);
    if (k % 4 === 0) towersR.sync(towers, 0.2, t);
  }
  let frames = 0;
  let last = performance.now();
  const loop = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    engine.time.value = t;
    for (const tw of towers) {
      // a target circling the gallery
      const tx = Math.cos(t * 0.35) * 18, tz = Math.sin(t * 0.35) * 18;
      tw.aimYaw = Math.atan2(tx - tw.x, tz - tw.z);
      tw.aimPitch = 0.1;
      const period = 1 / Math.min(4, tw.stats.rate);
      const ph = ((t + tw.id * 0.37) % period) / period;
      tw.firing = tw.disabled ? 0 : Math.max(0, 1 - ph * 3);
      tw.heat = LIST[tw.id - 1].heat ?? 15 + 10 * Math.sin(t + tw.id);
      applySiege(tw, t);
    }
    towersR.sync(towers, dt, t);
    if (fx) { uTime.value = t; fx(dt); }
    if (fortress) fortress.update(dt, t, Number(q.get('lives') || 1));
    const prev = (window as unknown as { __prev?: THREE.Group & { userData: { update(dt: number, t: number): void } } }).__prev;
    if (prev) prev.userData.update(dt, t);
    if (sheet) {
      const W = innerWidth, H = innerHeight, cw = W / 4, ch = H / 3;
      renderer.setScissorTest(true);
      const cam = new THREE.PerspectiveCamera(38, cw / ch, 0.5, 300);
      towers.forEach((tw, i) => {
        const x = (i % 4) * cw, y = H - (Math.floor(i / 4) + 1) * ch;
        renderer.setViewport(x, y, cw, ch);
        renderer.setScissor(x, y, cw, ch);
        const zoom = Number(q.get('zoom') || 1.25);
        cam.position.set(tw.x + 6.5 * zoom, 9 * zoom, tw.z + 9.5 * zoom);
        cam.lookAt(tw.x, 3.8, tw.z);
        renderer.render(scene, cam);
      });
      renderer.setScissorTest(false);
    } else engine.render();
    frames++;
    if (frames === 3) (window as unknown as { __ready: boolean }).__ready = true;
    if (frames === 3) (window as unknown as { __stats: unknown }).__stats = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, verts: towersR.group.children.reduce((n, c) => { let k = 0; c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) k += m.geometry.attributes.position.count; }); return n + k; }, 0) };
    requestAnimationFrame(loop);
  };
  void renderer;
  loop();
}
main();
