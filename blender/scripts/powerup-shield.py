# Power-up Shield (s_powerup_shield): cool grey steel heater shield with a central ridge,
# bevelled rim, raised silver "!" emblem, and sculpted layered ivory wings (MODELS.md).
# Units: 1 = 1 game pixel. Blender +X right, +Z up, -Y toward the game camera.
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())


def shield_half_width(t):
    """Half-width of the heater shield at vertical parameter t in [0=bottom tip, 1=top edge]."""
    # Classic heraldic heater curve: narrow point at t=0, swells smoothly to full width by t=0.65..1.0
    if t <= 0.0:
        return 0.0
    # Blend between parabolic bottom point and gently tapering upper flank
    return 19.0 * (math.sin(min(1.0, t / 0.82) * math.pi * 0.5) ** 0.72) * (1.0 - 0.04 * max(0.0, (t - 0.75) / 0.25))


def shield_top_z(u):
    """Top arch height of shield for normalized horizontal u in [-1, 1]."""
    # Matches s_powerup_shield: z = +15.5 at center, +13.0 at top corners
    return 15.5 - 2.5 * (u * u)


def shield_z_bounds(u):
    """Bottom and top Z of the shield outline at normalized x = u * 19.0."""
    # Bottom tip at z = -27.5, rising symmetrically with |u|
    au = abs(u)
    z_bot = -27.5 + 40.5 * (au ** 2.05) * 0.25
    # Exact inverse of shield_half_width isn't needed if we sample perimeter directly
    return z_bot, shield_top_z(u)


def shield_outline(n_side=24, n_top=16):
    """CCW 2D (x, z) outline of the heater shield (origin matches s_powerup_shield)."""
    z_bot = -27.5
    z_corner = 13.0
    z_top_mid = 15.5
    max_w = 19.0

    def side_pt(t):
        # t in [0, 1] from bottom tip (0, -27.5) to right top corner (18.2, 13.0)
        z = z_bot + (z_corner - z_bot) * t
        # Smooth heraldic heater curve
        x = max_w * (math.sin(t * math.pi * 0.5) ** 0.62)
        if t > 0.72:
            s = (t - 0.72) / 0.28
            x *= 1.0 - 0.045 * (s * s)
        return x, z

    pts = []
    # Right side: bottom tip -> top-right corner
    for i in range(n_side):
        t = i / n_side
        pts.append(side_pt(t))
    # Top arch: top-right corner -> top-left corner
    x_c, _ = side_pt(1.0)
    for i in range(n_top):
        u = 1.0 - 2.0 * (i / n_top)  # +1 -> -1
        z = z_top_mid - (z_top_mid - z_corner) * (u * u)
        pts.append((u * x_c, z))
    # Left side: top-left corner -> bottom tip
    for i in range(n_side):
        t = 1.0 - (i / n_side)
        x, z = side_pt(t)
        pts.append((-x, z))
    return pts


def shield_bow_y(x, z):
    """Gentle convex curve of the whole shield body (bowing forward toward -Y at center)."""
    nx = x / 19.0
    nz = (z + 6.0) / 22.0
    return -2.4 + 2.4 * (nx * nx) + 0.9 * (nz * nz)


def shield_face_y(x, z, side=-1):
    """Y coordinate of the convex ridged inner steel face (side=-1 front, +1 back)."""
    bow = shield_bow_y(x, z)
    nx = min(1.0, abs(x) / 17.0)
    # Soft central vertical ridge on front; smooth convex dome on back
    if side < 0:
        ridge = 3.8 * (1.0 - (nx ** 1.25))
        return bow - 1.6 - ridge
    else:
        dome = 2.8 * (1.0 - nx * nx)
        return bow + 2.2 + dome


def rounded_rect_pts(hx, hz, r, segs=4):
    pts = []
    corners = [
        (hx - r, hz - r, 0.0),
        (-(hx - r), hz - r, math.pi * 0.5),
        (-(hx - r), -(hz - r), math.pi),
        (hx - r, -(hz - r), math.pi * 1.5),
    ]
    for cx, cz, a0 in corners:
        for i in range(segs):
            a = a0 + (math.pi * 0.5) * i / segs
            pts.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    return pts


