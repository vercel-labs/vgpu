import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import trace from './passes/trace.wgsl';
import finish from './passes/finish.wgsl';

export const defaults = { yaw: 0.16, zoom: 1, samples: 256, sequence: 'Sobol' };

export function createStillLife(gpu: Gpu, size: readonly [number, number]) {
  const make = () => target(gpu, { size, format: 'rgba16float' });
  let history = make();
  let next = make();
  const integrate = effect(gpu, trace);
  const present = effect(gpu, finish);
  let samples = 0;
  const previous = { ...defaults };
  return {
    get samples() { return samples; },
    get hdr() { return history; },
    reset() { samples = 0; },
    resize(dimensions: readonly [number, number]) {
      if (dimensions[0] === history.size[0] && dimensions[1] === history.size[1]) return;
      history.resize(dimensions);
      next.resize(dimensions);
      samples = 0;
    },
    encode(f: Frame, output: Target | Surface, settings = defaults) {
      const { yaw, zoom, sequence } = settings;
      if (previous.yaw !== yaw || previous.zoom !== zoom || previous.sequence !== sequence || samples > settings.samples) {
        samples = 0;
      }
      Object.assign(previous, settings);
      if (samples < settings.samples) {
        integrate.set({ history, view: { index: samples, random: sequence === 'PCG' ? 1 : 0, yaw, zoom } });
        f.pass(next, integrate);
        [history, next] = [next, history];
        samples++;
      }
      present.set({ image: history });
      f.pass(output, present);
    },
    dispose() {
      integrate.dispose();
      present.dispose();
      for (const image of [history, next]) (image as Target & { destroy?: () => void }).destroy?.();
    },
  };
}
