import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, frame, getMockGPUDeviceInstrumentation, init, target } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The primitive imports `frame` and `frameLoop` from 'vgpu'. Wrap them so the tests can prove it never
// calls either: the experience owns the frame. (The tests import from 'vgpu/mock', a separate
// module id, so their own frames are not counted.)
//
// The same wrapper records every effect the primitive creates, with its label and the bindings it was
// given (at creation and through `set`), so the tests can tell which effect renders into which
// target and what it samples.
interface EffectRecord {
  label: string;
  bindings: Record<string, unknown>;
}
const spies = vi.hoisted(() => ({
  frame: vi.fn(),
  frameLoop: vi.fn(),
  effects: new WeakMap<object, { label: string; bindings: Record<string, unknown> }>(),
}));
vi.mock('vgpu', async (importOriginal) => {
  const original = await importOriginal<typeof import('vgpu')>();
  spies.frame.mockImplementation(original.frame as (...args: unknown[]) => unknown);
  spies.frameLoop.mockImplementation(original.frameLoop as (...args: unknown[]) => unknown);
  const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
  const merge = (into: Record<string, unknown>, values: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(values)) {
      const existing = into[key];
      into[key] = isPlain(value) && isPlain(existing) ? { ...existing, ...value } : value;
    }
  };
  const recordingEffect: typeof original.effect = (gpu, shader, opts) => {
    const created = original.effect(gpu, shader, opts);
    const record: EffectRecord = { label: opts?.label ?? '', bindings: {} };
    merge(record.bindings, (opts?.set ?? {}) as Record<string, unknown>);
    spies.effects.set(created, record);
    const set = created.set.bind(created);
    created.set = (values) => {
      merge(record.bindings, values as Record<string, unknown>);
      return set(values);
    };
    return created;
  };
  return { ...original, effect: recordingEffect, frame: spies.frame, frameLoop: spies.frameLoop };
});

import { createPyramidBloom, pyramidBloomLevelSizes, type PyramidBloom } from './pyramid-bloom';

type Gpu = Awaited<ReturnType<typeof init>>;

interface RecordedPass {
  /** The target the pass renders into. */
  target: Target;
  /** True when the pass was opened with `clear: false`, which keeps the existing contents. */
  preserves: boolean;
  /** Label of the effect the pass draws, and the bindings it had when the pass was opened. */
  label: string;
  bindings: Record<string, unknown>;
}

/** A frame that records the passes it is asked to open instead of encoding them. */
function recordingFrame(): { frame: Frame; passes: RecordedPass[] } {
  const passes: RecordedPass[] = [];
  const recorder = {
    pass(first: Target | { target: Target; clear?: unknown }, body: object) {
      const record = spies.effects.get(body);
      const label = record?.label ?? '';
      const bindings = { ...(record?.bindings ?? {}) };
      if ('target' in first) passes.push({ target: first.target, preserves: first.clear === false, label, bindings });
      else passes.push({ target: first, preserves: false, label, bindings });
    },
  };
  return { frame: recorder as unknown as Frame, passes };
}

const SIZE_1280_720: [number, number] = [1280, 720];
const LEVELS_1280_720 = [
  [640, 360],
  [320, 180],
  [160, 90],
  [80, 45],
  [40, 22],
  [20, 11],
];

let gpu: Gpu;
let input: Target;
let output: Target;

beforeEach(async () => {
  gpu = await init();
  input = target(gpu, { size: SIZE_1280_720, format: 'rgba16float' });
  output = target(gpu, { size: SIZE_1280_720, format: 'rgba16float' });
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
});

afterEach(() => {
  gpu.dispose();
});

