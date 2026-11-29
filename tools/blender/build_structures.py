"""
VOIDFRONT buildings, warpgates and battlefield props for Blender.

  blender --background --factory-startup --python tools/blender/build_structures.py -- --out models/structures [--only bunker,gate_helios]

Buildings (render with --type structure): bunker, tower, gen, depot, turret, bay, ruin, wreck, gate_helios, gate_cobalt, gate_ashen
Props (render with --type prop): wall, sandbag, trap
Sizes are in metres (the game draws 33 px per metre). The ground contact point is the world origin.
Light strips are objects named Light*; the renderer turns them into a separate white layer the game tints with
the colour of whoever holds the base.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix

# reuse the unit builder's helpers (materials, rounded boxes, cylinders)
here = os.path.dirname(os.path.abspath(__file__))
ns = {'__name__': 'build_units_lib'}
src = open(os.path.join(here, 'build_units.py'), encoding='utf-8').read().replace('\nmain()\n', '\n')
exec(compile(src, 'build_units.py', 'exec'), ns)
mat, box, rbox, cyl, ball, srgb, PAL, reset_scene = ns['mat'], ns['box'], ns['rbox'], ns['cyl'], ns['ball'], ns['srgb'], ns['PAL'], ns['reset_scene']

def M():
    return dict(
        concrete=mat('Concrete', srgb('6E6A63'), 0.0, 0.85, grain=2), concreteD=mat('ConcreteDark', srgb('4A4741'), 0.0, 0.9, grain=2),
        plate=mat('Plate', srgb('59616B'), 0.45, 0.45, grain=1), plateD=mat('PlateDark', srgb('2E3339'), 0.4, 0.5, grain=1),
        metal=mat('Steel', srgb('3A3F46'), 0.85, 0.35, grain=0.6), black=mat('Black', srgb('121315'), 0.4, 0.6),
        hazard=mat('Hazard', srgb('D9A21E'), 0.1, 0.55, grain=1), rust=mat('Rust', srgb('5A3424'), 0.3, 0.8, grain=2),
        sand=mat('Sandbag', srgb('7A6A52'), 0.0, 0.95, grain=3), crate=mat('Crate', srgb('5A5034'), 0.0, 0.8, grain=2),
        crateG=mat('CrateGreen', srgb('3C4632'), 0.0, 0.8, grain=2), drum=mat('Drum', srgb('7A2E22'), 0.5, 0.5, grain=1),
        burnt=mat('Burnt', srgb('1C1714'), 0.2, 0.9, grain=3), ash=mat('Ash', srgb('3A3530'), 0.0, 1.0, grain=3),
        glass=mat('Glass', srgb('0B1016'), 0.9, 0.08), light=mat('LightStrip', srgb('FFFFFF'), 0, 0.4, 4.0),
        red=mat('Beacon', srgb('FF3030'), 0, 0.3, 8.0),
    )

def light(name, size, loc, rot=(0, 0, 0)):
    size = tuple(max(v, 0.16) for v in size)   # thick enough to read at game zoom
    return rbox('Light' + name, size, loc, rot, m=MAT['light'], r=min(size) * 0.3)

def stripes(prefix, x0, x1, y, z, h, n, m1, m2, depth=0.02, axis='x'):
    out = []
    w = (x1 - x0) / n
    for i in range(n):
        c = x0 + w * (i + 0.5)
        loc = (c, y, z) if axis == 'x' else (y, c, z)
        size = (w, depth, h) if axis == 'x' else (depth, w, h)
        out.append(box(f'{prefix}{i}', size, loc, (0, 0, 0), m=m1 if i % 2 else m2, bevel=0))
    return out

def sandbag_row(prefix, cx, cy, radius, a0, a1, rows=2, n=8):
    out = []
    for r in range(rows):
        for i in range(n):
            a = a0 + (a1 - a0) * (i + 0.5 * (r % 2)) / n
            out.append(rbox(f'{prefix}{r}_{i}', (0.55, 0.32, 0.22), (cx + math.cos(a) * radius, cy + math.sin(a) * radius, 0.12 + r * 0.21),
                            (0, 0, math.degrees(a) + 90), m=MAT['sand'], r=0.1))
    return out

def crates(prefix, x, y, n, seed=1):
    rnd = random.Random(seed); out = []
    for i in range(n):
        s = 0.55 + rnd.random() * 0.35
        z = 0
        out.append(rbox(f'{prefix}{i}', (s, s * 0.9, s * 0.8), (x + (i % 3) * 0.7 - 0.7 + rnd.uniform(-0.1, 0.1), y + (i // 3) * 0.75 + rnd.uniform(-0.1, 0.1), s * 0.4 + (0.8 if i >= 6 else 0)),
                        (0, 0, rnd.uniform(-15, 15)), m=MAT['crate'] if i % 2 else MAT['crateG'], r=0.04))
    return out

def drums(prefix, x, y, n, seed=2):
    rnd = random.Random(seed)
    return [cyl(f'{prefix}{i}', 0.28, 0.85, (x + (i % 2) * 0.6, y + (i // 2) * 0.6, 0.43), m=MAT['drum'], seg=16) for i in range(n)]

def lattice(prefix, x, y, h, w):
    """four-legged steel lattice mast"""
    out = []
    corners = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
    for i, (sx, sy) in enumerate(corners):
        a = Vector((x + sx * w, y + sy * w, 0)); b = Vector((x + sx * w * 0.25, y + sy * w * 0.25, h)); d = b - a
        out.append(cyl(f'{prefix}Leg{i}', 0.05, d.length, tuple(a + d / 2), tuple(math.degrees(v) for v in d.to_track_quat('Z', 'Y').to_euler()), m=MAT['metal'], seg=6))
    for k in range(1, 6):
        z = h * k / 6; ww = w * (1 - 0.75 * z / h)
        out.append(box(f'{prefix}Ring{k}', (ww * 2, ww * 2, 0.05), (x, y, z), m=MAT['metal'], bevel=0))
        out.append(box(f'{prefix}Hole{k}', (ww * 1.8, ww * 1.8, 0.07), (x, y, z), m=MAT['black'], bevel=0))
    return out

# ---------------- buildings ----------------
def bunker():
    m = MAT
    return [
        rbox('Base', (5.0, 4.0, 0.4), (0, 0, 0.2), m=m['concreteD'], r=0.1),
        rbox('Body', (4.4, 3.4, 1.9), (0, 0, 1.35), m=m['concrete'], r=0.2, taper=(0.85, 0.85)),
        rbox('Roof', (4.6, 3.6, 0.35), (0, 0, 2.4), m=m['plate'], r=0.1),
        rbox('RoofPlate', (2.4, 2.0, 0.18), (-0.4, 0, 2.66), m=m['plateD'], r=0.06),
        *[rbox(f'Slit{i}', (0.15, 0.8, 0.22), (2.0, -1.0 + i * 1.0, 1.75), m=m['black'], r=0.03) for i in range(3)],
        *[rbox(f'SlitSide{i}', (0.8, 0.15, 0.22), (-0.6 + i * 1.2, 1.55, 1.75), m=m['black'], r=0.03) for i in range(2)],
        light('Front', (0.08, 2.6, 0.08), (2.08, 0, 1.45)), light('Side', (2.6, 0.08, 0.08), (0, 1.6, 1.45)),
        # roof machine-gun nest
        cyl('MgRing', 0.55, 0.3, (0.6, -0.6, 2.85), m=m['plateD'], seg=20),
        rbox('MgBody', (0.6, 0.45, 0.35), (0.7, -0.6, 3.15), m=m['plate'], r=0.06),
        cyl('MgGun', 0.04, 1.1, (1.3, -0.6, 3.2), (0, 90, 0), m=m['black'], seg=8),
        cyl('Antenna', 0.03, 2.2, (-1.6, 1.2, 3.6), m=m['black'], seg=6), ball('LightTip', 0.06, (-1.6, 1.2, 4.7), m=m['light']),
        rbox('Door', (0.1, 1.1, 1.4), (-2.12, 0, 1.0), m=m['plateD'], r=0.03),
        *stripes('DoorHaz', -0.55, 0.55, -2.17, 0.27, 0.12, 6, m['hazard'], m['black'], axis='y'),
        *sandbag_row('Bag', 0, 0, 3.1, -1.0, 1.0, rows=2, n=9),
        *crates('Crate', -2.9, 1.3, 4, 3),
        *ns['rivets']('Rivet', [(2.1, y, 2.3) for y in (-1.5, -0.5, 0.5, 1.5)], m['metal'], 0.05),
    ]

def tower():
    m = MAT
    return [
        rbox('Hut', (2.6, 2.4, 1.6), (0, 0, 0.8), m=m['concrete'], r=0.12),
        rbox('HutRoof', (2.8, 2.6, 0.2), (0, 0, 1.7), m=m['plate'], r=0.06),
        light('Hut', (0.06, 1.8, 0.07), (1.32, 0, 1.25)),
        rbox('HutDoor', (0.06, 0.8, 1.2), (1.31, -0.6, 0.6), m=m['plateD'], r=0.02),
        *lattice('Mast', 0.0, 0.0, 6.2, 0.7),
        cyl('Platform', 0.45, 0.12, (0, 0, 6.2), m=m['plateD'], seg=16),
        # dish + antennas
        cyl('DishArm', 0.05, 0.6, (0.3, 0, 5.4), (0, 90, 0), m=m['metal'], seg=6),
        cyl('Dish', 0.7, 0.25, (0.7, 0, 5.4), (0, 70, 0), m=m['plate'], r2=0.15, seg=24),
        cyl('DishFeed', 0.03, 0.6, (0.95, 0, 5.5), (0, 70, 0), m=m['black'], seg=6),
        cyl('Whip1', 0.025, 1.6, (0.15, 0.15, 7.0), m=m['black'], seg=6), cyl('Whip2', 0.025, 1.1, (-0.2, -0.1, 6.75), m=m['black'], seg=6),
        ball('LightBeacon', 0.12, (0.15, 0.15, 7.85), m=m['light']), ball('Beacon2', 0.08, (-0.2, -0.1, 7.35), m=m['red']),
        rbox('Generator', (1.0, 0.7, 0.7), (-1.9, 0.8, 0.35), m=m['plateD'], r=0.06), cyl('Cable', 0.04, 1.6, (-1.1, 0.4, 0.05), (90, 0, 60), m=m['black'], seg=6),
        *crates('Crate', 1.6, 1.4, 2, 5),
    ]

def gen():
    m = MAT
    parts = [
        rbox('Pad', (4.4, 4.4, 0.3), (0, 0, 0.15), m=m['concreteD'], r=0.08),
        cyl('Reactor', 1.4, 2.6, (0, 0, 1.6), m=m['plate'], seg=32),
        cyl('ReactorBase', 1.6, 0.4, (0, 0, 0.5), m=m['plateD'], seg=32),
        cyl('ReactorCap', 1.2, 0.35, (0, 0, 3.05), m=m['plateD'], r2=0.8, seg=32),
        cyl('CoreRim', 0.75, 0.15, (0, 0, 3.25), m=m['metal'], seg=32),
        cyl('LightCore', 0.6, 0.1, (0, 0, 3.3), m=m['light'], seg=32),
        *[cyl(f'Rib{i}', 1.44, 0.1, (0, 0, 0.9 + i * 0.5), m=m['metal'], seg=32) for i in range(4)],
        *[cyl(f'LightBand{i}', 1.43, 0.06, (0, 0, 1.15 + i * 1.0), m=m['light'], seg=32) for i in range(2)],
        *[rbox(f'Fin{i}', (0.08, 0.5, 2.2), (1.45 * math.cos(a), 1.45 * math.sin(a), 1.6), (0, 0, math.degrees(a)), m=m['plateD'], r=0.02)
          for i, a in enumerate([k * math.pi / 4 for k in range(8)])],
        # coolant pipes and transformer
        rbox('Transformer', (1.2, 0.9, 1.1), (1.5, -1.5, 0.85), m=m['plateD'], r=0.06),
        *stripes('Haz', 0.95, 2.05, -1.97, 0.5, 0.25, 6, m['hazard'], m['black']),
        cyl('PipeA', 0.12, 2.2, (-1.2, 1.6, 0.6), (0, 90, 30), m=m['metal'], seg=12),
        cyl('PipeB', 0.12, 1.6, (-1.9, 0.6, 1.4), m=m['metal'], seg=12),
        cyl('PipeElbow', 0.16, 0.3, (-1.9, 0.6, 2.2), m=m['metal'], seg=12),
        rbox('Fence', (0.05, 4.2, 0.9), (2.2, 0, 0.75), m=m['metal'], r=0.01),
        *[cyl(f'Post{i}', 0.04, 1.1, (2.2, -2.0 + i * 1.0, 0.55), m=m['metal'], seg=6) for i in range(5)],
    ]
    return parts

def depot():
    m = MAT
    return [
        rbox('Slab', (6.0, 4.6, 0.25), (0, 0, 0.12), m=m['concreteD'], r=0.06),
        *[cyl(f'Post{i}', 0.09, 2.6, (-2.4 + (i % 3) * 2.4, -1.8 + (i // 3) * 3.6, 1.4), m=m['metal'], seg=8) for i in range(6)],
        rbox('Roof', (5.6, 4.4, 0.16), (0, 0, 2.75), (0, -4, 0), m=m['plate'], r=0.04),
        *[box(f'RoofRib{i}', (0.08, 4.4, 0.08), (-2.4 + i * 0.8, 0, 2.86 - (-2.4 + i * 0.8) * 0.07), m=m['plateD'], bevel=0) for i in range(7)],
        light('Roof', (5.4, 0.07, 0.07), (0, 2.25, 2.62)),
        rbox('Container', (6.0, 2.4, 2.5), (-0.2, -3.4, 1.38), m=m['rust'], r=0.04),
        *[box(f'Corr{i}', (0.06, 2.42, 2.3), (-3.0 + i * 0.3, -3.4, 1.38), m=m['drum'], bevel=0) for i in range(21)],
        light('Container', (0.06, 1.8, 0.1), (2.82, -3.4, 2.4)),
        *crates('Crate', 0.6, 0.4, 8, 7),
        *drums('Drum', 1.9, 1.1, 4),
        rbox('Pallet', (1.2, 1.0, 0.12), (-2.0, 0.9, 0.31), m=m['crate'], r=0.02),
        rbox('Forklift', (1.0, 0.7, 0.8), (-2.0, 1.0, 0.75), m=m['hazard'], r=0.06),
        rbox('ForkMast', (0.1, 0.6, 1.4), (-1.45, 1.0, 1.0), m=m['black'], r=0.02),
    ]

def turret():
    m = MAT
    return [
        cyl('Base', 1.6, 0.5, (0, 0, 0.25), m=m['concreteD'], seg=8),
        cyl('Ring', 1.25, 0.4, (0, 0, 0.7), m=m['concrete'], r2=1.05, seg=8),
        *stripes('Haz', -1.0, 1.0, -1.32, 0.35, 0.18, 8, m['hazard'], m['black']),
        cyl('Pivot', 0.8, 0.3, (0, 0, 1.05), m=m['metal'], seg=24),
        ball('Dome', 0.85, (0, 0, 1.25), scale=(1.1, 1.0, 0.75), m=m['plate']),
        rbox('Mantlet', (0.5, 0.9, 0.55), (0.75, 0, 1.4), m=m['plateD'], r=0.08),
        cyl('GunL', 0.09, 1.8, (1.6, 0.22, 1.45), (0, 90, 0), m=m['metal'], seg=12),
        cyl('GunR', 0.09, 1.8, (1.6, -0.22, 1.45), (0, 90, 0), m=m['metal'], seg=12),
        cyl('BrakeL', 0.13, 0.25, (2.45, 0.22, 1.45), (0, 90, 0), m=m['black'], seg=12),
        cyl('BrakeR', 0.13, 0.25, (2.45, -0.22, 1.45), (0, 90, 0), m=m['black'], seg=12),
        rbox('Sensor', (0.35, 0.3, 0.3), (0.2, 0.6, 1.9), m=m['plateD'], r=0.05), ball('LightEye', 0.09, (0.38, 0.6, 1.9), m=m['light']),
        light('Band', (0.06, 1.2, 0.06), (0.92, 0, 1.15)),
        *sandbag_row('Bag', 0, 0, 2.1, -1.4, 1.4, rows=1, n=9),
    ]

def bay():
    m = MAT
    return [
        rbox('Slab', (7.6, 5.6, 0.3), (0, 0, 0.15), m=m['concreteD'], r=0.08),
        rbox('Hall', (6.4, 4.6, 3.0), (-0.2, 0, 1.8), m=m['plate'], r=0.15),
        cyl('RoofArc', 2.3, 6.4, (-0.2, 0, 3.0), (0, 90, 0), m=m['plateD'], seg=24),
        rbox('RoofCut', (6.6, 4.8, 2.4), (-0.2, 0, 1.8), m=m['plate'], r=0.15),
        rbox('Door', (0.2, 3.2, 2.4), (3.05, 0, 1.5), m=m['plateD'], r=0.04),
        *[box(f'DoorSlat{i}', (0.22, 3.0, 0.06), (3.08, 0, 0.6 + i * 0.3), m=m['black'], bevel=0) for i in range(7)],
        *stripes('DoorHaz', -1.6, 1.6, 3.18, 2.85, 0.2, 10, m['hazard'], m['black'], axis='y'),
        light('Door', (0.06, 3.3, 0.08), (3.16, 0, 3.05)),
        light('Side', (5.6, 0.06, 0.08), (-0.2, 2.33, 2.6)),
        *[rbox(f'Vent{i}', (0.7, 0.7, 0.4), (-2.0 + i * 1.6, -0.9, 4.25), m=m['metal'], r=0.06) for i in range(3)],
        *[cyl(f'Fan{i}', 0.28, 0.06, (-2.0 + i * 1.6, -0.9, 4.47), m=m['black'], seg=16) for i in range(3)],
        # gantry crane
        rbox('CraneBeam', (0.3, 0.3, 4.0), (2.6, 2.3, 2.2), m=m['hazard'], r=0.04),
        rbox('CraneArm', (3.4, 0.25, 0.25), (1.2, 2.3, 4.1), m=m['hazard'], r=0.04),
        cyl('CraneHook', 0.03, 1.6, (0.0, 2.3, 3.3), m=m['black'], seg=6),
        *crates('Crate', 3.6, -2.2, 3, 9),
    ]

def ruin():
    m = MAT; rnd = random.Random(11)
    parts = [rbox('Rubble', (5.0, 4.2, 0.6), (0, 0, 0.2), m=m['ash'], r=0.25, taper=(0.7, 0.7)),
             rbox('WallA', (0.5, 3.0, 1.6), (1.6, -0.2, 0.8), (0, 8, 6), m=m['concrete'], r=0.08, taper=(1, 0.6)),
             rbox('WallB', (2.4, 0.5, 2.0), (-0.4, 1.4, 0.9), (-6, 0, -4), m=m['concrete'], r=0.08, taper=(0.5, 1)),
             rbox('WallC', (1.2, 0.5, 0.9), (-1.6, -1.3, 0.5), (0, 0, 25), m=m['concreteD'], r=0.08),
             rbox('RoofSlab', (3.4, 2.6, 0.3), (0.0, -0.4, 0.9), (14, -10, 8), m=m['burnt'], r=0.06)]
    for i in range(14):
        s = rnd.uniform(0.2, 0.6)
        parts.append(rbox(f'Chunk{i}', (s, s * 0.8, s * 0.6), (rnd.uniform(-2.6, 2.6), rnd.uniform(-2.2, 2.2), s * 0.3), (rnd.uniform(-30, 30), rnd.uniform(-30, 30), rnd.uniform(0, 90)),
                          m=m['concrete'] if i % 3 else m['burnt'], r=0.05))
    for i in range(6):
        parts.append(cyl(f'Rebar{i}', 0.025, rnd.uniform(0.8, 1.6), (rnd.uniform(-1, 1.5), rnd.uniform(-1, 1), 1.2), (rnd.uniform(-35, 35), rnd.uniform(-35, 35), 0), m=m['rust'], seg=6))
    return parts

def wreck():
    m = MAT
    return [
        rbox('Hull', (3.9, 1.7, 0.7), (0, 0, 0.6), (4, -6, 12), m=m['burnt'], r=0.1),
        rbox('TrackL', (4.2, 0.5, 0.7), (0.1, 1.0, 0.32), (0, 0, 12), m=m['black'], r=0.25),
        rbox('TrackR', (3.0, 0.5, 0.5), (-0.8, -1.3, 0.2), (0, 20, 30), m=m['black'], r=0.2),
        *[cyl(f'Wheel{i}', 0.24, 0.3, (-1.6 + i * 0.8, 1.35, 0.3), (90, 0, 12), m=m['metal'], seg=14) for i in range(5)],
        rbox('Turret', (1.6, 1.3, 0.5), (-1.9, -1.8, 0.35), (25, 35, 60), m=m['burnt'], r=0.08),
        cyl('Barrel', 0.1, 2.0, (-2.4, -0.4, 0.2), (0, 85, 110), m=m['rust'], seg=12),
        rbox('Scorch', (5.2, 3.8, 0.02), (0, 0, 0.01), m=m['ash'], r=0.01),
        *[rbox(f'Debris{i}', (0.4, 0.3, 0.1), (1.8 - i * 0.7, -1.6 + (i % 2) * 2.8, 0.06), (0, 0, i * 40), m=m['rust'], r=0.02) for i in range(5)],
    ]

def gate(fac):
    m = MAT; p = PAL[fac]
    armor = mat('FactionArmor', p['armor'], 0.35, 0.42, grain=1); armorD = mat('FactionDark', p['armorD'], 0.3, 0.55, grain=1)
    accent = mat('FactionAccent', p['accent'], 0.2, 0.4, grain=0.6)
    parts = [
        cyl('Platform', 3.6, 0.5, (0, 0, 0.25), m=m['concreteD'], seg=8),
        cyl('PlatformTop', 3.2, 0.3, (0, 0, 0.6), m=armorD, seg=8),
        *[rbox(f'Step{i}', (1.4, 2.4, 0.25), (3.2 + i * 0.35, 0, 0.12 + 0.25 * (2 - i)), m=m['concrete'], r=0.03) for i in range(3)],
        light('Rim', (0.08, 3.2, 0.06), (3.18, 0, 0.78)),
        cyl('Pad', 1.5, 0.1, (0, 0, 0.8), m=m['metal'], seg=32), cyl('LightPad', 1.2, 0.04, (0, 0, 0.86), m=m['light'], seg=32),
        # turret emplacements on both flanks
        *[x for sy in (1, -1) for x in (
            cyl(f'TurBase{sy}', 0.8, 0.9, (0.6, sy * 3.0, 0.45), m=armorD, seg=8),
            ball(f'TurDome{sy}', 0.6, (0.6, sy * 3.0, 1.0), scale=(1.1, 1, 0.75), m=armor),
            cyl(f'TurGun{sy}', 0.08, 1.5, (1.4, sy * 3.0, 1.1), (0, 90, 0), m=m['metal'], seg=10),
            ball(f'LightTur{sy}', 0.08, (1.05, sy * 3.0 + 0.3 * sy, 1.2), m=m['light']))],
    ]
    if fac == 'helios':
        bpy.ops.mesh.primitive_torus_add(major_radius=2.0, minor_radius=0.32, major_segments=40, minor_segments=12, location=(-0.4, 0, 2.95), rotation=(math.radians(90), 0, 0))
        ring = bpy.context.active_object; ring.name = 'Ring'; ring.data.materials.append(armor); ring.rotation_euler = (math.radians(90), 0, math.radians(90))
        bpy.ops.mesh.primitive_torus_add(major_radius=1.7, minor_radius=0.07, major_segments=40, minor_segments=8, location=(-0.4, 0, 2.95))
        lr = bpy.context.active_object; lr.name = 'LightRing'; lr.data.materials.append(m['light']); lr.rotation_euler = (math.radians(90), 0, math.radians(90))
        parts += [ring, lr]
        parts += [rbox(f'Spoke{i}', (0.3, 0.35, 0.9), (-0.4, 2.35 * math.cos(a), 2.95 + 2.35 * math.sin(a)), (math.degrees(a) + 90, 0, 0), m=accent, r=0.06)
                  for i, a in enumerate([k * math.pi / 4 for k in range(8)]) if math.sin(a) > -0.6]
        parts += [rbox('PylonL', (0.7, 0.7, 2.4), (-0.4, 2.2, 1.6), m=armorD, r=0.1), rbox('PylonR', (0.7, 0.7, 2.4), (-0.4, -2.2, 1.6), m=armorD, r=0.1)]
    elif fac == 'cobalt':
        for i in range(6):
            a0, a1 = i * math.pi / 3, (i + 1) * math.pi / 3
            p0 = Vector((0, 2.3 * math.cos(a0), 3.0 + 2.3 * math.sin(a0))); p1 = Vector((0, 2.3 * math.cos(a1), 3.0 + 2.3 * math.sin(a1)))
            mid, d = (p0 + p1) / 2, p1 - p0
            ang = math.degrees(math.atan2(d.z, d.y))
            parts.append(rbox(f'Hex{i}', (0.55, d.length + 0.2, 0.45), (-0.4, mid.y, mid.z), (ang, 0, 0), m=armor, r=0.08))
            parts.append(rbox(f'LightHex{i}', (0.08, d.length * 0.8, 0.08), (-0.1, mid.y * 0.86, 3.0 + (mid.z - 3.0) * 0.86), (ang, 0, 0), m=m['light'], r=0.02))
        parts += [rbox('Spire', (0.5, 0.5, 1.6), (-0.4, 0, 5.6), m=armorD, r=0.1, taper=(0.3, 0.3)), ball('LightSpire', 0.15, (-0.4, 0, 6.45), m=m['light'])]
    else:
        # jagged arch of spiked scrap plates
        for i in range(9):
            a = math.pi * i / 8
            y, z = 2.3 * math.cos(a), 0.8 + 2.6 * math.sin(a) + (0.3 if i % 2 else 0)
            parts.append(rbox(f'Arch{i}', (0.7, 0.9, 1.1), (-0.4, y, z), (math.degrees(a), 0, 0), m=armor if i % 2 else armorD, r=0.06, taper=(0.7, 0.6)))
            parts.append(cyl(f'Spike{i}', 0.12, 0.9, (-0.4, y * 1.3, z + 0.5 * math.sin(a) + 0.3), (math.degrees(a) - 90 if False else 0, 0, 0), m=mat('Bone', srgb('D8CFC0'), 0, 0.6), r2=0.0, seg=8))
        bpy.ops.mesh.primitive_torus_add(major_radius=1.75, minor_radius=0.08, major_segments=32, minor_segments=8, location=(-0.4, 0, 2.6))
        lr = bpy.context.active_object; lr.name = 'LightRing'; lr.data.materials.append(m['light']); lr.rotation_euler = (math.radians(90), 0, math.radians(90))
        parts += [lr, cyl('Brazier', 0.4, 0.8, (1.6, 2.3, 1.0), m=m['rust'], seg=10), ball('LightFire', 0.3, (1.6, 2.3, 1.45), m=m['light'])]
    parts += [cyl('Emblem', 0.5, 0.08, (2.9, 0, 0.95), (0, 90, 0), m=accent, seg=24)]
    return parts

# ---------------- props ----------------
def wall():
    m = MAT
    return [rbox('Barrier', (3.0, 0.7, 1.15), (0, 0, 0.58), m=m['concrete'], r=0.1, taper=(1, 0.45)),
            rbox('BarrierFoot', (3.0, 0.8, 0.25), (0, 0, 0.13), m=m['concreteD'], r=0.06),
            *stripes('Haz', -1.4, 1.4, 0.21, 0.85, 0.16, 8, m['hazard'], m['black'], depth=0.03),
            rbox('Chip', (0.4, 0.75, 0.3), (1.2, 0, 1.05), (0, 0, 10), m=m['ash'], r=0.05)]

def sandbag():
    return sandbag_row('Bag', 0, -3.0, 3.0, math.pi / 2 - 0.45, math.pi / 2 + 0.45, rows=3, n=6)

def trap():
    m = MAT; out = []
    for i, (rx, ry) in enumerate([(55, 0), (-55, 0), (0, 55)]):
        out.append(rbox(f'Beam{i}', (0.18, 0.18, 1.9), (0, 0, 0.55), (rx, ry, i * 60), m=m['rust'], r=0.03))
    out.append(rbox('Shadow', (0.01, 0.01, 0.01), (0, 0, 0), m=m['black'], r=0.001))
    return out

SCALE = {'bay': 1.6, 'gate_helios': 1.5, 'gate_cobalt': 1.5, 'gate_ashen': 1.5}

BUILDERS = {'bunker': bunker, 'tower': tower, 'gen': gen, 'depot': depot, 'turret': turret, 'bay': bay, 'ruin': ruin, 'wreck': wreck,
            'gate_helios': lambda: gate('helios'), 'gate_cobalt': lambda: gate('cobalt'), 'gate_ashen': lambda: gate('ashen'),
            'wall': wall, 'sandbag': sandbag, 'trap': trap}

def main():
    global MAT
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out, only = 'models/structures', None
    for i, a in enumerate(argv):
        if a == '--out': out = argv[i + 1]
        if a == '--only': only = set(argv[i + 1].split(','))
    out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
    n = 0
    for key, build in BUILDERS.items():
        if only and key not in only: continue
        reset_scene(); MAT = M()
        build()
        if key in SCALE:
            root = bpy.data.objects.new('ScaleRoot', None); bpy.context.scene.collection.objects.link(root)
            for ob in list(bpy.context.scene.objects):
                if ob is not root and ob.parent is None: ob.parent = root
            root.scale = (SCALE[key],) * 3
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, key + '.blend'))
        print(f'build_structures: {key}.blend'); n += 1
    print(f'build_structures: built {n} models in {out}')

main()
