"""Blender 5.2.3: blender -b --factory-startup --python-exit-code 1 -P apps/docs/registry/concentric-shells/demo/model.py

Direct low-poly model. Local Y up, +Z nose, one unit roughly a head radius.
Bake linear vertex AO on the assembled rigid mesh; wings hinge at runtime.
"""
import base64
import json
import struct
from math import cos, sin, pi, tau, sqrt
from pathlib import Path

import bpy
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []
HEAD, BELLY, INK, EYE, MOUTH, BOOT, WING = range(7)
face = Matrix.Rotation(.58, 3, 'Y')
head = Vector((0, .125, .63))


def mesh(name, kind, points, triangles, coords):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], triangles)
    data.update()
    assert not data.validate() and len(data.vertices) == len(coords)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    parts.append((kind, data, coords))


def rings(rows, count):
    for row in range(rows - 1):
        for i in range(count):
            a = row * count + i
            b = row * count + (i+1) % count
            yield (a, b, b+count)
            yield (a, b+count, a+count)


def oval(name, kind, centre, scale, rotation=Matrix.Identity(3), count=24):
    # Longitude runs around Y. Weld the poles, avoiding degenerate triangles.
    rows = count // 2
    points, coords = [], []
    for j in range(1, rows):
        angle = pi*(j/rows-.5)
        for i in range(count):
            a = tau*i/count
            x, y, z = sin(a)*cos(angle), sin(angle), cos(a)*cos(angle)
            if kind == EYE:
                # Round the corners of a slightly squared gloss-black oval.
                x, y = (v * abs(v)**(-.26) if abs(v) > 1e-8 else 0 for v in (x,y))
            taper = 1 + .19*z if kind == BELLY else 1
            q = Vector((x*scale[0]*taper, y*scale[1]*taper, z*scale[2]))
            points.append(Vector(centre) + rotation @ q)
            coords.append((x, y))
    tris = list(rings(rows-1, count))
    for sign in [-1, 1]:
        pole = len(points)
        points.append(Vector(centre) + rotation @ Vector((0, sign*scale[1], 0)))
        coords.append((0, sign))
        for i in range(count):
            a, b = i, (i+1) % count
            top = (rows-2)*count
            tris.append((pole, b, a) if sign < 0 else (pole, top+a, top+b))
    mesh(name, kind, points, tris, coords)


