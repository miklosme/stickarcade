"""Splice the material Bean into the existing rig. Run through Blender MCP.

Set REPO to this checkout and optionally BEAN_SOURCE to the 10k materials GLB.
The checked-in bean.blend supplies the tongue, mouth material and inkSphere.
The source is a continuous surface except for the two inset eye patches.
"""
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

exec(open(f'{REPO}/blender/scripts/lib.py').read())
folder = Path(REPO) / 'blender/models/bean'
source = globals().get('BEAN_SOURCE', Path(REPO) / 'concept-art/materials/bean/bean.glb')
bpy.ops.wm.open_mainfile(filepath=str(folder / 'bean.blend'))

# Keep the solved hierarchy, pivots, tongue and death primitive. Only replace geometry.
objects = bpy.data.objects
lower = objects['lowerBody'].data
tongue = [[tuple(lower.vertices[i].co) for i in p.vertices]
          for p in lower.polygons if lower.materials[p.material_index].name == 'tongue']
# BMesh may rotate the start of a polygon on each round-trip.
for face in tongue:
    first = face.index(min(face))
    face[:] = face[first:] + face[:first]
tongue.sort()
mouth = bpy.data.materials['mouth']
pink = bpy.data.materials['tongue']
mouth.use_backface_culling = pink.use_backface_culling = True
with _ctx():
    bpy.ops.import_scene.gltf(filepath=str(source))
skin, eyes = objects['bean-body'], objects['bean-eye']
rubber, eye = skin.data.materials[0], eyes.data.materials[0]
bpy.data.materials['rubber'].name = 'oldRubber'
bpy.data.materials['eye'].name = 'oldEye'
rubber.name, eye.name = 'rubber', 'eye'

# Normalized coordinates on the supplied mesh. Cut the wires just outside the body,
# preserving the shoulders and hips as shallow sockets on the shell.
SHOULDER, ELBOW, WRIST = .225, .332, .43
HIP, KNEE, ANKLE = .214, .122, .065
HINGE = .578
SCALE, HEIGHT = 52, 48.55
UP = Vector((0, 0, 1))
ORIGIN = Vector((0, 0, 25.5))
SIDES = [('near', -1), ('far', 1)]


def surface(p):
    return ORIGIN + Vector((-p.y * SCALE, p.x * SCALE, (p.z - HINGE) * HEIGHT))


def simplify(obj, ratio):
    # Spend the original triangle budget on articulation too. Preserve the
    # eye sockets exactly so the separate patches always meet the rubber.
    group = obj.vertex_groups.new(name='reduce')
    group.add([v.index for v in obj.data.vertices if not (
        .70 < v.co.z < .83 and v.co.y < -.15)], 1, 'REPLACE')
    mod = obj.modifiers.new('Make room for cuts and caps', 'DECIMATE')
    mod.ratio = ratio
    mod.vertex_group = group.name
    mod.vertex_group_factor = 1000
    with _ctx():
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.vertex_groups.clear()


def read_mesh(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Interpolate the uncut surface normals onto the new vertices at the lips.
    layer = bm.verts.layers.float_vector.new('skinNormal')
    for v in bm.verts:
        v[layer] = mesh.vertices[v.index].normal
    return bm


def cut(bm, axis, distance):
    n = Vector((0, 0, 0))
    n[axis] = 1
    result = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                                    plane_co=n * distance, plane_no=n, dist=1e-6)
    ring = [v for v in result['geom_cut'] if isinstance(v, bmesh.types.BMVert)]
    # A cut often goes straight through both triangles of a single wire quad.
    # Weld the short edges before capping, identically on both sides.
    bmesh.ops.remove_doubles(bm, verts=ring, dist=.007 if distance != HINGE else .019)


def classify(p):
    x, z = abs(p.x), p.z
    side = 'near' if p.x < 0 else 'far'
    if x > SHOULDER:
        return side + ('UpperArm' if x < ELBOW else 'Forearm' if x < WRIST else 'Hand')
    if z < HIP and x > .10:
        return side + ('Foot' if z < ANKLE else 'Shin' if z < KNEE else 'Thigh')
    return 'upperBody' if z > HINGE else 'lowerBody'