describe('pyramidBloomLevelSizes', () => {
  it('halves the input at every level: 1280 x 720 with 6 levels', () => {
    expect(pyramidBloomLevelSizes(SIZE_1280_720, 6)).toEqual(LEVELS_1280_720);
  });

  it('defaults to 6 levels', () => {
    expect(pyramidBloomLevelSizes(SIZE_1280_720)).toHaveLength(6);
  });

  it('reduces the levels so that no level is smaller than 2 px', () => {
    // 64 -> 32, 16, 8, 4, 2; a sixth level would be 1 px.
    expect(pyramidBloomLevelSizes([64, 64], 8)).toEqual([
      [32, 32],
      [16, 16],
      [8, 8],
      [4, 4],
      [2, 2],
    ]);
    // The shorter side limits: 100 x 12 -> 50 x 6, 25 x 3; the next would be 12 x 1.
    expect(pyramidBloomLevelSizes([100, 12], 6)).toEqual([
      [50, 6],
      [25, 3],
    ]);
    for (const size of [[64, 64], [100, 12], [1280, 720], [301, 77], [4, 4]] as [number, number][]) {
      for (const [width, height] of pyramidBloomLevelSizes(size, 12)) {
        expect(width).toBeGreaterThanOrEqual(2);
        expect(height).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('keeps the requested count when it fits', () => {
    expect(pyramidBloomLevelSizes(SIZE_1280_720, 3)).toEqual(LEVELS_1280_720.slice(0, 3));
  });

  it('rejects an input whose first level would be under 2 px, and bad arguments', () => {
    expect(() => pyramidBloomLevelSizes([3, 100], 4)).toThrow(/too small/);
    expect(() => pyramidBloomLevelSizes([64, 64], 0)).toThrow(/levels/);
    expect(() => pyramidBloomLevelSizes([64, 64], 2.5)).toThrow(/levels/);
    expect(() => pyramidBloomLevelSizes([0, 64], 2)).toThrow(/size/);
    expect(() => pyramidBloomLevelSizes([64.5, 64], 2)).toThrow(/size/);
  });
});

describe('createPyramidBloom: levels', () => {
  it('creates one rgba16float target per level at the sizes above', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 6 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encodeBloom(recorder, input);
    const downsampled = passes.slice(0, 6).map((pass) => pass.target);
    expect(downsampled.map((level) => [...level.size])).toEqual(LEVELS_1280_720);
    for (const level of downsampled) expect(level.format).toBe('rgba16float');
    expect(new Set(downsampled).size).toBe(6);
    expect(bloom.levels).toBe(6);
    expect(bloom.scale).toBeCloseTo(1 / 6, 12);
    expect(bloom.texture).toBe(downsampled[0]);
    bloom.dispose();
  });

  it('reduces `levels` for a small input and reports it with the matching scale', () => {
    const bloom = createPyramidBloom(gpu, { size: [64, 64], levels: 8 });
    expect(bloom.levels).toBe(5);
    expect(bloom.scale).toBeCloseTo(1 / 5, 12);
    const { frame: recorder, passes } = recordingFrame();
    const small = target(gpu, { size: [64, 64], format: 'rgba16float' });
    bloom.encodeBloom(recorder, small);
    expect(passes.slice(0, 5).map((pass) => [...pass.target.size])).toEqual([
      [32, 32],
      [16, 16],
      [8, 8],
      [4, 4],
      [2, 2],
    ]);
    expect(passes).toHaveLength(5 + 4);
    bloom.dispose();
  });

  it('works with a single level: no upsample passes, scale 1', () => {
    const bloom = createPyramidBloom(gpu, { size: [4, 4], levels: 6 });
    expect(bloom.levels).toBe(1);
    expect(bloom.scale).toBe(1);
    const { frame: recorder, passes } = recordingFrame();
    bloom.encode(recorder, target(gpu, { size: [4, 4], format: 'rgba16float' }), output);
    expect(passes).toHaveLength(1 + 0 + 1);
    bloom.dispose();
  });

  it('throws on an input too small for one level', () => {
    expect(() => createPyramidBloom(gpu, { size: [3, 3] })).toThrow(/too small/);
  });
});

describe('createPyramidBloom: encode', () => {
  it('encodes `levels` downsample + `levels - 1` upsample + 1 composite passes, each effect into its target', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 6 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encode(recorder, input, output);
    expect(passes).toHaveLength(6 + 5 + 1);
    const levels = passes.slice(0, 6).map((pass) => pass.target);
    // Downsample i renders level i from the input (i = 0) or level i - 1, and keeps nothing.
    for (let i = 0; i < 6; i++) {
      expect(passes[i]!.label).toBe(`pyramid-bloom-down-${i}`);
      expect(passes[i]!.target).toBe(levels[i]);
      expect(passes[i]!.preserves).toBe(false);
      expect(passes[i]!.bindings.src).toBe(i === 0 ? input : levels[i - 1]);
    }
    // Upsample passes run for level 4, 3, 2, 1, 0: each samples the next smaller level and adds
    // into its own, keeping what the downsample wrote.
    [4, 3, 2, 1, 0].forEach((level, k) => {
      const pass = passes[6 + k]!;
      expect(pass.label).toBe(`pyramid-bloom-up-${level}`);
      expect(pass.target).toBe(levels[level]);
      expect(pass.preserves).toBe(true);
      expect(pass.bindings.src).toBe(levels[level + 1]);
    });
    // The composite reads the input and level 0 and writes the output.
    expect(passes[11]!.label).toBe('pyramid-bloom-composite');
    expect(passes[11]!.target).toBe(output);
    expect(passes[11]!.preserves).toBe(false);
    expect(passes[11]!.bindings.scene).toBe(input);
    expect(passes[11]!.bindings.bloom).toBe(levels[0]);
    bloom.dispose();
  });

  it('gives every pass the texel size of the texture it samples', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 3 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encode(recorder, input, output);
    const texelOf = (target: Target) => [1 / target.size[0], 1 / target.size[1]];
    const levels = passes.slice(0, 3).map((pass) => pass.target);
    const params = (pass: RecordedPass) => pass.bindings.params as { texel: number[]; radius?: number; firefly?: number };
    expect(params(passes[0]!).texel).toEqual(texelOf(input));
    expect(params(passes[1]!).texel).toEqual(texelOf(levels[0]!));
    expect(params(passes[2]!).texel).toEqual(texelOf(levels[1]!));
    expect(params(passes[3]!).texel).toEqual(texelOf(levels[2]!)); // up-1 samples level 2
    expect(params(passes[4]!).texel).toEqual(texelOf(levels[1]!)); // up-0 samples level 1
    bloom.dispose();
  });

  it('enables firefly suppression on the first downsample only, and only when asked', () => {
    const firefly = (options: { fireflySuppression?: boolean }): (number | undefined)[] => {
      const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 3, ...options });
      const { frame: recorder, passes } = recordingFrame();
      bloom.encodeBloom(recorder, input);
      bloom.dispose();
      return passes.slice(0, 3).map((pass) => (pass.bindings.params as { firefly?: number }).firefly);
    };
    expect(firefly({})).toEqual([0, 0, 0]); // off by default
    expect(firefly({ fireflySuppression: false })).toEqual([0, 0, 0]);
    expect(firefly({ fireflySuppression: true })).toEqual([1, 0, 0]);
  });

  it('passes the radius and the intensity to the passes that use them', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 3, intensity: 0.2, radius: 1.5 });
    bloom.set({ radius: 2.5 });
    bloom.set({ intensity: 0.6 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encode(recorder, input, output);
    const params = (pass: RecordedPass) => pass.bindings.params as { radius?: number; intensity?: number; scale?: number };
    expect(params(passes[3]!).radius).toBe(2.5);
    expect(params(passes[4]!).radius).toBe(2.5);
    expect(params(passes[5]!).intensity).toBe(0.6);
    expect(params(passes[5]!).scale).toBeCloseTo(1 / 3, 12);
    bloom.dispose();
  });

  it('encodeBloom encodes the chains only, without the composite', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 4 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encodeBloom(recorder, input);
    expect(passes).toHaveLength(4 + 3);
    expect(passes.some((pass) => pass.target === output)).toBe(false);
    bloom.dispose();
  });

  it('never calls frame() or frameLoop(), never advances the clock, never opens a command encoder', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const encodersBefore = instrumentation?.calls.createCommandEncoder;
    const framesBefore = clock(gpu).frameCount;
    const { frame: recorder } = recordingFrame();
    bloom.encode(recorder, input, output);
    bloom.set({ intensity: 0.2, radius: 2 });
    bloom.resize([640, 360]);
    bloom.encodeBloom(recorder, target(gpu, { size: [640, 360], format: 'rgba16float' }));
    bloom.dispose();
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
    expect(clock(gpu).frameCount).toBe(framesBefore);
    expect(instrumentation?.calls.createCommandEncoder).toBe(encodersBefore);
  });

  it('encodes into a real frame the experience opened, and submits once when it returns', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const before = instrumentation?.calls.createCommandEncoder ?? 0;
    frame(gpu, (current) => {
      bloom.encode(current, input, output);
    });
    // One frame, one command encoder: the primitive added no encoder of its own.
    expect(instrumentation?.calls.createCommandEncoder).toBe(before + 1);
    expect(spies.frame).not.toHaveBeenCalled();
    bloom.dispose();
  });

  it('does not modify its input', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encode(recorder, input, output);
    expect(passes.some((pass) => pass.target === input)).toBe(false);
    bloom.dispose();
  });

  it('rejects an input that is not rgba16float', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const { frame: recorder } = recordingFrame();
    const ldr = target(gpu, { size: SIZE_1280_720, format: 'rgba8unorm' });
    expect(() => bloom.encode(recorder, ldr, output)).toThrow(/rgba16float/);
    expect(() => bloom.encodeBloom(recorder, ldr)).toThrow(/rgba16float/);
    bloom.dispose();
  });

  it('rejects an output that is the input', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const { frame: recorder, passes } = recordingFrame();
    expect(() => bloom.encode(recorder, input, input)).toThrow(/different/);
    expect(passes).toHaveLength(0);
    bloom.dispose();
  });
});

