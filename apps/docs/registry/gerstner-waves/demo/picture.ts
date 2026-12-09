/**
 * What the Gerstner demo draws, shared by `render.ts` (the PNGs and the frame time) and by
 * `../render-thumbnail.ts` (the preview): a 256 x 256 grid of particles over 40 m x 40 m, displaced by
 * the primitive and coloured by height, seen from (0, 9, 22) looking at the origin.
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` import) and imports the result.
 */
import { draw, target, type Gpu, type Target } from 'vgpu';

import { DEFAULT_WAVES, gerstnerUniform } from '../gerstner';
import particlesShader from './particles.wgsl';

export { DEFAULT_WAVES, gerstnerUniform };

export const GRID = 256;
export const POINT_SIZE = 0.12;
/** Linear colour of the empty background; the sRGB target encodes it on write. */
export const BACKGROUND: [number, number, number, number] = [0.002, 0.006, 0.016, 1];

type Vec3 = [number, number, number];

/** Column-major view-projection for eye (0, 9, 22) looking at the origin, 45 degree vertical fov. */
export function viewProjection(aspect: number): Float32Array {
  const eye: Vec3 = [0, 9, 22];
  const centre: Vec3 = [0, 0, 0];
  const up: Vec3 = [0, 1, 0];
  const near = 0.1;
  const far = 200;

  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = (a: Vec3): Vec3 => {
    const length = Math.hypot(...a);
    return [a[0] / length, a[1] / length, a[2] / length];
  };

  const zAxis = normalize(sub(eye, centre));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1,
  ];

  const f = 1 / Math.tan((45 * Math.PI) / 180 / 2);
  // WebGPU clip space: z in [0, 1], right-handed view space looking down -z.
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ];

  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + row]! * view[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** An `rgba8unorm-srgb` target: it stores the shader's linear output as sRGB; reading it gives encoded bytes. */
export function createParticleTarget(gpu: Gpu, size: readonly [number, number]): Target {
  return target(gpu, { size, format: 'rgba8unorm-srgb', clearColor: BACKGROUND });
}

export interface ParticleSea {
  /** Draws the sea at `time` seconds into `output`, clearing it first. */
  render(output: Target, time: number): void;
  dispose(): void;
}

/** The particle sea for pictures of aspect ratio `aspect`. */
export function createParticleSea(gpu: Gpu, aspect: number): ParticleSea {
  const particles = draw(gpu, { shader: particlesShader, vertices: 6, instances: GRID * GRID, label: 'gerstner-particles' });
  particles.set({
    waves: gerstnerUniform({ waves: DEFAULT_WAVES }),
    particles: { viewProjection: viewProjection(aspect), time: 0, pointSize: POINT_SIZE },
  });
  return {
    render(output, time) {
      particles.set({ particles: { viewProjection: viewProjection(aspect), time, pointSize: POINT_SIZE } });
      particles.draw(output);
    },
    dispose: () => particles.dispose(),
  };
}
