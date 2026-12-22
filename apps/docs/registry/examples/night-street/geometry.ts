import asset from './street.gltf.json';

/** Fixed export profile: one identity mesh, indexed triangles, metres, glTF Y up. */
export function streetGeometry() {
  const buffer = Uint8Array.from(atob(asset.buffers[0]!.uri.split(',')[1]!), c => c.charCodeAt(0)).buffer;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const part of asset.meshes[0]!.primitives) {
    const position = asset.accessors[part.attributes.POSITION]!;
    const index = asset.accessors[part.indices]!;
    if (position.componentType !== 5126 || index.componentType !== 5123 || index.count % 3) throw Error('Unexpected street layout');
    const points = new Float32Array(buffer,asset.bufferViews[position.bufferView]!.byteOffset,position.count*3);
    const faces = new Uint16Array(buffer,asset.bufferViews[index.bufferView]!.byteOffset,index.count);
    const offset = vertices.length/4;
    for (let i = 0; i < points.length; i += 3) vertices.push(points[i]!,points[i+1]!,points[i+2]!,part.material);
    for (const i of faces) indices.push(offset+i);
  }
  return { vertices:new Float32Array(vertices), indices:new Uint16Array(indices) };
}