def tube(name, kind, path, widths, count=10):
    points = []
    right = Vector((1, 0, 0))
    for i, (p, radius) in enumerate(zip(path, widths, strict=True)):
        tangent = (path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        up = tangent.cross(right).normalized()
        right = up.cross(tangent)
        for j in range(count):
            a = tau*j/count
            points.append(p + radius*(right*cos(a)+up*sin(a)))
    mesh(name, kind, points, list(rings(len(path),count)), [(0,0)]*len(points))


def on_face(x, y, z):
    return head + face @ Vector((x, y, z))


oval('Brow', HEAD, head, (.75,.70,.69), face, 56)
oval('Abdomen', BELLY, (0,-.105,-.57), (.615,.58,.94), Matrix.Rotation(-.32,3,'X'), 48)
for s in [-1,1]:
    look = face @ Matrix.Rotation(s*.36,3,'Y')
    oval('Eye', EYE, on_face(.365*s,-.105,.597), (.087,.131,.055), look, 32)
    antenna, radii = [], []
    for i in range(21):
        t = i/20
        antenna.append(on_face(s*(.16+.17*t+.25*t*t), .54+.95*t-.35*t*t, .26+.11*t))
        radii.append(.023+.017*t**4)
    tube('Feeler', INK, antenna, radii)
    oval('Bud', INK, antenna[-1], (.075,.047,.049), face @ Matrix.Rotation(s*.42,3,'Z'), 16)
    for row in range(3):
        z = .26-.38*row
        knee = Vector((s*(.53+.045*row),-.55-.055*row,z-.07*row))
        ankle = Vector((s*(.46+.07*row),-.72-.052*row+.055*s,z+.18-.22*row))
        hip = Vector((s*.24,-.29,z))
        tube('Bent leg', INK, [hip,hip.lerp(knee,.63),knee,knee.lerp(ankle,.38),ankle], [.047,.066,.048,.054,.031])
        toe = ankle + Vector((s*.062,-.104,.155-.13*row))
        tube('Pollen slipper', BOOT, [ankle+Vector((0,.04,0)),ankle,ankle.lerp(toe,.48),toe.lerp(ankle,.16),toe,toe+Vector((0,-.01,.004))], [.025,.045,.057,.052,.033,.003])
    # Membrane: elliptical cross sections with a curved leading edge and camber.
    points, coords, tris = [], [], []
    for i in range(33):
        t = .001+.998*i/32
        for j in range(9):
            v = j/4-1
            width = .36*sqrt(4*t*(1-t))*(.46+.75*t)
            points.append((s*(.21+.82*t+.09*(1-v*v)*sin(pi*t)),
                           .31+.96*t+width*v, -.19-1.23*t+width*v*.93))
            coords.append((t,v))
            if i and j:
                k=i*9+j
                tris.extend([(k-10,k-1,k),(k-10,k,k-9)])
    mesh('Wing', WING, points, tris, coords)

# A single round-ended stroke following the head just above the short velvet.
smile = []
for i in range(25):
    t = pi*(i/24-.5)
    x, y = .095*sin(t), -.105-.073*cos(t)
    z = .69*sqrt(1-(x/.75)**2-(y/.70)**2)+.019
    smile.append(on_face(x,y,z))
tube('Smile', MOUTH, smile, [.009]*len(smile))
for tip in (smile[0],smile[-1]):
    oval('Smile cap', MOUTH, tip, (.009,)*3, count=10)

# Stable order gives three index ranges: fur roots, all opaque parts, wings.
parts.sort(key=lambda item:item[0])
positions, faces, vertices = [], [], bytearray()
for kind, data, coords in parts:
    if kind == WING:
        continue
    offset = len(positions)
    positions.extend(v.co.copy() for v in data.vertices)
    faces.extend(tuple(offset+i for i in f.vertices) for f in data.polygons)
tree = BVHTree.FromPolygons(positions, faces, all_triangles=True)


def occlusion(p,n):
    # Cosine-weighted Fibonacci hemisphere in the vertex normal frame.
    tangent = n.orthogonal().normalized()
    bitangent = n.cross(tangent)
    blocked = 0.
    samples = 48
    for i in range(samples):
        r = sqrt((i+.5)/samples)
        a = tau*i*.618033989
        ray = n*sqrt(1-r*r) + r*(cos(a)*tangent+sin(a)*bitangent)
        distance = tree.ray_cast(p+.002*n, ray, .42)[3]
        if distance is not None:
            blocked += 1-distance/.42
    return 1-blocked/samples


indices = []
fur = opaque = 0
for kind, data, coords in parts:
    base = len(vertices)//16
    ao = data.attributes.new('occlusion', 'FLOAT', 'POINT')
    for v, uv in zip(data.vertices, coords, strict=True):
        assert .99 < v.normal.length < 1.01
        value = 1 if kind == WING else occlusion(v.co,v.normal)
        ao.data[v.index].value = value
        vertices.extend(struct.pack('<4h3bB2h', *(round(x*16384) for x in v.co), kind,
                                    *(round(x*127) for x in v.normal), round(value*127),
                                    *(round(x*32767) for x in uv)))
    indices.extend(base+i for f in data.polygons for i in f.vertices)
    if kind <= BELLY:
        fur = len(indices)
    if kind < WING:
        opaque = len(indices)


def encode(raw):
    return base64.b64encode(raw).decode('ascii')


model = dict(vertices=encode(vertices), indices=encode(struct.pack(f'<{len(indices)}H',*indices)),
             fur=fur, opaque=opaque)
output = Path(__file__).with_name('bee.json')
output.write_text(json.dumps(model,separators=(',',':'))+'\n')
print('Bee:',len(vertices)//16,'vertices,',len(indices)//3,'triangles,',output.stat().st_size,'bytes')
