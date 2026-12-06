# Save the open model's .blend and export its GLBs. Run in a separate execute_blender_code call
# after the build script (the exporter needs a context that read_homefile leaves empty):
#   MODEL = 'crate'; exec(open(<repo>/blender/scripts/export.py).read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
d = save_blend(MODEL)
export_glb(f'{d}/{MODEL}-body.glb', [bpy.data.objects[MODEL]])
bpy.ops.wm.save_mainfile()
import glob, os
for f in glob.glob(f'{d}/*.blend1'):
    os.remove(f)
print('exported', d, sorted(__import__('os').listdir(d)))
