// A level tells the player to build on a glowing ring: no tree, rock or fence may stand in it or hide any of it from the camera
// the battle opens with. Rays from the ring to the eye against the real shapes, without drawing.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { LEVELS, ringsOf } from '../src/game/levels';
import { generateMap, heightAt } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { shapeOf, shownOf, type Scattered } from '../src/render/environment/cull';
import { landmarksJob } from '../src/render/environment/landmarks';
import { computeLayout } from '../src/render/environment/layout';
import { buildProps } from '../src/render/environment/props';
import { RING_CLEAR, RING_R } from '../src/render/markers';
import { OPENING, openingCamera } from '../src/render/opening';

for (const l of LEVELS.filter((q) => ringsOf(q).length)) test(`${l.id}: every ring is in full view as the battle opens`, () => {
  const map = generateMap(l.seed, l.biome, l.layout, l.roads), land = computeLayout(map), props = buildProps(land, map, BIOMES[l.biome], [], false);
  const cam = openingCamera(map, l.look ?? OPENING), eye = cam.position, probe = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
  const count = () => { props.see(cam); return props.objects.reduce((n, o) => n + ('instanceMatrix' in o ? shownOf(o as Scattered) : 0), 0); }, before = count();
  for (const [x, z] of ringsOf(l)) props.clearArea(x, z, RING_CLEAR, eye);
  const after = count();
  assert.ok(after > before * 0.9, `${before - after} of ${before} pieces of scenery went for the rings`);
  const job = landmarksJob(map, land, BIOMES[l.biome]); let step = job.next(); while (!step.done) step = job.next();
  for (const o of step.value.objects) o.updateMatrixWorld(true);
  const bad: string[] = [];
  for (const [x, z] of ringsOf(l)) for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, px = x + RING_R * Math.cos(a), pz = z + RING_R * Math.sin(a), p = new THREE.Vector3(px, heightAt(map, px, pz) + 0.15, pz);
    ray.set(p, eye.clone().sub(p).normalize()); ray.far = 60;
    if (ray.intersectObjects(step.value.objects.filter((o) => (o as THREE.Mesh).isMesh)).length) bad.push(`${x},${z}: a landmark`);
    for (const o of props.objects) {
      if (!('instanceMatrix' in o) || /^(grass|tufts)/.test(o.name)) continue;
      const mesh = o as Scattered; probe.geometry = shapeOf(mesh);
      for (let i = 0; i < shownOf(mesh); i++) {
        mesh.getMatrixAt(i, probe.matrixWorld); const e = probe.matrixWorld.elements;
        if ((e[12] - x) ** 2 + (e[14] - z) ** 2 < 900 && ray.intersectObject(probe).length) bad.push(`${x},${z}: ${o.name} at ${e[12].toFixed(1)},${e[14].toFixed(1)}`);
      }
    }
  }
  props.dispose(); step.value.dispose();
  assert.deepEqual([...new Set(bad)], []);
});

test('no ring lies under a corner of the interface once the tool for it is in the hand', () => {
  // 1280 x 720, 100%: the towers, the Heart, the buttons, the powers and Begin wave
  const taken = [[0, 0, 190, 152], [0, 574, 148, 720], [528, 0, 752, 86], [1078, 0, 1280, 52], [148, 610, 1132, 720], [962, 508, 1246, 556]];
  for (const l of LEVELS) {
    const map = generateMap(l.seed, l.biome, l.layout, l.roads), cam = openingCamera(map, l.look ?? OPENING);
    for (const [x, z] of ringsOf(l)) {
      const p = new THREE.Vector3(x, heightAt(map, x, z), z).project(cam), px = (p.x + 1) * 640, py = (1 - p.y) * 360;
      assert.ok(px > 0 && px < 1280 && py > 0 && py < 720 && !taken.some(([a, b, c, d]) => px > a - 10 && px < c + 10 && py > b - 10 && py < d + 10), `${l.id}: ${x},${z} at ${px.toFixed(0)}, ${py.toFixed(0)}`);
    }
  }
});

test('what floats over the battlefield lets a click through to the tower behind it', () => {
  assert.match(readFileSync('src/ui/hud.css', 'utf8'), /#stack > #bossbar \{ pointer-events: none; \}/); // The Warlord: his bar lies over the spot at -6, -56
  assert.match(readFileSync('src/ui/voice.css', 'utf8'), /#say \{[^}]*pointer-events: none/);
  assert.doesNotMatch(readFileSync('src/ui/voice.ts', 'utf8') + readFileSync('src/ui/combos.ts', 'utf8'), /<button class="say/);
  assert.match(readFileSync('src/ui/ui.ts', 'utf8'), /show\('wavepanel', !!wp\.html && !this\.state\.arming &&/); // a spell aimed at the crowd behind the panel must not call the next wave
});
