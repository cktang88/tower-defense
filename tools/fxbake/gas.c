// A small gas and fire simulation on the processor, recorded from the game's camera into flipbook planes.
//   cc -O3 -march=native -ffast-math -fopenmp gas.c -o gas -lm && ./gas <scene> <out.raw> [grid] [pixels]
// tools/fxbake/bake.py builds it, runs it and packs the result; see there.
//
// The solver (burning, buoyancy, expansion, vorticity confinement, MacCormack transport, detail that rides on the flow) and
// the look of soot over fire are adapted from VFX Forge, engine/05_fluid.js, engine/06_volume.js and effects/explosion.js:
//   MIT License. Copyright (c) 2026 Kevin Ngo. https://github.com/kevintngo/vfx-forge
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
//   files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
//   modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
//   Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice
//   shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY
//   OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
//   PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
//   THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// New here: it runs on the processor, light comes from six sides, and heat and movement are recorded as planes of their own.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef float f;
typedef struct { f x, y, z; } V;
static inline V v3(f x, f y, f z) { V a = {x, y, z}; return a; }
static inline V add(V a, V b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, f k) { return v3(a.x * k, a.y * k, a.z * k); }
static inline f dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline f len(V a) { return sqrtf(dot(a, a)); }
static inline f clampf(f x, f a, f b) { return x < a ? a : x > b ? b : x; }
static inline f mixf(f a, f b, f k) { return a + (b - a) * k; }
static inline f sst(f a, f b, f x) { f t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------- noise
static unsigned pcg(unsigned v) { v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28) + 4)) ^ v) * 277803737u; return (v >> 22) ^ v; }
static f rnd3(int x, int y, int z, int s) { return pcg(x + pcg(y + pcg(z + pcg(s)))) / 4294967296.0f; }
static f perlin(f x, f y, f z, int per, int seed) {
  int X = floorf(x), Y = floorf(y), Z = floorf(z); f fx = x - X, fy = y - Y, fz = z - Z, r = 0;
  f u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  for (int k = 0; k < 8; k++) {
    int a = k & 1, b = (k >> 1) & 1, c = k >> 2, gx = X + a, gy = Y + b, gz = Z + c;
    if (per) { gx = ((gx % per) + per) % per; gy = ((gy % per) + per) % per; gz = ((gz % per) + per) % per; }
    f th = rnd3(gx, gy, gz, seed) * 6.2831853f, h = rnd3(gx, gy, gz, seed + 77) * 2 - 1, q = sqrtf(1 - h * h);
    r += (cosf(th) * q * (fx - a) + sinf(th) * q * (fy - b) + h * (fz - c)) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  }
  return r * 1.5f;
}
static f gn(V p) { return perlin(p.x, p.y, p.z, 0, 5); }
static f worley(f x, f y, f z, int per, int seed) {
  int X = floorf(x), Y = floorf(y), Z = floorf(z); f best = 9;
  for (int c = -1; c < 2; c++) for (int b = -1; b < 2; b++) for (int a = -1; a < 2; a++) {
    int gx = (X + a + per) % per, gy = (Y + b + per) % per, gz = (Z + c + per) % per;
    f dx = X + a + rnd3(gx, gy, gz, seed) - x, dy = Y + b + rnd3(gx, gy, gz, seed + 1) - y, dz = Z + c + rnd3(gx, gy, gz, seed + 2) - z, d = dx * dx + dy * dy + dz * dz;
    if (d < best) best = d;
  }
  return sqrtf(best);
}
#define NT 64
static f *NZ; // billow, fine, soft, and three curl components
static void bakeNoise(void) {
  NZ = malloc(sizeof(f) * NT * NT * NT * 6); f *P = malloc(sizeof(f) * NT * NT * NT * 3);
#pragma omp parallel for
  for (int z = 0; z < NT; z++) for (int y = 0; y < NT; y++) for (int x = 0; x < NT; x++) {
    f u = (f)x / NT, v = (f)y / NT, w = (f)z / NT, *o = NZ + 6 * (x + NT * (y + NT * z)), *p = P + 3 * (x + NT * (y + NT * z));
    f w1 = 1 - worley(u * 4, v * 4, w * 4, 4, 11), w2 = 1 - worley(u * 8, v * 8, w * 8, 8, 21), w3 = 1 - worley(u * 16, v * 16, w * 16, 16, 31);
    f pn = perlin(u * 4, v * 4, w * 4, 4, 41) + 0.5f * perlin(u * 8, v * 8, w * 8, 8, 42);
    o[0] = clampf((w1 * 0.62f + w2 * 0.28f + w3 * 0.1f) * 1.25f - 0.08f + pn * 0.22f, 0, 1);
    o[1] = clampf(w2 * 0.6f + w3 * 0.4f, 0, 1);
    o[2] = pn;
    for (int k = 0; k < 3; k++) p[k] = perlin(u * 4, v * 4, w * 4, 4, 61 + k * 9) + 0.5f * perlin(u * 8, v * 8, w * 8, 8, 62 + k * 9);
  }
#define PA(x, y, z, k) P[3 * (((x) & 63) + NT * (((y) & 63) + NT * ((z) & 63))) + k]
  for (int z = 0; z < NT; z++) for (int y = 0; y < NT; y++) for (int x = 0; x < NT; x++) {
    f *o = NZ + 6 * (x + NT * (y + NT * z)) + 3, s = 4.0f;
    o[0] = s * ((PA(x, y + 1, z, 2) - PA(x, y - 1, z, 2)) - (PA(x, y, z + 1, 1) - PA(x, y, z - 1, 1)));
    o[1] = s * ((PA(x, y, z + 1, 0) - PA(x, y, z - 1, 0)) - (PA(x + 1, y, z, 2) - PA(x - 1, y, z, 2)));
    o[2] = s * ((PA(x + 1, y, z, 1) - PA(x - 1, y, z, 1)) - (PA(x, y + 1, z, 0) - PA(x, y - 1, z, 0)));
  }
  free(P);
}
/** `n` neighbouring planes of the noise block from plane `k`, at p (one block = one unit) */
static inline void nz(V p, int k, int n, f *r) {
  f x = (p.x - floorf(p.x)) * NT, y = (p.y - floorf(p.y)) * NT, z = (p.z - floorf(p.z)) * NT; int X = x, Y = y, Z = z; x -= X; y -= Y; z -= Z;
  for (int i = 0; i < n; i++) r[i] = 0;
  for (int c = 0; c < 8; c++) {
    int a = c & 1, b = (c >> 1) & 1, d = c >> 2; f w = (a ? x : 1 - x) * (b ? y : 1 - y) * (d ? z : 1 - z), *q = NZ + 6 * (((X + a) & 63) + NT * (((Y + b) & 63) + NT * ((Z + d) & 63))) + k;
    for (int i = 0; i < n; i++) r[i] += w * q[i];
  }
}

