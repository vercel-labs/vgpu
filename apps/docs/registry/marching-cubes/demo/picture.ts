import { compute, draw, storage, target, type Frame, type Gpu, type StorageBuffer, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createMarchingCubes } from '../marching-cubes';
import fieldShader from './field.wgsl';
import meshShader from './mesh.wgsl';

export async function createMarchingCubesView(gpu: Gpu, output: Target | Surface) {
  const size = [41, 29, 29] as const;
  const samples = size[0] * size[1] * size[2];
  const mesh = await createMarchingCubes(gpu, { size, isoLevel: 0.36 });
  const field = storage(gpu, samples * 4);
  const fill = compute(gpu, fieldShader, { set: { field } });
  const surface = draw(gpu, { shader: meshShader, set: { vertices: mesh.vertices }, depth: { compare: 'less' } });
  const linear = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const present = createPresent(gpu);
  function dispose() {
    present.dispose();
    releaseTarget(linear);
    surface.dispose();
    fill.dispose();
    (field as StorageBuffer & { destroy?: () => void }).destroy?.();
    mesh.dispose();
  }
  try {
    await Promise.all([fill.compile(), surface.compile(linear)]);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    encode(frame: Frame, current: Target | Surface, time: number) {
      const [w, h] = current.size;
      if (linear.size[0] !== w || linear.size[1] !== h) linear.resize(current.size);
      const scale = Math.min(w / 20, h / 12);
      surface.set({ view: { scale: [scale / w, scale / h] } });
      fill.set({ motion: { time } });
      frame.computePass(pass => pass.dispatch(fill, Math.ceil(samples / 64)));
      mesh.encode(frame, field);
      frame.pass({ target: linear, clear: [0.005, 0.008, 0.02, 1] }, pass => {
        pass.draw(surface, { indirect: mesh.indirect });
      });
      present.encode(frame, current, linear);
    },
  };
}
