import { expect, it } from 'vitest';
import { frame, init, target, type Target, type Frame } from 'vgpu/mock';
import { createRockyCoast } from './rocky-coast';

it('evolves the field before foam, clouds, opaque scene and display', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [128, 72], format: 'rgba8unorm' });
    const coast = await createRockyCoast(gpu, output.size);
    frame(gpu, f => coast.encode(f, output, 0, 0));
    const steps: string[] = [];
    frame(gpu, f => {
      const pass = f.pass.bind(f);
      const compute = f.computePass.bind(f);
      f.computePass = ((...args: Parameters<Frame['computePass']>) => {
        steps.push('compute');
        return (compute as (...a: unknown[]) => void)(...args);
      }) as Frame['computePass'];
      f.pass = ((options: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
        const current = 'target' in options && !('color' in options) ? options.target : options as Target;
        steps.push(current === output ? 'display' : `${current.size.join('x')}`);
        pass(options as Target, body);
      }) as Frame['pass'];
      coast.encode(f, output, 0.1, 0.1);
    });
    expect(steps).toEqual(['compute', '256x256', '256x256', '512x512', '64x36', '128x72', 'display']);
    coast.dispose();
  } finally {
    gpu.dispose();
  }
});
