"""The neighbours: modelled, unwrapped, baked, rigged and animated.
  python blender/people.py [dez pilar vern officer] [--shots]  ->  src/assets/<name>.glb

Built in game axes (y up, facing +z) with the feet at the origin, then turned into Blender's z-up space.
"""
import math, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from kit import rgb, mul, mix

R = random.Random(3)
WHO = next((a for a in sys.argv[1:] if not a.startswith('-')), 'dez')
DEZ, PILAR, VERN, YOU = WHO == 'dez', WHO == 'pilar', WHO == 'vern', WHO == 'you'  # you: only ever a portrait, for the character page
OFFICER = WHO == 'officer'  # walks the Night Watch
SKIN = dict(officer='#a8714c', dez='#8f573a', pilar='#c98a5e', vern='#e6b08c', you='#c08860')[WHO]
CREAM = '#fbf0de'
TEX = 512 if OFFICER else 1024
PARTS = []   # (bmesh, material key, weight function)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))


def part(bm, mat, weights, subdiv=0):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    PARTS.append((bm, mat, weights if callable(weights) else (lambda p, b=weights: {b: 1.0}), subdiv))


def loft(rings, n=20, square=2.0, caps=(True, True)):
    """rings: (x, y, z, half width, half depth[, tilt toward +z])."""
    bm = bmesh.new(); rows = []
    for r in rings:
        x, y, z, a, b = r[:5]; tilt = r[5] if len(r) > 5 else 0
        row = []
        for i in range(n):
            t = i / n * math.tau; c, s = math.cos(t), math.sin(t)
            px = math.copysign(abs(c) ** (2 / square), c) * a; pz = math.copysign(abs(s) ** (2 / square), s) * b
            row.append(bm.verts.new((x + px, y + pz * tilt, z + pz)))
        rows.append(row)
    for p, q in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((p[i], q[i], q[(i + 1) % n], p[(i + 1) % n]))
    for on, row in zip(caps, (rows[0], rows[-1])):
        if on:
            c = bm.verts.new(sum((v.co for v in row), Vector()) / n)
            for i in range(n): bm.faces.new((c, row[i], row[(i + 1) % n]))
    return bm


