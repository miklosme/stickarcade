# Shared pieces for the greenery models (trees, cypresses, hedges, bushes).
#
# Every plant is built from its background layer (concept-art/sprites/bg_*.png): the layer's pixels
# give each plant's silhouette, and the plant is a union of spheres packed inside it. Each sphere's
# centre is a pixel inside the silhouette and its radius is that pixel's distance to the outline,
# so seen from the game camera the union never leaves the sprite's outline, and the big spheres
# read as the soft lobes of the concept renders. The union is voxel-remeshed, smoothed and clipped
# at the ground. The 2D half (masks, distances, packing) needs only numpy and OpenImageIO, so it
# can be tried in Blender's bundled Python outside Blender.
#
# Layer coordinates: px, py are sprite pixels (y down). A model's origin is the layer's left edge on
# the ground line (py = 380): x = px, z = 380 - py, -y toward the game camera.
import math, random
import numpy as np

REPO = '/home/miklosme/github/stickarcade-3D'
GROUND_PY = 380


def load_layer(name):
    """RGB of concept-art/sprites/<name>.png as float 0..255, shape (H, W, 3), row = py."""
    import OpenImageIO as oiio
    buf = oiio.ImageBuf(f'{REPO}/concept-art/sprites/{name}.png')
    a = buf.get_pixels(oiio.FLOAT)
    return a[:, :, :3] * 255.0


def plant_mask(rgb):
    """True where the layer draws something (anything not the flat grey backdrop)."""
    bg = rgb[2, 2]
    return np.abs(rgb - bg).sum(axis=2) > 12


def components(mask, min_px=50):
    """Connected parts of a mask (8-neighbour), left to right: list of (x0, x1) column spans.
    Parts whose column spans overlap are merged, so a tree's crown and trunk are one plant."""
    cols = mask.any(axis=0)
    spans, s = [], None
    for x, on in enumerate(list(cols) + [False]):
        if on and s is None:
            s = x
        if not on and s is not None:
            if mask[:, s:x].sum() >= min_px:
                spans.append((s, x - 1))
            s = None
    return spans


