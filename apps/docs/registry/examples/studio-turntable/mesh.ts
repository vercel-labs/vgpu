import model from './flacon.gltf.json';

/** This export has one packed, indexed triangle list per part, all in world space. */
export function studioMesh() {
  const bytes = Uint8Array.from(atob(model.buffers[0]!.uri.split(',')[1]!), (c) => c.charCodeAt(0));
  function data(id: number) {
    const a = model.accessors[id]!;
    const offset = model.bufferViews[a.bufferView]!.byteOffset ?? 0;
    if (a.type === 'VEC3' && a.componentType === 5126) return new Float32Array(bytes.buffer, offset, a.count * 3);
    if (a.type === 'SCALAR' && a.componentType === 5123) return new Uint16Array(bytes.buffer, offset, a.count);
    throw new Error('Unexpected flacon attribute');
  }
  const vertices: number[] = [],
    indices: number[] = [];
  const parts: Record<string, number> = { Velvet: 0, Piping: 1, Flacon: 2, Stopper: 3, Collar: 4, Fillet: 4 };
  for (const mesh of model.meshes) {
    const base = vertices.length / 7;
    const p = mesh.primitives[0]!;
    const points = data(p.attributes.POSITION),
      normals = data(p.attributes.NORMAL);
    for (let i = 0; i < points.length; i += 3) {
      // Metres to studio decimetres.
      vertices.push(
        points[i]! * 10,
        points[i + 1]! * 10,
        points[i + 2]! * 10,
        normals[i]!,
        normals[i + 1]!,
        normals[i + 2]!,
        parts[mesh.name]!,
      );
    }
    for (const index of data(p.indices)) indices.push(base + index);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}
