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

def mat(name, rgb, metal=0.0, rough=0.5, emit=0.0, alpha=1.0):
    key = (name, rgb, metal, rough, emit)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(name)
    if getattr(m, 'node_tree', None) is None: m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        k = 'Emission Color' if 'Emission Color' in b.inputs else 'Emission'
        b.inputs[k].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    MATS[key] = m
    return m

def materials(p):
    return dict(
        armor=mat('Armor', p['armor'], 0.35, 0.45), armorD=mat('ArmorDark', p['armorD'], 0.3, 0.55),
        accent=mat('Accent', p['accent'], 0.2, 0.4), cloth=mat('Undersuit', p['cloth'], 0.0, 0.85),
        metal=mat('Gunmetal', p['metal'], 0.8, 0.35), black=mat('Black', srgb('111214'), 0.5, 0.5),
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
    # legs
    for s, y in (('L', 0.12), ('R', -0.12)):
        attach(arm, 'thigh.' + s,
               box('Thigh' + s, (0.17 * b, 0.16 * b, 0.44), (0, y, 0.74), m=M['cloth']),
               box('ThighPlate' + s, (0.06, 0.15 * b, 0.3), (0.09 * b, y, 0.78), m=M['armorD']))
        attach(arm, 'shin.' + s,
               box('Shin' + s, (0.15 * b, 0.14 * b, 0.42), (0.0, y, 0.3), m=M['armorD'], taper=(1.15, 1.1)),
               box('ShinGuard' + s, (0.05, 0.13 * b, 0.32), (0.08 * b, y, 0.32), m=M['armor']),
               box('Knee' + s, (0.1, 0.15 * b, 0.12), (0.08 * b, y, 0.52), m=M['accent'] if cls == 'heavy' else M['armor']),
               box('Boot' + s, (0.3, 0.15 * b, 0.11), (0.05, y, 0.055), m=M['black'], taper=(0.85, 1)))
    # hips, torso
    attach(arm, 'pelvis',
           box('Belt', (0.26 * b, 0.38 * b, 0.14), (0, 0, 0.99), m=M['metal']),
           *[box(f'Pouch{i}', (0.08, 0.08, 0.1), (0.14 * b, y, 0.98), m=M['armorD']) for i, y in enumerate((-0.12, 0.0, 0.12))],
           box('Abdomen', (0.22 * b, 0.3 * b, 0.16), (0, 0, 1.12), m=M['cloth']))
    chest = box('Chest', (0.36 * b, 0.5 * b, 0.38), (0.01, 0, 1.33), m=M['armor'], taper=(0.92, 1.1), bevel=0.03)
    plate = box('ChestPlate', (0.05, 0.3 * b, 0.22), (0.17 * b, 0, 1.36), m=M['armorD'], taper=(1, 0.85))
    light = box('ChestLight', (0.02, 0.06, 0.025), (0.2 * b, 0.08, 1.42), m=M['glow'], bevel=0)
    stripe = box('Stripe', (0.33 * b, 0.05, 0.36), (0.01, 0.17 * b, 1.33), m=M['accent'], bevel=0.005)
    # layered pauldrons: a big angled plate over a smaller dark one
    pads = []
    for s, y, t in (('L', 0.3, -1), ('R', -0.3, 1)):
        pads += [box('Pauldron' + s, (0.3 * b, 0.22 * b, 0.13), (0.0, y * b, 1.5), (t * 22, 0, 0), m=M['accent'], taper=(0.75, 0.7), bevel=0.035),
                 box('PauldronEdge' + s, (0.31 * b, 0.05, 0.05), (0.0, (y + 0.1 * (-t)) * b, 1.47), (t * 22, 0, 0), m=M['armorD'], bevel=0.01),
                 box('PauldronLow' + s, (0.24 * b, 0.18 * b, 0.1), (0.0, (y - 0.02 * t) * b, 1.39), (t * 30, 0, 0), m=M['armorD'], taper=(0.8, 0.8), bevel=0.02)]
    neck = cyl('Neck', 0.07, 0.12, (0, 0, 1.53), m=M['cloth'])
    # backpack by class
    if cls == 'medic':
        pack = [box('Pack', (0.16, 0.3, 0.34), (-0.22, 0, 1.33), m=M['white'], bevel=0.02),
                box('CrossV', (0.01, 0.06, 0.2), (-0.305, 0, 1.33), m=M['green'], bevel=0), box('CrossH', (0.01, 0.2, 0.06), (-0.305, 0, 1.33), m=M['green'], bevel=0)]
    elif cls == 'heavy':
        pack = [cyl('AmmoDrum', 0.15, 0.32, (-0.25, 0, 1.3), (90, 0, 0), m=M['armorD']), box('PackFrame', (0.1, 0.4, 0.4), (-0.19, 0, 1.33), m=M['metal']),
                cyl('Feed', 0.025, 0.5, (0.05, -0.2, 1.22), (0, 70, -20), m=M['metal'])]
    elif cls == 'sniper':
        pack = [box('Cloak', (0.08, 0.5, 0.55), (-0.2, 0, 1.18), m=M['cloth'], taper=(0.6, 0.8)), box('Roll', (0.12, 0.34, 0.1), (-0.2, 0, 1.47), m=M['armorD'])]
    else:
        pack = [box('Pack', (0.16, 0.34, 0.34), (-0.23, 0, 1.33), m=M['armorD'], bevel=0.02), cyl('Antenna', 0.006, 0.42, (-0.26, 0.13, 1.66), (0, -8, 0), m=M['black']),
                cyl('ExhaustL', 0.045, 0.16, (-0.31, 0.09, 1.2), m=M['metal']), cyl('ExhaustR', 0.045, 0.16, (-0.31, -0.09, 1.2), m=M['metal']),
                box('PackLight', (0.01, 0.12, 0.02), (-0.315, 0, 1.44), m=M['glow'], bevel=0)]
    # arms holding the weapon (rigid with the chest so the aim stays steady)
    gy, gz = -0.12, 1.25
    arms = [
        box('UpperArmR', (0.3, 0.11, 0.11), (0.08, -0.28 * b, 1.3), (0, 38, 12), m=M['cloth']),
        box('ForearmR', (0.3, 0.1, 0.1), (0.24, -0.2, gz - 0.02), (0, -8, 25), m=M['armorD']),
        box('GloveR', (0.08, 0.08, 0.09), (0.34, gy, gz - 0.04), m=M['black']),
        box('UpperArmL', (0.32, 0.11, 0.11), (0.1, 0.27 * b, 1.32), (0, 30, -25), m=M['cloth']),
        box('ForearmL', (0.34, 0.1, 0.1), (0.38, 0.08, gz + 0.0), (0, -5, -38), m=M['armorD']),
        box('GloveL', (0.08, 0.08, 0.08), (0.55, gy + 0.02, gz + 0.01), m=M['black']),
    ]
    # weapon by class
    if cls == 'heavy':
        gun = [cyl('Launcher', 0.085, 0.95, (0.38, -0.2, 1.42), (0, 90, 0), m=M['armorD'], seg=20),
               cyl('LauncherRing', 0.095, 0.08, (0.15, -0.2, 1.42), (0, 90, 0), m=M['accent']),
               cyl('LauncherMouth', 0.1, 0.1, (0.86, -0.2, 1.42), (0, 90, 0), m=M['metal']),
               box('LauncherGrip', (0.06, 0.05, 0.16), (0.32, -0.2, 1.3), m=M['metal']),
               box('LauncherSight', (0.12, 0.04, 0.06), (0.3, -0.11, 1.5), m=M['metal'])]
        tip = (0.95, -0.2, 1.42)
    elif cls == 'sniper':
        gun = [box('Stock', (0.22, 0.05, 0.1), (0.2, gy, gz - 0.01), m=M['metal'], taper=(1, 1), shift=(0, 0)),
               box('Receiver', (0.3, 0.06, 0.08), (0.42, gy, gz), m=M['armorD']),
               cyl('Barrel', 0.018, 0.55, (0.83, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10),
               cyl('Scope', 0.035, 0.26, (0.45, gy, gz + 0.09), (0, 90, 0), m=M['black']),
               cyl('ScopeLens', 0.03, 0.01, (0.585, gy, gz + 0.09), (0, 90, 0), m=M['glow']),
               box('Bipod', (0.02, 0.1, 0.12), (0.92, gy, gz - 0.06), m=M['black'])]
        tip = (1.12, gy, gz + 0.01)
    elif cls == 'medic':
        gun = [box('SMG', (0.3, 0.06, 0.1), (0.46, gy, gz), m=M['metal']), box('SMGMag', (0.05, 0.04, 0.14), (0.44, gy, gz - 0.11), m=M['black']),
               cyl('SMGBarrel', 0.016, 0.14, (0.67, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10), box('SMGLight', (0.04, 0.03, 0.02), (0.5, gy, gz + 0.06), m=M['green'], bevel=0)]
        tip = (0.74, gy, gz + 0.01)
    else:
        gun = [box('Stock', (0.18, 0.05, 0.11), (0.22, gy, gz - 0.02), m=M['metal']),
               box('Receiver', (0.34, 0.07, 0.11), (0.47, gy, gz), m=M['armorD']),
               box('Rail', (0.2, 0.04, 0.02), (0.47, gy, gz + 0.065), m=M['black']),
               box('Sight', (0.06, 0.04, 0.05), (0.44, gy, gz + 0.09), m=M['black']),
               box('Mag', (0.06, 0.05, 0.16), (0.5, gy, gz - 0.12), (0, -12, 0), m=M['black']),
               cyl('Barrel', 0.02, 0.26, (0.76, gy, gz + 0.01), (0, 90, 0), m=M['black'], seg=10),
               box('GunStripe', (0.06, 0.075, 0.112), (0.36, gy, gz), m=M['accent'], bevel=0.004)]
        tip = (0.9, gy, gz + 0.01)
    if fac == 'cobalt':  # energy weapons: a glowing coil along the barrel
        gun.append(box('Coil', (0.3 if cls != 'heavy' else 0.6, 0.012, 0.012), (tip[0] - 0.25, tip[1] + 0.04, tip[2] + 0.04), m=M['glow'], bevel=0))
    # head by faction
    hz = 1.69
    if fac == 'helios':
        head = [ball('Helmet', 0.165, (0, 0, hz + 0.01), scale=(1.12, 1.0, 0.95), m=M['armor']),
                box('Crest', (0.3, 0.05, 0.06), (-0.01, 0, hz + 0.16), m=M['accent'], taper=(0.7, 1), bevel=0.015),
                box('VisorFrame', (0.08, 0.31, 0.11), (0.12, 0, hz - 0.005), m=M['armorD'], taper=(0.8, 0.95), bevel=0.02),
                box('Visor', (0.03, 0.27, 0.06), (0.16, 0, hz), m=M['glow'], bevel=0.008),
                box('Chin', (0.12, 0.2, 0.08), (0.1, 0, hz - 0.1), m=M['armorD'], taper=(0.7, 0.8)),
                cyl('EarL', 0.06, 0.05, (0, 0.17, hz), (90, 0, 0), m=M['metal']), cyl('EarR', 0.06, 0.05, (0, -0.17, hz), (90, 0, 0), m=M['metal']),
                box('Comms', (0.03, 0.03, 0.14), (-0.02, 0.19, hz + 0.08), m=M['black'])]
    elif fac == 'cobalt':
        head = [box('Head', (0.24, 0.2, 0.26), (0, 0, hz), m=M['armor'], taper=(0.8, 0.85), bevel=0.02),
                box('Faceplate', (0.04, 0.16, 0.18), (0.12, 0, hz - 0.01), m=M['black'], taper=(1, 0.8)),
                ball('Eye', 0.045, (0.14, 0, hz + 0.01), m=M['glow']),
                cyl('Antenna', 0.008, 0.26, (-0.05, 0.07, hz + 0.24), (12, -10, 0), m=M['black']),
                ball('AntennaTip', 0.016, (-0.07, 0.1, hz + 0.37), m=M['glow'])]
    else:
        head = [ball('Helmet', 0.16, (0, 0, hz), scale=(1.0, 0.92, 1.0), m=M['armor']),
                box('Jaw', (0.09, 0.18, 0.1), (0.11, 0, hz - 0.07), m=M['black'], taper=(0.8, 0.8)),
                box('Slit', (0.04, 0.16, 0.025), (0.14, 0, hz + 0.02), m=M['glow'], bevel=0),
                cyl('HornL', 0.045, 0.3, (-0.03, 0.12, hz + 0.18), (-35, -25, 0), m=M['bone'], r2=0.005),
                cyl('HornR', 0.045, 0.3, (-0.03, -0.12, hz + 0.18), (35, -25, 0), m=M['bone'], r2=0.005)]
    flash = cyl('MuzzleFlash', 0.07, 0.25, (tip[0] + 0.12, tip[1], tip[2]), (0, 90, 0), m=M['flash'], r2=0.0, seg=8)
    attach(arm, 'chest', chest, plate, light, stripe, *pads, neck, *pack, *arms, *gun)
    attach(arm, 'head', *head)
    # the flash lives on the muzzle bone, which sits at the barrel tip and is scaled to nothing except when firing
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones['muzzle']; eb.head = tip; eb.tail = (tip[0] + 0.1, tip[1], tip[2])
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    attach(arm, 'muzzle', flash)
    if c['k'] != 1.0:
        arm.scale = (c['k'],) * 3

    hid = ('muzzle',)
    def walk_pose(ph):
        def f(a):
            s = math.sin(ph)
            rot(a, 'thigh.L', (0, 1, 0), 26 * s); rot(a, 'thigh.R', (0, 1, 0), -26 * s)
            rot(a, 'shin.L', (0, 1, 0), 10 + 30 * max(0, s)); rot(a, 'shin.R', (0, 1, 0), 10 + 30 * max(0, -s))
            move(a, 'root', (0, 0, 0.035 * abs(math.cos(ph)) - 0.02))
            rot(a, 'chest', (0, 0, 1), 4 * s)
        return f
    action(arm, 'walk', [(1 + i * 2, walk_pose(i / 8 * 2 * math.pi)) for i in range(9)], hid)
    def shoot(kick, fl):
        def f(a):
            move(a, 'chest', (-0.04 * kick, 0, 0)); rot(a, 'chest', (0, 1, 0), -3 * kick)
            s = 1.0 * fl + 0.001; a.pose.bones['muzzle'].scale = (s, s * (0.8 + 0.4 * fl), s)
        return f
    action(arm, 'shoot', [(1, shoot(1, 1)), (3, shoot(0.6, 0.55)), (5, shoot(0.2, 0.0))], hid)
    def die(t):
        def f(a):
            e = t * t * (3 - 2 * t)
            rot(a, 'root', (0, 1, 0), -86 * e); move(a, 'root', (0, 0, 0.17 * e))
            rot(a, 'thigh.L', (0, 1, 0), -20 * e); rot(a, 'shin.L', (0, 1, 0), 45 * e)
            rot(a, 'head', (0, 1, 0), -15 * e); rot(a, 'chest', (1, 0, 0), 8 * e)
        return f
    action(arm, 'die', [(1 + i * 2, die(i / 6)) for i in range(7)], hid)
    return arm

# ---------------- walker ----------------
def walker(fac):
    p, M = PAL[fac], materials(PAL[fac])
    arm = rig([
        ('root', (0, 0, 0), (0, 0, 0.5), None),
        ('hip', (0, 0, 2.5), (0, 0, 2.9), 'root'),
        ('thigh.L', (0, 0.62, 2.45), (0.45, 0.7, 1.45), 'hip'), ('shin.L', (0.45, 0.7, 1.45), (-0.2, 0.7, 0.35), 'thigh.L'),
        ('thigh.R', (0, -0.62, 2.45), (0.45, -0.7, 1.45), 'hip'), ('shin.R', (0.45, -0.7, 1.45), (-0.2, -0.7, 0.35), 'thigh.R'),
        ('muzzle', (2.4, -1.05, 3.05), (2.6, -1.05, 3.05), 'hip'),
    ])
    for s, y in (('L', 0.7), ('R', -0.7)):
        th = box('Thigh' + s, (0.38, 0.32, 1.15), (0.22, y, 1.95), (0, -24, 0), m=M['armorD'])
        tp = box('ThighArmor' + s, (0.12, 0.36, 0.8), (0.42, y, 2.0), (0, -24, 0), m=M['armor'])
        kn = cyl('Knee' + s, 0.24, 0.42, (0.45, y, 1.45), (90, 0, 0), m=M['metal'])
        sh = box('Shin' + s, (0.3, 0.28, 1.2), (0.12, y, 0.9), (0, 30, 0), m=M['armorD'], taper=(0.8, 0.9))
        sp = box('ShinPlate' + s, (0.1, 0.3, 0.9), (0.28, y, 0.95), (0, 30, 0), m=M['accent'])
        ft = box('Foot' + s, (0.95, 0.42, 0.2), (0.0, y, 0.1), m=M['black'], taper=(0.8, 0.9))
        toe = box('Toe' + s, (0.3, 0.44, 0.14), (0.45, y, 0.08), m=M['metal'], taper=(0.6, 1))
        attach(arm, 'thigh.' + s, th, tp)
        attach(arm, 'shin.' + s, kn, sh, sp, ft, toe)
    hull = [
        box('Hip', (0.9, 1.6, 0.4), (0, 0, 2.45), m=M['metal']),
        box('Body', (1.8, 1.6, 0.95), (0.1, 0, 3.0), m=M['armor'], taper=(0.85, 0.9), bevel=0.04),
        box('Belly', (1.5, 1.3, 0.25), (0.1, 0, 2.5), m=M['armorD']),
        box('Cockpit', (0.6, 1.0, 0.5), (0.95, 0, 3.15), m=M['armorD'], taper=(0.6, 0.85), bevel=0.04),
        box('Canopy', (0.08, 0.7, 0.3), (1.22, 0, 3.18), (0, -25, 0), m=M['glow'], bevel=0.01),
        box('Stripe', (1.82, 1.62, 0.12), (0.1, 0, 2.78), m=M['accent'], bevel=0.005),
        box('Exhaust', (0.35, 0.8, 0.5), (-0.85, 0, 3.15), m=M['metal']),
        cyl('Vent1', 0.1, 0.4, (-0.85, 0.25, 3.5), m=M['black']), cyl('Vent2', 0.1, 0.4, (-0.85, -0.25, 3.5), m=M['black']),
        cyl('Mast', 0.02, 0.6, (-0.4, 0.55, 3.75), m=M['black']), ball('Beacon', 0.05, (-0.4, 0.55, 4.07), m=mat('Red', srgb('FF3030'), 0, 0.3, 8)),
        # main cannon (right) and rotary gun (left)
        box('CannonMount', (0.6, 0.45, 0.55), (0.3, -1.0, 3.05), m=M['armorD']),
        cyl('Cannon', 0.17, 2.0, (1.3, -1.05, 3.05), (0, 90, 0), m=M['metal'], seg=20),
        cyl('CannonBrake', 0.23, 0.3, (2.25, -1.05, 3.05), (0, 90, 0), m=M['black']),
        cyl('CannonRing', 0.2, 0.12, (0.65, -1.05, 3.05), (0, 90, 0), m=M['accent']),
        box('GunMount', (0.5, 0.4, 0.45), (0.3, 1.0, 3.0), m=M['armorD']),
        *[cyl(f'Rotary{i}', 0.05, 1.1, (1.0, 1.0 + 0.09 * math.cos(i * 1.05), 3.0 + 0.09 * math.sin(i * 1.05)), (0, 90, 0), m=M['black'], seg=8) for i in range(6)],
    ]
    if fac == 'cobalt': hull.append(box('CannonCoil', (1.6, 0.03, 0.03), (1.3, -0.85, 3.2), m=M['glow'], bevel=0))
    if fac == 'ashen': hull += [cyl(f'Spike{i}', 0.07, 0.5, (-0.5 + i * 0.45, 0, 3.6), (0, -20, 0), m=M['bone'], r2=0.0, seg=8) for i in range(4)]
    attach(arm, 'hip', *hull)
    flash = cyl('MuzzleFlash', 0.25, 0.7, (2.65, -1.05, 3.05), (0, 90, 0), m=M['flash'], r2=0.0, seg=10)
    attach(arm, 'muzzle', flash)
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
    return arm

# ---------------- tank (hull + Turret* parts) ----------------
def tank(fac):
    p, M = PAL[fac], materials(PAL[fac])
    hover = fac == 'cobalt'
    # everything sits on the hull's real top surface
    if hover: hz, hh = 0.85, 0.5      # hull centre height, hull thickness (floats on four glowing pads)
    else:     hz, hh = 0.98, 0.7      # tracked
    top = hz + hh / 2
    tz = top + 0.27                   # turret centre
    arm = rig([
        ('root', (0, 0, 0), (0, 0, 0.5), None),
        ('turret', (-0.2, 0, tz - 0.15), (-0.2, 0, tz + 0.2), 'root'),
        ('barrel', (0.4, 0, tz), (1.0, 0, tz), 'turret'),
        ('muzzle', (2.75, 0, tz), (2.9, 0, tz), 'barrel'),
    ])
    hull = []
    if hover:
        hull += [box('Hull', (4.0, 2.2, hh), (-0.1, 0, hz), m=M['armor'], taper=(0.88, 0.8), bevel=0.05),
                 box('Prow', (1.1, 1.7, hh * 0.8), (2.35, 0, hz - 0.05), (0, 0, 0), m=M['armor'], taper=(0.25, 0.55), bevel=0.04),
                 box('Underside', (3.8, 1.9, 0.22), (0, 0, hz - hh / 2 - 0.08), m=M['armorD'])]
        pads = ((1.35, 0.85), (1.35, -0.85), (-1.35, 0.85), (-1.35, -0.85))
        hull += [cyl(f'HoverPad{i}', 0.36, 0.2, (x, y, hz - hh / 2 - 0.2), m=M['metal']) for i, (x, y) in enumerate(pads)]
        hull += [cyl(f'HoverGlow{i}', 0.3, 0.04, (x, y, hz - hh / 2 - 0.32), m=M['glow']) for i, (x, y) in enumerate(pads)]
        hull += [box(f'Fin{s}', (1.4, 0.06, 0.3), (-1.2, y, top + 0.1), (0, 0, 0), m=M['armorD'], taper=(0.5, 1), shift=(-0.3, 0)) for s, y in (('L', 0.8), ('R', -0.8))]
        lights = (2.55, 0.32, hz - 0.02)
    else:
        for s, y in (('L', 1.05), ('R', -1.05)):
            hull += [box('Track' + s, (4.4, 0.55, 0.72), (0, y, 0.38), m=M['black'], bevel=0.14)]
            hull += [box(f'Tread{s}{i}', (0.12, 0.58, 0.06), (-1.95 + i * 0.355, y, 0.76), m=M['metal'], bevel=0.0) for i in range(12)]
            hull += [cyl(f'Wheel{s}{i}', 0.22, 0.6, (-1.6 + i * 0.8, y, 0.36), (90, 0, 0), m=M['metal']) for i in range(5)]
            hull += [box('Skirt' + s, (3.7, 0.08, 0.38), (0, y + (0.31 if y > 0 else -0.31), 0.62), m=M['armorD'])]
        hull += [box('Hull', (3.9, 1.7, hh), (-0.1, 0, hz), m=M['armor'], taper=(0.94, 0.9), bevel=0.05),
                 # sloped front plate
                 box('Glacis', (0.95, 1.66, 0.12), (2.05, 0, hz + 0.05), (0, 32, 0), m=M['armor'], bevel=0.03),
                 box('NoseBlock', (0.5, 1.6, hh * 0.55), (2.0, 0, hz - 0.18), m=M['armorD'])]
        lights = (2.28, 0.6, hz - 0.08)
    hull += [box('Stripe', (0.28, 1.4 if not hover else 1.5, 0.04), (1.25, 0, top + 0.01), m=M['accent'], bevel=0.005),
             box('EngineDeck', (1.1, 1.2, 0.1), (-1.45, 0, top + 0.05), m=M['metal']),
             *[box(f'Grille{i}', (0.06, 1.0, 0.04), (-1.85 + i * 0.16, 0, top + 0.12), m=M['black'], bevel=0) for i in range(6)],
             box('Exhaust', (0.2, 0.5, 0.25), (-2.05, 0.45, top - 0.05), m=M['black']),
             ball('HeadlightL', 0.07, (lights[0], lights[1], lights[2]), m=M['glow']),
             ball('HeadlightR', 0.07, (lights[0], -lights[1], lights[2]), m=M['glow'])]
    if fac == 'ashen':
        for i in range(5):
            hull += [cyl(f'HullSpikeL{i}', 0.08, 0.45, (-1.5 + i * 0.75, 0.82, top + 0.15), (-30, 0, 0), m=M['bone'], r2=0.0, seg=8),
                     cyl(f'HullSpikeR{i}', 0.08, 0.45, (-1.5 + i * 0.75, -0.82, top + 0.15), (30, 0, 0), m=M['bone'], r2=0.0, seg=8)]
        hull += [box('Ram', (0.3, 1.9, 0.4), (2.3, 0, 0.55), m=M['metal'], taper=(0.4, 1))]
    attach(arm, 'root', *hull)
    if fac == 'cobalt':
        turret = [cyl('Turret_Base', 0.82, 0.5, (-0.2, 0, tz), m=M['armor'], r2=0.62, seg=6),
                  box('Turret_Stripe', (0.08, 1.0, 0.06), (0.3, 0, tz + 0.24), m=M['glow'], bevel=0)]
    else:
        turret = [box('Turret_Base', (1.7, 1.35, 0.52), (-0.2, 0, tz), m=M['armor'], taper=(0.82, 0.85), bevel=0.05),
                  box('Turret_Stripe', (0.16, 1.37, 0.53), (0.3, 0, tz), m=M['accent'], bevel=0.005)]
    turret += [box('Turret_Hatch', (0.45, 0.45, 0.1), (-0.55, 0.25, tz + 0.29), m=M['armorD']),
               box('Turret_Sensor', (0.2, 0.15, 0.15), (0.3, 0.52, tz + 0.2), m=M['metal']),
               ball('Turret_Lens', 0.05, (0.41, 0.52, tz + 0.2), m=M['glow']),
               cyl('Turret_Mg', 0.03, 0.5, (0.0, -0.4, tz + 0.38), (0, 90, 0), m=M['black'], seg=8)]
    if fac == 'ashen': turret += [cyl(f'Turret_Spike{i}', 0.06, 0.35, (-0.6 + i * 0.4, 0, tz + 0.4), (0, -20, 0), m=M['bone'], r2=0.0, seg=8) for i in range(3)]
    barrel = [box('Turret_Mantlet', (0.4, 0.6, 0.4), (0.6, 0, tz), m=M['armorD']),
              cyl('Turret_Barrel', 0.11, 2.1, (1.75, 0, tz), (0, 90, 0), m=M['metal'], seg=16),
              cyl('Turret_Brake', 0.16, 0.3, (2.75, 0, tz), (0, 90, 0), m=M['black'])]
    if fac == 'cobalt': barrel.append(box('Turret_Coil', (1.8, 0.04, 0.04), (1.75, 0, tz + 0.14), m=M['glow'], bevel=0))
    attach(arm, 'turret', *turret)
    attach(arm, 'barrel', *barrel)
    attach(arm, 'muzzle', cyl('Turret_Flash', 0.3, 0.9, (3.25, 0, tz), (0, 90, 0), m=M['flash'], r2=0.0, seg=10))
    hid = ('muzzle',)
    action(arm, 'aim', [(1, lambda a: None)], hid)
    def fire(kick, fl):
        def f(a):
            move(a, 'barrel', (-0.35 * kick, 0, 0))
            s = fl + 0.001; a.pose.bones['muzzle'].scale = (s, s, s)
        return f
    action(arm, 'fire', [(1, fire(1, 1)), (3, fire(0.5, 0.3)), (5, fire(0, 0))], hid)
    return arm

# ---------------- gunship ----------------
def gunship(fac):
    p, M = PAL[fac], materials(PAL[fac])
    z = 2.0
    arm = rig([('root', (0, 0, 0), (0, 0, 0.5), None), ('body', (0, 0, z), (0.5, 0, z), 'root')])
    parts = [
        box('Fuselage', (4.6, 1.1, 0.75), (0, 0, z), m=M['armor'], taper=(0.9, 0.75), bevel=0.06),
        box('Nose', (1.4, 0.9, 0.6), (2.6, 0, z - 0.05), m=M['armor'], taper=(0.25, 0.5), shift=(0.3, 0), bevel=0.04),
        box('Canopy', (1.0, 0.6, 0.35), (1.5, 0, z + 0.45), m=M['glass'], taper=(0.6, 0.8), bevel=0.06),
        box('Belly', (3.6, 0.9, 0.25), (-0.1, 0, z - 0.45), m=M['armorD']),
        box('Tail', (1.2, 0.4, 0.9), (-2.4, 0, z + 0.45), m=M['armorD'], taper=(0.5, 0.6), shift=(-0.35, 0)),
        box('Stripe', (0.4, 1.12, 0.77), (0.3, 0, z), m=M['accent'], bevel=0.005),
    ]
    for s, y in (('L', 1), ('R', -1)):
        parts += [box('Wing' + s, (1.5, 2.6, 0.14), (-0.3, y * 1.7, z + 0.05), m=M['armorD'], taper=(0.55, 1), shift=(-0.4, 0), bevel=0.02),
                  cyl('Engine' + s, 0.32, 1.6, (-0.5, y * 2.7, z), (0, 90, 0), m=M['metal'], seg=20),
                  cyl('EngineIntake' + s, 0.34, 0.2, (0.3, y * 2.7, z), (0, 90, 0), m=M['armor']),
                  cyl('EngineGlow' + s, 0.26, 0.05, (-1.32, y * 2.7, z), (0, 90, 0), m=M['glow']),
                  box('WingTip' + s, (0.4, 0.1, 0.1), (-0.6, y * 3.05, z + 0.05), m=M['accent']),
                  cyl('Pod' + s, 0.12, 1.0, (0.6, y * 1.25, z - 0.25), (0, 90, 0), m=M['black'], seg=12)]
    if fac == 'ashen': parts += [cyl(f'Fin{i}', 0.08, 0.5, (-1.5 + i * 0.7, 0, z + 0.55), (0, -25, 0), m=M['bone'], r2=0.0, seg=8) for i in range(3)]
    if fac == 'cobalt': parts += [box('Spine', (3.4, 0.05, 0.05), (0, 0, z + 0.4), m=M['glow'], bevel=0)]
    attach(arm, 'body', *parts)
    action(arm, 'fly', [(1, lambda a: rot(a, 'body', (1, 0, 0), 0)), (5, lambda a: move(a, 'body', (0, 0, 0.06))), (9, lambda a: None)])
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
