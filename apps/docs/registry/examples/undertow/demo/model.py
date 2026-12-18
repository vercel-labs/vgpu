"""Run from the repository root with Blender 5.2.3: blender -b --factory-startup --python-exit-code 1 -P this file -- <work directory>.
Writes reef.gltf.json beside the example; octopus.blend, the separate glTF and an isolated render go to the work directory."""
import bpy, math, random, json, base64, pathlib, sys
from math import pi, sin, cos, radians
from mathutils import Vector as V, Quaternion as Q
out=pathlib.Path(sys.argv[sys.argv.index('--')+1]).resolve();out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;scene.frame_start=0;scene.frame_end=144;scene.render.fps=24
# Coordinates in metres, camera on -Y. Each arm is art-directed individually.
curves=[
[(-.18,-.12,.91),(-.58,-.24,.77),(-.98,-.34,.7),(-1.41,-.44,.8),(-1.78,-.52,1.08),(-1.93,-.48,1.49),(-1.75,-.44,1.77),(-1.5,-.4,1.73),(-1.43,-.4,1.54),(-1.56,-.42,1.46)],
[(.17,-.14,.91),(.58,-.22,.79),(1.02,-.30,.72),(1.49,-.38,.73),(1.82,-.4,.94),(1.94,-.39,1.38),(1.91,-.37,1.72),(2.06,-.35,1.98),(2.33,-.34,1.96),(2.4,-.37,1.79),(2.31,-.39,1.74)],
[(-.08,-.22,.9),(-.31,-.59,.72),(-.49,-.96,.49),(-.9,-1.21,.36),(-1.24,-1.24,.42),(-1.39,-1.24,.57),(-1.29,-1.2,.67),(-1.14,-1.17,.59)],
[(.08,-.22,.87),(.19,-.67,.73),(.42,-1.06,.51),(.81,-1.34,.34),(1.17,-1.36,.35),(1.36,-1.3,.5),(1.57,-1.22,.54),(1.72,-1.16,.43)],
[(-.17,.12,.88),(-.56,.34,.63),(-1.04,.48,.28),(-1.51,.6,.15),(-1.92,.68,.24),(-2.24,.72,.69),(-2.49,.7,.88),(-2.61,.69,.72),(-2.55,.68,.6)],
[(.18,.12,.88),(.62,.37,.47),(1.06,.57,.25),(1.46,.75,.14),(1.92,.86,.15),(2.32,.87,.31),(2.62,.84,.23),(2.74,.8,.16)],
[(-.09,.16,.86),(-.3,.65,.8),(-.64,1.01,.84),(-.99,1.21,1.1),(-1.14,1.33,1.42),(-1.02,1.42,1.6),(-.86,1.45,1.52)],
[(.09,.17,.86),(.31,.63,.86),(.65,1.08,1.02),(.95,1.32,1.25),(1.14,1.51,1.35),(1.34,1.67,1.2),(1.28,1.69,1.06)]]
curves=[list(map(V,c)) for c in curves]
def point(c,s):
 x=min(len(c)-1,max(0,s*(len(c)-1)));i=min(int(x),len(c)-2);t=x-i
 a,b,d,e=[c[min(len(c)-1,max(0,k))] for k in range(i-1,i+3)]
 return b+(d-a)*(.5*t)+(2*a-5*b+4*d-e)*(.5*t*t)+(3*(b-d)+e-a)*(.5*t**3)
rig=bpy.data.armatures.new('Undertow');actor=bpy.data.objects.new('Undertow',rig);scene.collection.objects.link(actor);bpy.context.view_layer.objects.active=actor;bpy.ops.object.mode_set(mode='EDIT')
def bone(name,pos,parent=None):
 b=rig.edit_bones.new(name);b.head=pos;b.tail=V(pos)+V((0,0,.1));
 if parent:b.parent=rig.edit_bones[parent]
bone('core',(0,0,.8));bone('mantle',(0,0,1.18),'core')
for i,c in enumerate(curves):
 for j,t in enumerate([.05,.22,.43,.63,.81]):bone(f'a{i}_{j}',point(c,t),'core' if j==0 else f'a{i}_{j-1}')
bpy.ops.object.mode_set(mode='OBJECT')
verts=[];faces=[];weights=[];tags=[];colors=[(.93,.095,.028),(.98,.43,.22),(1,.74,.37),(.37,.035,.012),(.98,.49,.025),(.006,.003,.013),(1,.97,.9),(.99,.28,.045)]
def add(p,w,tag):
 verts.append(p);weights.append({w:1} if type(w)==str else w);tags.append(tag)
def stitch(n):
 base=len(verts)-n
 for k in range(n):
  a=base+k;b=base+(k+1)%n;faces.append((a-n,b-n,b,a))