def distance_to_outline(mask, pad_below=0, pad_sides=False):
    """Euclidean distance from every inside pixel to the nearest outside pixel.
    pad_below rows under the mask repeat its bottom row, so the ground line is not an outline and
    lobes may sit low and be clipped by the ground later. Returns (dist, padded mask)."""
    H, W = mask.shape
    m = mask
    if pad_below:
        m = np.vstack([mask, np.repeat(mask[-1:], pad_below, axis=0)])
    Hp = m.shape[0]
    big = np.zeros((Hp + 2, W + 2), bool)
    big[1:-1, 1:-1] = m
    if pad_sides:
        big[1:-1, 0] = m[:, 0]
        big[1:-1, -1] = m[:, -1]
    out = ~big
    # outside pixels that touch the inside: the outline
    edge = out & (np.roll(big, 1, 0) | np.roll(big, -1, 0) | np.roll(big, 1, 1) | np.roll(big, -1, 1))
    by, bx = np.nonzero(edge)
    bpts = np.stack([bx - 1, by - 1], 1).astype(np.float32)
    iy, ix = np.nonzero(m)
    pts = np.stack([ix, iy], 1).astype(np.float32)
    dist = np.zeros((Hp, W), np.float32)
    d = np.empty(len(pts), np.float32)
    step = max(1, int(4e7 // max(1, len(bpts))))
    for i in range(0, len(pts), step):
        p = pts[i:i + step]
        dd = ((p[:, None, :] - bpts[None, :, :]) ** 2).sum(-1)
        d[i:i + step] = np.sqrt(dd.min(1))
    dist[iy, ix] = d
    return dist, m


def pack(mask, dist, rmin=3.0, rmax=1e9, cover=0.997, rows=None, seed=1, shrink=1.0):
    """Greedy sphere packing of a mask: repeatedly put a ball on the uncovered pixel that lies
    deepest inside the outline, with radius = its distance to the outline (times shrink, capped at
    rmax). rows limits the rows a centre may sit on (e.g. not below the ground).
    Returns a list of (px, py, r)."""
    H, W = mask.shape
    target = mask.copy()
    if rows is not None:
        target[: rows[0]] = False
        target[rows[1] + 1:] = False
    total = target.sum()
    unc = target.copy()
    yy, xx = np.mgrid[0:H, 0:W]
    balls = []
    rng = random.Random(seed)
    while unc.sum() > total * (1 - cover):
        score = np.where(unc, dist, -1)
        i = int(np.argmax(score))
        y, x = divmod(i, W)
        d = float(dist[y, x])
        if d < rmin:
            break
        r = min(d * shrink, rmax)
        balls.append((x, y, r, d))
        y0, y1 = max(0, int(y - r - 1)), min(H, int(y + r + 2))
        x0, x1 = max(0, int(x - r - 1)), min(W, int(x + r + 2))
        sub = (xx[y0:y1, x0:x1] - x) ** 2 + (yy[y0:y1, x0:x1] - y) ** 2 <= (r + 0.5) ** 2
        unc[y0:y1, x0:x1] &= ~sub
    return balls


def layers(balls, rng, spread=0.85, jitter=0.15):
    """Fill the depth of an outline packed with capped balls: a ball whose spot lies deeper inside
    the outline (d) than its radius (r) gets copies in front and behind, so the plant is as deep as
    the inflated outline and its surface is lobes of radius r. Returns (px, py, r, y)."""
    out = []
    for (px, py, r, d) in balls:
        off = (d - r) * spread
        ys = [0.0] if off < r * 0.35 else ([-off, 0.0, off] if off < r * 1.6 else [-off, -off / 2, off / 2, off])
        for y in ys:
            out.append((px, py, r * rng.uniform(0.88, 1.04), y + rng.uniform(-jitter, jitter) * r))
    return out


def bumps(balls, dist, frac=0.45, per=3, seed=2, front=-1.0, min_r=3.0):
    """Smaller lobes on the camera side of each big one, kept inside the outline: the knobby
    surface of the concept renders. balls are (px, py, r, y) with y the depth of the centre."""
    rng = random.Random(seed)
    H, W = dist.shape
    out = []
    for (px, py, r, y) in balls:
        rr = r * frac
        if rr < min_r:
            continue
        for k in range(per):
            # a point on the front-upper hemisphere of the ball
            th = rng.uniform(0, 2 * math.pi)
            ph = rng.uniform(0.25, 0.85)  # angle away from the view axis
            dx, dz = math.cos(th) * math.sin(ph), math.sin(th) * math.sin(ph)
            dy = front * math.cos(ph)
            cx, cz = px + dx * r * 0.75, py - dz * r * 0.75
            ix, iz = int(round(cx)), int(round(cz))
            if not (0 <= ix < W and 0 <= iz < H):
                continue
            rk = min(rr * rng.uniform(0.8, 1.15), float(dist[iz, ix]))
            if rk < min_r:
                continue
            out.append((cx, cz, rk, y + dy * r * 0.75))
    return out


# ---------------------------------------------------------------- Blender half

def _bpy():
    import bpy, bmesh
    from mathutils import Vector, Matrix
    return bpy, bmesh, Vector, Matrix


def blob_object(name, balls, coll, voxel=1.4, smooth=12, depth=1.0, ico=3, noise=0.0, noise_size=18.0,
                tris=4000, clip_ground=True, seed=0):
    """One mesh: the union of balls (x, y, z, r) in object space, remeshed, smoothed and clipped
    below z = 0. depth scales the spheres along y (the camera axis): the outline is untouched."""
    bpy, bmesh, Vector, Matrix = _bpy()
    bm = bmesh.new()
    for (x, y, z, r) in balls:
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=ico, radius=r)
        bmesh.ops.scale(t, vec=(1, depth, 1), verts=t.verts)
        bmesh.ops.translate(t, vec=(x, y, z), verts=t.verts)
        me = bpy.data.meshes.new('_t')
        t.to_mesh(me)
        t.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    rm = o.modifiers.new('remesh', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = voxel
    rm.adaptivity = 0
    if smooth:
        sm = o.modifiers.new('smooth', 'LAPLACIANSMOOTH')
        sm.iterations = smooth
        sm.lambda_factor = 0.6
        sm.use_volume_preserve = True
        sm.use_normalized = True
    if noise:
        tex = bpy.data.textures.new(name + '_noise', 'CLOUDS')
        tex.noise_scale = noise_size
        tex.noise_depth = 1
        d = o.modifiers.new('noise', 'DISPLACE')
        d.texture = tex
        d.strength = noise
        d.mid_level = 0.5
        d.texture_coords = 'GLOBAL'
    apply_modifiers(o)
    if noise:
        bpy.data.textures.remove(bpy.data.textures[name + '_noise'])
    if clip_ground:
        clip_below(o, 0.0)
    have = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris and have > tris:
        dc = o.modifiers.new('decimate', 'DECIMATE')
        dc.ratio = tris / have
        apply_modifiers(o)
    o.data.validate()  # the ground cut and the decimation can leave degenerate faces
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def apply_modifiers(o):
    bpy, bmesh, Vector, Matrix = _bpy()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = o.data
    o.modifiers.clear()
    o.data = me
    bpy.data.meshes.remove(old)
    me.name = o.name


def clip_below(o, z0):
    """Cut the mesh at z = z0, drop what is under it and close the cut."""
    bpy, bmesh, Vector, Matrix = _bpy()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z0), plane_no=(0, 0, 1), clear_inner=True)
    cut = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    if cut:
        bmesh.ops.holes_fill(bm, edges=cut, sides=0)
    bm.to_mesh(o.data)
    bm.free()


