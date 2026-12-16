import { compute, draw, effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createBoids } from '../boids/boids';
import { createSphFluid } from '../sph-fluid/sph-fluid';
import { createMarchingCubes } from '../marching-cubes/marching-cubes';
import resolveShader from './passes/resolve.wgsl';
import glassShader from './passes/glass.wgsl';
import fishShader from './passes/fish.wgsl';
import currentShader from './passes/current.wgsl';
import fieldShader from './passes/field.wgsl';
import drainShader from './passes/drain.wgsl';

export const defaults = { yaw: 0, zoom: 1 };
const schoolSize = 52;
const drops = 320;
const grid = [29, 57, 21] as const;
const samples = grid[0] * grid[1] * grid[2];

// Start with a full stream rather than waiting for the first drop to reach the bed.
function stream() {
  const positions = new Float32Array(4 * drops);
  const velocities = new Float32Array(4 * drops);
  for (let i = 0; i < drops; i++) {
    const t = i / drops;
    const a = 2.39996 * i;
    const r = Math.sqrt((i * 0.317) % 1) * (0.95 + 0.4 * t) * (i % 13 ? 1 : 1.8);
    positions.set([2 + 3 * t + r * Math.cos(a), 14 - 7 * t * (1 + t), 2.5 + r * Math.sin(a)], 4 * i);
    velocities.set([2.2, -5 - 10 * t, 0], 4 * i);
  }
  return { positions, velocities };
}

function school() {
  const positions = new Float32Array(4 * schoolSize);
  const velocities = new Float32Array(4 * schoolSize);
  let seed = 31;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < schoolSize; i++) {
    const x = 6.5 + ((i * 17) % schoolSize) * 0.31;
    const y = 7.4 + 1.7 * Math.sin(0.43 * x) + ((i % 5) - 2) * 1.5 + rand() - 0.5;
    positions.set([x, y, rand() * 5], 4 * i);
    velocities.set([-2.2, -1.2 * Math.cos(0.43 * x) + rand() - 0.5, rand() - 0.5], 4 * i);
  }
  return { positions, velocities };
}

export async function createFishTank(gpu: Gpu, output: Surface | Target) {
  const cleanup: (() => void)[] = [];
  function own<T extends { dispose(): void }>(resource: T) {
    cleanup.push(() => resource.dispose());
    return resource;
  }
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  try {
    const flock = own(await createBoids(gpu, { ...school(), size: [24, 14, 5], radius: 3.8,
      obstacle: [4, 7, 2.5, 2.6], weights: { goal: 0.85, separation: 13, cohesion: 0.16, avoid: 5 }, maxSpeed: 2.4 }));
    const fluid = own(await createSphFluid(gpu, { ...stream(), size: [7, 14, 5], restitution: 0.1 }));
    const mesh = own(await createMarchingCubes(gpu, { size: grid, isoLevel: 0.45 }));
    const field = storage(gpu, samples * 4, 'read-write');
    const tank = target(gpu, { size: output.size, depth: true, format: 'rgba8unorm' });
    for (const resource of [field, tank]) cleanup.push(() => (resource as { destroy?: () => void }).destroy?.());
    const drain = own(compute(gpu, drainShader, { set: { positions: fluid.positions, velocities: fluid.velocities } }));
    const fill = own(compute(gpu, fieldShader, { set: { field, positions: fluid.positions } }));
    const resolve = own(effect(gpu, resolveShader));
    const depth = { compare: 'less', write: true } as const;
    const glass = own(draw(gpu, { shader: glassShader, vertices: 3, depth }));
    const water = own(draw(gpu, { shader: currentShader, set: { vertices: mesh.vertices, field }, depth }));
    const fish = own(draw(gpu, { shader: fishShader, vertices: 6, instances: schoolSize, depth }));
    await Promise.all([drain.compile(), fill.compile(), glass.compile(tank), water.compile(tank), fish.compile(tank)]);
    let time = 0;
    let rebuild = true;
    return {
      dispose,
      reset() {
        time = 0;
        rebuild = true;
        flock.reset();
        fluid.reset();
      },
      encode(frame: Frame, current: Surface | Target, dt: number, camera = defaults) {
        const [w, h] = current.size;
        if (tank.size[0] !== w || tank.size[1] !== h) tank.resize(current.size);
        if (dt > 0) {
          const delta = Math.min(dt, 1 / 30);
          time += delta;
          flock.set({ goal: [14 - 6 * Math.cos(time * 0.72), 7 + 4 * Math.sin(time), 2.5] });
          flock.encode(frame, delta);
          const steps = Math.ceil(delta * 120);
          for (let i = 0; i < steps; i++) fluid.encode(frame, delta / steps);
          drain.set({ clock: { time } });
          frame.computePass(pass => pass.dispatch(drain, Math.ceil(drops / 64)));
        }
        if (dt > 0 || rebuild) {
          frame.computePass(pass => pass.dispatch(fill, Math.ceil(samples / 64)));
          mesh.encode(frame, field);
          rebuild = false;
        }
        const scale = Math.min(w / 12, h / 6.75) * camera.zoom;
        const view = { scale: [scale / w, scale / h] as const, pan: 5 * Math.tanh(camera.yaw), time };
        glass.set({ view });
        water.set({ view });
        fish.set({ view, positions: flock.positions, velocities: flock.velocities });
        frame.pass({ target: tank, clear: [0, 0, 0, 1] }, pass => {
          pass.draw(glass);
          pass.draw(water, { indirect: mesh.indirect });
          pass.draw(fish);
        });
        resolve.set({ picture: tank });
        frame.pass(current, resolve);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
