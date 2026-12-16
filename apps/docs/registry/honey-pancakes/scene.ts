import { compute, draw, effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createSphFluid } from '../sph-fluid/sph-fluid';
import { createMarchingCubes } from '../marching-cubes/marching-cubes';
import pourShader from './passes/pour.wgsl';
import clearShader from './passes/clear.wgsl';
import convertShader from './passes/convert.wgsl';
import splatShader from './passes/splat.wgsl';
import tableShader from './passes/table.wgsl';
import honeyShader from './passes/honey.wgsl';
import resolveShader from './passes/resolve.wgsl';

export const defaults = { yaw: 0, zoom: 1, rate: 1 };
const count = 768;
const grid = [97, 57, 97] as const;
const samples = grid[0] * grid[1] * grid[2];

// The still and the first live frame share a deterministic mid-pour arrangement.
function opening() {
  const positions = new Float32Array(count * 4);
  let i = 0;
  function drop(x: number, y: number, z: number) {
    positions.set([12 + x, y, 12 + z, 1], 4 * i++);
  }
  for (const [a, bottom, width] of [
    [-0.57, 2.8, 1],
    [0.19, 0.42, 2],
    [0.83, 4.4, 1],
  ] as const) {
    for (let s = 0; s < 13 - bottom; s += 0.32) {
      const r = Math.min(9.2, 3 + s);
      if (s > 12.52 - bottom) {
        drop(Math.sin(a) * r, bottom, Math.cos(a) * r);
        drop(Math.sin(a) * (r + 0.22), bottom + 0.12, Math.cos(a) * (r + 0.22));
      }
      for (let j = 0; j < width; j++) {
        const theta = a + 0.055 * (j - (width - 1) / 2) + 0.023 * Math.sin(1.4 * s);
        drop(Math.sin(theta) * r, Math.min(6.6, 13 - s), Math.cos(theta) * r);
      }
    }
  }
  for (let j = 0; j < 25; j++) {
    drop(1.8 + 1.1 * Math.cos(j * 2.4) * Math.sqrt(j / 25), 0.28, 9.55 + 0.64 * Math.sin(j * 2.4));
  }
  const drips = i;
  while (i < count) {
    const a = i * 2.399963;
    const r = Math.sqrt((i % 625) / 625) * (1 + 0.08 * Math.sin(5 * a) + 0.05 * Math.cos(9 * a));
    const z = 2.9 + 4.2 * r * Math.sin(a);
    drop(5.35 * r * Math.cos(a), 6.76 - 0.045 * z + (i < 625 ? 0 : 0.22 * (1 - r * r)), z);
  }
  // Recycle pool drops first, leaving the initial drips to reach the plate.
  const ordered = new Float32Array(positions.length);
  ordered.set(positions.subarray(4 * drips));
  ordered.set(positions.subarray(0, 4 * drips), 4 * (count - drips));
  return ordered;
}

