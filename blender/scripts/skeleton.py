"""Fit the 50k material Skeleton to StickArcade's rigid-part rig and triangle budget.

Run through Blender MCP with REPO set to this checkout and, optionally,
SKELETON_SOURCE set to the absolute path of materials/skeleton. The input
GLBs share one T-pose space, Y up, Z forward and X toward the far hand.
"""
from pathlib import Path
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

exec((Path(REPO) / 'blender/scripts/lib.py').read_text())
source = Path(globals().get('SKELETON_SOURCE', Path(REPO) / 'concept-art/materials/skeleton'))
out = Path(REPO) / 'blender/models/skeleton'
reset()
body = collection('body')
gear = collection('gear')


def read(suffix, names):
    # The source has a node per material. Weld the matching edge vertices
    # before cutting so the eye sockets and the gear keep smooth shading.
    with _ctx():
        bpy.ops.import_scene.gltf(filepath=str(source / f'skeleton{suffix}.glb'))
        src = list(bpy.context.selected_objects)
    bm = bmesh.new()
    for obj in src:
        data = obj.data
        name = data.materials[0].name.split('.')[0]
        if name != data.materials[0].name:
            data.materials[0] = bpy.data.materials[name]
        for face in data.polygons:
            face.material_index = names.index(name)
        bm.from_mesh(data)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    assert all(e.is_manifold for e in bm.edges)
    for v in bm.verts:
        x, y, z = v.co
        # Work in thousandths of the source height, in the original GLB axes.
        v.co = Vector((x, z, -y)) * 1000
    return bm


def label(x, y, z):
    side = 'near' if x < 0 else 'far'
    x = abs(x)
    if x > 96 and 675 < y < 754:
        return side + ('Hand' if x > 336 else 'Forearm' if x > 232 else 'UpperArm')
    if y > 735 or (y > 705 and z > 56):
        return 'skull'
    if y > 696 and x < 33 and z < 10:
        return 'neck'
    if y > 527:
        return 'chest'
    if y > 473 and x < 45:
        return 'lowerSpine'
    # The leg blends into the inner edge of the pelvic bowl.
    if y > 391 or (y > 357 and x < 41 + (y - 357) * .55):
        return 'pelvis'
    return side + ('Thigh' if y > 215 else 'Shin' if y > 41 else 'Foot')


def split(bm):
    # Cut along edges through the narrow parts of each joint. A plane
    # through the jaw also nicks the collarbones and shoulder blades.
    groups = {}
    for face in bm.faces:
        groups.setdefault(label(*face.calc_center_median()), set()).add(face)
    for part in ('skull', 'neck'):
        faces = groups[part].copy()
        todo = [max(faces, key=lambda f: f.calc_center_median().y if part == 'skull'
                    else -abs(f.calc_center_median().x))]
        while todo:
            f = todo.pop()
            if f in faces:
                faces.remove(f)
                todo.extend(n for e in f.edges for n in e.link_faces)
        groups['chest'].update(faces)
        groups[part] -= faces
    bm.faces.index_update()
    for name, faces in groups.items():
        faces = sorted(faces, key=lambda f: f.index)
        piece = bmesh.new()
        # Copy each source vertex once, in face order.
        vertices = dict.fromkeys(v for f in faces for v in f.verts)
        verts = {v: piece.verts.new(v.co) for v in vertices}
        for face in faces:
            copy = piece.faces.new([verts[v] for v in face.verts])
            copy.material_index = face.material_index
        yield name, piece


