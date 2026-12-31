"""Roads, pavement, park lawn and the court."""
import math
from kit import *

ROAD, WALK, LINE = '#555a66', '#c6beaf', '#f4e9c8'
Y = .15
GAP = 0 if LITE else .01


def plane(x0, x1, z0, z1, y, color, cell, wobble=0, jit=0, seed=0):
    """Finely divided flat ground so baked shadows land softly."""
    if LITE: cell *= 2
    nx, nz = max(1, round((x1 - x0) / cell)), max(1, round((z1 - z0) / cell))
    bm = bmesh.new()
    g = [[bm.verts.new((x0 + (x1 - x0) * i / nx, y, z0 + (z1 - z0) * j / nz)) for j in range(nz + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(nz): bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
    emit(bm, color, cut=999, jit=jit)


def blotch(x, z, r, y, color, n=14, wob=.25):
    bm = bmesh.new()
    vs = [bm.verts.new((x + math.cos(-i / n * math.tau) * r * rng.uniform(1 - wob, 1 + wob), y, z + math.sin(-i / n * math.tau) * r * rng.uniform(1 - wob, 1 + wob))) for i in range(n)]
    c = bm.verts.new((x, y, z))
    for i in range(n): bm.faces.new((c, vs[i], vs[(i + 1) % n]))
    emit(bm, color, cut=999)


def slabs(x0, x1, z0, z1, w, d):
    if LITE:  # one flat sheet with painted seams. Separate slabs meet in hairlines that break up into dots
        span(x0, x1, Y - .05, Y - .004, z0, z1, WALK)
        plane(x0, x1, z0, z1, Y, WALK, 1, jit=.03)
        def seam(*at):  # its own group: build.py packs these untouched, or the simplifier eats them
            with obj('Seams floor', 'seams', cast=False): plane(*at, Y + .005, mul(WALK, .62), 1)
        for i in range(1, math.ceil((x1 - x0) / w - .01)): seam(x0 + i * w - .014, x0 + i * w + .014, z0, z1)
        for i in range(1, math.ceil((z1 - z0) / d - .01)): seam(x0, x1, z0 + i * d - .014, z0 + i * d + .014)
    x = x0
    while x < x1 - .01:
        z = z0
        while z < z1 - .01:
            a, b = min(x + w, x1), min(z + d, z1)
            k = rng.uniform(.93, 1.05)
            if LITE: rng.uniform(0, 1); z += d; continue  # same dice as the full version, so everything after lands in the same place
            span(x + .015, a - .015, Y - .06, Y + rng.uniform(-.003, .005), z + .015, b - .015, mul(WALK, k), r=.014, top_only=True, cut=.65)
            z += d
        x += w


def ground():
    rng.seed(31)
    with obj('Roads', 'ground', cast=False):
        plane(-46, 46, -4, 4, 0, ROAD, .6, jit=.025)
        for a, b in ((-70, -46), (46, 70)): plane(a, b, -4, 4, 0, ROAD, 6)
        for a, b in ((-30, -4), (4, 31)): plane(22, 30, a, b, 0, ROAD, .6, jit=.025)
        for a, b in ((-70, -30), (31, 70)): plane(22, 30, a, b, 0, ROAD, 6)
        for i in range(26):  # patches and oil
            x, z = rng.uniform(-44, 44), rng.uniform(-3.4, 3.4)
            if i % 3: blotch(x, z, rng.uniform(.3, .8), .006 + i * .0001, mul(ROAD, rng.uniform(.8, .92)))
            else: box(x, -.03, z, rng.uniform(1, 2.4), .036 + i * .0002, rng.uniform(.8, 1.4), mul(ROAD, .84))
        for i in range(16):  # cracks
            x, z = rng.uniform(-44, 44), rng.uniform(-3, 3); a = rng.uniform(0, 3)
            for k in range(6):
                a += rng.uniform(-.6, .6); nx, nz = x + math.cos(a) * .4, z + math.sin(a) * .4
                box((x + nx) / 2, -.03, (z + nz) / 2, .42, .037, .022, mul(ROAD, .62), rot=(0, -a, 0)); x, z = nx, nz

        def paint(x, z, w, d):  # worn paint
            n = max(1, round(max(w, d) / .5))
            if LITE:  # one strip, a little fainter for the gaps it no longer has
                worn = sum(rng.uniform(.05, .32) for _ in range(n)) / n
                box(x, -.03, z, w, .041, d, mix(LINE, ROAD, worn + .04)); return
            for i in range(n):
                t = (i + .5) / n - .5
                box(x + (t * w if w > d else 0), -.03, z + (0 if w > d else t * d), (w / n if w > d else w) - .008, .041, (d if w > d else d / n) - .008, mix(LINE, ROAD, rng.uniform(.05, .32)))
        for x in range(-44, 46, 4):
            if x < 17 or x > 32: paint(x, 0, 1.9, .14)
        for z in range(-28, 31, 4):
            if abs(z) > 7: paint(26, z, .14, 1.9)
        for x in (20.6, 31.4, -9):
            for i in range(7): paint(x, -3.3 + i * 1.1, 2.1, .55)
        for z in (-5.6, 5.6):
            for i in range(7): paint(22.7 + i * 1.1, z, .55, 2)
        for x, z in ((-2, .9), (-30, -1), (26, 10), (10, -.6)):
            lathe(x, -.03, z, [(.47, 0), (.47, .044), (.42, .046), (.4, .038), (0, .038)], '#3f434d', n=22)
            for i in range(-3, 4): box(x + i * .1, 0, z, .04, .014, .5 - abs(i) * .06, '#575c67')
        for x, z in ((-20, 3.85), (6, 3.85), (-34, -3.85), (17, -3.85)):
            box(x, -.03, z, .9, .036, .3, '#2a2d36')
            for i in range(7): box(x - .36 + i * .12, .004, z, .04, .012, .28, '#6d7780')

    with obj('Pavement', 'ground', cast=False):
        for x0, x1 in ((-46, 22), (30, 46)):
            for s in (-1, 1):
                a, b = (-8, -4.24) if s < 0 else (4.24, 8)
                span(x0, x1, -.1, Y - .05, a, b, '#8f887a')
                slabs(x0, x1, a, b, 2, 1.88)
                x = x0
                while x < x1 - .01:
                    span(x + GAP, min(x + 2, x1) - GAP, -.05, Y + .012, *sorted((s * 4.0, s * 4.235)), mul('#ddd5c6', rng.uniform(.95, 1.03)), r=.03, top_only=True, cut=.7)
                    x += 2
        for x0, x1 in ((19, 21.76), (30.24, 33)):
            for z0, z1 in ((-30, -8), (8, 31)):
                span(x0, x1, -.1, Y - .05, z0, z1, '#8f887a'); slabs(x0, x1, z0, z1, 1.38, 2)
                c = 21.88 if x0 == 19 else 30.12
                z = z0
                while z < z1 - .01: span(c - .12, c + .12, -.05, Y + .012, z + GAP, min(z + 2, z1) - GAP, '#ddd5c6', r=.03, top_only=True, cut=.7); z += 2
        for a, b in ((-70, -46), (46, 70)):
            for z in ((-8, -4), (4, 8)): plane(a, b, *z, Y, WALK, 8)
        rng.seed(5)
        for i in range(26):  # gum, weeds in the joints
            x, s = rng.uniform(-44, 21), rng.choice((-1, 1))
            blotch(x, s * rng.uniform(4.6, 7.6), .05, Y + .008, '#8f887a', n=7)
        for i in range(34):
            x, z = rng.choice([(round(rng.uniform(-22, 10)) * 2, rng.choice((-1, 1)) * rng.uniform(5, 7.8)), (rng.uniform(-44, 18), rng.choice((-7.93, 7.95)))])
            for k in range(3): box(x + rng.uniform(-.05, .05), Y, z + rng.uniform(-.05, .05), .025, rng.uniform(.07, .16), .012, '#6fa84f', 'foliage', rot=(rng.uniform(-.3, .3), rng.uniform(0, 3), rng.uniform(-.3, .3)), taper=(.3, .3))

    with obj('Lots', 'ground', cast=False):
        for a in ((-70, -46, -70, -8), (-46, 19, -70, -19), (30, 70, -70, -30), (33, 46, -30, -19), (46, 70, -30, -8), (30, 70, 31, 70), (33, 46, 19, 31), (46, 70, 8, 31), (19, 22, -70, -30), (19, 22, 31, 70)): plane(*a, .04, '#978f81', 8)
        plane(-46, -44, -19, -8, .1, '#8d8a86', 1); plane(-32, -28, -19, -8, Y, '#85827e', .7, jit=.03); plane(-14, -8, -19, -8, Y, '#85827e', .55, jit=.03); plane(6, 10, -19, -8, Y, '#85827e', .7, jit=.03)
        plane(-46, -29, 8, 31, Y - .02, '#6fa352', 1.4, jit=.04); plane(-70, 19, 31, 70, .1, '#6fa352', 10); plane(-70, -46, 8, 31, .1, '#6fa352', 10)
        blotch(-11.5, -11, 1.1, Y + .005, '#6f7f92'); blotch(-10.4, -13, .6, Y + .006, '#6f7f92')
        for i in range(9): box(-11 + rng.uniform(-2.4, 2.4), Y, rng.uniform(-16.5, -8.6), rng.uniform(.1, .25), .012, rng.uniform(.1, .2), rng.choice(['#fff4e2', '#e2574c', '#cfa06a', '#4a86d8']), rot=(0, rng.uniform(0, 3), 0))

    with obj('Lawn', 'ground', cast=False):
        rng.seed(41)
        def lawn(c, n):
            v = math.sin(c.x * .55 + math.sin(c.z * .4) * 1.4) * .5 + math.sin(c.z * .7 + 2) * .5
            return mul(mix('#6da652', '#86bd62', .5 + v * .5), rng.uniform(.96, 1.04))
        plane(-29, -8, 8, 31, Y, lawn, .6); plane(14, 19, 8, 31, Y, lawn, .6); plane(-8, 14, 28, 31, Y, lawn, .8); plane(-8, 14, 8, 10, Y, '#d9c79a', .6, jit=.03)
        path = '#dcc99b'
        plane(-28.9, -8, 14.5, 16.3, Y + .012, path, .6, jit=.03); plane(-19.4, -17.6, 8, 14.5, Y + .012, path, .6, jit=.03); plane(-19.4, -17.6, 16.3, 18.5, Y + .012, path, .6, jit=.03)
        bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=32, radius=3, cap_ends=False)
        for r in (2.4, 1.8, 1.2, .6): bmesh.ops.create_circle(bm, segments=32, radius=r)
        bm.free()
        for i in range(6):
            r0, r1 = i * .5, (i + 1) * .5
            bm = bmesh.new()
            for k in range(28):
                a, b = k / 28 * math.tau, (k + 1) / 28 * math.tau
                p = [(math.cos(a) * r0, math.sin(a) * r0), (math.cos(b) * r0, math.sin(b) * r0), (math.cos(b) * r1, math.sin(b) * r1), (math.cos(a) * r1, math.sin(a) * r1)]
                if r0 == 0: p = p[1:]
                f = bm.faces.new([bm.verts.new((-18.5 + q[0], Y + .016, 20.5 + q[1])) for q in p])
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.001); emit(bm, path, cut=999, jit=.03)
        # Stone edging
        def edge(x, z, a): box(x, Y - .02, z, .36, .07, .13, mul('#b3aa9a', rng.uniform(.88, 1.08)), r=.02, rot=(0, a, 0))
        for i in range(52):
            x = -28.6 + i * .4
            if not -19.7 < x < -17.3: edge(x, 14.44, 0); edge(x, 16.36, 0)
        for i in range(16):
            for x in (-19.46, -17.54): edge(x, 8.2 + i * .4, math.pi / 2)
        for k in range(46):
            a = k / 46 * math.tau
            x, z = -18.5 + math.cos(a) * 3.06, 20.5 + math.sin(a) * 3.06
            if not (abs(x + 18.5) < 1.0 and z < 20): edge(x, z, -a + math.pi / 2)
        # Tufts, flowers, fallen leaves
        def clear(x, z): return not (14.1 < z < 16.7 or math.hypot(x + 18.5, z - 20.5) < 3.4 or (-19.8 < x < -17.2 and z < 18.6))
        for i in range(430):
            x, z = (rng.uniform(-28.6, -8.4), rng.uniform(8.3, 30.6)) if i % 5 else (rng.uniform(14.4, 18.8), rng.uniform(8.3, 30.6))
            if not clear(x, z): continue
            c = rng.choice(['#5f9a47', '#7fbb5a', '#8cc867'])
            for k in range(4): box(x + rng.uniform(-.09, .09), Y - .01, z + rng.uniform(-.09, .09), .035, rng.uniform(.1, .22), .012, c, 'foliage', rot=(rng.uniform(-.4, .4), rng.uniform(0, 3), rng.uniform(-.4, .4)), taper=(.2, .2), cut=9)
        for i in range(110):
            cx, cz = [(-25, 13), (-21, 26), (-13, 18.2), (-24.5, 19), (-11, 28), (16.5, 16), (17, 25.5), (-15.5, 12)][i % 8]
            x, z = cx + rng.gauss(0, .8), cz + rng.gauss(0, .8)
            if not clear(x, z) or not (-28.7 < x < -8.3 or 14.4 < x < 18.7): continue
            h = rng.uniform(.18, .32); c = ['#f27a9a', '#ffd166', '#fff4e2', '#b48ad6'][i % 4]
            box(x, Y, z, .018, h, .018, '#4e9146', 'foliage')
            for k in range(5): ball(x + math.cos(k * 1.257) * .045, Y + h, z + math.sin(k * 1.257) * .045, .032, c, 'foliage', sub=1, scale=(1, .5, 1), flat=True)
            ball(x, Y + h + .01, z, .025, '#e8a23f', 'foliage', sub=1)
        for i in range(90):
            tx, tz, c = rng.choice([(-10.6, 19.5, '#e59a35'), (-23, 27.5, '#e59a35'), (16.4, 28.5, '#d9812c')])
            x, z = tx + rng.gauss(0, 1.1), tz + rng.gauss(0, 1.1)
            if -28 < x < -8.3 or 14.3 < x < 18.8: box(x, Y + .004, min(30.5, z), .09, .008, .06, mul(c, rng.uniform(.8, 1.15)), rot=(0, rng.uniform(0, 3), rng.uniform(-.2, .2)))

    # The light version thins out the ground, and that turned the court's curves into dark splinters. So it goes out whole, with the paving lines.
    with obj('Court', 'seams' if LITE else 'ground', cast=False):
        L = '#fff4e2'
        plane(-8, 14, 10, 28, Y + .012, '#bd5f49', .7, jit=.02); plane(-7, 13, 11, 27, Y + .02, '#3b79a7', .65, jit=.015)
        line = lambda x0, x1, z0, z1: span(x0, x1, Y, Y + .034, z0, z1, L, cut=2)
        line(-7, 13, 11, 11.1); line(-7, 13, 26.9, 27); line(-7, -6.9, 11, 27); line(12.9, 13, 11, 27); line(2.95, 3.05, 11, 27)
        def arc(cx, cz, r, a0, a1):
            n = int(abs(a1 - a0) * r / .25)
            for i in range(n):
                a = a0 + (a1 - a0) * (i + .5) / n
                box(cx + math.cos(a) * r, Y, cz + math.sin(a) * r, .1, .034, abs(a1 - a0) * r / n + .02, L, rot=(0, -a, 0))
        arc(3, 19, 1.76, 0, math.tau)
        for s in (-1, 1):
            base, tip = 3 + s * 10, 3 + s * 5.5
            a, b = sorted((base, tip))
            plane(a, b, 17.2, 20.8, Y + .026, '#bd5f49', .6); line(a, b, 17.15, 17.25); line(a, b, 20.75, 20.85); line(tip - .05, tip + .05, 17.2, 20.8)
            arc(tip, 19, 1.76, math.pi / 2, math.pi / 2 + s * math.pi); arc(base - s * .9, 19, 6.2, math.pi / 2 + s * .12, math.pi / 2 + s * (math.pi - .12))


def court_gear():
    with obj('Hoops', 'park'):
        for s in (-1, 1):
            with at(3 + s * 10, Y, 19, 0 if s > 0 else math.pi):
                tube([(.75, 0, 0), (.75, 2.4, 0), (.6, 3.0, 0), (.2, 3.35, 0), (-.1, 3.35, 0)], .08, '#3b4a57', n=10)
                tube([(.72, 2.3, 0), (-.08, 2.95, 0)], .04, '#3b4a57', n=7)
                cyl(.75, .05, 0, .17, .17, 1.8, '#4a86d8', n=14, r=.04); lathe(.75, 0, 0, [(.25, 0), (.25, .05), (0, .06)], '#3b4a57', n=12)
                box(-.2, 2.8, 0, .06, 1.12, 1.78, '#fff8ea', r=.03, seg=2)
                for y, h, z, d in ((2.82, .07, 0, 1.74), (3.83, .07, 0, 1.74), (2.82, 1.08, .86, .07), (2.82, 1.08, -.86, .07)): box(-.236, y, z, .012, h, d, '#e2574c')
                for y, h, z, d in ((3.0, .05, 0, .62), (3.42, .05, 0, .62), (3.0, .47, .3, .05), (3.0, .47, -.3, .05)): box(-.236, y, z, .012, h, d, '#e2574c')
                box(-.27, 2.97, 0, .1, .08, .22, '#e8743a', r=.01); ring(-.55, 3.0, 0, .25, .02, '#e8743a', n=20, m=6)
                for i in range(12):  # net
                    a = i / 12 * math.tau
                    for q in (-1, 1):
                        pts = [(-.55 + math.cos(a + q * t * .5) * (.24 - t * .1), 2.99 - t * .45, math.sin(a + q * t * .5) * (.24 - t * .1)) for t in (0, .35, .7, 1)]
                        tube(pts, .007, '#ffffff', n=3, cut=9)
        g = '#6d7a86'
        for i in range(7): lathe(-8 + i * 22 / 6, Y, 28, [(.07, 0), (.05, .05), (.045, 3.05), (.06, 3.07), (0, 3.13)], g, n=8)
        for x in (-8, 14):
            for i in range(4): lathe(x, Y, 13 + i * 3.75, [(.07, 0), (.05, .05), (.045, 3.05), (.06, 3.07), (0, 3.13)], g, n=8)
        for y in (.08, 1.5, 3.0):
            tube([(-8, Y + y, 28), (14, Y + y, 28)], .025, g, n=5, cut=4)
            for x in (-8, 14): tube([(x, Y + y, 13), (x, Y + y, 28)], .025, g, n=5, cut=4)
