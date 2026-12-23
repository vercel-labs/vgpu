"""A life-size stag woven from driftwood.

Run with Blender 5.2, in the background, in a fresh session:
    blender -b --factory-startup --python-exit-code 1 -P model.py
It writes ../stag.model.json. Pass `-- --preview <dir>` to also render it alone.

Runtime axes: x the way it faces, y up, z towards the camera, metres, hooves on y = 0. Only the path of each
branch is stored: x, y, z, radius in tenths of a millimetre as int16, then how open to the sky it lies as
uint8. model.ts wraps the bark around them.
"""
import base64, json, math, random, sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector, noise

rng = random.Random(907)
TAU = math.tau
# Bones: a, b, radius at a, radius at b, weight of sticks. Bodies are wider up and down than across.
bones = [
    ((.40, 1.03, 0), (.02, 1.00, 0), .265, .245), ((.02, 1.00, 0), (-.50, 1.05, 0), .245, .235),
    ((.46, 1.14, 0), (.70, 1.46, 0), .205, .135), ((.70, 1.46, 0), (.82, 1.74, 0), .135, .092),
    ((.80, 1.77, 0), (.95, 1.735, 0), .100, .082), ((.95, 1.735, 0), (1.17, 1.655, 0), .078, .046),
    ((-.70, 1.14, 0), (-.80, .98, 0), .045, .030),
]
for s in (-1, 1):
    f = .085 if s > 0 else -.075  # mid-stride: the near foreleg reaches forward
    bones += [((.40, .98, .13 * s), (.41 + .55 * f, .66, .15 * s), .135, .074), ((.41 + .55 * f, .66, .15 * s), (.45 + f, .38, .15 * s), .070, .046),
              ((.45 + f, .38, .15 * s), (.42 + 1.25 * f, .09, .15 * s), .042, .030), ((.42 + 1.25 * f, .09, .15 * s), (.46 + 1.25 * f, .0, .15 * s), .032, .046)]
    f = -.10 if s > 0 else .06
    bones += [((-.48, 1.02, .12 * s), (-.40 + f, .70, .16 * s), .195, .112), ((-.40 + f, .70, .16 * s), (-.63 + f, .45, .16 * s), .098, .052),
              ((-.63 + f, .45, .16 * s), (-.58 + f, .09, .16 * s), .044, .031), ((-.58 + f, .09, .16 * s), (-.54 + f, .0, .16 * s), .032, .046)]
A = np.array([b[0] for b in bones], float); B = np.array([b[1] for b in bones], float)
R0 = np.array([b[2] for b in bones]); R1 = np.array([b[3] for b in bones])
torso = np.array([i < 2 for i in range(len(bones))])


def field(p):
    """Signed distance to the smooth body, and the direction its bones run here."""
    p = np.asarray(p, float)
    d = B - A
    t = np.clip(((p - A) * d).sum(1) / (d * d).sum(1), 0, 1)
    off = p - A - d * t[:, None]
    off[:, 2] *= np.where(torso, 1.28, 1.0)
    dist = np.linalg.norm(off, axis=1) - (R0 + (R1 - R0) * t)
    k = 26.0
    w = np.exp(-k * (dist - dist.min()))
    along = (d / np.linalg.norm(d, axis=1)[:, None] * w[:, None]).sum(0)
    return dist.min() - math.log(w.sum()) / k, along / (np.linalg.norm(along) + 1e-9)


def gradient(p, e=.004):
    g = np.array([field(p + np.eye(3)[i] * e)[0] - field(p - np.eye(3)[i] * e)[0] for i in range(3)])
    return g / (np.linalg.norm(g) + 1e-9)


sticks = []  # (points, radii)


def settle(p, layer):
    for _ in range(3):
        p = p - gradient(p) * (field(p)[0] - layer)
    return p


