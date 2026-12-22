import {
  compute,
  draw,
  effect,
  storage,
  target,
  type Frame,
  type Gpu,
  type Surface,
  type Target,
} from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createSphFluid } from '../../sph-fluid/sph-fluid';
import { createMarchingCubes } from '../../marching-cubes/marching-cubes';
import { createImplicitViscosity } from '../implicit-viscosity';
import particleShader from './pour.wgsl';
import contactShader from './contact.wgsl';
import fieldShader from './field.wgsl';
import splatShader from './splat.wgsl';
import surfaceShader from './surface.wgsl';
import studioShader from './studio.wgsl';
import finishShader from './finish.wgsl';

const dt = 1 / 120;
const count = 2397;
const grid = [129, 65, 65] as const;
const samples = grid[0] * grid[1] * grid[2];
export const defaults = { viscosity: 160, particles: false };

export async function createViscosityView(gpu: Gpu, output: Target | Surface) {
  const cleanup: (() => void)[] = [];
  function own<T extends { dispose(): void }>(resource: T) {
    cleanup.push(() => resource.dispose());
    return resource;
  }
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  try {
    // Unreleased particles wait on a lattice above the sampling volume.
    const positions = new Float32Array(count * 4);
    for (let i = 0; i < count; i++)
      positions.set([i % 15, 21 + Math.floor(i / 225), Math.floor(i / 15) % 15, 0], 4 * i);
    const options = {
      positions,
      size: [16, 34, 16],
      gravity: [0, -17, 0],
      radius: 1,
      restDensity: 12,
      stiffness: 150,
      restitution: 0,
      viscosity: 2,
    } as const;
    const explicit = own(await createSphFluid(gpu, options));
    const implicit = own(
      await createSphFluid(gpu, {
        ...options,
        viscosity: defaults.viscosity,
        viscositySolver: createImplicitViscosity,
      })
    );
    const mesh = own(await createMarchingCubes(gpu, { size: grid, isoLevel: 1.35 }));
    const field = storage(gpu, samples * 4, 'read-write');
    cleanup.push(() => (field as { destroy?: () => void }).destroy?.());
    const studio = target(gpu, { size: output.size, format: 'rgba16float' });
    const liquid = target(gpu, {
      size: output.size,
      depth: true,
      format: 'rgba16float',
      clearColor: [0, 0, 0, 0],
    });
    const linear = target(gpu, { size: output.size, format: 'rgba16float' });
    for (const image of [studio, liquid, linear]) cleanup.push(() => releaseTarget(image));
    const drops = { left: explicit.positions, right: implicit.positions };
    const contacts = [explicit, implicit].map(({ positions, velocities }) =>
      own(compute(gpu, contactShader, { set: { positions, velocities } }))
    );
    const prepare = own(compute(gpu, fieldShader, { set: { field } }));
    const splat = own(compute(gpu, splatShader, { set: { ...drops, field } }));
    const background = own(effect(gpu, studioShader));
    const particles = own(
      draw(gpu, {
        shader: particleShader,
        vertices: 6,
        instances: count * 2,
        set: { ...drops, studio },
        depth: { compare: 'less', write: true },
      })
    );
    const surface = own(
      draw(gpu, {
        shader: surfaceShader,
        set: { vertices: mesh.vertices, field, studio },
        depth: { compare: 'less', write: true },
      })
    );
    const finish = own(effect(gpu, finishShader));
    const present = own(createPresent(gpu));
    await Promise.all([
      ...[...contacts, prepare, splat].map((k) => k.compile()),
      particles.compile(liquid),
      surface.compile(liquid),
    ]);
    let elapsed = 0;
    let steps = 0;
    let dirty = true;
    let redraw = true;
    function reset() {
      explicit.reset();
      implicit.reset();
      steps = 0;
      elapsed = 0;
      dirty = true;
    }
    function step(f: Frame, delta: number, viscosity = defaults.viscosity) {
      if (delta <= 0) return;
      if (steps >= 720) reset();
      implicit.set({ viscosity });
      elapsed += Math.min(delta, 1 / 30);
      while (elapsed + 1e-9 >= dt) {
        explicit.encode(f, dt);
        implicit.encode(f, dt);
        const emitted = Math.min(count, 13 * (36 + Math.floor(steps / 4)));
        f.computePass((pass) => {
          for (const contact of contacts) {
            contact.set({ emitted });
            pass.dispatch(contact, Math.ceil(count / 128));
          }
        });
        steps++;
        elapsed -= dt;
        dirty = true;
      }
    }
    return {
      step,
      reset,
      dispose,
      positions: [explicit.positions, implicit.positions],
      encode(f: Frame, current: Target | Surface, delta: number, controls = defaults) {
        step(f, delta, controls.viscosity);
        const [w, h] = current.size;
        // The two halves share one mesh. Stack them only at compositing time on portrait displays.
        const stacked = h > w;
        const size = stacked ? ([2 * w, Math.ceil(h / 2)] as const) : current.size;
        if (
          studio.size[0] !== size[0] ||
          studio.size[1] !== size[1] ||
          linear.size[0] !== w ||
          linear.size[1] !== h
        ) {
          studio.resize(size);
          liquid.resize(size);
          linear.resize(current.size);
          redraw = true;
        }
        const scale = Math.max(size[1] / 20, Math.min(size[0] / 32, size[1] / 18));
        const camera = {
          size,
          scale,
          center: stacked ? size[0] / (4 * scale) : 8,
          syrup: Math.sqrt(controls.viscosity / 160),
        };
        if (redraw) {
          background.set({ camera });
          f.pass(studio, background);
          redraw = false;
        }
        if (controls.particles) {
          particles.set({ camera });
          f.pass(liquid, particles);
        } else {
          if (dirty) {
            f.computePass((pass) => {
              prepare.set({ clearField: 1 });
              pass.dispatch(prepare, Math.ceil(samples / 128));
              pass.dispatch(splat, count * 2);
              prepare.set({ clearField: 0 });
              pass.dispatch(prepare, Math.ceil(samples / 128));
            });
            mesh.encode(f, field);
            dirty = false;
          }
          surface.set({ camera });
          f.pass({ target: liquid }, (pass) => pass.draw(surface, { indirect: mesh.indirect }));
        }
        finish.set({ studio, liquid, camera, stacked: Number(stacked) });
        f.pass(linear, finish);
        present.encode(f, current, linear);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