// ---------------------------------------------------------------- the box
static int X, Y, Z, N; static f H, OX, OZ; // cells, cell size, corner
#define I(x, y, z) ((x) + X * ((y) + Y * (z)))
static inline V at(int x, int y, int z) { return v3(OX + (x + 0.5f) * H, (y + 0.5f) * H, OZ + (z + 0.5f) * H); }
static f *vel[3], *hat[3], *tmp[3], *sc[4], *sh[4], *st[4], *rest[6], *force[3], *expd, *curlv[4], *prs, *rhs;
enum { TEMP, FUEL, SMOKE, FLAME };
static f *grid(int n) { return calloc(n, sizeof(f)); }
static inline f tri(const f *a, f x, f y, f z) { // cell coordinates: centres at whole numbers
  x = clampf(x, 0, X - 1.001f); y = clampf(y, 0, Y - 1.001f); z = clampf(z, 0, Z - 1.001f);
  int i = x, j = y, k = z; x -= i; y -= j; z -= k; const f *p = a + I(i, j, k); int s = X, t = X * Y;
  f a0 = p[0] + (p[1] - p[0]) * x, a1 = p[s] + (p[s + 1] - p[s]) * x, b0 = p[t] + (p[t + 1] - p[t]) * x, b1 = p[t + s] + (p[t + s + 1] - p[t + s]) * x;
  a0 += (a1 - a0) * y; b0 += (b1 - b0) * y; return a0 + (b0 - a0) * z;
}
static inline void lim(const f *a, f x, f y, f z, f *mn, f *mx) {
  int i = clampf(x, 0, X - 1.001f), j = clampf(y, 0, Y - 1.001f), k = clampf(z, 0, Z - 1.001f); const f *p = a + I(i, j, k); *mn = 1e9f; *mx = -1e9f;
  for (int c = 0; c < 8; c++) { f q = p[(c & 1) + X * ((c >> 1) & 1) + X * Y * (c >> 2)]; if (q < *mn) *mn = q; if (q > *mx) *mx = q; }
}
/** speed at cell coordinates (parts of it sit on the faces: x at i - 1/2) */
static inline V speed(f x, f y, f z) { return v3(tri(vel[0], x + 0.5f, y, z), tri(vel[1], x, y + 0.5f, z), tri(vel[2], x, y, z + 0.5f)); }
static inline V back(f x, f y, f z, f k) { V v = speed(x, y, z); v = speed(x - 0.5f * k * v.x, y - 0.5f * k * v.y, z - 0.5f * k * v.z); return v3(x - k * v.x, y - k * v.y, z - k * v.z); }
#define ALL(...) _Pragma("omp parallel for schedule(static)") for (int z = 0; z < Z; z++) for (int y = 0; y < Y; y++) for (int x = 0; x < X; x++) { int i = I(x, y, z); __VA_ARGS__ }
static f openAt(V b) { return sst(-1.5f, 0, b.x) * sst(X + 0.5f, X - 1, b.x) * sst(-1.5f, 0, b.z) * sst(Z + 0.5f, Z - 1, b.z) * sst(Y + 0.5f, Y - 1, b.y); }
static void swp(f **a, f **b) { f *t = *a; *a = *b; *b = t; }

static void transport(f dt, int reset0, int reset1) {
  f k = dt / H;
  for (int a = 0; a < 3; a++) {
    f ox = a == 0 ? -0.5f : 0, oy = a == 1 ? -0.5f : 0, oz = a == 2 ? -0.5f : 0; f *src = vel[a];
    ALL(V b = back(x + ox, y + oy, z + oz, k); hat[a][i] = tri(src, b.x - ox, b.y - oy, b.z - oz);)
  }
  for (int a = 0; a < 3; a++) {
    f ox = a == 0 ? -0.5f : 0, oy = a == 1 ? -0.5f : 0, oz = a == 2 ? -0.5f : 0; f *src = vel[a], *h = hat[a];
    ALL(V g = back(x + ox, y + oy, z + oz, -k); f r = h[i] + 0.5f * (src[i] - tri(h, g.x - ox, g.y - oy, g.z - oz)); V b = back(x + ox, y + oy, z + oz, k); f mn, mx; lim(src, b.x - ox, b.y - oy, b.z - oz, &mn, &mx); tmp[a][i] = r < mn || r > mx ? h[i] : r;)
  }
  for (int s = 0; s < 4; s++) { ALL(V b = back(x, y, z, k); sh[s][i] = tri(sc[s], b.x, b.y, b.z) * openAt(b);) }
  for (int s = 0; s < 4; s++) {
    ALL(V g = back(x, y, z, -k); V b = back(x, y, z, k); f r = sh[s][i] + 0.5f * (sc[s][i] - tri(sh[s], g.x, g.y, g.z)); f mn, mx; lim(sc[s], b.x, b.y, b.z, &mn, &mx); r = clampf(r, mn, mx); if (openAt(b) < 0.999f) r = sh[s][i]; st[s][i] = r > 0 ? r : 0;)
  }
  for (int q = 0; q < 6; q++) { // where each bit of gas came from: the fine detail is read there, so it rides along
    int now = q < 3 ? reset0 : reset1, c = q % 3; f *src = rest[q], *dst = sh[0];
    ALL(V b = back(x, y, z, k); V w = at(x, y, z); if (now) dst[i] = c == 0 ? w.x : c == 1 ? w.y : w.z;
      else if (b.x < 0 || b.y < 0 || b.z < 0 || b.x > X - 1 || b.y > Y - 1 || b.z > Z - 1) dst[i] = c == 0 ? OX + (b.x + 0.5f) * H : c == 1 ? (b.y + 0.5f) * H : OZ + (b.z + 0.5f) * H; else dst[i] = tri(src, b.x, b.y, b.z);)
    swp(&rest[q], &sh[0]);
  }
  for (int a = 0; a < 3; a++) swp(&vel[a], &tmp[a]);
  for (int s = 0; s < 4; s++) swp(&sc[s], &st[s]);
}

