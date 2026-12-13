"""Run in a fresh background authoring session, passing an output directory after --."""
import base64
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(587)
pi, sin, cos = math.pi, math.sin, math.cos
palette = ['c8a788', 'ecd4aa', 'bd6945', '86502e', '274749', '694126', '708345',
           '435e34', 'a4aa61', '2c3130', 'ffb428', 'eee1c4', '443029', '638e92']
materials = []
for i, colour in enumerate(palette):
    m = bpy.data.materials.new('Surface %02d' % i)
    m.diffuse_color = [pow(x / 255, 2.2) for x in bytes.fromhex(colour)] + [1]
    materials.append(m)

# Construction coordinates: right, height, towards the camera. Convert once for editing.
points, faces, ids = [], [], []

def face(m, *corners):
    i = len(points)
    points.extend((x, -z, y) for x, y, z in corners)
    faces.append(tuple(range(i, i + len(corners))))
    ids.append(m)

def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    for poly, idx in zip(mesh.polygons, ids):
        poly.material_index = idx
    mesh.update()
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    points.clear(); faces.clear(); ids.clear()

def box(m, x, y, z, w, h, d, yaw=0):
    p = [(x + a*w*cos(yaw)/2 - b*d*sin(yaw)/2, y+c*h/2, z+a*w*sin(yaw)/2+b*d*cos(yaw)/2)
         for c in (-1, 1) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]
    face(m,*p[:4]); face(m,*reversed(p[4:]))
    for a in range(4):
        b = (a+1)%4
        face(m,p[a],p[a+4],p[b+4],p[b])

def rod(m, a, b, r, end=None, n=8):
    direction = (Vector(b)-Vector(a)).normalized()
    u = direction.orthogonal().normalized()
    v = direction.cross(u)
    ring = [u*cos(2*pi*i/n)+v*sin(2*pi*i/n) for i in range(n)]
    lo = [Vector(a)+r*t for t in ring]
    hi = [Vector(b)+(r if end is None else end)*t for t in ring]
    for i in range(n):
        face(m,lo[i-1],lo[i],hi[i],hi[i-1])
    face(m,*reversed(lo)); face(m,*hi)

def lathe(m,x,z,profile,n=32):
    for (y,r),(h,s) in zip(profile,profile[1:]):
        def pt(i,height,radius):
            a=2*pi*i/n
            return (x+radius*sin(a),height,z+radius*cos(a))
        for i in range(n):
            face(m,pt(i,y,r),pt(i+1,y,r),pt(i+1,h,s),pt(i,h,s))

box(0,0,-0.09,0,14,0.18,14)
box(1,0,2.6,-5.3,13,5.2,0.42)
box(1,-5.45,2.1,0,0.4,4.2,11)
box(1,5.45,1.74,-1.8,0.4,3.48,7)
# Meet the arcade flush at y=3.84, z=-2.91; a 1 cm lip aliases at dusk.
box(1,0,3.945,-4.11,11,0.21,2.4)
box(11,0,4.12,-3.98,11.1,0.14,2.6)
box(2,0,4.21,-3.97,11.16,0.08,2.68)
finish('Limewash and limestone')
for x in (-4.2,-1.4,1.4,4.2):
    for y,h,w,m in [(1.16,2.32,0.48,1),(0.14,0.28,0.65,11),(0.32,0.08,0.56,11),
                     (2.23,0.13,0.6,11),(2.34,0.1,0.72,11)]:
        box(m,x,y,-3.15,w,h,w)
for x in (-2.8,0,2.8):
    def profile(i,z,r=1.16):
        a=pi*i/32
        return (x+r*cos(a),2.39+r*sin(a),z)
    for i in range(32):
        a,b=profile(i,-2.91),profile(i+1,-2.91)
        c,d=profile(i,-3.39),profile(i+1,-3.39)
        face(1,b,a,(a[0],3.84,a[2]),(b[0],3.84,b[2]))
        face(1,c,d,(d[0],3.84,d[2]),(c[0],3.84,c[2]))
        face(1,a,b,d,c)
        face(11,profile(i+1,-2.899),profile(i,-2.899),profile(i,-2.899,1.26),profile(i+1,-2.899,1.26))
    for side in (-1,1):
        box(1,x+side*1.28,3.115,-3.15,0.24,1.45,0.48)
    box(3,x,1.19,-5.05,1.69,2.38,0.12)
    for s in (-1,1):
        box(4,x+s*0.38,1.13,-4.97,0.74,2.26,0.09)
        for j in range(22):
            box(4,x+s*0.38,0.4+j*0.078,-4.903,0.61,0.044,0.062)
        rod(10,(x+s*0.084,1.05,-4.91),(x+s*0.084,1.05,-4.84),0.033)
