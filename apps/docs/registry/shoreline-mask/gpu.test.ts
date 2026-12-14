import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { shorelineCrestCpu, shorelineMaskCpu, shorelinePhaseCpu, shorelineUniform } from './shoreline';
import probe from './probe.wgsl';

it('separates wet land, the waterline and submerged crests', () => {
  const o = shorelineUniform();
  expect(shorelineMaskCpu(o,0,0,0)).toEqual({water:1,wet:1,foam:1});
  expect(shorelineMaskCpu(o,-0.3,0,0)).toEqual({water:0,wet:0.5,foam:0});
  const boundary = shorelineMaskCpu(o,0,1.2,0);
  expect(boundary.wet).toBeCloseTo(20/27,12);
  expect(boundary.foam).toBe(3/16);
  expect(boundary.water).toBe(0.5);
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
      expect(data.every((v,j) => j%4!==3 || (v>=0 && v<1))).toBe(true);
      for (let i=0;i<count;i++) {
        const depth = (i%256-64)/32;
        const footprint = Math.floor(i/256)**2/64;
        const phase = shorelinePhaseCpu(options,(i%61-30)/8,(i%31-15)/16+1/256);
        const {water, wet, foam} = shorelineMaskCpu(options,depth,footprint,phase);
        [water,wet,foam,phase].forEach((expected,j) => {
          const delta = Math.abs(data[4*i+j]!-expected);
          error = Math.max(error,delta);
        });
      }
    }
    console.log('proof: max mask or direct phase error',error);
    expect(error).toBeLessThan(0.00001);
  } finally { kernel.dispose(); gpu.dispose(); }
});

/** Uniform subpixel integration of the unfiltered signal, independent of the fade. */
function box(center: number, span: number, value: (x: number) => number) {
  let sum = 0;
  for (let i=0; i<400; i++) sum += value(center + span*((i+0.5)/400-0.5));
  return sum/400;
}

it('removes unresolved crest harmonics without changing the box mean', () => {
  let worst = 0;
  for (const span of [0.25,0.3,0.4,0.5,0.6,0.75,0.9]) {
    let mean = 0, second = 0;
    for (let i=0;i<128;i++) {
      const x = i/128;
      const filtered = shorelineCrestCpu(x,span);
      const average = box(x,span,t => Math.cos(Math.PI*t)**4);
      mean += (filtered-average)/128;
      second += filtered*Math.cos(4*Math.PI*x)/64;
      worst = Math.max(worst,Math.abs(filtered-average));
      if (span>=0.5) expect(filtered).toBeCloseTo(3/8,10);
    }
    expect(mean).toBeCloseTo(0,10);
    expect(second).toBeCloseTo(0,10);
  }
  // Nyquist suppression deliberately attenuates more than a box filter.
  console.log('max crest difference from box',worst);
  expect(worst).toBeLessThan(0.36);
});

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
      worst = Math.max(worst,Math.abs(shorelineMaskCpu(o,depth,width,0).wet-average));
    }
    console.log('wet width and error',width,worst);
    expect(worst).toBeLessThan(0.08);
  }
});
