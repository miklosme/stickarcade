# Barn: s_barn as a saltbox barn. Origin = sprite origin (151, 245) on the ground,
# centred in depth. x = px - 151, z = 245 - py. Front wall faces the game camera (-Y).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(11)
D = 130.0                 # depth of the barn
YF, YB = -D / 2, D / 2    # front and back wall planes (board backs)
XL, XR = -108.0, 112.0    # wall corners
RIDGE_X, RIDGE_Z = -51.0, 216.0
EAVE_L = (-114.0, 172.0)  # roof top line ends (with overhang)
EAVE_R = (117.0, 163.0)
ROOF_T = 10.0             # roof thickness (vertical)
MID_X = -7.0              # the post between the two bays
BW = 12.0                 # board width
BT = 4.0                  # board thickness
TRIM_W = 11.0
WIN = (-69.0, -45.0, 121.0, 150.0)  # window x0, x1, z0, z1

WALL = '#74281a'
INFILL = '#8c1e21'
TRIM = '#ebe5d6'
ROOF = '#b42a2c'
CORE = '#0d0504'
HAY = '#f4c21c'


def roof_top(x):
    if x <= RIDGE_X:
        return RIDGE_Z + (x - RIDGE_X) * (RIDGE_Z - EAVE_L[1]) / (RIDGE_X - EAVE_L[0])
    return RIDGE_Z - (x - RIDGE_X) * (RIDGE_Z - EAVE_R[1]) / (EAVE_R[0] - RIDGE_X)


def wall_top(x):
    return roof_top(x) - ROOF_T


def trim_line(x):
    """Lower edge of the white trim under the gable infill."""
    if x <= MID_X:
        return 163.0
    return 163.0 + (x - MID_X) * (153.0 - 163.0) / (XR - MID_X)


def to_world(verts, O, u, v, n):
    O = Vector(O); M = Matrix((u, v, n)).transposed()
    for vt in verts:
        vt.co = O + M @ vt.co


def board(bm, pts, depth0, depth1, frame, groups, col, bevel=1.0):
    vs = bm_prism(bm, pts, depth0, depth1, bevel=bevel, axis='Z')
    to_world(vs, *frame)
    groups.append((vs, col))
    return vs


def poly_under(a, b, top, bottom=0.0):
    """Board outline from u=a to u=b under the curve top(u) (adds the ridge kink)."""
    pts = [(a, bottom), (b, bottom), (b, top(b))]
    if a < RIDGE_X < b:
        pts.append((RIDGE_X, top(RIDGE_X)))
    pts.append((a, top(a)))
    return pts


def front_wall(bm, groups, y, outward):
    """Boards of the front (outward=-1) or back (+1) wall, lower boards brown, infill red."""
    u = Vector((outward * -1, 0, 0)) if outward > 0 else Vector((1, 0, 0))
    n = Vector((0, outward, 0))
    v = Vector((0, 0, 1))
    frame = (Vector((0, y, 0)), u, v, n)
    sgn = 1 if outward < 0 else -1  # world x = sgn * local u
    def wt(lu):
        return wall_top(sgn * lu)
    def tl(lu):
        return trim_line(sgn * lu)
    x = WIN[0] - 4 * BW
    i = 0
    while x < XR + 2:
        a, b = max(x, XL - 2), min(x + BW, XR + 2)
        lu0, lu1 = sorted((sgn * a, sgn * b))
        t0 = BT + rng.uniform(-0.6, 0.6)
        gap = 0.7
        la, lb = lu0 + gap / 2, lu1 - gap / 2
        # brown lower part, with the window hole on the front
        cuts = [(0.0, None)]
        if outward < 0 and a >= WIN[0] - 0.1 and b <= WIN[1] + 0.1:
            segs = [(0.0, WIN[2]), (WIN[3], None)]
        else:
            segs = [(0.0, None)]
        for z0, z1 in segs:
            top = (lambda lu, z1=z1: z1) if z1 is not None else tl
            pts = [(la, z0), (lb, z0), (lb, top(lb)), (la, top(la))]
            board(bm, pts, 0, t0, frame, groups, WALL)
        # red infill above the trim
        pts = [(la, tl(la)), (lb, tl(lb))]
        pts += [(lb, wt(lb))]
        if la < sgn * RIDGE_X < lb:
            pts.append((sgn * RIDGE_X, wt(sgn * RIDGE_X)))
        pts.append((la, wt(la)))
        board(bm, pts, 0, t0 - 0.4, frame, groups, INFILL)
        x = b
        i += 1


