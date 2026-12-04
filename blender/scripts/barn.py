# Barn: three-quarter forced-perspective 3D barn matching scene-environment.png & s_barn.png.
# Origin = sprite origin (151, 245) on the ground, centred in depth.
# Units: 1 = 1 game pixel. Blender +X right, +Z up, -Y toward the game camera.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
from mathutils import Euler

rng = random.Random(17)

# ---------------------------------------------------------------- Local barn dimensions
# Local coords (u, v, w):
#   u in [0, L]: long side wall (0 = front gable end, L = far right end)
#   v in [0, W]: gable width (0 = front-center corner, W = left-back corner)
#   w in [0, H]: vertical height (0 = ground)
L = 205.0
W = 128.0
H_EAVE = 180.0
H_RIDGE0 = 213.0   # front gable peak height (local)
H_RIDGE1 = 204.0   # far gable peak height (gentle stylized taper for perspective match)

# Three-quarter orientation + forced perspective warp (baked into vertices so the game's
# orthographic camera along +Y sees true converging perspective while keeping full 3D depth,
# lighting split between shadowed gable and sunlit side wall, and real overhang shadows).
# At 43 deg, the gable wall turns away from the stage's upper-right sun into shadow while the
# side wall and roof face the sun cleanly.
ANGLE_B = math.radians(43.0)
U_VEC = Vector((math.sin(ANGLE_B), math.cos(ANGLE_B)))     # +u: right and back
V_VEC = Vector((-math.cos(ANGLE_B), math.sin(ANGLE_B)))    # +v: left and back
X0 = -8.0        # front-center corner X in model space
D_CAM = 1580.0   # virtual perspective camera distance
CX = -8.0        # perspective center X
CZ = 0.0         # perspective horizon Z (0 keeps the ground line flush at z=0)
BATTER = 0.042   # subtle 4.2% inward lean toward top (hand-built stylized silhouette)
Y_CENTER = 112.0 # depth centering shift applied after perspective warp

# Structural sizes (in local units)
PLANK_T = 4.6
GAP = 1.4
TRIM_W = 10.0
TRIM_T = 5.0
ROOF_T = 7.2
OV_U_FRONT = 10.5   # roof overhang past front gable wall
OV_U_BACK = 8.0     # roof overhang past far gable wall
OV_V_FRONT = 8.0    # roof overhang past front-right side eave (shows white eave beam + overhang shadow)
OV_V_BACK = 11.5    # roof overhang past left-back gable eave

# Window opening on front gable wall (u = 0): v in [WIN_V0, WIN_V1], w in [WIN_W0, WIN_W1]
WIN_V0, WIN_V1 = 46.0, 77.0
WIN_W0, WIN_W1 = 125.0, 157.0

# Lean-to shed on right side wall (v < 0), positioned just below the front X-brace diagonal
SHED_U0, SHED_U1 = 132.0, 202.0
SHED_DEPTH = 38.0
SHED_H_WALL = 95.0
SHED_H_FRONT = 72.0

# Palette (multiplied by ~0.80-0.85 greyscale textures on slots 0 & 1)
WALL = '#782b1c'
GABLE = '#4c1b18'
TRIM = '#f1e8d6'
ROOF = '#b44443'
ROOF_DARK = '#8c2c2c'
CORE = '#060403'
HAY = '#f0bc24'
HAY_DARK = '#cf9218'


def ridge_h(u):
    t = max(0.0, min(1.0, u / L))
    return H_RIDGE0 * (1.0 - t) + H_RIDGE1 * t


def roof_h(u, v):
    """Height of roof underside at local (u, v)."""
    hr = ridge_h(u)
    dv = abs(v - W * 0.5) / (W * 0.5)
    return H_EAVE + (hr - H_EAVE) * (1.0 - dv)


def warp_point(co):
    """Map local (u, v, w) -> world (x, y, z) with 3/4 turn, subtle batter, and forced perspective."""
    u, v, w = co.x, co.y, co.z
    t = max(0.0, min(1.25, w / H_EAVE))
    k = 1.0 - BATTER * t
    ub = L * 0.5 + (u - L * 0.5) * k
    vb = W * 0.5 + (v - W * 0.5) * k
    x = X0 + ub * U_VEC.x + vb * V_VEC.x
    y = ub * U_VEC.y + vb * V_VEC.y
    s = D_CAM / (D_CAM + y)
    xp = CX + (x - CX) * s
    zp = CZ + (w - CZ) * s
    return Vector((xp, y - Y_CENTER, zp))


