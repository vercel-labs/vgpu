"""Run from the repository root with Blender 5.2.3: blender -b --factory-startup --python-exit-code 1 -P this file -- <work directory>.
Writes street.gltf.json beside the example; street.blend and the separate glTF go to the work directory."""
import bpy,random,math,json,base64,sys
from mathutils import Vector
from pathlib import Path
from math import sin,cos,pi
root=Path(sys.argv[sys.argv.index('--')+1]).resolve();root.mkdir(parents=True,exist_ok=True)
random.seed(55)
bpy.ops.wm.read_factory_settings(use_empty=True)
V=[]; F=[]; M=[]
materials=['asphalt','iron','brick','plaster','wood','gold','warm','red','blue','window','glass','concrete','cloth','white','lantern','wall','tile','mint']
def add(v,f,m):
 off=len(V); V.extend(v); F.extend([tuple(i+off for i in face) for face in f]); M.extend([materials.index(m)]*len(f))
def box(x,y,z,w,d,h,m='iron'):
 add([(x+i*w/2,y+j*d/2,z+k*h/2) for k in (-1,1) for j in (-1,1) for i in (-1,1)],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],m)
def rod(a,b,r,m='iron',n=5):
 a,b=Vector(a),Vector(b); u=(b-a).normalized(); v=u.orthogonal().normalized()*r; w=u.cross(v)
 add([p+v*cos(i*2*pi/n)+w*sin(i*2*pi/n) for p in (a,b) for i in range(n)],[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],m)
def lathe(x,y,profile,m,n=16):
 v=[(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n),z) for z,r in profile for i in range(n)]
 f=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(profile)-1) for i in range(n)]
 add(v,f+[tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))],m)
def rounded(x,y,z,w,d,h,r,m):
 # Four rounded corners in the front elevation with a small bevel front and back.
 pts=[];n=16
 for depth,inset in [(-d/2,r*.22),(-d/2+r*.22,0),(d/2-r*.22,0),(d/2,r*.22)]:
  for j in range(4):
   for k in range(4):
    a=(j+k/3)*pi/2
    pts.append((x+(1 if j in (0,3) else -1)*(w/2-r)+(r-inset)*cos(a),y+depth,z+(1 if j<2 else -1)*(h/2-r)+(r-inset)*sin(a)))
 add(pts,[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(3) for i in range(n)]+[tuple(range(n)),tuple(reversed(range(3*n,4*n)))],m)
def wire(a,b,sag,r=.009):
 a,b=Vector(a),Vector(b); p=a
 for i in range(1,15):
  t=i/14; q=a.lerp(b,t)-Vector((0,0,4*sag*t*(1-t))); rod(p,q,r,n=3);p=q
box(0,26,-.05,13,65,.1,'asphalt')
for s in [-1,1]:
 box(5*s,26,.06,2.6,61,.12,'concrete')
 for i in range(8):
  y=1.8+i*6; h=random.uniform(9,18); x=s*(5.42+random.random()*.35)
  box(x+2*s,y,h/2,4,5.98,h,random.choice(['brick','wall','plaster']))
  box(x-.19*s,y,3.5,.45,6,.22)
  box(x-.08*s,y,1.65,.18,4.9,3,'glass')
  for j in range(3):
   z=5+j*2.65
   for dy in [-1.75,0,1.75]:
    box(x-.05*s,y+dy,z,.13,1.22,1.68,random.choice(['glass']*5+['window','gold']))
    box(x-.15*s,y+dy,z-.88,.26,1.38,.09,'concrete')
   if i<3:
    box(x-.45*s,y,z-1,.94,5.8,.14,'iron')
    rod((x-.9*s,y-2.8,z-.13),(x-.9*s,y+2.8,z-.13),.03)
    for k in range(23):box(x-.9*s,y-2.75+.25*k,z-.58,.022,.022,.9)
  if i>0 and i!=1:
   box(x-.7*s,y,3.6,1.35,.26,1.4,'iron')
   box(x-.7*s,y-.14,3.6,1.24,.035,1.26,random.choice(['red','blue','gold','mint']))
   for j in range(3+i%3):box(x-.7*s,y-.17,3.18+j*.21,.52+(j%2)*.46,.035,.075)
 for i in range(5):
  x=3.82*s;y=5.2+10*i+(5 if s<0 else 0)
  rod((x,y,.1),(x,y,5.4),.062,n=8);rod((x,y,4.7),(x-s*1.15,y,4.7),.05)
  box(x-s*1.13,y,4.64,.56,.47,.18);box(x-s*1.13,y,4.53,.5,.43,.066,'warm' if s<0 else 'blue')
  for j in range(2):wire((x,y,5.36-j*.27),(x,y+10,5.36-j*.27),.66+j*.2)
for i in range(5):
 y=8+i*8
 for j in range(3):wire((-5.7,y+j*.11,5.57+j*.21),(5.7,y+3-j*.46,5.04+j*.18),1.05+j*.18,.012 if j==0 else .006)
