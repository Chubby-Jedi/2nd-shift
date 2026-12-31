"""Builds the whole city in Blender, bakes soft shading into it, and exports one GLB for the game.

  python blender/build.py [--fast]     (Python with the `bpy` package, or: blender -b -P blender/build.py)
"""
import json, math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import kit
from kit import obj, at, rng, OBJECTS, LITE
import props, buildings, interiors, ground, hands

FAST = '--fast' in sys.argv
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
log = lambda *a: print(f'{time.time() - T0:6.1f}s', *a, flush=True)
L = json.load(open(os.path.join(HERE, '..', 'src', 'world', 'layout.json')))


def height(x, z):
    return 0 if abs(z) < 4 or 22 < x < 30 else .15


ground.ground()
ground.court_gear()
indoor = {'gumball', 'wetfloor', 'rack'}
for i, p in enumerate(L['props']):
    t = p['type']
    with obj(f"{t}.{i:03d}", 'shop' if t in indoor else 'signsShop' if t == 'aboard' else 'auto', cast=t not in indoor):
        with at(p['x'], height(p['x'], p['z']), p['z'], p.get('turn', 0) * math.pi / 2):
            props.BUILDERS[t](p, i)
for i, f in enumerate(L['fences']):
    vertical = 'z0' in f
    with obj(f'fence.{i:02d}'):
        a, b = (f['z0'], f['z1']) if vertical else (f['x0'], f['x1'])
        flip = (f['x'] > 0) if vertical else (f['z'] > 0)  # posts on the far side
        x, z, ry = (f['x'], a if flip else b, -math.pi / 2 if flip else math.pi / 2) if vertical else ((b, f['z'], math.pi) if flip else (a, f['z'], 0))
        with at(x, .13, z, ry): props.fence(b - a, i, f.get('green', False))
for i, b in enumerate(L['barriers']):
    with obj(f'barrier.{i}'):
        with at(b['x'], 0, b['z'], math.pi / 2 if b.get('vertical') else 0): props.barrier()
for b in L['buildings']:
    with obj(b['id']):
        buildings.building(b)
        if b.get('escape'): buildings.fire_escape(b['escape'], b['z1'], b['floors'])
    with obj(f"{b['id']} sign", f"signs{b['id']}"): buildings.signs(b)
with obj('Shop sign', 'signsShop'):
    with at(0, 0, -7.88): buildings.blade('Moon', -7.75, 3.45, '#22304a', '#f2b632')
interiors.apartment()
interiors.gear()
interiors.store()
with obj('Skyline', 'sky', cast=False, cut=6):
    i = 0
    k = 0
    while -56 + k * 9.4 <= 56:
        x = -56 + k * 9.4; k += 1
        if abs(x - 26) > 7: spots = ((x, -33, 8, 7), (x, 41, 8, 8))
        else: spots = ((x, -58, 9, 6), (x, 62, 9, 6))
        for s in spots: buildings.tower(*s, i); i += 1
    for s in (-1, 1):
        for z in (-22, -12, 12, 22): buildings.tower(s * 53, z, 8, 8.5, i); i += 1
        buildings.tower(s * 74, 0, 8, 12, i); i += 1
# Loose parts the game moves by itself: modelled at the origin
with obj('part_door', 'part_door', cast=True):
    kit.box(.53, .01, 0, 1.06, 2.28, .07, '#dda12f', r=.012)
    for s in (-1, 1):
        for y, h in ((.2, .62), (.98, .5), (1.62, .5)):
            for x in (.29, .77): kit.box(x, y, s * .034, .38, h, .02, kit.mul('#dda12f', .82), r=.01); kit.box(x, y + .05, s * .04, .28, h - .1, .022, kit.mul('#dda12f', 1.06), r=.012)
        kit.lathe(.95, 1.08, s * .035, [(.045, 0), (.04, .012), (.015, .02), (.015, .05), (.045, .07), (.04, .1), (0, .11)], '#f2c14b', n=12, rot=(s * math.pi / 2, 0, 0))
    kit.ball(.53, 1.55, .045, .022, '#f2c14b', sub=1)
with obj('part_pigeon', 'part_pigeon', cast=True): props.pigeon()
hands.parts()

tris = sum(len(f) - 2 for o in OBJECTS for f in o.faces)
log(f'{len(OBJECTS)} objects, {tris} triangles before bake')
if '--stats' in sys.argv:
    from collections import Counter
    c = Counter()
    for o in OBJECTS: c[o.name.split('.')[0]] += sum(len(f) - 2 for f in o.faces)
    print(c.most_common(40)); raise SystemExit

