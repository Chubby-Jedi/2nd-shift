"""Street, park and shop props. Each is modelled around its own origin at pavement height, front toward +z."""
import math
from kit import *

PAINT = dict(red='#d94f43', blue='#4379c9', yellow='#eeb02c', mint='#62bb97', cream='#eadcc0', plum='#84549a')
DARK, STEEL, IRON, WOOD, CREAM = '#2a2d36', '#aab3b9', '#2f4858', '#b87a42', '#fff4e2'
GLASS = '#33485e'


def wheel(x, z, s):
    with at(x, .34, z, rx=math.pi / 2 * s):
        lathe(0, 0, 0, [(.2, -.1), (.31, -.12), (.345, -.07), (.345, .07), (.31, .12), (.21, .1)], '#25262c', n=18)
        lathe(0, 0, 0, [(.0, .085), (.07, .1), (.09, .07), (.18, .07), (.205, .11), (.215, .1)], '#d5d8da', n=18, cap=False)
        for i in range(5):
            a = i / 5 * math.tau
            box(math.cos(a) * .12, .055, math.sin(a) * .12, .14, .035, .05, '#e9ecee', rot=(0, -a, 0))


def car(kind, paint):
    c = PAINT[paint]
    dark = mul(c, .62)
    L = dict(car=4.15, hatch=3.45, van=4.4)[kind]
    h = L / 2
    ax = L * .305
    van = kind == 'van'
    top = .98 if van else .86

    def arch(cx):
        return [(cx + math.cos(a) * .43, .3 + math.sin(a) * .43) for a in [math.pi * i / 7 for i in range(8)]]
    # Side outline, front toward +x, with real wheel arches cut in
    hood = top - (.1 if not van else .0)
    outline = [(-h + .06, .3)] + arch(-ax)[::-1] + arch(ax)[::-1] + [(h - .04, .3), (h, .5), (h - .04, hood - .12), (h - .22, hood), (h * .42, top), (-h * .72, top), (-h + .12, top - .03), (-h, .62)]

    def tuck(v):
        v.z *= 1 - .07 * max(0, min(1, (v.y - .74) / .1)) - .07 * max(0, min(1, (abs(v.x) - h + .34) / .3))
    extrude(outline, 1.8, c, r=.055, seg=2, shape=tuck, cut=9)
    box(0, .2, 0, L * .9, .16, 1.5, '#1d1f26')
    # Glass house with body-colour pillars and roof
    if van:
        bx0, bx1, tx0, tx1, th = -h + .06, h * .56, -h + .12, h * .34, 1.98
    elif kind == 'hatch':
        bx0, bx1, tx0, tx1, th = -h + .1, h * .44, -h + .42, h * .1, 1.44
    else:
        bx0, bx1, tx0, tx1, th = -h * .68, h * .4, -h * .42, h * .1, 1.4
    bw, tw = .8, (.78 if van else .64)
    lo = top - .05
    loft([(bx0, lo, bw), (bx1, lo, bw), (tx1, th - .05, tw), (tx0, th - .05, tw)], GLASS if not van else c, 'glassDark' if not van else 'solid', r=.03)
    if van:
        # Windscreen and front side glass
        wx = lambda t: bx1 + (tx1 - bx1) * t
        loft([(wx(.12) - .02, lo + .14, bw * .86), (wx(.12) + .03, lo + .14, bw * .86), (wx(.82) + .03, th - .24, tw * .86), (wx(.82) - .02, th - .24, tw * .86)], GLASS, 'glassDark')
        for s in (-1, 1):
            quad([(bx1 - .16, lo + .16, s * (bw + .012)), (bx1 - .98, lo + .16, s * (bw + .012)), (bx1 - .98, th - .32, s * (tw + .02)), (tx1 - .1, th - .32, s * (tw + .02))], .02 * s, GLASS, 'glassDark')
            box(-.75, .98, s * .905, 2.2, .13, .012, '#f7e8c9')
            box(-.2, .55, s * .905, .02, .9, .012, dark)
            box(-1.35, 1.02, s * .845, 1.3, .035, .03, dark)
        box((tx0 + tx1) / 2, th - .06, 0, tx1 - tx0 - .05, .07, tw * 2 - .06, mul(c, 1.08), r=.03)
        for x in (-1.1, -.3): box(x, th, 0, .06, .05, 1.4, '#596069')
        for z in (-.45, -.15, .15, .45): box(-.7, th + .04, z, 1.6, .035, .05, '#c9cdd0')
    else:
        box((tx0 + tx1) / 2, th - .07, 0, tx1 - tx0 + .1, .08, tw * 2 + .08, mul(c, 1.06), r=.04, seg=2)
        mid = (bx0 + bx1) / 2 - .05
        for s in (-1, 1):
            for (a, b) in (((bx0, lo), (tx0, th - .04)), ((bx1, lo), (tx1, th - .04)), ((mid, lo), (mid, th - .04))):
                tube([(a[0], a[1], s * (bw - .01)), (b[0], b[1], s * (tw - .01))], .035, c, n=6)
            for x in (mid, bx1 - .1 if kind == 'hatch' else bx1 - .02):
                box(x, .36, s * .899, .014, top - .42, .01, dark)
            box(mid + .22, top - .15, s * .9, .16, .035, .03, '#e6e9ea', r=.012)
            box(0, .36, s * .895, L * .5, .06, .03, dark, r=.012)
    # Lamps, grille, bumpers, plates, mirrors, exhaust
    for s in (-1, 1):
        lathe(h - .05, .64, s * .62, [(.0, .055), (.09, .05), (.115, .02), (.12, -.02)], '#fff6d8', 'solid', n=12, rot=(0, 0, -math.pi / 2))
        ring(h - .035, .64, s * .62, .118, .016, '#dfe3e5', n=14, m=5, rot=(0, 0, math.pi / 2))
        box(-h + .0, .6, s * .66, .05, .19, .22, '#b52a2f', r=.02)
        box(-h + .0, .52, s * .66, .05, .07, .22, '#f0a13a', r=.015)
        box(bx1 - .12, top + .03, s * (bw + .13), .09, .12, .17, c, r=.03)
    box(h - .005, .5, 0, .04, .2, .86, '#2b2f38', r=.015)
    for i in range(4): box(h + .012, .515 + i * .045, 0, .02, .016, .82, '#cfd4d7')
    for sx in (-1, 1):
        box(sx * (h - .01), .3, 0, .17, .15, 1.72, '#c3c8cb', r=.05, seg=2)
        box(sx * (h + .07), .33, 0, .015, .1, .34, '#fff8e6')
    cyl(-h + .02, .22, .5, .035, .035, .2, '#777d83', rot=(0, 0, math.pi / 2), n=8)
    for sx in (-1, 1):
        for s in (-1, 1): wheel(sx * ax, s * .8, s)


