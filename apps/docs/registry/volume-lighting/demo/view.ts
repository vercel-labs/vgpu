import { compute, effect, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { createVolumeLighting } from '../volume-lighting';
import puffShader from './puff.wgsl';
import shader from './view.wgsl';

export async function createView(gpu: Gpu) {
  const size = [112, 112, 112] as const;
  const medium = texture(gpu, { kind: '3d', size, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const lighting = await createVolumeLighting(gpu, { medium, origin: [-1.2, -1.2, -1.2], extent: [2.4, 2.4, 2.4], steps: 20,
    sunDirection: [0.75, 0.62, 0.12], sky: [0.10, 0.15, 0.26] });
  const puff = compute(gpu, puffShader, { set: { medium, box: lighting.box } });
  const draw = effect(gpu, shader, { label: 'volume-lighting', set: { box: lighting.box, medium, light: lighting.light, samp: lighting.sampler } });
  return {
    orbit: { pitch: [-1, 1], zoom: [0.6, 1.6] } satisfies PageOrbitOptions,
    encode(frame: Frame, output: Target | Surface, time: number, _delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      puff.set({ puff: { time, glow: 1 + 0.18 * Math.sin(7 * time) * Math.sin(3.1 * time), pad0: 0, pad1: 0 } });
      frame.computePass((pass) => pass.dispatch(puff, 28, 28, 28));
      lighting.encode(frame);
      const [width, height] = output.size;
      draw.set({ view: { size: [width, height], pad: [0, 0], orbit: [orbit.yaw, orbit.pitch, orbit.zoom], pad1: 0 } });
      frame.pass(output, draw);
    },
    dispose() {
      for (const item of [draw, puff, lighting]) item.dispose();
      medium.destroy();
    },
  };
}
