import {expect,it,vi} from 'vitest';
import {frame,init} from 'vgpu/mock';
import {createReef,reefSeed} from './reef';
import {fish,shark,reefGarden} from './geometry';

it('decodes complete triangles and a finite school',()=>{
  const {positions,velocities}=reefSeed();
  for(const data of [fish,shark,positions,velocities]) expect(data.every(Number.isFinite)).toBe(true);
  for (const data of [fish,shark]) {
    expect(data.length%24).toBe(0);
    const x=data.filter((_,i)=>i%8===0);
    expect(Math.min(...x)).toBeCloseTo(-0.55);
    expect(Math.max(...x)).toBeCloseTo(0.45);
  }
  expect(fish.length/24).toBeLessThanOrEqual(135); // repeated 2,304 times
  expect(shark.length).toBeGreaterThan(fish.length);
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

it('keeps coral normals unit length and the sand channel clear',()=>{
  const garden=reefGarden();
  expect(garden.length%24).toBe(0);
  expect(garden.length/24).toBeLessThan(405000);
  let error=0, clearance=Infinity;
  for(let i=0;i<garden.length;i+=8) {
    clearance=Math.min(clearance,Math.abs(garden[i]!-15));
    const length=Math.hypot(garden[i+4]!,garden[i+5]!,garden[i+6]!);
    error=Math.max(error,Math.abs(length-1));
  }
  expect(error).toBeLessThan(1e-5);
  expect(clearance).toBeGreaterThan(1);
});
