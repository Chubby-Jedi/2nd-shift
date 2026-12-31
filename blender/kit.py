"""Small modelling kit on top of Blender's bmesh.

Everything is written in game coordinates (x east, y up, z south, metres) and turned
into Blender's z-up space at the very end. Colour lives on the vertices, so the whole
city needs only a handful of materials.
"""
import math, os, random
from contextlib import contextmanager
import bmesh, bpy
from mathutils import Matrix, Vector

rng = random.Random(7)
jit_rng = random.Random(8)  # for per-face and per-corner variation, so models with fewer faces still place everything the same
# The light version of the city, for far away and for slow machines: same shapes and colours, no bevels, fewer sides
LITE = bool(os.environ.get('LITE'))
OBJECTS = []
PART = 0  # counts pieces, so build.py can tell which faces belong together
_cur = None
_stack = [Matrix.Identity(4)]
CUT = 3.2 if LITE else 1.3      # big faces are split this fine so baked shading has somewhere to live


def rgb(c):
    if isinstance(c, str):
        c = c.lstrip('#')
        if len(c) == 3: c = ''.join(ch * 2 for ch in c)
        s = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in s)
    return tuple(c)


def mul(c, k):
    return tuple(min(1, v * k) for v in rgb(c))


def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Obj:
    def __init__(self, name, group, cast, cut):
        self.name, self.group, self.cast, self.cut = name, group, cast, cut
        self.verts, self.faces, self.cols, self.mats, self.flat, self.axis, self.part = [], [], [], [], [], [], []


@contextmanager
def obj(name, group='auto', cast=True, cut=CUT):
    global _cur
    before, _cur = _cur, Obj(name, group, cast, cut)
    OBJECTS.append(_cur)
    try:
        yield _cur
    finally:
        _cur = before


@contextmanager
def at(x=0, y=0, z=0, ry=0, rx=0, rz=0, s=1):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
    m = m @ (Matrix.Diagonal((*s, 1)) if isinstance(s, tuple) else Matrix.Scale(s, 4))
    _stack.append(_stack[-1] @ m)
    try:
        yield
    finally:
        _stack.pop()


def emit(bm, color, mat='solid', flat=False, jit=0.0, cut=None):
    """color: hex, linear rgb, or fn(centre, normal) in local space. jit: random brightness per face."""
    fn = color if callable(color) else None
    base = None if fn else rgb(color)
    m = _stack[-1]
    layer = bm.faces.layers.float_vector.new('c')
    bm.normal_update()
    for f in bm.faces:
        c = rgb(fn(f.calc_center_median(), f.normal)) if fn else base
        if jit:
            c = mul(c, 1 + jit_rng.uniform(-jit, jit))
        f[layer] = c
    bm.transform(m)
    if m.determinant() < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    spread = sorted(max(v.co[i] for v in bm.verts) - min(v.co[i] for v in bm.verts) for i in range(3)) if bm.verts else [0, 0, 0]
    if LITE and _cur.group in ('auto', 'mid', 'park', 'ground') and (spread[2] < .13 or spread[2] < .36 and spread[1] < .07):
        bm.free(); return  # specks: the light version is for far away and for slow machines
    global PART
    PART += 1
    size = cut or _cur.cut
    if LITE and size < CUT: size = max(.9, size * 1.25) if _cur.group in ('apt', 'shop') else max(1.4, size * 2)
    spread = [max(v.co[i] for v in bm.verts) - min(v.co[i] for v in bm.verts) for i in range(3)]
    axis = spread.index(max(spread))  # wood grain runs the long way
    for axis in range(3):
        lo = min(v.co[axis] for v in bm.verts)
        hi = max(v.co[axis] for v in bm.verts)
        if hi - lo <= size * 1.15:
            continue
        n = int(math.ceil((hi - lo) / size))
        no = Vector((0, 0, 0)); no[axis] = 1
        for i in range(1, n):
            co = Vector((0, 0, 0)); co[axis] = lo + (hi - lo) * i / n
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    off = len(_cur.verts)
    bm.verts.index_update()
    _cur.verts += [v.co.copy() for v in bm.verts]
    for f in bm.faces:
        _cur.faces.append([off + v.index for v in f.verts])
        _cur.cols.append(tuple(f[layer]))
        _cur.mats.append(mat)
        _cur.flat.append(flat)
        _cur.axis.append(axis)
        _cur.part.append(PART)
    bm.free()


def bevel(bm, r, seg=1, edges=None, angle=0.5):
    if r <= 0:
        return
    bm.normal_update()
    e = edges if edges is not None else [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > angle]
    bmesh.ops.bevel(bm, geom=e, offset=r, offset_type='OFFSET', segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)


def _pre(bm, x, y, z, rot):
    m = Matrix.Translation((x, y, z))
    if rot:
        m = m @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z')
    bm.transform(m)


