import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import { nishitaEarthCpu, nishitaSingleScatterCpu, type NishitaVector } from './nishita-single-scatter';
import shader from './probe.wgsl';

const up = [0, 1, 0] as const;
const down = [0, -1, 0] as const;
const forward = [0, 0, -1] as const;
const orbit = [0, 7000, 0] as const;
const ground = [0, 6360, 0] as const;
const earth = nishitaEarthCpu();

it('integrates a vertical molecular column with constant total optical depth', () => {
  // Looking straight up into the sun, the two paths partition the same column.
  const rgb = nishitaSingleScatterCpu(ground, up, up, { ...earth, mie: 0 }, 512, 512);
  earth.rayleigh.forEach((beta, c) => {
    const tau = beta * 8 * (1 - Math.exp(-100 / 8));
    expect(rgb[c]).toBeCloseTo(3 / (8 * Math.PI) * tau * Math.exp(-tau), 5);
  });
});

it('returns black for empty intervals, solid ground, zero steps and night', () => {
  for (const [o, d, s, v, l] of [
    [ground, down, up, 8, 8], [orbit, down, down, 8, 8], [orbit, up, up, 8, 8],
    [orbit, down, up, 0, 8], [orbit, down, up, 8, 0], [[0, 0, 0], up, up, 8, 8],
  ] as const) expect(nishitaSingleScatterCpu(o, d, s, earth, v, l)).toEqual([0, 0, 0]);
});

// Mutation checks on Metal (each row failed the RGB comparison):
// Shader change                       First failing ray (height above ground)
// Ignore planet shadow                 10 km limb, sun below horizon
// Drop sun optical depth               orbital nadir, overhead sun
// Drop accumulated view depth          orbital nadir, overhead sun
// Reverse aerosol phase cosine         orbital nadir, overhead sun
// Integrate past ground                orbital nadir, overhead sun
it('matches the CPU integral across the limb, surface, shadow and forward peak', async (ctx) => {
  const gpu = await init().catch((error: unknown) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(`No native GPU: ${String(error)}`);
  });
  const rays: [NishitaVector, NishitaVector, NishitaVector][] = [
    [orbit, down, up], [orbit, down, down], [orbit, up, up], [ground, down, up],
    [ground, up, up], [ground, up, forward], [[0, 6364, 0], forward, up],
    [[0, 6360, 2000], forward, forward], [[0, 6460, 2000], forward, up],
  ];
  for (const height of [-20, 1, 10, 50, 101]) {
    for (const sun of [up, forward, [0, -0.1, -Math.sqrt(0.99)] as const]) {
      rays.push([[0, 6360 + height, 2000], forward, sun]);
    }
  }
  for (const x of [0.1, 0.5, 0.9, 0.91, 0.92, 0.95]) {
    rays.push([orbit, [x, -Math.sqrt(1 - x * x), 0], [0.6, 0.8, 0]]);
  }
  try {
    const output = target(gpu, { size: [1, 1], format: 'rgba32float' });
    const pass = effect(gpu, shader);
    try {
      for (const [origin, direction, sun] of rays) {
        pass.set({ ray: { origin, direction, sun } });
        pass.draw({ target: output });
        const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
        const expected = nishitaSingleScatterCpu(origin, direction, sun, earth, 64, 32);
        expected.forEach((value, i) => {
          expect(Math.abs(data[i]! - value), `${origin} ${direction} ${sun} channel ${i}`).toBeLessThan(2e-6 + 0.002 * value);
        });
      }
    } finally { pass.dispose(); }
  } finally { gpu.dispose(); }
});
