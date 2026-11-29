"""
VOIDFRONT sprite renderer for Blender (3.6 LTS – 4.x).

Renders a 3D model into the exact frames the game's sprite sheets expect, using the camera
the game uses (orthographic, 35.5° down, light from the upper left). The output is one PNG
per frame, named like  walk_d0_f0.png. Drop the whole folder onto sprite-lab.html to pack it
into a sheet and use it in game.

Usage (from a terminal; the model's .blend file first):

  blender trooper.blend --background --python tools/blender/render_sprites.py -- --type infantry --out renders/trooper_helios

Try it with no model at all (builds a simple test trooper or tank):

  blender --background --python tools/blender/render_sprites.py -- --demo infantry --out renders/demo_trooper

Options (after the lone "--"):
  --type      infantry | walker | tank | turret | gunship | shadow   (which sheet to render)
  --out       output folder for the frames
  --actions   map sheet animations to your action names, e.g.  walk=Run,shoot=Fire,die=Death
              (by default an action with the same name as the animation is used: walk, shoot, die, move, aim, fire, fly)
  --rig       the object that plays the actions (default: the first armature, else the first animated object)
  --only      render only objects whose name matches (glob, comma separated), e.g. "Turret*" for the turret sheet
  --hide      hide objects whose name matches, e.g. "Turret*" for the tank hull sheet
  --forward   which way the model faces: +X (default), -X, +Y, -Y
  --ppu       pixels per Blender unit (default: fit the model to the size the game expects)
  --scale     1 (default), 2 or 3 – render a hi-res sheet; the sprite lab detects it on import
  --engine    cycles (default, includes a soft ground shadow) | eevee | workbench
  --samples   Cycles samples (default 32)
  --no-light  keep your own lights instead of adding the standard sun
  --demo      infantry | tank – build a test model instead of using the open file
  --sheet     also pack the frames into a finished sheet and register it in the game, e.g.  --sheet trooper_helios
              (writes sprites/<name>.png and updates sprites/manifest.js; --sprites <folder> if not run from the project)

Model conventions:
  - The model's origin is where it touches the ground (between the feet / centre of the footprint), at z = 0.
  - Gunships: any height is fine; the body is centred on the ground origin (the game adds altitude) and the
    shadow sheet is cast from just above the ground.
  - Tanks: render the hull sheet with --hide "Turret*" and the turret sheet with --type turret --only "Turret*".
"""
import bpy, sys, os, math, fnmatch
from mathutils import Vector

# ---------------- the sheet spec (must match js/war/sprites.js) ----------------
SPEC = {
    'infantry': dict(fw=128, fh=136, ax=64, ay=92, dirs=8, angle='screen', anims=[('walk', 8, True), ('shoot', 3, False), ('die', 6, False)], fit=('height', 60)),
    # every model is built at real size in metres and drawn at one shared scale: 33 px per metre (troopers ~60 px tall)
    'walker':   dict(fw=360, fh=320, ax=180, ay=260, dirs=8, angle='screen', anims=[('walk', 6, True), ('shoot', 2, False)], fit=('ppu', 33)),
    'tank':     dict(fw=360, fh=320, ax=180, ay=200, dirs=16, angle='ground', anims=[('move', 4, True)], fit=('ppu', 33)),
    'turret':   dict(fw=360, fh=320, ax=180, ay=200, dirs=16, angle='ground', anims=[('aim', 1, True), ('fire', 2, False)], fit=('ppu', 33)),
    'gunship':  dict(fw=540, fh=400, ax=270, ay=200, dirs=16, angle='ground', anims=[('fly', 2, True)], fit=('ppu', 33)),
    'shadow':   dict(fw=540, fh=340, ax=270, ay=170, dirs=16, angle='ground', anims=[('shadow', 1, True)], fit=('ppu', 33)),
    # buildings: one fixed 3/4 angle (heading 35 deg) and a lights-only pass; drawn 1:1 in the game's pixel space
    'structure': dict(fw=560, fh=440, ax=280, ay=330, dirs=1, fixed=math.radians(35), angle='ground', anims=[('base', 1, True), ('lights', 1, True)], fit=('ppu', 33)),
    'prop':     dict(fw=160, fh=128, ax=80, ay=84, dirs=16, angle='ground', anims=[('base', 1, True)], fit=('ppu', 33)),
}
BAKE = {'structure': 1, 'prop': 1, 'infantry': 1.6, 'walker': 1, 'tank': 1, 'turret': 1, 'gunship': 1, 'shadow': 1}
TILT = 0.58                                  # the game squashes ground depth to 0.58
ELEV = math.asin(TILT)                       # → camera 35.5° above the ground


