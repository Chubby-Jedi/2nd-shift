"""The apartment and the shop. Wall openings and furniture footprints match the game's collision."""
import math
from contextlib import contextmanager
from kit import *
from props import IRON, CREAM, STEEL, WOOD, GLASS
from buildings import window, entrance

Y = .15
BRICK, PLASTER, TRIM = '#c9614c', '#f1e0bf', '#fff4e2'


@contextmanager
def loose(name, cx, cz, sx=1, sz=1):
    """Furniture the player can move: written where it used to stand, exported around its own centre on the floor.
    The slight squeeze makes it fit a whole number of grid squares (see src/world/items.json)."""
    with obj(f'Apartment furniture.{name}', f'part_{name}', cut=.8):
        with at(s=(sx, 1, sz)), at(-cx, -Y, -cz): yield


def gear():
    """Things Pilar sells for the apartment. They face +z and stand on a whole number of grid squares."""
    # Water barrel: staves, two hoops, a lid ajar with water showing, and a brass tap
    with loose('barrel', 0, 0):
        for i in range(14):
            a = i / 14 * math.tau
            with at(0, Y, 0, ry=a):
                for y0, y1, r0, r1 in ((0, .2, .222, .252), (.2, .5, .252, .252), (.5, .7, .252, .226)):
                    lean = math.atan2(r1 - r0, y1 - y0)
                    box(0, y0 + .02, (r0 + r1) / 2, .118, y1 - y0 + .004, .035, ['#4f86a8', '#5a94b6', '#48799a'][i % 3], r=.006, rot=(lean, 0, 0))
        for y, r in ((.13, .262), (.4, .276), (.62, .258)): ring(0, Y + y, 0, r, .014, '#3b4a57', n=28, m=6)
        lathe(0, Y + .02, 0, [(0, 0), (.215, 0), (.215, .03)], '#3b4a57', n=20)
        lathe(0, Y + .64, 0, [(.222, 0), (0, .004)], '#6db8d8', n=24)
        box(-.07, Y + .725, 0, .3, .025, .5, '#b97b4b', r=.008, rot=(0, .12, 0)); box(-.07, Y + .75, 0, .06, .02, .44, '#8a5a3c', r=.006, rot=(0, .12, 0))
        tube([(0, Y + .24, .25), (0, Y + .24, .31), (0, Y + .2, .325)], .016, '#e8b04a', n=9); box(0, Y + .262, .29, .09, .014, .018, '#d94f43', r=.005)
        lathe(.12, Y + .665, .1, [(.035, 0), (.045, .012), (0, .03)], '#f2c14b', n=10)  # a rubber duck's worth of morale
        ball(.12, Y + .69, .1, .04, '#f2c14b', sub=2, scale=(1, .8, 1.25)); ball(.12, Y + .735, .125, .027, '#f2c14b', sub=2); lathe(.12, Y + .73, .147, [(.011, 0), (0, .018)], '#ea7434', n=6, rot=(math.pi / 2, 0, 0))
    # Fan: a shop floor fan in a hoop, on a tilting stand
    with loose('fan', 0, 0):
        for s in (-1, 1):
            tube([(s * .24, Y + .02, .19), (s * .24, Y + .02, -.19)], .018, '#3b4a57', n=8)
            tube([(s * .24, Y + .02, 0), (s * .262, Y + .3, 0), (s * .262, Y + .52, 0)], .016, '#3b4a57', n=8)
            for z in (-.19, .19): ball(s * .24, Y + .02, z, .024, '#2a2d36', sub=1)
            lathe(s * .25, Y + .52, 0, [(.03, 0), (.03, .02), (0, .024)], '#f2c14b', n=10, rot=(0, 0, -s * math.pi / 2))
        tube([(-.24, Y + .02, 0), (.24, Y + .02, 0)], .014, '#3b4a57', n=8)
        for z, r in ((-.09, .235), (0, .245), (.09, .235)): ring(0, Y + .52, z, r, .012 if z else .016, '#62ada8', n=30, m=6, rot=(math.pi / 2, 0, 0))
        for z in (-.1, .1):
            for r in (.07, .125, .18): ring(0, Y + .52, z, r, .004, '#dfe7ea', n=24, m=4, rot=(math.pi / 2, 0, 0))
            for i in range(12):
                a = i / 12 * math.tau; tube([(math.cos(a) * .03, Y + .52 + math.sin(a) * .03, z * 1.05), (math.cos(a) * .238, Y + .52 + math.sin(a) * .238, z * .9)], .004, '#dfe7ea', n=4)
        lathe(0, Y + .52, .098, [(.045, 0), (.04, .016), (0, .02)], '#f2c14b', n=14, rot=(math.pi / 2, 0, 0))
        lathe(0, Y + .52, -.08, [(.07, 0), (.075, .07), (.05, .12), (0, .125)], '#478f8c', n=14, rot=(-math.pi / 2, 0, 0))
        tube([(.02, Y + .5, -.2), (.05, Y + .2, -.23), (.1, Y + .015, -.2), (.17, Y + .012, -.23)], .008, '#2a2d36', n=5)
    with obj('Fan blades', 'part_fanblades', cut=.8):
        for i in range(4):
            with at(rz=i * math.pi / 2): box(.115, -.045, 0, .16, .09, .012, '#e8b04a', r=.005, rot=(.55, 0, 0))
        lathe(0, 0, -.03, [(.04, 0), (.04, .06), (0, .06)], '#3b4a57', n=12, rot=(math.pi / 2, 0, 0))
    # Supply shelf: open steel rack with everything the workbench keeps running out of
    with loose('shelf', 0, 0):
        for x in (-.53, .53):
            for z in (-.21, .21): box(x, Y, z, .035, 1.36, .035, '#3b4a57', r=.006); box(x, Y, z, .055, .02, .055, '#2a2d36', r=.006)
            box(x, Y + 1.2, 0, .02, .05, .42, '#3b4a57')
        for y in (.14, .56, .98): box(0, Y + y, 0, 1.08, .03, .46, '#b97b4b', r=.008); [box(0, Y + y - .02, z, 1.06, .05, .014, '#3b4a57') for z in (-.225, .225)]
        for a, b in (((-.53, .16), (.53, 1.3)), ((.53, .16), (-.53, 1.3))): tube([(a[0], Y + a[1], -.228), (b[0], Y + b[1], -.228)], .007, '#6d7a86', n=5)
        box(-.33, Y + .17, 0, .34, .28, .36, '#cfa06a', r=.01); box(-.33, Y + .45, 0, .07, .005, .37, '#efdcb4'); box(-.33, Y + .25, .182, .2, .11, .004, '#fff4e2'); box(-.33, Y + .28, .185, .12, .02, .004, '#d94f43')
        box(.03, Y + .17, .01, .28, .2, .34, '#d94f43', r=.02); box(.03, Y + .37, .01, .3, .03, .36, mul('#d94f43', 1.15), r=.01)
        lathe(.36, Y + .17, .02, [(.12, 0), (.135, .25), (.142, .26), (0, .25)], '#4a86d8', n=16); tube([(.36 + math.cos(t) * .13, Y + .4 + math.sin(t) * .1, .02) for t in (0, .5, 1, 1.57, 2.1, 2.6, 3.14)], .006, '#dfe7ea', n=5)
        for i in range(6): box(-.36, Y + .592 + i * .028, .01, .27 - (i % 2) * .012, .026, .3, '#dcecf0' if i % 2 else '#c3dbe2', r=.008, rot=(0, (i % 3 - 1) * .05, 0))
        for i, c in enumerate(('#d94f43', '#f2b632', '#4f9c9a')): lathe(-.08 + i * .15, Y + .59, .05, [(.055, 0), (.055, .13), (.045, .15)], '#dcecf0', n=14); lathe(-.08 + i * .15, Y + .74, .05, [(.052, 0), (.052, .03), (0, .034)], c, n=14); lathe(-.08 + i * .15, Y + .595, .05, [(.05, 0), (.05, .06 + .025 * i), (0, .06 + .025 * i)], ('#a5d64f', '#b48ae0', '#5f8fe6')[i], n=14)
        box(.42, Y + .59, 0, .12, .24, .3, '#35607a', r=.008); box(.42, Y + .63, .152, .07, .1, .004, '#fff4e2')
        for i in range(3): lathe(-.42 + i * .13, Y + 1.01, .04, [(.03, 0), (.058, 0), (.058, .055), (.03, .055)], ('#e8b04a', '#b97b4b', '#dfe7ea')[i], n=18)  # tape
        box(.12, Y + 1.01, 0, .36, .17, .32, '#d8ad78', r=.01, rot=(0, .1, 0)); box(.12, Y + 1.18, 0, .065, .005, .33, '#efdcb4', rot=(0, .1, 0))
        lathe(.42, Y + 1.01, .02, [(.055, 0), (.065, .1), (.05, .1), (0, .02)], '#d9764a', n=12); ball(.42, Y + 1.16, .02, .085, '#5fa84f', sub=2, noise=.2, flat=True)
    # Storage cabinet: a steel locker cupboard that has already lived in somebody's garage
    with loose('cabinet', 0, 0):
        shell, door, dark, brass = '#4f9c9a', '#5fb3ae', '#35607a', '#e8b04a'
        for x in (-.49, .49):
            for z in (-.19, .19): lathe(x, Y, z, [(.022, 0), (.03, .09)], '#3b4a57', n=10)
        box(0, Y + .08, -.02, 1.1, 1.0, .44, shell, r=.02)
        box(0, Y + 1.075, -.005, 1.12, .035, .5, '#b97b4b', r=.01)  # a board on top, because of course
        box(0, Y + .11, .203, 1.03, .94, .012, dark)  # the shadow gap round the doors
        for s in (-1, 1):
            box(s * .257, Y + .12, .218, .5, .92, .03, door, r=.012)
            for i in range(4): box(s * .257, Y + .86 + i * .034, .234, .26, .012, .006, dark, r=.003, rot=(.35, 0, 0))
            box(s * .257, Y + .19, .234, .38, .54, .006, mul(door, 1.07), r=.01)
            tube([(s * .045, Y + .5, .234), (s * .045, Y + .5, .262), (s * .045, Y + .66, .262), (s * .045, Y + .66, .234)], .009, brass, n=8)
            for y in (.24, .84): lathe(s * .51, Y + y, .222, [(.011, 0), (.011, .07), (0, .072)], '#3b4a57', n=8)
        box(-.29, Y + .47, .241, .2, .1, .004, '#fff4e2', rot=(0, 0, .04)); box(-.29, Y + .505, .245, .14, .014, .003, '#d94f43', rot=(0, 0, .04)); box(-.29, Y + .53, .245, .1, .014, .003, '#3b4a57', rot=(0, 0, .04))  # NOT YOURS, more or less
        ball(.36, Y + .37, .238, .035, '#f2c14b', sub=2, scale=(1, 1, .2)); box(.27, Y + .3, .241, .09, .06, .003, '#e2574c', rot=(0, 0, -.12))  # stickers
        box(.3, Y + 1.11, -.03, .34, .16, .3, '#d8ad78', r=.01, rot=(0, .12, 0)); box(.3, Y + 1.27, -.03, .06, .005, .31, '#efdcb4', rot=(0, .12, 0))
        lathe(-.36, Y + 1.11, -.02, [(.05, 0), (.058, .09), (.045, .09), (0, .02)], '#d9764a', n=12); ball(-.36, Y + 1.25, -.02, .075, '#5fa84f', sub=2, noise=.2, flat=True)