def box(x, y, z, w, h, d, color, mat='solid', r=0.0, seg=1, rot=None, taper=None, top_only=False, facing=False, **k):
    """Centre x/z, bottom y. taper: scale of the top face (sx, sz). facing: a thin thing on a wall, so the light version only keeps the side you look at."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
        if taper and v.co.y > 0:
            v.co.x *= taper[0]; v.co.z *= taper[1]
    if facing and LITE: bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < d * .49], context='FACES')
    if r and r < .05 and (_stack[-1] @ Vector((x, y, z))).y > 6:
        r = 0  # nobody can see a 2 cm bevel four floors up
    if LITE and r < .12: r = 0
    if r:
        r = min(r, w * .49, h * .49, d * .49)
        bevel(bm, r, seg, [e for e in bm.edges if not top_only or all(v.co.y > 0 for v in e.verts)])
    _pre(bm, x, y + h / 2, z, rot)
    emit(bm, color, mat, **k)


def span(x0, x1, y0, y1, z0, z1, color, mat='solid', **k):
    box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color, mat, **k)


def lathe(x, y, z, profile, color, mat='solid', n=16, rot=None, cap=True, **k):
    """Spin a list of (radius, height) around y."""
    if LITE: n = max(5, round(n * .55))
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        rings.append([bm.verts.new((math.cos(i / n * math.tau) * r, h, math.sin(i / n * math.tau) * r)) for i in range(n)] if r > 1e-5 else [bm.verts.new((0, h, 0))])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1: bm.faces.new((a[i], b[0], a[j]))
            else: bm.faces.new((a[i], b[i], b[j], a[j]))
    if cap:
        if len(rings[0]) > 1: bm.faces.new(rings[0])
        if len(rings[-1]) > 1: bm.faces.new(rings[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    elif profile[-1][0] - profile[0][0] > abs(profile[-1][1] - profile[0][1]):
        bmesh.ops.reverse_faces(bm, faces=bm.faces)  # an open disc faces up
    _pre(bm, x, y, z, rot)
    emit(bm, color, mat, **k)


def cyl(x, y, z, r_top, r_bot, h, color, mat='solid', n=14, r=0.0, rot=None, **k):
    p = [(r_bot, 0), (r_top, h)]
    if r:
        p = [(r_bot - r, 0), (r_bot, r), (r_top, h - r), (r_top - r, h)]
    if rot:  # turn about the middle, like box
        p = [(a, b - h / 2) for a, b in p]
        y += h / 2
    lathe(x, y, z, p, color, mat, n, rot, **k)


def ball(x, y, z, r, color, mat='solid', sub=2, scale=(1, 1, 1), noise=0.0, flat=False, rot=None, few=0, **k):
    """few: anything but 0 leaves it out of the light version."""
    if LITE and few: return
    bm = bmesh.new()
    if LITE: sub = max(1, sub - 1)
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts:
        q = 1 + jit_rng.uniform(-noise, noise)
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) * q
    _pre(bm, x, y, z, rot)
    emit(bm, color, mat, flat=flat, **k)


def tube(points, r, color, mat='solid', n=7, r_end=None, closed=False, **k):
    """A pipe along a list of points."""
    if LITE: n = max(3, round(n * .55))
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    rings = []
    up = Vector((0, 1, 0))
    for i, p in enumerate(pts):
        a = pts[(i - 1) % len(pts)] if closed or i else p
        b = pts[(i + 1) % len(pts)] if closed or i < len(pts) - 1 else p
        t = (b - a).normalized()
        ref = up if abs(t.dot(up)) < .95 else Vector((1, 0, 0))
        s = t.cross(ref).normalized()
        u = s.cross(t)
        rad = r if r_end is None else r + (r_end - r) * i / max(1, len(pts) - 1)
        rings.append([bm.verts.new(p + (s * math.cos(j / n * math.tau) + u * math.sin(j / n * math.tau)) * rad) for j in range(n)])
    for a, b in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else []):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if not closed:
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    emit(bm, color, mat, **k)


def ring(x, y, z, big, small, color, mat='solid', n=20, m=7, rot=None, arc=1.0, **k):
    cnt = max(3, int(n * arc))
    pts = [(math.cos(i / n * math.tau) * big, 0, math.sin(i / n * math.tau) * big) for i in range(cnt + (0 if arc >= 1 else 1))]
    with at(x, y, z, *( (rot[1], rot[0], rot[2]) if rot else (0, 0, 0))):
        tube(pts, small, color, mat, m, closed=arc >= 1, **k)


def extrude(poly, depth, color, mat='solid', r=0.0, seg=1, x=0, y=0, z=0, rot=None, shape=None, **k):
    """A 2D (x, y) outline pushed out along z, centred. shape(v): optional per-vertex tweak at the end."""
    bm = bmesh.new()
    a = [bm.verts.new((px, py, -depth / 2)) for px, py in poly]
    b = [bm.verts.new((px, py, depth / 2)) for px, py in poly]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if r and not LITE:
        bevel(bm, r, seg, angle=.45)
    big = [f for f in bm.faces if len(f.verts) > 4]
    if big:
        bmesh.ops.triangulate(bm, faces=big)
    if shape:
        for v in bm.verts: shape(v.co)
    _pre(bm, x, y, z, rot)
    emit(bm, color, mat, **k)


def grad(low, high, y0, y1, sky=0.0):
    """Colour that changes with height; sky adds light to upward faces."""
    def f(c, n):
        t = max(0, min(1, (c.y - y0) / (y1 - y0)))
        out = mix(low, high, t)
        return mul(out, 1 + sky * max(0, n.y)) if sky else out
    return f
