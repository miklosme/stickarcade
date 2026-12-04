# Build the cypresses model: the eight cypresses (thujas) of bg_thujas, one object each, on one root.
#   exec(open('<repo>/blender/scripts/cypresses.py').read())
# then  MODEL = 'cypresses'; exec(open('<repo>/blender/scripts/export.py').read())
#
# Each column is a union of spheres packed in its outline (plants.py): its narrow outline gives a
# stack of round bulges, the soft clipped topiary of the concept render. No trunk shows.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/plants.py').read())
import numpy as np

reset()
rng = random.Random(11)
coll = collection('body')
foliage = material('foliage', vcol=True, rough=0.8)
root = empty('cypresses', coll=coll, size=40)

SAGE = srgb('#7b9a4c')
SAGE_TOP = srgb('#a9bf6a')
OLIVE = srgb('#4c6430')

rgb = load_layer('bg_thujas')
mask = plant_mask(rgb)
mask[GROUND_PY + 1:] = False
H, W = mask.shape
objs = []
for i, (x0, x1) in enumerate(components(mask)):
    m = mask.copy()
    m[:, :x0] = False
    m[:, x1 + 1:] = False
    ys, xs = np.nonzero(m[GROUND_PY - 2:GROUND_PY + 1])
    cx = (xs.min() + xs.max() + 1) / 2
    # the column's rows: centre and half width, from the ground up
    rows = []
    for py in range(GROUND_PY, -1, -1):
        xs = np.nonzero(m[py])[0]
        if not len(xs):
            break
        rows.append((py, (xs.min() + xs.max() + 1) / 2, (xs.max() - xs.min() + 1) / 2))
    top = rows[-1][0]
    hw_of = lambda py: rows[min(len(rows) - 1, max(0, GROUND_PY - int(py)))][2]
    c_of = lambda py: rows[min(len(rows) - 1, max(0, GROUND_PY - int(py)))][1]
    bl = []
    # a smooth core: dense balls along the axis, a little inside the outline
    for k, (py, c, hw) in enumerate(rows[::2]):
        r = hw * 0.86
        if py - r < top:  # round the tip off inside the outline
            r = max(1.5, py - top)
        bl.append((c - cx, 0.0, GROUND_PY - py, r))
    # soft bulges around it, kept inside the outline: big ones, stacked irregularly
    z = GROUND_PY - 4
    while z > top + 6:
        hw = hw_of(z)
        for j in range(3):
            th = rng.uniform(0, 2 * math.pi)
            r = hw * rng.uniform(0.62, 0.78)
            off = hw * rng.uniform(0.25, 0.42)
            ox = math.cos(th) * off
            ox = max(-(hw - r), min(hw - r, ox))
            py = z - rng.uniform(-hw * 0.3, hw * 0.3)
            if py - r < top:
                continue
            bl.append((c_of(py) + ox - cx, math.sin(th) * off, GROUND_PY - py, r))
        z -= hw * rng.uniform(0.8, 1.15)
    o = blob_object(f'cypress{i + 1}', bl, coll, voxel=0.7, smooth=8, depth=1.0, noise=0.5, noise_size=9,
                    tris=1800)
    color_lobes(o, bl, SAGE, rng, jitter=0.07, top=SAGE_TOP, top_from=0.55, low=OLIVE, low_to=0.55, k=8.0)
    o.data.materials.append(foliage)
    o.parent = root
    o.location = (cx, 0, 0)
    objs.append(o)
    print(o.name, 'x', cx, 'height', round(max(z + r for (_, _, z, r) in bl), 1), 'tris', tri_count([o]))
print('total tris', tri_count(objs))
