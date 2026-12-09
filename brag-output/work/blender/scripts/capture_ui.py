"""
Capture Deliverable A: 1920x1080 real Blender 5.3 UI window sequences (150 frames, 360-deg orbit)
with three pixel-registered shading passes per model: wire, solid, material.

Run inside our own Xvfb display (NEVER :99) via scripts/run_ui_capture.sh.

Usage:
  ... blender --factory-startup --window-geometry 0 0 1920 1080 --no-window-focus \
      --python brag-output/work/blender/scripts/capture_ui.py -- \
      --model skeleton [--preview]
"""
import bpy
import math
import os
import sys
import time
from mathutils import Vector, Matrix

NUM_FRAMES = 150
START_AZ_DEG = -38.0   # front-right 3/4 hero angle (+X facing models & symmetric crate)
ELEV_DEG = 16.0        # slight downward tilt
LENS_MM = 50.0
SHADING_PASSES = ('wire', 'solid', 'material')

# Models where the 3D viewport fills most of the viewport height (~78% height, bounded by width)
TARGET_HEIGHT_FILL = 0.78
TARGET_WIDTH_FILL = 0.84


def parse_args():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    preview = '--preview' in argv
    model = None
    if '--model' in argv:
        model = argv[argv.index('--model') + 1].strip()
    if not model:
        raise ValueError("Missing required --model <name>")
    return model, preview


def srgb_hex(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


def enhance_crate_material():
    """Apply faithful procedural painted honey-wood shader in memory (matching src/game/cast-crate.ts)."""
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

    vcol = nt.nodes.new('ShaderNodeVertexColor')
    vcol.layer_name = 'Color'

    hsv = nt.nodes.new('ShaderNodeHueSaturation')
    hsv.inputs['Hue'].default_value = 0.506
    hsv.inputs['Saturation'].default_value = 1.04
    hsv.inputs['Value'].default_value = 1.80
    nt.links.new(vcol.outputs['Color'], hsv.inputs['Color'])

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


def prepare_scene_in_memory(model_name):
    """Clean stray helper objects and apply in-memory material fidelity fixes (never saved)."""
    # Remove any old preview cameras/lights stored inside the .blend (e.g., skeleton.blend)
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT'):
            bpy.data.objects.remove(o, do_unlink=True)

    # Clear any stray animation data so stepping timeline frame 1..150 never moves the model
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data_clear()

    if model_name == 'bean':
        ink = bpy.data.objects.get('inkSphere')
        if ink:
            ink.hide_viewport = True
            ink.hide_render = True
    elif model_name == 'stickman':
        # Hide the 0.001-scaled expression marks inside the head so wireframe stays clean
        for o in bpy.data.objects:
            if o.type == 'MESH' and max(abs(s) for s in o.scale) < 0.01:
                o.hide_viewport = True
                o.hide_render = True
    elif model_name == 'octopus':
        mat = bpy.data.materials.get('jelly')
        if mat and mat.node_tree:
            p = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if p:
                p.inputs['Base Color'].default_value = (0.036, 0.292, 0.595, 1.0)
                p.inputs['Roughness'].default_value = 0.14
                if 'Coat Weight' in p.inputs:
                    p.inputs['Coat Weight'].default_value = 1.0
    elif model_name == 'crate':
        enhance_crate_material()
        # Rest the 86-px crate cleanly on the Z=0 grid floor (MODELS.md: origin at centre, sits 43 above ground)
        crate_obj = bpy.data.objects.get('crate')
        if crate_obj:
            crate_obj.location.z = 43.0

    # Color management for Material Preview
    sc = bpy.context.scene
    available_vt = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items]
    if 'Khronos PBR Neutral' in available_vt:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0.0
    sc.frame_start = 1
    sc.frame_end = NUM_FRAMES
    sc.frame_set(1)
    bpy.context.view_layer.update()


def visible_meshes():
    return [
        o for o in bpy.context.view_layer.objects
        if o.type == 'MESH' and not o.hide_viewport and not o.hide_get()
        and max(abs(s) for s in o.scale) >= 0.01
    ]


def collect_world_verts(meshes):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in meshes:
        eval_o = o.evaluated_get(depsgraph)
        me = eval_o.to_mesh()
        mw = eval_o.matrix_world
        for v in me.vertices:
            pts.append(mw @ v.co)
        eval_o.to_mesh_clear()
    return pts


def orbit_quat(az_rad, elev_rad):
    cam_dir = Vector((
        math.cos(elev_rad) * math.cos(az_rad),
        math.cos(elev_rad) * math.sin(az_rad),
        math.sin(elev_rad),
    )).normalized()
    return (-cam_dir).to_track_quat('-Z', 'Y')


