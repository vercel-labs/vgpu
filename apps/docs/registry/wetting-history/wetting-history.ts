import { effect, pingPong, type Effect, type Frame, type Gpu, type Target } from 'vgpu';
import advance from './passes/advance.wgsl';
export { wettingHistoryCoverage, wettingHistoryStep } from './reference';

export interface WettingHistoryOptions {
  channel?: number;
  filmRate?: number;
  stainRate?: number;
}
type Size = readonly [number, number];
const defaults = { channel: 0, filmRate: 0.8, stainRate: 0.08 };

function validate(next: typeof defaults) {
  const { channel, filmRate, stainRate } = next;
  if (!Number.isInteger(channel) || channel < 0 || channel > 3) throw new RangeError('channel must be 0–3');
  if (!Number.isFinite(filmRate) || filmRate < 0 || filmRate > 1000) throw new RangeError('filmRate must be 0–1000');
  if (!Number.isFinite(stainRate) || stainRate < 0 || stainRate > filmRate) throw new RangeError('stainRate must be between 0 and filmRate');
  return next;
}

export async function createWettingHistory(gpu: Gpu, size: Size, options: WettingHistoryOptions = {}) {
  function allocate([w, h]: Size) {
    const max = gpu.gpu.limits.maxTextureDimension2D;
    if (![w, h].every(n => Number.isInteger(n) && n >= 1 && n <= max)) throw new RangeError('size must fit the device');
    return pingPong(gpu, w, h, { format: 'rgba16float', label: 'wetting-history' });
  }
  let values = validate({ ...defaults, ...options });
  let pair = allocate(size);
  let fresh = true;
  let disposed = false;
  let kernel: Effect | undefined;
  function release(images: typeof pair) {
    for (const target of [images.read, images.write]) {
      const resource = target as Target & { destroy?: () => void };
      if (resource.destroy) resource.destroy();
      else target.color.destroy();
    }
  }
  function live() {
    if (disposed) throw new Error('wetting-history: disposed');
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    kernel?.dispose();
    release(pair);
  }
  try {
    kernel = effect(gpu, advance, { label: 'wetting-history' });
    await kernel.compile(pair.write);
  } catch (error) {
    dispose();
    throw error;
  }
  const pass = kernel;
  return {
    get texture() {
      live();
      if (fresh) throw new Error('wetting-history: encode before reading texture');
      return pair.read;
    },
    encode(frame: Frame, source: Target, deltaSeconds: number) {
      live();
      if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0 || deltaSeconds > 60) throw new RangeError('deltaSeconds must be 0–60');
      if (source === pair.read || source === pair.write || source.size[0] !== pair.read.size[0] || source.size[1] !== pair.read.size[1]
        || source.sampleCount !== 1 || !/^(r|rg|rgba)(16|32)float$/.test(source.format)) {
        throw new RangeError('source must be a separate single-sample 16- or 32-bit float target of matching size');
      }
      const { channel, filmRate, stainRate } = values;
      if (channel >= source.format.search(/[0-9]/)) throw new RangeError('channel must exist in source');
      pass.set({ previous: pair.read, source, settings: { rates: [filmRate, stainRate], seconds: deltaSeconds, channel, reset: fresh ? 1 : 0 } });
      frame.pass(pair.write, pass);
      pair.swap();
      fresh = false;
    },
    set(options: WettingHistoryOptions) {
      live();
      const next = validate({ ...values, ...options });
      if (next.channel !== values.channel) fresh = true;
      values = next;
    },
    reset() {
      live();
      fresh = true;
    },
    resize(next: Size) {
      live();
      if (next[0] === pair.read.size[0] && next[1] === pair.read.size[1]) return;
      const old = pair;
      pair = allocate(next);
      fresh = true;
      release(old);
    },
    dispose,
  };
}
