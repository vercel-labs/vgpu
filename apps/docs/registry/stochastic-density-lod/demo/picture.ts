import { draw, geometry, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { columns, compact, count, far, near } from './field';
import shader from './field.wgsl';

export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const ids = new Float32Array(count);
  const plants = geometry(gpu, {
    vertexCount: 9,
    buffers: [{ data: ids, stepMode: 'instance', attributes: { plant: 'float32' } }],
  });
  const field = draw(gpu, { shader, geometry: plants, depth: false, blend: 'alpha' });
  let previous = -1;
  let instances = 0;
  return {
    encode(frame: Frame, out: Target | Surface, retreat: number, enabled = true) {
      const selection = enabled ? retreat : -2;
      if (selection !== previous) {
        instances = compact(ids, retreat, enabled);
        plants.buffers[0]!.write(ids.subarray(0, instances));
        previous = selection;
      }
      field.set({ view: { aspect: out.size[0] / out.size[1], retreat, enabled: Number(enabled), columns, near, far } });
      frame.pass({ target: out, clear: [0.027, 0.114, 0.14, 1] }, (pass) => pass.draw(field, { instances }));
      return instances;
    },
    dispose() {
      field.dispose();
      plants.destroy();
    },
  };
}
