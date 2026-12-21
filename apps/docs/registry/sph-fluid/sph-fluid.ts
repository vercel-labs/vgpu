import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { createSpatialHashGrid } from '../spatial-hash-grid/spatial-hash-grid';
import densityShader from './passes/density.wgsl';
import forcesShader from './passes/forces.wgsl';
import integrateShader from './passes/integrate.wgsl';

type Triple = readonly [number, number, number];

/** 3D kernels for distance r >= 0, displacement xi - xj and radius h > 0. */
export function sphPoly6(r: number, h: number) {
  return (315 * Math.max(0, h * h - r * r) ** 3) / (64 * Math.PI * h ** 9);
}
export function sphSpikyGradient(delta: Triple, h: number): Triple {
  const r = Math.hypot(...delta);
  if (!r || r >= h) return [0, 0, 0];
  const s = (-45 * (h - r) ** 2) / (Math.PI * h ** 6 * r);
  return [s * delta[0], s * delta[1], s * delta[2]];
}
export function sphViscosityLaplacian(r: number, h: number) {
  return (45 * Math.max(0, h - r)) / (Math.PI * h ** 6);
}

export interface SphFluidControls {
  readonly gravity?: Triple;
  readonly viscosity?: number;
  readonly stiffness?: number;
  readonly restitution?: number;
}
export interface SphViscosityInputs {
  readonly count: number;
  readonly mass: number;
  readonly grid: Awaited<ReturnType<typeof createSpatialHashGrid>>;
  readonly positions: StorageBuffer;
  readonly velocities: StorageBuffer;
  readonly densities: StorageBuffer;
  readonly accelerations: StorageBuffer;
}
export interface SphViscositySolver {
  /** Consume pressure acceleration and gravity, write velocity and clear acceleration. */
  encode(frame: Frame, dt: number, gravity: Triple, viscosity: number): void;
  dispose(): void;
}
export interface SphFluidOptions extends SphFluidControls {
  readonly viscositySolver?: (gpu: Gpu, inputs: SphViscosityInputs) => Promise<SphViscositySolver>;
  readonly positions: Float32Array;
  readonly velocities?: Float32Array;
  readonly size: Triple;
  readonly radius?: number;
  readonly mass?: number;
  readonly restDensity?: number;
}
export interface SphFluid {
  readonly positions: StorageBuffer;
  readonly velocities: StorageBuffer;
  /** One f32 per particle at the start of the last step; zero after reset. */
  readonly densities: StorageBuffer;
  encode(frame: Frame, dt: number): void;
  set(changes: SphFluidControls): void;
  reset(): void;
  dispose(): void;
}

function finite(x: number) {
  return Number.isFinite(x) && Number.isFinite(Math.fround(x));
}
function positive(x: number) {
  return finite(x) && Math.fround(x) >= 2 ** -126;
}
function controls({
  gravity = [0, -9.81, 0],
  viscosity = 0.3,
  stiffness = 40,
  restitution = 0.3,
}: SphFluidControls) {
  if (!Array.isArray(gravity) || gravity.length !== 3 || ![...gravity].every(finite))
    throw new RangeError('gravity must be finite xyz');
  if (!finite(viscosity) || viscosity < 0) throw new RangeError('viscosity must be nonnegative');
  if (!finite(stiffness) || stiffness < 0) throw new RangeError('stiffness must be nonnegative');
  if (!finite(restitution) || restitution < 0 || restitution > 1)
    throw new RangeError('restitution must be in [0,1]');
  return { gravity: [gravity[0], gravity[1], gravity[2]] as const, viscosity, stiffness, restitution };
}

