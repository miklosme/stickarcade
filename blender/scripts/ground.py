# Ground: one seamless tile of bg_ground, 504 wide (4 tiles = the 2016 px strip).
# Origin = the left end of the tile, on the ground line (GROUND = 380), on the front cut face.
# x 0..504, z = 380 - py (the screen bottom is z = -100), the cut face faces the camera (-Y).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(29)
W = 504.0
YF = 0.0          # front cut face
YB = 200.0        # back edge of the top surface
ZB = -112.0       # bottom of the soil

# Warm sun-kissed lime-green grass palette (clearly lime-green, not lemon yellow; matches concept under warm key light)
GRASS_TOP_MAT = '#b6ba26'
GRASS_SHELF = '#bec22a'
GRASS_LIP_FR = ['#b8bd24', '#aeb41f', '#c2c62a', '#a6ac1c']
GRASS_LIP_BK = ['#8f9a16', '#849012', '#98a21a', '#7a8610']
GRASS_DARK_RIM = '#2b4005'   # dark green underside / thin crevice outline between overlapping lobes

# Warm orange-brown top soil & pale terracotta rock palette
# (Calibrated slightly brighter because soil-rock.jpg multiplies ~0.84 into vertex colours)
SOIL_UP = ['#cc642a', '#c65f27', '#d1682d', '#c25c25']
SOIL_CONTACT_SHADOW = '#3c1204'  # soft contact shadow line tucked directly under the overhanging grass lip
ROCK_WALL = ['#99401d', '#943d1b', '#9e4520', '#8f3918']
ROCK_CHUNK = ['#a24c26', '#aa532b', '#994522', '#af582e', '#94401f']
ROCK_LOW = ['#863a1c', '#7f351a', '#8d3f20']
CREVICE = '#300e05'


def periodic_wave(x, terms):
    """Periodic over the tile [0, W]."""
    return sum(a * math.sin(2.0 * math.pi * k * x / W + p) for k, a, p in terms)


# Shared periodic lip contour so the grass lobes and the soil's contact-shadow line align
LIP_WAVE = [(3, 3.4, 0.5), (6, 2.4, 2.2), (9, 1.8, 4.1)]


def lip_bottom_z(x):
    """Approximate bottom z of the overhanging grass lip at x."""
    return -(19.5 + periodic_wave(x, LIP_WAVE))


def make_crack_profile(n_segs=7, z_base=-47.0, amp=2.8):
    """Piecewise-linear periodic horizontal ledge/crack line across x in [0, W]."""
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


def clip_bm_x(tmp, x_min=0.0, x_max=W):
    """Bisect a temporary bmesh cleanly to x in [x_min, x_max] with open ends at the seam."""
    if any(v.co.x < x_min - 1e-4 for v in tmp.verts):
        bmesh.ops.bisect_plane(
            tmp,
            geom=list(tmp.verts) + list(tmp.edges) + list(tmp.faces),
            plane_co=(x_min, 0.0, 0.0),
            plane_no=(1.0, 0.0, 0.0),
            clear_inner=True,
            clear_outer=False,
        )
    if any(v.co.x > x_max + 1e-4 for v in tmp.verts):
        bmesh.ops.bisect_plane(
            tmp,
            geom=list(tmp.verts) + list(tmp.edges) + list(tmp.faces),
            plane_co=(x_max, 0.0, 0.0),
            plane_no=(1.0, 0.0, 0.0),
            clear_inner=False,
            clear_outer=True,
        )


