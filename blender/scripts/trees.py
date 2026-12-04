# Build the trees model: the five trees of bg_trees, one object each, on one root.
#   exec(open('<repo>/blender/scripts/trees.py').read())
# then  MODEL = 'trees'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Stylized hand-painted cartoon trees matching concept-art/renders/04-scenes/scene-environment.png
# and built with the same vocabulary as bushes.py:
# - Crown: one big rounded mass of a few large pillowed lumps (no noisy clay bubbles), a row of
#   small leaf scallops along the lower edge, gentle broad lobes along the upper contour, tone steps
#   and a sunny rim as vertex colours, multiplied by a painted gouache texture (trees/crown-paint.jpg),
#   and an olive-brown inverted-hull outline shell.
# - Trunk & branches: smooth flared terracotta trunk with upright painted brushwork
#   (trees/bark-paint.jpg), a spray of thin dark branches arching into the underside of the crown,
#   knot holes where the layer draws them, and a maroon-brown outline shell.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(7)
coll = collection('body')

foliage = material('foliage', vcol=True, rough=0.88, tex='trees/crown-paint.jpg')
bark = material('bark', vcol=True, rough=0.84, tex='trees/bark-paint.jpg')
outline_crown = ink_material('outline_crown', '#5b4d1b')
outline_bark = ink_material('outline_bark', '#462317')
root = empty('trees', coll=coll, size=40)

# Crown vertex-colour multipliers (lifted blue-channel neutral/olive multipliers into golden
# crown-paint.jpg ~#c89d45 so the multiplied colour lands right on DESIGN.md's gold/ochre/olive palette)
CROWN_RIM = np.array(srgb('#f4f9e6')[:3], np.float32)
CROWN_TOP = np.array(srgb('#dfe4d6')[:3], np.float32)
CROWN_MID = np.array(srgb('#c5bda8')[:3], np.float32)
CROWN_SHADOW = np.array(srgb('#848e6c')[:3], np.float32)
CROWN_DEEP = np.array(srgb('#606644')[:3], np.float32)

# Bark vertex colours (multiplied into neutral light-grey bark-paint.jpg whose avg is ~#d4d4d4)
BARK_BODY = np.array(srgb('#ac5c3d')[:3], np.float32)
BARK_FOOT = np.array(srgb('#8c4730')[:3], np.float32)
BARK_BRANCH = np.array(srgb('#311e17')[:3], np.float32)
HOLE = np.array(srgb('#22120b')[:3], np.float32)

rgb = load_layer('bg_trees')
mask = plant_mask(rgb)
mask[GROUND_PY + 1:] = False
H, W = mask.shape
ratio = rgb[..., 1] / np.maximum(rgb[..., 0], 1)
dark = rgb.max(2) < 50
hole_all = mask & dark
bark_all = mask & ((ratio < 0.62) | dark)
leaf_all = mask & ~bark_all


def runs(row):
    xs = np.nonzero(row)[0]
    if not len(xs):
        return []
    out, s = [], xs[0]
    for a, b in zip(xs[:-1], xs[1:]):
        if b != a + 1:
            out.append((s, a))
            s = b
    out.append((s, xs[-1]))
    return out


def smooth_1d(arr, radius=3):
    if len(arr) <= 2 or radius <= 0:
        return arr.copy()
    k = 2 * radius + 1
    pad = np.pad(arr, radius, mode='edge')
    cs = np.cumsum(np.insert(pad, 0, 0.0))
    return (cs[k:] - cs[:-k]) / k


def uv_cylindrical_bark(obj, size=96.0, offset=(0.0, 0.0)):
    """Cylindrical UV mapping so upright bark brushwork runs vertically with no side stretching."""
    me = obj.data
    uv = _uv_layer(me).data
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        ang = math.atan2(co.y, co.x)
        # circumference ~ 75 units at typical trunk width; keeps brushwork proportions clean
        u = (ang / (2.0 * math.pi)) * 0.85 + offset[0]
        v = (co.z + offset[1]) / size
        uv[loop.index].uv = (u, v)


