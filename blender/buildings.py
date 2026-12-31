"""Facades with real depth: windows are recessed between wall piers, not painted on."""
import math
from kit import *
from props import quad, GLASS, IRON, CREAM, STEEL

F = 3.0
BASE = .15
D = .16  # how far the glass sits back from the wall face


def window(w, h, trim, blind, lit, style, extra, shutters):
    """Centred on x=0, sill at y=0, wall face at z=0, looking toward +z."""
    m = 'glassLit' if lit else 'glassDark'
    box(0, 0, -D, w, h, .04, '#8fb8cc' if lit else '#4c6c86', m)
    if blind:
        box(0, h * (1 - blind), -D + .03, w - .08, h * blind, .012, '#f3dfb6' if lit else '#cfc4ad', m if lit else 'solid')
        box(0, h * (1 - blind) - .02, -D + .035, w - .06, .035, .03, '#fff4e2')
    f = .065
    for s in (-1, 1): box(s * (w / 2 - f / 2), 0, -D + .05, f, h, .09, trim, r=.012)
    box(0, h - f, -D + .05, w, f, .09, trim, r=.012); box(0, 0, -D + .05, w, f, .09, trim, r=.012)
    box(0, h * .5 - .025, -D + .055, w - f, .05, .07, trim)
    if style != 'stucco': box(0, h * .5, -D + .05, .035, h * .5 - f, .05, trim)
    box(0, -.11, .03, w + .26, .11, .24, trim, r=.025)
    if style == 'brick':
        for i in range(5):  # splayed lintel
            a = (i - 2) * .13
            box((i - 2) * w * .235, h - .005 + (.03 if i == 2 else 0), .0, w * .225, .23, .1, trim if i == 2 else mix(trim, '#c9b79a', .4), r=.015, rot=(0, 0, -a * .7))
    elif style == 'siding':
        box(0, h, .02, w + .3, .13, .1, trim, r=.015); box(0, h + .13, .04, w + .4, .05, .18, trim, r=.015)
        for s in (-1, 1): box(s * (w / 2 + .07), 0, .015, .13, h, .06, trim, r=.012)
    else:
        box(0, h, .015, w + .16, .09, .07, trim, r=.015)
    if shutters:
        for s in (-1, 1):
            x = s * (w / 2 + (.36 if style == 'siding' else .26))
            box(x, -.02, .035, .4, h + .04, .05, shutters, r=.012, facing=True)
            for i in range(7): box(x, .1 + i * (h - .16) / 7, .065, .3, .06, .03, mul(shutters, 1.18), rot=(.5, 0, 0), facing=True)
    if extra == 'ac':
        box(0, .02, .16, .72, .44, .5, '#d9d5cb', r=.03)
        for i in range(6): box(0, .08 + i * .055, .415, .58, .022, .012, '#8b8f94')
        for s in (-.25, .25): tube([(s, -.02, .36), (s, -.32, .02)], .014, '#6d7780', n=4)
    elif extra == 'flowers':
        box(0, -.32, .2, w + .1, .24, .28, '#9a5b3b', r=.02)
        for i in range(7): ball(-w / 2 + .05 + i * w / 7 + .04, -.02 + rng.uniform(-.03, .03), .2 + rng.uniform(-.05, .05), .12, grad('#3f7f3b', '#82c257', -.15, .15), 'foliage', sub=1, noise=.12, flat=True)
        c = rng.choice(['#f27a9a', '#ffd166', '#fff4e2', '#e2574c'])
        for i in range(9): ball(rng.uniform(-w / 2, w / 2), rng.uniform(.05, .13), rng.uniform(.12, .32), .042, c, 'foliage', sub=1, flat=True)
        for i in range(3): tube([(-.4 + i * .4, -.1, .34), (-.42 + i * .4, -.35, .37), (-.36 + i * .4, -.55, .36)], .025, '#5fa84f', 'foliage', n=4, r_end=.01)
    elif extra == 'plant':
        lathe(.2, .06, -.06, [(.05, 0), (.07, .12), (0, .12)], '#d9764a', n=8)
        for i in range(5): ball(.2 + rng.uniform(-.06, .06), .24 + i * .02, -.05, .06, '#5fa84f', sub=1, flat=True, noise=.2)


