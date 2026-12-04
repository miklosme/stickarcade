# Ground: one seamless tile of bg_ground, 504 wide (4 tiles = the 2016 px strip).
# Origin = the left end of the tile, on the ground line (GROUND = 380), on the front cut face.
# x 0..504, z = 380 - py (the screen bottom is z = -100), the cut face faces the camera (-Y).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(11)
W = 504.0
YF = 0.0          # front cut face
YB = 200.0        # back edge of the top surface
ZB = -112.0       # bottom of the soil

# Warm olive / yellow-green grass palette (matching concept-art scene-environment & ground-section)
GRASS_TOP_HI = ['#c2c42c', '#b6bc26', '#c8c830', '#aeb622']
GRASS_LIP_FR = ['#c0c22a', '#b4b824', '#c8c82e', '#a8b020']
GRASS_LIP_BK = ['#7c8c16', '#6e7e12', '#88981a', '#647410']
GRASS_MAT = '#b2b824'

# Cracked angular terracotta rock palette (no pebble dots; earthy burnt terracotta)
ROCK_UP = ['#b0451d', '#a63e1a', '#b84b22', '#9e3a17']
ROCK_MID = ['#8e3214', '#842d12', '#963717', '#7c2910']
ROCK_BOT = ['#802c12', '#74250e', '#893114', '#6c210c', '#7a2810']
ROCK_EDGE = ['#661f0b', '#5d1b09', '#70240e']
CREVICE = '#461407'


def periodic_wave(x, terms):
    """Periodic over the tile [0, W]."""
    return sum(a * math.sin(2.0 * math.pi * k * x / W + p) for k, a, p in terms)


def make_crack_profile(n_segs=9, z_base=-41.5, amp=4.0):
    """Piecewise-linear periodic angular crack line across x in [0, W]."""
    xs = [0.0]
    for i in range(1, n_segs):
        xs.append(W * i / n_segs + rng.uniform(-12.0, 12.0))
    xs.append(W)
    z0 = z_base + rng.uniform(-amp, amp)
    zs = [z0] + [z_base + rng.uniform(-amp, amp) for _ in range(n_segs - 1)] + [z0]

    def fn(x):
        x = x % W
        for i in range(len(xs) - 1):
            if xs[i] <= x <= xs[i + 1]:
                t = (x - xs[i]) / max(1e-6, xs[i + 1] - xs[i])
                return zs[i] + (zs[i + 1] - zs[i]) * t
        return z0

    return xs, zs, fn