export async function createSphFluid(gpu: Gpu, options: SphFluidOptions): Promise<SphFluid> {
  const { positions: initial, velocities: speeds, radius = 1, mass = 1, restDensity = 8 } = options;
  if (
    !(initial instanceof Float32Array) ||
    !initial.length ||
    initial.length % 4 ||
    !initial.every(Number.isFinite)
  )
    throw new RangeError('positions must be finite vec4 records');
  const count = initial.length / 4;
  if (count > 65535 * 128) throw new RangeError('too many particles for a single dispatch');
  if (
    speeds !== undefined &&
    (!(speeds instanceof Float32Array) || speeds.length !== initial.length || !speeds.every(Number.isFinite))
  )
    throw new RangeError('velocities must match positions');
  if (!Array.isArray(options.size) || options.size.length !== 3 || ![...options.size].every(positive))
    throw new RangeError('size must be three positive extents');
  if (!positive(radius) || !positive(radius ** 5))
    throw new RangeError('radius and its fifth power must be positive normal f32');
  if (!positive(mass) || !positive(mass * sphPoly6(0, radius)))
    throw new RangeError('mass must give positive finite self density');
  if (!positive(restDensity)) throw new RangeError('restDensity must be positive');
  let params = controls(options);
  const size = [...options.size];
  const dimensions = size.map((x) => Math.ceil(x / radius)) as [number, number, number];
  const p0 = new Float32Array(initial);
  const v0 = speeds ? new Float32Array(speeds) : new Float32Array(initial.length);
  const grid = await createSpatialHashGrid(gpu, { count, dimensions, cellSize: radius });
  const buffers: StorageBuffer[] = [];
  const kernels: Compute[] = [];
  let solver: SphViscositySolver | undefined;
  let disposed = false;
  function active() {
    if (disposed) throw new Error('sph-fluid disposed');
  }
  function allocate(stride: number) {
    const buffer = storage(gpu, count * stride, 'read-write');
    buffers.push(buffer);
    return buffer;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const kernel of kernels) kernel.dispose();
    for (const buffer of buffers) (buffer as { destroy?: () => void }).destroy?.();
    grid.dispose();
    solver?.dispose();
  }
  try {
    const positions = allocate(16);
    const velocities = allocate(16);
    const densities = allocate(4);
    const accelerations = allocate(16);
    function reset() {
      active();
      positions.write(p0);
      velocities.write(v0);
      densities.write(new Float32Array(count));
    }
    reset();
    const { counts, offsets, indices } = grid;
    const neighbours = { grid: grid.params, counts, offsets, indices, positions, densities };
    const density = compute(gpu, densityShader, { set: { ...neighbours, mass } });
    kernels.push(density);
    const forces = compute(gpu, forcesShader, { set: { ...neighbours, velocities, accelerations } });
    kernels.push(forces);
    const integrate = compute(gpu, integrateShader, { set: { positions, velocities, accelerations } });
    kernels.push(integrate);
    await Promise.all(kernels.map((kernel) => kernel.compile()));
    solver = await options.viscositySolver?.(gpu, {
      count,
      mass,
      grid,
      positions,
      velocities,
      densities,
      accelerations,
    });
    return {
      positions,
      velocities,
      densities,
      reset,
      dispose,
      set(changes) {
        active();
        params = controls({ ...params, ...changes });
      },
      encode(frame, dt) {
        active();
        if (!positive(dt)) throw new RangeError('dt must be positive seconds');
        const { gravity, restitution, viscosity, stiffness } = params;
        forces.set({ material: { mass, restDensity, viscosity: solver ? 0 : viscosity, stiffness } });
        integrate.set({ stepData: { gravity: solver ? [0, 0, 0] : gravity, restitution, size, dt, radius } });
        grid.encode(frame, positions);
        frame.computePass({ label: 'sph-fluid' }, (pass) => {
          pass.dispatch(density, Math.ceil(count / 128));
          pass.dispatch(forces, Math.ceil(count / 128));
          if (!solver) pass.dispatch(integrate, Math.ceil(count / 128));
        });
        if (solver) {
          solver.encode(frame, dt, gravity, viscosity);
          frame.computePass((pass) => pass.dispatch(integrate, Math.ceil(count / 128)));
        }
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
