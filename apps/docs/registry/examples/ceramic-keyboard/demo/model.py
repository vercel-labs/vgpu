"""Authoritative LOW for the ceramic keyboard; authored and tested in Blender 5.2.3 LTS.

From the example directory: blender -b --factory-startup --python-exit-code 1 -P demo/model.py
Append `-- --review /absolute/directory` for matched Cycles product photographs.
Dimensions below are in key pitches (19.05 mm on a physical keyboard).
"""
import argparse
import base64
from functools import lru_cache
import json
from math import cos, pi, radians, sin, tan
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = Path(__file__).resolve().parent.parent
PITCH = .18
TILT = radians(5)
PLATE_HEIGHT = .79
SKIRT_HEIGHT = .225
TRAVEL = .206  # At full stroke, the cap's inner ceiling meets the guide shoulder.
DECK = Matrix.Translation((0, 0, PLATE_HEIGHT)) @ Matrix.Rotation(TILT, 4, 'X')
AXES = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))
CAMERA = dict(eye=[1.22, 2.73, 3.28], aim=[.025, .13, -.015], fov=25.5)

# Linear reflectances, microsurface roughness, metallic fraction.
PORCELAIN = ((.84, .736, .576), .245, 0)
LIMESTONE = ((.42, .393, .344), .285, 0)
PERSIMMON = ((.91, .123, .018), .235, 0)
INK = ((.026, .021, .017), .38, 0)
ALUMINIUM = ((.49, .56, .60), .28, .85)
LOWER = ((.244, .296, .324), .34, .80)
GRAPHITE = ((.036, .047, .052), .36, .52)
RUBBER = ((.019, .023, .024), .69, 0)
DIAL = ((.69, .605, .445), .265, .82)
LIGHT = ((.92, .36, .052), .29, .05)


class Skin:
    """A small boundary representation. Rings wind CCW as seen from above."""
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.smooth = []
        self.sharp = set()

    def loop(self, points):
        start = len(self.vertices)
        self.vertices.extend(points)
        return list(range(start, len(self.vertices)))

    def face(self, indices, smooth=True):
        self.faces.append(tuple(indices))
        self.smooth.append(smooth)

    def bridge(self, a, b, smooth=True):
        assert len(a) == len(b)
        for i in range(len(a)):
            j = (i + 1) % len(a)
            self.face((a[i], a[j], b[j], b[i]), smooth)

    def rounded(self, w, d, r, z, n=4, side_steps=1, xoff=0, yoff=0):
        points = []
        for quadrant, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            for k in range(n + 1):
                angle = (quadrant + k/n) * pi/2
                x = sx * (w/2-r) + r*cos(angle)
                y = sy * (d/2-r) + r*sin(angle)
                points.append((x+xoff, y+yoff, z(x, y) if callable(z) else z))
            if quadrant % 2:
                for k in range(1, side_steps):
                    x = sx*w/2
                    y = sy*(d/2-r)*(1-2*k/side_steps)
                    points.append((x+xoff, y+yoff, z(x, y) if callable(z) else z))
        return self.loop(points)

    def profile(self, loops, bottom=False, top=False, smooth=True):
        if bottom:
            self.face(reversed(loops[0]), False)
        for a, b in zip(loops, loops[1:]):
            self.bridge(a, b, smooth)
        if top:
            self.face(loops[-1], False)

    def crease(self, ring):
        self.sharp.update(tuple(sorted((i, j))) for i, j in zip(ring, ring[1:]+ring[:1]))

    def datablock(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(PITCH*v for v in p) for p in self.vertices], [], self.faces)
        assert not mesh.validate(), name
        for face, smooth in zip(mesh.polygons, self.smooth):
            face.use_smooth = smooth
        for edge in mesh.edges:
            if tuple(sorted(edge.vertices)) in self.sharp:
                edge.use_edge_sharp = True
        mesh.update()
        return mesh


def square(skin, x, y, half, z):
    return skin.loop([(x+sx*half, y+sy*half, z) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))])


def cylinder_ring(s, radius, z, segments=64, phase=0):
    return s.loop([((radius(i) if callable(radius) else radius)*cos(2*pi*i/segments+phase),
                    (radius(i) if callable(radius) else radius)*sin(2*pi*i/segments+phase), z)
                   for i in range(segments)])


# A shallow cylindrical dish: triangulated in transverse strips so ink can sit on
# exactly the same piecewise-linear section. The space bar instead has a convex crown.
def dish(y, width):
    depth = -.035 if width > 5 else .067
    return .481 + depth*(y/.365)**2


