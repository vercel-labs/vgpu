/**
 * What the pyramid-bloom demo draws, shared by `render.ts` (the PNGs and the frame times) and by
 * `../render-thumbnail.ts` (the preview): the particle ocean of the gerstner-waves demo (same camera)
 * drawn into an `rgba16float` target, then through the pyramid bloom into an `rgba8unorm-srgb` one.
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` imports) and imports the result.
 */
import { draw, target, type Gpu, type Target } from 'vgpu';

import { DEFAULT_WAVES, gerstnerUniform } from '../../gerstner-waves/gerstner';
import { viewProjection } from '../../gerstner-waves/demo/picture';
import { createPyramidBloom } from '../pyramid-bloom';
import sceneShader from './scene.wgsl';

export const POINT_SIZE = 0.12;
export const PEAK = 8;
export const CAPTURE_TIME = 1.5;
export const INTENSITY_ON = 0.15;
const GRID = 256;
// Linear colour of the empty background, as in the gerstner-waves demo.
const BACKGROUND: [number, number, number, number] = [0.002, 0.006, 0.016, 1];

/** An `rgba8unorm-srgb` target: it clamps to 1 and stores the shader's linear output as sRGB; reading it gives encoded bytes. */
export function createBloomOutput(gpu: Gpu, size: readonly [number, number]): Target {
  return target(gpu, { size, format: 'rgba8unorm-srgb', label: 'pyramid-bloom-demo-output' });
}

export interface BloomPicture {
  /** The `rgba16float` target the particles are drawn into. */
  readonly scene: Target;
  readonly particles: ReturnType<typeof draw>;
  readonly bloom: ReturnType<typeof createPyramidBloom>;
  setTime(time: number): void;
  dispose(): void;
}

export function createBloomPicture(gpu: Gpu, size: readonly [number, number]): BloomPicture {
  const scene = target(gpu, { size, format: 'rgba16float', clearColor: BACKGROUND, label: 'pyramid-bloom-demo-scene' });
  const particles = draw(gpu, {
    shader: sceneShader,
    vertices: 6,
    instances: GRID * GRID,
    label: 'pyramid-bloom-demo-particles',
  });
  particles.set({ waves: gerstnerUniform({ waves: DEFAULT_WAVES }) });
  const camera = viewProjection(size[0] / size[1]);
  const bloom = createPyramidBloom(gpu, { size });
  return {
    scene,
    particles,
    bloom,
    setTime: (time) =>
      particles.set({ particles: { viewProjection: camera, time, pointSize: POINT_SIZE, peak: PEAK } }),
    dispose() {
      bloom.dispose();
      particles.dispose();
    },
  };
}
