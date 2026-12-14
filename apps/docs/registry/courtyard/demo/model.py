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
# A little citrus café. Model in runtime coordinates: right, up, toward camera.
# Swatches, in shader slot order.
pi, sin, cos = math.pi, math.sin, math.cos
palette = ['dec099','ffe6b7','df5730','9d4922','07888b','672816','50a23c',
           '197339','98cd37','28374a','ff9808','fff2ce','372134','40c9bf',
           'ec3561','ffc457','2a6693','f9925e']
materials = []
for i, colour in enumerate(palette):
    m = bpy.data.materials.new('Surface %02d' % i)
    m.diffuse_color = [pow(x / 255, 2.2) for x in bytes.fromhex(colour)] + [1]
    materials.append(m)

points, normals, faces, ids = [], [], [], []


def vertex(p, n):
    points.append((p[0], -p[2], p[1]))
    normals.append((n[0], -n[2], n[1]))
    return len(points) - 1


def face(m, *indices):
    # Keep the editable shell outward facing even for mirrored parts.
    a, b, c = (Vector(points[i]) for i in indices[:3])
    normal = (b-a).cross(c-a)
    faces.append(indices if normal.dot(Vector(normals[indices[0]])) >= 0 else indices[::-1])
    ids.append(m)


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    for poly, idx in zip(mesh.polygons, ids):
        poly.material_index = idx
        poly.use_smooth = True
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(normals)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    points.clear(); normals.clear(); faces.clear(); ids.clear()


def box(m, x, y, z, w, h, d, bevel=.025, yaw=0):
    # Three vertices at each corner: the broad faces stay flat, the strips
    # between them roll from one face normal to the next.
    dims = (w/2, h/2, d/2)
    r = min(bevel, min(dims)*.92)
    def rotate(a,b,c):
        return Vector((a*cos(yaw)-c*sin(yaw), b, a*sin(yaw)+c*cos(yaw)))
    corners = {}
    for i in range(8):
        signs = [1 if i & (1<<k) else -1 for k in range(3)]
        for j in range(3):
            p = rotate(*(signs[k]*(dims[k]-(0 if j==k else r)) for k in range(3)))
            n = rotate(*(signs[k] if j==k else 0 for k in range(3)))
            corners[i,j] = vertex(p+Vector((x,y,z)),n)
        face(m, *(corners[i,j] for j in range(3)))
    for j in range(3):
        a,b = (j+1)%3,(j+2)%3
        for i in (0,1<<j):
            face(m, *(corners[i^k,j] for k in (0,1<<a,7^(1<<j),1<<b)))
        for i in range(8):
            if not i & (1<<j):
                k = i^(1<<j)
                face(m,corners[i,a],corners[k,a],corners[k,b],corners[i,b])


def bridge(m, a, b):
    for i in range(len(a)):
        face(m,a[i-1],a[i],b[i],b[i-1])


def tube(m, path, r, sides=8):
    path = list(map(Vector,path))
    for j,p in enumerate(path):
        axis = (path[min(j+1,len(path)-1)]-path[max(j-1,0)]).normalized()
        u = axis.orthogonal().normalized() if not j else v.cross(axis).normalized()
        v = axis.cross(u)
        radius = r[j] if isinstance(r,list) else r
        ring = []
        for i in range(sides):
            t = 2*pi*i/sides
            n = u*cos(t)+v*sin(t)
            ring.append(vertex(p+n*radius,n))
        if j:
            bridge(m,last,ring)
        if j in (0,len(path)-1):
            face(m,*(vertex(Vector((points[k][0],points[k][2],-points[k][1])),axis if j else -axis) for k in ring))
        last = ring


def turn(m,x,y,z,profile,sides=24):
    # Profile runs from foot to lip, then back down the inside.
    for j,(h,r) in enumerate(profile):
        lo,hi = profile[max(0,j-1)],profile[min(len(profile)-1,j+1)]
        ring = []
        for i in range(sides):
            a = 2*pi*i/sides
            n = Vector((sin(a)*(hi[0]-lo[0]),lo[1]-hi[1],cos(a)*(hi[0]-lo[0]))).normalized()
            ring.append(vertex((x+r*sin(a),y+h,z+r*cos(a)),n))
        if j:
            bridge(m[j-1] if isinstance(m,list) else m,last,ring)
        last = ring