def cap(width):
    s = Skin()
    # Up into the ceramic's hollow underside, over the lip, then back into the dish.
    profiles = [(.30, .62, .095, .303), (.114, .852, .12, .000),
                (.072, .902, .142, .018), (.061, .925, .145, .055),
                (.072, .917, .15, .098), (.155, .809, .157, .412),
                (.176, .780, .161, lambda x, y: dish(y, width)-.030),
                (.191, .755, .158, lambda x, y: dish(y, width)-.005),
                (.222, .724, .15, lambda x, y: dish(y, width))]
    rings = [s.rounded(width-inset, d, r, z, side_steps=4) for inset, d, r, z in profiles]
    s.profile(rings, bottom=True)
    # Each row consists of the left and right intersection with the perimeter.
    rows = {}
    for i in rings[-1]:
        rows.setdefault(round(s.vertices[i][1], 8), []).append(i)
    rows = [sorted(pair, key=lambda i: s.vertices[i][0]) for _, pair in sorted(rows.items())]
    for (a, b), (c, d) in zip(rows, rows[1:]):
        s.face((a, b, d, c))
    # Floating stem moves with the cap, inside the stationary switch collar.
    stems = [0, -2.625, 2.625] if width == 6.25 else [0]
    for offset in stems:
        stem = [square(s, offset, 0, half, z) for half, z in ((.083, -.011), (.093, .001), (.093, .303))]
        s.profile(stem, bottom=True, smooth=False)
    return s.datablock(f'Ceramic {width:g}u'), [s.vertices[a][1] for a, _ in rows]


