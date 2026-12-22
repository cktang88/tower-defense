// Ground data for the battlefield pictures: node --import tsx tools/ui/maps.mts <out-dir>, then MAPS=<out-dir> python3 tools/ui/bake.py maps
// map-<n>.png, 400 px: red = height, green = road, blue = chasm; map-<n>.json: spawns, gate and bridges in pixels.
import fs from 'node:fs';
import { PNG } from 'pngjs';
import { generateMap, heightAt, roadAt, isChasm, LAYOUTS, MAP_HALF, FORTRESS } from '../../src/sim/map.ts';

const dir = process.argv[2] ?? '/tmp/maps', N = 400; fs.mkdirSync(dir, { recursive: true });
const px = (x: number, z: number) => [((x + MAP_HALF) / (2 * MAP_HALF)) * N, ((z + MAP_HALF) / (2 * MAP_HALF)) * N]; // the way the game's camera looks: gate on top, the horde comes from below
LAYOUTS.forEach((_, i) => {
  const m = generateMap(3, 'barrows', i), png = new PNG({ width: N, height: N });
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const x = (u + 0.5) / N * 2 * MAP_HALF - MAP_HALF, z = (v + 0.5) / N * 2 * MAP_HALF - MAP_HALF, q = (v * N + u) * 4;
    png.data[q] = Math.max(0, Math.min(255, (heightAt(m, x, z) + 24) * 5)); png.data[q + 1] = roadAt(m, x, z) * 255; png.data[q + 2] = isChasm(m, x, z) ? 255 : 0; png.data[q + 3] = 255;
  }
  fs.writeFileSync(`${dir}/map-${i}.png`, PNG.sync.write(png));
  fs.writeFileSync(`${dir}/map-${i}.json`, JSON.stringify({ spawns: m.paths.map((p) => px(p.spawn.x, p.spawn.z)), gate: px(FORTRESS.x, FORTRESS.z), paths: m.paths.filter((p) => p.id < m.rifts || m.forks.some((f) => f.routes.includes(p.id) && f.road === 0)).map((p) => { const f = p.id < m.rifts ? null : m.forks[0]; return Array.from({ length: p.pts.length / 2 }, (_q, k) => k).filter((k) => !f || (p.cum[k] > f.s && p.cum[k] < f.s + f.join - 12)).map((k) => px(p.pts[k * 2], p.pts[k * 2 + 1])); }), bridges: m.bridges.map((b) => px(b.x, b.z)),
    decks: (m.over?.decks ?? []).map((d) => Array.from({ length: d.pts.length / 3 }, (_q, k) => px(d.pts[k * 3], d.pts[k * 3 + 1]))) }));
});
