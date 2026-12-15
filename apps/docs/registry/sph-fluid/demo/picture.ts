import { draw, type Frame, type Gpu, type Target } from 'vgpu';
import { createSphFluid } from '../sph-fluid';
import shader from './particles.wgsl';

export const TIME = 0;
const dt = 1 / 120;

export async function createSphPicture(gpu: Gpu) {
  // Two sloping columns with a slight offset so the splash curls on impact.
  const positions: number[] = [];
  const velocities: number[] = [];
  for (const side of [-1, 1]) {
    for (let x = 0; x < 29; x++) {
      for (let y = -5; y <= 5; y++) {
        for (let z = -2; z <= 2; z++) {
          if (y * y + 4 * z * z > 26) continue;
          positions.push(
            16 + side * (3.6 + 0.41 * x + 0.075 * Math.sin(13 * x + 5 * y + z)),
            9 + 0.19 * x + y * 0.42 + side * 0.5,
            1 + z * 0.43,
            0,
          );
          velocities.push(-side * (11 + y * 0.13), 2 + 0.1 * x + 0.4 * Math.cos(17 * x + y + z), 0, 0);
        }
      }
    }
  }
  const fluid = await createSphFluid(gpu, {
    positions: new Float32Array(positions),
    velocities: new Float32Array(velocities),
    size: [32, 18, 2],
    radius: 0.85,
    restDensity: 13,
    stiffness: 180,
    viscosity: 1.5,
    gravity: [0, -19, 0],
  });
  const particles = draw(gpu, {
    shader,
    vertices: 6,
    instances: positions.length / 4,
    set: { positions: fluid.positions, velocities: fluid.velocities },
  });
  let last = -dt;
  let elapsed = 0;
  let steps = 0;
  function step(frame: Frame, time: number) {
    elapsed += Math.min(0.05, Math.max(0, time - last));
    last = time;
    if (steps >= 480) {
      fluid.reset();
      steps = 0;
    }
    while (elapsed >= dt) {
      fluid.encode(frame, dt);
      elapsed -= dt;
      steps++;
    }
  }
  return {
    step,
    encode(frame: Frame, output: Target, time: number) {
      step(frame, time);
      particles.set({ aspect: output.size[0] / output.size[1] });
      frame.pass(output, particles);
    },
    dispose() {
      particles.dispose();
      fluid.dispose();
    },
  };
}