def ball(m,x,y,z,w,h=None,d=None,sides=10,rows=6):
    scale = Vector((w,h or w,d or w))
    for j in range(1,rows):
        ring = []
        for i in range(sides):
            a,b = 2*pi*i/sides,pi*j/rows
            n = Vector((sin(a)*sin(b),cos(b),cos(a)*sin(b)))
            ring.append(vertex(Vector((x,y,z))+n*scale,Vector(tuple(a/b for a,b in zip(n,scale))).normalized()))
        if j>1:
            bridge(m,last,ring)
        if j in (1,rows-1):
            sign = 1 if j==1 else -1
            pole = vertex((x,y+sign*scale.y,z),(0,sign,0))
            for i in range(sides):
                face(m,pole,ring[i-1],ring[i])
        last = ring


def arc(x,y,z,r,steps=20):
    return [(x+r*cos(pi*i/steps),y+r*sin(pi*i/steps),z) for i in range(steps+1)]


box(0,0,-.1,0,16,.2,16)
box(17,0,2,-5.1,12,4,.35)
box(1,-5.35,2,0,.4,4,11)
box(1,5.45,1.9,-1,.4,3.8,9)
box(1,0,3.69,-4,10.9,.26,2.65)
box(11,-1.22,3.87,-3.96,8.56,.15,2.85,.06)
box(2,-1.22,4,-3.98,8.66,.14,2.9,.06)
for i in range(33):
    ball(2,-5.46+i*.26,4.02,-2.54,.139,.115,.19,8,4)
finish('Limestone and barrel tiles')

# The spring line, archivolts and columns share the same bay centres.
for x in (-4.85,-2.25,.35,2.95):
    turn(11,x,0,-2.96,[(0,.325),(.21,.325),(.26,.31),(.32,.23),(.42,.20),
                       (1.91,.18),(1.96,.23),(2.05,.25),(2.12,.31)],20)
    box(11,x,2.13,-2.96,.68,.14,.69,.05)
    box(1,x,2.94,-2.96,.5,1.48,.56,.0001)
    turn(4,x,0,-2.96,[(.28,.30),(.33,.296),(.36,.257)],20)
for x in (-3.55,-.95,1.65):
    front = arc(x,2.2,-2.68,1.05,24)
    back = arc(x,2.2,-3.24,1.05,24)
    for i in range(24):
        for path,s in ((front,1),(back,-1)):
            a,b = path[i:i+2]
            face(1,*(vertex(p,(0,0,s)) for p in (a,b,(b[0],3.6,b[2]),(a[0],3.6,a[2]))))
        face(1,*(vertex(p,(x-p[0],2.2-p[1],0)) for p in (front[i],front[i+1],back[i+1],back[i])))
    tube(11,arc(x,2.2,-2.67,1.12,24),.088)
    box(11,x,3.31,-2.61,.22,.31,.19,.045)
    # Fanlights over paired louvred panels.
    ball(12,x,1.83,-4.89,.84,.84,.069,24,12)
    tube(3,arc(x,1.83,-4.79,.85),.088)
    for j in range(1,6):
        a = pi*j/6
        tube(15,[(x,1.83,-4.77),(x+.84*cos(a),1.83+.84*sin(a),-4.77)],.025,6)
    box(3,x,.94,-4.84,1.84,1.88,.19,.06)
    for s in (-1,1):
        u = x+s*.395
        box(4,u,.88,-4.72,.775,1.76,.14,.04)
        box(16,u,.248,-4.633,.584,.29,.053,.024)
        for j in range(9):
            box(4,u,.52+.13*j,-4.62,.59,.123,.094,.036)
        ball(15,x+s*.11,.86,-4.55,.065)
finish('Arcade and shuttered doors')

# Pergola and side windows.
for z in (-2.1,1.8,3.6):
    box(3,-3.38,1.66,z,.21,3.32,.21,.04)
    box(11,-3.38,.22,z,.39,.44,.39,.05)
    box(3,-4.25,3.22,z,2.27,.22,.23,.045)
    tube(3,[(-3.38,2.62,z),(-3.97,3.23,z)],.094)
    box(4,-5.14,1.64,z, .17,1.68,1.6)
    for j in range(10):
        box(4,-5.02,1.06+.131*j,z,.11,.116,1.44)
    box(11,-5,.78,z,.44,.15,1.94,.05)
