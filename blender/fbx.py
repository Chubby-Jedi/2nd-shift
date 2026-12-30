"""Export the art for Unity: python fbx.py city dez pilar vern   (run build.py and people.py first; they write out/*.blend)

Everything is read back and compared, so a broken export fails here and not in Unity.
"""
import bpy, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', 'unity', 'Assets', 'Art')
tris = lambda obs: sum(len(p.vertices) - 2 for o in obs if o.type == 'MESH' for p in o.data.polygons)
meshes = lambda: [o for o in bpy.data.objects if o.type == 'MESH']


def export(path, obs, **kw):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.hide_set(False); o.select_set(True)
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, apply_scale_options='FBX_SCALE_ALL', add_leaf_bones=False, path_mode='STRIP', embed_textures=False, **kw)


def reread(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)


def ids(obs):
    """Which surface ids are stored in the vertex colour alpha, and how many corners use each."""
    n = np.zeros(32, int)
    for o in obs:
        a = o.data.color_attributes[0]; c = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', c)
        n += np.bincount((np.round(c[3::4] * 255) / 8).astype(int), minlength=32)[:32]
    return n


def city():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'out', 'city.blend'))
    todo = {c.name: sorted(o.name for o in c.objects if o.type == 'MESH') for c in bpy.data.collections}
    for part, names in todo.items():
        if not names: continue
        bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'out', 'city.blend'))
        obs = [bpy.data.objects[n] for n in names]
        path = os.path.join(ART, 'City', part.replace(' ', '') + '.fbx')
        want, surf = tris(obs), ids(obs)
        export(path, obs, object_types={'MESH'}, colors_type='LINEAR', bake_anim=False)
        reread(path)
        assert tris(meshes()) == want and len(meshes()) == len(names) and (ids(meshes()) == surf).all(), part
        print(f'{part}: {len(names)} objects, {want} triangles, {(surf > 0).sum()} surface types, {os.path.getsize(path) // 1024} kB')


def person(who):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'out', f'{who}.blend'))
    path = os.path.join(ART, 'People', f'{who}.fbx')
    for name in ('colour', 'normal', 'orm'):
        im = bpy.data.images[name]
        if name == 'orm':  # Unity's packing: R metallic, G occlusion, B thinness (for skin glow), A smoothness
            w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(-1, 4)
            im = bpy.data.images.new('mask', w, h, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
            im.pixels.foreach_set(np.stack([a[:, 0] * 0, a[:, 0], a[:, 2], 1 - a[:, 1]], 1).ravel()); name = 'mask'
        im.file_format = 'PNG'; im.filepath_raw = os.path.join(ART, 'People', f'{who}_{name}.png'); im.save()
    obs = [o for o in bpy.data.objects if o.type == 'ARMATURE' or (o.type == 'MESH' and o.find_armature())]
    want = tris(obs), sorted(a.name for a in bpy.data.actions)
    export(path, obs, object_types={'ARMATURE', 'MESH'}, bake_anim=True, bake_anim_use_all_actions=True, bake_anim_use_nla_strips=False, use_tspace=True)
    reread(path)
    got = tris(meshes()), sorted(a.name.split('|')[-1] for a in bpy.data.actions)
    assert got == want, (got, want)
    print(f'{who}: {got[0]} triangles, clips {got[1]}, {os.path.getsize(path) // 1024} kB')


for what in sys.argv[1:]: city() if what == 'city' else person(what)
