# Power-up HP (s_powerup_hp): chunky rounded warm-ivory first-aid tile with a dark charcoal
# outer bezel and a raised glossy red cross on both faces (MODELS.md).
# Units: 1 = 1 game pixel. Blender +X right, +Z up, -Y toward the game camera.
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())


def rounded_rect_pts(hx, hz, r, segs=12):
    """CCW 2D points of a rounded rectangle centred at (0, 0) with half-extents (hx, hz)."""
    pts = []
    corners = [
        (hx - r, hz - r, 0.0),
        (-(hx - r), hz - r, math.pi * 0.5),
        (-(hx - r), -(hz - r), math.pi),
        (hx - r, -(hz - r), math.pi * 1.5),
    ]
    for cx, cz, a0 in corners:
        for i in range(segs):
            a = a0 + (math.pi * 0.5) * i / segs
            pts.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    return pts


def rounded_rect_frame(hx, hz, r, segs=12):
    """Loop of (x, z, nx, nz) around a rounded rectangle, with outward unit normals."""
    pts = []
    corners = [
        (hx - r, hz - r, 0.0),
        (-(hx - r), hz - r, math.pi * 0.5),
        (-(hx - r), -(hz - r), math.pi),
        (hx - r, -(hz - r), math.pi * 1.5),
    ]
    for cx, cz, a0 in corners:
        for i in range(segs + 1):
            a = a0 + (math.pi * 0.5) * i / segs
            nx, nz = math.cos(a), math.sin(a)
            pts.append((cx + nx * r, cz + nz * r, nx, nz))
    # deduplicate nearly identical adjacent points
    out = []
    for p in pts:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 1e-4:
            out.append(p)
    if len(out) > 1 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < 1e-4:
        out.pop()
    return out


