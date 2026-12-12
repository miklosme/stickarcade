"""Fit the material Octopus to s_oct_stand and skin its separate tentacle.

Run in one Blender MCP execute_blender_code call with REPO set to this checkout
using the two source GLBs in concept-art/materials/octopus.
"""
from math import atan2, cos, pi, sin
from pathlib import Path

exec(open(f'{REPO}/blender/scripts/lib.py').read())

source = Path(REPO) / 'concept-art/materials/octopus'
dest = Path(REPO) / 'blender/models/octopus'
reset()
for path in ('octopus.glb', 'octopus-tentacle.glb'):
    # Join the vertices split at UV seams. The UVs stay on the face corners.
    bpy.ops.import_scene.gltf(filepath=str(source / path), merge_vertices=True)

dome = bpy.data.objects['octopus-blue']
caps = bpy.data.objects['octopus-eye']
tentacle = bpy.data.objects['tentacle-blue']
jelly = dome.data.materials[0]
jelly.name = 'jelly'
tentacle.data.materials[0] = jelly
caps.data.materials[0].name = 'eyeWhite'


body = collection('body')
gear = collection('tentacle')


def part(name, obj, parent, group=body):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    group.objects.link(obj)
    obj.name = name
    if obj.data:
        obj.data.name = name
    obj.parent = parent


def finish(mesh, bm, normals):
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    assert all(e.is_contiguous for e in bm.edges)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(normals)


base = empty('base', (-2, 0, 0), body)
part('dome', dome, base)
height = max(v.co.z for v in dome.data.vertices)
dome.data.transform(Matrix.Scale(85 / height, 4))
bm = bmesh.new()
bm.from_mesh(dome.data)
# Keep the original smooth normals outside the two sockets. The normals at
# their rims belonged to the joined surface, so moving the eyes would leave
# a dimple even after closing the holes.
corners = dome.data.corner_normals
original = {v: corners[next(iter(v.link_loops)).index].vector.copy() for v in bm.verts}
# Spend the triangles for the eye backs on the eyes instead of the underside.
floor = [v for v in bm.verts if v.co.z < 2 and v.co.xy.length < 35.2]
bmesh.ops.dissolve_verts(bm, verts=floor)
holes = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])['faces']
assert len(holes) == 2
bmesh.ops.poke(bm, faces=holes)
normals = []
for v in bm.verts:
    p = v.co
    # Quadratic fit to the intact dome between heights 34 and 50.
    dz = p.z - 41.5
    distance = Vector((abs(p.x) - 27, p.y + 22.25, dz)).length
    blend = min(1, max(0, (10 - distance) / 3))
    normal = original.get(v, Vector((0, 0, 1)))
    # Set the contact patch level with the sprite origin.
    if p.z < 4:
        p.z = max(0, (p.z - 1) * 4 / 3)
    if blend:
        radial = p.xy.normalized()
        p.xy = p.xy.lerp(radial * (36.14 - .14 * dz - .005 * dz**2), blend)
        slope = Vector((*radial, .14 + .01 * dz)).normalized()
        normal = normal.lerp(slope, blend).normalized()
    normals.append(normal)
finish(dome.data, bm, normals)

# Simplify the smooth dome alone. Keep the 720 eye triangles, pupil UVs and
# all 1,776 skinned tentacle triangles intact within the 8,336 triangle limit.
reduce = dome.modifiers.new('Game mesh', 'DECIMATE')
reduce.ratio = (5840 + .5) / tri_count([dome])
reduce.use_collapse_triangulate = True
# Keep the flat contact patch and crown at the heights used by the pose solver.
free = dome.vertex_groups.new(name='Dome sides')
free.add([v.index for v in dome.data.vertices if 4 < v.co.z < 84], 1, 'REPLACE')
reduce.vertex_group = free.name
bpy.context.view_layer.update()

