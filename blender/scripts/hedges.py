# Build the hedges model: the long hedge band of bg_bigbushes, 1250 wide, as one object on a root.
#   exec(open('<repo>/blender/scripts/hedges.py').read())
# then  MODEL = 'hedges'; exec(open('<repo>/blender/scripts/export.py').read())
#
# The layer draws the band in two tones, a fresh green top and a deep green lower band. The model
# reads them as two rows (plants.two_rows): light clumps behind, packed in the whole outline, and
# darker clumps in front, packed in the dark band, as in the concept render.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(23)
coll = collection('body')
foliage = material('foliage', vcol=True, rough=0.8)
root = empty('hedges', coll=coll, size=40)

LIGHT = srgb('#587853')
LIGHT_TOP = srgb('#6f9062')
DARK = srgb('#2b4c42')
DARK_TOP = srgb('#395d50')
FOOT = srgb('#1d352f')

rgb = load_layer('bg_bigbushes')
full = plant_mask(rgb)
full[GROUND_PY + 1:] = False
dark = full & (rgb[..., 1] < 110)
dark[GROUND_PY + 1:] = False
balls, front = two_rows(full, dark, rng, cx=0.0, cap_frac=0.62, spread=0.6, front_push=0.75, rmin=4, seed=3,
                       dark_cap_frac=0.9)
o = blob_object('hedge', balls, coll, voxel=1.3, smooth=3, noise=1.8, noise_size=8.0, tris=18000)
color_lobes(o, balls, LIGHT, rng, jitter=0.08, top_from=0.45, low=FOOT, low_to=0.3, k=8.0,
            bases=[DARK if f else LIGHT for f in front], tops=[DARK_TOP if f else LIGHT_TOP for f in front])
o.data.materials.append(foliage)
o.parent = root
bb = [v.co for v in o.data.vertices]
print('hedge', len(balls), 'balls', 'tris', tri_count([o]),
      'x', round(min(v.x for v in bb)), round(max(v.x for v in bb)),
      'y', round(min(v.y for v in bb)), round(max(v.y for v in bb)), 'z', round(max(v.z for v in bb)))
