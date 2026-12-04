# Windmill: s_windmill (tower) + s_windmill_wheel (sails). Origin = the tower sprite's origin
# (50, 246), on the ground, centred in depth. x = px - 50, z = 246 - py.
# The game draws the wheel at 170 above the tower origin, mirrored (xscale -1) and turned by
# g.windmill degrees. The wheel model is the mirrored sprite, so the renderer only turns it.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())

rng = random.Random(5)
A0, A1, ZTOP = 48.0, 38.5, 194.0   # apothem at the ground and at the top of the body
HUB_Z = 170.0

# Stage-calibrated base colours (multiplied by neutral warm-grey painted textures, under
# sun 3.4 + ambient 1.4 + hemi 0.5 + env 0.25 + windmill haze 0.1).
# Targets from DESIGN.md & concept-crop.png:
#   cap #975558, body #907474, foot #9c8684, window #354d59,
#   spars #71504e (top edge #b58e8a), sails #e6b0a1 / #ce9085
TOWER_CAP = '#d47a82'
TOWER_UPPER = '#c08a86'
TOWER_MID = '#bd8f8a'
TOWER_FOOT = '#d4b4ac'
LEDGE = '#8a5c5c'
WINDOW_FRAME = '#75504f'
HOLE = '#1c303b'

SPAR = '#a27779'
SPAR_EDGE = '#d8b4b2'
HUB = '#946b6e'
CLOTH_PALE = '#f8cdc1'
PATCH_COL = '#ea9d8d'
ROPE = '#4a3233'

# Soft far-layer cartoon outline inks (softer and paler than the near bushes' #5f650d)
INK_TOWER = '#5c4347'
INK_SPAR = '#543e40'
INK_SAIL = '#7e5f61'


def apo(z):
    return A0 + (A1 - A0) * z / ZTOP


