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


def image(path):
    """Load a texture; a path that does not start with '/' is under blender/textures/."""
    import os
    full = path if path.startswith('/') else f'{REPO}/blender/textures/{path}'
    if not os.path.exists(full):
        raise FileNotFoundError(full)
    return bpy.data.images.load(full, check_existing=True)


def material(name, color='#ffffff', rough=0.6, metal=0.0, vcol=False, coat=0.0, tex=None, alpha=None,
             double_sided=False):
    """Principled material. vcol=True takes the base colour from the 'Color' attribute.
    tex is a texture (see image()): the base colour is the texture, times the vertex colours when
    vcol is set too, so a grey texture adds grain to the pieces' own shades. The mesh needs UVs
    (uv_planar, uv_box, uv_boards, uv_fit). alpha='CLIP' cuts the mesh where the texture is
    transparent (ragged cloth, leaves), 'BLEND' fades it; both need a .png with alpha.
    The node layout is the one the glTF exporter understands; keep it when changing this."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = srgb(color)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat:
        p.inputs['Coat Weight'].default_value = coat
    a = None
    if vcol:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Color'
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(tex) if isinstance(tex, str) else tex
        if a:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1.0
            nt.links.new(t.outputs['Color'], mix.inputs[6])
            nt.links.new(a.outputs['Color'], mix.inputs[7])
            nt.links.new(mix.outputs[2], p.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], p.inputs['Alpha'])
            try:
                m.surface_render_method = 'DITHERED' if alpha == 'CLIP' else 'BLENDED'
            except Exception:
                pass
            try:  # what the glTF exporter reads: CLIP -> alphaMode MASK (cutoff 0.5), BLEND -> BLEND
                m.blend_method = alpha
                m.alpha_threshold = 0.5
            except Exception:
                pass
    elif a:
        nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    m.use_backface_culling = not double_sided
    return m


# ---------------------------------------------------------------- the drawn edge (DESIGN.md, "The line")

def ink_material(name, hex_color):
    """Material of an outline shell: single-sided and unlit, so the line has one flat colour.
    Name it 'outline' or 'outline<something>' (outline_bark): the stage gives materials with that
    prefix no shadows. The colour is a darker shade of the thing it surrounds, never black."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (0.0, 0.0, 0.0, 1.0)
    p.inputs['Roughness'].default_value = 1.0
    p.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in p.inputs:
        p.inputs['Specular IOR Level'].default_value = 0.0
    p.inputs['Emission Color'].default_value = srgb(hex_color)
    p.inputs['Emission Strength'].default_value = 1.0
    m.use_backface_culling = True
    return m


def outline_shell(obj, width, ink, back=1.0, depth=0.45, floor=None, skip=None):
    """Give obj a drawn edge: a copy of its faces pushed `width` out along the normals, flipped and
    put in the `ink` material (ink_material), in the same mesh. Only the copy's back faces show, so
    it reads as a line of constant width around the outline as the game's orthographic camera sees
    it, and inside the shape wherever one part stands in front of another.
    width: the line's width in model units (1 = 1 game pixel; 1.2 to 2 is the range in use).
    back:  the copy is moved this far away from the camera (+Y) so it never pokes through creases.
    depth: how much of the push is applied in depth; less than 1 keeps the shell flat.
    floor: keep the copy at or above this height (0 for a plant that stands on the ground line).
    skip:  f(face) -> True for faces that get no line (the underside, a face against another part).
    Call it last, after the vertex colours and UVs are set. The mesh should be smooth or bevelled:
    on a hard-edged box the normals of a corner pull the copy apart."""
    me = obj.data
    if ink.name not in [m.name for m in me.materials if m]:
        me.materials.append(ink)
    idx = [m.name if m else '' for m in me.materials].index(ink.name)
    bm = bmesh.new()
    bm.from_mesh(me)
    src = [f for f in bm.faces if not (skip and skip(f))]
    dup = bmesh.ops.duplicate(bm, geom=src)['geom']
    faces = [g for g in dup if isinstance(g, bmesh.types.BMFace)]
    verts = [g for g in dup if isinstance(g, bmesh.types.BMVert)]
    bm.normal_update()
    moves = [(v, v.normal.copy()) for v in verts]
    for v, n in moves:
        v.co.x += n.x * width
        v.co.z += n.z * width
        v.co.y += n.y * width * depth + back
        if floor is not None:
            v.co.z = max(floor, v.co.z)
    bmesh.ops.reverse_faces(bm, faces=faces)
    for f in faces:
        f.material_index = idx
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()
    return obj


# ---------------------------------------------------------------- UVs (for textured materials)
# Sizes are in model units (sprite pixels): size=128 lays one copy of the texture over 128 x 128.

def _uv_layer(me):
    return me.uv_layers.active or me.uv_layers.new(name='UVMap')


def uv_planar(obj, size=128.0, axis='Y', offset=(0.0, 0.0), aspect=1.0):
    """Project the texture straight along an axis. axis='Y' is the game camera's view (u = x,
    v = z): no seams and no stretching on anything that faces the camera, smears on the sides.
    aspect is the texture's width / height when it is not square."""
    me = obj.data
    uv = _uv_layer(me).data
    iu, iv = {'Y': (0, 2), 'X': (1, 2), 'Z': (0, 1)}[axis]
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        uv[loop.index].uv = ((co[iu] + offset[0]) / (size * aspect), (co[iv] + offset[1]) / size)


