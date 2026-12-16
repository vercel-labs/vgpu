import { effect, sampler, target, type Effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import tensorShader from '../anisotropic-kuwahara/passes/tensor.wgsl';
import smoothShader from '../anisotropic-kuwahara/passes/smooth.wgsl';
import orientationShader from '../anisotropic-kuwahara/passes/orientation.wgsl';
import gradientShader from './passes/gradient.wgsl';
import flowShader from './passes/flow.wgsl';
import thresholdShader from './passes/threshold.wgsl';

const defaults = { sigma: 1.4, k: 1.6, p: 20, flowSigma: 3, epsilon: 0.45, phi: 8 };
export type FlowXdogLinesOptions = Partial<typeof defaults>;

export function createFlowXdogLines(gpu: Gpu, options: FlowXdogLinesOptions = {}) {
  let settings = defaults;
  const scratch: Target[] = [];
  const effects: Effect[] = [];
  let disposed = false;

  function checkLive() {
    if (disposed) throw new Error('flow-xdog-lines: disposed');
  }

  function set(values: FlowXdogLinesOptions) {
    checkLive();
    const next = { ...settings, ...values };
    function range(key: keyof typeof defaults, min: number, max: number) {
      if (!Number.isFinite(next[key]) || next[key] < min || next[key] > max) {
        throw new RangeError(`${key} must be between ${min} and ${max}`);
      }
    }
    range('sigma', 0.5, 8);
    range('k', 1, 3);
    range('p', 0, 200);
    range('flowSigma', 0.5, 20);
    range('epsilon', 0, 1);
    range('phi', 0, 200);
    settings = next;
  }

  function resize(size: readonly [number, number]) {
    checkLive();
    for (const t of scratch) t.resize(size);
    while (scratch.length < 3) scratch.push(target(gpu, { size, format: 'rgba16float' }));
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const pass of effects) pass.dispose();
    for (const t of scratch) {
      const owned = t as Target & { destroy?: () => void };
      if (owned.destroy) owned.destroy();
      else t.color.destroy();
    }
  }

  function pass(shader: typeof tensorShader) {
    const result = effect(gpu, shader);
    effects.push(result);
    return result;
  }

  try {
    set(options);
    const tensor = pass(tensorShader);
    const horizontal = pass(smoothShader);
    const vertical = pass(smoothShader);
    const orientation = pass(orientationShader);
    const gradient = pass(gradientShader);
    const along = pass(flowShader);
    const threshold = pass(thresholdShader);
    const linearSampler = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });

    function encode(frame: Frame, input: Target, output: Target | Surface) {
      checkLive();
      if (input === output) throw new Error('input and output must be distinct');
      if (scratch.length < 3) resize(input.size);
      if ([output, ...scratch].some(t => t.size[0] !== input.size[0] || t.size[1] !== input.size[1])) {
        throw new Error('flow-xdog-lines: resize to match input and output');
      }
      const a = scratch[0]!;
      const flow = scratch[1]!;
      const smoothed = scratch[2]!;
      const { sigma, k, p, flowSigma, epsilon, phi } = settings;
      tensor.set({ src: input });
      horizontal.set({ src: a, params: { axis: [1, 0] } });
      vertical.set({ src: flow, params: { axis: [0, 1] } });
      orientation.set({ src: a });
      gradient.set({ src: input, flow, linearSampler, params: { sigma, k, p } });
      along.set({ src: a, flow, linearSampler, params: { sigma: flowSigma } });
      threshold.set({ src: smoothed, original: input, params: { epsilon, phi } });
      frame.pass(a, tensor);
      frame.pass(flow, horizontal);
      frame.pass(a, vertical);
      frame.pass(flow, orientation);
      frame.pass(a, gradient);
      frame.pass(smoothed, along);
      frame.pass(output, threshold);
    }
    return { set, resize, encode, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
