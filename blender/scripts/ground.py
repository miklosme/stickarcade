# Ground: one seamless tile of bg_ground, 504 wide (4 tiles = the 2016 px strip).
# Origin = the left end of the tile, on the ground line (GROUND = 380), on the front cut face.
# x 0..504, z = 380 - py (the screen bottom is z = -100), the cut face faces the camera (-Y).
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(37)
W = 504.0
YF = 0.0          # front cut face
YB = 200.0        # back edge of the top surface
ZB = -112.0       # bottom of the soil

# Palette calibrated for stage-widget.html lighting (warm sun 3.4, flat fill 1.4, hemi 0.5, env 0.25)
# and multiplied by our neutral-grey painted textures (~0.82-0.88 mean value).
# Targets from DESIGN.md / scene-environment.png:
#   Grass blades: #d8cc4e light, #beb72a body
#   Grass lip:    #d4c52e light, #aba31d body, #867915 shadow, #4f4506 outline
#   Soil:         #c25924 upper, #b74d1f lower, #86331a shadow under lip, #642513 crack
#   Rocks:        #e48a52 / #b34d22 top edge, #943617 face, #712712 shadow, #330c05 crevice

GRASS_TOP_MAT = '#c8c03c'
GRASS_LIP_OUTLINE = '#4f4506'

# 3 overlapping tiers of hanging leaf-tongue lobes: (upper_hex, lower_hex)
# Calibrated to land on #d4c52e light, #aba31d body, #867915 shadow under warm sun
GRASS_TIER_FRONT = [('#d2c840', '#b8ae2e'), ('#ccc23c', '#b0a62a'), ('#d6cc44', '#bcb232')]
GRASS_TIER_MID   = [('#c6bc36', '#a89e24'), ('#beb432', '#a09620'), ('#cac03a', '#aca226')]
GRASS_TIER_BACK  = [('#b6ac2c', '#988e1e'), ('#aea428', '#90861c'), ('#bab030', '#9c9220')]

SOIL_UPPER_COL = '#e47a4a'
SOIL_LOWER_COL = '#ce643a'
SOIL_LIP_SHADOW = '#4a160a'
SOIL_CRACK_COL = '#541c0c'

ROCK_FACE_COLS = ['#a44426', '#9c3e22', '#ac4a2b', '#943a1f', '#a64628']
ROCK_TOP_BEVEL = '#f29864'
ROCK_SIDE_DARK = '#541b0c'
CREVICE_COL = '#360e05'


def periodic_wave(x, terms):
    """Periodic over the tile [0, W]."""
    return sum(a * math.sin(2.0 * math.pi * k * x / W + p) for k, a, p in terms)


# Shared periodic contour so grass lobes and soil contact shadow stay aligned
LIP_WAVE = [(3, 2.8, 0.4), (6, 2.0, 2.1), (9, 1.4, 4.3)]


def lip_bottom_z(x):
    """Approximate bottom z of the overhanging grass lip at x."""
    return -(27.0 + periodic_wave(x, LIP_WAVE))


def crack_z(x):
    """Smoothly wavy periodic horizontal crack line between upper and lower soil bands."""
    return -46.0 + periodic_wave(x, [(1, 1.8, 0.3), (2, 1.5, 2.1), (4, 1.1, 4.4), (7, 0.6, 1.2)])


def clip_bm_x(tmp, x_min=0.0, x_max=W):
    """Bisect a temporary bmesh cleanly to x in [x_min, x_max] with open ends at the tile seam."""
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


def merge_with_vcols(bm, tmp, vert_col_fn, groups, smooth_vs, make_smooth=False):
    """Merge tmp into bm, recording exact per-vertex linear RGB colours and smooth flags."""
    tmp_list = list(tmp.verts)
    cols = [vert_col_fn(v) for v in tmp_list]
    me = bpy.data.meshes.new('_tmp_piece')
    tmp.to_mesh(me)
    tmp.free()
    n_before = len(bm.verts)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bm.verts.ensure_lookup_table()
    new_vs = [bm.verts[i] for i in range(n_before, len(bm.verts))]
    groups.append((new_vs, cols))
    if make_smooth:
        smooth_vs.update(new_vs)
    return new_vs