box(3,-3.38,3.38,.36,.24,.24,7.4,.045)
for i in range(17):
    box(3,-4.07,3.56,-2.55+i*.41,2.49,.19,.18,.05)
finish('Cedar pergola')

for i in range(15):
    h,z = (i+1)*.26,2.29-i*.35
    # Flush side, separate riser and overhanging bullnose. Do not bevel
    # vertical joints between courses: they would admit light from behind.
    for u,sign in ((3.1,-1),(5.28,1)):
        face(1,*(vertex((u,b,c),(sign,0,0)) for b,c in
                 [(0,z-.175),(0,z+.175),(h-.07,z+.175),(h-.07,z-.175)]))
    face(1,*(vertex((a,b,z+.175),(0,0,1)) for a,b in
             [(3.1,h-.26),(5.28,h-.26),(5.28,h-.07),(3.1,h-.07)]))
    box(11,4.18,h-.046,z+.025,2.26,.092,.395,.032)
    if i%2==0:
        tube(9,[(3.17,h,z),(3.17,h+.85,z)],.044)
        ball(15,3.17,h+.858,z,.079)
        turn(9,3.17,h,z,[(0,.083),(.08,.08),(.13,.043)],10)
    else:
        tube(9,[(3.17,h,z),(3.17,h+.82,z)],.025)
        tube(9,[(3.17,h+.23,z),(3.17,h+.45,z+.15),(3.17,h+.67,z),(3.17,h+.45,z-.15),(3.17,h+.23,z)],.022,6)
tube(9,[(3.17,1.09,2.33),(3.17,4.775,-2.63)],.061,12)
box(11,4.18,3.836,-3.86,2.23,.128,2.172)
box(1,4.19,1.87,-3.8,2.18,3.74,2.08)
box(1,4.25,4.15,-4.88,2.5,.72,.32,.055)
box(11,4.25,4.55,-4.88,2.58,.13,.41,.05)
tube(9,[(3.17,4.775,-2.63),(3.17,4.74,-4.87)],.06)
for i in range(1,6):
    tube(9,[(3.17,3.89,-2.61-i*.43),(3.17,4.74,-2.61-i*.43)],.042)
finish('Stair with diamond ironwork')


def planter(x,z,k):
    def band(m,*profile):
        turn(m,x,0,z,[(h*k,r*k) for h,r in profile],28)
    # Paint adjacent rings of the same shell: no nearly coplanar overlays.
    band([2,2,16,2,2,2,2,2,11,2,2,2,2],
         (0,.345),(.045,.36),(.09,.356),(.138,.366),(.20,.405),(.32,.475),
         (.45,.52),(.54,.54),(.576,.536),(.677,.51),(.75,.442),(.82,.446),
         (.837,.402),(.72,.39))
    band(4,(.735,.47),(.76,.503),(.838,.508),(.876,.479),(.876,.403),(.81,.391))
    if k>.6:
        for i in range(22):
            a = i*pi/11
            ball(4,x+.524*k*sin(a),.623*k,z+.524*k*cos(a),.03*k,.033*k,.03*k,6,4)
    ball(12,x,.77*k,z,.41*k,.046*k,.41*k,20,4)


def sprig(x,y,z,k):
    # Paired bent almond leaves. Their raised spines pick up the sky.
    for j in range(9):
        a = j*2.4
        u = Vector((cos(a),0,sin(a)))
        v = Vector((-sin(a),0,cos(a)))
        p = Vector((x,y,z))
        rise = Vector((0,1,0))
        axis = (u*(.95-j*.096)+rise*(.43+j*.085)).normalized()
        n = axis.cross(v).normalized()
        if n.y<0:
            n.negate()
        tip = vertex(p+k*axis,n)
        root = vertex(p,n)
        mid = p+k*(axis*.55+rise*.12)
        spine = vertex(mid,n)
        for sign in (-1,1):
            edge = vertex(mid+k*(sign*v*.21-rise*.075),(n+sign*v*.66).normalized())
            face(6+j%3,root,spine,edge)
            face(6+j%3,spine,tip,edge)


