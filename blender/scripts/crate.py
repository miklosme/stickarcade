# Crate: one rigid ~86 px box, origin at its centre (see MODELS.md, Crate).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

S = 86.0          # outer size, the sprite's crate (rig corners 28..114.8 x 44..130)
H = S / 2
FW = 11.0         # frame beam width, as the sprite's border
BOARD_D = (35.5, 39.5)   # inner boards, depth from the centre
BACK_D = (38.5, 41.0)    # rear diagonal
FRONT_D = (40.5, 42.6)   # front diagonal, bottomLeft -> topRight
rng = random.Random(7)

FRAME = '#a35e2c'
BRACE = '#b26c34'
BOARD = '#7c3e1d'
INNER = '#4a2412'


def build():
    reset()
    coll = collection('crate')
    mat = material('wood', rough=0.72, vcol=True)
    bm = bmesh.new()
    groups = []

    # 12 frame beams along the edges
    for axis in range(3):
        for a in (-1, 1):
            for b in (-1, 1):
                c = [0, 0, 0]
                s = [FW, FW, FW]
                s[axis] = S
                others = [i for i in range(3) if i != axis]
                c[others[0]] = a * (H - FW / 2)
                c[others[1]] = b * (H - FW / 2)
                vs = bm_box(bm, c, s, bevel=3.2, segs=3)
                groups.append((vs, FRAME))

    # dark core so the gaps between boards read as shadow
    groups.append((bm_box(bm, (0, 0, 0), (S - 12, S - 12, S - 12), bevel=1), INNER))

    faces = [  # normal, u (right), v (up) as seen from outside
        (Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))),
        (Vector((0, 1, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1))),
        (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))),
        (Vector((-1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))),
        (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))),
        (Vector((0, 0, -1)), Vector((1, 0, 0)), Vector((0, -1, 0))),
    ]
    inner = H - FW + 1.0  # half size of the opening, boards tuck under the frame
    for n, u, v in faces:
        M = Matrix((u, v, n)).transposed()  # local (u, v, n) -> world

        def put(verts, M=M):
            for vt in verts:
                vt.co = M @ vt.co

        # three upright boards with small gaps
        bw = (2 * inner) / 3
        for i in range(3):
            cu = -inner + bw * (i + 0.5) + rng.uniform(-0.4, 0.4)
            t = BOARD_D[1] + rng.uniform(-0.5, 0.3)
            vs = bm_box(bm, (cu, 0, (BOARD_D[0] + t) / 2), (bw - 1.6, 2 * inner, t - BOARD_D[0]),
                        bevel=1.2, segs=2)
            put(vs)
            groups.append((vs, BOARD))
        # braces: rear one topLeft -> bottomRight, front one bottomLeft -> topRight
        o_ = H - FW + 0.6
        for (d0, d1), (p0, p1), w, col in ((BACK_D, ((-60, 60), (60, -60)), 11.0, BOARD),
                                           (FRONT_D, ((-60, -60), (60, 60)), 12.5, BRACE)):
            pts = clip_poly(band(p0, p1, w, rng.uniform(-1.0, 1.0)), -o_, o_, -o_, o_)
            vs = bm_prism(bm, pts, d0, d1, bevel=1.4, axis='Z')
            put(vs)
            groups.append((vs, col))

    cols = piece_colors(groups, None, rng, jitter=0.07)
    bm.verts.ensure_lookup_table()
    idx = {v: cols.get(v, srgb(FRAME)[:3]) for v in bm.verts}
    order = [idx[v] for v in bm.verts]
    o = obj_from_bm('crate', bm, mat, coll)
    paint_verts(o, order)
    return o


crate = build()
print('tris', tri_count([crate]), 'dims', tuple(round(x, 1) for x in crate.dimensions))

