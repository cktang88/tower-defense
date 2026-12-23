// The painted skin of the crowd bodies: one small picture per kind for both its crowd and its far mesh. Every shape of a recipe
// (crowd.mjs) is unrolled into a rectangle of its own; every texel then looks for the nearest place on the detailed sculpt and
// takes the close-up painter's colour there (hero-paint.mjs): eyes, folds of skin, seams, belts, rust, painted shadow.
// The recipe's colour stays the mean of each patch, so the values tuned for the zoomed-out game hold. Capes, shields and
// weapons, which the sculpt has not or has elsewhere, get cloth, iron, wood or fur by pattern.
import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { noise3, fbm } from './sdf.mjs';
import { order } from './order.mjs';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** rectangles (w, h in metres, k = density) into a square of `size` texels with `pad` between them: the largest scale that fits */
function pack(charts, size, pad) {
  const place = (s) => {
    const q = charts.map((c, i) => ({ i, w: Math.max(3, Math.round(c.w * c.k * s)), h: Math.max(3, Math.round(c.h * c.k * s)) })).sort((a, b) => b.h - a.h || b.w - a.w);
    // skyline: each one goes where it ends lowest
    const top = new Int32Array(size), out = [];
    for (const r of q) {
      const W = r.w + pad, H = r.h + pad; let best = -1, by = 1e9;
      for (let x = 0; x + W <= size; x++) { let y = 0; for (let k = 0; k < W; k++) y = Math.max(y, top[x + k]); if (y < by) { by = y; best = x; } }
      if (best < 0 || by + H > size) return null;
      for (let k = 0; k < W; k++) top[best + k] = by + H;
      out[r.i] = { x: best, y: by, w: r.w, h: r.h };
    }
    return out;
  };
  let lo = 1, hi = 20000, got = null;
  for (let i = 0; i < 26; i++) { const m = Math.sqrt(lo * hi), r = place(m); if (r) { got = r; lo = m; } else hi = m; }
  if (!got) throw new Error('the crowd charts do not fit');
  return { at: got, scale: lo };
}

/** the horde's sign on its banners, 0..1: a broad skull with fangs over crossed bones, a little worn */
function sign(u, v, W, L, H) {
  const x = (u / W - 0.46) * W / H, y = (v / L - 0.42) * L / H, r = Math.hypot(x / 0.13, (y + 0.03) / 0.11), jaw = Math.max(Math.abs(x) / 0.075, Math.abs(y - 0.09) / 0.055), eye = Math.hypot((Math.abs(x) - 0.055) / 0.034, (y + 0.02) / 0.036), tooth = Math.abs(((x / 0.036 + 10.5) % 1) - 0.5) > 0.36 && y > 0.075;
  const bone = Math.abs(Math.abs(x) * 0.62 - Math.abs(y - 0.02)) < 0.02 && Math.abs(x) < 0.21 && r > 1.15 && jaw > 1.2;
  return ((r < 1 || jaw < 1) && eye > 1 && !tooth) || bone ? smooth(-0.55, -0.25, noise3(u * 30 / H, v * 30 / H, 2)) : 0;
}