# ---- Two faces in the same place flicker. Push the smaller piece of each pair out by a hair. ----
def separate():
    from collections import defaultdict
    moved = 0
    planes = defaultdict(list)
    for k, o in enumerate(OBJECTS):
        if o.group in ('sky', 'seams') or o.group.startswith('part'): continue
        for i, f in enumerate(o.faces):
            vs = [o.verts[v] for v in f]
            n = (vs[1] - vs[0]).cross(vs[2] - vs[0])
            if n.length < 1e-9: continue
            n.normalize()
            ax = max(range(3), key=lambda a: abs(n[a]))
            if abs(n[ax]) < .9999: continue
            u, w = [a for a in range(3) if a != ax]
            us, ws = [v[u] for v in vs], [v[w] for v in vs]
            planes[ax, 1 if n[ax] > 0 else -1, round(vs[0][ax] * 500)].append((min(us), max(us), min(ws), max(ws), o.part[i], k, f))
    for (ax, way, _), fs in planes.items():
        size, touching, faces = defaultdict(float), defaultdict(set), defaultdict(list)
        for f in fs: size[f[4]] += (f[1] - f[0]) * (f[3] - f[2]); faces[f[4]].append(f)
        fs.sort(key=lambda f: f[0])
        for i, a in enumerate(fs):
            for b in fs[i + 1:]:
                if b[0] >= a[1] - .006: break
                if a[4] != b[4] and min(a[1], b[1]) - b[0] > .006 and min(a[3], b[3]) - max(a[2], b[2]) > .006: touching[a[4]].add(b[4]); touching[b[4]].add(a[4])
        level = {}
        for p in sorted(touching, key=lambda p: (-size[p], p)):
            taken = {level[q] for q in touching[p] if q in level}
            level[p] = next(n for n in range(99) if n not in taken)
            if not level[p]: continue
            moved += 1
            for k, v in {(f[5], v) for f in faces[p] for v in f[6]}: OBJECTS[k].verts[v][ax] += way * level[p] * .004
    return moved


log(separate(), 'pieces nudged apart')

# ---- Normals: area weighted within smooth areas, so bevels catch light and flats stay flat ----
def corner_normals(o):
    vs = o.verts
    fn, fa = [], []
    for f in o.faces:
        n = Vector((0, 0, 0))
        for i in range(1, len(f) - 1): n += (vs[f[i]] - vs[f[0]]).cross(vs[f[i + 1]] - vs[f[0]])
        a = n.length
        fn.append(n / a if a > 1e-12 else Vector((0, 1, 0))); fa.append(a)
    by = [[] for _ in vs]
    for i, f in enumerate(o.faces):
        for v in f: by[v].append(i)
    out = []
    for i, f in enumerate(o.faces):
        if o.flat[i]: out.append([fn[i]] * len(f)); continue
        c = []
        for v in f:
            n = Vector((0, 0, 0))
            for j in by[v]:
                if fn[j].dot(fn[i]) > .62 and not o.flat[j]: n += fn[j] * fa[j]
            c.append(n.normalized() if n.length > 1e-12 else fn[i])
        out.append(c)
    return out

NORMALS = [corner_normals(o) for o in OBJECTS]
log('normals')

# ---- Ambient occlusion: how much sky each corner can see ----
allv, allp = [], []
for o in OBJECTS:
    if o.group.startswith('part'): continue
    off = len(allv); allv += o.verts; allp += [[off + i for i in f] for f in o.faces]
TREE = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
# Loose furniture is shaded by itself and the floor it stands on, because it can stand anywhere
LOOSE = {}
for k, o in enumerate(OBJECTS):
    if o.name.startswith('Apartment furniture.'):
        n = len(o.verts)
        LOOSE[k] = BVHTree.FromPolygons(list(o.verts) + [Vector(p) for p in ((-9, 0, -9), (-9, 0, 9), (9, 0, 9), (9, 0, -9))], [list(f) for f in o.faces] + [[n, n + 1, n + 2, n + 3]], epsilon=0.0)
FACADES = {b['id'] for b in L['buildings']}  # short reach: sills and shutters should smudge, not blacken
RAYS = 10 if FAST else 24 if LITE else 40
DIRS = []
for i in range(RAYS):
    u = (i + .5) / RAYS; a = i * 2.399963
    r = math.sqrt(u); DIRS.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))

