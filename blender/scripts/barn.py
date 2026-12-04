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
H_RIDGE0 = 214.0   # front gable peak height (local)
H_RIDGE1 = 205.0   # far gable peak height (gentle stylized taper for perspective match)

# Three-quarter orientation + forced perspective warp (baked into vertices so the game's
# orthographic camera along +Y sees true converging perspective while keeping full 3D depth,
# lighting split between shadowed gable and sunlit side wall, and real overhang shadows).
ANGLE_B = math.radians(43.0)
U_VEC = Vector((math.sin(ANGLE_B), math.cos(ANGLE_B)))     # +u: right and back
V_VEC = Vector((-math.cos(ANGLE_B), math.sin(ANGLE_B)))    # +v: left and back
X0 = -8.0        # front-center corner X in model space
D_CAM = 1580.0   # virtual perspective camera distance
CX = -8.0        # perspective center X
CZ = 0.0         # perspective horizon Z (0 keeps the ground line flush at z=0)
BATTER = 0.044   # subtle inward lean toward top (hand-built stylized silhouette)
Y_CENTER = 112.0 # depth centering shift applied after perspective warp

# Structural sizes (in local units)
WALL_T = 4.6
TRIM_W = 13.0       # chunky cartoon posts & top beams
TRIM_T = 6.2
ROOF_T = 8.4
OV_U_FRONT = 11.5   # roof overhang past front gable wall
OV_U_BACK = 8.0     # roof overhang past far gable wall
OV_V_FRONT = 11.0   # roof overhang past front-right side eave
OV_V_BACK = 12.0    # roof overhang past left-back gable eave

# Window opening on front gable wall (u = 0): v in [WIN_V0, WIN_V1], w in [WIN_W0, WIN_W1]
WIN_V0, WIN_V1 = 44.0, 77.0
WIN_W0, WIN_W1 = 123.0, 158.0

# Lean-to shed on right side wall (v < 0), peeking out below the X-brace intersection
SHED_U0, SHED_U1 = 128.0, 202.0
SHED_DEPTH = 42.0
SHED_H_WALL = 106.0
SHED_H_FRONT = 77.0

# ---------------------------------------------------------------- Palette
# Calibrated for stage lighting (sun 3.4 warm, ambient 1.4 cool, hemi 0.5, env 0.25)
# and multiplied by ~0.82-0.85 greyscale painted textures.
# Target rendered values (DESIGN.md & scene-environment.png):
#   Long wall:       #884a34 - #9a4a34
#   Gable wall:      #422c28 (clearly red-brown in shade, plank lines visible)
#   Gable triangle:  #512229 (deep burgundy-maroon under roof overhang)
#   Trim in light:   #e5d6bf (warm cream)
#   Trim in shade:   #8ea0ab (cool blue-grey)
#   Roof body:       #c86566 (coral)
#   Roof lower edge: #d0adaa (pale coral-pink rim)
#   Roof underside:  #4b181c - #5c2731 (deep rose-maroon, never black)
#   Hay:             #ecc93c top / #bd9739 body / #977025 underside
COL_LONG_WALL = '#92402d'
COL_GABLE_WALL = '#6c4942'
COL_GABLE_TRI = '#885255'
COL_TRIM_LIT = '#fff8ea'
COL_TRIM_SHADE = '#e8f3fa'
COL_TRIM_EAVE = '#94a6b2'
COL_ROOF_BODY = '#a6444b'
COL_ROOF_RIM = '#d69c9c'
COL_ROOF_UNDER = '#82323c'
COL_CORE = '#140808'
COL_HAY_TOP = '#ffd436'
COL_HAY_MID = '#d8a428'
COL_HAY_DARK = '#9e7220'

# Outline ink colours (never black; material names start with 'outline' -> no shadows in stage)
INK_BARN = '#3a1617'
INK_TRIM = '#4e5a64'
INK_HAY = '#523412'

# Material slot indices on the single barn mesh:
MAT_WALL = 0      # barn_wall: wall-planks.jpg (uneven painted planks + dark lines + brushwork)
MAT_TRIM = 1      # barn_trim: wood-planks.jpg (broad wood grain along each beam, no plank lines)
MAT_ROOF = 2      # barn_roof: roof-paint.jpg (soft painterly roof panel lines + chalky brushwork)
MAT_HAY = 3       # barn_hay: roof-panels.jpg (subtle matte brushwork on sculpted hay)
MAT_CORE = 4      # barn_core: plain warm near-black interior behind window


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


def wobble_verts(verts, amp_u=0.0, amp_v=0.0, amp_w=0.0, freq=0.045, phase=0.0):
    """Apply gentle low-frequency hand-built wobble in local space before warping."""
    for v in verts:
        u, vv, w = v.co.x, v.co.y, v.co.z
        s1 = math.sin(u * freq + w * freq * 0.8 + phase)
        s2 = math.cos(vv * freq * 1.1 - w * freq * 0.7 + phase * 1.7)
        if amp_u:
            v.co.x += amp_u * (0.65 * s1 + 0.35 * s2)
        if amp_v:
            v.co.y += amp_v * (0.65 * s2 + 0.35 * s1)
        if amp_w and w > 2.0:
            v.co.z += amp_w * (0.6 * s1 - 0.4 * s2)


