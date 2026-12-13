import { draw, geometry, type Gpu } from 'vgpu';
import { loopBlinnTriangulate, type LoopBlinnSegment } from './loop-blinn-curves';
import shader from './fill.wgsl';

export function createLoopBlinnFill(gpu: Gpu, paths: readonly (readonly LoopBlinnSegment[])[], units = 1) {
  if (!(Number.isFinite(units) && units > 0)) throw new RangeError('units must be positive');
  const vertices = paths.flatMap(loopBlinnTriangulate);
  // A zero-area triangle keeps an empty path drawable without requesting vertex storage.
  const data = new Float32Array(Math.max(3, vertices.length) * 6);
  vertices.forEach((v, i) =>
    data.set([v.position[0] / units, v.position[1] / units, ...v.klm, v.mode], i * 6),
  );
  const mesh = geometry(gpu, {
    buffers: [{ data, stride: 24, attributes: { xy: 'float32x2', field: 'float32x4' } }],
  });
  try {
    const shape = draw(gpu, {
      shader,
      geometry: mesh,
      cull: 'none',
      set: { viewport: { scale: [1, 1] } },
      blend: { color: { src: 'one-minus-dst', dst: 'one-minus-src' } },
    });
    return {
      shape,
      dispose() {
        shape.dispose();
        mesh.destroy();
      },
    };
  } catch (error) {
    mesh.destroy();
    throw error;
  }
}
