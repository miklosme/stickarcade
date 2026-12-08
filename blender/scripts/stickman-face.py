# Rebuild the stickman's eyes as parts the game can move (src/game/face.ts, src/game/cast-face.ts):
# a lid and a pupil for each eye, and the marks that stand in for an eye in some expressions.
# Opens blender/models/stickman/stickman.blend, replaces the eyes, saves it and exports
# stickman-body.glb. The rest of the model is left as it is. Safe to run again.
#
# Run through the Blender MCP server:
#   REPO = '<repo>'; exec(open(REPO + '/blender/scripts/stickman-face.py').read())
#
# The shapes and sizes are those of concept-art/tools/faces-stickman.ts, which drew the diagrams of
# the expression sheet (concept-art/renders/06-charsheets/charsheet-stickman-faces.webp).
#
# Every part is a child of `face` with its origin on the centre of the ball. Its local +X runs out
# through the middle of its eye at rest, its local +Z is up along the ball and its local Y lies
# along the ball sideways. So turning a part about its X tilts it, turning it about its Y or Z
# slides it over the ball, and scaling its Y and Z resizes it where it is. The marks have a scale
# of 0.001 in the file: set it to 1 to see one.
import glob
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
exec(open(f'{_repo}/blender/scripts/lib.py').read())

blend_dir = f'{_repo}/blender/models/stickman'
bpy.ops.wm.open_mainfile(filepath=f'{blend_dir}/stickman.blend')

BALL = 16.0  # radius of the face ball
EYE_YAW = 35.0  # degrees either side of straight ahead
EYE_DROP = 2.5  # game pixels below the centre
SINK = 0.12  # how far a shape's edge is set into the ball, so no gap shows
LID_H, PUPIL_H, MARK_H = 0.8, 0.45, 0.8  # how far the shapes stand out of the ball

face = bpy.data.objects['face']

# --- the old eyes: the faces of `face` that are not the ball, and parts of an earlier run
for o in [o for o in bpy.data.objects if o.parent == face]:
    bpy.data.objects.remove(o)
for m in [m for m in bpy.data.meshes if m.users == 0]:
    bpy.data.meshes.remove(m)
me = face.data
ball_slot = next(i for i, m in enumerate(me.materials) if m.name == 'face')
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != ball_slot], context='FACES')
for f in bm.faces:
    f.material_index = 0
bm.to_mesh(me)
bm.free()
ball_mat = me.materials[ball_slot]
me.materials.clear()
me.materials.append(ball_mat)

# The eyes get their own material: with the shield the body turns white and the eyes stay dark.
rubber = bpy.data.materials['rubber']
eye_mat = bpy.data.materials.get('eye')
if eye_mat:
    bpy.data.materials.remove(eye_mat)
eye_mat = rubber.copy()
eye_mat.name = 'eye'


# --- shapes, drawn flat: u to the right, v up, in game pixels around the middle of the eye
CAP = 8  # rings in a round end


def stroke(points, thick, height, steps=6, turn=15):
    """A rounded bead along a line of points: a list of rings (centre, across, half width, height)."""
    half = thick / 2
    rings = []
    pts = [Vector(p) for p in points]
    dirs = [(pts[i + 1] - pts[i]).normalized() for i in range(len(pts) - 1)]
    side = lambda d: Vector((-d.y, d.x))

    def rot(v, angle):
        c, s = math.cos(angle), math.sin(angle)
        return Vector((v.x * c - v.y * s, v.x * s + v.y * c))

    def fan(centre, a, b):
        # turn the ring about the middle of the bead from one direction to another
        angle = (math.atan2(b.y, b.x) - math.atan2(a.y, a.x) + math.pi) % (2 * math.pi) - math.pi
        n = max(1, round(abs(math.degrees(angle)) / turn))
        for k in range(1, n + 1):
            rings.append((centre, rot(a, angle * k / n)))

    # a round end is the ring turned half way round about its middle
    start = side(dirs[0])
    for k in range(CAP + 1):
        rings.append((pts[0], rot(-start, math.pi * k / CAP)))
    for i, d in enumerate(dirs):
        # a straight piece still has to follow the ball: a ring every game pixel
        n = max(1, math.ceil((pts[i + 1] - pts[i]).length))
        for k in range(1, n + 1):
            rings.append((pts[i].lerp(pts[i + 1], k / n), side(d)))
        if i + 1 < len(dirs) and d.angle(dirs[i + 1]) > math.radians(turn):
            fan(pts[i + 1], side(d), side(dirs[i + 1]))
    end = side(dirs[-1])
    for k in range(1, CAP + 1):
        rings.append((pts[-1], rot(end, math.pi * k / CAP)))
    return [(c, n, half, height) for c, n in rings], steps


