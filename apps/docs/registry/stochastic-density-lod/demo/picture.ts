import { draw, geometry, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { columns, compact, count, far, near, type Mode } from './field';
import shader from './field.wgsl';
import landscape from './landscape.wgsl';

export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const ids = new Float32Array(count);
  const plants = geometry(gpu, {
    vertexCount: 12,
    buffers: [{ data: ids, stepMode: 'instance', attributes: { plant: 'float32' } }],
  });
  const valley = draw(gpu, { shader: landscape, vertices: 3, depth: false });
  const field = draw(gpu, { shader, geometry: plants, depth: false, blend: 'alpha' });
  let previousCamera = -1;
  let previousMode: Mode | undefined;
  let instances = 0;
  return {
    encode(frame: Frame, out: Target | Surface, camera: number, mode: Mode = 'Fade', time = 0) {
      if (camera !== previousCamera || mode !== previousMode) {
        instances = compact(ids, camera, mode);
        plants.buffers[0]!.write(ids.subarray(0, instances));
        previousCamera = camera;
        previousMode = mode;
      }
      const [w, h] = out.size;
      const view = { aspect: w / h, camera, time, focal: Math.min(1.65, (1.76 * w) / h) };
      valley.set({ view });
      field.set({ view: { ...view, fade: Number(mode === 'Fade'), columns, near, far } });
      frame.pass({ target: out, clear: [0, 0, 0, 1] }, (pass) => {
        pass.draw(valley);
        pass.draw(field, { instances });
      });
      return instances;
    },
    dispose() {
      valley.dispose();
      field.dispose();
      plants.destroy();
    },
  };
}
