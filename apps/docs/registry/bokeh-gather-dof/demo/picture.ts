import { effect, target, type Gpu, type Frame, type Target, type Surface } from 'vgpu';
import { createBokehGatherDof } from '../bokeh-gather-dof';
import lights from './lights.wgsl';
import display from './display.wgsl';

export async function createPicture(gpu: Gpu, output: Target | Surface, aperture = 2) {
  const make = () => target(gpu, { size: output.size, format: 'rgba16float' });
  const color = make(), depth = make(), image = make();
  const radiance = effect(gpu, lights), distance = effect(gpu, lights);
  const dof = createBokehGatherDof(gpu, { size: output.size, focusDistance: 0.85, aperture, blades: 7 });
  const present = effect(gpu, display);
  return {
    encode(frame: Frame, current: Target | Surface, time: number) {
      const size = current.size;
      if (size.some((n,i) => n !== color.size[i])) {
        for (const t of [color, depth, image]) t.resize(size);
        dof.resize(size);
      }
      radiance.set({ view: { size, depthOnly: 0 } });
      distance.set({ view: { size, depthOnly: 1 } });
      frame.pass(color, radiance);
      frame.pass(depth, distance);
      dof.set({ focusDistance: 0.85 + 0.37 * (1 - Math.cos(time * 0.65)) });
      dof.encode(frame, color, depth, image);
      present.set({ src: image });
      frame.pass(current, present);
    },
    dispose() {
      for (const e of [present, distance, radiance, dof]) e.dispose();
      for (const t of [color, depth, image]) (t as Target & { destroy(): void }).destroy();
    },
  };
}
