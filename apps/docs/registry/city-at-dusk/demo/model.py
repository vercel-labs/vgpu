"""Build the metre-scale kit in an empty authoring session. Pass -- <output directory>."""
import base64
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# IDs match the surface shader. Colours here are also used in the kit portrait.
colors = ['344968','d5ad82','4b607b','754738','b67c4f','192638','ffbd68','5e9b96',
          'ba4333','dcd1ad','7fa6b2','e4a451','2c394a','516356','365d47','81945e',
          '664232','c8bdae','e8ba76','f34d28','f6e2af','292634','264358','d3503d',
          'ecd49c','4d8c99','243743','ffc869','81959a','d78c65','365c74','bb9249']
materials=[]
for i, value in enumerate(colors):
    m=bpy.data.materials.new('Finish %02d'%i)
    m.diffuse_color=tuple((c/255)**2.2 for c in bytes.fromhex(value))+(1,)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=m.diffuse_color
    shader.inputs['Roughness'].default_value=.26 if i in [0,4,22] else .65
    if i in [6,11,19,20,27]:
        shader.inputs['Emission Color'].default_value=m.diffuse_color
        shader.inputs['Emission Strength'].default_value=.8
    materials.append(m)

# Coordinates in the workshop: X right, Y away, Z up. All pieces have local pivots.
verts, faces, ids = [], [], []
def face(m,*indices):
    faces.append(indices)
    ids.append(m)

def extrusion(m,ring,z,h,bevel=0,cap=True):
    cx=sum(x for x,y in ring)/len(ring)
    cy=sum(y for x,y in ring)/len(ring)
    n=len(ring)
    start=len(verts)
    for x,y in ring: verts.append((x,y,z))
    for x,y in ring: verts.append((x,y,z+h-bevel))
    if bevel:
        for x,y in ring:
            a=math.atan2(y-cy,x-cx)
            verts.append((x-bevel*math.cos(a),y-bevel*math.sin(a),z+h))
    for i in range(n):
        j=(i+1)%n
        k=start
        face(m,k+i,k+j,k+j+n,k+i+n)
        if bevel:
            k+=n
            face(4 if m==0 else m,k+i,k+j,k+j+n,k+i+n)
    if cap:
        face(m,*reversed(range(start,start+n)))
        top=start+n*(2 if bevel else 1)
        face(m,*range(top,top+n))

def box(m,x,y,z,w,d,h,ch=0,b=0):
    a=w*.5; c=d*.5
    ring=[(-a,-c),(a,-c),(a,c),(-a,c)]
    if ch:
        ring=[(-a+ch,-c),(a-ch,-c),(a,-c+ch),(a,c-ch),(a-ch,c),(-a+ch,c),(-a,c-ch),(-a,-c+ch)]
    extrusion(m,[(x+i,y+j) for i,j in ring],z,h,b)

def roundel(m,x,y,z,r,h,n=8,b=0):
    extrusion(m,[(x+r*math.cos(2*math.pi*i/n),y+r*math.sin(2*math.pi*i/n)) for i in range(n)],z,h,b)

pieces=[]
def finish(name,position,scale=1,visible=True):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    for m in materials:mesh.materials.append(m)
    for poly,idx in zip(mesh.polygons,ids):poly.material_index=idx
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    obj.location=position
    obj.scale=(scale,)*3
    obj.hide_render=not visible
    obj.hide_viewport=not visible
    pieces.append(obj)
    verts.clear();faces.clear();ids.clear()

# Wrap a horizontal detail around a cardinal facade; positive offset is outward.
def side(m,wall,offset,tangent,z,w,d,h):
    if wall==0: box(m,tangent,-offset,z,w,d,h)
    if wall==1: box(m,offset,tangent,z,d,w,h)
    if wall==2: box(m,-tangent,offset,z,w,d,h)
    if wall==3: box(m,-offset,-tangent,z,d,w,h)

names=['Civic','Regent','Atrium','Lantern','Seafarer','Beacon','Terrace','Foundry','Exchange','Meridian','Lyric','Observatory']
# Base floors, crown floors, crown width, architectural trim, corner cuts.
forms=[(22,6,20,1,3),(9,1,25,3,1),(16,3,23,7,4),(24,5,16,4,5),
       (12,3,23,9,2),(32,6,15,4,3),(11,2,24,1,1),(7,1,26,3,1),
       (18,4,20,10,4),(27,5,18,2,3),(14,2,22,8,3),(30,7,18,9,5)]