// ---------------------------------------------------------------- pressure: multigrid
typedef struct { int x, y, z; f h2, *p, *r, *e; } Level;
static Level lv[8]; static int LN;
static void smoothL(Level *L, int n) {
  int X = L->x, Y = L->y, Z = L->z; f *p = L->p, *r = L->r, h2 = L->h2;
  for (int it = 0; it < n * 2; it++) {
#pragma omp parallel for schedule(static)
    for (int z = 0; z < Z; z++) for (int y = 0; y < Y; y++) for (int x = (z + y + it) & 1; x < X; x += 2) {
      int i = I(x, y, z); f s = 0, d = 6;
      if (x) s += p[i - 1]; else d++; if (x < X - 1) s += p[i + 1]; else d++;
      if (y) s += p[i - X]; else d--; if (y < Y - 1) s += p[i + X]; else d++;
      if (z) s += p[i - X * Y]; else d++; if (z < Z - 1) s += p[i + X * Y]; else d++;
      p[i] += ((s - h2 * r[i]) / d - p[i]) * 1.1f;
    }
  }
}
static void cycle(int l) {
  Level *L = lv + l; if (l == LN - 1) { smoothL(L, 24); return; }
  smoothL(L, 2);
  Level *C = L + 1; int X = L->x, Y = L->y, Z = L->z; f *p = L->p;
#pragma omp parallel for schedule(static)
  for (int z = 0; z < Z; z++) for (int y = 0; y < Y; y++) for (int x = 0; x < X; x++) {
    int i = I(x, y, z); f s = 0, d = 6;
    if (x) s += p[i - 1]; else d++; if (x < X - 1) s += p[i + 1]; else d++;
    if (y) s += p[i - X]; else d--; if (y < Y - 1) s += p[i + X]; else d++;
    if (z) s += p[i - X * Y]; else d++; if (z < Z - 1) s += p[i + X * Y]; else d++;
    L->e[i] = L->r[i] - (s - d * p[i]) / L->h2;
  }
  for (int z = 0; z < C->z; z++) for (int y = 0; y < C->y; y++) for (int x = 0; x < C->x; x++) {
    f s = 0; for (int k = 0; k < 8; k++) s += L->e[I(2 * x + (k & 1), 2 * y + ((k >> 1) & 1), 2 * z + (k >> 2))];
    int c = x + C->x * (y + C->y * z); C->r[c] = s / 8; C->p[c] = 0;
  }
  cycle(l + 1);
#pragma omp parallel for schedule(static)
  for (int z = 0; z < Z; z++) for (int y = 0; y < Y; y++) for (int x = 0; x < X; x++) p[I(x, y, z)] += C->p[x / 2 + C->x * (y / 2 + C->y * (z / 2))];
  smoothL(L, 2);
}
static void project(void) {
  ALL(f d = (x < X - 1 ? vel[0][i + 1] : vel[0][i]) - vel[0][i] + (y < Y - 1 ? vel[1][i + X] : vel[1][i]) - vel[1][i] + (z < Z - 1 ? vel[2][i + X * Y] : vel[2][i]) - vel[2][i]; rhs[i] = d / H - expd[i];)
  for (int k = 0; k < 3; k++) cycle(0);
  ALL(f p = prs[i]; vel[0][i] -= (p - (x ? prs[i - 1] : -p)) / H; vel[1][i] = y ? vel[1][i] - (p - prs[i - X]) / H : 0; vel[2][i] -= (p - (z ? prs[i - X * Y] : -p)) / H;)
}

// ---------------------------------------------------------------- what is set alight
typedef struct {
  f buoyancy, weight, vorticity, turbulence, turbFreq, turbScroll, damping, ignition, burnRate, heat, soot, expansion, flameDecay, cooling, coolingLinear, insulation, smokeFade, windX, windZ, windRate, maxSpeed, rest;
} Gas;
typedef struct {
  /** width and height of the box and of the picture (units: the blast's radius), how far up the picture's middle looks */
  f box, high, view, look; int frames; f life, power; int rate;
  f density, detail, detailScale, warp, tempDetail, erode, t0, t1, albedo, emit, slope, crust;
  void (*source)(V p, f t, f dt, V vel, f *s, V *push, f *grow);
  void (*tune)(f t);
  /** a fire that burns on: seconds before the recording, and pictures more than a round has, to blend its end into its start; `pitch` of the camera */
  f warm; int over; f pitch;
} Scene;
static Gas G; static Scene S; static int SEED = 1; static f PITCH = 0.93f;