def weave(start, length, layer, spread, thick, step=.045):
    p = settle(np.array(start, float), layer)
    n = gradient(p)
    along = field(p)[1]
    side = np.cross(n, along)
    w = rng.gauss(0, spread)
    d = along * math.cos(w) + side * math.sin(w)
    if rng.random() < .5:
        d = -d
    points = [p]
    for _ in range(max(3, int(length / step))):
        # Stiff wood: it follows the body only partly, and springs off where the body turns away.
        q = points[-1] + d * step
        s = settle(q, layer)
        q = q * .25 + s * .75
        if q[1] < .01:
            break
        new = q - points[-1]
        d = d * .72 + new / (np.linalg.norm(new) + 1e-9) * .28
        d /= np.linalg.norm(d)
        points.append(q)
    if len(points) < 4:
        return
    out = gradient(points[-1])
    points[-1] = points[-1] + out * rng.uniform(0, .03)  # ends lift free
    points[0] = points[0] + gradient(points[0]) * rng.uniform(0, .03)
    count = len(points)
    taper = [thick * (1 - .55 * abs(2 * i / (count - 1) - 1) ** 2.4) for i in range(count)]
    sticks.append((points, taper))


areas = np.linalg.norm(B - A, axis=1) * (R0 + R1)
for layer, count, length, spread, thick in ((-.045, 90, (.25, .6), .9, (.010, .017)), (-.012, 230, (.25, .75), .55, (.009, .019)), (.016, 170, (.3, .85), .42, (.007, .016))):
    share = areas / areas.sum()
    for i in range(count):
        b = rng.choices(range(len(bones)), share)[0]
        t = rng.random()
        r = R0[b] + (R1[b] - R0[b]) * t
        v = np.array([rng.gauss(0, 1) for _ in range(3)]); v /= np.linalg.norm(v)
        small = min(1.0, .35 + r * 5)
        weave(A[b] + (B[b] - A[b]) * t + v * r, rng.uniform(*length) * small, layer * small, spread * small, rng.uniform(*thick) * (.55 + .45 * small))


def limb(points, r0, r1, wobble=.006):
    points = [np.array(p, float) for p in points]
    # Catmull-Rom through the points, then a knotty wobble.
    path = [2 * points[0] - points[1]] + points + [2 * points[-1] - points[-2]]
    out = []
    for i in range(1, len(path) - 2):
        a, b, c, d = path[i - 1:i + 3]
        for k in range(6):
            t = k / 6
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(points[-1])
    n = len(out)
    seed = rng.uniform(0, 99)
    out = [p + wobble * np.array(noise.noise_vector(Vector(p * 9) + Vector((seed, 0, 0)))) for p in out]
    sticks.append((out, [r0 + (r1 - r0) * (i / (n - 1)) ** .8 for i in range(n)]))
    return out


for s in (-1, 1):
    beam = limb([(.79, 1.84, .045 * s), (.70, 1.97, .15 * s), (.54, 2.12, .31 * s), (.44, 2.33, .43 * s), (.50, 2.54, .44 * s), (.60, 2.70, .37 * s)], .026, .008)
    for at, tip, r in ((.06, (.26, .20, .03), .015), (.24, (.24, .27, .05), .016), (.46, (.20, .29, .07), .015), (.66, (.21, .24, -.02), .012), (.80, (-.10, .22, .05), .010), (.88, (.17, .13, -.05), .008)):
        root = beam[int(at * (len(beam) - 1))]
        tip = np.array((tip[0] * rng.uniform(.85, 1.15), tip[1] * rng.uniform(.85, 1.15), tip[2] * s))
        limb([root, root + tip * (.45, .30, .8), root + tip], r, .004, .004)
    # Ears: a few slivers fanned from one root.
    for k in range(6):
        w = (k - 2.5) * .16
        limb([(.77, 1.82, .085 * s), (.71 - .03 * abs(w), 1.875 + .10 * w, .16 * s), (.655, 1.90 + .16 * w, .235 * s)], .010, .004, .002)
    limb([(.98, 1.80, .058 * s), (.93, 1.812, .078 * s), (.88, 1.80, .088 * s)], .012, .010, .001)  # brow

for b in range(len(bones)):
    if B[b][1] == 0:
        foot, ankle = B[b], A[b]
        for k in range(9):
            w = k / 9 * TAU + rng.uniform(-.2, .2)
            ring = np.array((math.cos(w), 0, math.sin(w)))
            limb([foot + ring * .052 + np.array((.012, .012, 0)), foot * .5 + ankle * .5 + ring * .040, ankle + ring * .030 + np.array((0, .05, 0))], .015, .009, .002)

