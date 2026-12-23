"""Articulated lamp. Authored and tested in Blender 5.2.3 LTS. Run from the example directory:

    blender -b --factory-startup --python-exit-code 1 -P demo/model.py

Append `-- --review /path/to/captures` to render the studio (not exported).
Mesh-local Z is the spindle axis; part transforms place it in Y-up runtime space.
"""
import argparse
import base64
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

V = Vector
TAU = math.tau
# Runtime (x, y, z) -> Blender (x, -z, y); determinant +1.
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
UP = V((0, 1, 0))
AXLE = V((0, 0, 1))
BASE = V((-.50, 0, 0))
FOOT_PIN = V((-.56, .47, 0))
ARM_PIN = V((-1.035, 1.59, 0))
HEAD_PIN = V((.69, 2.46, 0))
CROWN = HEAD_PIN + V((.225, .075, .035))
BEAM = V((.55, -.805, .225)).normalized()
EYE, AIM, FOV = [2.32, 1.83, 6.80], [.06, 1.30, .04], 25

# Linear base color, perceptual roughness, metallic weight, optional emitted radiance.
PALETTE = {
    'vermilion': ((.52, .025, .007), .244, .11),
    'oxblood': ((.257, .018, .008), .29, .12),
    'cream': ((.84, .685, .447), .36, .08),
    'chrome': ((.78, .81, .83), .18, .98),
    'nickel': ((.64, .59, .48), .29, .92),
    'graphite': ((.030, .032, .030), .30, .32),
    'rubber': ((.019, .015, .013), .60, .01),
    'opal': ((.97, .84, .66), .25, .0, (5.2, 3.05, 1.35)),
}


def unit(p):
    return V(p).normalized()


def frame(origin, axis, scale=(1, 1, 1)):
    """Right-handed placement of a turned part, including optional local scale."""
    z = unit(axis)
    ref = V((0, 1, 0)) if abs(z.y) < .9 else V((0, 0, -1))
    x = ref.cross(z).normalized()
    y = z.cross(x)
    m = Matrix((x * scale[0], y * scale[1], z * scale[2])).transposed().to_4x4()
    m.translation = V(origin)
    return m


def rail_frame(a, b, depth=0):
    x = unit(b - a)
    y = AXLE.cross(x).normalized()
    m = Matrix((x, y, AXLE)).transposed().to_4x4()
    m.translation = a + AXLE * depth
    return m


class Surface:
    def __init__(self):
        self.verts = []
        self.normals = []
        self.faces = []

    def add(self, xyz, normal):
        self.verts.append(tuple(xyz))
        self.normals.append(tuple(unit(normal)))
        return len(self.verts) - 1

    def stitch(self, a, b):
        for j in range(max(len(a), len(b))):
            ai, aj = a[j % len(a)], a[(j + 1) % len(a)]
            bi, bj = b[j % len(b)], b[(j + 1) % len(b)]
            if ai != aj:
                self.faces.append((ai, aj, bj))
            if bi != bj:
                self.faces.append((ai, bj, bi))


def turned(profile, sides, flutes=0, amplitude=0):
    """Revolve a section (radius, axial distance), bottom-to-top outside, top-to-bottom inside.

    The zero-radius cap is a single pole. Profile bisectors, not triangle area, drive highlights.
    """
    surf = Surface()
    last = None
    for i, (r, h) in enumerate(profile):
        tangents = []
        if i:
            tangents.append(unit((r - profile[i - 1][0], h - profile[i - 1][1])))
        if i + 1 < len(profile):
            tangents.append(unit((profile[i + 1][0] - r, profile[i + 1][1] - h)))
        dr, dh = unit(sum(tangents, V((0, 0))))
        if r == 0:
            ring = [surf.add((0, 0, h), (0, 0, -1 if dr > 0 else 1))]
        else:
            ring = []
            for j in range(sides):
                t = TAU * j / sides
                c, s = math.cos(t), math.sin(t)
                radius = r * (1 + amplitude * math.cos(flutes * t))
                skew = amplitude * flutes * math.sin(flutes * t) / (radius / r)
                ring.append(surf.add((radius * c, radius * s, h),
                                     (dh * (c - skew * s), dh * (s + skew * c), -dr)))
        if last is not None:
            surf.stitch(last, ring)
        last = ring
    return surf