def tower(k,lod):
    floors,top,crown,trim,ch=forms[k]
    h=7+3.5*floors
    roof=h+top*3.5
    box(0,0,0,0,30,30,h,ch if lod!=2 else 0,.27 if lod==0 else 0)
    box(0,0,0,h,crown,crown,roof-h,min(ch,crown*.2) if lod!=2 else 0)
    if not lod:
        # Recessed shop glass sits behind a colonnade with projecting canvas shades.
        box(6,0,0,.28,30.24,30.24,5.68,ch)
        box(trim,0,0,5.96,31.6,31.6,.96,ch,.2)
        for wall in range(4):
            for j in range(-2,3):side(trim,wall,15.25,j*4.8,0,.62,1.28,6.05)
            for j in (-7.2,7.2):
                side(7+k%3,wall,15.93,j,3.72,8.64,2.0,.22)
                side(7+k%3,wall,16.86,j,3.31,8.64,.16,.47)
            side(5,wall,15.18,0,.28,3.6,.4,4.4)
            side(11,wall,16.35,0,4.32,4.65,2.65,.23)
            for x in [-1.1,0,1.1]:side(4,wall,15.45,x,.28,.12,.22,3.9)
        # Each window bay is physically behind the mullion and slab edge.
        for i in range(floors):
            z=7+3.5*i
            box(trim if i%5==0 else 2,0,0,z,30.82,30.82,.38 if i%5 else .65,ch)
            if k in [1,4,6,10] and i%2==0:
                for wall in range(4):
                    s=5 if (i//2+wall)%2 else -5
                    side(9,wall,16.06,s,z,10.8,2.4,.28)
                    side(7,wall,17.16,s,z+.28,10.8,.16,.86)
                    side(4,wall,17.16,s,z+1.14,10.8,.22,.1)
        for wall in range(4):
            for j in range(-4,5):
                x=j*2.75
                if abs(x)>15-ch:continue
                heavy=(j%3==0 if k%2 else abs(j)>=3)
                side(trim if heavy else 5,wall,15.33,x,6.9,.56 if heavy else .21,1.22 if heavy else .74,h-6.4)
            for j in [-1,0,1]:side(trim,wall,crown/2+.24,j*3.2,h,.52,.86,roof-h+.6)
        # Parapets, rooftop service enclosure and louvred machinery.
        for wall in range(4):
            side(trim,wall,crown/2-.15,0,roof,crown-2*ch,.34,.96)
        box(2,1,1,roof,6,6,2.8,.55,.26)
        for x in (-4.6,-1.1):
            box(28,x,-4.6,roof,3,3,1.7,.2,.12)
            roundel(5,x,-4.6,roof+1.7,1.12,.12)
            for j in range(4):box(12,x,-6.12,roof+.27+j*.32,2.7,.12,.11)
        if k in (1,4,7,8):
            for x in (-5,-2):
                for y in (2,5):box(5,x,y,roof,.24,.24,3.45)
            roundel(16,-3.5,3.5,roof+3.45,2.6,4.1,12,.21)
            for z in (3.6,5.6,7.3):roundel(5,-3.5,3.5,roof+z,2.67,.14,12)
            roundel(12,-3.5,3.5,roof+7.55,2.85,1.05,12,1.0)
    if lod==1:
        for i in range(0,floors,4):box(trim,0,0,7+i*3.5,30.9,30.9,.68,ch)
        for wall in range(4):
            for j in (-1,1):side(trim,wall,15.27,j*(14-ch),6,.86,.95,h-5)
    if lod!=2:
        box(trim,0,0,h-.56,31.7,31.7,1.1,ch,.17)
        box(4,0,0,roof-.38,crown+.96,crown+.96,.56,min(ch,3))
    if k==3:
        for i in range(4):
            r=14-i*2.9
            box([4,11,4,11][i],0,0,roof+4*i,r,r,4,1.5 if lod<2 else 0)
        for s in [-1,1]:box(4,s*7,0,h-2,2,16,roof-h+9)
    elif k==11:
        roundel(4,0,0,roof,9.4,2.6,12)
        roundel(11,0,0,roof+2.6,8.5,5.6,12)
        roundel(7,0,0,roof+8.2,9.5,9,12,8.2)
        box(4,0,0,roof+17.2,1.2,1.2,5.5)
        for s in [-1,1]:box(9,s*10.8,0,h-33,2,9,roof-h+33)
    elif k==9:
        for s in [-1,1]:
            box(2,s*8,0,7,4,31,roof+10+s*5,1.25 if lod<2 else 0)
            box(11,s*8,0,roof+17+s*5,3,30,1)
    elif k in (0,5):
        box(trim,0,0,roof,10,10,6,2 if lod!=2 else 0)
        box(11,0,0,roof+6,7,7,3.8)
        box(4,0,0,roof+9.8,2.1,2.1,5)
        box(5,0,0,roof+14.8,.58,.58,11+k)
        if lod==0:
            for wall in range(4):
                for j in range(-2,3):side(4,wall,5.2,j*1.5,roof,.46,.56,9-abs(j)*1.45)
            roundel(19,0,0,roof+25.8+k,.57,.72)
    elif lod:box(12,1,1,roof,6,6,2.8)
    if k==5:
        for s in [-1,1]:
            box(4,s*12.7,0,7,2.7,11,h+8)
            box(1,s*9.4,0,7,3.6,11,h+16)
    if k==2:
        for s in [-1,1]:
            box(7,0,s*15,7,6,3,roof+3)
            box(4,0,s*16.55,7,1,.38,roof+2)

for lod in range(3):
    for k,name in enumerate(names):
        tower(k,lod)
        finish(name+['','-middle','-silhouette'][lod],((k%6-2.5)*56,(k//6)*74,0),.86,not lod)

# Freestanding pieces. Street-facing side is -Y; vehicles face +Y.
def prop(name,scale=2.25):
    idx=len(pieces)-36
    finish(name,((idx%9-4)*34,-46-24*(idx//9),0),scale)

# Cylinder along the axle instead of painting discs on the doors.
def wheel(s,x,y,z,r,thickness,m):
    start=len(verts)
    for j in (0,1):
        for k in range(10):
            a=2*math.pi*k/10
            verts.append((s*(x+thickness*j),y+s*r*math.cos(a),z+r*math.sin(a)))
    for i in range(10):
        j=(i+1)%10
        face(m,start+i,start+j,start+10+j,start+10+i)
    face(m,*range(start+10,start+20))

def cabin(w,back,front,h,taper,m):
    start=len(verts)
    for t in (0,1):
        a=w*.5-.085*t
        y0=back+t*taper*.55
        y1=front-t*taper
        verts.extend([(-a,y0,.94+t*h),(a,y0,.94+t*h),(a,y1,.94+t*h),(-a,y1,.94+t*h)])
    for j in range(4):
        k=(j+1)%4
        face(m,start+j,start+k,start+k+4,start+j+4)
    face(m,start+4,start+5,start+6,start+7)

for k,name in enumerate(['Coupe','Taxi','Van','Bus']):
    w=[1.88,1.92,2.15,2.44][k]
    d=[4.45,4.8,5.4,10.9][k]
    paint=[23,11,28,25][k]
    h=[.49,.58,1.16,1.77][k]
    rear=[-1.52,-1.76,-2.44,-5.29][k]
    front=[1.24,1.45,2.14,5.26][k]
    taper=[.68,.63,.49,.2][k]
    box(21,0,0,.23,w-.32,d-.3,.34,.19)
    box(paint,0,0,.35,w,d,.61,.23,.11)
    cabin(w-.1,rear,front,h,taper,22)
    box(paint,0,(rear+front-taper*.45)*.5,.94+h-.025,w-.18,front-rear-1.47*taper,.16,.14,.055)
    for s in (-1,1):
        for j in (-1,1):
            y=j*(d/2-(1.85 if k==3 else .91))
            r=.425 if k==3 else .33
            wheel(s,w/2-.17,y,r,r,.24,21)
            wheel(s,w/2+.07,y,r,r*.57,.036,10)
        box(20,s*(w/2-.33),d/2,.69,.39,.09,.15,.035)
        box(19,s*(w/2-.33),-d/2,.67,.38,.12,.19,.035)
        box(5,s*(w/2+.065),front-.42,1.07,.28,.17,.15,.047)
        box(5,s*w/2,0,.77,.04,d-.42,.071)
        for j in range(-k,k+1):box(paint,s*(w/2-.07),j*(1.32 if k==3 else .83)-.23,.93,.11,.11,h+.05)
        if k==3:
            box(9,s*w/2,0,1.01,.065,d-.46,.24)
            box(26,s*w/2,3.42,.34,.085,1.32,2.4)
            box(10,s*(w/2+.06),3.42,.4,.045,.064,2.22)
    for s in [-1,1]:
        box(10,0,s*d/2,.39,w-.22,.15,.12,.06)
        box(9,0,s*(d/2+.05),.53,.42,.06,.12)
    box(21,0,d/2,.76,.74,.055,.19)
    if k==1:box(27,0,0,1.67,.69,.31,.21)
    if k==3:
        box(28,0,-1.2,2.82,1.87,3.15,.4,.21,.1)
        box(27,0,5.16,2.46,1.53,.12,.155)
    prop(name)
for i in range(2):
    roundel(5,0,0,0,.16,8.6,6)
    roundel(4,0,0,0,.35,.86,8,.16)
    for sign in ([1] if i==0 else [-1,1]):
        box(5,sign*1.35,0,8.5,2.92,.19,.18)
        box(4,sign*2.73,0,8.45,1.5,.76,.21,.13)
        box(27,sign*2.73,0,8.17,1.35,.65,.32,.1)
    prop(['Lamp','Twin-lamp'][i])

for i in range(3):
    # Broad linden, asymmetric elm and upright poplar, in half-metre tiers.
    box(16,0,0,0,.38,.38,5.25)
    width=[4,3.5,2.5][i]
    box(14,0,0,3,width,width,2)
    box(13,-width*.46,-.25,3.5,1.5,2,2+i*.5)
    box(13,width*.45,.5,4,1.5,2.5,2.5-i*.5)
    box(13,0,-.25,5,width-.5,width-.5,1.5+i*.5)
    box(15,.25-i*.25,0,6.5+i*.5,width-1.5,width-1,1+i*.5)
    prop(['Linden','Elm','Poplar'][i])

for sign in [-1,1]:box(5,sign*2.9,.94,0,.13,.16,3.36)
box(25,0,0,3.36,6.65,2.95,.36,.34,.11)
box(27,0,-1.47,3.38,6.04,.08,.14)
box(7,0,1,.45,5.8,.12,2.64)
box(16,0,.24,.5,4.68,.72,.16)
for x in [-1.6,1.6]:box(5,x,.24,0,.19,.62,.5)
prop('Shelter')
box(26,0,0,0,4.6,3.5,3,.34)
box(6,0,-1.76,.92,3.8,.13,1.74)
box(8,0,-.5,2.67,5.2,4.7,.34,.24)
box(4,0,0,3,4.9,4,.3)
box(18,0,-2,.86,4.25,.87,.16)
prop('Kiosk')
roundel(5,0,0,0,.14,5.75)
box(5,-1.75,0,5.6,3.7,.2,.18)
box(12,-3.45,0,4.0,.68,.52,1.8)
for j in range(3):box([27,12,19][j],-3.45,-.28,4.2+j*.52,.39,.07,.36,.12)
prop('Signal')
box(4,0,0,.44,2.3,.64,.15)
for x in (-.94,.94):box(5,x,0,0,.14,.58,.46)
box(16,0,.29,.53,2.3,.12,.64)
prop('Bench')
roundel(17,0,0,0,4.5,.6,16,.12)
roundel(25,0,0,.6,4.04,.12,16)
roundel(1,0,0,.72,.85,2.45,8)
roundel(4,0,0,3.17,2,.36,12,.12)
prop('Fountain')
box(5,0,0,0,5.4,5.4,.36,.28)
box(14,0,0,.36,5.16,5.16,.58,.46,.3)
prop('Planter')
for x in (-18.6,18.6):
    for y in (-2.5,2.5):box(12,x,y,0,1.25,1.25,21,.18)
    box(4,x,0,20.9,4.5,8.5,1.7,.35)
box(12,0,0,22.6,69,7.9,1.1)
box(22,0,0,23.7,69,7.2,4)
for i in range(-15,16):box(4,i*2.2,0,23.7,.23,7.47,4)
box(4,0,0,27.7,69,7.9,.38)
box(27,0,-3.97,23.16,67,.13,.13)
finish('Skywalk',(0,-104,0),1.6)
# Pavements, raised median and a setback garden: one repeat between junctions.
box(17,0,0,0,14,76,.21,.96,.08)
box(9,-6.85,0,.21,.28,74,.055)
finish('Sidewalk',(120,-105,0),.45)
box(17,0,0,0,5.6,76,.22,.87,.1)
box(13,0,0,.22,4.94,74,.18,1.2)
finish('Median',(142,-105,0),.45)
box(15,0,0,0,32,35,.26,2)
for s in [-1,1]:box(17,s*7,0,.26,2.5,34,.05)
box(17,0,0,.26,31,3,.06)
finish('Square',(-106,-108,0),.85)
box(12,0,0,-.5,1,1,.5)
finish('Asphalt',(-142,-108,0),10)

# Export an embedded glTF with a common position accessor per piece, grouped
# index streams per finish. Use the actual evaluated triangle winding.
blob=bytearray(); views=[]; accessors=[]; meshes=[]; nodes=[]
def accessor(raw,count,kind,component,**fields):
    while len(blob)%4:blob.append(0)
    views.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(raw),target=34962 if kind=='VEC3' else 34963))
    blob.extend(raw)
    accessors.append(dict(bufferView=len(views)-1,componentType=component,count=count,type=kind,**fields))
    return len(accessors)-1
triangles=0
for i,obj in enumerate(pieces):
    mesh=obj.data
    xyz=[(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
    idx=accessor(b''.join(struct.pack('<3f',*p) for p in xyz),len(xyz),'VEC3',5126,
                 min=list(map(min,zip(*xyz))),max=list(map(max,zip(*xyz))))
    groups={}
    for poly in mesh.polygons:
        ids=list(poly.vertices)
        for j in range(1,len(ids)-1):
            groups.setdefault(poly.material_index,[]).extend([ids[0],ids[j],ids[j+1]])
            triangles+=1
    primitives=[]
    for mat,stream in groups.items():
        indices=accessor(struct.pack('<%dH'%len(stream),*stream),len(stream),'SCALAR',5123)
        primitives.append(dict(attributes=dict(POSITION=idx),material=mat,indices=indices))
    meshes.append(dict(name=obj.name,primitives=primitives))
    nodes.append(dict(mesh=i,translation=[obj.location.x,0,-obj.location.y],scale=list(obj.scale)))
uri='data:application/octet-stream;base64,'+base64.b64encode(blob).decode()
model=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[i for i,obj in enumerate(pieces) if not obj.hide_render])],
           nodes=nodes,meshes=meshes,accessors=accessors,bufferViews=views,buffers=[dict(byteLength=len(blob),uri=uri)],
           materials=[dict(pbrMetallicRoughness=dict(baseColorFactor=list(m.diffuse_color))) for m in materials])
(out/'district.gltf.json').write_text(json.dumps(model,separators=(',',':'))+'\n')
print('Meshes',len(pieces),'triangles',triangles,'vertices',sum(len(o.data.vertices) for o in pieces),'binary',len(blob))
# A separate studio, never part of the exported lot kit.
bpy.ops.mesh.primitive_plane_add(size=3000,location=(0,0,-.06))
bpy.context.object.data.materials.append(materials[17])
scene.world=bpy.data.worlds.new('Sky')
scene.world.color=(.55,.64,.85)
bpy.ops.object.light_add(type='SUN',location=(-100,-100,300))
key=bpy.context.object
key.rotation_euler=(.5,-.71,-.28)
key.data.energy=4.1
key.data.color=(1,.78,.61)
key.data.angle=.14
bpy.ops.object.camera_add(location=(103,-520,290))
cam=bpy.context.object
cam.rotation_euler=(Vector((0,-4,28))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=382;cam.data.clip_end=2000
scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=6;scene.cycles.max_bounces=2
scene.render.resolution_x=1600;scene.render.resolution_y=1140;scene.render.resolution_percentage=100
scene.render.filepath=str(out/'kit.png')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'district.blend'))
bpy.ops.render.render(write_still=True)
