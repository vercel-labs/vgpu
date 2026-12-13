import { compute, storage, type Gpu, type Frame, type StorageBuffer, type Compute } from 'vgpu';
import solveShader from './passes/solve.wgsl';
import pressureShader from './passes/pressure.wgsl';
import restrictShader from './passes/restrict.wgsl';
import coarseShader from './passes/coarse.wgsl';
import correctShader from './passes/correct.wgsl';

export interface StableFluidsControls {
  readonly viscosity?: number;
  readonly confinement?: number;
}
export interface StableFluidsOptions extends StableFluidsControls {
  readonly size: number;
  readonly iterations?: number;
  readonly cycles?: number;
  readonly diffusionIterations?: number;
  readonly initial?: Float32Array;
}
export interface StableFluidsSplat {
  readonly position: readonly [number, number];
  readonly radius: number;
  readonly force: readonly [number, number];
  readonly dye: number;
}
export interface StableFluids {
  readonly state: StorageBuffer;
  set(controls: StableFluidsControls): void;
  splat(impulse: StableFluidsSplat): void;
  encode(frame: Frame, dt: number): void;
  reset(): void;
  dispose(): void;
}
function finite(x: number) { return Number.isFinite(x) && Number.isFinite(Math.fround(x)); }
function coefficient(name: string, value: number) {
  if (!finite(value) || value < 0) throw new RangeError(`${name} must be nonnegative and finite`);
  return value;
}
function integer(name: string, value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(`${name} must be in ${min}..${max}`);
}
function diffusionSteps(a: number) {
  // Bound the error reduction by the row sum of the Jacobi iteration matrix.
  return Math.min(512, Math.max(10, Math.ceil(Math.log(1e5) / Math.log1p(1 / (4*a)))));
}

export async function createStableFluids(gpu: Gpu, options: StableFluidsOptions): Promise<StableFluids> {
  const {size, iterations=40, cycles=3, diffusionIterations, initial} = options;
  integer('size',size,4,2048);
  integer('iterations',iterations,1,512);
  integer('cycles',cycles,1,8);
  if (diffusionIterations !== undefined) integer('diffusionIterations',diffusionIterations,1,512);
  if (initial !== undefined && (!(initial instanceof Float32Array) || initial.length !== 4*size*size || !initial.every(Number.isFinite)))
    throw new RangeError('initial must contain size² finite vec4 records');
  let viscosity = 0.1, confinement = 0, disposed = false;
  let pending: StableFluidsSplat | undefined;
  function active() { if (disposed) throw new Error('stable fluids disposed'); }
  function set({viscosity:nu=viscosity,confinement:strength=confinement}:StableFluidsControls) {
    active();
    const next = coefficient('viscosity',nu);
    confinement = coefficient('confinement',strength);
    viscosity = next;
  }
  function splat({position,radius,force,dye}: StableFluidsSplat) {
    active();
    for (const [name,pair] of [['position',position],['force',force]] as const) {
      if (!Array.isArray(pair) || pair.length!==2 || !finite(pair[0]) || !finite(pair[1]))
        throw new RangeError(`${name} must be a finite pair`);
    }
    if (!finite(radius) || radius < 2**-126) throw new RangeError('radius must be positive');
    if (!finite(dye)) throw new RangeError('dye must be finite');
    pending = {position:[...position], radius, force:[...force], dye};
  }
  set(options);
  const seed = initial?.slice() ?? new Float32Array(4*size*size);
  const buffers:StorageBuffer[]=[];
  const kernels:Compute[]=[];
  function allocate(bytes=seed.byteLength) {
    const buffer=storage(gpu,bytes,'read-write');
    buffers.push(buffer);
    return buffer;
  }
  function own(kernel: Compute) { kernels.push(kernel); return kernel; }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const kernel of kernels) kernel.dispose();
    for (const buffer of buffers) (buffer as {destroy?:()=>void}).destroy?.();
  }
  try {
    const state=allocate(), source=allocate(), a=allocate(), b=allocate();
    const solve = own(compute(gpu,solveShader,{label:'stable-fluids'}));
    // Each pair has two immutable bindings. A schedule can repeat them without
    // changing uniforms or rebuilding a bind group for every smoothing sweep.
    const pressure=allocate(8*size*size);
    const schedule: {kernel:Compute; groups:number}[]=[];
    function plan(n:number, p:StorageBuffer) {
      if (n<=8) {
        const level={size:n,steps:iterations,pad0:0,pad1:0};
        const kernel=own(compute(gpu,coarseShader,{set:{level,cells:p}}));
        schedule.push({kernel,groups:1});
        return;
      }
      const groups=Math.ceil(n/8);
      const scratch=allocate(8*n*n);
      const forward=own(compute(gpu,pressureShader,{set:{previous:p,next:scratch}}));
      const backward=own(compute(gpu,pressureShader,{set:{previous:scratch,next:p}}));
      const m=Math.ceil(n/2), coarse=allocate(8*m*m);
      const restrict=own(compute(gpu,restrictShader,{set:{fine:scratch,coarse}}));
      const correct=own(compute(gpu,correctShader,{set:{fine:scratch,coarse}}));
      // Three pre-sweeps leave the fine iterate in scratch; three post-sweeps
      // return it to p so the next cycle can reuse every binding.
      schedule.push({kernel:forward,groups},{kernel:backward,groups},{kernel:forward,groups});
      schedule.push({kernel:restrict,groups:Math.ceil(m/8)});
      plan(m,coarse);
      schedule.push({kernel:correct,groups});
      schedule.push({kernel:backward,groups},{kernel:forward,groups},{kernel:backward,groups});
    }
    plan(size,pressure);
    await Promise.all(kernels.map(k=>k.compile()));
    function reset() { active(); state.write(seed); pending=undefined; }
    reset();
    const groups=Math.ceil(size/8);
    return {state,reset,set,splat,dispose,
      encode(frame,dt) {
        active();
        if (!finite(dt) || dt<=0 || dt>0.1) throw new RangeError('dt must be in (0,0.1]');
        const impulse = pending ?? {position:[0,0],force:[0,0],radius:1,dye:0};
        frame.computePass({label:'stable-fluids'},pass=>{
          function run(mode:number,field:StorageBuffer,result:StorageBuffer,rhs:StorageBuffer) {
            solve.set({field,result,rhs,pressure,
              params:{size,mode,dt,viscosity,confinement,...impulse,pad:0}});
            pass.dispatch(solve,groups,groups);
          }
          if (pending) run(5,state,a,b);
          run(0,pending?a:state,source,b);
          const steps = diffusionIterations ?? diffusionSteps(viscosity*dt);
          run(7,source,a,state);
          let velocity=a, spare=b;
          for (let k=1;k<steps;k++) {
            run(1,velocity,spare,source);
            [velocity,spare]=[spare,velocity];
          }
          if (confinement>0) {
            run(2,velocity,spare,state);
            run(3,spare,velocity,state);
          }
          run(4,velocity,source,state);
          for (let k=0;k<cycles;k++) {
            for (const step of schedule) pass.dispatch(step.kernel,step.groups,step.groups);
          }
          run(6,velocity,state,source);
        });
        pending=undefined;
      },
    };
  } catch(error) { dispose(); throw error; }
}