def loft(pts, color, mat='solid', r=0):
    """Side outline of (x, y, half width) points."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y, -w)) for x, y, w in pts]
    b = [bm.verts.new((x, y, w)) for x, y, w in pts]
    bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bevel(bm, r)
    emit(bm, color, mat, cut=9)


def quad(pts, thick, color, mat='solid'):
    bm = bmesh.new()
    a = [bm.verts.new(p) for p in pts]
    b = [bm.verts.new((p[0], p[1], p[2] + thick)) for p in pts]
    bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(4): bm.faces.new((a[i], b[i], b[(i + 1) % 4], a[(i + 1) % 4]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    emit(bm, color, mat, cut=9)


LEAF = [('#3f7f3b', '#86c95a'), ('#c06a25', '#f6bd52'), ('#2f7760', '#74c79a')]


def tree(kind=0, s=1.0, pit=False, seed=0):
    rng.seed(1000 + seed)
    lo, hi = LEAF[kind]
    bark = '#75503a'
    if pit:
        box(0, -.02, 0, 1.25, .035, 1.25, '#5d4535')
        for sx, sz, w, d in ((0, .6, 1.3, .1), (0, -.6, 1.3, .1), (.6, 0, .1, 1.3), (-.6, 0, .1, 1.3)): box(sx, -.02, sz, w, .07, d, '#a79f90', r=.015)
        for i in range(9): ball(rng.uniform(-.45, .45), .02, rng.uniform(-.45, .45), rng.uniform(.03, .06), '#8d8270', sub=1, flat=True)
    with at(0, 0, 0, rng.uniform(0, 6), s=s):
        lean = rng.uniform(-.1, .1)
        up = max(0, 2.2 / s - 1.58)  # a longer trunk where needed, so no leaves hang at eye level
        tube([(0, -.05, 0), (.02, .5, .0), (lean * .5, 1.2 + up * .5, .03), (lean, 2.0 + up, 0), (lean * 1.4, 2.7 + up, .02)], .2, bark, n=9, r_end=.07, jit=.07)
        for i in range(5):
            a = i / 5 * math.tau + .3
            tube([(math.cos(a) * .12, .16, math.sin(a) * .12), (math.cos(a) * .25, .03, math.sin(a) * .25), (math.cos(a) * .4, -.05, math.sin(a) * .4)], .07, bark, n=5, r_end=.02)
        blobs = [(0, 2.95 + up, 0, 1.0)]
        for i in range(5):
            a = i / 5 * math.tau + rng.uniform(-.3, .3)
            y = up + 2.35 + (i % 2) * .35 + rng.uniform(-.1, .1)
            d = rng.uniform(.75, .95)
            blobs.append((math.cos(a) * d, y, math.sin(a) * d, rng.uniform(.6, .78)))
            tube([(lean, up + 1.65 + (i % 3) * .15, 0), (math.cos(a) * d * .5, y - .35, math.sin(a) * d * .5), (math.cos(a) * d * .85, y - .05, math.sin(a) * d * .85)], .06, bark, n=5, r_end=.03)
        blobs += [(rng.uniform(-.2, .2), 3.65 + up, rng.uniform(-.2, .2), .66), (.45, 3.3 + up, -.3, .6)]
        col = grad(lo, hi, 1.8 + up, 4.1 + up, .16)
        for x, y, z, r in blobs:
            ball(x, y, z, r, col, 'foliage', sub=3, scale=(1, .86, 1), noise=.04, flat=True, jit=.09)
        for i in range(46):  # loose leaf tufts break up the outline
            x, y, z, r = rng.choice(blobs)
            v = Vector((rng.gauss(0, 1), rng.gauss(.25, .8), rng.gauss(0, 1))).normalized()
            p = Vector((x, y, z)) + Vector((v.x, v.y * .86, v.z)) * r * 1.0
            ball(p.x, p.y, p.z, rng.uniform(.09, .17), col, 'foliage', sub=1, scale=(1.25, .5, 1.25), noise=.15, flat=True, rot=(rng.uniform(-.8, .8), rng.uniform(0, 3), rng.uniform(-.8, .8)), jit=.1, few=i % 3)


def bush(seed=0, flowers=True):
    rng.seed(3000 + seed)
    col = grad('#3f7f3b', '#82c257', 0, .9, .15)
    for i in range(6):
        a = i * 1.1
        r = rng.uniform(.3, .46)
        ball(math.cos(a) * .42 * (i > 0), r * .75, math.sin(a) * .3 * (i > 0), r, col, 'foliage', sub=2, noise=.1, flat=True, jit=.1)
    if flowers:
        c = rng.choice(['#f27a9a', '#ffd166', '#fff4e2', '#b48ad6'])
        for i in range(12):
            a = rng.uniform(0, 6.28); e = rng.uniform(.3, 1.3)
            ball(math.cos(a) * .66 * math.cos(e), .18 + .56 * math.sin(e), math.sin(a) * .55 * math.cos(e), .05, c, 'foliage', sub=1, flat=True)


def bench():
    for i in range(4): box(0, .43, .22 - i * .145, 1.8, .05, .125, WOOD, r=.014, jit=.08)
    for i, y in enumerate((.6, .76, .92)): box(0, y, -.31 - i * .028, 1.8, .12, .045, WOOD, r=.014, rot=(-.17, 0, 0), jit=.08)
    for s in (-.72, .72):
        tube([(s, 0, .3), (s, .2, .24), (s, .41, .27), (s, .41, -.25), (s, .7, -.32), (s, 1.02, -.4)], .032, IRON, n=7)
        tube([(s, 0, -.36), (s, .22, -.27), (s, .41, -.24)], .032, IRON, n=7)
        tube([(s, .41, .27), (s, .62, .3), (s, .66, .1), (s, .66, -.3)], .026, IRON, n=7)
        for z in (.3, -.36): box(s, 0, z, .1, .03, .1, IRON, r=.01)


def streetlight(d):
    lathe(0, 0, 0, [(.2, 0), (.2, .06), (.15, .1), (.13, .42), (.1, .48), (.085, .55), (.06, 2.4), (.075, 2.44), (.075, 2.52), (.055, 2.58), (.048, 4.5)], IRON, n=12)
    tube([(0, 4.4, 0), (0, 4.75, d * .05), (0, 4.92, d * .3), (0, 4.9, d * .75), (0, 4.78, d * 1.0)], .042, IRON, n=8)
    tube([(0, 4.05, 0), (0, 4.35, d * .22), (0, 4.75, d * .3)], .022, IRON, n=6)
    lathe(0, 4.52, d * 1.15, [(.27, 0), (.3, .03), (.24, .13), (.09, .24), (.05, .3), (0, .31)], IRON, n=14)
    lathe(0, 4.5, d * 1.15, [(0, -.07), (.13, -.045), (.21, .0), (.22, .03)], '#fff2d2', 'lamp', n=14)
    box(0, 1.5, .09 * d, .3, .38, .015, '#fff4e2', r=.02)  # permit sticker
    box(0, 1.62, .1 * d, .22, .05, .012, '#c4483c')


def trash(kind=0):
    c = ['#3a7465', '#466fa8'][kind % 2]
    lathe(0, 0, 0, [(.21, 0), (.23, .03), (.25, .74), (.27, .78), (.27, .83), (.235, .84), (.225, .72)], c, n=18, cap=False)
    for i in range(14):
        a = i / 14 * math.tau
        box(math.cos(a) * .25, .08, math.sin(a) * .25, .022, .62, .05, mul(c, .78), rot=(0, -a, 0))
    lathe(0, 0, 0, [(.29, .86), (.3, .9), (.24, 1.02), (.1, 1.09), (.0, 1.1)], '#2f3b45', n=18)
    box(0, .9, .22, .26, .11, .14, '#14181d', r=.02)
    box(0, .4, .262, .16, .16, .01, CREAM)


def hydrant():
    c = '#dd4a3b'
    lathe(0, 0, 0, [(.17, 0), (.17, .05), (.12, .07), (.115, .42), (.15, .45), (.15, .49), (.12, .52), (.09, .6), (.04, .65), (.04, .7), (0, .7)], c, n=14)
    cyl(0, .26, 0, .075, .075, .42, c, n=10, rot=(0, 0, math.pi / 2))
    for s in (-1, 1): cyl(s * .22, .245, 0, .09, .09, .06, '#f2c14b', n=6, rot=(0, 0, math.pi / 2))
    cyl(0, .22, .15, .1, .1, .09, '#f2c14b', n=6, rot=(math.pi / 2, 0, 0))
    tube([(.1, .3, .17), (.16, .2, .2), (.1, .12, .19)], .01, '#777', n=4)


def mailbox():
    c = '#3a69ae'
    extrude([(-.24, .2), (.24, .2), (.24, .85)] + [(math.cos(a) * .24, .85 + math.sin(a) * .24) for a in [math.pi * i / 8 for i in range(1, 8)]] + [(-.24, .85)], .55, c, r=.02, rot=(0, math.pi / 2, 0))
    for sx in (-.2, .2):
        for sz in (-.17, .17): box(sx, 0, sz, .06, .22, .06, '#1f3a63')
    box(0, .8, .245, .4, .16, .03, mul(c, .8), r=.01)
    box(0, .84, .27, .26, .025, .04, '#dfe5ea', r=.01)
    box(0, .45, .245, .22, .22, .01, CREAM)
    box(0, .56, .25, .14, .05, .01, '#d94f43')


def newsbox(paint='red'):
    c = PAINT[paint]
    box(0, .3, 0, .5, .72, .42, c, r=.04, seg=2)
    box(0, .62, .21, .38, .3, .02, GLASS, 'glassDark')
    box(0, .64, .222, .3, .22, .01, CREAM)
    for i in range(4): box(-.02, .67 + i * .04, .23, .22, .012, .004, '#555')
    box(0, .4, .215, .3, .09, .01, CREAM)
    box(.17, .56, .22, .05, .05, .03, STEEL)
    for sx in (-.2, .2): box(sx, 0, 0, .05, .32, .34, '#333a44')


def meter():
    lathe(0, 0, 0, [(.08, 0), (.08, .02), (.035, .04), (.035, .95)], '#6d7780', n=10)
    extrude([(-.09, 0), (.09, 0), (.1, .16)] + [(math.cos(a) * .1, .18 + math.sin(a) * .1) for a in [math.pi * i / 6 for i in range(0, 7)]] + [(-.1, .16)], .12, '#4d5963', r=.015, y=.95)
    box(0, 1.1, .062, .11, .07, .01, '#cfe6d8')
    box(0, 1.02, .062, .05, .03, .012, '#f2c14b')


def dumpster():
    c = '#39735f'
    box(0, .14, 0, 1.85, .95, 1.05, c, r=.03, taper=(1.03, 1.08))
    for i in range(6): box(-.75 + i * .3, .2, .555, .07, .84, .05, mul(c, .8), rot=(-.04, 0, 0))
    box(0, 1.02, .585, 1.95, .09, .05, mul(c, .7), r=.012)
    for sx in (-.48, .48): box(sx, 1.1, 0, .93, .07, 1.15, '#22333a', r=.025, rot=(.07 if sx < 0 else .02, 0, 0))
    for sx in (-.98, .98): box(sx, .62, 0, .1, .2, .7, mul(c, .7), r=.02)
    for sx in (-.75, .75):
        for sz in (-.4, .4): cyl(sx, .0, sz, .07, .07, .07, '#24262c', n=10, rot=(0, 0, math.pi / 2))
    box(.35, .5, .57, .5, .3, .012, '#f7ead0')
    ball(-.4, 1.22, .1, .28, '#30343d', sub=2, noise=.06, scale=(1.2, .7, 1))


def bags():
    for x, z, r, c in ((-.25, 0, .34, '#2f333c'), (.25, .1, .3, '#3a3f49'), (.02, -.2, .27, '#2a2e36')):
        ball(x, r * .72, z, r, c, sub=2, noise=.07, scale=(1.08, .82, 1))
        lathe(x, r * 1.42, z, [(.05, 0), (.03, .05), (.09, .14)], c, n=8)
    box(.38, 0, -.22, .38, .3, .3, '#c79a63', r=.01, rot=(0, .4, 0))


def cone():
    box(0, 0, 0, .4, .045, .4, '#e8743a', r=.012)
    lathe(0, .045, 0, [(.155, 0), (.115, .2)], '#f07f3c', n=16, cap=False)
    lathe(0, .045, 0, [(.115, .2), (.085, .33)], CREAM, n=16, cap=False)
    lathe(0, .045, 0, [(.085, .33), (.035, .56), (.025, .58), (0, .57)], '#f07f3c', n=16, cap=False)


def pole():
    tube([(0, 0, 0), (0, 4, 0), (0, 8.2, 0)], .15, '#7b5b45', n=10, r_end=.1, jit=.05)
    box(0, 7.4, 0, .1, .13, 2.0, '#6c4e3b', r=.015)
    box(0, 6.7, 0, .1, .11, 1.4, '#6c4e3b', r=.015)
    for z in (-.85, -.45, .45, .85): lathe(0, 7.53, z, [(.02, 0), (.055, .03), (.03, .07), (.05, .1), (0, .14)], '#8fc3c9', n=8)
    lathe(.24, 5.6, 0, [(.0, 0), (.17, .02), (.17, .55), (.12, .62), (0, .63)], '#8b949b', n=14)
    box(.12, 5.8, 0, .16, .06, .1, '#555d64')
    box(0, 1.6, .13, .3, .4, .01, '#fff4e2', rot=(0, 0, .05))
    box(.02, 1.55, .137, .22, .16, .01, '#4a86d8', rot=(0, 0, .05))
    for i in range(7): box((-1) ** i * .16, 2.6 + i * .35, 0, .14, .025, .03, '#8a9299')


def trafficlight(d):
    lathe(0, 0, 0, [(.17, 0), (.17, .05), (.1, .1), (.07, .3), (.06, 5.1), (0, 5.14)], IRON, n=12)
    tube([(0, 4.9, 0), (.0, 5.15, d * .4), (0, 5.2, d * 1.6), (0, 5.2, d * 3.2)], .05, IRON, n=8, r_end=.035)
    for z, y in ((3.0, 4.35), (1.7, 4.35)):
        box(0, y, d * z, .26, .78, .26, '#e0a52a', r=.03)
        for i, c in enumerate(('#e2453a', '#f3b53a', '#46c07a')):
            for s in (-1, 1):
                lathe(s * .13, y + .64 - i * .24, d * z, [(0, .02), (.08, .012), (.09, 0)], c if i == 0 else mul(c, .4), 'glow' if i == 0 else 'solid', n=12, rot=(0, 0, -s * math.pi / 2))
                extrude([(math.cos(a) * .1, math.sin(a) * .1) for a in [math.pi * k / 6 for k in range(7)]] + [(math.cos(a) * .085, math.sin(a) * .085) for a in [math.pi * k / 6 for k in range(6, -1, -1)]], .12, '#2a2d36', x=s * .19, y=y + .64 - i * .24, z=d * z, rot=(0, math.pi / 2, 0))
    box(0, 2.25, d * .13, .3, .3, .16, '#e0a52a', r=.02)
    box(0, 2.31, d * .22, .2, .18, .01, '#e8743a', 'glow')
    box(0, 3.4, 0, 1.0, .22, .03, '#2f7d5b', r=.01)
    box(0, 3.65, 0, .03, .22, 1.0, '#2f7d5b', r=.01)


def busstop():
    c = '#35607a'
    for x in (-1.5, 1.5):
        for z in (-.5, .45): box(x, 0, z, .08, 2.35, .08, c, r=.015)
        box(x, .35, -.02, .03, 1.75, .85, '#8fb8cc', 'clear')
    extrude([(-.75, 0), (.72, .12), (.72, .2), (-.75, .1)], 3.3, mul(c, 1.15), r=.02, y=2.35, rot=(0, math.pi / 2, 0))
    for i in range(3): box(-1 + i, .35, -.5, .94, 1.75, .03, '#8fb8cc', 'clear')
    for i in range(4): box(-1.5 + i, .3, -.5, .06, 1.95, .06, c)
    box(0, .3, -.5, 3, .06, .07, c); box(0, 2.1, -.5, 3, .06, .07, c)
    for i in range(3): box(-.2, .45, -.33 + i * .15, 2.2, .045, .12, WOOD, r=.012, jit=.06)
    for x in (-1.1, .7): box(x, 0, -.2, .07, .45, .36, c)
    box(1.44, .75, -.02, .015, 1.2, .72, '#ffc145')
    box(1.42, .95, -.02, .015, .5, .5, '#c95f6b')
    lathe(1.95, 0, .5, [(.12, 0), (.12, .03), (.035, .05), (.035, 2.6)], '#6d7780', n=10)
    cyl(1.95, 2.42, .5, .25, .25, .04, '#d94f43', rot=(math.pi / 2, 0, 0), n=18)
    box(1.95, 2.38, .53, .26, .11, .012, CREAM)


def bike(c):
    for x in (-.5, .5):
        ring(x, .33, 0, .31, .022, '#25262c', n=20, m=5, rot=(math.pi / 2, 0, 0))
        ring(x, .33, 0, .285, .01, STEEL, n=20, m=4, rot=(math.pi / 2, 0, 0))
        for i in range(4): box(x, .33 - .28, 0, .008, .56, .008, '#cfd4d7', rot=(0, 0, i * math.pi / 4))
    for a, b in (((-.5, .33), (-.08, .3)), ((-.5, .33), (-.18, .74)), ((-.08, .3), (-.2, .8)), ((-.17, .7), (.33, .72)), ((-.08, .3), (.33, .66)), ((.5, .33), (.32, .88))):
        tube([(a[0], a[1], 0), (b[0], b[1], 0)], .018, c, n=6)
    box(-.22, .8, 0, .26, .05, .13, '#3a2c26', r=.02)
    tube([(.36, .93, -.24), (.3, .92, -.1), (.32, .9, 0), (.3, .92, .1), (.36, .93, .24)], .014, STEEL, n=5)
    lathe(-.08, .3, .05, [(0, -.01), (.09, 0), (0, .02)], '#8a9299', n=12, rot=(math.pi / 2, 0, 0))
    box(.46, .72, 0, .26, .17, .3, '#b98a5e', r=.02)


def bikerack():
    for i in range(3):
        x = -.7 + i * .7
        tube([(x, 0, -.32)] + [(x, .62 + math.sin(a) * .2, -math.cos(a) * .32) for a in [math.pi * k / 6 for k in range(7)]] + [(x, 0, .32)], .026, STEEL, n=7)
    with at(-.52, 0, 0, math.pi / 2 + .06, rz=.0, rx=.07): bike('#e2574c')
    with at(.52, 0, .03, -math.pi / 2 - .05, rx=.06): bike('#4a86d8')


def planter(seed=0):
    rng.seed(4000 + seed)
    box(0, 0, 0, 1.1, .46, .5, '#8f6a4a', r=.02)
    for i in range(3): box(0, .02 + i * .15, .255, 1.12, .125, .025, '#a97c55', r=.01, jit=.07)
    box(0, .4, 0, 1.0, .05, .4, '#4d3626')
    for i in range(5): ball(-.42 + i * .21, .56, rng.uniform(-.08, .08), .16, grad('#3f7f3b', '#82c257', .4, .75, .1), 'foliage', sub=1, noise=.12, flat=True, jit=.1)
    c = rng.choice(['#f27a9a', '#ffd166', '#e2574c', '#b48ad6'])
    for i in range(13): ball(rng.uniform(-.48, .48), rng.uniform(.62, .74), rng.uniform(-.16, .16), .05, c, 'foliage', sub=1, flat=True, jit=.1)


def freezer():
    box(0, .06, 0, 1.25, .8, .68, '#e8eef0', r=.05, seg=2)
    box(0, .0, 0, 1.15, .08, .6, '#3b4a57')
    for s in (-.31, .31): box(s, .84, 0, .6, .06, .66, '#9fd2e6', 'glassLit', r=.02)
    box(0, .3, .342, 1.0, .36, .012, '#4a9fd0')
    box(0, .38, .35, .6, .18, .012, CREAM)
    box(-.31, .9, .27, .2, .03, .03, '#6d7780')


def crates():
    rng.seed(12)
    for x, z in ((-.22, 0), (.26, .02)):
        for i in range(3):
            for s in (-1, 1):
                box(x, .04 + i * .13, z + s * .24, .44, .1, .02, '#c08f5c', jit=.08)
                box(x + s * .21, .04 + i * .13, z, .02, .1, .48, '#c08f5c', jit=.08)
        c = '#f08a34' if x < 0 else '#d94f43'
        for i in range(4):
            for j in range(4): ball(x - .15 + i * .1, .4 + rng.uniform(0, .03), z - .17 + j * .11, .062, c, sub=1, jit=.1)
    box(-.22, .5, -.24, .3, .2, .015, '#fff4e2', rot=(-.1, 0, 0))


def pallets():
    rng.seed(9)
    for k in range(4):
        y = k * .15
        with at(0, y, 0, rng.uniform(-.06, .06)):
            for i in range(3): box(0, 0, -.42 + i * .42, 1.1, .08, .09, '#a97c55', jit=.08)
            for i in range(6): box(-.48 + i * .192, .08, 0, .13, .03, .95, '#c39a6b', jit=.1)
    box(.1, .6, 0, .62, .42, .5, '#cfa06a', r=.012); box(.1, 1.02, 0, .1, .004, .5, '#efdcb4')


def picnic():
    for i in range(5): box(-.0, .72, -.34 + i * .17, 1.8, .05, .15, WOOD, r=.012, jit=.09)
    for s in (-1, 1):
        for i in range(2): box(0, .43, s * (.62 + i * .16), 1.8, .045, .14, WOOD, r=.012, jit=.09)
        for x in (-.62, .62):
            tube([(x, 0, s * .66), (x, .72, s * .2)], .045, '#8f5f36', n=4)
    for x in (-.62, .62): box(x, .36, 0, .06, .1, 1.5, '#8f5f36')
    box(.3, .77, .1, .34, .16, .24, '#c9543f', r=.02); tube([(.16, .93, .1), (.2, 1.05, .1), (.4, 1.05, .1), (.44, .93, .1)], .012, '#8a5a3c', n=5)


def parksign():
    box(0, .78, 0, 1.8, .84, .07, '#24543e', r=.03)
    for s in (-.74, .74):
        box(s, 0, .06, .1, 1.72, .1, '#7a5138', r=.02)
        lathe(s, 1.72, .06, [(.03, 0), (.075, .05), (.05, .12), (0, .14)], '#e8b04a', n=10)
    rng.seed(2)
    for i in range(7): ball(-.8 + i * .27, .08, -.1 + rng.uniform(-.05, .05), .12, '#5fa84f', 'foliage', sub=1, noise=.1, flat=True)


def pigeonbath():
    lathe(0, 0, 0, [(.24, 0), (.24, .06), (.13, .12), (.09, .3), (.1, .55), (.2, .66), (.35, .72), (.36, .78), (.31, .78), (.2, .73), (0, .72)], '#c4bcae', n=18)
    cyl(0, .735, 0, .3, .28, .015, '#6db8d8', n=18)


def rock(seed=0):
    rng.seed(5000 + seed)
    ball(0, .2, 0, .42, grad('#77756f', '#aaa69c', 0, .5, .1), sub=2, scale=(1.05, .66, .85), noise=.12, flat=True, jit=.05)
    ball(.36, .08, .22, .19, '#8b8981', sub=1, scale=(1, .7, 1), noise=.15, flat=True)


def ballrack():
    for x in (-.55, .55):
        for z in (-.16, .16): box(x, 0, z, .05, .85, .05, IRON)
    for y in (.3, .7):
        for z in (-.12, .12): box(0, y, z, 1.15, .04, .04, IRON)
        for i in range(4): ball(-.39 + i * .26, y + .13, 0, .125, '#e07b35' if (i + int(y * 10)) % 4 else '#4a86d8', sub=2)


def gumball():
    lathe(0, 0, 0, [(.18, 0), (.18, .04), (.05, .08), (.05, .5), (.14, .55), (.15, .8), (.1, .82)], '#d94f43', n=14)
    rng.seed(4)
    ball(0, 1.0, 0, .2, '#cfe6ee', sub=2)
    for i in range(34):
        v = Vector((rng.gauss(0, 1), rng.gauss(-.3, 1), rng.gauss(0, 1))).normalized() * .19
        ball(v.x, 1.0 + v.y, v.z, .032, rng.choice(['#e2574c', '#f2b632', '#4a86d8', '#6cc4a1', '#f27a9a']), sub=1)
    lathe(0, 1.17, 0, [(.1, 0), (.1, .04), (0, .08)], '#d94f43', n=14)
    box(0, .62, .14, .1, .1, .05, STEEL, r=.01)


def aboard():
    """The shop's pavement board: a chalk drawing of a sprout, and an arrow to the door."""
    for s in (-1, 1):
        with at(0, 0, s * .17, 0 if s > 0 else math.pi):
            with at(0, 0, 0, 0, -.17):
                box(0, 0, 0, .62, .98, .03, '#a9713f', r=.012); box(0, .1, .018, .52, .8, .012, '#263a3a')
                chalk = '#fff4d6'
                box(0, .3, .028, .2, .15, .008, '#ff9d6b', taper=(1.25, 1)); box(0, .45, .028, .02, .2, .008, '#8fe0a0')
                for q in (-1, 1): box(q * .08, .55 + .03 * q, .028, .16, .07, .008, '#8fe0a0', rot=(0, 0, q * .5))
                for k in range(3): box(-.1 + k * .1, .74 + (k == 1) * .04, .028, .025, .06, .008, '#ffd45e', rot=(0, 0, (1 - k) * .5))
                box(0, .19, .028, .3, .025, .008, chalk)
                for q in (-1, 1): box(s * .12, .187 + q * .028, .028, .1, .022, .008, chalk, rot=(0, 0, -q * s * .75))
    for x in (-.3, .3): box(x, .3, 0, .012, .012, .3, IRON)


