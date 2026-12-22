import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { shorelineMaskCpu, shorelineUniform } from './shoreline';
import probe from './probe.wgsl';

it('separates wet land, the waterline and foam coverage', () => {
  const o = shorelineUniform();
  expect(shorelineMaskCpu(o,0,0)).toEqual({water:1,wet:1,foam:1});
  expect(shorelineMaskCpu(o,-0.3,0)).toEqual({water:0,wet:0.5,foam:0});
  const boundary = shorelineMaskCpu(o,0,1.2);
  expect(boundary.wet).toBeCloseTo(20/27,12);
  expect(boundary.foam).toBe(0.5);
  expect(boundary.water).toBe(0.5);
  for (const key of Object.keys(o)) expect(() => shorelineUniform({[key]:NaN})).toThrow(key);
  expect(() => shorelineUniform({surfDepth:0})).toThrow('surfDepth');
  expect(() => shorelineMaskCpu(o,0,-1)).toThrow('footprint');
});

it('has one connected foam edge with no offshore peaks', () => {
  for (const surfDepth of [0.001,3,4.8,10000]) {
    const o = shorelineUniform({surfDepth});
    for (const width of [0,0.1,2,12]) {
      let previous = 1;
      for (let i=0; i<=128; ++i) {
        const m = shorelineMaskCpu(o,surfDepth*i/128,width);
        const coverage = m.foam/m.water;
        expect(coverage).toBeLessThanOrEqual(previous);
        if (i===32) expect(coverage).toBeCloseTo(27/32,10);
        previous = coverage;
      }
      expect(previous).toBe(0);
    }
  }
});

it('matches the depth reference across pixel widths', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const count = 4096;
  const out = storage(gpu,count*16,'read-write');
  const kernel = compute(gpu,probe,{set:{results:out}});
  try {
    let error = 0;
    for (const options of [shorelineUniform(), shorelineUniform({surfDepth:0.5}),
      shorelineUniform({wetHeight:1.75,surfDepth:4.25})]) {
      kernel.set({options});
      kernel.dispatch(count/64);
      const data = new Float32Array(await out.read());
      for (let i=0;i<count;i++) {
        const depth = (i%256-64)/32;
        const footprint = Math.floor(i/256)**2/64;
        const {water, wet, foam} = shorelineMaskCpu(options,depth,footprint);
        [water,wet,foam].forEach((expected,j) => {
          const delta = Math.abs(data[4*i+j]!-expected);
          error = Math.max(error,delta);
        });
      }
    }
    console.log('proof: max mask error',error);
    expect(error).toBeLessThan(0.00001);
  } finally { kernel.dispose(); gpu.dispose(); }
});

/** Uniform subpixel integration of the unfiltered signal, independent of the fade. */
function box(center: number, span: number, value: (x: number) => number) {
  let sum = 0;
  for (let i=0; i<400; i++) sum += value(center + span*((i+0.5)/400-0.5));
  return sum/400;
}

it('keeps the wet band within 0.08 of a subpixel box average on steep banks', () => {
  const o = shorelineUniform();
  for (const width of [0.05,0.3,0.6,1.2,6]) {
    let worst = 0;
    for (let i=-400;i<=400;i++) {
      const depth = i/100;
      const average = box(depth,width,d => {
        const t = Math.min(1,Math.max(0,-d/o.wetHeight));
        return 1-t*t*(3-2*t);
      });
      worst = Math.max(worst,Math.abs(shorelineMaskCpu(o,depth,width).wet-average));
    }
    console.log('wet width and error',width,worst);
    expect(worst).toBeLessThan(0.08);
  }
});