def blade(length, radius_a, radius_b, depth, slot, inset, arc_steps=10):
    """A tapered pressed linkage with a through-window and rolled (not painted) edge bevels."""
    surf = Surface()
    ring_list = []
    bevel = min(.009, depth * .19, slot * .24)
    # Lower/upper shoulders are separate normals from the planar web.
    edge = [(0, -depth / 2 + bevel, 1, 0),
            (0, depth / 2 - bevel, 1, 0),
            (-bevel * .30, depth / 2 - bevel * .30, .707, .707),
            (-bevel, depth / 2, 0, 1)]
    for inner, stations in ((False, edge), (True, [(-w, h, -nr, nz) for w, h, nr, nz in reversed(edge)])):
        for w, h, nr, nz in stations:
            ring = []
            for xc, rad, angle0 in ((length - (inset if inner else 0), slot if inner else radius_b, -.5 * math.pi),
                                    (inset if inner else 0, slot if inner else radius_a, .5 * math.pi)):
                for k in range(arc_steps + 1):
                    a = angle0 + k * math.pi / arc_steps
                    c, s = math.cos(a), math.sin(a)
                    ring.append(surf.add((xc + (rad + w) * c, (rad + w) * s, h), (nr * c, nr * s, nz)))
            ring_list.append(ring)
    # Complete the two underside bevels and bottom face by mirroring only the upper shoulder rings.
    for idx in (5, 4, 3, 2):
        ring = []
        for k in ring_list[idx]:
            x, y, z = surf.verts[k]
            nx, ny, nz = surf.normals[k]
            ring.append(surf.add((x, y, -z), (nx, ny, -nz)))
        ring_list.append(ring)
    for i, ring in enumerate(ring_list):
        surf.stitch(ring, ring_list[(i + 1) % len(ring_list)])
    return surf


def helix(length, radius, wire, turns):
    """Round wire wound on the piston, its two ends buried in the spring seats."""
    surf = Surface()
    previous = None
    steps = turns * 14
    for k in range(steps + 1):
        angle = TAU * turns * k / steps
        radial = V((math.cos(angle), math.sin(angle), 0))
        tangent = unit((-radial.y, radial.x, length / (TAU * turns * radius)))
        cross = tangent.cross(radial)
        center = radial * radius + V((0, 0, length * k / steps))
        ring = []
        for j in range(6):
            t = TAU * j / 6
            n = math.cos(t) * radial + math.sin(t) * cross
            ring.append(surf.add(center + wire * n, n))
        if previous is not None:
            surf.stitch(previous, ring)
        previous = ring
    return surf


def slotted_cap():
    """A turned, chamfered pivot screw with an actual recessed straight drive."""
    surf = Surface()
    half_width = .13
    # Define the two chords first, so the slot floor shares its edges with both walls.
    for flip in (1, -1):
        rings = []
        for radius, height, nr, nz in [(1, .0, 1, 0), (1, .48, 1, 0), (.965, .73, .83, .55),
                                        (.89, .93, .40, .92), (.83, 1, 0, 1)]:
            ring = []
            start = math.asin(half_width / radius)
            for j in range(15):
                a = start + j * (math.pi - 2 * start) / 14
                c, s = math.cos(a) * flip, math.sin(a) * flip
                ring.append(surf.add((radius * c, radius * s, height), (nr * c, nr * s, nz)))
            if rings:
                for a, b, c, d in zip(rings[-1], rings[-1][1:], ring, ring[1:]):
                    surf.faces.extend([(a, b, d), (a, d, c)])
                # A flat machined wall, split from the rounded edge at the two corners.
                wall = [surf.add(surf.verts[v], (0, -flip, 0)) for v in (rings[-1][-1], rings[-1][0], ring[0], ring[-1])]
                surf.faces.extend([(wall[0], wall[1], wall[2]), (wall[0], wall[2], wall[3])])
            rings.append(ring)
        for k in range(1, len(ring) - 1):
            surf.faces.append((ring[0], ring[k], ring[k + 1]))
    # The floor stays below the polished heads and above the black wheel.
    w, x = half_width, math.sqrt(1 - half_width ** 2)
    cap = [surf.add(p, (0, 0, 1)) for p in [(-x, -w, .13), (x, -w, .13), (x, w, .13), (-x, w, .13)]]
    surf.faces.extend([(cap[0], cap[1], cap[2]), (cap[0], cap[2], cap[3])])
    return surf