def uv_fit(obj, axis='Y', margin=0.0):
    """Planar projection with the object's bounding box stretched over the whole texture: for a
    picture painted for this one part (a sail's cloth, a sign)."""
    me = obj.data
    uv = _uv_layer(me).data
    iu, iv = {'Y': (0, 2), 'X': (1, 2), 'Z': (0, 1)}[axis]
    us = [v.co[iu] for v in me.vertices]
    vs = [v.co[iv] for v in me.vertices]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        u = (co[iu] - u0) / max(u1 - u0, 1e-6)
        v = (co[iv] - v0) / max(v1 - v0, 1e-6)
        uv[loop.index].uv = (margin + u * (1 - 2 * margin), margin + v * (1 - 2 * margin))


def uv_box(obj, size=128.0, offset=(0.0, 0.0, 0.0)):
    """Box projection: every face takes the texture along the axis its normal is nearest to. For
    tiling surface texture on a shape with no grain direction (soil, rock, foliage)."""
    me = obj.data
    uv = _uv_layer(me).data
    for poly in me.polygons:
        n = poly.normal
        k = max(range(3), key=lambda i: abs(n[i]))
        iu, iv = ((1, 2), (0, 2), (0, 1))[k]
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = ((co[iu] + offset[iu]) / size, (co[iv] + offset[iv]) / size)


def uv_boards(obj, size=128.0, rng=None, grain='V'):
    """For a mesh made of separate boards and beams (bm_plank, bm_prism, bm_box pieces): each
    loose piece gets the texture along its own length, with the grain running down the piece, and
    its own random offset, so no two boards show the same stretch of the texture. grain='V' when
    the texture's grain runs up and down, 'U' when it runs left to right."""
    rng = rng or random.Random(1)
    me = obj.data
    uv = _uv_layer(me).data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    seen = set()
    islands = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, isl = [v], []
        seen.add(v.index)
        while stack:
            a = stack.pop()
            isl.append(a.index)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        islands.append(isl)
    bm.free()
    frame = {}
    for isl in islands:
        pts = [me.vertices[i].co for i in isl]
        c = sum(pts, Vector()) / len(pts)
        # principal axes of the piece: power iteration on its covariance
        cov = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
        for q in pts:
            d = q - c
            for i in range(3):
                for j in range(3):
                    cov[i][j] += d[i] * d[j]
        try:
            vals_vecs = sorted(((cov @ ax).length, ax) for ax in (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))))
            d0 = vals_vecs[-1][1].copy()
            for _ in range(24):
                d0 = (cov @ d0)
                if d0.length < 1e-9:
                    d0 = Vector((0, 0, 1))
                    break
                d0.normalize()
        except Exception:
            d0 = Vector((0, 0, 1))
        if d0.z < 0 or (abs(d0.z) < 1e-6 and d0.x < 0):
            d0 = -d0
        e1 = d0.cross(Vector((0, 1, 0)))
        if e1.length < 1e-3:
            e1 = d0.cross(Vector((1, 0, 0)))
        e1.normalize()
        e2 = d0.cross(e1).normalized()
        off = (rng.uniform(0, 1), rng.uniform(0, 1))
        for i in isl:
            frame[i] = (d0, e1, e2, off)
    for poly in me.polygons:
        d0, e1, e2, off = frame[poly.vertices[0]]
        n = poly.normal
        if abs(n.dot(d0)) > 0.8:      # an end cap: across the grain
            a, b = e1, e2
        else:                         # a side: along the piece, and the side axis the face shows most of
            a = e1 if abs(n.dot(e1)) < abs(n.dot(e2)) else e2
            b = d0
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            s, t = co.dot(a) / size + off[0], co.dot(b) / size + off[1]
            uv[li].uv = (s, t) if grain == 'V' else (t, s)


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
    vl = bpy.context.view_layer
    vl.update()
    for o in vl.objects:
        if o is not None:
            o.select_set(False)
    for o in objs:
        o.select_set(True)
    vl.objects.active = objs[0]


def _ctx():
    """A window and 3D view for operators: read_homefile leaves the script's context without them."""
    win = bpy.context.window_manager.windows[0]
    kw = dict(window=win, screen=win.screen, scene=bpy.context.scene, view_layer=bpy.context.view_layer)
    for area in win.screen.areas:
        if area.type == 'VIEW_3D':
            kw['area'] = area
            kw['region'] = next(r for r in area.regions if r.type == 'WINDOW')
            break
    return bpy.context.temp_override(**kw)


def export_glb(path, objs, vcol=True):
    """Textures are embedded in the GLB in their own format (JPEG or PNG), with the UVs."""
    select_only(objs)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
              export_yup=True)
    with _ctx():
        try:
            bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE' if vcol else 'NONE',
                                      export_image_format='AUTO', export_texcoords=True)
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
    try:  # textures stay files under blender/textures/, linked by relative path
        bpy.ops.file.make_paths_relative()
    except RuntimeError:
        pass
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