# How much of the sky each path point sees, past the other branches.
from mathutils.bvhtree import BVHTree
verts, faces, info = [], [], []
SIDES = 7
for index, (points, radii) in enumerate(sticks):
    tangent = np.array(points[1]) - np.array(points[0])
    ref = np.cross(tangent, (0.3, .2, .9)); ref /= np.linalg.norm(ref)
    base = len(verts)
    tone = rng.random()
    seed = rng.uniform(0, 50)
    n = len(points)
    rings = [-1] + list(range(n)) + [n]
    for ring, i in enumerate(rings):
        j = min(max(i, 0), n - 1)
        a, b = points[max(j - 1, 0)], points[min(j + 1, n - 1)]
        t = np.array(b) - np.array(a); t /= np.linalg.norm(t)
        ref = ref - t * ref.dot(t); ref /= np.linalg.norm(ref)
        other = np.cross(t, ref)
        shrink = .12 if i in (-1, n) else 1
        for k in range(SIDES):
            w = k / SIDES * TAU
            r = radii[j] * shrink * (1 + .22 * noise.noise(Vector((math.cos(w) * 1.3, math.sin(w) * 1.3, j * .55 + seed))))
            verts.append(np.array(points[j]) + (ref * math.cos(w) + other * math.sin(w)) * r)
            info.append((tone, i / max(n - 1, 1)))
    for ring in range(len(rings) - 1):
        for k in range(SIDES):
            a, b = base + ring * SIDES + k, base + ring * SIDES + (k + 1) % SIDES
            faces.append((a, b, b + SIDES, a + SIDES))
print('stag', len(sticks), 'sticks', len(verts), 'vertices', 2 * len(faces), 'triangles', 'top', max(v[1] for v in verts))

tree = BVHTree.FromPolygons([tuple(v) for v in verts], faces)
dome = []
for k in range(48):
    u = 1 - 2 * (k + .5) / 48
    w = k * 2.399963
    dome.append(Vector((math.sqrt(1 - u * u) * math.cos(w), u, math.sqrt(1 - u * u) * math.sin(w))))
path, sky, counts = [], [], []
for points, radii in sticks:
    counts.append(len(points))
    for p, r in zip(points, radii):
        path.append([round(float(c) * 1e4) for c in (*p, r)])
        seen = 0.0
        total = 0.0
        for d in dome:
            weight = .35 if d.y < 0 else 1.0
            total += weight
            if tree.ray_cast(Vector(p) + d * (r * 1.6 + .004), d, 1.5)[0] is None:
                seen += weight
        sky.append(round(255 * seen / total))
encode = lambda a: base64.b64encode(a.tobytes()).decode()
out = Path(__file__).resolve().parent.parent / 'stag.model.json'
out.write_text(json.dumps({'counts': counts, 'path': encode(np.array(path, '<i2')), 'sky': encode(np.array(sky, 'u1'))}, separators=(',', ':')) + '\n')
print('path', len(path), 'points', out.stat().st_size, 'bytes, sky', min(sky), max(sky))

if '--preview' in sys.argv:
    to = Path(sys.argv[sys.argv.index('--preview') + 1]).resolve()
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    mesh = bpy.data.meshes.new('stag'); mesh.from_pydata([(v[0], -v[2], v[1]) for v in verts], [], faces)
    obj = bpy.data.objects.new('stag', mesh); scene = bpy.context.scene; scene.collection.objects.link(obj)
    for p in mesh.polygons: p.use_smooth = True
    m = bpy.data.materials.new('wood'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.30, .17, .09, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .7
    mesh.materials.append(m)
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(55), 0, math.radians(35))); bpy.context.object.data.energy = 3
    bpy.ops.object.camera_add(location=(.3, -7.0, 1.35)); cam = bpy.context.object; scene.camera = cam; cam.data.lens = 70
    scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .55, 1)
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 32; scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1100, 900
    for name, loc, aim in (('side', (.25, -7.0, 1.3), (.2, 0, 1.3)), ('front', (4.6, -5.0, 1.5), (.2, 0, 1.3))):
        cam.location = loc; cam.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(to / f'stag-{name}.png'); bpy.ops.render.render(write_still=True)