def build_soil_upper(bm, groups, smooth_vs):
    """Smoothly undulating upper terracotta soil band from z=0 down to crack_z(x),
    with a crisp bottom overhanging ledge and warm ragged shadow tucked under the grass lip."""
    cols_n = 36
    rows_n = 7
    tmp = bmesh.new()
    grid = []

    def surface_y(x):
        y = YF + 0.40 * math.sin(2.0 * math.pi * 2.0 * x / W + 0.8) + 0.25 * math.sin(2.0 * math.pi * 5.0 * x / W + 2.3)
        for cx_step, amp_s in [(142.0, 1.2), (318.0, -1.0), (446.0, 0.9)]:
            d = (x - cx_step) / 12.0
            y += amp_s * math.tanh(d) * math.exp(-0.08 * d * d)
        return y

    for r in range(rows_n + 1):
        vf = r / rows_n
        row_vs = []
        for c in range(cols_n + 1):
            x = W * c / cols_n
            zt = -0.5
            zb = crack_z(x) + 0.6
            z = zt + (zb - zt) * vf
            y = surface_y(x) + (0.5 if r == rows_n else 0.0)
            row_vs.append(tmp.verts.new((x, y, z)))
        grid.append(row_vs)

    front_faces = []
    for r in range(rows_n):
        for c in range(cols_n):
            f = tmp.faces.new([grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1], grid[r][c]])
            front_faces.append(f)

    # Undercut ledge stepping back into the horizontal crack
    bot_row = grid[-1]
    u_row = [tmp.verts.new((v.co.x, v.co.y + 2.0, v.co.z + 0.45)) for v in bot_row]
    b_row = [tmp.verts.new((v.co.x, YF + 8.5, v.co.z + 0.45)) for v in bot_row]
    under_faces = []
    for c in range(cols_n):
        under_faces.append(tmp.faces.new([bot_row[c], u_row[c], u_row[c + 1], bot_row[c + 1]]))
        under_faces.append(tmp.faces.new([u_row[c], b_row[c], b_row[c + 1], u_row[c + 1]]))

    tmp.normal_update()
    for f in front_faces:
        if f.normal.y > 0:
            f.normal_flip()
    for f in under_faces:
        if f.normal.z > 0:
            f.normal_flip()
    for f in tmp.faces:
        f.material_index = 0

    base_lin = srgb(SOIL_UPPER_COL)[:3]
    sh_lin = srgb(SOIL_LIP_SHADOW)[:3]
    crack_lin = srgb(SOIL_CRACK_COL)[:3]

    def vcol(v):
        # Warm ragged shadow tucked under the overhanging grass lip (reinforces real cast shadow)
        zl = lip_bottom_z(v.co.x)
        dist = zl - v.co.z
        col = list(base_lin)
        if dist < 15.0:
            t = max(0.0, min(1.0, (dist + 0.5) / 15.5))
            t = t * t * (3.0 - 2.0 * t)
            mix_sh = 0.85 * (1.0 - t)
            col = [col[k] * (1.0 - mix_sh) + sh_lin[k] * mix_sh for k in range(3)]
        if v.co.y > YF + 1.8:
            col = [col[k] * 0.40 + crack_lin[k] * 0.60 for k in range(3)]
        drift = 1.0 + 0.025 * math.sin(2.0 * math.pi * 2.0 * v.co.x / W + 0.5)
        return tuple(min(1.0, c * drift) for c in col)

    merge_with_vcols(bm, tmp, vcol, groups, smooth_vs, make_smooth=True)