def side_wall(bm, groups, x, outward):
    n = Vector((outward, 0, 0))
    u = Vector((0, outward, 0))  # right when seen from outside
    v = Vector((0, 0, 1))
    frame = (Vector((x, 0, 0)), u, v, n)
    top = wall_top(x) if x < 0 else wall_top(x)
    y = YF
    while y < YB:
        a, b = y, min(y + BW, YB)
        la, lb = sorted((outward * a, outward * b))
        pts = [(la + 0.35, 0), (lb - 0.35, 0), (lb - 0.35, top), (la + 0.35, top)]
        board(bm, pts, 0, BT + rng.uniform(-0.6, 0.6), frame, groups, WALL)
        y = b


def build():
    reset()
    coll = collection('barn')
    mat = material('barn', rough=0.75, vcol=True)
    bm = bmesh.new()
    groups = []

    # dark core: the volume behind the boards, seen through the window
    core = [(XL, 0), (XR, 0), (XR, wall_top(XR)), (RIDGE_X, wall_top(RIDGE_X)), (XL, wall_top(XL))]
    vs = bm_prism(bm, core, YF, YB, axis='Y')
    groups.append((vs, CORE))

    front_wall(bm, groups, YF, -1)
    front_wall(bm, groups, YB, +1)
    side_wall(bm, groups, XL, -1)
    side_wall(bm, groups, XR, +1)

    # roof: planks running down each slope, laid in strips along the depth
    ov = 7.0
    for (x0, x1) in ((EAVE_L[0], RIDGE_X), (RIDGE_X, EAVE_R[0])):
        y = YF - ov
        k = 0
        while y < YB + ov - 0.1:
            w = min(17.0, YB + ov - y)
            lift = rng.uniform(-0.8, 0.8)
            ext = rng.uniform(-1.5, 1.5) if (x0 < RIDGE_X) else rng.uniform(-1.5, 2.5)
            xa = x0 - (ext if x0 != RIDGE_X else 0)
            xb = x1 + (ext if x1 != RIDGE_X else 0)
            pts = [(xa, roof_top(xa) - ROOF_T + lift), (xb, roof_top(xb) - ROOF_T + lift),
                   (xb, roof_top(xb) + lift), (xa, roof_top(xa) + lift)]
            if x0 == RIDGE_X:
                pts[0] = (RIDGE_X, RIDGE_Z - ROOF_T + lift); pts[3] = (RIDGE_X, RIDGE_Z + lift)
            vs = bm_prism(bm, pts, y + 0.4, y + w - 0.4, bevel=1.8, axis='Y')
            groups.append((vs, ROOF))
            y += w
            k += 1
    # ridge cap
    vs = bm_prism(bm, [(RIDGE_X - 7, RIDGE_Z - 3), (RIDGE_X + 7, RIDGE_Z - 3), (RIDGE_X + 7, RIDGE_Z + 2.5),
                       (RIDGE_X - 7, RIDGE_Z + 2.5)], YF - ov - 1, YB + ov + 1, bevel=2.0, axis='Y')
    groups.append((vs, ROOF))

    # white trim: corner posts, the middle post, the tie beam and the sloped trim (front and back)
    for yplane, s in ((YF, -1), (YB, 1)):
        d0, d1 = (yplane + s * 0.5, yplane + s * (BT + 3.0))
        dlo, dhi = sorted((d0, d1))
        for px in (XL, XR):
            vs = bm_box(bm, (px, (dlo + dhi) / 2 - s * 1.5, wall_top(px) / 2),
                        (TRIM_W, dhi - dlo + 3, wall_top(px) + 0.5), bevel=3.0, segs=3)
            groups.append((vs, TRIM))
        if s < 0:
            vs = bm_box(bm, (MID_X, (dlo + dhi) / 2, (trim_line(MID_X) + TRIM_W) / 2),
                        (TRIM_W + 1, dhi - dlo, trim_line(MID_X) + TRIM_W), bevel=3.0, segs=3)
            groups.append((vs, TRIM))
        for a, b in ((XL, MID_X), (MID_X, XR)):
            pa = Vector((a, trim_line(a + 0.01) + TRIM_W / 2)); pb = Vector((b, trim_line(b - 0.01) + TRIM_W / 2))
            pts = band(tuple(pa), tuple(pb), TRIM_W)
            vs = bm_prism(bm, pts, dlo, dhi, bevel=2.6, axis='Y')
            groups.append((vs, TRIM))
    # side corner posts at the back and front edges are shared with the front posts above

    # X brace on the right bay (front): bottomLeft -> topRight in front
    o0, o1 = MID_X + TRIM_W / 2, XR - TRIM_W / 2
    zt = trim_line(o1)
    for (p0, p1), d0, d1, w in ((((o0, trim_line(o0)), (o1, 0.0)), 1.0, 3.6, 10.0),
                                (((o0, 0.0), (o1, zt)), 3.0, 6.0, 11.0)):
        P0 = Vector(p0); P1 = Vector(p1); dd = (P1 - P0).normalized()
        pts = band(tuple(P0 - dd * 30), tuple(P1 + dd * 30), w, rng.uniform(-0.6, 0.6))
        pts = clip_poly(pts, o0, o1, 0.0, 200.0)
        pts = [(x, min(z, trim_line(x))) for x, z in pts]
        vs = bm_prism(bm, pts, YF - BT - d1, YF - BT - d0 + 0.5, bevel=2.2, axis='Y')
        groups.append((vs, TRIM))

    # window: a deep sill and lintel board
    wx0, wx1, wz0, wz1 = WIN
    for zc in (wz0 - 2.5, wz1 + 2.5):
        vs = bm_box(bm, ((wx0 + wx1) / 2, YF - BT - 1.5, zc), (wx1 - wx0 + 8, 6, 5), bevel=1.6)
        groups.append((vs, WALL))

    # shed (lean-to) on the right, in front of the barn's front wall
    SX0, SX1 = 81.0, 127.0
    SY0, SY1 = YF - 48.0, YF - BT
    def shed_top(x):
        return 98.0 + (x - 69.0) * (70.0 - 98.0) / (134.0 - 69.0)
    vs = bm_prism(bm, [(SX0, 0), (SX1, 0), (SX1, shed_top(SX1) - 7), (SX0, shed_top(SX0) - 7)],
                  SY0 + 4, SY1, axis='Y')
    groups.append((vs, CORE))
    x = SX0
    while x < SX1 - 0.1:
        b = min(x + 11.5, SX1)
        pts = [(x + 0.35, 0), (b - 0.35, 0), (b - 0.35, shed_top(b) - 7), (x + 0.35, shed_top(x) - 7)]
        vs = bm_prism(bm, pts, SY0, SY0 + BT + rng.uniform(-0.5, 0.5), bevel=1.0, axis='Y')
        groups.append((vs, WALL))
        x = b
    for sx, sgn in ((SX0, -1), (SX1, 1)):
        y = SY0
        while y < SY1 - 0.1:
            b = min(y + 11.5, SY1)
            vs = bm_prism(bm, [(y + 0.35, 0), (b - 0.35, 0), (b - 0.35, shed_top(sx) - 7), (y + 0.35, shed_top(sx) - 7)],
                          sx - (BT if sgn < 0 else 0), sx + (BT if sgn > 0 else 0), bevel=1.0, axis='X')
            groups.append((vs, WALL))
            y = b
    y = SY0 - 6
    while y < SY1 - 0.1:
        w = min(16.0, SY1 - y)
        lift = rng.uniform(-0.6, 0.6)
        pts = [(66.0, shed_top(66.0) - 7 + lift), (136.0, shed_top(136.0) - 7 + lift),
               (136.0, shed_top(136.0) + lift), (66.0, shed_top(66.0) + lift)]
        vs = bm_prism(bm, pts, y + 0.4, y + w - 0.4, bevel=1.6, axis='Y')
        groups.append((vs, ROOF))
        y += w

    # hay: under the window and a heap at the foot of the X door
    def hay_blob(c, r, ang):
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=8, v_segments=6, radius=1.0)
        bmesh.ops.scale(tmp, vec=Vector(r), verts=tmp.verts)
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Euler(ang).to_matrix())
        bmesh.ops.translate(tmp, vec=Vector(c), verts=tmp.verts)
        groups.append((merge(bm, tmp), HAY))
    from mathutils import Euler
    for i in range(7):
        a = (i - 3) / 3
        hay_blob(((wx0 + wx1) / 2 + a * 11 + rng.uniform(-1, 1), YF - BT - 4 + rng.uniform(-1.5, 1.5),
                  wz0 - 3 - abs(a) * 3), (6.5, 2.6, 2.6), (0, rng.uniform(-0.3, 0.3) + a * 0.8, 0))
    for i in range(22):
        x = rng.uniform(12, 72)
        h = 1 - abs(x - 40) / 34
        hay_blob((x, YF - BT - 10 + rng.uniform(-6, 5), 2 + h * rng.uniform(2, 9)),
                 (8.5, 3.6, 4.0), (rng.uniform(-0.4, 0.4), rng.uniform(-0.7, 0.7), rng.uniform(-0.6, 0.6)))

    cols = piece_colors(groups, None, rng, jitter=0.08)
    order = [cols.get(v, srgb(WALL)[:3]) for v in bm.verts]
    o = obj_from_bm('barn', bm, mat, coll)
    paint_verts(o, order)
    return o


barn = build()
print('tris', tri_count([barn]), 'dims', tuple(round(x, 1) for x in barn.dimensions),
      'bbox x', round(min((barn.matrix_world @ Vector(c)).x for c in barn.bound_box), 1),
      round(max((barn.matrix_world @ Vector(c)).x for c in barn.bound_box), 1))

