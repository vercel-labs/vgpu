"""Run from repository root in a clean background scene; metre-long local X, Z up."""
import bpy, math, json, base64, struct
from pathlib import Path

out = Path('.context/work/reef')
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
for shark in (False, True):
    name = 'grey' if shark else 'fusilier'
    verts, faces = [], []
    def fin(*points):
        faces.append(tuple(range(len(verts),len(verts)+len(points))))
        verts.extend(points)
    # Six rings, broad at the gill plate, pinched caudal peduncle.
    rings = [(-.36,.018),(-.21,.068),(-.03,.125),(.16,.139),(.31,.10),(.41,.047),(.45,.009)]
    for j,(x,r) in enumerate(rings):
        for k in range(8):
            t=math.pi*k/4
            verts.append((x,.48*r*math.cos(t),r*math.sin(t)*(.62 if shark else 1)+.018*x))
            a=j*8+k
            b=j*8+(k+1)%8
            if j: faces.append((a-8,b-8,b,a))
    faces.extend([tuple(reversed(range(8))),tuple(range(48,56))])
    for side in [-1,1]:
        fin((-.285,0,.009*side),(-.55,0,side*(.235 if shark and side>0 else .145)),(-.43,0,0),(-.34,0,-.012*side))
        fin((.16,.057*side,-.005),(-.084,side*(.32 if shark else .116),-.064),(.084,.035*side,-.054))
    fin((.12,0,.068),(-.068,0,.245 if shark else .177),(-.16,0,.049))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    for f in mesh.polygons: f.use_smooth=True
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    glb=out/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(glb.resolve()),use_selection=True,export_format='GLB',export_materials='NONE')
    obj.select_set(False)
    raw=glb.read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+length])
    doc['asset']={'version':'2.0'}
    doc['buffers'][0]['uri']='data:application/octet-stream;base64,'+base64.b64encode(raw[28+length:]).decode()
    path=Path(__file__).resolve().parents[1]/(name+'.gltf.json')
    path.write_text(json.dumps(doc,separators=(',',':'))+'\n')
    print(name,path.stat().st_size,[(a['type'],a['count'],a['componentType']) for a in doc['accessors']])
bpy.ops.wm.save_as_mainfile(filepath=str((out/'school.blend').resolve()))