def bake(k):
    o = OBJECTS[k]
    tree = LOOSE.get(k, TREE)
    if o.group == 'sky' or o.group.startswith('part') and k not in LOOSE: return [[1.0] * len(f) for f in o.faces]
    reach = 1.5 if o.group in ('apt', 'shop') or k in LOOSE else 1.0 if o.name in FACADES else 2.6
    seen, out = {}, []
    def look(p, n):
        """Is this spot inside something solid? From in there you'd see the backs of its walls. Being tucked into a corner isn't enough."""
        t = n.orthogonal().normalized(); b = n.cross(t); start = p + n * .004; backs = 0
        for dx, dy, dz in DIRS[::3]:
            way = t * dx + b * dy + n * dz
            hit = tree.ray_cast(start, way, .5)
            if hit[0] is None: return False
            backs += hit[1].dot(way) > 0
        return backs * 2 > len(DIRS[::3])
    for f, ns in zip(o.faces, NORMALS[k]):
        row = []
        mid = sum((o.verts[v] for v in f), Vector()) / len(f)
        if mid.y < -.02 and ns[0].y < -.7 or not (ns[0].y > .5 and (o.group in ('ground', 'seams') or 'loor' in o.name)) and look(mid, ns[0]) and all(look(o.verts[v].lerp(mid, .12), ns[0]) for v in f):
            out.append(None); continue  # buried inside something else
        for v, n in zip(f, ns):
            p = o.verts[v]
            d = (mid - p).length  # sample a little in from the corner, so trim touching an edge can't blacken a whole panel
            if d > 1e-6: p = p.lerp(mid, min(.25, .13 / d))
            key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in seen:
                t = n.orthogonal().normalized(); b = n.cross(t); start = p + n * .015; dark = 0
                for dx, dy, dz in DIRS:
                    hit = tree.ray_cast(start, t * dx + b * dy + n * dz, reach)
                    if hit[0] is not None: dark += 1 - hit[3] / reach
                seen[key] = 1 - dark / RAYS
            row.append(seen[key])
        if LITE and o.name in FACADES and max((o.verts[f[i]] - o.verts[f[i - 1]]).length for i in range(len(f))) > .8:
            row = [1 - (1 - a) * .38 for a in row]  # these walls only have shading at their corners, all four of them under a sill or beside trim. Taken as they are, the whole panel goes dark
        out.append(row)
    return out

import multiprocessing as mp
order = sorted(range(len(OBJECTS)), key=lambda k: -len(OBJECTS[k].faces))
pool = mp.get_context('fork').Pool(min(4, os.cpu_count()))
AO = dict(zip(order, pool.map(bake, order, chunksize=1)))
pool.close(); pool.join()
log('ambient occlusion baked,', sum(len(f) - 2 for k, o in enumerate(OBJECTS) for f, a in zip(o.faces, AO[k]) if a), 'visible triangles')

if '--seams' in sys.argv:  # faces of different colours lying on top of each other flicker. List them, then nudge one.
    from collections import defaultdict
    planes = defaultdict(list)
    for k, o in enumerate(OBJECTS):
        if o.group == 'sky' or o.group.startswith('part'): continue
        for i, f in enumerate(o.faces):
            if AO[k][i] is None: continue
            vs = [o.verts[v] for v in f]
            n = (vs[1] - vs[0]).cross(vs[2] - vs[0])
            if n.length < 1e-9: continue
            n.normalize()
            ax = max(range(3), key=lambda a: abs(n[a]))
            if abs(n[ax]) < .9999: continue
            u, w = [a for a in range(3) if a != ax]
            us, ws = [v[u] for v in vs], [v[w] for v in vs]
            planes[ax, n[ax] > 0, round(vs[0][ax] * 500)].append((min(us), max(us), min(ws), max(ws), o.name, o.cols[i], vs[0][ax]))
    found = defaultdict(lambda: [0, None])
    for (ax, up, _), fs in planes.items():
        fs.sort(key=lambda f: f[0])
        for i, a in enumerate(fs):
            for b in fs[i + 1:]:
                if b[0] >= a[1] - .002: break
                wide, high = min(a[1], b[1]) - b[0], min(a[3], b[3]) - max(a[2], b[2])
                if wide < .003 or high < .003 or sum(abs(p - q) for p, q in zip(a[5], b[5])) < .03: continue
                key = (a[4].split('.')[0], b[4].split('.')[0], 'xyz'[ax] + ('+' if up else '-'), round(a[6], 2))
                found[key][0] += wide * high; found[key][1] = found[key][1] or tuple(round(v, 2) for v in (b[0], max(a[2], b[2]), wide, high))
    for k, (area, where) in sorted(found.items(), key=lambda x: -x[1][0]): print(f'{area:7.3f} m2', *k, where)
    raise SystemExit

