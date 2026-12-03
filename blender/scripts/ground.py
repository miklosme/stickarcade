# Ground: one seamless tile of bg_ground, 504 wide (4 tiles = the 2016 px strip).
# Origin = the left end of the tile, on the ground line (GROUND = 380), on the front cut face.
# x 0..504, z = 380 - py (the screen bottom is z = -100), the cut face faces the camera (-Y).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(3)
W = 504.0
YF = 0.0          # front cut face
YB = 200.0        # back edge of the top surface
ZB = -112.0       # bottom of the soil

GRASS_LO = '#5c8c14'
GRASS_HI = '#d2e63c'
SOIL1 = '#b9492a'
SOIL2 = '#953722'
SOIL3 = '#70301f'
ROCK = ['#5a2517', '#4d1f14', '#62291a', '#56251a']
PEBBLE = '#4f1f14'


def wave(x, terms):
    """Periodic over the tile: sum of a*sin(2*pi*k*x/W + p)."""
    return sum(a * math.sin(2 * math.pi * k * x / W + p) for k, a, p in terms)


def rnd_terms(n, amp):
    return [(k, amp / k ** 0.7 * rng.uniform(0.5, 1.0), rng.uniform(0, 6.28)) for k in range(2, 2 + n)]


B1 = rnd_terms(5, 3.5)   # boundary between top and middle strata
B2 = rnd_terms(5, 5.0)   # boundary between middle and lower strata


def stratum(bm, groups, top_fn, bot_fn, y0, y1, col, steps=96):
    """Slab from x=0 to W between top_fn(x) and bot_fn(x); edges bevelled except at the tile ends."""
    xs = [W * i / steps for i in range(steps + 1)]
    pts = [(x, bot_fn(x)) for x in xs] + [(x, top_fn(x)) for x in reversed(xs)]
    tmp = bmesh.new()
    a = [tmp.verts.new((x, y0, z)) for x, z in pts]
    b = [tmp.verts.new((x, y1, z)) for x, z in pts]
    tmp.faces.new(a)
    tmp.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    edges = [e for e in tmp.edges
             if not all(abs(v.co.x) < 1e-3 or abs(v.co.x - W) < 1e-3 for v in e.verts)
             and not any(abs(v.co.y - y1) < 1e-3 for v in e.verts)]
    bmesh.ops.bevel(tmp, geom=edges, offset=2.0, segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    # open the tile ends: neighbouring tiles close them, and a cap would bend the smooth normals
    caps = [f for f in tmp.faces if all(abs(v.co.x) < 1e-3 for v in f.verts) or all(abs(v.co.x - W) < 1e-3 for v in f.verts)]
    bmesh.ops.delete(tmp, geom=caps, context='FACES_ONLY')
    groups.append((merge(bm, tmp), col))


def blob(bm, groups, c, r, rot, col, u=10, v=7, cut_below=None):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=u, v_segments=v, radius=1.0)
    bmesh.ops.scale(tmp, vec=Vector(r), verts=tmp.verts)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    bmesh.ops.translate(tmp, vec=Vector(c), verts=tmp.verts)
    vs = merge(bm, tmp)
    groups.append((vs, col))
    return vs


def rock(bm, groups, x, zb, w, h, lean, col, yf):
    """An angular shard standing on the bottom of the lower stratum, proud of the face."""
    tip = (x + lean, zb + h)
    pts = [(x - w / 2, ZB), (x + w / 2, ZB), (x + w / 2 + rng.uniform(-2, 2), zb + h * 0.55), tip,
           (x - w / 2 + rng.uniform(-2, 2), zb + h * rng.uniform(0.3, 0.7))]
    vs = bm_prism(bm, pts, yf - rng.uniform(2.5, 5.0), yf + 6, bevel=1.4, axis='Y')
    groups.append((vs, col))


from mathutils import Euler


