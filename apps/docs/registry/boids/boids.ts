import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { createSpatialHashGrid } from '../spatial-hash-grid/spatial-hash-grid';
import step from './passes/step.wgsl';

type Triple = readonly [number,number,number];
export interface BoidsWeights {
  readonly separation: number;
  readonly alignment: number;
  readonly cohesion: number;
  readonly goal: number;
  readonly avoid: number;
}
const defaults: BoidsWeights = { separation: 8, alignment: 2, cohesion: 1, goal: 0.6, avoid: 12 };

export interface BoidsControls {
  readonly weights?: Partial<BoidsWeights>;
  readonly goal?: Triple;
  readonly obstacle?: readonly [number,number,number,number];
}
export interface BoidsOptions extends BoidsControls {
  readonly size: Triple;
  readonly radius?: number;
  readonly maxSpeed?: number;
  readonly positions: Float32Array;
  readonly velocities: Float32Array;
}
export interface Boids {
  readonly positions: StorageBuffer;
  readonly velocities: StorageBuffer;
  set(controls: BoidsControls): void;
  encode(frame: Frame, dt: number): void;
  reset(): void;
  dispose(): void;
}

function finite(x: number) { return Number.isFinite(x) && Number.isFinite(Math.fround(x)); }
function controls({goal,obstacle,weights}: BoidsControls, centre: number[], previous = defaults) {
  if (weights !== undefined && (!weights || typeof weights !== 'object' || Array.isArray(weights)))
    throw new RangeError('weights must be an object');
  const next = { ...previous, ...weights };
  for (const [name,value] of Object.entries(next)) {
    if (!Object.hasOwn(defaults,name) || !finite(value) || value < 0)
      throw new RangeError(`weights.${name} must be a nonnegative finite rule weight`);
  }
  if (goal !== undefined && (!Array.isArray(goal) || goal.length !== 3 || ![...goal].every(finite))) throw new RangeError('goal must be finite xyz');
  if (obstacle !== undefined && (!Array.isArray(obstacle) || obstacle.length !== 4 || ![...obstacle].every(finite) || obstacle[3]<0)) throw new RangeError('obstacle must be finite xyz and nonnegative radius');
  return { weights: next, goal: [...(goal ?? centre)], obstacle: [...(obstacle ?? [0,0,0,0])] };
}
export async function createBoids(gpu: Gpu, options: BoidsOptions): Promise<Boids> {
  const { positions, velocities, radius = 1, maxSpeed = 3 } = options;
  if (!(positions instanceof Float32Array) || !positions.length || positions.length%4 || !positions.every(Number.isFinite)) throw new RangeError('positions must be finite vec4 records');
  if (!(velocities instanceof Float32Array) || velocities.length !== positions.length || !velocities.every(Number.isFinite)) throw new RangeError('velocities must match positions');
  if (!finite(radius) || radius < 2**-126) throw new RangeError('radius must be positive');
  if (!finite(maxSpeed) || maxSpeed < 2**-126) throw new RangeError('maxSpeed must be positive');
  if (!Array.isArray(options.size) || options.size.length !== 3 || [...options.size].some(x => !finite(x) || Math.fround(x) <= 0))
    throw new RangeError('size must be three positive world extents');
  const size = [...options.size];
  const dimensions = size.map(x => Math.ceil(x / radius)) as [number,number,number];
  const count = positions.length/4;
  const centre = size.map(x => x/2);
  const params = controls(options,centre);
  const p0 = positions.slice(), v0 = velocities.slice();
  const grid = await createSpatialHashGrid(gpu,{count,dimensions,cellSize:radius});
  const buffers: StorageBuffer[] = [];
  let kernel: Compute | undefined;
  let disposed = false;
  function active() { if (disposed) throw new Error('boids disposed'); }
  function dispose() {
    if (disposed) return;
    disposed = true;
    kernel?.dispose(); grid.dispose();
    for (const b of buffers) (b as { destroy?:()=>void }).destroy?.();
  }
  function allocate() {
    const b = storage(gpu,count*16,'read-write');
    buffers.push(b);
    return b;
  }
  try {
    let p = allocate(), v = allocate(), nextP = allocate(), nextV = allocate();
    function reset() { active(); p.write(p0); v.write(v0); }
    reset();
    const {counts, offsets, indices} = grid;
    const update = kernel = compute(gpu,step,{ set: { counts, offsets, indices } });
    await update.compile();
    const rows = count > 65535*128 ? 2 : 1;
    return {
      get positions() { return p; }, get velocities() { return v; },
      set(changes) {
        active();
        const validated = controls(changes,centre,params.weights);
        params.weights = validated.weights;
        if (changes.goal !== undefined) params.goal = validated.goal;
        if (changes.obstacle !== undefined) params.obstacle = validated.obstacle;
      },
      encode(frame,dt) {
        active();
        if (!finite(dt) || dt<=0 || dt>0.1) throw new RangeError('dt must be in (0,0.1]');
        grid.encode(frame,p);
        update.set({ positions:p, velocities:v, nextP, nextV,
          school: { dimensions, radius, dt, maxSpeed, size, goal: params.goal, obstacle: params.obstacle,
            social: [params.weights.separation, params.weights.alignment, params.weights.cohesion],
            seek: params.weights.goal, avoid: params.weights.avoid, pad0:0, pad1:0, pad2:0 } });
        frame.computePass({label:'boids-step'},pass => pass.dispatch(update,Math.ceil(count/(128*rows)),rows));
        [p,nextP] = [nextP,p];
        [v,nextV] = [nextV,v];
      },
      reset, dispose,
    };
  } catch(error) { dispose(); throw error; }
}
