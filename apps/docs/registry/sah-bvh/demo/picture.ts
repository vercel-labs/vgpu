import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { effect, storage, type StorageBuffer, type Frame, type Gpu, type Target } from 'vgpu';
import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh';
import shader from './heat.wgsl';

export const TIME = 0;

// A fluted torus knot, sampled in cylindrical coordinates.
export function knot(rings = 300, sides = 24) {
  const positions = new Float32Array(rings * sides * 3);
  const indices = new Uint32Array(rings * sides * 6);
  for (let i = 0; i < rings; i++) {
    const t = (2 * Math.PI * i) / rings;
    for (let j = 0; j < sides; j++) {
      const u = (2 * Math.PI * j) / sides;
      const r = 0.31 + 0.03 * Math.cos(7 * u + 18 * t);
      const radius = 1 + 0.47 * Math.cos(3 * t) + r * Math.cos(u);
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = (a + sides) % (rings * sides);
      const d = (b + sides) % (rings * sides);
      positions.set(
        [radius * Math.sin(2 * t), radius * Math.cos(2 * t), 0.52 * Math.sin(3 * t) + r * Math.sin(u)],
        3 * a,
      );
      indices.set([a, b, c, b, d, c], 6 * a);
    }
  }
  return { positions, indices };
}

export function createScenePicture(gpu: Gpu) {
  const { positions, indices } = knot();
  const { nodes, order } = buildSahBvh(positions, indices);
  const triangles = packSahBvhTriangles(positions, indices);
  const buffers: (StorageBuffer & { destroy?: () => void })[] = [];
  function upload(data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>) {
    const buf = storage(gpu, data.byteLength, 'read');
    buffers.push(buf);
    buf.write(data);
    return buf;
  }
  const view = effect(gpu, shader, {
    label: 'sah-bvh-heat',
    set: { nodes: upload(nodes), order: upload(order), triangles: upload(triangles) },
  });
  return {
    encode(frame: Frame, output: Target, time: number, orbit: PageOrbitView = NO_ORBIT) {
      view.set({ camera: { orbit: [orbit.yaw, orbit.pitch, orbit.zoom], size: [output.size[0], output.size[1]], time } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      for (const buf of buffers) buf.destroy?.();
    },
  };
}