# Both eyes use the embedded atlas. Their fronts are the original textured
# shells, each centred on its fitted ball with the pupil along local +X.
eyes = empty('eyes', (0, 0, 42.25), body, base)
# Project the idle frame's eye positions onto the actual surface just as
# the clip baker does. The rotation halfway between them is the gaze.
centers = [dome.ray_cast((x, -100, z), (0, 1, 0))[1] for x, z in ((-14.2, 42.6), (35.3, 41.9))]
eyes.rotation_euler.z = sum(atan2(p.y, p.x) for p in centers) / 2
for sign, name, point in zip((-1, 1), ('nearEye', 'farEye'), centers):
    eye = caps.copy()
    eye.data = caps.data.copy()
    part(name, eye, eyes)
    eye.location = eyes.rotation_euler.to_matrix().transposed() @ (point - eyes.location)
    bm = bmesh.new()
    bm.from_mesh(eye.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if sign * v.co.x < 0], context='VERTS')
    center = Vector((sign * 27, -22.25, 41.6))
    forward = Matrix.Rotation(-atan2(center.y, center.x), 3, 'Z')
    for v in bm.verts:
        v.co = forward @ (v.co * 85 - center)
    # Continue the white surface around the back so the cap can turn freely.
    # Sample plain white in the gap between the two patches of pupil detail.
    uv = bm.loops.layers.uv.active
    boundary = [e for e in bm.edges if e.is_boundary]
    pole = bm.verts.new((-5.2, 0, 0))
    rings = {}
    for e in boundary:
        for v in e.verts:
            if v not in rings:
                direction = v.co.yz.normalized()
                rings[v] = [v] + [
                    bm.verts.new((-5.2 * sin(a), *(direction * (5.2 * cos(a)))))
                    for a in (pi / 6, pi / 3)
                ]
        loop = e.link_loops[0]
        a, b = rings[loop.link_loop_next.vert], rings[loop.vert]
        for corners in [(a[i], b[i], b[i + 1], a[i + 1]) for i in range(2)] + [(a[2], b[2], pole)]:
            for loop in bm.faces.new(corners).loops:
                loop[uv].uv = (.5, .5)
    finish(eye.data, bm, [v.co.normalized() for v in bm.verts])
bpy.data.objects.remove(caps, do_unlink=True)

socket = empty('socket_tentacle', (64.5, 0, 0), body, base)
armature = bpy.data.objects.new('tentacleRig', bpy.data.armatures.new('tentacleRig'))
part('tentacleRig', armature, socket, gear)
part('tentacle', tentacle, armature, gear)
low, high = min(v.co.z for v in tentacle.data.vertices), max(v.co.z for v in tentacle.data.vertices)
tentacle.data.transform(Matrix.Scale(110 / (high - low), 4) @ Matrix.Rotation(pi / 2, 4, 'Z')
                        @ Matrix.Translation((0, .73, -low)))
length = 110 / 6
with _ctx():
    select_only([armature])
    bpy.ops.object.mode_set(mode='EDIT')
    previous = None
    groups = []
    for i in range(6):
        name = 'tentacleRoot' if i == 0 else f'tentacle{i}'
        bone = armature.data.edit_bones.new(name)
        bone.head = (0, 0, i * length)
        bone.tail = (0, 0, (i + 1) * length)
        bone.parent = previous
        bone.use_connect = previous is not None
        previous = bone
        groups.append(tentacle.vertex_groups.new(name=name))
    bpy.ops.object.mode_set(mode='OBJECT')
for v in tentacle.data.vertices:
    # Each joint is a section of the tentacle. The clip turns that section
    # along the tangent and blends it into the next. The last carries the tip.
    at = min(5, max(0, v.co.z / length))
    i = int(at)
    groups[i].add([v.index], 1 - (at - i), 'REPLACE')
    if at > i:
        groups[i + 1].add([v.index], at - i, 'REPLACE')
tentacle.modifiers.new('tentacleRig', 'ARMATURE').object = armature


export_glb(str(dest / 'octopus-body.glb'), list(body.objects))
armature.parent = None
export_glb(str(dest / 'octopus-tentacle.glb'), list(gear.objects))
armature.parent = socket
select_only([base])
save_blend('octopus')
(dest / 'octopus.blend1').unlink(missing_ok=True)