def wall_face(w, floors, start, n, o, door_col=None, glass_h=1.55, extras=True):
    """One facade: origin at its left end on the ground, wall face at z=0, running along +x."""
    color, trim, style = o['color'], o['trim'], o['style']
    gap = w / n
    ww = min(1.15, gap * .5)
    y_top = BASE + floors * F + .5
    y0 = BASE + start * F + (.3 if start else 0)
    back = D + .22
    zc = -back / 2
    for i in range(n + 1):  # piers
        a = 0 if i == 0 else gap * (i - .5) + ww / 2
        b = w if i == n else gap * (i + .5) - ww / 2
        span(a - .002, b + .002, y0, y_top, -back, 0, color, cut=.9)  # a hair of overlap, so the joins can't show dots
    for i in range(n):
        x = gap * (i + .5)
        y = y0
        for f in range(start, floors):
            sill = BASE + f * F + 1.05
            if f == 0 and i == door_col:
                span(x - ww / 2, x + ww / 2, BASE + 2.62, BASE + F + 1.05, -back, 0, color)
                y = BASE + F + 1.05 + glass_h if floors > 1 else y
                with at(x, BASE, 0): entrance(o, ww)
                if floors > 1: continue
            if not (f == 1 and i == door_col and start == 0):
                span(x - ww / 2, x + ww / 2, y, sill, -back, 0, color, cut=.45)
            y = sill + glass_h
            r = rng.random()
            extra = None
            if extras and f > 0: extra = 'ac' if r < .13 else 'flowers' if r < .34 else 'plant' if r < .5 else None
            with at(x, sill, 0):
                window(ww, glass_h, trim, rng.choice([0, 0, .22, .35, .5, .7]), rng.random() < .5, style, extra, o.get('shutters') if gap > 2 else None)
        span(x - ww / 2, x + ww / 2, y, y_top, -back, 0, color)
    # Surface texture
    if style == 'brick':
        for k in range(int(w * (floors - start) * 3.2)):
            bx, by = rng.uniform(.2, w - .2), y0 + .3 + round(rng.uniform(0, y_top - y0 - .9) / .11) * .11
            col = min(n - 1, int(bx / gap)); cx = gap * (col + .5)
            if abs(bx - cx) < ww / 2 + .22: continue
            box(bx, by, .004, .23, .085, .022, mul(color, rng.choice([.82, .88, 1.1, 1.17])), cut=9, facing=True)
        for e in (0, w):
            for j in range(int((y_top - y0) / .62)):
                box(e + (.16 if e == 0 else -.16) * (1 if j % 2 else .75), y0 + j * .62, .012, .36 if j % 2 else .27, .5, .06, mix(trim, color, .25), r=.02)
    elif style == 'siding':
        for j in range(int((y_top - y0) / .3)):
            yy = y0 + .1 + j * .3
            for i in range(n + 1):
                a = 0 if i == 0 else gap * (i - .5) + ww / 2 + .16
                b = w if i == n else gap * (i + .5) - ww / 2 - .16
                if b - a > .15: span(a, b, yy, yy + .035, 0, .028, mul(color, .86), cut=9, facing=True)
            f = int((yy - BASE) / F)
            low = yy - BASE - f * F  # boards carry on under and over the windows
            for i in range(n):
                if (low < .86 or low > 2.86) and f < floors and not (i == door_col and f <= 1 and start == 0):
                    span(gap * (i + .5) - ww / 2 - .16, gap * (i + .5) + ww / 2 + .16, yy, yy + .035, 0, .028, mul(color, .86), cut=9, facing=True)
        for e in (.09, w - .09): span(e - .1, e + .1, y0, y_top, 0, .05, trim)
    else:
        for i in range(1, n):
            span(gap * i - .1, gap * i + .1, y0 + .4, y_top - .5, 0, .05, mul(color, 1.08))
    for f in range(max(1, start), floors):
        yb = BASE + f * F + (.34 if f == start and start else 0)
        span(-.04, w + .04, yb, yb + .1, 0, .07, trim); span(-.04, w + .04, yb + .1, yb + .15, 0, .11, trim)
    # Cornice
    span(-.1, w + .1, y_top - .42, y_top - .32, 0, .12, trim)
    k = int(w / .42)
    for i in range(k): box((i + .5) * w / k, y_top - .3, .11, .13, .24, .22, trim, r=.02)
    span(-.3, w + .3, y_top - .06, y_top + .07, -.1, .34, trim); span(-.36, w + .36, y_top + .07, y_top + .13, -.1, .4, trim)


