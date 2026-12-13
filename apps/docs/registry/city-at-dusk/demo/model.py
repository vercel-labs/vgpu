"""Run in an empty background session with -- <output directory> <editable source>."""
import base64
import json
import struct
import sys
from pathlib import Path

import bpy

out, source = map(Path, sys.argv[sys.argv.index('--') + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
# Four rectangular solids per piece, in a unit lot. (width, depth, bottom,
# top, centre x, centre y). Shared topology lets one indexed draw mix styles.
styles = {
    'spire': [(1,1,0,.54),(.79,.76,.54,.78),(.44,.48,.78,.89),(.04,.04,.89,1)],
    'loft': [(1,1,0,.91),(.97,.97,.91,.94),(.36,.48,.94,1,-.2),(.17,.22,.94,.99,.24)],
    'fork': [(1,1,0,.32),(.39,.87,.32,1,-.25),(.39,.87,.32,.85,.25),(.24,.42,.66,.72)],
    'clock': [(.94,.89,0,.65),(.99,.96,.65,.69),(.61,.64,.69,.94),(.37,.4,.94,1)],
    'terrace': [(1,1,0,.29),(.83,1,.29,.62,-.085),(.64,.85,.62,.86,-.18),(.41,.56,.86,1,-.25)],
    'needle': [(.8,.85,0,.77),(.88,.94,.77,.82),(.28,.48,.82,.91),(.055,.055,.91,1,.07)],
    'arcade': [(1,1,0,.13),(.9,.73,.13,.91),(.98,.85,.91,.95),(.45,.59,.95,1)],
    'plant': [(1,1,0,.88),(.52,.3,.88,.98,0,.21),(.29,.32,.88,1,-.21,-.19),(.19,.32,.88,.97,.16,-.19)],
    'fin': [(.73,.94,0,.88),(.14,.99,0,1,-.42),(.14,.99,0,1,.42),(.75,.33,.88,.93)],
    'setback': [(1,1,0,.67),(.68,.8,.67,.9,.12),(.31,.45,.9,1,.2),(.23,.22,.67,.78,-.36)],
    'bridge': [(1,1,.66,.75),(.044,.91,0,.66,-.46),(.044,.91,0,.66,.46),(1,.8,.75,.8)],
    'plaza': [(1,1,0,.97),(.6,.83,.97,1),(.7,.06,.97,1,0,.46),(.7,.06,.97,1,0,-.46)],
}
blob = bytearray()
views, accessors, meshes, nodes = [], [], [], []
for index, (name, parts) in enumerate(styles.items()):
    verts, faces = [], []
    for w,d,b,t,*offset in parts:
        x,y = (offset+[0,0])[:2]
        k = len(verts)
        verts.extend((x+i*w/2,y+j*d/2,z) for z in (b,t) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1)))
        for quad in [(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]:
            a,c,e,f = (k+j for j in quad)
            faces.extend([(a,c,e),(a,e,f)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.location=(index%4*1.5,index//4*1.5,0)
    if not index:
        indices = [v for p in mesh.polygons for v in p.vertices]
        blob.extend(struct.pack('<144H',*indices))
        views.append(dict(buffer=0,byteLength=len(blob),target=34963))
        accessors.append(dict(bufferView=0,componentType=5123,count=144,type='SCALAR'))
    points = [(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
    views.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(points)*12,target=34962))
    for p in points:
        blob.extend(struct.pack('<3f',*p))
    accessors.append(dict(bufferView=index+1,componentType=5126,count=len(points),type='VEC3',
                          min=list(map(min,zip(*points))),max=list(map(max,zip(*points)))))
    meshes.append(dict(name=name,primitives=[dict(attributes=dict(POSITION=index+1),indices=0)]))
    nodes.append(dict(mesh=index,translation=[obj.location.x,0,-obj.location.y]))
uri='data:application/octet-stream;base64,'+base64.b64encode(blob).decode()
model=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=nodes,
           meshes=meshes,accessors=accessors,bufferViews=views,buffers=[dict(byteLength=len(blob),uri=uri)])
(out/'district.gltf.json').write_text(json.dumps(model,separators=(',',':'))+'\n')
bpy.ops.wm.save_as_mainfile(filepath=str(source))
print('pieces',len(meshes),'vertices',len(meshes)*32,'triangles',len(meshes)*48,'bytes',len(blob))