def boundaries(bm):
    # Ordered boundary rings, following the original surface. A patch closes
    # a hole by running its rim in the opposite direction.
    nxt = {}
    for e in bm.edges:
        if e.is_boundary:
            l = e.link_loops[0]
            nxt[l.vert] = l.link_loop_next.vert
    while nxt:
        v = next(iter(nxt))
        ring = []
        while v in nxt:
            ring.append(v)
            v = nxt.pop(v)
        assert v == ring[0]
        yield ring


def pairs(ring):
    return zip(ring, ring[1:] + ring[:1])


def cap(bm, ring, direction=None):
    """Round a wire at a bend so no turning angle can expose its cut."""
    center = sum((v.co for v in ring), Vector()) / len(ring)
    if direction is not None:
        radius = sum((v.co - center).length for v in ring) / len(ring)
        direction = direction * radius
        arc = [bm.verts.new(center + .7071 * (v.co - center + direction)) for v in ring]
        for (a, b), (c, d) in zip(pairs(ring), pairs(arc)):
            bm.faces.new((b, a, c, d))
        ring = arc
        center += direction
    tip = bm.verts.new(center)
    for a, b in pairs(ring):
        bm.faces.new((b, a, tip))


def hollow(bm, ring, sign):
    # The rim is shared exactly between halves. The red bowl starts inside a
    # black lip and curves into shadow behind the tongue.
    center = Vector((-.8, 0, 0))
    rim = ring
    for k, (radius, depth) in enumerate(((.86, 0), (.74, .52), (.43, .87))):
        inside = [bm.verts.new(center.lerp(v.co, radius) + UP * (depth * sign * 9)) for v in rim]
        for (a, b), (c, d) in zip(pairs(ring), pairs(inside)):
            f = bm.faces.new((b, a, c, d))
            f.material_index = int(k != 0)
        ring = inside
    tip = bm.verts.new(center + UP * (sign * 9))
    for a, b in pairs(ring):
        bm.faces.new((b, a, tip)).material_index = 1


def write_part(name, bm, materials, normals):
    # Keep the original material order: the clip addresses GLTFLoader's
    # lowerBody_1..3 and upperBody_1..2 by name.
    mesh = bpy.data.meshes.new(name)
    for m in materials:
        mesh.materials.append(m)
    for f in bm.faces:
        f.smooth = True
    bm.verts.index_update()
    explicit = {v.index: n for v, n in normals.items()}
    bm.verts.layers.float_vector.remove(bm.verts.layers.float_vector['skinNormal'])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    assert not mesh.validate(), name
    if name.endswith('Body'):
        # The mouth material multiplies in these vertex colours. Only darken
        # the inside of the bowl, leaving the supplied body material untouched.
        color = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='CORNER')
        for f in mesh.polygons:
            for i in f.loop_indices:
                p = mesh.vertices[mesh.loops[i].vertex_index].co
                k = max(.1, 1 - abs(p.z) / 9) if f.material_index == 1 else 1
                color.data[i].color = (k, k, k, 1)
    if explicit:
        normals = []
        for f in mesh.polygons:
            for i in f.vertices:
                vertex = mesh.vertices[i]
                n = vertex.normal
                if f.material_index == 0:
                    n = explicit.get(i, n)
                elif f.material_index == 1 and abs(vertex.co.z) < .001:
                    n = f.normal
                normals.append(n)
        mesh.normals_split_custom_set(normals)
    old = objects[name].data
    objects[name].data = mesh
    bpy.data.meshes.remove(old)
    mesh.name = name


def pose_point(name, v, side):
    # The model turns from +Z in glTF to +X in the game. The arm shafts
    # span the rig's original lengths and the mitten keeps its own shape.
    if name.endswith('Body') or name == 'eyes':
        p = surface(v)
        # Blend the last bit of wire back into the socket. A protruding stub
        # on the torso would keep pointing down as the thigh swings away.
        if name == 'lowerBody' and abs(v.x) > .105:
            p.z += max(0, .255 - v.z) * (22 + 350 * (abs(v.x) - .13))
        if name == 'upperBody' and .64 < v.z < .72 and abs(v.x) > .21:
            p.y *= 1 - max(0, abs(v.x) - .21) * 2.5
        return p
    if name.endswith(('Arm', 'Forearm', 'Hand')):
        x = abs(v.x)
        if x < ELBOW:
            d = (x - SHOULDER) * 8.74 / (ELBOW - SHOULDER)
        elif x < WRIST:
            d = 8.74 + (x - ELBOW) * 8.54 / (WRIST - ELBOW)
        else:
            d = 17.28 + (x - WRIST) * 48
        return Vector((-v.y * SCALE, side * (SHOULDER * SCALE + d), (v.z - .68) * SCALE + 30.45))
    # The ankle pivots inside the foot. The shin overlaps the heel so the
    # whole foot can stay level even when the shin swings almost horizontally.
    if name.endswith('Foot'):
        return Vector((1.75 - (v.y + .025) * 37, v.x * SCALE, v.z * 38))
    if name.endswith('Shin'):
        h = 1.5 + (v.z - ANKLE) * (5.4 - 1.5) / (KNEE - ANKLE)
    else:
        h = 5.4 + (v.z - KNEE) * (9.04 - 5.4) / (HIP - KNEE)
    return Vector((1.75 - (v.y + .036) * 48, v.x * SCALE, h))


