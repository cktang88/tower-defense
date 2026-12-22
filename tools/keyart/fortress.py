"""The Foundry: a black fortress round a furnace. Built once, in metres, gate towards -Y, ground at z = 0."""
from lib import *

STONE, ROOF, IRON, FIRE, WIN = range(5)
HALL = 17.0
RUIN = [0.0] # how much of the towers is shot away


def crenels(B, x0, y0, x1, y1, z, w=1.5, h=2.0, t=1.2, gap=1.1):
    L = math.hypot(x1 - x0, y1 - y0); yaw = math.atan2(y1 - y0, x1 - x0); n = max(1, int(L / (w + gap)))
    for i in range(n): k = (i + 0.5) / n; B.box(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z, w, t, h, yaw); B.box(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z + h, w * 1.16, t * 1.2, 0.3, yaw, STONE, 0.7)


def window(B, x, y, z, a, w=0.9, h=3.2, lit=True):
    """a slit with a pointed head in a stone frame; a = the way it faces"""
    c, s = math.cos(a), math.sin(a); t = a + math.pi / 2; q = lambda u, d: (x + c * d - s * u, y + s * d + c * u)
    if lit: B.put([(*q(-w / 2, .06), z), (*q(w / 2, .06), z), (*q(w / 2, .06), z + h * .72), (*q(0, .06), z + h), (*q(-w / 2, .06), z + h * .72)], [(0, 1, 2, 4), (4, 2, 3)], WIN)
    for u in (-1, 1): X, Y = q(u * w * 0.72, .12); B.box(X, Y, z - .3, w * .4, .5, h * .78 + .3, t)
    X, Y = q(0, .16); B.box(X, Y, z - .7, w * 2.1, .7, .45, t)
    for u in (-1, 1): p = [q(u * w * .52, .4), q(u * w * .95, .4), q(0, .4)]; B.put([(*p[0], z + h * .74), (*p[1], z + h * .7), (*p[2], z + h * 1.32), (*p[2], z + h * 1.02), *[(*q(v, 0), zz) for v, zz in ((u * w * .52, z + h * .74), (u * w * .95, z + h * .7), (0, z + h * 1.32), (0, z + h * 1.02))]], [(0, 1, 2, 3), (1, 5, 6, 2), (0, 3, 7, 4)], STONE)


def spire(B, x, y, z, r, h, n=8, crockets=True, turn=None):
    turn = math.pi / n if turn is None else turn
    B.prism(x, y, z, r * 1.16, r * 1.2, h * .03, n, STONE, turn); B.prism(x, y, z + h * .03, r * 1.1, r * .62, h * .3, n, ROOF, turn, False); B.prism(x, y, z + h * .33, r * .62, r * .06, h * .62, n, ROOF, turn, False)
    B.prism(x, y, z + h * .94, r * .1, r * .02, h * .14, 6, IRON); B.box(x, y, z + h * 1.02, r * .5, .16, .16, 0, IRON)
    if crockets:
        for k in range(n):
            a = turn + k / n * 2 * math.pi
            for j in range(1, 8): t = j / 8; rr = r * (1.1 - .48 * t / .33) if t < .33 else r * (.62 - .56 * (t - .33) / .62); B.box(x + math.cos(a) * rr, y + math.sin(a) * rr, z + h * t + h * .03, .34, .34, .55, a, IRON, .3)


def pinnacle(B, x, y, z, s): B.box(x, y, z, s, s, s * 2.2); B.box(x, y, z + s * 2.2, s * 1.35, s * 1.35, s * .3); B.prism(x, y, z + s * 2.5, s * .72, .04, s * 3.4, 4, ROOF, math.pi / 4, False)


