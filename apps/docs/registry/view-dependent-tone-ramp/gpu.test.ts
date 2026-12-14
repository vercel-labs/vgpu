import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { toneRampMap, toneRampLookupCpu, toneRampAbstractNormalCpu, toneRampDetailDepthCpu,
  toneRampDetailOrientationCpu, toneRampDetailHighlightCpu } from './view-dependent-tone-ramp';
import shader from './probe.wgsl';

it('fades by logarithmic depth and keeps the full row independent of orientation', async ctx => {
  const map = toneRampMap([.2,.3,.4,.5],[1,.8,.6,.4]);
  expect(toneRampDetailDepthCpu(4,2,8)).toBe(.5);
  expect(toneRampLookupCpu(0,toneRampDetailOrientationCpu(-.5,2),map)).toBeCloseTo(.4);
  expect(() => toneRampDetailDepthCpu(1,2,2)).toThrow('farZ');
  expect(toneRampAbstractNormalCpu([1,0,0],[-1,0,0],.5)).toEqual([1,0,0]);
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const out = target(gpu,{size:[128,4],format:'rgba32float'});
    const pass = effect(gpu,shader);
    frame(gpu, f => f.pass(out,pass));
    const values = await out.color.readFloats({mipLevel:0,region:'all'});
    const moving = toneRampMap([0,1,1,1],[0,1,1,1],[.25,.8,.9],[.75,.8,.9]);
    expect(Array.from(values.slice(1536,1540))).toEqual([1,0,0,1]);
    // Halfway along the detail axis there is one edge at .5, not two grey plateaux.
    expect(Array.from(values.slice(1024+64*4,1028+64*4))).toEqual([1,.5,0,1]);
    for (let i=0;i<128;i++) {
      const x = i/128;
      for (const [j,detail] of [0,.5,1].entries()) {
        expect(values[1024+4*i+j]).toBeCloseTo(toneRampLookupCpu(x,detail,moving,1/64),5);
      }
      const d = toneRampDetailDepthCpu(1+8*x,2,8);
      const normal = toneRampAbstractNormalCpu([1,0,0],[0,0,1],x);
      const expected = [d,toneRampDetailOrientationCpu(2*x-1,2),toneRampDetailHighlightCpu(1-2*x,3),
        toneRampLookupCpu(x,d,map),...normal,1];
      expected.forEach((v,j) => expect(values[4*i+j%4+(j>=4?512:0)]).toBeCloseTo(v,4));
    }
  } finally { gpu.dispose(); }
});
