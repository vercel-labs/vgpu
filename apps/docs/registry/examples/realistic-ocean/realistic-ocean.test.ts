/**
 * Wiring tests of the realistic-ocean example on the mock adapter: the order of the passes it adds
 * to the caller's frame, that it never opens a frame itself, and its errors. The picture itself is
 * checked on a real GPU in `gpu.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frame, init, target } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

const spies = vi.hoisted(() => ({ frame: vi.fn(), frameLoop: vi.fn() }));
vi.mock('vgpu', async (importOriginal) => {
  const original = await importOriginal<typeof import('vgpu')>();
  spies.frame.mockImplementation(original.frame as (...args: unknown[]) => unknown);
  spies.frameLoop.mockImplementation(original.frameLoop as (...args: unknown[]) => unknown);
  return { ...original, frame: spies.frame, frameLoop: spies.frameLoop };
});

import { createRealisticOcean, type RealisticOcean, type RealisticOceanFrame } from './realistic-ocean';

type Gpu = Awaited<ReturnType<typeof init>>;
type Step = { kind: 'compute' } | { kind: 'pass'; target: Target };

const SIZE: [number, number] = [64, 36];
const VALUES: RealisticOceanFrame = {
  time: 1,
  deltaSeconds: 1 / 60,
  camera: { position: [0, 4, 0], target: [0.3, 3.9, -1] },
};

/** Runs `body` in a real mock frame whose passes are recorded in order. */
function recordFrame(gpu: Gpu, body: (frame: Frame) => void): Step[] {
  const steps: Step[] = [];
  frame(gpu, (current) => {
    const pass = current.pass.bind(current);
    const computePass = current.computePass.bind(current);
    current.pass = ((options: Target | { target: Target }, draw: Parameters<Frame['pass']>[1]) => {
      steps.push({ kind: 'pass', target: 'target' in options && !('color' in options) ? options.target : (options as Target) });
      return pass(options as Target, draw);
    }) as Frame['pass'];
    current.computePass = ((...args: Parameters<Frame['computePass']>) => {
      steps.push({ kind: 'compute' });
      return (computePass as (...a: unknown[]) => void)(...args);
    }) as Frame['computePass'];
    body(current);
  });
  return steps;
}

let gpu: Gpu;
let ocean: RealisticOcean;
let output: Target;

beforeEach(async () => {
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
  gpu = await init();
  output = target(gpu, { size: SIZE, format: 'rgba8unorm-srgb' });
  ocean = await createRealisticOcean(gpu, { size: SIZE, sunDirection: [0, 0.14, -1] });
});

afterEach(() => {
  ocean.dispose();
  gpu.dispose();
});

describe('createRealisticOcean', () => {
  it('adds the field, foam, sky, one HDR pass, the bloom and the tone map, in that order, writing output last', () => {
    const steps = recordFrame(gpu, (current) => ocean.encode(current, VALUES, output));
    expect(steps[0]).toEqual({ kind: 'compute' });
    const targets = steps.flatMap((step) => (step.kind === 'pass' ? [step.target] : []));
    const hdrIndex = targets.indexOf(ocean.hdr);
    expect(targets.filter((t) => t === ocean.hdr)).toHaveLength(1);
    expect(targets.at(-1)).toBe(output);
    expect(targets.filter((t) => t === output)).toHaveLength(1);
    // Bake + foam + three sky tables on the first frame come before the HDR pass; the bloom between it and the output.
    expect(hdrIndex).toBeGreaterThanOrEqual(2);
    expect(targets.length - 1 - hdrIndex).toBeGreaterThan(1);
  });

  it('re-renders no sky table when nothing changed, one after a new sun', () => {
    recordFrame(gpu, (current) => ocean.encode(current, VALUES, output));
    const passes = (steps: Step[]) => steps.filter((step) => step.kind === 'pass').length;
    const still = passes(recordFrame(gpu, (current) => ocean.encode(current, VALUES, output)));
    ocean.set({ sunDirection: [0, 0.5, -1] });
    const moved = passes(recordFrame(gpu, (current) => ocean.encode(current, VALUES, output)));
    expect(moved).toBe(still + 1);
  });

  it('never opens, loops or submits a frame of its own', () => {
    recordFrame(gpu, (current) => ocean.encode(current, VALUES, output));
    ocean.set({ exposure: 2, bloomIntensity: 0.05, foamThreshold: 0.8 });
    ocean.reset();
    ocean.resize([32, 18]);
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
  });

  it('rejects an output of another size and names resize; accepts it after resize', () => {
    const small = target(gpu, { size: [32, 18], format: 'rgba8unorm-srgb' });
    expect(() => recordFrame(gpu, (current) => ocean.encode(current, VALUES, small))).toThrow(/resize/);
    ocean.resize([32, 18]);
    expect(ocean.hdr.size).toEqual([32, 18]);
    expect(() => recordFrame(gpu, (current) => ocean.encode(current, VALUES, small))).not.toThrow();
  });

  it('throws after dispose, and dispose twice does nothing', () => {
    ocean.dispose();
    expect(() => ocean.dispose()).not.toThrow();
    expect(() => recordFrame(gpu, (current) => ocean.encode(current, VALUES, output))).toThrow(/disposed/);
    expect(() => ocean.set({ exposure: 1 })).toThrow(/disposed/);
  });
});