def tower(B, x, y, z, r, h, roof=0.0, n=8, wins=3, rnd=None, buttress=True, lit=0.6):
    rnd = rnd or np.random.default_rng(int(abs(x * 13 + y * 7)) + 3); t = math.pi / n
    if RUIN[0]:
        q = np.random.default_rng(int(abs(x * 31 + y * 17)) + 5); h *= 1 - RUIN[0] * q.uniform(.1, 1); roof = 0
        for k in range(n * 5): # what is left of the crown: teeth of broken wall, blocks hanging over the edge
            a = k / (n * 5) * 6.283; b = r * .30 * (1 + 4.2 * max(0, math.sin(a * 1.0 + x)) * q.uniform(.5, 1)); B.box(x + math.cos(a) * r * 1.08, y + math.sin(a) * r * 1.08, z + h - .5, r * .24, r * q.uniform(.12, .22), b, a + math.pi / 2 + q.normal(0, .06), STONE, q.uniform(.5, .95))
        for k in range(26): a, d = q.uniform(0, 6.28), r * q.uniform(1.1, 2.6); B.box(x + math.cos(a) * d, y + math.sin(a) * d, z - .8, *(r * q.uniform(.12, .5, 3)), q.uniform(0, 3), STONE, q.uniform(.6, 1))
    top = z + h
    B.prism(x, y, z - 6, r * 1.45, r * 1.12, 6 + h * .16, n, STONE, t, False); B.prism(x, y, z + h * .16, r * 1.04, r * .94, h * .84, n, STONE, t, False)
    for k in (.16, .42, .7): B.prism(x, y, z + h * k, r * 1.16, r * 1.1, .55, n, STONE, t)
    if buttress:
        for k in range(n): a = t + k / n * 2 * math.pi; B.box(x + math.cos(a) * r * 1.08, y + math.sin(a) * r * 1.08, z, r * .3, r * .24, h * .68, a, STONE, .8); B.box(x + math.cos(a) * r * 1.02, y + math.sin(a) * r * 1.02, z + h * .66, r * .22, r * .18, h * .2, a, STONE, .5)
    for k in range(n * 3): a = (k + .5) / (n * 3) * 2 * math.pi; B.box(x + math.cos(a) * r * 1.08, y + math.sin(a) * r * 1.08, top - r * .5, r * .3, r * .1, r * .5, a, STONE, 1.0)
    B.prism(x, y, top, r * 1.26, r * 1.3, r * .5, n, STONE, t); pts = [(x + math.cos(t + k / n * 2 * math.pi) * r * 1.24, y + math.sin(t + k / n * 2 * math.pi) * r * 1.24) for k in range(n)]
    for k in range(n): crenels(B, *pts[k], *pts[(k + 1) % n], top + r * .5, r * .22, r * .3, r * .12, r * .16)
    for k in range(n):
        a = (k) / n * 2 * math.pi
        for j in range(wins):
            zz = z + h * (.24 + .56 * (j + .3 * (k % 2)) / max(1, wins)); rr = r * .95 * math.cos(t); window(B, x + math.cos(a) * rr, y + math.sin(a) * rr, zz, a, r * .16, r * .62, rnd.random() < lit)
    if roof < 0: # an iron crown of thorns
        for k in range(n * 2):
            a = t + k / (n * 2) * 2 * math.pi; H = r * (1.9 if k % 2 == 0 else 1.1) * -roof; q = [(r * 1.18, 0), (r * 1.42, H * .45), (r * 1.3, H)]
            for (r0, z0), (r1, z1), w in ((q[0], q[1], .2), (q[1], q[2], .13)):
                w1 = w * .65 if w == .2 else .004; c, s = math.cos(a), math.sin(a); v = []
                for rr, zz, ww in ((r0, z0, w), (r1, z1, w1)):
                    for u, d in ((-1, -1), (1, -1), (1, 1), (-1, 1)): R, S = rr + d * ww * r * .7, u * ww * r * .7; v.append((x + c * R - s * S, y + s * R + c * S, top + r * .5 + zz))
                B.put(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], IRON)
        B.prism(x, y, top + r * .5, r * .7, r * .55, r * .5, n, STONE, t)
    if roof > 0: B.prism(x, y, top + r * .5, r * .86, r * .8, r * .9, n, STONE, t, False); [window(B, x + math.cos(k / n * 2 * math.pi) * r * .76, y + math.sin(k / n * 2 * math.pi) * r * .76, top + r * .6, k / n * 2 * math.pi, r * .2, r * .55, True) for k in range(n)]; spire(B, x, y, top + r * 1.4, r * .92, roof, n)


