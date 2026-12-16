import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import probe from './probe.wgsl';
import { strandDiffuseCpu, strandShiftTangentCpu, strandSpecularCpu } from './strand-anisotropic-highlights';

// Independent angle reference: tilt by atan(shift), then measure the angle to H.
function reference(x: number) {
  const tilt = Math.atan(x);
  const angle = Math.acos(x);
  const rotated = Math.acos(x * Math.cos(tilt));
  function lobe(a: number, power: number) {
    const back = Math.max(0, -Math.cos(a));
    return (1 - 3 * back ** 2 + 2 * back ** 3) * Math.sin(a) ** power;
  }
  return [0, Math.cos(tilt), Math.sin(tilt), Math.sin(angle),
    lobe(angle, 2), lobe(angle, 37), lobe(rotated, 8), Math.sin(rotated)];
}

it('matches signed tilts, broadside, end-on and back-facing lobes on CPU', () => {
  const t = [0, 1, 0] as const;
  for (let i = -32; i <= 32; i++) {
    const x = i / 32;
    const h = [Math.sqrt(1 - x*x), x, 0] as const;
    const shifted = strandShiftTangentCpu(t, [0, 0, 1], x);
    const actual = [...shifted, strandDiffuseCpu(t, h), strandSpecularCpu(t, h, 2),
      strandSpecularCpu(t, h, 37), strandSpecularCpu(shifted, h, 8), strandDiffuseCpu(shifted, h)];
    reference(x).forEach((v, j) => expect(actual[j]).toBeCloseTo(v, 10));
  }
});

it('checks all three linked helpers on a GPU against the angle reference', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [65, 2], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    frame(gpu, f => f.pass(output, pass));
    const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
    for (let i = 0; i < 65; i++) {
      reference(i / 32 - 1).forEach((v, j) => {
        const index = 4 * (i + 65 * Math.floor(j / 4)) + j % 4;
        expect(data[index], `column ${i}, component ${j}`).toBeCloseTo(v, 4);
      });
    }
  } finally {
    gpu.dispose();
  }
});