describe('createPyramidBloom: input size', () => {
  it('throws when the input is not the size the pyramid was built for, and names resize', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const { frame: recorder, passes } = recordingFrame();
    const other = target(gpu, { size: [640, 360], format: 'rgba16float' });
    expect(() => bloom.encode(recorder, other, output)).toThrow(/resize/);
    expect(() => bloom.encodeBloom(recorder, other)).toThrow(/640 x 360.*1280 x 720/);
    expect(passes).toHaveLength(0);
    // After resize to the input's size, the same input works.
    bloom.resize([640, 360]);
    expect(() => bloom.encodeBloom(recorder, other)).not.toThrow();
    expect(() => bloom.encodeBloom(recorder, input)).toThrow(/resize/);
    bloom.dispose();
  });

  it('also checks a single dimension', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const { frame: recorder } = recordingFrame();
    const narrow = target(gpu, { size: [1280, 719], format: 'rgba16float' });
    expect(() => bloom.encodeBloom(recorder, narrow)).toThrow(/resize/);
    bloom.dispose();
  });
});

describe('createPyramidBloom: set', () => {
  it('accepts intensity and radius, and rejects values that cannot work', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    expect(() => bloom.set({ intensity: 0.5 })).not.toThrow();
    expect(() => bloom.set({ radius: 1.5 })).not.toThrow();
    expect(() => bloom.set({})).not.toThrow();
    expect(() => bloom.set({ intensity: -1 })).toThrow(/intensity/);
    expect(() => bloom.set({ intensity: Number.NaN })).toThrow(/intensity/);
    expect(() => bloom.set({ intensity: 1.01 })).toThrow(/intensity/);
    expect(() => bloom.set({ intensity: 1 })).not.toThrow();
    expect(() => bloom.set({ intensity: 0 })).not.toThrow();
    expect(() => bloom.set({ radius: 0 })).toThrow(/radius/);
    expect(() => bloom.set({ radius: Number.POSITIVE_INFINITY })).toThrow(/radius/);
    bloom.dispose();
  });

  it('rejects bad factory options', () => {
    expect(() => createPyramidBloom(gpu, { size: SIZE_1280_720, intensity: -0.1 })).toThrow(/intensity/);
    expect(() => createPyramidBloom(gpu, { size: SIZE_1280_720, intensity: 2 })).toThrow(/intensity/);
    expect(() => createPyramidBloom(gpu, { size: SIZE_1280_720, radius: 0 })).toThrow(/radius/);
    expect(() => createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 0 })).toThrow(/levels/);
  });
});