/** colour of the patterns, as factors on the recipe's colour; u, v in metres from the patch's corner, W and L its size, H the body's height */
const PATTERN = {
  cloth(u, v, W, L, H, sd) {
    const q = 9 / H, fold = noise3(u * q * 2.2 + sd, v * q * 0.35, sd) + 0.5 * noise3(u * q * 5 + sd, v * q * 0.7, sd + 3), end = L - v, hem = smooth(0.012 * H, 0.004 * H, Math.abs(end - 0.035 * H));
    const stain = smooth(0.1, 0.55, fbm(u * q + 3, v * q, sd, 3)), stitch = hem * (Math.sin((u / H) * 260) > -0.2 ? 1 : 0.2), tear = smooth(0.05 * H, 0, end + 0.05 * H * noise3(u * q * 4, sd, 1));
    return (1 + 0.75 * fold) * (1 - 0.45 * stain) * (1 - 0.4 * tear) * (1 + 0.5 * stitch);
  },
  iron(u, v, W, L, H, sd) {
    const q = 14 / H, rust = smooth(0.1, 0.5, fbm(u * q + sd, v * q, sd, 3)), rim = smooth(0.03 * H, 0.008 * H, Math.min(u, v, W - u, L - v)), sc = smooth(0.05, 0, Math.abs(noise3((u + v) * q * 0.7, (u - v) * q * 3, sd)));
    const k = (0.85 + 0.35 * noise3(u * q * 0.8, v * q * 0.8, sd)) * (1 + 0.9 * rim) * (1 + 0.35 * sc); return [k * (1 + 0.35 * rust), k * (1 - 0.25 * rust), k * (1 - 0.5 * rust)];
  },
  leather(u, v, W, L, H, sd) { const q = 16 / H, w = noise3(u * q, v * q, sd) * 0.6 + noise3(u * q * 2.6, v * q * 2.6, sd) * 0.4, seam = smooth(0.012 * H, 0.004 * H, Math.abs(((u / W) * 4) % 1 - 0.5) * W * 0.25); return (0.95 + 0.7 * w) * (1 - 0.5 * seam) * (0.8 + 0.5 * smooth(L, 0, v)); },
  wood(u, v, W, L, H, sd) { const q = 20 / H, g = noise3(u * q * 2.5, v * q * 0.3, sd), knot = smooth(0.06, 0, Math.abs(noise3(u * q * 1.2, v * q * 0.18, sd + 5))); return (1 + 0.55 * g) * (1 - 0.6 * knot); },
  /** an ear seen from above: a light rim round a dark, reddish hollow; v runs from the head to the tip */
  ear(u, v, W, L, H, sd) { const x = Math.abs(u / W - 0.5) * 2, y = v / L, hollow = smooth(0.8, 0.45, x) * smooth(0.95, 0.6, y), k = (1.15 + 0.25 * noise3(u * 40 / H, v * 40 / H, sd)) * (1 - 0.15 * y); return [k * (1 - 0.35 * hollow), k * (1 - 0.66 * hollow), k * (1 - 0.6 * hollow)]; },
  fur(u, v, W, L, H, sd) { const q = 26 / H, s = noise3(u * q, v * q * 0.18, sd) + 0.6 * noise3(u * q * 2.3, v * q * 0.3, sd + 2), clump = noise3(u * q * 0.35, v * q * 0.35, sd); return (0.85 + 0.65 * s) * (1 + 0.5 * clump) * (0.75 + 0.5 * smooth(0, 1, v / L)); },
};

/**
 * Gives the dressed meshes their TEXCOORD_0 and paints the picture. meshes: [{ mesh, charts, tris, corner }] as crowd.mjs makes
 * them: charts { w, h, k, how, bone }, corner: per vertex { c: chart, u, v } in metres.
 */
