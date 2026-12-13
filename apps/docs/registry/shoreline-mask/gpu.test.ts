import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { shorelineCrestCpu, shorelineMaskCpu, shorelinePhaseCpu, shorelineUniform } from './shoreline';
import probe from './probe.wgsl';

it('separates wet land, the waterline and submerged crests', () => {
  const o = shorelineUniform();
  expect(shorelineMaskCpu(o,0,0,0)).toEqual({water:1,wet:1,foam:1});
  expect(shorelineMaskCpu(o,-0.3,0,0)).toEqual({water:0,wet:0.5,foam:0});
  expect(shorelineMaskCpu(o,0,1.2,0)).toEqual({water:0.5,wet:1,foam:3/16});
  expect(shorelineMaskCpu(o,3,0,0).foam).toBe(0);
  expect(shorelinePhaseCpu(o,-1.5,0)).toBeCloseTo(0.5);
  expect(shorelineCrestCpu(0.1,2)).toBe(3/8);
  for (const key of Object.keys(o)) expect(() => shorelineUniform({[key]:NaN})).toThrow(key);
  expect(() => shorelineUniform({spacing:0})).toThrow('spacing');
  expect(() => shorelineMaskCpu(o,0,-1,0)).toThrow('footprint');
});

it('matches the Fourier reference for incoming, stationary and retreating waves', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const count = 4096;
  const out = storage(gpu,count*16,'read-write');
  const kernel = compute(gpu,probe,{set:{results:out}});
  try {
    let error = 0;
    for (const options of [shorelineUniform(), shorelineUniform({speed:0}),
      shorelineUniform({wetHeight:1.75,surfDepth:4.25,speed:-0.75,spacing:0.875})]) {
      kernel.set({options});
      kernel.dispatch(count/64);
      const data = new Float32Array(await out.read());
      for (let i=0;i<count;i++) {
        const depth = (i%256-64)/32;
        const footprint = Math.floor(i/256)**2/64;
        const phase = shorelinePhaseCpu(options,(i%61-30)/8,(i%31-15)/16);
        const {water, wet, foam} = shorelineMaskCpu(options,depth,footprint,phase);
        [water,wet,foam,phase].forEach((expected,j) => {
          const delta = Math.abs(data[4*i+j]!-expected);
          error = Math.max(error,j===3 ? Math.min(delta,Math.abs(1-delta)) : delta);
        });
      }
    }
    console.log('proof: max mask or circular phase error',error);
    expect(error).toBeLessThan(0.00001);
  } finally { kernel.dispose(); gpu.dispose(); }
});