def add_local_prism(bm, pts_2d, d0, d1, axis, mat, groups, col, bevel=0.9, segs=1):
    ax_map = {'U': 'X', 'V': 'Y', 'W': 'Z'}[axis]
    vs = bm_prism(bm, pts_2d, d0, d1, bevel=bevel, segs=segs, mat=mat, axis=ax_map)
    groups.append((vs, col))
    return vs


def add_local_box(bm, center, size, mat, groups, col, bevel=1.2, segs=2, rot=None):
    vs = bm_box(bm, center, size, bevel=bevel, segs=segs, mat=mat, rot=rot)
    groups.append((vs, col))
    return vs


def build_gable_wall(bm, groups, u_plane, outward, has_window=False):
    """Vertical planks + horizontal gable triangle planks on u = 0 (outward=-1) or u = L (+1)."""
    w_top = H_EAVE - TRIM_W + 2.0
    n_planks = 9
    pw = W / n_planks
    for i in range(n_planks):
        v0 = i * pw + GAP * 0.5
        v1 = (i + 1) * pw - GAP * 0.5
        t = PLANK_T + rng.uniform(-0.4, 0.4)
        u0, u1 = sorted((u_plane, u_plane + outward * t))
        if has_window and v1 > WIN_V0 + 1.0 and v0 < WIN_V1 - 1.0:
            add_local_prism(bm, [(v0, 0.0), (v1, 0.0), (v1, WIN_W0), (v0, WIN_W0)],
                            u0, u1, 'U', 0, groups, WALL, bevel=0.85, segs=1)
            add_local_prism(bm, [(v0, WIN_W1), (v1, WIN_W1), (v1, w_top), (v0, w_top)],
                            u0, u1, 'U', 0, groups, WALL, bevel=0.85, segs=1)
            if v0 < WIN_V0 - 0.5:
                add_local_prism(bm, [(v0, WIN_W0), (WIN_V0, WIN_W0), (WIN_V0, WIN_W1), (v0, WIN_W1)],
                                u0, u1, 'U', 0, groups, WALL, bevel=0.65, segs=1)
            if v1 > WIN_V1 + 0.5:
                add_local_prism(bm, [(WIN_V1, WIN_W0), (v1, WIN_W0), (v1, WIN_W1), (WIN_V1, WIN_W1)],
                                u0, u1, 'U', 0, groups, WALL, bevel=0.65, segs=1)
        else:
            add_local_prism(bm, [(v0, 0.0), (v1, 0.0), (v1, w_top), (v0, w_top)],
                            u0, u1, 'U', 0, groups, WALL, bevel=0.85, segs=1)

    # Horizontal clapboards in the gable triangle above the white top beam
    hr = ridge_h(u_plane)
    w_base = H_EAVE - 5.0
    n_rows = 3
    rh = (hr - w_base) / n_rows
    for r in range(n_rows):
        z0 = w_base + r * rh + 0.5
        z1 = w_base + (r + 1) * rh - 0.5
        if z0 >= hr - 1.0:
            continue
        def half_w(z):
            frac = max(0.0, 1.0 - (z - H_EAVE) / max(hr - H_EAVE, 1.0))
            return W * 0.5 * min(1.0, frac)
        hw0 = half_w(z0)
        hw1 = half_w(min(z1, hr))
        pts = [(W * 0.5 - hw0, z0), (W * 0.5 + hw0, z0)]
        if hw1 > 1.0:
            pts += [(W * 0.5 + hw1, z1), (W * 0.5 - hw1, z1)]
        else:
            pts += [(W * 0.5, hr)]
        t = PLANK_T - 0.6 + rng.uniform(-0.25, 0.25)
        u0, u1 = sorted((u_plane, u_plane + outward * t))
        add_local_prism(bm, pts, u0, u1, 'U', 0, groups, GABLE, bevel=0.75, segs=1)


