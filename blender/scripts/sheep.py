"""Rig the 10k material Sheep, via Blender MCP.

Set REPO to the game checkout. Run this file once to save the editable
model and export both GLBs from sheep.glb and fleece.glb in
concept-art/materials/sheep/.
"""
from pathlib import Path

exec(open(f'{REPO}/blender/scripts/lib.py').read())

sources = Path(REPO) / 'concept-art/materials/sheep'
source = globals().get('SHEEP_SOURCE', sources / 'sheep.glb')
reset()
with _ctx():
    bpy.ops.import_scene.gltf(filepath=str(source))

# The black mesh has five disconnected shells. The openings at the joins
# are exactly the boundaries of the two supplied materials.
wool = bpy.data.materials['fleece']
black = bpy.data.materials['black']
wool.name, black.name = 'wool', 'rubber'  # Cast's lighting presets
parts = collection('body')
body = empty('body', (-13.5, 0, 41.5), parts)
socket = empty('socket_fleece', coll=parts, parent=body)


def remove_source(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)


def rings(bm):
    """Traverse each open edge loop once."""
    unseen = {e for e in bm.edges if e.is_boundary}
    while unseen:
        start = min(unseen, key=lambda e: e.index).verts[0]
        v = start
        loop = []
        while True:
            loop.append(v)
            e = next(e for e in v.link_edges if e in unseen)
            unseen.remove(e)
            v = e.other_vert(v)
            if v == start:
                break
        yield loop


def inset(bm, loop, coords, mat=0):
    inner = [bm.verts.new(p) for p in coords]
    for i, v in enumerate(loop):
        bm.faces.new((loop[i-1], v, inner[i], inner[i-1])).material_index = mat
    return inner


def close(bm, loop, point, mat=0):
    pole = bm.verts.new(point)
    for i, v in enumerate(loop):
        bm.faces.new((loop[i-1], v, pole)).material_index = mat
    return pole


def part(name, bm, mats, parent, loc=(0, 0, 0), coll=parts, normals=None):
    assert all(e.is_manifold for e in bm.edges), name
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    obj = obj_from_bm(name, bm, mats, coll, parent, loc)
    if normals:
        obj.data.normals_split_custom_set_from_vertices([normals(v) for v in obj.data.vertices])
    return obj


def fleece_mesh():
    # Keep the wool material from sheep.glb. The earlier Sheep's broader
    # lobes (sheep-fleece.glb from 26f1ce9) already follow the sprite's
    # scallops and turn about the same body joint. Keep its custom normals.
    remove_source(bpy.data.objects['sheep-fleece'])
    with _ctx():
        bpy.ops.import_scene.gltf(filepath=str(sources / 'fleece.glb'))
    obj = bpy.data.objects['fleece']
    previous = obj.data.materials[0]
    obj.data.materials[0] = wool
    bpy.data.materials.remove(previous)
    for coll in obj.users_collection:
        coll.objects.unlink(obj)
    collection('fleece').objects.link(obj)
    obj.parent = socket
    return obj


def split(bm, point, normal):
    """Bisect once so both halves share the same seam."""
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                           plane_co=point, plane_no=normal, dist=1e-5)
    bm.normal_update()
    normals = {}
    for v in bm.verts:
        around = sum((e.other_vert(v).normal for e in v.link_edges), Vector()) / len(v.link_edges)
        normals[tuple(v.co)] = (around + v.normal).normalized()
    upper = bm.copy()
    for half, sign in ((upper, 1), (bm, -1)):
        remove = [v for v in half.verts if (v.co-point).dot(normal)*sign < -1e-5]
        bmesh.ops.delete(half, geom=remove, context='VERTS')
    return upper, bm, normals


# Rest pivots are in game pixels relative to the body on run frame 1.
# Each leg starts above its own knee, on the near or far side of the belly.
legs = {
    'nearBack':  (-12.5, -13.5, 13.5, 13.5),
    'farBack':   (-20.5, -13.5, 13.5, 13.5),
    'nearFront': ( 16.5, -17.0, 11.5, 12.0),
    'farFront':  ( 22.25, -13.5, 14.5, 12.5),
}


def leg_mesh(bm):
    lo = Vector(min(v.co[i] for v in bm.verts) for i in range(3))
    hi = Vector(max(v.co[i] for v in bm.verts) for i in range(3))
    center = (lo + hi) / 2
    leg = ('near' if center.y < 0 else 'far') + ('Front' if center.x > 0 else 'Back')
    x, z, thigh, shin = legs[leg]
    depth = -6 if center.y < 0 else 6
    # Fit the supplied leg to its rest length, keeping the round hoof tip.
    # The top edge was cut on the slope of the fleece. Level it inside the body.
    rim, = rings(bm)
    start = min(v.co.z for v in rim) - 0.008
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                           plane_co=(0, 0, start), plane_no=(0, 0, 1), clear_outer=True)
    rim, = rings(bm)
    height = thigh + shin + 1

    # Keep the first two pixels at the same scale as the radius, stretching
    # only the straight shaft above the rounded end.
    scale = 64
    shaft = (height - 2) / (hi.z - lo.z - 2/scale)
    for v in bm.verts:
        u, d, _ = v.co - center
        h = v.co.z - lo.z
        y = min(h*scale, 2) + max(0, h-2/scale) * shaft
        v.co = (u*scale, d*scale, y-height)
    bmesh.ops.remove_doubles(bm, verts=rim, dist=0.16)
    rim, = rings(bm)
    end = inset(bm, rim, [(v.co.x, v.co.y, 0) for v in rim])
    close(bm, end, (0, 0, 0.5))
    up, down, _ = split(bm, Vector((0, 0, -thigh)), Vector((0, 0, 1)))
    # Both knee caps extend into the next part, so the outside of a bent
    # knee stays round and the camera never sees the cut surface.
    for half, sign in ((up, -1), (down, 1)):
        edge, = rings(half)
        bmesh.ops.remove_doubles(half, verts=edge, dist=0.25)
        edge, = rings(half)
        for v in edge:
            r = math.hypot(v.co.x, v.co.y)
            v.co.x *= 1.72/r
            v.co.y *= 1.72/r
        knee = inset(half, edge, [(v.co.x*0.71, v.co.y*0.71, -thigh + sign*1.22) for v in edge])
        close(half, knee, (0, 0, -thigh + sign*1.72))
    # The far front corner slopes away where the sprite puts the leg.
    # Start it farther in and tilt the upper bone toward its standing knee.
    shift = 24.5 - x if leg == 'farFront' else 0
    for v in up.verts:
        v.co.x += min(1, -v.co.z/thigh)*shift
    for v in down.verts:
        v.co.z += thigh

    def radial(v):
        x, y, z = v.co
        if z < -shin + 1:
            return v.normal
        return Vector((x, y, max(0, z))).normalized()

    def upper_normal(v):
        x, y, z = v.co
        return Vector((x - min(1, -z/thigh)*shift, y, min(0, z+thigh))).normalized()

    parent = part(leg+'UpperLeg', up, black, body, (x, depth, z), normals=upper_normal)
    part(leg+'LowerLeg', down, black, parent, (shift, 0, -thigh), normals=radial)