def apartment():
    rng.seed(11)
    H = 3.0

    def wall(ax, a0, a1, p, inward, y0=0, y1=3.3):
        for c, q, t in ((BRICK, p, p - inward * .12), (PLASTER, p + inward * .12, p)):
            lo, hi = sorted((q, t))
            e = .002  # neighbours overlap by a hair, so no light shows between them
            if ax == 'x': span(a0 - e, a1 + e, Y + y0 - e, Y + y1 + e, lo, hi, c, cut=.8)
            else: span(lo, hi, Y + y0 - e, Y + y1 + e, a0, a1, c, cut=.8)

    with obj('Dunmore ground floor', 'mid'):
        span(-17.95, -14, Y, Y + 3.3, -18, -8.02, BRICK); span(-28, -17.95, Y, Y + 3.3, -18, -15.62, BRICK)
        span(-28.08, -13.92, 3.42, 3.62, -18.08, -7.9, TRIM, r=.02)
        for a, b in ((-28, -21.15), (-19.85, -16.75), (-15.05, -13.95)): span(a, b, Y, Y + .4, -8, -7.9, '#8d8578', r=.02)
        for k in range(110):
            x, y = rng.uniform(-27.8, -14.2), Y + .5 + round(rng.uniform(0, 2.5) / .11) * .11
            if -26.6 < x < -23.4 and y < 2.9 or -21.4 < x < -19.6 or -16.8 < x < -15 or -23 < x < -21.9 or (x > -19.8 and x < -14.5 and y > 3): continue
            box(x, y, -7.97, .23, .085, .03, mul(BRICK, rng.choice([.82, .88, 1.1, 1.17])), facing=True)
        o = dict(trim=TRIM, door='#35607a')
        with at(-15.9, Y, -7.99 + .2): 
            box(0, 0, -.18, 1.5, 2.8, .05, BRICK); entrance(o, 1.15)
        with at(-22.45, Y + 1, -7.83): window(.7, 1.4, TRIM, .3, True, 'brick', None, None)
        # Awning and step for 1B
        box(-20.5, Y + 2.78, -7.45, 2.1, .08, 1.0, '#eeb02c', r=.02, rot=(.22, 0, 0))
        for i in range(7): box(-21.4 + i * .3, Y + 2.6, -6.97, .28, .14, .03, '#eeb02c' if i % 2 else TRIM, r=.01)
        for s in (-1, 1): tube([(-20.5 + s, Y + 2.35, -7.95), (-20.5 + s, Y + 2.68, -7.0)], .016, IRON, n=5)
        box(-20.5, Y - .01, -7.6, 1.3, .035, .66, '#7d8a5a', r=.01); box(-20.5, Y + .02, -7.6, 1.1, .012, .46, '#97a56e')
        lathe(-19.55, Y + 2.05, -7.86, [(.03, 0), (.08, .05), (.09, .2), (.05, .27), (0, .3)], '#fff2d2', 'lamp', n=10)

    with obj('Apartment shell', 'apt', cast=True, cut=.7):
        wall('z', -15.6, -7.9, -27.88, 1); wall('z', -15.6, -8.1, -18.0, -1); wall('x', -28, -18, -15.5, 1)
        for a in ((-28, -26.3), (-23.7, -21.05), (-19.95, -17.95)): wall('x', *a, -8.08, -1)
        wall('x', -21.05, -19.95, -8.08, -1, 2.3); wall('x', -26.3, -23.7, -8.08, -1, 0, .95); wall('x', -26.3, -23.7, -8.08, -1, 2.4)
        span(-27.9, -18, Y + H, Y + H + .3, -15.5, -8, '#fff6e2')
        # Crown and skirting
        for y, h, t, c in ((0, .15, .035, '#fffaf0'), (H - .1, .1, .06, '#fffaf0')):
            span(-27.76, -18.12, Y + y, Y + y + h, -15.38, -15.38 + t, c); span(-18.12 - t, -18.12, Y + y, Y + y + h, -15.38, -8.2, c)
            span(-27.76, -27.76 + t, Y + y, Y + y + h, -15.38, -8.2, c)
            for a, b in ((-27.76, -21.12), (-19.88, -18.12)): span(a, b, Y + y, Y + y + h, -8.2 - t, -8.2, c)
        # A patch where the plaster gave up
        for i in range(22):
            r = i // 5
            box(-27.72, Y + .75 + r * .13, -12.75 + (i % 5) * .25 + (r % 2) * .12, .03, .11, .22, mul(BRICK, rng.uniform(.85, 1.1)), r=.01)
        for x in (-26.35, -23.65): box(x, Y + .9, -8.06, .12, 1.6, .34, TRIM, r=.02)
        box(-25, Y + .86, -8.02, 2.9, .09, .46, TRIM, r=.02); box(-25, Y + 2.38, -8.06, 2.9, .1, .36, TRIM, r=.02)
        for x in (-25.45, -24.55): box(x, Y + .95, -8.06, .06, 1.45, .08, TRIM)
        box(-25, Y + 1.62, -8.06, 2.6, .05, .07, TRIM)
        for s in (-1, 1): box(-20.5 + s * .62, Y, -8.05, .14, 2.36, .4, TRIM, r=.02)
        box(-20.5, Y + 2.3, -8.05, 1.4, .15, .42, TRIM, r=.02)

    with obj('Floorboards', 'apt', cast=False, cut=.7):
        span(-27.9, -18, .02, Y - .012, -15.5, -7.9, '#6e4327')
        for i in range(33):
            x, z = -27.88 + i * .3, -15.45
            z -= rng.uniform(0, 1.5)
            while z < -7.95:
                L = rng.uniform(1.4, 2.6)
                a, b = max(z, -15.45), min(z + L, -7.95)
                if b - a > .08: span(x, x + .288, Y - .03, Y + .012, a, b - .008, mul('#b98658', rng.uniform(.84, 1.1)))
                z += L

    with obj('Apartment furniture', 'apt', cut=.8):
        # Bed with a rumpled quilt
        with loose('bed', -26.5, -13.8, 1, .95):
            box(-26.5, Y + .12, -13.75, 1.95, .26, 3.0, '#8a5a3c', r=.03)
            for x in (-27.4, -25.6):
                for z in (-15.15, -12.35): box(x, Y, z, .12, .2, .12, '#6f4730')
            box(-26.5, Y + .36, -13.72, 1.84, .28, 2.88, '#fff8ea', r=.09, seg=3)
            bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=16, y_segments=18, size=1)
            for v in bm.verts:
                x, z = v.co.x * 1.02, v.co.y * 1.05
                drop = max(0, abs(x) - .9) * 2.4 + max(0, z - .95) * 2
                v.co = Vector((x * (1 - drop * .02), .71 - drop + math.sin(x * 5 + z * 3) * .018 + math.sin(z * 7) * .014, z))
            bm.transform(Matrix.Translation((-26.5, Y, -13.3)))
            def quilt(c, n):
                i, j = int((c.x + 30) / .3), int((c.z + 30) / .3)
                return ['#4f73bb', '#6f91d0', '#f1e0bf', '#e2a13c'][(i * 3 + j * 5) % 4]
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            if sum(f.normal.y for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
            emit(bm, quilt)
            for x, a in ((-26.93, .05), (-26.05, -.08)): ball(x, Y + .76, -14.75, .3, '#ffffff', sub=3, scale=(1.35, .42, .82), noise=.012, rot=(.18, a, 0))
            for i in range(5): box(-27.3 + i * .4, Y + .3, -15.29, .3, .95, .08, '#8a5a3c', r=.02)
            box(-26.5, Y + 1.2, -15.29, 2.1, .14, .13, '#9c6a48', r=.03)
            for x in (-27.5, -25.5): lathe(x, Y, -15.29, [(.07, 0), (.07, 1.36), (.09, 1.4), (.06, 1.5), (0, 1.52)], '#8a5a3c', n=10)
        # Nightstand
        with loose('nightstand', -24.95, -14.94, .94, .9):
            box(-24.95, Y + .1, -14.95, .62, .5, .58, '#a9704a', r=.025)
            for i in range(2): box(-24.95, Y + .15 + i * .22, -14.655, .52, .18, .03, '#c08558', r=.012); ball(-24.95, Y + .24 + i * .22, -14.63, .025, '#f2c14b', sub=1)
            box(-24.98, Y + .6, -14.9, .3, .16, .14, '#2c2f3a', r=.03, seg=2)  # the game draws the digits
            lathe(-24.76, Y + .6, -15.1, [(.06, 0), (.04, .02), (.035, .2)], '#4f9c9a', n=10); lathe(-24.76, Y + .76, -15.1, [(.15, 0), (.09, .19)], '#ffe6b0', 'glow', n=14, cap=False)
        # Kitchen
        span(-23.6, -20.6, Y + .1, Y + .86, -15.38, -14.78, '#478f8c'); span(-23.55, -20.65, Y, Y + .1, -15.38, -14.85, '#2e4d4e')
        span(-23.66, -20.54, Y + .86, Y + .925, -15.38, -14.7, '#eadabc', r=.015)
        for i in range(4):
            x = -23.22 + i * .75
            if i == 2:  # oven
                box(x, Y + .12, -14.77, .68, .7, .04, '#e9ecee', r=.02); box(x, Y + .22, -14.745, .48, .32, .02, '#2a2f3a', r=.015)
                tube([(x - .25, Y + .63, -14.72), (x + .25, Y + .63, -14.72)], .016, STEEL, n=6)
                for k in range(4): lathe(x - .21 + k * .14, Y + .74, -14.74, [(.03, 0), (.025, .03), (0, .03)], '#3b4a57', n=10, rot=(math.pi / 2, 0, 0))
                for a, b in ((-.17, -.13), (.17, -.13), (-.17, .14), (.17, .14)): ring(x + a, Y + .935, -15.05 + b, .1, .012, '#2a2d36', n=14, m=5)
                continue
            box(x, Y + .13, -14.77, .68, .68, .035, '#62ada8', r=.015); box(x, Y + .2, -14.75, .52, .54, .02, '#6dbab4', r=.015)
            tube([(x + .24, Y + .52, -14.735), (x + .24, Y + .53, -14.7), (x + .24, Y + .65, -14.7), (x + .24, Y + .66, -14.735)], .011, '#f2c14b', n=5)
        box(-22.9, Y + .915, -15.04, .74, .025, .44, STEEL, r=.01); box(-22.9, Y + .925, -15.03, .62, .02, .32, '#7d8a92')
        tube([(-22.9, Y + .93, -15.28), (-22.9, Y + 1.2, -15.28), (-22.9, Y + 1.27, -15.2), (-22.9, Y + 1.25, -15.08), (-22.9, Y + 1.2, -15.06)], .018, '#dfe7ea', n=8)
        for s in (-1, 1): lathe(-22.9 + s * .12, Y + .93, -15.27, [(.02, 0), (.02, .05), (.035, .06), (0, .08)], '#dfe7ea', n=8)
        box(-21.05 + .12, Y + .925, -15.1, .3, .2, .19, '#d94f43', r=.05, seg=2); [box(-20.93, Y + 1.12, -15.13 + k * .06, .22, .012, .025, '#2a2d36') for k in (0, 1)]
        lathe(-21.88, Y + .95, -15.18, [(.1, 0), (.11, .04), (.1, .13), (.03, .17), (.03, .2), (0, .21)], '#e8b04a', n=14); tube([(-21.98, Y + 1.1, -15.18), (-21.93, Y + 1.24, -15.18), (-21.8, Y + 1.22, -15.18), (-21.78, Y + 1.1, -15.18)], .012, '#2a2d36', n=5)
        for k in range(3): lathe(-23.4 + k * .0, Y + .925 + k * .02, -15.1, [(.07, 0), (.11, .018), (0, .012)], CREAM, n=14)
        for k in range(20):  # tiles
            for r in range(3): box(-23.53 + k * .152, Y + .98 + r * .155, -15.372, .142, .145, .012, mul('#fbf0dc', rng.uniform(.9, 1.0)), r=.006)
        span(-23.55, -20.65, Y + 1.72, Y + 2.45, -15.38, -15.02, '#478f8c', r=.015)
        for i in range(4): box(-23.18 + i * .725, Y + 1.76, -15.005, .67, .65, .03, '#62ada8', r=.015); box(-22.94 + i * .725, Y + 1.8, -14.98, .03, .1, .03, '#f2c14b')
        for i, x in enumerate((-23.1, -22.4, -21.6, -21.0)): lathe(x, Y + 2.45, -15.2, [(.09, 0), (.1, .15 + .04 * (i % 2)), (.06, .2 + .04 * (i % 2)), (0, .22)], ['#d9764a', '#f2b632', '#8a5a9e', '#4a86d8'][i], n=12)
        # Fridge with a life story on it
        box(-19.95, Y + .06, -14.98, .94, 1.88, .78, '#f3ead8', r=.07, seg=3); box(-19.95, Y, -14.98, .85, .07, .7, '#4a4f55')
        box(-19.95, Y + 1.32, -14.58, .9, .02, .02, '#a89c88')
        for y, h in ((.8, .4), (1.42, .28)): tube([(-20.31, Y + y, -14.58), (-20.31, Y + y + .03, -14.52), (-20.31, Y + y + h, -14.52), (-20.31, Y + y + h + .03, -14.58)], .016, STEEL, n=6)
        for x, y, w, h, c in ((-19.8, 1.55, .17, .21, '#ffd166'), (-19.62, 1.42, .12, .15, '#f27a9a'), (-19.75, .95, .2, .26, '#ffffff'), (-20.0, 1.05, .1, .1, '#6cc4a1')): box(x, Y + y, -14.578, w, h, .008, c, rot=(0, 0, rng.uniform(-.12, .12)))
        box(-19.95, Y + 1.94, -15.0, .5, .3, .4, '#cfa06a', r=.01)
        # Rug
        with loose('rug', -25, -10.6, .98):
            box(-25, Y + .01, -10.6, 3.3, .02, 2.3, '#c95f3c', r=.008); box(-25, Y + .022, -10.6, 3.0, .012, 2.0, '#e8a23f'); box(-25, Y + .028, -10.6, 2.5, .012, 1.5, '#f6d28a')
            for i in range(5):
                box(-26 + i * .5, Y + .034, -10.6, .3, .01, .3, '#c95f3c', rot=(0, math.pi / 4, 0))
            for s in (-1, 1):
                for i in range(20): box(-25 + s * 1.7, Y + .008, -11.65 + i * .11, .13, .012, .035, '#f1e0bf')
        # Couch
        with loose('couch', -25, -8.93, .9):
            c = '#bd5360'
            box(-25, Y + .1, -9.02, 2.5, .32, .98, c, r=.06, seg=2)
            for x in (-26.05, -23.95):
                for z in (-9.4, -8.65): lathe(x, Y, z, [(.025, 0), (.04, .12), (0, .12)], '#6f4730', n=8)
            box(-25, Y + .3, -8.66, 2.45, .68, .3, c, r=.11, seg=3, rot=(.06, 0, 0))
            for x in (-26.16, -23.84): box(x, Y + .12, -9.02, .3, .56, .98, mul(c, .92), r=.11, seg=3)
            for x in (-25.52, -24.48): box(x, Y + .4, -9.13, 1.0, .19, .76, '#d8707d', r=.07, seg=3); box(x, Y + .57, -8.84, .98, .44, .2, '#d8707d', r=.08, seg=3, rot=(.12, 0, 0))
            box(-26.0 + .14, Y + .6, -9.0, .42, .38, .14, '#f2b632', r=.06, seg=2, rot=(.35, .5, .2))
            # The cat came with the place
            ball(-24.45, Y + .69, -9.18, .2, '#e39a4b', sub=3, scale=(1.35, .62, 1)); ball(-24.24, Y + .72, -9.3, .105, '#e39a4b', sub=3)
            for s in (-1, 1): lathe(-24.24 + s * .055, Y + .79, -9.3, [(.035, 0), (0, .07)], '#c97c35', n=6)
            ball(-24.24, Y + .7, -9.395, .035, '#fff4e2', sub=1, scale=(1.3, .8, .6))
            tube([(-24.68, Y + .64, -9.2), (-24.62, Y + .62, -9.38), (-24.42, Y + .61, -9.42), (-24.3, Y + .62, -9.41)], .035, '#c97c35', n=7, r_end=.025)
            for i in range(4): tube([(-24.57 + i * .08, Y + .69 + math.sin(a) * .122 * (1 - (i - 1.5) ** 2 * .03), -9.18 + math.cos(a) * .19) for a in (.5, .9, 1.3, 1.57, 1.85, 2.25, 2.65)], .009, '#b96f2c', n=5)
        # Coffee table
        with loose('table', -25, -10.8, 1, .92):
            box(-25, Y + .34, -10.75, 1.15, .06, .62, '#8a5a3c', r=.02); box(-25, Y + .12, -10.75, .95, .03, .46, '#7a4d33')
            for a in (-.48, .48):
                for b in (-.22, .22): box(-25 + a, Y, -10.75 + b, .055, .35, .055, '#7a4d33', taper=(1.3, 1.3))
            box(-25.18, Y + .4, -10.75, .46, .04, .44, '#e9d8b4', r=.01, rot=(0, .18, 0)); box(-25.18, Y + .5, -10.97, .46, .03, .44, '#e9d8b4', r=.01, rot=(-1.9, .18, 0))
            lathe(-25.18, Y + .442, -10.75, [(.18, 0), (.18, .012), (0, .012)], '#e8a23f', n=16); [ball(-25.18 + math.cos(i) * .1, Y + .455, -10.75 + math.sin(i) * .1, .022, '#c4322b', sub=1, scale=(1, .4, 1)) for i in range(6)]
            lathe(-24.66, Y + .4, -10.65, [(.04, 0), (.05, .1), (.042, .1), (.035, .03), (0, .03)], '#ffffff', n=12, cap=False); box(-24.7, Y + .4, -10.92, .2, .03, .15, '#4a86d8', r=.008, rot=(0, -.3, 0))
            for i, cc in enumerate(('#d94f43', '#f2b632', '#4f9c9a')): box(-25.2, Y + .15 + i * .035, -10.75, .32, .033, .24, cc, rot=(0, i * .2, 0))
        # Boxes nobody will ever unpack
        with loose('boxes', -27.15, -11.36, .75, .75):
            box(-27.15, Y, -11.35, .78, .6, .72, '#cfa06a', r=.012); box(-27.15, Y + .6, -11.35, .13, .006, .73, '#efdcb4'); box(-27.18, Y + .605, -11.38, .56, .42, .52, '#d8ad78', r=.012, rot=(0, .25, 0))
            box(-26.755, Y + .2, -11.3, .006, .14, .3, '#c4483c')
            for s in (-1, 1): box(-27.18 + s * .26, Y + 1.03, -11.38, .2, .01, .5, '#c79a63', rot=(0, .25, s * .9))
            lathe(-27.15, Y + .98, -11.4, [(.07, 0), (.1, .2), (0, .2)], '#4f9c9a', n=10); [ball(-27.15 + rng.uniform(-.1, .1), Y + 1.3 + i * .04, -11.4 + rng.uniform(-.1, .1), .1, grad('#3f7f3b', '#82c257', 1.2, 1.7), sub=1, flat=True, noise=.2) for i in range(7)]
        # Floor lamp
        with loose('lamp', -27.3, -9):
            lathe(-27.3, Y, -9, [(.18, 0), (.18, .03), (.03, .05), (.018, .1), (.018, 1.5)], '#3b4a57', n=16); lathe(-27.3, Y + 1.42, -9, [(.27, 0), (.16, .36)], '#ffe6b0', 'glow', n=18, cap=False)
        # Curtains with real folds
        for x0, sgn in ((-26.75, 1), (-23.25, -1)):
            bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=18, y_segments=4, size=1)
            for v in bm.verts:
                u = (v.co.x + 1) / 2; t = (v.co.y + 1) / 2
                v.co = Vector((sgn * u * (.62 - .16 * math.sin(t * math.pi)), t * 2.12, math.sin(u * 22) * .045))
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.02); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.transform(Matrix.Translation((x0, Y + .5, -8.36))); emit(bm, '#3f8f8d', cut=.6)
        tube([(-26.95, Y + 2.62, -8.36), (-23.05, Y + 2.62, -8.36)], .02, '#7a5138', n=7)
        for x in (-26.95, -23.05): ball(x, Y + 2.62, -8.36, .045, '#e8b04a', sub=1)
        # Radiator under the window is hidden by the couch, so: shelf, books, records
        for y in (1.35,):
            box(-27.6, Y + y + .55, -13.1, .24, .04, 1.5, '#8a5a3c', r=.01)
            z = -13.78
            while z < -12.65:
                w = rng.uniform(.035, .075); h = rng.uniform(.2, .3)
                box(-27.6, Y + y + .59, z, .17, h, w, rng.choice(['#d94f43', '#f2b632', '#4a86d8', '#4f9c9a', '#8a5a9e', '#fff4e2', '#2a2d36'])); z += w + .006
            lathe(-27.6, Y + y + .59, -12.5, [(.06, 0), (.08, .13), (0, .13)], '#d9764a', n=10); ball(-27.6, Y + y + .8, -12.5, .1, '#5fa84f', sub=1, noise=.2, flat=True)
        # String lights along the back wall
        pts = []
        for i in range(25):
            t = i / 24; pts.append((-27.6 + t * 3.6, Y + 2.72 - abs(math.sin(t * math.pi * 3)) * .22, -15.33))
        tube(pts, .007, '#2f4858', n=3, cut=9)
        for i in range(1, 24, 2): ball(pts[i][0], pts[i][1] - .04, pts[i][2] + .01, .03, ['#ffd166', '#ff8fa0', '#8fe0d0', '#ffb36b'][i // 2 % 4], 'glow', sub=1)
        # Coat hooks, switch, clock
        box(-19.2, Y + 1.72, -8.235, .8, .1, .04, '#8a5a3c', r=.01)
        for i in range(3): tube([(-19.5 + i * .3, Y + 1.76, -8.26), (-19.5 + i * .3, Y + 1.74, -8.33), (-19.5 + i * .3, Y + 1.8, -8.35)], .012, '#e8b04a', n=5)
        ball(-19.5, Y + 1.32, -8.33, .24, '#35607a', sub=2, scale=(.8, 1.9, .38), noise=.04); box(-19.2, Y + 1.35, -8.31, .22, .4, .07, '#f2b632', r=.03, seg=2)
        box(-21.55, Y + 1.15, -8.215, .08, .13, .02, '#ffffff', r=.006)
        lathe(-18.14, Y + 2.35, -9.6, [(.19, 0), (.19, .03), (.165, .045), (.16, .03), (0, .03)], '#fff8ea', n=20, rot=(0, 0, math.pi / 2))  # the game adds the hands
        # Workbench. The packing station on top is drawn by the game.
        with loose('bench', -18.68, -12.4, 1, .92):
            for i in range(4): box(-19.075 + i * .27, Y + .8, -12.4, .26, .09, 3.25, '#b97b4b', r=.012, jit=.06)
            for z in (-13.88, -10.92):
                for x in (-19.08, -18.27): box(x, Y, z, .11, .8, .11, '#8a5a3c', r=.015)
            for x in (-19.08, -18.27): box(x, Y + .68, -12.4, .05, .11, 2.9, '#8a5a3c')
            box(-18.68, Y + .22, -12.4, .88, .04, 3.0, '#9c6840')
            box(-18.65, Y + .26, -13.3, .6, .36, .7, '#cfa06a', r=.012); box(-18.65, Y + .26, -12.4, .55, .3, .5, '#d94f43', r=.03); lathe(-18.65, Y + .26, -11.6, [(.16, 0), (.18, .3), (.19, .31), (0, .3)], '#4a86d8', n=14)
            box(-18.6, Y + .56, -12.4, .1, .05, .3, '#2a2d36', r=.02)
        span(-18.17, -18.12, Y + 1.15, Y + 2.3, -14.0, -10.8, '#83a26f', r=.01)
        for i in range(15):
            for j in range(5): box(-18.176, Y + 1.27 + j * .22, -13.85 + i * .207, .006, .022, .022, '#5d7a4d')
        for a, b, c in ((-14.05, -10.75, 1.12), (-14.05, -10.75, 2.29)): span(-18.2, -18.11, Y + c, Y + c + .04, a, b, '#8a5a3c')
        with at(-18.21, Y + 1.5, -13.6): box(0, 0, 0, .03, .3, .05, '#d94f43', r=.012); box(0, .3, 0, .04, .1, .22, STEEL, r=.012)
        with at(-18.21, Y + 1.5, -13.2): box(0, 0, 0, .03, .2, .045, '#4a86d8', r=.012); box(0, .2, 0, .015, .22, .02, STEEL)
        with at(-18.21, Y + 1.55, -12.85): box(0, 0, 0, .02, .34, .05, STEEL, r=.008); ring(0, .37, 0, .045, .014, STEEL, n=10, m=5, rot=(0, 0, math.pi / 2))
        with at(-18.22, Y + 1.85, -11.35): ring(0, 0, 0, .15, .02, '#f2b632', n=16, m=5, rot=(0, 0, math.pi / 2)); ring(.01, .01, .01, .13, .02, '#f2b632', n=16, m=5, rot=(0, 0, math.pi / 2))
        box(-18.2, Y + 1.35, -11.1, .012, .26, .2, CREAM, rot=(.06, 0, 0)); box(-18.2, Y + 1.4, -11.4, .012, .18, .16, '#ffd166', rot=(-.08, 0, 0))
        # Under-shelf work lamp
        box(-18.35, Y + 2.36, -12.4, .22, .05, 1.6, '#3b4a57', r=.015); box(-18.35, Y + 2.35, -12.4, .14, .012, 1.4, '#fff1cf', 'glow')
        # Ceiling light base, pipes
        lathe(-22.8, Y + H - .16, -11.6, [(0, 0), (.2, .03), (.24, .1), (.12, .16)], '#fff1cf', 'glow', n=18)
        tube([(-27.6, Y + 2.86, -15.2), (-27.6, Y + 2.86, -8.4)], .05, '#b9835a', n=8); [ring(-27.6, Y + 2.86, z, .06, .015, '#8a5a3c', n=10, m=4, rot=(math.pi / 2, 0, 0)) for z in (-14, -11.5, -9)]


def store():
    rng.seed(21)
    TOP = 3.9
    W, IN = '#3a8683', '#f3e8cf'
    with obj('Mostly Open shell', 'shop', cut=.8):
        for a in ((-8, -7.88, -18, -8), (5.88, 6, -18, -8), (-8, 6, -18, -17.88)): span(a[0], a[1], Y, TOP, a[2], a[3], W)
        for a in ((-7.88, -7.8, -17.88, -8.1), (5.8, 5.88, -17.88, -8.1), (-7.88, 5.88, -17.88, -17.8)): span(a[0], a[1], Y, TOP, a[2], a[3], IN)
        def front(x0, x1, y0, y1, e=.002): span(x0 - e, x1 + e, Y + y0 - e, Y + y1 + e, -8.101, -7.96, W); span(x0 - e, x1 + e, Y + y0 - e, Y + y1 + e, -8.2, -8.099, IN)  # a hair of overlap, or daylight shows through the joins
        for a in ((-8, -7.4), (-2.4, -1.9), (-.1, .4), (5.4, 6)): front(*a, 0, 3.75)
        front(-7.4, -2.4, 0, .7); front(.4, 5.4, 0, .7); front(-7.4, 5.4, 2.7, 3.75)
        for x0, x1 in ((-7.4, -2.4), (.4, 5.4)):  # panelled bulkhead and mullions
            for i in range(4): box(x0 + (x1 - x0) * (i + .5) / 4, Y + .12, -7.95, (x1 - x0) / 4 - .18, .44, .04, mul(W, 1.12), r=.015)
            for i in range(4): box(x0 + (x1 - x0) / 3 * i, Y + .7, -8.03, .08, 2, .16, TRIM, r=.015)
            span(x0 - .05, x1 + .05, Y + .64, Y + .76, -8.24, -7.82, TRIM, r=.02); span(x0, x1, Y + 2.2, Y + 2.25, -8.07, -7.99, TRIM)
        for x in (-7.7, -2.15, .15, 5.7): box(x, Y, -7.93, .36, 3.3, .07, mul(W, 1.1), r=.02); box(x, Y, -7.91, .44, .3, .11, mul(W, .85), r=.02)
        for x in (-1.9, -.1): box(x, Y, -8.03, .13, 2.78, .26, TRIM, r=.02)
        box(-1, Y + 2.68, -8.03, 1.95, .14, .28, TRIM, r=.02); box(-1, Y - .0, -7.95, 1.75, .03, .3, STEEL)
        span(-8, 6, TOP, TOP + .25, -18, -8, IN); span(-8.12, 6.12, TOP + .1, TOP + 1.25, -18.12, -7.88, W)
        for z in (-7.86,):
            for y in (.12, 1.08): span(-8.0, 6.0, TOP + y, TOP + y + .08, z - .02, z + .05, '#f2b632', r=.01)
        k = 26
        for i in range(k): box(-7.75 + i * 13.5 / (k - 1), TOP + 1.16, -7.78, .16, .2, .2, TRIM, r=.02)
        span(-8.35, 6.35, TOP + 1.33, TOP + 1.45, -18.35, -7.6, TRIM, r=.03)
        span(-8.15, 6.15, TOP + 1.2, TOP + 1.33, -18.15, -7.85, TRIM)
        # Awning: striped canvas with scallops
        n = 28
        for i in range(n):
            x = -7.75 + i * .5; c = '#fff4e2' if i % 2 else '#ea7434'
            box(x, 3.02, -7.33, .5, .035, 1.36, c, rot=(.34, 0, 0), cut=.7)
            extrude([(-.25, 0), (-.25, -.12), (-.13, -.2), (0, -.22), (.13, -.2), (.25, -.12), (.25, 0)], .02, c, x=x, y=2.81, z=-6.69)
        for x in (-7.9, -4.3, -.9, 2.5, 5.9): tube([(x, 2.45, -7.92), (x, 2.82, -6.72)], .018, IRON, n=5)
        # Roof
        box(3, TOP + 1.45, -14, 1.7, .95, 1.4, '#b7bcc0', r=.05); lathe(3, TOP + 2.4, -14, [(.5, 0), (.52, .08), (.42, .1), (0, .04)], '#8b949b', n=16)
        tube([(3.9, TOP + 1.8, -14), (5, TOP + 1.8, -14), (5, TOP + 1.4, -14)], .13, '#a9afb5', n=8)
        for x in (-5, -3.5): cyl(x, TOP + 1.4, -13, .16, .16, .7, '#9ba2a8', n=10); lathe(x, TOP + 2.1, -13, [(.3, 0), (.24, .14), (0, .22)], '#8b949b', n=10)
        for k in range(60):
            y = Y + .4 + rng.randrange(28) * .115
            box(-8.01, y, rng.uniform(-17.7, -8.6), .02, .085, .23, mul(W, rng.choice([.85, 1.15])))
        # Alley side: gas meter, conduit, lamp
        tube([(-8.08, Y, -16.6), (-8.08, 3.2, -16.6), (-8.08, 3.2, -15.4)], .035, '#8b949b', n=6); box(-8.14, Y + 1.1, -16.6, .2, .4, .32, '#8b949b', r=.03)
        lathe(-8.2, 3.35, -10.2, [(.2, 0), (.09, .16), (.05, .2), (0, .2)], IRON, n=12); lathe(-8.2, 3.3, -10.2, [(0, 0), (.09, .06), (0, .07)], '#fff2d2', 'lamp', n=10); tube([(-8.02, 3.5, -10.2), (-8.2, 3.56, -10.2)], .02, IRON, n=5)

    with obj('Shop floor', 'shop', cast=False, cut=.7):
        span(-8, 6, .02, Y - .012, -18, -7.9, '#b9ad94')
        for i in range(14):
            for j in range(10):
                c = '#efe6d0' if (i + j) % 2 else '#cfc3a8'
                span(-8 + i + .006, -7 + i - .006, Y - .03, Y + .012, -18 + j + .006, -17 + j - .006, mul(c, rng.uniform(.95, 1.02)))
        box(-1, Y + .012, -8.9, 1.6, .02, .9, '#4a4f55', r=.006)

    cols = ['#e2574c', '#f2b632', '#4a86d8', '#6cc4a1', '#f27a9a', '#8a5a9e', '#f07f3c', '#fff4e2']

    def goods(kind, c):
        if kind == 0: box(0, 0, 0, .17, .26, .1, c, r=.008); box(0, .08, .052, .13, .09, .004, CREAM)
        elif kind == 1: lathe(0, 0, 0, [(.065, 0), (.065, .15), (.06, .16)], c, n=10); lathe(0, .04, 0, [(.067, 0), (.067, .07)], CREAM, n=10, cap=False)
        elif kind == 2: lathe(0, 0, 0, [(.055, 0), (.058, .15), (.022, .22), (.022, .27), (0, .27)], c, n=9)
        elif kind == 3: ball(0, .12, 0, .12, c, sub=2, scale=(.85, 1.05, .45)); box(0, .1, .05, .1, .06, .012, CREAM)
        else: box(0, 0, 0, .2, .12, .14, c, r=.01); box(0, .125, 0, .2, .12, .14, mul(c, .9), r=.01, rot=(0, .15, 0))

    with obj('Shop shelves', 'shop'):
        for x in (-5.9, -3.4):
            box(x, Y, -12.9, .06, 1.62, 4.6, '#c9bfa8', r=.01); box(x, Y, -12.9, .9, .1, 4.65, '#8a8272', r=.015)
            for z in (-15.2, -10.6): box(x, Y, z, .92, 1.66, .05, '#d8cfb9', r=.015)
            box(x, Y + 1.62, -12.9, .5, .3, 4.0, mul(W, 1.1), r=.02)
            for y in (.1, .6, 1.1):
                box(x, Y + y, -12.9, .92, .045, 4.55, CREAM, r=.01)
                for s in (-1, 1):
                    box(x + s * .465, Y + y - .01, -12.9, .012, .065, 4.5, '#f2b632')
                    z = -15.0
                    while z < -10.85:
                        kind, c, run = rng.randrange(5), rng.choice(cols), rng.randrange(3, 6)
                        for _ in range(run):
                            if z > -10.85: break
                            if rng.random() > .07:
                                with at(x + s * .3, Y + y + .045, z, s * math.pi / 2 + rng.uniform(-.1, .1)): goods(kind, c)
                            z += [.2, .15, .13, .22, .24][kind]
                        z += .03
    with obj('Shop fridges', 'shop'):
        for i in range(4):
            x = -6.6 + i * 1.75
            box(x, Y, -17.45, 1.72, 2.4, .7, '#35607a', r=.03); box(x, Y + .2, -17.09, 1.5, 1.92, .03, '#e4f5f6', 'glow')
            box(x, Y + 2.14, -17.08, 1.6, .2, .04, ['#d94f43', '#f2b632', '#6cc4a1', '#8a5a9e'][i], r=.01)
            for r in range(4):
                box(x, Y + .26 + r * .46, -17.0, 1.48, .02, .16, '#c9d2d6')
                for c in range(9):
                    if rng.random() < .06: continue
                    with at(x - .64 + c * .16, Y + .28 + r * .46, -16.99): goods(2 if r % 2 else 1, cols[(r * 3 + c // 3 + i) % 7])
            for s in (-1, 1): box(x + s * .78, Y + .17, -16.92, .06, 1.98, .05, STEEL, r=.012)
            for y in (.17, 2.1): box(x, Y + y, -16.92, 1.6, .06, .05, STEEL, r=.012)
            tube([(x + .7, Y + .9, -16.9), (x + .7, Y + .93, -16.84), (x + .7, Y + 1.5, -16.84), (x + .7, Y + 1.53, -16.9)], .016, '#fff', n=6)
    with obj('Shop counter', 'shop'):
        box(2.6, Y, -12.55, .8, .95, 3.9, '#a06238', r=.02); box(2.6, Y + .95, -12.55, 1.0, .07, 4.1, CREAM, r=.03, seg=2); box(2.2, Y, -12.55, .06, .12, 3.9, '#5c3a24')
        for i in range(7): box(2.19, Y + .18, -14.22 + i * .56, .03, .66, .46, '#b87647', r=.015); box(2.17, Y + .26, -14.22 + i * .56, .02, .5, .3, '#c68656', r=.012)
        box(2.65, Y + 1.02, -13.6, .48, .12, .46, '#3b4a57', r=.02); box(2.62, Y + 1.14, -13.6, .4, .14, .42, '#4b5d6c', r=.03, taper=(.8, 1)); box(2.72, Y + 1.27, -13.6, .06, .26, .36, '#2a2d36', r=.02, rot=(0, 0, -.18)); box(2.755, Y + 1.3, -13.6, .02, .18, .28, '#59e08c', 'glow', rot=(0, 0, -.18))
        for i in range(3):
            for j in range(4): box(2.72 + i * .055, Y + 1.27, -13.74 + j * .07, .035, .02, .045, CREAM)
        box(2.45, Y + 1.02, -11.5, .28, .12, .7, '#8a5a3c', r=.012)
        for i in range(6): box(2.42 + (i % 2) * .1, Y + 1.08, -11.75 + (i // 2) * .24, .02, .26, .18, ['#a5d64f', '#b48ae0', '#5f8fe6'][i // 2], rot=(0, 0, .15), r=.006)
        lathe(2.72, Y + 1.02, -10.9, [(.1, 0), (.14, .2), (.155, .2), (.155, .25), (.125, .25), (0, .22)], '#d9764a', n=14)
        for i in range(6): ball(2.72 + rng.uniform(-.08, .08), Y + 1.32 + i * .035, -10.9 + rng.uniform(-.08, .08), .09, grad('#3f7f3b', '#86c95a', 1.4, 1.75), sub=1, flat=True, noise=.2)
        lathe(2.4, Y + 1.02, -12.6, [(.07, 0), (.08, .16), (.06, .18), (.06, .2), (0, .2)], '#cfe6ee', n=12); [ball(2.4 + rng.uniform(-.04, .04), Y + 1.06 + i * .02, -12.6 + rng.uniform(-.04, .04), .022, cols[i % 7], sub=1) for i in range(6)]
        box(5.58, Y, -12.7, .44, 2.25, 5.4, '#b98a5e', r=.02)
        for y in (.12, .7, 1.28, 1.86):
            box(5.36, Y + y, -12.7, .06, .5, 5.2, '#8f6642')
            z = -15.1
            while z < -10.3:
                k, c = rng.randrange(5), rng.choice(cols)
                for _ in range(rng.randrange(2, 5)):
                    if z > -10.3: break
                    with at(5.28, Y + y, z, -math.pi / 2): goods(k, c)
                    z += .24
                z += .06
        for z in (-15.4, -10.0): box(5.4, Y, z, .1, 2.3, .06, '#8f6642')
        # Ceiling: light panels, duct
        for x in (-4.5, 0, 4):
            for z in (-15.3, -10.8): box(x, TOP - .07, z, 1.7, .07, .62, '#dfe3e5', r=.015); box(x, TOP - .08, z, 1.55, .02, .48, '#fffaf0', 'glow')
        tube([(-7.6, TOP - .3, -16.4), (5.6, TOP - .3, -16.4)], .22, '#b7bcc0', n=12); [ring(x, TOP - .3, -16.4, .225, .02, '#8b949b', n=14, m=4, rot=(0, 0, math.pi / 2)) for x in (-6, -3, 0, 3)]