describe('createPyramidBloom: resize', () => {
  /** The level targets of `bloom`, read from the passes of an encode. */
  function levelTargets(bloom: PyramidBloom, source: Target): Target[] {
    const { frame: recorder, passes } = recordingFrame();
    bloom.encodeBloom(recorder, source);
    return passes.slice(0, bloom.levels).map((pass) => pass.target);
  }

  /** Records, for every texture of `targets`, whether it has been destroyed. */
  function watchDestroyed(targets: Target[]): boolean[] {
    const destroyed: boolean[] = [];
    for (const level of targets) {
      for (const texture of level.colors) {
        const index = destroyed.push(false) - 1;
        texture.onDestroy(() => {
          destroyed[index] = true;
        });
      }
    }
    return destroyed;
  }

  it('replaces every level with a target of the new size and releases the old ones', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 6 });
    const before = levelTargets(bloom, input);
    const destroyed = watchDestroyed(before);

    const smallInput = target(gpu, { size: [640, 360], format: 'rgba16float' });
    bloom.resize([640, 360]);
    const after = levelTargets(bloom, smallInput);

    expect(after.map((level) => [...level.size])).toEqual([
      [320, 180],
      [160, 90],
      [80, 45],
      [40, 22],
      [20, 11],
      [10, 5],
    ]);
    expect(after).toHaveLength(6);
    for (const level of after) expect(before).not.toContain(level);
    expect(destroyed).toHaveLength(6);
    expect(destroyed.every(Boolean)).toBe(true);
    expect(bloom.texture).toBe(after[0]);
    bloom.dispose();
  });

  it('updates `levels` and `scale` when the new size needs fewer levels', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 6 });
    bloom.resize([64, 64]);
    expect(bloom.levels).toBe(5);
    expect(bloom.scale).toBeCloseTo(1 / 5, 12);
    // Growing again restores the requested count.
    bloom.resize(SIZE_1280_720);
    expect(bloom.levels).toBe(6);
    expect(bloom.scale).toBeCloseTo(1 / 6, 12);
    bloom.dispose();
  });

  it('does nothing when the size is unchanged', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const before = levelTargets(bloom, input);
    const destroyed = watchDestroyed(before);
    const texture = bloom.texture;
    bloom.resize(SIZE_1280_720);
    bloom.resize([1280, 720]);
    expect(levelTargets(bloom, input)).toEqual(before);
    expect(bloom.texture).toBe(texture);
    expect(destroyed.some(Boolean)).toBe(false);
    bloom.dispose();
  });

  it('keeps the current levels working when the new size is too small', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const before = levelTargets(bloom, input);
    const destroyed = watchDestroyed(before);
    expect(() => bloom.resize([2, 2])).toThrow(/too small/);
    expect(destroyed.some(Boolean)).toBe(false);
    expect(levelTargets(bloom, input)).toEqual(before);
    bloom.dispose();
  });
});

