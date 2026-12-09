# Apply shiny, cartoony brushed/hammered metal materials (downscaled to 256x256 for the Skeleton,
# leaving the 512x512 shared textures untouched for powerup-wheel) and clean UVs to the Skeleton's
# sword and shield in blender/models/skeleton/skeleton.blend, save the .blend, and re-export
# skeleton-sword.glb and skeleton-shield.glb (leaving skeleton-body.glb, bone, grip, and all
# geometry, origins, sockets and transforms untouched).
#
# Run through the Blender MCP server:
#   REPO = '<repo>'; exec(open(REPO + '/blender/scripts/skeleton-metal.py').read())
import glob
import math
import os
import tempfile
import bpy

_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())

blend_dir = f'{_repo}/blender/models/skeleton'
blend_path = f'{blend_dir}/skeleton.blend'
bpy.ops.wm.open_mainfile(filepath=blend_path)

METAL_SIZE = 256
METAL_JPEG_QUALITY = 88


def load_packed_resized(src_rel, img_name, size=METAL_SIZE, is_normal=False, quality=METAL_JPEG_QUALITY):
    """Downscale a shared texture to `size`x`size` JPEG and pack it into the .blend so the
    Skeleton embeds smaller textures without altering the shared 512x512 files used by other models."""
    src = f'{_repo}/blender/textures/{src_rel}'
    if not os.path.exists(src):
        raise FileNotFoundError(src)
    # Remove any previous copy with the same datablock name so re-runs stay clean.
    old = bpy.data.images.get(img_name)
    if old is not None:
        bpy.data.images.remove(old)
    tmp_img = bpy.data.images.load(src, check_existing=False)
    if is_normal:
        tmp_img.colorspace_settings.name = 'Non-Color'
    tmp_img.scale(size, size)
    sc = bpy.context.scene
    old_fmt = sc.render.image_settings.file_format
    old_q = sc.render.image_settings.quality
    old_cm = sc.render.image_settings.color_mode
    try:
        with tempfile.TemporaryDirectory() as td:
            out_path = os.path.join(td, img_name)
            sc.render.image_settings.file_format = 'JPEG'
            sc.render.image_settings.quality = quality
            sc.render.image_settings.color_mode = 'RGB'
            tmp_img.file_format = 'JPEG'
            tmp_img.filepath_raw = out_path
            tmp_img.save()
            bpy.data.images.remove(tmp_img)
            img = bpy.data.images.load(out_path, check_existing=False)
            img.name = img_name
            if is_normal:
                img.colorspace_settings.name = 'Non-Color'
            img.pack()
            img.filepath = f'//{img_name}'
            return img
    finally:
        sc.render.image_settings.file_format = old_fmt
        sc.render.image_settings.quality = old_q
        sc.render.image_settings.color_mode = old_cm


metal_tex = load_packed_resized('shared/stylized-metal.jpg', 'stylized-metal-256.jpg', is_normal=False)
metal_norm = load_packed_resized('shared/stylized-metal-normal.jpg', 'stylized-metal-normal-256.jpg', is_normal=True)

# Update ONLY the three metal materials shared by sword & shield; leave `bone` and `grip` untouched.
material('steel', color='#e2e6eb', rough=0.18, metal=0.84, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.07)
material('steelPanel', color='#a8b0b9', rough=0.22, metal=0.85, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.09)
material('steelDark', color='#585f68', rough=0.26, metal=0.80, double_sided=True,
         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.07)

# Drop unused 512x512 external image datablocks so the .blend only carries the packed 256x256 maps.
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)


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