def limb(points, n=14, caps=(True, True)):
    """A tube through (x, y, z, radius), rings square to the path."""
    bm = bmesh.new(); rows = []
    P = [Vector(p[:3]) for p in points]
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))).normalized(); w = d.cross(u)
        rows.append([bm.verts.new(p + (u * math.cos(k / n * math.tau) + w * math.sin(k / n * math.tau)) * points[i][3]) for k in range(n)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    for on, row, p in ((caps[0], rows[0], P[0]), (caps[1], rows[-1], P[-1])):
        if on:
            c = bm.verts.new(p)
            for i in range(n): bm.faces.new((c, row[i], row[(i + 1) % n]))
    return bm


def blob(x, y, z, a, b, c, u=16, v=10, shape=None, rot=None):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    for p in bm.verts:
        q = Vector((p.co.x * a, p.co.z * b, p.co.y * c))
        if shape: q = shape(q)
        p.co = q
    if rot: bm.transform(Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X'))
    bm.transform(Matrix.Translation((x, y, z)))
    return bm


# ---- Joints (game axes) ----
J = dict(hips=(0, .90, 0), spine=(0, 1.02, 0), chest=(0, 1.18, 0), neck=(0, 1.43, -.005), head=(0, 1.485, 0))
for s, k in ((1, 'L'), (-1, 'R')):
    J.update({f'upperarm{k}': (s * .20, 1.37, 0), f'forearm{k}': (s * .275, 1.12, -.005), f'hand{k}': (s * .315, .885, .015),
              f'thigh{k}': (s * .095, .88, 0), f'shin{k}': (s * .105, .50, .005), f'foot{k}': (s * .11, .10, -.01)})
PARENT = dict(spine='hips', chest='spine', neck='chest', head='neck')
# The face: one bone through both eyes shuts the top lids, one lifts the brows, one opens the mouth. build() moves them to where the features ended up.
J.update(lids=(0, 1.652, .12), brows=(0, 1.714, .14), mouth=(0, 1.553, .15)); PARENT.update(lids='head', brows='head', mouth='head')
for k in 'LR': PARENT.update({f'upperarm{k}': 'chest', f'forearm{k}': f'upperarm{k}', f'hand{k}': f'forearm{k}', f'thigh{k}': 'hips', f'shin{k}': f'thigh{k}', f'foot{k}': f'shin{k}'})


def chain(names, ys, soft=.05):
    """Blend down a list of bones that change over at the given heights."""
    def f(p):
        w = {names[0]: 1.0}
        for i, y in enumerate(ys):
            t = 1 - smooth(y - soft, y + soft, p.y)
            for k in w: w[k] *= 1 - t
            w[names[i + 1]] = t
        return w
    return f


def figure(y):
    """Width, depth and forward shift of the torso at a height, per person."""
    g = lambda at, r: math.exp(-((y - at) / r) ** 2)
    if PILAR: return 1.02 - .15 * g(1.10, .11) - .09 * smooth(1.2, 1.36, y) + .05 * g(.86, .07), 1 - .10 * g(1.10, .10) + .06 * g(1.24, .06), .008 * g(1.24, .06)
    if VERN: return 1.05 + .10 * g(1.0, .13), 1.04 + .30 * g(1.0, .14), .030 * g(1.0, .14)
    return 1, 1, 0


def shaped(rings):
    out = []
    for x, y, z, a, b in rings:
        w, d, f = figure(y); out.append((x, y, z + f, a * w, b * d))
    return out


def torso_w(p):
    w = {}
    a = smooth(.92, 1.06, p.y); b = smooth(1.08, 1.24, p.y)
    w['hips'] = 1 - a; w['spine'] = a * (1 - b); w['chest'] = a * b
    for s, k in ((1, 'L'), (-1, 'R')):
        t = smooth(.155, .245, p.x * s) * smooth(1.2, 1.3, p.y) * .8
        for q in ('hips', 'spine', 'chest'): w[q] *= 1 - t
        w[f'upperarm{k}'] = t
    return w


def build():
    # Jersey over a tee: boxy, slightly long, with a rolled hem
    body = [(0, .845, 0, .176, .128), (0, .84, 0, .19, .14), (0, .855, 0, .193, .143), (0, .90, .002, .186, .137), (0, .97, .004, .178, .130), (0, 1.05, .004, .180, .128),
            (0, 1.14, .004, .190, .131), (0, 1.23, .002, .200, .132), (0, 1.31, -.004, .201, .124), (0, 1.365, -.008, .182, .108), (0, 1.40, -.010, .140, .092), (0, 1.425, -.010, .098, .080), (0, 1.432, -.010, .086, .073)]
    body = shaped(body)
    part(loft(body, 28, 2.35, (False, False)), 'jersey', torso_w, 1)
    part(loft([(0, 1.418, -.010, .094, .080), (0, 1.440, -.010, .093, .079), (0, 1.440, -.010, .080, .068), (0, 1.40, -.010, .078, .066)], 24, 2.1, (False, False)), 'cream', 'chest')
    part(loft([(0, 1.36, -.012, .070, .064), (0, 1.43, -.008, .056, .055), (0, 1.50, 0, .056, .056), (0, 1.55, .004, .062, .062)], 16, 2, (False, False)), 'skin', chain(['head', 'neck'], [1.52], .04))
    # Shorts
    part(loft([(0, .905, 0, .176, .128), (0, .86, 0, .184, .137), (0, .80, 0, .183, .140), (0, .755, 0, .166, .128), (0, .735, 0, .12, .09)][0:5], 28, 2.3), 'shorts', 'hips', 1)
    for s, k in ((1, 'L'), (-1, 'R')):
        X = lambda v: s * v
        leg = lambda soft=.06: chain([f'thigh{k}', f'shin{k}', f'foot{k}'], [.50, .10], soft)
        if DEZ:
            part(loft([(X(.088), .84, 0, .088, .118), (X(.094), .76, .002, .094, .120), (X(.10), .66, .004, .098, .114), (X(.105), .56, .006, .104, .114), (X(.108), .475, .008, .110, .118), (X(.108), .462, .008, .107, .115), (X(.108), .475, .008, .098, .106), (X(.106), .56, .006, .09, .1)], 18, 2.2, (False, False)), 'shorts', chain([f'thigh{k}', f'shin{k}'], [.47], .05), 1)
            part(limb([(X(.105), .60, .006, .066), (X(.106), .53, .012, .062), (X(.106), .49, .014, .061), (X(.107), .43, .002, .058), (X(.108), .35, -.012, .062), (X(.109), .27, -.010, .053), (X(.11), .2, -.008, .044)], 16, (False, False)), 'skin', leg())
            part(limb([(X(.109), .262, -.010, .058), (X(.109), .25, -.010, .060), (X(.11), .18, -.008, .050), (X(.11), .10, -.006, .050)], 14, (True, False)), 'cream', leg(), 0)
            for y in (.225, .238): part(limb([(X(.109), y - .004, -.010, .0605), (X(.109), y + .004, -.010, .0610)], 14, (False, False)), 'stripe', f'shin{k}')
        else:
            t = 1.0 if VERN else .92
            rows = [(.086, .85, 0, .090, .118), (.092, .78, .002, .092, .116), (.098, .70, .004, .088, .102), (.102, .62, .005, .083, .094), (.104, .56, .006, .078, .088), (.105, .52, .008, .076, .086), (.106, .48, .008, .074, .084),
                    (.106, .44, .006, .072, .080), (.107, .36, 0, .070, .078), (.108, .26, -.004, .066, .074), (.109, .17, -.006, .066, .076), (.109, .115, -.006, .070, .084), (.109, .105, -.006, .067, .081), (.109, .125, -.006, .058, .070)]
            part(loft([(X(x), y, z, a * t, b * t) for x, y, z, a, b in rows], 20, 2.15, (False, False)), 'shorts', leg(.055))
            part(limb([(X(.109), .20, -.008, .048), (X(.11), .10, -.006, .048)], 12), 'sock', leg())
        # Sneaker: sole, upper, toe cap, tongue, laces, side stripe
        f = f'foot{k}'; cx = X(.112)
        out = [(-.105, .036), (-.09, .044), (-.04, .046), (.03, .052), (.09, .058), (.135, .050), (.165, .024)]
        def sole(y0, y1, g, mat):
            bm = bmesh.new(); ring = [(w + g, z) for z, w in out] + [(-w - g, z) for z, w in out[::-1]]
            lo = [bm.verts.new((cx + a, y0, z + (.006 if z > .15 else -.006 if z < -.1 else 0) * (g > 0))) for a, z in ring]; hi = [bm.verts.new((cx + a, y1 + max(0, z - .1) * .12, z)) for a, z in ring]
            bm.faces.new(lo); bm.faces.new(hi)
            for i in range(len(ring)): bm.faces.new((lo[i], lo[(i + 1) % len(ring)], hi[(i + 1) % len(ring)], hi[i]))
            bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < .02 and (e.is_boundary or len(e.link_faces) == 2 and e.calc_face_angle(0) > .8)], offset=.006, segments=2, profile=.5, affect='EDGES')
            bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4])
            part(bm, mat, f)
        sole(0, .030, .006, 'cream'); sole(.0, .012, .009, 'welt')
        part(loft([(cx, .026, .028, .050, .128), (cx, .045, .028, .053, .130), (cx, .066, .018, .050, .118, -.10), (cx, .088, .000, .046, .094, -.28), (cx, .112, -.020, .044, .070, -.22), (cx, .145, -.028, .046, .058, -.10), (cx, .152, -.028, .042, .053, -.10), (cx, .135, -.026, .036, .046, -.10)], 22, 2.5, (True, False)), 'shoe', f, 1)
        part(blob(cx, .050, .118, .047, .030, .040, 16, 8), 'cream' if DEZ else 'shoe', f)
        for i in range(4):
            z = .085 - i * .024; y = .083 + i * .014
            part(limb([(cx - .026, y - .004, z), (cx, y + .006, z + .004), (cx + .026, y - .004, z)] and [(cx - .027, y - .006, z, .0045), (cx, y + .005, z + .003, .0045), (cx + .027, y - .006, z, .0045)], 6), 'cream', f)
        if DEZ: part(blob(cx + s * .044, .068, -.005, .010, .018, .045, 10, 6, rot=(-.25, 0, 0)), 'stripe', f)
        # Arm: sleeve, skin, sweatband, hand with real fingers
        a = [Vector(J[f'upperarm{k}']), Vector(J[f'forearm{k}']), Vector(J[f'hand{k}'])]
        up = lambda t: a[0].lerp(a[1], t); lo = lambda t: a[1].lerp(a[2], t)
        ax = (a[1] - a[0]).normalized()
        def arm_w(p, k=k, a=a, ax=ax):
            t = smooth(-.05, .05, (Vector(p) - a[1]).dot((a[2] - a[0]).normalized()))
            h = smooth(-.03, .02, (Vector(p) - a[2]).dot((a[2] - a[1]).normalized()))
            c = (1 - smooth(-.06, .05, (Vector(p) - a[0]).dot(ax))) * .55
            return {'chest': c, f'upperarm{k}': (1 - c) * (1 - t), f'forearm{k}': (1 - c) * t * (1 - h), f'hand{k}': (1 - c) * t * h}
        sh = a[0] + Vector((-s * .060, -.006, -.004))
        cap = [(*(sh + Vector((-s * .018, -.004, 0))), .036), (*sh, .051), (*(sh.lerp(up(0), .4) + Vector((0, .001, 0))), .0595), (*(sh.lerp(up(0), .8) + Vector((0, 0, 0))), .0635), (*up(.10), .0645), (*up(.25), .062)]
        if DEZ: cap += [(*up(.5), .066), (*up(.60), .069), (*up(.615), .066), (*up(.60), .062), (*up(.4), .055)]
        elif PILAR: cap = [(x, y, z, r * .92) for x, y, z, r in cap] + [(*up(.55), .056), (*up(.85), .054), (*a[1], .053), (*lo(.12), .054), (*lo(.24), .056), (*lo(.26), .060), (*lo(.36), .061), (*lo(.375), .057), (*lo(.34), .048)]
        else: cap += [(*up(.55), .060), (*up(.85), .057), (*a[1], .056), (*lo(.15), .056), (*lo(.45), .052), (*lo(.78), .047), (*lo(.80), .050), (*lo(.95), .049), (*lo(.96), .045), (*lo(.90), .038)]
        part(limb(cap, 20, (True, False)), 'sleeve', arm_w)
        bare = [(*up(.35), .050), (*up(.7), .048), (*up(.92), .044), (*a[1], .043), (*lo(.12), .044)] if DEZ else [(*lo(.27), .0445)] if PILAR else [(*lo(.84), .034)]  # no arm inside a long sleeve: it would poke through the light version
        part(limb(bare + ([(*lo(.35), .045), (*lo(.7), .037)] if DEZ or PILAR else []) + [(*lo(1), .031), (*lo(1.08), .031)], 16, (False, True)), 'skin', arm_w)
        if DEZ: part(limb([(*lo(.72), .036), (*lo(.73), .043), (*lo(.80), .045), (*lo(.87), .043), (*lo(.88), .034)], 16, (False, False)), 'stripe', arm_w)
        d = (a[2] - a[1]).normalized(); h0 = a[2] + d * .02; fw = Vector((0, 0, 1)); H = f'hand{k}'
        side = Vector((s, 0, 0))
        pm = blob(0, 0, 0, .023, .050, .042, 14, 10); pm.transform(Matrix.Translation(h0 + d * .035)); part(pm, 'skin', H)
        for i in range(4):
            z = -.030 + i * .020; L = (.052, .064, .066, .056)[i]
            b = h0 + d * (.066 + (.004 if i in (1, 2) else 0)) + fw * z
            q1 = b + d * L * .55 - side * .006; q2 = b + d * L - side * .020
            part(limb([(*b, .0115), (*b.lerp(q1, .5), .0120), (*q1, .0115), (*q1.lerp(q2, .6), .0110), (*q2, .0085)], 8), 'skin', H)
        b = h0 + d * .018 + fw * .034
        part(limb([(*b, .014), (*(b + d * .018 + fw * .020 - side * .006), .0135), (*(b + d * .042 + fw * .028 - side * .014), .0125), (*(b + d * .056 + fw * .028 - side * .018), .009)], 8), 'skin', H)

    # ---- Head: a sphere pushed into a cartoon skull, then features ----
    C = Vector((0, 1.632, .010))
    def skull(q):
        t = q.y / .185
        jaw = 1 - (.13 if PILAR else .08 if VERN else .10) * smooth(.05, -1, t) if t < .05 else 1 - .05 * t
        q.x *= 1 + (.05 if PILAR else .13 if VERN else .10) * math.exp(-((t + .52) / .30) ** 2)
        q.x *= jaw; q.z *= (1 - .10 * max(0, -t)) if q.z > 0 else (1 - .16 * max(0, -t))
        if q.z > 0:
            q.z += .016 * smooth(-.35, -.9, t) * smooth(.12, 0, abs(q.x))             # chin
            q.z -= .013 * math.exp(-((q.y - .022) / .035) ** 2) * math.exp(-((abs(q.x) - .058) / .034) ** 2)  # eye sockets
            q.z += .010 * math.exp(-((q.y + .045) / .04) ** 2) * math.exp(-((abs(q.x) - .078) / .035) ** 2)  # cheeks
        return q
    head = blob(0, 0, 0, .150, .176, .158, 36, 26, skull); head.transform(Matrix.Translation(C)); part(head, 'skin', 'head')
    tree = BVHTree.FromBMesh(head)
    def on_face(x, y, out=0):
        hit = tree.ray_cast(Vector((x, y, 1)), Vector((0, 0, -1)))
        return Vector((x, y, (hit[0].z if hit[0] else C.z) + out))
    for s in (-1, 1):
        ear = blob(0, 0, 0, .018, .040, .026, 14, 10, lambda q: Vector((q.x * (1 - .45 * max(0, 1 - (q.y / .03) ** 2 - ((q.z - .004) / .018) ** 2) * (q.x * s > 0)), q.y, q.z)), rot=(0, -s * .35, s * .12))
        ear.transform(Matrix.Translation(C + Vector((s * .148, -.012, -.012)))); part(ear, 'ear', 'head')
        e = on_face(s * .058, C.y + .020, -.021)
        part(blob(*e, .0375, .0425, .029, 18, 12), 'eye', 'head')
        look = e + Vector((-s * .003, -.001, .0225))
        part(blob(*look, .0190, .0220, .0085, 16, 8), 'iris', 'head')
        part(blob(look.x, look.y, look.z + .0045, .0112, .0130, .0060, 12, 6), 'pupil', 'head')
        part(blob(look.x - .006, look.y + .009, look.z + .0088, .0038, .0044, .0024, 8, 5), 'glint', 'head')
        # Lids: shells just outside the eyeball, relaxed halfway down
        for top in (True, False):
            lid = blob(0, 0, 0, .0405, .0455, .0320, 18, 14)
            bmesh.ops.delete(lid, geom=[v for v in lid.verts if (v.co.y < .013 - v.co.x * s * .10 if top else v.co.y > -.022) or v.co.z < -.012], context='VERTS')
            bmesh.ops.solidify(lid, geom=lid.faces[:], thickness=-.0035)
            lid.transform(Matrix.Translation(e)); part(lid, 'skin', 'lids' if top else 'head')
        J['lids'] = (0, e.y, e.z)
        pts = [on_face(s * (.024 + i * .0155), C.y + (.071 if VERN else .082) + math.sin(i / 4 * math.pi) * .012 - i * .0012, .004) for i in range(5)]
        part(limb([(*p, r) for p, r in zip(pts, [r * (.62 if PILAR else 1.35 if VERN else 1) for r in (.0060, .0095, .0100, .0082, .0040)])], 8), 'hair', 'brows')
    nose = on_face(0, C.y - .022, .006)
    k = .80 if PILAR else 1.22 if VERN else 1
    part(blob(*nose, .0265 * k, .0225 * k, .0270 * k, 16, 10), 'skin', 'head')
    for s in (-1, 1): part(blob(nose.x + s * .021 * k, nose.y - .004, nose.z - .008, .0145 * k, .0135 * k, .0160 * k, 12, 8), 'skin', 'head')
    part(limb([(*on_face(0, C.y + .035, -.002), .009), (*on_face(0, C.y + .005, .003), .013), (*nose, .016)], 10), 'skin', 'head')
    # Half smile, higher on one side
    m = [on_face(-.046 + i * .0165, C.y - .079 + (abs(i - 2.6) / 3) ** 2 * .013 + i * .0016, -.001) for i in range(7)]
    part(limb([(*p, r) for p, r in zip(m, (.0022, .0038, .0046, .0048, .0046, .0040, .0024))], 8), 'mouth', 'mouth')
    J['mouth'] = tuple(m[3])
    lip = [p + Vector((0, -.0095, .0005)) for p in m[1:6]]
    part(limb([(*p, r) for p, r in zip(lip, (.0035, .0068, .0078, .0068, .0035))], 8), 'lip', 'head')
    if DEZ: part(blob(*on_face(0, C.y - .119, .001), .017, .012, .008, 12, 6), 'hair', 'head')  # chin patch
    HC = lambda x, y, z: C + Vector((x, y, z))
    if DEZ:
        # Hair: short sides, big curly top
        side = blob(0, 0, 0, .158, .190, .167, 36, 26, skull)
        bmesh.ops.delete(side, geom=[v for v in side.verts if v.co.y < .062 - max(0, -v.co.z) * .62 or (v.co.z > .02 and v.co.y < .096)], context='VERTS')
        side.transform(Matrix.Translation(C + Vector((0, .002, -.003)))); part(side, 'fade', 'head')
        for i in range(66):
            t = i / 66; y = 1 - t * .94; r = math.sqrt(max(0, 1 - y * y)); a = i * 2.39996
            p = Vector((math.cos(a) * r * .142, .146 + y * .092, math.sin(a) * r * .148 - .010))
            curl = blob(*(C + p), *(R.uniform(.030, .040),) * 3, 8, 6, lambda q: q * R.uniform(.88, 1.08)); part(curl, 'hair', 'head')
        band = loft([(0, .088, 0, .150, .156), (0, .090, 0, .1595, .1665), (0, .106, 0, .1615, .1680), (0, .122, 0, .1580, .1645), (0, .124, 0, .148, .153)], 36, 2.05, (False, False))
        band.transform(Matrix.Translation(C + Vector((0, 0, .001))) @ Matrix.Rotation(-.10, 4, 'X')); part(band, 'stripe', 'head')
        # Number and chest stripe, wrapped onto the jersey
        tb = BVHTree.FromBMesh(PARTS[0][0])
        def wrap(bm, front):
            bmesh.ops.triangulate(bm, faces=bm.faces)
            for v in bm.verts:
                hit = tb.ray_cast(Vector((v.co.x, v.co.y, front)), Vector((0, 0, -front)))
                v.co.z = (hit[0].z if hit[0] else 0) + front * .0035
        for front in (1, -1):
            cu = bpy.data.curves.new('num', 'FONT'); cu.body = '2'; cu.size = .205; cu.align_x = 'CENTER'; cu.resolution_u = 4; cu.offset = .006
            ob = bpy.data.objects.new('num', cu); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.update()
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces)
            bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=2, use_grid_fill=True)
            for v in bm.verts: v.co = Vector((v.co.x * front, v.co.y + 1.06, front))
            wrap(bm, front); PARTS.append((bm, 'cream', torso_w, 0)); bpy.data.objects.remove(ob)
    def shell(keep, mat, grow=1.05, thick=.010):
        """A piece of the skull, pushed out and thickened."""
        bm = blob(0, 0, 0, .150 * grow, .176 * grow, .158 * grow, 40, 30, skull)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context='VERTS')
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
        bm.transform(Matrix.Translation(C)); part(bm, mat, 'head')
    def over(rows, mat, bone, lift=.007, thick=.006, cols=14):
        """Cloth laid on the front of the body. rows: (height, half width)."""
        trees = [BVHTree.FromBMesh(q[0]) for q in PARTS[:1]]
        bm = bmesh.new(); grid = []
        for y, w in rows:
            r = []
            for i in range(cols + 1):
                x = (i / cols * 2 - 1) * w
                hit = trees[0].ray_cast(Vector((x, max(y, .86), 1)), Vector((0, 0, -1)))
                z = (hit[0].z if hit[0] else .02) + lift + max(0, .86 - y) * .10
                r.append(bm.verts.new((x, y, z)))
            grid.append(r)
        for p, q in zip(grid, grid[1:]):
            for i in range(cols): bm.faces.new((p[i], p[i + 1], q[i + 1], q[i]))
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
        part(bm, mat, bone)
    def belt(y, h, grow, mat, bone='hips'):
        w, d, f = figure(y); ys = (y, y + .002, y + h - .002, y + h); gs = (grow - .006, grow, grow, grow - .006)
        part(loft([(0, q, f + .003, .184 * w + g, .136 * d + g) for q, g in zip(ys, gs)], 32, 2.3, (False, False)), mat, bone)
    if PILAR:
        # Hair pulled back into a bun, loose bits at the sides, round red glasses
        shell(lambda v: v.y > .070 - max(0, -v.z + .02) * 1.15 + (.034 if v.z > .06 else 0) - .30 * max(0, abs(v.x) - .10) and v.y > -.10, 'hair', 1.055, -.012)
        for k in range(3):   # the bun, wound up
            n = 14; r0 = (.052, .040, .022)[k]
            part(limb([(*HC(math.cos(t / n * math.tau) * r0, .205 + k * .024 + t * .0008, -.062 + math.sin(t / n * math.tau) * r0), .027 - k * .003) for t in range(n + 1)], 10), 'hair', 'head')
        part(blob(*HC(0, .235, -.062), .040, .036, .040, 14, 10), 'hair', 'head')
        part(limb([(*HC(-.085, .245, -.075), .0045), (*HC(.085, .215, -.045), .0045)], 6), 'glasses', 'head')
        for s in (-1, 1):
            part(limb([(*HC(s * .142, .070, .055), .008), (*HC(s * .160, .020, .056), .012), (*HC(s * .157, -.040, .044), .010), (*HC(s * .150, -.085, .052), .003)], 8), 'hair', 'head')
            e = Vector((s * .058, C.y + .018, on_face(s * .058, C.y - .025).z + .020))
            loop = [(e.x + math.cos(t / 22 * math.tau) * .047, e.y + math.sin(t / 22 * math.tau) * .044, e.z - abs(math.cos(t / 22 * math.tau) * s - .2) * .004, .0050) for t in range(23)]
            part(limb(loop, 7, (False, False)), 'glasses', 'head')
            part(limb([(e.x + s * .046, e.y + .008, e.z - .004, .0042), (s * .128, e.y + .010, C.z + .085, .0042), (s * .152, e.y + .006, C.z + .005, .0042), (s * .150, e.y - .012, C.z - .020, .0036)], 6), 'glasses', 'head')
            part(blob(*HC(s * .160, -.058, -.006), .009, .009, .009, 10, 6), 'gold', 'head')
        part(limb([(-.013, C.y + .024, e.z + .001, .0042), (0, C.y + .029, e.z + .004, .0042), (.013, C.y + .024, e.z + .001, .0042)], 6), 'glasses', 'head')
        # Apron: bib, skirt, pocket, ties
        front = lambda p: torso_w(p) if p.y > .84 else {'hips': 1.0}
        over([(1.285, .092), (1.28, .095), (1.22, .100), (1.14, .108), (1.06, .122), (1.0, .140), (.985, .150)], 'apron', front)
        over([(.995, .150), (.96, .156), (.90, .162), (.84, .166), (.76, .168), (.68, .168), (.62, .166), (.612, .164)], 'apron', front, .012)
        over([(.90, .078), (.895, .080), (.84, .080), (.79, .078), (.78, .070)], 'pocket', front, .021)
        over([(1.215, .040), (1.21, .042), (1.185, .042), (1.18, .040)], 'cream', front, .012, .004)
        belt(.975, .030, .012, 'pocket', torso_w)
        for s in (-1, 1): part(limb([(s * .084, 1.275, .118, .0075), (s * .088, 1.35, .098, .0075), (s * .078, 1.415, .055, .0075), (s * .064, 1.452, .0, .0075), (0, 1.462, -.070, .0075)], 7), 'pocket', 'chest')
        part(loft([(0, 1.405, -.004, .112, .092), (0, 1.425, -.006, .108, .090), (0, 1.440, -.010, .085, .074), (0, 1.425, -.010, .075, .064)], 24, 2.1, (False, False)), 'jersey', 'chest')
    if YOU:
        # Beanie, hair poking out, hood lying on the shoulders, drawstrings, front pocket
        shell(lambda v: -.055 - v.z * .1 < v.y < .075 and v.z < .055, 'hair', 1.05, -.012)
        shell(lambda v: v.y > .066 + v.z * .06, 'cap', 1.115, -.014)
        part(loft([(*HC(0, .060, .006), .160, .167), (*HC(0, .062, .006), .1720, .1790), (*HC(0, .102, .003), .1735, .1800), (*HC(0, .106, .002), .162, .168)], 40, 2.05, (False, False)), 'capband', 'head')
        part(limb([(s * .098, y, z, r) for s, y, z, r in ((1.05, 1.385, .058, .020), (1.12, 1.425, .000, .030), (.85, 1.445, -.070, .042), (0, 1.440, -.115, .050), (-.85, 1.445, -.070, .042), (-1.12, 1.425, .000, .030), (-1.05, 1.385, .058, .020))], 14), 'jersey', 'chest')
        over([(1.06, .085), (1.05, .095), (.98, .118), (.915, .128), (.905, .126)], 'pocket', torso_w, .008, .007)
        for s in (-1, 1): part(limb([(s * .042, 1.395, .090, .005), (s * .046, 1.33, .130, .005), (s * (.045 + .004 * s), 1.25 - .02 * s, .142, .005)], 6), 'cream', 'chest')
    if OFFICER:
        # The Night Watch: peaked cap with a moon on it, bright sash, belt with a radio, and a torch in the right hand
        shell(lambda v: -.070 - v.z * .2 < v.y < .080 and v.z < .045, 'hair', 1.05, -.012)
        crown = blob(0, 0, 0, .192, .060, .200, 36, 14, lambda q: Vector((q.x, q.y * (1 if q.y > 0 else .55) + q.z * .16, q.z)))
        crown.transform(Matrix.Translation(HC(0, .158, -.004))); part(crown, 'cap', 'head')
        part(loft([(*HC(0, .080, .000), .158, .165), (*HC(0, .082, .000), .1655, .1725), (*HC(0, .126, .000), .1695, .1765), (*HC(0, .130, .000), .155, .162)], 36, 2.05, (False, False)), 'capband', 'head')
        part(loft([(*HC(0, .124, .000), .1700, .1770), (*HC(0, .132, .000), .1715, .1785)], 36, 2.05, (False, False)), 'gold', 'head')
        peak = blob(0, 0, 0, .118, .009, .080, 28, 8, lambda q: Vector((q.x, q.y - (q.x / .118) ** 2 * .020 - max(0, q.z) * .42, q.z)))
        peak.transform(Matrix.Translation(HC(0, .090, .158))); part(peak, 'capband', 'head')
        def moon(at, r, bone):
            pts = [(at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, at[2], r * .46 * max(.12, math.cos((a - math.pi) / 2.3))) for a in [math.pi + (i / 12 - .5) * 4.0 for i in range(13)]]
            part(limb(pts, 8), 'gold', bone)
        moon(HC(.004, .164, .205), .022, 'head')
        moon((.082, 1.275, .1385), .016, 'chest')
        # Collar, tie, buttoned pocket flaps
        part(loft([(0, 1.400, -.006, .108, .090), (0, 1.428, -.006, .100, .086), (0, 1.448, -.010, .083, .072), (0, 1.430, -.010, .074, .063)], 24, 2.1, (False, False)), 'jersey', 'chest')
        over([(1.385, .012), (1.365, .017), (1.345, .012), (1.20, .021), (1.08, .026), (1.05, .004)], 'pocket', torso_w, .009, .005, 4)
        for s in (-1, 1): part(blob(s * .082, 1.232, .1335, .034, .011, .006, 12, 6), 'cap', 'chest')
        belt(.905, .034, .012, 'pocket', 'hips'); part(blob(0, .922, .160, .022, .018, .006, 12, 6), 'gold', 'hips')
        belt(1.115, .046, .009, 'vest', torso_w)   # reflective band
        for s in (-1, 1): part(limb([(s * .098, 1.150, .137, .013), (s * .108, 1.26, .134, .013), (s * .108, 1.355, .104, .013), (s * .104, 1.398, .040, .013), (s * .104, 1.396, -.040, .013), (s * .106, 1.340, -.112, .013), (s * .106, 1.24, -.130, .013), (s * .098, 1.150, -.129, .013)], 8), 'vest', 'chest')
        part(blob(-.178, .900, .055, .022, .052, .034, 12, 8), 'pocket', 'hips'); part(limb([(-.186, .95, .055, .006), (-.186, 1.03, .055, .004)], 6), 'pocket', 'hips')
        part(blob(.180, .905, .040, .020, .036, .040, 12, 8), 'pocket', 'hips')
        h = Vector(J['handR']) + Vector((-.012, -.075, .0))
        part(limb([(h.x, h.y, h.z - .06, .015), (h.x, h.y, h.z + .07, .016), (h.x, h.y, h.z + .10, .026), (h.x, h.y, h.z + .135, .028)], 12), 'pocket', 'handR')
        part(limb([(h.x, h.y, h.z + .134, .023), (h.x, h.y, h.z + .139, .022)], 12), 'eye', 'handR')
    if VERN:
        # White fringe, big moustache, flat cap
        shell(lambda v: -.075 - v.z * .25 < v.y < .075 and v.z < .035, 'hair', 1.06, -.014)
        for s in (-1, 1):
            part(limb([(*on_face(s * .003, C.y - .056, .008), .012), (*on_face(s * .026, C.y - .060, .010), .0175), (*on_face(s * .052, C.y - .071, .008), .0135), (*on_face(s * .076, C.y - .070, .006), .005)], 10), 'hair', 'head')
            part(limb([(*on_face(s * .040, C.y - .012, -.0015), .003), (*on_face(s * .066, C.y - .022, -.0015), .004), (*on_face(s * .088, C.y - .012, -.0015), .002)], 6), 'skin', 'head')  # tired eyes
        cap = blob(0, 0, 0, .178, .072, .196, 34, 16, lambda q: Vector((q.x, q.y * (1 if q.y > 0 else .25) - q.z * .10 + (.012 if q.z < 0 else 0), q.z)))
        cap.transform(Matrix.Translation(HC(0, .122, .004))); part(cap, 'cap', 'head')
        part(loft([(*HC(0, .086, -.004), .160, .167), (*HC(0, .088, -.004), .165, .172), (*HC(0, .118, -.004), .168, .176), (*HC(0, .120, -.004), .150, .158)], 34, 2.05, (False, False)), 'capband', 'head')
        brim = blob(0, 0, 0, .120, .011, .085, 26, 8, lambda q: Vector((q.x, q.y - (q.x / .120) ** 2 * .022 - max(0, q.z) * .22, q.z)))
        brim.transform(Matrix.Translation(HC(0, .100, .166))); part(brim, 'capband', 'head')
        part(blob(*HC(0, .192, .000), .012, .007, .012, 10, 6), 'capband', 'head')
        # Knitted vest: the body again, a size up, with a V cut out of the front
        vest = loft(shaped([(0, .875, 0, .190, .140), (0, .872, 0, .199, .149), (0, .89, 0, .201, .151), (0, .97, .004, .193, .145), (0, 1.05, .004, .193, .141), (0, 1.14, .004, .201, .142), (0, 1.23, .002, .206, .142), (0, 1.31, -.004, .196, .134), (0, 1.365, -.008, .168, .117), (0, 1.405, -.010, .135, .100)]), 40, 2.35, (False, False))
        bmesh.ops.subdivide_edges(vest, edges=vest.edges[:], cuts=1, use_grid_fill=True, smooth=.3)
        bmesh.ops.delete(vest, geom=[f for f in vest.faces if (lambda q: q.z > .02 and abs(q.x) < (q.y - 1.16) * .42)(f.calc_center_median())], context='FACES')
        for v in vest.verts:   # true up the edge of the V
            if v.co.z > .02 and v.co.y > 1.15 and v.is_boundary and v.co.y < 1.395: v.co.x = math.copysign(max(.002, (v.co.y - 1.16) * .42), v.co.x)
        bmesh.ops.solidify(vest, geom=vest.faces[:], thickness=-.008); part(vest, 'vest', torso_w)
        for i in range(4):
            y = .93 + i * .068; w, d, f = figure(y); part(blob(0, y, .1415 * d + f + .014, .011, .011, .006, 12, 6), 'gold', torso_w)
        for s in (-1, 1): part(limb([(0, 1.392, .092, .010), (s * .040, 1.412, .080, .014), (s * .078, 1.432, .030, .014), (s * .070, 1.445, -.040, .012), (0, 1.450, -.080, .011)], 8), 'jersey', 'chest')
        belt(.850, .030, .010, 'shoe')


