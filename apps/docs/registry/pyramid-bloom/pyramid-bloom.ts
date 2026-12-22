/**
 * Pyramid bloom wiring: the render targets and passes around `pyramid-bloom.wgsl`.
 *
 * Filter: J. Jimenez 2014, "Next Generation Post Processing in Call of Duty: Advanced Warfare"
 * (https://advances.realtimerendering.com/s2014/index.html). One target per level, all `rgba16float`;
 * level 0 is half the size of the input and level i is half the size of level i - 1.
 *
 *   down[0] = downsample(input), with firefly suppression when enabled
 *   down[i] = downsample(down[i - 1])
 *   up[N - 1] = down[N - 1]
 *   up[i] = down[i] + upsample(up[i + 1])      additive blend into the down[i] target
 *   bloom = up[0] / N
 *   output = mix(input, bloom, intensity)
 *
 * The experience owns the frame: this module never calls `frame()` or `frameLoop()`, never reads
 * the clock and never presents. `encode` puts the passes into the frame it is given.
 */
import { effect, sampler, target } from 'vgpu';
import type { Effect, Frame, Gpu, Surface, Target } from 'vgpu';

import compositeShader from './passes/composite.wgsl';
import downsampleShader from './passes/downsample.wgsl';
import upsampleShader from './passes/upsample.wgsl';

export interface PyramidBloomOptions {
  /** Size of the input, in pixels. */
  size: readonly [number, number];
  /** Number of pyramid levels. Default 6; reduced so the smallest level is at least 2 px. */
  levels?: number;
  /** Mix factor of the composite, from 0 (the input) to 1 (only the bloom). Default 0.04. */
  intensity?: number;
  /** Upsample tent radius in texels of the smaller level. Default 1. */
  radius?: number;
  /** Suppress fireflies in the first downsample. Default false; see the README for the trade. */
  fireflySuppression?: boolean;
}

export interface PyramidBloom {
  /** Encodes the downsample chain, the upsample chain and the composite into `frame`. The input must have the size the pyramid was built for. */
  encode(frame: Frame, input: Target, output: Target | Surface): void;
  /** Encodes the chains only; the experience composites `texture` itself. */
  encodeBloom(frame: Frame, input: Target): void;
  set(values: { intensity?: number; radius?: number }): void;
  /**
   * Replaces every level for a new input size; does nothing when the size is unchanged.
   * `texture` is a new target afterwards: read it again.
   */
  resize(size: readonly [number, number]): void;
  /** Releases every target and effect. Calling it again does nothing. */
  dispose(): void;
  /** The blurred image (level 0), valid after `encode` or `encodeBloom`; multiply by `scale`. */
  readonly texture: Target;
  /** 1 / levels. */
  readonly scale: number;
  /** Number of levels in use, after the reduction for small inputs. */
  readonly levels: number;
}

const DEFAULT_LEVELS = 6;
const DEFAULT_INTENSITY = 0.04;
const DEFAULT_RADIUS = 1;
const MIN_LEVEL_SIZE = 2;
const FORMAT = 'rgba16float' as const;
// Colour adds into the level; alpha keeps what the downsample wrote (1), so `texture` stays opaque.
const ADDITIVE = {
  color: { src: 'one', dst: 'one' },
  alpha: { src: 'zero', dst: 'one' },
} as const;

/**
 * Sizes of the pyramid levels for an input of `size`: level 0 is half the input, each next level
 * half of the previous one (rounded down). The count is reduced from `levels` until the smallest
 * level is at least 2 px in both dimensions. Throws when even level 0 would be smaller than that.
 */
export function pyramidBloomLevelSizes(
  size: readonly [number, number],
  levels: number = DEFAULT_LEVELS,
): [number, number][] {
  assertSize(size);
  if (!Number.isInteger(levels) || levels < 1) {
    throw new Error(`pyramid-bloom: levels must be an integer of at least 1, got ${levels}.`);
  }
  const sizes: [number, number][] = [];
  let width = size[0];
  let height = size[1];
  while (sizes.length < levels) {
    width = Math.floor(width / 2);
    height = Math.floor(height / 2);
    if (width < MIN_LEVEL_SIZE || height < MIN_LEVEL_SIZE) break;
    sizes.push([width, height]);
  }
  if (sizes.length === 0) {
    throw new Error(
      `pyramid-bloom: an input of ${size[0]} x ${size[1]} is too small; the first level would be under ${MIN_LEVEL_SIZE} px. Use at least ${MIN_LEVEL_SIZE * 2} x ${MIN_LEVEL_SIZE * 2}.`,
    );
  }
  return sizes;
}

interface Pyramid {
  /** Level targets, level 0 first. */
  readonly targets: Target[];
  /** `down[i]` renders level i from the input (i = 0) or level i - 1. */
  readonly down: Effect[];
  /** `up[i]` adds `upsample(level i + 1)` into level i; one fewer than the levels. */
  readonly up: Effect[];
  readonly composite: Effect;
}