def compute_viewport_framing(pts, region, rv3d, sp):
    """
    Solve exact view_location and view_distance using Blender's actual viewport perspective_matrix
    so the model fills most of the viewport height (~78%) without ever clipping width across 360 deg.
    """
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))

    step = max(1, len(pts) // 1200)
    sample = pts[::step]

    elev_rad = math.radians(ELEV_DEG)
    rv3d.view_perspective = 'PERSP'
    rv3d.view_location = center
    sp.lens = LENS_MM
    sp.clip_start = 1.0
    sp.clip_end = 10000.0

    angles = [math.radians(START_AZ_DEG + a) for a in range(0, 360, 10)]

    def max_extents(dist):
        rv3d.view_distance = dist
        mx_x = 0.0
        mx_y = 0.0
        for az in angles:
            rv3d.view_rotation = orbit_quat(az, elev_rad)
            rv3d.update()
            pm = rv3d.perspective_matrix
            for p in sample:
                v = pm @ Vector((p.x, p.y, p.z, 1.0))
                if v.w <= 1e-4:
                    return 99.0, 99.0
                nx = abs(v.x / v.w)
                ny = abs(v.y / v.w)
                if nx > mx_x:
                    mx_x = nx
                if ny > mx_y:
                    mx_y = ny
        return mx_x, mx_y

    lo, hi = 20.0, 4000.0
    for _ in range(30):
        mid = 0.5 * (lo + hi)
        mx_x, mx_y = max_extents(mid)
        if mx_y > TARGET_HEIGHT_FILL or mx_x > TARGET_WIDTH_FILL:
            lo = mid
        else:
            hi = mid
    return center, hi


class UICaptureRunner:
    def __init__(self, model_name, preview=False):
        self.model_name = model_name
        self.preview = preview
        self.repo_dir = os.getcwd()
        self.out_root = os.path.join(self.repo_dir, 'brag-output', 'work', 'blender', 'ui_preview' if preview else 'ui', model_name)
        self.frames = [0, 50, 100] if preview else list(range(NUM_FRAMES))
        self.phase = 'LOAD'
        self.pass_idx = 0
        self.frame_idx = 0
        self.t_start = time.time()
        self.meshes = []
        self.center = Vector((0, 0, 0))
        self.dist = 300.0
        self.win = None
        self.v3d_area = None
        self.v3d_region = None
        self.v3d_space = None
        self.rv3d = None

    def tag_all(self):
        for area in self.win.screen.areas:
            area.tag_redraw()

    def setup_ui_and_viewport(self):
        self.win = bpy.context.window_manager.windows[0]
        # Find 3D viewport and Properties editor
        for area in self.win.screen.areas:
            if area.type == 'VIEW_3D':
                self.v3d_area = area
                self.v3d_space = area.spaces.active
                self.rv3d = self.v3d_space.region_3d
                self.v3d_region = next(r for r in area.regions if r.type == 'WINDOW')
            elif area.type == 'PROPERTIES':
                # Show Material tab so real Blender material properties are visible on the right
                try:
                    area.spaces.active.context = 'MATERIAL'
                except Exception:
                    pass
            elif area.type == 'OUTLINER':
                # Expand all collections/objects nicely in Outliner
                try:
                    with bpy.context.temp_override(window=self.win, screen=self.win.screen, area=area,
                                                   region=next(r for r in area.regions if r.type == 'WINDOW')):
                        bpy.ops.outliner.show_hierarchy()
                except Exception:
                    pass

        sp = self.v3d_space
        ov = sp.overlay
        # Keep Blender's real viewport elements: grid floor, axes, axis gizmo, selection outline
        ov.show_overlays = True
        ov.show_floor = True
        ov.show_axis_x = True
        ov.show_axis_y = True
        ov.show_axis_z = False
        ov.grid_scale = 12.0   # proportioned cleanly to ~80-170 game-pixel models
        ov.show_outline_selected = True
        # Hide stray clutter that obscures the model
        ov.show_cursor = False
        ov.show_extras = False
        ov.show_relationship_lines = False
        ov.show_bones = False
        ov.show_object_origins = False
        ov.show_text = True
        ov.show_stats = False

        sp.show_gizmo = True
        sp.show_gizmo_navigate = True
        sp.show_gizmo_tool = False
        sp.show_gizmo_object_translate = False
        sp.show_gizmo_object_rotate = False
        sp.show_gizmo_object_scale = False
        sp.show_region_ui = False  # hide N-panel so 3D viewport stays wide and clean
        sp.show_region_toolbar = True
        sp.show_region_header = True
        sp.show_region_tool_header = True

        self.meshes = visible_meshes()
        pts = collect_world_verts(self.meshes)
        self.center, self.dist = compute_viewport_framing(pts, self.v3d_region, self.rv3d, sp)
        print(f"[UI] {self.model_name}: window={self.win.width}x{self.win.height} "
              f"v3d={self.v3d_region.width}x{self.v3d_region.height} "
              f"meshes={len(self.meshes)} center={tuple(round(c,1) for c in self.center)} dist={self.dist:.1f}")

    def apply_shading_pass(self, mode):
        sp = self.v3d_space
        sh = sp.shading
        vl = bpy.context.view_layer

        # Selection state: select meshes in wire and solid so the crisp orange Blender outline reads
        for o in vl.objects:
            o.select_set(False)
        if mode in ('wire', 'solid'):
            for o in self.meshes:
                o.select_set(True)
            if self.meshes:
                vl.objects.active = self.meshes[0]
        else:
            if self.meshes:
                vl.objects.active = self.meshes[0]

        if mode == 'wire':
            sh.type = 'WIREFRAME'
            sh.show_xray_wireframe = True
            sh.xray_alpha_wireframe = 0.55
            sh.wireframe_color_type = 'THEME'
        elif mode == 'solid':
            sh.type = 'SOLID'
            sh.light = 'STUDIO'
            sh.color_type = 'SINGLE'
            sh.single_color = (0.76, 0.76, 0.76)
            sh.show_cavity = True
            sh.cavity_type = 'BOTH'
            sh.cavity_ridge_factor = 1.15
            sh.cavity_valley_factor = 1.15
            sh.curvature_ridge_factor = 1.0
            sh.curvature_valley_factor = 1.0
            sh.show_shadows = True
            sh.shadow_intensity = 0.35
            sh.show_specular_highlight = True
        elif mode == 'material':
            sh.type = 'MATERIAL'
            sh.use_scene_lights = False
            sh.use_scene_world = False
            sh.studio_light = 'forest.exr'
            sh.studiolight_intensity = 0.68
            sh.studiolight_rotate_z = math.radians(35.0)
            sh.studiolight_background_alpha = 0.0

        os.makedirs(os.path.join(self.out_root, mode), exist_ok=True)
        self.tag_all()

    def set_orbit_frame(self, f):
        az = math.radians(START_AZ_DEG + 360.0 * f / NUM_FRAMES)
        elev = math.radians(ELEV_DEG)
        self.rv3d.view_perspective = 'PERSP'
        self.rv3d.view_location = self.center
        self.rv3d.view_distance = self.dist
        self.rv3d.view_rotation = orbit_quat(az, elev)
        self.rv3d.update()
        bpy.context.scene.frame_set(f + 1)
        self.tag_all()

    def tick(self):
        try:
            if self.phase == 'LOAD':
                blend_path = os.path.join(self.repo_dir, 'blender', 'models', self.model_name, f'{self.model_name}.blend')
                bpy.ops.wm.open_mainfile(filepath=blend_path, load_ui=False)
                prepare_scene_in_memory(self.model_name)
                self.phase = 'INIT_UI'
                return 0.35

            if self.phase == 'INIT_UI':
                self.setup_ui_and_viewport()
                self.pass_idx = 0
                self.phase = 'START_PASS'
                return 0.25

            if self.phase == 'START_PASS':
                if self.pass_idx >= len(SHADING_PASSES):
                    elapsed = time.time() - self.t_start
                    print(f"[UI] {self.model_name}: ALL PASSES COMPLETE in {elapsed:.2f}s")
                    bpy.ops.wm.quit_blender()
                    return None
                mode = SHADING_PASSES[self.pass_idx]
                self.apply_shading_pass(mode)
                self.frame_idx = 0
                self.set_orbit_frame(self.frames[0])
                self.phase = 'CAPTURE_FRAME'
                # Give EEVEE Material Preview extra time to compile shaders on first frame
                return 1.2 if mode == 'material' else 0.35

            if self.phase == 'SET_FRAME':
                f = self.frames[self.frame_idx]
                self.set_orbit_frame(f)
                self.phase = 'CAPTURE_FRAME'
                return 0.03

            if self.phase == 'CAPTURE_FRAME':
                mode = SHADING_PASSES[self.pass_idx]
                f = self.frames[self.frame_idx]
                out_path = os.path.join(self.out_root, mode, f'f_{f:03d}.png')
                with bpy.context.temp_override(window=self.win, screen=self.win.screen):
                    bpy.ops.screen.screenshot(filepath=out_path)
                self.frame_idx += 1
                if self.frame_idx >= len(self.frames):
                    print(f"[UI] {self.model_name}/{mode}: captured {len(self.frames)} frame(s)")
                    self.pass_idx += 1
                    self.phase = 'START_PASS'
                    return 0.1
                self.phase = 'SET_FRAME'
                return 0.005

        except Exception as e:
            import traceback
            traceback.print_exc()
            print(f"[UI] ERROR: {e}")
            bpy.ops.wm.quit_blender()
            return None


def main():
    model_name, preview = parse_args()
    runner = UICaptureRunner(model_name, preview=preview)
    bpy.app.timers.register(runner.tick, first_interval=0.5, persistent=True)


if __name__ == '__main__':
    main()
