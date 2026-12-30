"""Dez: modelled, unwrapped, baked, rigged and animated.   python blender/dez.py  ->  src/assets/dez.glb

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
SKIN, SKIN_D, ORANGE, NAVY, CREAM = '#8f573a', '#6d3d2a', '#ee7a34', '#2f3f66', '#fbf0de'
TEX = 1024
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
    part(loft(body, 28, 2.35, (False, False)), 'jersey', torso_w, 1)
    part(loft([(0, 1.418, -.010, .094, .080), (0, 1.440, -.010, .093, .079), (0, 1.440, -.010, .080, .068), (0, 1.40, -.010, .078, .066)], 24, 2.1, (False, False)), 'cream', 'chest')
    part(loft([(0, 1.36, -.012, .070, .064), (0, 1.43, -.008, .056, .055), (0, 1.50, 0, .056, .056), (0, 1.55, .004, .062, .062)], 16, 2, (False, False)), 'skin', chain(['head', 'neck'], [1.52], .04))
    # Shorts
    part(loft([(0, .905, 0, .176, .128), (0, .86, 0, .184, .137), (0, .80, 0, .183, .140), (0, .755, 0, .166, .128), (0, .735, 0, .12, .09)], 28, 2.3), 'shorts', 'hips', 1)
    for s, k in ((1, 'L'), (-1, 'R')):
        X = lambda v: s * v
        leg = lambda soft=.06: chain([f'thigh{k}', f'shin{k}', f'foot{k}'], [.50, .10], soft)
        part(loft([(X(.088), .84, 0, .088, .118), (X(.094), .76, .002, .094, .120), (X(.10), .66, .004, .098, .114), (X(.105), .56, .006, .104, .114), (X(.108), .475, .008, .110, .118), (X(.108), .462, .008, .107, .115), (X(.108), .475, .008, .098, .106), (X(.106), .56, .006, .09, .1)], 18, 2.2, (False, False)), 'shorts', chain([f'thigh{k}', f'shin{k}'], [.47], .05), 1)
        part(limb([(X(.105), .60, .006, .066), (X(.106), .53, .012, .062), (X(.106), .49, .014, .061), (X(.107), .43, .002, .058), (X(.108), .35, -.012, .062), (X(.109), .27, -.010, .053), (X(.11), .2, -.008, .044)], 16, (False, False)), 'skin', leg())
        part(limb([(X(.109), .262, -.010, .058), (X(.109), .25, -.010, .060), (X(.11), .18, -.008, .050), (X(.11), .10, -.006, .050)], 14, (True, False)), 'cream', leg(), 0)
        for y in (.225, .238): part(limb([(X(.109), y - .004, -.010, .0605), (X(.109), y + .004, -.010, .0610)], 14, (False, False)), 'stripe', f'shin{k}')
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
        sole(0, .030, .006, 'cream'); sole(.0, .012, .009, 'stripe')
        part(loft([(cx, .026, .028, .050, .128), (cx, .045, .028, .053, .130), (cx, .066, .018, .050, .118, -.10), (cx, .088, .000, .046, .094, -.28), (cx, .112, -.020, .044, .070, -.22), (cx, .145, -.028, .046, .058, -.10), (cx, .152, -.028, .042, .053, -.10), (cx, .135, -.026, .036, .046, -.10)], 22, 2.5, (True, False)), 'shoe', f, 1)
        part(blob(cx, .050, .118, .047, .030, .040, 16, 8), 'cream', f)
        for i in range(4):
            z = .085 - i * .024; y = .083 + i * .014
            part(limb([(cx - .026, y - .004, z), (cx, y + .006, z + .004), (cx + .026, y - .004, z)] and [(cx - .027, y - .006, z, .0045), (cx, y + .005, z + .003, .0045), (cx + .027, y - .006, z, .0045)], 6), 'cream', f)
        part(blob(cx + s * .044, .068, -.005, .010, .018, .045, 10, 6, rot=(-.25, 0, 0)), 'stripe', f)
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
        part(limb([(*sh, .052), (*(sh.lerp(up(0), .55) + Vector((0, .002, 0))), .062), (*up(.06), .064), (*up(.25), .062), (*up(.5), .066), (*up(.60), .069), (*up(.615), .066), (*up(.60), .062), (*up(.4), .055)], 20, (True, False)), 'sleeve', arm_w)
        part(limb([(*up(.35), .050), (*up(.7), .048), (*up(.92), .044), (*a[1], .043), (*lo(.12), .044), (*lo(.35), .045), (*lo(.7), .037), (*lo(1), .031), (*lo(1.08), .031)], 16, (False, True)), 'skin', arm_w)
        part(limb([(*lo(.72), .036), (*lo(.73), .043), (*lo(.80), .045), (*lo(.87), .043), (*lo(.88), .034)], 16, (False, False)), 'stripe', arm_w)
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
        jaw = 1 - .10 * smooth(.05, -1, t) if t < .05 else 1 - .05 * t
        q.x *= 1 + .10 * math.exp(-((t + .52) / .30) ** 2)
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
            lid.transform(Matrix.Translation(e)); part(lid, 'skin', 'head')
        pts = [on_face(s * (.024 + i * .0155), C.y + .082 + math.sin(i / 4 * math.pi) * .012 - i * .0012, .004) for i in range(5)]
        part(limb([(*p, r) for p, r in zip(pts, (.0060, .0095, .0100, .0082, .0040))], 8), 'hair', 'head')
    nose = on_face(0, C.y - .022, .006)
    part(blob(*nose, .0265, .0225, .0270, 16, 10), 'skin', 'head')
    for s in (-1, 1): part(blob(nose.x + s * .021, nose.y - .004, nose.z - .008, .0145, .0135, .0160, 12, 8), 'skin', 'head')
    part(limb([(*on_face(0, C.y + .035, -.002), .009), (*on_face(0, C.y + .005, .003), .013), (*nose, .016)], 10), 'skin', 'head')
    # Half smile, higher on one side
    m = [on_face(-.046 + i * .0165, C.y - .079 + (abs(i - 2.6) / 3) ** 2 * .013 + i * .0016, -.001) for i in range(7)]
    part(limb([(*p, r) for p, r in zip(m, (.0022, .0038, .0046, .0048, .0046, .0040, .0024))], 8), 'mouth', 'head')
    lip = [p + Vector((0, -.0095, .0005)) for p in m[1:6]]
    part(limb([(*p, r) for p, r in zip(lip, (.0035, .0068, .0078, .0068, .0035))], 8), 'lip', 'head')
    part(blob(*on_face(0, C.y - .119, .001), .017, .012, .008, 12, 6), 'hair', 'head')  # chin patch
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


MATS = {  # colour, roughness, bump recipe, seam highlights
    'skin': (SKIN, .52, 'skin'), 'ear': (SKIN, .5, 'skin'), 'jersey': (ORANGE, .78, 'mesh'), 'sleeve': (NAVY, .85, 'cloth'), 'cream': (CREAM, .8, 'cloth'), 'shorts': (NAVY, .8, 'cloth'),
    'stripe': ('#d8473d', .82, 'cloth'), 'shoe': ('#f2ece0', .45, 'leather'), 'eye': ('#fffdf6', .12, None), 'iris': ('#5a3318', .15, None), 'pupil': ('#15100f', .08, None),
    'glint': ('#ffffff', .1, None), 'hair': ('#231a1c', .9, 'curl'), 'fade': ('#33232080'[:7], .92, 'curl'), 'mouth': ('#4a1d1c', .5, None), 'lip': ('#7f463a', .4, None)}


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
    if bump == 'skin': add(noise(130, 3), .10, .002)
    if bump == 'leather': add(noise(95, 5), .3, .002); add(noise(18, 2), .25, .005)
    if bump == 'curl': add(noise(85, 2), 1.0, .008)
    if prev: Lk.new(prev, b.inputs['Normal'])
    return m


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    sc = bpy.context.scene
    build()
    used = list(MATS); mats = {k: material(k) for k in used}
    me = bpy.data.meshes.new('Dez'); whole = bmesh.new()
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
    ob = bpy.data.objects.new('Dez', me); sc.collection.objects.link(ob)
    for b in bones: ob.vertex_groups.new(name=b)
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
        bpy.ops.object.bake(type=kind, margin=6, **({'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {}))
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
    clip('idle', 120, lambda t: {**REST, 'at': (S(t) * .012, -.006 + Co(2 * t) * .003, 0), 'hips': (0, S(t) * .03, S(t) * .025), 'spine': (.02 + S(2 * t) * .012, 0, -S(t) * .03), 'chest': (S(2 * t + .5) * .022, 0, -S(t) * .012), 'head': (-.02 - S(2 * t) * .02, S(t) * .10, 0),
         'thighL': (-.02, .10, -S(t) * .025), 'thighR': (-.02, -.10, -S(t) * .025), 'upperarmL': (.03 + S(2 * t) * .02, 0, -.03), 'upperarmR': (.03 - S(2 * t) * .02, 0, .03), 'forearmR': (-.25 + S(2 * t) * .03, 0, 0)}, 5)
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
    clip('walk', 30, walk, 2)
    clip('wave', 45, lambda t: {**REST, 'chest': (0, 0, -.05), 'head': (0, 0, .06), 'upperarmR': (-.25, 0, 2.35), 'forearmR': (-.35, 0, .45 + S(3 * t) * .42), 'handR': (0, 0, S(3 * t - .7) * .25)}, 3)
    bpy.ops.object.mode_set(mode='OBJECT')
    src = os.path.join(HERE, 'out'); os.makedirs(src, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(src, 'dez.blend'), compress=True)
    glb = os.path.join(HERE, '..', 'src', 'assets', 'dez.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='WEBP', export_image_quality=88, export_skins=True, export_def_bones=False, export_tangents=False, export_vertex_color='NONE')
    print('dez.glb', os.path.getsize(glb) // 1024, 'kB')
    # Turntable stills for checking
    if '--shots' in sys.argv:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .2; sun.rotation_euler = (.8, .1, .6); sc.collection.objects.link(sun)
        world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (.6, .75, 1, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .8
        sc.cycles.samples = 12; sc.render.resolution_x, sc.render.resolution_y = 420, 700; sc.view_settings.view_transform = 'Standard'
        for tr in rig.animation_data.nla_tracks: tr.mute = tr.name != 'walk'
        for i, (loc, at, lens, fr) in enumerate((((1.0, -2.6, 1.25), (0, 0, .98), 42, 0), ((-2.7, -.2, 1.1), (0, 0, .98), 42, 7), ((.35, -1.0, 1.72), (0, 0, 1.68), 58, 0))):
            sc.frame_set(fr); cam.location = loc; cam.data.lens = lens; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(src, f'dez{i}.png'); bpy.ops.render.render(write_still=True)


main()