def wetfloor():
    for s in (-1, 1): box(0, .0, s * .1, .32, .62, .02, '#f7c832', r=.02, rot=(-s * .2, 0, 0), taper=(.75, 1))
    box(0, .3, .125, .16, .14, .012, '#2a2d36', rot=(-.2, 0, 0))


def rack():
    rng.seed(6)
    box(0, 0, -.12, .62, 1.35, .04, '#596069')
    for i in range(4):
        box(0, .15 + i * .3, .02, .62, .02, .26, '#7d868d')
        box(0, .17 + i * .3, .15, .62, .06, .015, '#7d868d')
        for j in range(4): box(-.225 + j * .15, .17 + i * .3, .06, .13, .22, .03, rng.choice(['#e2574c', '#f2b632', '#4a86d8', '#6cc4a1', '#f27a9a', '#fff4e2']), rot=(-.18, 0, 0))


def fence(length, seed=0, green=False):
    """Along x from 0 to length."""
    rng.seed(6000 + seed)
    base = '#8a9a66' if green else '#ae7f54'
    n = max(1, round(length / .2))
    for i in range(n):
        w = length / n
        h = 1.88 + rng.uniform(-.05, .05)
        if LITE: rng.uniform(-.008, .008), rng.uniform(-.006, .006); box(w * (i + .5), 0, 0, w * .96, h, .035, mul(base, 1 + rng.uniform(-.13, .1))); continue
        extrude([(-w * .46, 0), (w * .46, 0), (w * .46, h - .07), (w * .2, h), (-w * .2, h), (-w * .46, h - .07)], .035, mul(base, 1 + rng.uniform(-.13, .1)), x=w * (i + .5), rot=(rng.uniform(-.008, .008), 0, rng.uniform(-.006, .006)))
    for y in (.35, 1.4): box(length / 2, y, -.045, length, .1, .05, mul(base, .75))
    m = max(1, round(length / 2.4))
    for i in range(m + 1):
        x = min(length - .05, max(.05, length / m * i))
        box(x, 0, -.09, .11, 2.0, .11, mul(base, .68), r=.012)
        box(x, 2.0, -.09, .15, .04, .15, mul(base, .8), r=.01)


