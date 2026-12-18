import { expect, it } from 'vitest';
import { frame, init, target, type Frame } from 'vgpu/mock';
import { terrain } from './terrain';
import { createGoldenHourValley, initial, sunView, valleyCamera } from './golden-hour-valley';

it('builds finite indexed slopes and a sun camera looking down the light direction', () => {
  const { vertices, indices } = terrain(48, 32);
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.every((i) => i < vertices.length / 6)).toBe(true);
  expect(indices.length).toBe(48 * 32 * 6);
  const { sunDirection: s, viewProjection: m } = sunView();
  const row = (i: number) => s[0] * m[i]! + s[1] * m[i + 4]! + s[2] * m[i + 8]!;
  expect(row(0)).toBeCloseTo(0, 10);
  expect(row(1)).toBeCloseTo(0, 10);
  expect(row(2)).toBeLessThan(0);
  expect(valleyCamera([390, 844], initial).aspect).toBeCloseTo(390 / 844);
});

it('prepares the sun map once, updating the probe only on a sky change', async () => {
  const g = await init();
  try {
    const out = target(g, { size: [64, 36] });
    const scene = await createGoldenHourValley(g, out);
    function record(encode: (f: Frame) => void) {
      const steps: string[] = [];
      frame(g, (f) => {
        const pass = f.pass.bind(f),
          compute = f.computePass.bind(f);
        f.pass = ((opts, body) => {
          const t = 'target' in opts ? opts.target : opts;
          steps.push(t === out ? 'present' : t.format);
          return pass('target' in opts ? opts : { target: opts }, body);
        }) as Frame['pass'];
        f.computePass = ((opts, body) => {
          steps.push('compute');
          return compute(opts, body);
        }) as Frame['computePass'];
        encode(f);
      });
      return steps;
    }
    expect(record(scene.prepare)).toEqual(['rgba16float', 'compute', 'rgba16float', 'r8unorm']);
    const view = ['compute', 'compute', 'compute', 'rgba16float', 'present'];
    const changed = ['rgba16float', 'compute', ...view];
    expect(record((f) => scene.encode(f, out, initial))).toEqual(changed);
    expect(record((f) => scene.encode(f, out, { ...initial, travel: 0.5 }))).toEqual(view);
    expect(record((f) => scene.encode(f, out, { ...initial, sky: 'Sky LUT' }))).toEqual(changed);
    scene.dispose();
  } finally {
    g.dispose();
  }
});
