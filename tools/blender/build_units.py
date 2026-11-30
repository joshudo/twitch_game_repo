"""
VOIDFRONT unit models for Blender: builds every unit for every faction as a rigged, animated .blend file.

  blender --background --factory-startup --python tools/blender/build_units.py -- --out models
  blender --background --factory-startup --python tools/blender/build_units.py -- --out models --only trooper_helios,tank_cobalt

Units: trooper, heavy, medic, sniper (infantry), walker, tank (hull + "Turret*" parts), gunship.
Factions: helios (amber, armoured human army), cobalt (cyan, synthetic machine legion), ashen (red raider clans).
Every model faces +X, stands on the world origin, and has an armature named "Rig" with the actions the sprite
renderer expects (walk/shoot/die, walk/shoot, fire, fly). Render them with render_sprites.py (see make_all.ps1).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion

# ---------------- palettes (linear colour) ----------------
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

PAL = {
    'helios': dict(accent=srgb('FFA630'), armor=srgb('A89C8A'), armorD=srgb('4A433B'), cloth=srgb('3B3A37'), glow=srgb('FFD27A'), flash=srgb('FFC46A'), metal=srgb('2B2E33')),
    'cobalt': dict(accent=srgb('2FD4FF'), armor=srgb('4E5D75'), armorD=srgb('1D2533'), cloth=srgb('22283A'), glow=srgb('8FF0FF'), flash=srgb('5FE8FF'), metal=srgb('232832')),
    'ashen':  dict(accent=srgb('FF4B4B'), armor=srgb('7A5548'), armorD=srgb('2B1D1A'), cloth=srgb('3A2C28'), glow=srgb('FF8A60'), flash=srgb('FF7A5A'), metal=srgb('2E2724')),
}

# ---------------- scene + material helpers ----------------
MATS = {}
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()

def mat(name, rgb, metal=0.0, rough=0.5, emit=0.0, alpha=1.0, grain=0.0):
    key = (name, rgb, metal, rough, emit, grain)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(name)
    if getattr(m, 'node_tree', None) is None: m.use_nodes = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        k = 'Emission Color' if 'Emission Color' in b.inputs else 'Emission'
        b.inputs[k].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    if grain:
        try:
            # worn surface: fine noise bumps and patchy roughness, plus darkening in creases (ambient occlusion)
            noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 55; noise.inputs['Detail'].default_value = 8
            bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08 * grain; bump.inputs['Distance'].default_value = 0.01
            nt.links.new(noise.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
            mr = nt.nodes.new('ShaderNodeMapRange')
            mr.inputs['To Min'].default_value = max(0.05, rough - 0.15); mr.inputs['To Max'].default_value = min(1, rough + 0.2)
            nt.links.new(noise.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
            ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.06
            ao.inputs['Color'].default_value = (*rgb, 1)
            nt.links.new(ao.outputs['Color'], b.inputs['Base Color'])
        except Exception as e:
            print('build_units: surface grain unavailable:', e)
    MATS[key] = m
    return m

def materials(p):
    return dict(
        armor=mat('Armor', p['armor'], 0.35, 0.42, grain=1), armorD=mat('ArmorDark', p['armorD'], 0.3, 0.55, grain=1),
        accent=mat('Accent', p['accent'], 0.2, 0.38, grain=0.6), cloth=mat('Undersuit', p['cloth'], 0.0, 0.85, grain=1.5),
        metal=mat('Gunmetal', p['metal'], 0.8, 0.35, grain=0.5), black=mat('Black', srgb('111214'), 0.5, 0.5),
        glow=mat('Glow', p['glow'], 0, 0.3, 3.0), flash=mat('Flash', p['flash'], 0, 0.3, 7.0),
        glass=mat('Glass', srgb('0B1016'), 0.9, 0.08), white=mat('White', srgb('D9DDE2'), 0.1, 0.5),
        green=mat('MedGlow', srgb('3DFF8A'), 0, 0.3, 5.0), bone=mat('Bone', srgb('D8CFC0'), 0.0, 0.6),
    )

def coll():
    return bpy.context.scene.collection

def mk(name, build, loc=(0, 0, 0), rot=(0, 0, 0), m=None, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); build(bm); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); coll().objects.link(ob)
    ob.location = loc; ob.rotation_euler = [math.radians(a) for a in rot]
    if m: me.materials.append(m)
    if smooth:
        for poly in me.polygons: poly.use_smooth = True
    if bevel:
        bv = ob.modifiers.new('Bevel', 'BEVEL'); bv.width = bevel; bv.segments = 2; bv.limit_method = 'ANGLE'
    return ob

def box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), m=None, bevel=0.012, taper=(1, 1), shift=(0, 0)):
    """size = full dimensions; taper scales the top face (x, y); shift moves the top face (x, y)"""
    def b(bm):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1)))
        for v in bm.verts:
            if v.co.z > 0: v.co.x = v.co.x * taper[0] + shift[0]; v.co.y = v.co.y * taper[1] + shift[1]
    return mk(name, b, loc, rot, m, bevel)

def rbox(name, size, loc=(0, 0, 0), rot=(0, 0, 0), m=None, r=0.03, taper=(1, 1), shift=(0, 0)):
    """rounded armour panel: smooth-shaded box with a 3-segment bevel and hardened normals"""
    ob = box(name, size, loc, rot, m, bevel=0, taper=taper, shift=shift)
    for poly in ob.data.polygons: poly.use_smooth = True
    try: ob.data.use_auto_smooth = True   # Blender < 4.1
    except Exception: pass
    bv = ob.modifiers.new('Bevel', 'BEVEL'); bv.width = min(r, min(size) * 0.45); bv.segments = 3; bv.limit_method = 'ANGLE'
    try: bv.harden_normals = True
    except Exception: pass
    return ob

def cyl(name, r, depth, loc=(0, 0, 0), rot=(0, 0, 0), m=None, r2=None, seg=18, bevel=0.0, smooth=True):
    def b(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    return mk(name, b, loc, rot, m, bevel, smooth)

def ball(name, r, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), m=None):
    def b(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Diagonal((*scale, 1)))
    return mk(name, b, loc, rot, m, 0, True)

# ---------------- rig helpers ----------------
def rig(bones):
    """bones: [(name, head, tail, parent)] → armature object 'Rig'"""
    data = bpy.data.armatures.new('Rig'); arm = bpy.data.objects.new('Rig', data); coll().objects.link(arm)
    bpy.context.view_layer.objects.active = arm; arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, head, tail, parent in bones:
        eb = data.edit_bones.new(name); eb.head = head; eb.tail = tail
        if parent: eb.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    arm.show_in_front = True
    return arm

def attach(arm, bone, *objs):
    bpy.context.view_layer.update()
    for ob in objs:
        mw = ob.matrix_world.copy()
        ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bone
        bpy.context.view_layer.update()
        ob.matrix_world = mw

def rot(arm, bone, axis, deg):
    """rotate a pose bone about a WORLD axis (in its rest frame)"""
    pb = arm.pose.bones[bone]
    ax = (pb.bone.matrix_local.to_3x3().inverted() @ Vector(axis)).normalized()
    pb.rotation_quaternion = Quaternion(ax, math.radians(deg))

def move(arm, bone, offset):
    pb = arm.pose.bones[bone]
    pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(offset)

def reset_pose(arm, hidden=()):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (0.001, 0.001, 0.001) if pb.name in hidden else (1, 1, 1)

def action(arm, name, keys, hidden=()):
    """keys: [(frame, fn(arm))] – fn poses the rig; every bone is keyed on every key frame"""
    arm.animation_data_create()
    act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data.action = act
    for frame, pose in keys:
        reset_pose(arm, hidden); pose(arm)
        for pb in arm.pose.bones:
            pb.keyframe_insert('location', frame=frame); pb.keyframe_insert('rotation_quaternion', frame=frame); pb.keyframe_insert('scale', frame=frame)
    arm.animation_data.action = None
    reset_pose(arm, hidden)
    return act

# ---------------- infantry ----------------
CLASS = {
    'trooper': dict(k=1.0, bulk=1.0), 'heavy': dict(k=1.08, bulk=1.22),
    'medic': dict(k=1.0, bulk=0.95), 'sniper': dict(k=0.98, bulk=0.9),
}

def rivets(prefix, pts, m, r=0.012):
    return [ball(f'{prefix}{i}', r, p, m=m) for i, p in enumerate(pts)]

def infantry(cls, fac):
    p, M = PAL[fac], materials(PAL[fac])
    c = CLASS[cls]; b = c['bulk']
    arm = rig([
        ('root', (0, 0, 0), (0, 0, 0.25), None),
        ('pelvis', (0, 0, 0.95), (0, 0, 1.1), 'root'),
        ('chest', (0, 0, 1.1), (0, 0, 1.5), 'pelvis'),
        ('head', (0, 0, 1.56), (0, 0, 1.8), 'chest'),
        ('thigh.L', (0, 0.12, 0.95), (0, 0.12, 0.52), 'pelvis'), ('shin.L', (0, 0.12, 0.52), (0, 0.12, 0.08), 'thigh.L'),
        ('thigh.R', (0, -0.12, 0.95), (0, -0.12, 0.52), 'pelvis'), ('shin.R', (0, -0.12, 0.52), (0, -0.12, 0.08), 'thigh.R'),
        ('muzzle', (1.0, -0.12, 1.25), (1.1, -0.12, 1.25), 'chest'),
    ])
    # ---- legs: tapered limbs under armour plates, round knee guards, heavy boots ----
    for s, y in (('L', 0.12), ('R', -0.12)):
        side = 1 if y > 0 else -1
        attach(arm, 'thigh.' + s,
               cyl('Thigh' + s, 0.07 * b, 0.46, (0, y, 0.74), m=M['cloth'], r2=0.092 * b),
               rbox('ThighPlate' + s, (0.07, 0.15 * b, 0.3), (0.075 * b, y, 0.77), (0, -4, 0), m=M['armorD'], r=0.03),
               rbox('ThighSide' + s, (0.16, 0.035, 0.2), (0.0, y + side * 0.075 * b, 0.8), m=M['armor'], r=0.015),
               *rivets('ThighRivet' + s, [(0.11 * b, y + 0.05, 0.86), (0.11 * b, y - 0.05, 0.86)], M['metal'], 0.01))
        attach(arm, 'shin.' + s,
               cyl('Calf' + s, 0.058 * b, 0.42, (0, y, 0.3), m=M['cloth'], r2=0.07 * b),
               rbox('ShinGuard' + s, (0.075, 0.14 * b, 0.34), (0.06 * b, y, 0.31), m=M['armor'], r=0.03, taper=(1, 0.85)),
               rbox('ShinRidge' + s, (0.03, 0.03, 0.26), (0.1 * b, y, 0.32), m=M['armorD'], r=0.01),
               rbox('Knee' + s, (0.11, 0.15 * b, 0.13), (0.085 * b, y, 0.52), m=M['accent'] if cls == 'heavy' else M['armorD'], r=0.045),
               rbox('Boot' + s, (0.3, 0.15 * b, 0.12), (0.04, y, 0.07), m=M['black'], r=0.035, taper=(0.85, 1)),
               rbox('ToeCap' + s, (0.11, 0.145 * b, 0.09), (0.16, y, 0.055), m=M['metal'], r=0.03),
               box('Sole' + s, (0.32, 0.16 * b, 0.03), (0.05, y, 0.015), m=M['cloth'], bevel=0.008))
    # ---- hips: belt with buckle, pouches, holster, segmented abdomen ----
    hips = [rbox('Belt', (0.27 * b, 0.4 * b, 0.11), (0, 0, 0.99), m=M['metal'], r=0.03),
            rbox('Buckle', (0.03, 0.1, 0.06), (0.14 * b, 0, 0.99), m=M['glow'], r=0.01),
            *[rbox(f'Pouch{i}', (0.08, 0.085, 0.1), (0.13 * b * math.cos(a), 0.2 * b * math.sin(a), 0.97), (0, 0, math.degrees(a)), m=M['armorD'], r=0.02)
              for i, a in enumerate((0.75, 1.25, -0.75, -1.25))],
            rbox('Holster', (0.07, 0.05, 0.2), (0.02, -0.22 * b, 0.86), m=M['black'], r=0.02),
            box('PistolGrip', (0.04, 0.03, 0.08), (-0.01, -0.22 * b, 0.98), (0, -15, 0), m=M['metal']),
            *[rbox(f'AbBand{i}', (0.21 * b, 0.3 * b, 0.045), (0.005, 0, 1.065 + i * 0.045), m=M['armorD'] if i % 2 else M['cloth'], r=0.015) for i in range(3)]]
    attach(arm, 'pelvis', *hips)
    # ---- torso: core, twin breastplates, collar, back plate ----
    torso = [rbox('ChestCore', (0.34 * b, 0.48 * b, 0.34), (0.0, 0, 1.33), m=M['armorD'], r=0.05),
             rbox('BreastL', (0.08, 0.21 * b, 0.23), (0.155 * b, 0.105 * b, 1.37), (8, -10, 0), m=M['armor'], r=0.035),
             rbox('BreastR', (0.08, 0.21 * b, 0.23), (0.155 * b, -0.105 * b, 1.37), (-8, -10, 0), m=M['armor'], r=0.035),
             rbox('Sternum', (0.025, 0.035, 0.14), (0.2 * b, 0, 1.36), m=M['glow'], r=0.008),
             rbox('ChestStripe', (0.085, 0.035, 0.22), (0.16 * b, 0.19 * b, 1.37), (8, -10, 0), m=M['accent'], r=0.01),
             cyl('Collar', 0.145 * b, 0.08, (0, 0, 1.52), m=M['armor'], r2=0.12 * b),
             rbox('BackPlate', (0.06, 0.42 * b, 0.3), (-0.175 * b, 0, 1.35), m=M['armor'], r=0.03),
             cyl('Neck', 0.065, 0.12, (0, 0, 1.56), m=M['cloth'])]
    if cls in ('trooper', 'heavy'):  # grenades on a chest strap
        torso += [rbox('Strap', (0.03, 0.06, 0.36), (0.18 * b, -0.02, 1.28), (35, 0, 0), m=M['black'], r=0.01),
                  ball('GrenadeA', 0.035, (0.2 * b, -0.12, 1.22), m=M['metal']), ball('GrenadeB', 0.035, (0.2 * b, -0.04, 1.3), m=M['metal']),
                  cyl('GrenadeRingA', 0.02, 0.01, (0.2 * b, -0.12, 1.255), m=M['accent'])]
    # ---- pauldrons: big rounded plate, trim, lower plate, rivets, faction emblem ----
    for s, y, t in (('L', 0.31, -1), ('R', -0.31, 1)):
        torso += [rbox('Pauldron' + s, (0.32 * b, 0.25 * b, 0.15), (0.0, y * b, 1.5), (t * 24, 0, 0), m=M['accent'], r=0.06, taper=(0.82, 0.78)),
                  rbox('PauldronTrim' + s, (0.34 * b, 0.045, 0.05), (0.0, (y - 0.11 * t) * b, 1.455), (t * 24, 0, 0), m=M['armorD'], r=0.015),
                  rbox('PauldronLow' + s, (0.26 * b, 0.2 * b, 0.1), (0.0, (y - 0.01 * t) * b, 1.39), (t * 32, 0, 0), m=M['armorD'], r=0.035, taper=(0.85, 0.85)),
                  *rivets('PauldronRivet' + s, [(0.12 * b, (y + 0.03 * -t) * b, 1.545), (-0.12 * b, (y + 0.03 * -t) * b, 1.545)], M['metal'])]
    torso.append(cyl('Emblem', 0.055, 0.012, (0.0, 0.43 * b, 1.475), (90 - 24, 0, 0), m=M['white'] if fac != 'ashen' else M['bone']))
    # ---- backpack by class ----
    if cls == 'medic':
        pack = [rbox('Pack', (0.17, 0.32, 0.36), (-0.24, 0, 1.33), m=M['white'], r=0.05),
                rbox('CrossV', (0.012, 0.065, 0.2), (-0.327, 0, 1.34), m=M['green'], r=0.005), rbox('CrossH', (0.012, 0.2, 0.065), (-0.327, 0, 1.34), m=M['green'], r=0.005),
                cyl('Tube', 0.012, 0.5, (-0.08, -0.22, 1.25), (0, 60, -30), m=M['green']),
                cyl('Canister', 0.04, 0.2, (-0.22, 0.2, 1.3), m=M['metal'])]
    elif cls == 'heavy':
        pack = [cyl('AmmoDrum', 0.15, 0.34, (-0.26, 0, 1.3), (90, 0, 0), m=M['armorD'], seg=24),
                cyl('DrumCap', 0.1, 0.36, (-0.26, 0, 1.3), (90, 0, 0), m=M['accent'], seg=24),
                rbox('PackFrame', (0.1, 0.42, 0.42), (-0.19, 0, 1.33), m=M['metal'], r=0.03),
                *[box(f'Belt{i}', (0.05, 0.06, 0.035), (-0.12 + i * 0.045, -0.22 - i * 0.012, 1.18 + i * 0.03), (0, -40, -15), m=M['accent'], bevel=0.006) for i in range(5)],
                cyl('StackL', 0.04, 0.22, (-0.28, 0.16, 1.55), m=M['black']), cyl('StackR', 0.04, 0.22, (-0.28, -0.16, 1.55), m=M['black'])]
    elif cls == 'sniper':
        pack = [rbox('Cloak', (0.08, 0.5, 0.6), (-0.21, 0, 1.15), m=M['cloth'], r=0.03, taper=(0.6, 0.8)),
                cyl('Roll', 0.06, 0.38, (-0.22, 0, 1.5), (90, 0, 0), m=M['armorD']),
                cyl('LongAntenna', 0.005, 0.6, (-0.25, 0.14, 1.78), (0, -6, 0), m=M['black']), ball('AntTip', 0.012, (-0.28, 0.14, 2.08), m=M['glow'])]
    else:
        pack = [rbox('Pack', (0.17, 0.34, 0.35), (-0.24, 0, 1.33), m=M['armorD'], r=0.04),
                *[box(f'Vent{i}', (0.1, 0.24, 0.012), (-0.24, 0, 1.52 + i * 0.002), m=M['black'], bevel=0) for i in range(1)],
                *[box(f'VentSlat{i}', (0.012, 0.24, 0.02), (-0.28 + i * 0.03, 0, 1.515), m=M['metal'], bevel=0) for i in range(4)],
                cyl('ExhaustL', 0.045, 0.16, (-0.32, 0.09, 1.2), m=M['metal']), cyl('ExhaustR', 0.045, 0.16, (-0.32, -0.09, 1.2), m=M['metal']),
                box('PackLight', (0.01, 0.12, 0.02), (-0.326, 0, 1.44), m=M['glow'], bevel=0),
                cyl('Antenna', 0.006, 0.42, (-0.27, 0.13, 1.68), (0, -8, 0), m=M['black'])]
    # ---- arms (rigid with the chest so the aim is steady): sleeves, elbow pads, armoured bracers, gloves ----
    gy, gz = -0.12, 1.25
    arms = [
        rbox('UpperArmR', (0.3, 0.115, 0.115), (0.08, -0.28 * b, 1.3), (0, 38, 12), m=M['cloth'], r=0.05),
        ball('ElbowR', 0.055, (0.17, -0.25 * b, 1.2), m=M['armorD']),
        rbox('ForearmR', (0.3, 0.105, 0.105), (0.24, -0.2, gz - 0.02), (0, -8, 25), m=M['armorD'], r=0.035),
        rbox('BracerStripR', (0.16, 0.02, 0.02), (0.25, -0.235, gz + 0.02), (0, -8, 25), m=M['glow'], r=0.005),
        rbox('GloveR', (0.08, 0.08, 0.09), (0.34, gy, gz - 0.04), m=M['black'], r=0.025),
        rbox('UpperArmL', (0.32, 0.115, 0.115), (0.1, 0.27 * b, 1.32), (0, 30, -25), m=M['cloth'], r=0.05),
        ball('ElbowL', 0.055, (0.22, 0.2 * b, 1.24), m=M['armorD']),
        rbox('ForearmL', (0.34, 0.105, 0.105), (0.38, 0.08, gz), (0, -5, -38), m=M['armorD'], r=0.035),
        rbox('GloveL', (0.08, 0.08, 0.08), (0.55, gy + 0.02, gz + 0.01), m=M['black'], r=0.025),
    ]
    # ---- weapons ----
    if cls == 'heavy':
        gun = [cyl('Launcher', 0.085, 0.95, (0.38, -0.2, 1.42), (0, 90, 0), m=M['armorD'], seg=24),
               *[cyl(f'LauncherRib{i}', 0.092, 0.03, (0.05 + i * 0.12, -0.2, 1.42), (0, 90, 0), m=M['metal'], seg=24) for i in range(4)],
               cyl('LauncherRing', 0.096, 0.08, (0.6, -0.2, 1.42), (0, 90, 0), m=M['accent'], seg=24),
               cyl('LauncherMouth', 0.1, 0.12, (0.86, -0.2, 1.42), (0, 90, 0), m=M['metal'], seg=24),
               cyl('LauncherBack', 0.07, 0.12, (-0.12, -0.2, 1.42), (0, 90, 0), m=M['black'], r2=0.1),
               rbox('LauncherGrip', (0.06, 0.05, 0.16), (0.32, -0.2, 1.3), m=M['metal'], r=0.015),
               rbox('LauncherSight', (0.14, 0.05, 0.07), (0.3, -0.1, 1.5), m=M['metal'], r=0.015),
               ball('LauncherLens', 0.02, (0.375, -0.1, 1.5), m=M['glow'])]
        tip = (0.95, -0.2, 1.42)
    elif cls == 'sniper':
        gun = [rbox('Stock', (0.24, 0.05, 0.11), (0.18, gy, gz - 0.015), m=M['metal'], r=0.02, taper=(1, 1)),
               rbox('CheekRest', (0.1, 0.05, 0.03), (0.2, gy, gz + 0.05), m=M['armorD'], r=0.01),
               rbox('Receiver', (0.32, 0.065, 0.09), (0.43, gy, gz), m=M['armorD'], r=0.02),
               cyl('BarrelShroud', 0.03, 0.3, (0.73, gy, gz + 0.01), (0, 90, 0), m=M['metal'], seg=12),
               cyl('Barrel', 0.016, 0.32, (0.98, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10),
               cyl('Brake', 0.025, 0.06, (1.13, gy, gz + 0.01), (0, 90, 0), m=M['metal'], seg=10),
               cyl('Scope', 0.038, 0.3, (0.45, gy, gz + 0.095), (0, 90, 0), m=M['black'], seg=16),
               cyl('ScopeHood', 0.045, 0.06, (0.6, gy, gz + 0.095), (0, 90, 0), m=M['armorD'], seg=16),
               cyl('ScopeLens', 0.032, 0.01, (0.632, gy, gz + 0.095), (0, 90, 0), m=M['glow']),
               cyl('BipodA', 0.008, 0.16, (0.95, gy + 0.04, gz - 0.07), (25, 15, 0), m=M['black'], seg=6),
               cyl('BipodB', 0.008, 0.16, (0.95, gy - 0.04, gz - 0.07), (-25, 15, 0), m=M['black'], seg=6)]
        tip = (1.17, gy, gz + 0.01)
    elif cls == 'medic':
        gun = [rbox('SMG', (0.3, 0.065, 0.1), (0.46, gy, gz), m=M['metal'], r=0.02),
               rbox('SMGMag', (0.05, 0.04, 0.15), (0.44, gy, gz - 0.11), (0, -8, 0), m=M['black'], r=0.01),
               cyl('SMGBarrel', 0.018, 0.14, (0.67, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10),
               cyl('Injector', 0.025, 0.16, (0.55, gy, gz - 0.06), (0, 90, 0), m=M['white'], seg=10),
               ball('InjectorTip', 0.02, (0.64, gy, gz - 0.06), m=M['green']),
               box('SMGLight', (0.04, 0.03, 0.02), (0.5, gy, gz + 0.06), m=M['green'], bevel=0)]
        tip = (0.75, gy, gz + 0.01)
    else:
        gun = [rbox('Stock', (0.2, 0.05, 0.11), (0.21, gy, gz - 0.02), m=M['metal'], r=0.02, taper=(0.8, 1)),
               rbox('Receiver', (0.3, 0.07, 0.11), (0.44, gy, gz), m=M['armorD'], r=0.02),
               rbox('Handguard', (0.2, 0.075, 0.09), (0.66, gy, gz + 0.005), m=M['metal'], r=0.02),
               *[box(f'Slot{i}', (0.03, 0.078, 0.02), (0.6 + i * 0.05, gy, gz + 0.005), m=M['black'], bevel=0) for i in range(3)],
               rbox('Rail', (0.24, 0.04, 0.02), (0.5, gy, gz + 0.065), m=M['black'], r=0.005),
               cyl('Optic', 0.028, 0.12, (0.44, gy, gz + 0.1), (0, 90, 0), m=M['black'], seg=12),
               cyl('OpticLens', 0.022, 0.008, (0.502, gy, gz + 0.1), (0, 90, 0), m=M['glow']),
               rbox('Mag', (0.06, 0.05, 0.17), (0.5, gy, gz - 0.12), (0, -14, 0), m=M['black'], r=0.012),
               rbox('Grip', (0.05, 0.045, 0.1), (0.36, gy, gz - 0.09), (0, 15, 0), m=M['black'], r=0.012),
               cyl('Barrel', 0.02, 0.16, (0.84, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10),
               cyl('Brake', 0.028, 0.06, (0.93, gy, gz + 0.01), (0, 90, 0), m=M['metal'], seg=10),
               rbox('GunStripe', (0.06, 0.076, 0.112), (0.35, gy, gz), m=M['accent'], r=0.006)]
        tip = (0.97, gy, gz + 0.01)
    if fac == 'cobalt':  # energy weapons: a glowing coil along the barrel
        gun.append(box('Coil', (0.3 if cls != 'heavy' else 0.6, 0.012, 0.012), (tip[0] - 0.25, tip[1] + 0.045, tip[2] + 0.045), m=M['glow'], bevel=0))
    # ---- heads by faction ----
    hz = 1.69
    if fac == 'helios':
        head = [ball('Helmet', 0.165, (0, 0, hz + 0.01), scale=(1.12, 1.0, 0.95), m=M['armor']),
                rbox('Crest', (0.32, 0.045, 0.07), (-0.01, 0, hz + 0.16), m=M['accent'], r=0.02, taper=(0.7, 1)),
                rbox('Mask', (0.09, 0.22, 0.17), (0.115, 0, hz - 0.04), m=M['armorD'], r=0.045, taper=(0.7, 0.8)),
                rbox('VisorC', (0.035, 0.12, 0.055), (0.158, 0, hz + 0.005), m=M['glow'], r=0.012),
                rbox('VisorL', (0.035, 0.09, 0.05), (0.13, 0.095, hz + 0.005), (0, 0, 38), m=M['glow'], r=0.012),
                rbox('VisorR', (0.035, 0.09, 0.05), (0.13, -0.095, hz + 0.005), (0, 0, -38), m=M['glow'], r=0.012),
                *[box(f'Grill{i}', (0.012, 0.09, 0.01), (0.16, 0, hz - 0.07 - i * 0.022), m=M['black'], bevel=0) for i in range(3)],
                cyl('EarL', 0.045, 0.04, (0, 0.175, hz), (90, 0, 0), m=M['armorD']), cyl('EarR', 0.045, 0.04, (0, -0.175, hz), (90, 0, 0), m=M['armorD']),
                cyl('Comms', 0.01, 0.16, (-0.02, 0.19, hz + 0.1), m=M['black'])]
    elif fac == 'cobalt':
        head = [rbox('Head', (0.24, 0.19, 0.27), (0, 0, hz), m=M['armor'], r=0.05, taper=(0.75, 0.8)),
                rbox('Faceplate', (0.05, 0.15, 0.19), (0.115, 0, hz - 0.01), m=M['black'], r=0.02, taper=(1, 0.8)),
                cyl('EyeRing', 0.062, 0.03, (0.13, 0, hz + 0.01), (0, 90, 0), m=M['metal']),
                ball('Eye', 0.048, (0.142, 0, hz + 0.01), m=M['glow']),
                *[rbox(f'Slit{s}', (0.07, 0.012, 0.016), (0.03, sy * 0.1, hz - 0.02 + k * 0.03), m=M['glow'], r=0.004) for s, sy in (('L', 1), ('R', -1)) for k in range(2)],
                rbox('CheekL', (0.12, 0.03, 0.12), (0.03, 0.105, hz - 0.05), m=M['armorD'], r=0.015),
                rbox('CheekR', (0.12, 0.03, 0.12), (0.03, -0.105, hz - 0.05), m=M['armorD'], r=0.015),
                cyl('Antenna', 0.008, 0.26, (-0.05, 0.07, hz + 0.24), (12, -10, 0), m=M['black']),
                ball('AntennaTip', 0.016, (-0.07, 0.1, hz + 0.37), m=M['glow']),
                cyl('CableL', 0.015, 0.16, (-0.05, 0.05, hz - 0.17), (0, 20, 0), m=M['black']),
                cyl('CableR', 0.015, 0.16, (-0.05, -0.05, hz - 0.17), (0, 20, 0), m=M['black'])]
    else:
        head = [ball('Helmet', 0.162, (0, 0, hz), scale=(1.0, 0.94, 1.0), m=M['armor']),
                rbox('Skull', (0.08, 0.19, 0.17), (0.125, 0, hz - 0.02), m=M['bone'], r=0.05, taper=(0.75, 0.8)),
                ball('EyeL', 0.024, (0.16, 0.05, hz + 0.02), m=M['glow']), ball('EyeR', 0.024, (0.16, -0.05, hz + 0.02), m=M['glow']),
                *[box(f'Tooth{i}', (0.015, 0.014, 0.04), (0.165, -0.045 + i * 0.03, hz - 0.08), m=M['black'], bevel=0) for i in range(4)],
                *[cyl(f'Mohawk{i}', 0.03, 0.1, (0.06 - i * 0.07, 0, hz + 0.18 - i * 0.005), (0, -15, 0), m=M['accent'], r2=0.0, seg=8) for i in range(3)]]
        for s, sy in (('L', 1), ('R', -1)):
            head += [cyl('HornBase' + s, 0.048, 0.18, (-0.01, sy * 0.13, hz + 0.12), (-sy * 40, -20, 0), m=M['bone'], r2=0.03),
                     cyl('HornTip' + s, 0.03, 0.18, (-0.06, sy * 0.21, hz + 0.24), (-sy * 15, -50, 0), m=M['bone'], r2=0.0)]
    # ---- muzzle flash: a cone plus a crossed star, on the muzzle bone ----
    flash = [cyl('MuzzleFlash', 0.07, 0.25, (tip[0] + 0.12, tip[1], tip[2]), (0, 90, 0), m=M['flash'], r2=0.0, seg=8),
             box('FlashStarA', (0.22, 0.012, 0.16), (tip[0] + 0.06, tip[1], tip[2]), m=M['flash'], bevel=0, taper=(0.2, 1)),
             box('FlashStarB', (0.22, 0.16, 0.012), (tip[0] + 0.06, tip[1], tip[2]), m=M['flash'], bevel=0)]
    attach(arm, 'chest', *torso, *pack, *arms, *gun)
    attach(arm, 'head', *head)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones['muzzle']; eb.head = tip; eb.tail = (tip[0] + 0.1, tip[1], tip[2])
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    attach(arm, 'muzzle', *flash)
    if c['k'] != 1.0:
        arm.scale = (c['k'],) * 3

    hid = ('muzzle',)
    def walk_pose(ph):
        def f(a):
            s = math.sin(ph)
            rot(a, 'thigh.L', (0, 1, 0), 26 * s); rot(a, 'thigh.R', (0, 1, 0), -26 * s)
            rot(a, 'shin.L', (0, 1, 0), 10 + 32 * max(0, s)); rot(a, 'shin.R', (0, 1, 0), 10 + 32 * max(0, -s))
            move(a, 'root', (0, 0, 0.035 * abs(math.cos(ph)) - 0.02))
            pb = a.pose.bones['chest']; Mi = pb.bone.matrix_local.to_3x3().inverted()   # twist + forward lean, in the bone's own axes
            pb.rotation_quaternion = Quaternion((Mi @ Vector((0, 0, 1))).normalized(), math.radians(4 * s)) @ Quaternion((Mi @ Vector((0, 1, 0))).normalized(), math.radians(5))
            rot(a, 'head', (0, 1, 0), -3 + 2 * abs(math.cos(ph)))
        return f
    action(arm, 'walk', [(1 + i * 2, walk_pose(i / 8 * 2 * math.pi)) for i in range(9)], hid)
    def shoot(kick, fl):
        def f(a):
            move(a, 'chest', (-0.04 * kick, 0, 0)); rot(a, 'chest', (0, 1, 0), -3 * kick); rot(a, 'head', (0, 1, 0), -2 * kick)
            s = 1.0 * fl + 0.001; a.pose.bones['muzzle'].scale = (s, s * (0.8 + 0.4 * fl), s)
        return f
    action(arm, 'shoot', [(1, shoot(1, 1)), (3, shoot(0.6, 0.55)), (5, shoot(0.2, 0.0))], hid)
    def die(t):
        def f(a):
            e = t * t * (3 - 2 * t)
            rot(a, 'root', (0, 1, 0), -86 * e); move(a, 'root', (0, 0, 0.19 * e))
            rot(a, 'thigh.L', (0, 1, 0), -20 * e); rot(a, 'shin.L', (0, 1, 0), 45 * e)
            rot(a, 'head', (0, 1, 0), -15 * e); rot(a, 'chest', (1, 0, 0), 8 * e)
        return f
    action(arm, 'die', [(1 + i * 2, die(i / 6)) for i in range(7)], hid)
    return arm

# ---------------- vehicle detail helpers ----------------
def piston(name, a, b_, r, m_outer, m_inner):
    """hydraulic piston between two points: fat sleeve on the first half, thin rod on the second"""
    a, b_ = Vector(a), Vector(b_); d = b_ - a; L = d.length
    q = d.to_track_quat('Z', 'Y').to_euler()
    deg = tuple(math.degrees(x) for x in q)
    s1 = cyl(name + 'Sleeve', r, L * 0.55, tuple(a + d * 0.275), deg, m=m_outer, seg=12)
    s2 = cyl(name + 'Rod', r * 0.5, L * 0.55, tuple(a + d * 0.72), deg, m=m_inner, seg=10)
    return [s1, s2]

def wheel(name, x, y, z, r, w, M, hub=True):
    out = [cyl(name, r, w, (x, y, z), (90, 0, 0), m=M['black'], seg=20)]
    if hub:
        side = 1 if y > 0 else -1
        out += [cyl(name + 'Hub', r * 0.62, w * 0.25, (x, y + side * w * 0.5, z), (90, 0, 0), m=M['metal'], seg=16),
                cyl(name + 'Cap', r * 0.25, w * 0.35, (x, y + side * w * 0.6, z), (90, 0, 0), m=M['armorD'], seg=10)]
    return out

# ---------------- walker ----------------
def walker(fac):
    p, M = PAL[fac], materials(PAL[fac])
    arm = rig([
        ('root', (0, 0, 0), (0, 0, 0.5), None),
        ('hip', (0, 0, 2.5), (0, 0, 2.9), 'root'),
        ('thigh.L', (0, 0.62, 2.45), (0.45, 0.7, 1.45), 'hip'), ('shin.L', (0.45, 0.7, 1.45), (-0.2, 0.7, 0.35), 'thigh.L'),
        ('thigh.R', (0, -0.62, 2.45), (0.45, -0.7, 1.45), 'hip'), ('shin.R', (0.45, -0.7, 1.45), (-0.2, -0.7, 0.35), 'thigh.R'),
        ('muzzle', (2.55, -1.05, 3.05), (2.7, -1.05, 3.05), 'hip'),
    ])
    for s, y in (('L', 0.7), ('R', -0.7)):
        sd = 1 if y > 0 else -1
        thigh = [rbox('Thigh' + s, (0.4, 0.34, 1.15), (0.22, y, 1.95), (0, -24, 0), m=M['armorD'], r=0.08),
                 rbox('ThighArmor' + s, (0.14, 0.38, 0.85), (0.44, y, 2.0), (0, -24, 0), m=M['armor'], r=0.06),
                 rbox('ThighStripe' + s, (0.15, 0.39, 0.1), (0.46, y, 2.15), (0, -24, 0), m=M['accent'], r=0.02),
                 cyl('HipJoint' + s, 0.3, 0.46, (0, y, 2.45), (90, 0, 0), m=M['metal'], seg=24),
                 cyl('HipCap' + s, 0.2, 0.5, (0, y, 2.45), (90, 0, 0), m=M['armorD'], seg=20),
                 *piston('ThighPiston' + s, (-0.15, y + sd * 0.22, 2.3), (0.3, y + sd * 0.22, 1.55), 0.07, M['armorD'], M['metal']),
                 *rivets('ThighRivet' + s, [(0.52, y + 0.12, 2.25), (0.52, y - 0.12, 2.25), (0.4, y + 0.12, 1.8), (0.4, y - 0.12, 1.8)], M['metal'], 0.025)]
        shin = [cyl('Knee' + s, 0.26, 0.46, (0.45, y, 1.45), (90, 0, 0), m=M['metal'], seg=24),
                cyl('KneeCap' + s, 0.16, 0.5, (0.45, y, 1.45), (90, 0, 0), m=M['accent'], seg=20),
                rbox('Shin' + s, (0.3, 0.3, 1.2), (0.12, y, 0.9), (0, 30, 0), m=M['armorD'], r=0.07, taper=(0.8, 0.9)),
                rbox('ShinPlate' + s, (0.12, 0.32, 0.95), (0.29, y, 0.95), (0, 30, 0), m=M['armor'], r=0.05),
                *piston('ShinPiston' + s, (0.35, y + sd * 0.2, 1.3), (-0.05, y + sd * 0.2, 0.45), 0.055, M['armorD'], M['metal']),
                cyl('Ankle' + s, 0.15, 0.36, (-0.2, y, 0.35), (90, 0, 0), m=M['metal'], seg=18),
                rbox('Foot' + s, (0.55, 0.4, 0.18), (-0.1, y, 0.12), m=M['black'], r=0.06),
                *[rbox(f'Toe{s}{i}', (0.42, 0.12, 0.12), (0.3, y + (i - 1) * 0.15, 0.08), (0, 0, (i - 1) * 18), m=M['metal'], r=0.04, taper=(0.5, 0.8)) for i in range(3)],
                rbox('Heel' + s, (0.3, 0.14, 0.12), (-0.45, y, 0.08), m=M['metal'], r=0.04, taper=(0.5, 0.8))]
        attach(arm, 'thigh.' + s, *thigh)
        attach(arm, 'shin.' + s, *shin)
    hull = [
        rbox('Hip', (0.95, 1.5, 0.42), (0, 0, 2.45), m=M['metal'], r=0.1),
        rbox('Body', (1.8, 1.6, 0.95), (0.1, 0, 3.0), m=M['armor'], r=0.14, taper=(0.86, 0.9)),
        rbox('BodyTop', (1.3, 1.25, 0.18), (0.0, 0, 3.52), m=M['armorD'], r=0.06),
        rbox('Belly', (1.5, 1.3, 0.26), (0.1, 0, 2.5), m=M['armorD'], r=0.08),
        rbox('SidePlateL', (1.3, 0.08, 0.6), (0.1, 0.78, 3.0), m=M['armorD'], r=0.03),
        rbox('SidePlateR', (1.3, 0.08, 0.6), (0.1, -0.78, 3.0), m=M['armorD'], r=0.03),
        rbox('Cockpit', (0.65, 1.05, 0.55), (0.95, 0, 3.15), m=M['armorD'], r=0.1, taper=(0.6, 0.85)),
        rbox('Canopy', (0.1, 0.75, 0.32), (1.22, 0, 3.18), (0, -25, 0), m=M['glass'], r=0.04),
        rbox('CanopyGlow', (0.04, 0.6, 0.06), (1.26, 0, 3.2), (0, -25, 0), m=M['glow'], r=0.01),
        rbox('CanopyFrame', (0.12, 0.08, 0.36), (1.22, 0, 3.18), (0, -25, 0), m=M['metal'], r=0.02),
        rbox('Stripe', (1.84, 1.64, 0.1), (0.1, 0, 2.78), m=M['accent'], r=0.02),
        rbox('Exhaust', (0.4, 0.85, 0.55), (-0.88, 0, 3.15), m=M['metal'], r=0.06),
        *[box(f'Fin{i}', (0.42, 0.04, 0.42), (-0.9, -0.3 + i * 0.12, 3.15), m=M['black'], bevel=0) for i in range(6)],
        cyl('Stack1', 0.09, 0.5, (-0.9, 0.3, 3.6), m=M['black'], seg=12), cyl('Stack2', 0.09, 0.5, (-0.9, -0.3, 3.6), m=M['black'], seg=12),
        cyl('StackRim1', 0.11, 0.06, (-0.9, 0.3, 3.86), m=M['metal'], seg=12), cyl('StackRim2', 0.11, 0.06, (-0.9, -0.3, 3.86), m=M['metal'], seg=12),
        # sensor mast and missile box on the back
        cyl('Mast', 0.025, 0.7, (-0.4, 0.55, 3.85), m=M['black']), ball('Beacon', 0.055, (-0.4, 0.55, 4.22), m=mat('Red', srgb('FF3030'), 0, 0.3, 8)),
        rbox('MissileBox', (0.7, 0.6, 0.35), (-0.25, 0.35, 3.78), m=M['armorD'], r=0.05),
        *[cyl(f'Missile{i}', 0.06, 0.05, (0.11, 0.2 + (i % 3) * 0.15, 3.7 + (i // 3) * 0.16), (0, 90, 0), m=M['accent'], seg=10) for i in range(6)],
        rbox('Sensor', (0.25, 0.3, 0.18), (0.6, -0.35, 3.66), m=M['metal'], r=0.04), ball('SensorLens', 0.06, (0.73, -0.35, 3.66), m=M['glow']),
        ball('LampL', 0.06, (1.25, 0.45, 2.85), m=M['glow']), ball('LampR', 0.06, (1.25, -0.45, 2.85), m=M['glow']),
        # main cannon (right) and rotary gun (left)
        rbox('CannonMount', (0.65, 0.5, 0.6), (0.3, -1.0, 3.05), m=M['armorD'], r=0.08),
        cyl('CannonShroud', 0.22, 0.7, (0.95, -1.05, 3.05), (0, 90, 0), m=M['armor'], seg=24),
        cyl('Cannon', 0.15, 1.6, (1.65, -1.05, 3.05), (0, 90, 0), m=M['metal'], seg=20),
        *[cyl(f'CannonRib{i}', 0.17, 0.05, (1.35 + i * 0.25, -1.05, 3.05), (0, 90, 0), m=M['armorD'], seg=20) for i in range(4)],
        cyl('CannonBrake', 0.23, 0.32, (2.4, -1.05, 3.05), (0, 90, 0), m=M['black'], seg=20),
        cyl('CannonRing', 0.24, 0.12, (0.65, -1.05, 3.05), (0, 90, 0), m=M['accent'], seg=24),
        rbox('GunMount', (0.55, 0.45, 0.5), (0.3, 1.0, 3.0), m=M['armorD'], r=0.07),
        cyl('RotaryHousing', 0.19, 0.4, (0.75, 1.0, 3.0), (0, 90, 0), m=M['armor'], seg=20),
        *[cyl(f'Rotary{i}', 0.045, 0.9, (1.3, 1.0 + 0.1 * math.cos(i * 1.05), 3.0 + 0.1 * math.sin(i * 1.05)), (0, 90, 0), m=M['black'], seg=8) for i in range(6)],
        cyl('RotaryClamp', 0.15, 0.06, (1.55, 1.0, 3.0), (0, 90, 0), m=M['metal'], seg=16),
        cyl('AmmoFeed', 0.05, 0.6, (0.3, 0.75, 2.75), (0, 70, 0), m=M['accent'], seg=10),
    ]
    if fac == 'cobalt':
        hull += [rbox('CannonCoil', (1.5, 0.03, 0.03), (1.65, -0.86, 3.2), m=M['glow'], r=0.01),
                 rbox('SeamL', (1.2, 0.02, 0.03), (0.1, 0.82, 3.2), m=M['glow'], r=0.01), rbox('SeamR', (1.2, 0.02, 0.03), (0.1, -0.82, 3.2), m=M['glow'], r=0.01)]
    if fac == 'ashen':
        hull += [cyl(f'Spike{i}', 0.07, 0.55, (-0.5 + i * 0.4, 0, 3.75), (0, -20, 0), m=M['bone'], r2=0.0, seg=8) for i in range(4)]
        hull += [rbox('SkullPlate', (0.1, 0.5, 0.4), (1.3, 0, 2.7), m=M['bone'], r=0.08, taper=(0.8, 0.7))]
    attach(arm, 'hip', *hull)
    flash = [cyl('MuzzleFlash', 0.28, 0.8, (2.95, -1.05, 3.05), (0, 90, 0), m=M['flash'], r2=0.0, seg=10),
             box('FlashStarA', (0.7, 0.03, 0.55), (2.7, -1.05, 3.05), m=M['flash'], bevel=0, taper=(0.2, 1)),
             box('FlashStarB', (0.7, 0.55, 0.03), (2.7, -1.05, 3.05), m=M['flash'], bevel=0)]
    attach(arm, 'muzzle', *flash)
    hid = ('muzzle',)
    def walk_pose(ph):
        def f(a):
            s = math.sin(ph)
            rot(a, 'thigh.L', (0, 1, 0), 22 * s); rot(a, 'thigh.R', (0, 1, 0), -22 * s)
            rot(a, 'shin.L', (0, 1, 0), -14 * max(0, -s)); rot(a, 'shin.R', (0, 1, 0), -14 * max(0, s))
            move(a, 'hip', (0, 0, 0.12 * abs(math.cos(ph)) - 0.08)); rot(a, 'hip', (1, 0, 0), 3 * s)
        return f
    action(arm, 'walk', [(1 + i * 3, walk_pose(i / 6 * 2 * math.pi)) for i in range(7)], hid)
    def shoot(kick, fl):
        def f(a):
            move(a, 'hip', (-0.12 * kick, 0, 0)); rot(a, 'hip', (0, 1, 0), -2 * kick)
            s = fl + 0.001; a.pose.bones['muzzle'].scale = (s, s, s)
        return f
    action(arm, 'shoot', [(1, shoot(1, 1)), (3, shoot(0.4, 0.4)), (5, shoot(0, 0))], hid)
    arm.scale = (1.65, 1.65, 1.65)   # ~7 m tall assault walker
    return arm

# ---------------- tank (hull + Turret* parts) ----------------
def tank(fac):
    p, M = PAL[fac], materials(PAL[fac])
    hover = fac == 'cobalt'
    if hover: hz, hh = 0.85, 0.5
    else:     hz, hh = 0.98, 0.7
    top = hz + hh / 2
    tz = top + 0.27
    arm = rig([
        ('root', (0, 0, 0), (0, 0, 0.5), None),
        ('turret', (-0.2, 0, tz - 0.15), (-0.2, 0, tz + 0.2), 'root'),
        ('barrel', (0.4, 0, tz), (1.0, 0, tz), 'turret'),
        ('muzzle', (2.85, 0, tz), (3.0, 0, tz), 'barrel'),
    ])
    hull = []
    if hover:
        hull += [rbox('Hull', (4.0, 2.2, hh), (-0.1, 0, hz), m=M['armor'], r=0.14, taper=(0.88, 0.8)),
                 rbox('Prow', (1.1, 1.7, hh * 0.8), (2.35, 0, hz - 0.05), m=M['armor'], r=0.1, taper=(0.25, 0.55)),
                 rbox('Underside', (3.8, 1.9, 0.22), (0, 0, hz - hh / 2 - 0.08), m=M['armorD'], r=0.06),
                 rbox('SideL', (3.2, 0.06, 0.3), (-0.1, 1.08, hz), m=M['armorD'], r=0.02), rbox('SideR', (3.2, 0.06, 0.3), (-0.1, -1.08, hz), m=M['armorD'], r=0.02),
                 rbox('SeamL', (3.0, 0.02, 0.03), (-0.1, 1.11, hz + 0.05), m=M['glow'], r=0.01), rbox('SeamR', (3.0, 0.02, 0.03), (-0.1, -1.11, hz + 0.05), m=M['glow'], r=0.01)]
        pads = ((1.35, 0.85), (1.35, -0.85), (-1.35, 0.85), (-1.35, -0.85))
        for i, (x, y) in enumerate(pads):
            hull += [cyl(f'HoverPad{i}', 0.38, 0.22, (x, y, hz - hh / 2 - 0.2), m=M['metal'], seg=24),
                     cyl(f'HoverRim{i}', 0.42, 0.06, (x, y, hz - hh / 2 - 0.1), m=M['armorD'], seg=24),
                     cyl(f'HoverGlow{i}', 0.3, 0.04, (x, y, hz - hh / 2 - 0.33), m=M['glow'], seg=24),
                     *[box(f'HoverVane{i}{k}', (0.56, 0.03, 0.04), (x, y, hz - hh / 2 - 0.3), (0, 0, k * 45), m=M['black'], bevel=0) for k in range(4)]]
        hull += [rbox(f'Fin{s}', (1.4, 0.06, 0.32), (-1.2, y, top + 0.1), m=M['armorD'], r=0.02, taper=(0.5, 1), shift=(-0.3, 0)) for s, y in (('L', 0.8), ('R', -0.8))]
        lights = (2.55, 0.32, hz - 0.02)
    else:
        for s, y in (('L', 1.05), ('R', -1.05)):
            sd = 1 if y > 0 else -1
            hull += [rbox('Track' + s, (4.4, 0.55, 0.74), (0, y, 0.38), m=M['black'], r=0.3),
                     *[box(f'Tread{s}{i}', (0.13, 0.6, 0.06), (-1.98 + i * 0.33, y, 0.77), m=M['metal'], bevel=0.008) for i in range(13)],
                     *[box(f'TreadF{s}{i}', (0.06, 0.6, 0.13), (2.22, y, 0.18 + i * 0.16), m=M['metal'], bevel=0.008) for i in range(3)]]
            hull += wheel('Sprocket' + s, 1.85, y + sd * 0.02, 0.4, 0.28, 0.62, M)
            hull += wheel('Idler' + s, -1.85, y + sd * 0.02, 0.4, 0.26, 0.62, M)
            for i in range(5): hull += wheel(f'Wheel{s}{i}', -1.25 + i * 0.62, y + sd * 0.02, 0.3, 0.24, 0.6, M)
            hull += [cyl(f'Roller{s}{i}', 0.08, 0.5, (-0.9 + i * 0.9, y, 0.68), (90, 0, 0), m=M['metal'], seg=12) for i in range(3)]
            # segmented side skirts with bolts
            hull += [rbox(f'Skirt{s}{i}', (0.86, 0.07, 0.4), (-1.35 + i * 0.9, y + sd * 0.31, 0.6), m=M['armorD'] if i % 2 else M['armor'], r=0.02) for i in range(4)]
            hull += rivets('SkirtBolt' + s, [(-1.7 + i * 0.45, y + sd * 0.35, 0.74) for i in range(8)], M['metal'], 0.025)
            hull += [rbox('Fender' + s, (4.1, 0.6, 0.06), (0, y, 0.8), m=M['armorD'], r=0.02)]
        hull += [rbox('Hull', (3.9, 1.7, hh), (-0.1, 0, hz), m=M['armor'], r=0.1, taper=(0.94, 0.9)),
                 rbox('Glacis', (0.95, 1.66, 0.12), (2.05, 0, hz + 0.05), (0, 32, 0), m=M['armor'], r=0.04),
                 rbox('NoseBlock', (0.5, 1.6, hh * 0.55), (2.0, 0, hz - 0.18), m=M['armorD'], r=0.05),
                 *[rbox(f'SpareTrack{i}', (0.05, 0.35, 0.09), (2.22, -0.55 + i * 0.37, hz + 0.12), (0, 32, 0), m=M['metal'], r=0.015) for i in range(4)],
                 rbox('ToolboxL', (0.7, 0.28, 0.2), (-0.6, 0.85, 0.93), m=M['armorD'], r=0.03),
                 rbox('ToolboxR', (0.5, 0.28, 0.2), (0.6, -0.85, 0.93), m=M['armorD'], r=0.03),
                 cyl('JerryCanL', 0.09, 0.3, (-1.4, 0.85, 0.98), (0, 90, 0), m=M['accent'], seg=10),
                 cyl('TowHookL', 0.05, 0.12, (2.25, 0.6, 0.55), (0, 90, 0), m=M['black'], seg=8),
                 cyl('TowHookR', 0.05, 0.12, (2.25, -0.6, 0.55), (0, 90, 0), m=M['black'], seg=8)]
        lights = (2.28, 0.6, hz - 0.08)
    hull += [rbox('Stripe', (0.28, 1.4 if not hover else 1.5, 0.04), (1.25, 0, top + 0.01), m=M['accent'], r=0.01),
             rbox('EngineDeck', (1.15, 1.25, 0.12), (-1.45, 0, top + 0.05), m=M['metal'], r=0.03),
             *[box(f'Grille{i}', (0.06, 1.05, 0.04), (-1.88 + i * 0.15, 0, top + 0.12), m=M['black'], bevel=0) for i in range(7)],
             cyl('ExhaustA', 0.08, 0.35, (-2.05, 0.45, top - 0.02), (0, 90, 0), m=M['black'], seg=12),
             cyl('ExhaustB', 0.08, 0.35, (-2.05, -0.45, top - 0.02), (0, 90, 0), m=M['black'], seg=12),
             rbox('HatchDriver', (0.35, 0.4, 0.08), (1.0, 0.45, top + 0.04), m=M['armorD'], r=0.03),
             *[rbox(f'Periscope{i}', (0.07, 0.08, 0.06), (1.2, 0.3 + i * 0.12, top + 0.08), m=M['glass'], r=0.01) for i in range(3)],
             ball('HeadlightL', 0.075, lights, m=M['glow']), ball('HeadlightR', 0.075, (lights[0], -lights[1], lights[2]), m=M['glow']),
             rbox('LightGuardL', (0.04, 0.2, 0.14), (lights[0] + 0.06, lights[1], lights[2]), m=M['black'], r=0.01),
             rbox('LightGuardR', (0.04, 0.2, 0.14), (lights[0] + 0.06, -lights[1], lights[2]), m=M['black'], r=0.01),
             cyl('Emblem', 0.09, 0.02, (-0.75, 0.55, top + 0.02), m=M['accent'], seg=20)]
    if fac == 'ashen':
        for i in range(5):
            hull += [cyl(f'HullSpikeL{i}', 0.08, 0.45, (-1.5 + i * 0.75, 0.82, top + 0.15), (-30, 0, 0), m=M['bone'], r2=0.0, seg=8),
                     cyl(f'HullSpikeR{i}', 0.08, 0.45, (-1.5 + i * 0.75, -0.82, top + 0.15), (30, 0, 0), m=M['bone'], r2=0.0, seg=8)]
        hull += [rbox('Ram', (0.3, 1.9, 0.42), (2.35, 0, 0.55), m=M['metal'], r=0.04, taper=(0.4, 1)),
                 *[cyl(f'RamTooth{i}', 0.06, 0.3, (2.55, -0.75 + i * 0.3, 0.5), (0, 90, 0), m=M['bone'], r2=0.0, seg=8) for i in range(6)],
                 rbox('ScrapPlate', (1.0, 0.04, 0.5), (0.2, 1.02, 1.0), (8, 0, 4), m=M['metal'], r=0.01)]
    attach(arm, 'root', *hull)
    # ---- turret (every part named Turret_* so the renderer can split hull and turret) ----
    if fac == 'cobalt':
        turret = [cyl('Turret_Base', 0.82, 0.5, (-0.2, 0, tz), m=M['armor'], r2=0.62, seg=6),
                  cyl('Turret_Core', 0.22, 0.08, (-0.2, 0, tz + 0.27), m=M['glow'], seg=6),
                  *[rbox(f'Turret_Rail{s}', (1.1, 0.06, 0.06), (0.1, sy * 0.45, tz + 0.18), m=M['glow'], r=0.015) for s, sy in (('L', 1), ('R', -1))]]
    else:
        turret = [rbox('Turret_Base', (1.7, 1.35, 0.52), (-0.2, 0, tz), m=M['armor'], r=0.1, taper=(0.82, 0.85)),
                  rbox('Turret_Cheek', (0.5, 1.45, 0.3), (0.45, 0, tz - 0.05), m=M['armor'], r=0.06, taper=(0.6, 0.9)),
                  rbox('Turret_Stripe', (0.16, 1.37, 0.53), (0.3, 0, tz), m=M['accent'], r=0.01)]
    turret += [rbox('Turret_Bustle', (0.6, 1.1, 0.36), (-1.1, 0, tz + 0.02), m=M['armorD'], r=0.05),
               *[box(f'Turret_Rack{i}', (0.04, 1.15, 0.04), (-1.25 + i * 0.15, 0, tz + 0.21), m=M['black'], bevel=0) for i in range(3)],
               cyl('Turret_Cupola', 0.2, 0.18, (-0.55, 0.3, tz + 0.33), m=M['armorD'], seg=16),
               cyl('Turret_CupolaLid', 0.18, 0.05, (-0.55, 0.3, tz + 0.44), m=M['armor'], seg=16),
               *[rbox(f'Turret_Scope{i}', (0.06, 0.07, 0.05), (-0.55 + 0.19 * math.cos(a), 0.3 + 0.19 * math.sin(a), tz + 0.36), m=M['glass'], r=0.01) for i, a in enumerate((0, 1.2, -1.2))],
               rbox('Turret_Sensor', (0.24, 0.18, 0.18), (0.3, 0.54, tz + 0.2), m=M['metal'], r=0.03),
               ball('Turret_Lens', 0.06, (0.43, 0.54, tz + 0.2), m=M['glow']),
               cyl('Turret_Mg', 0.03, 0.55, (0.05, -0.42, tz + 0.4), (0, 90, 0), m=M['black'], seg=8),
               rbox('Turret_MgMount', (0.18, 0.1, 0.12), (-0.25, -0.42, tz + 0.36), m=M['metal'], r=0.02),
               *[cyl(f'Turret_Smoke{s}{i}', 0.045, 0.16, (0.15, sy * (0.62 + i * 0.06), tz + 0.1 + i * 0.08), (0, 60, 0), m=M['black'], seg=8) for s, sy in (('L', 1), ('R', -1)) for i in range(3)],
               cyl('Turret_Antenna', 0.01, 0.9, (-1.25, -0.4, tz + 0.65), (0, -10, 0), m=M['black'], seg=6)]
    if fac == 'ashen': turret += [cyl(f'Turret_Spike{i}', 0.06, 0.35, (-0.6 + i * 0.4, 0, tz + 0.4), (0, -20, 0), m=M['bone'], r2=0.0, seg=8) for i in range(3)]
    barrel = [rbox('Turret_Mantlet', (0.42, 0.65, 0.42), (0.6, 0, tz), m=M['armorD'], r=0.06),
              cyl('Turret_Barrel', 0.1, 2.25, (1.8, 0, tz), (0, 90, 0), m=M['metal'], seg=18),
              *[cyl(f'Turret_Sleeve{i}', 0.125, 0.35, (1.1 + i * 0.45, 0, tz), (0, 90, 0), m=M['armorD'], seg=18) for i in range(2)],
              cyl('Turret_Evacuator', 0.15, 0.3, (2.15, 0, tz), (0, 90, 0), m=M['armor'], seg=18),
              cyl('Turret_Brake', 0.16, 0.32, (2.85, 0, tz), (0, 90, 0), m=M['black'], seg=18),
              *[box(f'Turret_BrakeSlot{s}', (0.18, 0.04, 0.12), (2.85, sy * 0.15, tz), m=M['metal'], bevel=0) for s, sy in (('L', 1), ('R', -1))]]
    if fac == 'cobalt': barrel.append(rbox('Turret_Coil', (1.8, 0.04, 0.04), (1.8, 0, tz + 0.14), m=M['glow'], r=0.01))
    attach(arm, 'turret', *turret)
    attach(arm, 'barrel', *barrel)
    attach(arm, 'muzzle', cyl('Turret_Flash', 0.32, 0.95, (3.45, 0, tz), (0, 90, 0), m=M['flash'], r2=0.0, seg=10),
           box('Turret_FlashStarA', (0.8, 0.03, 0.6), (3.2, 0, tz), m=M['flash'], bevel=0, taper=(0.2, 1)),
           box('Turret_FlashStarB', (0.8, 0.6, 0.03), (3.2, 0, tz), m=M['flash'], bevel=0))
    hid = ('muzzle',)
    action(arm, 'aim', [(1, lambda a: None)], hid)
    def fire(kick, fl):
        def f(a):
            move(a, 'barrel', (-0.35 * kick, 0, 0))
            s = fl + 0.001; a.pose.bones['muzzle'].scale = (s, s, s)
        return f
    action(arm, 'fire', [(1, fire(1, 1)), (3, fire(0.5, 0.3)), (5, fire(0, 0))], hid)
    arm.scale = (1.7, 1.7, 1.7)   # real main-battle-tank size: ~7.5 m hull, ~9.5 m with the gun
    return arm

# ---------------- gunship ----------------
def gunship(fac):
    p, M = PAL[fac], materials(PAL[fac])
    z = 2.0
    arm = rig([('root', (0, 0, 0), (0, 0, 0.5), None), ('body', (0, 0, z), (0.5, 0, z), 'root')])
    parts = [
        rbox('Fuselage', (4.6, 1.1, 0.78), (0, 0, z), m=M['armor'], r=0.2, taper=(0.9, 0.75)),
        rbox('Spine', (3.2, 0.5, 0.2), (-0.4, 0, z + 0.45), m=M['armorD'], r=0.08),
        # long faceted nose cone tapering forward out of the fuselage, drooping slightly, with a dark radome tip
        # (built as a box lying along +x: local x is down, local y is across, the tapered face points forward)
        rbox('Nose', (0.66, 0.98, 1.3), (2.75, 0, z - 0.06), (0, 90, 0), m=M['armor'], r=0.05, taper=(0.3, 0.26), shift=(0.07, 0)),
        rbox('NoseTip', (0.2, 0.26, 0.16), (3.47, 0, z - 0.03), (0, 90, 0), m=M['armorD'], r=0.03, taper=(0.45, 0.45)),
        rbox('NoseSeam', (0.7, 1.02, 0.05), (2.15, 0, z - 0.06), (0, 90, 0), m=M['armorD'], r=0.01),
        # canopy stretched forward so the glass runs down into the nose
        rbox('Canopy', (1.5, 0.6, 0.36), (1.75, 0, z + 0.44), m=M['glass'], r=0.12, taper=(0.5, 0.75), shift=(0.18, 0)),
        rbox('CanopyFrame', (1.55, 0.06, 0.38), (1.75, 0, z + 0.45), m=M['metal'], r=0.02, taper=(0.5, 1), shift=(0.18, 0)),
        rbox('CanopyGlow', (0.3, 0.05, 0.03), (1.45, 0, z + 0.6), m=M['glow'], r=0.01),
        rbox('Belly', (3.6, 0.9, 0.26), (-0.1, 0, z - 0.45), m=M['armorD'], r=0.08),
        rbox('IntakeL', (0.8, 0.25, 0.35), (0.6, 0.6, z + 0.1), m=M['metal'], r=0.06), rbox('IntakeR', (0.8, 0.25, 0.35), (0.6, -0.6, z + 0.1), m=M['metal'], r=0.06),
        rbox('IntakeMouthL', (0.05, 0.2, 0.28), (1.0, 0.6, z + 0.1), m=M['black'], r=0.02), rbox('IntakeMouthR', (0.05, 0.2, 0.28), (1.0, -0.6, z + 0.1), m=M['black'], r=0.02),
        rbox('Tail', (1.2, 0.4, 0.9), (-2.4, 0, z + 0.45), m=M['armorD'], r=0.06, taper=(0.5, 0.6), shift=(-0.35, 0)),
        rbox('TailFinL', (0.8, 0.06, 0.6), (-2.3, 0.45, z + 0.5), (20, 0, 0), m=M['armor'], r=0.02, taper=(0.5, 1), shift=(-0.3, 0)),
        rbox('TailFinR', (0.8, 0.06, 0.6), (-2.3, -0.45, z + 0.5), (-20, 0, 0), m=M['armor'], r=0.02, taper=(0.5, 1), shift=(-0.3, 0)),
        rbox('Stripe', (0.4, 1.12, 0.8), (0.3, 0, z), m=M['accent'], r=0.02),
        # chin sensor turret with cannon
        # chin sensor turret sits back under the cockpit, clear of the nose
        ball('ChinTurret', 0.17, (1.35, 0, z - 0.5), m=M['armorD']),
        cyl('ChinGun', 0.035, 0.55, (1.68, 0, z - 0.54), (0, 90, 0), m=M['black'], seg=8),
        ball('ChinLens', 0.06, (1.48, 0.11, z - 0.45), m=M['glow']),
        cyl('SkidL', 0.04, 2.0, (-0.1, 0.42, z - 0.7), (0, 90, 0), m=M['metal'], seg=8), cyl('SkidR', 0.04, 2.0, (-0.1, -0.42, z - 0.7), (0, 90, 0), m=M['metal'], seg=8),
        cyl('Emblem', 0.18, 0.02, (-0.6, 0, z + 0.56), m=M['white'] if fac != 'ashen' else M['bone'], seg=24),
    ]
    for s, y in (('L', 1), ('R', -1)):
        parts += [rbox('Wing' + s, (1.5, 2.6, 0.14), (-0.3, y * 1.7, z + 0.05), m=M['armorD'], r=0.05, taper=(0.55, 1), shift=(-0.4, 0)),
                  rbox('WingStripe' + s, (0.25, 2.3, 0.15), (0.05, y * 1.6, z + 0.05), m=M['accent'], r=0.02, taper=(0.6, 1)),
                  *[box(f'WingPanel{s}{i}', (1.0, 0.02, 0.16), (-0.35, y * (0.9 + i * 0.55), z + 0.05), m=M['black'], bevel=0) for i in range(3)],
                  # ducted engine: shroud, fan blades, hub, glowing exhaust ring
                  cyl('Engine' + s, 0.36, 1.5, (-0.5, y * 2.75, z), (0, 90, 0), m=M['metal'], seg=28),
                  cyl('EngineLip' + s, 0.4, 0.16, (0.25, y * 2.75, z), (0, 90, 0), m=M['armor'], seg=28),
                  cyl('EngineBand' + s, 0.385, 0.12, (-0.5, y * 2.75, z), (0, 90, 0), m=M['accent'], seg=28),
                  *[box(f'Blade{s}{k}', (0.03, 0.56, 0.08), (0.3, y * 2.75, z), (k * 30, 0, 0), m=M['black'], bevel=0) for k in range(6)],
                  cyl('Spinner' + s, 0.1, 0.18, (0.36, y * 2.75, z), (0, 90, 0), m=M['armorD'], r2=0.02, seg=12),
                  cyl('EngineGlow' + s, 0.28, 0.05, (-1.27, y * 2.75, z), (0, 90, 0), m=M['glow'], seg=28),
                  cyl('Nozzle' + s, 0.3, 0.2, (-1.2, y * 2.75, z), (0, 90, 0), m=M['black'], r2=0.34, seg=28),
                  rbox('WingTip' + s, (0.45, 0.1, 0.12), (-0.6, y * 3.15, z + 0.05), m=M['accent'], r=0.03),
                  ball('NavLight' + s, 0.05, (-0.6, y * 3.22, z + 0.05), m=mat('Nav' + s, srgb('FF3030') if y > 0 else srgb('30FF60'), 0, 0.3, 8)),
                  # missile pods
                  rbox('Pod' + s, (1.1, 0.32, 0.32), (0.55, y * 1.3, z - 0.27), m=M['armorD'], r=0.06),
                  *[cyl(f'PodTube{s}{i}', 0.06, 0.08, (1.1, y * 1.3 + (i % 2 - 0.5) * 0.15, z - 0.27 + (i // 2 - 0.5) * 0.15), (0, 90, 0), m=M['black'], seg=10) for i in range(4)],
                  *[cyl(f'PodTip{s}{i}', 0.045, 0.1, (1.15, y * 1.3 + (i % 2 - 0.5) * 0.15, z - 0.27 + (i // 2 - 0.5) * 0.15), (0, 90, 0), m=M['accent'], r2=0.0, seg=10) for i in range(4)]]
    if fac == 'ashen': parts += [cyl(f'Fin{i}', 0.08, 0.5, (-1.5 + i * 0.7, 0, z + 0.62), (0, -25, 0), m=M['bone'], r2=0.0, seg=8) for i in range(3)] + \
        [rbox('ScrapL', (0.8, 0.04, 0.35), (0.0, 0.58, z - 0.1), (6, 0, 5), m=M['metal'], r=0.01)]
    if fac == 'cobalt': parts += [rbox('SpineGlow', (3.0, 0.05, 0.05), (-0.4, 0, z + 0.56), m=M['glow'], r=0.01),
                                  rbox('BellyGlow', (2.4, 0.5, 0.03), (-0.1, 0, z - 0.59), m=M['glow'], r=0.01)]
    attach(arm, 'body', *parts)
    action(arm, 'fly', [(1, lambda a: rot(a, 'body', (1, 0, 0), 0)), (5, lambda a: move(a, 'body', (0, 0, 0.06))), (9, lambda a: None)])
    arm.scale = (2.3, 2.3, 2.3)   # real gunship size: ~14.5 m wingspan, ~12 m long
    return arm

# ---------------- main ----------------
BUILDERS = {'trooper': lambda f: infantry('trooper', f), 'heavy': lambda f: infantry('heavy', f), 'medic': lambda f: infantry('medic', f),
            'sniper': lambda f: infantry('sniper', f), 'walker': walker, 'tank': tank, 'gunship': gunship}

def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out, only = 'models', None
    for i, a in enumerate(argv):
        if a == '--out': out = argv[i + 1]
        if a == '--only': only = set(argv[i + 1].split(','))
    out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
    n = 0
    for unit, build in BUILDERS.items():
        for fac in PAL:
            key = f'{unit}_{fac}'
            if only and key not in only: continue
            reset_scene()
            build(fac)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, key + '.blend'))
            print(f'build_units: {key}.blend'); n += 1
    print(f'build_units: built {n} models in {out}')

main()
