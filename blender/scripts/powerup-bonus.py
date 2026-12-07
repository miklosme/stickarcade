# Power-up Bonus (s_powerup_bonus): chunky extruded bevelled glossy red capital letter "B"
# matching the Original sprite's hand-drawn shape and powerup-bonus.webp (MODELS.md).
# Units: 1 = 1 game pixel. Blender +X right, +Z up, -Y toward the game camera.
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())


def chaikin(pts, iters=3):
    """Smooth a closed 2D polygon with Chaikin corner cutting."""
    cur = list(pts)
    for _ in range(iters):
        nxt = []
        n = len(cur)
        for i in range(n):
            a = cur[i]
            b = cur[(i + 1) % n]
            nxt.append((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25))
            nxt.append((a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))
        cur = nxt
    return cur


def offset_closed(pts, delta):
    """Offset a CCW closed 2D polygon outward by delta (negative = inset, positive = outset)."""
    # Ensure CCW
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
               for i in range(len(pts)))
    if area < 0:
        pts = list(reversed(pts))
    n = len(pts)
    out = []
    for i in range(n):
        p0 = Vector(pts[(i - 1) % n])
        p1 = Vector(pts[i])
        p2 = Vector(pts[(i + 1) % n])
        e1 = (p1 - p0).normalized()
        e2 = (p2 - p1).normalized()
        # Outward normals for CCW polygon: (dy, -dx)
        n1 = Vector((e1.y, -e1.x))
        n2 = Vector((e2.y, -e2.x))
        bis = n1 + n2
        if bis.length < 1e-5:
            bis = n1
        else:
            bis.normalize()
            denom = max(0.45, bis.dot(n1))
            bis = bis / denom
        q = p1 + bis * delta
        out.append((q.x, q.y))
    return out


def add_spline(curve, pts):
    sp = curve.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, (x, z) in enumerate(pts):
        sp.points[i].co = (x, z, 0.0, 1.0)
    sp.use_cyclic_u = True


def build():
    reset()
    coll = collection('powerup-bonus')
    mat_front = material('powerupRed', color='#dc2826', rough=0.22, metal=0.0, coat=0.65)
    mat_side = material('powerupRedSide', color='#8e1418', rough=0.30, metal=0.0, coat=0.35)

    bevel = 2.0
    extrude = 6.6  # total thickness = 2 * (6.6 + 2.0) = 17.2 px

    # Outer contour traced from s_powerup_bonus (x in [-17, 19], z in [-27, 24]),
    # keeping the hand-drawn smaller upper bowl and wide plump lower bowl.
    outer_raw = [
        (-16.2, 22.8),   # top-left
        (-11.0, 24.0),   # top flat-arch
        (-3.0, 23.6),
        (3.8, 21.8),     # upper bowl top-right
        (8.0, 17.5),
        (9.2, 12.2),     # upper bowl widest
        (7.2, 7.6),
        (3.4, 5.2),      # waist pinch (sharpish inward notch)
        (10.8, 3.8),     # lower bowl shoulder
        (16.4, -0.8),
        (18.8, -7.8),    # lower bowl widest
        (17.6, -15.8),
        (12.4, -22.6),
        (4.0, -26.2),    # bottom curve
        (-5.5, -26.8),
        (-12.6, -25.8),  # bottom-left
        (-13.8, -16.0),  # slightly leaning spine
        (-14.6, -4.0),
        (-15.5, 9.5),
    ]
    # Keep the waist pinch crisp by smoothing gently (2 passes)
    outer_smooth = chaikin(outer_raw, iters=2)
    outer_inset = offset_closed(outer_smooth, -bevel)

    # Upper counter hole (D-shaped oval inside the upper bowl)
    hole_top_raw = [
        (-8.0, 18.0),
        (-3.0, 18.2),
        (0.8, 16.0),
        (1.6, 12.6),
        (0.2, 9.5),
        (-3.5, 8.2),
        (-7.6, 8.6),
        (-8.2, 13.4),
    ]
    hole_top_smooth = chaikin(hole_top_raw, iters=2)
    # Bevel shrinks holes inward, so outset the hole curve by +bevel
    hole_top_out = offset_closed(hole_top_smooth, bevel)

    # Lower counter hole (larger D-shaped loop inside the lower bowl)
    hole_bot_raw = [
        (-5.8, -1.6),
        (1.5, -1.4),
        (7.5, -3.8),
        (10.6, -8.8),
        (9.8, -14.8),
        (5.5, -18.8),
        (-1.0, -19.8),
        (-5.4, -19.2),
        (-6.0, -10.5),
    ]
    hole_bot_smooth = chaikin(hole_bot_raw, iters=2)
    hole_bot_out = offset_closed(hole_bot_smooth, bevel)

    cu = bpy.data.curves.new('_bonus_cu', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 5
    cu.resolution_u = 4

    add_spline(cu, outer_inset)
    add_spline(cu, hole_top_out)
    add_spline(cu, hole_bot_out)

    tmp_obj = bpy.data.objects.new('_bonus_tmp', cu)
    bpy.context.scene.collection.objects.link(tmp_obj)
    select_only([tmp_obj])
    with _ctx():
        bpy.ops.object.convert(target='MESH')
    me = tmp_obj.data

    bm = bmesh.new()
    bm.from_mesh(me)
    # Rotate +90 deg around X so curve XY stands upright in XZ and extrudes along Y
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.radians(90), 4, 'X'), verts=bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.01)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Assign deeper crimson material to the extruded side & counter walls
    for f in bm.faces:
        f.material_index = 1 if abs(f.normal.y) < 0.35 else 0

    bpy.data.objects.remove(tmp_obj, do_unlink=True)
    bpy.data.meshes.remove(me)

    o = obj_from_bm('powerup-bonus', bm, [mat_front, mat_side], coll)
    return o


obj = build()
print('powerup-bonus tris:', tri_count([obj]), 'dims:', tuple(round(x, 1) for x in obj.dimensions))
