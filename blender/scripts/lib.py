# Shared helpers for the prop build scripts (barn, windmill, ground, crate).
# Run through the Blender MCP server:  exec(open(<repo>/blender/scripts/<model>.py).read())
# Units: 1 = 1 sprite pixel. Blender +X right (facing), +Z up, -Y toward the game camera.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

REPO = '/home/miklosme/github/stickarcade-3D'


def reset():
    bpy.ops.wm.read_homefile(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'NONE'
    return sc


def srgb(h):
    """'#rrggbb' -> linear RGBA."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


def material(name, color='#ffffff', rough=0.6, metal=0.0, vcol=False, coat=0.0):
    """Principled material. vcol=True takes the base colour from the 'Color' attribute."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = srgb(color)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat:
        p.inputs['Coat Weight'].default_value = coat
    if vcol:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Color'
        nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    return m


def collection(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def obj_from_bm(name, bm, mat=None, coll=None, parent=None, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    if mat is not None:
        mats = mat if isinstance(mat, (list, tuple)) else [mat]
        for m in mats:
            me.materials.append(m)
    o.location = loc
    if parent:
        o.parent = parent
    for f in me.polygons:
        f.use_smooth = True
    return o


def empty(name, loc=(0, 0, 0), coll=None, parent=None, size=8):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = size
    (coll or bpy.context.scene.collection).objects.link(o)
    o.location = loc
    if parent:
        o.parent = parent
    return o


# ---------------------------------------------------------------- bmesh pieces

def bm_prism(bm, pts, y0, y1, bevel=0.0, segs=2, mat=0, axis='Y'):
    """Extrude the 2D polygon pts (x, z) from y0 to y1 (axis 'Y'), bevel its edges.
    Returns the new verts. Use axis='X' to give pts as (y, z) and extrude along X, or
    axis='Z' with pts as (x, y)."""
    def P(u, v, w):
        if axis == 'Y':
            return Vector((u, w, v))
        if axis == 'X':
            return Vector((w, u, v))
        return Vector((u, v, w))
    # keep counter-clockwise winding so normals face out
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
               for i in range(len(pts)))
    if area < 0:
        pts = list(reversed(pts))
    tmp = bmesh.new()
    a = [tmp.verts.new(P(u, v, y0)) for u, v in pts]
    b = [tmp.verts.new(P(u, v, y1)) for u, v in pts]
    n = len(pts)
    tmp.faces.new(a)
    tmp.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=segs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = mat
    return merge(bm, tmp)


def merge(bm, tmp):
    me = bpy.data.meshes.new('_tmp')
    tmp.to_mesh(me)
    tmp.free()
    before = set(bm.verts)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return [v for v in bm.verts if v not in before]


def bm_box(bm, c, s, bevel=0.0, segs=2, mat=0, rot=None):
    """Box with centre c and size s, optional bevel and rotation (Matrix 3x3 or Euler)."""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector(s), verts=tmp.verts)
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=segs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    if rot is not None:
        R = rot.to_matrix() if hasattr(rot, 'to_matrix') else rot
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=R)
    bmesh.ops.translate(tmp, vec=Vector(c), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = mat
    return merge(bm, tmp)


def bm_plank(bm, p0, p1, width, thick, y, bevel=1.5, mat=0, wob=0.0, rng=None, taper=1.0):
    """A board in the XZ plane from point p0 to p1 (x, z), centred on depth y."""
    p0 = Vector(p0); p1 = Vector(p1)
    d = (p1 - p0); L = d.length; d.normalize()
    n = Vector((-d.y, d.x))
    w0 = width / 2; w1 = width * taper / 2
    pts = [p0 - n * w0, p1 - n * w1, p1 + n * w1, p0 + n * w0]
    if wob and rng:
        pts = [p + Vector((rng.uniform(-wob, wob), rng.uniform(-wob, wob))) for p in pts]
    return bm_prism(bm, [(p.x, p.y) for p in pts], y - thick / 2, y + thick / 2, bevel=bevel, mat=mat)


def set_vcol(obj, fn):
    """Paint the 'Color' corner attribute: fn(face, loop_vertex_co) -> (r, g, b)."""
    me = obj.data
    if 'Color' not in me.color_attributes:
        me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    ca = me.color_attributes['Color']
    me.color_attributes.active_color = ca
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            r, g, b = fn(poly, co)
            ca.data[li].color = (r, g, b, 1.0)


def paint_verts(obj, cols):
    """cols[i] = linear rgb of vertex i, written to the 'Color' corner attribute."""
    me = obj.data
    ca = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    for li, loop in enumerate(me.loops):
        r, g, b = cols[loop.vertex_index]
        ca.data[li].color = (r, g, b, 1.0)


def piece_colors(bm_verts_groups, palette, rng, jitter=0.06):
    """Per-piece colour: list of (verts, base hex) -> dict vert->linear rgb with jitter."""
    out = {}
    for verts, hexc in bm_verts_groups:
        c = srgb(hexc)
        k = 1 + rng.uniform(-jitter, jitter)
        col = tuple(min(1, x * k) for x in c[:3])
        for v in verts:
            out[v] = col
    return out


# ---------------------------------------------------------------- export

def select_only(objs):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def export_glb(path, objs, vcol=True):
    select_only(objs)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
              export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE' if vcol else 'NONE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)


