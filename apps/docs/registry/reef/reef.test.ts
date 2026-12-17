import {expect,it,vi} from 'vitest';
import {frame,init} from 'vgpu/mock';
import {createReef,reefSeed} from './reef';
import {fish,shark} from './geometry';

it('decodes complete triangles and a finite school',()=>{
  const {positions,velocities}=reefSeed();
  for(const data of [fish,shark,positions,velocities]) expect(data.every(Number.isFinite)).toBe(true);
  for(const data of [fish,shark]) expect(data.length).toBe(115*3*8);
  expect(positions.length).toBe(2304*4);
});

it('builds the grid before steering, then draws the scene',async()=>{
  const gpu=await init();
  try {
    const reef=await createReef(gpu,[64,36]);
    frame(gpu,f=>{
      const compute=vi.spyOn(f,'computePass');
      const draw=vi.spyOn(f,'pass');
      reef.encode(f,0,1/60);
      expect(compute.mock.calls.map(([o])=>(o as {label:string}).label)).toEqual(['grid-count','blelloch-scan','grid-scatter','boids-step','stable-fluids','reef-camera']);
      // Shadow map, surfaces, then the water pass with the marine snow.
      expect(draw).toHaveBeenCalledTimes(3);
      expect(draw.mock.invocationCallOrder[0]).toBeGreaterThan(compute.mock.invocationCallOrder[5]!);
    });
    reef.dispose();
  } finally {gpu.dispose();}
});