# Kiosk, open service counter, louvred roof, backlit menu and bottles.
X=-2.52
box(X,8.95,.14,3.65,2.35,.28,'wood');box(X,9.98,1.65,3.6,.14,3,'wood');box(X,8.94,.69,3.55,2.1,1.1,'wood')
for x in [X-1.7,X+1.7]:
 for y in [7.9,9.9]:box(x,y,1.65,.14,.14,3,'wood')
rounded(X,7.8,1.16,3.85,.56,.115,.052,'wood');box(X,7.75,1.07,3.44,.05,.028,'warm')
for i in range(23):box(X-1.67+i*.15,7.866,.68,.09,.08,.78,'iron')
rounded(X,8.9,2.91,4.16,2.94,.21,.1,'iron');rounded(X,8.9,3.085,3.86,2.68,.15,.073,'tile')
box(X,7.41,2.91,4,.04,.052,'red');box(X,8.15,2.78,3.4,.15,.05,'warm')
box(X,9.89,1.94,3.32,.08,1.47,'gold');box(X,9.8,1.68,3.4,.25,.07,'wood')
for i in range(17):
 x=X-1.5+i*.18; h=random.uniform(.18,.42)
 box(x,9.63,1.7+h*.5,.12,.12,h,random.choice(['glass','wood','red']))
 box(x,9.63,1.73+h,.055,.05,.11,'iron');box(x,9.53,1.81,.095,.015,.12,'white')
for i in range(7):
 x=X-1.38+i*.46;box(x,7.77,2.54,.44,.045,.55,'cloth');box(x,7.74,2.38,.39,.01,.026,'white')
for i in range(3):
 x=X-1+i;rod((x,7,.04),(x,7,.69),.04);lathe(x,7,[(.638,.17),(.66,.235),(.716,.235),(.74,.20)],'wood');lathe(x,7,[(.005,.21),(.04,.19),(.08,.06)],'iron')
for x in [X-1.81,X+1.81]:
 rod((x,7.61,2.23),(x,7.61,2.9),.022)
 def radius(t):return .106+.145*(max(0,1-t*t)**.64)
 lathe(x,7.61,[(2.32+.318*t,radius(t)) for t in [i/8 for i in range(-8,9)]],'lantern',20)
 for z in [2,2.64]:lathe(x,7.61,[(z-.032,.095),(z-.015,.131),(z+.02,.13),(z+.031,.094)],'iron')
 for j in range(-6,7):
  t=j/7;z=2.32+.318*t
  rod((x,7.61,z),(x,7.61,z+.006),radius(t)+.003,'cloth',20)
 rod((x,7.61,1.86),(x,7.61,2),.016,'cloth')
# Marquee set in hand-drawn monoline lettering.
rounded(X,8,3.48,3.59,.2,.85,.16,'iron');rounded(X,7.88,3.48,3.49,.06,.76,.126,'cloth')
letters={'N':[(0,0),(0,4),(2,0),(2,4)],'O':[(0,0),(0,4),(2,4),(2,0),(0,0)],'D':[(0,0),(0,4),(1,4),(2,3),(2,1),(1,0),(0,0)],'L':[(0,4),(0,0),(2,0)],'E':[(2,4),(0,4),(0,2),(1.6,2),(0,2),(0,0),(2,0)],'S':[(2,4),(0,4),(0,2),(2,2),(2,0),(0,0)]}
for i,c in enumerate('NOODLES'):
 pts=[(X-1.37+.418*i+.122*x,7.825,3.22+.13*z) for x,z in letters[c]]
 for a,b in zip(pts,pts[1:]):rod(a,b,.022,'warm',6)
# Bicycle in front of the pools of light.
def bike(x,y,z):return (2.16+x,6.65+y-.34*x,.02+z)
for x in [-.58,.58]:
 for i in range(28):
  def rim(j):return bike(x+.35*cos(j*pi/14),0,.35+.35*sin(j*pi/14))
  rod(rim(i),rim(i+1),.024,n=5)
  if i%2==0:rod(bike(x,0,.35),rim(i),.004,'concrete',3)
a,b,c,d,e,f,g=[bike(x,0,z) for x,z in [(-.58,.35),(-.13,.29),(-.26,.88),(.39,.83),(.58,.35),(.32,1.07),(-.3,1.02)]]
for p,q in [(a,b),(a,c),(b,c),(c,d),(b,d),(e,f),(c,g)]:rod(p,q,.027,'iron')
rod(bike(.32,-.25,1.07),bike(.32,.25,1.07),.024);box(*g,.29,.12,.065,'iron');rod(b,bike(.05,-.09,.19),.023);rod(bike(-.15,0,.3),bike(-.27,.18,0),.019)
for i in range(11):
 y=6.7+i*.39;box(3.58,y,.52,.038,.038,1.04)
rod((3.58,6.7,1.04),(3.58,10.6,1.04),.038)
for i in range(95):
 y=random.uniform(23,54);x=random.choice([-1,1])*random.uniform(1.5,4.7);z=random.uniform(.4,5.5)
 box(x,y,z,.16,.13,.18,random.choice(['red','blue','warm','mint']))