def add_shield_rim(bm, mat_idx):
    """Chunky bevelled steel outer rim swept cleanly around the curved heater outline."""
    pts = shield_outline(n_side=24, n_top=18)
    n = len(pts)
    # Compute smooth outward normals in XZ
    norms = []
    for i in range(n):
        p0 = Vector(pts[(i - 1) % n])
        p2 = Vector(pts[(i + 1) % n])
        t = (p2 - p0).normalized()
        # CCW outline -> outward normal is (t.y, -t.x)
        norms.append(Vector((t.y, -t.x)))

    # Rim cross-section: width 3.8 px (u in [-2.0, +1.8]), depth 9.6 px (v in [-4.8, +4.8])
    prof = rounded_rect_pts(1.9, 4.8, 1.35, segs=3)
    tmp = bmesh.new()
    rings = []
    for i, (px, pz) in enumerate(pts):
        nx, nz = norms[i].x, norms[i].y
        by = shield_bow_y(px, pz)
        ring = []
        for u, v in prof:
            # Inset center slightly so outer edge stays right on the shield silhouette
            du = u - 0.1
            ring.append(tmp.verts.new((px + nx * du, by + v, pz + nz * du)))
        rings.append(ring)

    np = len(prof)
    for i in range(n):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(np):
            jn = (j + 1) % np
            tmp.faces.new([r0[j], r1[j], r1[jn], r0[jn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_shield_face(bm, mat_idx):
    """Solid convex ridged steel shield plate tucked cleanly inside the rim."""
    # Grid in normalized (u in [-1, 1], t in [0, 1]) so the central ridge along u=0 is an exact edge!
    nu = 12  # half-count -> 2*nu+1 columns, u=0 is exact column index nu
    nt = 18
    z_bot = -25.8
    z_corner = 11.8
    z_top_mid = 14.2
    max_w = 17.6

    def grid_xz(ui, ti):
        u = ui / nu  # -1..+1
        t = ti / nt  # 0..1
        # Width at height t
        w = max_w * (math.sin(t * math.pi * 0.5) ** 0.62)
        if t > 0.72:
            s = (t - 0.72) / 0.28
            w *= 1.0 - 0.045 * (s * s)
        x = u * w
        z_top = z_top_mid - (z_top_mid - z_corner) * (u * u)
        z = z_bot + (z_top - z_bot) * t
        return x, z

    tmp = bmesh.new()
    front_grid = []
    back_grid = []
    for ti in range(nt + 1):
        frow = []
        brow = []
        for ui in range(-nu, nu + 1):
            x, z = grid_xz(ui, ti)
            frow.append(tmp.verts.new((x, shield_face_y(x, z, side=-1), z)))
            brow.append(tmp.verts.new((x, shield_face_y(x, z, side=+1), z)))
        front_grid.append(frow)
        back_grid.append(brow)

    cols = 2 * nu + 1
    for ti in range(nt):
        for ci in range(cols - 1):
            # Front faces
            v00, v10 = front_grid[ti][ci], front_grid[ti][ci + 1]
            v11, v01 = front_grid[ti + 1][ci + 1], front_grid[ti + 1][ci]
            if (v00.co - v10.co).length > 1e-4:
                tmp.faces.new([v00, v10, v11, v01])
            else:
                tmp.faces.new([v00, v11, v01])
            # Back faces (reversed winding)
            b00, b10 = back_grid[ti][ci], back_grid[ti][ci + 1]
            b11, b01 = back_grid[ti + 1][ci + 1], back_grid[ti + 1][ci]
            if (b00.co - b10.co).length > 1e-4:
                tmp.faces.new([b00, b01, b11, b10])
            else:
                tmp.faces.new([b00, b01, b11])

    # Stitch perimeter edges between front and back
    for ci in range(cols - 1):
        tmp.faces.new([front_grid[nt][ci], front_grid[nt][ci + 1], back_grid[nt][ci + 1], back_grid[nt][ci]])
    for ti in range(nt):
        tmp.faces.new([front_grid[ti][0], back_grid[ti][0], back_grid[ti + 1][0], front_grid[ti + 1][0]])
        tmp.faces.new([front_grid[ti][-1], front_grid[ti + 1][-1], back_grid[ti + 1][-1], back_grid[ti][-1]])

    bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=0.05)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_emblem(bm, mat_idx):
    """Raised bevelled silver '!' emblem on the right half of the shield front face."""
    x_bar = 7.6
    y_bar = shield_face_y(x_bar, 2.4, side=-1)
    slope = (shield_face_y(x_bar + 1.0, 2.4, -1) - shield_face_y(x_bar - 1.0, 2.4, -1)) / 2.0
    rot_z = Matrix.Rotation(math.atan(slope), 3, 'Z')

    # Bar
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector((4.0, 3.2, 13.8)), verts=tmp.verts)
    bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=0.95, segments=3, profile=0.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=rot_z)
    bmesh.ops.translate(tmp, vec=Vector((x_bar, y_bar - 0.5, 2.4)), verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = mat_idx
    merge(bm, tmp)

    # Dot below the bar: rounded bevelled button at (x=+7.6, z=-9.4)
    y_dot = shield_face_y(x_bar, -9.4, side=-1)
    tmp2 = bmesh.new()
    bmesh.ops.create_uvsphere(tmp2, u_segments=16, v_segments=10, radius=1.0)
    bmesh.ops.scale(tmp2, vec=Vector((2.45, 1.85, 2.45)), verts=tmp2.verts)
    bmesh.ops.rotate(tmp2, verts=tmp2.verts, cent=(0, 0, 0), matrix=rot_z)
    bmesh.ops.translate(tmp2, vec=Vector((x_bar, y_dot - 0.75, -9.4)), verts=tmp2.verts)
    for f in tmp2.faces:
        f.material_index = mat_idx
    merge(bm, tmp2)


def smooth_open(pts, iters=2):
    """Smooth an open 3D polyline while keeping its endpoints."""
    cur = list(pts)
    for _ in range(iters):
        nxt = [cur[0]]
        for i in range(len(cur) - 1):
            a, b = cur[i], cur[i + 1]
            nxt.append(a * 0.75 + b * 0.25)
            nxt.append(a * 0.25 + b * 0.75)
        nxt.append(cur[-1])
        cur = nxt
    return cur


def add_feather_lobe(bm, pts3d, radii_w, radii_t, mat_idx, mirror_x=1.0, n_rad=10, samples=10):
    """Loft a smooth plump 3D teardrop feather lobe along a smooth 3D spine curve."""
    raw = [Vector((p[0] * mirror_x, p[1], p[2])) for p in pts3d]
    sm = smooth_open(raw, iters=2)
    rw = list(radii_w)
    rt = list(radii_t)

    def interp(arr, u):
        f = u * (len(arr) - 1)
        i = min(len(arr) - 2, int(f))
        a = f - i
        return arr[i] * (1.0 - a) + arr[i + 1] * a

    spine = []
    w_list = []
    t_list = []
    for s in range(samples + 1):
        u = s / samples
        spine.append(interp(sm, u))
        cap = 1.0
        if u < 0.08:
            cap = math.sin((u / 0.08) * math.pi * 0.5)
        elif u > 0.74:
            cap = math.cos(((u - 0.74) / 0.26) * math.pi * 0.5)
        cap = max(0.20, cap)
        w_list.append(interp(rw, u) * cap)
        t_list.append(interp(rt, u) * cap)

    tmp = bmesh.new()
    rings = []
    for k in range(len(spine)):
        p = spine[k]
        if k == 0:
            tang = (spine[1] - spine[0]).normalized()
        elif k == len(spine) - 1:
            tang = (spine[-1] - spine[-2]).normalized()
        else:
            tang = (spine[k + 1] - spine[k - 1]).normalized()
        fwd = Vector((0.0, 1.0, 0.0))
        side = tang.cross(fwd)
        if side.length < 1e-4:
            side = Vector((1.0, 0.0, 0.0))
        side.normalize()
        depth_ax = side.cross(tang).normalized()
        ring = []
        for j in range(n_rad):
            a = 2.0 * math.pi * j / n_rad
            co = p + side * (math.cos(a) * w_list[k]) + depth_ax * (math.sin(a) * t_list[k])
            ring.append(tmp.verts.new(co))
        rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for j in range(n_rad):
            jn = (j + 1) % n_rad
            tmp.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
    c0 = tmp.verts.new(spine[0] - (spine[1] - spine[0]).normalized() * (w_list[0] * 0.55))
    c1 = tmp.verts.new(spine[-1] + (spine[-1] - spine[-2]).normalized() * (w_list[-1] * 0.85))
    for j in range(n_rad):
        jn = (j + 1) % n_rad
        tmp.faces.new([rings[0][jn], rings[0][j], c0])
        tmp.faces.new([rings[-1][j], rings[-1][jn], c1])

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_wing(bm, mat_idx, mirror_x=1.0):
    """Sculpted plump layered 3D ivory wing (matching powerup-shield.webp and s_powerup_shield)."""
    # 1. Sweeping upper shoulder arch & outermost primary feather (smooth plump curve, no gap)
    add_feather_lobe(
        bm,
        pts3d=[
            (16.0, 1.5, 5.2),
            (23.5, 2.2, 7.6),
            (31.5, 3.0, 11.4),
            (37.5, 4.0, 10.6),
            (40.6, 5.0, 3.8),
            (40.2, 5.8, -4.5),
            (37.6, 6.4, -12.0),
        ],
        radii_w=[3.4, 3.8, 4.2, 4.3, 3.8, 3.1, 2.3],
        radii_t=[2.6, 3.0, 3.2, 3.2, 2.8, 2.4, 1.8],
        mat_idx=mat_idx,
        mirror_x=mirror_x,
        n_rad=10,
        samples=14,
    )

    # 2. Primary feathers fanning downward (longest tip reaches z = -19.5)
    primaries = [
        (
            [(34.2, 3.6, 8.2), (36.6, 4.6, -1.5), (35.8, 5.5, -11.0), (34.0, 6.1, -18.5)],
            [3.5, 3.8, 3.5, 2.6],
            [2.6, 2.8, 2.5, 1.9],
        ),
        (
            [(29.5, 3.0, 7.2), (31.4, 4.0, -2.0), (30.5, 4.9, -10.2), (28.9, 5.4, -16.0)],
            [3.4, 3.6, 3.3, 2.5],
            [2.5, 2.7, 2.4, 1.8],
        ),
        (
            [(24.8, 2.5, 6.2), (26.2, 3.3, -2.0), (25.2, 4.1, -9.0), (23.7, 4.5, -13.2)],
            [3.3, 3.4, 3.1, 2.4],
            [2.4, 2.5, 2.3, 1.7],
        ),
        (
            [(20.2, 2.0, 5.0), (21.2, 2.7, -1.5), (20.3, 3.3, -6.8), (19.2, 3.7, -9.8)],
            [3.1, 3.2, 2.9, 2.2],
            [2.2, 2.4, 2.1, 1.6],
        ),
    ]
    for pts, rw, rt in primaries:
        add_feather_lobe(bm, pts, rw, rt, mat_idx=mat_idx, mirror_x=mirror_x, n_rad=10, samples=9)

    # 3. Plump secondary covert feathers layered snugly under the shoulder arch on front and back
    for y_off in (-1.7, 1.7):
        coverts = [
            (
                [(33.0, 2.9 + y_off, 8.2), (34.2, 3.5 + y_off, 2.2), (33.5, 3.9 + y_off, -2.4)],
                [3.0, 3.2, 2.5],
                [2.0, 2.1, 1.6],
            ),
            (
                [(28.0, 2.4 + y_off, 7.0), (29.0, 2.9 + y_off, 1.5), (28.2, 3.3 + y_off, -2.8)],
                [2.9, 3.1, 2.4],
                [1.9, 2.1, 1.6],
            ),
            (
                [(23.4, 2.0 + y_off, 5.8), (24.2, 2.4 + y_off, 0.8), (23.3, 2.8 + y_off, -2.8)],
                [2.8, 3.0, 2.3],
                [1.8, 2.0, 1.5],
            ),
            (
                [(19.0, 1.7 + y_off, 4.8), (19.6, 2.1 + y_off, 0.4), (19.0, 2.4 + y_off, -2.2)],
                [2.6, 2.7, 2.1],
                [1.7, 1.8, 1.4],
            ),
        ]
        for pts, rw, rt in coverts:
            add_feather_lobe(bm, pts, rw, rt, mat_idx=mat_idx, mirror_x=mirror_x, n_rad=8, samples=7)


def build():
    reset()
    coll = collection('powerup-shield')
    mat_rim = material('steel', color='#adb4bc', rough=0.38, metal=0.45)
    mat_panel = material('steelPanel', color='#7d858e', rough=0.44, metal=0.55)
    mat_silver = material('powerupSilver', color='#e2e5e8', rough=0.26, metal=0.40, coat=0.35)
    mat_wing = material('powerupWing', color='#f0e8da', rough=0.48, metal=0.0)

    bm = bmesh.new()
    add_shield_rim(bm, 0)
    add_shield_face(bm, 1)
    add_emblem(bm, 2)
    add_wing(bm, 3, mirror_x=+1.0)
    add_wing(bm, 3, mirror_x=-1.0)

    o = obj_from_bm('powerup-shield', bm, [mat_rim, mat_panel, mat_silver, mat_wing], coll)
    return o


obj = build()
print('powerup-shield tris:', tri_count([obj]), 'dims:', tuple(round(x, 1) for x in obj.dimensions))
