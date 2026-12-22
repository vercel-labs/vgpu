import weight from './weight.wgsl';
import { it, expect } from 'vitest';
import { init, target, effect, frame } from 'vgpu/node';
import { motionBlurReconstructionCpu, createMotionBlurReconstruction } from './motion-blur-reconstruction';
import fixture from './fixture.wgsl';

it('carries the near object into adjacent tiles but protects static foreground', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const probe = target(gpu, { size: [1, 1], format: 'rgba32float' });
    const check = effect(gpu, weight);
    frame(gpu, (f) => f.pass(probe, check));
    const weights = await probe.color.readFloats({ mipLevel: 0, region: 'all' });
    // Half cone × (1 - 2cm / 5cm) = .3; at 8cm no contribution.
    [0.3, 0, 0.4, 0.5].forEach((w, i) => expect(weights[i]).toBeCloseTo(w, 5));
    const size = [81, 35] as const;
    const input = target(gpu, {
      size,
      colors: [{ format: 'rgba16float' }, { format: 'rg32float' }, { format: 'r32float' }],
    });
    const draw = effect(gpu, fixture);
    const blur = createMotionBlurReconstruction(gpu, { size });
    expect(() => createMotionBlurReconstruction(gpu, { size, depthExtent: 0 })).toThrow('depthExtent');
    const old = blur.output;
    expect(() => blur.resize([0, 35])).toThrow('size');
    expect(blur.output).toBe(old);
    const run = () => frame(gpu, (f) => blur.encode(f, input.colors[0]!, input.colors[1]!, input.colors[2]!));
    for (const mode of [0, 1, 2, 3, 4, 5]) {
      draw.set({ mode });
      frame(gpu, (f) => f.pass(input, draw));
      run();
      const load = { mipLevel: 0, region: 'all' } as const;
      const [c, v, z] = await Promise.all(input.colors.map((t) => t.readFloats(load)));
      const output = await blur.output.color.readFloats(load);
      const cpu = motionBlurReconstructionCpu(size, c!, v!, z!);
      let worst = 0;
      for (let i = 0; i < cpu.length; i++) worst = Math.max(worst, Math.abs(cpu[i]! - output[i]!));
      const red = (x: number) => output[4 * (x + 81 * 12)]!;
      console.info({ mode, worst, spill: red(30), centre: red(47), foreground: red(60) });
      expect(worst).toBeLessThan(0.001);
      if (mode === 0) {
        expect(red(30)).toBeGreaterThan(0.01);
        expect(red(47)).toBe(1);
        expect(red(60)).toBe(0);
      }
      if (mode === 1) expect(output).toEqual(c);
    }
    if (!process.env.VGPU_DOCKER_TEST) {
      input.resize([1280, 720]);
      blur.resize([1280, 720]);
      draw.set({ mode: 3 });
      frame(gpu, (f) => f.pass(input, draw));
      const times = [];
      for (let i = 0; i < 35; i++) {
        const start = performance.now();
        run();
        await gpu.settled();
        if (i >= 5) times.push(performance.now() - start);
      }
      console.info('720p median ms', times.sort((a, b) => a - b)[15]);
    }
    blur.dispose();
    blur.dispose();
    expect(run).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});