def soil_upper_band(bm, groups, xs, top_fn, bot_fn, y_base, y_back, y_amp, col_list,
                    bevel_bot=1.8, rows=6):
    """Broad, gently sculpted upper soil band with horizontal subdivisions for smooth contact-shadow
    vertex colouring under the grass lip, plus a crisp stepped bottom ledge."""
    n = len(xs) - 1
    yt0 = y_base + rng.uniform(-y_amp, y_amp)
    yb0 = y_base + rng.uniform(-y_amp, y_amp)
    y_top = [yt0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yt0]
    y_bot = [yb0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yb0]
    dx_bot = [0.0] + [rng.uniform(-4.0, 4.0) for _ in range(n - 1)] + [0.0]

    sub = 3
    for i in range(n):
        x0t, x1t = xs[i], xs[i + 1]
        x0b, x1b = xs[i] + dx_bot[i], xs[i + 1] + dx_bot[i + 1]
        tmp = bmesh.new()
        grid = []
        for r in range(rows + 1):
            v_frac = r / rows
            row_vs = []
            for s in range(sub + 1):
                u_frac = s / sub
                xt = x0t + (x1t - x0t) * u_frac
                xb = x0b + (x1b - x0b) * u_frac
                x = xt + (xb - xt) * v_frac
                zt = top_fn(xt)
                zb = bot_fn(xb)
                z = zt + (zb - zt) * v_frac
                yt = y_top[i] + (y_top[i + 1] - y_top[i]) * u_frac
                yb = y_bot[i] + (y_bot[i + 1] - y_bot[i]) * u_frac
                y = yt + (yb - yt) * v_frac
                row_vs.append(tmp.verts.new((x, y, z)))
            grid.append(row_vs)

        front_faces = []
        for r in range(rows):
            for s in range(sub):
                f = tmp.faces.new([grid[r + 1][s], grid[r + 1][s + 1], grid[r][s + 1], grid[r][s]])
                front_faces.append(f)

        # Crisp bottom undercut ledge stepping back into the thin horizontal crack
        bot_row = grid[-1]
        u_row = [tmp.verts.new((v.co.x, v.co.y + bevel_bot * 1.4, v.co.z + bevel_bot * 0.35)) for v in bot_row]
        b_row = [tmp.verts.new((v.co.x, y_back, v.co.z + bevel_bot * 0.35)) for v in bot_row]
        under_faces = []
        for s in range(sub):
            under_faces.append(tmp.faces.new([bot_row[s], u_row[s], u_row[s + 1], bot_row[s + 1]]))
            under_faces.append(tmp.faces.new([u_row[s], b_row[s], b_row[s + 1], u_row[s + 1]]))

        tmp.normal_update()
        for f in front_faces:
            if f.normal.y > 0:
                f.normal_flip()
        for f in under_faces:
            if f.normal.z > 0:
                f.normal_flip()
        for f in tmp.faces:
            f.material_index = 0
        vs = merge(bm, tmp)
        groups.append((vs, col_list[i % len(col_list)], 'soil_up'))


def mid_rock_wall(bm, groups, xs, top_fn, bot_fn, y_base, y_back, y_amp, col_list):
    """Broad recessed terracotta wall below the horizontal crack, with a crisp lit top bevel ledge."""
    n = len(xs) - 1
    yt0 = y_base + rng.uniform(-y_amp, y_amp)
    yb0 = y_base + rng.uniform(-y_amp, y_amp)
    y_top = [yt0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yt0]
    y_bot = [yb0] + [y_base + rng.uniform(-y_amp, y_amp) for _ in range(n - 1)] + [yb0]

    for i in range(n):
        x0, x1 = xs[i], xs[i + 1]
        zt0, zt1 = top_fn(x0), top_fn(x1)
        zb0, zb1 = bot_fn(x0), bot_fn(x1)
        tmp = bmesh.new()
        # Crisp lit top bevel catching sun right below the thin crack line
        t_bl = tmp.verts.new((x0, y_top[i] + 2.4, zt0 + 1.8))
        t_br = tmp.verts.new((x1, y_top[i + 1] + 2.4, zt1 + 1.8))
        f_tl = tmp.verts.new((x0, y_top[i], zt0))
        f_tr = tmp.verts.new((x1, y_top[i + 1], zt1))
        f_bl = tmp.verts.new((x0, y_bot[i], zb0))
        f_br = tmp.verts.new((x1, y_bot[i + 1], zb1))

        ft = tmp.faces.new([f_tl, f_tr, t_br, t_bl])
        ff = tmp.faces.new([f_bl, f_br, f_tr, f_tl])
        tmp.normal_update()
        if ft.normal.z < 0:
            ft.normal_flip()
        if ff.normal.y > 0:
            ff.normal_flip()
        for f in tmp.faces:
            f.material_index = 0
        vs = merge(bm, tmp)
        groups.append((vs, col_list[i % len(col_list)], 'rock_wall'))