static void blastSource(V p, f t, f dt, V vel, f *s, V *push, f *grow) {
  f r = hypotf(p.x, p.z); V c = v3(0, 0.26f, 0), q = sub(p, c); f L = len(q); V d = mul(q, 1 / (L + 1e-4f)), sd = v3(SEED * 7.1f, SEED * 3.3f, 0);
  if (t < 0.07f && L < 1.4f) { // the charge: clumps of fuel, torn into lobes
    V n = v3(gn(add(mul(p, 5.1f), sd)), gn(add(mul(p, 5.1f), v3(17.7f, 0, 0))), gn(add(mul(p, 5.1f), v3(41.3f, 0, 0))));
    f R = 0.24f + 0.44f * (1 - expf(-t / 0.022f)), lob = gn(add(mul(d, 1.7f), sd)) * 1.0f + gn(add(mul(d, 4.5f), v3(1.9f, 0, 0))) * 0.45f;
    f m = sst(0.05f, -0.05f, L * (1 + 0.2f * d.y) - R * (1 + 0.25f * n.x + lob));
    if (m > 0) {
      f cl = sst(-0.35f, 0.45f, gn(add(mul(p, 6.5f), v3(7, 0, 0))));
      s[FUEL] = fmaxf(s[FUEL], mixf(0.5f, 2.2f, cl) * m); s[TEMP] = fmaxf(s[TEMP], mixf(0.8f, 3.0f, cl) * m); s[SMOKE] = fmaxf(s[SMOKE], mixf(0.8f, 0.12f, cl) * m);
      *push = add(*push, mul(add(d, mul(n, 0.3f)), (5.1f + 3.1f * n.y) * m * dt / 0.05f * (1 - sst(0.03f, 0.07f, t)))); *grow += 5 * m;
    }
  }
  // tongues thrown out along the ground, and dust they raise
  if (t < 0.5f && p.y < 0.5f && r > 0.2f) for (int i = 0; i < 9; i++) {
    f a = i * 0.698f + 0.5f * rnd3(i, SEED, 3, 1), l = 0.6f + 0.4f * rnd3(i, SEED, 5, 1), dx = cosf(a), dz = sinf(a), al = p.x * dx + p.z * dz, side = fabsf(p.z * dx - p.x * dz);
    if (al < 0.2f) continue;
    f reach = 0.3f + 0.95f * l * (1 - expf(-t / 0.06f)), m = sst(reach, reach - 0.3f, al) * sst(0.1f + 0.17f * al, 0.03f, side) * sst(0.26f, 0.05f, p.y) * sst(-0.3f, 0.3f, gn(add(mul(p, 6), v3(17, i, 0))));
    if (m <= 0) continue;
    if (t < 0.05f) { s[FUEL] = fmaxf(s[FUEL], 0.45f * m); s[TEMP] = fmaxf(s[TEMP], 1.2f * m); push->x += dx * 9 * m * dt / 0.05f; push->z += dz * 9 * m * dt / 0.05f; }
    s[SMOKE] += 4 * m * expf(-t * 5) * dt; push->y += 1.4f * m * dt;
  }
  // the heart goes on burning for a moment
  if (p.y < 0.3f && r < 0.7f && t < 0.6f) { f m = sst(0.45f, 0.05f, r) * sst(0.26f, 0, p.y) * (1 - sst(0.25f, 0.6f, t)); s[FUEL] += 2.2f * m * dt; s[TEMP] = fmaxf(s[TEMP], 0.9f * m); push->y += 3 * m * dt; }
}
static void blastTune(f t) {
  G.vorticity = mixf(17, 4, sst(0.12f, 0.8f, t)); G.turbulence = mixf(3.2f, 0.6f, sst(0.6f, 1.5f, t)); G.maxSpeed = t < 0.15f ? 18 : 8;
  G.buoyancy = mixf(1.1f, 1.45f, sst(0.15f, 0.5f, t)); G.smokeFade = mixf(0.05f, 1.1f, sst(0.5f, 1.2f, t)); S.density = 17 * (1 - 0.94f * sst(0.5f, 1.5f, t)); S.crust = mixf(1.05f, 0.52f, sst(0.03f, 0.34f, t)) - 0.1f * sst(0.5f, 1.2f, t);
}

/** a fire on the ground, one unit high or so: tongues that tear off and go out */
static void fireSource(V p, f t, f dt, V vel, f *s, V *push, f *grow) {
  f r = hypotf(p.x, p.z), n = gn(v3(p.x * 4.2f + 3, t * 2.6f, p.z * 4.2f)), m = sst(0.46f, 0.16f, r + 0.3f * n) * sst(0.22f, 0.02f, p.y);
  if (m <= 0) return;
  f hot = clampf(0.62f + 1.5f * gn(v3(p.x * 6, 9 + t * 4.2f, p.z * 6)), 0, 1.4f);
  s[FUEL] = fmaxf(s[FUEL], 1.15f * m * hot); s[TEMP] = fmaxf(s[TEMP], 1.6f * m * hot); s[SMOKE] = fmaxf(s[SMOKE], 0.1f * m); push->y += 5 * m * dt;
}
/** the same fire along a line, three units wide: uneven tongues that join into one blaze */
static void sheetSource(V p, f t, f dt, V vel, f *s, V *push, f *grow) {
  f n = gn(v3(p.x * 2.3f + 5, t * 1.7f, p.z * 3)), m = sst(1.45f, 1.15f, fabsf(p.x) + 0.25f * n) * sst(0.3f, 0.08f, fabsf(p.z + 0.12f * gn(v3(p.x * 1.7f, 3, t * 0.6f))) + 0.12f * n) * sst(0.2f, 0.02f, p.y);
  if (m <= 0) return;
  f hot = clampf(0.72f + 1.7f * gn(v3(p.x * 2.6f, 9 + t * 2.6f, p.z * 4)), 0.12f, 1.5f);
  s[FUEL] = fmaxf(s[FUEL], 1.2f * m * hot); s[TEMP] = fmaxf(s[TEMP], 1.6f * m * hot); s[SMOKE] = fmaxf(s[SMOKE], 0.1f * m); push->y += 4.5f * m * hot * dt;
}
/** earth thrown up in a ring by something heavy coming down */
static void dustSource(V p, f t, f dt, V vel, f *s, V *push, f *grow) {
  if (t > 0.06f || p.y > 0.34f) return;
  f r = hypotf(p.x, p.z), a = atan2f(p.z, p.x), n = gn(v3(cosf(a) * 2.6f, sinf(a) * 2.6f, SEED * 3.1f)), m = sst(0.62f, 0.34f, fabsf(r - 0.3f) + 0.35f * n) * sst(0.32f, 0.05f, p.y);
  if (m <= 0) return;
  s[SMOKE] = fmaxf(s[SMOKE], m * (0.75f + 0.8f * gn(mul(p, 7)))); f k = (4.6f + 4.5f * n) * m * dt / 0.05f; push->x += p.x / (r + 0.05f) * k; push->z += p.z / (r + 0.05f) * k; push->y += (0.9f + 1.6f * n) * m * dt / 0.05f; *grow += 1.5f * m;
}
/** one puff: powder, dust, a chimney */
static void puffSource(V p, f t, f dt, V vel, f *s, V *push, f *grow) {
  if (t > 0.08f) return;
  V q = sub(p, v3(0, 0.55f, 0)); f L = len(q), m = sst(0.42f, 0.2f, L + 0.3f * gn(add(mul(p, 4), v3(SEED * 5.3f, 0, 0)))); if (m <= 0) return;
  s[SMOKE] = fmaxf(s[SMOKE], m); s[TEMP] = fmaxf(s[TEMP], 0.3f * m); *push = add(*push, mul(q, 9 * m * dt / 0.05f / (L + 0.1f))); *grow += 17 * m;
}
static void dustTune(f t) { G.vorticity = mixf(12, 4, sst(0.1f, 0.7f, t)); S.density = 13 * (1 - 0.95f * sst(0.4f, 1.4f, t)); G.smokeFade = mixf(0.05f, 0.8f, sst(0.4f, 1.1f, t)); }