def wall(B, x0, y0, x1, y1, z, h, t=4.0, lit=0.35, seed=1):
    rnd = np.random.default_rng(seed); L = math.hypot(x1 - x0, y1 - y0); yaw = math.atan2(y1 - y0, x1 - x0); nx, ny = math.sin(yaw), -math.cos(yaw); mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    B.box(mx, my, z - 6, L, t, h + 6, yaw); B.box(mx + nx * .5, my + ny * .5, z - 6, L, t, 6 + h * .22, yaw, STONE, .985); B.box(mx, my, z + h, L, t * 1.35, .9, yaw)
    n = max(2, int(L / 7))
    for i in range(n): k = (i + .5) / n; X, Y = x0 + (x1 - x0) * k, y0 + (y1 - y0) * k; B.box(X + nx * t * .55, Y + ny * t * .55, z, 1.5, 1.7, h * .8, yaw, STONE, .8)
    for i in range(int(L / 1.7)): k = (i + .5) / int(L / 1.7); B.box(x0 + (x1 - x0) * k + nx * t * .58, y0 + (y1 - y0) * k + ny * t * .58, z + h - 1.3, .6, .9, 1.3, yaw)
    for i in range(1, n): k = i / n; window(B, x0 + (x1 - x0) * k + nx * t * .5, y0 + (y1 - y0) * k + ny * t * .5, z + h * .45, yaw - math.pi / 2, .7, 2.6, rnd.random() < lit)
    crenels(B, x0 + nx * t * .6, y0 + ny * t * .6, x1 + nx * t * .6, y1 + ny * t * .6, z + h + .9)


def furnace_gate(B, x, y, z, w, h, depth=9.0):
    """the maw: rings of a pointed arch stepping inwards, fire behind an iron grate"""
    def arch(k, d, W, H):
        side = [(-W / 2 * math.cos(a) if a else -W / 2, H * .5 + H * .5 * math.sin(a) ** .85) for a in np.linspace(0, math.pi / 2, 14)]
        left = [(-W / 2, 0)] + side; pts = left + [(-p, q) for p, q in left[-2::-1]]; return [(x + p, y + d, z + q) for p, q in pts]
    a = arch(0, 0, w * 1.0, h * 1.0); L = [np.interp(i, [0, 9, 19, 28], q) for i in range(29) for q in ([-17, -17, 17, 17], [-3, 38 - z, 38 - z, -3])]; m = len(a)
    B.put(a + [(x + L[2 * i], y, z + L[2 * i + 1]) for i in range(m)], [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)], STONE)
    for k in range(7):
        s = 1 - k * .035; d = k * depth / 9; a, b = arch(k, d, w * s, h * s), arch(k, d + depth / 9, w * s, h * s); c = arch(k, d, w * (s + .035), h * (s + .035)); m = len(a)
        B.put(c + a, [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)], STONE if k % 2 else IRON); B.put(a + b, [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)], STONE)
    s = 1 - 6 * .035; a = arch(0, depth * .74, w * s, h * s); B.put(a + [(x, y + depth * .74, z)], [(i, i + 1, len(a)) for i in range(len(a) - 1)], FIRE)
    for i in range(-5, 6): u = i / 6; B.box(x + u * w * s / 2, y + depth * .6, z, .42, .42, h * s * (.52 + .46 * math.cos(u * math.pi / 2) ** .8), 0, IRON)
    for j in range(1, 8): B.box(x, y + depth * .6, z + h * s * j / 9, w * s * (.98 if j < 5 else .98 - (j - 4) * .17), .4, .4, 0, IRON)