TOP, SLEEVE, LEGS, SHOE, HAIR = dict(
    officer=('#33508c', '#33508c', '#27304f', '#20222c', '#2b1d18'),
    dez=('#ee7a34', '#2f3f66', '#2f3f66', '#f2ece0', '#231a1c'),
    pilar=('#eab63f', '#eab63f', '#5b4a6b', '#4a3a4c', '#4e2b20'),
    vern=('#c6d2dc', '#c6d2dc', '#80613f', '#4a3022', '#e9e5dc'),
    you=('#35607a', '#35607a', '#3a3f4d', '#e9e2d2', '#2b2020'))[WHO]
WEAVE = 'mesh' if DEZ else 'cloth'
MATS = {  # colour, roughness, bump recipe
    'skin': (SKIN, .52, 'skin'), 'ear': (SKIN, .5, 'skin'), 'jersey': (TOP, .78, WEAVE), 'sleeve': (SLEEVE, .85, 'cloth'), 'cream': (CREAM, .8, 'cloth'), 'shorts': (LEGS, .8, 'cloth'),
    'stripe': ('#d8473d', .82, 'cloth'), 'welt': ('#d8473d' if DEZ else '#2a2226', .8, None), 'sock': ('#8f7a9a' if PILAR else '#8a8f98', .9, 'cloth'), 'shoe': (SHOE, .45, 'leather'),
    'eye': ('#fffdf6', .12, None), 'iris': (dict(officer='#4a3320', dez='#5a3318', pilar='#5d5a24', vern='#4a7ba6', you='#4a3320')[WHO], .15, None), 'pupil': ('#15100f', .08, None),
    'glint': ('#ffffff', .1, None), 'hair': (HAIR, .9 if DEZ else .62, 'curl' if DEZ else 'strands'), 'fade': ('#332320', .92, 'curl'), 'mouth': ('#4a1d1c', .5, None), 'lip': (dict(officer='#8a4f3f', dez='#7f463a', pilar='#b5574c', vern='#c98370', you='#9c5f4a')[WHO], .4, None),
    'glasses': ('#c9382f', .22, None), 'gold': ('#d9a63c', .3, None), 'apron': ('#2f8a85', .85, 'cloth'), 'pocket': ('#236b68', .85, 'cloth'),
    'vest': ('#62784a', .92, 'knit'), 'cap': ('#6d5949', .9, 'cloth'), 'capband': ('#5b4a3d', .88, 'cloth')}
