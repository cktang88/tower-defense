// Top views of the battlefields for docs/design/maps.md, drawn from the real roads:
//   node --import tsx tools/maps/sketch.mts <out-dir> [layout,layout...] [seed]
// North (the rifts) is up, the gate is at the bottom. Dark outline: a deck. Dashed: a tunnel. Red ring: a fork.
import { writeFileSync } from 'node:fs';
import { generateMap, heightAt, LAYOUTS, FORTRESS, CHASM_FLOOR, type MapData } from '../../src/sim/map';

/** the spots named in the document, per layout */
const SPOTS: Record<string, [string, number, number][]> = {
  'The Crossing': [['A', -23, 64], ['B', 1, -41], ['C', -20, -26]],
  'The Coil': [['A', -38, 60], ['B', 25, -24], ['C', 31, -41]],
  'The Descent': [['A', 0, -20], ['B', -9, -40], ['C', -54, 79]],
  'The Braid': [['A', 0, 51], ['B', 5, -31], ['C', -8, 65]],
};
const [out, which, seed] = [process.argv[2] ?? '.', (process.argv[3] ?? '3,4,6,7').split(',').map(Number), +(process.argv[4] ?? 3)];
const S = 3, X = (x: number) => ((x + 100) * S).toFixed(0), Z = (z: number) => ((100 - z) * S).toFixed(0);
const COL = ['#d9622b', '#2f7fd1', '#3f9a4c'];

function sketch(m: MapData): string {
  const g: string[] = [];
  const cell = 4;
  const tone = (x: number, z: number) => { const h = heightAt(m, x, z); return h < CHASM_FLOOR + 10 ? '#23243a' : h > 14 ? '#b9b7ad' : h > 8 ? '#c9cbb4' : h > 4 ? '#d6dcc0' : '#e3ead2'; };
  for (let z = -98; z < 100; z += cell) for (let x = -98; x < 100;) {
    const c = tone(x, z); let n = 1;
    while (x + n * cell < 100 && tone(x + n * cell, z) === c) n++;
    g.push(`<path fill="${c}" d="M${X(x - cell / 2)} ${Z(z + cell / 2)}h${n * cell * S}v${cell * S}h-${n * cell * S}z"/>`);
    x += n * cell;
  }
  const line = (p: MapData['paths'][number], a: number, b: number) => { let d = ''; for (let k = a; k <= b; k += k + 3 > b && k < b ? b - k : 3) { d += `${d ? 'L' : 'M'}${X(p.pts[k * 2])} ${Z(p.pts[k * 2 + 1])}`; if (k === b) break; } return d; };
  const upper: string[] = [];
  for (const p of m.paths) {
    const n = p.lvl.length, c = COL[p.road % 3];
    for (let a = 0; a < n;) {
      let b = a; while (b + 1 < n && p.lvl[b + 1] === p.lvl[a]) b++;
      const d = line(p, Math.max(0, a - 1), Math.min(n - 1, b + 1)), tunnel = p.lvl[a] && p.y[(a + b) >> 1] < heightAt(m, p.pts[(a + b) & ~1], p.pts[(a + b) | 1]) - 1;
      if (!p.lvl[a]) g.push(`<path d="${d}" stroke="${c}" stroke-width="${p.id < m.rifts ? 14 : 10}" fill="none"/>`);
      else if (tunnel) upper.push(`<path d="${d}" stroke="${c}" stroke-width="10" stroke-dasharray="6 6" fill="none"/>`);
      else upper.push(`<path d="${d}" stroke="#222" stroke-width="24" fill="none"/><path d="${d}" stroke="${c}" stroke-width="16" fill="none"/>`);
      a = b + 1;
    }
    // which way they walk
    for (let k = 14; k < n - 4; k += 34) { const ax = p.pts[k * 2], az = p.pts[k * 2 + 1], r = (Math.atan2(-(p.pts[k * 2 + 5] - az), p.pts[k * 2 + 4] - ax) * 180) / Math.PI; upper.push(`<path d="M-6 -5L6 0L-6 5z" fill="#fff" transform="translate(${X(ax)} ${Z(az)}) rotate(${r.toFixed(0)})"/>`); }
  }
  g.push(...upper, `<circle cx="${X(FORTRESS.x)}" cy="${Z(FORTRESS.z)}" r="${(FORTRESS.r - 3) * S}" fill="#8a8f98" stroke="#333"/>`);
  for (const f of m.forks.slice(0, 1)) g.push(`<circle cx="${X(f.x)}" cy="${Z(f.z)}" r="13" fill="none" stroke="#c00" stroke-width="4"/>`);
  for (const [t, x, z] of SPOTS[LAYOUTS[m.layout].name] ?? []) g.push(`<circle cx="${X(x)}" cy="${Z(z)}" r="13" fill="#ffd84a" stroke="#222" stroke-width="2"/><text x="${X(x)}" y="${+Z(z) + 6}" text-anchor="middle" font-family="sans-serif" font-size="17" font-weight="bold">${t}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${200 * S} ${200 * S}" width="600">${g.join('')}</svg>\n`;
}
for (const l of which) { const f = `${out}/${LAYOUTS[l].name.toLowerCase().replace(/^the /, '').replace(/ /g, '-')}.svg`; writeFileSync(f, sketch(generateMap(seed, 'barrows', l))); console.log(f); }