meshes, parts, materials = {}, [], {}


def define(name, surf):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(surf.verts, [], surf.faces)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.normals_split_custom_set_from_vertices(surf.normals)
    meshes[name] = (surf, mesh, len(meshes))
    return name


def lathe(name, profile, n=48, **options):
    return define(name, turned(profile, n, **options))


def material(name):
    if name not in materials:
        rgb, rough, metal, *light = PALETTE[name]
        mat = bpy.data.materials.new(name)
        p = mat.node_tree.nodes.get('Principled BSDF').inputs
        p['Base Color'].default_value = (*rgb, 1)
        p['Roughness'].default_value = rough
        p['Metallic'].default_value = metal
        if light:
            p['Emission Color'].default_value = (*[c / max(light[0]) for c in light[0]], 1)
            p['Emission Strength'].default_value = max(light[0])
        materials[name] = mat
    return materials[name]


def put(name, key, m, finish, group=None):
    _, mesh, index = meshes[key]
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.matrix_world = TO_BLENDER @ m
    mat = material(finish)
    if not len(mesh.materials):
        mesh.materials.append(mat)
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = mat
    rgb, rough, metal, *light = PALETTE[finish]
    part = dict(name=name, mesh=index, world=[round(m[i][j], 7) for j in range(4) for i in range(4)],
                color=rgb, roughness=rough, metal=metal)
    if finish in ("vermilion", "oxblood"):
        part["grain"] = dict(size=.0075, slope=.033)
    if light:
        part['emission'] = light[0]
    if group:
        part['group'] = group
    parts.append(part)


def axle(name, key, point, axis, radius, height, finish, group=None):
    put(name, key, frame(point, axis, (radius, radius, height)), finish, group)


