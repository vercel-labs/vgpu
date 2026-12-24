import { compute, draw, effect, geometry, target, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createFireSmokeSolver } from '../../fire-smoke-solver/fire-smoke-solver';
import { NO_ORBIT, orbitEye, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { createVolumeLighting } from '../../volume-lighting/volume-lighting';
import { createFireSpread, fireSpreadNearest, fireSpreadPoints } from '../fire-spread';
import fireShader from './fire.wgsl';
import { knot } from './knot';
import mediumShader from './medium.wgsl';
import surfaceShader from './surface.wgsl';

const STEP = 1 / 60;
/** The knot burns out in about this long; then a fresh one is lit. */
const ROUND = 40;

export async function createView(gpu: Gpu, output: Target | Surface) {
  const size = [96, 136, 72] as const, half = [48, 68, 36] as const, cell = 0.0125;
  const mesh = knot();
  const points = fireSpreadPoints(mesh.positions, mesh.indices, cell);
  const spread = await createFireSpread(gpu, { points, burnTime: 11, catchTime: 0.6, reach: 0.03 });
  const fire = await createFireSmokeSolver(gpu, { size, cell, wicks: { points: spread.wicks, fuel: 11, scale: 0.05 },
    gas: { gravity: 7, burnRate: 9, flameLife: 0.085, mixing: 1, expansion: 2.2, smokeYield: 0.5, swirl: 0.5 } });
  const medium = texture(gpu, { kind: '3d', size: half, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const lighting = await createVolumeLighting(gpu, { medium, size: half, origin: fire.grid.origin, extent: [size[0] * cell, size[1] * cell, size[2] * cell], steps: 8 });
  const scene = target(gpu, { size: output.size, format: 'rgba16float', depth: true, msaa: !gpu.device.isCompatibilityMode });
  const wood = geometry(gpu, { indices: mesh.indices, buffers: [
    { data: mesh.positions, attributes: { point: { format: 'float32x3', location: 0 } } },
    { data: mesh.normals, attributes: { normal: { format: 'float32x3', location: 1 } } },
    { data: fireSpreadNearest(mesh.positions, points), attributes: { nearest: { format: 'uint32', location: 2 } } },
  ] });
  const surface = draw(gpu, { shader: surfaceShader, geometry: wood, depth: { compare: 'less', write: true }, set: { lamp: lighting.lamp } });
  const thicken = compute(gpu, mediumShader, { set: { gas: fire.gas, medium } });
  const march = effect(gpu, fireShader, { label: 'fire-spread', set: { grid: fire.grid, box: lighting.box, gas: fire.gas, light: lighting.light, samp: fire.sampler, lamp: lighting.lamp } });
  let owed = 0, burning = 0;
  function step(frame: Frame) {
    if (burning === 0) spread.ignite([0, 0.06, 0], 0.13);
    spread.encode(frame, fire, STEP);
    fire.encode(frame, STEP);
    burning += STEP;
    if (burning > ROUND) { spread.reset(); burning = 0; }
  }
  return {
    orbit: { pitch: [-0.12, 1.1], zoom: [0.5, 1.6] } satisfies PageOrbitOptions,
    step,
    /** Fixed steps, so the fire spreads at the same pace on any screen. */
    encode(frame: Frame, out: Target | Surface, time: number, delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      owed = Math.min(owed + delta, 3 * STEP);
      for (; owed >= 0.999 * STEP; owed -= STEP) step(frame);
      if (scene.size[0] !== out.size[0] || scene.size[1] !== out.size[1]) scene.resize(out.size);
      const aspect = out.size[0] / out.size[1], turn = 0.35 * Math.sin(0.12 * time), back = 2.5 * Math.max(1, 0.9 / aspect);
      const pivot = [0, 0.62, 0] as const, front = [Math.sin(turn) * back, 0.62 + 0.06 * back, Math.cos(turn) * back] as const;
      const eye = [...orbitEye(front, pivot, orbit)] as [number, number, number];
      // Stay well above the floor, or it shrinks to a line.
      eye[1] = Math.max(eye[1], 0.3);
      const to = pivot.map((v, i) => v - eye[i]!), length = Math.hypot(...to), [x, y, z] = to.map((v) => v / length) as [number, number, number], flat = Math.hypot(x, z);
      const view = { eye, focal: 3.3, right: [-z / flat, 0, x / flat], aspect, up: [(-x * y) / flat, flat, (-z * y) / flat], time, forward: [x, y, z], pad: 0 };
      frame.computePass((pass) => pass.dispatch(thicken, 12, 17, 9));
      lighting.encode(frame);
      surface.set({ view, state: spread.state });
      frame.pass({ target: scene, clear: [0, 0, 0, 100] }, surface);
      march.set({ view, scene });
      frame.pass(out, march);
    },
    dispose() {
      for (const item of [spread, fire, lighting, surface, thicken, march]) item.dispose();
      medium.destroy();
      wood.destroy();
      (scene as { destroy?: () => void }).destroy?.();
    },
  };
}