static void pick(const char *name) {
  Gas g = {1.4f, 0.16f, 14, 2, 2.2f, 0.22f, 0.8f, 0.45f, 3.8f, 1.9f, 0.8f, 1.05f, 6, 2.3f, 0.14f, 1.3f, 0.05f, 0.12f, 0, 0.3f, 11, 0.5f};
  G = g;
  Scene b = {4.3f, 3.5f, 3.95f, 0.76f, 36, 1.8f, 1.7f, 60, 17, 0.62f, 0.95f, 0.2f, 1.25f, 0.95f, 0.9f, 3.5f, 0.75f, 1, 4.2f, 1.02f, blastSource, blastTune};
  if (!strncmp(name, "blast", 5)) { S = b; SEED = name[5] ? atoi(name + 5) : 1; return; }
  if (!strcmp(name, "fire")) {
    G.buoyancy = 4.6f; G.weight = 0; G.vorticity = 7; G.turbulence = 3.2f; G.turbFreq = 3; G.damping = 0.4f; G.burnRate = 4; G.heat = 2.6f; G.soot = 0.12f; G.expansion = 0.6f; G.cooling = 1.1f; G.coolingLinear = 1.15f; G.insulation = 0; G.smokeFade = 1.5f; G.windRate = 0; G.maxSpeed = 5;
    Scene c = {1.9f, 2.5f, 2.3f, 0.86f, 35, 1.2f, 1, 60, 7, 0.55f, 1.7f, 0.22f, 0.5f, 0.5f, 0.3f, 2.4f, 0.75f, 3.2f, 2.5f, 0.75f, fireSource, NULL, 1.1f, 7, 0.55f}; S = c; return;
  }
  if (!strcmp(name, "sheet")) {
    G.buoyancy = 4.2f; G.weight = 0; G.vorticity = 7; G.turbulence = 3.2f; G.turbFreq = 2.4f; G.damping = 0.5f; G.burnRate = 4; G.heat = 2.4f; G.soot = 0.12f; G.expansion = 0.5f; G.cooling = 1.2f; G.coolingLinear = 1.3f; G.insulation = 0; G.smokeFade = 1.5f; G.windRate = 0; G.maxSpeed = 5;
    Scene c = {3.8f, 2.6f, 3.5f, 1.25f, 35, 1.2f, 1, 60, 7, 0.55f, 1.4f, 0.22f, 0.5f, 0.5f, 0.3f, 2.4f, 0.75f, 3.2f, 2.5f, 0.75f, sheetSource, NULL, 1.1f, 7, 0.55f}; S = c; return;
  }
  if (!strcmp(name, "dust")) {
    G.buoyancy = 0.4f; G.weight = 0.25f; G.turbulence = 1.8f; G.damping = 1.1f; G.windX = 0.15f; G.windRate = 0.5f;
    Scene c = {4.2f, 1.8f, 3.9f, 0.3f, 32, 1.5f, 1.6f, 60, 13, 0.7f, 1.1f, 0.24f, 0, 1.05f, 9, 12, 0.8f, 0, 4, 1, dustSource, dustTune}; S = c; return;
  }
  if (!strcmp(name, "puff")) {
    G.buoyancy = 2.2f; G.weight = 0; G.turbulence = 1.6f; G.turbFreq = 2.4f; G.damping = 1.2f; G.windX = 0.2f; G.windRate = 0.5f;
    Scene c = {2.6f, 2.6f, 2.5f, 0.85f, 28, 1.4f, 1.5f, 60, 13, 0.7f, 1.6f, 0.24f, 0, 1.05f, 9, 12, 0.8f, 0, 4, 1, puffSource, dustTune}; S = c; return;
  }
  fprintf(stderr, "no scene called %s\n", name); exit(2);
}

