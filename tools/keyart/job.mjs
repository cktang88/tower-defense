// Turns job.json into the jobs of .github/workflows/keyart.yml: one runner for each group of tiles.
// [{ script, scenes, prefix, w, samples, q, nx, ny, runners }]: `runners` is how many share one picture
import { readFileSync } from 'node:fs';

const include = [], pictures = [];
for (const j of JSON.parse(readFileSync(new URL('./job.json', import.meta.url), 'utf8')).jobs) {
  const { script, scenes, prefix, w, samples, q = 1, nx = 1, ny = 1, runners = 1 } = j;
  for (const scene of scenes) pictures.push({ scene, prefix, w, nx, ny, what: `${{ battles: 'battle-', homes: 'home-' }[script] ?? ''}${scene}` });
  for (const scene of scenes) for (let k = 0; k < runners; k++) {
    // every n-th tile, so sky and crowd are shared out evenly
    const tiles = Array.from({ length: nx * ny }, (_, i) => i).filter((i) => i % runners === k).join(',');
    include.push({ script, scene, prefix, w, h: (w * 9) / 16, samples, q, nx, ny, tiles });
  }
}
if (include.length > 256) throw new Error(`${include.length} jobs: GitHub takes 256 at most`);
console.log(`matrix=${JSON.stringify({ include })}`);
console.log(`pictures=${JSON.stringify({ include: pictures })}`);