finish('Arcade and shutters')
for i in range(12):
    h=(i+1)*0.18
    z=2.4-0.34*i
    box(1,3.89,h/2,z,1.76,h,0.34)
    box(11,3.89,h-0.024,z+0.016,1.79,0.05,0.37)
box(1,3.89,1.08,-2.09,1.76,2.16,1.16)
box(1,4.99,1.39,-0.06,0.51,2.78,5.5)
box(1,3.89,1.25,-2.77,1.76,2.5,0.2)
for z in (2.49,1.47,0.45,-0.57,-1.25,-2.56):
    y=min(2.16,0.18+round((2.49-z)/0.34)*0.18)
    rod(9,(3.07,y,z),(3.07,y+0.86,z),0.022)
rod(9,(3.07,1.04,2.49),(3.07,3.02,-1.25),0.032)
rod(9,(3.07,3.02,-1.25),(3.07,3.02,-2.56),0.032)
finish('Stair and landing')
for z in (-2.2,2.85):
    box(3,-3.72,3.48,z,3.14,0.18,0.16)
    box(3,-2.55,1.695,z,0.135,3.39,0.135)
    box(11,-2.55,0.18,z,0.29,0.36,0.29)
for i in range(10):
    box(3,-5.16+0.31*i,3.66,0.31,0.105,0.19,5.86)
for z in (-1.45,0,1.45):
    box(3,-5.19,1.83,z,0.13,1.9,1.12)
    box(4,-5.11,1.83,z,0.07,1.76,0.98)
    box(11,-5.07,0.88,z,0.36,0.12,1.25)
    for j in range(13):
        box(4,-5.035,1.12+j*0.114,z,0.09,0.065,0.85)
finish('Pergola')

def pot(x,z,s,base=0):
    start=len(points)
    lathe(2,x,z,[(y*s,r*s) for y,r in [(0,0.23),(0.05,0.25),(0.12,0.24),(0.58,0.39),(0.6,0.42),(0.69,0.42),(0.7,0.36),(0.62,0.35)]])
    rod(12,(x,0.59*s,z),(x,0.64*s,z),0.36*s,n=28)
    for y,r in [(0.55,0.385),(0.51,0.37)]:
        lathe(11,x,z,[(y*s,r*s),((y+0.012)*s,(r+0.004)*s)])

    for i in range(start,len(points)):
        a,b,c=points[i]
        points[i]=(a,b,c+base)

def leaf(p,s):
    a=rng.uniform(0,2*pi)
    v=Vector((cos(a),rng.uniform(-0.6,0.9),sin(a)))*s
    w=Vector((-sin(a),rng.uniform(-0.23,0.23),cos(a)))*s*0.27
    face(rng.choice([6,7,7,8]),p,p+v*0.43+w,p+v,p+v*0.43-w)

x,z=-2.28,-0.12
pot(x,z,1.45)
root=Vector((x,0.88,z))
fork=root+Vector((0.16,0.72,0.09))
rod(5,root,fork,0.105,0.078,12)
for i in range(10):
    a=i*2.4
    branch=fork+Vector((0.6*cos(a),rng.uniform(0.34,1.08),0.6*sin(a)))
    rod(5,fork,branch,0.038,0.016)
    for j in range(5):
        tip=branch+Vector((rng.uniform(-0.46,0.46),rng.uniform(0.12,0.55),rng.uniform(-0.46,0.46)))
        rod(5,branch,tip,0.026,0.009,5)
        for k in range(4):
            end=tip+Vector((rng.uniform(-0.29,0.29),rng.uniform(-0.14,0.25),rng.uniform(-0.29,0.29)))
            rod(5,tip,end,0.008,0.003,3)
            for t in range(12):
                leaf(tip.lerp(end,t/11),rng.uniform(0.115,0.23))