# Original single-stroke lettering. Coordinates are a 7 x 10 design grid;
# q introduces a quadratic control point and endpoint. No fonts or images.
PATHS = {
 'A':'0,0 3.2,10 3.8,10 7,0 / 1.1,3.2 5.9,3.2',
 'B':'0,0 0,10 3.5,10 q 6.6,10 6.6,7.5 q 6.6,5.2 3.8,5.2 0,5.2 / 3.6,5.2 q 7,5.2 7,2.6 q 7,0 3.6,0 0,0',
 'C':'6.8,8.3 q 5.8,10 3.8,10 q 0,10 0,5 q 0,0 3.8,0 q 5.9,0 7,1.8',
 'D':'0,0 0,10 2.7,10 q 7,10 7,5 q 7,0 2.7,0 z',
 'E':'6.6,10 0,10 0,0 6.8,0 / 0,5.1 5.5,5.1', 'F':'0,0 0,10 6.7,10 / 0,5.2 5.4,5.2',
 'G':'6.8,8.3 q 5.8,10 3.7,10 q 0,10 0,5 q 0,0 3.8,0 q 5.8,0 6.9,1.5 6.9,4.6 3.6,4.6',
 'H':'0,0 0,10 / 7,0 7,10 / 0,5 7,5', 'I':'1,10 6,10 / 3.5,10 3.5,0 / 1,0 6,0',
 'J':'6.5,10 6.5,2.9 q 6.5,0 3.3,0 q .8,0 .25,2.4', 'K':'0,0 0,10 / 6.9,10 0,3.6 / 2.8,6.1 7,0',
 'L':'0,10 0,0 6.7,0', 'M':'0,0 0,10 3.5,4.3 7,10 7,0', 'N':'0,0 0,10 7,0 7,10',
 'O':'3.5,10 q 7,10 7,5 q 7,0 3.5,0 q 0,0 0,5 q 0,10 3.5,10 z',
 'P':'0,0 0,10 3.6,10 q 7,10 7,7 q 7,4.4 3.6,4.4 0,4.4',
 'Q':'3.5,10 q 7,10 7,5 q 7,0 3.5,0 q 0,0 0,5 q 0,10 3.5,10 z / 4,2.6 7.6,-.7',
 'R':'0,0 0,10 3.7,10 q 7,10 7,7.2 q 7,4.6 3.7,4.6 0,4.6 / 3.5,4.6 7,0',
 'S':'6.6,8.7 q 5.5,10 3.5,10 q .3,10 .3,7.65 q .3,5.9 3.6,5.1 q 7,4.25 7,2.5 q 7,0 3.6,0 q 1.3,0 0,1.6',
 'T':'-.3,10 7.3,10 / 3.5,10 3.5,0', 'U':'0,10 0,3.4 q 0,0 3.5,0 q 7,0 7,3.4 7,10',
 'V':'0,10 3.5,0 7,10', 'W':'-.3,10 1.35,0 3.5,6 5.65,0 7.3,10', 'X':'0,10 7,0 / 7,10 0,0',
 'Y':'0,10 3.5,5.1 7,10 / 3.5,5.1 3.5,0', 'Z':'0,10 7,10 0,0 7,0',
 '0':'3.5,10 q 6.7,10 6.7,5 q 6.7,0 3.5,0 q .3,0 .3,5 q .3,10 3.5,10 z / 2.35,2.5 4.65,7.5',
 '1':'1.2,7.8 4,10 4,0 / 1.3,0 6.5,0',
 '2':'.3,7.6 q .9,10 3.7,10 q 6.8,10 6.8,7.6 q 6.8,6 4.7,4.2 .3,0 7,0',
 '3':'.3,8.7 q 1.5,10 3.6,10 q 6.5,10 6.5,7.7 q 6.5,5.2 3,5.2 / 3,5.2 q 7,5.2 7,2.7 q 7,0 3.6,0 q 1.4,0 0,1.5',
 '4':'5.3,0 5.3,10 0,3 7.2,3', '5':'6.65,10 1,10 .55,5.35 q 2,6 3.4,6 q 7,6 7,3 q 7,0 3.55,0 q 1.3,0 .25,1.5',
 '6':'6,9.45 q 4.4,10.6 2.5,9.4 q 0,7.7 .25,3.8 q .3,0 3.5,0 q 6.8,0 6.8,3 q 6.8,6 3.6,6 q 1.55,6 .35,4.15',
 '7':'0,10 7,10 2.2,0', '8':'3.5,5.25 q .5,5.25 .5,7.65 q .5,10 3.5,10 q 6.5,10 6.5,7.65 q 6.5,5.25 3.5,5.25 z / 3.5,5.25 q 7,5.25 7,2.6 q 7,0 3.5,0 q 0,0 0,2.6 q 0,5.25 3.5,5.25 z',
 '9':'1,.55 q 2.6,-.6 4.5,.6 q 7,2.3 6.75,6.2 q 6.7,10 3.5,10 q .2,10 .2,7 q .2,4 3.4,4 q 5.45,4 6.65,5.85',
 '-':'0,4.8 7,4.8', '=':'0,6.8 7,6.8 / 0,3.3 7,3.3', '[':'5.6,10 2,10 2,0 5.6,0', ']':'1.4,10 5,10 5,0 1.4,0',
 '\\':'0,10 7,0', '/':'0,0 7,10', ';':'3.5,7.9 3.5,6.6 / 3.8,2.6 2.6,-.35', "'":'3.7,10 3.05,6.8',
 ',':'3.8,2.1 2.55,-.7', '.':'3.5,1.55 3.5,0',
 '↑':'3.5,0 3.5,9.5 / -.25,5.6 3.5,9.6 7.25,5.6', '↓':'3.5,10 3.5,.5 / -.25,4.4 3.5,.4 7.25,4.4',
 '←':'8,5 -.2,5 / 3.8,8.7 -.2,5 3.8,1.3', '→':'-1,5 7.2,5 / 3.2,8.7 7.2,5 3.2,1.3',
 '↵':'8.8,9.4 8.8,4.2 -.5,4.2 / 2.8,7.4 -.5,4.2 2.8,1', '␣':'0,5 0,2 8,2 8,5',
 '!':'3.5,10 3.5,3.2 / 3.5,1.4 3.5,0', '@':'5.9,6.5 q 2.5,8.7 2.2,4.7 q 2.4,1.5 5.3,3.4 5.9,6.5 5.5,3.3 q 9,1.6 8.7,6.2 q 8.7,10 4.4,10 q -.6,10 -.6,5 q -.6,-1 5.9,0',
 '#':'2.6,10 1.2,0 / 6.1,10 4.7,0 / 0,3.3 7.3,3.3 / .4,6.8 7.7,6.8', '$':'6.3,8.3 q .3,11 .3,7 q .3,5.5 3.6,5 q 7,4.4 7,2.7 q 7,-.7 .2,1.7 / 3.5,11.3 3.5,-1.2',
 '%':'0,0 7,10 / 1.1,10 q 3.1,10 3,8 q 3,6.1 1.4,6.1 q -.3,6.1 -.3,8 q -.3,10 1.1,10 z / 5.7,3.9 q 7.4,3.9 7.4,2 q 7.4,0 5.7,0 q 4,0 4,2 q 4,3.9 5.7,3.9 z',
 '^':'0,4.6 3.5,9.1 7,4.6', '&':'7,.2 1.8,6.7 q -.1,10 2.9,10 q 6,10 4.8,7.2 q 3.8,5.9 1.4,4.5 q -1.5,2.4 .8,.5 q 3.7,-1.8 7,4.8', '*':'0,6.8 7,3.8 / 0,3.8 7,6.8 / 3.5,9.2 3.5,1.4',
 '(':'5.6,10 q .6,5 5.6,0', ')':'1.4,10 q 6.4,5 1.4,0', '_':'0,0 7,0', '+':'0,5 7,5 / 3.5,8.5 3.5,1.5',
 '{':'6,10 q 3,10 3.3,7 q 3.6,5.3 .6,5 q 3.6,4.7 3.3,3 q 3,0 6,0', '}':'1,10 q 4,10 3.7,7 q 3.4,5.3 6.4,5 q 3.4,4.7 3.7,3 q 4,0 1,0', '|':'3.5,10 3.5,0',
 ':':'3.5,7.9 3.5,6.5 / 3.5,2.6 3.5,1.2', '"':'1.8,10 1.2,6.8 / 5.8,10 5.2,6.8', '<':'6,8.7 .4,5 6,1.3', '>':'1,8.7 6.6,5 1,1.3', '?':'.3,7.9 q .8,10 3.7,10 q 6.8,10 6.8,7.4 q 6.8,5.8 5.2,4.9 q 3.5,3.8 3.5,2.8 / 3.5,1.4 3.5,0',
}


