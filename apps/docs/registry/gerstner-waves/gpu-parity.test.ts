import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';

import {
  DEFAULT_WAVES,
  gerstnerUniform,
  prepareGerstner,
  sampleGerstnerPrepared,
  type GerstnerOptions,
  type GerstnerUniformValue,
} from './gerstner';
import parityShader from './parity.wgsl';

const GRID = 32;
const SPACING = 1.25;
const POSITION_TOLERANCE = 1e-4;
const NORMAL_TOLERANCE = 1e-4;
const DISPLACEMENT_TOLERANCE = 1e-6;
const MODE_POSITION = 0;
const MODE_NORMAL = 1;
const MODE_DISPLACEMENT_CHECK = 2;

type NodeGpu = Awaited<ReturnType<typeof init>>;

interface ParityCase {
  name: string;
  /** What the CPU computes. */
  options: GerstnerOptions;
  /** What the shader receives; defaults to `gerstnerUniform(options)`. */
  uniform?: GerstnerUniformValue;
  time: number;
}

// A uniform written by hand: two real waves, then non-zero waves in the slots past `count`.
// A shader that ignores `count` would add those extra waves and miss the CPU result.
const countOptions: GerstnerOptions = { waves: DEFAULT_WAVES.slice(0, 2) };
const countUniform: GerstnerUniformValue = {
  waves: [
    ...gerstnerUniform(countOptions).waves.slice(0, 2),
    ...Array.from({ length: 6 }, (_, i) => ({
      direction: [0, 1] as [number, number],
      wavelength: 2 + i,
      steepness: 0.5,
    })),
  ],
  count: 2,
  gravity: 9.81,
};

const cases: ParityCase[] = [
  { name: 'default waves, t = 0 s', options: { waves: DEFAULT_WAVES }, time: 0 },
  { name: 'default waves, t = 1.5 s', options: { waves: DEFAULT_WAVES }, time: 1.5 },
  { name: 'gravity 3.7, t = 0.8 s', options: { waves: DEFAULT_WAVES, gravity: 3.7 }, time: 0.8 },
  { name: 'non-zero waves past count, t = 0.8 s', options: countOptions, uniform: countUniform, time: 0.8 },
];

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

function render(gpu: NodeGpu, testCase: ParityCase, mode: number): Promise<Float32Array> {
  const output = target(gpu, { size: [GRID, GRID], format: 'rgba32float' });
  const pass = effect(gpu, parityShader, { label: 'gerstner-parity' });
  pass.set({
    waves: testCase.uniform ?? gerstnerUniform(testCase.options),
    params: { time: testCase.time, mode },
  });
  pass.draw({ target: output });
  // The target is released with the gpu in afterAll.
  return output.color.readFloats({ mipLevel: 0, region: 'all' }).finally(() => pass.dispose());
}

describe('gerstner.wgsl against gerstner.ts', () => {
  for (const testCase of cases) {
    it(`${testCase.name}: position, normal and displacement agree`, async (context) => {
      if (!gpu && process.env.VGPU_DOCKER_TEST) {
        // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
        throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
      }
      if (!gpu) {
        context.skip(`native WebGPU adapter unavailable: ${unavailable ?? 'init() failed'}`);
        return;
      }
      const prepared = prepareGerstner(testCase.options);
      const positions = await render(gpu, testCase, MODE_POSITION);
      const normals = await render(gpu, testCase, MODE_NORMAL);
      const displacementErrors = await render(gpu, testCase, MODE_DISPLACEMENT_CHECK);
      expect(positions.length).toBe(GRID * GRID * 4);

      let positionError = 0;
      let normalError = 0;
      let displacementError = 0;
      let maxHeight = 0;
      let maxTilt = 0;
      for (let j = 0; j < GRID; j++) {
        for (let i = 0; i < GRID; i++) {
          const x = (i - GRID / 2) * SPACING;
          const z = (j - GRID / 2) * SPACING;
          const expected = sampleGerstnerPrepared(prepared, x, z, testCase.time);
          const offset = (j * GRID + i) * 4;
          for (let c = 0; c < 3; c++) {
            positionError = Math.max(positionError, Math.abs(positions[offset + c]! - expected.position[c]!));
            normalError = Math.max(normalError, Math.abs(normals[offset + c]! - expected.normal[c]!));
            displacementError = Math.max(displacementError, Math.abs(displacementErrors[offset + c]!));
          }
          maxHeight = Math.max(maxHeight, Math.abs(expected.position[1]));
          maxTilt = Math.max(maxTilt, Math.hypot(expected.normal[0], expected.normal[2]));
        }
      }
      // Guard against a vacuous pass: the surface must move and tilt.
      expect(maxHeight).toBeGreaterThan(0.1);
      expect(maxTilt).toBeGreaterThan(0.1);
      expect(positionError).toBeLessThan(POSITION_TOLERANCE);
      expect(normalError).toBeLessThan(NORMAL_TOLERANCE);
      expect(displacementError).toBeLessThan(DISPLACEMENT_TOLERANCE);
    });
  }
});