simplify(skin, .625)
whole = read_mesh(skin.data)
for x in (SHOULDER, ELBOW, WRIST):
    for _, side in SIDES:
        cut(whole, 0, side * x)
for z in (ANKLE, KNEE, HIP, HINGE):
    cut(whole, 2, z)
bmesh.ops.triangulate(whole, faces=whole.faces[:])
for prefix, s in SIDES:
    objects[prefix + 'UpperArm'].location = Vector((1.5, s * SHOULDER * SCALE, 30.45)) - ORIGIN
    objects[prefix + 'Thigh'].location = Vector((1.75, s * .134 * SCALE, 9.04)) - ORIGIN
objects['eyes'].location = surface(Vector((0, -.207, .765))) - ORIGIN
bpy.context.view_layer.update()
for obj in list(bpy.data.collections['body'].objects):
    name = obj.name
    if name in ('inkSphere', skin.name, eyes.name):
        continue
    bm = read_mesh(eyes.data) if name == 'eyes' else whole.copy()
    if name != 'eyes':
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if classify(f.calc_center_median()) != name],
                         context='FACES')
    assert bm.faces, name
    layer = bm.verts.layers.float_vector['skinNormal']
    normals = {}
    side = -1 if name.startswith('near') else 1
    for v in bm.verts:
        v.co = pose_point(name, v.co, side) - obj.matrix_world.translation
        if name.endswith('Body') or name == 'eyes':
            n = v[layer]
            normals[v] = Vector((-n.y, n.x, n.z * SCALE / HEIGHT)).normalized()
    materials = [eye if name == 'eyes' else rubber]
    if name.endswith('Body'):
        materials.append(mouth)
    for ring in list(boundaries(bm)):
        if name == 'eyes':
            continue
        if name.endswith('Body'):
            if all(abs(v.co.z) < .001 for v in ring):
                hollow(bm, ring, 1 if name == 'upperBody' else -1)
            elif name == 'lowerBody' or min(abs(v.co.y) for v in ring) > 10:
                cap(bm, ring)
            # The two eye patches meet this surface exactly. Leave those holes open.
        else:
            direction = None
            if name.endswith(('Thigh', 'Shin')):
                direction = UP if ring[0].co.z > -1 else -UP
            elif name.endswith('Foot'):
                direction = UP * .4
            elif name.endswith(('UpperArm', 'Forearm')):
                direction = Vector((0, side * (1 if abs(ring[0].co.y) > 4 else -1), 0))
            cap(bm, ring, direction)
    if name == 'lowerBody':
        materials.append(pink)
        verts = {p: bm.verts.new(p) for p in sorted({p for face in tongue for p in face})}
        for face in tongue:
            bm.faces.new([verts[p] for p in face]).material_index = 2
    # Only the matching borders of the two supplied eye patches remain open.
    expected = 40 if name in ('eyes', 'upperBody') else 0
    assert sum(e.is_boundary for e in bm.edges) == expected, name
    assert all(e.is_contiguous or e.is_boundary for e in bm.edges), name
    write_part(name, bm, materials, normals)
whole.free()
for obj in [skin, eyes]:
    bpy.data.objects.remove(obj, do_unlink=True)
bpy.data.orphans_purge(do_recursive=True)
parts = list(bpy.data.collections['body'].objects)
print('triangles', tri_count(parts))
export_glb(str(folder / 'bean-body.glb'), parts)
bpy.ops.wm.save_as_mainfile(filepath=str(folder / 'bean.blend'), compress=True)
