"""
Render Deliverable B: 800x800 transparent EEVEE 360-degree turntables (90 frames, seamless loop)
for all 10 models in blender/models/<name>/<name>.blend.

Usage:
  WAYLAND_DISPLAY=blender-no-wayland ~/.local/bin/blender -b --factory-startup \
    --python brag-output/work/blender/scripts/render_turntable.py -- [--preview] [--models m1,m2,...]
"""
import bpy
import math
import os
import sys
import time
from mathutils import Vector, Euler, Matrix

ALL_MODELS = [
    'stickman',
    'skeleton',
    'octopus',
    'sheep',
    'bean',
    'crate',
    'powerup-hp',
    'powerup-shield',
    'powerup-bonus',
    'powerup-wheel',
]

# Hero starting Z-rotation (degrees) so frame 0 shows each model's front in a flattering 3/4 view.
# Camera sits on the -Y axis looking toward +Y.
START_YAW_DEG = {
    'stickman': -62.0,
    'skeleton': -58.0,
    'octopus': -32.0,
    'sheep': -55.0,
    'bean': -60.0,
    'crate': -32.0,
    'powerup-hp': 22.0,
    'powerup-shield': 20.0,
    'powerup-bonus': 22.0,
    'powerup-wheel': 22.0,
}

RES = 800
NUM_FRAMES = 90
ELEV_DEG = 14.0
LENS_MM = 50.0
SENSOR_MM = 36.0
TARGET_FILL = 0.85  # max projected extent across entire 360 deg turn = ~85% of frame (leaves ~7.5% clean margin)


def parse_args():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    preview = '--preview' in argv
    models = list(ALL_MODELS)
    if '--models' in argv:
        idx = argv.index('--models')
        models = [m.strip() for m in argv[idx + 1].split(',') if m.strip()]
    return preview, models


def srgb_hex(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


def enhance_crate_material():
    """Build a faithful Blender procedural painted honey-wood shader matching src/game/cast-crate.ts."""
    mat = bpy.data.materials.get('wood')
    if not mat:
        return
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.68
    bsdf.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.30
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    # Read authored vertex color ('Color') to preserve per-piece shade variation (frame/brace/boards/core)
    vcol = nt.nodes.new('ShaderNodeVertexColor')
    vcol.layer_name = 'Color'

    # Warm & lift the crate's .blend vertex colors into the game's honey-caramel palette (#ec9e58 / #f0a661 / #ad622e)
    hsv = nt.nodes.new('ShaderNodeHueSaturation')
    hsv.inputs['Hue'].default_value = 0.506
    hsv.inputs['Saturation'].default_value = 1.04
    hsv.inputs['Value'].default_value = 1.80
    nt.links.new(vcol.outputs['Color'], hsv.inputs['Color'])

    # Subtle broad hand-painted wood grain (low frequency, low contrast, per DESIGN.md)
    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (0.025, 0.025, 0.015)
    nt.links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])

    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'DIAGONAL'
    wave.wave_profile = 'SIN'
    wave.inputs['Scale'].default_value = 1.5
    wave.inputs['Distortion'].default_value = 2.4
    wave.inputs['Detail'].default_value = 1.0
    wave.inputs['Detail Scale'].default_value = 0.8
    nt.links.new(mapping.outputs['Vector'], wave.inputs['Vector'])

    grain_ramp = nt.nodes.new('ShaderNodeValToRGB')
    grain_ramp.color_ramp.elements[0].position = 0.15
    grain_ramp.color_ramp.elements[0].color = (0.85, 0.78, 0.72, 1.0)
    grain_ramp.color_ramp.elements[1].position = 0.85
    grain_ramp.color_ramp.elements[1].color = (1.12, 1.09, 1.03, 1.0)
    nt.links.new(wave.outputs['Fac'], grain_ramp.inputs['Fac'])

    mix_grain = nt.nodes.new('ShaderNodeMix')
    mix_grain.data_type = 'RGBA'
    mix_grain.blend_type = 'MULTIPLY'
    mix_grain.inputs[0].default_value = 0.45
    nt.links.new(hsv.outputs['Color'], mix_grain.inputs[6])
    nt.links.new(grain_ramp.outputs['Color'], mix_grain.inputs[7])

    # Warm crevice AO (miter grooves, recessed inner walls, X-brace contacts)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 14.0
    nt.links.new(mix_grain.outputs[2], ao.inputs['Color'])

    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.22
    ao_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.86
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ao_ramp.inputs['Fac'])

    mix_ao = nt.nodes.new('ShaderNodeMix')
    mix_ao.data_type = 'RGBA'
    mix_ao.blend_type = 'MIX'
    mix_ao.inputs[6].default_value = srgb_hex('#361507')
    nt.links.new(ao_ramp.outputs['Color'], mix_ao.inputs[0])
    nt.links.new(mix_grain.outputs[2], mix_ao.inputs[7])

    nt.links.new(mix_ao.outputs[2], bsdf.inputs['Base Color'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.035
    bump.inputs['Distance'].default_value = 0.3
    nt.links.new(wave.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])


def tweak_materials_for_game_fidelity(model_name):
    """Apply faithful runtime material tweaks from src/game/cast.ts / cast-crate.ts (in memory only)."""
    if model_name == 'crate':
        enhance_crate_material()
    elif model_name == 'octopus':
        mat = bpy.data.materials.get('jelly')
        if mat and mat.node_tree:
            p = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if p:
                # Match src/game/cast.ts sunlit cerulean jelly (0.036, 0.292, 0.595)
                p.inputs['Base Color'].default_value = (0.036, 0.292, 0.595, 1.0)
                p.inputs['Roughness'].default_value = 0.14
                if 'Coat Weight' in p.inputs:
                    p.inputs['Coat Weight'].default_value = 1.0
                if 'Coat Roughness' in p.inputs:
                    p.inputs['Coat Roughness'].default_value = 0.06
    elif model_name == 'bean':
        ink = bpy.data.objects.get('inkSphere')
        if ink:
            ink.hide_render = True
            ink.hide_viewport = True


def setup_world(scene):
    """Stage-inspired sky/horizon/ground studio environment (invisible in alpha, illuminates & reflects)."""
    w = bpy.data.worlds.new('_TurntableWorld')
    scene.world = w
    nt = w.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 0.42
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])

    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -0.55
    mr.inputs['From Max'].default_value = 0.85
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    e0 = ramp.color_ramp.elements[0]
    e0.position = 0.0
    e0.color = (0.46, 0.43, 0.36, 1.0)   # warm grass/terracotta ground bounce
    e1 = ramp.color_ramp.elements[1]
    e1.position = 0.46
    e1.color = (0.90, 0.91, 0.89, 1.0)   # bright sunlit horizon
    e2 = ramp.color_ramp.elements.new(0.92)
    e2.color = (0.50, 0.70, 0.92, 1.0)   # clear pale sky blue
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])