if OFFICER: MATS.update(cap=('#33508c', .85, 'cloth'), capband=('#1b2136', .5, 'leather'), pocket=('#1b2136', .5, 'leather'), vest=('#e6e04a', .6, 'cloth'), sock=('#20222c', .9, 'cloth'))
if YOU: MATS.update(cap=('#e8743a', .92, 'knit'), capband=('#d3622b', .92, 'knit'), pocket=('#2c5169', .85, 'cloth'))


def material(key):
    col, rough, bump = MATS[key]
    m = bpy.data.materials.new(key); m.use_nodes = True
    nt = m.node_tree; N, Lk = nt.nodes, nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rough
    glow = {'ear': 1.0, 'skin': .35, 'lip': .5, 'jersey': .12}.get(key, 0)
    b.inputs['Emission Color'].default_value = (glow, glow, glow, 1); b.inputs['Emission Strength'].default_value = 1
    tc = N.new('ShaderNodeTexCoord')
    def noise(scale, detail=4):
        t = N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; Lk.new(tc.outputs['Object'], t.inputs['Vector']); return t.outputs[0]
    ramp = N.new('ShaderNodeValToRGB'); base = rgb(col)
    ramp.color_ramp.elements[0].position = .3; ramp.color_ramp.elements[1].position = .7
    k = .12 if bump else 0
    ramp.color_ramp.elements[0].color = (*mul(base, 1 - k), 1); ramp.color_ramp.elements[1].color = (*mul(base, 1 + k), 1)
    Lk.new(noise(9, 5), ramp.inputs[0]); Lk.new(ramp.outputs[0], b.inputs['Base Color'])
    prev = None
    def add(height, strength, dist):
        nonlocal prev
        n = N.new('ShaderNodeBump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist
        Lk.new(height, n.inputs['Height'])
        if prev: Lk.new(prev, n.inputs['Normal'])
        prev = n.outputs[0]
    def waves(scale, axis, distort=0):
        w = N.new('ShaderNodeTexWave'); w.bands_direction = axis; w.inputs['Scale'].default_value = scale; w.inputs['Distortion'].default_value = distort; w.inputs['Detail'].default_value = 3
        Lk.new(tc.outputs['Object'], w.inputs['Vector']); return w.outputs[1]
    if bump in ('cloth', 'mesh'):
        add(waves(3.2, 'DIAGONAL', 9), .55, .012)       # soft folds
        add(noise(14, 2), .5, .010)
        add(waves(70 if bump == 'cloth' else 48, 'Z'), .35, .0015); add(waves(70 if bump == 'cloth' else 48, 'X'), .35, .0015)
    if bump == 'knit': add(waves(3, 'DIAGONAL', 7), .4, .010); add(waves(34, 'X'), .9, .004); add(waves(46, 'Z'), .5, .003)
    if bump == 'strands': add(noise(26, 3), .4, .006); add(waves(30, 'DIAGONAL', 5), .55, .003)
    if bump == 'skin': add(noise(130, 3), .10, .002)
    if bump == 'leather': add(noise(95, 5), .3, .002); add(noise(18, 2), .25, .005)
    if bump == 'curl': add(noise(85, 2), 1.0, .008)
    if prev: Lk.new(prev, b.inputs['Normal'])
    return m


def portrait(sc, path):
    """A picture with a clear background, for the character page."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for m in bpy.data.materials: next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = 0
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    for energy, rot, col in ((3.4, (.75, .1, .55), (1, .93, .82)), (1.3, (1.0, 0, -1.2), (.7, .82, 1)), (2.2, (-1.0, 0, 2.6), (1, .75, .5))):
        l = bpy.data.lights.new('l', 'SUN'); l.energy = energy; l.angle = .25; l.color = col
        o = bpy.data.objects.new('l', l); o.rotation_euler = rot; sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    loc, at = Vector((.95, -3.0, 1.25)), Vector((0, 0, .93))
    cam.location = loc; cam.data.lens = 50; cam.rotation_euler = (at - loc).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48; sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = 520, 960; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    sc = bpy.context.scene
    build()
    used = [k for k in MATS if any(p[1] == k for p in PARTS)]; mats = {k: material(k) for k in used}
    me = bpy.data.meshes.new(WHO); whole = bmesh.new()
    dl = whole.verts.layers.deform.verify(); bones = list(J)
    for bm, mat, wf, sub in PARTS:
        if sub:
            bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if not e.is_boundary or True], cuts=1, use_grid_fill=True, smooth=.55 if sub else 0)
        idx = {}
        for v in bm.verts:
            w = {b: x for b, x in wf(v.co).items() if x > .01}; top = sorted(w.items(), key=lambda i: -i[1])[:4]; tot = sum(x for _, x in top)
            nv = whole.verts.new((v.co.x, -v.co.z, v.co.y)); idx[v] = nv
            for b, x in top: nv[dl][bones.index(b)] = x / tot
        for f in bm.faces:
            try: nf = whole.faces.new([idx[v] for v in f.verts])
            except ValueError: continue
            nf.smooth = True; nf.material_index = used.index(mat)
        bm.free()
    whole.to_mesh(me); whole.free()
    for k in used: me.materials.append(mats[k])
    ob = bpy.data.objects.new(WHO, me); sc.collection.objects.link(ob)
    for b in bones: ob.vertex_groups.new(name=b)
    if YOU: return portrait(sc, os.path.join(HERE, 'out', 'you.png'))
    print('triangles', sum(len(p.vertices) - 2 for p in me.polygons), 'vertices', len(me.vertices))
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004, area_weight=.4)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Bake the node materials down to three textures
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    world = bpy.data.worlds.new('w'); sc.world = world; world.light_settings.distance = .13
    out = {}
    for name, kind, spp, space in (('colour', 'DIFFUSE', 1, 'sRGB'), ('normal', 'NORMAL', 4, 'Non-Color'), ('rough', 'ROUGHNESS', 1, 'Non-Color'), ('ao', 'AO', 24, 'Non-Color'), ('thin', 'EMIT', 1, 'Non-Color')):
        img = out[name] = bpy.data.images.new(name, TEX, TEX); img.colorspace_settings.name = space
        for m in mats.values():
            n = m.node_tree.nodes.get('bake') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'bake'; n.image = img; m.node_tree.nodes.active = n
        sc.cycles.samples = spp
        bpy.ops.object.bake(type=kind, margin=48, margin_type='EXTEND', **({'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {}))
        print('baked', name)
    import numpy as np
    def arr(i): a = np.empty(TEX * TEX * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(TEX, TEX, 4)
    ao, ro, co = arr(out['ao'])[..., 0], arr(out['rough'])[..., 0], arr(out['colour'])
    orm = np.ones((TEX, TEX, 4), np.float32); orm[..., 0] = ao; orm[..., 1] = ro; orm[..., 2] = arr(out['thin'])[..., 0]
    co[..., :3] *= (.45 + .55 * ao)[..., None]; out['colour'].pixels.foreach_set(co.ravel())
    oi = bpy.data.images.new('orm', TEX, TEX); oi.colorspace_settings.name = 'Non-Color'; oi.pixels.foreach_set(orm.ravel())
    for i in (out['colour'], out['normal'], oi): i.update(); i.pack()
    fin = bpy.data.materials.new('dez'); fin.use_nodes = True; nt = fin.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tx = {}
    for k, i in (('c', out['colour']), ('n', out['normal']), ('o', oi)): tx[k] = nt.nodes.new('ShaderNodeTexImage'); tx[k].image = i
    nm = nt.nodes.new('ShaderNodeNormalMap'); sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tx['c'].outputs[0], b.inputs['Base Color']); nt.links.new(tx['n'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    nt.links.new(tx['o'].outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[1], b.inputs['Roughness']); nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    me.materials.clear(); me.materials.append(fin); me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    # Rig: every bone points straight up, so x swings a limb, z lifts it sideways, y twists it
    ad = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('Rig', ad); sc.collection.objects.link(rig)
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = rig; rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for k, (x, y, z) in J.items():
        e = ad.edit_bones.new(k); e.head = (x, -z, y); e.tail = (x, -z, y + .08); e.roll = 0
    for k, p in PARENT.items(): ad.edit_bones[k].parent = ad.edit_bones[p]
    bpy.ops.object.mode_set(mode='POSE')
    ob.parent = rig; ob.modifiers.new('rig', 'ARMATURE').object = rig
    sc.render.fps = 30
    rig.animation_data_create()
    def clip(name, frames, pose, step=3):
        act = bpy.data.actions.new(name); rig.animation_data.action = act
        for f in range(0, frames + 1, step):
            p = pose(f / frames * math.tau)
            for k in J:
                pb = rig.pose.bones[k]; pb.rotation_mode = 'XYZ'; pb.rotation_euler = p.get(k, (0, 0, 0)); pb.keyframe_insert('rotation_euler', frame=f)
            rig.pose.bones['hips'].location = p.get('at', (0, 0, 0)); rig.pose.bones['hips'].keyframe_insert('location', frame=f)
        tr = rig.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 0, act); rig.animation_data.action = None; tr.mute = False
    S, Co = math.sin, math.cos
    REST = {'forearmL': (-.22, 0, 0), 'forearmR': (-.22, 0, 0)}
    SIT = {'at': (0, -.335, -.02), 'thighL': (-1.50, .16, 0), 'thighR': (-1.50, -.16, 0), 'shinL': (1.46, 0, 0), 'shinR': (1.40, 0, 0), 'footL': (.04, 0, 0), 'footR': (.10, 0, 0)} if VERN else {}
    def idle(t): return {**REST, 'at': (S(t) * .012, -.006 + Co(2 * t) * .003, 0), 'hips': (0, S(t) * .03, S(t) * .025), 'spine': (.02 + S(2 * t) * .012, 0, -S(t) * .03), 'chest': (S(2 * t + .5) * .022, 0, -S(t) * .012), 'head': (-.02 - S(2 * t) * .02, S(t) * .10, 0),
         'thighL': (-.02, .10, -S(t) * .025), 'thighR': (-.02, -.10, -S(t) * .025), 'upperarmL': (.03 + S(2 * t) * .02, 0, -.03), 'upperarmR': (.03 - S(2 * t) * .02, 0, .03), 'forearmR': (-.25 + S(2 * t) * .03, 0, 0)}
    def settled(t):  # sitting, hands on knees
        return {**idle(t), **SIT, 'spine': (.05 + S(2 * t) * .010, 0, 0), 'chest': (.05 + S(2 * t + .5) * .018, 0, 0), 'head': (-.06 - S(2 * t) * .015, S(t) * .08, 0), 'hips': (0, 0, 0),
                'upperarmL': (-.20, 0, .06), 'upperarmR': (-.20, 0, -.06), 'forearmL': (-.88, 0, -.22), 'forearmR': (-.88, 0, .22), 'handL': (-.30, 0, -.10), 'handR': (-.30, 0, .10)}
    base = settled if VERN else idle
    clip('idle', 120, base, 5)
    def walk(t):
        p = {'at': (S(t) * .012, -.022 + Co(2 * t) * .020, 0), 'hips': (.02, S(t) * .10, Co(t) * .035), 'spine': (.03, -S(t) * .08, -Co(t) * .03), 'chest': (.03, -S(t) * .12, -Co(t) * .02), 'neck': (0, S(t) * .06, 0), 'head': (-.04, S(t) * .04, 0)}
        for k, q in (('L', 0), ('R', math.pi)):
            a = t + q; sw = S(a)
            p[f'thigh{k}'] = (-.06 - sw * .46, 0, 0)
            lift = max(0, Co(a)) ** 1.3          # leg is travelling forward
            p[f'shin{k}'] = (.10 + lift * .95 + max(0, -sw) * .18, 0, 0)
            p[f'foot{k}'] = (-.04 - max(0, sw) * .22 + max(0, -S(a - .5)) * .42 - lift * .18, 0, 0)
            p[f'upperarm{k}'] = (sw * .50, 0, (-.05 if k == 'L' else .05)); p[f'forearm{k}'] = (-.38 + sw * .22, 0, 0)
        return p
    if DEZ or OFFICER: clip('walk', 30, walk, 2)
    clip('wave', 45, lambda t: {**(base(0) if VERN else REST), **SIT, 'chest': (0, 0, -.05), 'head': (0, 0, .06), 'upperarmR': (-.30, 0, -1.95), 'forearmR': (-.30, 0, -.85 + S(3 * t) * .38), 'handR': (0, 0, S(3 * t - .7) * .25)}, 3)
    bpy.ops.object.mode_set(mode='OBJECT')
    src = os.path.join(HERE, 'out'); os.makedirs(src, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(src, f'{WHO}.blend'), compress=True)
    glb = os.path.join(src, f'{WHO}-raw.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='WEBP', export_image_quality=88, export_skins=True, export_def_bones=False, export_tangents=False, export_vertex_color='NONE')
    print(WHO + '-raw.glb', os.path.getsize(glb) // 1024, 'kB')
    # Turntable stills for checking
    if '--shots' in sys.argv:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .2; sun.rotation_euler = (.8, .1, .6); sc.collection.objects.link(sun)
        world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (.6, .75, 1, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .8
        sc.cycles.samples = 12; sc.render.resolution_x, sc.render.resolution_y = 420, 700; sc.view_settings.view_transform = 'Standard'
        for tr in rig.animation_data.nla_tracks: tr.mute = tr.name != ('walk' if DEZ or OFFICER else 'wave' if '--wave' in sys.argv else 'idle')
        low = .33 if VERN else 0
        for i, (loc, at, lens, fr) in enumerate((((1.0, -2.6, 1.25), (0, 0, .98 - low), 42, 0), ((-2.7, -.2, 1.1), (0, 0, .98 - low), 42, 7), ((.35, -1.0, 1.72 - low), (0, 0, 1.68 - low), 58, 0))):
            sc.frame_set(fr); cam.location = loc; cam.data.lens = lens; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(src, f'{WHO}{i}.png'); bpy.ops.render.render(write_still=True)


main()
