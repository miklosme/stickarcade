# Save the open model's .blend and export its GLBs. Run in a separate execute_blender_code call
# after the build script (the exporter needs a context that read_homefile leaves empty):
#   MODEL = 'barn'; exec(open(<repo>/blender/scripts/export.py).read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
d = save_blend(MODEL)
if MODEL == 'windmill':
    tower, sock, wheel = (bpy.data.objects[n] for n in ('tower', 'socket_wheel', 'wheel'))
    export_glb(f'{d}/windmill-body.glb', [tower, sock])
    export_part_alone(f'{d}/windmill-wheel.glb', wheel)
elif MODEL in ('trees', 'cypresses', 'hedges', 'bushes'):
    # greenery: one root empty at the layer's origin with one child per plant
    root = bpy.data.objects[MODEL]
    export_glb(f'{d}/{MODEL}-body.glb', [root] + list(root.children_recursive))
else:
    export_glb(f'{d}/{MODEL}-body.glb', [bpy.data.objects[MODEL]])
bpy.ops.wm.save_mainfile()
import glob, os
for f in glob.glob(f'{d}/*.blend1'):
    os.remove(f)
print('exported', d, sorted(__import__('os').listdir(d)))