def head_mesh(bm):
    # The ears are part of the skull. The back is open where the original
    # face met the wool. Round it off behind the hinge so it can turn freely.
    for v in bm.verts:
        x, y, z = v.co
        # Bring the ear roots forward to clear the rounded fleece
        # on the raised and stretched head.
        ear = min(1, max(0, (z-0.53)/0.125))
        v.co = ((x-0.39)*55 + 2.6*ear, (y-0.005)*63, (z-0.533)*63 - 0.8*ear)
    loop, = rings(bm)
    center = Vector((-8, 0, 2))
    loop = inset(bm, loop, [(-7.2, v.co.y*0.7, 2+(v.co.z-2)*0.7) for v in loop])
    close(bm, loop, center)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.25, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # The hinge and cut angle are shared with solveJaw in src/anim/sheep.ts.
    angle = math.radians(-22.8)
    along = Vector((math.cos(angle), 0, math.sin(angle)))
    normal = Vector((-math.sin(angle), 0, math.cos(angle)))
    skull, jaw, outer = split(bm, Vector(), normal)

    def shell_normal(v):
        return outer.get(tuple(v.co), v.normal)
    for half in (skull, jaw):
        rim, = rings(half)
        inner = inset(half, rim, [v.co*0.88 for v in rim])
        close(half, inner, Vector(), mat=1)
    # The material source has a closed mouth. Add the character sheet's
    # pink tongue and red lining on the inside of the new cut.
    tongue = bmesh.ops.create_uvsphere(jaw, u_segments=16, v_segments=6, radius=1)['verts']
    for v in tongue:
        x, y, z = v.co
        v.co = along*(4+3.9*x) + Vector((0, 4.5*y, 0)) + normal*(1.25*z-0.4)
        for f in v.link_faces:
            f.material_index = 2
    # create_uvsphere emits faces in an arbitrary order.
    jaw.verts.index_update()
    ordered = sorted(jaw.faces, key=lambda f: tuple(v.index for v in f.verts) if f.material_index == 2 else ())
    order = {f: i for i, f in enumerate(ordered)}
    jaw.faces.sort(key=order.get)
    mouth = material('mouth', '#d6313c', rough=0.5)
    tongue_mat = material('tongue', '#f5889c', rough=0.38)
    neck = empty('neck', (18.5, 0, -17), parts, body)
    head = part('head', skull, [black, mouth], neck, (10.5, 0, 9), normals=shell_normal)
    part('jaw', jaw, [black, mouth, tongue_mat], head, normals=shell_normal)


fleece = fleece_mesh()
source_body = bpy.data.objects['sheep-black']
shells = bmesh.new()
shells.from_mesh(source_body.data)
remove_source(source_body)
# From the experiment's +Z forward (Blender -Y) to +X forward.
for v in shells.verts:
    x, y, z = v.co
    v.co = (-y, x, z)
shells.verts.ensure_lookup_table()
remaining = set(shells.verts)
while remaining:
    todo = [min(remaining, key=lambda v: v.index)]
    island = set()
    while todo:
        v = todo.pop()
        if v in island:
            continue
        island.add(v)
        todo.extend(e.other_vert(v) for e in v.link_edges)
    remaining -= island
    component = shells.copy()
    bmesh.ops.delete(component, geom=[v for v in component.verts if shells.verts[v.index] not in island], context='VERTS')
    if min(v.co.z for v in island) > 0.4:
        head_mesh(component)
    else:
        leg_mesh(component)
shells.free()

# Recover the cost of the new internal surfaces from the large wool lobes.
# Keep the original editable surface in the .blend.
modifier = fleece.modifiers.new('10k export', 'DECIMATE')
modifier.ratio = (10000 - tri_count(parts.objects)) / tri_count([fleece])
bpy.context.view_layer.update()
select_only([body])
folder = save_blend('sheep')
Path(folder, 'sheep.blend1').unlink(missing_ok=True)
export_glb(f'{folder}/sheep-body.glb', list(parts.objects))
export_part_alone(f'{folder}/sheep-fleece.glb', fleece)
evaluated = fleece.evaluated_get(bpy.context.evaluated_depsgraph_get())
print('Body', tri_count(parts.objects), 'Fleece', tri_count([evaluated]))
