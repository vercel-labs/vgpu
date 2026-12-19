import { compute, draw, effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createImplicitViscosity } from '../../implicit-viscosity/implicit-viscosity';
import { createSphFluid } from '../../sph-fluid/sph-fluid';
import { createMarchingCubes } from '../../marching-cubes/marching-cubes';
import pourShader from './passes/pour.wgsl';
import clearShader from './passes/clear.wgsl';
import convertShader from './passes/convert.wgsl';
import splatShader from './passes/splat.wgsl';
import tableShader from './passes/table.wgsl';
import honeyShader from './passes/honey.wgsl';
import resolveShader from './passes/resolve.wgsl';

export const defaults = { yaw: 0, zoom: 1, rate: 1 };
const count = 4096;
const wobbleRadius = 0.6;
const angularSpeed = 2 * Math.PI * 1.2;
const grid = [97, 57, 97] as const;
const samples = grid[0] * grid[1] * grid[2];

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
      positions.set([i % 28, 27 + Math.floor(i / 784), Math.floor(i / 28) % 28, 0], 4 * i);
    const fluid = own(
      await createSphFluid(gpu, {
        positions,
        size: [28, 34, 28],
        radius: 1.35,
        viscosity: 160,
        viscositySolver: createImplicitViscosity,
        stiffness: 105,
        restDensity: 9,
        restitution: 0,
        gravity: [0, -14, 0],
      })
    );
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
    const splat = own(
      compute(gpu, splatShader, { set: { field, positions: fluid.positions, velocities: fluid.velocities } })
    );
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
    let poured = 0;
    let nozzle = 0;
    let speed = 0;
    let rebuild = true;
    let lastScale = 0;
    let lastMelt = -1;
    let elapsed = 0;
    function advance(frame: Frame, dt: number, camera = defaults) {
      if (dt <= 0) return;
      const delta = Math.min(dt, 1 / 30);
      const steps = Math.ceil(delta * 120);
      const step = delta / steps;
      const x = -5.8 * Math.tanh(camera.yaw);
      for (let i = 0; i < steps; i++) {
        const before = Math.floor(poured);
        poured = Math.min(count, poured + step * Math.max(0, camera.rate) * 84);
        elapsed += step;
        fluid.encode(frame, step);
        // Critically damped nozzle. Integrate the spring exactly for a stationary
        // target so a sudden reversal cannot change the spout velocity instantly.
        const offset = nozzle - x;
        const slope = speed + 4.6 * offset;
        const decay = Math.exp(-4.6 * step);
        nozzle = x + (offset + slope * step) * decay;
        speed = (speed - 4.6 * slope * step) * decay;
        // Only the spout moves. New drops inherit a fraction of its tangential velocity.
        const angle = elapsed * angularSpeed;
        const dx = wobbleRadius * Math.cos(angle);
        const dz = wobbleRadius * Math.sin(angle);
        pour.set({
          flow: {
            before,
            after: Math.floor(poured),
            x: nozzle + dx,
            z: dz,
            speed: speed - dz * angularSpeed,
            vz: dx * angularSpeed,
            dt: step,
            melt: Math.min(1, elapsed / 16),
          },
        });
        frame.computePass((pass) => pass.dispatch(pour, count / 64));
      }
      rebuild = true;
    }
    return {
      dispose,
      advance,
      positions: fluid.positions,
      reset() {
        fluid.reset();
        poured = 0;
        nozzle = 0;
        speed = 0;
        elapsed = 0;
        rebuild = true;
      },
      encode(frame: Frame, current: Surface | Target, dt: number, camera = defaults) {
        advance(frame, dt, camera);
        const [w, h] = current.size;
        const scale = Math.min(w / 23, h / 20.5) * camera.zoom;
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
        if (rebuild) {
          frame.computePass((pass) => {
            pass.dispatch(clear, Math.ceil(samples / 128));
            pass.dispatch(splat, count);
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
