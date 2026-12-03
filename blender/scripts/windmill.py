# Windmill: s_windmill (tower) + s_windmill_wheel (sails). Origin = the tower sprite's origin
# (50, 246), on the ground, centred in depth. x = px - 50, z = 246 - py.
# The game draws the wheel at 170 above the tower origin, mirrored (xscale -1) and turned by
# g.windmill degrees. The wheel model is the mirrored sprite, so the renderer only turns it.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
from mathutils import Euler

rng = random.Random(5)
A0, A1, ZTOP = 48.0, 38.5, 194.0   # apothem at the ground and at the top of the body
HUB_Z = 170.0
TOWER = '#8a3a24'
TOWER_DARK = '#6e2c1b'
CAP = '#6c2219'
LEDGE = '#5c2216'
HOLE = '#0d0504'
SPAR = '#4f2a1c'
HUB = '#4a2419'
CLOTH = ['#e9a89d', '#dc958b', '#f1bcb1']
PATCH = '#c4736b'
ROPE = '#3e2016'


def apo(z):
    return A0 + (A1 - A0) * z / ZTOP


def face_frame(k, a_fn):
    """Octagon face k (k=0 faces the camera, -Y), counter-clockwise seen from above."""
    ang = math.radians(-90 + 45 * k)
    n = Vector((math.cos(ang), math.sin(ang), 0))
    u = Vector((-n.y, n.x, 0))  # right when seen from outside
    return n, u


def tapered_boards(bm, groups, z0, z1, a_fn, per_face, col, thick=3.5, skip=None, jitter=0.5):
    """Vertical boards over all 8 faces of an octagonal frustum between z0 and z1."""
    t = math.tan(math.radians(22.5))
    for k in range(8):
        n, u = face_frame(k, a_fn)
        for i in range(per_face):
            f0, f1 = -1 + 2 * i / per_face, -1 + 2 * (i + 1) / per_face
            g = 0.03
            pts2 = []
            for f, z in ((f0 + g, z0), (f1 - g, z0), (f1 - g, z1), (f0 + g, z1)):
                pts2.append((f * a_fn(z) * t, z))
            th = thick + rng.uniform(-jitter, jitter)
            # build in local (u, z) then place: board front at apothem + th
            vs = bm_prism(bm, pts2, 0, th, bevel=1.0, axis='Z')
            for v in vs:
                lu, lz, d = v.co.x, v.co.y, v.co.z
                v.co = n * (a_fn(lz) + d) + u * lu + Vector((0, 0, lz))
            c = col if not callable(col) else col(k, i)
            groups.append((vs, c))