describe('createPyramidBloom: dispose', () => {
  it('releases every target, and a second dispose is harmless', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720, levels: 6 });
    const { frame: recorder, passes } = recordingFrame();
    bloom.encodeBloom(recorder, input);
    const levels = passes.slice(0, 6).map((pass) => pass.target);
    const destroyed: boolean[] = [];
    for (const level of levels) {
      for (const texture of level.colors) {
        const index = destroyed.push(false) - 1;
        texture.onDestroy(() => {
          destroyed[index] = true;
        });
      }
    }
    expect(destroyed).toHaveLength(6);
    expect(destroyed.some(Boolean)).toBe(false);

    bloom.dispose();
    expect(destroyed.every(Boolean)).toBe(true);
    expect(() => bloom.dispose()).not.toThrow();
    expect(destroyed.every(Boolean)).toBe(true);
  });

  it('refuses further use after dispose with a clear error', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    bloom.dispose();
    const { frame: recorder } = recordingFrame();
    expect(() => bloom.encode(recorder, input, output)).toThrow(/dispose/);
    expect(() => bloom.encodeBloom(recorder, input)).toThrow(/dispose/);
    expect(() => bloom.set({ intensity: 1 })).toThrow(/dispose/);
    expect(() => bloom.resize([640, 360])).toThrow(/dispose/);
    expect(() => bloom.texture).toThrow(/dispose/);
  });

  it('does not destroy the input or the output', () => {
    const bloom = createPyramidBloom(gpu, { size: SIZE_1280_720 });
    const destroyed: boolean[] = [];
    for (const owned of [input, output]) {
      owned.color.onDestroy(() => {
        destroyed.push(true);
      });
    }
    const { frame: recorder } = recordingFrame();
    bloom.encode(recorder, input, output);
    bloom.dispose();
    expect(destroyed).toEqual([]);
  });
});