# ---- Surfaces: which texture each face wears ----
# One table per kind of object: surface name -> the colours made of it. A '*' entry catches the rest.
SURF = {d['name']: i for i, d in enumerate(json.load(open(os.path.join(HERE, '..', 'src', 'world', 'surfaces.json')))['list'])}
WOOD = '#8a5a3c #7a4d33 #b97b4b #a9704a #c08558 #9c6840 #6f4730 #b98658 #6e4327 #7a5138 #b87a42 #75503a #8f6a4a #a97c55 #c39a6b #ae7f54 #a06238 #a5744b #5c4a3d'
STEEL = '#aab3b9 #b7bcc0 #8b949b #6d7780 #59626b #596069 #7d868d #39424d #2f4858 #3b4a57 #6d7a86'
STONE = '#8d8578 #bdb5a6 #c6beaf #ddd5c6 #a79f90 #8f887a #c4bcae'
STREET = {'wood': WOOD, 'metal': STEEL + ' #3a7465 #466fa8 #dd4a3b #3a69ae #4d5963 #39735f #35607a #d94f43 #eeb02c', 'concrete': '#fff4e2 #fff0d8 ' + STONE, 'plaster': '#3a8683 #f3e8cf', 'gravel': '#6f6a68', 'fabric': '#ea7434'}
WALLS = {'concrete': '#fff0d8 #fff4e2 ' + STONE, 'gravel': '#6f6a68', 'wood': WOOD, 'metal': STEEL, 'fabric': '#eeb02c', 'paint': '#d9d5cb #dfe3e5', 'satin': '#35607a'}
TABLES = {
    'Apartment furniture': {'wood': WOOD, 'ceramic': '#fbf0dc #e9ecee #f3ead8 #eadabc', 'satin': '#62ada8 #478f8c #6dbab4 #2e4d4e', 'chrome': '#aab3b9 #f2c14b #e8b04a #b9835a #dfe7ea',
                            'fabric': '#bd5360 #d8707d #c95f3c #e8a23f #f6d28a #4f73bb #6f91d0 #e2a13c #f2b632 #35607a #fff8ea', 'sheer': '#3f8f8d'},
    'Fan blades': {'chrome': '*'},
    'Apartment shell': {'plaster': '#f1e0bf #fff6e2 #fffaf0 #fff4e2', 'brick': '#c9614c', 'chrome': '#b9835a'},
    'Floorboards': {'woodZ': '*'}, 'part_door': {'chrome': '#f2c14b', 'satin': '*'}, 'part_pigeon': {}, **{f'part_{n}': {} for n in hands.PARTS},
    'Mostly Open shell': {'plaster': '#3a8683 #f3e8cf', 'concrete': '#fff4e2 #bdb5a6 #8d8578', 'fabric': '#ea7434', 'metal': STEEL, 'chrome': '#f2b632'},
    'Shop floor': {'concrete': '#b9ad94', 'ceramic': '*'},
    'Shop shelves': {'paint': '#fff4e2 #c9bfa8 #8a8272 #d8cfb9 #3d8c89', 'ceramic': '*'},
    'Shop fridges': {'chrome': '#aab3b9', 'paint': '#35607a #c9d2d6', 'ceramic': '*'},
    'Shop counter': {'wood': WOOD + ' #b98a5e #8f6642', 'metal': STEEL, 'ceramic': '*'},
    'Roads': {'metal': '#575c67 #3f434d #6d7780 #2a2d36', 'asphalt': '*'}, 'Pavement': {'concrete': '*'},
    'Lots': {'grass': '#6fa352', 'gravel': '#978f81', 'asphalt': '#85827e #8d8a86 #6f7f92'},
    'Lawn': {'dirt': '#d9c79a #dcc99b', 'concrete': '#b3aa9a', 'plain': '#e59a35 #d9812c', 'grass': '#6da652 #86bd62'},
    'Court': {'court': '*'}, 'Hoops': {'metal': '#6d7a86', 'fabric': '#ffffff', 'paint': '*'},
    'fence': {'wood': '*'}, 'tree': {'concrete': '#a79f90', 'wood': '*'}, 'pole': {'metal': STEEL, 'wood': '*'},
    'rock': {'concrete': '*'}, 'pigeonbath': {'ceramic': '#6db8d8', 'concrete': '*'}, 'bags': {'rubber': '*'}, 'planter': {'dirt': '#4d3626', 'wood': '*'},
    'bench': {'metal': STEEL, 'wood': '*'}, 'picnic': {'ceramic': '#c9543f #fff4e2', 'wood': '*'}, 'pallets': {'wood': '*'},
    'crates': {'wood': WOOD + ' #bb8b59', 'ceramic': '*'}, 'cone': {'rubber': '*'}, 'barrier': {'metal': '#58616b', 'wood': '*'}, 'parksign': {'chrome': '#e8b04a', 'wood': '*'},
    'gumball': {'ceramic': '*'}, 'wetfloor': {'ceramic': '*'}, 'rack': {'metal': '#596069 #7d868d', 'ceramic': '*'}, 'ballrack': {'metal': '#2f4858', 'rubber': '*'},
    'bikerack': {'rubber': '#25262c #3a2c26', 'chrome': '#aab3b9 #cfd4d7', 'paint': '*'}, 'freezer': {'paint': '*'}, 'newsbox': {'metal': '*'}, 'mailbox': {'metal': '*'},
    'streetlight': {'metal': '*'}, 'trafficlight': {'metal': '*'}, 'dumpster': {'metal': '*'}, 'trash': {'metal': '*'}, 'hydrant': {'metal': '*'}, 'meter': {'metal': '*'},
}
CAR = {'rubber': '#25262c #1d1f26 #2b2f38', 'chrome': '#c3c8cb #d5d8da #cfd4d7 #dfe3e5 #e6e9ea #e9ecee #777d83', 'paint': '*'}
for t in ('car', 'van', 'hatch'): TABLES[t] = CAR
for b in L['buildings']:
    skin = {'brick': 'brick', 'siding': 'siding'}.get(b['style'], 'stucco')
    own = {skin: b['color'], 'satin': ' '.join(filter(None, (WALLS['satin'], b.get('door'), b.get('shutters'))))}
    if skin == 'siding': own.update(siding=b['color'] + ' #fff0d8 #fff4e2', concrete=STONE)
    TABLES[b['id']] = {**WALLS, **own}