def tube(bm, rings, segs=14):
    """A closed tube through rings [(centre Vector, radius_x, radius_y)], each ring perpendicular to
    the path. Returns the new verts."""
    bpy, bmesh, Vector, Matrix = _bpy()
    t = bmesh.new()
    prev = None
    first = last = None
    n = len(rings)
    for i, (c, rx, ry) in enumerate(rings):
        a = rings[max(0, i - 1)][0]
        b = rings[min(n - 1, i + 1)][0]
        d = (b - a).normalized()
        up = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
        u = d.cross(up).normalized()
        v = d.cross(u).normalized()
        ring = [t.verts.new(c + u * math.cos(2 * math.pi * k / segs) * rx + v * math.sin(2 * math.pi * k / segs) * ry)
                for k in range(segs)]
        if prev:
            for k in range(segs):
                t.faces.new([prev[k], prev[(k + 1) % segs], ring[(k + 1) % segs], ring[k]])
        else:
            first = ring
        prev = ring
    last = prev
    t.faces.new(list(reversed(first)))
    t.faces.new(last)
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    me = bpy.data.meshes.new('_t')
    t.to_mesh(me)
    t.free()
    before = set(bm.verts)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return [v for v in bm.verts if v not in before]


def color_lobes(o, balls, base, rng, jitter=0.08, top=None, top_from=0.6, k=6.0, low=None, low_to=0.25,
                zmax=None, bases=None, tops=None):
    """Vertex colours: each lobe (ball) has its own shade of base, blended softly between
    neighbouring lobes; optional `top` colour towards the upper part of the plant and `low`
    colour towards its foot. Colours are linear RGB tuples. bases / tops give each ball its own
    base and top colour instead (a two-row hedge)."""
    bpy, bmesh, Vector, Matrix = _bpy()
    me = o.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(n, 3)
    B = np.array([(x, y, z) for (x, y, z, r) in balls], np.float32)
    R = np.array([r for (x, y, z, r) in balls], np.float32)
    shade = np.array([1 + rng.uniform(-jitter, jitter) for _ in balls], np.float32)
    hue = np.array([rng.uniform(-1, 1) for _ in balls], np.float32)
    col = np.zeros((n, 3), np.float32)
    z0 = float(co[:, 2].min())
    zt = max(1.0, (zmax if zmax is not None else float(co[:, 2].max())) - z0)
    if bases is None:
        bases = [base] * len(balls)
    if tops is None and top is not None:
        tops = [top] * len(balls)
    BC = np.array([c[:3] for c in bases], np.float32)
    TC = np.array([c[:3] for c in tops], np.float32) if tops is not None else None
    for i in range(0, n, 4096):
        p = co[i:i + 4096]
        d = np.sqrt(((p[:, None, :] - B[None]) ** 2).sum(-1)) / R[None] - 1.0
        w = np.exp(-k * d)
        w /= w.sum(1, keepdims=True)
        s = (w * shade[None]).sum(1)
        h = (w * hue[None]).sum(1)
        c = (w @ BC) * s[:, None]
        if TC is not None:
            t = np.clip(((p[:, 2] - z0) / zt - top_from) / (1 - top_from), 0, 1) ** 1.2
            t = np.clip(t + h * 0.15, 0, 1)
            c = c * (1 - t[:, None]) + (w @ TC) * s[:, None] * t[:, None]
        if low is not None:
            t = np.clip(1 - (p[:, 2] - z0) / (zt * low_to), 0, 1) ** 1.5
            c = c * (1 - t[:, None]) + np.array(low[:3], np.float32)[None] * t[:, None]
        col[i:i + 4096] = c
    write_vcol(o, np.clip(col, 0, 1))