def clean_crown_mask(lmask, dist, min_radius=5.5):
    """Morphological opening of lmask: keep only solid crown mass (drops thin wisps around branches
    so lower-edge scallops hug the solid crown with no floating garlands or air holes)."""
    core = dist >= min_radius
    if not core.any():
        return lmask.copy()
    # dilate core back by min_radius pixels inside lmask
    r = int(math.ceil(min_radius))
    H_m, W_m = lmask.shape
    out = np.zeros_like(lmask)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > (min_radius + 0.5) ** 2:
                continue
            y0_s, y1_s = max(0, -dy), min(H_m, H_m - dy)
            x0_s, x1_s = max(0, -dx), min(W_m, W_m - dx)
            y0_d, y1_d = max(0, dy), min(H_m, H_m + dy)
            x0_d, x1_d = max(0, dx), min(W_m, W_m + dx)
            out[y0_d:y1_d, x0_d:x1_d] |= core[y0_s:y1_s, x0_s:x1_s]
    return out & lmask


def build_crown(idx, lmask, cx, crown_low_z, rng):
    """Build one smooth cartoon crown: big pillowy core lumps + scalloped lower edge + broad upper lobes."""
    dist_raw, _ = distance_to_outline(lmask)
    cmask = clean_crown_mask(lmask, dist_raw, min_radius=6.0)
    dist, _ = distance_to_outline(cmask)
    max_d = float(dist.max())
    is_large = max_d > 50.0

    # Column profiles (top and bottom z of the solid crown mask)
    col_any = cmask.any(axis=0)
    xs_valid = np.nonzero(col_any)[0]
    lx0, lx1 = int(xs_valid.min()), int(xs_valid.max())
    lw = lx1 - lx0 + 1
    top_z_arr = np.zeros(lw, np.float32)
    bot_z_arr = np.zeros(lw, np.float32)
    for i in range(lw):
        ys = np.nonzero(cmask[:, lx0 + i])[0]
        if len(ys):
            top_z_arr[i] = float(GROUND_PY - ys.min())
            bot_z_arr[i] = float(GROUND_PY - ys.max())
    top_z_sm = smooth_1d(top_z_arr, radius=3)
    bot_z_sm = smooth_1d(bot_z_arr, radius=3)

    # 1. Big core lumps: few large flattened spheres so the crown reads as one bold mass of 5-9 lumps
    cap = max_d * 0.72
    rmin = 12.0 if is_large else 8.5
    core_raw = pack(cmask, dist, rmin=rmin, rmax=cap, cover=0.985, seed=idx * 17 + 3, shrink=0.96)
    balls = []  # (x, y, z, r, dy_scale)
    for k, (px, py, r, d) in enumerate(core_raw):
        x = (px + 0.5) - cx
        z = float(GROUND_PY - py)
        # gentle depth staggering for plump 3D volume when turned, without breaking the smooth front face
        y_off = 0.0 if k == 0 else rng.uniform(-6.0, 6.0) * (0.4 + 0.6 * min(1.0, r / max(1.0, cap)))
        balls.append((x, y_off, z, r, 0.66))

    # 2. Row of small leaf scallops along the solid lower edge (signature cartoon edge from concept-crop)
    bot_pts = [(float(i), float(bot_z_sm[i])) for i in range(4, lw - 4) if top_z_sm[i] - bot_z_sm[i] > 14.0]
    if len(bot_pts) >= 2:
        arc = [0.0]
        for k in range(1, len(bot_pts)):
            arc.append(arc[-1] + math.hypot(bot_pts[k][0] - bot_pts[k - 1][0], bot_pts[k][1] - bot_pts[k - 1][1]))
        total_arc = arc[-1]
        s = 4.0
        pidx = 0
        while s < total_arc - 4.0:
            while pidx + 1 < len(arc) and arc[pidx + 1] < s:
                pidx += 1
            t = (s - arc[pidx]) / max(1e-5, arc[pidx + 1] - arc[pidx])
            px_l = bot_pts[pidx][0] + t * (bot_pts[pidx + 1][0] - bot_pts[pidx][0])
            pz_l = bot_pts[pidx][1] + t * (bot_pts[pidx + 1][1] - bot_pts[pidx][1])
            i_a = max(0, pidx - 3)
            i_b = min(len(bot_pts) - 1, pidx + 3)
            tx = bot_pts[i_b][0] - bot_pts[i_a][0]
            tz = bot_pts[i_b][1] - bot_pts[i_a][1]
            tl = math.hypot(tx, tz) or 1.0
            nx_in, nz_in = -tz / tl, tx / tl
            if nz_in < 0:
                nx_in, nz_in = -nx_in, -nz_in
            r_sc = rng.uniform(6.2, 9.6) if is_large else rng.uniform(5.0, 7.6)
            cx_s = (lx0 + px_l + 0.5) + nx_in * (r_sc * 0.78) - cx
            cz_s = pz_l + nz_in * (r_sc * 0.78)
            cy_s = rng.uniform(-3.5, 2.5)
            balls.append((cx_s, cy_s, cz_s, r_sc, 0.64))
            s += r_sc * rng.uniform(1.12, 1.32)

    # 3. Gentle broad lobes along the upper contour so the top reads as confident big puffs
    top_pts = [(float(i), float(top_z_sm[i])) for i in range(3, lw - 3) if top_z_sm[i] - bot_z_sm[i] > 14.0]
    if len(top_pts) >= 2:
        arc = [0.0]
        for k in range(1, len(top_pts)):
            arc.append(arc[-1] + math.hypot(top_pts[k][0] - top_pts[k - 1][0], top_pts[k][1] - top_pts[k - 1][1]))
        total_arc = arc[-1]
        s = 6.0
        pidx = 0
        while s < total_arc - 6.0:
            while pidx + 1 < len(arc) and arc[pidx + 1] < s:
                pidx += 1
            t = (s - arc[pidx]) / max(1e-5, arc[pidx + 1] - arc[pidx])
            px_l = top_pts[pidx][0] + t * (top_pts[pidx + 1][0] - top_pts[pidx][0])
            pz_l = top_pts[pidx][1] + t * (top_pts[pidx + 1][1] - top_pts[pidx][1])
            i_a = max(0, pidx - 4)
            i_b = min(len(top_pts) - 1, pidx + 4)
            tx = top_pts[i_b][0] - top_pts[i_a][0]
            tz = top_pts[i_b][1] - top_pts[i_a][1]
            tl = math.hypot(tx, tz) or 1.0
            nx_in, nz_in = tz / tl, -tx / tl
            if nz_in > 0:
                nx_in, nz_in = -nx_in, -nz_in
            r_sc = rng.uniform(11.0, 16.0) if is_large else rng.uniform(8.2, 12.2)
            cx_s = (lx0 + px_l + 0.5) + nx_in * (r_sc * 0.84) - cx
            cz_s = pz_l + nz_in * (r_sc * 0.84)
            cy_s = rng.uniform(-3.5, 3.5)
            balls.append((cx_s, cy_s, cz_s, r_sc, 0.66))
            s += r_sc * rng.uniform(1.30, 1.60)

    # 4. Build union mesh, voxel-remesh, Laplacian-smooth (no clay noise!), decimate
    bm_c = bmesh.new()
    for (x, y, z, r, dy_scale) in balls:
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=3, radius=r)
        bmesh.ops.scale(t, vec=(1.0, dy_scale, 0.96), verts=t.verts)
        bmesh.ops.translate(t, vec=(x, y, z), verts=t.verts)
        me_t = bpy.data.meshes.new('_tc')
        t.to_mesh(me_t)
        t.free()
        bm_c.from_mesh(me_t)
        bpy.data.meshes.remove(me_t)

    me_c = bpy.data.meshes.new(f'tree{idx}Crown')
    bm_c.to_mesh(me_c)
    bm_c.free()
    crown = bpy.data.objects.new(f'tree{idx}Crown', me_c)
    coll.objects.link(crown)

    rm = crown.modifiers.new('remesh', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = 1.2 if is_large else 1.0
    rm.adaptivity = 0
    sm = crown.modifiers.new('smooth', 'LAPLACIANSMOOTH')
    sm.iterations = 6
    sm.lambda_factor = 0.52
    sm.use_volume_preserve = True
    sm.use_normalized = True
    apply_modifiers(crown)

    target_tris = 1450 if is_large else 1000
    have = sum(len(p.vertices) - 2 for p in crown.data.polygons)
    if have > target_tris:
        dc = crown.modifiers.new('decimate', 'DECIMATE')
        dc.ratio = target_tris / have
        apply_modifiers(crown)
    crown.data.validate()
    for p in crown.data.polygons:
        p.use_smooth = True
        p.material_index = 0
    crown.data.materials.append(foliage)

    # 5. Painterly tone steps + ragged edge + sunny rim as vertex colours
    me_cr = crown.data
    nv = len(me_cr.vertices)
    co = np.empty(nv * 3, np.float32)
    me_cr.vertices.foreach_get('co', co)
    co = co.reshape(nv, 3)
    nrm = np.empty(nv * 3, np.float32)
    me_cr.vertices.foreach_get('normal', nrm)
    nrm = nrm.reshape(nv, 3)

    vx = co[:, 0]
    vy = co[:, 1]
    vz = co[:, 2]
    px_col = vx + cx - lx0
    xi = np.clip(np.round(px_col).astype(np.int32), 0, lw - 1)
    top_z = top_z_sm[xi]
    bot_z = bot_z_sm[xi]
    span_z = np.maximum(20.0, top_z - bot_z)
    tz = np.clip((vz - bot_z) / span_z, 0.0, 1.0)
    half_w = max(25.0, lw * 0.5)
    tx = np.clip(vx / half_w, -1.0, 1.0)

    # Sun is upper-right: bias tone steps upward-right so the left/lower side gets olive shadow
    lit_coord = tz + 0.34 * tx

    # Multi-frequency ragged painted boundary between tone steps
    ph = idx * 1.9
    wave = (
        0.075 * np.sin(vx * 0.085 + vz * 0.045 + ph)
        + 0.045 * np.cos(vx * 0.19 - vz * 0.11 + ph * 1.7)
        + 0.025 * np.sin(vy * 0.14 + vx * 0.29 - ph)
    )

    # Olive shadow band along lower third & left-underside
    sh_thresh = 0.40 + wave
    t_sh_pos = 1.0 / (1.0 + np.exp((lit_coord - sh_thresh) / 0.06))
    t_sh_nrm = np.clip((0.02 - nrm[:, 2]) / 0.65, 0.0, 1.0) ** 1.3 * 0.68
    t_sh = np.maximum(t_sh_pos, t_sh_nrm)

    # Deepest olive right on the downward-facing underside
    t_deep = np.clip((-0.18 - nrm[:, 2]) / 0.55, 0.0, 1.0) * 0.65 + np.clip(1.0 - tz / 0.12, 0.0, 1.0) * 0.32
    t_deep = np.clip(t_deep, 0.0, 1.0)

    # Upper gold vs mid ochre body
    top_thresh = 0.62 + wave * 0.75
    t_top = 1.0 / (1.0 + np.exp(-(lit_coord - top_thresh) / 0.08))

    lit_col = CROWN_MID[None] * (1.0 - t_top[:, None]) + CROWN_TOP[None] * t_top[:, None]
    sh_col = CROWN_SHADOW[None] * (1.0 - t_deep[:, None]) + CROWN_DEEP[None] * t_deep[:, None]
    col = lit_col * (1.0 - t_sh[:, None]) + sh_col * t_sh[:, None]

    # Pale sunny rim just inside the upper-right & top edge
    d_top = np.maximum(0.0, top_z - vz)
    sun_dot = nrm[:, 0] * 0.50 + nrm[:, 2] * 0.87
    grazing = np.clip(1.0 - np.abs(nrm[:, 1]) / 0.62, 0.0, 1.0)
    rim_geo = np.clip((sun_dot - 0.34) / 0.38, 0.0, 1.0) * grazing
    rim_top = np.clip(1.0 - d_top / 5.5, 0.0, 1.0) * np.clip((sun_dot + 0.12) / 0.45, 0.0, 1.0)
    t_rim = np.maximum(rim_geo * 0.82, rim_top * 0.92) * (1.0 - t_sh * 0.90)
    t_rim = np.clip((t_rim - 0.22) / 0.35, 0.0, 1.0) * 0.88
    col = col * (1.0 - t_rim[:, None]) + CROWN_RIM[None] * t_rim[:, None]

    # Gentle organic paint variation
    jitter = np.sin(vx * 0.13 + vz * 0.09 + ph) * 0.025 + np.cos(vx * 0.06 - vz * 0.17) * 0.02
    col = np.clip(col * (1.0 + jitter[:, None]), 0.0, 1.0)
    write_vcol(crown, col)

    # Box UVs so brushwork never stretches along the sides when turned
    uv_box(crown, size=145.0, offset=(idx * 47.0, idx * 31.0, idx * 19.0))

    # Olive-brown cartoon outline shell
    outline_shell(crown, width=1.45, ink=outline_crown, back=1.5, depth=0.45)

    crown_top_z = float(co[:, 2].max())
    crown_depth = float(np.abs(co[:, 1]).max())
    return crown, crown_top_z, crown_depth


def build_bark(idx, x0, x1, rows, top_py, cx, whole, bk, hl, crown_low_z, crown_depth, rng):
    """Build smooth flared trunk, spray of thin dark branches, knot hole, and bark outline shell."""
    bm = bmesh.new()
    rings = []
    samples = rows[::6] + [rows[-1]]
    for k, (py, c, w) in enumerate(samples):
        near = [ww for (pp, cc, ww) in rows if abs(pp - py) <= 4]
        rx = (sum(near) / len(near)) / 2.0
        # subtle organic flare right at the foot
        foot_t = max(0.0, 1.0 - (GROUND_PY - py) / 28.0)
        rx = rx * (1.0 + 0.08 * (foot_t ** 2))
        rings.append((Vector((c - cx, 0.0, GROUND_PY - py)), rx, rx * 0.90))
    # extend slightly below ground line (covered by ground strip)
    rings[0] = (rings[0][0] - Vector((0.0, 0.0, 6.0)), rings[0][1] * 1.06, rings[0][2] * 1.06)
    last = rings[-1]
    for k in (1, 2):  # taper cleanly up into the crown
        rings.append((last[0] + Vector((0.0, 0.0, 12.0 * k)), last[1] * (1.0 - 0.22 * k), last[2] * (1.0 - 0.22 * k)))
    tube(bm, rings, segs=12)
    top_r = last[1]
    trunk_top = last[0]

    # Primary branches following the layer's brown pixels left & right of the trunk top
    zone = bk.copy()
    zone[top_py + 4:] = False
    tl = rows[-1][1] - rows[-1][2] / 2.0
    tr = rows[-1][1] + rows[-1][2] / 2.0
    sides = [-1] if whole else [-1, 1]
    arms = []
    twigs = []
    for side in sides:
        pts = []
        xs = range(int(tl) - 1, x0 - 1, -1) if side < 0 else range(int(tr) + 1, x1 + 1)
        for x in xs:
            ys = np.nonzero(zone[:, x])[0]
            ys = ys[ys > top_py - 60]
            if len(ys):
                pts.append((x + 0.5, float(ys.mean()), len(ys)))
        if len(pts) < 3:
            continue
        path = [(trunk_top + Vector((0.0, 0.0, -9.0)), top_r * 0.50)]
        n = len(pts)
        step = max(1, n // 5)
        chosen = pts[step - 1::step]
        if chosen[-1] != pts[-1]:
            chosen.append(pts[-1])
        for j, (x, y, c) in enumerate(chosen):
            t = (j + 1) / len(chosen)
            rad = max(1.3, min(top_r * 0.42, c / 2.3) * (1.0 - 0.58 * t))
            lift = 7.5 * (t ** 2)
            path.append((Vector((x - cx, rng.uniform(-2.0, 2.0) * t, GROUND_PY - y + lift)), rad))
        arms.append(path)

        # Spray of 2 thin secondary twigs branching up into the underside of the crown
        if len(path) >= 3:
            for frac, dx_off, dz_off, y_jit in ((0.42, 0.16, 13.0, -2.5), (0.72, 0.22, 11.0, 2.0)):
                k0 = min(len(path) - 2, max(1, int(round(frac * (len(path) - 1)))))
                p0, r0 = path[k0]
                span_x = abs(path[-1][0].x - path[0][0].x)
                tip = Vector((p0.x + side * span_x * dx_off, p0.y + y_jit, p0.z + dz_off))
                mid = p0.lerp(tip, 0.5) + Vector((side * 2.0, 0.0, 2.5))
                twigs.append([(p0, max(1.1, r0 * 0.65)), (mid, max(0.9, r0 * 0.45)), (tip, 0.85)])

    if whole and arms:
        arms.append([(Vector((-p.x, p.y, p.z)), r) for (p, r) in arms[0]])
        twigs += [[(Vector((-p.x, p.y, p.z)), r) for (p, r) in tw] for tw in list(twigs)]

    # Depth branches into the crown so the tree holds up from side/3/4 views
    for dy, dx in ((-1.0, -0.22), (1.0, 0.25), (0.15, 0.05)):
        end = Vector((dx * top_r * 2.6, dy * crown_depth * 0.42, crown_low_z + 18.0))
        mid = trunk_top.lerp(end, 0.5) + Vector((0.0, 0.0, -3.0))
        twigs.append([(trunk_top + Vector((0.0, 0.0, -9.0)), top_r * 0.42), (mid, top_r * 0.28), (end, 1.2)])

    for path in arms:
        tube(bm, [(p, r, r) for (p, r) in path], segs=6)

    for path in twigs:
        tube(bm, [(p, r, r) for (p, r) in path], segs=5)

    # Knot hole where the layer draws one (trees 3 and 5)
    hole_v = []
    hy, hx = np.nonzero(hl)
    if len(hx) > 20:
        hcx, hcz = float(hx.mean()) + 0.5 - cx, float(GROUND_PY - hy.mean())
        hw, hh = (hx.max() - hx.min() + 1) / 2.0, (hy.max() - hy.min() + 1) / 2.0
        rx = next((r for (c, r, _) in rings if c.z >= hcz), top_r)
        t = bmesh.new()
        bmesh.ops.create_uvsphere(t, u_segments=10, v_segments=6, radius=1.0)
        bmesh.ops.scale(t, vec=(hw * 0.95, 2.2, hh * 0.95), verts=t.verts)
        bmesh.ops.translate(t, vec=(hcx, -rx * 0.93 * math.sqrt(max(0.2, 1.0 - (hcx / max(1.0, rx)) ** 2)), hcz), verts=t.verts)
        hole_v = merge(bm, t)
        # subtle organic bark lip
        ring_pts = []
        for k in range(14):
            a = 2.0 * math.pi * k / 14.0
            x, z = hcx + math.cos(a) * (hw + 1.0), hcz + math.sin(a) * (hh + 1.0)
            y = -math.sqrt(max(rx * rx - x * x, 1.0)) * 0.95
            ring_pts.append(Vector((x, y, z)))
        t = bmesh.new()
        segs = 5
        loops = []
        for k, c in enumerate(ring_pts):
            out = Vector((c.x - hcx, 0.0, c.z - hcz)).normalized()
            fw = Vector((0.0, -1.0, 0.0))
            loops.append([t.verts.new(c + (out * math.cos(2.0 * math.pi * s / segs) + fw * math.sin(2.0 * math.pi * s / segs)) * 1.15)
                          for s in range(segs)])
        for k in range(14):
            a, b = loops[k], loops[(k + 1) % 14]
            for s in range(segs):
                t.faces.new([a[s], a[(s + 1) % segs], b[(s + 1) % segs], b[s]])
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        merge(bm, t)

    for f in bm.faces:
        f.material_index = 0
        f.smooth = True

    me = bpy.data.meshes.new(f'tree{idx}Bark')
    bm.verts.index_update()
    hole_set = set(v.index for v in hole_v)
    bm.to_mesh(me)
    bm.free()
    wood = bpy.data.objects.new(f'tree{idx}Bark', me)
    coll.objects.link(wood)
    wood.data.materials.append(bark)

    # Bark vertex colours: terracotta trunk, darker foot, dark umber upper fork & branches
    co = np.array([v.co for v in me.vertices], np.float32)
    zz = co[:, 2] / max(1.0, crown_low_z)
    foot = np.clip(1.0 - zz / 0.35, 0.0, 1.0) ** 1.6
    # transition to dark umber under the crown shadow and out along branches
    radial = np.hypot(co[:, 0], co[:, 1])
    branch_mask = np.clip((zz - 0.68) / 0.30, 0.0, 1.0) ** 1.2
    branch_mask = np.maximum(branch_mask, np.clip((radial - top_r * 1.35) / 8.0, 0.0, 1.0) * np.clip((zz - 0.50) / 0.25, 0.0, 1.0))

    col = BARK_BODY[None] * (1.0 - foot[:, None]) + BARK_FOOT[None] * foot[:, None]
    col = col * (1.0 - branch_mask[:, None] * 0.90) + BARK_BRANCH[None] * (branch_mask[:, None] * 0.90)
    for vi in hole_set:
        col[vi] = HOLE
    write_vcol(wood, np.clip(col, 0.0, 1.0))

    uv_cylindrical_bark(wood, size=96.0, offset=(idx * 0.23, idx * 17.0))

    # Maroon-brown outline shell, skipping bottom cap and recessed knot-hole faces
    def skip_bark_face(f):
        if f.normal.z < -0.7 and all(v.co.z <= -4.5 for v in f.verts):
            return True
        if hole_set and all(v.index in hole_set for v in f.verts):
            return True
        return False

    outline_shell(wood, width=1.35, ink=outline_bark, back=1.2, depth=0.45, floor=-6.0, skip=skip_bark_face)
    return wood


def build_tree(idx, x0, x1):
    cols = np.zeros(W, bool)
    cols[x0:x1 + 1] = True
    bk = bark_all & cols[None]
    lf = leaf_all & cols[None]
    hl = hole_all & cols[None]

    # Measure trunk from the ground up
    py = GROUND_PY
    r0 = [r for r in runs(bk[py]) if r[1] - r[0] > 6][0]
    cx = (r0[0] + r0[1] + 1) / 2.0
    rows, centre, width = [], cx, r0[1] - r0[0] + 1
    while py > 0:
        rr = [r for r in runs(bk[py] | hl[py]) if r[0] - 2 <= centre <= r[1] + 2]
        if not rr:
            break
        a, b = rr[0]
        w = b - a + 1
        if rows and w > width * 1.3 + 3:
            break
        rows.append((py, (a + b + 1) / 2.0, w))
        centre, width = (a + b + 1) / 2.0, 0.7 * width + 0.3 * w
        py -= 1
    top_py = rows[-1][0]
    whole = x1 >= W - 1  # layer cuts tree 5 at right edge: mirror left half

    lmask = lf.copy()
    lmask[top_py + 3:] = False
    if whole:
        c = int(round(cx))
        ext = np.zeros((H, W + 160), bool)
        ext[:, :W] = lmask
        ext[:, c:] = False
        for x in range(c, W + 160):
            m = 2 * c - x - 1
            if m >= 0:
                ext[:, x] = lmask[:, m]
        lmask = ext

    crown_low_z = float(GROUND_PY - top_py)
    crown, crown_top_z, crown_depth = build_crown(idx, lmask, cx, crown_low_z, rng)
    wood = build_bark(idx, x0, x1, rows, top_py, cx, whole, bk, hl, crown_low_z, crown_depth, rng)

    # Join crown + bark into one object per tree (preserves materials, UVs, and vertex colours)
    select_only([crown, wood])
    with _ctx():
        bpy.ops.object.join()
    tree = crown
    tree.name = f'tree{idx}'
    tree.data.name = f'tree{idx}'
    tree.data.validate()
    tree.data.color_attributes.active_color = tree.data.color_attributes['Color']
    tree.data.color_attributes.render_color_index = tree.data.color_attributes.active_color_index
    tree.parent = root
    tree.location = (cx, 0.0, 0.0)
    return tree, cx, crown_top_z


trees = []
for i, (a, b) in enumerate(components(mask)):
    o, cx, top = build_tree(i + 1, a, b)
    trees.append(o)
    print(o.name, 'x', round(cx, 1), 'height', round(top, 1), 'tris', tri_count([o]))
print('total tris', tri_count(trees))
