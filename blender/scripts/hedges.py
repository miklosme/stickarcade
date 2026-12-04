# Build the hedges model: the long hedge band of bg_bigbushes, 1250 wide, as one object on a root.
#   exec(open('<repo>/blender/scripts/hedges.py').read())
# then  MODEL = 'hedges'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Stylized cartoon hedge in the same visual language as bushes.py, softened for distance:
# - Smoothly pillowed core plus a rhythmic chain of rounded leaf-lobe scallop spheres along the
#   smoothed silhouette of bg_bigbushes (no lumpy clay front or spiky noise).
# - Clean two-tone cel-stepped vertex colours (pale sage-lime upper ~55%, muted sage-teal lower
#   ~45%, subtle pale top rim), tuned to read as the concept's hazy greens through the stage fog.
# - A thinner, softer sage-green inverted-hull outline shell tracing the scalloped silhouette.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(23)
coll = collection('body')


def ink_material(name, hex_color):
    """Single-sided unlit-style material for an inverted-hull cartoon outline."""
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


foliage = material('foliage', vcol=True, rough=0.9)
outline = ink_material('outline', '#54704b')
root = empty('hedges', coll=coll, size=40)

# Un-hazed palette calibrated for Three.js 2.4x sun + distance haze (#dbeae9) to match the concept:
# upper band ~#a6bb7f, lower band ~#74947c, soft rim slightly brighter
RIM = np.array(srgb('#86a05c')[:3], np.float32)
TOP = np.array(srgb('#6a8648')[:3], np.float32)
MID = np.array(srgb('#617e47')[:3], np.float32)
SHADOW = np.array(srgb('#3b5f4c')[:3], np.float32)
FOOT = np.array(srgb('#325242')[:3], np.float32)


def smooth_1d(arr, radius=4):
    k = 2 * radius + 1
    pad = np.pad(arr, radius, mode='edge')
    cs = np.cumsum(np.insert(pad, 0, 0.0))
    return (cs[k:] - cs[:-k]) / k


def top_profile(mask):
    w = mask.shape[1]
    h = np.zeros(w, np.float32)
    sub = mask[:GROUND_PY + 1, :]
    for i in range(w):
        ys = np.nonzero(sub[:, i])[0]
        if len(ys):
            h[i] = float(GROUND_PY - ys.min())
    return h


rgb = load_layer('bg_bigbushes')
full = plant_mask(rgb)
full[GROUND_PY + 1:] = False
dark = full & (rgb[..., 1] < 110)
dark[GROUND_PY + 1:] = False

w = full.shape[1]
h_raw = top_profile(full)
h_sm = smooth_1d(h_raw, radius=3)
d_raw = top_profile(dark)
d_sm = smooth_1d(d_raw, radius=6)
hmax = float(h_sm.max())

pad_top = 18
pad_bot = 36
H_m = int(math.ceil(hmax)) + pad_top + pad_bot + 4
g_row = H_m - pad_bot

mask = np.zeros((H_m, w), bool)
for i in range(w):
    hi = int(round(h_sm[i]))
    if hi > 0:
        mask[max(0, g_row - hi):, i] = True

dist, _ = distance_to_outline(mask, pad_below=0, pad_sides=True)

# 1. Core pillow spheres (smooth interior volume, flattened in depth so shading stays cel-clean)
core_raw = pack(mask, dist, rmin=7.0, rmax=max(18.0, hmax * 0.65), cover=0.99,
                rows=(0, g_row), seed=3, shrink=0.96)
balls = []
for (px, py, r, d) in core_raw:
    x = float(px) + 0.5
    z = float(g_row - py)
    balls.append((x, 0.0, z, r, 0.45))