# A bending trunk and scalloped clusters, not intersecting foliage cards.
x,z = -1.95,.05
planter(x,z,1.16)
tube(5,[(x,.85,z),(x-.11,1.31,z),(x-.04,1.63,z),(x+.18,2.1,z),(x+.12,2.82,z)],
     [.17,.147,.134,.094,.04],12)
for j in range(7):
    a = j*2*pi/7
    sprig(x+.31*sin(a),.9,z+.31*cos(a),.24)
for j,(dx,h,dz,r) in enumerate([(-.63,2.24,.06,.52),(.59,2.45,-.18,.67),
                                (.08,2.48,.43,.52),(-.33,2.88,-.21,.73),(.29,3.13,.06,.56)]):
    u,v = x+dx,z+dz
    tube(5,[(x-.06,1.54+j*.09,z),(x+dx*.72,h-.49,v),(u,h,v)],[.088,.071,.04])
    ball(7,u,h,v,r*.95,r*.74,r*.9,14,8)
    for i in range(11):
        a = i*2.4+j
        b = math.acos(1-(i+.5)*.18)
        q = u+r*.68*cos(a)*sin(b)
        t = h+r*.54*cos(b)
        s = v+r*.66*sin(a)*sin(b)
        size = r*rng.uniform(.36,.55)
        ball(7 if i>=7 else 6,q,t,s,size,size*.9,size,10,6)
        if i<6:
            sprig(q,t+size*.64,s,r*.425)
        if i>=4 and i%2==0:
            fx,fz = q+size*cos(a),s+size*sin(a)
            ball(10,fx,t-.12,fz,.122,.135,.122)
            ball(7,fx+.049,t+.013,fz,.081,.025,.054,7,4)
finish('Sweet orange')

# Café set. Splayed legs, curved bentwood backs and a turned pedestal.
x,z = .35,1.05
turn(9,x,0,z,[(0,.37),(.045,.37),(.085,.34),(.108,.23),(.14,.17),(.23,.092),
              (.52,.072),(.62,.105),(.73,.27),(.78,.29)])
turn(15,x,0,z,[(.18,.13),(.205,.123),(.23,.102)])
turn(3,x,0,z,[(.733,.02),(.733,.66),(.759,.709),(.83,.716),(.857,.68)],40)
turn(13,x,0,z,[(.812,.718),(.84,.718),(.865,.7),(.88,.672),(.88,.616)],40)
tube(11,[(x,.848,z),(x,.876,z)],.638,48)
# Petal inlay and a thin brass line around the ivory tabletop.
turn(15,x,0,z,[(.873,.55),(.879,.55),(.879,.535),(.873,.535)],48)
for i in range(24):
    a = pi*i/12
    box(16 if i%2 else 13,x+.583*cos(a),.874,z+.583*sin(a),.052,.011,.078,.005,a+.42)
for a in (-.26,3.53):
    def chair(u,h,v):
        return (x+(1.09+v)*cos(a)-u*sin(a),h,z+(1.09+v)*sin(a)+u*cos(a))
    for sign in (-1,1):
        for t in (-1,1):
            tube(9,[chair(sign*.241,0,t*.235),chair(sign*.241,.042,t*.235),chair(sign*.175,.49,t*.16)],[.043,.044,.056])
        tube(3,[chair(sign*.226,.43,.15),chair(sign*.27,.72,.24),chair(sign*.28,.91,.28)],.049)
    tube(3,[chair(0,.434,0),chair(0,.505,0)],.344,24)
    ball(4,*chair(0,.526,0),.335,.083,.335,24,8)
    tube(3,[chair(.282*cos(i*pi/16),.90+.27*sin(i*pi/16),.28+.06*sin(i*pi/16))
            for i in range(17)],.054)
    for i in range(-2,3):
        tube(3,[chair(i*.063,.49,.19),chair(i*.088,1.155-.019*i*i,.33)],.028)
    for s in (-1,1):
        ball(15,*chair(s*.283,.9,.28),.059)
finish('Bentwood')