def barrier(w=8):
    n = round(w / .5)
    for y in (.5, .95):
        for i in range(n):
            a = w / n
            extrude([(-a / 2, 0), (a / 2, 0), (a / 2, .26), (-a / 2, .26)], .06, CREAM if i % 2 else '#ea7434', x=-w / 2 + a * (i + .5), y=y)
    for i in range(4):
        x = -w / 2 + .3 + i * (w - .6) / 3
        for s in (-1, 1): box(x, 0, s * .22, .08, 1.35, .07, '#58616b', rot=(-s * .17, 0, 0))
        lathe(x, 1.33, 0, [(.05, 0), (.05, .05), (.08, .07), (.08, .16), (0, .2)], '#ffb02e', 'lamp', n=10)
        for s in (-1, 1): box(x, 0, s * .36, .3, .12, .2, '#c2a878', r=.05)


def pigeon():
    ball(0, .13, 0, .085, '#8b93a3', sub=2, scale=(.85, .85, 1.35))
    ball(0, .2, .09, .05, '#5e6b7d', sub=2)
    ball(0, .165, .075, .052, '#4f8a78', sub=2)
    lathe(0, .195, .145, [(.014, 0), (0, .035)], '#e8a94a', n=6, rot=(math.pi / 2, 0, 0))
    box(0, .12, -.14, .07, .02, .12, '#626b7c', rot=(.15, 0, 0))
    for s in (-1, 1):
        ball(s * .06, .145, -.02, .06, '#a5adbb', sub=1, scale=(.35, .7, 1.4))
        box(s * .025, 0, .01, .01, .07, .01, '#d9705a')
        ball(s * .036, .213, .11, .009, '#1b1b1f', sub=1)


