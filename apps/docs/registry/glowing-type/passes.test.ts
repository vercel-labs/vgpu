import { expect, it } from 'vitest';
import { frame, init, target, type Frame, type Target } from 'vgpu/mock';
import { createSign, initialView } from './glowing-type';

it('encodes both distance fields, intervals, glow and a single presentation pass', async () => {
  const gpu = await init();
  try {
    const output = target(gpu,{size:[64,36]});
    const sign = createSign(gpu);
    const passes: Target[] = [];
    frame(gpu,f => {
      const pass = f.pass.bind(f);
      f.pass = ((dest: Target | {target:Target},draw: Parameters<Frame['pass']>[1]) => {
        passes.push('target' in dest ? dest.target : dest);
        return pass(dest as Target,draw);
      }) as Frame['pass'];
      sign.encode(f,output,0,initialView());
    });
    // Letters, 9 flood passes, lamps and discs, pooled mask, 8 flood
    // passes, 5 traces + 4 merges, mean, resolve, 2 scatter passes, 7 bloom passes, fog.
    expect(passes).toHaveLength(42);
    expect(passes[12]!.size).toEqual([32,18]);
    expect(passes[31]!.size).toEqual([64,36]);
    expect(passes[32]!.size).toEqual([16,36]);
    expect(passes[33]!.size).toEqual([16,9]);
    expect(passes.filter(p => p===output)).toHaveLength(1);
    expect(passes.at(-1)).toBe(output);
    sign.dispose();
  } finally { gpu.dispose(); }
});