finish('Potted olive')
x,z=0.51,0.63
rod(9,(x,0,z),(x,0.056,z),0.32,0.23,28)
rod(9,(x,0.05,z),(x,0.735,z),0.064,0.038,12)
rod(3,(x,0.715,z),(x,0.785,z),0.63,n=48)
rod(11,(x,0.785,z),(x,0.81,z),0.627,n=48)
pot(x,z,0.27,0.81)
for i in range(22):leaf(Vector((x,0.979,z)),0.145)
for a in (0.26,3.43):
    def chair(u,h,v):return (x+(0.94+v)*cos(a)-u*sin(a),h,z+(0.94+v)*sin(a)+u*cos(a))
    for u in (-0.221,0.221):
        for v in (-0.2,0.2):
            rod(9,chair(u,0,v*1.22),chair(u,0.45,v),0.018)
        rod(9,chair(u,0.43,0.2),chair(u,0.98,0.29),0.019)
    for i in range(6):
        box(3,*chair(0,0.46,-0.2+0.08*i),0.071,0.04,0.5,a)
    for i in range(3):
        box(3,*chair(0,0.74+i*0.093,0.25+i*0.016),0.035,0.079,0.51,a)
finish('Cafe furniture')

# Emit a single interleaved glTF buffer with the material slot in an application attribute.
# Bend the leaf shading across the blade, leaving the silhouette unchanged.
# The remaining surfaces keep hard normals from screen derivatives.
vertices={}; indices=[]
for obj in bpy.context.scene.objects:
    mesh=obj.data
    mesh.calc_loop_triangles()
    leaf_normals = {}
    for polygon in mesh.polygons:
        if polygon.material_index not in (6, 7, 8):
            continue
        n = polygon.normal.copy()
        if n.z < 0:
            n.negate()
        for index in polygon.vertices:
            radial = (mesh.vertices[index].co - polygon.center).normalized()
            curved = (n + radial * 0.48).normalized()
            leaf_normals[index] = tuple(round(127 * v) for v in (curved.x, curved.z, -curved.y))
    for tri in mesh.loop_triangles:
        for index in tri.vertices:
            x,y,z=mesh.vertices[index].co
            key=(x,z,-y,tri.material_index,*leaf_normals.get(index,(0,0,0)))
            indices.append(vertices.setdefault(key,len(vertices)))
assert len(vertices)<65536 and all(math.isfinite(x) for v in vertices for x in v)
stream=b''.join(struct.pack('<4f3bx',*v) for v in vertices)
binary=stream+struct.pack('<%dH'%len(indices),*indices)
asset={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],
       'meshes':[{'primitives':[{'attributes':{'POSITION':0,'_SURFACE':1,'_BLADE':3},'indices':2}]}],
       'buffers':[{'byteLength':len(binary),'uri':'data:application/octet-stream;base64,'+base64.b64encode(binary).decode()}],
       'bufferViews':[{'buffer':0,'byteLength':len(stream),'byteStride':20,'target':34962},
                      {'buffer':0,'byteOffset':len(stream),'byteLength':len(binary)-len(stream),'target':34963}],
       'accessors':[{'bufferView':0,'componentType':5126,'type':'VEC3','count':len(vertices),
                     'min':[min(col) for col in zip(*vertices)][:3],'max':[max(col) for col in zip(*vertices)][:3]},
                    {'bufferView':0,'byteOffset':12,'componentType':5126,'type':'SCALAR','count':len(vertices)},
                    {'bufferView':1,'componentType':5123,'type':'SCALAR','count':len(indices)},
                    {'bufferView':0,'byteOffset':16,'componentType':5120,'normalized':True,'type':'VEC4','count':len(vertices)}],
       'extras':{'palette':palette}}
(out/'patio.gltf.json').write_text(json.dumps(asset,separators=(',',':'))+'\n')
print('Geometry:',len(vertices),len(indices)//3,len(binary))
bpy.ops.wm.save_as_mainfile(filepath=str(out/'patio.blend'))