def tri_count(objs):
    n = 0
    for o in objs:
        if o.type == 'MESH':
            n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n


# ---------------------------------------------------------------- preview renders (not exported)

def preview_setup(sun_dir=(-0.6, -0.5, 0.8)):
    sc = bpy.context.scene
    coll = collection('_preview')
    if not bpy.data.objects.get('_sun'):
        ld = bpy.data.lights.new('_sun', 'SUN')
        ld.energy = 3.2
        ld.angle = math.radians(8)
        ld.color = (1.0, 0.95, 0.86)
        s = bpy.data.objects.new('_sun', ld)
        coll.objects.link(s)
    s = bpy.data.objects['_sun']
    s.rotation_euler = Vector(sun_dir).to_track_quat('Z', 'Y').to_euler()
    w = sc.world or bpy.data.worlds.new('World')
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.55, 0.68, 0.85, 1)
    bg.inputs['Strength'].default_value = 0.9
    try:
        sc.render.engine = 'BLENDER_EEVEE_NEXT'
    except TypeError:
        sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    sc.render.film_transparent = False
    if not bpy.data.objects.get('_cam'):
        cd = bpy.data.cameras.new('_cam')
        c = bpy.data.objects.new('_cam', cd)
        coll.objects.link(c)
    sc.camera = bpy.data.objects['_cam']


def render(path, center, direction, scale, res=(800, 800), ortho=True):
    sc = bpy.context.scene
    preview_setup()
    cam = bpy.data.objects['_cam']
    cam.data.type = 'ORTHO' if ortho else 'PERSP'
    cam.data.ortho_scale = scale
    cam.data.clip_start = 1
    cam.data.clip_end = 20000
    d = Vector(direction).normalized()
    cam.location = Vector(center) + d * 3000 if ortho else Vector(center) + d * scale * 1.6
    if not ortho:
        cam.data.lens = 50
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def clip_poly(pts, xmin, xmax, ymin, ymax):
    """Sutherland-Hodgman clip of a 2D polygon to an axis-aligned rectangle."""
    def clip(pts, inside, inter):
        out = []
        for i in range(len(pts)):
            a, b = pts[i - 1], pts[i]
            if inside(b):
                if not inside(a):
                    out.append(inter(a, b))
                out.append(b)
            elif inside(a):
                out.append(inter(a, b))
        return out

    def ix(x):
        return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))

    def iy(y):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)
    pts = clip(pts, lambda p: p[0] >= xmin, ix(xmin))
    pts = clip(pts, lambda p: p[0] <= xmax, ix(xmax))
    pts = clip(pts, lambda p: p[1] >= ymin, iy(ymin))
    pts = clip(pts, lambda p: p[1] <= ymax, iy(ymax))
    return pts


def band(p0, p1, width, rot_deg=0.0):
    """Rectangle (as 4 points) of the given width from p0 to p1, long enough to be clipped."""
    p0 = Vector(p0); p1 = Vector(p1)
    d = (p1 - p0).normalized()
    if rot_deg:
        d.rotate(Matrix.Rotation(math.radians(rot_deg), 2))
    n = Vector((-d.y, d.x)) * width / 2
    c = (p0 + p1) / 2
    L = (p1 - p0).length / 2
    return [tuple(c - d * L - n), tuple(c + d * L - n), tuple(c + d * L + n), tuple(c - d * L + n)]


def save_blend(model):
    import os
    d = f'{REPO}/blender/models/{model}'
    os.makedirs(d, exist_ok=True)
    # drop the preview camera, sun and world tweaks from the saved file
    for o in list(bpy.data.objects):
        if o.name.startswith('_'):
            bpy.data.objects.remove(o)
    c = bpy.data.collections.get('_preview')
    if c:
        bpy.data.collections.remove(c)
    bpy.ops.wm.save_as_mainfile(filepath=f'{d}/{model}.blend', compress=True)
    return d


def export_part_alone(path, o):
    """Export a gear-like part with its parent cleared and its transform reset, then restore."""
    parent, mw, ml = o.parent, o.matrix_world.copy(), o.matrix_local.copy()
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.update()
    export_glb(path, [o])
    o.parent = parent
    o.matrix_local = ml
    bpy.context.view_layer.update()