def continuous_rock_band(bm, groups, xs, top_fn, bot_fn, y_base, y_back, y_amp, col_list,
                         bevel_bot=1.8, open_ends=True):
    """Continuous faceted angular terracotta cliff band from x=0..W (periodic, no brick gaps).
    Each column [xs[i], xs[i+1]] is a flat-shaded angular rock facet with slightly varying y depth
    and diagonal/vertical crease lines, plus a chiseled overhanging bottom lip."""
    n = len(xs) - 1
    # Periodic y offsets at top and bottom of each column boundary so x=0 matches x=W
    yt0 = y_base + rng.uniform(-y_amp, y_amp)
    yb0 = y_base + rng.uniform(-y_amp, y_amp)
    y_top = [yt0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yt0]
    y_bot = [yb0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yb0]
    # Slight diagonal shear on internal vertical facet seams
    dx_bot = [0.0] + [rng.uniform(-6.0, 6.0) for _ in range(n - 1)] + [0.0]

    for i in range(n):
        x0t, x1t = xs[i], xs[i + 1]
        x0b, x1b = xs[i] + dx_bot[i], xs[i + 1] + dx_bot[i + 1]
        zt0, zt1 = top_fn(x0t), top_fn(x1t)
        zb0, zb1 = bot_fn(x0b), bot_fn(x1b)

        tmp = bmesh.new()
        # Front face (2 triangles or quad, slightly non-planar -> triangulate into 2 crisp facets)
        f_bl = tmp.verts.new((x0b, y_bot[i], zb0))
        f_br = tmp.verts.new((x1b, y_bot[i + 1], zb1))
        f_tr = tmp.verts.new((x1t, y_top[i + 1], zt1))
        f_tl = tmp.verts.new((x0t, y_top[i], zt0))

        # Chiseled bottom undercut lip (steps back into y_back for crisp horizontal shadow!)
        u_bl = tmp.verts.new((x0b, y_bot[i] + bevel_bot * 1.4, zb0 + bevel_bot * 0.45))
        u_br = tmp.verts.new((x1b, y_bot[i + 1] + bevel_bot * 1.4, zb1 + bevel_bot * 0.45))

        b_bl = tmp.verts.new((x0b, y_back, zb0 + bevel_bot * 0.45))
        b_br = tmp.verts.new((x1b, y_back, zb1 + bevel_bot * 0.45))
        b_tr = tmp.verts.new((x1t, y_back, zt1))
        b_tl = tmp.verts.new((x0t, y_back, zt0))

        # Split front face along a diagonal to create crisp angular rock facets
        if i % 2 == 0:
            tmp.faces.new([f_bl, f_br, f_tr])
            tmp.faces.new([f_bl, f_tr, f_tl])
        else:
            tmp.faces.new([f_bl, f_br, f_tl])
            tmp.faces.new([f_br, f_tr, f_tl])

        # Chiseled bottom bevel + underside ledge
        tmp.faces.new([f_bl, u_bl, u_br, f_br])
        tmp.faces.new([u_bl, b_bl, b_br, u_br])
        # Top & back
        tmp.faces.new([f_tl, f_tr, b_tr, b_tl])
        tmp.faces.new([b_bl, b_tl, b_tr, b_br])
        if not open_ends:
            tmp.faces.new([f_bl, f_tl, b_tl, b_bl, u_bl])
            tmp.faces.new([f_br, u_br, b_br, b_tr, f_tr])

        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        vs = merge(bm, tmp)
        groups.append((vs, col_list[i % len(col_list)]))


def rock_fissure_wedge(bm, groups, x, z_top, z_bot, y_front, width, lean, col):
    """Subtle recessed diagonal crack / stepped rock chip on the upper cliff face."""
    pts = [
        (x - width * 0.5 + lean, z_bot),
        (x + width * 0.5 + lean, z_bot),
        (x + width * 0.3, z_top),
        (x - width * 0.3, z_top),
    ]
    vs = bm_prism(bm, pts, y_front, y_front + 5.0, bevel=0.7, segs=1, axis='Y')
    groups.append((vs, col))


def jagged_rock_slab(bm, groups, x0, x1, z_peak, y_front, y_back, col, bevel=2.0):
    """Chunky angular rock monolith rising from ZB with a chiseled asymmetric crown and facet ridge."""
    w = x1 - x0
    xm = 0.5 * (x0 + x1)
    style = rng.randint(0, 2)
    if style == 0:
        # Sharp asymmetric peak
        xp = x0 + w * rng.uniform(0.25, 0.75)
        zl = z_peak - rng.uniform(12.0, 26.0)
        zr = z_peak - rng.uniform(12.0, 26.0)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - rng.uniform(0.0, w * 0.08), zr),
            (xp, z_peak),
            (x0 + rng.uniform(0.0, w * 0.08), zl),
        ]
    elif style == 1:
        # Bold slanted chiseled cliff block
        tilt = rng.uniform(-13.0, 13.0)
        zl = z_peak - max(0.0, tilt)
        zr = z_peak - max(0.0, -tilt)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - rng.uniform(0.5, w * 0.12), zr - rng.uniform(5.0, 14.0)),
            (x1 - rng.uniform(w * 0.12, w * 0.28), zr),
            (x0 + rng.uniform(w * 0.12, w * 0.28), zl),
            (x0 + rng.uniform(0.5, w * 0.12), zl - rng.uniform(5.0, 14.0)),
        ]
    else:
        # Stepped double-crest jagged slab
        xl = x0 + w * rng.uniform(0.20, 0.36)
        xr = x0 + w * rng.uniform(0.64, 0.80)
        z2 = z_peak - rng.uniform(7.0, 16.0)
        z_l, z_r = (z_peak, z2) if rng.random() < 0.5 else (z2, z_peak)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - rng.uniform(0.0, w * 0.08), z_r - rng.uniform(9.0, 18.0)),
            (xr, z_r),
            (xm + rng.uniform(-w * 0.08, w * 0.08), min(z_l, z_r) - rng.uniform(4.0, 10.0)),
            (xl, z_l),
            (x0 + rng.uniform(0.0, w * 0.08), z_l - rng.uniform(9.0, 18.0)),
        ]
    vs = bm_prism(bm, pts, y_front, y_back, bevel=bevel, segs=1, axis='Y')
    groups.append((vs, col))
    return vs


