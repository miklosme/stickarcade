# Crate: one rigid ~86 px box, origin at its centre (see MODELS.md, Crate).
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())
REPO = _repo

S = 86.0          # outer size, the sprite's crate (rig corners 28..114.8 x 44..130)
H = S / 2
FW = 11.4         # chunky frame beam width & recess depth
BOARD_D = (31.6, 35.4)   # deeply recessed inner planks (7.6 px behind outer face)
BACK_D = (35.2, 38.2)    # rear diagonal brace (topLeft -> bottomRight)
FRONT_D = (38.0, 41.2)   # front diagonal brace (bottomLeft -> topRight), 1.8 px inside frame
rng = random.Random(7)

FRAME = '#a35e2c'
BRACE = '#b26c34'
BOARD = '#7c3e1d'
INNER = '#4a2412'


def bm_miter_beam(bm, axis, a, b, s1, s2, outer_bevel=2.6, edge_bevel=1.35, segs=3, mat=0):
    """One of the 12 non-overlapping 45-degree mitered frame beams along `axis` (0/1/2)
    at signs `(a, b)` on the other two axes, spanning inner `s1` to outer `s2`."""
    others = [i for i in range(3) if i != axis]

    def pt(val_axis, val_o0, val_o1):
        co = [0.0, 0.0, 0.0]
        co[axis] = val_axis
        co[others[0]] = val_o0
        co[others[1]] = val_o1
        return Vector(co)

    tmp = bmesh.new()
    # 4 vertices at each end (end = -1, +1):
    #   0: inner-inner, 1: outer-o0 / inner-o1, 2: inner-o0 / outer-o1, 3: outer-outer cube corner
    ends = []
    for end in (-1, 1):
        v00 = tmp.verts.new(pt(end * s1, a * s1, b * s1))
        v10 = tmp.verts.new(pt(end * s1, a * s2, b * s1))
        v01 = tmp.verts.new(pt(end * s1, a * s1, b * s2))
        v11 = tmp.verts.new(pt(end * s2, a * s2, b * s2))
        ends.append((v00, v10, v01, v11))
    e0, e1 = ends
    # 4 long faces (2 outer trapezoids, 2 inner walls) + 2 triangular miter cap faces per end
    tmp.faces.new([e0[1], e0[3], e1[3], e1[1]])  # outer o0 face
    tmp.faces.new([e0[2], e1[2], e1[3], e0[3]])  # outer o1 face
    tmp.faces.new([e0[0], e0[2], e1[2], e1[0]])  # inner o0 wall (opening step-in)
    tmp.faces.new([e0[0], e1[0], e1[1], e0[1]])  # inner o1 wall (opening step-in)
    for e in (e0, e1):
        tmp.faces.new([e[0], e[1], e[3]])
        tmp.faces.new([e[0], e[3], e[2]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)

    # Outer cube edge gets a wider chunky bevel; inner rim and 45-degree miter seams get a crisp bevel.
    outer_edge = next(ed for ed in tmp.edges if set(ed.verts) == {e0[3], e1[3]})
    miter_edges = [ed for ed in tmp.edges if ed != outer_edge]
    bmesh.ops.bevel(tmp, geom=[outer_edge], offset=outer_bevel, segments=segs,
                    profile=0.5, affect='EDGES', clamp_overlap=True)
    # Bevel the remaining sharp edges (inner opening rims and 45-degree corner miters)
    rest_edges = [ed for ed in tmp.edges if ed.calc_face_angle(0.0) > 0.45]
    bmesh.ops.bevel(tmp, geom=rest_edges, offset=edge_bevel, segments=2,
                    profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = mat
    return merge(bm, tmp)


def build():
    reset()
    coll = collection('crate')
    mat = material('wood', rough=0.72, vcol=True)
    bm = bmesh.new()
    groups = []

    # 12 non-overlapping 45-degree mitered frame beams along the cube edges
    s1 = H - FW
    for axis in range(3):
        for a in (-1, 1):
            for b in (-1, 1):
                vs = bm_miter_beam(bm, axis, a, b, s1, H, outer_bevel=2.6, edge_bevel=1.2, segs=3)
                groups.append((vs, FRAME))

    # dark core behind the recessed boards so gaps between planks read as deep warm shadow
    core_s = 2 * s1
    groups.append((bm_box(bm, (0, 0, 0), (core_s, core_s, core_s), bevel=1), INNER))

    faces = [  # normal, u (right), v (up) as seen from outside
        (Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))),
        (Vector((0, 1, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1))),
        (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))),
        (Vector((-1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))),
        (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))),
        (Vector((0, 0, -1)), Vector((1, 0, 0)), Vector((0, -1, 0))),
    ]
    inner = s1 + 1.4  # half size of the opening, boards tuck behind the frame walls
    for n, u, v in faces:
        M = Matrix((u, v, n)).transposed()  # local (u, v, n) -> world

        def put(verts, M=M):
            for vt in verts:
                vt.co = M @ vt.co

        # three upright recessed boards with clear shadow gaps and gentle handmade thickness variation
        bw = (2 * inner) / 3
        for i in range(3):
            cu = -inner + bw * (i + 0.5) + rng.uniform(-0.4, 0.4)
            t = BOARD_D[1] + rng.uniform(-0.6, 0.5)
            vs = bm_box(bm, (cu, 0, (BOARD_D[0] + t) / 2), (bw - 2.2, 2 * inner, t - BOARD_D[0]),
                        bevel=1.4, segs=2)
            put(vs)
            groups.append((vs, BOARD))
        # braces: rear one topLeft -> bottomRight, front one bottomLeft -> topRight
        o_ = s1 + 1.1
        for (d0, d1), (p0, p1), w, col in ((BACK_D, ((-60, 60), (60, -60)), 11.2, BOARD),
                                           (FRONT_D, ((-60, -60), (60, 60)), 12.6, BRACE)):
            pts = clip_poly(band(p0, p1, w, rng.uniform(-0.9, 0.9)), -o_, o_, -o_, o_)
            vs = bm_prism(bm, pts, d0, d1, bevel=1.4, axis='Z')
            put(vs)
            groups.append((vs, col))

    cols = piece_colors(groups, None, rng, jitter=0.07)
    bm.verts.ensure_lookup_table()
    idx = {v: cols.get(v, srgb(FRAME)[:3]) for v in bm.verts}
    order = [idx[v] for v in bm.verts]
    o = obj_from_bm('crate', bm, mat, coll)
    paint_verts(o, order)
    # Face-area-weighted normals keep beam & plank faces planar so rounded bevels catch crisp highlights
    wn = o.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
    wn.weight = 100
    wn.keep_sharp = False
    with _ctx():
        select_only([o])
        bpy.ops.object.modifier_apply(modifier=wn.name)
    return o


crate = build()
print('tris', tri_count([crate]), 'dims', tuple(round(x, 1) for x in crate.dimensions))

