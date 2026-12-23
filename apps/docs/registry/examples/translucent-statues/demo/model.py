"""Packs a scan for the translucent-statues example: a detailed mesh to draw and a coarse one to bake on.

Run it once per statue, with Blender 5.2 and the scan's OBJ file, unzipped:

    blender -b --factory-startup -P model.py -- eagle  Eagle_custom_Normals.obj eagle.mesh
    blender -b --factory-startup -P model.py -- serpent Glykon.obj               serpent.mesh
    blender -b --factory-startup -P model.py -- goat   GOAT.obj                 goat.mesh

The scans are Oliver Laric's, from https://threedscans.com. The addresses are in the README.
The packed files go in apps/docs/public/models/translucent-statues.
"""
import gzip
import json
import math
import struct
import sys

import bmesh
import bpy
import numpy as np

# Height of each statue in scene units, chosen so they fill the frame alike. All scans have +Y up.
HEIGHTS = {"eagle": 1.6, "serpent": 1.6, "goat": 1.25}
# One centimetre in scene units: every statue is lit as if it were about 55 cm tall.
CENTIMETRE = 0.029
DETAILED = 280_000
COARSE = 45_000

name, source, target = sys.argv[sys.argv.index("--") + 1:]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=source, forward_axis="Y", up_axis="Z")  # keeps the file's own axes
scan = bpy.context.selected_objects[0]
bpy.context.view_layer.objects.active = scan


def read(mesh, what, attribute, width=3, kind=np.float32):
    values = np.empty(width * len(what), kind)
    what.foreach_get(attribute, values)
    return values.reshape(-1, width)


def modify(thing, modifier, **settings):
    step = thing.modifiers.new("step", modifier)
    for key, value in settings.items():
        setattr(step, key, value)
    bpy.ops.object.modifier_apply(modifier="step")


def copy():
    thing = scan.copy()
    thing.data = scan.data.copy()
    bpy.context.collection.objects.link(thing)
    bpy.ops.object.select_all(action="DESELECT")
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    return thing


# Stand it on y = 0, centred, at the height above.
points = read(scan.data, scan.data.vertices, "co")
low, high = points.min(0), points.max(0)
middle = (low + high) / 2
points = (points - [middle[0], low[1], middle[2]]) * (HEIGHTS[name] / (high[1] - low[1]))
scan.data.vertices.foreach_set("co", points.astype(np.float32).ravel())
scan.data.update()

# Walks need a closed surface: fill what the scanner missed.
edit = bmesh.new()
edit.from_mesh(scan.data)
bmesh.ops.holes_fill(edit, edges=[e for e in edit.edges if e.is_boundary], sides=0)
area = sum(face.calc_area() for face in edit.faces)
edit.to_mesh(scan.data)
edit.free()


def spacing(vertices):
    # A voxel remesh gives about 1.4 vertices per voxel-sized square of surface.
    return math.sqrt(1.4 * area / vertices)


# Even meshes: light is kept at the vertices, so flat parts need as many as folds.
fine = copy()
modify(fine, "REMESH", mode="VOXEL", voxel_size=spacing(DETAILED), adaptivity=0)
modify(fine, "SHRINKWRAP", target=scan, wrap_method="NEAREST_SURFACEPOINT")
modify(fine, "SMOOTH", factor=0.25, iterations=1)
modify(fine, "SHRINKWRAP", target=scan, wrap_method="NEAREST_SURFACEPOINT")
modify(fine, "TRIANGULATE")
# Not pulled onto the scan: that could fold a thin wing or horn flat.
coarse = copy()
modify(coarse, "REMESH", mode="VOXEL", voxel_size=spacing(COARSE), adaptivity=0)
modify(coarse, "TRIANGULATE")


def triangles(thing):
    thing.data.calc_loop_triangles()
    return read(thing.data, thing.data.loop_triangles, "vertices", kind=np.int32).astype(np.int64)


positions, normals = read(fine.data, fine.data.vertices, "co"), read(fine.data, fine.data.vertex_normals, "vector")
proxy = read(coarse.data, coarse.data.vertices, "co")
low = np.minimum(positions.min(0), proxy.min(0))
size = float((np.maximum(positions.max(0), proxy.max(0)) - low).max())
parts, body = [], b""


def add(part, kind, values, count):
    """Column by column, then byte by byte: all lowest bytes first. Gzip likes that better than whole numbers."""
    global body
    raw = values.T.ravel()
    data = np.frombuffer(raw.tobytes(), np.uint8).reshape(-1, raw.itemsize).T.tobytes()
    parts.append({"name": part, "kind": kind, "count": int(count), "bytes": len(data)})
    body += data


def steps(values):
    """Differences from one row to the next, signs folded into the lowest bit."""
    change = np.diff(values, axis=0, prepend=np.zeros((1, values.shape[1]), np.int64))
    return np.where(change >= 0, 2 * change, -2 * change - 1).astype(np.uint32)


def place(values):
    return steps(np.round((values - low) / size * 65535).astype(np.int64))


# Octahedral normals: the sphere folded onto a square.
flat = normals / np.abs(normals).sum(1, keepdims=True)
sign = np.where(flat[:, :2] >= 0, 1, -1)
folded = np.where(flat[:, 2:3] < 0, (1 - np.abs(flat[:, 1::-1])) * sign, flat[:, :2])

faces, proxy_faces = triangles(fine), triangles(coarse)
add("positions", "position", place(positions), len(positions))
add("normals", "normal", np.round(folded * 32767).astype(np.int16), len(normals))
add("indices", "index", steps(faces), 3 * len(faces))
add("proxyPositions", "position", place(proxy), len(proxy))
add("proxyIndices", "index", steps(proxy_faces), 3 * len(proxy_faces))
head = json.dumps({"lo": low.tolist(), "size": size, "centimetre": CENTIMETRE, "parts": parts}).encode()
packed = gzip.compress(b"SSS1" + struct.pack("<I", len(head)) + head + body, 9, mtime=0)
with open(target, "wb") as file:
    file.write(packed)
print(f"{name}: {len(positions)} and {len(proxy)} vertices, {len(packed) / 1e6:.1f} MB")
