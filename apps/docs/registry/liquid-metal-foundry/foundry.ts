import { effect, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createPyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import metal from './passes/metal.wgsl';
import display from './passes/display.wgsl';

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// Start on the hot, joined rings. Open, cool, fuse, then pierce on the next beat.
export function foundryPose(seconds: number) {
  const t = seconds % 16;
  const phase = (t * Math.PI) / 8;
  return {
    phase,
    spacing: 0.74 + 0.48 * (ease((t - 1) / 3) - ease((t - 7) / 3)),
    punch: 1 - ease((t - 4) / 2.5) + ease((t - 11) / 3.5),
    turn: 0.28 + 0.38 * Math.sin(phase),
  };
}

export function createFoundry(gpu: Gpu) {
  const size = [4, 4] as const;
  const hdr = target(gpu, { size, format: 'rgba16float' });
  const bloom = createPyramidBloom(gpu, { size });
  const scene = effect(gpu, metal, { label: 'foundry-metal' });
  const linear = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  const show = effect(gpu, display, { label: 'foundry-display', set: { linear } });
  return {
    encode(frame: Frame, output: Target | Surface, pose: ReturnType<typeof foundryPose>) {
      const [width, height] = output.size;
      const fit = Math.min(1, 2048 / Math.max(width, height));
      const size: [number, number] = [
        Math.max(4, Math.round(width * fit)),
        Math.max(4, Math.round(height * fit)),
      ];
      hdr.resize(size);
      bloom.resize(size);
      scene.set({ view: { size, ...pose } });
      frame.pass(hdr, scene);
      bloom.encodeBloom(frame, hdr);
      show.set({ image: hdr, glow: bloom.texture, settings: { scale: bloom.scale, size: [width, height] } });
      frame.pass(output, show);
    },
    dispose() {
      show.dispose();
      scene.dispose();
      bloom.dispose();
      hdr.color.destroy();
    },
  };
}
