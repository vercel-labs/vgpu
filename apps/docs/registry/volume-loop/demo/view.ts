import { compute, effect, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createFireSmokeSolver } from '../../fire-smoke-solver/fire-smoke-solver';
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { createVolumeLoop } from '../volume-loop';
import packShader from './pack.wgsl';
import shader from './view.wgsl';

const STEP = 1 / 60;
/** Steps between takes: 30 frames a second. */
const EVERY = 2;

/** Simulates a torch for eight seconds, as fast as it can, then only plays it back: five seconds, over and over. */
export async function createView(gpu: Gpu) {
  const size = [64, 96, 64] as const;
  const loop = await createVolumeLoop(gpu, { size, frames: 120, overlap: 40, seconds: 120 * EVERY * STEP, sweep: { from: [0.5, 0, 0.5], to: [0.5, 1, 0.5], fade: 0.5 } });
  const packed = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  const solver = await createFireSmokeSolver(gpu, { size, cell: 0.0125,
    emitters: [{ center: [0, 0.05, 0], radius: [0.10, 0.05, 0.10], fuel: 9, velocity: [0, 0.6, 0], push: 5, scale: 0.05 }],
    gas: { gravity: 6, burnRate: 9, flameLife: 0.085, mixing: 1, expansion: 2.2, smokeYield: 0.6 } });
  const pack = compute(gpu, packShader, { set: { gas: solver.gas, packed_: packed } });
  const draw = effect(gpu, shader, { label: 'volume-loop', set: { loop_: loop.value, recording: loop.recording, samp: loop.sampler } });
  const total = 120 + loop.takes * EVERY;
  let done = 0, time = 0;
  /** One step of the simulation; every other one is kept. The first two seconds only let the flame settle. */
  function bake(frame: Frame) {
    if (loop.ready) return;
    solver.encode(frame, STEP);
    if (++done <= 120 || done % EVERY) return;
    frame.computePass((pass) => pass.dispatch(pack, 16, 24, 16));
    loop.record(frame, packed);
  }
  return {
    orbit: { pitch: [-0.35, 1], zoom: [0.5, 1.6] } satisfies PageOrbitOptions,
    loop, bake,
    encode(frame: Frame, output: Target | Surface, _time: number, delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      if (loop.ready) time += delta;
      else for (let i = 0; i < 6; i++) bake(frame);
      const [width, height] = output.size;
      // While baking, show the newest take.
      const shown = loop.ready ? time : (Math.max(loop.taken - 1, 0) % loop.value.frames) * loop.interval;
      draw.set({ view: { size: [width, height], time: shown, done: loop.ready ? 1 : Math.min(done / total, 0.999), overlap: (loop.takes - loop.value.frames) / loop.value.frames, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass(output, draw);
    },
    dispose() {
      for (const item of [loop, solver, pack, draw]) item.dispose();
      packed.destroy();
    },
  };
}
