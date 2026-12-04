# Build the cypresses model: tall hazy background poplars for the bg_thujas layer (1000 px wide).
# Run in one call via build.py:
#   MODEL = 'cypresses'
#   EXPORT = True
#   exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/build.py').read())
#
# Positions and heights in the concept frame (layer x in 66..919) match
# concept-art/renders/04-scenes/scene-environment.png; off-screen and barn-occluded
# poplars continue the same rhythm across the full 1000 px parallax layer.
#
# Geometry vs texture:
#   - Geometry: smoothly lofted, gently wavy tapered flame/column silhouettes with soft rounded tips
#     and subtle irregular foliage undulations (defines the outline against the sky and catches soft light).
#   - Texture: seamless low-contrast painterly foliage brushwork (cypresses/foliage-brush.jpg)
#     multiplied with pale cool blue-grey-green vertex colours for soft distant foliage shading.
exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/lib.py').read())
import math, random
import bpy, bmesh
from mathutils import Vector

reset()
rng = random.Random(37)
coll = collection('body')
foliage = material('foliage', vcol=True, rough=0.96, tex='cypresses/foliage-brush.jpg')
root = empty('cypresses', coll=coll, size=40)

# Pale cool blue-grey-green palette: multiplied by foliage-brush.jpg (~0.85 mean) and under
# the stage's warm directional light (#fff0da) + pale cyan distance haze (#dbeae9), this lands
# right on the concept painting's hazy blue-grey-green (#b4c6ae .. #bccbb3).
BASE = srgb('#ceddcf')
TOP = srgb('#dae6da')
LOW = srgb('#b4c9c0')

# (layer_x, height, half_width, tip_style, lean_x, y_offset, shade_bias)
# Concept frame mapping: layer_x = x_pic / 1.6131 + 66, height = (608 - y_top) / 1.6
POPLARS = [
    # Off-screen left (layer x < 66)
    (30.0,  165.0, 15.5, 'flame',  -1.0,  0.0,  0.00),
    # Visible in concept frame:
    (72.2,  111.0, 12.2, 'blunt',   0.5,  0.0, -0.02),  # concept (10, 430)
    (110.6, 197.5, 20.0, 'flame',  -1.0,  0.0,  0.01),  # concept (72, 292)
    (142.9,  96.0, 10.5, 'blunt',   0.4,  4.0, -0.04),  # concept (124, 455, behind left tree)
    (248.3, 195.0, 19.5, 'flame',   0.9,  0.0,  0.00),  # concept (294, 296)
    (264.5, 100.0, 11.5, 'blunt',   1.0,  6.0,  0.02),  # concept (320, 448, companion right of 294)
    (295.4, 149.5, 13.8, 'blunt',  -0.5,  0.0, -0.01),  # concept (370, 369)
    (532.2,  76.0, 11.0, 'blunt',   0.3,  0.0, -0.02),  # concept (752, 486, peeking above hedge)
    (699.6, 156.5, 15.8, 'blunt',  -1.2,  0.0,  0.00),  # concept (1022, 358, right of sun)
    # Behind barn in concept frame (layer x 720..919, kept below barn roof line):
    (805.0, 140.0, 14.5, 'flame',   0.8,  0.0, -0.01),
    (875.0, 122.0, 12.5, 'blunt',  -0.8,  0.0,  0.02),
    # Off-screen right (layer x > 919):
    (960.0, 185.0, 18.0, 'flame',   1.0,  0.0,  0.00),
]


def profile_scale(t, tip_style):
    """Normalized radius in [0, 1] for height fraction t in [0, 1].
    Both styles end in a soft, rounded dome (never a sharp spear point)."""
    if t >= 1.0:
        return 0.0
    base_swell = 0.96 + 0.05 * math.sin(min(1.0, t / 0.50) * math.pi)
    if tip_style == 'flame':
        # Full lower-middle body tapering softly to ~0.48 at t=0.89, then a rounded flame dome
        taper = 1.0 - 0.52 * (t ** 1.45)
        if t > 0.89:
            u = (t - 0.89) / 0.11
            dome = math.sqrt(max(0.0, 1.0 - u * u))
            return base_swell * taper * dome
        return base_swell * taper
    else:  # 'blunt'
        # Fuller column with a broad, softly rounded top (concept x=370, x=1022, shorter poplars)
        taper = 1.0 - 0.12 * (t ** 1.35)
        if t > 0.90:
            u = (t - 0.90) / 0.10
            dome = math.sqrt(max(0.0, 1.0 - u * u))
            return base_swell * taper * dome
        return base_swell * taper


