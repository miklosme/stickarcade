# Build the trees model: the five trees of bg_trees, one object each, on one root.
#   exec(open('<repo>/blender/scripts/trees.py').read())
# then  MODEL = 'trees'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Each tree is measured from the layer: the crown is a union of spheres packed in the crown's
# outline (plants.py), the trunk a round tube through the trunk's rows, the branches tubes through
# the brown pixels left and right of the trunk top, and a knot hole where the layer draws one.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(7)
coll = collection('body')
foliage = material('foliage', vcol=True, rough=0.78)
bark = material('bark', vcol=True, rough=0.7)
root = empty('trees', coll=coll, size=40)

LEAF = srgb('#9c8230')      # muted ochre / olive-gold canopy
LEAF_TOP = srgb('#c2a23e')  # soft sunlit ochre on top
LEAF_LOW = srgb('#423911')  # dark olive-umber underneath
BARK = srgb('#96603f')      # weathered grey-brown trunk
BARK_FOOT = srgb('#6a4129') # darker grey-brown foot
BARK_BRANCH = srgb('#443227') # dark umber-brown branches under canopy
HOLE = srgb('#261d17')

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
            out.append((s, a)); s = b
    out.append((s, xs[-1]))
    return out


def build_tree(idx, x0, x1):
    cols = np.zeros(W, bool); cols[x0:x1 + 1] = True
    bk = bark_all & cols[None]
    lf = leaf_all & cols[None]
    hl = hole_all & cols[None]
    # the trunk, from the ground up, while the brown run around the centre keeps its width
    py = GROUND_PY
    r0 = [r for r in runs(bk[py]) if r[1] - r[0] > 6][0]
    cx = (r0[0] + r0[1] + 1) / 2
    rows, centre, width = [], cx, r0[1] - r0[0] + 1
    while py > 0:
        rr = [r for r in runs(bk[py] | hl[py]) if r[0] - 2 <= centre <= r[1] + 2]
        if not rr:
            break
        a, b = rr[0]
        w = b - a + 1
        if rows and w > width * 1.3 + 3:
            break
        rows.append((py, (a + b + 1) / 2, w))
        centre, width = (a + b + 1) / 2, 0.7 * width + 0.3 * w
        py -= 1
    top_py = rows[-1][0]
    whole = x1 >= W - 1  # the layer cuts this tree at its right edge: mirror its left half
    # the crown: spheres in the crown's outline
    lmask = lf.copy()
    lmask[top_py + 3:] = False
    if whole:
        # extend the canvas and fill the cut-off right half with the mirror of the left half
        c = int(round(cx))
        ext = np.zeros((H, W + 160), bool)
        ext[:, :W] = lmask
        ext[:, c:] = False
        for x in range(c, W + 160):
            m = 2 * c - x - 1
            if m >= 0:
                ext[:, x] = lmask[:, m]
        lmask = ext
    dist, _ = distance_to_outline(lmask)
    cap = float(dist.max()) * 0.36
    balls = pack(lmask, dist, rmin=4.0, rmax=cap, cover=0.998, seed=idx)
    cr_raw = layers(balls, rng, spread=0.42, jitter=0.12)
    # add smaller leafy tufts near the perimeter to break up the smooth silhouette
    ey, ex = np.nonzero((dist >= 3.0) & (dist <= 9.5))
    if len(ex):
        order = list(range(len(ex)))
        rng.shuffle(order)
        tufts = []
        min_sep2 = 9.5 ** 2
        for k in order:
            px, pyy = int(ex[k]), int(ey[k])
            if any((px - tx) ** 2 + (pyy - ty) ** 2 < min_sep2 for (tx, ty) in tufts):
                continue
            tufts.append((px, pyy))
            r = min(float(dist[pyy, px]) * rng.uniform(0.95, 1.15), 8.5)
            y_off = rng.uniform(-cap * 0.42, cap * 0.42)
            cr_raw.append((px, pyy, r, y_off))
            if len(tufts) >= 50:
                break
    cr = [(px + 0.5 - cx, y, GROUND_PY - pyy, r) for (px, pyy, r, y) in cr_raw]

    # build flattened, irregular leafy clumps instead of round spheres
    bm_c = bmesh.new()
    for (x, y, z, r) in cr:
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=2, radius=r)
        sx = rng.uniform(0.98, 1.12)
        sy = rng.uniform(0.54, 0.68)
        sz = rng.uniform(0.68, 0.84)
        bmesh.ops.scale(t, vec=(sx, sy, sz), verts=t.verts)
        rot = Matrix.Rotation(rng.uniform(-0.18, 0.18), 3, 'Y') @ Matrix.Rotation(rng.uniform(-0.15, 0.15), 3, 'X')
        bmesh.ops.rotate(t, cent=(0, 0, 0), matrix=rot, verts=t.verts)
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
    rm.voxel_size = 1.25
    rm.adaptivity = 0
    sm = crown.modifiers.new('smooth', 'LAPLACIANSMOOTH')
    sm.iterations = 3
    sm.lambda_factor = 0.55
    sm.use_volume_preserve = True
    sm.use_normalized = True
    # two-scale leafy displacement for broken edges and organic clump texture
    tex1 = bpy.data.textures.new(f'tree{idx}_n1', 'CLOUDS')
    tex1.noise_scale = 13.0
    tex1.noise_depth = 2
    d1 = crown.modifiers.new('noise1', 'DISPLACE')
    d1.texture = tex1
    d1.strength = 2.0
    d1.mid_level = 0.5
    d1.texture_coords = 'GLOBAL'
    tex2 = bpy.data.textures.new(f'tree{idx}_n2', 'CLOUDS')
    tex2.noise_scale = 5.5
    tex2.noise_depth = 2
    d2 = crown.modifiers.new('noise2', 'DISPLACE')
    d2.texture = tex2
    d2.strength = 1.9
    d2.mid_level = 0.5
    d2.texture_coords = 'GLOBAL'
    apply_modifiers(crown)
    bpy.data.textures.remove(tex1)
    bpy.data.textures.remove(tex2)
    target_tris = 6800 if dist.max() > 70 else 4200
    have = sum(len(p.vertices) - 2 for p in crown.data.polygons)
    if have > target_tris:
        dc = crown.modifiers.new('decimate', 'DECIMATE')
        dc.ratio = target_tris / have
        apply_modifiers(crown)
    crown.data.validate()
    for p in crown.data.polygons:
        p.use_smooth = True
    color_lobes(crown, cr, LEAF, rng, jitter=0.11, top=LEAF_TOP, top_from=0.45, low=LEAF_LOW, low_to=0.48, k=8.0)
    # darken downward-facing surfaces so clump undersides and canopy bottom have deeper shading
    me_cr = crown.data
    nv = len(me_cr.vertices)
    nrm = np.empty(nv * 3, np.float32)
    me_cr.vertices.foreach_get('normal', nrm)
    nz = nrm.reshape(nv, 3)[:, 2]
    ca = me_cr.color_attributes['Color']
    nl = len(me_cr.loops)
    vi = np.empty(nl, np.int32)
    me_cr.loops.foreach_get('vertex_index', vi)
    lc = np.empty(nl * 4, np.float32)
    ca.data.foreach_get('color', lc)
    lc = lc.reshape(nl, 4)
    under = np.clip((0.20 - nz[vi]) / 0.85, 0.0, 1.0) ** 1.3 * 0.68
    low_rgb = np.array(LEAF_LOW[:3], np.float32)[None]
    lc[:, :3] = lc[:, :3] * (1.0 - under[:, None]) + low_rgb * under[:, None]
    ca.data.foreach_set('color', np.clip(lc, 0.0, 1.0).ravel())
    for p in crown.data.polygons:
        p.material_index = 0
    crown_top_z = max(z + r for (_, _, z, r) in cr)
    crown_low_z = GROUND_PY - top_py
    crown_depth = max(abs(y) + r for (_, y, _, r) in cr)

    # the trunk
    bm = bmesh.new()
    rings = []
    samples = rows[::4] + [rows[-1]]
    for k, (py, c, w) in enumerate(samples):
        # average the width over a few rows: the layer's edge is a pixel wide
        near = [ww for (pp, cc, ww) in rows if abs(pp - py) <= 3]
        rx = (sum(near) / len(near)) / 2
        rings.append((Vector((c - cx, 0, GROUND_PY - py)), rx, rx * 0.92))
    rings[0] = (rings[0][0] - Vector((0, 0, 6)), rings[0][1], rings[0][2])  # into the ground
    last = rings[-1]
    for k in (1, 2, 3):  # on up, hidden in the crown
        rings.append((last[0] + Vector((0, 0, 9 * k)), last[1] * (1 - 0.15 * k), last[2] * (1 - 0.15 * k)))
    trunk_v = tube(bm, rings, segs=18)
    top_r = last[1]
    trunk_top = last[0]
    # the branches: one per side through the brown pixels beside the trunk top
    zone = bk.copy()
    zone[top_py + 4:] = False
    tl = rows[-1][1] - rows[-1][2] / 2
    tr = rows[-1][1] + rows[-1][2] / 2
    branch_v = []
    sides = [-1] if whole else [-1, 1]
    arms = []
    for side in sides:
        pts = []
        xs = range(int(tl) - 1, x0 - 1, -1) if side < 0 else range(int(tr) + 1, x1 + 1)
        for x in xs:
            ys = np.nonzero(zone[:, x])[0]
            ys = ys[ys > top_py - 60]
            if len(ys):
                pts.append((x + 0.5, ys.mean(), len(ys)))
        if len(pts) < 3:
            continue
        path = [(trunk_top + Vector((0, 0, -10)), top_r * 0.55)]
        n = len(pts)
        step = max(1, n // 7)
        chosen = pts[step - 1::step]
        if chosen[-1] != pts[-1]:
            chosen.append(pts[-1])
        for j, (x, y, c) in enumerate(chosen):
            t = (j + 1) / len(chosen)
            rad = max(1.4, min(top_r * 0.5, c / 2.2) * (1 - 0.55 * t))
            # curve outer branch tips slightly upward into the underside of the canopy
            lift = 8.0 * (t ** 2)
            path.append((Vector((x - cx, side * 0 + rng.uniform(-3, 3) * t, GROUND_PY - y + lift)), rad))
        arms.append(path)
    if whole:
        arms.append([(Vector((-p.x, p.y, p.z)), r) for (p, r) in arms[0]])
    # two more in depth and one up the middle, mostly hidden by the crown
    for dy, dx in ((-1, -0.25), (1, 0.3), (0.2, 0.05)):
        end = Vector((dx * top_r * 3, dy * crown_depth * 0.45, crown_low_z + 18))
        mid = trunk_top.lerp(end, 0.5) + Vector((0, 0, -4))
        arms.append([(trunk_top + Vector((0, 0, -10)), top_r * 0.5), (mid, top_r * 0.38), (end, 1.6)])
    for path in arms:
        # resample the path smoothly
        sm = []
        for j in range(len(path) - 1):
            (a, ra), (b, rb) = path[j], path[j + 1]
            for s in range(3):
                t = s / 3
                sm.append((a.lerp(b, t), ra + (rb - ra) * t))
        sm.append(path[-1])
        branch_v += tube(bm, [(p, r, r) for (p, r) in sm], segs=10)
    # the knot hole: a dark oval on the front of the trunk, with a lip of bark
    hole_v, lip_v = [], []
    hy, hx = np.nonzero(hl)
    if len(hx) > 20:
        hcx, hcz = hx.mean() + 0.5 - cx, GROUND_PY - hy.mean()
        hw, hh = (hx.max() - hx.min() + 1) / 2, (hy.max() - hy.min() + 1) / 2
        rx = next(r for (c, r, _) in rings if c.z >= hcz)
        t = bmesh.new()
        bmesh.ops.create_uvsphere(t, u_segments=16, v_segments=10, radius=1)
        bmesh.ops.scale(t, vec=(hw, 3, hh), verts=t.verts)
        bmesh.ops.translate(t, vec=(hcx, -rx * 0.96 * math.sqrt(max(0.2, 1 - (hcx / rx) ** 2)), hcz), verts=t.verts)
        hole_v = merge(bm, t)
        ring = []
        for k in range(24):
            a = 2 * math.pi * k / 24
            x, z = hcx + math.cos(a) * (hw + 1.6), hcz + math.sin(a) * (hh + 1.6)
            y = -math.sqrt(max(rx * rx - x * x, 1)) * 0.98
            ring.append(Vector((x, y, z)))
        t = bmesh.new()
        segs = 8
        loops = []
        for k, c in enumerate(ring):
            d = (ring[(k + 1) % 24] - ring[k - 1]).normalized()
            out = Vector((c.x - hcx, 0, c.z - hcz)).normalized()
            fw = Vector((0, -1, 0))
            loops.append([t.verts.new(c + (out * math.cos(2 * math.pi * s / segs) + fw * math.sin(2 * math.pi * s / segs)) * 1.8)
                          for s in range(segs)])
        for k in range(24):
            a, b = loops[k], loops[(k + 1) % 24]
            for s in range(segs):
                t.faces.new([a[s], a[(s + 1) % segs], b[(s + 1) % segs], b[s]])
        bmesh.ops.recalc_face_normals(t, faces=t.faces)
        lip_v = merge(bm, t)
    for f in bm.faces:
        f.material_index = 1
        f.smooth = True
    me = bpy.data.meshes.new('_bark')
    bm.verts.index_update()
    hole_set = set(v.index for v in hole_v)
    bm.to_mesh(me)
    bm.free()
    wood = bpy.data.objects.new(f'tree{idx}Bark', me)
    coll.objects.link(wood)
    co = np.array([v.co for v in me.vertices], np.float32)
    ang = np.arctan2(co[:, 1], co[:, 0])
    zz = co[:, 2] / max(1.0, crown_low_z)
    foot = np.clip(1 - zz / 0.45, 0, 1) ** 1.6
    upper = np.clip((zz - 0.72) / 0.35, 0, 1) ** 1.3
    stripe = 1 + 0.07 * np.sin(ang * 5 + co[:, 2] * 0.035) + 0.04 * np.sin(ang * 11 - co[:, 2] * 0.02)
    col = np.array(BARK[:3])[None] * stripe[:, None] * (1 - foot[:, None]) + np.array(BARK_FOOT[:3])[None] * foot[:, None]
    col = col * (1 - upper[:, None] * 0.75) + np.array(BARK_BRANCH[:3])[None] * (upper[:, None] * 0.75)
    for i in hole_set:
        col[i] = HOLE[:3]
    write_vcol(wood, np.clip(col, 0, 1))

    # one object per tree: crown and bark joined, origin at the trunk's foot
    bm = bmesh.new()
    bm.from_mesh(crown.data)
    bm.from_mesh(wood.data)
    me = bpy.data.meshes.new(f'tree{idx}')
    bm.to_mesh(me)
    bm.free()
    for o in (crown, wood):
        m = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(m)
    me.validate()
    me.color_attributes.active_color = me.color_attributes['Color']
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    tree = bpy.data.objects.new(f'tree{idx}', me)
    coll.objects.link(tree)
    me.materials.append(foliage)
    me.materials.append(bark)
    tree.parent = root
    tree.location = (cx, 0, 0)
    return tree, cx, crown_top_z


trees = []
for i, (a, b) in enumerate(components(mask)):
    o, cx, top = build_tree(i + 1, a, b)
    trees.append(o)
    print(o.name, 'x', round(cx, 1), 'height', round(top, 1), 'tris', tri_count([o]))
print('total tris', tri_count(trees))
