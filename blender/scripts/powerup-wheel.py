# Power-up Wheel (s_powerup_wheel): thick cool-steel circular saw blade with 24 3D bevelled
# teeth, a bevelled rim ring, a raised dark-collared steel hub, and a warm wooden bar through
# the centre at 61 deg (MODELS.md).
# Units: 1 = 1 game pixel. Blender +X right, +Z up, -Y toward the game camera.
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())


def add_cylinder_y(bm, radius, half_y, segs, mat_idx, bevel=0.0, bev_segs=2):
    """Cylinder aligned along Y (face toward -Y camera), centred at origin."""
    tmp = bmesh.new()
    bmesh.ops.create_cone(
        tmp,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=half_y * 2.0,
    )
    # Default cone is along Z -> rotate 90 deg around X to align along Y
    bmesh.ops.rotate(tmp, verts=tmp.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, 'X'))
    if bevel > 0:
        # Bevel the two circular rim edge loops (edges where vertices are at |y| ~ half_y)
        rim_edges = [
            e for e in tmp.edges
            if abs(e.verts[0].co.y) > half_y * 0.9 and abs(e.verts[1].co.y) > half_y * 0.9
        ]
        bmesh.ops.bevel(tmp, geom=rim_edges, offset=bevel, segments=bev_segs,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_torus_y(bm, r_major, r_minor_r, r_minor_y, segs_ring, segs_prof, mat_idx):
    """Bevelled ring in the XZ plane (around Y axis) with elliptical cross-section."""
    tmp = bmesh.new()
    rings = []
    for i in range(segs_ring):
        a = 2.0 * math.pi * i / segs_ring
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(segs_prof):
            b = 2.0 * math.pi * j / segs_prof
            r = r_major + math.cos(b) * r_minor_r
            y = math.sin(b) * r_minor_y
            ring.append(tmp.verts.new((ca * r, y, sa * r)))
        rings.append(ring)
    for i in range(segs_ring):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs_ring]
        for j in range(segs_prof):
            jn = (j + 1) % segs_prof
            tmp.faces.new([r0[j], r1[j], r1[jn], r0[jn]])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    for f in tmp.faces:
        f.material_index = mat_idx
    return merge(bm, tmp)


