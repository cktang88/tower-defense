// Top-down map plates straight from the sim: hillshaded heightfield, road mask, chasm, buildable ground,
// path centrelines with direction ticks, bridges, spawns and the fortress. Pure Node + zlib (no GPU, no browser),
// about 1 s per layout. Usage:
//   node --import tsx tools/lightrender/maps.mts [outDir=docs/screenshots] [seed=3] [px=512]
// writes map-<n>-<slug>.png per layout and map-all.png (a contact sheet).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { generateMap, heightAt, roadAt, canBuild, LAYOUTS, MAP_HALF, FORTRESS, CHASM_FLOOR, type MapData } from '../../src/sim/map.ts';

const outDir = process.argv[2] || 'docs/screenshots';
const seed = Number(process.argv[3] || 3);
const PX = Number(process.argv[4] || 512);

type Img = { w: number; h: number; d: Uint8Array };
const img = (w: number, h: number): Img => ({ w, h, d: new Uint8Array(w * h * 3) });

function png(im: Img): Buffer {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((im.w * 3 + 1) * im.h);
  for (let y = 0; y < im.h; y++) { raw[y * (im.w * 3 + 1)] = 0; Buffer.from(im.d.buffer, y * im.w * 3, im.w * 3).copy(raw, y * (im.w * 3 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(im.w, 0); ihdr.writeUInt32BE(im.h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const toPx = (x: number, z: number, n: number) => [((x + MAP_HALF) / (2 * MAP_HALF)) * n, ((MAP_HALF - z) / (2 * MAP_HALF)) * n]; // +z up
const put = (im: Img, x: number, y: number, c: number[], a = 1) => {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= im.w || y >= im.h) return;
  const k = (y * im.w + x) * 3; for (let i = 0; i < 3; i++) im.d[k + i] = Math.max(0, Math.min(255, im.d[k + i] * (1 - a) + c[i] * a));
};
const disc = (im: Img, cx: number, cy: number, r: number, c: number[], a = 1) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) put(im, cx + x, cy + y, c, a);
};
const line = (im: Img, x0: number, y0: number, x1: number, y1: number, c: number[], r = 1) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
  for (let i = 0; i <= n; i++) disc(im, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, c);
};

const PATH_COLOURS = [[235, 70, 60], [70, 150, 255], [250, 200, 40], [190, 90, 240]];

export function plate(map: MapData, n = PX): Img {
  const im = img(n, n);
  const m = (2 * MAP_HALF) / n;
  for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
    const x = -MAP_HALF + (px + 0.5) * m, z = MAP_HALF - (py + 0.5) * m;
    const h = heightAt(map, x, z);
    const dx = heightAt(map, x + 0.8, z) - heightAt(map, x - 0.8, z), dz = heightAt(map, x, z + 0.8) - heightAt(map, x, z - 0.8);
    const shade = Math.max(0.25, Math.min(1.3, 0.85 + (-dx + dz) * 0.35)); // light from the north-west
    let c: number[];
    if (h < CHASM_FLOOR + 8) c = [28, 22, 30];
    else {
      const t = Math.max(0, Math.min(1, (h + 4) / 30));
      c = t < 0.55 ? [80 + t * 120, 112 + t * 50, 62 + t * 40] : [146 + (t - 0.55) * 160, 140 + (t - 0.55) * 180, 130 + (t - 0.55) * 210];
      if (canBuild(map, x, z)) c = [c[0] * 0.8, c[1] * 1.08 + 10, c[2] * 0.75];
    }
    c = c.map((v) => v * shade);
    const r = roadAt(map, x, z);
    if (r > 0.05) c = c.map((v, i) => v * (1 - r * 0.85) + [196, 160, 112][i] * r * 0.85);
    put(im, px, py, c);
  }
  // fortress
  const [fx, fy] = toPx(FORTRESS.x, FORTRESS.z, n);
  disc(im, fx, fy, (FORTRESS.r / (2 * MAP_HALF)) * n, [120, 120, 130], 0.6);
  // bridges
  for (const b of map.bridges) {
    const ax = Math.sin(b.angle), az = Math.cos(b.angle);
    const [x0, y0] = toPx(b.x - ax * b.halfLength, b.z - az * b.halfLength, n), [x1, y1] = toPx(b.x + ax * b.halfLength, b.z + az * b.halfLength, n);
    line(im, x0, y0, x1, y1, [245, 245, 245], Math.max(2, (b.halfWidth / (2 * MAP_HALF)) * n));
  }
  // paths with direction ticks every 15 m
  map.paths.forEach((p, i) => {
    const col = PATH_COLOURS[i % PATH_COLOURS.length];
    const k = p.pts.length / 2;
    for (let j = 1; j < k; j++) {
      const [x0, y0] = toPx(p.pts[j * 2 - 2], p.pts[j * 2 - 1], n), [x1, y1] = toPx(p.pts[j * 2], p.pts[j * 2 + 1], n);
      line(im, x0, y0, x1, y1, col, 0.6);
    }
    for (let s = 15, j = 0; j < k; j++) if (p.cum[j] >= s) {
      s += 15;
      const tx = p.pts[j * 2] - p.pts[j * 2 - 2], tz = p.pts[j * 2 + 1] - p.pts[j * 2 - 1], l = Math.hypot(tx, tz) || 1;
      const [cx, cy] = toPx(p.pts[j * 2], p.pts[j * 2 + 1], n);
      const ux = tx / l, uy = -tz / l, sc = n / 200 * 2.2;
      line(im, cx, cy, cx - (ux + uy) * sc, cy - (uy - ux) * sc, col, 0.6);
      line(im, cx, cy, cx - (ux - uy) * sc, cy - (uy + ux) * sc, col, 0.6);
    }
    const [sx, sy] = toPx(p.spawn.x, p.spawn.z, n);
    disc(im, sx, sy, 5, [20, 20, 20]); disc(im, sx, sy, 3.5, col);
  });
  return im;
}

const slug = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]+/g, '-');
if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(outDir, { recursive: true });
  const tiles: Img[] = [];
  LAYOUTS.forEach((L, i) => {
    const im = plate(generateMap(seed, 'barrows', i));
    writeFileSync(`${outDir}/map-${i}-${slug(L.name)}.png`, png(im));
    tiles.push(im);
  });
  const cols = 4, rows = Math.ceil(tiles.length / cols), t = 256, sheet = img(cols * t, rows * t);
  tiles.forEach((im, i) => {
    const ox = (i % cols) * t, oy = Math.floor(i / cols) * t, s = im.w / t;
    for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
      const k = ((y * s | 0) * im.w + (x * s | 0)) * 3, o = ((oy + y) * sheet.w + ox + x) * 3;
      sheet.d[o] = im.d[k]; sheet.d[o + 1] = im.d[k + 1]; sheet.d[o + 2] = im.d[k + 2];
    }
  });
  writeFileSync(`${outDir}/map-all.png`, png(sheet));
  console.log(`wrote ${tiles.length} plates + map-all.png to ${outDir}`);
}
