"""The campfire's logs, stones and charcoal, with baked ambient light and ember light.

Run with Blender 5.2, in the background, in a fresh session:
    blender -b --factory-startup --python-exit-code 1 -P model.py
It writes ../campfire.model.json. Pass `-- --preview <dir>` to also render the props alone.

Runtime axes: x right, y up, z towards the camera, metres, fire at the origin. Every part is a regular grid
or a subdivided icosahedron, so only vertices are stored; model.ts rebuilds the triangles.
Vertex, 16 bytes: position snorm16 x 3 (metres), part u16; normal snorm8 x 3, free; ambient, ember light,
char, spare as unorm8.
"""
import base64
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

rng = random.Random(4127)
TAU = math.tau
BED = 0.27  # radius of the ember bed


def fbm(p, octaves=4, gain=0.5):
    total, amp = 0.0, 1.0
    for _ in range(octaves):
        total += amp * noise.noise(p)
        p, amp = p * 2.03, amp * gain
    return total


parts = []  # {kind, rows, cols, verts, faces, char}


def add(kind, verts, faces, char, **extra):
    parts.append({'kind': kind, 'verts': verts, 'faces': faces, 'char': char, **extra})


def grid_faces(rows, cols):
    faces = []
    for i in range(rows - 1):
        for j in range(cols):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            faces.append((a, b, b + cols, a + cols))
    return faces


