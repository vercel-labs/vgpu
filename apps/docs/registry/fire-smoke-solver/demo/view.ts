import { compute, effect, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import ballShader from '../ball.wgsl';
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { createFireSmokeSolver } from '../fire-smoke-solver';
import shader from './view.wgsl';

const STEP = 1 / 60;
const BALL = [0.02, 0.62, 0] as const, RADIUS = 0.15;

export async function createView(gpu: Gpu) {
  const size = [80, 128, 80] as const, cell = 0.0125;
  const solid = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  const mark = compute(gpu, ballShader, { set: { solid, ball: { center: [BALL[0] / cell + 40, BALL[1] / cell, BALL[2] / cell + 40], radius: RADIUS / cell } } });
  const solver = await createFireSmokeSolver(gpu, { size, cell, solid,
    emitters: [{ center: [0, 0.05, 0], radius: [0.13, 0.05, 0.13], fuel: 9, velocity: [0, 0.7, 0], push: 5, scale: 0.06 }],
    gas: { gravity: 7, burnRate: 9, flameLife: 0.085, mixing: 1, expansion: 2.4, smokeYield: 0.6 } });
  const draw = effect(gpu, shader, { label: 'fire-smoke-solver', set: { grid: solver.grid, gas: solver.gas, samp: solver.sampler } });
  let first = true, owed = 0;
  function step(frame: Frame) {
    if (first) frame.computePass((pass) => pass.dispatch(mark, 20, 32, 20));
    first = false;
    solver.encode(frame, STEP);
  }
  return {
    orbit: { pitch: [-0.35, 1], zoom: [0.5, 1.6] } satisfies PageOrbitOptions,
    step,
    /** Fixed steps, so the flame burns at the same pace on any screen. */
    encode(frame: Frame, output: Target | Surface, _time: number, delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      owed = Math.min(owed + delta, 3 * STEP);
      for (; owed >= 0.999 * STEP; owed -= STEP) step(frame);
      const [width, height] = output.size;
      draw.set({ view: { size: [width, height], pad: [0, 0], ball: BALL, radius: RADIUS, orbit: [orbit.yaw, orbit.pitch, orbit.zoom], pad1: 0 } });
      frame.pass(output, draw);
    },
    dispose() {
      for (const item of [draw, mark, solver]) item.dispose();
      solid.destroy();
    },
  };
}