def rock_chunk(bm, groups, x0, x1, z_peak, y_front, y_back, col, bevel=3.8, style=None, clip_tile=False):
    """Large irregular interlocking pale terracotta rock chunk with slanted sides, chiseled jagged top,
    visible flat front facets, bold lit top bevels, and subtle crevice AO in deep side walls."""
    w = x1 - x0
    xm = 0.5 * (x0 + x1)
    if style is None:
        style = rng.randint(0, 3)

    in_l = w * rng.uniform(0.08, 0.16)
    in_r = w * rng.uniform(0.08, 0.16)

    if style == 0:
        xp = x0 + w * rng.uniform(0.32, 0.68)
        zl = z_peak - rng.uniform(14.0, 26.0)
        zr = z_peak - rng.uniform(14.0, 26.0)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - in_r, zr),
            (xp, z_peak),
            (x0 + in_l, zl),
        ]
    elif style == 1:
        tilt = rng.uniform(-14.0, 14.0)
        zl = z_peak - max(0.0, tilt)
        zr = z_peak - max(0.0, -tilt)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - in_r * 0.6, zr - rng.uniform(12.0, 22.0)),
            (x1 - in_r * 1.4, zr),
            (x0 + in_l * 1.4, zl),
            (x0 + in_l * 0.6, zl - rng.uniform(12.0, 22.0)),
        ]
    elif style == 2:
        xl = x0 + w * rng.uniform(0.22, 0.36)
        xr = x0 + w * rng.uniform(0.64, 0.78)
        z2 = z_peak - rng.uniform(8.0, 16.0)
        z_l, z_r = (z_peak, z2) if rng.random() < 0.5 else (z2, z_peak)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (x1 - in_r * 0.7, z_r - rng.uniform(14.0, 24.0)),
            (xr, z_r),
            (xm + rng.uniform(-w * 0.06, w * 0.06), min(z_l, z_r) - rng.uniform(6.0, 12.0)),
            (xl, z_l),
            (x0 + in_l * 0.7, z_l - rng.uniform(14.0, 24.0)),
        ]
    else:
        xp = x0 + w * rng.uniform(0.32, 0.68)
        pts = [
            (x0, ZB),
            (x1, ZB),
            (xp + w * 0.16, z_peak - rng.uniform(10.0, 18.0)),
            (xp, z_peak),
            (x0 + in_l, z_peak - rng.uniform(22.0, 32.0)),
        ]

    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
               for i in range(len(pts)))
    if area < 0:
        pts = list(reversed(pts))

    tmp = bmesh.new()
    a = [tmp.verts.new((u, y_front, v)) for u, v in pts]
    b = [tmp.verts.new((u, y_back, v)) for u, v in pts]
    n = len(pts)
    tmp.faces.new(a)
    tmp.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)

    if bevel > 0:
        b_edges = [e for e in tmp.edges if not all(v.co.z <= ZB + 0.5 for v in e.verts)]
        bmesh.ops.bevel(tmp, geom=b_edges, offset=bevel, segments=1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)

    # Poke the big front face slightly outward for visible flat painted facets on each chunk
    big_front = max([f for f in tmp.faces if f.normal.y < -0.7], key=lambda f: f.calc_area(), default=None)
    if big_front is not None and w > 34.0:
        res = bmesh.ops.poke(tmp, faces=[big_front])
        for v in res['verts']:
            v.co.y -= rng.uniform(1.0, 2.2)
            v.co.x += rng.uniform(-w * 0.12, w * 0.12)
            v.co.z += rng.uniform(-6.0, 6.0)

    if clip_tile:
        clip_bm_x(tmp, 0.0, W)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 0

    # Per-vertex crevice AO: recessed back/side edges inside V-clefts darken smoothly toward CREVICE
    base_lin = srgb(col)[:3]
    k_jit = 1.0 + rng.uniform(-0.035, 0.035)
    base_lin = tuple(min(1.0, c * k_jit) for c in base_lin)
    crev_lin = srgb(CREVICE)[:3]
    depth_span = max(1.0, y_back - y_front)
    tmp_cols = []
    for v in tmp.verts:
        # Depth into the crevice (0 at front face, 1 at recessed back)
        d = max(0.0, min(1.0, (v.co.y - (y_front + bevel * 0.6)) / depth_span))
        ao = 0.58 * (d ** 0.85)
        tmp_cols.append(tuple(base_lin[c] * (1.0 - ao) + crev_lin[c] * ao for c in range(3)))

    me = bpy.data.meshes.new('_tmp_rock')
    tmp.to_mesh(me)
    tmp.free()
    n_before = len(bm.verts)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bm.verts.ensure_lookup_table()
    new_vs = [bm.verts[i] for i in range(n_before, len(bm.verts))]
    groups.append((new_vs, tmp_cols, 'per_vert'))
    return new_vs


