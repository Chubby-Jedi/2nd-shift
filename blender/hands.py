"""Your hands, and the tools that go in them.

Every hand is a right hand, made around the point where it holds things (the origin), with the arm running back
toward the camera (+z). The game mirrors it for the left. Tools put their handle on that same point.
"""
import math
from kit import *

SKIN, NAIL, SLEEVE, CUFF = '#c08860', '#dba987', '#35607a', '#294b61'
CAN = (('#8fa9b5', 1), ('#4a86d8', 1.18), ('#e2574c', 1.24))
PARTS = ['grip', 'palm', 'can0', 'can1', 'can2', 'bladea', 'bladeb']


def finger(points, r, tip=.82):
    """A finger along its joints, rounded at both ends."""
    tube(points, r, SKIN, n=8, r_end=r * tip)
    ball(*points[0], r * 1.02, SKIN, sub=2)
    for i, p in enumerate(points[1:-1]): ball(*p, r * (1 - (1 - tip) * (i + 1) / (len(points) - 1)) * 1.03, SKIN, sub=2)
    ball(*points[-1], r * tip, SKIN, sub=2)


def arm(wrist, elbow):
    """Wrist, cuff and sleeve, running off the bottom of the screen."""
    w, e = Vector(wrist), Vector(elbow)
    p = lambda t: tuple(w.lerp(e, t))
    tube([p(-.05), p(.12), p(.3)], .0255, SKIN, n=12, r_end=.031)
    tube([p(.20), p(.205), p(.29), p(.295)], .0395, CUFF, n=14)
    tube([p(.27), p(.45), p(.7), p(1)], .043, SLEEVE, n=14, r_end=.062)
    tube([p(.98), p(1.8), p(2.7)], .0615, SLEEVE, n=14, r_end=.085)  # up close the camera sees past the elbow


def grip():
    """A fist round an upright handle."""
    # Palm and the back of the hand, to the right of the handle
    box(.031, -.047, .017, .027, .094, .072, SKIN, r=.0125, seg=3)
    ball(.030, -.002, .046, .030, SKIN, sub=3, scale=(.62, 1.25, .9))
    for i in range(4):
        y = .034 - i * .0225
        r = (.0112, .0118, .0114, .0100)[i]
        out = (0, .003, .002, -.003)[i]
        finger([(.033, y, -.014), (.022, y, -.034 - out), (-.004, y - .001, -.037 - out), (-.024, y - .002, -.020), (-.021, y - .002, -.003)], r)
    # Thumb over the top of the fingers
    finger([(.022, .030, .044), (.004, .042, .030), (-.017, .040, .010), (-.027, .034, -.012)], .0132, .86)
    ball(-.0335, .034, -.014, .0085, NAIL, sub=2, scale=(.5, .8, 1.1))
    ball(.020, .018, .046, .021, SKIN, sub=2)
    arm((.034, -.012, .066), (.085, -.150, .40))


def palm():
    """An open hand held out flat, for carrying something on top."""
    box(.004, -.034, .020, .086, .027, .088, SKIN, r=.0125, seg=3)
    ball(.004, -.021, .060, .034, SKIN, sub=3, scale=(1.05, .55, .9))
    for i in range(4):
        x = -.034 + i * .0245
        r = (.0112, .0118, .0114, .0100)[i]
        L = (.92, 1.05, 1, .8)[i]
        finger([(x, -.020, -.018), (x * 1.06, -.019, -.018 - .034 * L), (x * 1.10, -.011, -.018 - .060 * L), (x * 1.10, .003, -.018 - .078 * L)], r)
    finger([(-.030, -.020, .046), (-.055, -.012, .026), (-.068, .004, .004), (-.066, .018, -.012)], .0132, .86)
    arm((.006, -.024, .078), (.075, -.150, .42))


def can(level):
    """Watering can. The handle on the back is what the fist goes round; the spout points away from you."""
    c, s = CAN[level]
    z, y = -.150 * s, -.105 * s  # the body, seen from the handle
    lathe(0, y, z, [(.0, 0), (.088 * s, 0), (.094 * s, .008), (.090 * s, .02), (.078 * s, .150 * s), (.083 * s, .158 * s), (.083 * s, .168 * s), (.072 * s, .168 * s), (.070 * s, .120 * s), (0, .120 * s)], c, n=22)
    lathe(0, y + .118 * s, z, [(.0705 * s, 0), (.0705 * s, .004), (0, .004)], '#5fb2e8', n=22)  # water inside
    for h in (.030, .128): lathe(0, y + h * s, z, [(.091 * s - h * .09, 0), (.095 * s - h * .09, .004), (.091 * s - h * .09, .009)], mul(c, .82), n=22, cap=False)
    # Half of the top is covered, so it reads as a can and not a bucket
    extrude([(math.cos(a) * .081 * s, math.sin(a) * .081 * s) for a in [math.pi * k / 10 for k in range(11)]], .006, mul(c, 1.08), x=0, y=y + .167 * s, z=z, rot=(-math.pi / 2, 0, 0))
    # Handle: a loop from the rim down to the belly, straight where it's held
    tube([(0, y + .150 * s, z + .070 * s), (0, .058, -.030), (0, .052, -.008), (0, .036, 0), (0, -.045, 0), (0, -.062, -.010), (0, y + .030 * s, z + .086 * s)], .0085, '#e9eef0', n=9)
    # Spout and rose
    a, b = Vector((0, y + .035 * s, z - .078 * s)), Vector((0, y + .205 * s, z - .222 * s))
    tube([tuple(a), tuple(a.lerp(b, .5)), tuple(b)], .022 * s, c, n=12, r_end=.0125 * s)
    tube([(0, y + .125 * s, z - .076 * s), (0, y + .135 * s, z - .160 * s)], .006, '#e9eef0', n=6)
    d = (b - a).normalized()
    big = (.024, .032, .050)[level]
    ang = math.atan2(d.y, -d.z)
    lathe(0, b.y + d.y * .012, b.z + d.z * .012, [(.013 * s, -.012), (big, .016), (big, .022), (0, .024)], '#f2c14b', n=18, rot=(-(math.pi / 2 - ang), 0, 0))


def blade(side):
    """Half a pair of scissors, turning about the screw at the origin. The fingers sit in the loops, toward +z."""
    s = side
    red = '#e2574c' if s > 0 else '#c9483e'
    extrude([(-.004, 0), (.006 * s + .001, .010), (.0085 * s, .050), (0, .128), (-.0085 * s, .045), (-.007 * s, 0)], .0045, '#dfe7ea', x=s * .0024, y=0, z=0, rot=(0, -math.pi / 2, math.pi / 2))
    tube([(s * .0024, 0, .004), (s * .0024, -s * .010, .028), (s * .0024, -s * .020, .046)], .0065, red, n=8)
    ring(s * .0024, -s * .034, .066, .0205, .0062, red, n=18, m=8, rot=(0, 0, math.pi / 2))
    if s > 0: lathe(.004, 0, 0, [(.0085, 0), (.0085, .003), (0, .005)], '#f2c14b', n=12, rot=(0, 0, -math.pi / 2))


def parts():
    if LITE: return
    makers = {'grip': grip, 'palm': palm, 'can0': lambda: can(0), 'can1': lambda: can(1), 'can2': lambda: can(2), 'bladea': lambda: blade(1), 'bladeb': lambda: blade(-1)}
    for name in PARTS:
        with obj(f'part_{name}', f'part_{name}', cast=False, cut=9): makers[name]()