static void step(f t, f dt, int r0, int r1) {
  if (S.tune) S.tune(t);
  transport(dt, r0, r1);
  ALL( // source and burning
    V p = at(x, y, z); f s[4] = {sc[0][i], sc[1][i], sc[2][i], sc[3][i]}; V push = {0, 0, 0}; f grow = 0;
    S.source(p, t, dt, v3(vel[0][i], vel[1][i], vel[2][i]), s, &push, &grow);
    if (s[TEMP] > G.ignition && s[FUEL] > 1e-4f) { f b = s[FUEL] * (1 - expf(-G.burnRate * dt)); s[FUEL] -= b; s[TEMP] += b * G.heat; s[SMOKE] += b * G.soot; grow += G.expansion * b / dt; s[FLAME] = fmaxf(s[FLAME], b / dt * 0.25f); }
    s[FLAME] *= expf(-G.flameDecay * dt); f tn = s[TEMP] / 2; s[TEMP] /= 1 + dt * (G.cooling * tn * tn * tn / (1 + G.insulation * s[SMOKE]) + G.coolingLinear);
    s[SMOKE] *= expf(-G.smokeFade * dt); s[FUEL] *= expf(-0.1f * dt);
    for (int k = 0; k < 4; k++) sc[k][i] = clampf(s[k], 0, 40); force[0][i] = push.x; force[1][i] = push.y; force[2][i] = push.z; expd[i] = grow;)
  // swirls kept alive
#define CV(a, q) vel[a][q]
  ALL(int xp = x < X - 1 ? 1 : 0; int xm = x ? 1 : 0; int yp = y < Y - 1 ? X : 0; int ym = y ? X : 0; int zp = z < Z - 1 ? X * Y : 0; int zm = z ? X * Y : 0;
    f a = (CV(2, i + yp) - CV(2, i - ym) - CV(1, i + zp) + CV(1, i - zm)) / (2 * H); f b = (CV(0, i + zp) - CV(0, i - zm) - CV(2, i + xp) + CV(2, i - xm)) / (2 * H); f c = (CV(1, i + xp) - CV(1, i - xm) - CV(0, i + yp) + CV(0, i - ym)) / (2 * H);
    curlv[0][i] = a; curlv[1][i] = b; curlv[2][i] = c; curlv[3][i] = sqrtf(a * a + b * b + c * c);)
  ALL(f mat = clampf(sc[SMOKE][i] * 1.5f + sc[TEMP][i] * 0.6f + sc[FUEL][i], 0, 1); if (mat < 0.001f || !x || !y || !z || x == X - 1 || y == Y - 1 || z == Z - 1) { vel[0][i] += force[0][i]; vel[1][i] += force[1][i]; vel[2][i] += force[2][i]; continue; }
    V g = v3(curlv[3][i + 1] - curlv[3][i - 1], curlv[3][i + X] - curlv[3][i - X], curlv[3][i + X * Y] - curlv[3][i - X * Y]); f l = len(g) + 1e-5f; g = mul(g, 1 / l); f k = G.vorticity * H;
    V fo = v3((g.y * curlv[2][i] - g.z * curlv[1][i]) * k, (g.z * curlv[0][i] - g.x * curlv[2][i]) * k, (g.x * curlv[1][i] - g.y * curlv[0][i]) * k);
    V p = mul(at(x, y, z), G.turbFreq * 0.5f); p.y -= t * G.turbScroll; p.x += SEED * 0.31f; f c1[3]; f c2[3]; nz(p, 3, 3, c1); nz(add(mul(p, 2.31f), v3(0.37f, 0.37f, 0.37f)), 3, 3, c2);
    fo = add(fo, mul(v3(c1[0] + 0.5f * c2[0], c1[1] + 0.5f * c2[1], c1[2] + 0.5f * c2[2]), G.turbulence * mat)); fo.y += G.buoyancy * sc[TEMP][i] - G.weight * sc[SMOKE][i];
    f w = G.windRate * clampf(sc[SMOKE][i] * 2 + sc[TEMP][i], 0, 1); fo.x += w * (G.windX - vel[0][i]); fo.z += w * (G.windZ - vel[2][i]);
    V v = v3(vel[0][i] + dt * fo.x + force[0][i], vel[1][i] + dt * fo.y + force[1][i], vel[2][i] + dt * fo.z + force[2][i]); v = mul(v, expf(-G.damping * dt)); f sp = len(v); if (sp > G.maxSpeed) v = mul(v, G.maxSpeed / sp);
    vel[0][i] = v.x; vel[1][i] = v.y; vel[2][i] = v.z;)
  project();
}