export async function paintCrowd(kind, meshes, height, joints, size = 256) {
  const { loadHero, makeShader, shadeTexel } = await import('./hero-paint.mjs');
  const T = await loadHero(kind), sh = makeShader(kind, T), H = height;
  const body = T.parts.map((p, i) => (p.prims.some((q) => q.kit) || p.o.pose ? -1 : i)).filter((i) => i >= 0);
  // the nearest place on the sculpt: a few steps down its distance field
  const land = (p) => {
    let q = p, part = -1, d = 1e9;
    for (let s = 0; s < 7; s++) {
      d = 1e9; for (const i of body) { const e = sh.wide[i].d(...q); if (e < d) { d = e; part = i; } }
      if (Math.abs(d) < 0.0015 * H || d > 1e8) break;
      const F = sh.wide[part], h = 0.004 * H, g = unit([F.d(q[0] + h, q[1], q[2]) - F.d(q[0] - h, q[1], q[2]), F.d(q[0], q[1] + h, q[2]) - F.d(q[0], q[1] - h, q[2]), F.d(q[0], q[1], q[2] + h) - F.d(q[0], q[1], q[2] - h)]);
      q = q.map((v, e) => v - g[e] * clamp(d, -0.05 * H, 0.05 * H) * 0.9);
    }
    return Math.abs(d) < 0.01 * H && Math.hypot(...q.map((v, e) => v - p[e])) < 0.13 * H ? { q, part } : null;
  };
  const charts = meshes.flatMap((m) => m.charts), { at, scale } = pack(charts, size, 2);
  const px = new Float32Array(size * size * 3), tone = new Float32Array(size * size).fill(1), full = new Uint8Array(size * size); let first = 0, hits = 0, texels = 0;
  for (const m of meshes) {
    const n = m.corner.length, uv = new Float32Array(n * 2), A = m.mesh.attributes, C = A.COLOR_0.array, P = A.POSITION.array, N = A.NORMAL.array, M = A._MAT.array, XY = new Float32Array(n * 2);
    m.corner.forEach((c, i) => { const r = at[first + c.c], q = charts[first + c.c]; XY[i * 2] = r.x + 0.5 + (c.u / q.w) * (r.w - 1); XY[i * 2 + 1] = r.y + 0.5 + (c.v / q.h) * (r.h - 1); uv[i * 2] = XY[i * 2] / size; uv[i * 2 + 1] = XY[i * 2 + 1] / size; });
    A.TEXCOORD_0 = { array: uv, type: 'VEC2' };
    // gear keeps its own light: a blade in a shadowed hand still flashes
    const J = A.JOINTS_0.array, V = A._VARIANT.array, vn = V.length / n, light = Float32Array.from({ length: n }, (_, i) => (V[i * vn] ? 1 : order(kind, joints[J[i * 4]].name)));
    const groups = new Map(), ix = m.mesh.indices, done = new Map();
    for (let t = 0; t < ix.length; t += 3) {
      const I = [ix[t], ix[t + 1], ix[t + 2]], U = I.map((i) => [XY[i * 2], XY[i * 2 + 1]]), ci = m.corner[I[0]].c, q = charts[first + ci];
      const e1 = [U[1][0] - U[0][0], U[1][1] - U[0][1]], e2 = [U[2][0] - U[0][0], U[2][1] - U[0][1]], det = e1[0] * e2[1] - e1[1] * e2[0]; if (Math.abs(det) < 1e-6) continue;
      const x0 = Math.floor(Math.min(...U.map((u) => u[0]))) - 1, x1 = Math.ceil(Math.max(...U.map((u) => u[0]))) + 1, y0 = Math.floor(Math.min(...U.map((u) => u[1]))) - 1, y1 = Math.ceil(Math.max(...U.map((u) => u[1]))) + 1;
      for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) {
        const dx = x + 0.5 - U[0][0], dy = y + 0.5 - U[0][1]; let b1 = (dx * e2[1] - dy * e2[0]) / det, b2 = (e1[0] * dy - e1[1] * dx) / det, b0 = 1 - b1 - b2;
        const out = Math.min(b0, b1, b2), o = y * size + x; if (out < -0.75 / Math.sqrt(Math.abs(det)) - 1e-6 || (done.has(o) && done.get(o) >= Math.min(0, out))) continue;
        done.set(o, Math.min(0, out)); b0 = Math.max(0, b0); b1 = Math.max(0, b1); b2 = Math.max(0, b2); const s = b0 + b1 + b2, B = [b0 / s, b1 / s, b2 / s];
        const mix = (a, w) => Array.from({ length: 3 }, (_, e) => a[I[0] * w + e] * B[0] + a[I[1] * w + e] * B[1] + a[I[2] * w + e] * B[2]);
        const p = mix(P, 3), nn = unit(mix(N, 3)), want = mix(C, 4).map((v) => s2l(v / 255)), glow = M[I[0] * 4 + 2] > 127, metal = M[I[0] * 4 + 1] > 60;
        texels++; full[o] = 1; tone[o] = glow ? 1 : light[I[0]] * B[0] + light[I[1]] * B[1] + light[I[2]] * B[2];
        if (glow) { px.set(want, o * 3); continue; }
        let c = null, eye = false;
        if (q.how === 'sculpt') {
          const h = land(p);
          if (h) {
            const t1 = unit(Math.abs(nn[1]) < 0.9 ? [nn[2], 0, -nn[0]] : [0, -nn[2], nn[1]]), t2 = cross(nn, t1), r = shadeTexel(sh, h.part, h.q, nn, { T: t1, B: t2 }, 1 / (scale * q.k));
            const lit = 1 + 0.55 * ((r[3] / 127.5 - 1) * t1[1] + (r[4] / 127.5 - 1) * t2[1]) + 0.25 * ((r[4] / 127.5 - 1) * t2[2]); // relief as painted light, from above and the front
            c = [r[0], r[1], r[2]].map((v) => s2l(v / 255) * clamp(lit, 0.45, 1.6)); eye = r[8] > 90; hits++;
            if (want[0] < 3 * want[1] && c[0] > 2.4 * c[1]) { const g = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; c = [g * 1.45, g * 0.95, g * 0.6]; } // the sculpt's red rags are for the few: here they are leather
            if (q.bald && nn[1] > 0.1) { const lum = (a) => a[0] * 0.3 + a[1] * 0.6 + a[2] * 0.1, t = smooth(0.3, 0.6, lum(c) / Math.max(1e-6, lum(want))), k = PATTERN.leather(p[0] + 5, p[2] + 5, q.w * 9, q.h * 9, H, 3); c = c.map((v, e) => v * t + want[e] * k * (1 - t)); }
          }
        }
        if (!c) {
          const how = q.how === 'sculpt' ? (metal ? 'iron' : 'fur') : q.how, cu = B[0] * m.corner[I[0]].u + B[1] * m.corner[I[1]].u + B[2] * m.corner[I[2]].u, cv = B[0] * m.corner[I[0]].v + B[1] * m.corner[I[1]].v + B[2] * m.corner[I[2]].v;
          const k = PATTERN[how === 'banner' ? 'cloth' : how](cu, cv, q.w, q.h, H, (first + ci) * 7.3); c = want.map((v, e) => v * clamp(Array.isArray(k) ? k[e] : k, 0.25, 2.2));
          if (how === 'banner') { const m = sign(cu, cv, q.w, q.h, H); if (m > 0.3) { px.set(c.map((v, e) => v * (1 - m) + [0.52, 0.44, 0.3][e] * m * clamp(Number(k), 0.6, 1.2)), o * 3); continue; } }
        }
        if (eye) { px.set(c, o * 3); continue; }
        const key = `${ci}/${C[I[0] * 4]},${C[I[0] * 4 + 1]},${C[I[0] * 4 + 2]}`; let g = groups.get(key); if (!g) groups.set(key, (g = { t: [], c: [0, 0, 0], w: [0, 0, 0] }));
        g.t.push(o, ...c); for (let e = 0; e < 3; e++) { g.c[e] += c[e]; g.w[e] += want[e]; }
      }
    }
    // each patch keeps the recipe's mean colour; what is painted on it keeps its shape and most of its own hue
    for (const g of groups.values()) { const k = g.c.map((v, e) => clamp(g.w[e] / Math.max(v, 1e-6), 0.2, 6)); for (let i = 0; i < g.t.length; i += 4) for (let e = 0; e < 3; e++) px[g.t[i] * 3 + e] = g.t[i + 1 + e] * k[e]; }
    first += m.charts.length;
  }
  for (let o = 0; o < size * size; o++) for (let e = 0; e < 3; e++) px[o * 3 + e] *= tone[o];
  // colours run on into the gaps, or the smaller copies of the picture would mix in black
  let edge = full; for (let it = 0; it < 6; it++) { const nx = Uint8Array.from(edge); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = y * size + x; if (edge[o]) continue; let n = 0; const a = [0, 0, 0]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= size || Y >= size || !edge[Y * size + X]) continue; n++; for (let e = 0; e < 3; e++) a[e] += px[(Y * size + X) * 3 + e]; } if (n) { nx[o] = 1; for (let e = 0; e < 3; e++) px[o * 3 + e] = a[e] / n; } } edge = nx; }
  const img = new PNG({ width: size, height: size }); for (let o = 0; o < size * size; o++) { for (let e = 0; e < 3; e++) img.data[o * 4 + e] = Math.round(clamp(l2s(clamp(px[o * 3 + e], 0, 1)), 0, 1) * 255); img.data[o * 4 + 3] = 255; }
  const webp = execFileSync('python3', ['-I', '-c', 'import sys, io\nfrom PIL import Image\nb = io.BytesIO(); Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB").save(b, "WEBP", quality=82, method=6); sys.stdout.buffer.write(b.getvalue())'], { input: PNG.sync.write(img) });
  console.log(`  ${kind}: ${charts.length} patches, ${Math.round((texels / size / size) * 100)}% used, ${Math.round((hits / texels) * 100)}% from the sculpt, ${(scale * 0.01).toFixed(1)} texels per cm, ${(webp.length / 1024).toFixed(0)} KB`);
  return webp;
}
