# Build the bushes model: the five near bushes of bg_smallbushes, one object each, on one root.
#   exec(open('<repo>/blender/scripts/bushes.py').read())
# then  MODEL = 'bushes'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Stylized cartoon bushes matching concept-art/renders/04-scenes/scene-environment.png:
# - Multi-mound bushes are split at major valleys into overlapping rounded sub-clumps at slight
#   depth offsets so each clump gets its own crisp silhouette separation.
# - Each sub-clump is built from a smoothly pillowed core plus a chain of rounded leaf-lobe
#   scallop spheres along its smoothed silhouette (no spiky noise or bumpy clay front).
# - Cel-stepped vertex colours give a bright lime body, a clean wavy olive shadow band along the
#   lower third, and a crisp sunny yellow-green rim just inside the upper silhouette.
# - An inverted-hull outline shell (flipped normals, shifted slightly back in +Y to prevent any
#   front-crease poke-through, single-sided unlit olive-green ink material) traces a constant-width
#   cartoon edge around every scallop and clump notch.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(31)
coll = collection('body')


def ink_material(name, hex_color):
    """Single-sided unlit-style material for an inverted-hull cartoon outline.
    Base Color is black (no sun specular/diffuse variance) and Emission holds the exact ink colour;
    Three.js still applies scene.fog after emissive, so distance haze works naturally."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (0.0, 0.0, 0.0, 1.0)
    p.inputs['Roughness'].default_value = 1.0
    p.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in p.inputs:
        p.inputs['Specular IOR Level'].default_value = 0.0
    p.inputs['Emission Color'].default_value = srgb(hex_color)
    p.inputs['Emission Strength'].default_value = 1.0
    m.use_backface_culling = True
    return m


foliage = material('foliage', vcol=True, rough=0.88, tex='bushes/foliage-paint.jpg')
outline = ink_material('outline', '#5f650d')
root = empty('bushes', coll=coll, size=40)

# Concept palette (scene-environment.png): calibrated for Three.js 2.4x sun + hemi + neutral tonemap
RIM = np.array(srgb('#b0b62c')[:3], np.float32)
TOP = np.array(srgb('#7a8614')[:3], np.float32)
MID = np.array(srgb('#6c7a14')[:3], np.float32)
SHADOW = np.array(srgb('#485610')[:3], np.float32)
FOOT = np.array(srgb('#3b470e')[:3], np.float32)


def smooth_1d(arr, radius=4):
    k = 2 * radius + 1
    pad = np.pad(arr, radius, mode='edge')
    cs = np.cumsum(np.insert(pad, 0, 0.0))
    return (cs[k:] - cs[:-k]) / k


def top_profile(mask, x0, x1):
    w = x1 - x0 + 1
    h = np.zeros(w, np.float32)
    sub = mask[:GROUND_PY + 1, x0:x1 + 1]
    for i in range(w):
        ys = np.nonzero(sub[:, i])[0]
        if len(ys):
            h[i] = float(GROUND_PY - ys.min())
    return h


def find_valleys(h, min_prom=10.0, min_sep=65):
    """Find major interior valleys that split a wide bush into distinct overlapping clumps."""
    n = len(h)
    if n < min_sep * 2:
        return []
    hs = smooth_1d(smooth_1d(h, 6), 6)
    valleys = []
    for i in range(min_sep, n - min_sep):
        if hs[i] <= hs[i - 1] and hs[i] <= hs[i + 1]:
            lmax = float(hs[max(0, i - 110):i].max())
            rmax = float(hs[i + 1:min(n, i + 110)].max())
            prom = min(lmax, rmax) - float(hs[i])
            if prom >= min_prom and float(hs[i]) < 0.72 * min(lmax, rmax):
                if not valleys or i - valleys[-1] >= min_sep:
                    valleys.append(i)
                elif hs[i] < hs[valleys[-1]]:
                    valleys[-1] = i
    return valleys


def clump_height(h_smooth, i0, i1, left_cut, right_cut):
    c = h_smooth[i0:i1 + 1].copy()
    w = len(c)
    taper = min(22, w // 3)
    if left_cut and taper > 2:
        t = np.linspace(0.0, 1.0, taper, dtype=np.float32)
        c[:taper] *= np.sin(t * math.pi * 0.5) ** 0.75
    if right_cut and taper > 2:
        t = np.linspace(1.0, 0.0, taper, dtype=np.float32)
        c[-taper:] *= np.sin(t * math.pi * 0.5) ** 0.75
    return c


def build_clump_mesh(name, x_start, h_prof, dark_prof, cx, y_off, rng, voxel=0.82, target_tris=2000,
                     hull_thick=2.0):
    w = len(h_prof)
    hmax = float(h_prof.max())
    if hmax < 6.0:
        return None

    pad_x = 18
    pad_top = 18
    pad_bot = 28
    H_m = int(math.ceil(hmax)) + pad_top + pad_bot + 4
    W_m = w + 2 * pad_x
    g_row = H_m - pad_bot

    mask = np.zeros((H_m, W_m), bool)
    for i in range(w):
        hi = int(round(h_prof[i]))
        if hi > 0:
            mask[max(0, g_row - hi):, pad_x + i] = True

    dist, _ = distance_to_outline(mask, pad_below=0)

    # 1. Core pillow spheres: generous overlap and smooth interior so front has no vertical creases
    core_raw = pack(mask, dist, rmin=5.5, rmax=max(14.0, hmax * 0.65), cover=0.99,
                    rows=(0, g_row), seed=rng.randint(1, 99999), shrink=0.96)
    balls = []
    for (px, py, r, d) in core_raw:
        x = (x_start + (px - pad_x) + 0.5) - cx
        z = float(g_row - py)
        balls.append((x, y_off, z, r, 0.44))

    # 2. Scallop leaf-lobe spheres along the smoothed upper silhouette contour
    pts = [(float(i), float(h_prof[i])) for i in range(w) if h_prof[i] >= 2.0]
    if len(pts) >= 2:
        arc = [0.0]
        for k in range(1, len(pts)):
            arc.append(arc[-1] + math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
        total_arc = arc[-1]
        s = 3.0
        idx = 0
        while s < total_arc - 2.0:
            while idx + 1 < len(arc) and arc[idx + 1] < s:
                idx += 1
            t = (s - arc[idx]) / max(1e-5, arc[idx + 1] - arc[idx])
            px_l = pts[idx][0] + t * (pts[idx + 1][0] - pts[idx][0])
            pz_l = pts[idx][1] + t * (pts[idx + 1][1] - pts[idx][1])
            i_a = max(0, idx - 3)
            i_b = min(len(pts) - 1, idx + 3)
            tx = pts[i_b][0] - pts[i_a][0]
            tz = pts[i_b][1] - pts[i_a][1]
            tl = math.hypot(tx, tz) or 1.0
            nx_out, nz_out = -tz / tl, tx / tl
            r_sc = rng.uniform(5.8, 9.2) * (0.78 + 0.28 * min(1.0, pz_l / 40.0))
            cx_s = x_start + px_l - nx_out * (r_sc * 0.72) - cx
            cz_s = pz_l - nz_out * (r_sc * 0.72)
            cy_s = y_off + rng.uniform(-1.2, 1.2)
            balls.append((cx_s, cy_s, cz_s, r_sc, 0.48))
            s += r_sc * rng.uniform(1.12, 1.30)

    # 3. Build union mesh, voxel-remesh, smooth, clip at z=0, decimate
    bm = bmesh.new()
    for (x, y, z, r, dy_scale) in balls:
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=3, radius=r)
        bmesh.ops.scale(t, vec=(1.0, dy_scale, 1.0), verts=t.verts)
        bmesh.ops.translate(t, vec=(x, y, z), verts=t.verts)
        me_t = bpy.data.meshes.new('_t')
        t.to_mesh(me_t)
        t.free()
        bm.from_mesh(me_t)
        bpy.data.meshes.remove(me_t)

    me = bpy.data.meshes.new(name + '_body')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name + '_body', me)
    coll.objects.link(o)

    rm = o.modifiers.new('remesh', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = voxel
    rm.adaptivity = 0
    sm = o.modifiers.new('smooth', 'LAPLACIANSMOOTH')
    sm.iterations = 6
    sm.lambda_factor = 0.52
    sm.use_volume_preserve = True
    sm.use_normalized = True
    apply_modifiers(o)
    clip_below(o, 0.0)

    have = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if target_tris and have > target_tris:
        dc = o.modifiers.new('decimate', 'DECIMATE')
        dc.ratio = target_tris / have
        apply_modifiers(o)
    o.data.validate()
    for p in o.data.polygons:
        p.use_smooth = True
        p.material_index = 0

    # 4. Cel-stepped vertex colours: bright lime fills ~70%, clean olive shadow along lower ~28%, crisp thin rim
    me_b = o.data
    nv = len(me_b.vertices)
    co = np.empty(nv * 3, np.float32)
    me_b.vertices.foreach_get('co', co)
    co = co.reshape(nv, 3)
    nrm = np.empty(nv * 3, np.float32)
    me_b.vertices.foreach_get('normal', nrm)
    nrm = nrm.reshape(nv, 3)

    vx = co[:, 0] + cx - x_start
    vz = co[:, 2]
    xi = np.clip(np.round(vx).astype(np.int32), 0, w - 1)
    top_z = h_prof[xi]
    dark_z = dark_prof[xi]

    wave = np.sin(vx * 0.14 + 0.7) * 2.0 + np.cos(vx * 0.31) * 1.2
    sh_line = np.clip(np.minimum(dark_z * 0.65, top_z * 0.38), 5.0, top_z * 0.42) + wave
    t_sh = 1.0 / (1.0 + np.exp((vz - sh_line) / 1.5))

    t_top = np.clip((vz - sh_line) / np.maximum(12.0, top_z - sh_line), 0.0, 1.0)
    t_top = np.clip((t_top - 0.30) / 0.45, 0.0, 1.0)
    lit_col = MID[None] * (1.0 - t_top[:, None]) + TOP[None] * t_top[:, None]

    col = lit_col * (1.0 - t_sh[:, None]) + SHADOW[None] * t_sh[:, None]

    t_foot = np.clip(1.0 - vz / 4.5, 0.0, 1.0) ** 1.6 * 0.45
    col = col * (1.0 - t_foot[:, None]) + FOOT[None] * t_foot[:, None]

    # Crisp, thin sunny yellow-green inner rim just inside the upper/right outline (~2 units wide)
    d_top = np.maximum(0.0, top_z - vz)
    sun_dot = nrm[:, 0] * 0.42 + nrm[:, 2] * 0.91
    grazing = np.clip(1.0 - np.abs(nrm[:, 1]) / 0.58, 0.0, 1.0)
    rim_geo = np.clip((sun_dot - 0.35) / 0.40, 0.0, 1.0) * grazing
    rim_top = np.clip(1.0 - d_top / 2.5, 0.0, 1.0) * np.clip((sun_dot + 0.05) / 0.45, 0.0, 1.0)
    t_rim = np.maximum(rim_geo * 0.80, rim_top * 0.85) * (1.0 - t_sh * 0.9)
    t_rim = np.clip((t_rim - 0.30) / 0.35, 0.0, 1.0) * 0.78
    col = col * (1.0 - t_rim[:, None]) + RIM[None] * t_rim[:, None]

    jitter = np.sin(vx * 0.19 + vz * 0.11) * 0.02 + np.cos(vx * 0.07 - vz * 0.23) * 0.015
    col = np.clip(col * (1.0 + jitter[:, None]), 0.0, 1.0)
    write_vcol(o, col)

    # 5. Inverted-hull outline shell, pushed slightly back (+1.8 in Y) so it never pokes through front creases
    bm_h = bmesh.new()
    bm_h.from_mesh(o.data)
    bm_h.verts.ensure_lookup_table()
    bm_h.faces.ensure_lookup_table()
    bot_faces = [f for f in bm_h.faces if f.normal.z < -0.7 and all(v.co.z <= 0.25 for v in f.verts)]
    if bot_faces:
        bmesh.ops.delete(bm_h, geom=bot_faces, context='FACES')
    for v in bm_h.verts:
        n = v.normal
        v.co.x += n.x * hull_thick
        v.co.z = max(0.0, v.co.z + n.z * hull_thick)
        v.co.y += n.y * (hull_thick * 0.45) + 1.8
    bmesh.ops.reverse_faces(bm_h, faces=bm_h.faces)
    for f in bm_h.faces:
        f.smooth = True
        f.material_index = 1

    me_h = bpy.data.meshes.new('_hull')
    bm_h.to_mesh(me_h)
    bm_h.free()
    ca_h = me_h.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    ca_h.data.foreach_set('color', np.ones(len(me_h.loops) * 4, np.float32))
    o_h = bpy.data.objects.new('_hull_obj', me_h)
    coll.objects.link(o_h)

    o.data.materials.append(foliage)
    o.data.materials.append(outline)
    o_h.data.materials.append(foliage)
    o_h.data.materials.append(outline)

    select_only([o, o_h])
    with _ctx():
        bpy.ops.object.join()
    return o


rgb = load_layer('bg_smallbushes')
mask = plant_mask(rgb)
mask[GROUND_PY + 1:] = False
objs = []

for i, (x0, x1) in enumerate(components(mask)):
    full = mask.copy()
    full[:, :x0] = False
    full[:, x1 + 1:] = False
    dark = full & (rgb[..., 1] < 135)
    xs = np.nonzero(full[GROUND_PY])[0]
    cx = (xs.min() + xs.max() + 1) / 2

    h_raw = top_profile(full, x0, x1)
    h_sm = smooth_1d(h_raw, radius=3)
    d_raw = top_profile(dark, x0, x1)
    d_sm = smooth_1d(d_raw, radius=5)

    valleys = find_valleys(h_sm, min_prom=10.0, min_sep=65)
    cuts = [0] + valleys + [len(h_sm) - 1]
    clump_objs = []
    n_clumps = len(cuts) - 1
    total_body_tris = int(6.6 * (x1 - x0))

    for ci in range(n_clumps):
        i0 = max(0, cuts[ci] - (10 if ci > 0 else 0))
        i1 = min(len(h_sm) - 1, cuts[ci + 1] + (10 if ci < n_clumps - 1 else 0))
        c_h = clump_height(h_sm, i0, i1, left_cut=(ci > 0), right_cut=(ci < n_clumps - 1))
        c_d = d_sm[i0:i1 + 1]
        y_off = -6.0 if (ci % 2 == 1) else 0.0
        share = max(650, int(total_body_tris * (i1 - i0) / max(1, x1 - x0)))
        co_obj = build_clump_mesh(f'bush{i + 1}_c{ci}', x0 + i0, c_h, c_d, cx, y_off, rng,
                                  voxel=0.82, target_tris=share, hull_thick=2.0)
        if co_obj is not None:
            clump_objs.append(co_obj)

    if len(clump_objs) > 1:
        select_only(clump_objs)
        with _ctx():
            bpy.ops.object.join()
    o = clump_objs[0]
    o.name = f'bush{i + 1}'
    o.data.name = f'bush{i + 1}'
    uv_planar(o, size=180.0, offset=(i * 53.0, 0.0))
    o.parent = root
    o.location = (cx, 0, 0)
    objs.append(o)
    vs = [v.co for v in o.data.vertices]
    print(o.name, 'clumps', n_clumps, 'x', cx, 'w', x1 - x0 + 1, 'h', round(max(v.z for v in vs), 1),
          'depth', round(min(v.y for v in vs)), round(max(v.y for v in vs)), 'tris', tri_count([o]))

print('total tris', tri_count(objs))
