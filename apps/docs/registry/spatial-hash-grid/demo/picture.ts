import { effect, storage, type Frame, type Gpu, type Target } from 'vgpu';
import { createSpatialHashGrid } from '../spatial-hash-grid';
import shader from './cells.wgsl';

export const TIME = 0;
export async function createGridPicture(gpu: Gpu) {
  const count = 24000;
  const grid = await createSpatialHashGrid(gpu, { count, dimensions: [160,90,1] });
  const positions = storage(gpu, count*16, 'read-write');
  const data = new Float32Array(4*count);
  const view = effect(gpu, shader, { set: { counts: grid.counts, offsets: grid.offsets, indices: grid.indices, positions } });
  return {
    encode(frame: Frame, output: Target, time: number) {
      // Interleaved currents; thickness changes as each ribbon turns edge-on.
      for (let i=0;i<count;i++) {
        const x = (i*0.61803398875 % 1)*160;
        const t = 0.057*x + 0.23*time;
        const a = i*1.723843 + 0.8*t;
        const r = 4 + 17*Math.sin(t*0.65);
        data[i*4] = x;
        data[i*4+1] = 45 + 17*Math.sin(t-2) + r*Math.cos(a) + 3*Math.sin(i*7.1);
      }
      positions.write(data);
      grid.encode(frame,positions);
      view.set({screen:{size:[...output.size],pad:[0,0]}});
      frame.pass(output,view);
    },
    dispose() {
      view.dispose(); grid.dispose();
      (positions as {destroy?:()=>void}).destroy?.();
    },
  };
}
