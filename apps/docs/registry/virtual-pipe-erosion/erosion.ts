import { compute, storage, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import shader from './passes/step.wgsl';
export { virtualPipeStepCpu } from './reference';

export interface VirtualPipeErosion {
  readonly state: StorageBuffer;
  readonly flux: StorageBuffer;
  set(values: { rain?: number; evaporation?: number }): void;
  encode(frame: Frame, dt: number): void;
  reset(): void;
  dispose(): void;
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
    let rain = 0, evaporation = 0;
    return {
      state, flux, dispose, reset,
      set({rain: r=rain, evaporation: e=evaporation}) {
        live();
        if (!Number.isFinite(r) || r<0 || r>1) throw new RangeError('rain outside [0,1]');
        if (!Number.isFinite(e) || e<0 || e>1) throw new RangeError('evaporation outside [0,1]');
        rain = r; evaporation = e;
      },
      encode(frame,dt) {
        live();
        if (!Number.isFinite(dt) || dt<=0 || dt>0.1) throw new RangeError('dt outside (0,0.1]');
        frame.computePass({label:'virtual-pipe-step'}, pass => {
          for (const kernel of stages) {
            kernel.set({sim:{ n:size, dt, rain, evaporation }});
            pass.dispatch(kernel, Math.ceil(size*size/64));
          }
        });
      },
    };
  } catch (error) { dispose(); throw error; }
}
