import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createJumpFlood, jumpFloodSteps } from './jump-flood';
import { reference } from './reference';

it('covers the longer side, including unit and odd sizes', () => {
  expect(jumpFloodSteps([1,1], false)).toEqual([]);
  expect(jumpFloodSteps([3,9])).toEqual([8,4,2,1,1]);
  expect(() => jumpFloodSteps([2049,2])).toThrow(/size/);
  expect(() => jumpFloodSteps([4,2], 1 as unknown as boolean)).toThrow(/extraPass/);
});

it('compares both channels to exhaustive nearest centres', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const size = [31,19] as const;
    const mask = target(gpu, {size, format: 'rgba16float'});
    const draw = effect(gpu, prepareShader(`
      struct Params { n: u32 }
      @group(0) @binding(0) var<uniform> params: Params;
      @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
        if (params.n == 20u) {
          let ring = abs(length(p.xy - vec2f(15.5,9.5)) - 7.0) < 0.6;
          return vec4f(select(0.0,1.0,ring));
        }
        let i = u32(p.x) + 31u * u32(p.y);
        let hash = ((i + params.n) * 2654435761u) ^ (i * 7919u);
        let on = select(hash % 41u == 0u, i == 0u, params.n == 2u);
        return vec4f(select(f32(params.n),select(0.0,0.5,on),params.n >= 2u));
      }`));
    for (const extraPass of [false,true]) {
      const flood = createJumpFlood(gpu, {size, extraPass});
      const output = flood.distance;
      expect(() => flood.resize([0,1])).toThrow(/size/);
      expect(flood.distance).toBe(output);
      let misses = 0, worst = 0, total = 0;
      for (let n = 0; n <= 20; n++) {
        draw.set({params: {n}});
        frame(gpu, f => { f.pass(mask,draw); flood.encode(f,mask); });
        const read = {mipLevel: 0, region: 'all'} as const;
        const pixels = await mask.color.readFloats(read);
        const actual = await output.color.readFloats(read);
        const expected = reference(...size, Array.from(pixels.filter((_,i) => i%4 === 0)));
        expected.forEach(([r,g],i) => {
          // A half can truncate by one ULP. Identify a different seed only outside that bin.
          const error = Math.max(...[r,g].map((value,c) => {
            const observed = actual[i*4+c]!;
            const ulp = 2 ** (Math.floor(Math.log2(Math.abs(value))) - 10);
            if (Math.abs(observed-value) <= ulp) return 0;
            return Math.abs(Math.sign(observed)*Math.sqrt(Math.round(observed**2))-value);
          }));
          if (error > 0) misses++;
          worst = Math.max(worst,error);
          total++;
        });
        if (n <= 2) expect(worst).toBe(0);
        if (n === 19) {
          console.log({extraPass, misses, total, worst});
          expect(misses).toBe(extraPass ? 2 : 13);
          expect(worst).toBeCloseTo(extraPass ? 0.877252 : 2, 4);
          // Measure the ring separately from the original sparse fixtures.
          misses = worst = total = 0;
        }
      }
      console.log({ring:true, extraPass, misses, total, worst});
      expect(misses / total).toBeLessThan(0.005);
      expect(worst).toBeLessThan(0.5);
      flood.resize([2,3]);
      expect(flood.distance).not.toBe(output);
      flood.dispose(); flood.dispose();
      expect(() => flood.distance).toThrow(/disposed/);
    }
  } finally { gpu.dispose(); }
});
