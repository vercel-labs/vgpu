"""Citrus court. Run in a fresh background session with -- <output directory>.

All dimensions in metres, Y up. The editable scene uses linked turned profiles,
rounded solids and swept arches. The runtime flattens their transforms once.
"""
import base64
import json
import math
import random
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(1221)
pi, sin, cos = math.pi, math.sin, math.cos
STONE, CREAM, CLAY, WOOD, BLUE, BARK, PINE, LEAF, LIME, IRON, GOLD, IVORY, SOIL, SEA, CITRUS, ROSE, CORAL, OCHRE, RED, DARK, WHITE, LILAC = range(22)
palette = ['e3b486','ffedc6','df5d36','bd622c','087c86','874021','14634b','399347','82b936','28324a','ffba44','fff3d7','633322','46bfc0','ff970c','ef4282','fc8560','ffbd53','c94731','163953','fff9ea','a8a0cc']
materials = []
for color in palette:
    m = bpy.data.materials.new(color)
    m.diffuse_color = [pow(x / 255, 2.2) for x in bytes.fromhex(color)] + [1]
    materials.append(m)

meshes, nodes, views, accessors, library = [], [], [], [], {}
binary = bytearray()
convert = Matrix.Rotation(pi/2, 4, 'X')
parent = Matrix.Identity(4)
section = 'Arcade'


def translate(p):
    return Matrix.Translation(Vector(p))


def rot(a, axis='Y'):
    return Matrix.Rotation(a, 4, axis)


def accessor(values, fmt, typ, bounds=False):
    while len(binary) % 4:
        binary.append(0)
    start = len(binary)
    for v in values:
        binary.extend(struct.pack('<'+fmt, *v))
    views.append(dict(buffer=0, byteOffset=start, byteLength=len(binary)-start))
    a = dict(bufferView=len(views)-1, componentType=5123 if fmt=='3H' else 5126,
             count=len(values)*(3 if fmt=='3H' else 1), type=typ)
    if bounds:
        a.update(min=list(map(min,zip(*values))), max=list(map(max,zip(*values))))
    accessors.append(a)
    return len(accessors)-1


def shape(key, points, faces, smooth=True, bevel=0):
    mesh = bpy.data.meshes.new(str(key)[:50])
    mesh.from_pydata(points, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.materials.append(materials[0])
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    # A rounded box has planar faces up to the start of the fillet.
    if bevel:
        normals = []
        for v in mesh.vertices:
            q = Vector([x - min(0.5-bevel, max(-0.5+bevel, x)) for x in v.co])
            normals.append(q.normalized())
        mesh.normals_split_custom_set_from_vertices(normals)
    mesh.calc_loop_triangles()
    vertices, tris = {}, []
    for t in mesh.loop_triangles:
        corners = []
        for i in t.loops:
            pos = mesh.vertices[mesh.loops[i].vertex_index].co
            normal = mesh.corner_normals[i].vector
            corners.append(vertices.setdefault((*pos,*normal),len(vertices)))
        tris.append(corners)
    pos = accessor([k[:3] for k in vertices], '3f', 'VEC3', True)
    normal = accessor([k[3:] for k in vertices], '3f', 'VEC3')
    indices = accessor(tris, '3H', 'SCALAR')
    meshes.append(dict(primitives=[dict(attributes=dict(POSITION=pos,NORMAL=normal),indices=indices)]))
    library[key] = (mesh,len(meshes)-1)


def place(key, mat, p, scale, orientation=None):
    mesh, slot = library[key]
    transform = parent @ translate(p) @ (orientation or Matrix.Identity(4)) @ Matrix.Diagonal((*scale,1))
    obj = bpy.data.objects.new(section,mesh)
    bpy.context.collection.objects.link(obj)
    obj.matrix_world = convert @ transform
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = materials[mat]
    nodes.append(dict(mesh=slot,matrix=[round(x,7) for col in transform.col for x in col],extras=dict(surface=mat)))


def box(m,p,size,r=0.065,turn=None):
    key=('cushion',r)
    if key not in library:
        pts=[(x,y,z) for x in (-0.5,0.5) for y in (-0.5,0.5) for z in (-0.5,0.5)]
        shape(key,pts,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],bool(r),r)
    place(key,m,p,size,turn)


