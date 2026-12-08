# Build a scripted model, take check pictures of it and export it, all in ONE execute_blender_code
# call. Use this instead of running <model>.py and export.py in two calls whenever other agents may
# be using the same Blender: between two calls another agent can replace the scene.
#
#   MODEL = 'crate'
#   SHOTS = {'/abs/path/front.png': dict(center=(0, 0, 0), direction=(0, -1, 0), scale=140)}   # optional
#   EXPORT = True                                                                             # optional
#   exec(open('/home/miklosme/github/stickarcade-3D/blender/scripts/build.py').read())
#
# SHOTS are orthographic pictures (lib.render): direction points from the model to the camera, so
# (0, -1, 0) is the game's view; scale is the picture's width in game pixels; add res=(w, h).
# EXPORT = False builds and takes the pictures only (to iterate without touching the GLBs).
_repo = globals().get('REPO', '/home/miklosme/github/stickarcade-3D')
_model = MODEL
_shots = dict(globals().get('SHOTS') or {})
_export = globals().get('EXPORT', True)
exec(open(f'{_repo}/blender/scripts/{_model}.py').read())
for _path, _kw in _shots.items():
    render(_path, **_kw)
    print('shot', _path)
if _export:
    MODEL = _model
    exec(open(f'{_repo}/blender/scripts/export.py').read())