def build_crack_and_lower_soil(bm, groups, smooth_vs):
    """Thin wavy dark horizontal crack line + brighter smooth lower soil wall behind the rock slabs."""
    cols_n = 36
    # 1. Thin recessed dark horizontal crack strip
    tmp_c = bmesh.new()
    top_vs = [tmp_c.verts.new((W * c / cols_n, YF + 3.4, crack_z(W * c / cols_n) + 0.7)) for c in range(cols_n + 1)]
    bot_vs = [tmp_c.verts.new((W * c / cols_n, YF + 3.4, crack_z(W * c / cols_n) - 1.1)) for c in range(cols_n + 1)]
    for c in range(cols_n):
        f = tmp_c.faces.new([bot_vs[c], bot_vs[c + 1], top_vs[c + 1], top_vs[c]])
        f.material_index = 0
    tmp_c.normal_update()
    for f in tmp_c.faces:
        if f.normal.y > 0:
            f.normal_flip()
    crack_lin = srgb(SOIL_CRACK_COL)[:3]
    merge_with_vcols(bm, tmp_c, lambda v: crack_lin, groups, smooth_vs, make_smooth=True)

    # 2. Smooth lower soil wall (z = crack_z - 0.9 down to ZB) with a crisp lit top bevel
    rows_n = 4
    tmp = bmesh.new()
    bevel_top = []
    grid = []
    for c in range(cols_n + 1):
        x = W * c / cols_n
        zt = crack_z(x) - 0.9
        y0 = YF + 2.6 + 0.40 * math.sin(2.0 * math.pi * 3.0 * x / W + 1.4)
        bevel_top.append(tmp.verts.new((x, y0 + 2.2, zt + 1.1)))
    for r in range(rows_n + 1):
        vf = r / rows_n
        row_vs = []
        for c in range(cols_n + 1):
            x = W * c / cols_n
            zt = crack_z(x) - 0.9
            z = zt + (ZB - zt) * vf
            y = YF + 2.6 + 0.40 * math.sin(2.0 * math.pi * 3.0 * x / W + 1.4)
            row_vs.append(tmp.verts.new((x, y, z)))
        grid.append(row_vs)

    bevel_faces = []
    for c in range(cols_n):
        f = tmp.faces.new([grid[0][c], grid[0][c + 1], bevel_top[c + 1], bevel_top[c]])
        bevel_faces.append(f)
    front_faces = []
    for r in range(rows_n):
        for c in range(cols_n):
            f = tmp.faces.new([grid[r + 1][c], grid[r + 1][c + 1], grid[r][c + 1], grid[r][c]])
            front_faces.append(f)

    tmp.normal_update()
    for f in bevel_faces:
        if f.normal.z < 0:
            f.normal_flip()
    for f in front_faces:
        if f.normal.y > 0:
            f.normal_flip()
    for f in tmp.faces:
        f.material_index = 0

    lower_lin = srgb(SOIL_LOWER_COL)[:3]
    rim_lin = srgb(ROCK_TOP_BEVEL)[:3]
    bevel_set = set(bevel_top)

    def vcol(v):
        if v in bevel_set:
            return tuple(lower_lin[k] * 0.48 + rim_lin[k] * 0.52 for k in range(3))
        drift = 1.0 + 0.025 * math.sin(2.0 * math.pi * 2.0 * v.co.x / W + 2.0)
        return tuple(min(1.0, c * drift) for c in lower_lin)

    merge_with_vcols(bm, tmp, vcol, groups, smooth_vs, make_smooth=True)