TABLES['Dunmore ground floor'] = TABLES['Dunmore']


def chroma(c):
    m = max(c) + 1e-6
    return tuple(v / m for v in c)


def matcher(table):
    keys = [(chroma(kit.rgb(h)), max(kit.rgb(h)), name) for name, hs in table.items() if hs != '*' for h in hs.split()]
    rest = next((name for name, hs in table.items() if hs == '*'), None)
    memo = {}
    def find(c):
        k = tuple(round(v, 3) for v in c)
        if k not in memo:
            q, m = chroma(c), max(c)
            d, name = min(((sum(abs(a - b) for a, b in zip(q, h)) + .12 * abs(m - l), n) for h, l, n in keys), default=(9, None))
            memo[k] = name if d < (.04 if rest else .10) else rest or 'plain'
        return memo[k]
    return find


MATCH = {k: matcher(t) for k, t in TABLES.items()}
FALLBACK = matcher(STREET)


def surface(o, i):
    if o.mats[i] != 'solid' or o.group == 'sky': return 0
    name = (MATCH.get(o.name) or MATCH.get(o.name.split('.')[0]) or FALLBACK)(o.cols[i])
    if name == 'wood': name = 'wood' + 'XYZ'[o.axis[i]]
    return SURF[name]


# ---- Into Blender ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MATS = {}
for name, glow in (('solid', 0), ('foliage', 0), ('glassLit', .6), ('glassDark', 0), ('clear', 0), ('lamp', 1), ('glow', 1)):
    m = MATS[name] = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Color'
    nt.links.new(ca.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = .85
    if glow: nt.links.new(ca.outputs['Color'], bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = glow


def make(name, parts, mats):
    """parts: [(object index, face indices or None)]"""
    vs, fs, ns, cs, ms = [], [], [], [], []
    for k, idx in parts:
        o = OBJECTS[k]; remap = {}
        for i in (idx if idx is not None else range(len(o.faces))):
            if AO[k][i] is None: continue
            f = []
            for v in o.faces[i]:
                if v not in remap: remap[v] = len(vs); p = o.verts[v]; vs.append((p.x, -p.z, p.y))
                f.append(remap[v])
            if len(set(f)) < 3: continue
            fs.append(f); ms.append(mats.index(o.mats[i]))
            strength = {'glassLit': .25, 'glassDark': .45, 'clear': 0, 'lamp': 0, 'glow': 0, 'foliage': .5}.get(o.mats[i], .68)
            tag = (surface(o, i) * 8 + 4) / 255  # spaced out so 8-bit rounding cannot change it
            for n, a in zip(NORMALS[k][i], AO[k][i]):
                ns.append((n.x, -n.z, n.y))
                s = 1 - strength * (1 - a)
                cs += [o.cols[i][0] * s, o.cols[i][1] * s ** 1.12, o.cols[i][2] * s ** 1.04, tag]
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    for m in mats: me.materials.append(MATS[m])
    me.polygons.foreach_set('material_index', ms)
    me.polygons.foreach_set('use_smooth', [True] * len(fs))
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    if len(col.data) == len(cs) // 4: col.data.foreach_set('color', cs)
    else: raise SystemExit(f'{name}: corner count changed')
    me.color_attributes.active_color = col
    me.normals_split_custom_set(ns)
    return bpy.data.objects.new(name, me)


if LITE: OUTNAME = 'city-lite'
else: OUTNAME = 'city'
# 1) A tidy .blend to open and edit by hand: one object per thing
for k, o in enumerate(OBJECTS):
    if not o.faces or LITE: continue
    cname = {'ground': 'Ground', 'apt': 'Apartment', 'shop': 'Mostly Open', 'sky': 'Skyline', 'mid': 'Street'}.get(o.group, 'Parts' if o.group.startswith('part') else 'Street')
    c = bpy.data.collections.get(cname) or bpy.data.collections.new(cname)
    if c.name not in scene.collection.children: scene.collection.children.link(c)
    c.objects.link(make(o.name, [(k, None)], sorted(set(o.mats))))
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.7, .2, .6); scene.collection.objects.link(sun)
if not LITE: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'city.blend'), compress=True); log('saved city.blend')

