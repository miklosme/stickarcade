# Apply shiny, cartoony brushed/hammered metal materials and clean UVs to the Skeleton's sword
# and shield in blender/models/skeleton/skeleton.blend, save the .blend, and re-export
# skeleton-sword.glb and skeleton-shield.glb (leaving skeleton-body.glb, bone, grip, and all
# geometry, origins, sockets and transforms untouched).
#
# Run through the Blender MCP server:
#   REPO = '<repo>'; exec(open(REPO + '/blender/scripts/skeleton-metal.py').read())
import glob
import math
import os
import bpy

_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())

blend_dir = f'{_repo}/blender/models/skeleton'
blend_path = f'{blend_dir}/skeleton.blend'
bpy.ops.wm.open_mainfile(filepath=blend_path)

metal_tex = 'shared/stylized-metal.jpg'
metal_norm = 'shared/stylized-metal-normal.jpg'

# Update ONLY the three metal materials shared by sword & shield; leave `bone` and `grip` untouched.
material('steel', color='#e2e6eb', rough=0.18, metal=0.84, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.07)
material('steelPanel', color='#a8b0b9', rough=0.22, metal=0.85, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.09)
material('steelDark', color='#585f68', rough=0.26, metal=0.80, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.07)


def project_metal_uvs(obj, size, angle_deg):
    """Box-projected UVs with rotated XZ on Y-facing flats so brushed strokes sweep diagonally."""
    me = obj.data
    uv = _uv_layer(me).data
    rad = math.radians(angle_deg)
    c, s = math.cos(rad), math.sin(rad)
    for poly in me.polygons:
        n = poly.normal
        k = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if k == 1:
                u = (co.x * c - co.z * s) / size + 0.5
                v = (co.x * s + co.z * c) / size + 0.5
            elif k == 0:
                u = co.y / size + 0.5
                v = co.z / size + 0.5
            else:
                u = co.x / size + 0.5
                v = co.y / size + 0.5
            uv[li].uv = (u, v)


sword = bpy.data.objects['sword']
shield = bpy.data.objects['shield']
project_metal_uvs(sword, size=62.0, angle_deg=18.0)
project_metal_uvs(shield, size=76.0, angle_deg=-22.0)

try:
    bpy.ops.file.make_paths_relative()
except RuntimeError:
    pass
bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
for f in glob.glob(f'{blend_dir}/*.blend1'):
    os.remove(f)

export_part_alone(f'{blend_dir}/skeleton-sword.glb', sword)
export_part_alone(f'{blend_dir}/skeleton-shield.glb', shield)

print('skeleton-metal exported:',
      'sword tris=', tri_count([sword]), 'shield tris=', tri_count([shield]))