# ---------------- arguments ----------------
def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = dict(sheet=None, sprites='sprites', type=None, out=None, actions='', rig=None, only='', hide='', forward='+X', ppu=None, scale=1, engine='cycles', samples=32, light=True, demo=None)
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--no-light': o['light'] = False; i += 1; continue
        if not a.startswith('--') or i + 1 >= len(argv): sys.exit(f'render_sprites: bad option {a!r}')
        key, val = a[2:], argv[i + 1]
        if key not in o: sys.exit(f'render_sprites: unknown option --{key}')
        o[key] = val; i += 2
    if o['demo']: o['type'] = o['type'] or o['demo']
    if o['type'] not in SPEC: sys.exit('render_sprites: --type must be one of ' + ', '.join(SPEC))
    if not o['out']: sys.exit('render_sprites: --out <folder> is required')
    o['scale'] = float(o['scale']); o['samples'] = int(o['samples'])
    o['ppu'] = float(o['ppu']) if o['ppu'] else None
    o['actions'] = dict(p.split('=', 1) for p in o['actions'].split(',') if '=' in p)
    return o


# ---------------- directions ----------------
def stored_dirs(spec):
    """(index, model heading in radians) for every stored direction: d0 faces away, then clockwise via east to facing the camera."""
    n = spec['dirs']
    if n == 1: return [(0, spec.get('fixed', 0.0))]
    out = []
    for k in range(n // 2 + 1):
        a = -math.pi / 2 + k * 2 * math.pi / n
        # troopers/walker aim on screen; turn that into a heading on the ground
        h = math.atan2(math.sin(a) / TILT, math.cos(a)) if spec['angle'] == 'screen' else a
        out.append((k, h))
    return out


def forward_angle(f):
    return {'+X': 0.0, '-X': math.pi, '+Y': math.pi / 2, '-Y': -math.pi / 2}.get(f.upper(), 0.0)


# ---------------- scene helpers ----------------
def demo_model(kind):
    """A tiny test model so the pipeline can be tried without art: a trooper with walk/shoot/die, or a tank."""
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
    def mat(name, rgb, emit=0.0):
        m = bpy.data.materials.new(name)
        if getattr(m, 'node_tree', None) is None: m.use_nodes = True  # always on in Blender 5+
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            b.inputs['Base Color'].default_value = (*rgb, 1)
            if emit and 'Emission Strength' in b.inputs:
                key = 'Emission Color' if 'Emission Color' in b.inputs else 'Emission'
                b.inputs[key].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
        return m
    armor, accent, dark, glow = mat('Armor', (0.55, 0.5, 0.45)), mat('Accent', (1.0, 0.45, 0.05)), mat('Dark', (0.05, 0.05, 0.06)), mat('Visor', (1, 0.8, 0.4), 4)
    def part(op, name, loc, scale, m, parent, **kw):
        op(location=loc, **kw); ob = bpy.context.active_object; ob.name = name; ob.scale = scale
        ob.data.materials.append(m); ob.parent = parent; return ob
    rig = bpy.data.objects.new('DemoRig', None); bpy.context.scene.collection.objects.link(rig)
    if kind == 'tank':
        part(bpy.ops.mesh.primitive_cube_add, 'Hull', (0, 0, 0.45), (2.2, 1.3, 0.35), armor, rig)
        part(bpy.ops.mesh.primitive_cube_add, 'TrackL', (0, 1.25, 0.3), (2.3, 0.3, 0.3), dark, rig)
        part(bpy.ops.mesh.primitive_cube_add, 'TrackR', (0, -1.25, 0.3), (2.3, 0.3, 0.3), dark, rig)
        part(bpy.ops.mesh.primitive_cylinder_add, 'Turret', (-0.2, 0, 1.0), (0.8, 0.8, 0.25), accent, rig)
        part(bpy.ops.mesh.primitive_cube_add, 'TurretBarrel', (1.4, 0, 1.0), (1.2, 0.12, 0.12), dark, rig)
        return rig
    part(bpy.ops.mesh.primitive_cube_add, 'LegL', (0, 0.15, 0.4), (0.12, 0.1, 0.4), dark, rig)
    part(bpy.ops.mesh.primitive_cube_add, 'LegR', (0, -0.15, 0.4), (0.12, 0.1, 0.4), dark, rig)
    part(bpy.ops.mesh.primitive_cube_add, 'Body', (0, 0, 1.15), (0.22, 0.32, 0.38), armor, rig)
    part(bpy.ops.mesh.primitive_uv_sphere_add, 'Pad', (0.05, -0.36, 1.4), (0.16, 0.16, 0.14), accent, rig)
    part(bpy.ops.mesh.primitive_uv_sphere_add, 'Head', (0, 0, 1.7), (0.2, 0.2, 0.2), armor, rig)
    part(bpy.ops.mesh.primitive_cube_add, 'Visor', (0.17, 0, 1.72), (0.05, 0.14, 0.05), glow, rig)
    part(bpy.ops.mesh.primitive_cube_add, 'Gun', (0.45, -0.2, 1.15), (0.45, 0.05, 0.07), dark, rig)
    # object-level actions on the rig: walk bob, shoot kick, die fall
    def action(name, keys):
        rig.animation_data_create(); rig.animation_data.action = None
        for frame, loc, roty in keys:
            rig.location = loc; rig.rotation_euler = (0, roty, 0)
            rig.keyframe_insert('location', frame=frame); rig.keyframe_insert('rotation_euler', frame=frame)
        act = rig.animation_data.action; act.name = name; act.use_fake_user = True
    action('walk', [(1, (0, 0, 0), 0), (5, (0, 0, 0.08), 0), (9, (0, 0, 0), 0), (13, (0, 0, 0.08), 0), (17, (0, 0, 0), 0)])
    action('shoot', [(1, (-0.08, 0, 0), 0), (3, (-0.03, 0, 0), 0), (5, (0, 0, 0), 0)])
    action('die', [(1, (0, 0, 0), 0), (6, (0, 0, 0.15), math.radians(-50)), (12, (0, 0, 0.3), math.radians(-88))])
    rig.animation_data.action = None; rig.location = (0, 0, 0); rig.rotation_euler = (0, 0, 0)
    return rig


def mesh_bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for ob in objs:
        if ob.type != 'MESH': continue
        ev = ob.evaluated_get(dg)
        for c in ev.bound_box:
            p = ev.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi


def standard_lights(scene):
    """Key sun high in the upper left (compact ground shadows like the game's), a cool fill and a rim light
    from behind so silhouettes read against the dark ground, plus soft ambient."""
    for ob in scene.objects:
        if ob.type == 'LIGHT': ob.hide_render = True
    def sun(name, d, energy, shadow=True, angle=12, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, 'SUN'); ld.energy = energy; ld.color = color
        try: ld.use_shadow = shadow; ld.angle = math.radians(angle)
        except Exception: pass
        ob = bpy.data.objects.new(name, ld); scene.collection.objects.link(ob)
        ob.rotation_euler = Vector(d).normalized().to_track_quat('-Z', 'Y').to_euler()
        return ob
    sun('SpriteKey', (0.55, -0.35, -1.6), 5.5, color=(1.0, 0.96, 0.9))
    sun('SpriteFill', (-0.6, 0.3, -0.5), 1.4, shadow=False, angle=30, color=(0.75, 0.85, 1.0))
    sun('SpriteRim', (0.3, -1.0, -0.4), 2.2, shadow=False, angle=20)  # from behind, toward the camera
    if scene.world is None: scene.world = bpy.data.worlds.new('SpriteWorld')
    try:
        if getattr(scene.world, 'node_tree', None) is None: scene.world.use_nodes = True
        bg = scene.world.node_tree.nodes.get('Background')
        if bg: bg.inputs[0].default_value = (0.16, 0.17, 0.2, 1); bg.inputs[1].default_value = 1.0
    except Exception: pass


def pick_engine(scene, name, samples):
    items = bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items.keys()
    if name == 'eevee':
        scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in items else 'BLENDER_EEVEE'
    elif name == 'workbench':
        scene.render.engine = 'BLENDER_WORKBENCH'
    else:
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = samples
        try: scene.cycles.use_denoising = True
        except Exception: pass
    return scene.render.engine


def main():
    o = parse_args()
    spec = SPEC[o['type']]
    scene = bpy.context.scene
    if o['demo']: demo_model('tank' if o['demo'] in ('tank', 'turret') else 'infantry')

    # what to render
    pats_only = [p for p in o['only'].split(',') if p]; pats_hide = [p for p in o['hide'].split(',') if p]
    match = lambda name, pats: any(fnmatch.fnmatch(name, p) for p in pats)
    model = [ob for ob in scene.objects if ob.type not in ('CAMERA', 'LIGHT') and not ob.name.startswith('Sprite')]
    for ob in model:
        hidden = (pats_only and not match(ob.name, pats_only) and ob.type == 'MESH') or match(ob.name, pats_hide)
        ob.hide_render = bool(hidden)
    visible = [ob for ob in model if not ob.hide_render]

    # a pivot at the ground origin turns the whole model for each direction (animations stay untouched)
    pivot = bpy.data.objects.new('SpritePivot', None); scene.collection.objects.link(pivot)
    for ob in model:
        if ob.parent is None:
            mw = ob.matrix_world.copy(); ob.parent = pivot; ob.matrix_world = mw

    # animation source
    rig = bpy.data.objects.get(o['rig']) if o['rig'] else None
    if not rig: rig = next((ob for ob in model if ob.type == 'ARMATURE'), None)
    if not rig: rig = next((ob for ob in model if ob.animation_data), None)
    if not rig and o['demo']: rig = bpy.data.objects.get('DemoRig')

    # size: fit the model to the size the game draws it at, unless --ppu is given
    # hull and turret sheets must share one scale, so tanks are always sized by the whole model
    lo, hi = mesh_bounds(model if o['type'] in ('tank', 'turret') else visible)
    if o['ppu']: ppu = o['ppu']
    else:
        kind, target = spec['fit']
        if kind == 'ppu': size = 1.0   # fixed scale: ppu = target
        elif kind == 'height': size = max(1e-3, (hi.z - min(0.0, lo.z)) * math.cos(ELEV))
        else: size = max(1e-3, hi.x - lo.x, hi.y - lo.y)
        ppu = target / size
    # the game adds a gunship's altitude itself: centre the body on the ground origin; shadows cast from just above the ground
    if o['type'] == 'gunship': pivot.location.z = -(lo.z + hi.z) / 2
    if o['type'] == 'shadow': pivot.location.z = 0.05 - lo.z
    S = o['scale']
    fw, fh, ax, ay = round(spec['fw'] * S), round(spec['fh'] * S), spec['ax'] * S, spec['ay'] * S
    ppu *= S

    # orthographic camera, 35.5° down, looking north; the ground origin lands on the anchor pixel
    cam_data = bpy.data.cameras.new('SpriteCam'); cam_data.type = 'ORTHO'
    big = max(fw, fh)
    cam_data.sensor_fit = 'AUTO'
    cam_data.ortho_scale = big / ppu
    cam_data.shift_x = (fw / 2 - ax) / big
    cam_data.shift_y = (ay - fh / 2) / big
    cam_data.clip_start = 0.01; cam_data.clip_end = 1000
    cam = bpy.data.objects.new('SpriteCam', cam_data); scene.collection.objects.link(cam)
    dist = 50.0
    cam.location = (0, -dist * math.cos(ELEV), dist * math.sin(ELEV))
    cam.rotation_euler = (math.pi / 2 - ELEV, 0, 0)
    scene.camera = cam

    if o['light']: standard_lights(scene)

    # render settings: transparent PNGs at exactly the cell size
    engine = pick_engine(scene, o['engine'], o['samples'])
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = fw, fh, 100
    r.film_transparent = True
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
    try: r.filter_size = 1.0
    except Exception: pass
    try: scene.view_settings.view_transform = 'Standard'
    except Exception: pass

    # soft ground shadow (Cycles shadow catcher); the shadow sheet renders only the shadow
    catcher = None
    if engine == 'CYCLES' and o['type'] in ('infantry', 'walker', 'tank', 'shadow', 'structure', 'prop'):
        bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
        catcher = bpy.context.active_object; catcher.name = 'SpriteShadowCatcher'
        try: catcher.is_shadow_catcher = True
        except Exception: print('render_sprites: this Blender has no shadow catcher; rendering without ground shadow'); catcher.hide_render = True
        if o['type'] == 'shadow':
            for ob in visible:
                try: ob.visible_camera = False
                except Exception: pass

    out_dir = bpy.path.abspath(o['out']) if o['out'].startswith('//') else os.path.abspath(o['out'])
    os.makedirs(out_dir, exist_ok=True)
    f0 = forward_angle(o['forward'])
    total, missing = 0, []
    print(f'render_sprites: {o["type"]} · cell {fw}x{fh} · anchor {ax:.0f},{ay:.0f} · {ppu:.1f} px/unit · {engine}')

    # light strips: objects named Light*. Base pass shows them switched off; the 'lights' pass renders only them, in white
    lights = [ob for ob in visible if ob.name.startswith('Light')]
    if lights:
        def flat(name, rgb, emit):
            m = bpy.data.materials.new(name)
            if getattr(m, 'node_tree', None) is None: m.use_nodes = True
            b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 0.4
            if emit:
                k = 'Emission Color' if 'Emission Color' in b.inputs else 'Emission'
                b.inputs[k].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
            return m
        lit_off, lit_on = flat('LightOff', (0.06, 0.065, 0.07), 0), flat('LightOn', (1, 1, 1), 6)
    def set_lights(on):
        for ob in lights:
            for i in range(len(ob.material_slots)): ob.material_slots[i].material = lit_on if on else lit_off
        for ob in visible:
            if ob not in lights:
                try: ob.is_holdout = on
                except Exception: pass
        if catcher is not None: catcher.hide_render = on

    for anim, frames, loop in spec['anims']:
        if lights or anim == 'lights': set_lights(anim == 'lights')
        act_name = o['actions'].get(anim, anim)
        act = next((a for a in bpy.data.actions if a.name.lower() == act_name.lower()), None)
        if rig is not None and rig.animation_data is None: rig.animation_data_create()
        if act and rig is not None:
            rig.animation_data.action = act
            # Blender 4.4+ (slotted actions): make sure a slot is picked
            ad = rig.animation_data
            if getattr(ad, 'action_slot', 1) is None and getattr(act, 'slots', None):
                try: ad.action_slot = act.slots[0]
                except Exception: pass
            start, end = act.frame_range
        else:
            if rig is not None and rig.animation_data: rig.animation_data.action = None
            start = end = scene.frame_current
            if frames > 1 and o['type'] not in ('structure', 'prop'): missing.append(act_name)
        for f in range(frames):
            # loops skip the last key (it equals the first); one-shots end on their last key
            t = start + (end - start) * (f / frames if loop else (f / max(1, frames - 1)))
            scene.frame_set(int(math.floor(t)), subframe=t - math.floor(t))
            for k, h in stored_dirs(spec):
                # game heading h (0 = east, positive = toward the camera) → world angle -h
                pivot.rotation_euler = (0, 0, -h - f0)
                r.filepath = os.path.join(out_dir, f'{anim}_d{k}_f{f}.png')
                bpy.ops.render.render(write_still=True)
                total += 1
    print(f'render_sprites: wrote {total} frames to {out_dir}')
    if missing: print('render_sprites: no action found for ' + ', '.join(sorted(set(missing))) + ' – those frames show the rest pose (map names with --actions)')
    if o['sheet']: pack_sheet(o, spec, out_dir, fw, fh, ax, ay, S)
    else: print('render_sprites: next, drop the folder\'s PNGs onto sprite-lab.html (pick the right unit first)')


def pack_sheet(o, spec, out_dir, fw, fh, ax, ay, S):
    """Assemble the frames into the sheet layout the game reads, and register it in sprites/manifest.js as real art."""
    import numpy as np, json, re, time
    stored = spec['dirs'] // 2 + 1
    cols = max(fr for _, fr, _ in spec['anims']); rows = stored * len(spec['anims'])
    W, H = cols * fw, rows * fh
    sheet = np.zeros((H, W, 4), dtype=np.float32)
    for ai, (anim, frames, _) in enumerate(spec['anims']):
        for k in range(stored):
            for f in range(frames):
                img = bpy.data.images.load(os.path.join(out_dir, f'{anim}_d{k}_f{f}.png'))
                px = np.empty(fw * fh * 4, dtype=np.float32); img.pixels.foreach_get(px)
                px = np.flipud(px.reshape(fh, fw, 4))          # Blender stores rows bottom-up
                r = ai * stored + k
                sheet[r * fh:(r + 1) * fh, f * fw:(f + 1) * fw] = px
                bpy.data.images.remove(img)
    out = bpy.data.images.new('VoidfrontSheet', W, H, alpha=True)
    out.pixels.foreach_set(np.flipud(sheet).ravel())
    sprites = os.path.abspath(o['sprites']); os.makedirs(sprites, exist_ok=True)
    name = re.sub(r'[^a-z0-9_-]', '', o['sheet'].lower())
    path = os.path.join(sprites, name + '.png')
    out.filepath_raw = path; out.file_format = 'PNG'; out.save()
    # manifest.js holds JSON after "BB.SPRITES = "
    man_path = os.path.join(sprites, 'manifest.js')
    data = {'version': 1, 'sheets': {}}
    if os.path.exists(man_path):
        m = re.search(r'BB\.SPRITES\s*=\s*(\{.*\})\s*;', open(man_path, encoding='utf-8').read(), re.S)
        if m:
            try: data = json.loads(m.group(1))
            except Exception: print('render_sprites: manifest.js could not be read; writing a new one')
    entry = {'file': name + '.png', 'baked': False, 'v': int(time.time() * 1000)}
    if S != 1: entry['layout'] = {'fw': fw, 'fh': fh, 'ax': ax, 'ay': ay, 'bake': BAKE[o['type']] * S}
    data.setdefault('sheets', {})[name] = entry
    with open(man_path, 'w', encoding='utf-8') as f_:
        f_.write('// Written by sprite-lab.html. Lists the sprite sheets in this folder.\n'
                 '// baked: true = placeholder generated from the code-drawn art (only used with &sprites=all)\n'
                 '// baked: false = real art (used by default)\n'
                 'window.BB = window.BB || {};\nBB.SPRITES = ' + json.dumps(data, indent=1) + ';\n')
    print(f'render_sprites: packed {W}x{H} sheet -> {path} (registered as real art in manifest.js)')


main()
