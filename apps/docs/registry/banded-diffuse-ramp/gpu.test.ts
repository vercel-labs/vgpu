import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { bandedDiffuseCpu, bandedDiffuseUniform, bandedDiffuseOffsetCpu, bandedDiffuseRampCpu, bandedDiffuseSoftnessCpu } from './banded-diffuse-ramp';
import shader from './probe.wgsl';

it('integrates jumps and rejects invalid fields without modifying the palette', () => {
  const b = bandedDiffuseUniform();
  expect(bandedDiffuseCpu(.25, b, .1)).toBeCloseTo(.4);
  expect(bandedDiffuseCpu(.8, b, 0)).toBe(1);
  expect(() => bandedDiffuseUniform([.5,.4,.7], b.levels)).toThrow('thresholds');
  expect(() => bandedDiffuseCpu(.5,b,-1)).toThrow('w');
  expect(b).toEqual(bandedDiffuseUniform());
});
it('keeps a single mixed pixel at each jump at both scales', async ctx => {
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const out = target(gpu, { size: [256, 8], format: 'rgba32float' });
    const probe = effect(gpu, shader);
    frame(gpu, f => f.pass(out, probe));
    const data = await out.color.readFloats({mipLevel: 0, region: 'all'});
    const b = bandedDiffuseUniform([.25,.5,.75],[.125,.375,.625,1]);
    for (let y=0; y<8; y++) {
      const scale = y<2 ? 16 : 256;
      const w = y>=6 ? 0 : bandedDiffuseSoftnessCpu(1/scale,y>=4 ? 1/scale : 0);
      let mixed = 0;
      for (let i=0; i<256; i++) {
        const x = (i + (y>=6 ? 0 : y>=4 ? y-4+.25 : .25))/scale;
        const expected = [bandedDiffuseCpu(x,b,w),bandedDiffuseOffsetCpu(x,-.125),bandedDiffuseRampCpu(x,b.levels),w];
        const start = 4*(256*y+i);
        if (!b.levels.includes(data[start]!)) mixed++;
        expected.forEach((v,j) => expect(data[start+j]).toBeCloseTo(v,5));
      }
      if (y < 4) expect(mixed).toBe(3);
    }
  } finally { gpu.dispose(); }
});
