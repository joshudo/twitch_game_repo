"""
VOIDFRONT terrain scenery for Blender: rock formations, void crystals and battlefield/environment props.

  blender --background --factory-startup --python tools/blender/build_environment.py -- --out models/environment [--only mesa,tree]

Rendered like buildings (render_sprites.py --type structure, one fixed angle) into sprites/env_<name>.png.
Rocks are sculpted from noise-displaced meshes with layered strata and ash settled on the upward faces.
Sizes are real metres (the game draws 33 px per metre).
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, noise

here = os.path.dirname(os.path.abspath(__file__))
ns = {'__name__': 'build_units_lib'}
src = open(os.path.join(here, 'build_units.py'), encoding='utf-8').read().replace('\nmain()\n', '\n')
exec(compile(src, 'build_units.py', 'exec'), ns)
mat, box, rbox, cyl, ball, srgb, reset_scene = ns['mat'], ns['box'], ns['rbox'], ns['cyl'], ns['ball'], ns['srgb'], ns['reset_scene']

# ---------------- materials ----------------
def rock_mat(name, base, top, strata=None):
    """rock that is darker in crevices, banded with strata, with pale ash on upward-facing surfaces"""
    m = bpy.data.materials.new(name)
    if getattr(m, 'node_tree', None) is None: m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    b.inputs['Roughness'].default_value = 0.88
    geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], sep.inputs[0])
    up = nt.nodes.new('ShaderNodeMapRange'); up.inputs['From Min'].default_value = 0.55; up.inputs['From Max'].default_value = 0.85
    L(sep.outputs['Z'], up.inputs['Value'])
    tex = nt.nodes.new('ShaderNodeTexNoise'); tex.inputs['Scale'].default_value = 3.0; tex.inputs['Detail'].default_value = 10
    # mix rock â†’ ash by how much the face points up, broken up with noise
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; L(up.outputs['Result'], mul.inputs[0]); L(tex.outputs['Fac'], mul.inputs[1])
    mul2 = nt.nodes.new('ShaderNodeMath'); mul2.operation = 'MULTIPLY'; mul2.inputs[1].default_value = 1.2; L(mul.outputs[0], mul2.inputs[0])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.clamp_factor = True
    L(mul2.outputs[0], mix.inputs['Factor'])
    base_col = (*base, 1)
    if strata:
        # horizontal bands from object-space height
        tc = nt.nodes.new('ShaderNodeTexCoord'); sz = nt.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sz.inputs[0])
        wave = nt.nodes.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 1.6; wave.inputs['Distortion'].default_value = 4; wave.inputs['Detail'].default_value = 3
        L(tc.outputs['Object'], wave.inputs['Vector'])
        band = nt.nodes.new('ShaderNodeMix'); band.data_type = 'RGBA'; band.clamp_factor = True
        band.inputs[6].default_value = base_col; band.inputs[7].default_value = (*strata, 1)
        L(wave.outputs['Fac'], band.inputs['Factor']); L(band.outputs[2], mix.inputs[6])
    else:
        mix.inputs[6].default_value = base_col
    mix.inputs[7].default_value = (*top, 1)
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.6
    L(mix.outputs[2], ao.inputs['Color']); L(ao.outputs['Color'], b.inputs['Base Color'])
    # fine surface relief
    n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 18; n2.inputs['Detail'].default_value = 12
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35; bump.inputs['Distance'].default_value = 0.05
    L(n2.outputs['Fac'], bump.inputs['Height']); L(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def M():
    return dict(
        basalt=rock_mat('Basalt', srgb('3C3833'), srgb('5E5850'), strata=srgb('2C2926')),
        rust=rock_mat('RustRock', srgb('5A3A2A'), srgb('6E5E50'), strata=srgb('6E4632')),
        shale=rock_mat('Shale', srgb('45484C'), srgb('63605A'), strata=srgb('33363A')),
        crystal=mat('VoidCrystal', srgb('B46BFF'), 0.0, 0.1, 2.2), crystalD=mat('VoidCrystalDark', srgb('5A2A9A'), 0.2, 0.15, 1.5),
        bone=mat('Bone', srgb('CFC4B0'), 0.0, 0.65, grain=2), boneD=mat('BoneDark', srgb('8A7E6A'), 0.0, 0.8, grain=2),
        wood=mat('Charred', srgb('2A221C'), 0.0, 0.9, grain=3), metal=mat('Steel', srgb('3A3F46'), 0.85, 0.4, grain=1),
        rustM=mat('RustMetal', srgb('6A3A24'), 0.4, 0.75, grain=3), plate=mat('Plate', srgb('59616B'), 0.5, 0.45, grain=1),
        black=mat('Black', srgb('121315'), 0.3, 0.7), drum=mat('Drum', srgb('7A2E22'), 0.5, 0.55, grain=2),
        fire=mat('Fire', srgb('FF7A20'), 0, 0.5, 14.0), ember=mat('Ember', srgb('FF3A10'), 0, 0.5, 5.0),
        glowC=mat('PlantGlow', srgb('3AF0D0'), 0, 0.3, 6.0), stalk=mat('Stalk', srgb('2E3A34'), 0.0, 0.6, grain=2),
        ceramic=mat('Insulator', srgb('C8D0D8'), 0.1, 0.3), cable=mat('Cable', srgb('16171A'), 0.2, 0.6),
    )

# ---------------- sculpted rock ----------------
def rock(name, radius, height, seed, loc=(0, 0, 0), m=None, rough=0.35, mesa=0.0, terrace=0.0, sx=1.0, sy=1.0, spike=0.0, rotz=0.0):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1.0)
    off = Vector((seed * 1.37, seed * 2.11, seed * 0.73))
    for v in bm.verts:
        p = v.co.copy()
        n = noise.noise(p * 1.4 + off) * 0.55 + noise.noise(p * 3.7 + off) * 0.25 + noise.noise(p * 9.0 + off) * 0.09
        if spike: n += max(0, noise.noise(p * 2.2 + off * 2)) * spike * max(0, p.z)
        p *= (1 + rough * n)
        x, y, z = p.x * radius * sx, p.y * radius * sy, p.z * height
        if mesa and z > height * mesa: z = height * mesa + (z - height * mesa) * 0.12   # flat-topped butte
        if terrace:                                                                       # stepped strata ledges
            step = height * terrace; q = math.floor(z / step) * step
            z = q + (z - q) * 0.35 if z > 0 else z
            if z > 0: g = 1 + 0.08 * math.sin(q * 7 + seed); x *= g; y *= g
        if z < 0: z *= 0.15                                                               # bury the underside
        v.co = Vector((x, y, z))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = (0, 0, rotz)
    if m: me.materials.append(m)
    return ob

def scatter(prefix, n, R, seed, m, size=(0.15, 0.5), ring=(0.7, 1.4)):
    rnd = random.Random(seed); out = []
    for i in range(n):
        a = rnd.random() * math.tau; d = R * rnd.uniform(*ring); s = rnd.uniform(*size)
        out.append(rock(f'{prefix}{i}', s, s * rnd.uniform(0.5, 0.9), seed * 10 + i, (math.cos(a) * d, math.sin(a) * d * 0.8, 0), m, rough=0.5, rotz=rnd.random() * 6))
    return out

def boulder():
    m = MAT
    return [rock('Main', 2.0, 1.9, 3, m=m['basalt'], rough=0.4, sx=1.1), rock('Side', 1.2, 1.1, 7, (1.6, -0.8, 0), m['basalt'], rough=0.45),
            rock('Chip', 0.8, 0.6, 11, (-1.7, 0.6, 0), m['basalt']), *scatter('Peb', 9, 2.2, 4, m['basalt'])]

def boulder2():
    m = MAT
    return [rock('Main', 1.8, 2.3, 21, m=m['rust'], rough=0.45, spike=0.4), rock('Lean', 1.3, 1.6, 23, (-1.4, 0.5, 0), m['rust'], rough=0.5),
            *scatter('Peb', 10, 2.0, 5, m['rust'])]

def mesa():
    m = MAT
    return [rock('Butte', 3.5, 3.6, 31, m=m['rust'], rough=0.3, mesa=0.62, terrace=0.24, sx=1.15),
            rock('Talus1', 1.3, 0.9, 33, (2.9, -1.4, 0), m['rust'], rough=0.5), rock('Talus2', 1.0, 0.7, 35, (-3.1, 1.0, 0), m['rust'], rough=0.5),
            *scatter('Scree', 16, 3.4, 6, m['rust'], (0.15, 0.45), (0.95, 1.35))]

def mesa2():
    m = MAT
    return [rock('Plateau', 3.8, 2.8, 41, m=m['shale'], rough=0.28, mesa=0.7, terrace=0.3, sx=1.2, sy=0.9),
            rock('Spur', 1.6, 2.2, 43, (2.6, 1.6, 0), m['shale'], rough=0.35, mesa=0.75, terrace=0.3),
            *scatter('Scree', 14, 3.6, 7, m['shale'], (0.15, 0.5), (0.95, 1.3))]

def spire():
    m = MAT
    return [rock('SpireA', 1.0, 5.6, 51, m=m['basalt'], rough=0.35, spike=0.5), rock('SpireB', 0.8, 3.9, 53, (1.3, -0.6, 0), m['basalt'], rough=0.4, spike=0.5),
            rock('SpireC', 0.7, 2.8, 55, (-1.2, 0.7, 0), m['basalt'], rough=0.45, spike=0.4), rock('Base', 2.2, 0.9, 57, m=m['basalt'], rough=0.5),
            *scatter('Peb', 10, 2.3, 8, m['basalt'])]

def crystal():
    m = MAT; rnd = random.Random(61)
    parts = [rock('Host', 2.0, 1.6, 61, m=m['shale'], rough=0.45), *scatter('Peb', 8, 2.0, 9, m['shale'])]
    for i in range(14):
        a = rnd.random() * math.tau; d = rnd.uniform(0, 1.4); h = rnd.uniform(1.4, 4.2) * (1.2 if d < 0.6 else 1); w = rnd.uniform(0.32, 0.6)
        tilt = (rnd.uniform(-25, 25), rnd.uniform(-25, 25), 0)
        parts.append(cyl(f'Shard{i}', w, h, (math.cos(a) * d, math.sin(a) * d, 0.8 + h * 0.4), tilt, m=m['crystal'] if i % 3 else m['crystalD'], r2=0.0, seg=6, smooth=False))
    return parts

def small():
    m = MAT
    return [rock('A', 1.0, 0.8, 71, m=m['basalt'], rough=0.5), rock('B', 0.7, 0.6, 73, (0.9, 0.5, 0), m['basalt'], rough=0.5),
            rock('C', 0.5, 0.45, 75, (-0.8, -0.4, 0), m['basalt'], rough=0.5), *scatter('Peb', 7, 1.2, 10, m['basalt'])]

# ---------------- scenery props ----------------
def branch(prefix, base, direction, length, radius, depth, rnd, m, out):
    d = Vector(direction).normalized(); tip = Vector(base) + d * length
    q = d.to_track_quat('Z', 'Y').to_euler()
    out.append(cyl(f'{prefix}', radius, length, tuple(Vector(base) + d * length / 2), tuple(math.degrees(x) for x in q), m=m, r2=radius * 0.6, seg=8))
    if depth <= 0: return
    for k in range(2 if depth < 2 else 3):
        nd = (d + Vector((rnd.uniform(-0.9, 0.9), rnd.uniform(-0.9, 0.9), rnd.uniform(-0.1, 0.5)))).normalized()
        branch(f'{prefix}_{k}', tip, nd, length * rnd.uniform(0.5, 0.7), radius * 0.6, depth - 1, rnd, m, out)

def tree():
    rnd = random.Random(81); out = []
    branch('Trunk', (0, 0, 0), (0.1, 0.05, 1), 3.2, 0.22, 3, rnd, MAT['wood'], out)
    out.append(rock('Roots', 0.6, 0.35, 81, m=MAT['basalt'], rough=0.6))
    return out

def pylon():
    m = MAT; out = []
    for i, (sx, sy) in enumerate([(1, 1), (1, -1), (-1, -1), (-1, 1)]):
        a = Vector((sx * 0.9, sy * 0.9, 0)); b = Vector((sx * 0.25, sy * 0.25, 8.5)); d = b - a
        out.append(cyl(f'Leg{i}', 0.07, d.length, tuple(a + d / 2), tuple(math.degrees(x) for x in d.to_track_quat('Z', 'Y').to_euler()), m=m['metal'], seg=6))
    for k in range(1, 8):
        z = 8.5 * k / 8; w = 0.9 * (1 - 0.72 * z / 8.5)
        for j, (dx, dy, rz) in enumerate([(0, w, 0), (0, -w, 0), (w, 0, 90), (-w, 0, 90)]):
            out.append(box(f'Brace{k}_{j}', (w * 2.6, 0.04, 0.04), (dx, dy, z - 0.5), (0, 35 if k % 2 else -35, rz), m=m['metal'], bevel=0))
    out.append(box('Arm', (0.15, 4.2, 0.18), (0, 0, 8.3), m=m['metal'], bevel=0))
    out.append(box('ArmTop', (0.12, 2.4, 0.12), (0, 0, 9.4), m=m['metal'], bevel=0))
    for j, y in enumerate((-2.0, 0.0, 2.0)):
        out.append(cyl(f'Ins{j}', 0.08, 0.5, (0, y, 7.95), m=m['ceramic'], seg=10))
        # sagging cable running off in both directions (the next pylon is off-screen)
        for s in (-1, 1):
            for k in range(6):
                t0, t1 = k / 6, (k + 1) / 6
                p0 = Vector((s * t0 * 7, y, 7.7 - 1.6 * math.sin(t0 * math.pi * 0.5))); p1 = Vector((s * t1 * 7, y, 7.7 - 1.6 * math.sin(t1 * math.pi * 0.5)))
                d = p1 - p0
                out.append(cyl(f'Cab{j}{s}{k}', 0.025, d.length, tuple(p0 + d / 2), tuple(math.degrees(x) for x in d.to_track_quat('Z', 'Y').to_euler()), m=m['cable'], seg=5))
    out.append(cyl('Footing', 1.4, 0.3, (0, 0, 0.15), m=mat('Concrete', srgb('5E5A54'), 0, 0.9, grain=2), seg=4))
    return out

def pipe():
    m = MAT; out = []
    out.append(cyl('Pipe', 0.45, 9.0, (0, 0, 1.2), (0, 90, 0), m=m['rustM'], seg=24))
    for i in range(5):
        x = -3.6 + i * 1.8
        out += [cyl(f'Collar{i}', 0.5, 0.18, (x, 0, 1.2), (0, 90, 0), m=m['metal'], seg=24),
                box(f'Support{i}', (0.2, 1.0, 0.8), (x, 0, 0.4), m=m['plate'], bevel=0.02)]
    out += [cyl('ValveStem', 0.06, 0.5, (0.9, 0, 1.85), m=m['metal'], seg=8)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.04, location=(0.9, 0, 2.1)); wv = bpy.context.active_object; wv.data.materials.append(m['ember']); out.append(wv)
    # broken end, leaking into a dark puddle
    out += [cyl('BrokenEnd', 0.47, 0.3, (4.6, 0, 1.0), (0, 70, 10), m=m['rustM'], seg=24),
            cyl('Puddle', 1.6, 0.02, (5.6, 0.4, 0.01), m=mat('Sludge', srgb('101410'), 0.6, 0.05), seg=24)]
    return out

def barrels():
    m = MAT; out = []
    for i, (x, y, tilt) in enumerate([(0, 0, 0), (0.75, 0.35, 0), (-0.55, 0.6, 0), (1.3, -0.6, 80)]):
        out.append(cyl(f'Drum{i}', 0.3, 0.9, (x, y, 0.45 if not tilt else 0.3), (0, tilt, 20 * i), m=m['drum'] if i != 2 else m['metal'], seg=16))
        out.append(cyl(f'Rim{i}', 0.31, 0.04, (x, y, 0.88 if not tilt else 0.3), (0, tilt, 0), m=m['black'], seg=16))
    out += [cyl('Flame', 0.26, 1.0, (0, 0, 1.4), m=m['fire'], r2=0.0, seg=10), cyl('Flame2', 0.18, 0.7, (0.1, 0.05, 1.5), (8, 6, 0), m=m['ember'], r2=0.0, seg=8),
            *scatter('Debris', 6, 1.4, 12, m['basalt'], (0.1, 0.25))]
    return out

def bones():
    """remains of a huge alien beast: spine, arching ribs and a horned skull"""
    m = MAT; out = []
    for i in range(10):
        x = -4 + i * 0.9
        out.append(ball(f'Vert{i}', 0.32, (x, 0, 0.35 + 0.1 * math.sin(i * 0.5)), scale=(1.2, 1, 0.9), m=m['bone']))
        if 1 <= i <= 7:
            h = 2.6 * math.sin((i - 0.5) / 8 * math.pi) + 0.6
            for s in (-1, 1):
                for k in range(9):
                    t0, t1 = k / 9, (k + 1) / 9
                    p0 = Vector((x, s * 2.0 * math.sin(t0 * math.pi * 0.55), 0.3 + h * math.sin(t0 * math.pi * 0.9)))
                    p1 = Vector((x, s * 2.0 * math.sin(t1 * math.pi * 0.55), 0.3 + h * math.sin(t1 * math.pi * 0.9)))
                    d = p1 - p0
                    out.append(cyl(f'Rib{i}{s}{k}', 0.13 * (1 - 0.4 * t0), d.length + 0.12, tuple(p0 + d / 2),
                                   tuple(math.degrees(x_) for x_ in d.to_track_quat('Z', 'Y').to_euler()), m=m['bone'] if (i + k) % 3 else m['boneD'], seg=8))
    out += [rbox('Skull', (1.8, 1.2, 1.0), (5.0, 0, 0.6), (0, 8, 0), m=m['bone'], r=0.4, taper=(0.6, 0.7)),
            ball('Socket', 0.2, (5.45, 0.32, 0.85), scale=(0.6, 1, 0.8), m=m['boneD']), ball('Socket2', 0.2, (5.45, -0.32, 0.85), scale=(0.6, 1, 0.8), m=m['boneD']),
            rbox('Jaw', (1.4, 0.9, 0.3), (5.1, 0, 0.12), (0, -6, 0), m=m['boneD'], r=0.12, taper=(0.7, 0.8)),
            cyl('HornA', 0.22, 1.8, (4.6, 0.6, 1.6), (-30, -40, 0), m=m['boneD'], r2=0.0, seg=10), cyl('HornB', 0.22, 1.8, (4.6, -0.6, 1.6), (30, -40, 0), m=m['boneD'], r2=0.0, seg=10),
            *scatter('Sand', 10, 4.0, 13, m['rust'], (0.2, 0.5))]
    return out

def plant():
    """alien tendril growth with glowing pods"""
    m = MAT; rnd = random.Random(91); out = [rock('Bed', 1.2, 0.4, 91, m=m['basalt'], rough=0.6)]
    for i in range(7):
        a = rnd.random() * math.tau; base = Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, 0.2))
        pts = [base]; d = Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 1)).normalized(); L = rnd.uniform(1.4, 2.8)
        for k in range(5):
            d = (d + Vector((rnd.uniform(-0.4, 0.4), rnd.uniform(-0.4, 0.4), -0.05 * k))).normalized(); pts.append(pts[-1] + d * L / 5)
        for k in range(5):
            dd = pts[k + 1] - pts[k]
            out.append(cyl(f'Tendril{i}{k}', 0.09 * (1 - k / 6), dd.length + 0.04, tuple(pts[k] + dd / 2), tuple(math.degrees(x) for x in dd.to_track_quat('Z', 'Y').to_euler()), m=m['stalk'], seg=8))
        out.append(ball(f'Pod{i}', rnd.uniform(0.14, 0.24), tuple(pts[-1]), scale=(1, 1, 1.4), m=m['glowC']))
    return out

def hulk():
    """crashed dropship, half buried, broken in two"""
    m = MAT; out = []
    out += [rbox('Fore', (6.0, 3.0, 2.2), (2.6, 0, 0.7), (0, -8, 6), m=m['plate'], r=0.4, taper=(0.75, 0.8)),
            rbox('Nose', (2.4, 2.4, 1.8), (6.0, 0.3, 0.4), (0, -14, 8), m=m['plate'], r=0.5, taper=(0.3, 0.5)),
            rbox('Aft', (4.6, 3.2, 2.4), (-3.6, 0.6, 0.6), (6, 10, -18), m=m['rustM'], r=0.4),
            rbox('Wing', (3.0, 5.6, 0.25), (-1.2, 3.8, 0.4), (14, 0, -10), m=m['plate'], r=0.08, taper=(0.6, 1)),
            cyl('Engine', 0.9, 2.2, (-6.2, 0.9, 0.9), (0, 80, -18), m=m['metal'], seg=20),
            cyl('EngineGlow', 0.7, 0.05, (-7.3, 0.7, 0.8), (0, 80, -18), m=m['ember'], seg=20),
            rbox('Canopy', (1.4, 1.6, 0.6), (4.4, 0.2, 1.8), (0, -14, 8), m=mat('Glass', srgb('0B1016'), 0.9, 0.1), r=0.2),
            *[box(f'Panel{i}', (0.8, 1.0, 0.06), (rnd_x, (i % 3 - 1) * 2.6, 0.05), (0, 0, i * 37), m=m['plate'], bevel=0.01) for i, rnd_x in enumerate((-2, 0.5, 3.5, -5, 7.5, 1.5))],
            *scatter('Dirt', 18, 4.5, 14, m['rust'], (0.3, 0.8), (0.4, 1.2))]
    return out

BUILDERS = {'boulder': boulder, 'boulder2': boulder2, 'mesa': mesa, 'mesa2': mesa2, 'spire': spire, 'crystal': crystal, 'small': small,
            'tree': tree, 'pylon': pylon, 'pipe': pipe, 'barrels': barrels, 'bones': bones, 'plant': plant, 'hulk': hulk}

def main():
    global MAT
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out, only = 'models/environment', None
    for i, a in enumerate(argv):
        if a == '--out': out = argv[i + 1]
        if a == '--only': only = set(argv[i + 1].split(','))
    out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
    n = 0
    for key, build in BUILDERS.items():
        if only and key not in only: continue
        reset_scene(); MAT = M()
        build()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, key + '.blend'))
        print(f'build_environment: {key}.blend'); n += 1
    print(f'build_environment: built {n} models in {out}')

main()
