import { draw, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createSphFluid } from '../../sph-fluid/sph-fluid';
import { createImplicitViscosity } from '../implicit-viscosity';
import shader from './pour.wgsl';

const dt = 1 / 120;
export function column() {
  const positions: number[] = [];
  const velocities: number[] = [];
  for (let y = 0; y < 51; y++)
    for (let x = -4; x <= 4; x++)
      for (let z = -3; z <= 3; z++) {
        if (x * x + z * z > 16) continue;
        positions.push(6.1 + 0.06 * y + 0.4 * x, 3 + 0.41 * y, 2 + 0.4 * z, 0);
        velocities.push(2, -8, 0, 0);
      }
  return {
    positions: new Float32Array(positions),
    velocities: new Float32Array(velocities),
    size: [16, 25, 4],
    gravity: [0, -17, 0],
    radius: 0.85,
    restDensity: 14,
    stiffness: 150,
    restitution: 0.08,
    viscosity: 160,
  } as const;
}

export async function createViscosityView(gpu: Gpu, output: Target | Surface) {
  const options = column();
  const explicit = await createSphFluid(gpu, { ...options, viscosity: 2 });
  const implicit = await createSphFluid(gpu, { ...options, viscositySolver: createImplicitViscosity }).catch(
    (error) => {
      explicit.dispose();
      throw error;
    }
  );
  const linear = target(gpu, {
    size: output.size,
    format: 'rgba16float',
    clearColor: [0.006, 0.009, 0.018, 1],
  });
  const present = createPresent(gpu);
  const particles = draw(gpu, {
    shader,
    vertices: 6,
    instances: options.positions.length / 2,
    set: { left: explicit.positions, right: implicit.positions },
  });
  let last = -dt;
  let elapsed = 0;
  let steps = 0;
  function step(f: Frame, time: number) {
    elapsed += Math.min(0.05, Math.max(0, time - last));
    last = time;
    if (steps >= 300) {
      explicit.reset();
      implicit.reset();
      steps = 0;
    }
    while (elapsed + 1e-9 >= dt) {
      explicit.encode(f, dt);
      implicit.encode(f, dt);
      elapsed -= dt;
      steps++;
    }
  }
  return {
    step,
    encode(f: Frame, current: Target | Surface, time: number) {
      step(f, time);
      const [w, h] = current.size;
      if (linear.size[0] !== w || linear.size[1] !== h) linear.resize(current.size);
      particles.set({ aspect: w / h });
      f.pass(linear, particles);
      present.encode(f, current, linear);
    },
    dispose() {
      particles.dispose();
      present.dispose();
      releaseTarget(linear);
      explicit.dispose();
      implicit.dispose();
    },
  };
}