BUILDERS = dict(
    car=lambda p, i: car('car', p['color']), van=lambda p, i: car('van', p['color']), hatch=lambda p, i: car('hatch', p['color']),
    tree=lambda p, i: tree(p.get('kind', 0), p.get('s', 1), p.get('pit', False), i), bush=lambda p, i: bush(i), bench=lambda p, i: bench(),
    streetlight=lambda p, i: streetlight(p['dir']), trash=lambda p, i: trash(i), hydrant=lambda p, i: hydrant(), mailbox=lambda p, i: mailbox(),
    newsbox=lambda p, i: newsbox(p['color']), meter=lambda p, i: meter(), dumpster=lambda p, i: dumpster(), bags=lambda p, i: bags(), cone=lambda p, i: cone(),
    pole=lambda p, i: pole(), trafficlight=lambda p, i: trafficlight(p['dir']), busstop=lambda p, i: busstop(), bikerack=lambda p, i: bikerack(),
    planter=lambda p, i: planter(i), freezer=lambda p, i: freezer(), crates=lambda p, i: crates(), pallets=lambda p, i: pallets(), picnic=lambda p, i: picnic(),
    parksign=lambda p, i: parksign(), pigeonbath=lambda p, i: pigeonbath(), rock=lambda p, i: rock(i), ballrack=lambda p, i: ballrack(),
    gumball=lambda p, i: gumball(), aboard=lambda p, i: aboard(), wetfloor=lambda p, i: wetfloor(), rack=lambda p, i: rack(),
)