def build_rock_slab(bm, groups, smooth_vs, pts_2d, y_front, y_back, col_hex, bevel=3.4, clip_tile=False):
    """Large chunky angular rock slab with a FLAT painted front face (no poked pyramid peak),
    a bold bright top bevel catching the sun, and deep warm crevices on the recessed side walls."""
    area = sum(pts_2d[i][0] * pts_2d[(i + 1) % len(pts_2d)][1] -
               pts_2d[(i + 1) % len(pts_2d)][0] * pts_2d[i][1]
               for i in range(len(pts_2d)))
    if area < 0:
        pts_2d = list(reversed(pts_2d))

    tmp = bmesh.new()
    a = [tmp.verts.new((u, y_front, v)) for u, v in pts_2d]
    b = [tmp.verts.new((u, y_back, v)) for u, v in pts_2d]
    n = len(pts_2d)
    tmp.faces.new(a)
    tmp.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)

    if bevel > 0:
        b_edges = [
            e for e in tmp.edges
            if not all(v.co.z <= ZB + 0.5 for v in e.verts)
            and all(v.co.y <= y_front + 0.5 for v in e.verts)
        ]
        bmesh.ops.bevel(tmp, geom=b_edges, offset=bevel, segments=1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)

    if clip_tile:
        clip_bm_x(tmp, 0.0, W)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 1

    base_lin = srgb(col_hex)[:3]
    k_jit = 1.0 + rng.uniform(-0.03, 0.03)
    base_lin = tuple(min(1.0, c * k_jit) for c in base_lin)
    top_lin = srgb(ROCK_TOP_BEVEL)[:3]
    side_lin = srgb(ROCK_SIDE_DARK)[:3]
    crev_lin = srgb(CREVICE_COL)[:3]
    depth_span = max(1.0, y_back - y_front)

    def vcol(v):
        nz = sum(f.normal.z for f in v.link_faces) / max(1, len(v.link_faces))
        nx = sum(f.normal.x for f in v.link_faces) / max(1, len(v.link_faces))
        d = max(0.0, min(1.0, (v.co.y - (y_front + bevel * 0.42)) / depth_span))
        if nz > 0.28 and d < 0.35:
            t_top = min(1.0, (nz - 0.28) / 0.48)
            col = [base_lin[k] * (1.0 - 0.78 * t_top) + top_lin[k] * (0.78 * t_top) for k in range(3)]
        elif nx < -0.32:
            t_s = min(1.0, (-nx - 0.32) / 0.52)
            col = [base_lin[k] * (1.0 - 0.72 * t_s) + side_lin[k] * (0.72 * t_s) for k in range(3)]
        else:
            col = list(base_lin)
        if d > 0.02:
            ao = 0.86 * (d ** 0.70)
            col = [col[k] * (1.0 - ao) + crev_lin[k] * ao for k in range(3)]
        return tuple(col)

    merge_with_vcols(bm, tmp, vcol, groups, smooth_vs, make_smooth=False)