def add_local_prism(bm, pts_2d, d0, d1, axis, mat, groups, col, bevel=0.9, segs=1, tag=''):
    ax_map = {'U': 'X', 'V': 'Y', 'W': 'Z'}[axis]
    vs = bm_prism(bm, pts_2d, d0, d1, bevel=bevel, segs=segs, mat=mat, axis=ax_map)
    groups.append((vs, col, tag))
    return vs


def build_wobbly_beam(bm, p0, p1, w_thick, d_thick, axis_depth, mat, groups, col,
                      segs_len=4, bow=1.1, bevel=1.5, tag='trim'):
    """Build a subdivided, gently bowed bevelled beam along p0 -> p1 in 3D local space."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    length = d.length
    if length < 1e-4:
        return []
    t_ax = d / length
    n_ax = Vector(axis_depth).normalized()
    b_ax = t_ax.cross(n_ax).normalized()
    n_ax = b_ax.cross(t_ax).normalized()

    tmp = bmesh.new()
    rings = []
    hw = w_thick * 0.5
    hd = d_thick * 0.5
    ph = rng.uniform(0.0, 6.28)
    for i in range(segs_len + 1):
        f = i / segs_len
        arch = math.sin(f * math.pi)
        wob_b = bow * arch * (0.75 + 0.25 * math.sin(f * math.pi * 2.0 + ph))
        wob_n = bow * 0.30 * arch * math.cos(f * math.pi * 1.5 + ph)
        w_sc = 1.0 + 0.04 * math.sin(f * math.pi * 2.0 + ph)
        c = p0.lerp(p1, f) + b_ax * wob_b + n_ax * wob_n
        ring = [
            tmp.verts.new(c - b_ax * (hw * w_sc) - n_ax * hd),
            tmp.verts.new(c + b_ax * (hw * w_sc) - n_ax * hd),
            tmp.verts.new(c + b_ax * (hw * w_sc) + n_ax * hd),
            tmp.verts.new(c - b_ax * (hw * w_sc) + n_ax * hd),
        ]
        rings.append(ring)

    tmp.faces.new(list(reversed(rings[0])))
    tmp.faces.new(rings[-1])
    for i in range(segs_len):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            tmp.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = mat
    vs = merge(bm, tmp)
    groups.append((vs, col, tag))
    return vs


def build_gable_wall(bm, groups, u_plane, outward, has_window=False):
    """Continuous bevelled gable wall + horizontal gable triangle."""
    w_top = H_EAVE - TRIM_W + 3.0
    u0, u1 = sorted((u_plane, u_plane + outward * WALL_T))
    col = COL_GABLE_WALL if outward < 0 else COL_LONG_WALL
    tag = 'gable_front' if outward < 0 else 'gable_back'

    if has_window:
        # Four clean bevelled wall panels framing the window opening (gives real window reveal)
        panels = [
            [(0.0, 0.0), (WIN_V0, 0.0), (WIN_V0, w_top), (0.0, w_top)],
            [(WIN_V1, 0.0), (W, 0.0), (W, w_top), (WIN_V1, w_top)],
            [(WIN_V0, 0.0), (WIN_V1, 0.0), (WIN_V1, WIN_W0), (WIN_V0, WIN_W0)],
            [(WIN_V0, WIN_W1), (WIN_V1, WIN_W1), (WIN_V1, w_top), (WIN_V0, w_top)],
        ]
        for pts in panels:
            vs = add_local_prism(bm, pts, u0, u1, 'U', MAT_WALL, groups, col,
                                 bevel=0.85, segs=1, tag=tag)
            wobble_verts(vs, amp_u=0.14, phase=rng.uniform(0, 6.28))
    else:
        vs = add_local_prism(bm, [(0.0, 0.0), (W, 0.0), (W, w_top), (0.0, w_top)],
                             u0, u1, 'U', MAT_WALL, groups, col, bevel=0.85, segs=1, tag=tag)
        wobble_verts(vs, amp_u=0.14, phase=1.2)

    # Gable triangle: 3 gently wobbled horizontal clapboards (read clearly in shade)
    hr = ridge_h(u_plane)
    w_base = H_EAVE - 5.0
    n_rows = 3
    rh = (hr - w_base) / n_rows
    for r in range(n_rows):
        z0 = w_base + r * rh + 0.3
        z1 = w_base + (r + 1) * rh - 0.3
        if z0 >= hr - 1.0:
            continue

        def half_w(z):
            frac = max(0.0, 1.0 - (z - H_EAVE) / max(hr - H_EAVE, 1.0))
            return W * 0.5 * min(1.0, frac)

        hw0 = half_w(z0)
        hw1 = half_w(min(z1, hr))
        pts = [(W * 0.5 - hw0, z0), (W * 0.5 + hw0, z0)]
        if hw1 > 1.5:
            pts += [(W * 0.5 + hw1, z1), (W * 0.5 - hw1, z1)]
        else:
            pts += [(W * 0.5, hr)]
        t = WALL_T - 0.4 + rng.uniform(-0.25, 0.25)
        tu0, tu1 = sorted((u_plane, u_plane + outward * t))
        vs = add_local_prism(bm, pts, tu0, tu1, 'U', MAT_WALL, groups, COL_GABLE_TRI,
                             bevel=0.8, segs=1, tag='gable_tri')
        wobble_verts(vs, amp_u=0.18, phase=r * 1.9)


def build_side_wall(bm, groups, v_plane, outward):
    """Continuous slightly-wobbled bevelled side wall; painted plank lines come from wall-planks.jpg."""
    w_top = H_EAVE - TRIM_W + 3.0
    v0, v1 = sorted((v_plane, v_plane + outward * WALL_T))
    col = COL_LONG_WALL if outward < 0 else COL_GABLE_WALL
    tag = 'side_front' if outward < 0 else 'side_back'
    vs = add_local_prism(bm, [(0.0, 0.0), (L, 0.0), (L, w_top), (0.0, w_top)],
                         v0, v1, 'V', MAT_WALL, groups, col, bevel=0.8, segs=1, tag=tag)
    wobble_verts(vs, amp_v=0.35, phase=1.4)


def _slab(bm, c_bot, thickness, bevel, segs, mat, groups, col, tag=''):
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
    vs = merge(bm, tmp)
    groups.append((vs, col, tag))
    return vs


def build_roof_slope(bm, groups, u_start, u_end, v_ridge, v_eave, thickness, bevel=1.7, tag='roof_panel'):
    """Build ONE cohesive bevelled roof slope with gentle eave notches so outline_shell only traces the outer silhouette."""
    n_seg = 12
    du = (u_end - u_start) / n_seg
    tmp = bmesh.new()
    ridge_b, ridge_t = [], []
    eave_b, eave_t = [], []
    sgn = -1.0 if v_eave < v_ridge else 1.0

    for i in range(n_seg + 1):
        u = u_start + i * du
        # Gentle cartoon undulation + subtle eave notch every 2 segments (matches painted panel lines)
        notch = -1.1 * sgn if (i % 2 == 0 and 0 < i < n_seg) else 0.4 * sgn * math.sin(i * 1.3)
        wob_z = 0.55 * math.sin(i * 1.1)
        ve = v_eave + notch
        pr = Vector((u, v_ridge, roof_h(u, v_ridge) + wob_z * 0.4))
        pe = Vector((u, ve, roof_h(u, ve) + wob_z))
        ridge_b.append(tmp.verts.new(pr))
        ridge_t.append(tmp.verts.new(pr + Vector((0, 0, thickness))))
        eave_b.append(tmp.verts.new(pe))
        eave_t.append(tmp.verts.new(pe + Vector((0, 0, thickness))))

    for i in range(n_seg):
        tmp.faces.new([ridge_t[i], eave_t[i], eave_t[i + 1], ridge_t[i + 1]])  # top
        tmp.faces.new([ridge_b[i + 1], eave_b[i + 1], eave_b[i], ridge_b[i]])  # bottom
        tmp.faces.new([eave_b[i], eave_b[i + 1], eave_t[i + 1], eave_t[i]])    # eave edge
        tmp.faces.new([ridge_b[i + 1], ridge_b[i], ridge_t[i], ridge_t[i + 1]])  # ridge edge
    # End caps
    tmp.faces.new([ridge_b[0], eave_b[0], eave_t[0], ridge_t[0]])
    tmp.faces.new([ridge_b[-1], ridge_t[-1], eave_t[-1], eave_b[-1]])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in tmp.faces:
        f.material_index = MAT_ROOF
    vs = merge(bm, tmp)
    groups.append((vs, COL_ROOF_BODY, tag))
    return vs


def build_roof(bm, groups):
    """Chunky coral cartoon roof: cohesive slopes with soft painted panel lines, pale eave rim, warm burgundy underside."""
    u_start = -OV_U_FRONT
    u_end = L + OV_U_BACK

    # Two cohesive bevelled roof slopes (no internal outline cracks; roof-paint.jpg draws soft panel lines)
    build_roof_slope(bm, groups, u_start, u_end, W * 0.5, -OV_V_FRONT, ROOF_T, bevel=1.7, tag='roof_panel')
    build_roof_slope(bm, groups, u_start, u_end, W * 0.5, W + OV_V_BACK, ROOF_T, bevel=1.7, tag='roof_panel')

    # Flush ridge beam along the top
    rw = 4.8
    rc_bot = [
        Vector((u_start, W * 0.5 - rw, ridge_h(u_start) + ROOF_T - 4.0)),
        Vector((u_end,   W * 0.5 - rw, ridge_h(u_end)   + ROOF_T - 4.0)),
        Vector((u_end,   W * 0.5 + rw, ridge_h(u_end)   + ROOF_T - 4.0)),
        Vector((u_start, W * 0.5 + rw, ridge_h(u_start) + ROOF_T - 4.0)),
    ]
    _slab(bm, rc_bot, 5.0, bevel=1.3, segs=1, mat=MAT_ROOF, groups=groups,
          col=COL_ROOF_BODY, tag='roof_ridge')

    # Front gable peak cap block (chunky squared cap at apex, as in concept-crop.png)
    cap_bot = [
        Vector((u_start - 1.5, W * 0.5 - 5.8, ridge_h(u_start) + ROOF_T - 3.0)),
        Vector((u_start + 8.5, W * 0.5 - 5.8, ridge_h(u_start + 8.5) + ROOF_T - 3.0)),
        Vector((u_start + 8.5, W * 0.5 + 5.8, ridge_h(u_start + 8.5) + ROOF_T - 3.0)),
        Vector((u_start - 1.5, W * 0.5 + 5.8, ridge_h(u_start) + ROOF_T - 3.0)),
    ]
    _slab(bm, cap_bot, 7.0, bevel=1.4, segs=1, mat=MAT_ROOF, groups=groups,
          col=COL_ROOF_BODY, tag='roof_cap')

    # Front gable bargeboards / underside fascia (deep rose-burgundy, neatly flush with eave)
    for slope in (-1, 1):
        v_eave = (-OV_V_FRONT + 2.0) if slope < 0 else (W + OV_V_BACK - 2.0)
        ua, ub = u_start + 0.5, u_start + 5.5
        va, vb = W * 0.5, v_eave
        c_bot = [
            Vector((ua, va, roof_h(ua, va) - 3.2)),
            Vector((ub, va, roof_h(ub, va) - 3.2)),
            Vector((ub, vb, roof_h(ub, vb) - 3.2)),
            Vector((ua, vb, roof_h(ua, vb) - 3.2)),
        ]
        _slab(bm, c_bot, 4.8, bevel=0.9, segs=1, mat=MAT_ROOF, groups=groups,
              col=COL_ROOF_UNDER, tag='roof_under')


def build_trim(bm, groups):
    """Chunky, gently bowed cartoon trim: corner posts, top beams, and X-brace."""
    post_h = H_EAVE + 2.0

    # Front-center corner post (extra chunky, closest to camera; gable face blue-grey, lit face cream)
    build_wobbly_beam(
        bm,
        (-WALL_T + 1.0, -WALL_T + 1.0, 0.0),
        (-WALL_T + 1.0, -WALL_T + 1.0, post_h),
        w_thick=15.5, d_thick=15.5, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_LIT,
        segs_len=4, bow=1.0, bevel=1.9, tag='trim_center_post',
    )

    # Left gable corner post (in shade -> cool blue-grey)
    build_wobbly_beam(
        bm,
        (-WALL_T + 1.0, W + WALL_T - 1.0, 0.0),
        (-WALL_T + 1.0, W + WALL_T - 1.0, post_h),
        w_thick=13.5, d_thick=13.5, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_SHADE,
        segs_len=4, bow=-1.1, bevel=1.8, tag='trim_shade',
    )

    # Far-right corner post (in sun -> warm cream)
    build_wobbly_beam(
        bm,
        (L + WALL_T - 1.0, -WALL_T + 1.0, 0.0),
        (L + WALL_T - 1.0, -WALL_T + 1.0, post_h),
        w_thick=13.0, d_thick=13.0, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_LIT,
        segs_len=3, bow=0.9, bevel=1.6, tag='trim_lit',
    )

    # Back corner post
    build_wobbly_beam(
        bm,
        (L + WALL_T - 1.0, W + WALL_T - 1.0, 0.0),
        (L + WALL_T - 1.0, W + WALL_T - 1.0, post_h),
        w_thick=12.5, d_thick=12.5, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_SHADE,
        segs_len=2, bow=0.5, bevel=1.4, tag='trim_shade',
    )

    # Top horizontal beam on front gable wall (in shade -> cool blue-grey)
    uc_f = -(WALL_T + TRIM_T * 0.35)
    build_wobbly_beam(
        bm,
        (uc_f, -WALL_T, H_EAVE - TRIM_W * 0.48),
        (uc_f, W + WALL_T, H_EAVE - TRIM_W * 0.48),
        w_thick=TRIM_W, d_thick=TRIM_T + 2.5, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_SHADE,
        segs_len=4, bow=1.0, bevel=1.6, tag='trim_horiz',
    )

    # Top horizontal beam on back gable wall
    uc_b = L + WALL_T + TRIM_T * 0.35
    build_wobbly_beam(
        bm,
        (uc_b, -WALL_T, H_EAVE - TRIM_W * 0.48),
        (uc_b, W + WALL_T, H_EAVE - TRIM_W * 0.48),
        w_thick=TRIM_W, d_thick=TRIM_T + 2.0, axis_depth=(1, 0, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_SHADE,
        segs_len=2, bow=0.5, bevel=1.3, tag='trim_horiz',
    )

    # Top horizontal eave beam on front-right wall (under roof overhang shadow -> muted blue-grey)
    vc_f = -(WALL_T + TRIM_T * 0.35)
    build_wobbly_beam(
        bm,
        (-WALL_T, vc_f, H_EAVE - TRIM_W * 0.52),
        (L + WALL_T, vc_f, H_EAVE - TRIM_W * 0.52),
        w_thick=TRIM_W, d_thick=TRIM_T + 2.6, axis_depth=(0, 1, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_EAVE,
        segs_len=4, bow=-0.8, bevel=1.6, tag='trim_horiz',
    )

    # Top horizontal eave beam on back wall
    vc_b = W + WALL_T + TRIM_T * 0.35
    build_wobbly_beam(
        bm,
        (-WALL_T, vc_b, H_EAVE - TRIM_W * 0.52),
        (L + WALL_T, vc_b, H_EAVE - TRIM_W * 0.52),
        w_thick=TRIM_W, d_thick=TRIM_T + 2.0, axis_depth=(0, 1, 0),
        mat=MAT_TRIM, groups=groups, col=COL_TRIM_SHADE,
        segs_len=2, bow=0.5, bevel=1.3, tag='trim_horiz',
    )

    # X-brace on the front-right side wall (v = 0, outward = -1)
    # Bottom-left -> top-right crosses IN FRONT of top-left -> bottom-right (matches concept!)
    u0, u1 = TRIM_W * 0.55, L - TRIM_W * 0.55
    z0, z1 = 1.0, H_EAVE - TRIM_W - 1.0
    for (p0, p1), depth_off, bw, bow in (
        (((u0, z1), (u1, z0)), 1.0, 13.0, -1.0),   # top-left -> bottom-right (behind)
        (((u0, z0), (u1, z1)), 4.4, 13.6, +1.1),   # bottom-left -> top-right (in front!)
    ):
        P0, P1 = Vector(p0), Vector(p1)
        dd = (P1 - P0).normalized()
        pts = band(tuple(P0 - dd * 30), tuple(P1 + dd * 30), bw)
        pts = clip_poly(pts, u0 - 1.5, u1 + 1.5, z0 - 1.0, z1 + 1.5)
        v_hi = -WALL_T - depth_off + 1.0
        v_lo = -WALL_T - depth_off - 4.0
        vs = add_local_prism(bm, pts, v_lo, v_hi, 'V', MAT_TRIM, groups, COL_TRIM_LIT,
                             bevel=1.5, segs=1, tag='trim_lit')
        wobble_verts(vs, amp_w=bow * 0.65, amp_v=0.35, freq=0.025, phase=depth_off)


def build_lean_to(bm, groups):
    """Chunky coral-roofed lean-to shed projecting out from the right side wall (v < 0)."""
    u0, u1 = SHED_U0, SHED_U1
    v_front = -SHED_DEPTH
    v_back = -WALL_T + 1.0

    def shed_roof_w(v):
        t = (v - v_back) / (v_front - v_back)
        return SHED_H_WALL * (1.0 - t) + SHED_H_FRONT * t

    # Front wall slab of shed (at v = v_front)
    vs = add_local_prism(bm, [(u0, 0.0), (u1, 0.0), (u1, SHED_H_FRONT), (u0, SHED_H_FRONT)],
                         v_front - WALL_T, v_front, 'V', MAT_WALL, groups, COL_LONG_WALL,
                         bevel=0.85, segs=1, tag='shed_front')
    wobble_verts(vs, amp_v=0.35, phase=2.3)

    # Side walls of shed (at u = u0 and u = u1)
    for su, sgn, col in ((u0, -1, COL_GABLE_WALL), (u1, 1, COL_LONG_WALL)):
        sa, sb = sorted((su, su + sgn * WALL_T))
        vs = add_local_prism(bm, [(v_front, 0.0), (v_back, 0.0),
                                  (v_back, shed_roof_w(v_back)), (v_front, shed_roof_w(v_front))],
                             sa, sb, 'U', MAT_WALL, groups, col, bevel=0.85, segs=1, tag='shed_side')
        wobble_verts(vs, amp_u=0.3, phase=su * 0.05)

    # Lean-to roof: ONE cohesive bevelled coral slab sloping down toward -v (painted panel lines from roof-paint.jpg)
    ru0, ru1 = u0 - 5.5, u1 + 5.5
    rv_front, rv_back = v_front - 9.0, v_back + 2.0
    c_bot = [
        Vector((ru0, rv_back,  shed_roof_w(rv_back))),
        Vector((ru1, rv_back,  shed_roof_w(rv_back))),
        Vector((ru1, rv_front, shed_roof_w(rv_front))),
        Vector((ru0, rv_front, shed_roof_w(rv_front))),
    ]
    _slab(bm, c_bot, 7.0, bevel=1.5, segs=1, mat=MAT_ROOF, groups=groups,
          col=COL_ROOF_BODY, tag='leanto_roof')


def build_hay(bm, groups):
    """Chunky sculpted hay bunch hanging out of the window + full golden hay pile at foot of X wall."""
    def lump(center, radii, euler, col=COL_HAY_MID, tag='hay'):
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=8, v_segments=5, radius=1.0)
        for v in tmp.verts:
            taper = 1.0 - 0.22 * max(0.0, -v.co.z)
            v.co.x *= radii[0] * taper
            v.co.y *= radii[1] * taper
            v.co.z *= radii[2]
        bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Euler(euler).to_matrix())
        bmesh.ops.translate(tmp, vec=Vector(center), verts=tmp.verts)
        if tag == 'hay_ground':
            for v in tmp.verts:
                v.co.z = max(0.0, v.co.z)
        for f in tmp.faces:
            f.material_index = MAT_HAY
        vs = merge(bm, tmp)
        groups.append((vs, col, tag))

    # Window hay bunch: lush chunky drooping fan pouring out over the sill (clean top silhouette)
    vc = (WIN_V0 + WIN_V1) * 0.5
    tuft_specs = [
        # (u_off, v_off, w_off, radii, euler, col)
        (-3.5, +17.0, -1.8, (4.5, 3.8, 9.5),  (+1.10, -0.45, +0.26), COL_HAY_TOP),
        (-5.5, +12.5, -5.0, (5.2, 4.3, 11.4), (+0.80, -0.54, +0.12), COL_HAY_TOP),
        (-6.8, +6.8,  -8.0, (5.5, 4.5, 12.6), (+0.40, -0.50, -0.05), COL_HAY_TOP),
        (-7.0, +0.8,  -7.2, (5.3, 4.4, 11.8), (+0.10, -0.46, +0.05), COL_HAY_MID),
        (-6.2, -5.2,  -5.8, (5.0, 4.2, 11.0), (-0.18, -0.48, -0.10), COL_HAY_MID),
        (-4.8, -10.2, -3.6, (4.6, 4.0, 9.6),  (-0.42, -0.44, -0.15), COL_HAY_TOP),
        (-3.2, -14.0, -1.5, (4.2, 3.6, 8.2),  (-0.60, -0.34, -0.18), COL_HAY_MID),
        # Smooth unifying upper sheaf sitting cleanly on the sill
        (-3.0, +1.0,  -0.6, (5.4, 13.5, 5.2), (+0.04, -0.18, +0.02), COL_HAY_TOP),
        (-4.0, +3.5,  -5.5, (4.8, 4.2, 8.0),  (+0.25, -0.35, +0.10), COL_HAY_DARK),
        (-3.6, -3.5,  -4.5, (4.6, 4.0, 7.6),  (-0.25, -0.35, -0.10), COL_HAY_DARK),
    ]
    for du, dv, dw, rad, eul, col in tuft_specs:
        lump((-WALL_T + du, vc + dv, WIN_W0 + dw), rad, eul, col, tag='hay_window')

    # Ground hay pile: clean, chunky bright golden mounds peeking well above the grass between the bushes
    ground_specs = [
        (36.0,  -9.5,  11.5, (11.5, 8.0, 15.0), (0.08, -0.18, 0.16), COL_HAY_TOP),
        (56.0,  -12.5, 16.5, (14.5, 9.5, 20.5), (-0.08, -0.12, -0.08), COL_HAY_TOP),
        (76.0,  -11.5, 14.5, (13.5, 9.0, 17.5), (0.14, -0.22, 0.18), COL_HAY_TOP),
        (96.0,  -11.5, 12.0, (13.0, 8.5, 15.0), (-0.14, -0.26, -0.15), COL_HAY_TOP),
        (114.0, -10.0, 10.0, (11.5, 7.8, 12.5), (0.10, -0.22, 0.12), COL_HAY_MID),
        (64.0,  -7.0,  11.0, (12.0, 8.2, 14.0), (0.0, 0.16, 0.08), COL_HAY_DARK),
    ]
    for u_p, v_p, w_p, rad, eul, col in ground_specs:
        lump((u_p, v_p - WALL_T, w_p), rad, eul, col, tag='hay_ground')


def assign_local_uvs(obj, local_co, vert_meta):
    """Assign clean, distortion-free UVs in local barn space for each material slot."""
    me = obj.data
    uv = _uv_layer(me).data
    for poly in me.polygons:
        mi = poly.material_index
        vids = list(poly.vertices)
        p0, p1, p2 = local_co[vids[0]], local_co[vids[1]], local_co[vids[2]]
        ln = (p1 - p0).cross(p2 - p0)
        if ln.length > 1e-6:
            ln.normalize()
        else:
            ln = Vector((0, 0, 1))
        _, tag = vert_meta[vids[0]]

        if mi == MAT_WALL:
            is_gable_tri = (tag == 'gable_tri')
            for li in poly.loop_indices:
                c = local_co[me.loops[li].vertex_index]
                if is_gable_tri:
                    uv[li].uv = (0.12 + (c.z - H_EAVE) / 48.0, 0.08 + (c.y / 128.0) * 0.78)
                elif abs(ln.x) >= abs(ln.y):
                    uv[li].uv = (c.y / 96.0 + 0.06, 0.08 + (c.z / 185.0) * 0.78)
                else:
                    uv[li].uv = (c.x / 112.0 + 0.18, 0.08 + (c.z / 185.0) * 0.78)
        elif mi == MAT_ROOF:
            # Roof panels: soft painted panel lines run down the slope (along v), spaced across u
            for li in poly.loop_indices:
                c = local_co[me.loops[li].vertex_index]
                uv[li].uv = ((c.x + 12.0) / 145.0 + 0.05, 0.08 + (abs(c.y - W * 0.5) / 90.0) * 0.78)
        elif mi == MAT_TRIM:
            # Broad wood grain running ALONG each post or beam (V = grain direction in wood-planks.jpg)
            for li in poly.loop_indices:
                c = local_co[me.loops[li].vertex_index]
                if tag == 'trim_horiz':
                    # Horizontal beams: run grain horizontally along u or v!
                    along = c.y if abs(ln.x) >= abs(ln.y) else c.x
                    uv[li].uv = (c.z / 170.0, along / 170.0)
                elif abs(ln.z) > 0.6:
                    uv[li].uv = (c.x / 170.0, c.y / 170.0)
                elif abs(ln.x) >= abs(ln.y):
                    uv[li].uv = (c.y / 170.0, c.z / 170.0)
                else:
                    uv[li].uv = (c.x / 170.0, c.z / 170.0)
        else:
            for li in poly.loop_indices:
                c = local_co[me.loops[li].vertex_index]
                uv[li].uv = ((c.x + c.y) / 90.0, c.z / 90.0)


def paint_barn_corners(obj, vert_meta, local_co):
    """Per-corner vertex colouring with tone steps matching DESIGN.md & scene-environment.png."""
    me = obj.data
    ca = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index

    c_trim_lit = Vector(srgb(COL_TRIM_LIT)[:3])
    c_trim_sh = Vector(srgb(COL_TRIM_SHADE)[:3])
    c_roof_body = Vector(srgb(COL_ROOF_BODY)[:3])
    c_roof_rim = Vector(srgb(COL_ROOF_RIM)[:3])
    c_roof_under = Vector(srgb(COL_ROOF_UNDER)[:3])
    c_hay_top = Vector(srgb(COL_HAY_TOP)[:3])
    c_hay_mid = Vector(srgb(COL_HAY_MID)[:3])
    c_hay_dark = Vector(srgb(COL_HAY_DARK)[:3])

    for poly in me.polygons:
        vids = list(poly.vertices)
        p0, p1, p2 = local_co[vids[0]], local_co[vids[1]], local_co[vids[2]]
        ln = (p1 - p0).cross(p2 - p0)
        if ln.length > 1e-6:
            ln.normalize()
        else:
            ln = Vector((0, 0, 1))

        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            base_col, tag = vert_meta[vi]
            col = Vector(base_col)
            c = local_co[vi]

            if tag == 'trim_center_post':
                # Split the front-center corner post cleanly: -u (gable side) blue-grey, -v (long wall side) cream
                t_lit = max(0.0, min(1.0, (-ln.y - (-ln.x)) * 0.5 + 0.5))
                t_lit = max(0.0, min(1.0, (t_lit - 0.35) / 0.30))
                col = c_trim_sh.lerp(c_trim_lit, t_lit)
            elif tag == 'roof_panel':
                if ln.z < -0.25:
                    col = c_roof_under
                elif (c.y < -OV_V_FRONT + 4.0 or c.y > W + OV_V_BACK - 4.0) and ln.z < 0.72:
                    col = c_roof_rim
                elif c.y < -OV_V_FRONT + 8.5 and c.z > H_EAVE - 4.0:
                    t_eave = max(0.0, min(1.0, 1.0 - (c.y - (-OV_V_FRONT)) / 8.5))
                    col = c_roof_body.lerp(c_roof_rim, t_eave * 0.55)
            elif tag == 'leanto_roof':
                if ln.z < -0.25:
                    col = c_roof_under
                elif c.y < -SHED_DEPTH - 5.0 and ln.z < 0.75:
                    col = c_roof_rim
            elif tag in ('hay_window', 'hay_ground'):
                nz = poly.normal.z
                if nz > 0.20:
                    t = min(1.0, (nz - 0.20) / 0.45)
                    col = c_hay_mid.lerp(c_hay_top, t)
                elif nz < -0.15:
                    t = min(1.0, (-0.15 - nz) / 0.55)
                    col = c_hay_mid.lerp(c_hay_dark, t)
                else:
                    col = c_hay_mid
            elif tag == 'gable_front':
                # Balance the roof-overhang shadow on the upper gable vs grazing light on the lower gable
                # so the entire shaded gable wall reads as even red-brown wood (#422c28) with clear planks.
                t_up = max(0.0, min(1.0, (c.z - 20.0) / 115.0))
                k = 0.34 + 1.13 * t_up
                col = Vector((min(1.0, col.x * k), min(1.0, col.y * k), min(1.0, col.z * k)))
            elif tag == 'side_front':
                drift = 1.0 + 0.035 * math.sin(c.z * 0.03 + c.x * 0.02)
                col = Vector((min(1.0, col.x * drift), min(1.0, col.y * drift), min(1.0, col.z * drift)))

            ca.data[li].color = (col.x, col.y, col.z, 1.0)


def build():
    reset()
    coll = collection('barn')
    mat_wall = material('barn_wall', rough=0.88, vcol=True, tex='barn/wall-planks.jpg')
    mat_trim = material('barn_trim', rough=0.84, vcol=True, tex='barn/wood-planks.jpg')
    mat_roof = material('barn_roof', rough=0.78, vcol=True, tex='barn/roof-paint.jpg')
    mat_hay = material('barn_hay', rough=0.86, vcol=True, tex='barn/roof-panels.jpg')
    mat_core = material('barn_core', rough=0.95, vcol=True)
    ink_barn = ink_material('outline_barn', INK_BARN)
    ink_trim = ink_material('outline_trim', INK_TRIM)
    ink_hay = ink_material('outline_hay', INK_HAY)

    bm = bmesh.new()
    groups = []

    # 1. Warm near-black interior core tight behind the walls (shows through window opening)
    core_pts = [
        (0.8, 0.0), (W - 0.8, 0.0), (W - 0.8, H_EAVE - 2.0),
        (W * 0.5, H_RIDGE1 - 6.0), (0.8, H_EAVE - 2.0),
    ]
    add_local_prism(bm, core_pts, 0.8, L - 0.8, 'U', MAT_CORE, groups, COL_CORE,
                    bevel=0.0, segs=1, tag='core')

    # 2. Walls (gable ends + long sides)
    build_gable_wall(bm, groups, 0.0, -1, has_window=True)
    build_gable_wall(bm, groups, L, +1, has_window=False)
    build_side_wall(bm, groups, 0.0, -1)
    build_side_wall(bm, groups, W, +1)

    # 3. Roof slopes, flush ridge, front peak cap, and gable bargeboards
    build_roof(bm, groups)

    # 4. Chunky cartoon trim: corner posts, top beams, X-brace
    build_trim(bm, groups)

    # 5. Lean-to shed on right side
    build_lean_to(bm, groups)

    # 6. Chunky hayloft bunch & ground hay pile
    build_hay(bm, groups)

    # Record per-vertex colour + tag + pre-warp local coordinates
    bm.verts.ensure_lookup_table()
    vert_meta_bm = {}
    for verts, hexc, tag in groups:
        c = srgb(hexc)
        jitter = 0.03 if tag in ('hay_window', 'hay_ground') else 0.012
        k = 1.0 + rng.uniform(-jitter, jitter)
        col = tuple(min(1.0, x * k) for x in c[:3])
        for v in verts:
            vert_meta_bm[v] = (col, tag)

    local_co = [v.co.copy() for v in bm.verts]
    vert_meta = [vert_meta_bm.get(v, (srgb(COL_LONG_WALL)[:3], '')) for v in bm.verts]

    # Bake 3/4 rotation + subtle batter + forced perspective into every vertex
    for v in bm.verts:
        v.co = warp_point(v.co)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    o = obj_from_bm('barn', bm, [mat_wall, mat_trim, mat_roof, mat_hay, mat_core], coll)
    for f in o.data.polygons:
        f.use_smooth = (f.material_index == MAT_HAY)

    assign_local_uvs(o, local_co, vert_meta)
    paint_barn_corners(o, vert_meta, local_co)

    # 7. Drawn cartoon outline shells (DESIGN.md, "The line"):
    #    - Dark maroon ink around walls, roof, and lean-to
    #    - Dark maroon ink around hay (pushed further back so only outer silhouette shows, no internal sphere seams!)
    #    - Dark blue-grey-brown ink around the trim (clean against pale sky)
    def skip_arch(f):
        if f.material_index not in (MAT_WALL, MAT_ROOF):
            return True
        if f.normal.z < -0.7 and all(v.co.z <= 0.6 for v in f.verts):
            return True
        return False

    def skip_hay(f):
        if f.material_index != MAT_HAY:
            return True
        if f.normal.z < -0.7 and all(v.co.z <= 0.6 for v in f.verts):
            return True
        return False

    def skip_trim(f):
        if f.material_index != MAT_TRIM:
            return True
        if f.normal.z < -0.7 and all(v.co.z <= 0.6 for v in f.verts):
            return True
        return False

    outline_shell(o, width=1.45, ink=ink_barn, back=1.4, depth=0.45, floor=0.0, skip=skip_arch)
    outline_shell(o, width=1.25, ink=ink_hay, back=4.2, depth=0.30, floor=0.0, skip=skip_hay)
    outline_shell(o, width=1.35, ink=ink_trim, back=1.4, depth=0.45, floor=0.0, skip=skip_trim)

    return o


barn = build()
bb = [barn.matrix_world @ Vector(c) for c in barn.bound_box]
print('tris', tri_count([barn]),
      'dims', tuple(round(x, 1) for x in barn.dimensions),
      'x', (round(min(p.x for p in bb), 1), round(max(p.x for p in bb), 1)),
      'y', (round(min(p.y for p in bb), 1), round(max(p.y for p in bb), 1)),
      'z', (round(min(p.z for p in bb), 1), round(max(p.z for p in bb), 1)))
