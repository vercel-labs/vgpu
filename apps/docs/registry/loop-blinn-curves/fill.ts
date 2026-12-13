import { draw, storage, type Gpu } from 'vgpu';
import { loopBlinnTriangulate, type LoopBlinnSegment } from './loop-blinn-curves';
import shader from './fill.wgsl';
export function createFill(gpu: Gpu, paths: readonly (readonly LoopBlinnSegment[])[]) {
  const vertices = paths.flatMap(loopBlinnTriangulate);
  const points = storage(gpu, Math.max(3, vertices.length) * 32, 'read');
  if (vertices.length)
    points.write(new Float32Array(vertices.flatMap((v) => [...v.position, 0, 0, ...v.klm, v.mode])));
  const shape = draw(gpu, {
    shader,
    vertices: vertices.length || 3,
    cull: 'none',
    set: { points, viewport: { scale: [1, 1] } },
    blend: { color: { src: 'one-minus-dst', dst: 'one-minus-src' } },
  });
  return {
    shape,
    dispose() {
      shape.dispose();
      (points as typeof points & { destroy?: () => void }).destroy?.();
    },
  };
}
