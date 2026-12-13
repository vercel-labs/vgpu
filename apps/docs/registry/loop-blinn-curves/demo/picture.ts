import { effect, target, type Gpu, type Frame, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createLoopBlinnFill } from '../fill';
import type { LoopBlinnPoint } from '../loop-blinn-curves';
import shader from './study.wgsl';
export const TIME = 0;
export function createStudyPicture(gpu: Gpu) {
  const paths = Array.from({ length: 18 }, (_, i) => {
    const angle = (i * Math.PI) / 9;
    function p(x: number, y: number): LoopBlinnPoint {
      return [
        0.5 + (x * Math.cos(angle) - y * Math.sin(angle)) * 0.5625,
        0.5 + x * Math.sin(angle) + y * Math.cos(angle),
      ];
    }
    if (i % 3 === 0) return [[p(0.07, 0), p(0.48, -0.36), p(0.61, 0.095), p(0.07, 0)]];
    return [
      [p(0.07, 0), p(0.13, -0.15), p(0.42, -0.18), p(0.45, 0.06)],
      [p(0.45, 0.06), p(0.32, -0.13), p(0.07, 0)],
    ];
  });
  const fill = createLoopBlinnFill(gpu, paths);
  const mask = target(gpu, { size: [1, 1], format: 'rgba16float' });
  const ink = effect(gpu, shader, { set: { mask } });
  return {
    encode(frame: Frame, output: Target, time: number) {
      if (mask.size[0] !== output.size[0] || mask.size[1] !== output.size[1]) mask.resize(output.size);
      // Keep the 16:9 design circular even when the page is portrait.
      const ratio = (output.size[0] / output.size[1]) * 0.5625;
      fill.shape.set({ viewport: { scale: [Math.min(1, 1 / ratio), Math.min(1, ratio)] } });
      frame.pass(mask, (pass) => pass.draw(fill.shape));
      ink.set({ study: { size: [...output.size], time, _pad: 0 }, mask });
      frame.pass(output, ink);
    },
    dispose() {
      ink.dispose();
      fill.dispose();
      releaseTarget(mask);
    },
  };
}