def add_saw_teeth(bm, n_teeth, r_root, r_tip, half_thick, mat_idx):
    """Ring of chunky 3D faceted chisel saw teeth catching bright specular glints on each bevel."""
    step = 2.0 * math.pi / n_teeth
    # Slight directional rake matching powerup-wheel.webp
    rake = step * 0.24
    half_span = step * 0.46
    ridge_r = r_root + (r_tip - r_root) * 0.16

    verts_all = []
    for i in range(n_teeth):
        a_mid = i * step
        a0 = a_mid - half_span
        a1 = a_mid + half_span
        a_tip = a_mid + rake
        a_spine = a_mid + rake * 0.35

        def P(r, a, y):
            return Vector((math.cos(a) * r, y, math.sin(a) * r))

        # 3D bevelled chisel tooth:
        #   - base corners (front & back) at a0, a1 (r_root)
        #   - raised central ridge at root (front & back) at a_spine (ridge_r)
        #   - sharp bevelled tip at (r_tip, a_tip, y=+-0.55) so it's chunky, not paper-thin
        tmp = bmesh.new()
        bf0 = tmp.verts.new(P(r_root, a0, -half_thick * 0.55))
        bb0 = tmp.verts.new(P(r_root, a0, +half_thick * 0.55))
        bf1 = tmp.verts.new(P(r_root, a1, -half_thick * 0.55))
        bb1 = tmp.verts.new(P(r_root, a1, +half_thick * 0.55))

        rf = tmp.verts.new(P(ridge_r, a_spine, -half_thick))
        rb = tmp.verts.new(P(ridge_r, a_spine, +half_thick))

        # Narrow bevelled cutting edges along leading & trailing sides and tip
        tf = tmp.verts.new(P(r_tip, a_tip, -0.55))
        tb = tmp.verts.new(P(r_tip, a_tip, +0.55))
        # Mid-edge bevel shoulder points for crisp faceted catch-lights
        e0f = tmp.verts.new(P(r_root + (r_tip - r_root) * 0.52, a0 * 0.45 + a_tip * 0.55, -0.75))
        e0b = tmp.verts.new(P(r_root + (r_tip - r_root) * 0.52, a0 * 0.45 + a_tip * 0.55, +0.75))
        e1f = tmp.verts.new(P(r_root + (r_tip - r_root) * 0.52, a1 * 0.45 + a_tip * 0.55, -0.75))
        e1b = tmp.verts.new(P(r_root + (r_tip - r_root) * 0.52, a1 * 0.45 + a_tip * 0.55, +0.75))

        # Front facets (two crisp bevel planes meeting along the spine rf -> tf)
        tmp.faces.new([bf0, e0f, tf, rf])
        tmp.faces.new([rf, tf, e1f, bf1])
        # Back facets
        tmp.faces.new([bb0, rb, tb, e0b])
        tmp.faces.new([rb, bb1, e1b, tb])
        # Cutting edge side bevels
        tmp.faces.new([bf0, bb0, e0b, e0f])
        tmp.faces.new([e0f, e0b, tb, tf])
        tmp.faces.new([bf1, e1f, e1b, bb1])
        tmp.faces.new([e1f, tf, tb, e1b])
        # Root cap (inside the rim ring)
        tmp.faces.new([bf0, rf, bf1, bb1, rb, bb0])

        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        # Split edges on the tooth so its chisel bevel facets stay razor crisp!
        bmesh.ops.split_edges(tmp, edges=list(tmp.edges))
        for f in tmp.faces:
            f.material_index = mat_idx
        verts_all.extend(merge(bm, tmp))
    return verts_all


def add_wood_bar(bm, mat_idx):
    """Short chunky rounded wooden axle bar at 61 deg through the hub (matching Original sprite)."""
    angle = math.radians(61.0)
    # Length 60.4 px (radius 30.2), width 10.8 px, thickness 15.2 px (protrudes proud of disc!)
    rot = Matrix.Rotation(-angle, 3, 'Y')
    vs = bm_box(bm, (0.0, 0.0, 0.0), (60.4, 15.2, 10.8), bevel=2.3, segs=3, mat=mat_idx, rot=rot)
    return vs


