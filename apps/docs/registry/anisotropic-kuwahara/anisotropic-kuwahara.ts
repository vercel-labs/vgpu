import { effect, sampler, target, texture, type Effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import tensorShader from './passes/tensor.wgsl';
import smoothShader from './passes/smooth.wgsl';
import orientationShader from './passes/orientation.wgsl';
import filterShader from './passes/filter.wgsl';

export interface AnisotropicKuwaharaOptions {
  /** Integer radius in pixels, 1–16. Default 6. */
  radius?: number;
  /** Four broader or eight narrower sectors. Default 8. */
  sectors?: 4 | 8;
}

type Size = readonly [number, number];
const side = 65;

// Eq. (1) on the unit disc. Integrate the Gaussian over a wedge facing +x.
// For each x slice the y integral is a difference of normal CDFs. Work in
// units of sigma_s = 1/6; the radial envelope has sigma_r = 1/2.
function sectorTable(sectors: 4 | 8) {
  const cdf = new Float64Array(2049);
  const density = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  for (let i = 1; i < cdf.length; i++) {
    cdf[i] = cdf[i - 1]! + density((i - 0.5) / 128 - 8) / 128;
  }
  function integral(z: number) {
    const i = Math.min(2048, Math.max(0, (z + 8) * 128));
    const lo = Math.floor(i);
    return cdf[lo]! + (i - lo) * (cdf[Math.ceil(i)]! - cdf[lo]!);
  }
  const slope = Math.tan(Math.PI / sectors);
  const data = new Uint8Array(side * side * 4);
  for (let k = 0; k < 4; k++) {
    const angle = 2 * Math.PI * k / sectors;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < side * side; i++) {
      const u = 2 * (i % side) / (side - 1) - 1;
      const v = 2 * Math.floor(i / side) / (side - 1) - 1;
      const x = 6 * (u * c + v * s);
      const y = 6 * (v * c - u * s);
      let mass = 0;
      for (let t = 1 / 16; t < x + 5; t += 1 / 8) {
        mass += density(t - x) * (integral(t * slope - y) - integral(-t * slope - y)) / 8;
      }
      data[4 * i + k] = Math.round(255 * Math.sqrt(mass) * Math.exp(-u * u - v * v));
    }
  }
  return data;
}

function upload(gpu: Gpu, sectors: 4 | 8) {
  const data = sectorTable(sectors);
  const table = texture(gpu, {
    kind: '2d', size: [side, side], format: 'rgba8unorm', usage: ['texture_binding', 'copy_dst'],
  });
  try {
    gpu.gpu.queue.writeTexture({ texture: table.gpu }, data, { bytesPerRow: side * 4 }, [side, side]);
    return table;
  } catch (error) {
    table.destroy();
    throw error;
  }
}

/** Five fullscreen passes, no implicit frame or submission. Input RGB in [0,1]. */
export function createAnisotropicKuwahara(gpu: Gpu, options: AnisotropicKuwaharaOptions = {}) {
  let radius = 6;
  let sectors: 4 | 8 = 8;
  let disposed = false;
  const tables = new Map<number, ReturnType<typeof upload>>();
  const effects: Effect[] = [];
  const scratch: Target[] = [];

  function checkLive() {
    if (disposed) throw new Error('anisotropic-kuwahara: disposed');
  }

  function set(values: AnisotropicKuwaharaOptions) {
    checkLive();
    const r = values.radius ?? radius;
    const n = values.sectors ?? sectors;
    if (!Number.isInteger(r) || r < 1 || r > 16) throw new RangeError('radius must be an integer from 1 to 16');
    if (n !== 4 && n !== 8) throw new RangeError('sectors must be 4 or 8');
    if (!tables.has(n)) tables.set(n, upload(gpu, n));
    radius = r;
    sectors = n;
  }

  function resize(size: Size) {
    checkLive();
    if (size.some(v => !Number.isInteger(v) || v < 1 || v > gpu.gpu.limits.maxTextureDimension2D)) {
      throw new RangeError('invalid anisotropic-kuwahara size');
    }
    for (const t of scratch) t.resize(size);
    while (scratch.length < 2) scratch.push(target(gpu, { size, format: 'rgba16float' }));
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const pass of effects) pass.dispose();
    for (const t of scratch) {
      // Offscreen targets implement destroy even though Target doesn't declare it.
      const owned = t as Target & { destroy?: () => void };
      if (owned.destroy) owned.destroy();
      else t.color.destroy();
    }
    for (const table of tables.values()) table.destroy();
  }

  try {
    set(options);
    function pass(shader: typeof tensorShader) {
      const created = effect(gpu, shader);
      effects.push(created);
      return created;
    }
    const tensor = pass(tensorShader);
    const horizontal = pass(smoothShader);
    const vertical = pass(smoothShader);
    const orientation = pass(orientationShader);
    const filter = pass(filterShader);
    const linearSampler = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });

    function encode(frame: Frame, input: Target, output: Target | Surface) {
      checkLive();
      if (input === output) throw new Error('input and output must be distinct');
      if (scratch.length < 2) resize(input.size);
      const a = scratch[0]!;
      const b = scratch[1]!;
      if ([output, a, b].some(t => t.size[0] !== input.size[0] || t.size[1] !== input.size[1])) {
        throw new Error('anisotropic-kuwahara: resize to match the input and output');
      }
      tensor.set({ src: input });
      horizontal.set({ src: a, params: { axis: [1, 0] } });
      vertical.set({ src: b, params: { axis: [0, 1] } });
      orientation.set({ src: a });
      filter.set({ src: input, flow: b, table: tables.get(sectors)!, linearSampler, params: { radius, sectors } });
      frame.pass(a, tensor);
      frame.pass(b, horizontal);
      frame.pass(a, vertical);
      frame.pass(b, orientation);
      frame.pass(output, filter);
    }
    return { encode, set, resize, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
