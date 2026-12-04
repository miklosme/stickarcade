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
SPAR = '#8f4931'
HUB = '#803e29'
CLOTH_PALE = '#ffd1cd'
CLOTH_WARM = '#f8c3be'
PATCH_COL = '#f29f93'
ROPE = '#3b2016'
STITCH = '#6c3830'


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


def _set_uvs_local(bm, verts_set, U, T, size_u, size_v, off=(0.0, 0.0), along_s=True):
    """Assign clean local UVs in an arm's (s, t, y) frame to faces touching verts_set."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.verts[0] not in verts_set:
            continue
        n = f.normal
        # Check if face is mostly perpendicular to Y (front/back) or side
        n_y = abs(n.y)
        for loop in f.loops:
            co = loop.vert.co
            s = co.x * U.x + co.z * U.y
            t = co.x * T.x + co.z * T.y
            if along_s:
                # Wood grain runs along V (s axis)
                u_val = (t if n_y > 0.45 else co.y) / size_u + off[0]
                v_val = s / size_v + off[1]
            else:
                # Cloth weave runs along (s, t)
                u_val = s / size_u + off[0]
                v_val = t / size_v + off[1]
            loop[uv_layer].uv = (u_val, v_val)


def _cloth_sheet(bm, P, stations, wave_fn, y0, thick, mat_idx, col_fn, U, T, uv_off, bevel=0.32):
    """Build a thin wavy cloth sheet from stations = [(s, t_hi, t_lo), ...] with quad subdivisions."""
    nt = 4
    ns = len(stations)
    tmp = bmesh.new()
    front = []
    back = []
    v_meta = {}
    for i, (s, thi, tlo) in enumerate(stations):
        f_row = []
        b_row = []
        for j in range(nt + 1):
            frac = j / nt
            t = thi + (tlo - thi) * frac
            x, z = P(s, t)
            ym = y0 + wave_fn(s, frac)
            # Slightly thinner toward the frayed outer edge
            ht = thick * (0.52 - 0.14 * frac)
            vf = tmp.verts.new((x, ym - ht, z))
            vb = tmp.verts.new((x, ym + ht, z))
            v_meta[vf] = (s, t, frac)
            v_meta[vb] = (s, t, frac)
            f_row.append(vf)
            b_row.append(vb)
        front.append(f_row)
        back.append(b_row)

    # Front and back quad surfaces
    for i in range(ns - 1):
        for j in range(nt):
            tmp.faces.new([front[i][j], front[i + 1][j], front[i + 1][j + 1], front[i][j + 1]])
            tmp.faces.new([back[i][j], back[i][j + 1], back[i + 1][j + 1], back[i + 1][j]])

    # Perimeter rim quads
    for i in range(ns - 1):
        tmp.faces.new([front[i][0], back[i][0], back[i + 1][0], front[i + 1][0]])
        tmp.faces.new([front[i + 1][nt], back[i + 1][nt], back[i][nt], front[i][nt]])
    for j in range(nt):
        tmp.faces.new([front[0][j + 1], back[0][j + 1], back[0][j], front[0][j]])
        tmp.faces.new([front[ns - 1][j], back[ns - 1][j], back[ns - 1][j + 1], front[ns - 1][j + 1]])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)

    # Softly bevel the perimeter boundary edges so torn edges catch a subtle stylized highlight
    if bevel > 0:
        rim_edges = []
        for e in tmp.edges:
            if len(e.link_faces) == 2:
                dot = e.link_faces[0].normal.dot(e.link_faces[1].normal)
                if dot < 0.35:
                    rim_edges.append(e)
        if rim_edges:
            bmesh.ops.bevel(tmp, geom=rim_edges, offset=bevel, segments=1, profile=0.5,
                            affect='EDGES', clamp_overlap=True)

    for f in tmp.faces:
        f.material_index = mat_idx

    # Merge into main bm and compute per-vertex colors + UVs
    vs = merge(bm, tmp)
    vs_set = set(vs)
    _set_uvs_local(bm, vs_set, U, T, 92.0, 92.0, off=uv_off, along_s=False)

    vert_cols = {}
    for v in vs:
        s = v.co.x * U.x + v.co.z * U.y
        t = v.co.x * T.x + v.co.z * T.y
        # Approximate frac along width
        vert_cols[v] = col_fn(s, t)
    return vs, vert_cols


def _add_stitch(bm, P, s, t, ang_deg, y_mid, thick, th_rad, mat_idx, col_dict, col_rgb):
    """Add a chunky 3D stitch bar crossing a patch seam, piercing both front and back of the cloth."""
    c = Vector(P(s, t))
    jitter = rng.uniform(-6.0, 6.0)
    vs = bm_box(bm, (c.x, y_mid, c.y), (4.1, thick + 1.1, 1.15), bevel=0.3, segs=1,
                mat=mat_idx, rot=Matrix.Rotation(-(th_rad + math.radians(ang_deg + jitter)), 3, 'Y'))
    for v in vs:
        col_dict[v] = col_rgb
    return vs


def _cloth_col(base_hex, s, t, t_edge_approx, seed_off):
    """Subtle non-directional sun-fading and edge wear across a cloth surface."""
    c = srgb(base_hex)
    # Organic mottling/fading (works at any rotation angle, no directional light baked in)
    mottle = 0.035 * math.sin(s * 0.08 + seed_off) * math.cos(t * 0.11 + seed_off * 1.7)
    mottle += 0.02 * math.sin(s * 0.19 - t * 0.14 + seed_off * 2.3)
    # Slight darkening right near the ragged outer edge
    dist_edge = abs(t - t_edge_approx)
    edge_wear = -0.055 * max(0.0, 1.0 - dist_edge / 9.0)
    k = 1.0 + mottle + edge_wear
    return tuple(max(0.0, min(1.0, x * k)) for x in c[:3])


def build_wheel(coll, parent):
    bm = bmesh.new()
    groups = []
    vcols = {}
    stitch_rgb = srgb(STITCH)[:3]
    rope_rgb = srgb(ROPE)[:3]

    # Exact spar clockwise edge helper for consistent gap between spar and cloth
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

        # ---- 1. Worn timber spar with hand-hewn edges and chipped/split square-ish end ----
        L = 141.0 + rng.uniform(-1.5, 1.5)
        side = []
        n = 8
        for i in range(n + 1):
            s = 6.0 + (L - 6.0) * i / n
            w = 12.5 + (28.5 - 12.5) * (s / L) ** 1.2 + rng.uniform(-1.1, 1.1)
            off = 2.0 + rng.uniform(-0.8, 0.8)
            lo, hi = off - w / 2.0, off + w / 2.0
            # Occasional subtle hand-hewn notch on the outer CCW edge
            if i in (3, 6) and (k + i) % 2 == 0:
                hi -= rng.uniform(1.0, 2.2)
            side.append((s, lo, hi))

        # Chipped, slightly split timber end (varied per arm so no two tips look alike)
        _, tip_lo, tip_hi = side[-1]
        tip_mid = (tip_lo + tip_hi) * 0.5
        split_t = tip_mid + (-4.5, 3.8, -2.0, 4.2)[k]
        slant = (2.2, -1.8, 1.5, -2.0)[k]
        tip_pts = [
            P(L - slant + rng.uniform(-0.8, 0.8), tip_lo + 1.4),
            P(L + rng.uniform(0.3, 1.6), split_t - 2.0),
            P(L - rng.uniform(1.2, 2.5), split_t),            # subtle wood split notch
            P(L + rng.uniform(0.3, 1.8), split_t + 2.2),
            P(L + slant + rng.uniform(-0.8, 0.8), tip_hi - 1.4),
        ]
        pts = [P(s, lo) for s, lo, hi in side] + tip_pts + [P(s, hi) for s, lo, hi in reversed(side)]
        vs = bm_prism(bm, pts, -4.0, 3.5, bevel=0.85, segs=1, mat=0, axis='Y')
        _set_uvs_local(bm, set(vs), U, T, 42.0, 90.0, off=(rng.uniform(0, 1), rng.uniform(0, 1)), along_s=True)
        groups.append((vs, SPAR))

        # Cloth wave function for this arm (gentle billow in Y, anchored near spar at frac=0)
        phase = k * 1.7 + 0.5
        def wave_fn(s, frac, ph=phase):
            return 1.75 * math.sin(math.pi * frac) * (0.65 + 0.35 * math.sin(s * 0.055 + ph)) + 0.65 * (frac ** 2) * math.cos(s * 0.09 - ph)

        y_cloth = 0.6
        uv_off = (rng.uniform(0, 1), rng.uniform(0, 1))

        # Helper to compute cloth spar-side edge with a clean 3.2..4.0 unit sky gap from the spar
        def thi_at(s, extra_gap=0.0):
            return spar_cw(s, L) - 3.6 - extra_gap

        # ---- 2. Four distinct iconic torn/patched sails matching sprite + concept art ----
        if k == 0:
            # Top-Right arm: long ragged pale sail with a round stitched patch in the outer half
            stations = [
                (26.0, thi_at(26.0), -21.0),
                (36.0, thi_at(36.0), -25.5),
                (48.0, thi_at(48.0), -29.5),
                (54.0, thi_at(54.0), -27.2),   # small tear notch
                (62.0, thi_at(62.0), -33.0),
                (76.0, thi_at(76.0), -37.5),
                (90.0, thi_at(90.0), -42.5),
                (104.0, thi_at(104.0), -47.0),
                (116.0, thi_at(116.0), -50.0),
                (128.0, thi_at(128.0), -54.5), # crisp outer tattered corner tip
                (132.0, thi_at(132.0), -46.0),
                (136.0, thi_at(136.0), -35.0),
            ]
            t_out_map = lambda s: -21.0 - 33.0 * max(0.0, min(1.0, (s - 26.0) / 102.0))
            vs, vc = _cloth_sheet(
                bm, P, stations, wave_fn, y_cloth, 1.7, 1,
                lambda s, t: _cloth_col(CLOTH_PALE, s, t, t_out_map(s), 1.1),
                U, T, uv_off,
            )
            vcols.update(vc)

            # Raised round/irregular stitched patch around (s=99, t=-31.5)
            pc_s, pc_t = 99.0, -31.5
            p_stations = []
            n_ps = 7
            for i in range(n_ps):
                u = -1.0 + 2.0 * i / (n_ps - 1)
                ps = pc_s + u * 9.8
                span = 9.0 * math.sqrt(max(0.08, 1.0 - 0.88 * u * u))
                p_stations.append((ps, pc_t + span * 0.95, pc_t - span))
            def p_wave(s, frac):
                thi = thi_at(s)
                tlo = t_out_map(s)
                t_here = (pc_t + 8.5) + (-17.0) * frac
                p_frac = max(0.0, min(1.0, (thi - t_here) / max(1.0, thi - tlo)))
                return wave_fn(s, p_frac)
            vs_p, vc_p = _cloth_sheet(
                bm, P, p_stations, p_wave, y_cloth, 2.6, 1,
                lambda s, t: _cloth_col(PATCH_COL, s, t, pc_t - 9.2, 4.2),
                U, T, (uv_off[0] + 0.3, uv_off[1] + 0.2), bevel=0.25,
            )
            vcols.update(vc_p)
            for i in range(8):
                a = i * math.pi / 4.0 + 0.2
                ss = pc_s + 9.2 * math.cos(a)
                tt = pc_t + 8.4 * math.sin(a)
                p_frac = max(0.0, min(1.0, (thi_at(ss) - tt) / max(1.0, thi_at(ss) - t_out_map(ss))))
                _add_stitch(bm, P, ss, tt, math.degrees(a), y_cloth + wave_fn(ss, p_frac), 2.4, th, 2, vcols, stitch_rgb)

            lash_s = [33.0, 76.0, 82.0, 121.0, 127.0]

        elif k == 1:
            # Top-Left arm: iconic jagged stepped tear on the inner half + angular outer-top stitched patch
            stations = [
                (63.0, thi_at(63.0), -24.5),
                (68.0, thi_at(68.0), -34.5),
                (73.0, thi_at(73.0), -27.5),   # deep jagged bite 1
                (77.0, thi_at(77.0), -37.0),
                (81.0, thi_at(81.0), -31.5),   # jagged bite 2
                (84.5, thi_at(84.5), -47.5),   # sharp stepped tear outward!
                (93.0, thi_at(93.0), -49.5),
                (101.0, thi_at(101.0), -52.5),
                (113.0, thi_at(113.0), -54.0),
                (122.0, thi_at(122.0), -55.2), # crisp angular outer-top corner
                (131.0, thi_at(131.0), -46.5),
                (137.5, thi_at(137.5), -36.5),
            ]
            t_out_map = lambda s: -32.0 if s < 83.0 else -53.0
            vs, vc = _cloth_sheet(
                bm, P, stations, wave_fn, y_cloth, 1.7, 1,
                lambda s, t: _cloth_col(CLOTH_PALE, s, t, t_out_map(s), 2.3),
                U, T, uv_off,
            )
            vcols.update(vc)

            # Large outer-top trapezoidal patch hugging the angular outer-top corner
            p_stations = [
                (100.5, -34.0, -52.5),
                (113.0, -34.5, -54.2),
                (122.0, -34.8, -55.4),
                (131.0, -34.8, -46.8),
                (136.5, -34.8, -38.5),
            ]
            def p_wave1(s, frac):
                thi = thi_at(s)
                t_here = -34.5 - 19.0 * frac
                p_frac = max(0.0, min(1.0, (thi - t_here) / max(1.0, thi + 54.0)))
                return wave_fn(s, p_frac)
            vs_p, vc_p = _cloth_sheet(
                bm, P, p_stations, p_wave1, y_cloth, 2.5, 1,
                lambda s, t: _cloth_col(PATCH_COL, s, t, -54.5, 5.1),
                U, T, (uv_off[0] + 0.4, uv_off[1] + 0.5), bevel=0.25,
            )
            vcols.update(vc_p)
            # Chunky stitches along inner seam of top-left patch (s=100.5 and t=-34.5)
            for tt in (-38.5, -44.5, -49.5):
                p_frac = max(0.0, min(1.0, (thi_at(100.5) - tt) / max(1.0, thi_at(100.5) + 52.5)))
                _add_stitch(bm, P, 100.5, tt, 0.0, y_cloth + wave_fn(100.5, p_frac), 2.4, th, 2, vcols, stitch_rgb)
            for ss in (106.0, 113.0, 120.0, 127.0, 133.0):
                p_frac = max(0.0, min(1.0, (thi_at(ss) + 34.5) / max(1.0, thi_at(ss) + 54.0)))
                _add_stitch(bm, P, ss, -34.5, 90.0, y_cloth + wave_fn(ss, p_frac), 2.4, th, 2, vcols, stitch_rgb)

            lash_s = [68.0, 74.0, 123.0, 129.0]

        elif k == 2:
            # Bottom-Left arm: narrow inner flap + sharp V-notch tear + wide outer section with raised middle patch
            stations = [
                (40.0, thi_at(40.0), -24.5),
                (52.0, thi_at(52.0), -26.8),
                (64.0, thi_at(64.0), -26.5),
                (70.5, thi_at(70.5), -24.5),
                (73.5, thi_at(73.5), -19.5),   # crisp deep V-notch tear!
                (77.0, thi_at(77.0), -34.5),
                (82.0, thi_at(82.0), -39.8),   # flares out wide
                (94.0, thi_at(94.0), -40.8),
                (106.0, thi_at(106.0), -42.0),
                (115.0, thi_at(115.0), -42.8),
                (126.0, thi_at(126.0), -44.5),
                (136.0, thi_at(136.0), -44.2),
                (139.0, thi_at(139.0), -39.5), # squared tattered outer corner
            ]
            def wave_bl(s, frac):
                damp = 1.0 - 0.85 * math.exp(-((s - 73.5) / 10.0) ** 2)
                return wave_fn(s, frac) * damp
            vs, vc = _cloth_sheet(
                bm, P, stations, wave_bl, y_cloth, 1.7, 1,
                lambda s, t: _cloth_col(CLOTH_PALE, s, t, -26.0 if s < 75.0 else -43.0, 3.4),
                U, T, uv_off,
            )
            vcols.update(vc)
            # Crisp raised full-width middle patch (s=82..115) following the exact same wave
            p_stations = [
                (82.0, thi_at(82.0) - 0.2, -40.0),
                (94.0, thi_at(94.0) - 0.2, -41.0),
                (106.0, thi_at(106.0) - 0.2, -42.3),
                (115.0, thi_at(115.0) - 0.2, -43.0),
            ]
            vs_p, vc_p = _cloth_sheet(
                bm, P, p_stations, wave_bl, y_cloth, 2.45, 1,
                lambda s, t: _cloth_col(PATCH_COL, s, t, -41.5, 8.2),
                U, T, (uv_off[0] + 0.35, uv_off[1] + 0.45), bevel=0.25,
            )
            vcols.update(vc_p)
            for ss in (82.0, 115.0):
                thi = thi_at(ss)
                tlo = -39.8 if ss < 100 else -42.8
                for f in (0.18, 0.42, 0.66, 0.88):
                    tt = thi + (tlo - thi) * f
                    _add_stitch(bm, P, ss, tt, 0.0, y_cloth + wave_bl(ss, f), 2.4, th, 2, vcols, stitch_rgb)

            lash_s = [66.0, 90.0, 96.0, 102.0, 131.0]

        else:
            # Bottom-Right arm (k == 3): TWO completely separated pieces with a clear sky gap between them!
            st_in = [
                (54.0, thi_at(54.0), -29.5),
                (64.0, thi_at(64.0), -30.5),
                (75.0, thi_at(75.0), -29.8),
                (82.0, thi_at(82.0), -31.2),
                (87.0, thi_at(87.0), -29.2),
            ]
            vs_in, vc_in = _cloth_sheet(
                bm, P, st_in, wave_fn, y_cloth, 1.7, 1,
                lambda s, t: _cloth_col(PATCH_COL, s, t, -30.5, 6.1),
                U, T, uv_off,
            )
            vcols.update(vc_in)

            # Outer wider pale cream-pink piece (clear ~6 unit gap from inner piece!)
            st_out = [
                (93.0, thi_at(93.0), -43.0),
                (103.0, thi_at(103.0), -44.8),
                (113.0, thi_at(113.0), -43.5),
                (123.0, thi_at(123.0), -45.5),
                (133.0, thi_at(133.0), -45.2),
                (138.0, thi_at(138.0), -40.0),
            ]
            vs_out, vc_out = _cloth_sheet(
                bm, P, st_out, wave_fn, y_cloth + 0.3, 1.7, 1,
                lambda s, t: _cloth_col(CLOTH_PALE, s, t, -45.0, 7.3),
                U, T, (uv_off[0] + 0.5, uv_off[1] + 0.3),
            )
            vcols.update(vc_out)

            lash_s = [76.0, 82.0, 98.0, 124.0, 130.0]

        # ---- 3. Rope lashings bridging the open gap between spar and cloth ----
        for s in lash_s:
            t_spar = spar_cw(s, L)
            t_cloth = thi_at(s)
            t_mid = (t_spar + t_cloth) * 0.5
            span_t = (t_spar - t_cloth) + 7.2   # overlaps ~3.6 units onto both spar and cloth
            c = Vector(P(s, t_mid))
            vs_r = bm_box(bm, (c.x, -0.3, c.y), (1.9, 7.2, span_t), bevel=0.5, segs=1,
                          mat=2, rot=Matrix.Rotation(-th, 3, 'Y'))
            for v in vs_r:
                vcols[v] = rope_rgb

    # ---- 4. Hub: a short drum with a domed cap (wood textured) ----
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, segments=20, radius1=17, radius2=15, depth=10)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    bmesh.ops.translate(tmp, vec=Vector((0, -5.5, 0)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = 0
    vs_h1 = merge(bm, tmp)
    groups.append((vs_h1, HUB))

    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=20, v_segments=8, radius=12)
    for v in tmp.verts:
        v.co.y = min(v.co.y, 0) * 0.45
    bmesh.ops.translate(tmp, vec=Vector((0, -10.5, 0)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = 0
    vs_h2 = merge(bm, tmp)
    groups.append((vs_h2, HUB))

    # Planar UVs for hub
    uv_layer = bm.loops.layers.uv.verify()
    hub_set = set(vs_h1) | set(vs_h2)
    for f in bm.faces:
        if f.verts[0] in hub_set:
            for loop in f.loops:
                loop[uv_layer].uv = (loop.vert.co.x / 48.0, loop.vert.co.z / 48.0)

    cols = piece_colors(groups, None, rng, jitter=0.05)
    cols.update(vcols)
    order = [cols.get(v, srgb(SPAR)[:3]) for v in bm.verts]
    mats = [
        bpy.data.materials['wheel_wood'],
        bpy.data.materials['wheel_cloth'],
        bpy.data.materials['wheel_rope'],
    ]
    o = obj_from_bm('wheel', bm, mats, coll, parent=parent)
    paint_verts(o, order)
    return o


reset()
material('windmill', rough=0.75, vcol=True)
material('wheel_wood', rough=0.80, vcol=True, tex='shared/wood-grain.jpg')
material('wheel_cloth', rough=0.88, vcol=True, tex='windmill/cloth.jpg')
material('wheel_rope', rough=0.90, vcol=True)
body = collection('body')
tower = build_tower(body)
sock = empty('socket_wheel', (0, -(apo(HUB_Z) + 19.0), HUB_Z), body, parent=tower)
wheel = build_wheel(collection('wheel'), sock)
print('tris tower', tri_count([tower]), 'wheel', tri_count([wheel]),
      'tower dims', tuple(round(x, 1) for x in tower.dimensions), 'wheel dims', tuple(round(x, 1) for x in wheel.dimensions))

