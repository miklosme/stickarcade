# Build the bushes model: the five near bushes of bg_smallbushes, one object each, on one root.
#   exec(open('<repo>/blender/scripts/bushes.py').read())
# then  MODEL = 'bushes'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Like the hedge (hedges.py), each bush is two rows of soft clumps: light behind, packed in the
# bush's outline, and darker in front, packed in the dark band the layer draws along its foot.
# The layer has no concept render; the colours are the bright yellow-green of the near bushes in
# concept-art/renders/04-scenes/scene-environment.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(31)
coll = collection('body')
foliage = material('foliage', vcol=True, rough=0.78)
root = empty('bushes', coll=coll, size=40)

LIGHT = srgb('#63731d')
LIGHT_TOP = srgb('#86962a')
DARK = srgb('#415215')
DARK_TOP = srgb('#54661b')
FOOT = srgb('#26350d')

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
    balls, front = two_rows(full, dark, rng, cx=cx, cap_frac=0.75, spread=0.6, front_push=0.7, rmin=3,
                            pad=40, seed=10 * i, bump_frac=0.5, dark_cap_frac=1.0)
    o = blob_object(f'bush{i + 1}', balls, coll, voxel=1.0, smooth=3, noise=1.8, noise_size=6.5,
                    tris=int(9 * (x1 - x0)))
    color_lobes(o, balls, LIGHT, rng, jitter=0.09, top_from=0.38, low=FOOT, low_to=0.35, k=8.0,
                bases=[DARK if f else LIGHT for f in front], tops=[DARK_TOP if f else LIGHT_TOP for f in front])
    # darken downward-facing surfaces for shaded undersides
    me_b = o.data
    nv = len(me_b.vertices)
    nrm = np.empty(nv * 3, np.float32)
    me_b.vertices.foreach_get('normal', nrm)
    nz = nrm.reshape(nv, 3)[:, 2]
    ca = me_b.color_attributes['Color']
    nl = len(me_b.loops)
    vi = np.empty(nl, np.int32)
    me_b.loops.foreach_get('vertex_index', vi)
    lc = np.empty(nl * 4, np.float32)
    ca.data.foreach_get('color', lc)
    lc = lc.reshape(nl, 4)
    under = np.clip((0.12 - nz[vi]) / 0.85, 0.0, 1.0) ** 1.3 * 0.55
    foot_rgb = np.array(FOOT[:3], np.float32)[None]
    lc[:, :3] = lc[:, :3] * (1.0 - under[:, None]) + foot_rgb * under[:, None]
    ca.data.foreach_set('color', np.clip(lc, 0.0, 1.0).ravel())
    o.data.materials.append(foliage)
    o.parent = root
    o.location = (cx, 0, 0)
    objs.append(o)
    vs = [v.co for v in o.data.vertices]
    print(o.name, 'x', cx, 'w', x1 - x0 + 1, 'h', round(max(v.z for v in vs), 1),
          'depth', round(min(v.y for v in vs)), round(max(v.y for v in vs)), 'tris', tri_count([o]))
print('total tris', tri_count(objs))