def v2(token):
    return Vector(tuple(map(float, token.split(','))))


@lru_cache(None)
def glyph(char):
    """Form a union of miter-joined ribbons; avoid overlapping ink at glyph junctions."""
    points, quads = [], []
    for path in PATHS[char].split('/'):
        tokens = iter(path.split())
        line = [v2(next(tokens))]
        closed = False
        for token in tokens:
            if token == 'q':
                control, end = v2(next(tokens)), v2(next(tokens))
                start = line[-1]
                for i in range(1, 5):
                    t = i/4
                    line.append((1-t)**2*start + (2*t*(1-t))*control + t*t*end)
            elif token == 'z':
                closed = True
                if (line[0]-line[-1]).length < 1e-5:
                    line.pop()
            else:
                line.append(v2(token))
        start = len(points)
        for i, p in enumerate(line):
            a = (p-line[i-1]).normalized() if i or closed else (line[1]-p).normalized()
            b = (line[(i+1)%len(line)]-p).normalized() if i < len(line)-1 or closed else a
            tangent = (a+b).normalized()
            across = Vector((-tangent.y, tangent.x)) * (.72/max(.4, tangent.dot(b)))
            points.extend((p-across, p+across))
        for i in range(len(line) if closed else len(line)-1):
            j = (i+1)%len(line)
            quads.append((start+2*i, start+2*j, start+2*j+1, start+2*i+1))
    verts, _, triangles, _, _, owners = delaunay_2d_cdt(points, [], quads, 1, .00001)
    return verts, [f for f, orig in zip(triangles, owners) if orig]


def lettering(label, width, rows):
    s = Skin()
    def surface(y):
        for a, b in zip(rows, rows[1:]):
            if a-1e-7 <= y <= b+1e-7:
                t = (y-a)/(b-a)
                return (1-t)*dish(a, width) + t*dish(b, width) + .0016
        raise ValueError((label, y))

    # Clip ink to the dish's actual triangle strips instead of letting long
    # chords hover. Reuse vertices on clip lines to share smooth normals.
    lookup = {}
    def vertex(x, y):
        key = (round(x, 8), round(y, 8))
        if key not in lookup:
            lookup[key] = len(s.vertices)
            s.vertices.append((x, y, surface(y)))
        return lookup[key]

    def clip(poly, y, above):
        result = []
        for a, b in zip(poly[-1:]+poly[:-1], poly):
            side_a = a[1] >= y if above else a[1] <= y
            side_b = b[1] >= y if above else b[1] <= y
            if side_a != side_b:
                t = (y-a[1])/(b[1]-a[1])
                result.append((a[0]+t*(b[0]-a[0]), y))
            if side_b:
                result.append(b)
        return result

    def text(string, x, y, height):
        for char in string:
            verts, faces = glyph(char)
            xy = [(x+v.x*height/10, y+v.y*height/10) for v in verts]
            for face in faces:
                tri = [xy[i] for i in face]
                ys = [p[1] for p in tri]
                for a, b in zip(rows, rows[1:]):
                    if min(ys) >= b or max(ys) <= a:
                        continue
                    poly = clip(clip(tri, a, True), b, False)
                    ids = list(dict.fromkeys(vertex(*p) for p in poly))
                    for i in range(1, len(ids)-1):
                        v0, v1, v2 = (s.vertices[k] for k in (ids[0], ids[i], ids[i+1]))
                        twice_area = (v1[0]-v0[0])*(v2[1]-v0[1])-(v2[0]-v0[0])*(v1[1]-v0[1])
                        if twice_area > 1e-11:
                            s.face((ids[0], ids[i], ids[i+1]))
            x += 10.3*height/10
    if label == 'ENTER':
        text('↵', -width/2+.23, -.10, .30)
        text(label, width/2-.78, -.045, .112)
    elif label == '␣':
        text(label, -.12, -.14, .26)
    elif label in ('←', '→', '↑', '↓'):
        text(label, -.105, -.143, .286)
    elif len(label) == 1:
        text(label, -width/2+.222, -.098, .276)
        shifted = dict(zip("1234567890-=[]\\;',./", '!@#$%^&*()_+{}|:"<>?'))
        if label in shifted:
            text(shifted[label], width/2-.305, .072, .121)
    else:
        size = min(.15, (width-.36)/(len(label)*1.03))
        text(label, -width/2+.19, -.035, size)
    mesh = s.datablock('Inlay '+label)
    depth = -.035 if width > 5 else .067
    normals = [Vector((0, -2*depth*y/.365**2, 1)).normalized() for _, y, _ in s.vertices]
    mesh.normals_split_custom_set_from_vertices(normals)
    return mesh