def grass_top_and_shelf(bm, groups):
    """Flat top grass surface (z=0) + continuous rounded front cushion shelf wrapping seamlessly 0..W."""
    steps = 40
    xs = [W * i / steps for i in range(steps + 1)]
    profile = [
        (YB,       -3.5),
        (YB,        0.0),
        (YF + 2.0,  0.0),
        (YF - 2.5,  0.15),
        (YF - 6.0, -1.2),
        (YF - 7.0, -3.8),
        (YF - 4.0, -6.2),
        (YF + 1.0, -5.5),
    ]
    tmp = bmesh.new()
    rings = []
    for x in xs:
        wob = 0.6 * math.sin(2.0 * math.pi * 5.0 * x / W + 0.7)
        ring = []
        for py, pz in profile:
            dy = wob if py < YF else 0.0
            ring.append(tmp.verts.new((x, py + dy, pz)))
        rings.append(ring)

    m = len(profile)
    for i in range(steps):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(m):
            kn = (k + 1) % m
            tmp.faces.new([r0[k], r1[k], r1[kn], r0[kn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 1
    vs = merge(bm, tmp)
    groups.append((vs, GRASS_SHELF, 'grass_shelf'))
    return vs


def grass_scallop_lobe(bm, groups, cx, y_out, drop, width, thick, tilt, col, clip_tile=False):
    """Broad, plump, rounded scalloped leaf lobe (mitten/paddle shape)
    curving cleanly out from the z=0 grass shelf and hanging down over the soil."""
    u_segs = 8
    hw = width * 0.5
    ht = thick * 0.5
    spine = [
        (0.0,         YF + 1.5,          -0.2,          hw * 0.75, ht * 0.68),
        (tilt * 0.15, y_out * 0.78,      -drop * 0.14,  hw * 0.98, ht * 1.00),
        (tilt * 0.45, y_out * 1.02,      -drop * 0.48,  hw * 1.03, ht * 0.96),
        (tilt * 0.78, y_out * 1.00,      -drop * 0.80,  hw * 0.90, ht * 0.82),
        (tilt * 0.95, y_out * 0.90,      -drop * 0.95,  hw * 0.52, ht * 0.50),
    ]
    tmp = bmesh.new()
    rings = []
    lobe_meta = {}
    pts3 = [Vector((cx + sx, py, pz)) for sx, py, pz, _, _ in spine]
    for idx, (sx, py, pz, rx, ry) in enumerate(spine):
        t_s = idx / (len(spine) - 1)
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
            if p.z > 0.45:
                p.z = 0.45
            v = tmp.verts.new(p)
            ring.append(v)
            lobe_meta[v] = (t_s, ca, sa)
        rings.append(ring)

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for k in range(u_segs):
            kn = (k + 1) % u_segs
            tmp.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    tmp.faces.new(list(reversed(rings[0])))
    tip = tmp.verts.new(pts3[-1] + Vector((0.0, 0.3, -ht * 0.45)))
    lobe_meta[tip] = (1.0, 0.0, 1.0)
    for k in range(u_segs):
        kn = (k + 1) % u_segs
        tmp.faces.new([rings[-1][k], rings[-1][kn], tip])

    if clip_tile:
        clip_bm_x(tmp, 0.0, W)

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 1

    base_lin = srgb(col)[:3]
    k_jit = 1.0 + rng.uniform(-0.04, 0.04)
    base_lin = tuple(min(1.0, c * k_jit) for c in base_lin)
    dark_lin = srgb(GRASS_DARK_RIM)[:3]
    vert_cols = {}
    for v in tmp.verts:
        if v in lobe_meta:
            t_s, ca, sa = lobe_meta[v]
        else:
            t_s = max(0.0, min(1.0, -v.co.z / max(1.0, drop)))
            ca, sa = 0.0, 0.0
        # Crisp dark green underside + subtle dark outline along side/bottom edges of each scallop
        rim = max(0.0, (abs(ca) - 0.56) / 0.44) ** 1.35
        under = max(0.0, (sa - 0.02) / 0.98) ** 1.05
        bot = max(0.0, (t_s - 0.50) / 0.50) ** 1.4
        shade = min(0.88, 0.54 * bot + 0.46 * under + 0.44 * rim)
        vert_cols[v] = tuple(base_lin[c] * (1.0 - shade) + dark_lin[c] * shade for c in range(3))

    tmp_list = list(tmp.verts)
    tmp_cols = [vert_cols[v] for v in tmp_list]
    me = bpy.data.meshes.new('_tmp_lobe')
    tmp.to_mesh(me)
    tmp.free()
    n_before = len(bm.verts)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bm.verts.ensure_lookup_table()
    new_vs = [bm.verts[i] for i in range(n_before, len(bm.verts))]
    groups.append((new_vs, tmp_cols, 'per_vert'))
    return new_vs


def grass_blade_ribbon(bm, groups, y_pos, height, u_repeat, u_off, segs=16, col='#cce058'):
    """Low-poly seamless ribbon along x=0..W for the fine short cutout grass blades on top."""
    tmp = bmesh.new()
    uv_layer = tmp.loops.layers.uv.verify()
    bot_vs = []
    top_vs = []
    for i in range(segs + 1):
        frac = i / segs
        x = W * frac
        dy = 0.6 * math.sin(2.0 * math.pi * 3.0 * frac + u_off * 6.0)
        bot_vs.append(tmp.verts.new((x, y_pos + dy, -0.35)))
        top_vs.append(tmp.verts.new((x, y_pos + dy - 0.6, height)))

    for i in range(segs):
        f = tmp.faces.new([bot_vs[i], bot_vs[i + 1], top_vs[i + 1], top_vs[i]])
        f.material_index = 2
        u0 = u_repeat * (i / segs) + u_off
        u1 = u_repeat * ((i + 1) / segs) + u_off
        uvs = [(u0, 0.05), (u1, 0.05), (u1, 0.98), (u0, 0.98)]
        for loop, uv in zip(f.loops, uvs):
            loop[uv_layer].uv = uv

    tmp.normal_update()
    for f in tmp.faces:
        if f.normal.y > 0:
            f.normal_flip()
    vs = merge(bm, tmp)
    groups.append((vs, col, 'blades'))
    return vs


def build():
    reset()
    coll = collection('ground')

    mat_soil = material('ground_soil', rough=0.90, vcol=True, tex='ground/soil-rock.jpg')
    mat_grass = material('ground_grass', rough=0.82, vcol=True)
    mat_blades = material('ground_blades', rough=0.86, vcol=True, tex='ground/grass-blades.png',
                          alpha='CLIP', double_sided=True)

    bm = bmesh.new()
    groups = []
    smooth_vs = set()

    # 1. Solid dark terracotta backing core (prevents any light leak)
    core_pts = [(0.0, ZB), (W, ZB), (W, -1.5), (0.0, -1.5)]
    core_vs = bm_prism(bm, core_pts, YF + 8.5, YB, bevel=0.0, mat=0, axis='Y')
    groups.append((core_vs, CREVICE, 'crevice'))

    # 2. Periodic horizontal stepped ledge / crack line between top soil and rock wall
    _, _, crack_z = make_crack_profile(n_segs=7, z_base=-47.0, amp=2.8)

    # 3. Upper orange-brown soil band: broad gentle planes + crisp overhanging bottom ledge
    n_up = 7
    up_xs = [0.0] + [W * i / n_up + rng.uniform(-10.0, 10.0) for i in range(1, n_up)] + [W]
    soil_upper_band(
        bm, groups, up_xs,
        top_fn=lambda x: -0.5,
        bot_fn=lambda x: crack_z(x) + 0.3,
        y_base=YF + 0.0, y_back=YF + 9.0, y_amp=0.65,
        col_list=SOIL_UP, bevel_bot=1.8, rows=6,
    )

    # Thin dark recessed horizontal crevice tucked inside the crack under the upper soil ledge
    crack_steps = 28
    c_xs = [W * i / crack_steps for i in range(crack_steps + 1)]
    c_pts = [(x, crack_z(x) - 1.4) for x in c_xs] + [(x, crack_z(x) + 0.8) for x in reversed(c_xs)]
    tmp = bmesh.new()
    ca = [tmp.verts.new((x, YF + 3.0, z)) for x, z in c_pts]
    cb = [tmp.verts.new((x, YF + 9.0, z)) for x, z in c_pts]
    tmp.faces.new(ca)
    tmp.faces.new(list(reversed(cb)))
    for i in range(len(c_pts)):
        j = (i + 1) % len(c_pts)
        tmp.faces.new([ca[i], cb[i], cb[j], ca[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 0
    groups.append((merge(bm, tmp), CREVICE, 'crevice'))

    # 4. Middle/lower recessed terracotta wall behind the foreground rock chunks
    n_mid = 8
    mid_xs = [0.0] + [W * i / n_mid + rng.uniform(-10.0, 10.0) for i in range(1, n_mid)] + [W]
    mid_rock_wall(
        bm, groups, mid_xs,
        top_fn=lambda x: crack_z(x) - 1.0,
        bot_fn=lambda x: ZB,
        y_base=YF + 4.2, y_back=YF + 9.5, y_amp=0.8,
        col_list=ROCK_WALL,
    )

    # 5. Large irregular interlocking pale terracotta rock chunks with slanted shoulders & V-clefts
    seam_col = ROCK_CHUNK[0]
    seam_state = rng.getstate()
    rock_chunk(bm, groups, -34.0, 34.0, -56.0, YF - 6.6, YF + 6.0, seam_col, bevel=3.8, style=1, clip_tile=True)
    rng.setstate(seam_state)
    rock_chunk(bm, groups, W - 34.0, W + 34.0, -56.0, YF - 6.6, YF + 6.0, seam_col, bevel=3.8, style=1, clip_tile=True)

    chunk_specs = [
        (30.0, -68.0, -5.0, 3),   # sharp low shard
        (68.0, -41.0, -7.8, 0),   # HERO tall jagged peak crossing the horizontal crack
        (54.0, -56.0, -6.0, 1),   # wide slanted block
        (28.0, -64.0, -5.2, 3),   # jagged pinnacle
        (76.0, -52.0, -7.2, 2),   # big double-crest monolith
        (58.0, -38.0, -8.2, 0),   # HERO tall chiseled cliff slab crossing the crack
        (42.0, -62.0, -5.6, 1),   # medium low block
        (66.0, -50.0, -6.8, 2),   # broad stepped slab
        (32.0, -66.0, -5.2, 3),   # sharp wedge
        (54.0, -56.0, -6.4, 1),   # wide angled chunk
    ]
    total_w = sum(s[0] for s in chunk_specs)
    usable = W - 56.0
    scale_w = usable / total_w
    x = 28.0
    for i, (cw, z_peak, yf, st) in enumerate(chunk_specs):
        w_scaled = cw * scale_w
        sx0 = x - 1.5
        sx1 = x + w_scaled + 1.5
        rock_chunk(
            bm, groups, sx0, sx1, z_peak,
            YF + yf, YF + 6.0,
            col=ROCK_CHUNK[(i + 1) % len(ROCK_CHUNK)],
            bevel=rng.uniform(3.2, 4.5),
            style=st,
        )
        x += w_scaled

    # Lower foreground rock wedges along the bottom edge for extra depth layering
    low_specs = [(62.0, 118.0, -78.0), (204.0, 260.0, -80.0), (366.0, 422.0, -76.0)]
    for i, (lx0, lx1, lz) in enumerate(low_specs):
        rock_chunk(
            bm, groups, lx0, lx1, lz,
            YF - rng.uniform(8.8, 10.2), YF + 1.5,
            col=ROCK_LOW[i % len(ROCK_LOW)],
            bevel=3.0,
            style=i % 3,
        )

    # 6. Top grass mat + continuous rounded shelf at z = 0
    smooth_vs.update(grass_top_and_shelf(bm, groups))

    # 7. Thick overhanging lip of BIG ROUNDED scalloped leaf lobes (2 overlapping tiers)
    n_bk = 36
    for i in range(n_bk):
        cx = W * (i + 0.5) / n_bk + rng.uniform(-2.6, 2.6)
        drop = 20.0 + periodic_wave(cx, LIP_WAVE) + rng.uniform(-3.6, 4.2)
        drop = max(13.5, min(26.5, drop))
        width = rng.uniform(14.5, 20.5)
        thick = rng.uniform(4.8, 6.2)
        y_out = YF - rng.uniform(6.2, 8.2)
        tilt = rng.uniform(-2.4, 2.4)
        col = GRASS_LIP_BK[i % len(GRASS_LIP_BK)]
        near_l = cx - width * 0.6 < 0.0
        near_r = cx + width * 0.6 > W
        st = rng.getstate()
        smooth_vs.update(grass_scallop_lobe(bm, groups, cx, y_out, drop, width, thick, tilt, col, clip_tile=(near_l or near_r)))
        if near_l:
            rng.setstate(st)
            smooth_vs.update(grass_scallop_lobe(bm, groups, cx + W, y_out, drop, width, thick, tilt, col, clip_tile=True))
        elif near_r:
            rng.setstate(st)
            smooth_vs.update(grass_scallop_lobe(bm, groups, cx - W, y_out, drop, width, thick, tilt, col, clip_tile=True))

    n_fr = 42
    for i in range(n_fr):
        cx = W * i / n_fr + rng.uniform(-1.6, 2.2)
        drop = 12.8 + 0.72 * periodic_wave(cx, LIP_WAVE) + rng.uniform(-3.2, 3.8)
        drop = max(8.0, min(18.5, drop))
        width = rng.uniform(13.0, 18.5)
        thick = rng.uniform(4.5, 5.8)
        y_out = YF - rng.uniform(9.2, 11.6)
        tilt = rng.uniform(-2.2, 2.2)
        col = GRASS_LIP_FR[i % len(GRASS_LIP_FR)]
        near_l = cx - width * 0.6 < 0.0
        near_r = cx + width * 0.6 > W
        st = rng.getstate()
        smooth_vs.update(grass_scallop_lobe(bm, groups, cx, y_out, drop, width, thick, tilt, col, clip_tile=(near_l or near_r)))
        if near_l:
            rng.setstate(st)
            smooth_vs.update(grass_scallop_lobe(bm, groups, cx + W, y_out, drop, width, thick, tilt, col, clip_tile=True))
        elif near_r:
            rng.setstate(st)
            smooth_vs.update(grass_scallop_lobe(bm, groups, cx - W, y_out, drop, width, thick, tilt, col, clip_tile=True))

    # 8. Fine short grass blades on top: 3 seamless cutout alpha ribbons
    # Front row strictly <= 5.5 tall so it never hides the fighters' feet; back rows up to 12.0
    grass_blade_ribbon(bm, groups, y_pos=2.2,  height=5.2,  u_repeat=4.0, u_off=0.00, segs=16, col='#fff0a0')
    grass_blade_ribbon(bm, groups, y_pos=13.5, height=8.8,  u_repeat=4.0, u_off=0.37, segs=16, col='#f4e692')
    grass_blade_ribbon(bm, groups, y_pos=28.0, height=11.8, u_repeat=4.0, u_off=0.71, segs=16, col='#e6d884')

    # 9. Assign per-vertex colours (with clear contact-shadow line under the grass lip on top soil)
    vcol_map = {}
    shadow_lin = srgb(SOIL_CONTACT_SHADOW)[:3]
    for verts, col_data, kind in groups:
        if kind == 'per_vert':
            for v, c in zip(verts, col_data):
                vcol_map[v] = c
        elif kind == 'soil_up':
            base = srgb(col_data)[:3]
            k = 1.0 + rng.uniform(-0.02, 0.02)
            base = tuple(min(1.0, c * k) for c in base)
            for v in verts:
                zl = lip_bottom_z(v.co.x)
                dist = zl - v.co.z
                if dist < 12.0:
                    t = max(0.0, min(1.0, (dist + 1.5) / 13.5))
                    t = t * t * (3.0 - 2.0 * t)
                    mix_sh = 0.78 * (1.0 - t)
                    vcol_map[v] = tuple(base[c] * (1.0 - mix_sh) + shadow_lin[c] * mix_sh for c in range(3))
                else:
                    vcol_map[v] = base
        else:
            base = srgb(col_data)[:3]
            k = 1.0 + rng.uniform(-0.035, 0.035)
            col = tuple(min(1.0, c * k) for c in base)
            for v in verts:
                vcol_map[v] = col

    order = []
    smooth_idx = set()
    for idx, v in enumerate(bm.verts):
        if v in smooth_vs:
            smooth_idx.add(idx)
        order.append(vcol_map.get(v, srgb(ROCK_WALL[0])[:3]))

    # Set planar UVs on all soil/rock faces (material 0) so soil-rock.jpg wraps seamlessly 0..W
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index == 0:
            for loop in f.loops:
                co = loop.vert.co
                u = co.x / W
                v = max(0.002, min(0.998, (co.z - ZB) / (0.0 - ZB)))
                loop[uv_layer].uv = (u, v)
        elif f.material_index == 1:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = (co.x / W, max(0.0, min(1.0, (co.z + 30.0) / 35.0)))

    o = obj_from_bm('ground', bm, [mat_soil, mat_grass, mat_blades], coll)
    for poly in o.data.polygons:
        poly.use_smooth = (poly.material_index == 1) and all(vi in smooth_idx for vi in poly.vertices)
    paint_verts(o, order)
    return o


g = build()
print('tris', tri_count([g]), 'dims', tuple(round(x, 1) for x in g.dimensions))
