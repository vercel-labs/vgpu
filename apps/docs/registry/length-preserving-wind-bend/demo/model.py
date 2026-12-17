"""Blender 5.2.3: blender -b --factory-startup --python-exit-code 1 -P model.py

Build one library of indexed meadow meshes. Blender Z up, export Y up in metres.
The origin of each species is its wind pivot. No external assets or textures.
"""
import base64
import json
import random
import struct
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

rng = random.Random(713)
rand = rng.uniform
up = Vector((0, 0, 1))
zero = Vector()
meshes = {}
points, faces, colors = [], [], []


def radial(a):
    return Vector((cos(a), sin(a), 0))


def point(p, rgb, light=1, flutter=0):
    points.append(p)
    colors.append(tuple(round(255 * min(1, c * light)) for c in rgb) + (round(255 * flutter),))
    return len(points) - 1


def strip(a, b):
    for i in range(len(a) - 1):
        faces.extend([(a[i], a[i+1], b[i]), (b[i], a[i+1], b[i+1])])


def twig(path, radius, color, sides=5):
    for i, center in enumerate(path):
        r = radius * (1 - 0.88 * i / (len(path)-1))
        ring = [point(center + radial(j * tau / sides) * r, color) for j in range(sides)]
        ring.append(ring[0])
        if i:
            strip(prev, ring)
        prev = ring


def leaf(base, a, length, width, tilt, curl, color, petal=False):
    # Fold a leaf around its midrib. Poppy petals flare and turn up at the lip.
    along, across = radial(a), radial(a + tau/4)
    profile = [0.035, 0.44, 0.88, 1, 0.79, 0.25] if petal else [0.04, 0.93, 0.68, 0.02]
    for j, w in enumerate(profile):
        t = j / (len(profile) - 1)
        center = base + length * t * (along + up * (tilt + curl*t))
        row = []
        for k in (-1, 0, 1):
            lift = (abs(k)*0.29 + k*0.19) * w * width
            row.append(point(center + across*(k*w*width) + up*lift, color,
                             0.55 + 0.45*t + 0.08*k, t*(0.6 + 0.4*abs(k))))
        if j:
            strip(prev, row)
        prev = row


def export(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    assert not mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    tint = mesh.color_attributes.new(name='Tint', type='FLOAT_COLOR', domain='POINT')
    data = bytearray()
    for v, rgba in zip(mesh.vertices, colors, strict=True):
        tint.data[v.index].color = [n/255 for n in rgba]
        x, y, z = v.co
        data.extend(struct.pack('<3f4B', x, z, -y, *rgba))
    indices = b''.join(struct.pack('<3H', *p.vertices) for p in mesh.polygons)
    meshes[name] = [base64.b64encode(b).decode() for b in (data, indices)]
    print(name, len(points), 'vertices', len(faces), 'triangles')
    points.clear()
    faces.clear()
    colors.clear()


bark = (0.27, 0.135, 0.064)
green = (0.22, 0.4, 0.055)
# An irregular crown: split the trunk into leaders, then fork into sprays.
trunk = [Vector((0.14*sin(i*0.8)+0.024*i, 0.06*sin(i), i*0.29)) for i in range(11)]
twig(trunk, 0.085, bark, 9)
for i in range(17):
    start = trunk[3+i*7//17]
    a = i*2.4
    span = rand(0.65, 1.25) * (1.28-i*0.047)
    path = [start + radial(a+0.15*sin(j))*span*(j/4) + up*(0.12*j+0.024*j*j) for j in range(5)]
    twig(path, 0.037, bark)
    for j in range(6):
        base = path[2+j%3]
        direction = radial(a+rand(-2, 2))*rand(0.13, 0.45) + up*rand(0.14, 0.48)
        twig([base, base+direction], 0.013, bark, 3)
        shade = rand(0.1, 0.49)
        for k in range(13):
            leaf(base + direction*(0.25+0.75*k/12), k*2.4+a, rand(0.12, 0.255),
                 rand(0.047, 0.096), rand(0.1, 1.4), -0.73, (shade, 0.26+shade*0.6, 0.048))
export('tree')

for i in range(9):
    a = i*2.4
    branch = radial(a)*rand(0.15, 0.48) + up*rand(0.38, 0.78)
    twig([zero, branch], 0.012, bark, 3)
    for j in range(12):
        leaf(branch*((j+2)/13), j*2.4+a, rand(0.13, 0.23), 0.063, rand(0.6, 1.6),
             -0.55, (rand(0.04, 0.18), 0.32, 0.115))
export('shrub')

for i in range(17):
    a = rand(0, tau)
    h = rand(0.21, 0.49)
    base = radial(a)*rand(0, 0.13)
    for j in range(4):
        t = j/3
        center = base + up*h*t + radial(a)*h*0.65*t*t
        row = [point(center + radial(a+1.2)*k*0.016*(1.02-t), green, 0.18+1.16*t, t) for k in (-1, 1)]
        if j:
            strip(prev, row)
        prev = row
export('grass')

stem = [Vector((0.07*t*t, 0, t)) for t in (0, 0.2, 0.4, 0.6, 0.8, 1)]
twig(stem, 0.009, green, 4)
for j in range(1, 4):
    leaf(stem[j], j*2.4, 0.18, 0.034, 1.4, -0.83, green)
for i in range(9):
    leaf(stem[-1], i*tau/9, rand(0.08, 0.124), 0.049, rand(-0.45, 0.2), 0.58, (1, 0.047, 0.018), True)
for j in range(11):
    leaf(stem[-1]+up*0.008, j*2.4, 0.032, 0.012, 1.8, -1.65, (0.13, 0.032, 0.02))
twig([stem[-1], stem[-1]+up*0.038], 0.021, (1, 0.58, 0.06), 9)
export('poppy')

twig(stem, 0.007, green, 3)
for i in range(12):
    leaf(stem[-1]-up*(i*0.015), i*2.4, 0.029, 0.014, 2.3, 0.5, (0.93, 0.64, 0.23))
export('oat')
Path(__file__).with_name('plants.json').write_text(json.dumps(meshes, separators=(',', ':'))+'\n')