def key_positions():
    """ANSI stagger; the .25u breaks isolate navigation and the inverted T."""
    def alphas(word):
        return [('Key'+letter, letter, 1) for letter in word]
    rows = [
        [('Escape', 'ESC', 1)]+[('Digit'+n, n, 1) for n in '1234567890']+
        [('Minus', '-', 1), ('Equal', '=', 1), ('Backspace', 'BACK', 2)],
        [('Tab', 'TAB', 1.5)]+alphas('QWERTYUIOP')+
        [('BracketLeft', '[', 1), ('BracketRight', ']', 1), ('Backslash', '\\', 1.5)],
        [('CapsLock', 'CAPS', 1.75)]+alphas('ASDFGHJKL')+
        [('Semicolon', ';', 1), ('Quote', "'", 1), ('Enter', 'ENTER', 2.25)],
        [('ShiftLeft', 'SHIFT', 2.25)]+alphas('ZXCVBNM')+
        [('Comma', ',', 1), ('Period', '.', 1), ('Slash', '/', 1), ('ShiftRight', 'SHIFT', 1.75),
         (None, '', .25), ('ArrowUp', '↑', 1)],
        [('ControlLeft', 'CTRL', 1.25), ('MetaLeft', 'META', 1.25), ('AltLeft', 'ALT', 1.25),
         ('Space', '␣', 6.25), ('AltRight', 'ALT', 1), ('Fn', 'FN', 1), ('ControlRight', 'CTRL', 1),
         (None, '', .25), ('ArrowLeft', '←', 1), ('ArrowDown', '↓', 1), ('ArrowRight', '→', 1)],
    ]
    for row, specs in enumerate(rows):
        x = -8.125
        for code, label, width in specs:
            if code:
                yield code, label, width, x+width/2, 2-row
            x += width
    for i, (code, label) in enumerate((('Delete', 'DEL'), ('PageUp', 'PGUP'), ('PageDown', 'PGDN'))):
        yield code, label, 1, 7.625, 1-i


def place(name, mesh, material, transform=None, group=None, emission=None):
    transform = transform.copy() if transform is not None else Matrix.Identity(4)
    transform.translation *= PITCH
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = transform
    if not mesh.materials:
        mesh.materials.append(None)
    slot = obj.material_slots[0]
    slot.link = 'OBJECT'
    slot.material = finish(material, emission)
    parts.append((obj, material, group, emission))


@lru_cache(None)
def finish(material, emission=None):
    rgb, roughness, metal = material
    mat = bpy.data.materials.new('Finish '+str(len(bpy.data.materials)))
    if not mat.node_tree:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    for key, value in [('Base Color', (*rgb, 1)), ('Roughness', roughness), ('Metallic', metal)]:
        bsdf.inputs[key].default_value = value
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = 1
    return mat


