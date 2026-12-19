import { effect, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createSplitSumIbl } from '../../split-sum-ibl/split-sum-ibl';
import studio from './passes/studio.wgsl';
import metal from './passes/metal.wgsl';
import display from './passes/display.wgsl';

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// The same eight parcels leave the casting and return on staggered spiral paths.
export function foundryPose(seconds: number) {
  const t = seconds % 16;
  const phase = (t * Math.PI) / 8;
  const open = ease((t - 4.1) / 2.3);
  const braid = ease((t - 5.5) / 2.7);
  const melt = ease((t - 12.3) / 2.1);
  const drops = [0.51, 0.33, 0.47, 0.26, 0.51, 0.31, 0.23, 0.43].map((size, i) => {
    const a = (i * Math.PI) / 4;
    const gather = ease((t - 0.55 - 0.18 * ((i * 3) % 8)) / 2.35);
    const release = ease((t - 13.2 - 0.1 * (i % 4)) / 2.5);
    const orbit = t < 8 ? gather : release - 1;
    const angle = a + 1.85 * orbit;
    const radius = (1.32 + 0.19 * Math.sin(3 * a + 0.2)) * (t < 8 ? 1 - gather : 1);
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    const z = 0.52 * Math.sin(2 * angle + 0.7) * (t < 8 ? 1 - gather : 1);
    if (t < 8) return [x, y, z, size * (1 - ease((t - 3.25) / 0.8))];

    // Sample a (2,3) torus knot so the beads nucleate inside the finished casting.
    const ring = 1 + 0.54 * Math.cos(3 * a);
    const inside = 1 - release;
    return [
      inside * ring * Math.cos(2 * a) + release * x,
      inside * ring * Math.sin(2 * a) + release * y,
      inside * 0.54 * Math.sin(3 * a) + release * z,
      size * ease((t - 12) / 1.8),
    ];
  });
  return {
    phase,
    drops,
    core: ease((t - 1.45) / 2.05),
    open,
    braid,
    melt,
    heat: ease((t - 3.6) / 2.4) * (1 - ease((t - 7.2) / 2.7)) + 0.65 * Math.sin(melt * Math.PI),
    turn: 0.46 * Math.sin(2 * phase + 0.4) + 0.32 * Math.sin(phase),
    roll:
      0.3 +
      0.32 * Math.sin(phase - 1.2) +
      4.55 * ease((t - 0.45) / 9.3) +
      (2 * Math.PI - 4.55) * ease((t - 12.2) / 3.8),
  };
}

export async function createFoundry(gpu: Gpu) {
  const ibl = await createSplitSumIbl(gpu, { size: 512, levels: 7, samples: 128 });
  const environment = target(gpu, { size: [512, 256], format: 'rgba16float' });
  const lights = effect(gpu, studio, { label: 'foundry-studio' });
  let ready = false;
  const size = [4, 4] as const;
  const hdr = target(gpu, { size, format: 'rgba16float' });
  const bloom = createPyramidBloom(gpu, { size });
  const scene = effect(gpu, metal, {
    label: 'foundry-metal',
    set: {
      prefiltered: ibl.prefiltered,
      dfg: ibl.dfg,
      envSampler: ibl.sampler,
      dfgSampler: ibl.dfgSampler,
    },
  });
  const linear = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  const show = effect(gpu, display, { label: 'foundry-display', set: { linear } });
  return {
    encode(
      frame: Frame,
      output: Target | Surface,
      pose: ReturnType<typeof foundryPose>,
      camera = { yaw: 0, pitch: 0 }
    ) {
      const [width, height] = output.size;
      const fit = Math.min(1, 2048 / Math.max(width, height));
      const size: [number, number] = [
        Math.max(4, Math.round(width * fit)),
        Math.max(4, Math.round(height * fit)),
      ];
      hdr.resize(size);
      bloom.resize(size);
      if (!ready) {
        frame.pass(environment, lights);
        ibl.encode(frame, environment);
        ready = true;
      }
      scene.set({ view: { size, ...pose, ...camera, levels: ibl.levels } });
      frame.pass(hdr, scene);
      bloom.encodeBloom(frame, hdr);
      show.set({ image: hdr, glow: bloom.texture, settings: { scale: bloom.scale, size: [width, height] } });
      frame.pass(output, show);
    },
    dispose() {
      show.dispose();
      scene.dispose();
      lights.dispose();
      ibl.dispose();
      environment.color.destroy();
      bloom.dispose();
      hdr.color.destroy();
    },
  };
}