# Recessed shutters, shop frames, pipes and projecting lights.
for s in [-1,1]:
 for i in range(3):
  y=1.8+i*6; x=s*5.14
  for j in range(4):box(x,y-2.55+j*1.7,1.72,.16,.12,3.26,'iron')
  for j in range(13):box(x,y,0.37+.21*j,.125,5.21,.018,'concrete')
  box(x,y,3.12,.28,5.46,.22,'iron')
  box(x-s*.15,y,3.08,.06,5.12,.033,'gold' if s<0 else 'mint')
  rod((x,y+2.79,.1),(x,y+2.79,7),.063,n=6)
  if i>0:
   for j in range(5):box(x-s*.11,y+j*.38,1.53,.08,.28,1.8,'window' if s>0 else 'wood')
 for y in [8.4,15.4]:
  x=s*4.17
  rod((x,y,.12),(x,y,4.24),.054,n=7)
  rod((x,y,4.18),(x-s*.93,y,4.18),.042)
  box(x-s*.9,y,4.12,.46,.38,.14)
  box(x-s*.9,y,4.01,.38,.32,.08,'warm' if s<0 else 'blue')
  wire((x,y,4.15),(s*5.48,y+2,4.72),.36)
# Layered paper price lists, bowls, chopstick holders, a stock pot.
for i in range(8):
 x=X-1.41+i*.38
 box(x,9.48,2.26,.31,.034,.69,'white' if i%3 else 'cloth')
 for j in range(5):box(x,9.455,2.47-.105*j,.11+.08*(j%2),.025,.032,'iron')
for x in [X-1.36,X+.26,X+1.33]:
 rod((x,7.68,1.21),(x,7.68,1.39),.084,'cloth',7)
 for i in range(4):rod((x,7.68,1.29),(x+.04*i-.06,7.68,1.54+.02*(i%2)),.009,'white',4)
 for j in range(4):rod((x-.23,7.76,1.22+j*.04),(x-.23,7.76,1.253+j*.04),.112,'white',8)
rod((X-.64,8.02,1.21),(X-.64,8.02,1.61),.26,'concrete',12)
box(X-.64,8.02,1.61,.51,.5,.035);box(X-.64,8.02,1.66,.15,.09,.075)
for i in range(6):
 x=X-1.58+i*.62
 box(x,7.72,2.58,.05,.04,.15,'white');box(x,7.72,2.57,.14,.04,.025,'white')
for i in range(25):
 x=random.uniform(-2,2);y=random.uniform(29,50);z=random.uniform(.46,2.56)
 box(x,y,z,.16,.21,.16,random.choice(['window','red','warm']))
# Awnings have varying projection, transoms and short vertical mullions.
for side in [-1,1]:
 for i in range(6):
  y=10+i*6;x=side*4.88;h=3.5+.29*sin(i*4+side)
  box(x,y,h,.84,4.28,.16,'iron')
  box(x-side*.38,y,h-.14,.12,4.2,.12,'wood' if i%2 else 'cloth')
  for j in range(5):box(x+.04*side,y-2+j,h*.49,.12,.075,h,'iron')
  if i%2==0:
   for j in range(3):box(x-side*.19,y-.8+j*.84,h-.38,.05,.47,.46,'window')
  box(x-side*.34,y-2.05,h+1.28,.55,.21,2.15,'iron')
  for j in range(5):box(x-side*.34,y-2.18,h+.54+j*.34,.32,.025,.18,'gold' if side<0 else 'mint')
# Far skyline instead of a single wall.
for i in range(7):
 x=i*3-9;h=random.uniform(6,19);box(x,56,h/2,3,.45,h,'wall')
 for j in range(8):box(x+random.uniform(-1,1),55.71,random.uniform(1,h-1),.31,.06,.55,'window')
mesh=bpy.data.meshes.new('Late service');mesh.from_pydata(V,[],F);mesh.update()
obj=bpy.data.objects.new('Night street',mesh);bpy.context.collection.objects.link(obj)
for m in materials:mesh.materials.append(bpy.data.materials.new(m))
for face,m in zip(mesh.polygons,M):face.material_index=m
bpy.ops.wm.save_as_mainfile(filepath=str(root/'street.blend'))
bpy.ops.export_scene.gltf(filepath=str(root/'street.gltf'),export_format='GLTF_SEPARATE',export_normals=False,export_texcoords=False,export_yup=True)
g=json.loads((root/'street.gltf').read_text()); buf=g['buffers'][0]; data=(root/buf['uri']).read_bytes();buf['uri']='data:application/octet-stream;base64,'+base64.b64encode(data).decode()
assert len(g['meshes'])==1 and all(a.get('componentType') in [5123,5126] for a in g['accessors'])
out=Path(__file__).resolve().parents[1]/'street.gltf.json';out.write_text(json.dumps(g,separators=(',',':'))+'\n')
print('asset',out.stat().st_size,'vertices',sum(a['count'] for a in g['accessors'] if a['type']=='VEC3'),'triangles',sum(a['count'] for a in g['accessors'] if a['type']=='SCALAR')//3,'materials',[m['name'] for m in g['materials']])
