import { expect, it } from 'vitest';
import { effect, frame, init, sampler, target, texture } from 'vgpu/node';
import { depthFootprint } from './depth-footprint';
import probe from './probe.wgsl';

it('keeps ties out, and combines unequal footprints before division', () => {
  const a = depthFootprint([1,3,4,2], [.5,.5], 3);
  const b = depthFootprint([4,4,4,5], [.5,.5], 5);
  expect(a).toEqual([.5,.75]);
  expect((a[1]+b[1])/(a[0]+b[0])).toBe(3);
  expect(depthFootprint([1,2,3,4], [.3,.9], 1)).toEqual([0,0]);
  expect(() => depthFootprint([0,0,0,0], [0,1.1], 2)).toThrow(RangeError);
  expect(() => depthFootprint([0,0,0,0], [0,0], 2, -1)).toThrow(RangeError);
  expect(() => depthFootprint([0,0,NaN,0], [0,0], 2)).toThrow(RangeError);
});

it('matches independent scanline interpolation across a real 2×2 gather and signed soft test', async ctx => {
  const gpu = await init().catch(err => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const image = texture(gpu, { kind: '2d', size: [2,2], format: 'rgba8unorm', usage: ['copy_dst','texture_binding'] });
    // Top left is a tie, bottom right is behind; the two hits have different depths.
    const data = new Uint8Array([153,0,0,0, 102,0,0,0, 51,0,0,0, 255,0,0,0]);
    gpu.gpu.queue.writeTexture({ texture: image.gpu }, data, { bytesPerRow: 8 }, { width: 2, height: 2 });
    const pass = effect(gpu, probe, { set: { image, point: sampler(gpu, { magFilter: 'nearest', minFilter: 'nearest' }) } });
    const out = target(gpu, { size: [17,17], format: 'rgba16float' });
    frame(gpu, f => f.pass(out,pass));
    const result = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let worst = 0;
    for (let y=0; y<=16; y++) for (let x=0; x<=16; x++) {
      const phase = [x/16,y/16] as const;
      const expected = [...depthFootprint([.2,1,.4,.6],phase,.6), ...depthFootprint([-2,1,3,0],phase,1.5,2)];
      expected.forEach((v,c) => { worst = Math.max(worst,Math.abs(v-result[4*(y*17+x)+c]!)); });
    }
    expect(worst).toBeLessThan(.001);
    pass.dispose();
  } finally {
    gpu.dispose();
  }
});
