import model from './patio.gltf.json';

// Fixed export contract: POSITION and _SURFACE interleaved, then unsigned short indices.
export function patioMesh() {
  const bytes = Uint8Array.from(atob(model.buffers[0]!.uri.split(',')[1]!), (c) => c.charCodeAt(0));
  const offset = model.bufferViews[0]!.byteLength;
  return {
    vertices: new Float32Array(bytes.buffer, 0, offset / 4),
    indices: new Uint16Array(bytes.buffer, offset),
  };
}