def grass_mat(bm, groups):
    """Flat top grass surface at exact z=0.0 (playfield line), open at tile ends for seamless join."""
    steps = 48
    xs = [W * i / steps for i in range(steps + 1)]
    pts = [(x, -4.0) for x in xs] + [(x, 0.0) for x in reversed(xs)]
    tmp = bmesh.new()
    a = [tmp.verts.new((x, YF - 2.0, z)) for x, z in pts]
    b = [tmp.verts.new((x, YB, z)) for x, z in pts]
    tmp.faces.new(a)
    tmp.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    caps = [f for f in tmp.faces if all(abs(v.co.x) < 1e-3 for v in f.verts) or all(abs(v.co.x - W) < 1e-3 for v in f.verts)]
    bmesh.ops.delete(tmp, geom=caps, context='FACES_ONLY')
    vs = merge(bm, tmp)
    groups.append((vs, GRASS_MAT))
    return vs


def grass_leaf(bm, groups, cx, y_out, drop, width, thick, tilt, col):
    """A plump, sculpted drooping grass leaf/tongue curving over the z=0 lip and hanging down."""
    u_segs = 8
    hw = width * 0.5
    ht = thick * 0.5
    spine = [
        (0.0,         YF + 3.0,          -0.4,          hw * 0.65, ht * 0.65),
        (tilt * 0.08, YF + 0.0,           0.15,         hw * 0.90, ht * 0.90),
        (tilt * 0.25, y_out * 0.70,      -drop * 0.14,  hw * 1.00, ht * 1.00),
        (tilt * 0.52, y_out * 0.98,      -drop * 0.42,  hw * 1.06, ht * 0.96),
        (tilt * 0.80, y_out * 1.04,      -drop * 0.72,  hw * 0.96, ht * 0.86),
        (tilt * 0.96, y_out * 0.95,      -drop * 0.91,  hw * 0.70, ht * 0.64),
        (tilt * 1.04, y_out * 0.86,      -drop * 0.99,  hw * 0.30, ht * 0.28),
    ]
    tmp = bmesh.new()
    rings = []
    pts3 = [Vector((cx + sx, py, pz)) for sx, py, pz, _, _ in spine]
    for idx, (sx, py, pz, rx, ry) in enumerate(spine):
        if idx == 0:
            tang = (pts3[1] - pts3[0]).normalized()
        elif idx == len(spine) - 1:
            tang = (pts3[-1] - pts3[-2]).normalized()
        else:
            tang = (pts3[idx + 1] - pts3[idx - 1]).normalized()
        side = Vector((1.0, 0.0, 0.0))
        norm = side.cross(tang).normalized()
        side = tang.cross(norm).normalized()
        ring = []
        for k in range(u_segs):
            ang = 2.0 * math.pi * k / u_segs
            ca, sa = math.cos(ang), math.sin(ang)
            p = pts3[idx] + side * (ca * rx) + norm * (sa * ry)
            if p.z > 0.7:
                p.z = 0.7
            ring.append(tmp.verts.new(p))
        rings.append(ring)

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for k in range(u_segs):
            kn = (k + 1) % u_segs
            tmp.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    tmp.faces.new(list(reversed(rings[0])))
    tip = tmp.verts.new(pts3[-1] + Vector((0.0, 0.0, -ht * 0.35)))
    for k in range(u_segs):
        kn = (k + 1) % u_segs
        tmp.faces.new([rings[-1][k], rings[-1][kn], tip])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vs = merge(bm, tmp)
    groups.append((vs, col))
    return vs