def foundry(roof=(0.022, 0.023, 0.027), stone=(0.05, 0.048, 0.05), win=9.0, fire=26.0):
    B = Build(); r = np.random.default_rng(11); n0 = 0
    # the great furnace hall
    B.box(0, 10.5, -6, 34, 21, 44); [B.box(sx * 14.5, -4.4, -6, 5, 9, 44) for sx in (-1, 1)]; B.box(0, -4.4, 30, 34, 9, 8); furnace_gate(B, 0, -9.05, 1.5, 21, 27.5); B.box(0, 6, 38, 36.5, 32.5, 1.2)
    for sx in (-1, 1):
        for yy in (-7.5, 1, 10, 19): B.box(sx * 18.4, yy, -6, 3.6, 2.4, 40, 0, STONE, .82); pinnacle(B, sx * 18.4, yy, 34, 2.0)
        for xx in (11.6, 15.6): B.box(sx * xx, -10, -6, 2.6, 4, 38, 0, STONE, .8); pinnacle(B, sx * xx, -10, 32, 1.8)
        for z0 in (8, 19, 29): window(B, sx * 13.6, -9.1, z0, -math.pi / 2, 1.0, 4.6, r.random() < .8)
    # gable with a rose window over the maw
    B.put([(-17, -8.6, 39), (17, -8.6, 39), (0, -8.6, 66), (-17, 21, 39), (17, 21, 39), (0, 21, 66)], [(0, 1, 2), (3, 5, 4)], STONE); B.put([(-18, -9.6, 38.4), (0, -9.6, 67.4), (0, 22, 67.4), (-18, 22, 38.4)], [(0, 1, 2, 3)], ROOF); B.put([(18, -9.6, 38.4), (0, -9.6, 67.4), (0, 22, 67.4), (18, 22, 38.4)], [(3, 2, 1, 0)], ROOF)
    a = np.linspace(0, 2 * math.pi, 33)[:-1]; B.put([(math.cos(t) * 4.6, -8.72, 47.5 + math.sin(t) * 4.6) for t in a] + [(0, -8.72, 47.5)], [(i, (i + 1) % 32, 32) for i in range(32)], WIN)
    for k in range(12): t = k / 12 * 2 * math.pi; q = 2.6; ca, sa = math.cos(t), math.sin(t); B.put([(ca * .8 - sa * .16, -8.95, 47.5 + sa * .8 + ca * .16), (ca * 5 - sa * .16, -8.95, 47.5 + sa * 5 + ca * .16), (ca * 5 + sa * .16, -8.95, 47.5 + sa * 5 - ca * .16), (ca * .8 + sa * .16, -8.95, 47.5 + sa * .8 - ca * .16)], [(0, 1, 2, 3), (3, 2, 1, 0)], IRON)
    for rr in (4.8, 2.6):
        for k in range(32): t0, t1 = a[k], a[(k + 1) % 32]; B.put([(math.cos(t) * q, -9.0, 47.5 + math.sin(t) * q) for t, q in ((t0, rr - .25), (t0, rr + .35), (t1, rr + .35), (t1, rr - .25))], [(0, 1, 2, 3), (3, 2, 1, 0)], STONE)
    for k in range(9): t = k / 9; [pinnacle(B, sx * 18 * (1 - t), -9.4, 38.6 + 29 * t, .8) for sx in (-1, 1) if k]
    # keep and spires behind it, no two alike
    tower(B, 0, 37, 0, 13.5, 74, -.8, 8, 5, r); tower(B, -24, 22, 0, 7.4, 60, -1.1, 8, 5, r); tower(B, 23, 27, 0, 8.2, 50, -1.1, 8, 4, r); tower(B, 15, 46, 0, 5.2, 92, 40, 8, 5, r); tower(B, -13, 50, 0, 4.4, 84, 34, 8, 4, r)
    tower(B, -20.5, -6, 0, 5.2, 44, -1.2, 8, 4, r); tower(B, 20.5, -6, 0, 5.2, 38, -1.2, 8, 4, r)
    for (x0, y0, z0, x1, y1, z1) in ((-24, 22, 50, -13, 50, 60), (23, 27, 46, 15, 46, 62), (-20, -4, 30, -24, 22, 42)): # flying bridges
        L = math.dist((x0, y0), (x1, y1)); yaw = math.atan2(y1 - y0, x1 - x0); B.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, L, 2.6, 2.2, yaw); crenels(B, x0, y0, x1, y1, (z0 + z1) / 2 + 2.2, 1, 1.2, 2.6, .8)
    for x, y, h in ((-31, 34, 66), (-36, 27, 52), (34, 38, 76), (39, 30, 56), (29, 45, 62)): # chimneys of the forge
        B.prism(x, y, -6, 3.4, 2.1, h + 6, 12, STONE, 0, False); [B.prism(x, y, h * k, 3.2 - 1.1 * k + .35, 3.2 - 1.1 * k + .35, .8, 12, IRON) for k in (.3, .55, .8)]; B.prism(x, y, h - 1, 2.9, 3.1, 1.6, 12, IRON); B.prism(x, y, h + .62, 2.1, 2.0, .1, 12, FIRE)
    B.v = [v + [0, 0, HALL] for v in B.v] # all of that stands on a terrace
    B.box(0, 14, -8, 62, 62, HALL + 8, 0, STONE, .94); [B.box(sx * 30.5, y, -8, 3, 3, HALL + 9, 0, STONE, .8) for sx in (-1, 1) for y in range(-14, 46, 10)]
    for k in range(14): B.box(0, -17 - k * 1.25, 0, 17 + k * .5, 1.4, HALL - k * 1.15) # stairs down from the furnace
    # two rings of walls
    ring = [(-46, -8), (-34, -26), (-13, -34), (13, -34), (36, -27), (48, -6), (50, 26), (34, 56), (0, 68), (-34, 58), (-50, 28)]
    for i, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if i != 2: wall(B, *p, *q, 0, 13, seed=i)
        tower(B, *p, 0, 4.6 + (i % 3) * .7, 15 if i in (2, 3) else 19 + (i * 7) % 8, (-1.1, 0, -1.3)[i % 3], 8, 2, r)
    B.box(-9.5, -34, -6, 7, 6, 21); B.box(9.5, -34, -6, 7, 6, 21); B.box(0, -34, 10, 14, 5, 5); crenels(B, -13, -37.2, 13, -37.2, 15); [pinnacle(B, x, -36.4, 15, 1.6) for x in (-12.4, -6.4, 6.4, 12.4)]
    outer = [(-70, -30), (-52, -52), (-20, -62), (20, -62), (54, -54), (72, -28)]
    for i, (p, q) in enumerate(zip(outer, outer[1:])):
        if i != 2: wall(B, *p, *q, -14, 17, seed=20 + i)
    for i, p in enumerate(outer): tower(B, *p, -14, 5.6, 24 + (i * 5) % 7, -1.1, 8, 2, r)
    return B.mesh('foundry', [masonry_mat('stone', stone), masonry_mat('roof', roof, .5, .8), Nodes('iron').bsdf((.03, .028, .028), .45, .8), emit_mat('fire', (1, .3, .05), fire), emit_mat('win', (1, .42, .1), win)])


if __name__ == '__main__':
    s = reset(); obj(foundry()); camera((-60, -260, 30), (0, 0, 42), 38, 960, 720)
    sun((-1, -.7, .7), (.75, .85, 1), 3); sun((1, .8, .3), (1, .55, .25), 8); lamp((0, -26, 30), (1, .35, .08), 90000, 4); s.world.node_tree.nodes['Background'].inputs[0].default_value = (.06, .075, .09, 1)
    render(sys.argv[1], 12)