def model_lamp():
    foot = lathe('felt-foot', [(0, 0), (.530, 0), (.544, .003), (.553, .010), (.554, .034), (.546, .044), (0, .044)], 52)
    base = lathe('cast-base', [(0, .030), (.554, .030), (.569, .036), (.579, .051), (.580, .080),
                 (.575, .097), (.561, .116), (.538, .133), (.492, .152), (.416, .173), (.302, .194),
                 (.188, .205), (.09, .210), (0, .211)], 72)
    base_frame = frame(BASE, UP, (1.12, 1.12, 1.09))
    put('non-slip foot', foot, base_frame, 'rubber')
    put('ballasted enamel plinth', base, base_frame, 'vermilion')
    # Same turned blank across standoffs, washers and pivots; cap and wall have real bevels.
    barrel = lathe('chamfered-blank', [(0, -.5), (.91, -.5), (.972, -.49), (1, -.42), (1, .42), (.972, .49), (.91, .5), (0, .5)], 32)
    button = lathe('domed-button', [(0, 0), (.88, 0), (.96, .03), (1, .11), (.99, .40), (.95, .65), (.82, .81), (.60, .92), (.32, .98), (0, 1)], 24)
    screw = define('slotted-screw', slotted_cap())
    wheel = lathe('fluted-grip', [(0, -.50), (.80, -.50), (.94, -.44), (1, -.28), (1, .25), (.95, .40), (.82, .50), (0, .50)], 72, flutes=12, amplitude=.035)
    carrier = lathe('swivel-socket', [(0, .183), (.131, .183), (.141, .202), (.142, .216), (.137, .232), (.113, .240),
                 (.092, .254), (.087, .270), (.087, .339), (.081, .352), (0, .352)], 32)
    stem = V((FOOT_PIN.x, 0, 0))
    put('swivel bearing housing', carrier, frame(stem, UP), 'oxblood')
    axle('bearing collar', barrel, stem + UP * .290, UP, .092, .032, 'chrome')
    sw = BASE + V((.363, .191, .084))
    sa = unit((.15, 1, .055))
    axle('switch escutcheon', barrel, sw, sa, .075, .047, 'nickel')
    axle('bakelite push switch', button, sw + sa * .021, sa, .057, .043, 'graphite')

    def links(name, a, b, ra, rb, depth, slot, inset, offsets, finish, group=None):
        key = define(name, blade((b - a).length, ra, rb, depth, slot, inset))
        for i, off in enumerate(offsets):
            put(f'{name} {i + 1}', key, rail_frame(a, b, off), finish, group)

    links('pedestal fork', stem + UP * .301, FOOT_PIN, .061, .088, .048, .017, .055, [-.086, .086], 'oxblood')
    links('lower rocker', FOOT_PIN, ARM_PIN, .096, .125, .107, .038, .192, [0], 'vermilion')
    links('upper reach', ARM_PIN, HEAD_PIN, .119, .079, .045, .034, .185, [-.09, .09], 'vermilion', 'arm')

    # The balancer is wholly on the stationary lower link: nothing crosses either moving axle.
    lower = unit(ARM_PIN - FOOT_PIN)
    side = AXLE.cross(lower)
    p0 = FOOT_PIN + lower * .175
    p1 = ARM_PIN - lower * .160
    key = define('balance-anchor', blade(.161, .048, .043, .065, .012, .048, 6))
    for name, p in [('heel', p0), ('elbow', p1)]:
        q = p + side * .161
        put(name + ' balancer lug', key, rail_frame(p, q), 'oxblood')
        axle(name + ' anchor pin', barrel, q, AXLE, .026, .088, 'chrome')
    bottom = p0 + side * .161
    top = p1 + side * .161
    span = (top - bottom).length
    def piston(name, lo, hi, r, finish):
        axle(name, barrel, bottom + lower * ((lo + hi) / 2), lower, r, hi - lo, finish)
    piston('balance cylinder', .009, span * .61, .031, 'graphite')
    piston('lower spring seat', .024, .062, .051, 'nickel')
    spring_length = span * .59 - .056
    spring = define('compression-spring', helix(spring_length, .043, .0083, 10))
    put('external counterbalance spring', spring, frame(bottom + lower * .056, lower), 'chrome')
    piston('balance gland', span * .57, span * .64, .048, 'nickel')
    piston('polished piston', span * .625, span - .006, .021, 'chrome')
    for name, point, rad, width, group in [('foot', FOOT_PIN, .075, .224, None), ('elbow', ARM_PIN, .103, .232, None), ('wrist', HEAD_PIN, .068, .226, 'arm')]:
        axle(name + ' through pin', barrel, point, AXLE, rad * .83, width + .014, 'nickel', group)
        for sign in [-1, 1]:
            outward = AXLE * sign
            tag = name + (' near' if sign == 1 else ' far')
            station = point + outward * (width * .5)
            axle(tag + ' polished thrust washer', barrel, station, outward, rad * 1.10, .018, 'chrome', group)
            axle(tag + ' friction wheel', wheel, station + outward * .025, outward, rad, .044, 'graphite', group)
            cap_pose = frame(station + outward * .044, outward, (rad * .62, rad * .62, .015))
            clock = {'foot': .40, 'elbow': -.52, 'wrist': .79}[name]
            put(tag + ' slotted pivot cap', screw, cap_pose @ Matrix.Rotation(clock, 4, 'Z'), 'nickel', group)

    # A tongue on the head fits *between* the fork's cheeks. Its round end turns on the wrist pin.
    tongue_end = V((CROWN.x + .04, CROWN.y - .035, 0))
    links('head tongue', HEAD_PIN, tongue_end, .071, .049, .116, .015, .074, [0], 'graphite', 'head')
    def shade(name, profile, finish, n=72, **options):
        key = lathe(name, profile, n, **options)
        put(name, key, frame(CROWN, BEAM), finish, 'head')
    shade('vent drum', [(0, -.102), (.082, -.102), (.100, -.097), (.112, -.088), (.122, -.070),
          (.124, -.050), (.124, .111), (.132, .121), (.132, .143), (.126, .153), (0, .153)], 'graphite', 36)
    for i, s in enumerate([-.054, -.004, .046]):
        axle(f'cooling fin {i + 1}', barrel, CROWN + BEAM * s, BEAM, .144, .026, 'oxblood', 'head')
    axle('neck ferrule', barrel, CROWN + BEAM * .111, BEAM, .141, .030, 'chrome', 'head')
    # Bell section folds over into a red wired hem. The liner shares its innermost seam.
    bell = [(.116, .110), (.132, .110), (.145, .119), (.155, .138), (.175, .156),
          (.220, .184), (.263, .222), (.296, .269), (.320, .325), (.339, .387), (.360, .455),
          (.388, .521), (.426, .585), (.479, .650), (.540, .706), (.559, .716), (.565, .726), (.565, .737),
          (.558, .747), (.548, .750), (.538, .745), (.534, .738)]
    # At macro distance the long chords facet the silhouette. Insert Catmull-Rom
    # midpoints on the shoulder and skirt only, keeping the hem and liner seam.
    section = []
    for i, point in enumerate(bell):
        section.append(point)
        if 3 <= i < 14:
            a, b, c, d = map(V, bell[i-1:i+3])
            section.append(tuple((9*(b+c) - a - d)/16))
    shade('spun bell and wired hem', section, 'vermilion', 80)
    shade('cream porcelain reflector', [(.534, .738), (.532, .725), (.464, .657), (.409, .590), (.368, .527),
          (.340, .464), (.318, .394), (.299, .332), (.277, .283), (.246, .248), (.206, .226),
          (.152, .218), (.082, .230)], 'cream', 80)
    shade('ceramic lamp holder', [(.073, .213), (.088, .229), (.089, .269), (.085, .278), (.074, .285),
          (.071, .346), (.065, .361), (0, .361)], 'cream', 28)
    axle('lamp holder band', barrel, CROWN + BEAM * .338, BEAM, .076, .021, 'nickel', 'head')
    shade('opal diffuser', [(.054, .345), (.060, .366), (.065, .398), (.083, .437), (.111, .475),
          (.139, .520), (.151, .562), (.150, .600), (.139, .637), (.115, .666), (.083, .687),
          (.043, .701), (0, .705)], 'opal', 44)


