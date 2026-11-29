"""
Close-up preview of a unit model with the game's camera and lights, for judging the model at a size you can see.

  blender models/trooper_helios.blend --background --python tools/blender/preview.py -- --out preview.png [--action walk --frame 5]

Renders the model from three game directions (away-right, east, toward the camera) side by side, 4x sprite size.
"""
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = dict(out='preview.png', action=None, frame=None, size=480)
for i, a in enumerate(argv):
    if a.startswith('--') and i + 1 < len(argv): opt[a[2:]] = argv[i + 1]
size = int(opt['size'])
sys.argv = [sys.argv[0], '--']  # render_sprites helpers parse argv; keep them quiet
here = os.path.dirname(os.path.abspath(__file__))
ns = {'__name__': 'render_sprites_lib'}
src = open(os.path.join(here, 'render_sprites.py'), encoding='utf-8').read().replace('\nmain()\n', '\n')
exec(compile(src, 'render_sprites.py', 'exec'), ns)

scene = bpy.context.scene
model = [ob for ob in scene.objects if ob.type not in ('CAMERA', 'LIGHT')]
rig = next((ob for ob in model if ob.type == 'ARMATURE'), None)
if rig and opt['action']:
    act = bpy.data.actions.get(opt['action'])
    if act:
        rig.animation_data_create(); rig.animation_data.action = act
        scene.frame_set(int(opt['frame'] or act.frame_range[0]))
pivot = bpy.data.objects.new('SpritePivot', None); scene.collection.objects.link(pivot)
for ob in model:
    if ob.parent is None:
        mw = ob.matrix_world.copy(); ob.parent = pivot; ob.matrix_world = mw
lo, hi = ns['mesh_bounds'](model)
extent = max(hi.x - lo.x, hi.y - lo.y, (hi.z - lo.z) * 1.2)
cam_data = bpy.data.cameras.new('SpriteCam'); cam_data.type = 'ORTHO'; cam_data.ortho_scale = extent * 1.25
cam = bpy.data.objects.new('SpriteCam', cam_data); scene.collection.objects.link(cam)
E = ns['ELEV']; cz = (lo.z + hi.z) / 2
cam.location = (0, -50 * math.cos(E), 50 * math.sin(E) + cz); cam.rotation_euler = (math.pi / 2 - E, 0, 0); scene.camera = cam
ns['standard_lights'](scene) if 'standard_lights' in ns else None
ns['pick_engine'](scene, 'cycles', 48)
r = scene.render; r.resolution_x = r.resolution_y = size; r.film_transparent = False
try: scene.view_settings.view_transform = 'Standard'
except Exception: pass
bpy.ops.mesh.primitive_plane_add(size=200); ground = bpy.context.active_object
gm = bpy.data.materials.new('Ground')
if getattr(gm, 'node_tree', None) is None: gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.045, 0.04, 1); ground.data.materials.append(gm)
tiles = []
for i, h in enumerate((-0.6, 0.0, 1.2)):
    pivot.rotation_euler = (0, 0, -h)
    r.filepath = os.path.join(bpy.app.tempdir, f'pv{i}.png'); bpy.ops.render.render(write_still=True)
    tiles.append(r.filepath)
import numpy as np
row = []
for t in tiles:
    im = bpy.data.images.load(t); px = np.empty(size * size * 4, dtype=np.float32); im.pixels.foreach_get(px); row.append(px.reshape(size, size, 4))
out = bpy.data.images.new('Preview', size * 3, size, alpha=True); out.pixels.foreach_set(np.concatenate(row, axis=1).ravel())
out.filepath_raw = os.path.abspath(opt['out']); out.file_format = 'PNG'; out.save()
print('preview:', out.filepath_raw)