def egg(center,r,w,tag,N=22,M=14,tilt=0):
 center=V(center);rot=Q((0,1,0),tilt)
 for j in range(M+1):
  lat=(j/M-.5)*(pi-.004)
  for k in range(N):
   a=2*pi*k/N;add(center+rot@V((r[0]*cos(a)*cos(lat),r[1]*sin(a)*cos(lat),r[2]*sin(lat))),w,tag)
  if j:stitch(N)
def pair(a,b,t):return {a:1-t,b:t}
# Continuous mantle: flared arm skirt, throat pinch and generous top dome.
profile=[(.55,.04,.04,0),(.60,.32,.29,0),(.72,.52,.51,0),(.84,.61,.58,0),(.97,.53,.51,0),(1.06,.475,.45,.01),(1.11,.48,.455,.02),(1.14,.46,.44,.02),(1.22,.53,.48,.02),(1.37,.62,.57,.04),(1.59,.705,.66,.06),(1.83,.771,.74,.1),(2.07,.76,.74,.14),(2.28,.68,.685,.18),(2.47,.53,.55,.21),(2.59,.35,.37,.23),(2.65,.15,.17,.24),(2.66,.005,.005,.24)]
for j,(z,rx,ry,y) in enumerate(profile):
 for k in range(56):
  a=2*pi*k/56;f=1+(.07 if z<1 else .009)*cos(8*a);add(V((rx*cos(a)*f+.07*(z-1),y+ry*sin(a)*f,z)),pair('core','mantle',min(1,max(0,(z-.9)/.62))),0)
 if j:stitch(56)
# Raised chromatophore clusters follow the mantle cross-sections.
random.seed(12)
for j in [11,12,13,14,15]:
 z,rx,ry,y=profile[j]
 for n in range(14):
  a=2*pi*(n+.5*(j%2)+random.uniform(-.17,.17))/14
  if sin(a)<-.6 and j<13:continue
  r=random.uniform(.021,.065)*(1 if j<15 else .61)
  f=1+.009*cos(8*a)
  pos=V((rx*cos(a)*f+.07*(z-1),y+ry*sin(a)*f,z))
  normal=V((cos(a),sin(a),[0,.24,.5,1,2][j-11])).normalized()
  egg(pos-normal*r*.54,(r,r,r),'mantle',2 if n%3==0 else 7,9,6)
for sign in [-1,1]:
 x=.42*sign+.04;z=1.55
 egg((x,-.409,z),(.33,.266,.316),'mantle',0)
 egg((x,-.563,z),(.265,.187,.249),'mantle',3)
 egg((x,-.615,z),(.241,.19,.218),'mantle',4,32,18)
 egg((x-.04,-.752,z+.008),(.165,.074,.098),'mantle',5,32,16,-.08*sign)
 egg((x-.094,-.818,z+.049),(.034,.019,.032),'mantle',6,12,8)
 egg((x+.026,-.823,z+.007),(.012,.011,.012),'mantle',6,10,6)
 egg((x+.021*sign,-.519,z+.184),(.257,.155,.093),'mantle',0,22,10,.19*sign)
# Paired, recessed cups. The lip and the cavity share the same weights as the arm.
def cup(p,u,v,tangent,r,w):
 for j,(h,rad) in enumerate([(-.48,.72),(.03,1),(.33,.98),(.42,.76),(.14,.58),(.09,.02)]):
  for k in range(9):
   a=2*pi*k/9;add(p+r*(u*h+rad*(v*cos(a)+tangent*sin(a))),w,2 if j<4 else 3)
  if j:stitch(9)
for i,c in enumerate(curves):
 count=64; N=20
 normal=V((0,-.92,-.39)) if i in (0,1,4,5,6,7) else V((0,-.5,-1))
 for j in range(count+1):
  t=j/count;p=point(c,t);tangent=(point(c,t+.001)-point(c,t-.001)).normalized();normal=(normal-tangent*normal.dot(tangent)).normalized();side=tangent.cross(normal)
  r=.277*(1-t)**1.24+.019+.03*math.exp(-((t-.22)/.11)**2)
  key=[0,.12,.32,.55,.74,.91];a=min(4,max(k for k in range(5) if t>=key[k]));f=min(1,(t-key[a])/(key[a+1]-key[a]));f=f*f*(3-2*f)
  w=pair('core' if a==0 else f'a{i}_{a-1}',f'a{i}_{a}',f)
  for k in range(N):
   angle=2*pi*k/N;add(p+r*(normal*cos(angle)+side*sin(angle)),w,1 if cos(angle)>.5 else 0)
  if j:stitch(N)
  if j>=12 and j<55 and j%(4 if j<32 else 3)==0:
   for s in [-1,1]:
    u=normal*cos(.39)+s*side*sin(.39);v=tangent.cross(u)
    # Emit cups after the arm so stitching stays local.
    if 'cups' not in globals():cups=[]
    cups.append((p+r*u,u,v,tangent,r*.32,w))
 egg(point(c,1),(.019,.019,.019),w,0,9,6)