def make_case():
    # The tray's bottom is level while its deck and machined split line follow the typing angle.
    w, d = 16.96, 5.82
    def level(h):
        return lambda x, y: (h-PLATE_HEIGHT-y*sin(TILT))/cos(TILT)
    def contour(s, dw, dd, radius, z):
        return s.rounded(w-dw, d-dd, radius, z, n=8)
    s = Skin()
    tray = [contour(s, *p) for p in [(.88, .77, .29, level(.084)), (.77, .68, .31, level(.099)),
           (.34, .34, .36, -.354), (.30, .30, .36, -.328)]]
    s.profile(tray, bottom=True)
    s.crease(tray[1])
    s.crease(tray[2])
    # Open a USB-C receiver in the sloped rear wall itself (not a black
    # decal). Join the external chamfer, dark tunnel and inset contact blade.
    panel_face = next(i for i, f in enumerate(s.faces) if len(f) == 4 and
                      min(s.vertices[v][1] for v in f) > 2.55 and
                      max(s.vertices[v][0] for v in f)-min(s.vertices[v][0] for v in f) > 14 and
                      max(s.vertices[v][2] for v in f)-min(s.vertices[v][2] for v in f) > .4)
    frame = s.faces.pop(panel_face)
    s.smooth.pop(panel_face)
    low, high = s.vertices[frame[0]], s.vertices[frame[3]]
    zmid = (low[2]+high[2])*.5
    def port_loop(dst, width, height, radius, depth, xoff=0):
        shape = Skin()
        shape.rounded(width, height, radius, 0, n=5)
        def project(x, v):
            z = zmid+v
            y = low[1]+(high[1]-low[1])*(z-low[2])/(high[2]-low[2])
            return (-6.38-x+xoff, y-depth, z)
        return dst.loop([project(x, v) for x, v, _ in shape.vertices])
    aperture = port_loop(s, .595, .239, .095, 0)
    s.crease(aperture)
    outer = [frame[k] for k in (2, 3, 0, 1)]
    for q in range(4):
        next_q = (q+1)%4
        for k in range(q*6, q*6+5):
            s.face((outer[q], aperture[k+1], aperture[k]))
        s.face((outer[q], outer[next_q], aperture[next_q*6], aperture[q*6+5]))
    lip = port_loop(s, .537, .184, .075, .028)
    s.bridge(aperture, lip)
    place('01 | Undercut lower tray', s.datablock('Lower tray'), LOWER, DECK)
    s = Skin()
    mouth = port_loop(s, .537, .184, .075, .028)
    back = port_loop(s, .533, .180, .073, .184)
    s.bridge(mouth, back)
    s.face(back, False)
    place('USB-C | Socket well', s.datablock('Rear socket'), RUBBER, DECK)
    s = Skin()
    blade = [port_loop(s, w, h, r, depth) for w, h, r, depth in
             ((.315, .044, .019, .19), (.315, .044, .019, .086), (.298, .033, .015, .076))]
    s.profile(blade, top=True)
    place('USB-C | Contact blade', s.datablock('Contact blade'), GRAPHITE, DECK)
    s = Skin()
    s.profile([contour(s, *p) for p in [(.30, .30, .36, -.328), (.32, .32, .35, -.318),
               (.32, .32, .35, -.290), (.29, .29, .36, -.281)]])
    place('02 | Split-line gasket', s.datablock('Gasket'), RUBBER, DECK)
    s = Skin()
    s.profile([contour(s, *p) for p in [(.29, .29, .36, -.281), (.20, .20, .37, -.266),
               (.038, .038, .39, -.189), (0, 0, .40, -.153), (0, 0, .40, .115),
               (.012, .012, .398, .142), (.054, .054, .39, .163), (.076, .076, .383, .166),
               (.57, .69, .155, .166), (.60, .72, .145, .159), (.63, .75, .14, .13),
               (.63, .75, .14, .005), (.65, .77, .135, -.004)]])
    place('03 | Milled upper frame', s.datablock('Deck surround'), ALUMINIUM, DECK)
    s = Skin()
    s.face(contour(s, .65, .77, .135, -.004), False)
    place('04 | Recessed switch plate', s.datablock('Switch plate'), GRAPHITE, DECK)
    # A ten-switch run repeats in four rows. Keep its geometry once, then
    # batch just the remaining collars; no separate draw/part per switch.
    def guides(positions, name):
        s = Skin()
        for x, y in positions:
            s.profile([square(s, x, y, half, z) for half, z in
                       ((.224, -.005), (.224, .322), (.108, .322), (.108, -.003))], smooth=False)
        return s.datablock(name)
    centers = {(x, y) for _, _, _, x, y in key_positions()}
    bank = guides([(i, 0) for i in range(10)], 'Ten switch guides')
    for y, x in ((2, -7.625), (1, -6.125), (0, -5.875), (-1, -5.375)):
        centers.difference_update((x+i, y) for i in range(10))
        place('05 | Switch bank '+str(y), bank, RUBBER, DECK @ Matrix.Translation((x, y, 0)))
    # A second, shorter bank repeats in the arrows, right modifiers, number
    # row and (rotated 90 degrees) the separate navigation column.
    short = guides([(0, 0), (1, 0), (2, 0)], 'Three switch guides')
    for x, y, vertical in ((2.375, -2, False), (5.625, -2, False), (2.375, 2, False), (7.625, -1, True)):
        coords = {(x, y+i) if vertical else (x+i, y) for i in range(3)}
        assert coords <= centers, coords
        centers -= coords
        pose = DECK @ Matrix.Translation((x, y, 0))
        if vertical:
            pose @= Matrix.Rotation(pi/2, 4, 'Z')
        place(f'05 | Three guides {x:g} {y:g}', short, RUBBER, pose)
    assert len(centers) == 15
    space_x, space_y = next((x, y) for key, _, _, x, y in key_positions() if key == 'Space')
    centers.update((space_x+offset, space_y) for offset in (-2.625, 2.625))
    place('05 | Modifier guides', guides(sorted(centers), 'Modifier guides'), RUBBER, DECK)
    # Feet overlap the flat base, with their lower faces exactly on the floor.
    s = Skin()
    s.profile([s.rounded(w, d, r, z) for w, d, r, z in [(1.35, .34, .13, 0), (1.44, .42, .16, .027),
                                                          (1.46, .44, .17, .097)]], bottom=True)
    feet = s.datablock('Elastomer skid')
    for x in (-6.72, 6.72):
        for y in (-1.97, 1.97):
            place(f'Skid {x:g} {y:g}', feet, RUBBER, Matrix.Translation((x, y, 0)))