def build_all_rock_slabs(bm, groups, smooth_vs):
    """Row of 7 large chunky angular rock slabs across 0..W with crisp slanted/stepped tops
    and angled natural crevices between them (matching concept-crop.png & ground-section.webp)."""
    # Seam slab straddling x=0 and x=W: broad angular stepped block with slanted sides
    seam_pts = [
        (-38.0, ZB), (36.0, ZB),
        (28.0, -56.0), (4.0, -54.0), (-14.0, -64.0), (-32.0, -68.0),
    ]
    st = rng.getstate()
    build_rock_slab(bm, groups, smooth_vs, seam_pts, YF - 5.4, YF + 5.8, ROCK_FACE_COLS[0], bevel=3.4, clip_tile=True)
    rng.setstate(st)
    seam_pts_r = [(x + W, z) for x, z in seam_pts]
    build_rock_slab(bm, groups, smooth_vs, seam_pts_r, YF - 5.4, YF + 5.8, ROCK_FACE_COLS[0], bevel=3.4, clip_tile=True)

    # Interior slabs: crisp slanted & notched cliff-cut silhouettes with angled sides
    # meeting closely at the base so crevices read as natural angled shadow cracks (not vertical bars)
    slabs = [
        # 1. Tall hero angular cliff slab rising slightly across the crack line
        ([(33.0, ZB), (110.0, ZB), (103.0, -49.0), (88.0, -41.0), (54.0, -50.0), (41.0, -61.0)],
         YF - 7.0, ROCK_FACE_COLS[1], 3.6),
        # 2. Broad stepped angular slab with crisp horizontal shelf & right-side notch
        ([(107.0, ZB), (191.0, ZB), (183.0, -64.0), (168.0, -56.0), (146.0, -58.0), (138.0, -51.0), (114.0, -52.0)],
         YF - 5.2, ROCK_FACE_COLS[2], 3.3),
        # 3. Slanted angular block leaning right
        ([(188.0, ZB), (255.0, ZB), (247.0, -54.0), (218.0, -62.0), (197.0, -71.0)],
         YF - 4.8, ROCK_FACE_COLS[3], 3.2),
        # 4. Wide double-stepped monolith with crisp angular notch
        ([(252.0, ZB), (341.0, ZB), (333.0, -53.0), (304.0, -49.0), (294.0, -63.0), (274.0, -55.0), (260.0, -57.0)],
         YF - 6.4, ROCK_FACE_COLS[4], 3.6),
        # 5. Tall angled cliff slab (second hero) with crisp diagonal shoulder
        ([(338.0, ZB), (411.0, ZB), (404.0, -45.0), (366.0, -52.0), (347.0, -62.0)],
         YF - 6.8, ROCK_FACE_COLS[0], 3.5),
        # 6. Broad right-side angular block meeting the seam slab cleanly
        ([(408.0, ZB), (470.0, ZB), (463.0, -60.0), (434.0, -54.0), (416.0, -64.0)],
         YF - 5.2, ROCK_FACE_COLS[2], 3.3),
    ]
    for pts, yf, col, bev in slabs:
        build_rock_slab(bm, groups, smooth_vs, pts, yf, YF + 5.8, col, bevel=bev, clip_tile=False)

    # Subtle low foreground flat-topped ledges near the bottom edge
    low_slabs = [
        ([(62.0, ZB), (122.0, ZB), (118.0, -86.0), (88.0, -82.0), (66.0, -88.0)], YF - 8.5, ROCK_FACE_COLS[3]),
        ([(272.0, ZB), (332.0, ZB), (328.0, -84.0), (298.0, -80.0), (276.0, -88.0)], YF - 8.3, ROCK_FACE_COLS[1]),
    ]
    for pts, yf, col in low_slabs:
        build_rock_slab(bm, groups, smooth_vs, pts, yf, YF + 0.8, col, bevel=2.6, clip_tile=False)