def lerp_rgb(a, b, t):
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def octa_frustum(bm, z0, z1, a0, a1, bevel=0.0, segs=1, mat=0, z_rings=()):
    """8-sided frustum with optional intermediate Z rings for smooth vertical colour grading."""
    zs = [z0] + [z for z in z_rings if z0 < z < z1] + [z1]
    cos225 = math.cos(math.radians(22.5))
    tmp = bmesh.new()
    rings = []
    for z in zs:
        t = (z - z0) / max(1e-6, z1 - z0)
        r = (a0 + (a1 - a0) * t) / cos225
        ring = [tmp.verts.new((r * math.cos(math.radians(-90 + 22.5 + 45 * k)),
                               r * math.sin(math.radians(-90 + 22.5 + 45 * k)), z)) for k in range(8)]
        rings.append(ring)
    tmp.faces.new(list(reversed(rings[0])))
    tmp.faces.new(rings[-1])
    for ri in range(len(rings) - 1):
        bot, top = rings[ri], rings[ri + 1]
        for k in range(8):
            j = (k + 1) % 8
            tmp.faces.new([bot[k], bot[j], top[j], top[k]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel > 0:
        sharp = [e for e in tmp.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.95]
        if sharp:
            bmesh.ops.bevel(tmp, geom=sharp, offset=bevel, segments=segs, profile=0.5,
                            affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = mat
    return merge(bm, tmp)


def _uv_octa(bm, verts_set, u_scale=108.0, v_scale=150.0, r_ref=45.0, horizontal=False, off=(0.0, 0.0)):
    """Continuous cylindrical UVs around an octagonal tower section (constant r_ref so vertical
    planks taper smoothly with zero horizontal seam jumps across Z rings)."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.verts[0] not in verts_set:
            continue
        n = f.normal
        if abs(n.z) > 0.75:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = (co.x / u_scale + off[0], co.y / u_scale + off[1])
            continue
        fc = f.calc_center_median()
        ang_c = math.atan2(fc.x, -fc.y)
        for loop in f.loops:
            co = loop.vert.co
            ang = math.atan2(co.x, -co.y)
            da = ang - ang_c
            if da > math.pi:
                da -= 2 * math.pi
            elif da < -math.pi:
                da += 2 * math.pi
            arc = (ang_c + da) * r_ref
            if horizontal:
                # spar-wood.jpg grain runs along V, so map arc -> V for horizontal grain along ledges
                loop[uv_layer].uv = (co.z / v_scale + off[0], arc / u_scale + off[1])
            else:
                loop[uv_layer].uv = (arc / u_scale + off[0], co.z / v_scale + off[1])


def front_piece(bm, pts, d0, d1, z_ref=None, bevel=0.8, segs=1, mat=0):
    """A flat piece on the front face (-Y), pts in (x, z), depth d0..d1 out from apo(z)."""
    vs = bm_prism(bm, pts, 0, 1, bevel=bevel, segs=segs, mat=mat, axis='Z')
    for v in vs:
        x, z, d = v.co.x, v.co.y, v.co.z
        a = apo(z_ref if z_ref is not None else z)
        v.co = Vector((x, -(a + d0 + (d1 - d0) * d), z))
    return vs


def arch(cx, z0, z1, w, segs=8):
    r = w / 2.0
    pts = [(cx - r, z0), (cx + r, z0)]
    zc = z1 - r
    for i in range(segs + 1):
        a = math.pi * i / segs
        pts.append((cx + r * math.cos(a), zc + r * math.sin(a)))
    return pts


def build_tower(coll):
    bm = bmesh.new()
    vcols = {}

    c_cap = srgb(TOWER_CAP)[:3]
    c_upper = srgb(TOWER_UPPER)[:3]
    c_mid = srgb(TOWER_MID)[:3]
    c_foot = srgb(TOWER_FOOT)[:3]
    c_ledge = srgb(LEDGE)[:3]
    c_frame = srgb(WINDOW_FRAME)[:3]
    c_hole = srgb(HOLE)[:3]
    c_hub = srgb(HUB)[:3]

    # 1. Main tower body: one clean bevelled octagonal frustum (plank lines are painted in tower-planks.jpg)
    vs_body = octa_frustum(bm, 0.0, ZTOP, A0 + 3.0, A1 + 3.0, bevel=1.5, segs=1, mat=0,
                           z_rings=(45.0, 92.0, 145.0))
    _uv_octa(bm, set(vs_body), u_scale=112.0, v_scale=165.0, r_ref=45.0, off=(0.12, 0.0))
    for v in vs_body:
        z = v.co.z
        if z < 92.0:
            vcols[v] = lerp_rgb(c_foot, c_mid, z / 92.0)
        else:
            vcols[v] = lerp_rgb(c_mid, c_upper, (z - 92.0) / (ZTOP - 92.0))

    # 2. Two horizontal ledges around the tower body (silhouette + sun-catching bevels)
    for z0, z1, out in ((88.0, 96.0, 5.0), (186.0, 194.0, 5.5)):
        vs_l = octa_frustum(bm, z0, z1, apo(z0) + out, apo(z1) + out, bevel=1.4, segs=1, mat=1)
        _uv_octa(bm, set(vs_l), u_scale=130.0, v_scale=90.0, r_ref=48.0, horizontal=True, off=(0.2, z0 * 0.01))
        for v in vs_l:
            vcols[v] = c_ledge

    # 3. Arched door (lower) and arched window (upper): recessed dark blue-grey opening + frame + sill
    for idx, (z0, z1, w) in enumerate(((28.0, 54.0, 16.0), (108.0, 131.0, 15.0))):
        vs_h = front_piece(bm, arch(0, z0, z1, w, segs=7), 2.8, 3.8, z_ref=z0, bevel=0.25, segs=1, mat=2)
        for v in vs_h:
            vcols[v] = c_hole
        vs_fr = front_piece(bm, arch(0, z0 - 1.0, z1 + 2.5, w + 5.5, segs=7), 2.4, 3.4,
                            z_ref=z0, bevel=0.7, segs=1, mat=1)
        for v in vs_fr:
            vcols[v] = c_frame
        if idx == 1:
            vs_s = front_piece(bm, [(-w / 2 - 4.5, z0 - 4.8), (w / 2 + 4.5, z0 - 4.8),
                                    (w / 2 + 4.5, z0), (-w / 2 - 4.5, z0)],
                               2.8, 7.6, z_ref=z0, bevel=1.1, segs=1, mat=1)
            for v in vs_s:
                vcols[v] = c_ledge

    # 4. Cap: rim, brighter crimson planked frustum, top cornice, low crown
    vs_rim = octa_frustum(bm, 194.0, 205.0, 42.2, 43.2, bevel=1.8, segs=1, mat=1)
    _uv_octa(bm, set(vs_rim), u_scale=130.0, v_scale=90.0, r_ref=43.0, horizontal=True, off=(0.4, 0.1))
    for v in vs_rim:
        vcols[v] = c_ledge

    vs_cap = octa_frustum(bm, 205.0, 240.0, 36.8, 34.8, bevel=1.4, segs=1, mat=0)
    _uv_octa(bm, set(vs_cap), u_scale=96.0, v_scale=110.0, r_ref=36.0, off=(0.37, 0.15))
    for v in vs_cap:
        vcols[v] = c_cap

    vs_top1 = octa_frustum(bm, 239.0, 243.0, 37.5, 36.5, bevel=1.2, segs=1, mat=1)
    _uv_octa(bm, set(vs_top1), u_scale=120.0, v_scale=85.0, r_ref=37.0, horizontal=True, off=(0.1, 0.3))
    for v in vs_top1:
        vcols[v] = c_ledge

    vs_top2 = octa_frustum(bm, 243.0, 246.0, 33.0, 16.0, bevel=0.8, segs=1, mat=0)
    _uv_octa(bm, set(vs_top2), u_scale=96.0, v_scale=80.0, r_ref=28.0)
    for v in vs_top2:
        vcols[v] = c_cap

    # 5. Axle box and axle from the tower to the wheel hub
    vs_axb = front_piece(bm, [(-10, HUB_Z - 10), (10, HUB_Z - 10), (10, HUB_Z + 10), (-10, HUB_Z + 10)],
                         2.5, 7.0, z_ref=HUB_Z, bevel=1.6, segs=1, mat=1)
    for v in vs_axb:
        vcols[v] = c_ledge

    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=10, radius1=5, radius2=5, depth=14)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(tmp, vec=Vector((0, -(apo(HUB_Z) + 12), HUB_Z)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = 1
    vs_ax = merge(bm, tmp)
    for v in vs_ax:
        vcols[v] = c_hub

    # Planar UVs for small front pieces (sill, frames, axle)
    uv_layer = bm.loops.layers.uv.verify()
    mapped = set(vs_body) | set(vs_cap) | set(vs_top2)
    for f in bm.faces:
        if f.verts[0] in mapped:
            continue
        if f.material_index == 1:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = (co.z / 80.0, co.x / 100.0)

    order = [vcols.get(v, c_mid) for v in bm.verts]
    mats = [
        bpy.data.materials['tower_planks'],
        bpy.data.materials['tower_trim'],
        bpy.data.materials['tower_hole'],
    ]
    o = obj_from_bm('tower', bm, mats, coll)
    paint_verts(o, order)

    # Soft cartoon outline shell on tower body, ledges, and cap (skip floor cap and window holes)
    outline_shell(
        o, 1.25, bpy.data.materials['outline_tower'], back=1.2, depth=0.4, floor=0.0,
        skip=lambda f: f.material_index == 2 or (f.normal.z < -0.7 and all(v.co.z <= 0.25 for v in f.verts)),
    )
    return o


def _set_uvs_local(bm, verts_set, U, T, size_u, size_v, off=(0.0, 0.0), along_s=True):
    """Assign clean local UVs in an arm's (s, t, y) frame to faces touching verts_set."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.verts[0] not in verts_set:
            continue
        n_y = abs(f.normal.y)
        for loop in f.loops:
            co = loop.vert.co
            s = co.x * U.x + co.z * U.y
            t = co.x * T.x + co.z * T.y
            if along_s:
                u_val = (t if n_y > 0.45 else co.y) / size_u + off[0]
                v_val = s / size_v + off[1]
            else:
                u_val = s / size_u + off[0]
                v_val = t / size_v + off[1]
            loop[uv_layer].uv = (u_val, v_val)


def _cloth_sheet(bm, P, stations, wave_fn, y0, thick, mat_idx, face_col_fn, U, T, uv_off,
                 t_grid_fn=None, bevel=0.22):
    """Build a thin flat-ish cloth sheet from stations = [(s, t_hi, t_lo), ...] with per-station
    t values from t_grid_fn(s, thi, tlo) -> [t0, ..., t_nt] so patch seams stay razor-straight."""
    if t_grid_fn is None:
        t_grid_fn = lambda s, thi, tlo: [thi, (thi + tlo) * 0.5, tlo]
    ns = len(stations)
    t_rows = [t_grid_fn(s, thi, tlo) for s, thi, tlo in stations]
    nt = len(t_rows[0]) - 1
    tmp = bmesh.new()
    front = []
    back = []
    for (s, thi, tlo), ts in zip(stations, t_rows):
        f_row = []
        b_row = []
        for t in ts:
            frac = (thi - t) / max(1e-6, thi - tlo)
            x, z = P(s, t)
            ym = y0 + wave_fn(s, frac)
            ht = thick * 0.5
            f_row.append(tmp.verts.new((x, ym - ht, z)))
            b_row.append(tmp.verts.new((x, ym + ht, z)))
        front.append(f_row)
        back.append(b_row)

    for i in range(ns - 1):
        for j in range(nt):
            tmp.faces.new([front[i][j], front[i + 1][j], front[i + 1][j + 1], front[i][j + 1]])
            tmp.faces.new([back[i][j], back[i][j + 1], back[i + 1][j + 1], back[i + 1][j]])

    for i in range(ns - 1):
        tmp.faces.new([front[i][0], back[i][0], back[i + 1][0], front[i + 1][0]])
        tmp.faces.new([front[i + 1][nt], back[i + 1][nt], back[i][nt], front[i][nt]])
    for j in range(nt):
        tmp.faces.new([front[0][j + 1], back[0][j + 1], back[0][j], front[0][j]])
        tmp.faces.new([front[ns - 1][j], back[ns - 1][j], back[ns - 1][j + 1], front[ns - 1][j + 1]])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)

    if bevel > 0:
        rim_edges = [e for e in tmp.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.35]
        if rim_edges:
            bmesh.ops.bevel(tmp, geom=rim_edges, offset=bevel, segments=1, profile=0.5,
                            affect='EDGES', clamp_overlap=True)

    for f in tmp.faces:
        f.material_index = mat_idx

    before_f = set(bm.faces)
    vs = merge(bm, tmp)
    new_faces = [f for f in bm.faces if f not in before_f]
    _set_uvs_local(bm, set(vs), U, T, 110.0, 110.0, off=uv_off, along_s=False)

    fcols = {}
    for f in new_faces:
        c = f.calc_center_median()
        s = c.x * U.x + c.z * U.y
        t = c.x * T.x + c.z * T.y
        fcols[f] = face_col_fn(s, t)
    return vs, fcols


def _add_stitch_strip(bm, P, p0, p1, y_fn, half_w, thick, mat_idx, fcols, col_rgb, segs=3):
    """Add a pair of segmented flat cut-out decal strips (front & back of cloth) carrying painted
    stitch dashes. Segmented so the strip follows the cloth's gentle bow with zero poke-through."""
    s0, t0 = p0
    s1, t1 = p1
    ds, dt = s1 - s0, t1 - t0
    L = math.hypot(ds, dt)
    if L < 1e-3:
        return
    ns, nt = -dt / L * half_w, ds / L * half_w
    uv_layer = bm.loops.layers.uv.verify()
    u_rep = max(0.30, L / 58.0)

    for side in (-1.0, 1.0):
        y_off = side * (thick * 0.5 + 0.24)
        rows = []
        for i in range(segs + 1):
            frac = i / segs
            sc = s0 + ds * frac
            tc = t0 + dt * frac
            u = u_rep * frac
            row = []
            for sgn, v_uv in ((-1.0, 0.0), (1.0, 1.0)):
                s = sc + ns * sgn
                t = tc + nt * sgn
                x, z = P(s, t)
                y = y_fn(s, t) + y_off
                row.append((bm.verts.new((x, y, z)), (u, v_uv)))
            rows.append(row)
        for i in range(segs):
            a0, a1 = rows[i][0], rows[i][1]
            b0, b1 = rows[i + 1][0], rows[i + 1][1]
            quad = [a0, b0, b1, a1] if side < 0 else [a1, b1, b0, a0]
            f = bm.faces.new([q[0] for q in quad])
            f.material_index = mat_idx
            for loop, q in zip(f.loops, quad):
                loop[uv_layer].uv = q[1]
            fcols[f] = col_rgb


def _cloth_col(base_hex, s, t, seed_off):
    """Very subtle non-directional mottling across a flat painted cloth face."""
    c = srgb(base_hex)
    mottle = 0.018 * math.sin(s * 0.07 + seed_off) * math.cos(t * 0.09 + seed_off * 1.4)
    k = 1.0 + mottle
    return tuple(max(0.0, min(1.0, x * k)) for x in c[:3])


def build_wheel(coll, parent):
    bm = bmesh.new()
    face_cols = {}
    vert_cols = {}

    c_spar = srgb(SPAR)[:3]
    c_spar_edge = srgb(SPAR_EDGE)[:3]
    c_hub = srgb(HUB)[:3]
    c_rope = srgb(ROPE)[:3]
    c_white = (1.0, 1.0, 1.0)

    def spar_cw(s, L):
        w = 12.5 + (28.5 - 12.5) * (s / L) ** 1.2
        return 2.0 - w / 2.0

    for k in range(4):
        th = math.radians(57.5 + 90 * k)
        U = Vector((math.cos(th), math.sin(th)))      # along the arm, in (x, z)
        T = Vector((-U.y, U.x))                       # counter-clockwise side

        def P(s, t):
            p = U * s + T * t
            return (p.x, p.y)

        # ---- 1. Worn timber spar with gentle wobble and chipped/split end ----
        L = 141.0 + rng.uniform(-1.5, 1.5)
        side = []
        n = 7
        for i in range(n + 1):
            s = 6.0 + (L - 6.0) * i / n
            w = 12.5 + (28.5 - 12.5) * (s / L) ** 1.2 + rng.uniform(-1.0, 1.0)
            off = 2.0 + rng.uniform(-0.7, 0.7)
            lo, hi = off - w / 2.0, off + w / 2.0
            if i in (3, 5) and (k + i) % 2 == 0:
                hi -= rng.uniform(1.0, 2.0)
            side.append((s, lo, hi))

        _, tip_lo, tip_hi = side[-1]
        tip_mid = (tip_lo + tip_hi) * 0.5
        split_t = tip_mid + (-4.5, 3.8, -2.0, 4.2)[k]
        slant = (2.2, -1.8, 1.5, -2.0)[k]
        tip_pts = [
            P(L - slant + rng.uniform(-0.7, 0.7), tip_lo + 1.4),
            P(L + rng.uniform(0.3, 1.5), split_t - 2.0),
            P(L - rng.uniform(1.2, 2.4), split_t),
            P(L + rng.uniform(0.3, 1.6), split_t + 2.2),
            P(L + slant + rng.uniform(-0.7, 0.7), tip_hi - 1.4),
        ]
        pts = [P(s, lo) for s, lo, hi in side] + tip_pts + [P(s, hi) for s, lo, hi in reversed(side)]
        vs_spar = bm_prism(bm, pts, -3.6, 3.2, bevel=1.1, segs=1, mat=0, axis='Y')
        _set_uvs_local(bm, set(vs_spar), U, T, 48.0, 105.0, off=(rng.uniform(0, 1), rng.uniform(0, 1)), along_s=True)

        # Subtle pale rim along the bevelled edges (symmetric, so it works at any wheel rotation)
        k_j = 1.0 + rng.uniform(-0.04, 0.04)
        base_s = tuple(min(1.0, x * k_j) for x in c_spar)
        for v in vs_spar:
            if abs(v.co.y + 0.2) < 2.6:
                vert_cols[v] = c_spar_edge
            else:
                vert_cols[v] = base_s

        # Gentle cloth wave (flat painted cloth look)
        phase = k * 1.7 + 0.5
        def wave_fn(s, frac, ph=phase):
            return 0.55 * math.sin(math.pi * frac) * (0.7 + 0.3 * math.sin(s * 0.05 + ph))

        y_cloth = 0.4
        c_thick = 1.2
        uv_off = (rng.uniform(0, 1), rng.uniform(0, 1))

        def thi_at(s):
            return spar_cw(s, L) - 3.6

        # ---- 2. Four distinct torn sails: geometry for tears, flush face-colour + stitch decals for patches ----
        if k == 0:
            # Top-Right arm: long ragged pale sail with flush painted patch around s=90..108, t=-23..-39
            stations = [
                (26.0, thi_at(26.0), -21.0),
                (38.0, thi_at(38.0), -26.0),
                (48.0, thi_at(48.0), -29.5),
                (54.0, thi_at(54.0), -27.2),
                (64.0, thi_at(64.0), -33.5),
                (78.0, thi_at(78.0), -38.5),
                (90.0, thi_at(90.0), -42.5),
                (108.0, thi_at(108.0), -48.0),
                (118.0, thi_at(118.0), -50.5),
                (128.0, thi_at(128.0), -54.5),
                (136.0, thi_at(136.0), -35.0),
            ]
            def grid0(s, thi, tlo):
                t1 = thi + (tlo - thi) * 0.30
                t2 = thi + (tlo - thi) * 0.78
                return [thi, t1, t2, tlo]
            def col0(s, t):
                if 90.0 <= s <= 108.0 and -39.0 <= t <= -23.0:
                    return _cloth_col(PATCH_COL, s, t, 4.2)
                return _cloth_col(CLOTH_PALE, s, t, 1.1)
            _, fc = _cloth_sheet(bm, P, stations, wave_fn, y_cloth, c_thick, 1, col0, U, T, uv_off,
                                 t_grid_fn=grid0)
            face_cols.update(fc)

            y0_fn = lambda s, t: y_cloth + wave_fn(s, 0.5)
            for p0, p1 in (((90.0, -23.0), (108.0, -24.0)),
                           ((90.0, -37.5), (108.0, -40.0)),
                           ((90.0, -23.0), (90.0, -37.5)),
                           ((108.0, -24.0), (108.0, -40.0))):
                _add_stitch_strip(bm, P, p0, p1, y0_fn, 2.9, c_thick, 3, face_cols, c_white)

            lash_s = [33.0, 76.0, 82.0, 121.0, 127.0]

        elif k == 1:
            # Top-Left arm: jagged stepped inner tear + flush painted outer-top patch (s >= 100.5, t <= -34.5)
            stations = [
                (63.0, thi_at(63.0), -24.5),
                (68.0, thi_at(68.0), -34.5),
                (73.0, thi_at(73.0), -27.5),
                (77.0, thi_at(77.0), -37.0),
                (81.0, thi_at(81.0), -31.5),
                (84.5, thi_at(84.5), -47.5),
                (93.0, thi_at(93.0), -49.5),
                (100.5, thi_at(100.5), -52.5),
                (113.0, thi_at(113.0), -54.0),
                (122.0, thi_at(122.0), -55.2),
                (131.0, thi_at(131.0), -46.5),
                (137.5, thi_at(137.5), -36.5),
            ]
            def grid1(s, thi, tlo):
                # Keep the middle split straight at t = -34.5 across the entire patch region
                t_mid = max(tlo + 0.8, min(thi - 0.8, -34.5))
                return [thi, t_mid, tlo]
            def col1(s, t):
                if s >= 100.5 and t <= -34.5:
                    return _cloth_col(PATCH_COL, s, t, 5.1)
                return _cloth_col(CLOTH_PALE, s, t, 2.3)
            _, fc = _cloth_sheet(bm, P, stations, wave_fn, y_cloth, c_thick, 1, col1, U, T, uv_off,
                                 t_grid_fn=grid1)
            face_cols.update(fc)

            y1_fn = lambda s, t: y_cloth + wave_fn(s, max(0.0, min(1.0, (thi_at(s) - t) / max(1.0, thi_at(s) + 53.0))))
            _add_stitch_strip(bm, P, (100.5, -34.5), (100.5, -52.0), y1_fn, 3.0, c_thick, 3, face_cols, c_white)
            _add_stitch_strip(bm, P, (100.5, -34.5), (136.5, -34.5), y1_fn, 3.0, c_thick, 3, face_cols, c_white)

            lash_s = [68.0, 74.0, 123.0, 129.0]

        elif k == 2:
            # Bottom-Left arm: narrow inner flap + V-notch + wide outer section with flush middle patch (s=82..115)
            stations = [
                (40.0, thi_at(40.0), -24.5),
                (54.0, thi_at(54.0), -26.8),
                (68.0, thi_at(68.0), -25.8),
                (73.5, thi_at(73.5), -19.5),
                (77.5, thi_at(77.5), -35.0),
                (82.0, thi_at(82.0), -39.8),
                (98.0, thi_at(98.0), -41.4),
                (115.0, thi_at(115.0), -42.8),
                (128.0, thi_at(128.0), -44.5),
                (136.5, thi_at(136.5), -44.0),
                (139.0, thi_at(139.0), -39.5),
            ]
            def col2(s, t):
                if 82.0 <= s <= 115.0:
                    return _cloth_col(PATCH_COL, s, t, 8.2)
                return _cloth_col(CLOTH_PALE, s, t, 3.4)
            _, fc = _cloth_sheet(bm, P, stations, wave_fn, y_cloth, c_thick, 1, col2, U, T, uv_off)
            face_cols.update(fc)

            y2_fn = lambda s, t: y_cloth + wave_fn(s, max(0.0, min(1.0, (thi_at(s) - t) / max(1.0, thi_at(s) + 41.5))))
            _add_stitch_strip(bm, P, (82.0, thi_at(82.0) - 0.5), (82.0, -39.2), y2_fn, 3.0, c_thick, 3, face_cols, c_white)
            _add_stitch_strip(bm, P, (115.0, thi_at(115.0) - 0.5), (115.0, -42.2), y2_fn, 3.0, c_thick, 3, face_cols, c_white)

            lash_s = [66.0, 90.0, 96.0, 102.0, 131.0]

        else:
            # Bottom-Right arm: two separate pieces with a clear sky gap
            st_in = [
                (54.0, thi_at(54.0), -29.5),
                (66.0, thi_at(66.0), -30.5),
                (78.0, thi_at(78.0), -30.4),
                (87.0, thi_at(87.0), -29.2),
            ]
            _, fc_in = _cloth_sheet(bm, P, st_in, wave_fn, y_cloth, c_thick, 1,
                                    lambda s, t: _cloth_col(PATCH_COL, s, t, 6.1), U, T, uv_off,
                                    t_grid_fn=lambda s, thi, tlo: [thi, tlo])
            face_cols.update(fc_in)

            st_out = [
                (93.0, thi_at(93.0), -43.0),
                (106.0, thi_at(106.0), -44.6),
                (121.0, thi_at(121.0), -45.2),
                (133.0, thi_at(133.0), -45.0),
                (138.0, thi_at(138.0), -40.0),
            ]
            _, fc_out = _cloth_sheet(bm, P, st_out, wave_fn, y_cloth + 0.2, c_thick, 1,
                                     lambda s, t: _cloth_col(CLOTH_PALE, s, t, 7.3), U, T,
                                     (uv_off[0] + 0.5, uv_off[1] + 0.3),
                                     t_grid_fn=lambda s, thi, tlo: [thi, tlo])
            face_cols.update(fc_out)

            lash_s = [76.0, 82.0, 98.0, 124.0, 130.0]

        # ---- 3. Rope lashings bridging the open sky gap between spar and cloth ----
        for s in lash_s:
            t_spar = spar_cw(s, L)
            t_cloth = thi_at(s)
            t_mid = (t_spar + t_cloth) * 0.5
            span_t = (t_spar - t_cloth) + 6.8
            c = Vector(P(s, t_mid))
            vs_r = bm_box(bm, (c.x, -0.2, c.y), (2.2, 6.2, span_t), bevel=0.35, segs=1,
                          mat=2, rot=Matrix.Rotation(-th, 3, 'Y'))
            for v in vs_r:
                vert_cols[v] = c_rope

    # ---- 4. Hub: clean low-poly drum + domed cap ----
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=14, radius1=17, radius2=15, depth=10)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    bmesh.ops.translate(tmp, vec=Vector((0, -5.5, 0)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = 0
    vs_h1 = merge(bm, tmp)

    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=14, v_segments=6, radius=12)
    for v in tmp.verts:
        v.co.y = min(v.co.y, 0) * 0.45
    bmesh.ops.translate(tmp, vec=Vector((0, -10.5, 0)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = 0
    vs_h2 = merge(bm, tmp)

    uv_layer = bm.loops.layers.uv.verify()
    hub_set = set(vs_h1) | set(vs_h2)
    for v in hub_set:
        vert_cols[v] = c_hub
    for f in bm.faces:
        if f.verts[0] in hub_set:
            for loop in f.loops:
                loop[uv_layer].uv = (loop.vert.co.x / 52.0, loop.vert.co.z / 52.0)

    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    fcol_by_idx = {f.index: col for f, col in face_cols.items()}
    vcol_by_idx = {v.index: col for v, col in vert_cols.items()}

    mats = [
        bpy.data.materials['wheel_wood'],
        bpy.data.materials['wheel_cloth'],
        bpy.data.materials['wheel_rope'],
        bpy.data.materials['wheel_stitch'],
    ]
    o = obj_from_bm('wheel', bm, mats, coll, parent=parent)

    me = o.data
    ca = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    for poly in me.polygons:
        fc = fcol_by_idx.get(poly.index)
        for li in poly.loop_indices:
            col = fc if fc is not None else vcol_by_idx.get(me.loops[li].vertex_index, c_spar)
            ca.data[li].color = (col[0], col[1], col[2], 1.0)

    # Soft cartoon outline shells: one around spars+hub, one softer around the pink sails
    outline_shell(o, 1.2, bpy.data.materials['outline_spar'], back=0.35, depth=0.45,
                  skip=lambda f: f.material_index != 0)
    outline_shell(o, 0.95, bpy.data.materials['outline_sail'], back=0.15, depth=0.55,
                  skip=lambda f: f.material_index != 1)
    return o


reset()
material('tower_planks', rough=0.86, vcol=True, tex='windmill/tower-planks.jpg')
material('tower_trim', rough=0.86, vcol=True, tex='windmill/spar-wood.jpg')
material('tower_hole', rough=0.95, vcol=True)
material('wheel_wood', rough=0.84, vcol=True, tex='windmill/spar-wood.jpg')
material('wheel_cloth', rough=0.92, vcol=True, tex='windmill/sail-cloth.jpg')
material('wheel_rope', color=ROPE, rough=0.98, vcol=False)
material('wheel_stitch', rough=0.95, vcol=False, tex='windmill/stitch-line.png', alpha='CLIP', double_sided=True)
ink_material('outline_tower', INK_TOWER)
ink_material('outline_spar', INK_SPAR)
ink_material('outline_sail', INK_SAIL)

body = collection('body')
tower = build_tower(body)
sock = empty('socket_wheel', (0, -(apo(HUB_Z) + 19.0), HUB_Z), body, parent=tower)
wheel = build_wheel(collection('wheel'), sock)
print('tris tower', tri_count([tower]), 'wheel', tri_count([wheel]),
      'tower dims', tuple(round(x, 1) for x in tower.dimensions),
      'wheel dims', tuple(round(x, 1) for x in wheel.dimensions))