def build():
    reset()
    coll = collection('powerup-wheel')
    # Shiny stylized brushed/hammered cool steel & warm painted wood
    metal_tex = 'shared/stylized-metal.jpg'
    metal_norm = 'shared/stylized-metal-normal.jpg'
    mat_steel = material('steel', color='#dce9f6', rough=0.19, metal=0.84,
                         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.30)
    mat_panel = material('steelPanel', color='#9eb2c8', rough=0.25, metal=0.85,
                         tex=metal_tex, normal_tex=metal_norm, normal_strength=0.40)
    mat_dark = material('steelDark', color='#4e5d70', rough=0.28, metal=0.80,
                        tex=metal_tex, normal_tex=metal_norm, normal_strength=0.30)
    mat_wood = material('powerupWood', color='#ffffff', rough=0.62, metal=0.0, vcol=True,
                        tex='shared/wood-grain.jpg')

    bm = bmesh.new()

    # 1. Main steel disc (radius 38.2, thickness 10.2)
    add_cylinder_y(bm, radius=38.2, half_y=5.1, segs=48, mat_idx=1, bevel=1.3, bev_segs=2)

    # 2. Raised bevelled outer rim ring separating disc from teeth (r=37.8, thickness 12.4)
    add_torus_y(bm, r_major=37.8, r_minor_r=1.9, r_minor_y=6.2, segs_ring=48, segs_prof=12, mat_idx=0)

    # 3. 24 chunky 3D faceted bevelled saw teeth (root 37.6 -> tip 49.2)
    add_saw_teeth(bm, n_teeth=24, r_root=37.6, r_tip=49.2, half_thick=3.9, mat_idx=0)

    # 4. Dark gunmetal recessed hub collar ring (r=15.8, thickness 15.6)
    add_cylinder_y(bm, radius=15.8, half_y=7.8, segs=36, mat_idx=2, bevel=1.3, bev_segs=2)

    # 5. Raised central steel hub cap (bright bevelled rim + satin steel face, thickness 19.2)
    add_cylinder_y(bm, radius=14.0, half_y=9.4, segs=36, mat_idx=1, bevel=1.9, bev_segs=3)
    # Front and back raised bright bevel rings around the hub cap edge
    for sign in (-1.0, 1.0):
        tmp = bmesh.new()
        rings = []
        for i in range(36):
            a = 2.0 * math.pi * i / 36
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(10):
                b = 2.0 * math.pi * j / 10
                r = 13.1 + math.cos(b) * 1.2
                y = sign * 8.4 + math.sin(b) * 1.2
                ring.append(tmp.verts.new((ca * r, y, sa * r)))
            rings.append(ring)
        for i in range(36):
            r0, r1 = rings[i], rings[(i + 1) % 36]
            for j in range(10):
                jn = (j + 1) % 10
                tmp.faces.new([r0[j], r1[j], r1[jn], r0[jn]])
        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        for f in tmp.faces:
            f.material_index = 0
        merge(bm, tmp)

    # 6. Warm wooden bar running through the hub at 61 deg
    wood_verts = set(add_wood_bar(bm, mat_idx=3))

    bm.verts.ensure_lookup_table()
    # Warm painted wood vertex colour (multiplied with shared/wood-grain.jpg); white elsewhere
    wood_col = srgb('#f29a48')[:3]
    white_col = (1.0, 1.0, 1.0)
    vcols = [wood_col if v in wood_verts else white_col for v in bm.verts]

    o = obj_from_bm('powerup-wheel', bm, [mat_steel, mat_panel, mat_dark, mat_wood], coll)
    paint_verts(o, vcols)

    # Project clean UVs:
    #   - Wooden bar (mat_idx == 3): along the 61-deg bar so wood grain runs neatly down its length.
    #   - Steel parts (mat_idx 0, 1, 2): box-projected brushed metal rotated 25 deg on the disc face
    #     so broad brushed/hammered strokes sweep across the blade and wrap cleanly over teeth & rims.
    angle = math.radians(61.0)
    u_ax = Vector((-math.sin(angle), 0.0, math.cos(angle)))  # across bar width
    v_ax = Vector((math.cos(angle), 0.0, math.sin(angle)))   # along bar length (grain runs along V)
    m_ang = math.radians(25.0)
    mc, ms = math.cos(m_ang), math.sin(m_ang)
    metal_size = 76.0
    me = o.data
    uv = _uv_layer(me).data
    for poly in me.polygons:
        if poly.material_index == 3:
            for li in poly.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                # Include Y in U so sides of the bar wrap cleanly without stretching
                u = (co.dot(u_ax) + co.y * 0.7) / 48.0 + 0.5
                v = co.dot(v_ax) / 72.0 + 0.5
                uv[li].uv = (u, v)
        else:
            n = poly.normal
            k = max(range(3), key=lambda i: abs(n[i]))
            for li in poly.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                if k == 1:
                    # Front/back faces (normal along Y): rotated XZ projection
                    u = (co.x * mc - co.z * ms) / metal_size + 0.5
                    v = (co.x * ms + co.z * mc) / metal_size + 0.5
                elif k == 0:
                    u = co.y / metal_size + 0.5
                    v = co.z / metal_size + 0.5
                else:
                    u = co.x / metal_size + 0.5
                    v = co.y / metal_size + 0.5
                uv[li].uv = (u, v)

    return o


obj = build()
print('powerup-wheel tris:', tri_count([obj]), 'dims:', tuple(round(x, 1) for x in obj.dimensions))