def build_grass_top_mat(bm, groups, smooth_vs):
    """Flat top grass surface (z=0, y=YF..YB) with a gentle low-profile front bevel."""
    steps = 28
    xs = [W * i / steps for i in range(steps + 1)]
    profile = [
        (YB,       -4.0),
        (YB,        0.0),
        (YF + 2.0,  0.0),
        (YF - 4.8,  0.0),
        (YF - 6.8, -1.8),
        (YF - 4.0, -5.0),
        (YF + 2.0, -5.0),
    ]
    tmp = bmesh.new()
    rings = []
    for x in xs:
        ring = [tmp.verts.new((x, py, pz)) for py, pz in profile]
        rings.append(ring)
    m = len(profile)
    for i in range(steps):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(m):
            kn = (k + 1) % m
            tmp.faces.new([r0[k], r1[k], r1[kn], r0[kn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 2
    col_lin = srgb(GRASS_TOP_MAT)[:3]
    merge_with_vcols(bm, tmp, lambda v: col_lin, groups, smooth_vs, make_smooth=True)


def build_grass_lobe(bm, groups, smooth_vs, cx, y_out, drop, width, thick, tilt, col_top, col_bot,
                     outline_w=1.60, clip_tile=False):
    """Chunky flat-fronted hanging leaf/tongue lobe (elongated rounded tongue, not a bead)
    with bright two-tone steps and an inverted-hull olive outline shell (#4f4506)."""
    u_segs = 6
    hw = width * 0.5
    ht = thick * 0.5

    # Flattened rounded-capsule cross-section: flat in front (-Y) so it never catches a shiny ball highlight
    xsec = []
    for k in range(u_segs):
        ang = 2.0 * math.pi * k / u_segs
        ca, sa = math.cos(ang), math.sin(ang)
        sy = math.copysign(abs(sa) ** 0.55, sa)
        sx = math.copysign(abs(ca) ** 0.85, ca)
        xsec.append((sx, sy))

    # 4 spine stations from z=0 down to the plump rounded tongue tip
    spine = [
        (0.0,         YF + 0.6,      -0.1,         hw * 0.78, ht * 0.72),
        (tilt * 0.28, y_out,         -drop * 0.30, hw * 0.98, ht * 1.00),
        (tilt * 0.68, y_out + 0.15,  -drop * 0.74, hw * 0.94, ht * 0.95),
        (tilt * 0.96, y_out + 0.60,  -drop * 0.94, hw * 0.56, ht * 0.65),
    ]
    pts3 = [Vector((cx + sx, py, pz)) for sx, py, pz, _, _ in spine]

    tmp = bmesh.new()
    rings = []
    meta = {}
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
        for cx_u, cy_u in xsec:
            p = pts3[idx] + side * (cx_u * rx) + norm * (cy_u * ry)
            if p.z > 0.12:
                p.z = 0.12
            v = tmp.verts.new(p)
            ring.append(v)
            meta[v] = (t_s, cy_u)
        rings.append(ring)

    body_faces = []
    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for k in range(u_segs):
            kn = (k + 1) % u_segs
            body_faces.append(tmp.faces.new([r0[k], r0[kn], r1[kn], r1[k]]))
    tmp.faces.new(list(reversed(rings[0])))
    tip = tmp.verts.new(pts3[-1] + Vector((0.0, 0.35, -ht * 0.48)))
    meta[tip] = (1.0, 0.15)
    for k in range(u_segs):
        kn = (k + 1) % u_segs
        body_faces.append(tmp.faces.new([rings[-1][k], rings[-1][kn], tip]))

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = 2

    # Build inverted-hull outline shell BEFORE clipping to [0, W] so no dark line appears at tile seams.
    # Clamp z <= -1.2 so no dark notch ever pokes out along the top grass line z = 0.
    dup = bmesh.ops.duplicate(tmp, geom=body_faces)['geom']
    o_faces = [g for g in dup if isinstance(g, bmesh.types.BMFace)]
    o_verts = [g for g in dup if isinstance(g, bmesh.types.BMVert)]
    tmp.normal_update()
    moves = [(v, v.normal.copy()) for v in o_verts]
    for v, n in moves:
        v.co.x += n.x * outline_w
        v.co.z = min(-1.2, v.co.z + n.z * outline_w)
        v.co.y += n.y * (outline_w * 0.35) + 1.35
        meta[v] = (0.0, 0.0)
    bmesh.ops.reverse_faces(tmp, faces=o_faces)
    for f in o_faces:
        f.material_index = 4

    if clip_tile:
        clip_bm_x(tmp, 0.0, W)

    top_lin = srgb(col_top)[:3]
    bot_lin = srgb(col_bot)[:3]
    jit = 1.0 + rng.uniform(-0.035, 0.035)
    top_lin = tuple(min(1.0, c * jit) for c in top_lin)
    bot_lin = tuple(min(1.0, c * jit) for c in bot_lin)

    def vcol(v):
        if v in meta:
            t_s, cy_u = meta[v]
        else:
            t_s = max(0.0, min(1.0, -v.co.z / max(1.0, drop)))
            cy_u = 0.0
        step = max(0.0, min(1.0, (t_s - 0.42) / 0.38))
        step = step * step * (3.0 - 2.0 * step)
        under = max(0.0, cy_u) * 0.18
        mix_t = min(1.0, step * 0.82 + under)
        return tuple(top_lin[k] * (1.0 - mix_t) + bot_lin[k] * mix_t for k in range(3))

    merge_with_vcols(bm, tmp, vcol, groups, smooth_vs, make_smooth=True)


def build_grass_lip_tiers(bm, groups, smooth_vs):
    """3 overlapping tiers of elongated hanging leaf-tongue lobes wrapping seamlessly across 0..W."""
    tiers = [
        # (count, y_range, drop_base, drop_wave_mul, drop_jit, w_range, thick_range, palette, phase)
        (24, (-3.6, -5.0),  24.5, 1.00, (-3.2, 4.4), (12.5, 19.0), (3.0, 3.8), GRASS_TIER_BACK,  0.35),
        (30, (-6.4, -8.0),  18.0, 0.80, (-2.8, 3.6), (12.0, 18.0), (3.0, 3.8), GRASS_TIER_MID,   0.68),
        (34, (-9.4, -11.2), 12.2, 0.55, (-2.5, 3.2), (11.5, 18.0), (2.8, 3.6), GRASS_TIER_FRONT, 0.00),
    ]
    for count, (y0, y1), d_base, d_wmul, (dj0, dj1), (w0, w1), (t0, t1), pal, phase in tiers:
        for i in range(count):
            cx = W * (i + phase) / count + rng.uniform(-2.0, 2.0)
            cx = cx % W
            drop = d_base + d_wmul * periodic_wave(cx, LIP_WAVE) + rng.uniform(dj0, dj1)
            drop = max(8.0, min(31.0, drop))
            width = rng.uniform(w0, w1)
            thick = rng.uniform(t0, t1)
            y_out = YF + rng.uniform(y0, y1)
            tilt = rng.uniform(-4.2, 4.2)
            col_top, col_bot = pal[i % len(pal)]

            near_l = cx - width * 0.7 - 2.2 < 0.0
            near_r = cx + width * 0.7 + 2.2 > W
            st = rng.getstate()
            build_grass_lobe(bm, groups, smooth_vs, cx, y_out, drop, width, thick, tilt,
                             col_top, col_bot, clip_tile=(near_l or near_r))
            if near_l:
                rng.setstate(st)
                build_grass_lobe(bm, groups, smooth_vs, cx + W, y_out, drop, width, thick, tilt,
                                 col_top, col_bot, clip_tile=True)
            elif near_r:
                rng.setstate(st)
                build_grass_lobe(bm, groups, smooth_vs, cx - W, y_out, drop, width, thick, tilt,
                                 col_top, col_bot, clip_tile=True)


def build_grass_blade_ribbon(bm, groups, smooth_vs, y_pos, height, u_repeat, u_off, segs=16, col='#f4f8dc'):
    """Seamless alpha-cutout ribbon along x=0..W for the fine bright yellow grass blades on top."""
    tmp = bmesh.new()
    uv_layer = tmp.loops.layers.uv.verify()
    bot_vs = []
    top_vs = []
    for i in range(segs + 1):
        frac = i / segs
        x = W * frac
        dy = 0.5 * math.sin(2.0 * math.pi * 3.0 * frac + u_off * 6.0)
        bot_vs.append(tmp.verts.new((x, y_pos + dy, -0.35)))
        top_vs.append(tmp.verts.new((x, y_pos + dy + 1.2, height)))

    for i in range(segs):
        f = tmp.faces.new([bot_vs[i], bot_vs[i + 1], top_vs[i + 1], top_vs[i]])
        f.material_index = 3
        u0 = u_repeat * (i / segs) + u_off
        u1 = u_repeat * ((i + 1) / segs) + u_off
        # Start at v=0.18 so individual fine blades separate cleanly without a solid wall at the base
        uvs = [(u0, 0.18), (u1, 0.18), (u1, 0.94), (u0, 0.94)]
        for loop, uv in zip(f.loops, uvs):
            loop[uv_layer].uv = uv

    tmp.normal_update()
    for f in tmp.faces:
        if f.normal.y > 0:
            f.normal_flip()
    col_lin = srgb(col)[:3]
    merge_with_vcols(bm, tmp, lambda v: col_lin, groups, smooth_vs, make_smooth=False)


def build():
    reset()
    coll = collection('ground')

    mat_soil    = material('ground_soil',   rough=0.94, vcol=True, tex='ground/soil-upper.jpg')
    mat_rock    = material('ground_rock',   rough=0.92, vcol=True, tex='ground/rock-slab.jpg')
    mat_grass   = material('ground_grass',  rough=0.92, vcol=True, tex='ground/grass-lip.jpg')
    mat_blades  = material('ground_blades', rough=0.90, vcol=True, tex='ground/grass-blades.png',
                           alpha='CLIP', double_sided=True)
    mat_outline = ink_material('outline_grass', GRASS_LIP_OUTLINE)

    bm = bmesh.new()
    groups = []
    smooth_vs = set()

    # 1. Solid dark crevice backing core (no light leaks, open at tile ends)
    core_pts = [(0.0, ZB), (W, ZB), (W, -1.5), (0.0, -1.5)]
    core_vs = bm_prism(bm, core_pts, YF + 6.8, YB, bevel=0.0, mat=1, axis='Y')
    crev_lin = srgb(CREVICE_COL)[:3]
    groups.append((core_vs, [crev_lin] * len(core_vs)))

    # 2. Upper painted soil band + wavy dark crack + lower painted soil wall
    build_soil_upper(bm, groups, smooth_vs)
    build_crack_and_lower_soil(bm, groups, smooth_vs)

    # 3. Large angular rock slabs with flat painted faces, bright top bevels, deep crevices
    build_all_rock_slabs(bm, groups, smooth_vs)

    # 4. Flat grass top mat + 3 overlapping tiers of chunky leaf-tongue lobes with olive outline shell
    build_grass_top_mat(bm, groups, smooth_vs)
    build_grass_lip_tiers(bm, groups, smooth_vs)

    # 5. Dense bright yellow grass blades on top: 3 seamless alpha-cutout ribbons
    # Front row strictly <= 5.2 tall so the cast's feet are never hidden
    build_grass_blade_ribbon(bm, groups, smooth_vs, y_pos=1.6,  height=5.2,  u_repeat=5.0, u_off=0.00, col='#e4dea8')
    build_grass_blade_ribbon(bm, groups, smooth_vs, y_pos=10.0, height=8.4,  u_repeat=5.0, u_off=0.33, col='#dcd69c')
    build_grass_blade_ribbon(bm, groups, smooth_vs, y_pos=22.0, height=11.4, u_repeat=5.0, u_off=0.67, col='#d0ca8e')

    # 6. Collect per-vertex colours and smooth vertex indices
    vcol_map = {}
    for verts, cols in groups:
        for v, c in zip(verts, cols):
            vcol_map[v] = c

    order = []
    smooth_idx = set()
    fallback = srgb(SOIL_LOWER_COL)[:3]
    for idx, v in enumerate(bm.verts):
        if v in smooth_vs:
            smooth_idx.add(idx)
        order.append(vcol_map.get(v, fallback))

    # 7. Seamless planar UVs per material (exact integer repeats across W so tiles join seamlessly)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        mi = f.material_index
        if mi == 0:
            for loop in f.loops:
                co = loop.vert.co
                u = co.x / W
                v = max(0.01, min(0.99, (co.z - ZB) / (0.0 - ZB)))
                loop[uv_layer].uv = (u, v)
        elif mi == 1:
            for loop in f.loops:
                co = loop.vert.co
                u = (co.x / W) * 2.0
                v = (co.z - ZB) / 112.0
                loop[uv_layer].uv = (u, v)
        elif mi == 2:
            for loop in f.loops:
                co = loop.vert.co
                u = (co.x / W) * 6.0
                v = (co.z + co.y * 0.25) / 84.0
                loop[uv_layer].uv = (u, v)

    o = obj_from_bm('ground', bm, [mat_soil, mat_rock, mat_grass, mat_blades, mat_outline], coll)
    for poly in o.data.polygons:
        if poly.material_index in (0, 2, 4):
            poly.use_smooth = all(vi in smooth_idx for vi in poly.vertices)
        else:
            poly.use_smooth = False
    paint_verts(o, order)
    return o


g = build()
print('tris', tri_count([g]), 'dims', tuple(round(x, 1) for x in g.dimensions))