def octa_frustum(bm, groups, z0, z1, a0, a1, col, bevel=0.0):
    r0 = a0 / math.cos(math.radians(22.5)); r1 = a1 / math.cos(math.radians(22.5))
    tmp = bmesh.new()
    bot = [tmp.verts.new((r0 * math.cos(math.radians(-90 + 22.5 + 45 * k)),
                          r0 * math.sin(math.radians(-90 + 22.5 + 45 * k)), z0)) for k in range(8)]
    top = [tmp.verts.new((r1 * math.cos(math.radians(-90 + 22.5 + 45 * k)),
                          r1 * math.sin(math.radians(-90 + 22.5 + 45 * k)), z1)) for k in range(8)]
    tmp.faces.new(list(reversed(bot)))
    tmp.faces.new(top)
    for k in range(8):
        j = (k + 1) % 8
        tmp.faces.new([bot[k], bot[j], top[j], top[k]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=2, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    vs = merge(bm, tmp)
    groups.append((vs, col))
    return vs


def front_piece(bm, groups, pts, d0, d1, col, z_ref=None, bevel=0.8):
    """A flat piece on the front face (-Y), pts in (x, z), depth d0..d1 out from the face."""
    vs = bm_prism(bm, pts, 0, 1, bevel=bevel, axis='Z')
    for v in vs:
        x, z, d = v.co.x, v.co.y, v.co.z
        a = apo(z_ref if z_ref is not None else z)
        v.co = Vector((x, -(a + d0 + (d1 - d0) * d), z))
    groups.append((vs, col))
    return vs


def arch(cx, z0, z1, w, segs=8):
    r = w / 2
    pts = [(cx - r, z0), (cx + r, z0)]
    zc = z1 - r
    for i in range(segs + 1):
        a = math.pi * i / segs
        pts.append((cx + r * math.cos(a), zc + r * math.sin(a)))
    return pts


def build_tower(coll):
    bm = bmesh.new()
    groups = []
    octa_frustum(bm, groups, 0, ZTOP, A0 - 0.5, A1 - 0.5, TOWER_DARK)
    tapered_boards(bm, groups, 0, ZTOP, apo, 3, lambda k, i: TOWER if (k + i) % 3 else TOWER_DARK)
    # ledges: a band at mid height and one under the cap
    for z0, z1, out in ((88.0, 96.0, 4.5), (186.0, 194.0, 5.0)):
        octa_frustum(bm, groups, z0, z1, apo(z0) + out, apo(z1) + out, LEDGE, bevel=1.6)
    # windows: arched holes with a sill, on the front face
    for (z0, z1, w) in ((28.0, 54.0, 16.0), (108.0, 131.0, 15.0)):
        front_piece(bm, groups, arch(0, z0, z1, w), 3.2, 4.0, HOLE, z_ref=z0, bevel=0.3)
        ring = arch(0, z0 - 1, z1 + 2.5, w + 6)
        front_piece(bm, groups, ring, 2.6, 3.6, TOWER_DARK, z_ref=z0, bevel=0.8)
        front_piece(bm, groups, [(-w / 2 - 5, z0 - 5), (w / 2 + 5, z0 - 5), (w / 2 + 5, z0), (-w / 2 - 5, z0)],
                    3.0, 8.0, LEDGE, z_ref=z0, bevel=1.2)
    # cap: rim, planked box, low crown
    octa_frustum(bm, groups, 194.0, 205.0, 42.0, 43.0, LEDGE, bevel=2.2)
    octa_frustum(bm, groups, 205.0, 240.0, 34.0, 32.0, CAP)
    tapered_boards(bm, groups, 205.0, 240.0, lambda z: 34.0 + (32.0 - 34.0) * (z - 205.0) / 35.0, 2,
                   lambda k, i: CAP, thick=3.0)
    octa_frustum(bm, groups, 239.0, 243.0, 37.5, 36.5, LEDGE, bevel=1.4)
    octa_frustum(bm, groups, 243.0, 246.0, 33.0, 16.0, CAP, bevel=1.0)
    # axle box and axle from the tower to the hub
    front_piece(bm, groups, [(-10, HUB_Z - 10), (10, HUB_Z - 10), (10, HUB_Z + 10), (-10, HUB_Z + 10)],
                2.5, 7.0, LEDGE, z_ref=HUB_Z, bevel=2.0)
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=12, radius1=5, radius2=5, depth=14)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(tmp, vec=Vector((0, -(apo(HUB_Z) + 12), HUB_Z)), verts=tmp.verts)
    groups.append((merge(bm, tmp), HUB))

    cols = piece_colors(groups, None, rng, jitter=0.07)
    order = [cols.get(v, srgb(TOWER)[:3]) for v in bm.verts]
    o = obj_from_bm('tower', bm, bpy.data.materials['windmill'], coll)
    paint_verts(o, order)
    return o


def build_wheel(coll, parent):
    bm = bmesh.new()
    groups = []
    for k in range(4):
        th = math.radians(57.5 + 90 * k)
        U = Vector((math.cos(th), math.sin(th)))      # along the arm, in (x, z)
        T = Vector((-U.y, U.x))                       # counter-clockwise side

        def P(s, t):
            p = U * s + T * t
            return (p.x, p.y)
        # spar: a wobbly tapered plank, a little to the CCW side, as in the sprite
        L = 141 + rng.uniform(-2, 2)
        side = []
        n = 6
        for i in range(n + 1):
            s = 6 + (L - 6) * i / n
            w = 13 + (29 - 13) * (s / L) ** 1.2 + rng.uniform(-1.2, 1.2)
            off = 2 + rng.uniform(-0.8, 0.8)
            side.append((s, off - w / 2, off + w / 2))
        pts = [P(s, lo) for s, lo, hi in side] + [P(s, hi) for s, lo, hi in reversed(side)]
        tip = [P(L + 2.5, (side[-1][1] + side[-1][2]) / 2 + rng.uniform(-3, 3))]
        pts = pts[:n + 1] + tip + pts[n + 1:]
        vs = bm_prism(bm, pts, -4.0, 3.5, bevel=1.8, axis='Y')
        groups.append((vs, SPAR))
        # cloth on the clockwise side, in two or three pieces of different pinks, ragged edge
        s0, s1 = 44 + rng.uniform(-4, 4), 137 + rng.uniform(-3, 2)
        cuts = sorted([s0, s0 + (s1 - s0) * rng.uniform(0.38, 0.55), s1])
        for j in range(len(cuts) - 1):
            a, b = cuts[j], cuts[j + 1] + (1.5 if j < len(cuts) - 2 else 0)
            wa = 42 + 10 * (a - 40) / 100 + rng.uniform(-3, 3)
            wb = 42 + 10 * (b - 40) / 100 + rng.uniform(-3, 3)
            edge = []
            m = 5
            for i in range(m + 1):
                s = b - (b - a) * i / m
                w = wb + (wa - wb) * i / m + (rng.uniform(-4, 2) if 0 < i < m else 0)
                edge.append(P(s, -w))
            pts = [P(a, -9), P(b, -9)] + edge
            depth = 1.2 + 0.25 * j
            vs = bm_prism(bm, pts, depth, depth + 1.6, bevel=0.6, axis='Y')
            groups.append((vs, CLOTH[(k + j) % 3]))
        # a square patch, and a round one on the first arm
        ps = rng.uniform(s0 + 15, s1 - 25)
        pw = rng.uniform(12, 18)
        pts = [P(ps, -16), P(ps + pw, -16), P(ps + pw, -16 - pw * 0.9), P(ps, -16 - pw * 0.8)]
        vs = bm_prism(bm, pts, 0.6, 1.4, bevel=0.4, axis='Y')
        groups.append((vs, PATCH))
        if k == 1:
            c = Vector(P(70, -28))
            pts = [(c.x + 6 * math.cos(i * math.pi / 5), c.y + 6 * math.sin(i * math.pi / 5)) for i in range(10)]
            vs = bm_prism(bm, pts, 0.5, 1.3, bevel=0.4, axis='Y')
            groups.append((vs, PATCH))
        # rope lashings across the spar's clockwise edge
        for s in (s0 + 8, (s0 + s1) / 2, s1 - 8):
            lo = [x for x in side if x[0] >= s - 1][0][1] if any(x[0] >= s - 1 for x in side) else side[-1][1]
            c = Vector(P(s, lo + 1))
            vs = bm_box(bm, (c.x, -0.5, c.y), (3.0, 10.0, 10.0), bevel=1.2,
                        rot=Matrix.Rotation(-th, 3, 'Y'))
            groups.append((vs, ROPE))
    # hub: a short drum with a domed cap
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=20, radius1=17, radius2=15, depth=10)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    bmesh.ops.translate(tmp, vec=Vector((0, -5.5, 0)), verts=tmp.verts)
    groups.append((merge(bm, tmp), HUB))
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=20, v_segments=8, radius=12)
    for v in tmp.verts:
        v.co.y = min(v.co.y, 0) * 0.45
    bmesh.ops.translate(tmp, vec=Vector((0, -10.5, 0)), verts=tmp.verts)
    groups.append((merge(bm, tmp), HUB))

    cols = piece_colors(groups, None, rng, jitter=0.05)
    order = [cols.get(v, srgb(SPAR)[:3]) for v in bm.verts]
    o = obj_from_bm('wheel', bm, bpy.data.materials['windmill'], coll, parent=parent)
    paint_verts(o, order)
    return o


reset()
material('windmill', rough=0.75, vcol=True)
body = collection('body')
tower = build_tower(body)
sock = empty('socket_wheel', (0, -(apo(HUB_Z) + 19.0), HUB_Z), body, parent=tower)
wheel = build_wheel(collection('wheel'), sock)
print('tris tower', tri_count([tower]), 'wheel', tri_count([wheel]),
      'tower dims', tuple(round(x, 1) for x in tower.dimensions), 'wheel dims', tuple(round(x, 1) for x in wheel.dimensions))

