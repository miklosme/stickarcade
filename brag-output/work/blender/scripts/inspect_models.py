import bpy
import os
from mathutils import Vector

REPO = os.getcwd()
MODELS = [
    'stickman', 'skeleton', 'octopus', 'sheep', 'bean', 'crate',
    'powerup-hp', 'powerup-shield', 'powerup-bonus', 'powerup-wheel',
]

print(f"Blender version: {bpy.app.version_string}")
try:
    import gpu
    print("GPU platform:", gpu.platform.renderer_get(), "|", gpu.platform.vendor_get(), "|", gpu.platform.version_get())
except Exception as e:
    print("GPU query error:", e)

for name in MODELS:
    path = os.path.join(REPO, 'blender', 'models', name, f'{name}.blend')
    bpy.ops.wm.open_mainfile(filepath=path)
    bpy.context.view_layer.update()
    print(f"\n=== {name} ({path}) ===")
    print("  Render engine:", bpy.context.scene.render.engine)
    objs = list(bpy.data.objects)
    print(f"  Objects ({len(objs)}):")
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    mesh_count = 0
    for o in objs:
        p = o.parent.name if o.parent else None
        vis = f"vh={o.hide_viewport},rh={o.hide_render},hs={o.hide_get()}"
        sc = tuple(round(x, 3) for x in o.scale)
        loc = tuple(round(x, 1) for x in o.matrix_world.translation)
        print(f"    {o.name:22s} type={o.type:8s} parent={str(p):16s} loc={loc} scale={sc} {vis}")
        if o.type == 'MESH' and not o.hide_render and not o.hide_viewport:
            mesh_count += 1
            for corner in o.bound_box:
                w = o.matrix_world @ Vector(corner)
                for i in range(3):
                    mn[i] = min(mn[i], w[i])
                    mx[i] = max(mx[i], w[i])
    if mesh_count:
        dims = mx - mn
        ctr = (mn + mx) / 2
        print(f"  World BBox: min={tuple(round(x,1) for x in mn)} max={tuple(round(x,1) for x in mx)} dims={tuple(round(x,1) for x in dims)} center={tuple(round(x,1) for x in ctr)}")
    print(f"  Materials ({len(bpy.data.materials)}):")
    for m in bpy.data.materials:
        imgs = []
        if m.use_nodes and m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image:
                    absp = bpy.path.abspath(n.image.filepath)
                    exists = os.path.exists(absp) if absp else False
                    imgs.append(f"{n.image.name}(packed={bool(n.image.packed_file)},exists={exists},path={n.image.filepath})")
        print(f"    {m.name}: imgs={imgs}")
    print(f"  Images ({len(bpy.data.images)}):")
    for img in bpy.data.images:
        absp = bpy.path.abspath(img.filepath)
        exists = os.path.exists(absp) if absp else False
        print(f"    {img.name}: packed={bool(img.packed_file)} exists={exists} path={img.filepath} absp={absp}")