for args in cups:cup(*args)
mesh=bpy.data.meshes.new('Clementine');mesh.from_pydata(verts,[],faces);mesh.update();obj=bpy.data.objects.new('Clementine',mesh);scene.collection.objects.link(obj);obj.parent=actor
uv=mesh.uv_layers.new(name='Finish');palette=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
for i,k in enumerate(tags):palette.data[i].color=(*colors[k],1)
for face in mesh.polygons:
 face.use_smooth=True
 for i in face.loop_indices:uv.data[i].uv=(tags[mesh.loops[i].vertex_index]/8,.5)
for b in rig.bones:
 g=obj.vertex_groups.new(name=b.name)
 for i,w in enumerate(weights):
  if w.get(b.name,0)>0:g.add([i],w[b.name],'REPLACE')
mod=obj.modifiers.new('Tide','ARMATURE');mod.object=actor;mod.use_deform_preserve_volume=True
for frame in range(0,145,3):
 t=2*pi*frame/144
 def rotate(n,axis,angle):
  b=actor.pose.bones[n];b.rotation_mode='QUATERNION';b.rotation_quaternion=Q(rig.bones[n].matrix_local.to_3x3().inverted()@V(axis),radians(angle));b.keyframe_insert(data_path='rotation_quaternion',frame=frame)
 rotate('core',(0,0,1),-7+6*sin(t));rotate('mantle',(0,1,0),-9+7*sin(t+.35))
 for i,c in enumerate(curves):
  phase=t+i*1.23;axis=(point(c,.30)-point(c,.12)).normalized();s=1 if i%2 else -1
  rotate(f'a{i}_0',axis,-s*(75 if i<2 else 34)*cos(phase-1.23))
  rotate(f'a{i}_1',axis,s*(150 if i<2 else 68)*cos(phase-1.23))
  rotate(f'a{i}_2',axis,-s*(70 if i<2 else 27)*cos(phase-1.23))
  rotate(f'a{i}_3',(0,1,0),s*11*sin(phase))
  rotate(f'a{i}_4',(0,1,0),s*22*sin(phase-.9))
scene.frame_set(0);actor.animation_data.action.name='Tide'
mat=bpy.data.materials.new('Citrus');mat.use_nodes=True;obj.data.materials.append(mat);nodes=mat.node_tree.nodes;bs=nodes.get('Principled BSDF');attr=nodes.new('ShaderNodeVertexColor');attr.layer_name='Pigment';mat.node_tree.links.new(attr.outputs[0],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.28
scene.world=bpy.data.worlds.new('Lagoon');scene.world.use_nodes=True;scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.016,.075,.11,1)
def aim(o,pos):o.rotation_euler=(V(pos)-o.location).to_track_quat('-Z','Y').to_euler()
for loc,power,color,r in [((-3,-4,6),610,(1,.76,.54),4),((2,2,4),980,(.4,.86,1),3),((4,-3,1),170,(1,.42,.31),2)]:
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.color=color;o.data.shape='DISK';o.data.size=r;aim(o,(0,0,1.2))
bpy.ops.object.camera_add(location=(0,-9,3.1));scene.camera=bpy.context.object;aim(scene.camera,(0,0,1.32));scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=6.2
scene.render.engine='CYCLES';scene.cycles.samples=6;scene.cycles.use_denoising=True;scene.render.resolution_x=1100;scene.render.resolution_y=660;scene.render.resolution_percentage=100;scene.render.filepath=str(out/'isolated.png');scene.render.image_settings.file_format='PNG'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'octopus.blend'),compress=True);bpy.ops.render.render(write_still=True)
print('source',len(verts),len(faces),len(rig.bones))

# Export from the saved file at the clip's first frame: skinned mesh and rig, no materials or colours.
bpy.ops.wm.open_mainfile(filepath=str(out/'octopus.blend'))
bpy.context.scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.context.scene.objects:obj.select_set(obj.type in ('MESH','ARMATURE'))
bpy.ops.export_scene.gltf(filepath=str(out/'reef.gltf'),use_selection=True,export_format='GLTF_SEPARATE',export_animations=True,export_animation_mode='ACTIVE_ACTIONS',export_frame_step=3,export_yup=True,export_materials='NONE',export_vertex_color='NONE')
j=json.loads((out/'reef.gltf').read_text());buf=j['buffers'][0];buf['uri']='data:application/octet-stream;base64,'+base64.b64encode((out/buf['uri']).read_bytes()).decode();j['asset'].pop('generator',None);j['asset']['copyright']='CC0-1.0'
path=pathlib.Path(__file__).resolve().parents[1]/'reef.gltf.json';path.write_text(json.dumps(j,separators=(',',':'))+'\n')
print('reef',path.stat().st_size,len(j['animations']),len(j['skins'][0]['joints']),j['accessors'][0]['count'])