def lathe(m,p,profile,n=20,scale=(1,1,1),turn=None):
    key=('wheel',tuple(profile),n)
    if key not in library:
        pts=[]; faces=[]
        for j,(r,y) in enumerate(profile):
            pts.extend((r*sin(2*pi*i/n),y,r*cos(2*pi*i/n)) for i in range(n))
            if j:
                for i in range(n):
                    a,b=(j-1)*n+i,(j-1)*n+(i+1)%n
                    faces.append((a,b,b+n,a+n))
        faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
        shape(key,pts,faces)
    place(key,m,p,scale,turn)


def ball(m,p,scale,turn=None,n=12):
    if isinstance(scale,(float,int)):
        scale=(scale,)*3
    profile=[(max(0.001,cos(a)),sin(a)) for a in [pi*(i/(n//2)-0.5) for i in range(n//2+1)]]
    lathe(m,p,profile,n,scale,turn)


def rod(m,a,b,r,tip=1,n=12):
    direction=Vector(b)-Vector(a)
    turn=Vector((0,1,0)).rotation_difference(direction.normalized()).to_matrix().to_4x4()
    lathe(m,a,[(0.85,0),(1,0.025),(tip,0.975),(0.85*tip,1)],n,(r,direction.length,r),turn)


def disk(m,p,r,h):
    lathe(m,p,[(0.88,0),(0.98,0.09),(1,0.26),(1,0.74),(0.98,0.91),(0.88,1)],32,(r,h,r))


def arch(m,x,y,z,r,d,solid=False):
    # Sweep a semicircle in the XY plane, with a flat rear and a round reveal.
    key=('arc',solid)
    if key not in library:
        pts=[];faces=[]
        for i in range(33):
            a=i*pi/32
            for radius,depth in [(1,-0.5),(1,0.5),(1.2,0.5),(1.2,-0.5)]:
                if solid and radius>1:
                    pts.append((cos(a),1.3,depth))
                else:
                    pts.append((radius*cos(a),radius*sin(a),depth))
            if i:
                for k in range(4):
                    u,v=(i-1)*4+k,(i-1)*4+(k+1)%4
                    faces.append((u,v,v+4,u+4))
        faces += [(0,1,2,3),(128,129,130,131)]
        shape(key,pts,faces,False)
    place(key,m,(x,y,z),(r,r,d))

# Open loggia, cream piers, offset bell-shaped arch mouldings and baked clay caps.
box(STONE,(0,-0.125,0),(20,0.25,18),0)
for x in (-4.65,-2.13,0.39):
    box(CREAM,(x,1.04,-2.82),(0.52,2.08,0.59),0.035)
    for y,h,w in [(0.15,0.3,0.77),(0.34,0.11,0.65),(1.89,0.12,0.65),(2.025,0.18,0.8)]:
        box(IVORY,(x,y,-2.82),(w,h,w),0.09)
    box(CREAM,(x,2.7,-2.82),(0.52,1.3,0.52),0)
for x in (-3.39,-0.87):
    arch(CREAM,x,2.05,-2.82,1,0.52,True)
    arch(IVORY,x,2.05,-2.54,1,0.135)
    box(IVORY,(x,3.15,-2.47),(0.27,0.33,0.19),0.14)
box(CREAM,(-2.13,3.49,-2.82),(5.56,0.28,0.52),0)
box(IVORY,(-2.13,3.64,-2.82),(5.72,0.17,0.76),0.055)
for i in range(25):
    rod(CLAY if i%3 else RED,(-4.91+i*0.23,3.77,-2.35),(-4.91+i*0.23,3.92,-3.32),0.125,0.85)
# Distant villas and a parapet below the openings.
box(CREAM,(-2.08,0.35,-3.42),(5.6,0.7,0.42))
box(IVORY,(-2.08,0.73,-3.42),(5.65,0.12,0.53))
for i in range(9):
    x=-8+1.48*i; h=rng.uniform(1.05,2.55)
    box([IVORY,CORAL,OCHRE][i%3],(x,h/2,-7),(1.44,h,1.2))
    box(CLAY,(x,h,-7),(1.55,0.14,1.4))
    for s in (-0.35,0.35):
        box(BLUE,(x+s,h-0.45,-6.38),(0.32,0.5,0.1))

def blossom(p,r,m):
    x,y,z=p
    for k in range(5):
        a=k*2*pi/5
        ball(m,(x+0.58*r*cos(a),y+0.58*r*sin(a),z),(0.63*r,0.46*r,0.42*r),rot(a,'Z'),8)
    ball(GOLD,(x,y,z+0.34*r),r*0.405,n=8)

section='Citrus house'
box(OCHRE,(2.95,2.44,-3.39),(5.1,4.88,1.26),0.025)
box(IVORY,(2.95,4.88,-3.39),(5.28,0.22,1.4))
box(CORAL,(5.07,1.8,0),(0.52,3.6,6.8),0.025)
box(CREAM,(5.05,3.62,0),(0.63,0.2,6.9))
# Deep arched teal door, inlaid battens, glazed fanlight, hinges and brass pull.
x=1.69
box(DARK,(x,1.03,-2.69),(1.57,2.06,0.16))
ball(DARK,(x,2,-2.68),(0.78,0.78,0.09),n=24)
arch(IVORY,x,2,-2.55,0.79,0.23)
for s in (-1,1):
    box(IVORY,(x+s*0.87,1,-2.55),(0.17,2,0.23),0.025)
    box(CREAM,(x+s*0.87,2,-2.55),(0.28,0.17,0.35))
for i in range(7):
    box(BLUE,(x+(i-3)*0.21,1,-2.58),(0.202,1.94,0.1),0.045)
for j in (0.24,1.78):
    box(SEA,(x,j,-2.51),(1.45,0.15,0.09))
    for s in (-0.62,0.62):ball(GOLD,(x+s,j,-2.45),0.036)
for i in range(7):
    a=i*pi/6
    rod(GOLD,(x,2,-2.53),(x+0.74*cos(a),2+0.74*sin(a),-2.53),0.025)
ball(GOLD,(x,2,-2.52),0.16)
ball(GOLD,(x-0.49,0.96,-2.44),0.093)
box(IVORY,(x,0.055,-2.34),(1.92,0.11,0.63))
# Striped scalloped canvas canopy.
for i in range(11):
    m=RED if i%2==0 else WHITE
    cx=x+0.217*(i-5)
    box(m,(cx,3.16,-2.22),(0.219,0.105,1.13),0.04,rot(0.39,'X'))
    ball(m,(cx,2.94,-1.7),(0.11,0.164,0.07))
for s in (-1,1):
    rod(IRON,(x+s*1.08,2.57,-2.76),(x+s*1.08,2.96,-1.74),0.035)

# Shuttered loft above the canopy, matching clay ridge and a balcony planter.
for i in range(23):
    cx=0.35+i*0.237
    rod(RED if i%4==0 else CLAY,(cx,5.01,-2.48),(cx,5.19,-4.08),0.13,0.85)
box(IVORY,(2.98,4.72,-2.72),(5.21,0.12,0.22),0.035)
for cx in [2.64,4.34]:
    box(IVORY,(cx,4.028,-2.72),(1.21,1.34,0.23))
    box(DARK,(cx,4.03,-2.58),(1.02,1.19,0.09))
    for side in (-1,1):
        box(BLUE,(cx+side*0.245,4,-2.51),(0.458,1.1,0.09))
        for j in range(6):
            box(SEA,(cx+side*0.245,3.64+0.14*j,-2.46),(0.36,0.106,0.08),0.09,rot(0.38,'X'))
    box(IVORY,(cx,3.45,-2.59),(1.35,0.14,0.5))
    box(CLAY,(cx,3.59,-2.35),(1.09,0.21,0.28))
    for i in range(7):
        px=cx+0.14*(i-3)
        ball(PINE if i%2 else LEAF,(px,3.69+0.065*sin(i*2),-2.23),(0.155,0.14,0.154))
        blossom((px,3.79+0.065*sin(i*2),-2.10),0.092,ROSE if i%2 else CORAL)
        if i%3==1:
            for j in range(4):
                ball(LEAF,(px+0.04*sin(j*2),3.61-0.09*j,-2.13),(0.11-j*0.012,0.096,0.064),n=10)
# The walk continues into the upper terrace through a recessed opening.
box(DARK,(3.91,2.78,-2.71),(1.38,1.06,0.14))
for i in range(6):
    box(BLUE,(3.36+i*0.22,2.79,-2.61),(0.21,1.04,0.11))
box(IVORY,(3.9,3.3,-2.68),(1.55,0.17,0.33))
for z in [-1.8,-0.55,0.7,1.95]:
    box(IVORY,(4.79,2.32,z),(0.13,1.44,0.94))
    box(BLUE,(4.68,2.32,z),(0.13,1.23,0.77))
    for i in range(5):
        box(SEA,(4.59,1.88+0.21*i,z),(0.08,0.16,0.61),0.09)
    box(IVORY,(4.71,1.64,z),(0.43,0.15,1.05))

section='Stair'
for i in range(10):
    h=(i+1)*0.226; z=2.0-0.395*i
    box(CREAM,(3.93,(h-0.055)/2,z),(1.72,h-0.055,0.395),0)
    box(IVORY,(3.93,h-0.02,z+0.016),(1.79,0.085,0.427),0.055)
box(CREAM,(3.93,1.13,-2.27),(1.72,2.26,1.04),0)
for i in (0,2,4,6,8,9):
    y=0.226*(i+1); z=2.0-0.395*i
    rod(IRON,(3.17,y,z),(3.17,y+0.85,z),0.049,n=10)
    disk(IRON,(3.17,y,z),0.094,0.11)
    ball(GOLD,(3.17,y+0.86,z),0.09)
rod(IRON,(3.17,1.076,2),(3.17,3.11,-1.555),0.071)
rod(IRON,(3.17,3.11,-1.555),(3.17,3.11,-2.7),0.071)
for i in range(9):
    y=0.226*(i+1); z=2.0-0.395*i
    rod(IRON,(3.17,y+0.02,z),(3.17,y+0.82,z-0.395),0.024,n=8)

section='Pergola'
for z in (-2.15,2.54):
    box(WOOD,(-3.95,1.71,z),(0.32,3.42,0.32),0.035)
    box(IVORY,(-3.95,0.18,z),(0.49,0.36,0.49))
    box(WOOD,(-3.72,3.36,z),(4.45,0.24,0.27))
    rod(WOOD,(-3.95,2.59,z),(-3.15,3.36,z),0.115)
for i in range(10):
    box(WOOD,(-5.95+i*0.47,3.57,0.28),(0.225,0.22,5.75),0.06)
box(CORAL,(-5.2,1.95,0),(0.45,3.9,7),0.03)
for z in (-1.18,0.78):
    box(DARK,(-4.945,1.92,z),(0.15,1.7,1.48))
    for s in (-1,1):
        box(BLUE,(-4.85,1.92,z+s*0.36),(0.11,1.58,0.67))
        for j in range(8):
            box(SEA,(-4.77,1.33+j*0.172,z+s*0.36),(0.12,0.145,0.57),0.13,rot(0.33,'Z'))
    box(IVORY,(-4.79,1.07,z),(0.48,0.17,1.73))

# Bell lantern suspended from the forward beam, brass collar and smoked frame.
rod(IRON,(-2.97,3.34,2.54),(-2.97,2.84,2.54),0.024)
lathe(IRON,(-2.97,2.51,2.54),[(0.24,0),(0.24,0.056),(0.11,0.19),(0.085,0.26),(0.04,0.32)],16)
ball(GOLD,(-2.97,2.43,2.54),(0.129,0.166,0.129),n=16)
for i in range(4):
    a=i*pi/2
    rod(IRON,(-2.97+0.175*cos(a),2.54,2.54+0.175*sin(a)),
        (-2.97+0.13*cos(a),2.23,2.54+0.13*sin(a)),0.017,n=8)
disk(IRON,(-2.97,2.19,2.54),0.155,0.066)
ball(GOLD,(-2.97,2.17,2.54),0.051)
for i in range(13):
    px=-4.12+0.164*i
    ball(PINE if i%2 else LEAF,(px,3.57+0.05*cos(i),2.81),(0.22,0.21,0.22))
    for j in range([1,3,5,2,2,1,0,1,2,4,2,1,0][i]):
        ball(LEAF if j%2 else LIME,(px+0.04*sin(j*3),3.43-0.121*j,2.98),
             (0.127,0.084,0.076),rot(0.54*cos(j*3),'Z'),10)
    if i%3!=0:
        blossom((px,3.51+0.12*sin(i),3.03),0.12,ROSE if i%2 else CORAL)

section='Orangery'
def planter(x,z,s):
    lathe(CLAY,(x,0,z),[(0.32,0),(0.36,0.04),(0.37,0.12),(0.5,0.26),(0.56,0.44),(0.54,0.58),(0.46,0.7),(0.47,0.76),(0.52,0.78),(0.52,0.86),(0.49,0.89),(0.43,0.89),(0.425,0.81)],28,(s,s,s))
    disk(SOIL,(x,0.78*s,z),0.432*s,0.05*s)
    for h,r in [(0.58,0.547),(0.62,0.523)]:
        disk(IVORY,(x,h*s,z),r*s,0.022*s)

x,z=-2.06,0.41
planter(x,z,1.26)
trunk=[(x,1,z),(x-0.13,1.46,z+0.06),(x+0.09,1.95,z),(x-0.06,2.43,z)]
for i in range(3):
    rod(BARK,trunk[i],trunk[i+1],0.166-i*0.025,0.82)
    if i:ball(BARK,trunk[i],0.16-i*0.025)
for i in range(8):
    a=i*2.4
    tip=Vector((x+0.64*cos(a),2.32+(i%3)*0.32-0.16*cos(a),z+0.62*sin(a)))
    rod(BARK,trunk[1+i%2],tip,0.082,0.55)
    ball(PINE,tip,(0.57,0.49,0.61),n=16)
    for j in range(5):
        angle=a+j*1.2
        centre=tip+Vector((cos(angle)*0.43,rng.uniform(-0.19,0.42),sin(angle)*0.44))
        ball(LEAF if j%3 else PINE,centre,(0.42,0.39,0.43))
        for k in range(3):
            b=angle+(k-1)*0.75
            q=centre+Vector((cos(b)*0.31,0.19,sin(b)*0.31))
            ball(LIME if k==2 else LEAF,q,(0.25,0.081,0.134),rot(-b)@rot(0.49,'Z'),10)
    for j in range(3):
        b=a+(j-1)*0.44
        p=Vector((x+1.31*cos(b),tip.y-0.22+j*0.26,z+1.27*sin(b)))
        stem=p+Vector((-0.25*cos(b),0.19,-0.25*sin(b)))
        rod(BARK,tip,stem,0.028,0.6,8)
        rod(BARK,stem,p,0.019,1,8)
        ball(LEAF,stem,(0.27,0.21,0.29))
        ball(CITRUS,p,0.154,n=16)
        ball(PINE,p+Vector((0.064,0.137,0)),(0.11,0.033,0.054),rot(0.47,'Z'),8)
ball(LEAF,(x-0.22,3.13,z),(0.78,0.56,0.72),n=16)
for i in range(7):
    a=i*2.4
    pt=Vector((x-0.23+0.54*cos(a),3.38+0.15*sin(a),z+0.48*sin(a)))
    ball(LEAF if i%2 else LIME,pt,(0.33,0.31,0.38))
    ball(LIME,pt+Vector((0.08,0.29,0)),(0.23,0.095,0.12),rot(-a)@rot(0.6,'Z'))
for px,pz,s in [(2.63,-1.38,0.83),(2.17,-1.09,0.52),(-3.56,-1.48,0.69),(-3.33,2.07,0.56)]:
    planter(px,pz,s)
    for j in range(12):
        a=j*2.4
        ball([PINE,LEAF,LIME][j%3],(px+0.34*s*cos(a),1.06*s,pz+0.34*s*sin(a)),(0.46*s,0.13*s,0.14*s),rot(-a)@rot(0.68,'Z'),10)
    for j in range(6):
        blossom((px+0.3*s*cos(j),1.37*s+0.12*s*sin(2*j),pz+0.31*s*sin(j)),0.16*s,ROSE if j%2 else CORAL)

section='Breakfast'
x,z=0.54,0.95
lathe(BLUE,(x,0,z),[(0.35,0),(0.4,0.055),(0.36,0.12),(0.19,0.17),(0.12,0.29),(0.09,0.53),(0.11,0.62),(0.29,0.72),(0.41,0.76)],24)
disk(GOLD,(x,0.22,z),0.156,0.052)
disk(WOOD,(x,0.729,z),0.765,0.13)
disk(IVORY,(x,0.846,z),0.741,0.045)
# Pair of bentwood chairs with splayed legs, upholstered seat and curved backs.
for a in (0.78,3.0):
    parent=translate((x,0,z))@rot(-a)@translate((1.12,0,0))
    for u in (-1,1):
        for v in (-1,1):
            rod(WOOD,(u*0.26,0,v*0.26),(u*0.18,0.49,v*0.18),0.045,1.34)
        rod(WOOD,(0.17,0.37,u*0.22),(0.31,1.135,u*0.239),0.047)
        rod(WOOD,(-0.22,0.215,u*0.22),(0.22,0.215,u*0.22),0.026)
    disk(WOOD,(0,0.415,0),0.385,0.115)
    ball(SEA,(0,0.535,0),(0.351,0.083,0.351),n=20)
    for i in range(5):
        box(WOOD,(0.23,0.816,(i-2)*0.095),(0.061,0.49,0.074),0.15,rot(-0.2,'Z'))
    box(WOOD,(0.298,1.113,0),(0.153,0.228,0.781),0.24,rot(-0.15,'Z'))
    for u in (-1,1):
        ball(GOLD,(0.299,1.111,0.37*u),0.047)
parent=Matrix.Identity(4)
# A glazed pitcher, striped cups and a bowl with fruit.
lathe(SEA,(x-0.18,0.89,z-0.16),[(0.11,0),(0.16,0.03),(0.19,0.19),(0.165,0.27),(0.1,0.32),(0.085,0.43),(0.109,0.49),(0.09,0.504),(0.078,0.439)],24)
for j in range(8):
    def handle(i):
        return (x-0.29-0.168*sin(pi*i/8),1.185+0.136*cos(pi*i/8),z-0.16)
    rod(SEA,handle(j),handle(j+1),0.028,n=8)
for u in (-1,1):
    cx=x+0.47*u; cz=z+u*0.14
    disk(WHITE,(cx,0.891,cz),0.137,0.025)
    disk(RED,(cx,0.916,cz),0.081,0.118)
    disk(IVORY,(cx,1.023,cz),0.083,0.017)
    disk(SOIL,(cx,1.04,cz),0.067,0.003)
disk(BLUE,(x,0.891,z+0.26),0.212,0.062)
for i in range(3):
    ball(CITRUS,(x+0.1*cos(2.1*i),1.043,z+0.26+0.1*sin(2.1*i)),0.1)

asset={'asset':{'version':'2.0'}, 'scene':0, 'scenes':[{'nodes':list(range(len(nodes)))}],
       'nodes':nodes,'meshes':meshes,'accessors':accessors,'bufferViews':views,
       'buffers':[{'byteLength':len(binary),'uri':'data:application/octet-stream;base64,'+base64.b64encode(binary).decode()}],
       'extras':{'palette':palette}}
(out/'patio.gltf.json').write_text(json.dumps(asset,separators=(',',':'))+'\n')
print('Linked solids:',len(nodes),'unique:',len(meshes),'bytes:',len(binary))
bpy.ops.wm.save_as_mainfile(filepath=str(out/'citrus.blend'))