def entrance(o, ww):
    trim, c = o['trim'], o['door']
    back = -D - .02
    box(0, 0, back - .04, ww, 2.62, .06, '#3a2f35')
    box(0, .14, back + .02, ww - .16, 2.0, .06, c, r=.015)
    for s in (-1, 1):
        for y, h in ((.28, .6), (1.75, .24)): box(s * .24, y, back + .06, .32, h, .03, mul(c, .8), r=.012)
    box(0, 1.02, back + .055, ww - .42, .62, .03, '#8fb8cc', 'glassLit', r=.01)
    ball(ww / 2 - .2, .95, back + .1, .045, '#f2c14b', sub=2)
    # Mail slot: brass plate, dark gap, flap
    box(-.04, .8, back + .075, .4, .13, .025, '#d8a63c', r=.012)
    box(-.04, .83, back + .09, .3, .055, .012, '#2b2430')
    box(-.04, .865, back + .1, .31, .03, .014, '#f2c14b', r=.005, rot=(-.35, 0, 0))
    box(0, 2.2, back + .02, ww - .14, .32, .04, '#8fb8cc', 'glassLit')
    for s in (-1, 1):
        box(s * (ww / 2 + .1), 0, .04, .22, 2.6, .14, trim, r=.025); box(s * (ww / 2 + .1), 0, .06, .28, .25, .18, trim, r=.025)
        lathe(s * (ww / 2 + .36), 1.95, .1, [(.03, 0), (.075, .05), (.085, .2), (.05, .27), (0, .3)], '#fff2d2', 'lamp', n=10)
        box(s * (ww / 2 + .36), 1.9, .06, .06, .1, .12, IRON)
    box(0, 2.58, .1, ww + .62, .16, .3, trim, r=.03); box(0, 2.74, .12, ww + .78, .07, .4, trim, r=.02)
    for i in range(2): box(0, 0 - .0, .28 + (.28 if i == 0 else 0), ww + .75, .07 + (.0 if i == 0 else .07), .5 if i else .4, '#bdb5a6', r=.015)
    for s in (-1, 1):
        x = s * (ww / 2 + .36)
        tube([(x, 0, .72), (x, .85, .72), (x, .95, .5), (x, 1.0, .06)], .022, IRON, n=6)
        for i in range(3): tube([(x, .05, .2 + i * .18), (x, .92, .2 + i * .18)], .011, IRON, n=4)
    box(ww / 2 + .1, 1.2, .125, .13, .3, .02, STEEL, r=.008)
    for i in range(4): box(ww / 2 + .1, 1.25 + i * .055, .14, .07, .025, .01, '#fff4e2')
    box(0, .1, .3, .8, .012, .36, '#7d6a4a')


def roof_gear(kind, x0, x1, z0, z1, y, o):
    cx, cz, w = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0
    if kind == 'tank':
        tx = cx + w * .22
        for sx in (-.65, .65):
            for sz in (-.65, .65): box(tx + sx, y, cz + sz, .13, 1.6, .13, '#5c4a3d', r=.02)
        for s in (-1, 1): box(tx, y + .7, cz + s * .65, 1.4, .07, .07, '#5c4a3d', rot=(0, 0, s * .5)); box(tx + s * .65, y + .7, cz, .07, .07, 1.4, '#5c4a3d', rot=(s * .5, 0, 0))
        cyl(tx, y + 1.55, cz, 1.2, 1.2, .1, '#5c4a3d', n=18)
        for i in range(20):
            a = i / 20 * math.tau
            box(tx + math.cos(a) * 1.02, y + 1.65, cz + math.sin(a) * 1.02, .08, 1.75, .33, '#a5744b', rot=(0, -a, 0), jit=.12)
        for h in (.25, .85, 1.45): ring(tx, y + 1.65 + h, cz, 1.07, .025, '#4a4f55', n=20, m=4)
        lathe(tx, y + 3.4, cz, [(1.25, 0), (1.22, .06), (.12, .85), (0, .95)], '#6d4b38', n=18)
    if kind == 'hut':
        box(cx, y, cz, 2.6, 2.3, 2.4, o['color']); box(cx, y + 2.3, cz, 3, .16, 2.8, o['trim'], r=.03)
        box(cx, y, cz + 1.22, .95, 1.95, .06, '#5b6470', r=.02)
    for i in range(3 if kind == 'vents' else 1):  # rooftop units
        bx = cx - w * .28 + i * 2.6
        box(bx, y, cz - 1.5, 1.5, .85, 1.1, '#b7bcc0', r=.04)
        lathe(bx, y + .85, cz - 1.5, [(.4, 0), (.42, .08), (.36, .1), (.34, .04), (0, .04)], '#8b949b', n=16)
        for k in range(5): box(bx, y + .12 + k * .13, cz - .945, 1.2, .05, .015, '#8b949b')
        tube([(bx + .75, y + .3, cz - 1.5), (bx + 1.1, y + .3, cz - 1.5), (bx + 1.1, y - .1, cz - 1.5)], .06, '#9ba2a8', n=8)
    for i in range(3):
        px, pz = x0 + 1 + i * w * .33, z0 + 1.4
        cyl(px, y, pz, .1, .1, .8 + i * .2, '#8b949b', n=10); lathe(px, y + .8 + i * .2, pz, [(.2, 0), (.16, .12), (0, .2)], '#7a838a', n=10)
    ax, az = x0 + 1.3, z1 - 1.4
    tube([(ax, y, az), (ax, y + 2.6, az)], .025, '#59626b', n=5)
    for i in range(5): box(ax, y + 1.7 + i * .2, az, 1.1 - i * .16, .02, .02, '#8b949b')
    lathe(x1 - 1.2, y + .7, z1 - 1.2, [(0, .0), (.25, .05), (.4, .16), (.38, .16), (.24, .07), (0, .03)], '#dfe3e5', n=16, rot=(1.0, .5, 0), cap=False)
    tube([(x1 - 1.2, y, z1 - 1.2), (x1 - 1.2, y + .7, z1 - 1.2)], .035, '#59626b', n=6)


