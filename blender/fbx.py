"""Export the rigged characters for Unity: python fbx.py <who> ...  (run people.py first; it writes out/<who>.blend)"""
import bpy, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'unity', 'Assets', 'Art', 'People')
os.makedirs(OUT, exist_ok=True)
for who in sys.argv[1:]:
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'out', f'{who}.blend'))
    keep = [o for o in bpy.data.objects if o.type == 'ARMATURE' or (o.type == 'MESH' and o.find_armature())]
    assert keep, who
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.hide_set(False); o.select_set(True)
    path = os.path.join(OUT, f'{who}.fbx')
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, object_types={'ARMATURE', 'MESH'}, apply_scale_options='FBX_SCALE_ALL', add_leaf_bones=False,
        bake_anim=True, bake_anim_use_all_actions=True, bake_anim_use_nla_strips=False, bake_anim_force_startend_keying=True, path_mode='COPY', embed_textures=True, use_tspace=True)
    tris = sum(len(p.vertices) - 2 for o in keep if o.type == 'MESH' for p in o.data.polygons)
    clips = sorted(a.name for a in bpy.data.actions)
    # Read it back, so a broken export fails here and not in Unity.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    back = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    bones = sum(len(o.data.bones) for o in bpy.data.objects if o.type == 'ARMATURE')
    ims = [(i.name, tuple(i.size)) for i in bpy.data.images if i.size[0]]
    zs = [(o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == 'MESH' for v in o.data.vertices]
    print(f'{who}: triangles {tris} -> {back}, bones {bones}, height {max(zs) - min(zs):.2f} m, clips {clips} -> {sorted(a.name for a in bpy.data.actions)}, images {ims}, {os.path.getsize(path) // 1024} kB')