# Glazed jug with a loop handle; two little demitasses.
y = .876
turn(4,x,y,z,[(0,.115),(.048,.147),(.135,.169),(.23,.147),(.3,.084),(.35,.079),
             (.39,.119),(.404,.119),(.404,.089),(.37,.066),(.29,.056)])
turn(11,x,y,z,[(.112,.165),(.136,.172),(.18,.164),(.19,.157)])
turn(15,x,y,z,[(.373,.105),(.39,.123),(.398,.12)])
tube(4,[(x+.11+.116*sin(i*pi/10),y+.221+.103*cos(i*pi/10),z) for i in range(11)],.027)
for s in (-1,1):
    u,v = x+s*.348,z+.17*s
    ball(13,u,y+.018,v,.148,.027,.148,20,4)
    turn(11,u,y,v,[(.031,.048),(.06,.078),(.11,.091),(.16,.099),(.16,.087),(.13,.08)],16)
    ball(12,u,y+.136,v,.085,.008,.085,16,4)
    tube(11,[(u+s*(.083+.051*sin(i*pi/8)),y+.105+.039*cos(i*pi/8),v) for i in range(9)],.012,6)
finish('Coffee for two')


def blossoms(x,y,z,k):
    sprig(x,y,z,k*1.35)
    for i in range(6):
        a = i*2.4
        ball(14,x+k*.59*cos(a),y+k*(.62+.25*sin(3*a)),z+k*.57*sin(a),
             k*.36,k*.315,k*.37,7,4)


# The same bell-shaped pottery at three scales.
for x,z,k in [(2.67,.48,.78),(2.54,1.13,.41),(-3.94,-1.17,.65),
              (-3.74,-.6,.39),(-1.84,-3.31,.49),(2.84,2.32,.38)]:
    planter(x,z,k)
    blossoms(x,k*.76,z,k*.47)
    for i in range(4):
        sprig(x+.26*k*sin(i*1.57),k*.81,z+.26*k*cos(i*1.57),k*.39)
finish('Geraniums')

# A flowering climber drapes over the right bay, breaking the roof rhythm.
for i in range(18):
    t = i/17
    x = 2.91-1.73*t
    y = 3.88-.85*(1-t)**6+.16*sin(9*t)
    r = .31-.15*t
    ball(7,x,y,-2.57,r,r*.85,r*.74,8,5)
    blossoms(x,y-.08,-2.39,r)
    if i in (1,3,4,10,15):
        for j in range(1,5 if i==1 else 3):
            blossoms(x,y-.12-j*r*.6,-2.46,r*(1-j*.13))
finish('Bougainvillea')

for x in (-3.55,-.95,1.65):
    tube(9,[(x,3.56,-3.63),(x,2.92,-3.63)],.02,6)
    turn(9,x,0,-3.63,[(2.85,.19),(2.9,.19),(3,.046)],8)
    turn(15,x,0,-3.63,[(2.61,.084),(2.86,.145)],8)
    turn(9,x,0,-3.63,[(2.52,.02),(2.59,.11),(2.63,.11)],8)
    for i in range(4):
        a = i*pi/2
        tube(9,[(x+.098*sin(a),2.61,-3.63+.098*cos(a)),
                (x+.149*sin(a),2.86,-3.63+.149*cos(a))],.016,5)
finish('Pendant lights')
# One indexed batch. Split hard edges while keeping smooth profiles shared.
vertices = {}
indices = []
for obj in bpy.context.scene.objects:
    mesh = obj.data
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        for loop in tri.loops:
            x,y,z = mesh.vertices[mesh.loops[loop].vertex_index].co
            a,b,c = mesh.corner_normals[loop].vector
            key = (x,z,-y,tri.material_index,round(127*a),round(127*c),round(-127*b))
            indices.append(vertices.setdefault(key,len(vertices)))
    print(obj.name,len(vertices))
assert len(vertices)<65536 and all(math.isfinite(x) for v in vertices for x in v)
stream=b''.join(struct.pack('<4f3bx',*v) for v in vertices)
binary=stream+struct.pack('<%dH'%len(indices),*indices)
asset={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],
       'meshes':[{'primitives':[{'attributes':{'POSITION':0,'_SURFACE':1,'_NORMAL':3},'indices':2}]}],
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