// ---------------------------------------------------------------- the picture
static f *lightv[6], *glow; static int hx, hy, hz;
static inline f triH(const f *a, f x, f y, f z) {
  x = clampf(x * 0.5f - 0.25f, 0, hx - 1.001f); y = clampf(y * 0.5f - 0.25f, 0, hy - 1.001f); z = clampf(z * 0.5f - 0.25f, 0, hz - 1.001f); int i = x, j = y, k = z; x -= i; y -= j; z -= k; const f *p = a + i + hx * (j + hy * k); int s = hx, t = hx * hy;
  f a0 = p[0] + (p[1] - p[0]) * x, a1 = p[s] + (p[s + 1] - p[s]) * x, b0 = p[t] + (p[t + 1] - p[t]) * x, b1 = p[t + s] + (p[t + s + 1] - p[t + s]) * x; a0 += (a1 - a0) * y; b0 += (b1 - b0) * y; return a0 + (b0 - a0) * z;
}
static inline f sigma(f s) { s = s > 0.02f ? s - 0.02f : 0; return S.density * sst(0.01f, 0.26f, s) * (0.4f + fminf(s, 1.6f)); }
/** how bright gas of this heat glows, 0..1 */
static inline f shine(f T, f crust) { f x = clampf((T - S.t0) / (S.t1 - S.t0), 0, 1), c = sst(S.crust - 0.22f, S.crust + 0.22f, 0.5f + (0.62f - x) * 0.45f); (void)crust; x *= mixf(1, 0.5f, c); return expf(S.slope * (x - 1)) * sst(0.015f, 0.16f, x) * S.emit; }
static V camR, camU, camF; // right, up, towards the camera
static void prepare(void) {
  V dir[6] = {camR, camU, camF, mul(camR, -1), mul(camU, -1), mul(camF, -1)};
#pragma omp parallel for schedule(static)
  for (int z = 0; z < hz; z++) for (int y = 0; y < hy; y++) for (int x = 0; x < hx; x++) {
    f gx = 2 * x + 0.5f, gy = 2 * y + 0.5f, gz = 2 * z + 0.5f; int o = x + hx * (y + hy * z);
    f g = tri(sc[SMOKE], gx, gy, gz), sg = sigma(g); glow[o] = shine(tri(sc[TEMP], gx, gy, gz) + 0.25f * fminf(tri(sc[FLAME], gx, gy, gz), 2), 0) * (1 - expf(-(sg + 0.2f) * 2 * H));
    for (int k = 0; k < 6; k++) {
      f od = 0, ds = 2; V d = dir[k];
      for (int n = 1; n < 34; n++) { f q = n * ds, a = gx + d.x * q, b = gy + d.y * q, c = gz + d.z * q; if (a < 0 || b < 0 || c < 0 || a > X - 1 || b > Y - 1 || c > Z - 1) { if (b < 0) od += 1.2f; break; } od += sigma(tri(sc[SMOKE], a, b, c)) * ds * H; if (od > 12) break; }
      lightv[k][o] = od;
    }
  }
  f *a = glow, *b = malloc(sizeof(f) * hx * hy * hz);
  for (int off = 1; off < 9; off *= 2) { // light of the fire spreads into the smoke around it
    for (int z = 0; z < hz; z++) for (int y = 0; y < hy; y++) for (int x = 0; x < hx; x++) {
      f s = 0; for (int k = 0; k < 6; k++) { int q[3] = {x, y, z}; q[k >> 1] += k & 1 ? off : -off; if (q[0] >= 0 && q[1] >= 0 && q[2] >= 0 && q[0] < hx && q[1] < hy && q[2] < hz) s += a[q[0] + hx * (q[1] + hy * q[2])]; }
      int o = x + hx * (y + hy * z); b[o] = a[o] * 0.34f + s * 0.11f;
    }
    f *t = a; a = b; b = t;
  }
  free(b); // four rounds: the result is back in glow
}
/** planes: light from right, up, front, left, down, back (not yet divided by cover), cover, heat, movement right and up in pictures a second */
#define PL 10
static void picture(f *out, int W, f w0, f w1) {
  prepare(); const int SS = 2; memset(out, 0, sizeof(f) * W * W * PL); f ds = 0.8f * H, far = S.box; f rw = 1 / sqrtf(w0 * w0 + w1 * w1);
#pragma omp parallel for schedule(dynamic, 2)
  for (int py = 0; py < W * SS; py++) for (int px = 0; px < W * SS; px++) {
    f u = ((px + 0.5f) / (W * SS) - 0.5f) * S.view, v = (0.5f - (py + 0.5f) / (W * SS)) * S.view; V mid = v3(0, S.look, 0), ro = add(add(add(mid, mul(camR, u)), mul(camU, v)), mul(camF, far));
    f T = 1, L[6] = {0}, E = 0, mw = 0, mx = 0, my = 0, jit = rnd3(px, py, 1, 9);
    for (f q = jit * ds; q < 2 * far; q += ds) {
      V p = sub(ro, mul(camF, q)); f x = (p.x - OX) / H - 0.5f, y = p.y / H - 0.5f, z = (p.z - OZ) / H - 0.5f;
      if (p.y < 0) break; if (x < 0 || z < 0 || y > Y - 1 || x > X - 1 || z > Z - 1) continue;
      f s0 = tri(sc[SMOKE], x, y, z), t0 = tri(sc[TEMP], x, y, z), f0 = tri(sc[FLAME], x, y, z); if (s0 + f0 + fmaxf(t0 - 0.2f, 0) < 0.01f) { q += ds; continue; }
      V a = v3(tri(rest[0], x, y, z), tri(rest[1], x, y, z), tri(rest[2], x, y, z)), b = v3(tri(rest[3], x, y, z), tri(rest[4], x, y, z), tri(rest[5], x, y, z)); f k = S.detailScale, c0[3], c1[3], n0[2], n1[2], e0[2], e1[2];
      nz(mul(a, k * 0.62f), 3, 3, c0); nz(add(mul(b, k * 0.62f), v3(0.37f, 0.37f, 0.37f)), 3, 3, c1); f wk = S.warp * 0.35f * rw / H;
      x += (c0[0] * w0 + c1[0] * w1) * wk; y += (c0[1] * w0 + c1[1] * w1) * wk; z += (c0[2] * w0 + c1[2] * w1) * wk;
      const f h = 0.5f; f s = 0.25f * (tri(sc[SMOKE], x + h, y + h, z + h) + tri(sc[SMOKE], x - h, y - h, z + h) + tri(sc[SMOKE], x - h, y + h, z - h) + tri(sc[SMOKE], x + h, y - h, z - h)); // one cell of weave averaged out
      f t = 0.25f * (tri(sc[TEMP], x + h, y + h, z + h) + tri(sc[TEMP], x - h, y - h, z + h) + tri(sc[TEMP], x - h, y + h, z - h) + tri(sc[TEMP], x + h, y - h, z - h)), fl = tri(sc[FLAME], x, y, z);
      nz(mul(a, k), 0, 2, n0); nz(add(mul(b, k), v3(0.5f, 0.5f, 0.5f)), 0, 2, n1); nz(add(mul(a, k * 2.7f), v3(0.2f, 0.7f, 0.1f)), 0, 2, e0); nz(add(mul(b, k * 2.7f), v3(0.6f, 0.1f, 0.4f)), 0, 2, e1); n0[1] = 0.45f * n0[1] + 0.55f * e0[0]; n1[1] = 0.45f * n1[1] + 0.55f * e1[0];
      f bil = clampf((0.5f + ((n0[0] - 0.5f) * w0 + (n1[0] - 0.5f) * w1) * rw - 0.2f) / 0.65f, 0, 1), fin = clampf((0.5f + ((n0[1] - 0.5f) * w0 + (n1[1] - 0.5f) * w1) * rw - 0.15f) / 0.65f, 0, 1);
      f carve = S.detail * S.erode * clampf(1 - (bil * 0.6f + fin * 0.4f), 0, 1) * sst(0, 0.7f, s), det = bil * 0.5f + fin * 0.5f - 0.5f; s = fmaxf(s - carve, 0) * (1 + carve * 0.8f); t *= fmaxf(0, 1 + det * 2 * S.tempDetail); fl *= fmaxf(0, 1 + det * 3 * S.tempDetail);
      f edge = sst(0, 0.07f, fminf(fminf(x / X, 1 - x / X), fminf(fminf(z / Z, 1 - z / Z), 1 - y / Y))) * sst(0, 0.09f, p.y);
      f sg = sigma(s) * edge, e = shine(t + 0.25f * fminf(fl, 2), 0) * edge, tr = expf(-sg * ds), w = T * (1 - tr), g = triH(glow, x, y, z);
      E += T * (1 - expf(-(sg + 0.35f) * ds)) * e + w * g * 0.5f;
      for (int i = 0; i < 6; i++) { f od = triH(lightv[i], x, y, z) * mixf(1.35f, 0.7f, bil); L[i] += w * (0.62f * expf(-od) + 0.26f * expf(-od * 0.3f) + 0.12f * expf(-od * 0.09f)); }
      if (w > 1e-4f || e > 0.02f) { V m = speed(x, y, z); f q2 = w + 0.05f * e; mw += q2; mx += q2 * dot(m, camR); my += q2 * dot(m, camU); }
      T *= tr; if (T < 0.004f) break;
    }
    f *o = out + PL * (px / SS + W * (py / SS)), k = 1.0f / (SS * SS); f vals[PL] = {L[0], L[1], L[2], L[3], L[4], L[5], 1 - T, E, mw > 1e-5f ? mx / mw / S.view : 0, mw > 1e-5f ? my / mw / S.view : 0};
    for (int i = 0; i < PL; i++) {
#pragma omp atomic
      o[i] += vals[i] * k;
    }
  }
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "gas <scene> <out.raw> [grid] [pixels]\n"); return 2; }
  pick(argv[1]); if (S.pitch > 0) PITCH = S.pitch; X = Z = argc > 3 ? atoi(argv[3]) : 96; int W = argc > 4 ? atoi(argv[4]) : 192; H = S.box / X; Y = ((int)(S.high / H) + 7) / 8 * 8; N = X * Y * Z; OX = OZ = -S.box / 2;
  bakeNoise(); hx = X / 2; hy = Y / 2; hz = Z / 2; glow = grid(hx * hy * hz); for (int k = 0; k < 6; k++) { lightv[k] = grid(hx * hy * hz); rest[k] = grid(N); }
  for (int k = 0; k < 3; k++) { vel[k] = grid(N); hat[k] = grid(N); tmp[k] = grid(N); force[k] = grid(N); } for (int k = 0; k < 4; k++) { sc[k] = grid(N); sh[k] = grid(N); st[k] = grid(N); curlv[k] = grid(N); } expd = grid(N);
  { int a = X, b = Y, c = Z; f h = H; for (LN = 0; LN < 8; LN++) { Level L = {a, b, c, h * h, grid(a * b * c), grid(a * b * c), grid(a * b * c)}; lv[LN] = L; if (a % 2 || b % 2 || c % 2 || a < 8 || b < 8) { LN++; break; } a /= 2; b /= 2; c /= 2; h *= 2; } prs = lv[0].p; rhs = lv[0].r; }
  ALL(V p = at(x, y, z); rest[0][i] = rest[3][i] = p.x; rest[1][i] = rest[4][i] = p.y; rest[2][i] = rest[5][i] = p.z;)
  camR = v3(1, 0, 0); camF = v3(0, sinf(PITCH), cosf(PITCH)); camU = v3(0, cosf(PITCH), -sinf(PITCH));
  FILE *o = fopen(argv[2], "wb"); int head[4] = {W, S.frames, PL, S.over}; fwrite(head, 4, 4, o); f meta[5] = {S.life, S.power, S.view, S.look, PITCH}; fwrite(meta, 4, 5, o);
  f *img = malloc(sizeof(f) * W * W * PL), t = 0, ph = 0; int next = 0, was0 = 0, was1 = 0; f per = G.rest;
  while (next < S.frames) {
    // frame n shows (n + 1/2)/frames of the way; early ones lie closer together
    f want = S.warm + S.life * powf((next + 0.5f) / (S.frames - S.over), S.power), dt = fminf(1.0f / S.rate / (t < 0.15f ? 3 : 1), fmaxf(want - t, 0.0015f));
    int r0 = (int)floorf(ph + 0.5f), r1 = (int)floorf(ph); step(t, dt, r0 != was0, r1 != was1); was0 = r0; was1 = r1; t += dt; ph += dt / (per * (1 + 2.2f * t));
    if (t >= want - 1e-4f) { f a = ph + 0.5f - floorf(ph + 0.5f), b = ph - floorf(ph), w0 = 1 - fabsf(2 * a - 1), w1 = 1 - fabsf(2 * b - 1); picture(img, W, w0 + 1e-3f, w1 + 1e-3f); fwrite(img, sizeof(f), W * W * PL, o); fflush(o); next++; f m = 0; for (int i = 0; i < N; i++) if (sc[TEMP][i] > m) m = sc[TEMP][i]; fprintf(stderr, "%s %d/%d t %.3f hottest %.2f\n", argv[1], next, S.frames, t, m); }
  }
  fclose(o); return 0;
}