def build_side_wall(bm, groups, v_plane, outward):
    """Vertical planks on v = 0 (outward=-1, front-right wall) or v = W (+1, back wall)."""
    w_top = H_EAVE - TRIM_W + 2.0
    n_planks = 14
    pw = L / n_planks
    for i in range(n_planks):
        u0 = i * pw + GAP * 0.5
        u1 = (i + 1) * pw - GAP * 0.5
        t = PLANK_T + rng.uniform(-0.4, 0.4)
        v0, v1 = sorted((v_plane, v_plane + outward * t))
        add_local_prism(bm, [(u0, 0.0), (u1, 0.0), (u1, w_top), (u0, w_top)],
                        v0, v1, 'V', 0, groups, WALL, bevel=0.85, segs=1)


def _slab(bm, c_bot, thickness, bevel, segs, mat, groups, col):
    tmp = bmesh.new()
    c_top = [p + Vector((0, 0, thickness)) for p in c_bot]
    vb_verts = [tmp.verts.new(p) for p in c_bot]
    vt_verts = [tmp.verts.new(p) for p in c_top]
    tmp.faces.new(vb_verts)
    tmp.faces.new(list(reversed(vt_verts)))
    for k in range(4):
        kn = (k + 1) % 4
        tmp.faces.new([vb_verts[k], vt_verts[k], vt_verts[kn], vb_verts[kn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=segs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = mat
    groups.append((merge(bm, tmp), col))


def build_roof(bm, groups):
    """Chunky bevelled dusty-red roof panels on both slopes, flush ridge, front gable cap, and bargeboards."""
    u_start = -OV_U_FRONT
    u_end = L + OV_U_BACK
    n_panels = 7
    du = (u_end - u_start) / n_panels

    for slope in (-1, 1):
        v_eave = -OV_V_FRONT if slope < 0 else W + OV_V_BACK
        for i in range(n_panels):
            ua = u_start + i * du + 0.75
            ub = u_start + (i + 1) * du - 0.75
            lift = rng.uniform(-0.4, 0.4)
            va, vb = W * 0.5, v_eave
            c_bot = [
                Vector((ua, va, roof_h(ua, va) + lift)),
                Vector((ub, va, roof_h(ub, va) + lift)),
                Vector((ub, vb, roof_h(ub, vb) + lift)),
                Vector((ua, vb, roof_h(ua, vb) + lift)),
            ]
            _slab(bm, c_bot, ROOF_T, bevel=1.35, segs=2, mat=1, groups=groups, col=ROOF)

    # Subtle flush ridge seam strip along the ridge + crisp front gable peak cap (matching concept)
    rw = 4.5
    rc_bot = [
        Vector((u_start, W * 0.5 - rw, ridge_h(u_start) + ROOF_T - 4.2)),
        Vector((u_end,   W * 0.5 - rw, ridge_h(u_end)   + ROOF_T - 4.2)),
        Vector((u_end,   W * 0.5 + rw, ridge_h(u_end)   + ROOF_T - 4.2)),
        Vector((u_start, W * 0.5 + rw, ridge_h(u_start) + ROOF_T - 4.2)),
    ]
    _slab(bm, rc_bot, 4.8, bevel=1.1, segs=2, mat=1, groups=groups, col=ROOF)

    # Front gable peak block (neat squared cap at the apex, as in concept-crop.png)
    cap_bot = [
        Vector((u_start - 1.2, W * 0.5 - 5.2, ridge_h(u_start) + ROOF_T - 3.5)),
        Vector((u_start + 7.0, W * 0.5 - 5.2, ridge_h(u_start + 7.0) + ROOF_T - 3.5)),
        Vector((u_start + 7.0, W * 0.5 + 5.2, ridge_h(u_start + 7.0) + ROOF_T - 3.5)),
        Vector((u_start - 1.2, W * 0.5 + 5.2, ridge_h(u_start) + ROOF_T - 3.5)),
    ]
    _slab(bm, cap_bot, 6.2, bevel=1.2, segs=2, mat=1, groups=groups, col=ROOF_DARK)

    # Darker gable fascia / bargeboards along the front gable roof edges
    for slope in (-1, 1):
        v_eave = -OV_V_FRONT if slope < 0 else W + OV_V_BACK
        ua, ub = u_start, u_start + 4.5
        va, vb = W * 0.5, v_eave
        c_bot = [
            Vector((ua, va, roof_h(ua, va) - 3.2)),
            Vector((ub, va, roof_h(ub, va) - 3.2)),
            Vector((ub, vb, roof_h(ub, vb) - 3.2)),
            Vector((ua, vb, roof_h(ua, vb) - 3.2)),
        ]
        _slab(bm, c_bot, 5.0, bevel=0.8, segs=1, mat=1, groups=groups, col=ROOF_DARK)


def build_trim(bm, groups):
    """Cool grey-white corner posts, top eave/gable beams, and the X brace on the side wall."""
    post_w = TRIM_W
    post_h = H_EAVE + 1.0
    corners = [
        (-PLANK_T + 1.2, -PLANK_T + 1.2),       # front-center corner (closest to camera!)
        (-PLANK_T + 1.2, W + PLANK_T - 1.2),    # left gable corner
        (L + PLANK_T - 1.2, -PLANK_T + 1.2),    # far-right corner
        (L + PLANK_T - 1.2, W + PLANK_T - 1.2), # back corner
    ]
    for cu, cv in corners:
        add_local_box(bm, (cu, cv, post_h * 0.5), (post_w, post_w, post_h),
                      0, groups, TRIM, bevel=1.4, segs=1)

    # Top horizontal beam on front & back gable walls
    for u_p, sgn in ((0.0, -1), (L, 1)):
        uc = u_p + sgn * (PLANK_T + TRIM_T * 0.35)
        add_local_box(bm, (uc, W * 0.5, H_EAVE - TRIM_W * 0.52),
                      (TRIM_T + 2.0, W + 2 * PLANK_T, TRIM_W),
                      0, groups, TRIM, bevel=1.2, segs=1)

    # Top horizontal eave beam on front-right & back side walls (clearly visible below overhang)
    for v_p, sgn in ((0.0, -1), (W, 1)):
        vc = v_p + sgn * (PLANK_T + TRIM_T * 0.4)
        add_local_box(bm, (L * 0.5, vc, H_EAVE - TRIM_W * 0.58),
                      (L + 2 * PLANK_T, TRIM_T + 2.4, TRIM_W),
                      0, groups, TRIM, bevel=1.2, segs=1)

    # X-brace on the front-right side wall (v = 0, outward = -1)
    # Bottom-left -> top-right crosses IN FRONT of top-left -> bottom-right (matches concept!)
    u0, u1 = TRIM_W * 0.45, L - TRIM_W * 0.45
    z0, z1 = 0.0, H_EAVE - TRIM_W - 0.5
    for (p0, p1), depth_off, bw in (
        (((u0, z1), (u1, z0)), 0.8, 10.6),   # top-left -> bottom-right (behind)
        (((u0, z0), (u1, z1)), 3.6, 11.2),   # bottom-left -> top-right (in front!)
    ):
        P0, P1 = Vector(p0), Vector(p1)
        dd = (P1 - P0).normalized()
        pts = band(tuple(P0 - dd * 28), tuple(P1 + dd * 28), bw)
        pts = clip_poly(pts, u0 - 1.0, u1 + 1.0, z0, z1 + 1.0)
        v_hi = -PLANK_T - depth_off + 0.8
        v_lo = -PLANK_T - depth_off - 3.2
        add_local_prism(bm, pts, v_lo, v_hi, 'V', 0, groups, TRIM, bevel=1.1, segs=1)


def build_lean_to(bm, groups):
    """Small red-roofed lean-to shed projecting out from the right side wall (v < 0)."""
    u0, u1 = SHED_U0, SHED_U1
    v_front = -SHED_DEPTH
    v_back = -PLANK_T + 1.0

    def shed_roof_w(v):
        t = (v - v_back) / (v_front - v_back)
        return SHED_H_WALL * (1.0 - t) + SHED_H_FRONT * t

    # Dark core inside shed
    add_local_prism(bm, [(v_front + 2.0, 0.0), (v_back, 0.0),
                         (v_back, SHED_H_WALL - 3.0), (v_front + 2.0, SHED_H_FRONT - 3.0)],
                    u0 + 1.5, u1 - 1.5, 'U', 2, groups, CORE, bevel=0.0, segs=1)

    # Front vertical planks of shed (at v = v_front)
    n_front = 6
    du = (u1 - u0) / n_front
    for i in range(n_front):
        ua = u0 + i * du + 0.55
        ub = u0 + (i + 1) * du - 0.55
        t = PLANK_T - 0.4 + rng.uniform(-0.35, 0.35)
        add_local_prism(bm, [(ua, 0.0), (ub, 0.0), (ub, SHED_H_FRONT), (ua, SHED_H_FRONT)],
                        v_front - t, v_front, 'V', 0, groups, WALL, bevel=0.75, segs=1)

    # Side vertical planks of shed (at u = u0 and u = u1)
    n_side = 4
    dv = (v_back - v_front) / n_side
    for su, sgn in ((u0, -1), (u1, 1)):
        for i in range(n_side):
            va = v_front + i * dv + 0.55
            vb = v_front + (i + 1) * dv - 0.55
            t = PLANK_T - 0.4 + rng.uniform(-0.35, 0.35)
            sa, sb = sorted((su, su + sgn * t))
            add_local_prism(bm, [(va, 0.0), (vb, 0.0), (vb, shed_roof_w(vb)), (va, shed_roof_w(va))],
                            sa, sb, 'U', 0, groups, WALL, bevel=0.75, segs=1)

    # Lean-to roof: 4 chunky bevelled dusty-red panels sloping down toward -v
    ru0, ru1 = u0 - 5.5, u1 + 5.5
    rv_front, rv_back = v_front - 8.5, v_back + 2.0
    n_r = 4
    dru = (ru1 - ru0) / n_r
    for i in range(n_r):
        ua = ru0 + i * dru + 0.55
        ub = ru0 + (i + 1) * dru - 0.55
        lift = rng.uniform(-0.4, 0.4)
        c_bot = [
            Vector((ua, rv_back,  shed_roof_w(rv_back)  + lift)),
            Vector((ub, rv_back,  shed_roof_w(rv_back)  + lift)),
            Vector((ub, rv_front, shed_roof_w(rv_front) + lift)),
            Vector((ua, rv_front, shed_roof_w(rv_front) + lift)),
        ]
        _slab(bm, c_bot, 6.2, bevel=1.2, segs=2, mat=1, groups=groups, col=ROOF)


def build_hay(bm, groups):
    """Stylized chunky hay tuft poking out of the hayloft window + hay mound at foot of X wall."""
    def stalk(center, radii, euler, col=HAY):
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=8, v_segments=6, radius=1.0)
        bmesh.ops.scale(tmp, vec=Vector(radii), verts=tmp.verts)
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Euler(euler).to_matrix())
        bmesh.ops.translate(tmp, vec=Vector(center), verts=tmp.verts)
        for f in tmp.faces:
            f.material_index = 2
        groups.append((merge(bm, tmp), col))

    # Window hay tuft: organic splayed fan of chunky golden straw clumps (asymmetrical like concept)
    vc = (WIN_V0 + WIN_V1) * 0.5
    tuft_specs = [
        # (u_off, v_off, w_off, radii, euler, col)
        (-2.5, +14.5, -0.5, (3.0, 2.5, 6.8), (+1.10, -0.40, +0.25), HAY),       # far left jutting out
        (-4.0, +10.5, -3.2, (3.4, 2.9, 8.0), (+0.78, -0.52, +0.10), HAY),
        (-5.0, +5.5,  -5.6, (3.6, 3.1, 9.0), (+0.38, -0.48, -0.05), HAY),
        (-5.2, +0.5,  -4.8, (3.5, 3.0, 8.2), (+0.12, -0.45, +0.05), HAY),
        (-4.6, -4.5,  -3.6, (3.4, 2.9, 7.6), (-0.15, -0.48, -0.10), HAY),
        (-3.6, -8.8,  -2.2, (3.2, 2.8, 6.8), (-0.38, -0.42, -0.15), HAY),
        (-2.4, -12.0, -0.8, (2.8, 2.4, 5.8), (-0.55, -0.32, -0.18), HAY),
        (-2.0, +4.0,  -1.5, (3.5, 3.3, 6.0), (+0.30, -0.25, +0.10), HAY_DARK),
        (-1.8, -4.0,  -1.0, (3.3, 3.1, 5.6), (-0.25, -0.25, -0.10), HAY_DARK),
    ]
    for du, dv, dw, rad, eul, col in tuft_specs:
        stalk((-PLANK_T + du, vc + dv, WIN_W0 + dw), rad, eul, col)

    # Ground hay pile: chunky golden hay mounds clearly peeking above the grass at foot of X wall
    ground_specs = [
        (40.0, -8.0,  7.0, (7.0, 5.5, 9.5),  (0.10, -0.20, 0.20), HAY),
        (52.0, -10.5, 11.0,(8.5, 6.5, 13.5), (-0.10, -0.12, -0.10), HAY),
        (63.0, -8.5,  9.0, (7.5, 6.0, 11.0), (0.20, -0.28, 0.25), HAY),
        (74.0, -10.5, 8.0, (8.5, 6.0, 9.5),  (-0.18, -0.35, -0.20), HAY),
        (85.0, -8.5,  6.5, (7.5, 5.5, 8.0),  (0.15, -0.30, 0.25), HAY_DARK),
        (32.0, -6.5,  5.5, (6.5, 5.0, 7.5),  (0.25, -0.20, -0.18), HAY_DARK),
        (58.0, -5.5,  7.0, (7.5, 5.5, 9.5),  (0.0, 0.18, 0.10), HAY_DARK),
        (96.0, -9.0,  6.0, (7.0, 5.0, 7.5),  (-0.15, -0.28, 0.15), HAY),
        (108.0, -8.0, 5.0, (6.5, 4.8, 6.5),  (0.10, -0.25, -0.20), HAY_DARK),
    ]
    for u_p, v_p, w_p, rad, eul, col in ground_specs:
        stalk((u_p, v_p - PLANK_T, w_p), rad, eul, col)


def build():
    reset()
    coll = collection('barn')
    mat_wood = material('barn_wood', rough=0.86, vcol=True, tex='barn/wood-planks.jpg')
    mat_roof = material('barn_roof', rough=0.70, vcol=True, tex='barn/roof-panels.jpg')
    mat_plain = material('barn_plain', rough=0.82, vcol=True)

    bm = bmesh.new()
    groups = []

    # 1. Near-black interior core tight behind the planks (shows through plank gaps & window!)
    core_pts = [
        (0.6, 0.0), (W - 0.6, 0.0), (W - 0.6, H_EAVE - 2.0),
        (W * 0.5, H_RIDGE1 - 6.0), (0.6, H_EAVE - 2.0),
    ]
    add_local_prism(bm, core_pts, 0.6, L - 0.6, 'U', 2, groups, CORE, bevel=0.0, segs=1)

    # 2. Walls (gable ends + long sides)
    build_gable_wall(bm, groups, 0.0, -1, has_window=True)
    build_gable_wall(bm, groups, L, +1, has_window=False)
    build_side_wall(bm, groups, 0.0, -1)
    build_side_wall(bm, groups, W, +1)

    # 3. Roof panels, flush ridge, front peak cap, and gable bargeboards
    build_roof(bm, groups)

    # 4. Cool grey-white trim: corner posts, top beams, X brace
    build_trim(bm, groups)

    # 5. Lean-to shed on right side
    build_lean_to(bm, groups)

    # 6. Hayloft tuft & ground hay pile
    build_hay(bm, groups)

    # Bake 3/4 rotation + subtle batter + forced perspective into every vertex
    for v in bm.verts:
        v.co = warp_point(v.co)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Per-piece vertex colours (multiplied by textures on slots 0 & 1)
    cols = piece_colors(groups, None, rng, jitter=0.06)
    order = [cols.get(v, srgb(WALL)[:3]) for v in bm.verts]

    o = obj_from_bm('barn', bm, [mat_wood, mat_roof, mat_plain], coll)
    # Crisp flat shading on wooden planks, roof panels, and beams; smooth shading only on organic hay!
    for f in o.data.polygons:
        f.use_smooth = (f.material_index == 2)
    paint_verts(o, order)
    uv_boards(o, size=110.0, rng=rng, grain='V')
    return o


barn = build()
bb = [barn.matrix_world @ Vector(c) for c in barn.bound_box]
print('tris', tri_count([barn]),
      'dims', tuple(round(x, 1) for x in barn.dimensions),
      'x', (round(min(p.x for p in bb), 1), round(max(p.x for p in bb), 1)),
      'y', (round(min(p.y for p in bb), 1), round(max(p.y for p in bb), 1)),
      'z', (round(min(p.z for p in bb), 1), round(max(p.z for p in bb), 1)))
