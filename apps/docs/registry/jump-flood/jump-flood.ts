import { effect, target, type Effect, type Frame, type Gpu, type Target } from 'vgpu';
import seedShader from './passes/seed.wgsl';
import stepShader from './passes/step.wgsl';
import distanceShader from './passes/distance.wgsl';

type Size = readonly [number, number];
export interface JumpFloodOptions {
  size: Size;
  extraPass?: boolean;
}
export interface JumpFlood {
  encode(frame: Frame, mask: Target): void;
  readonly distance: Target;
  resize(size: Size): void;
  dispose(): void;
}

export function jumpFloodSteps(size: Size, extraPass = true): number[] {
  if (size?.length !== 2 || ![size[0], size[1]].every(n => Number.isInteger(n) && n >= 1 && n <= 2048)) {
    throw new RangeError('jump-flood: size must be two integer dimensions in [1, 2048]');
  }
  if (typeof extraPass !== 'boolean') throw new TypeError('jump-flood: extraPass must be boolean');
  const steps = [];
  for (let k = 2 ** (Math.ceil(Math.log2(Math.max(...size))) - 1); k >= 1; k /= 2) steps.push(k);
  if (extraPass) steps.push(1);
  return steps;
}

export function createJumpFlood(gpu: Gpu, {size, extraPass}: JumpFloodOptions): JumpFlood {
  function build(dimensions: Size) {
    const steps = jumpFloodSteps(dimensions, extraPass);
    const targets: Target[] = [];
    const effects: Effect[] = [];
    function allocate() {
      const image = target(gpu, {size: [...dimensions], format: 'rgba16float'});
      targets.push(image);
      return image;
    }
    function dispose() {
      for (const pass of effects) pass.dispose();
      for (const image of targets) {
        const owner = image as Target & { destroy?: () => void };
        if (owner.destroy) owner.destroy();
        else image.color.destroy();
      }
    }
    try {
      const first = allocate();
      const second = allocate();
      const distance = allocate();
      const seed = effect(gpu, seedShader, {label: 'jump-flood-seed'});
      effects.push(seed);
      let src = first;
      const passes = steps.map(k => {
        const pass = effect(gpu, stepShader, {label: `jump-flood-${k}`, set: {src, stride: {k}}});
        effects.push(pass);
        src = src === first ? second : first;
        return {output: src, pass};
      });
      const resolve = effect(gpu, distanceShader, {label: 'jump-flood-distance', set: {src}});
      effects.push(resolve);
      return {distance, dispose, encode(frame: Frame, mask: Target) {
        if (mask === distance || mask.sampleCount !== 1 || mask.size[0] !== first.size[0] || mask.size[1] !== first.size[1] || /int|depth|stencil/.test(mask.format)) {
          throw new RangeError('jump-flood: mask must be a separate float-sampleable target matching size');
        }
        seed.set({mask});
        frame.pass(first, seed);
        for (const {output, pass} of passes) frame.pass(output, pass);
        frame.pass(distance, resolve);
      }};
    } catch (error) {
      dispose();
      throw error;
    }
  }
  let state: ReturnType<typeof build> | undefined = build(size);
  function live() {
    if (!state) throw new Error('jump-flood: already disposed');
    return state;
  }
  return {
    get distance() { return live().distance; },
    encode(frame, mask) { live().encode(frame, mask); },
    resize(next) {
      const old = live();
      if (next?.length === 2 && next[0] === old.distance.size[0] && next[1] === old.distance.size[1]) return;
      state = build(next);
      old.dispose();
    },
    dispose() { state?.dispose(); state = undefined; },
  };
}
