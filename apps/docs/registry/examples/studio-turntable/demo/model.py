"""Run from the repository root with -b --factory-startup --python-exit-code 1 -P this file."""
import bpy, json, base64, pathlib
from math import sin, cos, tau, copysign

out = pathlib.Path(__file__).resolve().parents[1]
work = pathlib.Path('.context/work/studio').resolve()
work.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# Each section runs around the same vertical axis. Dimensions in decimetres.
def loft(name, profile, ratio=1, power=1, count=96):
    vertices, faces = [], []
    def curve(x):
        return copysign(abs(x)**power, x)
    for row, (z, radius) in enumerate(profile):
        for i in range(count):
            a = tau*i/count
            h = z
            if name in ('Velvet', 'Piping'):
                h += min(1,z*4)*radius**2*(.013*cos(4*a)+.007*sin(7*a)+.004*cos(13*a))
                h += .004*radius**3*sin(19*a)*sin(5*a)
            vertices.append((.1*radius*curve(cos(a)), .1*radius*ratio*curve(sin(a)), .1*h))
            if row:
                j, k = row*count+i, row*count+(i+1)%count
                faces.append((j-count, k-count, k, j))
    faces.extend([tuple(reversed(range(count))), tuple(range(len(vertices)-count,len(vertices)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices)==4
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

loft('Velvet',[(.001,.87),(.045,1.02),(.16,1.16),(.245,1.24),(.265,1.24),(.31,1.19),(.385,1.08),(.45,.9),(.46,.78),(.44,.62),(.41,.52),(.4,.2)],.87,.68,160)
loft('Piping',[(.234,1.23),(.24,1.255),(.254,1.263),(.267,1.255),(.27,1.23)],.87,.68,160)
loft('Flacon',[(.405,.49),(.42,.556),(.455,.59),(.505,.603),(.6,.61),(1.22,.669),(1.32,.665),(1.39,.643),(1.45,.591),(1.49,.52),(1.52,.403),(1.54,.22),(1.56,.177),(1.64,.177)],.58,.64)
loft('Collar',[(1.55,.183),(1.557,.21),(1.573,.218),(1.65,.218),(1.661,.207)],count=64)
loft('Stopper',[(1.644,.273),(1.655,.32),(1.68,.336),(1.887,.366),(1.913,.363),(1.927,.347),(1.935,.291),(1.935,.267),(1.919,.255),(1.919,.055)],.83,.79)
loft('Fillet',[(1.696,.333),(1.699,.344),(1.71,.345),(1.713,.335)],.83,.79)
bpy.ops.wm.save_as_mainfile(filepath=str(work/'flacon.blend'))
bpy.ops.export_scene.gltf(filepath=str(work/'flacon.gltf'), export_format='GLTF_SEPARATE',export_texcoords=False,export_normals=True)
data = json.loads((work/'flacon.gltf').read_text())
buf = data['buffers'][0]
buf['uri'] = 'data:application/octet-stream;base64,'+base64.b64encode((work/buf['uri']).read_bytes()).decode()
data['asset'].pop('generator', None)
(out/'flacon.gltf.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
print([(m['name'],data['accessors'][m['primitives'][0]['indices']]['count']//3) for m in data['meshes']])