export function createPyramidBloom(gpu: Gpu, options: PyramidBloomOptions): PyramidBloom {
  const requestedLevels = options.levels ?? DEFAULT_LEVELS;
  const firefly = options.fireflySuppression ?? false;
  let intensity = options.intensity ?? DEFAULT_INTENSITY;
  let radius = options.radius ?? DEFAULT_RADIUS;
  assertIntensity(intensity);
  assertRadius(radius);

  // The sampler is cached by the gpu and shared; vgpu has no release call for it, so `dispose` has nothing to free.
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  // The input size the pyramid was built for; `encode` and `encodeBloom` require an input of it.
  let builtSize: readonly [number, number] = [options.size[0], options.size[1]];
  let pyramid: Pyramid | undefined = build(builtSize);
  let levelCount = pyramid.targets.length;
  let disposed = false;

  function build(size: readonly [number, number]): Pyramid {
    const sizes = pyramidBloomLevelSizes(size, requestedLevels);
    const targets: Target[] = [];
    const effects: Effect[] = [];
    try {
      for (const levelSize of sizes) {
        targets.push(target(gpu, { size: levelSize, format: FORMAT, label: `pyramid-bloom-level-${targets.length}` }));
      }
      const down = targets.map((level, i) => {
        const created = effect(gpu, downsampleShader, {
          label: `pyramid-bloom-down-${i}`,
          set: {
            samp,
            // Level 0 reads the input; its source and texel size are set in `encodeBloom`.
            ...(i > 0 ? { src: targets[i - 1]! } : {}),
            params: {
              texel: i > 0 ? targets[i - 1]!.texelSize : [1 / size[0], 1 / size[1]],
              firefly: i === 0 && firefly ? 1 : 0,
            },
          },
        });
        effects.push(created);
        return created;
      });
      const up = targets.slice(0, -1).map((_, i) => {
        const smaller = targets[i + 1]!;
        const created = effect(gpu, upsampleShader, {
          label: `pyramid-bloom-up-${i}`,
          blend: ADDITIVE,
          set: { samp, src: smaller, params: { texel: smaller.texelSize, radius } },
        });
        effects.push(created);
        return created;
      });
      const composite = effect(gpu, compositeShader, {
        label: 'pyramid-bloom-composite',
        set: { samp, bloom: targets[0]!, params: { intensity, scale: 1 / targets.length } },
      });
      effects.push(composite);
      return { targets, down, up, composite };
    } catch (error) {
      release({ effects, targets });
      throw error;
    }
  }

  function live(where: string): Pyramid {
    if (disposed || !pyramid) throw new Error(`pyramid-bloom: ${where} called after dispose().`);
    return pyramid;
  }

  function assertInput(input: Target): void {
    if (input.format !== FORMAT) {
      throw new Error(`pyramid-bloom: the input must be ${FORMAT}, got ${input.format}.`);
    }
    if (input.size[0] !== builtSize[0] || input.size[1] !== builtSize[1]) {
      throw new Error(
        `pyramid-bloom: the input is ${input.size[0]} x ${input.size[1]} but the pyramid was built for ${builtSize[0]} x ${builtSize[1]}; call resize([${input.size[0]}, ${input.size[1]}]) first.`,
      );
    }
  }

  function encodeBloom(frame: Frame, input: Target): void {
    const current = live('encodeBloom');
    assertInput(input);
    const { targets, down, up } = current;
    down[0]!.set({ src: input, params: { texel: input.texelSize } });
    for (let i = 0; i < targets.length; i++) frame.pass(targets[i]!, down[i]!);
    // Smallest level first: each pass reads the finished level below it (the next smaller one) and adds into its own.
    for (let i = up.length - 1; i >= 0; i--) frame.pass({ target: targets[i]!, clear: false }, up[i]!);
  }

  return {
    encode(frame, input, output) {
      const current = live('encode');
      if (input === (output as Target)) {
        throw new Error('pyramid-bloom: the input and the output must be different targets.');
      }
      encodeBloom(frame, input);
      current.composite.set({ scene: input });
      frame.pass(output, current.composite);
    },
    encodeBloom,
    set(values) {
      const current = live('set');
      if (values.intensity !== undefined) {
        assertIntensity(values.intensity);
        intensity = values.intensity;
        current.composite.set({ params: { intensity } });
      }
      if (values.radius !== undefined) {
        assertRadius(values.radius);
        radius = values.radius;
        for (const pass of current.up) pass.set({ params: { radius } });
      }
    },
    resize(size) {
      const old = live('resize');
      assertSize(size);
      if (size[0] === builtSize[0] && size[1] === builtSize[1]) return;
      // Build the replacement first so a failure leaves the current levels working.
      const next = build(size);
      pyramid = next;
      builtSize = [size[0], size[1]];
      levelCount = next.targets.length;
      release({ effects: effectsOf(old), targets: old.targets });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const old = pyramid;
      pyramid = undefined;
      if (old) release({ effects: effectsOf(old), targets: old.targets });
    },
    get texture() {
      return live('texture').targets[0]!;
    },
    get scale() {
      return 1 / levelCount;
    },
    get levels() {
      return levelCount;
    },
  };
}

function effectsOf(pyramid: Pyramid): Effect[] {
  return [...pyramid.down, ...pyramid.up, pyramid.composite];
}

/** Effects first (they hold bindings to the targets), then the targets. */
function release({ effects, targets }: { effects: Effect[]; targets: Target[] }): void {
  for (const created of effects) created.dispose();
  for (const created of targets) {
    // The public `Target` type has no destroy; offscreen targets implement it, and it also
    // notifies anything still bound to them. Fall back to the textures for any other Target.
    const destroyable = created as Target & { destroy?: () => void };
    if (destroyable.destroy) destroyable.destroy();
    else for (const texture of created.colors) texture.destroy();
  }
}

function assertSize(size: readonly [number, number]): void {
  if (!Number.isInteger(size[0]) || !Number.isInteger(size[1]) || size[0] < 1 || size[1] < 1) {
    throw new Error(`pyramid-bloom: size must be two positive integers, got [${size[0]}, ${size[1]}].`);
  }
}

function assertIntensity(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`pyramid-bloom: intensity must be a number from 0 to 1, got ${value}.`);
  }
}

function assertRadius(value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`pyramid-bloom: radius must be a finite number above 0, got ${value}.`);
  }
}