export async function createBreakfast(gpu: Gpu, output: Surface | Target) {
  const cleanup: (() => void)[] = [];
  function own<T extends { dispose(): void }>(resource: T) {
    cleanup.push(() => resource.dispose());
    return resource;
  }
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  try {
    // Park unused drops in a lattice above the sampling volume, away from the stream.
    const positions = new Float32Array(4 * count);
    for (let i = 0; i < count; i++)
      positions.set([i % 20, 16 + Math.floor(i / 400), Math.floor(i / 20) % 20, 0], 4 * i);
    const fluid = own(
      await createSphFluid(gpu, {
        positions,
        size: [24, 21, 24],
        radius: 1.4,
        viscosity: 3,
        stiffness: 58,
        restDensity: 4.2,
        restitution: 0,
        gravity: [0, -23, 0],
      })
    );
    fluid.positions.write(opening());
    const mesh = own(await createMarchingCubes(gpu, { size: grid, isoLevel: 0.48 }));
    const field = storage(gpu, samples * 4, 'read-write');
    const plate = target(gpu, { size: output.size, format: 'rgba16float' });
    const syrup = target(gpu, { size: output.size, depth: true, format: 'rgba16float' });
    for (const resource of [field, plate, syrup])
      cleanup.push(() => (resource as { destroy?: () => void }).destroy?.());
    const pour = own(
      compute(gpu, pourShader, { set: { positions: fluid.positions, velocities: fluid.velocities } })
    );
    const clear = own(compute(gpu, clearShader, { set: { field } }));
    const convert = own(compute(gpu, convertShader, { set: { field } }));
    const splat = own(compute(gpu, splatShader, { set: { field, positions: fluid.positions } }));
    const table = own(effect(gpu, tableShader));
    const honey = own(
      draw(gpu, {
        shader: honeyShader,
        set: { vertices: mesh.vertices, field },
        depth: { compare: 'less', write: true },
      })
    );
    const resolve = own(effect(gpu, resolveShader));
    await Promise.all([pour.compile(), clear.compile(), convert.compile(), splat.compile(), honey.compile(syrup)]);
    let landing = 0;
    let poured = 0;
    let turns = 4;
    let rebuild = true;
    let lastScale = 0;
    let lastMelt = -1;
    let elapsed = 0;
    return {
      dispose,
      reset() {
        fluid.reset();
        landing = 0;
        poured = 0;
        turns = 0;
        elapsed = 0;
        rebuild = true;
      },
      encode(frame: Frame, current: Surface | Target, dt: number, camera = defaults) {
        const [w, h] = current.size;
        const scale = Math.min(w / 23, h / 20.5) * camera.zoom;
        const delta = Math.min(dt, 1 / 30);
        elapsed += delta;
        // Cache the ray-marched stack between small changes in butter shape.
        const melt = Math.min(1, Math.floor(elapsed * 5) / 80);
        const view = { size: [w, h] as const, scale, melt };
        if (plate.size[0] !== w || plate.size[1] !== h) {
          plate.resize(current.size);
          syrup.resize(current.size);
          lastScale = 0;
        }
        if (scale !== lastScale || melt !== lastMelt) {
          lastMelt = melt;
          table.set({ view });
          frame.pass(plate, table);
          lastScale = scale;
        }
        if (dt > 0 || rebuild) {
          const steps = Math.ceil(delta * 120);
          const step = steps ? delta / steps : 0;
          const x = -5.8 * Math.tanh(camera.yaw);
          for (let i = 0; i < steps; i++) {
            // A full pass through the ring is twelve complete turns, so the phase wraps cleanly.
            const before = Math.floor(poured);
            poured = (poured + step * camera.rate * 72) % count;
            turns = Math.min(4, turns + step * camera.rate * 2.2);
            landing += (x - landing) * (1 - Math.exp(-step * 4));
            fluid.encode(frame, step);
            pour.set({
              flow: {
                before,
                after: Math.floor(poured),
                x: landing,
                angle: (poured * Math.PI) / 32,
                dt: step,
                elapsed,
              },
            });
            frame.computePass((pass) => pass.dispatch(pour, count / 64));
          }
          splat.set({
            rope: { x, landing, turns, angle: (poured * Math.PI) / 32, activeCount: turns > 0 ? 256 : 0 },
          });
          frame.computePass((pass) => {
            pass.dispatch(clear, Math.ceil(samples / 128));
            pass.dispatch(splat, count + 256);
            pass.dispatch(convert, Math.ceil(samples / 128));
          });
          mesh.encode(frame, field);
          rebuild = false;
        }
        honey.set({ view, plate });
        frame.pass({ target: syrup, clear: [0, 0, 0, 0] }, (pass) =>
          pass.draw(honey, { indirect: mesh.indirect })
        );
        resolve.set({ plate, syrup, view });
        frame.pass(current, resolve);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
