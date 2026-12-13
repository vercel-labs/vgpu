import { compute, storage, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import shader from './passes/step.wgsl';
import type { VirtualPipeMaterial } from './reference';
export { virtualPipeStepCpu, type VirtualPipeMaterial } from './reference';

export interface VirtualPipeErosion {
  readonly state: StorageBuffer;
  readonly flux: StorageBuffer;
  set(values: VirtualPipeMaterial & { rain?: number; evaporation?: number }): void;
  encode(frame: Frame, dt: number): void;
  reset(): void;
  dispose(): void;
}

export function virtualPipeInitial(size: number, fields: {
  bed: ArrayLike<number>; water?: ArrayLike<number>; sediment?: ArrayLike<number>; source?: ArrayLike<number>;
}) {
  if (!Number.isInteger(size) || size<2 || size>1024) throw new RangeError('size must be an integer in [2,1024]');
  const packed = new Float32Array(4*size*size);
  (['bed','water','sediment','source'] as const).forEach((name,lane) => {
    const values = fields[name];
    if (lane && values === undefined) return;
    if (values?.length !== size*size) throw new RangeError(`${name} needs one value per cell`);
    for (let i=0;i<values.length;i++) {
      const v = values[i]!;
      if (!Number.isFinite(v) || Math.abs(v)>10000 || (lane && v<0)) throw new RangeError(`${name}[${i}] out of range`);
      packed[4*i+lane] = v;
    }
  });
  return packed;
}

export async function createVirtualPipeErosion(gpu: Gpu, {size,initial}: {size: number; initial: Float32Array}): Promise<VirtualPipeErosion> {
  if (!Number.isInteger(size) || size < 2 || size > 1024) throw new RangeError('size must be an integer in [2,1024]');
  if (!(initial instanceof Float32Array) || initial.length !== size*size*4 ||
    !initial.every((x,i) => Math.abs(x)<=10000 && (i%4===0 || x>=0))) throw new RangeError('initial needs valid bed, depth, sediment and source per cell');
  const snapshot = initial.slice();
  const cleanup: (() => void)[] = [];
  const live = () => { if (!cleanup.length) throw new Error('virtual pipe erosion disposed'); };
  function dispose() { while (cleanup.length) cleanup.pop()!(); }
  function allocate() {
    const b = storage(gpu,snapshot.byteLength,'read-write');
    cleanup.push(() => (b as {destroy?: () => void}).destroy?.());
    return b;
  }
  try {
    const state = allocate(), flux = allocate(), motion = allocate(), load = allocate();
    const stages = ['water','outflow','velocity','exchange','transport','evaporate'].map(entry => {
      const kernel = compute(gpu,shader,{entry,label:`virtual-pipe-${entry}`,set:{state,flux,motion,load}});
      cleanup.push(() => kernel.dispose());
      return kernel;
    });
    await Promise.all(stages.map(k => k.compile()));
    function reset() {
      live();
      state.write(snapshot);
      flux.write(new Float32Array(snapshot.length));
    }
    reset();
    const settings = {rain:0, evaporation:0, capacity:0.5, dissolve:1, deposit:1, minTilt:0, depthRamp:0};
    const limits = {rain:1, evaporation:1, capacity:10, dissolve:10, deposit:10, minTilt:Math.PI/2, depthRamp:100};
    return {
      state, flux, dispose, reset,
      set(values) {
        live();
        const next = {...settings};
        for (const name of Object.keys(limits) as (keyof typeof limits)[]) {
          const v = values[name];
          if (v === undefined) continue;
          if (!Number.isFinite(v) || v<0 || v>limits[name]) throw new RangeError(`${name} outside [0,${limits[name]}]`);
          next[name] = v;
        }
        Object.assign(settings,next);
      },
      encode(frame,dt) {
        live();
        if (!Number.isFinite(dt) || dt<=0 || dt>0.1) throw new RangeError('dt outside (0,0.1]');
        frame.computePass({label:'virtual-pipe-step'}, pass => {
          for (const kernel of stages) {
            kernel.set({sim:{ n:size, dt, ...settings }});
            pass.dispatch(kernel, Math.ceil(size*size/64));
          }
        });
      },
    };
  } catch (error) { dispose(); throw error; }
}