# 2. Scallop leaf-lobe spheres along the smoothed upper silhouette contour
pts = [(float(i), float(h_sm[i])) for i in range(w) if h_sm[i] >= 2.0]
arc = [0.0]
for k in range(1, len(pts)):
    arc.append(arc[-1] + math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
total_arc = arc[-1]
s = 4.0
idx = 0
while s < total_arc - 3.0:
    while idx + 1 < len(arc) and arc[idx + 1] < s:
        idx += 1
    t = (s - arc[idx]) / max(1e-5, arc[idx + 1] - arc[idx])
    px_l = pts[idx][0] + t * (pts[idx + 1][0] - pts[idx][0])
    pz_l = pts[idx][1] + t * (pts[idx + 1][1] - pts[idx][1])
    i_a = max(0, idx - 4)
    i_b = min(len(pts) - 1, idx + 4)
    tx = pts[i_b][0] - pts[i_a][0]
    tz = pts[i_b][1] - pts[i_a][1]
    tl = math.hypot(tx, tz) or 1.0
    nx_out, nz_out = -tz / tl, tx / tl
    r_sc = rng.uniform(6.8, 10.6) * (0.82 + 0.25 * min(1.0, pz_l / 60.0))
    cx_s = px_l - nx_out * (r_sc * 0.72)
    cz_s = pz_l - nz_out * (r_sc * 0.72)
    cy_s = rng.uniform(-1.5, 1.5)
    balls.append((cx_s, cy_s, cz_s, r_sc, 0.50))
    s += r_sc * rng.uniform(1.15, 1.35)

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

me = bpy.data.meshes.new('hedge')
bm.to_mesh(me)
bm.free()
o = bpy.data.objects.new('hedge', me)
coll.objects.link(o)

rm = o.modifiers.new('remesh', 'REMESH')
rm.mode = 'VOXEL'
rm.voxel_size = 1.15
rm.adaptivity = 0
sm = o.modifiers.new('smooth', 'LAPLACIANSMOOTH')
sm.iterations = 8
sm.lambda_factor = 0.55
sm.use_volume_preserve = True
sm.use_normalized = True
apply_modifiers(o)
clip_below(o, 0.0)

target_tris = 11000
have = sum(len(p.vertices) - 2 for p in o.data.polygons)
if have > target_tris:
    dc = o.modifiers.new('decimate', 'DECIMATE')
    dc.ratio = target_tris / have
    apply_modifiers(o)
o.data.validate()
for p in o.data.polygons:
    p.use_smooth = True
    p.material_index = 0

# 4. Clean two-tone cel-stepped vertex colours: upper light band ~55%, lower shadow band ~45%
me_b = o.data
nv = len(me_b.vertices)
co = np.empty(nv * 3, np.float32)
me_b.vertices.foreach_get('co', co)
co = co.reshape(nv, 3)
nrm = np.empty(nv * 3, np.float32)
me_b.vertices.foreach_get('normal', nrm)
nrm = nrm.reshape(nv, 3)

vx = co[:, 0]
vz = co[:, 2]
xi = np.clip(np.round(vx).astype(np.int32), 0, w - 1)
top_z = h_sm[xi]
dark_z = d_sm[xi]

wave = np.sin(vx * 0.10 + 0.4) * 2.8 + np.cos(vx * 0.23) * 1.6
sh_line = np.clip(dark_z * 0.86, 8.0, top_z * 0.58) + wave
t_sh = 1.0 / (1.0 + np.exp((vz - sh_line) / 1.8))

t_top = np.clip((vz - sh_line) / np.maximum(14.0, top_z - sh_line), 0.0, 1.0)
lit_col = MID[None] * (1.0 - t_top[:, None]) + TOP[None] * t_top[:, None]
col = lit_col * (1.0 - t_sh[:, None]) + SHADOW[None] * t_sh[:, None]

t_foot = np.clip(1.0 - vz / 6.0, 0.0, 1.0) ** 1.5 * 0.35
col = col * (1.0 - t_foot[:, None]) + FOOT[None] * t_foot[:, None]

# Subtle thin pale highlight rim along upper silhouette
d_top = np.maximum(0.0, top_z - vz)
sun_dot = nrm[:, 0] * 0.35 + nrm[:, 2] * 0.94
grazing = np.clip(1.0 - np.abs(nrm[:, 1]) / 0.60, 0.0, 1.0)
rim_geo = np.clip((sun_dot - 0.35) / 0.40, 0.0, 1.0) * grazing
rim_top = np.clip(1.0 - d_top / 2.8, 0.0, 1.0) * np.clip((sun_dot + 0.05) / 0.45, 0.0, 1.0)
t_rim = np.maximum(rim_geo * 0.55, rim_top * 0.65) * (1.0 - t_sh * 0.9)
t_rim = np.clip((t_rim - 0.30) / 0.40, 0.0, 1.0) * 0.50
col = col * (1.0 - t_rim[:, None]) + RIM[None] * t_rim[:, None]

write_vcol(o, np.clip(col, 0.0, 1.0))

# 5. Softer, thinner inverted-hull outline shell, pushed slightly back (+1.8 in Y)
hull_thick = 1.25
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

o.name = 'hedge'
o.data.name = 'hedge'
o.parent = root
bb = [v.co for v in o.data.vertices]
print('hedge', len(balls), 'balls', 'tris', tri_count([o]),
      'x', round(min(v.x for v in bb)), round(max(v.x for v in bb)),
      'y', round(min(v.y for v in bb)), round(max(v.y for v in bb)), 'z', round(max(v.z for v in bb)))