def write_vcol(o, col):
    me = o.data
    ca = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    nl = len(me.loops)
    vi = np.empty(nl, np.int32)
    me.loops.foreach_get('vertex_index', vi)
    c = np.ones((nl, 4), np.float32)
    c[:, :3] = col[vi]
    ca.data.foreach_set('color', c.ravel())


def two_rows(full, dark, rng, cx=0.0, cap_frac=0.5, spread=0.6, front_push=0.7, rmin=3.5, pad=60, seed=0,
             bump_frac=0.45, dark_cap_frac=0.6):
    """Balls for a bush drawn in two tones (the layer's light top and dark lower band): a light back
    row packed in the whole outline, with depth, and a dark front row packed in the dark band and
    pushed toward the camera. Returns (balls as (x, y, z, r) in plant space, is_front flags)."""
    dist, mp = distance_to_outline(full, pad_below=pad)
    back = pack(mp, dist, rmin=rmin, rmax=float(dist[:GROUND_PY + 1].max()) * cap_frac, rows=(0, GROUND_PY), seed=seed)
    back_l = layers(back, rng, spread=spread)
    ddist, dmp = distance_to_outline(dark, pad_below=pad)
    front = pack(dmp, ddist, rmin=rmin, rmax=float(ddist[:GROUND_PY + 1].max()) * dark_cap_frac,
                 rows=(0, GROUND_PY), seed=seed + 1)
    front_l = [(px, py, r * rng.uniform(0.9, 1.05), -float(dist[py, px]) * front_push + rng.uniform(-0.15, 0.15) * r)
               for (px, py, r, d) in front]
    bb = bumps(back_l, dist, frac=bump_frac, per=2, seed=seed + 2, min_r=4)
    bf = bumps(front_l, ddist, frac=bump_frac, per=2, seed=seed + 3, min_r=4)
    balls = back_l + bb + front_l + bf
    flags = [False] * (len(back_l) + len(bb)) + [True] * (len(front_l) + len(bf))
    out = [(px + 0.5 - cx, y, GROUND_PY - py, r) for (px, py, r, y) in balls]
    return out, flags