def cap(piece):
    # Round off both sides of each cut. The overlapping knuckles let
    # the joint turn freely and become closed ends on the loose bones.
    rim = [e for e in piece.edges if e.is_boundary]
    for _ in range(3):
        bmesh.ops.smooth_vert(piece, verts=list({v for e in rim for v in e.verts}),
                              factor=.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # The boundary can be concave, so walk its actual edges.
    reverse = {}
    for edge in rim:
        loop = edge.link_loops[0]
        reverse[loop.link_loop_next.vert] = loop.vert
    while reverse:
        start = next(iter(reverse))
        ring = [start]
        while (v := reverse.pop(ring[-1])) != start:
            ring.append(v)
        center = sum((v.co for v in ring), Vector()) / len(ring)
        area = sum(((a.co - center).cross(b.co - center) for a, b in zip(ring, ring[1:] + ring[:1])), Vector())
        depth = sum((v.co - center).length for v in ring) / len(ring)
        normal = area.normalized()
        # One inset keeps the end round even on the loose arm and leg pieces.
        inset = [piece.verts.new(center.lerp(a.co, .69) + normal * (.58 * depth)) for a in ring]
        tip = piece.verts.new(center + normal * (.83 * depth))
        for i, v in enumerate(ring):
            piece.faces.new((ring[i - 1], v, inset[i], inset[i - 1]))
            piece.faces.new((inset[i - 1], inset[i], tip))
    assert all(e.is_manifold for e in piece.edges)


def fit(name, x, y, z):
    # Each part has its origin on the joint used by src/anim/skeleton.ts.
    # Return Blender coordinates (+X facing, -Y near, +Z up). Lengthen the
    # shafts between the joint knobs, leaving the ends round.
    if name == 'skull':
        return z * .133, x * .133, (y - 853) * .133
    if name == 'neck':
        return (z + 28) * .088, x * .088, (y - 700) * .565
    if name == 'chest':
        return (z + 17) * .142, x * .159, (y - 719) * .149 + 26.28
    if name == 'lowerSpine':
        # Recess the last vertebra inside the ribcage. At the start of
        # the death clip the chest pivot sits 7 px above the spine pivot.
        return (z + 20) * .127, x * .127, (y - 473) * .428 + 11.7
    if name == 'pelvis':
        return (z + 15) * .115, x * .117, (y - 385) * .131
    side = -1 if name.startswith('near') else 1
    u = abs(x)
    if name.endswith('Thigh'):
        return (z + 12) * .11, (x - 71 * side) * .11, (y - 385) * (31.8 / 170)
    if name.endswith('Shin'):
        return (z + 13) * .11, (x - 71 * side) * .11, (y - 215) * (29.65 / 174)
    if name.endswith('Foot'):
        return (z + 15) * .095, (x - 72 * side) * .095, y * .11 - 1.65
    if name.endswith('UpperArm'):
        length = (u - 105) * .145 + 22.635 * min(1, max(0, (u - 132) / 66))
        return (z + 15) * .131, side * length, (y - 719) * .131
    if name.endswith('Forearm'):
        length = (u - 232) * .15 + 8.1 * min(1, max(0, (u - 266) / 64))
        return (z + 16) * .143, side * length, (y - 719) * .143
    # The source T-pose has flat hands. Turn the palm upright and curl
    # the finger rows around the vertical grip. Leave the thumb opposite.
    angle = (u - 378) * .041
    radius = 3.55 + (y - 719) * .104
    return side * radius * math.cos(angle), side * radius * math.sin(angle), -(z + 15) * .145 * side


# Local translations from the reviewed idle pose, with the limbs straight.
tree = {
    'pelvis': (None, (0, 0, 65.83)),
    'lowerSpine': ('pelvis', (0, 0, 0)),
    'chest': ('lowerSpine', (0, 0, 28.5)),
    'neck': ('chest', (0, 0, 26.28)),
    'skull': ('chest', (1, 0, 49.28)),
}
for side, sign in [('near', -1), ('far', 1)]:
    tree.update({
        side + 'UpperArm': ('chest', (0, sign * 16.5, 26.28)),
        side + 'Forearm': (side + 'UpperArm', (0, sign * 41.05, 0)),
        side + 'Hand': (side + 'Forearm', (0, sign * 25.54, 0)),
        side + 'Thigh': ('pelvis', (0, sign * 8, 0)),
        side + 'Shin': (side + 'Thigh', (0, 0, -31.8)),
        side + 'Foot': (side + 'Shin', (0, 0, -32.38)),
    })

# Triangle targets for the fitted, capped meshes. Reserve detail for the
# skull, rib cage and curled fingers. The long shafts need fewer samples.
targets = {
    'skull': 2000, 'chest': 2120, 'pelvis': 540, 'neck': 164, 'lowerSpine': 190,
    'sword': 630, 'shield': 1090,
}
for side in ('near', 'far'):
    targets.update({
        side + 'UpperArm': 220, side + 'Forearm': 176, side + 'Hand': 424,
        side + 'Thigh': 254, side + 'Shin': 250, side + 'Foot': 210,
    })


def transfer_normals(source, mesh):
    # Recover the smooth shading of the full mesh along narrow ridges.
    triangles = [tuple(t.vertices) for t in source.loop_triangles]
    coords = [v.co.copy() for v in source.vertices]
    normals = [v.normal.copy() for v in source.vertices]
    surface = BVHTree.FromPolygons(coords, triangles, all_triangles=True)
    result = []
    for v in mesh.vertices:
        point, _, index, _ = surface.find_nearest(v.co)
        a, b, c = triangles[index]
        normal = barycentric_transform(point, coords[a], coords[b], coords[c],
                                       normals[a], normals[b], normals[c])
        result.append(normal.normalized())
    mesh.normals_split_custom_set_from_vertices(result)


def landmarks(obj):
    # Preserve the gear bounds, including the two tips used by the solver.
    mesh = obj.data
    pinned = set()
    if obj.name in ('sword', 'shield'):
        for axis in range(3):
            for extreme in (min, max):
                pinned.add(extreme(mesh.vertices, key=lambda v: v.co[axis]).index)
    if obj.name == 'sword':
        # Keep a sample on each side of the centre ridge and each bevel
        # along the four broad faces, where a long highlight runs.
        rows = {}
        for v in mesh.vertices:
            x, y, z = v.co
            if 15 < z < 75 and .19 < abs(v.normal.x) < .33:
                rows.setdefault((x > 0, y > 0, int((z - 15) // 6)), []).append(v)
        for row in rows.values():
            for extreme in (min, max):
                pinned.add(extreme(row, key=lambda v: abs(v.co.x)).index)
    if obj.name == 'skull':
        # Both sockets and the nose have a dark interior. Preserve the
        # exact material boundary even where the geometry is nearly flat.
        bone, socket = set(), set()
        for f in mesh.polygons:
            (bone, socket)[f.material_index].update(f.vertices)
        pinned = bone & socket
    return pinned


def simplify(obj):
    # Collapse after fitting and capping, so error is measured in game
    # pixels and the joint ends are included in each part's allowance.
    full = obj.data.copy()
    pinned = landmarks(obj)
    reduce = obj.modifiers.new('Game mesh', 'DECIMATE')
    # Blender truncates the triangle count. Aim halfway to the next
    # integer to avoid rounding down by an extra face.
    reduce.ratio = (targets[obj.name] + .5) / tri_count([obj])
    reduce.use_collapse_triangulate = True
    if pinned:
        group = obj.vertex_groups.new(name='Free')
        group.add([v.index for v in full.vertices if v.index not in pinned], 1, 'REPLACE')
        reduce.vertex_group = group.name
        reduce.vertex_group_factor = 1
    select_only([obj])
    with _ctx():
        bpy.ops.object.modifier_apply(modifier=reduce.name)
    assert tri_count([obj]) == targets[obj.name], obj.name
    if pinned:
        obj.vertex_groups.remove(obj.vertex_groups['Free'])
        coords = {tuple(v.co) for v in obj.data.vertices}
        assert all(tuple(full.vertices[i].co) in coords for i in pinned), obj.name
    if obj.name in ('sword', 'shield'):
        # A nearby collapse can overshoot even when the extreme is pinned.
        for i in range(3):
            lo = min(v.co[i] for v in full.vertices)
            hi = max(v.co[i] for v in full.vertices)
            for v in obj.data.vertices:
                v.co[i] = max(lo, min(hi, v.co[i]))
    transfer_normals(full, obj.data)
    bpy.data.meshes.remove(full)


original = read('', ['bone', 'socket'])
assert len(original.faces) == 40000
pieces = dict(split(original))
original.free()
for name, (parent, loc) in tree.items():
    part = pieces[name]
    for v in part.verts:
        v.co = fit(name, *v.co)
    cap(part)
    mats = [bpy.data.materials['bone']]
    if name == 'skull':
        mats.append(bpy.data.materials['socket'])
    obj_from_bm(name, part, mats, body, bpy.data.objects[parent] if parent else None, loc)

for name, hand in [('sword', 'nearHand'), ('shield', 'farHand')]:
    socket = empty('socket_' + name, coll=body, parent=bpy.data.objects[hand], size=3)
    mesh = read('-' + name, ['steel', 'grip'])
    if name == 'sword':
        # Rotate the blade down in the T-pose. Its guard and tip are
        # 11.5 and 87 px up from the grip in the standalone part.
        socket.rotation_euler = (0, -math.pi, -math.pi / 2)
        for v in mesh.verts:
            x, y, z = v.co
            v.co = ((x + 387.7) * .17, (z + 11.6) * .145,
                    (658 - y) * (75.5 / 347.56 if y < 658 else 11.5 / 61) + 11.5)
    else:
        socket.rotation_euler = (0, 0, math.pi / 2)
        for v in mesh.verts:
            x, y, z = v.co
            h = y - 719
            # Shallow the bow on the source's side edges and bottom
            # to keep the shield clear of the legs at the rig's pitch.
            depth = z + 10 + .00187 * (x - 388)**2 + 60.12 * min(0, h / 466.21)**2
            v.co = ((x - 386.54) * .129, -depth * .15,
                    h * (78 / 466.21 if h < 0 else 37 / 333.42))
    obj_from_bm(name, mesh, [bpy.data.materials[m] for m in ['steel', 'grip']], gear, socket)

bpy.context.view_layer.update()
for obj in [*body.objects, *gear.objects]:
    if obj.type == 'MESH':
        simplify(obj)
        check = bmesh.new()
        check.from_mesh(obj.data)
        assert all(v.is_manifold for v in check.verts), obj.name
        assert all(e.is_contiguous for e in check.edges), obj.name
        assert check.calc_volume(signed=True) > 0, obj.name
        check.free()
assert tri_count(body.objects) + tri_count(gear.objects) <= 9802
print('Skeleton', tri_count(body.objects), tri_count(gear.objects))
bpy.data.orphans_purge(do_recursive=True)
select_only([bpy.data.objects['pelvis']])
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'skeleton.blend'), compress=True)
export_glb(str(out / 'skeleton-body.glb'), list(body.objects), vcol=False)
for obj in gear.objects:
    export_part_alone(str(out / f'skeleton-{obj.name}.glb'), obj)