def add_bezel(bm, mat_idx):
    """Chunky rounded-square charcoal outer bezel swept cleanly with a rounded cross-section."""
    # Outer bounds: half-size 29.6 (59.2 px wide/tall, matching s_powerup_hp 59x60).
    # Cross-section in (u along outward normal, y along depth): width 6.6 px, depth 20.0 px.
    mid_hx, mid_hz, mid_r = 26.3, 26.5, 9.2
    path = rounded_rect_frame(mid_hx, mid_hz, mid_r, segs=10)
    # Rounded rectangle cross-section: half-width 3.3, half-depth 10.0, corner radius 2.5
    prof = rounded_rect_pts(3.3, 10.0, 2.5, segs=4)

    tmp = bmesh.new()
    rings = []
    for px, pz, nx, nz in path:
        ring = []
        for u, v in prof:
            ring.append(tmp.verts.new((px + nx * u, v, pz + nz * u)))
        rings.append(ring)
    n_path = len(rings)
    n_prof = len(prof)
    for i in range(n_path):
        r0 = rings[i]
        r1 = rings[(i + 1) % n_path]
        for j in range(n_prof):
            jn = (j + 1) % n_prof
            tmp.faces.new([r0[j], r1[j], r1[jn], r0[jn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_ivory_tile(bm, mat_idx):
    """Pillowed warm-ivory inner tile tucked inside the bezel, symmetric front and back."""
    hx, hz, cr = 24.0, 24.2, 7.6
    base = rounded_rect_frame(hx, hz, cr, segs=10)
    # Profile from back center -> back bevel -> side -> front bevel -> front center
    half_y = 10.8
    bev = 3.0
    bev_segs = 5
    # Each entry: (inset from outer edge, y depth)
    slices = []
    # Back bevel (y from +half_y down to +(half_y - bev))
    for i in range(bev_segs + 1):
        a = (math.pi * 0.5) * i / bev_segs
        inset = bev * (1.0 - math.sin(a))
        y = (half_y - bev) + bev * math.cos(a)
        slices.append((inset, y))
    # Front bevel (y from -(half_y - bev) down to -half_y)
    for i in range(bev_segs + 1):
        a = (math.pi * 0.5) * i / bev_segs
        inset = bev * (1.0 - math.cos(a))
        y = -(half_y - bev) - bev * math.sin(a)
        slices.append((inset, y))

    tmp = bmesh.new()
    rings = []
    for inset, y in slices:
        ring = []
        for px, pz, nx, nz in base:
            ring.append(tmp.verts.new((px - nx * inset, y, pz - nz * inset)))
        rings.append(ring)

    # Connect rings
    n_path = len(base)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(n_path):
            inext = (i + 1) % n_path
            tmp.faces.new([r0[i], r0[inext], r1[inext], r1[i]])

    # Gentle pillowed cap on back (rings[0]) and front (rings[-1])
    for ring, sign in ((rings[0], 1.0), (rings[-1], -1.0)):
        mid_ring = []
        for v in ring:
            mid_ring.append(tmp.verts.new((v.co.x * 0.48, sign * (half_y + 0.55), v.co.z * 0.48)))
        center = tmp.verts.new((0.0, sign * (half_y + 0.75), 0.0))
        for i in range(n_path):
            inext = (i + 1) % n_path
            tmp.faces.new([ring[i], ring[inext], mid_ring[inext], mid_ring[i]])
            tmp.faces.new([mid_ring[i], mid_ring[inext], center])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def cross_outline_2d(arm_len=17.2, arm_half_w=5.2, r_out=1.5, r_in=1.2, segs=4):
    """Smooth rounded 2D outline of a symmetric '+' cross (pre-inset for curve bevel)."""
    L = arm_len
    W = arm_half_w
    # 12 raw corners CCW starting at right arm top-right
    raw = [
        (L, W, r_out),
        (W, W, r_in),
        (W, L, r_out),
        (-W, L, r_out),
        (-W, W, r_in),
        (-L, W, r_out),
        (-L, -W, r_out),
        (-W, -W, r_in),
        (-W, -L, r_out),
        (W, -L, r_out),
        (W, -W, r_in),
        (L, -W, r_out),
    ]
    pts = []
    n = len(raw)
    for i in range(n):
        p_prev = Vector(raw[(i - 1) % n][:2])
        p_curr = Vector(raw[i][:2])
        p_next = Vector(raw[(i + 1) % n][:2])
        rad = raw[i][2]
        d1 = (p_prev - p_curr).normalized()
        d2 = (p_next - p_curr).normalized()
        # Corner is 90 degrees, so tangent offset equals rad
        t1 = p_curr + d1 * rad
        t2 = p_curr + d2 * rad
        center = p_curr + (d1 + d2) * rad
        v1 = t1 - center
        v2 = t2 - center
        a1 = math.atan2(v1.y, v1.x)
        a2 = math.atan2(v2.y, v2.x)
        da = a2 - a1
        while da > math.pi:
            da -= 2 * math.pi
        while da < -math.pi:
            da += 2 * math.pi
        for s in range(segs + 1):
            a = a1 + da * (s / segs)
            pts.append((center.x + math.cos(a) * rad, center.y + math.sin(a) * rad))
    return pts


def add_cross(bm, mat_idx, y_center, half_thick=2.0, bevel=1.4):
    """Build a smooth bevelled 3D red cross via a 2D curve, then merge into bm."""
    # Curve bevel expands the 2D outline outward by `bevel`, so pre-inset by `bevel`
    pts = cross_outline_2d(arm_len=18.2 - bevel, arm_half_w=5.9 - bevel, r_out=1.2, r_in=1.2, segs=4)
    cu = bpy.data.curves.new('_cross_cu', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = half_thick
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.resolution_u = 4
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, (x, z) in enumerate(pts):
        sp.points[i].co = (x, z, 0.0, 1.0)
    sp.use_cyclic_u = True

    obj = bpy.data.objects.new('_cross_tmp', cu)
    bpy.context.scene.collection.objects.link(obj)
    select_only([obj])
    with _ctx():
        bpy.ops.object.convert(target='MESH')
    me = obj.data

    tmp = bmesh.new()
    tmp.from_mesh(me)
    # Curve is in local XY with extrusion along local Z -> rotate +90 deg around X so
    # curve +X -> world +X, curve +Y -> world +Z, curve +Z -> world -Y (toward camera).
    R = Matrix.Rotation(math.radians(90), 4, 'X')
    bmesh.ops.transform(tmp, matrix=R, verts=tmp.verts)
    bmesh.ops.translate(tmp, vec=Vector((0.0, y_center, 0.0)), verts=tmp.verts)
    bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=0.01)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx

    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me)
    return merge(bm, tmp)


def build():
    reset()
    coll = collection('powerup-hp')
    mat_bezel = material('powerupBezel', color='#2a2d34', rough=0.40, metal=0.14)
    mat_ivory = material('powerupIvory', color='#ebe2d4', rough=0.34, metal=0.0, coat=0.25)
    mat_red = material('powerupRed', color='#c92220', rough=0.24, metal=0.0, coat=0.55)

    bm = bmesh.new()
    add_bezel(bm, 0)
    add_ivory_tile(bm, 1)
    # Front and back raised red crosses (tile face is at y = +-11.55)
    add_cross(bm, 2, y_center=-11.6, half_thick=1.7, bevel=1.4)
    add_cross(bm, 2, y_center=11.6, half_thick=1.7, bevel=1.4)

    o = obj_from_bm('powerup-hp', bm, [mat_bezel, mat_ivory, mat_red], coll)
    return o


obj = build()
print('powerup-hp tris:', tri_count([obj]), 'dims:', tuple(round(x, 1) for x in obj.dimensions))