def building(o):
    rng.seed(sum(map(ord, o['id'])))
    o = {'trim': '#fff0d8', 'door': '#35607a', **o}
    x0, x1, z0, z1, floors, start = o['x0'], o['x1'], o['z0'], o['z1'], o['floors'], o.get('from', 0)
    w, d = x1 - x0, z1 - z0
    y0 = BASE + start * F + (.3 if start else 0)
    top = BASE + floors * F + .5
    n = max(2, int(w / 2.6))
    m = max(2, int(d / 3.0))
    span(x0 + .38, x1 - .38, y0, top - .05, z0 + .38, z1 - .38, mul(o['color'], .6))
    if start: span(x0 + .05, x1 - .05, y0 - .02, y0 + .05, z0 + .05, z1 - .05, o['color'])
    front = o['front'] > 0
    faces = [((x0, 0, z1, 0), w, n, front), ((x1, 0, z0, math.pi), w, n, not front), ((x1, 0, z1, math.pi / 2), d, m, None), ((x0, 0, z0, -math.pi / 2), d, m, None)]
    for (px, py, pz, ry), length, cols, is_front in faces:
        with at(px, py, pz, ry):
            if is_front is False:  # nobody ever sees the back
                span(0, length, y0, top, -.38, 0, o['color']); continue
            wall_face(length, floors, start, cols, o, cols // 2 if is_front and not start else None, extras=is_front is True)
            if not start:
                span(-.05, length + .05, BASE, BASE + .42, 0, .07, '#8d8578')
    span(x0 + .1, x1 - .1, top, top + .08, z0 + .1, z1 - .1, '#6f6a68')
    for a, b, c, e in ((x0, x1, z1 - .25, z1), (x0, x1, z0, z0 + .25), (x0, x0 + .25, z0, z1), (x1 - .25, x1, z0, z1)):
        span(a, b, top + .1, top + .62, c, e, o['color']); 
    for a, b, c, e in ((x0, x1, z1 - .3, z1 + .05), (x0, x1, z0 - .05, z0 + .3), (x0 - .05, x0 + .3, z0, z1), (x1 - .3, x1 + .05, z0, z1)):
        span(a, b, top + .62, top + .7, c, e, o['trim'])
    roof_gear(o['roof'], x0, x1, z0, z1, top + .08, o)
    # Drainpipe
    px = x1 - .3
    pz = z1 + .09 if front else z0 - .09
    tube([(px, BASE + (3.4 if start else .1), pz), (px, top - .5, pz)], .05, mix(o['color'], '#58616b', .6), n=7)


def emblem(kind):
    """What the building is named after, about .3 across, facing +z from z=0. Few triangles: it's seen from the pavement."""
    petal = lambda a, r, w, h, c, z=.02: box(math.cos(a) * r, math.sin(a) * r - h / 2, z, w, h, .03, c, r=.012, rot=(0, 0, a - math.pi / 2), taper=(.62, 1))
    if kind == 'Marigold':
        for i in range(9): petal(i / 9 * math.tau, .17, .13, .17, '#ff9d2e')
        for i in range(6): petal(i / 6 * math.tau + .3, .09, .09, .12, '#ffc145', .045)
        cyl(0, 0, .05, .055, .055, .04, '#8a4b1f', n=8, rot=(math.pi / 2, 0, 0))
    if kind == 'Fernside':
        box(0, -.27, .02, .03, .52, .03, '#2f6b4f')
        for i in range(5):
            for q in (-1, 1): box(q * (.105 - i * .014), -.19 + i * .095, .025, .2 - i * .03, .06, .03, '#4fae6a' if i % 2 else '#3c9458', r=.012, rot=(0, 0, q * .6))
    if kind == 'Bluebell':
        tube([(.02, -.27, .03), (-.03, 0, .03), (.03, .2, .03), (.12, .22, .03)], .016, '#3c8a55', n=5)
        for x, y, k in ((.13, .02, 1), (-.12, -.08, .85), (-.1, .14, .6)):
            lathe(x, y, .04, [(.085 * k, -.02), (.06 * k, .05 * k), (.055 * k, .12 * k), (0, .17 * k)], '#4a78d8', n=8)
    if kind == 'Rosewood':
        for r, n, c, z in ((.17, 6, '#b52f4f', .02), (.11, 5, '#d8456a', .045), (.05, 3, '#f27a9a', .07)):
            for i in range(n): petal(i / n * math.tau + r * 9, r * .75, r * .95, r * 1.05, c, z)
        for q in (-1, 1): box(q * .2, -.2, .015, .16, .08, .03, '#3c8a55', r=.02, rot=(0, 0, q * .5))
    if kind == 'Tangerine':
        ball(0, -.03, .03, .19, '#ff8a2b', sub=2, scale=(1, .93, .3))
        box(.09, .15, .04, .17, .08, .03, '#4fae6a', r=.02, rot=(0, 0, .5)); box(0, .13, .04, .03, .08, .03, '#5c4a3d')
        box(-.07, .05, .085, .07, .035, .012, '#ffd9a0', rot=(0, 0, .6))
    if kind == 'Moon':  # the shop: open late, mostly
        n = 12
        for i in range(n):
            a = .75 + i / (n - 1) * (math.tau - 1.5); w = .045 + .095 * math.sin(i / (n - 1) * math.pi)
            box(math.cos(a) * .17, math.sin(a) * .17 - .055, .02, w, .11, .035, '#ffd45e', rot=(0, 0, a))
        for x, y, k in ((.12, .06, 1), (.03, -.05, .6)):
            for q in (0, math.pi / 4): box(x, y - .045 * k, .03, .09 * k, .09 * k, .03, '#fff4d6', rot=(0, 0, q))


def blade(kind, x, y, board, edge):
    """A round sign on an iron arm, square to the wall, so you can read it walking up the street."""
    tube([(x, y + .56, 0), (x, y + .56, 1.0)], .024, IRON, n=5); tube([(x, y + .2, .0), (x, y + .54, .34)], .016, IRON, n=4)
    ball(x, y + .56, 1.02, .04, IRON, sub=1)
    for z in (.4, .84): box(x, y + .33, z, .015, .23, .015, IRON)
    with at(x, y, .62, math.pi / 2):
        cyl(0, 0, -.035, .4, .4, .07, edge, n=18, rot=(math.pi / 2, 0, 0))
        for q in (0, math.pi):
            with at(0, 0, 0, q):
                cyl(0, 0, .037, .345, .345, .012, board, n=18, rot=(math.pi / 2, 0, 0))
                with at(0, 0, .05): emblem(kind)


def signs(o):
    """Each building hangs its own sign beside the front door."""
    if o['id'] not in ('Marigold', 'Fernside', 'Bluebell', 'Rosewood', 'Tangerine'): return
    w = o['x1'] - o['x0']; n = max(2, int(w / 2.6)); gap = w / n
    front = o['front'] > 0
    with at(o['x0'] if front else o['x1'], 0, o['z1'] if front else o['z0'], 0 if front else math.pi):
        blade(o['id'], gap * (n // 2 + 1), 3.55, '#fff4d6', o['door'] if 'door' in o else '#35607a')


def fire_escape(x, z, floors):
    c = '#39424d'
    for f in range(1, floors):
        y = BASE + f * F + .75
        for i in range(9): box(x, y, z + .16 + i * .115, 2.7, .035, .05, c)
        for s in (-1.33, 0, 1.33):
            tube([(x + s, y, z + 1.12), (x + s, y + .9, z + 1.12)], .022, c, n=5)
            tube([(x + s, y - .45, z + .03), (x + s, y, z + .95)], .02, c, n=5)
        for h in (.45, .9):
            tube([(x - 1.33, y + h, z + .05), (x - 1.33, y + h, z + 1.12), (x + 1.33, y + h, z + 1.12), (x + 1.33, y + h, z + .05)], .02, c, n=5)
        for i in range(-5, 6): tube([(x + i * .24, y + .03, z + 1.12), (x + i * .24, y + .9, z + 1.12)], .009, c, n=4, cut=9)
        if f > 1:  # stairs between landings
            a, b = Vector((x - .95, y - F + .05, z + .55)), Vector((x + .75, y, z + .55))
            for s in (-.24, .24): tube([a + Vector((0, 0, s)), b + Vector((0, 0, s))], .025, c, n=4)
            for i in range(1, 11):
                p = a.lerp(b, i / 11); box(p.x, p.y, p.z, .2, .025, .46, c)
        if f == 2:
            lathe(x + 1.0, y + .04, z + .8, [(.1, 0), (.14, .2), (0, .2)], '#d9764a', n=10)
            for i in range(5): ball(x + 1.0 + rng.uniform(-.08, .08), y + .35 + i * .05, z + .8 + rng.uniform(-.08, .08), .11, '#5fa84f', 'foliage', sub=1, flat=True, noise=.15)


def tower(x, z, w, d, i):
    """Far-off skyline block: cheap shapes, only its visible face gets windows."""
    rng.seed(9000 + i)
    tone = ['#8895bb', '#a18bb2', '#bd939e', '#829fae', '#b09d86'][i % 5]
    h = 9 + (i * 53) % 17
    far = abs(z) > 50 or abs(x) > 60
    span(x - w / 2, x + w / 2, 0, h, z - d / 2, z + d / 2, tone, cut=99 if LITE else 5)
    span(x - w / 2 - .15, x + w / 2 + .15, h - .3, h + .15, z - d / 2 - .15, z + d / 2 + .15, mul(tone, 1.15), cut=9)
    kind = i % 4
    if kind == 0: box(x, h, z, w * .55, 2.6, d * .55, mul(tone, 1.06), cut=9); box(x, h + 2.6, z, w * .25, 1.2, d * .25, tone, cut=9)
    if kind == 1: tube([(x, h, z), (x, h + 5, z)], .1, '#6d7486', n=4, cut=9); box(x + 1, h, z, 1.6, 1, 1.4, mul(tone, .8))
    if kind == 2: cyl(x + 1, h + 1.2, z, 1.1, 1.1, 1.7, '#9c7456', n=12); lathe(x + 1, h + 2.9, z, [(1.3, 0), (0, .8)], '#70503d', n=12); [box(x + 1 + a * .7, h, z + b * .7, .15, 1.2, .15, '#5c4a3d') for a in (-1, 1) for b in (-1, 1)]
    if kind == 3: box(x - 1, h, z, 2.6, 1.4, 2, mul(tone, .85)); box(x + 1.6, h, z, 1.2, .8, 1.2, '#a9afb5')
    if abs(z) > abs(x) * .6:
        s = -1 if z > 0 else 1
        place, width = (x, 0, z + s * d / 2, 0 if s > 0 else math.pi), w
    else:
        s = -1 if x > 0 else 1
        place, width = (x + s * w / 2, 0, z, s * math.pi / 2), d
    with at(*place):
        cols = max(3, int(width / 1.5))
        for r in range(int((h - 1.6) / 1.9)):
            for c in range(cols):
                lit = rng.random() < .36
                px, py = (c + .5 - cols / 2) * width / cols, 1.4 + r * 1.9
                box(px, py, 0, width / cols * .5, 1.15, .06, '#86a5bb' if lit else '#5d7690', 'glassLit' if lit else 'glassDark', cut=9)
                if not far and not LITE: box(px, py - .1, .04, width / cols * .62, .1, .12, mul(tone, 1.18), cut=9)
