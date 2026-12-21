"""Blender 5.2.3, from the repository root (metre-long local X, Z up):
blender -b --factory-startup --python-exit-code 1 -P apps/docs/registry/examples/reef/demo/model.py
"""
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
    # Stations: x, half beam, back and belly heights. Give the predator a
    # broad, flattened rostrum and let the spine rise into its upper fluke.
    stations = [
        (-.353,.012,.036,-.009), (-.312,.018,.031,-.017),
        (-.25,.023,.035,-.025), (-.17,.034,.045,-.036),
        (-.08,.046,.059,-.047), (.025,.058,.076,-.06),
        (.12,.068,.084,-.073), (.2,.071,.081,-.078),
        (.27,.066,.071,-.072), (.32,.06,.06,-.06),
        (.365,.051,.044,-.04), (.4,.041,.03,-.022),
        (.432,.025,.018,-.008), (.45,.005,.009,.003),
    ] if shark else [
        (-.36,.012,.022,-.022), (-.235,.024,.052,-.049),
        (-.05,.054,.117,-.094), (.135,.064,.129,-.113),
        (.3,.049,.089,-.077), (.414,.022,.033,-.025),
        (.45,.005,.009,-.006),
    ]
    def loft(sections, sides):
        start = len(verts)
        for j, section in enumerate(sections):
            for k in range(sides):
                t = math.tau*k/sides
                verts.append(section(math.cos(t), math.sin(t)))
                a = start+j*sides+k
                b = start+j*sides+(k+1)%sides
                if j:
                    faces.append((a-sides,b-sides,b,a))
        faces.append(tuple(reversed(range(start,start+sides))))
        faces.append(tuple(range(len(verts)-sides,len(verts))))

    loft((lambda c,s: (x,w*c,(top+bottom+s*(top-bottom))/2)
          for x,w,top,bottom in stations), 16 if shark else 8)
    if shark:
        # Swept foils: (height, leading edge, trailing edge, thickness).
        # Reverse the transverse axis for foils growing downwards.
        def foil(*rows):
            direction = 1 if rows[-1][0] > rows[0][0] else -1
            loft((lambda c,s: ((front+back+c*(front-back))/2,direction*w*s,z)
                  for z,front,back,w in rows), 8)
        foil((.046,.118,-.083,.018),(.087,.072,-.061,.014),
             (.145,.017,-.043,.009),(.19,-.026,-.052,.005),(.205,-.052,-.06,.002))
        foil((.024,-.186,-.265,.007),(.056,-.224,-.249,.004),(.074,-.256,-.26,.001))
        foil((-.019,-.176,-.25,.006),(-.057,-.237,-.245,.002))
        foil((.002,-.294,-.414,.014),(.045,-.346,-.438,.011),
             (.09,-.38,-.448,.008),(.155,-.446,-.492,.005),
             (.18,-.48,-.5,.003),(.189,-.493,-.524,.003),(.211,-.544,-.55,.001))
        foil((.01,-.316,-.414,.011),(-.04,-.36,-.416,.008),
             (-.09,-.42,-.45,.005),(-.126,-.481,-.49,.001))
        for side in (-1,1):
            for rows in [
                [(.035,.218,.047,-.032,.015),(.085,.18,.042,-.043,.011),
                 (.155,.117,.012,-.061,.008),(.222,.033,-.032,-.077,.005),
                 (.286,-.068,-.077,-.083,.001)],
                [(.017,-.052,-.132,-.036,.009),(.083,-.139,-.152,-.06,.002)],
            ]:
                loft((lambda c,s: ((front+back+c*(front-back))/2,side*y,z-side*w*s)
                      for y,front,back,z,w in rows), 8)
    else:
        # Thin membranes for the instanced school; the fork reaches well
        # beyond the narrow tail stock, even when viewed at shoal scale.
        for side in (-1,1):
            fin((-.31,0,.014*side),(-.417,0,.087*side),(-.55,0,.153*side),
                (-.45,0,.036*side),(-.418,0,0),(-.31,0,0))
            fin((.2,.043*side,-.009),(.124,.085*side,-.019),
                (-.012,.124*side,-.054),(.104,.051*side,-.044))
        fin((.19,0,.105),(.066,0,.167),(-.016,0,.136),(-.162,0,.087),(-.21,0,.046))
        fin((.016,0,-.085),(-.102,0,-.12),(-.232,0,-.041))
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
