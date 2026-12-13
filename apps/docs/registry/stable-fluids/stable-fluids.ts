import {compute, storage, type Gpu, type Frame, type StorageBuffer, type Compute} from 'vgpu';
import shader from './passes/solve.wgsl';

export interface StableFluidsControls { readonly viscosity?: number; readonly confinement?: number }
export interface StableFluidsOptions extends StableFluidsControls {
  readonly size: number;
  readonly iterations?: number;
  readonly initial?: Float32Array;
}
export interface StableFluids {
  readonly state: StorageBuffer;
  set(controls: StableFluidsControls): void;
  encode(frame: Frame, dt: number): void;
  reset(): void;
  dispose(): void;
}
function coefficient(name: string, value: number) {
  if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value)) || value<0) throw new RangeError(`${name} must be nonnegative and finite`);
  return value;
}
export async function createStableFluids(gpu: Gpu, options: StableFluidsOptions): Promise<StableFluids> {
  const {size, iterations=40, initial} = options;
  if (!Number.isInteger(size) || size<4 || size>2048) throw new RangeError('size must be in 4..2048');
  if (!Number.isInteger(iterations) || iterations<1 || iterations>512) throw new RangeError('iterations must be in 1..512');
  if (initial!==undefined && (!(initial instanceof Float32Array) || initial.length!==4*size*size || !initial.every(Number.isFinite))) throw new RangeError('initial must contain size² finite vec4 records');
  let viscosity = 0.1, confinement = 0, disposed = false;
  function active() { if (disposed) throw new Error('stable fluids disposed'); }
  function set({viscosity:nu=viscosity,confinement:strength=confinement}:StableFluidsControls) {
    active();
    const next = coefficient('viscosity',nu);
    confinement = coefficient('confinement',strength);
    viscosity = next;
  }
  set(options);
  const seed = initial?.slice() ?? new Float32Array(4*size*size);
  const buffers:StorageBuffer[]=[];
  let kernel:Compute|undefined;
  function allocate() {
    const buffer=storage(gpu,seed.byteLength,'read-write');
    buffers.push(buffer);
    return buffer;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    kernel?.dispose();
    for (const buffer of buffers) (buffer as {destroy?:()=>void}).destroy?.();
  }
  try {
    const state=allocate(), source=allocate(), a=allocate(), b=allocate();
    const solve = kernel = compute(gpu,shader,{label:'stable-fluids'});
    await solve.compile();
    function reset() { active(); state.write(seed); }
    reset();
    const groups=Math.ceil(size/8);
    return {state,reset,set,dispose,
      encode(frame,dt) {
        active();
        if (!Number.isFinite(dt) || dt<=0 || dt>0.1) throw new RangeError('dt must be in (0,0.1]');
        frame.computePass({label:'stable-fluids'},pass=>{
          // Each dispatch captures its own uniforms and reads only the last completed sweep.
          function run(mode:number,field:StorageBuffer,result:StorageBuffer,rhs:StorageBuffer,first=0) {
            solve.set({field,result,rhs,params:{size,mode,dt,viscosity,confinement,first,pad0:0,pad1:0}});
            pass.dispatch(solve,groups,groups);
          }
          run(0,state,source,a);
          run(1,source,a,state,1);
          for (let k=1;k<10;k++) run(1,k%2?a:b,k%2?b:a,source);
          if (confinement>0) {
            run(2,b,a,state);
            run(3,a,b,state);
          }
          run(4,b,source,state);
          run(5,source,a,state,1);
          for (let k=1;k<iterations;k++) run(5,k%2?a:b,k%2?b:a,source);
          run(6,iterations%2?a:b,state,source);
        });
      },
    };
  } catch(error) { dispose(); throw error; }
}