def build():
    reset()
    coll = collection('ground')
    mat = material('ground', rough=0.85, vcol=True)
    bm = bmesh.new()
    groups = []
    b1 = lambda x: -27 + wave(x, B1)
    b2 = lambda x: -60 + wave(x, B2)
    stratum(bm, groups, lambda x: 0.0, b1, YF, YB, SOIL1)
    stratum(bm, groups, b1, b2, YF + 1.5, YB, SOIL2)
    stratum(bm, groups, b2, lambda x: ZB, YF + 2.5, YB, SOIL3)

    # angular rocks in the lower stratum: a jagged row of chunky slabs, as in the sprite
    x = rng.uniform(4, 14)
    while x < W - 16:
        w = rng.uniform(22, 52)
        h = rng.uniform(14, 40)
        if x + w / 2 < W - 4 and x - w / 2 > 4:
            rock(bm, groups, x, b2(x) - 42, w, h, rng.uniform(-w * 0.35, w * 0.35), rng.choice(ROCK), YF + 2.5)
        x += w * rng.uniform(0.7, 1.15)
    # small dark pebbles in the middle stratum, and chunky clods in the top one
    for i in range(14):
        px = rng.uniform(10, W - 10)
        pz = rng.uniform(b2(px) + 6, b1(px) - 5)
        blob(bm, groups, (px, YF + 1.0, pz), (rng.uniform(3, 6), 2.5, rng.uniform(2.2, 4)),
             (0, rng.uniform(-0.5, 0.5), 0), PEBBLE, u=8, v=5)
    for i in range(9):
        px = rng.uniform(12, W - 12)
        pz = rng.uniform(-22, -8)
        blob(bm, groups, (px, YF - 0.2, pz), (rng.uniform(6, 11), 2.2, rng.uniform(3, 5)),
             (0, rng.uniform(-0.3, 0.3), 0), '#c55533', u=8, v=5)

    # grass: a mat with a lobed lip hanging over the cut face, then rows of rounded tufts.
    # The front row stays low so it never hides the fighters' feet; the rows behind are taller.
    stratum(bm, groups, lambda x: 0.8, lambda x: -4.0, YF - 3.0, YB, GRASS_LO)
    x = 0.0
    while x < W:
        r = rng.uniform(5, 8)
        blob(bm, groups, (x + r, YF - 2.5, -3.5), (r, 4.0, rng.uniform(4.5, 7)),
             (0, rng.uniform(-0.3, 0.3), 0), GRASS_LO, u=8, v=5)
        x += r * 1.5
    # tufts: clumps of rounded blades fanning out
    def clump(cx, cy, hmax, n):
        for j in range(n):
            f = (j - (n - 1) / 2) / max(1, (n - 1) / 2)
            h = hmax * rng.uniform(0.6, 1.0) * (1 - 0.25 * abs(f))
            blob(bm, groups, (cx + f * 4.5 + rng.uniform(-1, 1), cy + rng.uniform(-2, 2), h * 0.42),
                 (rng.uniform(2.8, 4.0), rng.uniform(2.4, 3.2), h * 0.62),
                 (rng.uniform(-0.2, 0.2), f * 0.45 + rng.uniform(-0.1, 0.1), 0), GRASS_HI, u=6, v=5)
    rows = [(-1.0, 5.5, 3), (9.0, 14.0, 4), (21.0, 18.0, 4), (36.0, 15.0, 3)]
    for yrow, hmax, n in rows:
        x = rng.uniform(0, 8)
        while x < W:
            clump(x, yrow, hmax * rng.uniform(0.75, 1.0), n)
            x += rng.uniform(9, 14)
    for i in range(30):  # sparse tufts over the rest of the top
        clump(rng.uniform(5, W - 5), rng.uniform(55, YB - 10), rng.uniform(6, 11), 3)

    cols = piece_colors(groups, None, rng, jitter=0.07)
    lo, hi = srgb(GRASS_LO), srgb(GRASS_HI)
    grass_vs = set(v for vs, c in groups if c in (GRASS_HI, GRASS_LO) for v in vs)
    order = []
    for v in bm.verts:
        if v in grass_vs:
            t = max(0.0, min(1.0, (v.co.z + 4) / 18))
            t = t ** 0.8
            k = cols[v][0] / srgb(GRASS_HI)[0] if v in cols else 1
            order.append(tuple(min(1, (lo[i] + (hi[i] - lo[i]) * t) * (0.95 + 0.1 * k)) for i in range(3)))
        else:
            order.append(cols.get(v, srgb(SOIL2)[:3]))
    o = obj_from_bm('ground', bm, mat, coll)
    paint_verts(o, order)
    return o


g = build()
print('tris', tri_count([g]), 'dims', tuple(round(x, 1) for x in g.dimensions))

