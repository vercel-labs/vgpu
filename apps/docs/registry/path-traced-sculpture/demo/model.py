"""Run from repository root in a clean background authoring session."""
from math import sin, cos, tau
from pathlib import Path
import json
import struct
import bpy
from mathutils import Vector

# A continuous asymmetric figure eight. The changing section turns an edge into a broad face.
rings, sides = 320, 80
root = Path('.context/work/gallery')
root.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def curve(t):
    return Vector((.55*sin(2*t) + .17*cos(t), .34*sin(t), .96*cos(t) + .055*sin(3*t)))


vertices, faces, strip = [], [], []
for i in range(rings):
    t = tau*i/rings
    tangent = (curve(t+.0001)-curve(t-.0001)).normalized()
    side = tangent.cross(Vector((0, 1, 0))).normalized()
    front = tangent.cross(side)
    twist = t + .48*sin(2*t+.5)
    wide = side*cos(twist) + front*sin(twist)
    thin = front*cos(twist) - side*sin(twist)
    width = .22 + .065*sin(3*t+.4) - .035*cos(t)
    for j in range(sides):
        u = tau*j/sides
        vertices.append(curve(t) + wide*(width*cos(u)) + thin*((.115+.024*cos(2*t))*sin(u)))
        a, b = i*sides+j, i*sides+(j+1)%sides
        c, d = (a+sides)%(rings*sides), (b+sides)%(rings*sides)
        faces.append((a,b,d,c))
    # Each adjacent pair of bands shares a terminal vertex. Duplicate indices make a degenerate join.
    band = [((i+k)%rings)*sides+j%sides for j in range(sides+1) for k in (1,0)]
    if strip:
        strip.extend([strip[-1],band[0]])
    strip.extend(band)

floor = min(v.z for v in vertices)
for v in vertices:
    v.z -= floor
mesh = bpy.data.meshes.new('Fold')
mesh.from_pydata(vertices, [], faces)
mesh.update()
assert not mesh.validate() and len(mesh.polygons) == rings*sides
obj = bpy.data.objects.new('Fold', mesh)
bpy.context.scene.collection.objects.link(obj)
for face in mesh.polygons:
    face.use_smooth = True
bpy.ops.wm.save_as_mainfile(filepath=str((root/'fold.blend').resolve()), compress=True)

# glTF 2.0, one triangle strip. Write directly from the evaluated mesh to retain band sharing.
xyz = [(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices]
pos = b''.join(struct.pack('<fff', *p) for p in xyz)
idx = struct.pack('<%dH' % len(strip), *strip)
binary = pos+idx
assert len(binary)%4 == 0 and max(strip) < 65535
info = dict(asset={'version':'2.0'},scene=0,scenes=[{'nodes':[0]}],nodes=[{'mesh':0}],
            meshes=[{'primitives':[{'attributes':{'POSITION':0},'indices':1,'mode':5}]}],
            buffers=[{'byteLength':len(binary)}],
            bufferViews=[dict(buffer=0,byteLength=len(pos),target=34962),
                         dict(buffer=0,byteOffset=len(pos),byteLength=len(idx),target=34963)],
            accessors=[dict(bufferView=0,componentType=5126,count=len(xyz),type='VEC3',
                            min=list(map(min,zip(*xyz))),max=list(map(max,zip(*xyz)))),
                       dict(bufferView=1,componentType=5123,count=len(strip),type='SCALAR')])
text = json.dumps(info,separators=(',',':')).encode()
text += b' '*(-len(text)%4)
path = Path('apps/docs/public/models/path-traced-sculpture/fold.glb')
path.parent.mkdir(exist_ok=True, parents=True)
path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(text)+len(binary),len(text),b'JSON') + text +
                 struct.pack('<I4s',len(binary),b'BIN\0')+binary)
print('FOLD',len(xyz),2*len(faces),path.stat().st_size,info['accessors'][0])
