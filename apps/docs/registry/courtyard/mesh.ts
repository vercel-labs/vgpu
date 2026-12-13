import model from './patio.gltf.json';

// This export uses linked glTF meshes with a flat list of orthogonal, scaled
// transforms. Bake those transforms once into one indexed draw for both passes.
export function patioMesh() {
  const buffer = Uint8Array.from(atob(model.buffers[0]!.uri.split(',')[1]!), (c) => c.charCodeAt(0)).buffer;
  const parts = model.meshes.map(({ primitives }) => {
    const { attributes, indices } = primitives[0]!;
    const data = (i: number) => model.bufferViews[model.accessors[i]!.bufferView]!;
    const position = data(attributes.POSITION),
      normal = data(attributes.NORMAL),
      triangles = data(indices);
    return {
      xyz: new Float32Array(buffer, position.byteOffset, position.byteLength / 4),
      normals: new Float32Array(buffer, normal.byteOffset, normal.byteLength / 4),
      indices: new Uint16Array(buffer, triangles.byteOffset, triangles.byteLength / 2),
    };
  });
  let vertexCount = 0,
    indexCount = 0;
  for (const node of model.nodes) {
    const part = parts[node.mesh]!;
    vertexCount += part.xyz.length / 3;
    indexCount += part.indices.length;
  }
  const vertices = new ArrayBuffer(vertexCount * 20);
  const floats = new Float32Array(vertices),
    bytes = new Int8Array(vertices);
  const indices = new Uint32Array(indexCount);
  let base = 0,
    cursor = 0;
  for (const { mesh, matrix: m, extras } of model.nodes) {
    const part = parts[mesh]!;
    // For rotation times scale, inverse transpose divides each column by its squared length.
    const inverse = [0, 4, 8].map((k) => 1 / (m[k]! ** 2 + m[k + 1]! ** 2 + m[k + 2]! ** 2));
    for (let i = 0; i < part.xyz.length; i += 3) {
      const j = (base + i / 3) * 5;
      const normal = [0, 0, 0];
      for (let row = 0; row < 3; row++) {
        let p = m[12 + row]!,
          n = 0;
        for (let col = 0; col < 3; col++) {
          const a = m[row + 4 * col]!;
          p += a * part.xyz[i + col]!;
          n += a * inverse[col]! * part.normals[i + col]!;
        }
        floats[j + row] = p;
        normal[row] = n;
      }
      floats[j + 3] = extras.surface;
      const scale = 127 / Math.hypot(...normal);
      for (let k = 0; k < 3; k++) bytes[4 * j + 16 + k] = Math.round(normal[k]! * scale);
    }
    for (const index of part.indices) indices[cursor++] = base + index;
    base += part.xyz.length / 3;
  }
  return { vertices, indices };
}