def make_dial():
    pose = DECK @ Matrix.Translation((7.625, 2, 0))
    s = Skin()
    s.profile([s.rounded(w, d, r, z, xoff=-.071, n=6) for w, d, r, z in
               ((1.22, .985, .16, -.008), (1.22, .985, .16, .122), (1.18, .95, .15, .149),
                (1.14, .91, .14, .153))], top=True)
    place('Encoder | Instrument panel', s.datablock('Inset encoder panel'), LOWER, pose)
    s = Skin()
    s.profile([cylinder_ring(s, r, z, 40) for r, z in ((.404, .152), (.412, .17), (.411, .218),
                                                        (.392, .23))], top=True)
    place('Encoder | Socket', s.datablock('Encoder bezel'), GRAPHITE, pose)
    s = Skin()
    def radius(r, depth):
        return lambda i: r-(depth if i%2 else 0)
    loops = [cylinder_ring(s, radius(r, k), z, 64) for r, k, z in ((.338, 0, .222), (.362, .014, .249),
             (.383, .026, .289), (.383, .026, .643), (.368, .016, .668), (.333, 0, .694),
             (.304, 0, .697), (.283, 0, .697), (.263, 0, .684))]
    for i, (a, b) in enumerate(zip(loops, loops[1:])):
        s.bridge(a, b, smooth=i != 2)
    s.face(loops[-1], False)
    place('Encoder | Fluted crown', s.datablock('32-flute encoder'), DIAL, pose)
    s = Skin()
    s.face(s.rounded(.031, .126, .015, .6856, yoff=.137), False)
    place('Encoder | Radial index', s.datablock('Index inlay'), INK, pose)
    for active, positions in [(True, [.139]), (False, [0, -.139])]:
        s = Skin()
        for y in positions:
            s.profile([s.rounded(w, d, .019, z, n=3, xoff=-.518, yoff=y) for w, d, z in
                       ((.112, .046, .152), (.105, .041, .16))], top=True)
        name = 'Active lightpipe' if active else 'Passive lightpipes'
        place('Status | '+name, s.datablock(name), LIGHT if active else INK, pose,
              emission=(.93, .27, .035) if active else None)


def assemble():
    make_case()
    make_dial()
    caps, inks = {}, {}
    for code, label, width, x, y in key_positions():
        if width not in caps:
            caps[width] = cap(width)
        key, rows = caps[width]
        if (label, width) not in inks:
            inks[label, width] = lettering(label, width, rows)
        mat = PORCELAIN if len(label) == 1 and not code.startswith('Arrow') else LIMESTONE
        if code in ('Escape', 'Enter'):
            mat = PERSIMMON
        pose = DECK @ Matrix.Translation((x, y, SKIRT_HEIGHT))
        place('Cap | '+code, key, mat, pose, code)
        place('Ink | '+code, inks[label, width], INK, pose, code)