def pack(fmt, rows):
    raw = b''.join(struct.pack(fmt, *row) for row in rows)
    return base64.b64encode(raw).decode('ascii')


def export(path):
    encoded = []
    for name, (surf, _, _) in meshes.items():
        encoded.append(dict(name=name, vertices=pack('<6f', (v + n for v, n in zip(surf.verts, surf.normals))),
                            indices=pack('<3H', surf.faces)))
    data = dict(meshes=encoded, parts=parts, eye=EYE, aim=AIM, fov=FOV)
    # One row per mesh/part so diffs can locate a changed template without a formatter pass.
    rows = ['// Generated by demo/model.py. Positions and normals: f32 LE; indices: u16 LE.', 'export const model = {']
    for k, val in data.items():
        if k in ('meshes', 'parts'):
            rows.append(f'  {k}: [')
            rows.extend('    ' + json.dumps(o, separators=(',', ':')) + ',' for o in val)
            rows.append('  ],')
        else:
            rows.append(f'  {k}: {json.dumps(val)},')
    rows.append('} as const;\n')
    path.write_text('\n'.join(rows), encoding='utf-8')
    print('LAMP_EXPORT', len(meshes), 'meshes,', len(parts), 'parts,', sum(len(s.faces) for s, _, _ in meshes.values()), 'unique triangles,', path.stat().st_size, 'bytes', flush=True)