def mesh_of(name, beads=(), domes=()):
    """Wrap flat shapes onto the ball. A bead is stroke()'s result. A dome is (centre, radius,
    height, half): a round bump, or with half=True only the half of it below its centre."""
    bm = bmesh.new()

    def on_ball(p, h):
        # (u, v) on the ball around +X, h above its surface
        yaw, pitch = p.x / BALL, p.y / BALL
        r = BALL + h - SINK
        return Vector((r * math.cos(pitch) * math.cos(yaw), r * math.cos(pitch) * math.sin(yaw), r * math.sin(pitch)))

    def outward(faces, toward=None):
        # the faces of one piece were made with one winding; turn them all to look away from the ball
        total = 0.0
        for f in faces:
            f.normal_update()
            total += f.normal.dot(toward or f.calc_center_median().normalized())
        if total < 0:
            for f in faces:
                f.normal_flip()

    for rings, steps in beads:
        rows = []
        for centre, across, half, height in rings:
            row = []
            for k in range(steps + 1):
                a = math.pi * k / steps
                row.append(bm.verts.new(on_ball(centre + across * half * math.cos(a), height * math.sin(a))))
            rows.append(row)
        faces = []
        for a, b in zip(rows, rows[1:]):
            for k in range(steps):
                faces.append(bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])))
        outward(faces)
    for centre, radius, height, half in domes:
        centre = Vector(centre)
        around = 14 if half else 28
        up = 5
        rows = []
        for j in range(around + (1 if half else 0)):
            b = math.pi + (math.pi if half else 2 * math.pi) * j / around
            row = []
            for k in range(up):
                a = (math.pi / 2) * k / up
                p = centre + Vector((math.cos(b), math.sin(b))) * radius * math.cos(a)
                row.append(bm.verts.new(on_ball(p, height * math.sin(a))))
            rows.append(row)
        top = bm.verts.new(on_ball(centre, height))
        faces = []
        for a, b in zip(rows, rows[1:] + ([] if half else rows[:1])):
            for k in range(up - 1):
                faces.append(bm.faces.new((a[k], b[k], b[k + 1], a[k + 1])))
            faces.append(bm.faces.new((a[-1], b[-1], top)))
        outward(faces)
        if half:
            # close the cut, which the lid covers; it looks up
            foot = bm.verts.new(on_ball(centre, 0))
            cut = []
            for row in (rows[0], rows[-1]):
                for k in range(up - 1):
                    cut.append(bm.faces.new((row[k], row[k + 1], foot)))
                cut.append(bm.faces.new((row[-1], top, foot)))
            for f in cut:
                outward([f], Vector((0, 0, 1)))
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(eye_mat)
    return mesh


def curve(fn, n=14):
    return [fn(-1 + 2 * k / n) for k in range(n + 1)]


def spiral(mirror):
    pts = []
    for k in range(41):
        t = k / 40
        a, r = t * math.pi * 3.4, 0.5 + t * 3.9
        pts.append((math.cos(a) * r * mirror, math.sin(a) * r))
    return pts


def shapes(out):
    """The parts of one eye. `out` is +1 when the outer corner of the eye is toward +u."""
    return {
        'Lid': dict(beads=[stroke([(-4.5 + 1, 0), (4.5 - 1, 0)], 2, LID_H)]),
        'Pupil': dict(domes=[((0, 0), 2.6, PUPIL_H, True)]),
        # the marks
        'Cross': dict(beads=[stroke([(-3.6, -3.6), (3.6, 3.6)], 2.2, MARK_H), stroke([(-3.6, 3.6), (3.6, -3.6)], 2.2, MARK_H)]),
        # its point is toward the nose: > <
        'Chevron': dict(beads=[stroke([(4.2 * out, 3.6), (-3.4 * out, 0), (4.2 * out, -3.6)], 2.2, MARK_H)]),
        'Spiral': dict(beads=[stroke(spiral(out), 1.5, MARK_H * 0.8)]),
        # the wide eye: a raised brow and a whole pupil under it
        'Brow': dict(beads=[stroke(curve(lambda t: (t * 3.5, 3.6 + 1.6 * (1 - t * t))), 2, LID_H)]),
        'Dot': dict(domes=[((0, -0.4), 2.1, PUPIL_H * 1.3, False)]),
    }


col = face.users_collection[0]
tris = 0
for eye, sign in (('near', -1), ('far', 1)):
    # the frame of the eye: +X out through its middle, as seen from the ball's centre
    frame = Matrix.Rotation(math.radians(sign * EYE_YAW), 4, 'Z') @ Matrix.Rotation(-math.asin(-EYE_DROP / BALL), 4, 'Y')
    # in that frame +Y (u) points to the far side for both eyes, so the outer corner is at +u for the far eye
    for part, kw in shapes(sign).items():
        mesh = mesh_of(f'{eye}{part}', **kw)
        ob = bpy.data.objects.new(f'{eye}{part}', mesh)
        col.objects.link(ob)
        ob.parent = face
        ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.matrix_local = frame
        # A mark is exported shrunk to a speck inside the ball, so the viewer and the previews show
        # the rest face. The game brings a mark back to full size when an expression needs it. Not
        # to nothing: a scale of 0 loses the part's rotation in the GLB.
        if part not in ('Lid', 'Pupil'):
            ob.scale = (0.001, 0.001, 0.001)
        tris += sum(len(p.vertices) - 2 for p in mesh.polygons)
print('eye parts:', tris, 'triangles')

bpy.ops.wm.save_as_mainfile(filepath=f'{blend_dir}/stickman.blend', compress=True)