def grass_blade(bm, groups, cx, cy, h, w, lean_x, lean_y, col):
    """A soft stylized upright grass blade on the top surface."""
    tmp = bmesh.new()
    u = 5
    rings = []
    specs = [
        (0.0,  -0.5,      w * 0.50, w * 0.38),
        (0.35,  h * 0.36, w * 0.54, w * 0.40),
        (0.75,  h * 0.72, w * 0.44, w * 0.32),
        (1.0,   h * 0.94, w * 0.22, w * 0.18),
    ]
    for f, z, rx, ry in specs:
        ox = cx + lean_x * f * f
        oy = cy + lean_y * f * f
        ring = []
        for k in range(u):
            ang = 2.0 * math.pi * k / u
            ring.append(tmp.verts.new((ox + math.cos(ang) * rx, oy + math.sin(ang) * ry, z)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for k in range(u):
            kn = (k + 1) % u
            tmp.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    tip = tmp.verts.new((cx + lean_x * 1.05, cy + lean_y * 1.05, h))
    for k in range(u):
        kn = (k + 1) % u
        tmp.faces.new([rings[-1][k], rings[-1][kn], tip])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vs = merge(bm, tmp)
    groups.append((vs, col))
    return vs


def build():
    reset()
    coll = collection('ground')
    mat = material('ground', rough=0.88, vcol=True)
    bm = bmesh.new()
    groups = []
    grass_vs = set()

    # 1. Solid dark terracotta backing core (prevents any light leak)
    core_pts = [(0.0, ZB), (W, ZB), (W, -1.5), (0.0, -1.5)]
    core_vs = bm_prism(bm, core_pts, YF + 8.0, YB, bevel=0.0, axis='Y')
    groups.append((core_vs, CREVICE))

    # 2. Periodic angular horizontal crack line between upper ledge and middle rock wall
    _, _, crack_z = make_crack_profile(n_segs=9, z_base=-41.5, amp=3.8)

    # 3. Upper terracotta cliff: CONTINUOUS faceted angular rock ledge (no uniform brick gaps!)
    n_up = 10
    up_xs = [0.0] + [W * i / n_up + rng.uniform(-10.0, 10.0) for i in range(1, n_up)] + [W]
    continuous_rock_band(
        bm, groups, up_xs,
        top_fn=lambda x: -1.0,
        bot_fn=lambda x: crack_z(x) + 0.8,
        y_base=YF + 0.0, y_back=YF + 9.0, y_amp=1.8,
        col_list=ROCK_UP, bevel_bot=2.2,
    )

    # A dark recessed horizontal shadow strip tucked right inside the crack under the upper ledge
    crack_steps = 36
    c_xs = [W * i / crack_steps for i in range(crack_steps + 1)]
    c_pts = [(x, crack_z(x) - 2.6) for x in c_xs] + [(x, crack_z(x) + 1.8) for x in reversed(c_xs)]
    tmp = bmesh.new()
    ca = [tmp.verts.new((x, YF + 3.2, z)) for x, z in c_pts]
    cb = [tmp.verts.new((x, YF + 9.0, z)) for x, z in c_pts]
    tmp.faces.new(ca)
    tmp.faces.new(list(reversed(cb)))
    for i in range(len(c_pts)):
        j = (i + 1) % len(c_pts)
        tmp.faces.new([ca[i], cb[i], cb[j], ca[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    groups.append((merge(bm, tmp), CREVICE))

    # 4. Middle/Lower terracotta wall: CONTINUOUS faceted rock wall recessed behind upper ledge
    n_mid = 11
    mid_xs = [0.0] + [W * i / n_mid + rng.uniform(-9.0, 9.0) for i in range(1, n_mid)] + [W]
    continuous_rock_band(
        bm, groups, mid_xs,
        top_fn=lambda x: crack_z(x) - 1.0,
        bot_fn=lambda x: ZB,
        y_base=YF + 3.6, y_back=YF + 9.5, y_amp=1.4,
        col_list=ROCK_MID, bevel_bot=0.0,
    )

    # 5. Bottom jagged chunky rock slab layer: bold interlocking angular slabs proud of the wall!
    # Mix of wide blocky monoliths (42..64) and sharp narrower shards (20..34) with crisp V-clefts
    bot_spans = []
    x = 0.0
    while x < W - 18.0:
        rem = W - x
        if rem < 58.0:
            w = rem
        else:
            w = rng.uniform(22.0, 56.0)
            if rem - w < 22.0:
                w = rem * 0.5
        bot_spans.append((x, x + w))
        x += w

    height_wave = [(2, 9.5, 0.5), (5, 8.0, 2.3)]
    for i, (x0, x1) in enumerate(bot_spans):
        # Crisp narrow V-cleft gap between slabs so dark shadow cuts deep between them
        cleft = rng.uniform(1.2, 3.2)
        sx0 = x0 + (cleft * 0.5 if i > 0 else 0.0)
        sx1 = x1 - (cleft * 0.5 if i < len(bot_spans) - 1 else 0.0)
        xm = 0.5 * (sx0 + sx1)
        z_peak = -55.0 + periodic_wave(xm, height_wave) + rng.uniform(-10.0, 14.0)
        z_peak = max(-72.0, min(-36.0, z_peak))
        # Proud relief (-4.5..-7.8 in front of the middle wall at +3.6) so sun casts real shadows!
        yf = YF - rng.uniform(4.4, 7.8)
        jagged_rock_slab(
            bm, groups, sx0, sx1, z_peak,
            yf, YF + 5.5,
            col=ROCK_BOT[i % len(ROCK_BOT)],
            bevel=rng.uniform(1.8, 2.6),
        )

    # Extra foreground angular rock wedges/splinters along the bottom edge
    x = rng.uniform(10.0, 24.0)
    while x < W - 26.0:
        rw = rng.uniform(18.0, 38.0)
        if x + rw < W - 6.0:
            z_peak = rng.uniform(-82.0, -63.0)
            yf = YF - rng.uniform(7.5, 9.8)
            jagged_rock_slab(
                bm, groups, x, x + rw, z_peak,
                yf, YF + 1.0,
                col=rng.choice(ROCK_EDGE),
                bevel=rng.uniform(1.4, 2.2),
            )
        x += rw + rng.uniform(18.0, 42.0)

    # 6. Top grass mat (walking surface at exact z = 0.0)
    grass_vs.update(grass_mat(bm, groups))

    # 7. Overhanging leafy grass lip: clustered drooping olive/yellow-green leaves
    lip_wave = [(4, 4.8, 0.4), (7, 3.4, 2.1), (11, 2.2, 4.5)]

    # Back/lower tier: deeper olive-green leaves hanging down in scalloped clusters (z down to -13..-27)
    n_bk = 52
    for i in range(n_bk):
        cx = W * (i + 0.5) / n_bk + rng.uniform(-2.6, 2.6)
        cx = max(2.0, min(W - 2.0, cx))
        drop = 19.5 + periodic_wave(cx, lip_wave) + rng.uniform(-3.5, 4.0)
        drop = max(12.5, min(27.0, drop))
        width = rng.uniform(10.5, 15.5)
        thick = rng.uniform(4.5, 6.2)
        y_out = YF - rng.uniform(4.5, 6.5)
        tilt = rng.uniform(-3.0, 3.0)
        vs = grass_leaf(bm, groups, cx, y_out, drop, width, thick, tilt, rng.choice(GRASS_LIP_BK))
        grass_vs.update(vs)

    # Front/upper tier: warmer golden-olive overlapping leaves (z down to -8..-19), proud for deep shadow
    n_fr = 58
    for i in range(n_fr):
        cx = W * i / n_fr + rng.uniform(0.5, 5.0)
        cx = max(1.5, min(W - 1.5, cx))
        drop = 12.8 + 0.72 * periodic_wave(cx, lip_wave) + rng.uniform(-3.0, 3.5)
        drop = max(7.5, min(19.0, drop))
        width = rng.uniform(9.0, 14.0)
        thick = rng.uniform(4.2, 5.8)
        y_out = YF - rng.uniform(7.2, 10.2)
        tilt = rng.uniform(-2.8, 2.8)
        vs = grass_leaf(bm, groups, cx, y_out, drop, width, thick, tilt, rng.choice(GRASS_LIP_FR))
        grass_vs.update(vs)

    # 8. Subtle top-edge grass tufts behind the front lip (front row <= 4.5 tall so feet stay clear)
    def tuft_cluster(cx, cy, hmax, n):
        for j in range(n):
            f = (j - (n - 1) / 2.0) / max(1.0, (n - 1) / 2.0)
            h = hmax * rng.uniform(0.65, 1.0) * (1.0 - 0.25 * abs(f))
            w = rng.uniform(2.8, 4.2)
            vs = grass_blade(
                bm, groups,
                cx + f * 3.6 + rng.uniform(-1.0, 1.0),
                cy + rng.uniform(-2.0, 2.0),
                h, w,
                lean_x=f * rng.uniform(2.0, 3.8),
                lean_y=rng.uniform(-1.0, 1.0),
                col=rng.choice(GRASS_TOP_HI),
            )
            grass_vs.update(vs)

    rows = [(4.0, 3.4, 3, 12.0, 18.0), (14.0, 6.8, 3, 14.0, 22.0), (28.0, 9.5, 4, 16.0, 25.0)]
    for yrow, hmax, n, smin, smax in rows:
        x = rng.uniform(3.0, 12.0)
        while x < W - 6.0:
            tuft_cluster(x, yrow, hmax * rng.uniform(0.75, 1.0), n)
            x += rng.uniform(smin, smax)
    for _ in range(22):
        tuft_cluster(rng.uniform(6.0, W - 6.0), rng.uniform(45.0, YB - 14.0), rng.uniform(5.0, 8.5), 3)

    # 9. Vertex colours: per-piece jitter + rich olive shading toward the bottom of hanging leaves
    cols = piece_colors(groups, None, rng, jitter=0.05)
    dark_olive = srgb('#4b5c0c')
    order = []
    grass_idx = set()
    for idx, v in enumerate(bm.verts):
        if v in grass_vs:
            grass_idx.add(idx)
            base = cols.get(v, srgb(GRASS_MAT)[:3])
            t = max(0.0, min(1.0, (v.co.z + 25.0) / 27.0))
            t = 0.50 + 0.50 * (t ** 0.78)
            order.append(tuple(min(1.0, dark_olive[c] * (1.0 - t) + base[c] * t) for c in range(3)))
        else:
            order.append(cols.get(v, srgb(ROCK_MID[0])[:3]))

    o = obj_from_bm('ground', bm, mat, coll)
    for poly in o.data.polygons:
        poly.use_smooth = all(vi in grass_idx for vi in poly.vertices)
    paint_verts(o, order)
    return o


g = build()
print('tris', tri_count([g]), 'dims', tuple(round(x, 1) for x in g.dimensions))