def review(out):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.seed = 43
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.32, .37, .39, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .45
    # A continuous studio sweep avoids a false horizon through the elbow in a grazing shot.
    sweep = turned([(14, 15), (14, 6), (13.7, 4), (13.1, 2.5), (12, 1.2), (10.4, .35), (8.5, .05), (7, -.00005), (0, -.00005)], 72)
    mesh = bpy.data.meshes.new('review sweep')
    mesh.from_pydata(sweep.verts, [], sweep.faces)
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    studio = bpy.data.objects.new('studio only', mesh)
    scene.collection.objects.link(studio)
    mat = bpy.data.materials.new('studio only - grey green tabletop')
    p = mat.node_tree.nodes.get('Principled BSDF').inputs
    p['Base Color'].default_value = (.105, .15, .139, 1)
    p['Roughness'].default_value = .69
    mesh.materials.append(mat)
    def to_b(p):
        return TO_BLENDER @ V(p)
    def aim(obj, point):
        obj.rotation_euler = (to_b(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    for name, point, target, energy, width, height, rgb in [
        ('left softbox', (-3.5, 5, 4.4), (0, 1, 0), 420, 4.4, 3.0, (1, .91, .80)),
        ('rear strip', (1.5, 4.2, -2.8), (0, 1.5, 0), 600, 1.4, 4.0, (1, .79, .61)),
        ('front soft strip', (3.0, 2.9, 2.8), (0, 1.2, 0), 180, 1.2, 3.6, (.80, .90, 1))]:
        data = bpy.data.lights.new(name, 'AREA')
        data.energy, data.shape, data.size, data.size_y, data.color = energy, 'RECTANGLE', width, height, rgb
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = to_b(point)
        aim(obj, target)
    # Preview-only analogue of a sampled task light. No light, floor, or shadow mesh ships.
    lamp = bpy.data.lights.new('diffuser proxy', 'SPOT')
    lamp.energy, lamp.color = 55, (1, .565, .25)
    lamp.spot_size, lamp.spot_blend, lamp.shadow_soft_size = math.radians(65), .85, .085
    source = bpy.data.objects.new('diffuser proxy', lamp)
    scene.collection.objects.link(source)
    source.location = to_b(CROWN + BEAM * .713)
    aim(source, CROWN + BEAM * 3)
    cam = bpy.data.cameras.new('review')
    obj = bpy.data.objects.new('review', cam)
    scene.collection.objects.link(obj)
    scene.camera = obj
    cam.sensor_fit = 'VERTICAL'
    for name, eye, target, degrees in [('hero', EYE, AIM, FOV), ('rear', (-2.2, 2.05, -6.6), AIM, FOV),
                                       ('detail', (2.41, 2.16, 3.52), (.92, 2.30, .16), 26)]:
        obj.location = to_b(eye)
        aim(obj, target)
        cam.lens = cam.sensor_height / (2 * math.tan(math.radians(degrees) * .5))
        scene.render.filepath = str(out / (name + '.png'))
        bpy.ops.render.render(write_still=True)
        print('LAMP_CAPTURE', scene.render.filepath, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--review', type=Path, help='write matched hero, rear and detail PNGs')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    model_lamp()
    export(Path(__file__).resolve().parent.parent / 'model.ts')
    if args.review:
        args.review.mkdir(parents=True, exist_ok=True)
        review(args.review.resolve())