def pack_mesh(mesh):
    mesh.calc_loop_triangles()
    table, vertices, indices = {}, bytearray(), []
    normals = mesh.corner_normals
    for tri in mesh.loop_triangles:
        for loop in tri.loops:
            p = AXES @ mesh.vertices[mesh.loops[loop].vertex_index].co
            n = AXES @ normals[loop].vector
            assert abs(n.length-1) < .0001, mesh.name
            # Signed zero has two float encodings but the same geometric value.
            record = struct.pack('<6f', *(x if x else 0. for x in (*p, *n)))
            if record not in table:
                table[record] = len(table)
                vertices.extend(record)
            indices.append(table[record])
    b64 = lambda b: base64.b64encode(b).decode('ascii')
    return dict(name=mesh.name, vertices=b64(vertices), indices=b64(struct.pack(f'<{len(indices)}H', *indices)))


def export(path):
    meshes, packed, instances = {}, [], []
    basis = AXES.to_4x4()
    for obj, (rgb, roughness, metal), group, emission in parts:
        if obj.data not in meshes:
            meshes[obj.data] = len(meshes)
            packed.append(pack_mesh(obj.data))
        m = basis @ obj.matrix_world @ basis.transposed()
        instance = dict(name=obj.name, mesh=meshes[obj.data], world=[round(v, 9) for col in m.col for v in col],
                        color=rgb, roughness=roughness, metal=metal)
        if group:
            instance['group'] = group
        if emission:
            instance['emission'] = emission
        instances.append(instance)
    model = dict(meshes=packed, parts=instances, **CAMERA)
    text = json.dumps(model, separators=(',', ':'), ensure_ascii=False)
    path.write_text('// Generated by demo/model.py. Positions and normals: float32 LE; indices: uint16 LE.\n'
                    +'export const model = '+text+' as const;\n')
    tris = sum(len(mesh.loop_triangles) for mesh in meshes)
    assert tris < 18000 and len(instances) < 160 and path.stat().st_size < 1_000_000
    print(f'KEYBOARD: {len(meshes)} meshes | {tris} unique triangles | {len(instances)} parts | {path.stat().st_size} TS bytes')


def review(out):
    """Staging exists only here, after exporting the explicit assembly list."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.seed = 17
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new('Neutral studio')
    if not scene.world.node_tree:
        scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.42, .47, .5, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .37
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.00004))
    bpy.context.object.data.materials.append(finish(((.146, .16, .169), .58, 0)))
    for name, position, size, energy, color in [
        ('Silk left', (-2, 1, 4), 3.2, 290, (1, .93, .84)),
        ('Cool sweep', (2.4, 2.6, 2.9), 2.4, 180, (.82, .90, 1)),
        ('Front card', (0, -3.9, 2.5), 3, 92, (1, .94, .88))]:
        lamp = bpy.data.lights.new(name, 'AREA')
        lamp.energy, lamp.size, lamp.color = energy, size, color
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (-obj.location).to_track_quat('-Z', 'Y').to_euler()
    camera = bpy.data.cameras.new('Product camera')
    camera.sensor_fit = 'VERTICAL'
    obj = bpy.data.objects.new('Product camera', camera)
    scene.collection.objects.link(obj)
    scene.camera = obj
    out.mkdir(parents=True, exist_ok=True)
    for name, eye, aim, fov in [
        ('hero', CAMERA['eye'], CAMERA['aim'], CAMERA['fov']),
        ('rear', [-1.3, 1.31, -3.8], [0, .15, 0], 26.5),
        ('detail', [1.42, 1.37, 1.25], [.91, .27, -.15], 21),
        ('pressed', [1.42, 1.37, 1.25], [.91, .27, -.15], 21)]:
        if name == 'pressed':
            for part, _, group, _ in parts:
                if group == 'Enter':
                    part.matrix_world @= Matrix.Translation((0, 0, -TRAVEL*PITCH))
        obj.location = AXES.transposed() @ Vector(eye)
        direction = AXES.transposed() @ Vector(aim) - obj.location
        obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        camera.lens = camera.sensor_height/(2*tan(radians(fov)/2))
        scene.render.filepath = str(out/(name+'.png'))
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--review', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = []
    assemble()
    bpy.context.view_layer.update()
    export(HERE/'model.ts')
    if args.review:
        review(args.review.resolve())
