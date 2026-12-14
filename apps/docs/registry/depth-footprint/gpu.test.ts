import { expect, it } from 'vitest';
import { effect, frame, init, sampler, target, texture } from 'vgpu/node';
import { depthFootprint } from './depth-footprint';
import centre from './centre.wgsl';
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

it('tracks alternating texels through centres and respects small feathers and unbiased hits', async ctx => {
  const gpu = await init().catch(err => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const stripes = texture(gpu, { kind: '2d', size: [4,1], format: 'rgba8unorm', usage: ['copy_dst','texture_binding'] });
    const data = new Uint8Array([0,0,0,0, 255,0,0,0, 0,0,0,0, 255,0,0,0]);
    gpu.gpu.queue.writeTexture({ texture: stripes.gpu }, data, { bytesPerRow: 16 }, { width: 4, height: 1 });
    const pass = effect(gpu, centre, { set: { stripes, point: sampler(gpu, { magFilter: 'nearest', minFilter: 'nearest' }) } });
    const out = target(gpu, { size: [513,2], format: 'rgba32float' });
    frame(gpu, f => f.pass(out,pass));
    const result = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let wrong = 0, worst = 0;
    for (let y=0; y<2; y++) for (let x=0; x<513; x++) {
      const distance = Math.abs(x-256)/16384;
      const i = 4*(y*513+x);
      const error = Math.abs(result[i]! - (y ? 1-distance : distance));
      worst = Math.max(worst,error);
      if (error > 1e-5) wrong++;
      expect(result[i+1]).toBe(0);
      expect(result[i+2]).toBeCloseTo(.15625, 3); // smoothstep at one quarter
      expect(result[i+3]).toBe(1); // 0.49 passes 0.50 without a hidden bias
    }
    expect(wrong, `maximum error ${worst}`).toBe(0);
    expect(worst).toBeLessThan(1e-5);
    pass.dispose();
  } finally {
    gpu.dispose();
  }
});

it('cannot recover a missed wire; wider kernels reduce a one-texel coverage jump', () => {
  // At a texel centre only the upper-left sample contributes. Move the wire
  // out of the kernel: a single covered texel is replaced by background.
  function coverage(width: number, wire: number) {
    const depth = (x: number) => x === wire ? .25 : 1;
    let sum = 0;
    for (let x = 0; x < width; x++) {
      sum += depthFootprint([depth(x), depth(x+1), depth(x+1), depth(x)], [0,0], .5)[0];
    }
    return sum / width;
  }
  for (const width of [1,3,5]) {
    expect(coverage(width, -1)).toBe(0);
    expect(coverage(width, 0) - coverage(width, -1)).toBe(1 / width);
  }
});