def add_area_light_irrad(coll, name, loc, target, size, irradiance, color):
    """
    Create a disk Area light with physically distance-compensated power so irradiance at `target`
    is independent of model scale (irradiance ~= power / (pi * r^2) on axis).
    """
    loc_v = Vector(loc)
    tgt_v = Vector(target)
    r = (tgt_v - loc_v).length
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'DISK'
    ld.size = size
    ld.energy = irradiance * math.pi * (r * r)
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    coll.objects.link(ob)
    ob.location = loc_v
    direction = tgt_v - loc_v
    ob.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return ob


def collect_visible_world_verts(objs):
    """Evaluate all visible mesh vertices in world space (excluding tiny 0.001 hidden mark specks)."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        if o.type != 'MESH' or o.hide_render or o.hide_viewport:
            continue
        if max(abs(s) for s in o.scale) < 0.01:
            continue
        eval_o = o.evaluated_get(depsgraph)
        me = eval_o.to_mesh()
        mw = eval_o.matrix_world
        for v in me.vertices:
            pts.append(mw @ v.co)
        eval_o.to_mesh_clear()
    return pts


def compute_turntable_framing(pts, model_name):
    """
    Compute center C and camera distance D so the model fills TARGET_FILL of the 800x800 frame
    at its widest/tallest projected extent across all 360 degrees of rotation.
    """
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))

    # Center horizontally on the exact midpoint of min/max (minimizes bounding radius during 360 deg turn)
    fill = 0.88 if model_name == 'skeleton' else TARGET_FILL

    rel = [p - center for p in pts]
    step = max(1, len(rel) // 1600)
    sample = rel[::step]

    elev = math.radians(ELEV_DEG)
    cam_dir = Vector((0.0, -math.cos(elev), math.sin(elev))).normalized()
    fwd = -cam_dir
    right = Vector((1.0, 0.0, 0.0))
    up = right.cross(fwd).normalized()

    tan_half_fov = (SENSOR_MM * 0.5) / LENS_MM
    rot_mats = [Matrix.Rotation(math.radians(a), 3, 'Z') for a in range(0, 360, 5)]

    def max_ndc(dist):
        cam_pos = cam_dir * dist
        m = 0.0
        for R in rot_mats:
            for v in sample:
                p = R @ v
                d = p - cam_pos
                z_depth = d.dot(fwd)
                if z_depth <= 1.0:
                    return 99.0
                nx = abs(d.dot(right)) / (z_depth * tan_half_fov)
                ny = abs(d.dot(up)) / (z_depth * tan_half_fov)
                if nx > m:
                    m = nx
                if ny > m:
                    m = ny
        return m

    lo, hi = 20.0, 4000.0
    for _ in range(34):
        mid = 0.5 * (lo + hi)
        if max_ndc(mid) > fill:
            lo = mid
        else:
            hi = mid
    return center, hi


def render_model(repo_dir, out_root, model_name, preview=False):
    blend_path = os.path.join(repo_dir, 'blender', 'models', model_name, f'{model_name}.blend')
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    bpy.context.view_layer.update()

    # Remove any pre-existing cameras or lights in the .blend (e.g. skeleton.blend)
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT'):
            bpy.data.objects.remove(o, do_unlink=True)

    tweak_materials_for_game_fidelity(model_name)

    model_objs = list(bpy.data.objects)
    pts = collect_visible_world_verts(model_objs)
    center, dist = compute_turntable_framing(pts, model_name)

    rig_coll = bpy.data.collections.new('_TurntableRig')
    bpy.context.scene.collection.children.link(rig_coll)

    pivot = bpy.data.objects.new('_TurntablePivot', None)
    rig_coll.objects.link(pivot)
    pivot.location = center
    bpy.context.view_layer.update()

    top_level = [o for o in model_objs if o.parent is None]
    for o in top_level:
        mw = o.matrix_world.copy()
        o.parent = pivot
        o.matrix_parent_inverse = pivot.matrix_world.inverted()
        o.matrix_world = mw

    pivot.location = Vector((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = RES
    sc.render.resolution_y = RES
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.compression = 15

    if hasattr(sc.eevee, 'taa_render_samples'):
        sc.eevee.taa_render_samples = 32
    if hasattr(sc.eevee, 'use_shadows'):
        sc.eevee.use_shadows = True

    available_vt = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items]
    if 'Khronos PBR Neutral' in available_vt:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0.0
    else:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0.1

    setup_world(sc)

    # Distance-scaled 3-point + dual rim studio lighting (identical irradiance across all 10 models!)
    s = dist / 200.0
    # 1. Warm Key (upper right front — matches DESIGN.md sun direction, clean toy speculars)
    add_area_light_irrad(rig_coll, '_Key', (145 * s, -155 * s, 195 * s), (0, 0, 0),
                         size=80 * s, irradiance=2.35, color=(1.0, 0.94, 0.83))
    # 2. Cool Sky Fill (soft, upper left front — lifts shadows to warm-light/cool-shadow 3:1 ratio)
    add_area_light_irrad(rig_coll, '_Fill', (-185 * s, -120 * s, 85 * s), (0, 0, 0),
                         size=210 * s, irradiance=0.68, color=(0.74, 0.87, 1.0))
    # 3. Warm Rim Left (upper left back — bright rim separating black rubber & steel from background)
    add_area_light_irrad(rig_coll, '_RimL', (-130 * s, 155 * s, 140 * s), (0, 0, 0),
                         size=85 * s, irradiance=2.20, color=(1.0, 0.91, 0.74))
    # 4. Crisp Rim Right (upper right back — completes glossy rim highlight)
    add_area_light_irrad(rig_coll, '_RimR', (125 * s, 145 * s, 115 * s), (0, 0, 0),
                         size=75 * s, irradiance=1.55, color=(1.0, 0.95, 0.86))
    # 5. Soft Ground Bounce (subtle warm under-fill so undersides keep rich colour)
    add_area_light_irrad(rig_coll, '_Bounce', (0, -60 * s, -180 * s), (0, 0, 0),
                         size=240 * s, irradiance=0.28, color=(0.96, 0.87, 0.74))

    cam_data = bpy.data.cameras.new('_Cam')
    cam_data.type = 'PERSP'
    cam_data.lens = LENS_MM
    cam_data.sensor_width = SENSOR_MM
    cam_data.clip_start = max(0.5, dist * 0.02)
    cam_data.clip_end = dist * 20.0
    cam = bpy.data.objects.new('_Cam', cam_data)
    rig_coll.objects.link(cam)
    elev = math.radians(ELEV_DEG)
    cam.location = Vector((0.0, -dist * math.cos(elev), dist * math.sin(elev)))
    cam.rotation_euler = (-cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam

    start_yaw = math.radians(START_YAW_DEG.get(model_name, -45.0))
    out_dir = os.path.join(out_root, 'turntable_preview' if preview else 'turntable', model_name)
    os.makedirs(out_dir, exist_ok=True)

    frames = [0] if preview else list(range(NUM_FRAMES))
    t0 = time.time()
    for f in frames:
        angle = start_yaw + (2.0 * math.pi * f / NUM_FRAMES)
        pivot.rotation_euler = Euler((0.0, 0.0, angle), 'XYZ')
        bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(out_dir, f'f_{f:03d}.png')
        bpy.ops.render.render(write_still=True)

    elapsed = time.time() - t0
    print(f"[TURNTABLE] {model_name}: {len(frames)} frame(s) rendered in {elapsed:.2f}s (dist={dist:.1f}, center={tuple(round(c,1) for c in center)})")


def main():
    preview, models = parse_args()
    repo_dir = os.getcwd()
    out_root = os.path.join(repo_dir, 'brag-output', 'work', 'blender')
    t_all = time.time()
    for m in models:
        render_model(repo_dir, out_root, m, preview=preview)
    print(f"[TURNTABLE] Done {len(models)} models in {time.time() - t_all:.2f}s")


if __name__ == '__main__':
    main()