# 2) The game export: merged by neighbourhood and material so it draws fast
for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)


def zone(k):
    o = OBJECTS[k]
    if o.group != 'auto': return o.group
    # Squares of the map about 17 m across, so whatever is behind you or past the fog isn't drawn
    x = sum(v.x for v in o.verts) / len(o.verts); z = sum(v.z for v in o.verts) / len(o.verts)
    return f'city{int((x + 60) // 17)}{int((z + 40) // 17)}'


bins = {}
if LITE:  # only the city itself: parts you hold or move are always close by
    keep = [k for k, o in enumerate(OBJECTS) if not o.group.startswith(('part', 'signs'))]  # signs are small, and useless once simplified: the game always shows the full ones
else: keep = list(range(len(OBJECTS)))
for k in keep:
    o = OBJECTS[k]
    if o.group == 'ground':  # split the ground so off-screen parts can be skipped
        for i, f in enumerate(o.faces):
            c = o.verts[f[0]]
            bins.setdefault((f"ground{int((c.x + 60) // 24)}{int((c.z + 40) // 24)}", False, o.mats[i]), {}).setdefault(k, []).append(i)
        continue
    if not o.faces: continue
    where = zone(k)
    for i, m in enumerate(o.mats):
        bins.setdefault((where, o.cast, m), {}).setdefault(k, []).append(i)
for (z, cast, m), parts in sorted(bins.items()):
    scene.collection.objects.link(make(f"{z}|{'cast' if cast else 'flat'}|{m}", list(parts.items()), [m]))
glb = os.path.join(OUT, f'{OUTNAME}-raw.glb')
def export(path, only):
    for o in scene.objects: o.select_set(only(o.name))
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True, export_normals=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_animations=False, export_apply=False)


ROOMS = ('apt|', 'shop|')
export(glb, lambda n: not n.startswith('seams'))
if LITE: export(os.path.join(OUT, 'rooms-lite-raw.glb'), lambda n: n.startswith(ROOMS))  # packed more gently: you stand right next to all of it
if LITE: export(os.path.join(OUT, 'city-seams-raw.glb'), lambda n: n.startswith('seams'))
log(f'{len(bins)} meshes, raw {os.path.getsize(glb) // 1024} kB')