def log(a, b, radius, split, seed, rows, cols, burnt):
    """A length of firewood from a to b. split: 0 round, 1 a wedge with two flat faces."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = axis.orthogonal().normalized()
    other = axis.cross(side)
    turn = rng.uniform(0, TAU)
    length = (b - a).length
    bend = side * rng.uniform(-.012, .012) + other * rng.uniform(-.012, .012)
    verts, char = [], []
    cap = max(4, rows // 12)
    for i in range(rows):
        # The first and last rings close the ends: rings shrink to the middle of the sawn face.
        if i < cap:
            t, shrink = 0.0, (i / (cap - 1)) if cap > 1 else 1
        elif i >= rows - cap:
            t, shrink = 1.0, ((rows - 1 - i) / (cap - 1))
        else:
            t, shrink = (i - cap + 1) / (rows - 2 * cap + 1), 1.0
        shrink = max(shrink, 0.001)
        for j in range(cols):
            w = j / cols * TAU
            c, s = math.cos(w), math.sin(w)
            r = 1.0
            if split:
                # Cut by two planes through the pith, corners rounded by a smooth minimum.
                k = 14.0
                near = [1.0]
                for tilt in (0.0, math.radians(100)):
                    d = math.cos(w - turn - tilt)
                    near.append(0.16 / d if d > 0.17 else 1.0)
                r = -math.log(sum(math.exp(-k * v) for v in near) / 1.0) / k
            q = Vector((c * 1.6, s * 1.6, t * length * 5.0 + seed * 7.1))
            r *= 1 + 0.10 * fbm(q, 3)
            # Fibres run the length of the log.
            fibre = noise.noise(Vector((c * 9, s * 9, t * length * 2.2 + seed * 3.3)))
            r += 0.045 * fibre
            tip = min(t, 1 - t) * length
            r *= 1 - 0.10 * math.exp(-tip / 0.012)
            ragged = 0.010 * fbm(Vector((c * 2.2, s * 2.2, seed * 5.7 + 10 * round(t))), 3) + 0.006 * fibre
            along = t * length + (ragged if t in (0.0, 1.0) else ragged * math.exp(-tip / 0.03))
            p = a + axis * along + bend * math.sin(math.pi * t) + (side * c + other * s) * r * radius * shrink
            verts.append(p)
            fire = math.exp(-((Vector((p.x, 0, p.z)).length / 0.20) ** 2)) * 1.4 + 0.5 * burnt * t
            fire += 0.35 * fbm(p * 14.0, 3)
            char.append(min(1.0, max(0.0, fire)))
    add('log', verts, grid_faces(rows, cols), char, rows=rows, cols=cols, a=list(a), b=list(b), radius=radius * (0.86 if split else 1.0))


def ico(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.0)
    bm.verts.ensure_lookup_table()
    v = [x.co.copy() for x in bm.verts]
    f = [tuple(x.index for x in face.verts) for face in bm.faces]
    bm.free()
    return v, f


ICO = {level: ico(level) for level in (2, 3, 4)}


def stone(center, size, seed, level=4):
    """A boulder: a ball cut by random planes, worn round, with chips and pits."""
    local = random.Random(seed)
    cuts = []
    for _ in range(13):
        n = Vector((local.gauss(0, 1), local.gauss(0, 1), local.gauss(0, 1))).normalized()
        cuts.append((n, local.uniform(0.62, 0.92)))
    yaw = local.uniform(0, TAU)
    verts = []
    base, faces = ICO[level]
    for v in base:
        d = v.normalized()
        # Smooth minimum over the cutting planes gives flat faces with worn edges.
        k = 17.0
        total = math.exp(-k * 1.05)
        for n, h in cuts:
            facing = d.dot(n)
            if facing > 0.05:
                total += math.exp(-k * h / facing)
        r = -math.log(total) / k
        q = d * r
        r += 0.065 * fbm(q * 1.7 + Vector((seed, 0, 0)), 3)
        r += 0.022 * fbm(q * 7.0 + Vector((0, seed, 0)), 4, 0.6)
        chip = noise.noise(q * 4.0 + Vector((0, 0, seed * 3)))
        r -= 0.045 * max(0.0, chip - 0.25)
        p = d * r
        x, z = p.x * math.cos(yaw) - p.z * math.sin(yaw), p.x * math.sin(yaw) + p.z * math.cos(yaw)
        verts.append(Vector((center[0] + x * size[0], center[1] + p.y * size[1], center[2] + z * size[2])))
    add('stone', verts, faces, [0.0] * len(verts), level=level, center=list(center), size=list(size))


def coal(center, size, seed):
    local = random.Random(seed)
    base, faces = ICO[2]
    turn = Vector((local.gauss(0, 1), local.gauss(0, 1), local.gauss(0, 1))).normalized()
    from mathutils import Matrix
    spin = Matrix.Rotation(local.uniform(0, TAU), 3, turn)
    shape = Vector((local.uniform(.7, 1.5), local.uniform(.55, .9), local.uniform(.6, 1.0)))
    verts = []
    for v in base:
        d = v.normalized()
        # Blocky: a superellipsoid, chipped.
        r = (abs(d.x) ** 5 + abs(d.y) ** 5 + abs(d.z) ** 5) ** (-1 / 5)
        r *= 1 + 0.16 * fbm(d * 2.1 + Vector((seed * 1.7, 0, 0)), 3)
        q = spin @ Vector((d.x * r * shape.x, d.y * r * shape.y, d.z * r * shape.z)) * size
        verts.append(Vector(center) + q)
    add('coal', verts, faces, [1.0] * len(verts), level=2)


# Five split logs lean on each other over the bed; two more lie across it and one has fallen forward.
lean = [(-141, .335, 1.00), (-78, .33, .95), (-24, .34, 1.02), (42, .335, .98), (134, .345, 1.05)]
for i, (deg, foot, reach) in enumerate(lean):
    w = math.radians(deg)
    direction = Vector((math.cos(w), 0, math.sin(w)))
    across = Vector((-direction.z, 0, direction.x))
    radius = [.062, .054, .066, .060, .068][i]
    a = direction * foot + Vector((0, radius * .8, 0))
    b = direction * (-.055) + across * [.035, -.03, .03, -.035, .03][i] + Vector((0, .40 * reach, 0))
    log(a, b, radius, i % 5 != 2, i + 1, 84, 48, 1.0)
log((-.24, .055, .05), (.20, .06, -.09), .036, 1, 7, 60, 36, 1.0)
log((-.02, .045, -.24), (.06, .075, .17), .031, 0, 8, 60, 36, 1.0)
log((-.13, .046, .29), (.19, .052, .235), .029, 0, 9, 60, 36, .4)

angle = 0.35
ring = []
while angle < TAU + 0.2:
    s = rng.uniform(.066, .098)
    ring.append((angle, s))
    angle += (s * 2.02) / .445
for i, (w, s) in enumerate(ring):
    r = .445 + rng.uniform(-.018, .022)
    size = (s * rng.uniform(.95, 1.2), s * rng.uniform(.74, 1.0), s * rng.uniform(.9, 1.1))
    stone((r * math.cos(w), size[1] * .62, r * math.sin(w)), size, i + 11)
for i in range(7):
    w = rng.uniform(0, TAU)
    r = rng.uniform(.62, 1.15)
    s = rng.uniform(.018, .042)
    stone((r * math.cos(w), s * .3, r * math.sin(w)), (s * 1.2, s * .8, s), i + 71, 3)
for i in range(120):
    r = BED * math.sqrt(rng.random()) * 1.12
    w = rng.uniform(0, TAU)
    s = rng.uniform(.010, .024) * (1.15 - .4 * r / BED)
    coal((r * math.cos(w), .004 + .038 * max(0, 1 - (r / BED) ** 2) + s * .3, r * math.sin(w)), s, i + 200)

# One tree of every triangle, for the light baked into the vertices, plus the ground.
verts, faces, owner = [], [], []
for p in parts:
    base = len(verts)
    p['base'] = base
    verts += p['verts']
    faces += [tuple(base + i for i in f) for f in p['faces']]
g = len(verts)
verts += [Vector((-3, 0, -3)), Vector((3, 0, -3)), Vector((3, 0, 3)), Vector((-3, 0, 3))]
faces.append((g, g + 3, g + 2, g + 1))
tree = BVHTree.FromPolygons(verts, faces, epsilon=0.0)
mesh = bpy.data.meshes.new('campfire')
mesh.from_pydata([(v.x, -v.z, v.y) for v in verts[:g]], [], faces[:-1])
mesh.update()
normals = [Vector((n.vector.x, n.vector.z, -n.vector.y)) for n in mesh.vertex_normals]
for p in parts:  # face outwards whatever the winding
    n = len(p['verts'])
    middle = sum(p['verts'], Vector()) / n
    if p['kind'] == 'log':
        a, b = Vector(p['a']), Vector(p['b'])
        axis = (b - a).normalized()
        score = sum(normals[p['base'] + i].dot(v - a - axis * (v - a).dot(axis)) for i, v in enumerate(p['verts']))
    else:
        score = sum(normals[p['base'] + i].dot(v - middle) for i, v in enumerate(p['verts']))
    p['flip'] = score < 0
    if p['flip']:
        for i in range(n):
            normals[p['base'] + i].negate()


def spiral(n):
    out = []
    for i in range(n):
        u = (i + .5) / n
        w = i * 2.399963
        r = math.sqrt(u)
        out.append((r * math.cos(w), r * math.sin(w), math.sqrt(1 - u)))
    return out


DOME = spiral(40)
DISC = [(x * BED, z * BED) for x, z, _ in spiral(28)]
data = np.zeros(g, dtype=[('p', '<i2', 3), ('part', '<u2'), ('n', 'i1', 4), ('c', 'u1', 4)])
for index, p in enumerate(parts):
    for i, v in enumerate(p['verts']):
        k = p['base'] + i
        n = normals[k]
        t = n.orthogonal().normalized()
        s = n.cross(t)
        start = v + n * 0.0025
        sky = 0
        for x, y, z in DOME:
            d = t * x + s * y + n * z
            if d.y > -0.2 and tree.ray_cast(start, d, 1.2)[0] is None:
                sky += 1
        ember = 0.0
        for x, z in DISC:
            to = Vector((x, .035, z)) - start
            d = to.length
            to /= d
            facing = n.dot(to)
            if facing <= 0 or p['kind'] == 'coal':
                continue
            if tree.ray_cast(start, to, max(d - .045, 0.001))[0] is None:
                ember += facing * (0.25 + 0.75 * max(0.0, -to.y)) / (math.pi * (d * d + 0.002))
        ember *= math.pi * BED * BED / len(DISC)
        q = [max(-32767, min(32767, round(c * 32767))) for c in v]
        data[k] = (q, index, [round(c * 127) for c in n] + [0],
                   [round(255 * sky / len(DOME)), round(255 * min(1, ember)), round(255 * p['char'][i]), 0])

table = []
for p in parts:
    entry = {'kind': p['kind'], 'base': p['base'], 'count': len(p['verts']), 'flip': p['flip']}
    if p['kind'] == 'log':
        entry.update(rows=p['rows'], cols=p['cols'], a=[round(c, 4) for c in p['a']], b=[round(c, 4) for c in p['b']], radius=round(p['radius'], 4))
    elif p['kind'] == 'stone':
        entry.update(center=[round(c, 4) for c in p['center']], size=[round(c, 4) for c in p['size']])
    if 'level' in p:
        entry['level'] = p['level']
    table.append(entry)
out = Path(__file__).resolve().parent.parent / 'campfire.model.json'
shapes = {str(level): [i for f in ICO[level][1] for i in f] for level in ICO}
out.write_text(json.dumps({'bed': BED, 'parts': table, 'shapes': shapes, 'vertices': base64.b64encode(data.tobytes()).decode()}, separators=(',', ':')) + '\n')
print('campfire', g, 'vertices', len(faces) - 1, 'faces', out.stat().st_size, 'bytes')

if '--preview' in sys.argv:
    to = Path(sys.argv[sys.argv.index('--preview') + 1]).resolve()
    scene = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    obj = bpy.data.objects.new('campfire', mesh)
    scene.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    bpy.ops.mesh.primitive_plane_add(size=8)
    bpy.ops.object.light_add(type='AREA', location=(-2, -2, 3))
    bpy.context.object.data.energy = 120
    bpy.context.object.data.size = 2
    bpy.context.object.rotation_euler = Vector((2, 2, -3)).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.light_add(type='POINT', location=(0, 0, .25))
    bpy.context.object.data.energy = 6
    bpy.ops.object.camera_add(location=(0, -2.1, .75))
    scene.camera = bpy.context.object
    scene.camera.data.lens = 50
    scene.camera.rotation_euler = Vector((0, 2.1, -.57)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1200, 760
    scene.render.filepath = str(to / 'model.png')
    bpy.ops.render.render(write_still=True)