def build_poplar(name, height, hw, tip_style, lean_x, y_offset, shade_bias, rng, segs=24, rings=24):
    """Build one smooth, gently wavy poplar column from z = 0 to z = height."""
    bm = bmesh.new()

    # Random gentle organic wave phases per tree (no deep hourglass pinches or vertical celery ribs)
    p1 = rng.uniform(0, 2 * math.pi)
    p2 = rng.uniform(0, 2 * math.pi)
    p3 = rng.uniform(0, 2 * math.pi)
    f1 = rng.uniform(2.8, 4.0)    # gentle broad tier variation
    f2 = rng.uniform(6.5, 8.8)    # soft foliage tuft ripples along sides
    f3 = rng.uniform(11.0, 14.0)  # subtle fine organic edge waviness
    flute_n = rng.choice([3, 4])
    flute_p = rng.uniform(0, 2 * math.pi)
    sway_p = rng.uniform(0, 2 * math.pi)
    # Shallower depth keeps side-to-side lighting contrast very soft and painterly
    depth_scale = 0.62

    # Denser spacing near the top cap so the rounded dome silhouette is silky smooth
    ts = []
    for k in range(rings):
        u = k / rings
        t = 1.0 - (1.0 - u) ** 1.22
        ts.append(t)

    ring_verts = []
    for t in ts:
        z = t * height
        r0 = hw * profile_scale(t, tip_style)
        tip_damp = min(1.0, (1.0 - t) / 0.11)
        cx = lean_x * (t ** 1.25) + hw * 0.05 * math.sin(t * math.pi * 1.4 + sway_p) * tip_damp
        cy = y_offset

        verts = []
        for j in range(segs):
            th = 2.0 * math.pi * j / segs
            # Gently wavy sides: left and right edges undulate softly and independently
            side_w = (
                0.045 * math.sin(t * math.pi * f1 + p1 + 0.7 * math.cos(th))
                + 0.045 * math.sin(t * math.pi * f2 + p2 - 1.0 * math.cos(th))
                + 0.025 * math.sin(t * math.pi * f3 + p3 + 0.8 * math.sin(th))
            )
            flute_w = 0.012 * math.sin(flute_n * th + flute_p)
            r = max(0.5, r0 * (1.0 + (side_w + flute_w) * tip_damp))
            x = cx + math.cos(th) * r
            y = cy + math.sin(th) * r * depth_scale
            v = bm.verts.new(Vector((x, y, z)))
            verts.append(v)
        ring_verts.append(verts)

    v_tip = bm.verts.new(Vector((lean_x, y_offset, height)))
    v_bot = bm.verts.new(Vector((0.0, y_offset, 0.0)))

    for i in range(len(ring_verts) - 1):
        a = ring_verts[i]
        b = ring_verts[i + 1]
        for j in range(segs):
            jn = (j + 1) % segs
            bm.faces.new([a[j], a[jn], b[jn], b[j]])

    top_r = ring_verts[-1]
    for j in range(segs):
        jn = (j + 1) % segs
        bm.faces.new([top_r[j], top_r[jn], v_tip])

    bot_r = ring_verts[0]
    for j in range(segs):
        jn = (j + 1) % segs
        bm.faces.new([bot_r[jn], bot_r[j], v_bot])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Seamless cylindrical UVs (1 tile around circumference, ~105 units vertically)
    uv_layer = bm.loops.layers.uv.new('UVMap')
    u_off = rng.uniform(0.0, 1.0)
    v_off = rng.uniform(0.0, 1.0)
    v_scale = 105.0
    for f in bm.faces:
        us = []
        for loop in f.loops:
            co = loop.vert.co
            dx = co.x - lean_x * ((co.z / max(height, 1.0)) ** 1.25)
            dy = (co.y - y_offset) / depth_scale
            th = math.atan2(dy, dx)
            u = (th / (2.0 * math.pi)) + 0.5
            us.append(u)
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for loop, u in zip(f.loops, us):
            v = loop.vert.co.z / v_scale
            loop[uv_layer].uv = (u + u_off, v + v_off)

    # Vertex colours: very soft low-contrast vertical gradient + subtle organic mottle
    ca = bm.loops.layers.color.new('Color')
    tree_mult = 1.0 + shade_bias
    vp1 = rng.uniform(0, 2 * math.pi)
    vp2 = rng.uniform(0, 2 * math.pi)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            t = max(0.0, min(1.0, co.z / max(height, 1.0)))
            mottle = 1.0 + 0.02 * math.sin(t * 8.0 + vp1 + co.x * 0.11) + 0.015 * math.cos(t * 14.0 + vp2 - co.y * 0.14)
            if t < 0.45:
                k = (t / 0.45) ** 1.1
                rgb = [LOW[c] * (1.0 - k) + BASE[c] * k for c in range(3)]
            else:
                k = ((t - 0.45) / 0.55) ** 1.15
                rgb = [BASE[c] * (1.0 - k) + TOP[c] * k for c in range(3)]
            c_out = [max(0.0, min(1.0, rgb[c] * tree_mult * mottle)) for c in range(3)]
            loop[ca] = (c_out[0], c_out[1], c_out[2], 1.0)

    o = obj_from_bm(name, bm, mat=foliage, coll=coll, parent=root)
    me = o.data
    col_attr = me.color_attributes.get('Color')
    if col_attr:
        me.color_attributes.active_color = col_attr
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    return o


objs = []
for i, (cx, height, hw, tip_style, lean_x, y_off, shade_bias) in enumerate(POPLARS):
    o = build_poplar(
        f'cypress{i + 1}', height, hw, tip_style, lean_x, y_off, shade_bias, rng,
        segs=24, rings=24,
    )
    o.location = (cx, 0.0, 0.0)
    objs.append(o)
    print(f'{o.name}: x={cx:.1f} h={height:.1f} hw={hw:.1f} tip={tip_style} tris={tri_count([o])}')

print('total tris', tri_count(objs))
